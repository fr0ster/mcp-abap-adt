import type { IAdtError, IAnalyse } from '@mcp-abap-adt/interfaces-adt';
import {
  ADT_NO_FAILURE,
  AdtObjectErrorCodes,
} from '@mcp-abap-adt/interfaces-adt';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import { type AdtHeaderMap, firstOf } from '../headers';
import { propertyOf } from '../parsed';
import { aunitRunUriHasRunId, runIdAfter } from '../scan';
import {
  type AdtActivationFacts,
  type AdtActivationRefusal,
  type AdtMessage,
  type AdtRefusal,
  type IAdtStillInactive,
  readActivationRefusal,
  readAdtRefusal,
  readCdsTestDoublesRefusal,
  readCheckRunNotRun,
  readCheckRunRefusal,
  readDeletionRefusal,
  readExceptionRefusal,
  readExceptionSubType,
  readMessageClassMessageAbsence,
  readObjectPropertiesAbsence,
  readPublicationRefusal,
  readRootElement,
  readUnitTestRefusal,
  readValidationRefusal,
} from './read';

/**
 * The error axis: readings, injected.
 *
 * `read.ts` holds the readings — pure functions over a document. This file is
 * what makes them strategies: `analyse` is an option on every call, and these
 * are what gets passed.
 *
 * **Why this matters most for a write.** A create answers 200 with zero bytes
 * on a class and 201 with the whole object on a domain; either way the useful
 * information in a failed create is the refusal, not the result. The result
 * strategy for such a member can be trivial. This one cannot.
 */

/** What our strategies answer: the contract, plus the normalised messages. */
export interface IAdtMessageFailure extends IAdtError {
  readonly messages: ReadonlyArray<AdtMessage>;
}

/**
 * Turn a reading into a failure.
 *
 * `origin` is always `'refusal'`: a reading only ever sees a document, and a
 * document means SAP answered. `connection` is the library's to give, and when
 * it has given one this never runs.
 */
function asFailure(
  refusal: AdtRefusal,
  answer: IAdtWireResponse | undefined,
): IAdtMessageFailure {
  return {
    origin: 'refusal',
    code: refusal.code,
    message: refusal.message,
    adtType: refusal.adtType,
    namespace: refusal.namespace,
    messages: refusal.messages,
    response: answer,
    request: requestOf(answer),
    ...sessionLostOn(answer),
  };
}

/**
 * The connection's `sessionLost` on the answer a refusal was read from, as the
 * refusal's own field — present only when the answer carries it. The answer is
 * the connection's `IAdtWireResponse`, typed by its contract, so the field is
 * read as typed.
 */
function sessionLostOn(
  answer: IAdtWireResponse | undefined,
): Pick<IAdtError, 'sessionLost'> {
  const sessionLost = answer?.sessionLost;
  return sessionLost === undefined ? {} : { sessionLost };
}

/**
 * Method and url, copied by name. Never the object the transport held.
 *
 * **`request` first, and that is the fix for a real bug.** This read `config`
 * alone, which is axios's field — correct in the repository this came from,
 * wrong here. `@mcp-abap-adt/adt-clients` writes the trace onto
 * `IAdtWireResponse.request`, the field the contract declares for it, so every
 * failure this package built carried no request at all: a refusal in a chain
 * of six calls could not be located, which is the one thing the field exists
 * for.
 *
 * `config` stays as a fallback, for an answer handed over by a transport that
 * was never wrapped.
 */
function requestOf(
  answer: IAdtWireResponse | undefined,
): { method?: string | undefined; url?: string | undefined } | undefined {
  // Both are `unknown` in the contract: whatever the transport put there.
  for (const source of [answer?.request, answer?.config]) {
    const sourceMethod = propertyOf(source, 'method');
    const sourceUrl = propertyOf(source, 'url');
    const method = typeof sourceMethod === 'string' ? sourceMethod : undefined;
    const url = typeof sourceUrl === 'string' ? sourceUrl : undefined;
    if (method || url) return { method, url };
  }
  return undefined;
}

/**
 * The library's own verdict, enriched from the document rather than replaced.
 *
 * When the status was already a failure the library has built an `IAdtError`
 * with the message. The document it came on carries more — the exception's
 * `type id`, its namespace, and the T100 key with the values substituted into
 * the sentence — and that is the only thing in the corpus a caller can match on
 * without reading English. Throwing it away because the library got there first
 * would be the whole point of injecting a strategy, missed.
 */
function enrich(
  verdict: IAdtError,
  answer: IAdtWireResponse | undefined,
  activation?: AdtActivationFacts,
): IAdtMessageFailure {
  const refusal = readExceptionRefusal(answer?.data);
  if (!refusal) {
    const document = refusedDocument(answer);
    return withBody(
      verdict,
      checkRunBody(document) ?? checklistBody(document, activation),
    );
  }
  return {
    ...verdict,
    adtType: verdict.adtType ?? refusal.adtType,
    namespace: verdict.namespace ?? refusal.namespace,
    messages: refusal.messages,
  };
}

