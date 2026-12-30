/**
 * Writing test classes into the include that holds them, for a tool: lock the
 * object that owns the include, write, unlock, activate — one call.
 *
 * Three owners, three includes:
 * - a class's `testclasses` include, under the class's lock
 *   (`getLocalTestClass()`);
 * - a report's test include, a standalone `PROG/I` under its own lock
 *   (`getInclude()`);
 * - a function group's test include, under its own lock
 *   (`getFunctionInclude()`).
 *
 * The include's name is derived, never asked for: a report's is
 * `<report>_T99`, a function group's `L<group>T99`.
 */

import {
  classDocuments,
  functionIncludeDocuments,
  includeDocuments,
  programDocuments,
  wireItself,
} from '@mcp-abap-adt/adt-clients';
import { buildObjectUri } from '@mcp-abap-adt/adt-clients/core';
import type {
  AdtModernVariant,
  IAdtError,
  IAdtGroupActivationReference,
  IAdtResponse,
} from '@mcp-abap-adt/interfaces-adt';
import type { IServerAdtClient } from '../../../lib/adtClientContract';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { createAdtClient, createOnPremAdtClient } from '../../../lib/clients';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { asciiUpper } from '../../../lib/plainText';
import { analyseException } from '../../../lib/readings';
import {
  abapStatementsOf,
  includeOfStatement,
} from '../../../lib/strategies/abapIncludeStatement';
import { activationRouteOf } from '../../../lib/strategies/activationEndpoint';
import { judgedActivation } from '../../../lib/strategies/activationJudged';
import {
  awaitActivationRun,
  isRefusal,
} from '../../../lib/strategies/activationRun';
import { analyseLock } from '../../../lib/strategies/lockAnswer';
import { packageRefNameOf } from '../../../lib/strategies/metadataFields';
import type { AdtReading } from '../../../lib/strategies/reading';
import { ourUtils, resultsFor } from '../../../lib/strategies/resultSets';
import {
  failedWith,
  sequence,
  succeededWith,
} from '../../../lib/strategies/sequence';
import { atStep } from '../../../lib/strategies/step';
import { carryCleanup, withLock } from '../../../lib/strategies/withLock';
import type { XmlRead } from '../../../lib/xml/tree';

type Answer = IAdtResponse<AdtReading<XmlRead>, IAdtError>;

export function programTestInclude(programName: string): string {
  return `${programName.toUpperCase()}_T99`;
}

/**
 * A function group's includes are named after its main program, `SAPL<group>`,
 * with `SAPL` shortened to `L` — and a namespace stays in front: the group
 * `/NS/GROUP` has the main program `/NS/SAPLGROUP` and the includes
 * `/NS/LGROUP…`.
 */
export function functionGroupTestInclude(functionGroupName: string): string {
  const name = functionGroupName.toUpperCase();
  const namespaced = namespaceOf(name);
  return namespaced
    ? `${namespaced.namespace}L${namespaced.rest}T99`
    : `L${name}T99`;
}

/**
 * A namespaced name split into its namespace and the rest: `/NS/NAME` is
 * `/NS/` and `NAME`. `undefined` for a name with no namespace — one not
 * starting with `/`, or with an empty namespace or nothing after it.
 */
function namespaceOf(
  name: string,
): { namespace: string; rest: string } | undefined {
  if (!name.startsWith('/')) return undefined;
  const closing = name.indexOf('/', 1);
  if (closing <= 1 || closing === name.length - 1) return undefined;
  return {
    namespace: name.slice(0, closing + 1),
    rest: name.slice(closing + 1),
  };
}

/**
 * Whether a report's source pulls `includeName` in: a statement
 * `INCLUDE <name>` (or `… IF FOUND`) naming it, the keywords in any case,
 * over one line or several — statements split at the period outside
 * comments and literals, as ABAP splits them.
 */
export function pullsInclude(source: string, includeName: string): boolean {
  const wanted = asciiUpper(includeName);
  return abapStatementsOf(source).some(
    (statement) => includeOfStatement(statement) === wanted,
  );
}

