/**
 * The partial update's sequence (spec §4): a model's diffs of a part of an
 * include applied to the include as SAP holds it, under a lock, and the whole
 * include written once.
 *
 * Before any request: `edits_empty`, the diff grammar (`parsedEditsOf`, the
 * caller's), the stated legacy system, the include check (§3) and, for the
 * function module, the group check `UpdateFunctionModule` runs. Then, under
 * the lock: the base read(s) — never through the read buffer: the readers are
 * built from `createAdtClient`, which knows none — the hash compared, the
 * diffs merged, the merged text written, the include read back at `inactive`;
 * the hash of that read back is the answer's `source_hash`. Once the PUT
 * succeeded the call answers no failure for what follows: a failed read back
 * is `read_back: 'failed'` with SAP's answer and no hash beside the write's
 * success, the function module's failed check `check: 'failed'` with SAP's
 * answer beside it; a failed activation keeps `edits` and `source_hash` beside it.
 *
 * Each row's lock, update, check, unlock and activation are the calls its
 * `Update<Type>` handler makes (spec §3, last column): the same accessor, the
 * same `analyseLock` / `analyseException`, the same `withAdtHeaders`
 * operation names, `judgedActivation`. The function module adds its group
 * check before the lock, its `check` after the update, and its long-polling
 * `inactive` read — here the read back, under the lock.
 */

import {
  buildObjectUri,
  classDocuments,
  functionIncludeDocuments,
  functionModuleDocuments,
  includeDocuments,
  interfaceDocuments,
  programDocuments,
  wireItself,
} from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import type { HandlerContext } from '../../handlers/interfaces';
import { withAdtHeaders } from '../adtHeaders/withAdtHeaders';
import {
  answer,
  type FailureEntry,
  failureEntry,
  isCredentialFailure,
  type McpResult,
  thrownEntry,
} from '../answer';
import { createAdtClient, createOnPremAdtClient } from '../clients';
import type { AnswerObject } from '../json';
import {
  type ActivationAnswer,
  judgedActivation,
} from '../strategies/activationJudged';
import { checkFunctionModuleGroup } from '../strategies/functionModuleGroup';
import { analyseLock } from '../strategies/lockAnswer';
import {
  type AnswerDetail,
  project,
  terseWrite,
} from '../strategies/projections';
import { type AdtReading, rawOf } from '../strategies/reading';
import { resultsFor } from '../strategies/resultSets';
import {
  type Cleanup,
  type LockedObject,
  safeCleanup,
} from '../strategies/safeFields';
import { atStep } from '../strategies/step';
import {
  cleanupOf,
  failed,
  type StepResponse,
  succeeded,
} from '../strategies/stepResponse';
import { carryCleanup, withLock } from '../strategies/withLock';
import type { XmlRead } from '../xml/tree';
import { refusalAnswer, refusalFields } from './answers';
import { parseDiff } from './diff';
import { legacyRefusal } from './legacy';
import type { ParsedEdit } from './merge';
import * as merge from './merge';
import { sourceHash } from './sourceHash';
import type { LibRefusal, SourceObject } from './types';
import { type WritableInclude, writableIncludeOf } from './writableIncludes';

/** One edit as the tool takes it (spec §2.1). */
export type EditArg =
  | {
      relative_to: 'part';
      first_line: number;
      last_line: number;
      diff: string;
    }
  | { relative_to: 'include'; diff: string };

export interface PartialUpdateInput {
  object: SourceObject;
  include: string;
  sourceHash: string;
  version: 'active' | 'inactive';
  edits: ParsedEdit[];
  transportRequest?: string | undefined;
  /** The answer's detail (`DETAIL_SHAPE`); absent: terse. */
  detail?: AnswerDetail | undefined;
}

export interface PartialUpdateResult {
  include: string;
  edits: { first_line: number; last_line: number }[];
  source_hash: string;
}