/**
 * The answer's body when the answer itself was refused — its own status is
 * not 2xx — and `undefined` otherwise. A verdict may come from another
 * request than the answer: after an activation's `200` checklist the client
 * hands the failure of the inactive-list read beside it, and that checklist
 * was not refused.
 */
function refusedDocument(answer: IAdtWireResponse | undefined): unknown {
  if (answer === undefined) return undefined;
  return answer.status >= 200 && answer.status < 300 ? undefined : answer.data;
}

/** The namespace of a check run's report, `chkrun:`. */
const CHECKRUN_NS = 'http://www.sap.com/adt/checkrun';
/** The namespace of an activation's checklist, `chkl:`. */
const CHECKLIST_NS = 'http://www.sap.com/abapxml/checklist';

/**
 * A check run refused with a non-2xx status explains itself in its report,
 * and the report is read by the very reading of a 200 — the same messages,
 * position, uri and code included. The root decides, by namespace URI and
 * local name: a document that only looks like a report is not read.
 */
function checkRunBody(document: unknown): AdtRefusal | null {
  const root = readRootElement(document);
  const isReport =
    root?.namespace === CHECKRUN_NS &&
    (root.local === 'checkRunReports' || root.local === 'checkReport');
  return isReport ? readCheckRunRefusal(document) : null;
}

/** An activation's checklist on a non-2xx status, read as on a 200. */
function checklistBody(
  document: unknown,
  activation: AdtActivationFacts | undefined,
): AdtActivationRefusal | null {
  const root = readRootElement(document);
  const isChecklist =
    root?.namespace === CHECKLIST_NS && root.local === 'messages';
  return isChecklist ? readActivationRefusal(document, activation) : null;
}

/**
 * The verdict, with the messages of the body's own refusal; with one `E`
 * carrying the verdict's sentence when the body gave none.
 */
function withBody(
  verdict: IAdtError,
  body: AdtRefusal | null,
): IAdtMessageFailure {
  return {
    ...verdict,
    messages: body?.messages.length
      ? body.messages
      : [{ type: 'E', text: verdict.message }],
  };
}

/**
 * Build an `analyse` from a reading.
 *
 * The shape is the same for all of them, and it is three decisions:
 *
 * 1. The library already called it a failure — enrich, never discard.
 * 2. The library saw no failure and the document says otherwise — this is the
 *    HTTP-200-with-a-refusal-inside case the whole design exists for.
 * 3. Neither — `ADT_NO_FAILURE`, a verdict rather than an absence.
 */
function analyser(
  read: (
    document: unknown,
    activation?: AdtActivationFacts,
  ) => AdtRefusal | null,
): IAnalyse<IAdtMessageFailure> {
  // The facts a caller read beside the answer travel to the reading: a
  // dispatcher that dropped them would judge an activation without its list.
  return (verdict, answer, context) => {
    if (verdict !== ADT_NO_FAILURE)
      return enrich(verdict, answer, context?.activation);
    const refusal = read(answer?.data, context?.activation);
    return refusal ? asFailure(refusal, answer) : ADT_NO_FAILURE;
  };
}

/** An activation's failure: the messages, and what SAP listed as still inactive. */
export interface IAdtActivationFailure extends IAdtMessageFailure {
  /** What SAP listed as still inactive; empty for a checklist refusal. */
  readonly stillInactive: ReadonlyArray<IAdtStillInactive>;
}

/**
 * What an activation answered, judged by {@link readActivationRefusal}'s
 * table (fr0ster/mcp-abap-adt#351; ERRATA.md): `ioc:inactiveObjects`, a document that does not state the
 * activation, and a silent checklist whose inactive list still names an
 * activated object are **not activated**; an empty answer is activated; a
 * message of type `E` is a refusal with its messages.
 *
 * A silent checklist (`activationExecuted="false"`, no message), and a
 * checklist with no `activationExecuted` and only `W`/`I`/`S` messages
 * (fr0ster/mcp-abap-adt#360), are judged by the inactive list the caller read
 * after it, handed as `context.activation`; without it the outcome is not
 * decided, and that is a failure too.
 *
 * The verdict is this strategy's — the consumer's choice of strategy, not
 * the client's: adt-clients hands the answer, the caller the list, and
 * neither judges.
 */
