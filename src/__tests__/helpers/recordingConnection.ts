import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { INACTIVE_LIST_URL, NOTHING_INACTIVE } from './inactiveList';

/**
 * A real `IAbapConnection`, for tests that must run real adt-clients code
 * rather than a double of one of its members.
 *
 * `fakeClientOf`/`fakeClientOfWithFactory` (see `fakeClient.ts`) replace
 * `createAdtClient` itself, so a handler's own member call is asserted, but
 * nothing inside `@mcp-abap-adt/adt-clients` ever runs — a defect in how a
 * member composes its own inner delegate (an injected result set that never
 * reaches an object built without one, say) is invisible to that kind of
 * test by construction. This connection instead answers `makeAdtRequest`
 * itself, so `createAdtClient(recordingConnection(...), logger)` builds and
 * runs the real `AdtClient`/`AdtClass`/`AdtUnitTest`/etc., and the test
 * inspects the HTTP requests that code actually issued.
 */
export interface RecordedRequest {
  method: string;
  url: string;
  data?: unknown;
  params?: unknown;
  headers?: Record<string, string>;
}

export type RecordingAnswer =
  | Partial<IAdtWireResponse>
  | ((request: RecordedRequest) => Partial<IAdtWireResponse>);

export interface RecordingConnection extends IAbapConnection {
  readonly requests: RecordedRequest[];
  /** Every body this connection answered, in order, as text (the discovery included). */
  readonly served: string[];
}

/** A real captured `LOCK` response body (`lock-success--01-lock.body.xml`
 * in the corpus) — reused as the default answer to any `_action=LOCK`
 * request, so a channel test does not have to queue one by hand for every
 * lock a write takes on its way to the call under test. */
export const LOCK_SUCCESS_XML =
  '<?xml version="1.0" encoding="utf-8"?><asx:abap version="1.0" xmlns:asx="http://www.sap.com/abapxml">' +
  '<asx:values><DATA><LOCK_HANDLE>B92E65858E83454C783181344F429D4BFD8E395D</LOCK_HANDLE>' +
  '<CORRNR/><CORRUSER/><CORRTEXT/><IS_LOCAL>X</IS_LOCAL><IS_LINK_UP/>' +
  '<MODIFICATION_SUPPORT>NoModification</MODIFICATION_SUPPORT><LINK_UP_MODE/>' +
  '<CORR_LOCKS/><CORR_CONTENTS/><SCOPE_MESSAGES/></DATA></asx:values></asx:abap>';

/**
 * A discovery listing the activation collections, `/activation/runs` among
 * them, and the keyword documentation with its two templates, as S/4HANA
 * 2025 lists them (adt-clients' corpus `system-description-s4-2025`).
 */
export const RUNS_DISCOVERY =
  '<?xml version="1.0" encoding="utf-8"?><app:service xmlns:app="http://www.w3.org/2007/app"><app:workspace>' +
  '<app:collection href="/sap/bc/adt/activation/inactiveobjects"/>' +
  '<app:collection href="/sap/bc/adt/activation"/>' +
  '<app:collection href="/sap/bc/adt/activation/runs"/>' +
  '<app:collection href="/sap/bc/adt/activation/results"/>' +
  '<app:collection href="/sap/bc/adt/docu/abap/langu"><adtcomp:templateLinks xmlns:adtcomp="http://www.sap.com/adt/compatibility">' +
  '<adtcomp:templateLink template="/sap/bc/adt/docu/abap/langu{?format,language,uri,version}"/>' +
  '<adtcomp:templateLink template="/sap/bc/adt/docu/abap/langu{?format,language,query,version}"/>' +
  '</adtcomp:templateLinks></app:collection>' +
  '</app:workspace></app:service>';

/** What a recorded discovery read carries for its random `sap-adt-request-id`. */
export const REQUEST_ID = '<sap-adt-request-id>';

/** `headers`, its `sap-adt-request-id` value as {@link REQUEST_ID}. */
function withoutRequestIdValue(
  headers: Record<string, string>,
): Record<string, string> {
  const copy = { ...headers };
  if ('sap-adt-request-id' in copy) copy['sap-adt-request-id'] = REQUEST_ID;
  return copy;
}

/**
 * `answers[i]` supplies the i-th reply, optionally using the recorded request (partial
 * — `status: 200, statusText: 'OK', headers: {}` fill in whatever a case
 * does not name). Once the queue is exhausted — or at any index left
 * `undefined` — the default takes over: a `_action=LOCK` request answers
 * `LOCK_SUCCESS_XML` (a real lock handle, so a chain that locks before the
 * write under test does not need one queued by hand), the list of inactive
 * objects read after an activation answers that nothing is, and everything else
 * answers 200 with an empty body — a successful create, update, unlock or
 * activate all answer exactly that in the corpus.
 */
export function recordingConnection(
  answers: Array<RecordingAnswer | undefined> = [],
): RecordingConnection {
  const requests: RecordedRequest[] = [];
  const served: string[] = [];
  let index = 0;

  return {
    requests,
    served,
    async connect() {},
    async getBaseUrl() {
      return 'https://example.com';
    },
    getSessionId() {
      return null;
    },
    setSessionType() {},
    // Generic, as interfaces-adt-connection 2.0.0 declares it: a stub that
    // returns a fixed shape must say so for whatever `T` the caller asked.
    async makeAdtRequest<T = unknown, D = unknown>(
      options: IAbapRequestOptions,
    ): Promise<IAdtWireResponse<T, D>> {
      // The discovery a group activation reads first answers by default and
      // takes no place in the queue: the activation collections of a system
      // that offers runs (S/4HANA 2025), so a case written for the run
      // sequence keeps its answers (fr0ster/mcp-abap-adt#351). It is recorded
      // like any request, its `sap-adt-request-id` as REQUEST_ID: the value
      // is random per read, so a comparison holds the header, not the value.
      if (options.url === '/sap/bc/adt/discovery') {
        requests.push({
          method: options.method,
          url: options.url,
          data: options.data,
          params: options.params,
          ...(options.headers
            ? { headers: withoutRequestIdValue(options.headers) }
            : {}),
        });
        served.push(RUNS_DISCOVERY);
        return {
          data: RUNS_DISCOVERY,
          status: 200,
          statusText: 'OK',
          headers: {},
        } as IAdtWireResponse<T, D>;
      }
      const request: RecordedRequest = {
        method: options.method,
        url: options.url,
        data: options.data,
        params: options.params,
        ...(options.headers ? { headers: { ...options.headers } } : {}),
      };
      requests.push(request);
      const next = answers[index];
      const answer = typeof next === 'function' ? next(request) : next;
      index += 1;
      const isLock =
        typeof options.url === 'string' && options.url.includes('_action=LOCK');
      const isInactiveList = options.url === INACTIVE_LIST_URL;
      const data =
        answer?.data ??
        (isLock ? LOCK_SUCCESS_XML : isInactiveList ? NOTHING_INACTIVE : '');
      served.push(typeof data === 'string' ? data : JSON.stringify(data));
      return {
        data,
        status: answer?.status ?? 200,
        statusText: answer?.statusText ?? 'OK',
        headers: answer?.headers ?? {},
      } as IAdtWireResponse<T, D>;
    },
  };
}
