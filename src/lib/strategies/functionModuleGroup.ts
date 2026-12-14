/**
 * A function module addressed through a function group: the group checked
 * against the module's own metadata before anything else is sent (#2).
 *
 * SAP ignores the group segment of a function module's address: a read,
 * a lock, a write and an unlock through `/functions/groups/<B>/fmodules/<M>`
 * reach the module `M` whichever group `B` names (measured on premise,
 * 2026-11-04: the module of group A read, locked, written and unlocked
 * through group B's address). The one place SAP states the group holding
 * the module is the metadata document's `adtcore:containerRef` — the lock
 * result, the source and the write's answer name none. So every path that
 * addresses an existing module through a group reads that document first
 * (one `GET`) and goes on only when its `adtcore:containerRef` names the
 * group the caller gave.
 *
 * **What the check answers.**
 * - The group matches: the metadata read, so a path whose answer is that
 *   document (`GetFunctionModule`, part `metadata`) answers it without a
 *   second request.
 * - The group differs, or the document names no group: a refusal of ours
 *   (`origin: 'refusal'`, code {@link FUNCTION_GROUP_MISMATCH}, step
 *   {@link GROUP_CHECK_STEP}) naming the group SAP states; nothing else is
 *   sent.
 * - The metadata read failed: SAP's answer as it came, with the step and
 *   SAP's T100 key, and nothing else is sent. A module that does not exist
 *   is answered so: its metadata read answers `404`
 *   `ExceptionResourceNotFound` keyed `FL 110`, whatever group the address
 *   names (measured on premise, 2026-11-05) — SAP's refusal, never a group
 *   mismatch, and not reworded. The `500` keyed `SY 530` a missing module's
 *   *source* read answers on premise is not met: the check reads the
 *   metadata before any source.
 *
 * The check reads the working area (`version=workingArea`, measured on
 * premise to answer a module that exists only inactive): a module saved and
 * not yet activated is checked like an active one. A read at a version the
 * caller names (`GetFunctionModule`) checks at that version, so every read
 * it sends states the version asked. A group that does not
 * exist is no exception: SAP answers the module's metadata through it, and
 * the group it states differs (measured).
 */

import { utilDocuments } from '@mcp-abap-adt/adt-clients';
import { analyseException, utilSearchHits } from '@mcp-abap-adt/adt-strategies';
import type {
  AdtModernVariant,
  AdtSearchTypeOf,
  IAdtError,
  IAdtFailure,
  IAdtResponse,
} from '@mcp-abap-adt/interfaces-adt';
import type { IServerAdtClient } from '../adtClientContract';
import type { AdtCodes } from '../adtProjections';
import { runPhase, withSequentialFallback } from '../batch/phases';
import { createAdtClient } from '../clients';
import type { HandlerContext } from '../handlers/interfaces';
import type { ReadVersion } from '../handlers/readVersion';
import {
  attr,
  child,
  childAt,
  type XmlList,
  type XmlNode,
  type XmlRead,
} from '../xml/tree';
import { readFunctionModuleMetadata } from './metadataReads';
import { type AdtReading, parseStructure } from './reading';
import { withStep } from './step';
import {
  failed,
  type StepError,
  type StepResponse,
  succeeded,
} from './stepResponse';

/** The step a group check's failure arose at. */
export const GROUP_CHECK_STEP = 'check function group';

/** The code of the refusal: the module is not in the group given. */
export const FUNCTION_GROUP_MISMATCH = 'FUNCTION_GROUP_MISMATCH';

/** The version the check reads when the read is not the answer itself. */
const CHECKED_VERSION: ReadVersion = 'workingArea';

/**
 * The name of the group the metadata document states: the root
 * `fmodule:abapFunctionModule`'s `adtcore:containerRef`'s `adtcore:name`,
 * upper-cased; `undefined` when the document states none.
 */
export function statedGroupOf(document: string): string | undefined {
  const root = child(parseStructure(document), 'fmodule:abapFunctionModule');
  const name = attr(childAt(root, 'adtcore:containerRef', '@'), 'adtcore:name');
  return name === undefined || name === '' ? undefined : name.toUpperCase();
}

