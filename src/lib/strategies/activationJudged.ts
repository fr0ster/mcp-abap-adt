/**
 * An activation judged with the list of inactive objects, when its answer
 * leaves the outcome to that list (adt-clients 49.0.0, C7: one member, one
 * request).
 *
 * Until adt-clients 48.0.0 every activation member read
 * `GET /sap/bc/adt/activation/inactiveobjects` itself after a checklist that
 * does not state its outcome — `activationExecuted="false"` and no message
 * (`silent`), or no `activationExecuted` and only `W`/`I`/`S` messages
 * (`unstated`) — and handed it to `analyse` as `context.activation`. Since
 * 49.0.0 the member sends the activation alone and `analyseActivation`
 * without the list answers such a checklist "not decided". The read is the
 * caller's, and this is the server's one place for it, the recipe of
 * MIGRATION-49 ("An activation sends the activation alone"):
 *
 * 1. the member's `activate`, its `analyse` recording the starting verdict
 *    and the answer and handing the verdict back unjudged;
 * 2. when `readUnstatedActivation` answers `silent` or `unstated`, one read
 *    of the inactive list, its answer kept whole — a credential refusal SAP
 *    never saw is thrown by either call, as it came;
 * 3. `analyseActivation(verdict, answer, { activation: { named,
 *    inactiveObjects } })`, the answer rebuilt with that verdict and no
 *    further request. After a list read that failed: after `silent` the
 *    starting verdict is replaced by the read's failure, in 48.0.0's words,
 *    and no list; after `unstated` the starting verdict stays, and the
 *    refusal's response is the list, or none when no response came back.
 *
 * `named` is the uris the activation request named: `buildObjectUri(name,
 * code, parent)` of each object; a function group names its group and the
 * group's `source/main`; the class includes and a behavior implementation
 * name their class; `activateTestClasses` names the class's uri with
 * `#testclass=<name>` (adt-clients' `activationNamesItsUris.test.ts`). A uri
 * that differs from the one the POST sent is not matched in the list, and an
 * object still inactive would read as activated.
 */