export const analyseActivation: IAnalyse<IAdtActivationFailure> = (
  verdict,
  answer,
  context,
) => {
  if (verdict !== ADT_NO_FAILURE) {
    // A checklist refused with a non-2xx status: its messages and what it
    // lists as still inactive, as on a 200.
    const checklist =
      readExceptionRefusal(answer?.data) === null
        ? checklistBody(refusedDocument(answer), context?.activation)
        : null;
    if (checklist) {
      return {
        ...withBody(verdict, checklist),
        stillInactive: checklist.stillInactive,
      };
    }
    return {
      ...enrich(verdict, answer, context?.activation),
      stillInactive: [],
    };
  }
  const refusal = readActivationRefusal(answer?.data, context?.activation);
  return refusal
    ? { ...asFailure(refusal, answer), stillInactive: refusal.stillInactive }
    : ADT_NO_FAILURE;
};

/** `del:deletionResult` and `del:checkResponse` — the verdict is an attribute. */
export const analyseDeletion = analyser(readDeletionRefusal);

/** `chkrun:checkRunReports` — the status first, then the messages. */
export const analyseCheck = analyser(readCheckRunRefusal);
/**
 * `chkrun:checkRunReports` — a check that did not run refuses; one that ran is
 * no failure, its findings the answer (fr0ster/mcp-abap-adt#351).
 */
export const analyseCheckRun = analyser(readCheckRunNotRun);

/** Name admissibility. Three families refuse with the status, two with a body. */
export const analyseValidation = analyser(readValidationRefusal);

/** `aunit:runResult` — alerts on the method that failed. */
export const analyseUnitTest = analyser(readUnitTestRefusal);

/**
 * For a member whose refusals arrive as `exc:exception` and nothing else —
 * a read, a lock, a create, a write.
 *
 * It still enriches, which is the point: the library's verdict has the
 * sentence, and the document has the identity.
 */
export const analyseException = analyser(readExceptionRefusal);

/**
 * When the form is not known in advance.
 *
 * Dispatches on the root element. Use a named reading where the form IS known:
 * a dispatcher that meets a document it does not recognise answers `null`, and
 * `null` here means "not a failure".
 */
export const analyseAny = analyser(readAdtRefusal);

/** The two subtypes that report the debugged program as no longer running. */
const PROGRAM_GONE: ReadonlySet<string> = new Set([
  'debuggeeEnded',
  'terminateDebuggee',
]);

/**
 * A debugger step or terminate, where the program having finished is what was
 * asked for.
 *
 * When a step lets the debugged program run to its end, and when the program is
 * terminated on request, the ABAP debugger answers `500` with an `exc:exception`
 * of type `AdiFailed`; its subtype property says which of the two happened
 * (`debuggeeEnded`, `terminateDebuggee`). Those two are no failure here. Any
 * other refusal — another subtype, no subtype, a document that is not an
 * exception — is read as {@link analyseException} reads it; a verdict that is
 * already no failure stays so.
 */
export const analyseDebuggeeEnd: IAnalyse<IAdtMessageFailure> = (
  verdict,
  answer,
) => {
  if (verdict === ADT_NO_FAILURE) return verdict;
  const subType = readExceptionSubType(answer?.data);
  if (subType !== undefined && PROGRAM_GONE.has(subType)) {
    return ADT_NO_FAILURE;
  }
  return analyseException(verdict, answer);
};

/** A header's value, found by name without regard to case. */
function headerOf(
  answer: IAdtWireResponse | undefined,
  name: string,
): string | undefined {
  const headers: AdtHeaderMap = answer?.headers ?? {};
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name);
  const value = key ? headers[key] : undefined;
  const first = Array.isArray(value) ? firstOf(value) : value;
  return typeof first === 'string' ? first : undefined;
}

/**
 * `terminateDebugger`, where the debugger freeing its own session is the
 * outcome asked for.
 *
 * SAP answers it with a plain ICF `500 Internal Server Error` when it worked:
 * the server frees the debugger's own ABAP session, the program runs on, and
 * the next request on that session answers `400` "Session no longer exists".
 * This strategy answers as no failure exactly that shape: status `500`, a body
 * that is a string and is either empty or served as `text/plain`, and no ADT
 * exception document in it (as {@link readExceptionRefusal} reads one, so any
 * prefix or a default namespace counts as a document).
 *
 * Everything else stays as {@link analyseException} reads it: a `500` carrying
 * an ADT exception document, a `500` served as anything but `text/plain` (an
 * error page of a gateway, say), any other status, and a connection failure. A
 * body the connection did not hand over as a string is not read as "freed".
 *
 * Measured on premise (SAP_BASIS 816), 2026-10-11. A caller who wants that
 * `500` to stop them passes `analyseException` instead.
 */