/** Write (or, with an empty source, clear) a class's test classes, and activate. */
export async function writeClassTests(
  context: HandlerContext,
  className: string,
  source: string,
  transportRequest?: string,
): Promise<Answer> {
  const name = className.toUpperCase();
  const tests = createAdtClient(
    context.connection,
    context.logger,
  ).getLocalTestClass(resultsFor(classDocuments));
  const written = await withLock(
    () => tests.lock({ className: name }, { analyse: analyseLock }),
    atStep('update', (lockHandle) =>
      withAdtHeaders(context, 'localTestClass.update', (headers) =>
        tests.update(
          { className: name, transportRequest },
          { headers, source, lockHandle, analyse: analyseException },
        ),
      ),
    ),
    (lockHandle) =>
      tests.unlock({ className: name }, lockHandle, {
        analyse: analyseException,
      }),
    { type: 'CLASS', name },
  );
  if (!written.ok) return written;
  return carryCleanup(
    written,
    atStep('activate', () =>
      withAdtHeaders(context, 'localTestClass.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(name, 'CLAS/OC')],
          (analyse) =>
            tests.activate({ className: name }, { headers, analyse }),
        ),
      ),
    ),
  );
}

/**
 * Write a report's test classes into its test include and activate both.
 *
 * With `create`, the include is created first — in the report's package — and
 * the report gains an `INCLUDE` of it unless its source already has one. ADT
 * adds nothing to a report on its own (it does for a function group).
 */
export async function writeProgramTests(
  context: HandlerContext,
  programName: string,
  source: string,
  options: { create: boolean; transportRequest?: string | undefined },
): Promise<Answer> {
  // A report's test include is created, changed and activated on premise
  // only: only that table lists those operations for `PROG/P` and `PROG/I`.
  const client = createOnPremAdtClient(context.connection, context.logger);
  const program = client.getProgram(resultsFor(programDocuments));
  const include = client.getInclude(resultsFor(includeDocuments));
  const name = programName.toUpperCase();
  const includeName = programTestInclude(name);
  const transportRequest = options.transportRequest;

  if (options.create) {
    const metadata = await atStep('read program metadata', () =>
      program.readMetadata(
        { programName: name },
        { version: 'workingArea', analyse: analyseException },
      ),
    )();
    if (!metadata.ok) return metadata;
    const created = await atStep('create include', () =>
      withAdtHeaders(context, 'include.create', (headers) =>
        include.create(
          {
            includeName,
            packageName: packageRefNameOf(metadata.getResult().value.raw),
            description: `ABAP Unit tests of ${name}`,
            transportRequest,
          },
          { headers, analyse: analyseException },
        ),
      ),
    )();
    if (!created.ok) return created;
  }

  const written = await withLock(
    () => include.lock({ includeName }, { analyse: analyseLock }),
    atStep('update', (lockHandle) =>
      withAdtHeaders(context, 'include.update', (headers) =>
        include.update(
          { includeName, transportRequest },
          { headers, source, lockHandle, analyse: analyseException },
        ),
      ),
    ),
    (lockHandle) =>
      include.unlock({ includeName }, lockHandle, {
        analyse: analyseException,
      }),
    { type: 'INCLUDE', name: includeName },
  );
  if (!written.ok) return written;

  // Activate the include, then the report — as one step after the write, so a
  // lock the write could not release still reaches the caller.
  const activateBoth = () =>
    sequence(
      atStep('activate include', () =>
        withAdtHeaders(context, 'include.activate', (headers) =>
          judgedActivation(
            context,
            [buildObjectUri(includeName, 'PROG/I')],
            (analyse) =>
              include.activate({ includeName }, { headers, analyse }),
          ),
        ),
      ),
      atStep('activate program', () =>
        withAdtHeaders(context, 'program.activate', (headers) =>
          judgedActivation(
            context,
            [buildObjectUri(name, 'PROG/P')],
            (analyse) =>
              program.activate({ programName: name }, { headers, analyse }),
          ),
        ),
      ),
    );

  return carryCleanup(written, async (): Promise<Answer> => {
    if (!options.create) return activateBoth();
    // Read and write the report under one lock: a source read before the lock
    // and written after it would overwrite whatever was saved in between.
    const linked = await withLock(
      () => program.lock({ programName: name }, { analyse: analyseLock }),
      async (lockHandle): Promise<Answer> => {
        const current = await atStep('read program', () =>
          program.read({ programName: name }, 'inactive', {
            analyse: analyseException,
          }),
        )();
        if (!current.ok) return current;
        const reportSource = current.getResult().value.raw;
        if (pullsInclude(reportSource, includeName)) {
          return current;
        }
        return atStep('update program', () =>
          withAdtHeaders(context, 'program.update', (headers) =>
            program.update(
              { programName: name, transportRequest },
              {
                headers,
                source: `${reportSource.trimEnd()}\n\nINCLUDE ${includeName.toLowerCase()}.\n`,
                lockHandle,
                analyse: analyseException,
              },
            ),
          ),
        )();
      },
      (lockHandle) =>
        program.unlock({ programName: name }, lockHandle, {
          analyse: analyseException,
        }),
      { type: 'PROGRAM', name },
    );
    if (!linked.ok) return linked;
    return carryCleanup(linked, activateBoth);
  });
}

