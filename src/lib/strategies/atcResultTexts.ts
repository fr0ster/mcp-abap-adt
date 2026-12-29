/**
 * A stored ATC result with SAP's full message texts (fr0ster/mcp-abap-adt#497).
 *
 * The result document (`GET /atc/results/{displayId}`) holds SAP's short
 * texts (`Type-Conflict`); a worklist the result is loaded into answers the
 * full ones (`Type-Conflict (DOMA MATNR, Note: 0002215424) C(40) <-> C(18)`).
 * Measured on SAP_BASIS 816 (2026-12-29): the worklist's loaded set may leave
 * whole objects out while it says `objectSetIsComplete="true"`, its set of
 * kind `ALL` held every finding of the result on every result measured, and
 * the `PUT` answers `200` with an empty body for a display id SAP holds no
 * result for. So nothing SAP says about the worklist decides: the findings
 * are compared.
 *
 * One call, in this order (the owner's decisions of 2026-12-29):
 *
 * 1. the stored result; without a finding it is the answer, nothing else sent;
 * 2. a worklist without a check variant, and the result loaded into it;
 * 3. the worklist: its findings equal to the result's, as a multiset of
 *    their identities (`KeyedFinding`: the object's type and name, SAP's raw
 *    location, fragment included, check id, message id, priority; equal
 *    findings counted), with a finding of every object of the result, are
 *    the answer;
 * 4. else its object set of kind `ALL` (by kind, never by name): equal, its
 *    findings, and the objects step 3 left out with their counts;
 * 5. else, or SAP refused step 2, 3 or 4 with a status but `401`, the result's
 *    own findings, and a note saying first that their texts are short, and
 *    why. A `401`, a credential failure or a request that got no answer
 *    ends the call with that failure.
 *
 * Every answer holds the findings in the result's order. Each result
 * finding is matched on its own and keeps its exemption; one marked
 * exempted that the worklist lacks is no difference (unless its object is
 * lacking whole): it is taken from the result, `short_text` set, and the
 * note says so. Not measured: the system it was built on held no exemption.
 *
 * Matching happens here, before any line is placed (`placeMethodLines` runs on
 * what this answers). No text of SAP's is matched: the texts are what differ.
 */

import { AdtRuntimeClient } from '@mcp-abap-adt/adt-clients';
import type {
  IAdtError,
  IAdtFailure,
  IAdtResponse,
} from '@mcp-abap-adt/interfaces-adt';
import { failureEntry, isCredentialPayload } from '../answer';
import type { HandlerContext } from '../handlers/interfaces';
import { sapAnswerOf } from '../leftoverSessions/port';
import { analyseException, type IAdtMessageFailure } from '../readings';
import {
  type AtcFindingFull,
  type AtcObjectSet,
  type KeyedFinding,
  type Parsed,
  parsedOrCarried,
  parseKeyedAtcWorklist,
} from './atcFindings';
import { type AtcResultReading, parseKeyedAtcResult } from './atcResults';
import { endsTheCall } from './packageWalk';
import { ourAtc } from './resultSets';
import { succeeded } from './stepResponse';

/** The ATC members the read sends through: adt-clients' `AdtAtc` over our result set. */
export function ourAtcOf(
  context: Pick<HandlerContext, 'connection' | 'logger'>,
) {
  return new AdtRuntimeClient(context.connection, context.logger).getAtc(
    ourAtc,
  );
}

type OurAtc = ReturnType<typeof ourAtcOf>;

/** An object the worklist's loaded set left out, found in its `ALL` set. */
export interface NoLongerReported {
  readonly object: string;
  readonly object_type: string;
  /** Its findings in the `ALL` set. */
  readonly finding_count: number;
}

/** What the read answers: the result, its findings with the texts chosen. */
export interface AtcResultTexts {
  /**
   * The stored result's header (step 1); its findings those answered — the
   * worklist's, its `ALL` set's, or the result's own — and `by_priority`
   * counting them.
   */
  readonly reading: AtcResultReading;
  /**
   * The worklist created (step 2), when SAP answered one. It stays in SAP:
   * ADT answers its `DELETE` with `405`, and SAP removes it seven days
   * after its last read (measured, SAP_BASIS 816).
   */
  readonly worklist_id: string | undefined;
  /** The objects the loaded set left out, when the `ALL` set answered. */
  readonly no_longer_reported: readonly NoLongerReported[];
  /** Why the texts, or some of them, are SAP's short ones. */
  readonly note: string | undefined;
}

