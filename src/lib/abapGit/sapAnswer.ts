/**
 * SAP's own answer to an abapGit request it refused: its status and its
 * text, kept beside the facts the abapGit reading keeps.
 *
 * adt-clients' abapGit error carries facts only (`IAbapGitStructuredError`:
 * a fixed sentence, the status, the T100 key). What SAP said is read here,
 * on the connection the client is handed (`SapAnswerKeepingConnection`),
 * from the request it forwarded last — the refusal the facts were read
 * from — and only a body the answer declares plain text (`Content-Type:
 * text/plain`, the ICF's when no abapGit service answers the path), as SAP
 * sent it. Any other body — an `exc:exception` (its T100 key is among the
 * facts already, and abapGit may write the git host's answer, credential
 * included, into it), HTML, JSON — or none declared gives the status
 * alone. No header, cookie or request is kept, and the text only of a
 * request that carried no git credential.
 */

import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { child, entries } from '../thrownValue';
import { wireValueOf } from '../wireValue';

/** What SAP answered to a refused request: its status, and its text when it gave one. */
export interface SapRefusal {
  readonly status: number;
  readonly text?: string | undefined;
}

/** A connection's session type, as its contract declares it. */
type SessionType = Parameters<IAbapConnection['setSessionType']>[0];

/** Whether `status` is SAP's refusal: an integer outside `2xx`. */
function isRefusalStatus(status: unknown): status is number {
  return (
    typeof status === 'number' &&
    Number.isInteger(status) &&
    (status < 200 || status >= 300)
  );
}

/**
 * Whether `headers` (an answer's, from outside the type system) declare the
 * body plain text: a `Content-Type` header, its name in any case, whose
 * media type — before any `;` parameter — is `text/plain`, in any case.
 */
function declaresPlainText(headers: unknown): boolean {
  const declared = entries(headers).find(
    ([name]) => name.toLowerCase() === 'content-type',
  )?.[1];
  if (typeof declared !== 'string') return false;
  const end = declared.indexOf(';');
  const mediaType = (end === -1 ? declared : declared.slice(0, end))
    .trim()
    .toLowerCase();
  return mediaType === 'text/plain';
}

/**
 * SAP's text in a refusal: the body (bytes read as UTF-8) as it came,
 * trimmed, when `headers` declare it plain text; none for any other body,
 * an empty one or none declared.
 */
export function sapTextOf(headers: unknown, data: unknown): string | undefined {
  if (!declaresPlainText(headers)) return undefined;
  const body = wireValueOf(data);
  const said =
    body.kind === 'text'
      ? body.text
      : body.kind === 'bytes'
        ? new TextDecoder().decode(body.bytes)
        : undefined;
  const text = said?.trim();
  return text === undefined || text === '' ? undefined : text;
}

/**
 * SAP's refusal in an answer or a thrown request failure — its status and
 * text — or `undefined` when SAP did not refuse (a `2xx`, no answer at
 * all). The value is from outside the type system: read guarded.
 */
export function sapRefusalOf(value: unknown): SapRefusal | undefined {
  try {
    const status = child(value, 'status');
    if (!isRefusalStatus(status)) return undefined;
    const text = sapTextOf(child(value, 'headers'), child(value, 'data'));
    return text === undefined ? { status } : { status, text };
  } catch {
    return undefined;
  }
}

/**
 * The call's connection, keeping the answer of the request it forwards
 * last — `answer` when SAP answered it, `refused` when that answer, or the
 * failure thrown for it, is SAP's refusal. Nothing else is changed or kept;
 * a throw goes on as it came.
 */
export class SapAnswerKeepingConnection implements IAbapConnection {
  answer: IAdtWireResponse | undefined;
  refused: SapRefusal | undefined;
  /**
   * `withText: false` keeps SAP's status alone: a request that carried a
   * git credential may be refused in words that repeat it (abapGit writes
   * the git host's answer into its exception), so its text is not kept.
   */
  constructor(
    private readonly connection: IAbapConnection,
    private readonly withText: boolean,
  ) {}
  connect(): Promise<void> {
    return this.connection.connect();
  }
  getBaseUrl(): Promise<string | undefined> {
    return this.connection.getBaseUrl();
  }
  getSessionId(): string | null {
    return this.connection.getSessionId();
  }
  setSessionType(type: SessionType): void {
    this.connection.setSessionType(type);
  }
  async makeAdtRequest(
    options: IAbapRequestOptions,
  ): Promise<IAdtWireResponse> {
    this.answer = undefined;
    this.refused = undefined;
    try {
      const answer = await this.connection.makeAdtRequest(options);
      this.answer = answer;
      this.refused = this.kept(sapRefusalOf(answer));
      return answer;
    } catch (thrown) {
      this.refused = this.kept(sapRefusalOf(child(thrown, 'response')));
      throw thrown;
    }
  }
  private kept(refused: SapRefusal | undefined): SapRefusal | undefined {
    if (refused === undefined || this.withText) return refused;
    return { status: refused.status };
  }
}