/**
 * Write a function group's test classes into its test include and activate
 * the include, the group and its main program together. With `create`, the
 * include is created first;
 * ADT adds its `INCLUDE` to the group's main program by itself.
 */
export async function writeFunctionGroupTests(
  context: HandlerContext,
  functionGroupName: string,
  source: string,
  options: { create: boolean; transportRequest?: string | undefined },
): Promise<Answer> {
  const client = createAdtClient(context.connection, context.logger);
  const include = client.getFunctionInclude(
    resultsFor(functionIncludeDocuments),
  );
  const groupName = functionGroupName.toUpperCase();
  const includeName = functionGroupTestInclude(groupName);
  const target = { functionGroupName: groupName, includeName };
  const transportRequest = options.transportRequest;

  if (options.create) {
    const created = await atStep('create include', () =>
      withAdtHeaders(context, 'functionInclude.create', (headers) =>
        include.create(
          {
            ...target,
            description: `ABAP Unit tests of ${groupName}`,
            transportRequest,
          },
          { headers, analyse: analyseException },
        ),
      ),
    )();
    if (!created.ok) return created;
  }

  const written = await withLock(
    () => include.lock(target, { analyse: analyseLock }),
    atStep('update', (lockHandle) =>
      withAdtHeaders(context, 'functionInclude.update', (headers) =>
        include.update(
          { ...target, transportRequest },
          { headers, source, lockHandle, analyse: analyseException },
        ),
      ),
    ),
    (lockHandle) =>
      include.unlock(target, lockHandle, { analyse: analyseException }),
    { type: 'FUNCTION_INCLUDE', name: includeName },
  );
  if (!written.ok) return written;

  return carryCleanup(
    written,
    atStep('activate', () =>
      activateWithMainProgram(context, client, groupName, includeName),
    ),
  );
}

/**
 * The group's main program, `SAPL<group>` — a namespace stays in front:
 * `/NS/GROUP` has `/NS/SAPLGROUP`.
 */
export function functionGroupMainProgram(functionGroupName: string): string {
  const name = functionGroupName.toUpperCase();
  const namespaced = namespaceOf(name);
  return namespaced
    ? `${namespaced.namespace}SAPL${namespaced.rest}`
    : `SAPL${name}`;
}

/**
 * Activate the test include, the group and its main program in one run.
 *
 * Writing the test include regenerates the main program with the `INCLUDE`
 * added, inactive. Activating the group alone, with the pre-audit, is
 * answered `200` with the inactive list instead of an activation — a
 * document `analyseActivation` does not read, so it passed as a success —
 * and the main program stayed inactive: ABAP Unit then found no test class
 * (measured on premise, BASIS 816, 2026-10-12). The three go in one
 * activation without the pre-audit, as Eclipse activates the list it was
 * shown, on the endpoint the system's capability map picks
 * (fr0ster/mcp-abap-adt#351): the run where it reads `activation/runs`
 * served — accepted, not done, so its results are read
 * before answering — else the one `POST /sap/bc/adt/activation`
 * (SAP_BASIS 751, 7.40), judged by `analyseActivation`.
 */