/**
 * The edits parsed, before any request: `edits_empty`, then each edit's diff
 * (§5.1); a diff's refusal carries its edit's index.
 */
export function parsedEditsOf(
  edits: readonly EditArg[],
): ParsedEdit[] | LibRefusal {
  if (edits.length === 0) return { code: 'edits_empty' };
  const parsed: ParsedEdit[] = [];
  for (const [index, edit] of edits.entries()) {
    const hunks = parseDiff(edit.diff, edit.relative_to);
    if (!Array.isArray(hunks)) return { ...hunks, edit: index };
    parsed.push(
      edit.relative_to === 'part'
        ? {
            relativeTo: 'part',
            firstLine: edit.first_line,
            lastLine: edit.last_line,
            hunks,
          }
        : { relativeTo: 'include', hunks },
    );
  }
  return parsed;
}

// ---------------------------------------------------------------------------
// The rows (spec §3): each its Update<Type>'s calls.
// ---------------------------------------------------------------------------

type Wire = IAdtResponse<IAdtWireResponse, IAdtError>;
type Written = IAdtResponse<AdtReading<XmlRead>, IAdtError>;
type Version = 'active' | 'inactive';

interface RowCalls {
  /** What the lock holds, as `withLock` names it. */
  locked: LockedObject;
  lock(): Promise<IAdtResponse<string, IAdtError>>;
  unlock(handle: string): Promise<IAdtResponse<unknown, IAdtError>>;
  read(version: Version): Promise<Wire>;
  /** The read back at `inactive`: the function module's is its long-polling read. */
  readBack(): Promise<Wire>;
  update(source: string, lockHandle: string): Promise<Written>;
  /** The pre-write check its tool runs when activating, on the text to write. */
  checkBeforeWrite?: (
    source: string,
  ) => Promise<IAdtResponse<unknown, IAdtError>>;
  /** The check its tool runs after the update (the function module). */
  checkAfterWrite?: () => Promise<IAdtResponse<unknown, IAdtError>>;
  /** The group check before anything else (the function module). */
  groupCheck?: () => Promise<StepResponse<unknown>>;
  activate(): Promise<ActivationAnswer>;
}

/** The class's own calls, as `UpdateClass`. */
function classMain(
  context: HandlerContext,
  className: string,
  transportRequest: string | undefined,
): RowCalls {
  const obj = createAdtClient(context.connection, context.logger).getClass({
    ...resultsFor(classDocuments),
    source: wireItself,
  });
  return {
    locked: { type: 'CLASS', name: className },
    lock: () => obj.lock({ className }, { analyse: analyseLock }),
    unlock: (handle) =>
      obj.unlock({ className }, handle, { analyse: analyseException }),
    read: (version) =>
      obj.read({ className }, version, { analyse: analyseException }),
    readBack: () =>
      obj.read({ className }, 'inactive', { analyse: analyseException }),
    update: (source, lockHandle) =>
      withAdtHeaders(context, 'class.update', (headers) =>
        obj.update(
          { className, transportRequest },
          { headers, source, lockHandle, analyse: analyseException },
        ),
      ),
    checkBeforeWrite: (source) =>
      withAdtHeaders(context, 'class.check', (headers) =>
        obj.check({ className, source }, 'inactive', {
          headers,
          analyse: analyseException,
        }),
      ),
    activate: () =>
      withAdtHeaders(context, 'class.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(className, 'CLAS/OC')],
          (analyse) => obj.activate({ className }, { headers, analyse }),
        ),
      ),
  };
}

type LocalInclude =
  | 'class_implementations'
  | 'class_definitions'
  | 'class_macros'
  | 'class_testclasses';