export const analyseDebuggerFreed: IAnalyse<IAdtMessageFailure> = (
  verdict,
  answer,
) => {
  if (verdict === ADT_NO_FAILURE) return verdict;
  const status = verdict.response?.status ?? answer?.status;
  const body = answer?.data;
  if (status === 500 && typeof body === 'string') {
    const type = headerOf(answer, 'content-type')?.trim().toLowerCase();
    const plain = body.trim() === '' || !!type?.startsWith('text/plain');
    if (plain && readExceptionRefusal(body) === null) return ADT_NO_FAILURE;
  }
  return analyseException(verdict, answer);
};

/** A service binding's publication — `SEVERITY` other than `OK` refuses. */
export const analysePublication = analyser(readPublicationRefusal);

/**
 * The LOCK a service binding takes before it is published or unpublished.
 *
 * A `403` is no failure here. It means an editing session holds the binding —
 * an open Eclipse editor keeps its lock after the job finishes, until the
 * editor closes — and the publication job does not need a lock of the
 * caller's: it is posted and answered the same either way. Eclipse treats its
 * own LOCK's `403` so, and posts the job. The lock then comes back without a
 * handle (`''`), so there is nothing to unlock.
 *
 * Every other refusal is read as {@link analyseException} reads it.
 */
export const analysePublicationLock: IAnalyse<IAdtMessageFailure> = (
  verdict,
  answer,
) => {
  const judged = analyseException(verdict, answer);
  if (judged === ADT_NO_FAILURE) return judged;
  const status = judged.response?.status ?? answer?.status;
  return status === 403 ? ADT_NO_FAILURE : judged;
};

/** The CDS test-doubles check — anything but `SEVERITY` `OK` refuses. */
export const analyseCdsTestDoubles = analyser(readCdsTestDoublesRefusal);

/**
 * Reading one message of a class: the class answering is not the message
 * existing. Built for the message number asked about.
 */
export const analyseMessageClassMessage = (
  msgno: string,
): IAnalyse<IAdtMessageFailure> =>
  analyser((document) => readMessageClassMessageAbsence(document, msgno));

/**
 * Reading an object's properties: a `200` is not the object being described.
 * An answer that is no `opr:objectProperties` document holding the object is
 * refused `ADT_OBJECT_NOT_FOUND`.
 */
export const analyseObjectProperties: IAnalyse<IAdtMessageFailure> = analyser(
  readObjectPropertiesAbsence,
);

/**
 * A unit-test run that started without saying which run it is.
 *
 * ADT answers a started run with its id in a header — `Location`,
 * `Content-Location` or `sap-adt-location` — or in `aunit:run@uri`, and the
 * recorded start answers 201 with an empty body and the id in `Location`. An
 * answer carrying neither is not a run a caller can ask about. Moved from
 * adt-clients' `startedRun`, which was hard-wired into `run`.
 */
export const analyseUnitTestStart: IAnalyse<IAdtMessageFailure> = (
  verdict,
  answer,
) => {
  if (verdict !== ADT_NO_FAILURE) return enrich(verdict, answer);
  const headers: AdtHeaderMap = answer?.headers ?? {};
  const header = [
    headers.location,
    headers['content-location'],
    headers['sap-adt-location'],
  ]
    .map((v) => (Array.isArray(v) ? firstOf(v) : v))
    .find(
      (v) => typeof v === 'string' && runIdAfter(v, '/runs/') !== undefined,
    );
  const body = typeof answer?.data === 'string' ? answer.data : '';
  const inBody = aunitRunUriHasRunId(body);
  if (header || inBody) return ADT_NO_FAILURE;
  const message = 'Failed to start unit test run: run ID not returned';
  return {
    origin: 'refusal',
    code: AdtObjectErrorCodes.CREATE_FAILED,
    message,
    messages: [{ type: 'E', text: message }],
    response: answer,
    request: requestOf(answer),
    ...sessionLostOn(answer),
  };
};

/**
 * A system that does not offer a resource, told apart from a refusal.
 *
 * Some systems answer 404, 405 or 501 for a validation resource they do not
 * have. That is not a verdict about the name, so this renames the failure
 * `UNSUPPORTED_OPERATION` and says what is missing; any other failure passes
 * through as it came. Moved from adt-clients' `validationUnsupported` (404, 405
 * and 501, three families) and `validationUnavailable` (404, transformations).
 */
export const analyseUnsupportedStatus = (
  statuses: ReadonlyArray<number>,
  what: string,
): IAnalyse<IAdtError> => {
  const set = new Set(statuses);
  return (verdict, answer) => {
    if (verdict === ADT_NO_FAILURE) return ADT_NO_FAILURE;
    const status = verdict.response?.status ?? answer?.status;
    return status !== undefined && set.has(status)
      ? {
          ...verdict,
          code: AdtObjectErrorCodes.UNSUPPORTED_OPERATION,
          message: `This system does not offer ${what} (HTTP ${status})`,
        }
      : verdict;
  };
};