import {
  answering,
  buildObjectUri,
  utilDocuments,
  wireItself,
} from '@mcp-abap-adt/adt-clients';
import type {
  AdtNoFailure,
  IAdtAnalyseContext,
  IAdtError,
  IAdtResponse,
  IAnalyse,
} from '@mcp-abap-adt/interfaces-adt';
import type {
  IAbapConnection,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import type { ILogger } from '@mcp-abap-adt/interfaces-utils';
import { createAdtClient } from '../clients';
import {
  analyseActivation,
  type IAdtActivationFailure,
  readUnstatedActivation,
} from '../readings';
import { type InactiveListRead, noteActivation } from './activationWorklist';
import { structured } from './reading';
import { resultsFor } from './resultSets';

/** What an activation member answers through the server's result sets. */
export type ActivationAnswer = IAdtResponse<
  ReturnType<typeof structured>,
  IAdtActivationFailure | IAdtError
>;

/** The words 48.0.0 gave a silent checklist whose list read failed. */
const SILENT_UNDECIDED =
  "The activation's outcome could not be decided: SAP answered that no activation ran and gave no message, and reading the inactive objects failed: ";

/** The inactive list on `connection`, read once, as it came. */
export function inactiveListOn(
  connection: IAbapConnection,
  logger?: ILogger,
): InactiveListRead {
  return () =>
    createAdtClient(connection, logger)
      .getUtils({
        ...resultsFor(utilDocuments, ['activation']),
        inactive: wireItself,
      })
      .getInactiveObjects();
}

/**
 * `activate`, judged by `analyseActivation` — with the inactive list when
 * the answer leaves the outcome to it — and noted (`noteActivation`), so the
 * call's answer says what is still inactive of what it named. Nothing more
 * is activated here: what is left is the caller's to activate.
 */
export async function judgedActivation(
  context: { connection: IAbapConnection; logger?: ILogger | undefined },
  named: readonly string[],
  activate: (analyse: IAnalyse) => Promise<ActivationAnswer>,
  readInactiveList: InactiveListRead = inactiveListOn(
    context.connection,
    context.logger,
  ),
): Promise<ActivationAnswer> {
  // MIGRATION-49, "An activation sends the activation alone", Remedy:
  //   1. Call the member with an `analyse` that keeps the starting verdict
  //      and the answer, unjudged.
  //   2. If `readUnstatedActivation(answer)` (adt-strategies) answers
  //      `silent` or `unstated`, read `getUtils({ ...utilDocuments,
  //      inactive: wireItself }).getInactiveObjects()`.
  //   3. Judge with `analyseActivation(verdict, answer, { activation: {
  //      named, inactiveObjects } })`.
  // So the member is handed its verdict back as it came, and the one
  // judgement runs after the list read, with the list.
  let started: IAdtError | AdtNoFailure | undefined;
  let answer: IAdtWireResponse | undefined;
  const answered = await activate((verdict, wire) => {
    started = verdict;
    answer = wire;
    return verdict;
  });
  // The member answered without its `analyse`: its own answer stands.
  if (started === undefined || answer === undefined) return answered;
  const wire: IAdtWireResponse = answer;
  const kind = readUnstatedActivation(wire);

  let verdict: IAdtError | AdtNoFailure = started;
  let given: IAdtAnalyseContext | undefined;
  let read: Awaited<ReturnType<InactiveListRead>> | undefined;
  if (kind !== undefined) {
    const listed = await readInactiveList();
    read = listed;
    if (listed.ok) {
      given = {
        activation: { named, inactiveObjects: listed.getResult().value },
      };
    } else {
      // Step 4: after `silent` the read's failure replaces the verdict, no
      // list; after `unstated` the verdict stays, the refusal's response is
      // the list, or none when no response came back.
      const cause = listed.getError();
      if (kind === 'silent') {
        verdict = { ...cause, message: `${SILENT_UNDECIDED}${cause.message}` };
      } else if (cause.response !== undefined) {
        given = { activation: { named, inactiveObjects: cause.response } };
      }
    }
  }
  noteActivation(named, readInactiveList, read);
  const judged = analyseActivation(verdict, wire, given);
  // The answer rebuilt with the one judgement: no request.
  return answering(
    async () => wire,
    structured,
    () => judged,
  );
}

/**
 * What a function group's activation names: the group, and its main
 * program, the group's `source/main` (adt-clients'
 * `activationNamesItsUris.test.ts`).
 */
export function functionGroupNamed(functionGroupName: string): string[] {
  const group = buildObjectUri(functionGroupName, 'FUGR/F');
  return [group, `${group}/source/main`];
}

/**
 * A namespaced name split into its namespace and the rest: `/NS/NAME` is
 * `/NS/` and `NAME`. `undefined` for a name with no namespace — one not
 * starting with `/`, or with an empty namespace or nothing after it.
 */
export function namespaceOf(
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
 * The uris a group activation's references are listed under: each its own
 * address, and for a function group's main program the group's
 * `source/main` too, where SAP lists it.
 */
export function namedUris(
  references: readonly Parameters<typeof activationUri>[0][],
): string[] {
  return references.flatMap((reference) => {
    const { parentName: group } = reference;
    const uri = activationUri(reference);
    return reference.type === 'FUGR/I' &&
      group !== undefined &&
      reference.name === functionGroupMainProgram(group)
      ? [uri, `${buildObjectUri(group, 'FUGR/F')}/source/main`]
      : [uri];
  });
}

/**
 * The address an activation request sends a reference at, as the library
 * builds it (adt-clients' `referenceUri`): a `PROG/PX` reference's own
 * `uri`, else its code's address (`buildObjectUri`).
 */
export function activationUri(reference: {
  readonly name: string;
  readonly type: Parameters<typeof buildObjectUri>[1];
  readonly uri?: string | undefined;
  readonly parentName?: string | undefined;
}): string {
  return reference.type === 'PROG/PX' && reference.uri !== undefined
    ? reference.uri
    : buildObjectUri(reference.name, reference.type, reference.parentName);
}