/** A class's local include, under the class's lock, as `UpdateLocal<…>`. */
function classLocal(
  context: HandlerContext,
  row: LocalInclude,
  className: string,
  transportRequest: string | undefined,
): RowCalls {
  const client = createAdtClient(context.connection, context.logger);
  const results = { ...resultsFor(classDocuments), source: wireItself };
  const [obj, update, activate] =
    row === 'class_implementations'
      ? ([
          client.getLocalTypes(results),
          'localTypes.update',
          'localTypes.activate',
        ] as const)
      : row === 'class_definitions'
        ? ([
            client.getLocalDefinitions(results),
            'localDefinitions.update',
            'localDefinitions.activate',
          ] as const)
        : row === 'class_macros'
          ? ([
              client.getLocalMacros(results),
              'localMacros.update',
              'localMacros.activate',
            ] as const)
          : ([
              client.getLocalTestClass(results),
              'localTestClass.update',
              'localTestClass.activate',
            ] as const);
  return {
    locked: { type: 'CLASS', name: className },
    lock: () => obj.lock({ className }, { analyse: analyseLock }),
    unlock: (handle) =>
      obj.unlock({ className }, handle, { analyse: analyseException }),
    read: (version) =>
      obj.read({ className }, version, { analyse: analyseException }),
    readBack: () =>
      obj.read({ className }, 'inactive', { analyse: analyseException }),
    update: (source, lockHandle) =>
      withAdtHeaders(context, update, (headers) =>
        obj.update(
          { className, transportRequest },
          { headers, source, lockHandle, analyse: analyseException },
        ),
      ),
    activate: () =>
      withAdtHeaders(context, activate, (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(className, 'CLAS/OC')],
          (analyse) => obj.activate({ className }, { headers, analyse }),
        ),
      ),
  };
}

/** The interface, as `UpdateInterface`. */
function interfaceRow(
  context: HandlerContext,
  interfaceName: string,
  transportRequest: string | undefined,
): RowCalls {
  const obj = createAdtClient(context.connection, context.logger).getInterface({
    ...resultsFor(interfaceDocuments),
    source: wireItself,
  });
  return {
    locked: { type: 'INTERFACE', name: interfaceName },
    lock: () => obj.lock({ interfaceName }, { analyse: analyseLock }),
    unlock: (handle) =>
      obj.unlock({ interfaceName }, handle, { analyse: analyseException }),
    read: (version) =>
      obj.read({ interfaceName }, version, { analyse: analyseException }),
    readBack: () =>
      obj.read({ interfaceName }, 'inactive', { analyse: analyseException }),
    update: (source, lockHandle) =>
      withAdtHeaders(context, 'interface.update', (headers) =>
        obj.update(
          { interfaceName, transportRequest },
          { headers, source, lockHandle, analyse: analyseException },
        ),
      ),
    checkBeforeWrite: (source) =>
      withAdtHeaders(context, 'interface.check', (headers) =>
        obj.check({ interfaceName, source }, 'inactive', {
          headers,
          analyse: analyseException,
        }),
      ),
    activate: () =>
      withAdtHeaders(context, 'interface.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(interfaceName, 'INTF/OI')],
          (analyse) => obj.activate({ interfaceName }, { headers, analyse }),
        ),
      ),
  };
}

/** The program, as `UpdateProgram`. */
function programRow(
  context: HandlerContext,
  programName: string,
  transportRequest: string | undefined,
): RowCalls {
  const obj = createOnPremAdtClient(
    context.connection,
    context.logger,
  ).getProgram({ ...resultsFor(programDocuments), source: wireItself });
  return {
    locked: { type: 'PROGRAM', name: programName },
    lock: () => obj.lock({ programName }, { analyse: analyseLock }),
    unlock: (handle) =>
      obj.unlock({ programName }, handle, { analyse: analyseException }),
    read: (version) =>
      obj.read({ programName }, version, { analyse: analyseException }),
    readBack: () =>
      obj.read({ programName }, 'inactive', { analyse: analyseException }),
    update: (source, lockHandle) =>
      withAdtHeaders(context, 'program.update', (headers) =>
        obj.update(
          { programName, transportRequest },
          { headers, source, lockHandle, analyse: analyseException },
        ),
      ),
    checkBeforeWrite: (source) =>
      withAdtHeaders(context, 'program.check', (headers) =>
        obj.check({ programName, source }, 'inactive', {
          headers,
          analyse: analyseException,
        }),
      ),
    activate: () =>
      withAdtHeaders(context, 'program.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(programName, 'PROG/P')],
          (analyse) => obj.activate({ programName }, { headers, analyse }),
        ),
      ),
  };
}