/** A step of the read SAP may refuse, in words. */
type Step =
  | 'creating the worklist'
  | 'loading the result into the worklist'
  | 'reading the worklist'
  | "reading the worklist's object set of kind ALL";

/** The findings counted per priority, keyed by the priority as a string. */
function countsOf(findings: readonly AtcFindingFull[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const { priority } of findings) {
    if (priority === undefined) continue;
    const key = String(priority);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/**
 * Whether the result marks a finding as exempted: `exemptionApproval` other
 * than `-`, or an `exemptionKind` (empty is absent).
 */
function isExempted(finding: AtcFindingFull): boolean {
  const approval = finding.exemption_approval;
  return (
    (approval !== undefined && approval !== '-') ||
    finding.exemption_kind !== undefined
  );
}

/** A finding's exemption as the document gives it: approval and kind. */
const exemptionOf = (finding: AtcFindingFull) =>
  `${finding.exemption_approval ?? ''}\u0000${finding.exemption_kind ?? ''}`;

/**
 * The worklist's findings when they are the result's — equal as a multiset
 * of identities, equal findings counted — else `undefined`, in the result's
 * order: it is the truth for the set and the total, so a page of it is the
 * same whichever path answers. Each result finding is matched on its own:
 * a worklist finding of its identity — the result's findings not exempted
 * served first, each class preferring one of its own exemption, then one
 * exempted as it is (or not); the match
 * carries the result's exemption. A result finding the worklist
 * lacks is no difference only when the result marks it exempted: it is
 * taken from the result, `short_text` set.
 */
export function sameFindings(
  result: readonly KeyedFinding[],
  worklist: readonly KeyedFinding[],
): { readonly findings: AtcFindingFull[]; readonly short: number } | undefined {
  const supplied = new Map<string, AtcFindingFull[]>();
  for (const { finding, identity } of worklist) {
    const same = supplied.get(identity);
    if (same === undefined) supplied.set(identity, [finding]);
    else same.push(finding);
  }
  const matched = new Map<AtcFindingFull, AtcFindingFull>();
  const pair = (
    stored: AtcFindingFull,
    candidates: AtcFindingFull[],
    fits: (candidate: AtcFindingFull) => boolean,
  ) => {
    const at = candidates.findIndex(fits);
    if (at < 0) return;
    const [match] = candidates.splice(at, 1);
    if (match !== undefined) matched.set(stored, match);
  };
  // The findings not exempted in the result first, since only an exempted
  // one may go unmatched: every one of them is served before an exempted
  // one takes a candidate. Within each, one of the same exemption first,
  // then any left.
  for (const exempted of [false, true]) {
    const own = result.filter(
      ({ finding }) => isExempted(finding) === exempted,
    );
    for (const { finding, identity } of own) {
      pair(
        finding,
        supplied.get(identity) ?? [],
        (candidate) => exemptionOf(candidate) === exemptionOf(finding),
      );
    }
    // Then one exempted as this one is (or not), then any left.
    for (const { finding, identity } of own) {
      if (!matched.has(finding))
        pair(
          finding,
          supplied.get(identity) ?? [],
          (candidate) => isExempted(candidate) === exempted,
        );
    }
    for (const { finding, identity } of own) {
      if (!matched.has(finding))
        pair(finding, supplied.get(identity) ?? [], () => true);
    }
  }
  for (const left of supplied.values()) if (left.length > 0) return undefined;

  const findings: AtcFindingFull[] = [];
  let short = 0;
  for (const { finding } of result) {
    const match = matched.get(finding);
    if (match !== undefined) {
      findings.push({
        ...match,
        exemption_approval: finding.exemption_approval,
        exemption_kind: finding.exemption_kind,
      });
      continue;
    }
    if (!isExempted(finding)) return undefined;
    findings.push({ ...finding, short_text: true });
    short += 1;
  }
  return { findings, short };
}

/** A finding's object: its type and name. */
const objectKey = (finding: AtcFindingFull) =>
  `${finding.object_type}\u0000${finding.object}`;

/**
 * Whether the worklist holds a finding of every object of the result,
 * exempted findings counted: an object it lacks whole is not loaded, and
 * is the set of kind `ALL`'s to answer, not the result's exemptions.
 */
function holdsEveryObject(
  result: readonly KeyedFinding[],
  worklist: readonly KeyedFinding[],
): boolean {
  const held = new Set(worklist.map(({ finding }) => objectKey(finding)));
  return result.every(({ finding }) => held.has(objectKey(finding)));
}

/** The objects of the `ALL` set the loaded set holds no finding of, with their counts. */
export function leftOutObjects(
  loaded: readonly KeyedFinding[],
  all: readonly KeyedFinding[],
): NoLongerReported[] {
  const held = new Set(loaded.map(({ finding }) => objectKey(finding)));
  const counts = new Map<string, NoLongerReported>();
  for (const { finding } of all) {
    const key = objectKey(finding);
    if (held.has(key)) continue;
    counts.set(key, {
      object: finding.object,
      object_type: finding.object_type,
      finding_count: (counts.get(key)?.finding_count ?? 0) + 1,
    });
  }
  return [...counts.values()];
}

/** The note of a fallback: first that the texts are short, then why. */
const shortTexts = (why: string) =>
  `The findings carry SAP's short texts from the stored result: ${why}`;

/**
 * The note of exempted findings taken from the result: first what is
 * partial and why, then which.
 */
const exemptedShort = (count: number) =>
  `${count} finding(s) carry SAP's short text: the stored result marks them exempted, and the worklist, read without exempted findings, answered no finding for them. They are taken from the result, each marked short_text; the other findings carry the worklist's texts.`;

/** A status SAP answered that is a step's own refusal: not `2xx`, not `401`. */
function ownRefusal(status: number | undefined): status is number {
  return (
    status !== undefined && (status < 200 || status > 299) && status !== 401
  );
}

/** What a step answered: its value, SAP's refusal of it, or the failure that ends the call. */
type StepAnswer<V> =
  | { readonly value: V }
  | { readonly refused: string }
  | { readonly ended: IAdtFailure };

/**
 * One step of 2–4: its value; SAP's own refusal (a status but `401`) as
 * the note's words; a `401`, a credential failure or no answer as the
 * failure that ends the call. A throw that ends the call is thrown again.
 */
async function stepOf<V>(
  step: Step,
  send: () => Promise<IAdtResponse<V, IAdtMessageFailure | IAdtError>>,
): Promise<StepAnswer<V>> {
  let response: IAdtResponse<V, IAdtMessageFailure | IAdtError>;
  try {
    response = await send();
  } catch (thrown) {
    const status = endsTheCall(thrown)
      ? undefined
      : sapAnswerOf(thrown)?.status;
    if (ownRefusal(status))
      return { refused: `SAP refused ${step} (${status}).` };
    throw thrown;
  }
  if (response.ok) return { value: response.getResult().value };
  const error = response.getError();
  const status = error.response?.status;
  if (!ownRefusal(status) || isCredentialPayload(failureEntry(error, step))) {
    return { ended: response };
  }
  return { refused: `SAP refused ${step} (${status}): ${saidBy(error)}` };
}

/**
 * What SAP said in a refusal: the texts of its messages as SAP rendered
 * them (`analyseException` reads them out of the `exc:exception`), else the
 * failure's own message.
 */
function saidBy(error: IAdtMessageFailure | IAdtError): string {
  const texts =
    'messages' in error ? error.messages.map((message) => message.text) : [];
  return texts.length === 0 ? error.message : texts.join(' ');
}

/**
 * The stored result `displayId` with SAP's full texts where the worklist
 * holds its findings (see the module's comment). Its lines are not placed:
 * the caller places them on what this answers.
 */
export async function readResultTexts(
  atc: OurAtc,
  displayId: string,
): Promise<IAdtResponse<Parsed<AtcResultTexts>, IAdtError>> {
  const stored = await atc.getResult(displayId, { analyse: analyseException });
  if (!stored.ok) return stored;
  const parsed = parsedOrCarried(() =>
    parseKeyedAtcResult(String(stored.getResult().value ?? '')),
  );
  if (!('reading' in parsed)) return succeeded(parsed);
  const { reading: result, keyed: expected } = parsed.reading;

  const answered = (
    findings: readonly AtcFindingFull[],
    rest: Omit<AtcResultTexts, 'reading'>,
  ) =>
    succeeded<Parsed<AtcResultTexts>>({
      reading: {
        reading: {
          ...result,
          findings: [...findings],
          by_priority: countsOf(findings),
        },
        ...rest,
      },
    });
  // Every finding carries the short text, so every one says so: a row read
  // without the note is not taken for the worklist's.
  const fallBack = (why: string, worklistId: string | undefined) =>
    answered(
      result.findings.map((finding) => ({ ...finding, short_text: true })),
      {
        worklist_id: worklistId,
        no_longer_reported: [],
        note: shortTexts(why),
      },
    );
  const chosen = (
    same: { readonly findings: AtcFindingFull[]; readonly short: number },
    worklistId: string,
    noLongerReported: readonly NoLongerReported[],
  ) =>
    answered(same.findings, {
      worklist_id: worklistId,
      no_longer_reported: noLongerReported,
      note: same.short === 0 ? undefined : exemptedShort(same.short),
    });

  if (expected.length === 0) {
    return answered(result.findings, {
      worklist_id: undefined,
      no_longer_reported: [],
      note: undefined,
    });
  }

  const created = await stepOf('creating the worklist', () =>
    atc.createWorklist(undefined, { analyse: analyseException }),
  );
  if ('ended' in created) return created.ended;
  if ('refused' in created) return fallBack(created.refused, undefined);
  const worklistId = created.value;
  if (worklistId === '') {
    return fallBack('SAP answered the worklist create with no id.', undefined);
  }

  const loaded = await stepOf('loading the result into the worklist', () =>
    atc.loadResult(worklistId, displayId, { analyse: analyseException }),
  );
  if ('ended' in loaded) return loaded.ended;
  if ('refused' in loaded) return fallBack(loaded.refused, worklistId);

  const read = await stepOf('reading the worklist', () =>
    atc.getFindings(worklistId, { analyse: analyseException }),
  );
  if ('ended' in read) return read.ended;
  if ('refused' in read) return fallBack(read.refused, worklistId);
  const inWorklist = parsedOrCarried(() =>
    parseKeyedAtcWorklist(String(read.value ?? '')),
  );
  if (!('reading' in inWorklist)) {
    return fallBack(
      `the worklist ${worklistId} SAP answered could not be read.`,
      worklistId,
    );
  }
  const loadedSet = inWorklist.reading;
  const fromWorklist = holdsEveryObject(expected, loadedSet.keyed)
    ? sameFindings(expected, loadedSet.keyed)
    : undefined;
  if (fromWorklist !== undefined) return chosen(fromWorklist, worklistId, []);

  const all = allSetOf(loadedSet.objectSets);
  if (all === undefined) {
    return fallBack(
      `the worklist ${worklistId} holds ${loadedSet.keyed.length} finding(s), not the result's ${expected.length}, and lists no object set of kind ALL.`,
      worklistId,
    );
  }
  const readAll = await stepOf(
    "reading the worklist's object set of kind ALL",
    () => atc.getObjectSet(worklistId, all.name, { analyse: analyseException }),
  );
  if ('ended' in readAll) return readAll.ended;
  if ('refused' in readAll) return fallBack(readAll.refused, worklistId);
  const inAll = parsedOrCarried(() =>
    parseKeyedAtcWorklist(String(readAll.value ?? '')),
  );
  if (!('reading' in inAll)) {
    return fallBack(
      `the object set of kind ALL of the worklist ${worklistId} SAP answered could not be read.`,
      worklistId,
    );
  }
  const fromAll = sameFindings(expected, inAll.reading.keyed);
  if (fromAll !== undefined) {
    return chosen(
      fromAll,
      worklistId,
      leftOutObjects(loadedSet.keyed, inAll.reading.keyed),
    );
  }
  return fallBack(
    `neither the worklist ${worklistId} (${loadedSet.keyed.length} finding(s)) nor its object set of kind ALL (${inAll.reading.keyed.length}) holds the result's ${expected.length} findings.`,
    worklistId,
  );
}

/** The worklist's object set of kind `ALL`, found by its kind. */
function allSetOf(sets: readonly AtcObjectSet[]): AtcObjectSet | undefined {
  return sets.find((set) => set.kind === 'ALL');
}
