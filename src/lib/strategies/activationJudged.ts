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
import {
  analyseActivation,
  type IAdtActivationFailure,
  type IAdtStillInactive,
  readUnstatedActivation,
} from '@mcp-abap-adt/adt-strategies';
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
import { localName } from '../xml/tree';
import { parseStructure, rawOf, structured } from './reading';
import { resultsFor } from './resultSets';

/** What an activation member answers through the server's result sets. */
export type ActivationAnswer = IAdtResponse<
  ReturnType<typeof structured>,
  IAdtActivationFailure | IAdtError
>;

/** The inactive list's read: the answer as it came (`wireItself`). */
export type InactiveListRead = () => Promise<
  IAdtResponse<IAdtWireResponse, IAdtError>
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

/** What one judged activation attempt answered, with the wire answer it read. */
interface JudgedAttempt {
  readonly answered: ActivationAnswer;
  readonly wire?: IAdtWireResponse;
}

/**
 * One activation attempt, judged by `analyseActivation` — with the inactive
 * list when the answer leaves the outcome to it.
 */
async function judgedOnce(
  named: readonly string[],
  activate: (analyse: IAnalyse) => Promise<ActivationAnswer>,
  readInactiveList: InactiveListRead,
): Promise<JudgedAttempt> {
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
  if (started === undefined || answer === undefined) return { answered };
  const wire: IAdtWireResponse = answer;
  const kind = readUnstatedActivation(wire);

  let verdict: IAdtError | AdtNoFailure = started;
  let given: IAdtAnalyseContext | undefined;
  if (kind !== undefined) {
    const listed = await readInactiveList();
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
  const judged = analyseActivation(verdict, wire, given);
  // The answer rebuilt with the one judgement: no request.
  const rebuilt = await answering(
    async () => wire,
    structured,
    () => judged,
  );
  return { answered: rebuilt, wire };
}

/**
 * The second step of a pre-audit: SAP's `ioc:inactiveObjects` answer to an
 * activation request (SAP_BASIS 751, measured in fr0ster/mcp-abap-adt#351)
 * lists the references to activate — the object, its includes and its changed
 * methods. Sending only the main object with `preauditRequested=false` is a
 * silent no-op for a class in a transportable package: `200` with an empty
 * body, which reads as activated while the class stays inactive. Eclipse posts
 * the listed references again with `preauditRequested=false`.
 *
 * Only references of the objects the activation named are posted: the answer
 * can name other objects, which are not the caller's to activate here.
 */
function isInactiveObjectsAnswer(wire: IAdtWireResponse): boolean {
  const parsed = parseStructure(rawOf(wire));
  if (parsed === null) return false;
  return Object.keys(parsed).some(
    (name) => localName(name) === 'inactiveObjects',
  );
}

/** Whether a reference SAP listed belongs to one of the activation's objects. */
function refersToRequested(
  reference: IAdtStillInactive,
  named: readonly string[],
): boolean {
  const uri = reference.uri.toLowerCase();
  const parentUri = reference.parentUri?.toLowerCase();
  return named.some((target) => {
    const base = target.toLowerCase();
    return (
      uri === base ||
      uri.startsWith(`${base}/`) ||
      uri.startsWith(`${base}#`) ||
      parentUri === base
    );
  });
}

/** The XML attribute text of `value`, escaped for a double-quoted attribute. */
function escapeXmlAttribute(value: string): string {
  const escaped: string[] = [];
  for (const char of value) {
    if (char === '&') escaped.push('&amp;');
    else if (char === '<') escaped.push('&lt;');
    else if (char === '>') escaped.push('&gt;');
    else if (char === '"') escaped.push('&quot;');
    else if (char === "'") escaped.push('&apos;');
    else escaped.push(char);
  }
  return escaped.join('');
}

/** The `adtcore:objectReferences` body of the follow-up activation. */
function activationBody(references: readonly IAdtStillInactive[]): string {
  const rows = references.map((reference) => {
    const attributes = [
      `adtcore:uri="${escapeXmlAttribute(reference.uri)}"`,
      `adtcore:type="${escapeXmlAttribute(reference.type)}"`,
      `adtcore:name="${escapeXmlAttribute(reference.name)}"`,
      ...(reference.parentUri === undefined
        ? []
        : [`adtcore:parentUri="${escapeXmlAttribute(reference.parentUri)}"`]),
    ];
    return `  <adtcore:objectReference ${attributes.join(' ')}/>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">
${rows.join('\n')}
</adtcore:objectReferences>`;
}

/**
 * The follow-up activation: all references SAP's pre-audit listed, with
 * `preauditRequested=false`, judged as any other activation answer.
 */
function activateListedReferences(
  connection: IAbapConnection,
  references: readonly IAdtStillInactive[],
): Promise<IAdtWireResponse> {
  return connection.makeAdtRequest({
    url: '/sap/bc/adt/activation?method=activate&preauditRequested=false',
    method: 'POST',
    timeout: 0,
    data: activationBody(references),
    headers: {
      Accept: 'application/xml',
      'Content-Type': 'application/vnd.sap.adt.activation+xml',
    },
  });
}

/**
 * `activate`, judged by `analyseActivation` — with the inactive list when
 * the answer leaves the outcome to it. When SAP answers the pre-audit with
 * the objects still inactive, the references it listed for the requested
 * objects are posted again with `preauditRequested=false`.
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
  const first = await judgedOnce(named, activate, readInactiveList);
  if (first.answered.ok) return first.answered;

  const failure = first.answered.getError();
  const stillInactive = 'stillInactive' in failure ? failure.stillInactive : [];
  if (
    first.wire === undefined ||
    stillInactive.length === 0 ||
    !isInactiveObjectsAnswer(first.wire)
  ) {
    return first.answered;
  }

  const references = stillInactive.filter((reference) =>
    refersToRequested(reference, named),
  );
  if (references.length === 0) return first.answered;

  const second = await judgedOnce(
    references.map((reference) => reference.uri),
    (analyse) =>
      answering(
        () => activateListedReferences(context.connection, references),
        structured,
        analyse,
      ),
    readInactiveList,
  );
  return second.answered;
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