/** The refusal of a module addressed through a group that does not hold it. */
function mismatch(
  group: string,
  module: string,
  stated: string | undefined,
): IAdtError {
  return {
    origin: 'refusal',
    code: FUNCTION_GROUP_MISMATCH,
    message:
      stated === undefined
        ? `The metadata of function module ${module} names no function group, so function group ${group} cannot be confirmed to hold it; only function module metadata was read; nothing else was sent.`
        : `Function module ${module} is in function group ${stated}, not in ${group}; only function module metadata was read; nothing else was sent.`,
  };
}

/**
 * The group check on `client`: one metadata read of `module` through
 * `group` at `version` (the working area unless the read is the answer),
 * answered as the module comment says.
 */
export async function checkFunctionModuleGroupOn(
  client: IServerAdtClient,
  group: string,
  module: string,
  version: ReadVersion = CHECKED_VERSION,
): Promise<StepResponse<AdtReading<string>>> {
  const functionGroupName = group.trim().toUpperCase();
  const functionModuleName = module.trim().toUpperCase();
  return inGroupStated(
    await readFunctionModuleMetadata(
      client,
      { functionModuleName, functionGroupName },
      version,
    ),
    functionGroupName,
    functionModuleName,
  );
}

/**
 * The verdict on a metadata read of `module` sent through `group`
 * (`readFunctionModuleMetadata`): the read itself when its document names
 * `group`, the refusal when it names another or none, SAP's failure as it
 * came — each failure with {@link GROUP_CHECK_STEP}.
 */
export function inGroupStated(
  read: IAdtResponse<AdtReading<string>, IAdtError>,
  group: string,
  module: string,
): StepResponse<AdtReading<string>> {
  const functionGroupName = group.trim().toUpperCase();
  const functionModuleName = module.trim().toUpperCase();
  if (!read.ok) {
    return failed(withStep(read.getError(), GROUP_CHECK_STEP), 'groupCheck');
  }
  const stated = statedGroupOf(read.getResult().value.raw);
  if (stated !== functionGroupName) {
    return failed(
      withStep(
        mismatch(functionGroupName, functionModuleName, stated),
        GROUP_CHECK_STEP,
      ),
      'groupCheck',
    );
  }
  return read;
}

/** The group check on the context's client (`checkFunctionModuleGroupOn`). */
export function checkFunctionModuleGroup(
  context: HandlerContext,
  group: string,
  module: string,
  version?: ReadVersion,
): Promise<StepResponse<AdtReading<string>>> {
  return checkFunctionModuleGroupOn(
    createAdtClient(context.connection, context.logger),
    group,
    module,
    version,
  );
}

/**
 * `then`, sent only after the group check on `client` passed (at `version`
 * when the path reads at one, else the working area): the check's failure
 * as it is otherwise.
 */
export async function inCheckedGroupOn<T>(
  client: IServerAdtClient,
  group: string,
  module: string,
  then: () => Promise<IAdtResponse<T, IAdtError>>,
  version?: ReadVersion,
): Promise<IAdtResponse<T, IAdtError>> {
  const checked = await checkFunctionModuleGroupOn(
    client,
    group,
    module,
    version,
  );
  if (!checked.ok) return checked;
  return then();
}

/** `then`, after the group check on the context's client (`inCheckedGroupOn`). */
export function inCheckedGroup<T>(
  context: HandlerContext,
  group: string,
  module: string,
  then: () => Promise<IAdtResponse<T, IAdtError>>,
): Promise<IAdtResponse<T, IAdtError>> {
  return inCheckedGroupOn(
    createAdtClient(context.connection, context.logger),
    group,
    module,
    then,
  );
}

/** The code of a function module reference in a group activation. */
const MODULE_CODE: AdtCodes<'FUGR/FF'> = 'FUGR/FF';

/** A reference of a group activation or list: its code, name and parent. */
export interface ModuleReference {
  readonly type: string;
  readonly name: string;
  readonly parentName?: string;
}

/** A function module reference: one naming its group. */
type ModuleInGroup = ModuleReference & { readonly parentName: string };

/** Whether `reference` is a function module reference naming its group. */
function isModuleInGroup(
  reference: ModuleReference,
): reference is ModuleInGroup {
  return reference.type === MODULE_CODE && reference.parentName !== undefined;
}

/** The group checks of `modules`, one read after another (see `checkModuleReferences`). */
async function checkOneByOne(
  context: HandlerContext,
  modules: readonly ModuleInGroup[],
): Promise<IAdtFailure<StepError> | undefined> {
  for (const reference of modules) {
    const checked = await checkFunctionModuleGroup(
      context,
      reference.parentName,
      reference.name,
    );
    if (!checked.ok) return checked;
  }
  return undefined;
}