/** A program include, as `UpdateInclude`: no pre-write check. */
function includeRow(
  context: HandlerContext,
  includeName: string,
  transportRequest: string | undefined,
): RowCalls {
  const obj = createOnPremAdtClient(
    context.connection,
    context.logger,
  ).getInclude({ ...resultsFor(includeDocuments), source: wireItself });
  return {
    locked: { type: 'INCLUDE', name: includeName },
    lock: () => obj.lock({ includeName }, { analyse: analyseLock }),
    unlock: (handle) =>
      obj.unlock({ includeName }, handle, { analyse: analyseException }),
    read: (version) =>
      obj.read({ includeName }, version, { analyse: analyseException }),
    readBack: () =>
      obj.read({ includeName }, 'inactive', { analyse: analyseException }),
    update: (source, lockHandle) =>
      withAdtHeaders(context, 'include.update', (headers) =>
        obj.update(
          { includeName, transportRequest },
          { headers, source, lockHandle, analyse: analyseException },
        ),
      ),
    activate: () =>
      withAdtHeaders(context, 'include.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(includeName, 'PROG/I')],
          (analyse) => obj.activate({ includeName }, { headers, analyse }),
        ),
      ),
  };
}

/** A function group's include, as `UpdateFunctionInclude`. */
function functionIncludeRow(
  context: HandlerContext,
  functionGroupName: string,
  includeName: string,
  transportRequest: string | undefined,
): RowCalls {
  const obj = createAdtClient(
    context.connection,
    context.logger,
  ).getFunctionInclude({
    ...resultsFor(functionIncludeDocuments),
    source: wireItself,
  });
  const config = { functionGroupName, includeName };
  return {
    locked: { type: 'FUNCTION_INCLUDE', name: includeName },
    lock: () => obj.lock(config, { analyse: analyseLock }),
    unlock: (handle) =>
      obj.unlock(config, handle, { analyse: analyseException }),
    read: (version) => obj.read(config, version, { analyse: analyseException }),
    readBack: () => obj.read(config, 'inactive', { analyse: analyseException }),
    update: (source, lockHandle) =>
      withAdtHeaders(context, 'functionInclude.update', (headers) =>
        obj.update(
          { ...config, transportRequest },
          { headers, source, lockHandle, analyse: analyseException },
        ),
      ),
    activate: () =>
      withAdtHeaders(context, 'functionInclude.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(includeName, 'FUGR/I', functionGroupName)],
          (analyse) => obj.activate(config, { headers, analyse }),
        ),
      ),
  };
}

/**
 * The function module, as `UpdateFunctionModule`: its group check before the
 * lock, its check after the update, its long-polling `inactive` read as the
 * read back.
 */
