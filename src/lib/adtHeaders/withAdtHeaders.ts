/**
 * The one way a server call reaches an adt-clients member that takes a
 * header pair (`options.headers: IAdtHeaders`): `withAdtHeaders(context,
 * operation, (headers) => member(…, { headers, … }))`.
 *
 * - The pair sent is the system's kept one (`context.adtHeaders`,
 *   `AdtHeaderPairs`), else the operation's default (`DEFAULT_ADT_HEADERS`).
 * - The format correction, the server's own: an answer `406` names the
 *   types SAP serves (`extractSupportedAccept`) — the corrected pair is
 *   them as the Accept, the Content-Type as sent; an answer `415` names the
 *   Content-Type (`extractSupportedContentType`, its first) — the corrected
 *   pair is it, the Accept as sent. The corrected pair is kept for the
 *   system in every case. Whether the call is made once more with it
 *   depends on the method of the request the failure carries
 *   (`IAdtError.request.method`, filled by adt-clients 49.1.1 — never
 *   guessed): a `415` is made again whatever the method (SAP refused the
 *   body before using it); a `406` only when the method is `GET` or `HEAD`
 *   (compared without case) — a `406` to any other method, or to a request
 *   whose method the failure does not carry, is the call's answer. A
 *   `406`/`415` that names nothing, or names what was sent, is the call's
 *   answer; the second call's answer is the call's answer, whatever it is.
 * - Inside an internal batch phase (`runPhase`) the phase corrects: right
 *   after its envelope answered, the parts the rule above makes again (the
 *   method read from the part's failure) are recorded again in one envelope
 *   of their own, each by this same call with the corrected pair
 *   (`correctPhaseParts`, `src/lib/batch/phases.ts`).
 * - Inside a call recorded in batch mode (the batch begin … the batch end) the call
 *   is made once: a `406`/`415` part is that call's answer.
 */

import {
  extractSupportedAccept,
  extractSupportedContentType,
} from '@mcp-abap-adt/adt-clients';
import type {
  IAdtError,
  IAdtFailure,
  IAdtHeaders,
} from '@mcp-abap-adt/interfaces-adt';
import { readSafely } from '../readSafely';
import type { AdtHeaderPort } from './AdtHeaderPairs';
import { type AdtOperation, DEFAULT_ADT_HEADERS } from './defaultPairs';
import { adtCallScope, type HeaderInvocation } from './scope';

const NOT_ACCEPTABLE = 406;
const UNSUPPORTED_MEDIA_TYPE = 415;

/** What `withAdtHeaders` reads of a call's context. */
export interface AdtHeadersContext {
  adtHeaders?: AdtHeaderPort;
}

/**
 * What a failure of a request sent with `sent` calls for: the corrected pair,
 * kept for the system in every case, and whether the call is made once more
 * with it (`resend`).
 */
export interface HeaderCorrection {
  readonly pair: IAdtHeaders;
  readonly resend: boolean;
}

/** The methods whose `406` is made again: a read changes nothing on SAP. */
const READ_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD']);

/**
 * The correction a failure (`406` or `415`) of a request sent with `sent`
 * by `method` calls for; `undefined` when the failure is neither, names
 * nothing, or names what was sent. A `415` is resent whatever `method`; a
 * `406` only when `method` is `GET` or `HEAD`, without case — absent, it is
 * not (fails closed).
 */
export function headerCorrection(
  failure: unknown,
  method: string | undefined,
  sent: IAdtHeaders,
): HeaderCorrection | undefined {
  const status = readSafely(readSafely(failure, 'response'), 'status');
  if (status === NOT_ACCEPTABLE) {
    let types: string[];
    try {
      types = extractSupportedAccept(failure);
    } catch {
      return undefined;
    }
    if (types.length === 0) return undefined;
    const accept = types.join(', ');
    if (accept === sent.accept) return undefined;
    return {
      pair: { accept, contentType: sent.contentType },
      resend: method !== undefined && READ_METHODS.has(method.toUpperCase()),
    };
  }
  if (status === UNSUPPORTED_MEDIA_TYPE) {
    let types: string[];
    try {
      types = extractSupportedContentType(failure);
    } catch {
      return undefined;
    }
    const contentType = types[0];
    if (contentType === undefined || contentType === sent.contentType) {
      return undefined;
    }
    return { pair: { accept: sent.accept, contentType }, resend: true };
  }
  return undefined;
}