async function activateWithMainProgram(
  context: HandlerContext,
  client: IServerAdtClient,
  groupName: string,
  includeName: string,
): Promise<Answer> {
  // The inactive list read after a silent results checklist is judged on
  // the wire as it came (`stillInactiveAmong`).
  const utils = client.getUtils({ ...ourUtils, inactive: wireItself });
  const mainProgram = functionGroupMainProgram(groupName);
  // Which endpoint: the system's capability map; no discovery read here.
  if (activationRouteOf(context) === 'classic') {
    return withAdtHeaders(context, 'utils.activateObjects', (headers) =>
      judgedActivation(
        context,
        [
          buildObjectUri(includeName, 'FUGR/I', groupName),
          buildObjectUri(groupName, 'FUGR/F'),
          buildObjectUri(mainProgram, 'FUGR/I', groupName),
        ],
        (analyse) =>
          utils.activateObjects(
            [
              { type: 'FUGR/I', name: includeName, parentName: groupName },
              { type: 'FUGR/F', name: groupName },
              { type: 'FUGR/I', name: mainProgram, parentName: groupName },
            ],
            false,
            { headers, analyse },
          ),
      ),
    );
  }
  // The group the run activates, and the references its messages name.
  const group: IAdtGroupActivationReference<AdtModernVariant>[] = [
    { type: 'FUGR/I', name: includeName, parentName: groupName },
    { type: 'FUGR/F', name: groupName },
    { type: 'FUGR/I', name: mainProgram, parentName: groupName },
  ];
  const started = await withAdtHeaders(
    context,
    'utils.activateObjectsGroup',
    (headers) =>
      utils.activateObjectsGroup(group, false, {
        headers,
        analyse: analyseException,
      }),
  );
  if (!started.ok) return started;
  // Long polls back to back, no timer of ours: the server holds each one
  // until the run ends.
  const outcome = await awaitActivationRun(
    utils,
    started.getResult().value,
    analyseException,
    group.map((object) => ({
      name: object.name,
      type: object.type,
      uri: buildObjectUri(object.name, object.type, object.parentName),
    })),
  );
  // Reading the run failed: the method's error as it is, with its step.
  if (outcome.failure !== undefined) return failedWith(outcome.failure);
  if (outcome.runId === '') {
    // Not SAP's refusal: the start answered no run id, so no run was read.
    // Said as a failure on our side (the outcome's own words), never dressed
    // as SAP's answer.
    throw new Error(outcome.messages.map((m) => m.text).join('; '));
  }
  // A silent results checklist with the run's references still listed: not
  // activated, those entries named.
  if (outcome.stillInactive !== undefined && outcome.stillInactive.length > 0)
    return failedWith({
      origin: 'refusal',
      message: `Activation run ${outcome.runId} finished without activating: the inactive list still names ${outcome.stillInactive.map((o) => o.name).join(', ')}`,
      stillInactive: outcome.stillInactive,
    });
  const refusals = outcome.messages.filter(isRefusal);
  if (
    refusals.length > 0 ||
    outcome.status === 'failed' ||
    outcome.status === 'error'
  ) {
    // SAP reported the run failed: its messages as they are.
    return failedWith({
      origin: 'refusal',
      message: refusals.length
        ? `Activation failed: ${refusals.map((m) => m.text).join('; ')}`
        : `Activation run ${outcome.runId} ended with status ${outcome.status}`,
    });
  }
  // The run's results as the reading: a write's terse answer reads the
  // status, and `raw` shows what SAP said about the activation.
  return succeededWith({
    value: { run_id: outcome.runId, status: outcome.status },
    raw: outcome.results ?? '',
    status: 200,
  });
}