function functionModuleRow(
  context: HandlerContext,
  functionGroupName: string,
  functionModuleName: string,
  transportRequest: string | undefined,
): RowCalls {
  const obj = createAdtClient(
    context.connection,
    context.logger,
  ).getFunctionModule({
    ...resultsFor(functionModuleDocuments),
    source: wireItself,
  });
  const config = { functionModuleName, functionGroupName };
  return {
    locked: { type: 'FUNCTION_MODULE', name: functionModuleName },
    groupCheck: () =>
      checkFunctionModuleGroup(context, functionGroupName, functionModuleName),
    lock: () => obj.lock(config, { analyse: analyseLock }),
    unlock: (handle) =>
      obj.unlock(config, handle, { analyse: analyseException }),
    read: (version) => obj.read(config, version, { analyse: analyseException }),
    readBack: () =>
      obj.read(config, 'inactive', {
        withLongPolling: true,
        analyse: analyseException,
      }),
    update: (source, lockHandle) =>
      withAdtHeaders(context, 'functionModule.update', (headers) =>
        obj.update(
          { ...config, transportRequest },
          { headers, source, lockHandle, analyse: analyseException },
        ),
      ),
    checkAfterWrite: () =>
      withAdtHeaders(context, 'functionModule.check', (headers) =>
        obj.check(config, undefined, { headers, analyse: analyseException }),
      ),
    activate: () =>
      withAdtHeaders(context, 'functionModule.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(functionModuleName, 'FUGR/FF', functionGroupName)],
          (analyse) => obj.activate(config, { headers, analyse }),
        ),
      ),
  };
}

/** The calls of the row `writable` names, its names upper-cased as the handlers do. */
function rowCalls(
  context: HandlerContext,
  writable: WritableInclude,
  transportRequest: string | undefined,
): RowCalls {
  const name = writable.lockTarget.name.toUpperCase();
  const group = (writable.lockTarget.group ?? '').toUpperCase();
  switch (writable.row) {
    case 'class_main':
      return classMain(context, name, transportRequest);
    case 'class_implementations':
    case 'class_definitions':
    case 'class_macros':
    case 'class_testclasses':
      return classLocal(context, writable.row, name, transportRequest);
    case 'interface':
      return interfaceRow(context, name, transportRequest);
    case 'program':
      return programRow(context, name, transportRequest);
    case 'program_include':
      return includeRow(context, name, transportRequest);
    case 'function_include':
      return functionIncludeRow(context, group, name, transportRequest);
    case 'function_module':
      return functionModuleRow(context, group, name, transportRequest);
  }
}

// ---------------------------------------------------------------------------
// The sequence.
// ---------------------------------------------------------------------------

/** The read back: its hash, or that it failed and SAP's answer. */
type ReadBack =
  | { source_hash: string }
  | { read_back: 'failed'; read_back_error: FailureEntry };

/** The function module's check after the PUT: nothing when it passed. */
interface CheckAfter {
  /** SAP's answer to the check, when it failed. */
  checkFailure?: FailureEntry;
}

/** What the steps under the lock end with. */
type Outcome =
  | { kind: 'refused'; refusal: LibRefusal }
  | {
      kind: 'written';
      written: AdtReading<XmlRead>;
      result: WrittenResult;
    };

/** A written call's fields: `PartialUpdateResult`, or its read back's failure. */
type WrittenResult = Omit<PartialUpdateResult, 'source_hash'> &
  CheckAfter &
  ReadBack;

const refused = (refusal: LibRefusal): StepResponse<Outcome> =>
  succeeded<Outcome>({ kind: 'refused', refusal }, 'partialUpdate');

/** The base T (spec §4 step 3), or why there is none to write over. */
async function readBase(
  calls: RowCalls,
  version: Version,
): Promise<StepResponse<string> | { refusal: LibRefusal }> {
  const first = await atStep('read', () => calls.read(version))();
  if (!first.ok) return first;
  const text = rawOf(first.getResult().value);
  if (version === 'inactive') return succeeded(text, 'partialUpdate');
  const inactive = await atStep('read', () => calls.read('inactive'))();
  if (!inactive.ok) return inactive;
  // Compared as received: SAP answers the active text when there is no
  // inactive version, so a difference is an inactive change.
  if (rawOf(inactive.getResult().value) !== text) {
    return { refusal: { code: 'inactive_version' } };
  }
  return succeeded(text, 'partialUpdate');
}

/**
 * Steps 3–8 under `lockHandle`: base, drift, merge, [check], write, [the
 * function module's check], read back.
 */