/**
 * The method of the request a thrown value failed (`request.method`, as
 * adt-clients writes it on a refusal and a batch part's failure): a string,
 * else `undefined`.
 */
export function thrownMethod(thrown: unknown): string | undefined {
  const method = readSafely(readSafely(thrown, 'request'), 'method');
  return typeof method === 'string' ? method : undefined;
}

/**
 * What a wrapped member answers: an `IAdtResponse`, read by its halves — a
 * success (`ok: true`, whatever its value) or a failure (`IAdtFailure`).
 */
export type AdtAnswer = { readonly ok: true } | IAdtFailure;

/** The failure a member's answer carries (`ok: false`, `getError()`), else `undefined`. */
function failureOfAnswer(answer: AdtAnswer): IAdtError | undefined {
  if (answer.ok) return undefined;
  try {
    return answer.getError();
  } catch {
    return undefined;
  }
}

/** The failure of a settled call: its answer's, or what it threw. */
type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };

/** A settled call's failure and the method of the request it failed. */
interface Failed {
  readonly failure: unknown;
  readonly method: string | undefined;
}

/**
 * The failure of a settled call: its answer's (`IAdtError`, its typed
 * `request.method`), or what it threw (`thrownMethod`); `undefined` for a
 * success.
 */
function failureOf<T extends AdtAnswer>(
  settled: Settled<T>,
): Failed | undefined {
  if (!settled.ok) {
    return { failure: settled.error, method: thrownMethod(settled.error) };
  }
  const error = failureOfAnswer(settled.value);
  return error === undefined
    ? undefined
    : { failure: error, method: error.request?.method };
}

async function settle<T>(work: () => Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    return { ok: false, error };
  }
}

function unwrap<T>(settled: Settled<T>): T {
  if (settled.ok) return settled.value;
  throw settled.error;
}

/**
 * `call` with the pair of `operation` for the call's system, corrected once
 * on a `406`/`415` (see the file header).
 */
export async function withAdtHeaders<T extends AdtAnswer>(
  context: AdtHeadersContext,
  operation: AdtOperation,
  call: (headers: IAdtHeaders) => Promise<T>,
): Promise<T> {
  const port = context.adtHeaders;
  const headers = port?.pairFor(operation) ?? DEFAULT_ADT_HEADERS[operation];
  const scope = adtCallScope.getStore();
  if (scope?.recorded === true) return call(headers);
  if (scope?.phase !== undefined) {
    // The call made again with the corrected pair, once the phase made it.
    const again: { redone: Promise<T> | undefined } = { redone: undefined };
    const invocation: HeaderInvocation = {
      operation,
      sent: headers,
      port,
      redo: (pair) => {
        const redone = call(pair);
        // Read below, as the call's answer; never unhandled here.
        redone.catch(() => undefined);
        again.redone = redone;
        return redone.then(noop, noop);
      },
      parts: 0,
    };
    const first = await settle(() =>
      adtCallScope.run({ ...scope, invocation }, () => call(headers)),
    );
    // The phase recorded it again with the corrected pair: that is the
    // call's answer.
    if (again.redone !== undefined) {
      return await again.redone;
    }
    // Recorded nothing in the phase (sent on another connection): corrected
    // here, as outside a phase.
    if (invocation.parts === 0)
      return correctOnce(port, operation, headers, first, call);
    return unwrap(first);
  }
  const first = await settle(() => call(headers));
  return correctOnce(port, operation, headers, first, call);
}

function noop(): void {}

async function correctOnce<T extends AdtAnswer>(
  port: AdtHeaderPort | undefined,
  operation: AdtOperation,
  sent: IAdtHeaders,
  first: Settled<T>,
  call: (headers: IAdtHeaders) => Promise<T>,
): Promise<T> {
  const failed = failureOf(first);
  if (failed === undefined) return unwrap(first);
  const correction = headerCorrection(failed.failure, failed.method, sent);
  if (correction === undefined) return unwrap(first);
  port?.remember(operation, correction.pair);
  return correction.resend ? call(correction.pair) : unwrap(first);
}