/**
 * The group checks of `modules` in ADT batch envelopes: every metadata read
 * is independent of the others, so they go together, in consecutive
 * envelopes (`runPhase`: the consumer's bound counted in parts, else one). Each envelope's answers are
 * judged in the references' order, as the sequential version judges them:
 * the first failure is the answer (a module that does not exist is its
 * `404` part, beside the others' `200`s), and no later envelope is sent; a
 * read that threw is thrown at its place.
 */
async function checkInEnvelopes(
  context: HandlerContext,
  modules: readonly ModuleInGroup[],
): Promise<IAdtFailure<StepError> | undefined> {
  const results = await runPhase(
    context,
    modules,
    (reference, connection) =>
      checkFunctionModuleGroupOn(
        createAdtClient(connection, context.logger),
        reference.parentName,
        reference.name,
      ),
    // An envelope holding a failure is the answer: no later one is sent.
    { after: (_, answered) => answered.some((r) => !r.ok || !r.value.ok) },
  );
  for (const result of results) {
    if (!result.ok) throw result.error;
    if (!result.value.ok) return result.value;
  }
  return undefined;
}

/**
 * The group check of every function module reference among `references`
 * (each naming its group in `parentName`), one metadata read each: the
 * first failure in their order; `undefined` when every module is in the
 * group its reference names. Two or more modules are read in ADT batch
 * envelopes (`checkInEnvelopes`), every one of them read even after a
 * failure in the same envelope; one module is its one read, sent as itself;
 * a destination with no communication batch reads them one after another,
 * nothing after the first failure.
 */
export async function checkModuleReferences(
  context: HandlerContext,
  references: readonly ModuleReference[],
): Promise<IAdtFailure<StepError> | undefined> {
  const modules = references.filter(isModuleInGroup);
  if (modules.length < 2) return checkOneByOne(context, modules);
  return withSequentialFallback(
    context,
    () => checkInEnvelopes(context, modules),
    () => checkOneByOne(context, modules),
  );
}

/** The step a group search's failure arose at. */
export const GROUP_SEARCH_STEP = 'find function group';

/** The code of the refusal: the repository search names no such module. */
export const FUNCTION_MODULE_NOT_FOUND = 'FUNCTION_MODULE_NOT_FOUND';

/** The address segment before a function module's group in its ADT URI. */
const GROUPS_SEGMENT = '/functions/groups/';

/**
 * The group a function module hit's ADT URI names —
 * `…/functions/groups/<group>/fmodules/<module>` —, upper-cased and
 * decoded; `undefined` when the URI is not one. Plain code, no pattern.
 */
export function groupOfModuleUri(uri: string): string | undefined {
  const at = uri.indexOf(GROUPS_SEGMENT);
  if (at < 0) return undefined;
  const rest = uri.slice(at + GROUPS_SEGMENT.length);
  const end = rest.indexOf('/');
  if (end <= 0 || !rest.slice(end).startsWith('/fmodules/')) return undefined;
  return decodeURIComponent(rest.slice(0, end)).toUpperCase();
}

/**
 * The function group holding `module`, as SAP's repository search names it:
 * one quick search for the module's exact name with the function module
 * search name (`FUNC`, its code `FUGR/FF`). The quick search matches the name as given — a name
 * without `*` finds that name alone (measured on premise, 2026-12-14) —, and
 * a hit's URI names the group (`groupOfModuleUri`). SAP's failure as it
 * came; a refusal of ours, {@link FUNCTION_MODULE_NOT_FOUND}, when the
 * search names no function module of that name. Every failure carries
 * {@link GROUP_SEARCH_STEP}.
 */
export async function searchedGroupOn(
  client: IServerAdtClient,
  module: string,
): Promise<StepResponse<string>> {
  const name = module.trim().toUpperCase();
  const answered = await client
    .getUtils({ ...utilDocuments, search: utilSearchHits })
    .search(
      { query: name, objectType: MODULE_SEARCH_TYPE },
      {
        analyse: analyseException,
      },
    );
  if (!answered.ok) {
    return failed(
      withStep(answered.getError(), GROUP_SEARCH_STEP),
      'groupSearch',
    );
  }
  for (const hit of answered.getResult().value) {
    if (hit.name.toUpperCase() !== name || hit.uri === undefined) continue;
    const group = groupOfModuleUri(hit.uri);
    if (group !== undefined) return succeeded(group, 'groupSearch');
  }
  return failed(
    withStep(
      {
        origin: 'refusal',
        code: FUNCTION_MODULE_NOT_FOUND,
        message: `SAP's repository search names no function module ${name}, so its function group is not known; only the search was sent. Give the module's function group, or check the name.`,
      },
      GROUP_SEARCH_STEP,
    ),
    'groupSearch',
  );
}