async function underLock(
  calls: RowCalls,
  input: PartialUpdateInput,
  lockHandle: string,
  checkBeforeWrite: boolean,
): Promise<StepResponse<Outcome>> {
  const base = await readBase(calls, input.version);
  if ('refusal' in base) return refused(base.refusal);
  if (!base.ok) return base;
  const text = base.getResult().value;

  const current = sourceHash(text);
  if (current !== input.sourceHash) {
    return refused({
      code: 'source_changed',
      version: input.version,
      source_hash: current,
    });
  }

  const merged = merge.applyEdits(text, input.edits);
  if (!('text' in merged)) return refused(merged);

  const check = calls.checkBeforeWrite;
  if (checkBeforeWrite && check !== undefined) {
    const checked = await atStep('check', () => check(merged.text))();
    if (!checked.ok) return checked;
  }

  const written = await atStep('update', () =>
    calls.update(merged.text, lockHandle),
  )();
  if (!written.ok) return written;

  // The PUT succeeded: from here on the call answers the write's success.
  // The function module's check that failed or threw is said beside it; the
  // read back still runs. A read back that failed or threw is said beside
  // it, without a hash, so the model reads again before its next change.
  const after = calls.checkAfterWrite;
  const checked: CheckAfter =
    after === undefined ? {} : await checkAfterOf(after);
  const readBack = await readBackOf(calls);
  return succeeded<Outcome>(
    {
      kind: 'written',
      written: written.getResult().value,
      result: {
        include: input.include,
        edits: merged.ranges,
        ...checked,
        ...readBack,
      },
    },
    'partialUpdate',
  );
}

/** A call after the PUT: its value, or its failure as the failure answers carry it. */
async function afterPut<T>(
  step: string,
  call: () => Promise<IAdtResponse<T, IAdtError>>,
): Promise<{ ok: true; value: T } | { ok: false; entry: FailureEntry }> {
  let answered: IAdtResponse<T, IAdtError>;
  try {
    answered = await call();
  } catch (thrown) {
    // A credential failure ends the call as it came, as everywhere.
    if (isCredentialFailure(thrown)) throw thrown;
    return { ok: false, entry: thrownEntry(thrown, step) };
  }
  if (!answered.ok) {
    return { ok: false, entry: failureEntry(answered.getError(), step) };
  }
  return { ok: true, value: answered.getResult().value };
}

/** The function module's check after the PUT: nothing, or that it failed and SAP's answer. */
async function checkAfterOf(
  check: () => Promise<IAdtResponse<unknown, IAdtError>>,
): Promise<CheckAfter> {
  const checked = await afterPut('check', check);
  return checked.ok ? {} : { checkFailure: checked.entry };
}

/** The read back's hash, or its failure as the failure answers carry it. */
async function readBackOf(calls: RowCalls): Promise<ReadBack> {
  const back = await afterPut('read back', () => calls.readBack());
  return back.ok
    ? { source_hash: sourceHash(rawOf(back.value)) }
    : { read_back: 'failed', read_back_error: back.entry };
}

/** A refusal as the tool's answer, with what an unlock left held. */
function refusedAnswer(
  refusal: LibRefusal,
  cleanup: Cleanup | undefined,
): McpResult {
  const kept = safeCleanup(cleanup);
  if (kept === undefined) return refusalAnswer(refusal);
  const fields: AnswerObject = { ...refusalFields(refusal), cleanup: kept };
  return {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify(fields) }],
  };
}

/**
 * What runs before any request: a refusal, or the row to write. The row's
 * clients are built inside `answer()` (`rowCalls`), so a client that cannot
 * be built (a program row on a cloud connection) is answered, not thrown.
 */
function beforeAnyRequest(
  context: HandlerContext,
  input: PartialUpdateInput,
): { refused: McpResult } | { writable: WritableInclude } {
  const legacy = legacyRefusal(context);
  if (legacy !== undefined) return { refused: legacy };
  if (input.edits.length === 0) {
    return { refused: refusalAnswer({ code: 'edits_empty' }) };
  }
  const writable = writableIncludeOf(input.object, input.include);
  if ('code' in writable) return { refused: refusalAnswer(writable) };
  return { writable };
}

