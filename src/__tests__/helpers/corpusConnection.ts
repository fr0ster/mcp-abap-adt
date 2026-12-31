/**
 * A connection that answers each request with a recorded exchange of the ADT
 * corpus, refuses with the status it was recorded with, and keeps every
 * request. A request no exchange is given for fails the test by its name.
 */
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { declareSystemKind } from '../../lib/systemKind';
import { corpusBody, corpusSidecar } from './adtCorpus';

/** A request as sent. */
export interface SentRequest {
  readonly method: string;
  readonly url: string;
  readonly body: string;
}

/** `exchanges`: `METHOD url` as sent → the corpus exchange that answers it. */
export function corpusConnection(
  exchanges: Readonly<Record<string, string>>,
  kind: 'onprem' | 'cloud' = 'onprem',
): {
  readonly connection: IAbapConnection;
  readonly sent: readonly SentRequest[];
} {
  const sent: SentRequest[] = [];
  const connection: IAbapConnection = {
    async connect() {},
    async getBaseUrl() {
      return 'https://example.com';
    },
    getSessionId() {
      return null;
    },
    setSessionType() {},
    async makeAdtRequest<T = unknown, D = unknown>(
      options: IAbapRequestOptions,
    ): Promise<IAdtWireResponse<T, D>> {
      const request = `${options.method} ${options.url}`;
      sent.push({
        method: options.method,
        url: options.url,
        body: typeof options.data === 'string' ? options.data : '',
      });
      const exchange = exchanges[request];
      if (exchange === undefined) {
        throw new Error(`No exchange is recorded for ${request}`);
      }
      const { response } = corpusSidecar(exchange);
      const status = Number(response.status);
      const answer = {
        // The body is text; `T` is the caller's view of it, which a replay
        // does not narrow — the assertion every fake connection makes.
        data: corpusBody(exchange) as T,
        status,
        statusText: status === 200 ? 'OK' : 'Not Found',
        headers: response.headers,
      };
      if (status >= 400) {
        throw Object.assign(
          new Error(`Request failed with status code ${status}`),
          { response: answer },
        );
      }
      return answer;
    },
  };
  declareSystemKind(connection, kind);
  return { connection, sent };
}