/**
 * The search name of a function module: `FUNC`, the alias of its code
 * `FUGR/FF` in the object types list of every variant.
 */
const MODULE_SEARCH_TYPE: AdtSearchTypeOf<AdtModernVariant> = 'FUNC';

/** The group search on the context's client (`searchedGroupOn`). */
export function searchedGroup(
  context: HandlerContext,
  module: string,
): Promise<StepResponse<string>> {
  return searchedGroupOn(
    createAdtClient(context.connection, context.logger),
    module,
  );
}

/**
 * The group of a function module the caller named: `given` when it is
 * stated (not blank), else the one the repository search names
 * (`searchedGroup`). A tool that takes a function module takes it with or
 * without its group: the group the caller gives is checked against the
 * module's metadata as before; the group the search names is SAP's own.
 */
export async function moduleGroupOf(
  context: HandlerContext,
  module: string,
  given: string | undefined,
): Promise<StepResponse<string>> {
  if (given !== undefined && given.trim() !== '') {
    return succeeded(given.trim().toUpperCase(), 'groupGiven');
  }
  return searchedGroup(context, module);
}

/**
 * A function module's name as a tool takes it, `GROUP|MODULE` or the module
 * alone: its group (`undefined` when the name gives none) and its module.
 * More than one `|`, or an empty part, is not a module name: `undefined`.
 */
export function splitModuleName(
  name: string,
): { readonly group: string | undefined; readonly module: string } | undefined {
  const parts = name.split('|');
  if (parts.length === 1) {
    const module = parts[0]?.trim() ?? '';
    return module === '' ? undefined : { group: undefined, module };
  }
  const [group, module] = parts;
  if (parts.length !== 2 || !group?.trim() || !module?.trim()) return undefined;
  return { group: group.trim(), module: module.trim() };
}

/**
 * `GROUP|MODULE` for a function module named with or without its group: as
 * given when it names one, else with the group the repository search names.
 */
export async function groupedModuleName(
  context: HandlerContext,
  name: string,
): Promise<StepResponse<string>> {
  const split = splitModuleName(name);
  if (split === undefined) return succeeded(name, 'groupGiven');
  const group = await moduleGroupOf(context, split.module, split.group);
  if (!group.ok) return group;
  return succeeded(
    `${group.getResult().value}|${split.module.toUpperCase()}`,
    'groupGiven',
  );
}

/**
 * `args` with a function module's `object_name` named `GROUP|MODULE`: as
 * given unless `isModule` and the name gives no group, else with the group
 * the repository search names (`groupedModuleName`). The search's failure
 * as it came.
 */
export async function withModuleGroup<
  A extends { readonly object_name: string },
>(
  context: HandlerContext,
  args: A,
  isModule: boolean,
): Promise<StepResponse<A>> {
  if (!isModule || args.object_name.includes('|')) {
    return succeeded(args, 'groupGiven');
  }
  const named = await groupedModuleName(context, args.object_name);
  if (!named.ok) return named;
  return succeeded(
    { ...args, object_name: named.getResult().value },
    'groupGiven',
  );
}

/**
 * `args` with `function_group_name` stated: as given when the caller named
 * the group, else the group the repository search names for `module` (one
 * search, `moduleGroupOf`). Without a module name nothing is searched:
 * `args` as given, for the tool's own refusal.
 */
export async function withFunctionGroupName<
  A extends { readonly function_group_name?: string | undefined },
>(
  context: HandlerContext,
  args: A,
  module: string | undefined,
): Promise<StepResponse<A>> {
  if (args.function_group_name?.trim() || !module?.trim()) {
    return succeeded(args, 'groupGiven');
  }
  const found = await moduleGroupOf(context, module, undefined);
  if (!found.ok) return found;
  return succeeded(
    { ...args, function_group_name: found.getResult().value },
    'groupGiven',
  );
}