type Keep = (
  outcome: StepResponse<Outcome>,
) => StepResponse<AdtReading<XmlRead>>;

/**
 * One call through `answer()`: `steps` runs the requests and hands the
 * outcome to `keep`; a refusal it holds is answered as lib's, a write as the
 * write's projection with the partial update's fields beside it.
 */
async function answered(
  tool: string,
  input: PartialUpdateInput,
  steps: (keep: Keep) => Promise<StepResponse<AdtReading<XmlRead>>>,
): Promise<McpResult> {
  const detail = input.detail ?? 'terse';
  let refusal:
    | { refusal: LibRefusal; cleanup: Cleanup | undefined }
    | undefined;
  let result: WrittenResult | undefined;
  const keep: Keep = (outcome) => {
    if (!outcome.ok) return outcome;
    const value = outcome.getResult().value;
    if (value.kind === 'refused') {
      refusal = { refusal: value.refusal, cleanup: cleanupOf(outcome) };
      // Never rendered: the refusal is answered instead.
      return failed({ origin: 'refusal', message: value.refusal.code });
    }
    result = value.result;
    return succeeded(value.written, 'partialUpdate', cleanupOf(outcome));
  };
  const reply = await answer(
    {
      tool,
      detail,
      beside: () =>
        result === undefined
          ? undefined
          : {
              include: result.include,
              edits: result.edits.map((e) => ({ ...e })),
              ...(result.checkFailure === undefined
                ? {}
                : { check: 'failed', check_error: result.checkFailure }),
              ...('source_hash' in result
                ? { source_hash: result.source_hash }
                : {
                    read_back: result.read_back,
                    read_back_error: result.read_back_error,
                  }),
            },
    },
    () => steps(keep),
    project(detail, terseWrite),
  );
  return refusal === undefined
    ? reply
    : refusedAnswer(refusal.refusal, refusal.cleanup);
}

/**
 * The partial update under its own lock (spec §4): [group check] → lock →
 * base read(s) → drift → merge → [check] → write → read back → unlock →
 * [activate].
 */
export async function updateOwnLocked(
  context: HandlerContext,
  input: PartialUpdateInput,
  activate: boolean,
): Promise<McpResult> {
  const before = beforeAnyRequest(context, input);
  if ('refused' in before) return before.refused;
  return answered('UpdateSourcePart', input, async (keep) => {
    const calls = rowCalls(context, before.writable, input.transportRequest);
    if (calls.groupCheck !== undefined) {
      const checked = await calls.groupCheck();
      if (!checked.ok) return checked;
    }
    const outcome = await withLock(
      () => calls.lock(),
      (lockHandle) => underLock(calls, input, lockHandle, activate),
      (lockHandle) => calls.unlock(lockHandle),
      calls.locked,
    );
    const written = keep(outcome);
    if (!written.ok || !activate) return written;
    return carryCleanup(
      written,
      atStep('activate', () => calls.activate()),
    );
  });
}

/**
 * The partial update under the model's lock (spec §8): [group check] → base
 * read(s) → drift → merge → write → read back, the write with `lockHandle`;
 * no lock, no unlock, no check, no activation.
 */
export async function updateUnderHandle(
  context: HandlerContext,
  input: PartialUpdateInput,
  lockHandle: string,
): Promise<McpResult> {
  const before = beforeAnyRequest(context, input);
  if ('refused' in before) return before.refused;
  return answered('HandlerUpdatePartial', input, async (keep) => {
    const { checkAfterWrite: _check, ...calls } = rowCalls(
      context,
      before.writable,
      input.transportRequest,
    );
    if (calls.groupCheck !== undefined) {
      const checked = await calls.groupCheck();
      if (!checked.ok) return checked;
    }
    return keep(await underLock(calls, input, lockHandle, false));
  });
}
