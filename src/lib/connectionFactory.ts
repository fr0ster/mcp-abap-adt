/**
 * Builds an ABAP connection from settings and a credential.
 *
 * Which system a deployment dials, which credential it presents and which wire
 * it uses are three independent facts. This is the one place in the server
 * that builds a connector: the system kind and the wire follow from the
 * settings (`resolveSystemKind`, `connectionType`); the credential is the one
 * the caller hands in, and is never built here from `settings.authType`.
 * Where a credential comes from is `credentialSources.ts` and the broker's
 * `getProvider`.
 */

import {
  type CreatedConnection,
  createConnection,
  type IAdtTransport,
  type ILogger,
  type IWireBodyLogOptions,
  type SapConfig,
  type SapRfcConfig,
} from '@mcp-abap-adt/connection';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { ServerRefusal, systemTypeConflictWords } from './auth/serverRefusal';
import { carryConnectionKind } from './connectionKind';
import type { SourcedCredential } from './credentialSources';
import { asciiLower } from './plainText';
import {
  type AbapSystemKind,
  declaredSystemKindOf,
  declareSystemKind,
  statedSystemKind,
  stateSystemKind,
} from './systemKind';
import { child, childAt, entries } from './thrownValue';
import { decodeResponseBytes } from './wireResponse';
import {
  attemptOf,
  countSends,
  currentExchange,
  currentWireCall,
  inExchange,
  nextExchange,
  type WireExchange,
  wireConnectionId,
  wirePrefix,
  writeWireLine,
} from './wireTrace';
import { wireValueOf } from './wireValue';

export type { AbapSystemKind } from './systemKind';
export { statedSystemKind } from './systemKind';

/**
 * Which system this config dials: what `SAP_SYSTEM_TYPE` states (set by
 * `--system-type`, the environment, the `--env` file or YAML
 * `system-type`). It is required: nothing else decides it — not the
 * credential (a JWT is no sign of a cloud system), not the URL. None, or a
 * value other than `onprem`, `cloud` or `legacy`, is refused
 * (`system_type_required`) before anything is sent.
 */
export function resolveSystemKind(
  _config: SapConfig,
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
): AbapSystemKind {
  const kind = statedSystemKind(env.SAP_SYSTEM_TYPE);
  if (kind === undefined) throw new ServerRefusal('system_type_required');
  return kind;
}

/**
 * Whether the RFC wire should log what it carries, and how much of it.
 *
 * **Off unless asked for, and asked for by environment rather than by
 * argument.** The question this answers is diagnostic — "did the body we built
 * reach `SADT_REST_RFC_ENDPOINT` intact?" — and it is asked by whoever is
 * sitting in front of a misbehaving on-premise system, not by a caller writing
 * code. An argument would have to be threaded through every call site for a
 * switch nobody sets in production; an environment variable is read where the
 * transport is built and nowhere else. `DEBUG_CONNECTORS` already works this
 * way.
 *
 * `@mcp-abap-adt/connection` 8.1.0 is what made this possible, and it is also
 * why the output is safe to paste into an issue: it replaces the values of
 * `Authorization`, any `Cookie`, and anything matching `token`, `secret`,
 * `password`, `credential` or an API key with `[redacted]` — keeping the
 * names — and clips a body at `maxLoggedBodyChars`. Bodies themselves are not
 * redacted, so a body carrying a credential would still be logged: this is for
 * a payload under suspicion, not for routine logging.
 *
 * `DEBUG_RFC_BODY_CHARS` takes `0` for the size alone and `Infinity` for the
 * whole body; anything unparseable is left to the package, which falls back to
 * its own default rather than failing a connection over a debug option.
 */
/**
 * The logger the RFC wire writes to, which the switch has to provide itself.
 *
 * **Asking for the wire and getting nothing is the failure this exists to
 * prevent.** `RfcTransport` writes only when it has both `logWire` and a
 * logger, and the server builds its connections with a logger that is
 * silent unless `DEBUG_AUTH_LOG` is set (stdio) and a no-op on Streamable
 * HTTP. Handing that logger on, as this once did whenever the caller gave
 * one, set the option and printed nothing on the one path that matters most.
 *
 * So with `DEBUG_RFC_WIRE` the transport's lines go to stderr — each as
 * `[WIRE <prefix>] <LEVEL> <message>`, the prefix naming the connection, the
 * exchange and the call or run that made it (`wireTrace.ts`), as the HTTP
 * wire's do — and to the caller's logger as before: nothing is taken from it
 * or redirected. Without it, the transport gets the connection's logger
 * (`connectorLogger`).
 *
 * **It writes to stderr, and that is not a preference.** In stdio transport —
 * how this server is usually run — stdout carries JSON-RPC and nothing else.
 * `DefaultLogger` puts `debug` and `info` on stdout, so supplying one here
 * would interleave `RFC HEADERS: …` with the protocol and break the session
 * with the client.
 */
function wireLogger(
  logger: ILogger | null | undefined,
  named: { connection?: IAbapConnection },
  connectionLogger: ILogger | null | undefined,
): ILogger | null | undefined {
  if (!rfcWireOptions().logWire) return connectionLogger;
  return prefixedLogger('WIRE', logger, named, rfcBodyChars());
}

/**
 * The connection's own lines, on stderr, when `DEBUG_CONNECTORS=true` asks
 * for them — the session, the CSRF token, each request it executes —, each
 * with the prefix its wire lines carry (`wireTrace.ts`): `[CONN <prefix>]
 * <LEVEL> <message> [<meta as JSON>]`, so a line inside an exchange names
 * the exchange (its `x`, the one its wire lines carry).
 *
 * **Why the switch brings its own channel.** The server builds its
 * connections with its own logger, and that logger is silent unless
 * `DEBUG_AUTH_LOG` is set (stdio) or a no-op (Streamable HTTP): the
 * documented switch printed nothing on the server's path. The caller's
 * logger still gets every line as before — nothing is taken from it or
 * redirected —; stderr gets them beside, for the reason `wireLogger` gives.
 * Off, the caller's logger is handed on untouched.
 */
function connectorLogger(
  logger: ILogger | null | undefined,
  named: { connection?: IAbapConnection },
  bodyChars: number,
): ILogger | null | undefined {
  if (!connectorsAsked()) return logger;
  return prefixedLogger('CONN', logger, named, bodyChars);
}

/**
 * How much of a body the connection's own lines may show on stderr: the
 * wire's ceiling (`DEBUG_HTTP_BODY_CHARS`, `DEBUG_RFC_BODY_CHARS`) when its
 * wire log is on, else none — as the connection bounds its refusal
 * preview (`http` / `rfc` options: none without `logWire`).
 */
function connectionBodyChars(wire: 'http' | 'rfc'): number {
  if (wire === 'rfc') return rfcWireOptions().logWire ? rfcBodyChars() : 0;
  const options = httpWireOptions();
  return options.logWire ? options.bodyChars : 0;
}

/** The RFC wire's ceiling on a logged body: `DEBUG_RFC_BODY_CHARS`, else 2000. */
export function rfcBodyChars(): number {
  const ceiling = rfcWireOptions().maxLoggedBodyChars;
  return ceiling === undefined || Number.isNaN(ceiling) ? 2000 : ceiling;
}

/**
 * The connection's meta as a line shows it: a body field (`data`, `body`
 * — the connection's refusal preview) clipped at `bodyChars`, as
 * the connection clips it itself (`http`, `rfc`), so the line holds that
 * bound whatever the connection hands its logger; every other field as it
 * came.
 */
function shownMeta(meta: unknown, bodyChars: number): unknown {
  if (typeof meta !== 'object' || meta === null || Array.isArray(meta))
    return meta;
  const shown: Record<string, unknown> = {};
  for (const [name, value] of entries(meta)) {
    shown[name] =
      (name === 'data' || name === 'body') && value !== undefined
        ? clipText(
            typeof value === 'string' ? value : JSON.stringify(value),
            bodyChars,
          )
        : value;
  }
  return shown;
}

/** Whether `DEBUG_CONNECTORS` asks for the connection's own lines. */
export function connectorsAsked(): boolean {
  return process.env.DEBUG_CONNECTORS === 'true';
}

/**
 * A logger writing each line to stderr as `[<tag> <prefix>] <LEVEL>
 * <message> [<meta as JSON>]` — the prefix of the connection `named` holds
 * once built, of the exchange running, of the call — and handing it to
 * `logger` as it came.
 */
function prefixedLogger(
  tag: 'CONN' | 'WIRE',
  logger: ILogger | null | undefined,
  named: { connection?: IAbapConnection },
  bodyChars: number,
): ILogger {
  const write =
    (level: string, method: keyof ILogger): ILogger['debug'] =>
    (message, meta) => {
      const { connection } = named;
      const exchange =
        connection === undefined ? undefined : currentExchange(connection);
      const conn =
        connection === undefined ? undefined : wireConnectionId(connection);
      let facts = '';
      if (meta !== undefined) {
        try {
          facts = ` ${JSON.stringify(shownMeta(meta, bodyChars))}`;
        } catch {
          facts = '';
        }
      }
      writeWireLine(
        `[${tag} ${wirePrefix(conn, exchange)}] ${level} ${message}${facts}`,
      );
      logger?.[method](message, meta);
    };
  return {
    debug: write('DEBUG', 'debug'),
    info: write('INFO', 'info'),
    warn: write('WARN', 'warn'),
    error: write('ERROR', 'error'),
  };
}

/**
 * The HTTP wire's log options (`http`: `logWire`, `maxLoggedBodyChars`),
 * bounding the refusal preview of the connection's `Request failed` line:
 * none without `DEBUG_HTTP_WIRE`, else `DEBUG_HTTP_BODY_CHARS`.
 */
function httpLogOptions(): IWireBodyLogOptions {
  const { logWire, bodyChars } = httpWireOptions();
  return { logWire, maxLoggedBodyChars: logWire ? bodyChars : 0 };
}

export function rfcWireOptions(): {
  logWire: boolean;
  maxLoggedBodyChars?: number;
} {
  const asked =
    process.env.DEBUG_RFC_WIRE === 'true' || process.env.DEBUG_RFC_WIRE === '1';
  const ceiling = process.env.DEBUG_RFC_BODY_CHARS;
  return {
    logWire: asked,
    ...(ceiling === undefined || ceiling === ''
      ? {}
      : {
          maxLoggedBodyChars:
            ceiling === 'Infinity' ? Number.POSITIVE_INFINITY : Number(ceiling),
        }),
  };
}

/**
 * Every HTTP exchange on stderr, when asked for it.
 *
 * **Why this exists here.** There is no HTTP wire log anywhere else:
 * `@mcp-abap-adt/connection` logs the session, the CSRF token and the critical
 * section, and nothing about a request — measured 2026-09-28 by reading
 * `AbstractAbapConnection.js` and `HttpTransport.js`. `DEBUG_CONNECTORS` and
 * `DEBUG_ADT_LIBS` therefore answer nothing when the question is *what did we
 * send and what came back*, and `logWire` is an RFC transport option that the
 * HTTP transports do not take.
 *
 * That cost a whole diagnostic cycle: `CheckPackage` answered `isError: true`
 * for the polygon's own package with no message and no request, and the reason —
 * a guard refusing before the wire — was only visible by writing a throwaway
 * script that wrapped `makeAdtRequest` by hand. A switch belongs where the
 * connection is built, so the next such failure is readable from a test log.
 *
 * **Redaction.** Header VALUES are replaced by name — `authorization`, any
 * `cookie`, and anything containing `token`, `secret`, `password`, `credential`
 * or `apikey` — which is the rule `@mcp-abap-adt/connection` 8.1.0 applies to
 * the RFC wire. Bodies are printed as they are, clipped at
 * `DEBUG_HTTP_BODY_CHARS` (default 2000, `0` for the size alone, `Infinity` for
 * all of it): this is for a payload under suspicion, not for routine logging,
 * and a body carrying a credential would be logged.
 *
 * stderr, for the reason `wireLogger` gives above: in stdio transport stdout
 * carries JSON-RPC and nothing else.
 */
/** Header names redacted as a whole, lower-cased. */
const REDACTED_NAMES: ReadonlySet<string> = new Set([
  'authorization',
  'cookie',
  'set-cookie',
]);

/** Words that redact any header name holding them, lower-cased. */
const REDACTED_WORDS: readonly string[] = [
  'token',
  'secret',
  'password',
  'credential',
  'apikey',
  'api-key',
];

/** Whether a header's value is redacted in the wire log, by its name in any case (ASCII). */
export function isRedactedHeader(name: string): boolean {
  const lower = asciiLower(name);
  return (
    REDACTED_NAMES.has(lower) ||
    REDACTED_WORDS.some((word) => lower.includes(word))
  );
}

function httpWireOptions(): { logWire: boolean; bodyChars: number } {
  const asked =
    process.env.DEBUG_HTTP_WIRE === 'true' ||
    process.env.DEBUG_HTTP_WIRE === '1';
  const ceiling = process.env.DEBUG_HTTP_BODY_CHARS;
  const bodyChars =
    ceiling === undefined || ceiling === ''
      ? 2000
      : ceiling === 'Infinity'
        ? Number.POSITIVE_INFINITY
        : Number(ceiling);
  return {
    logWire: asked,
    bodyChars:
      Number.isFinite(bodyChars) || bodyChars === Number.POSITIVE_INFINITY
        ? bodyChars
        : 2000,
  };
}

/** A body as a log line shows it: text as it is, anything else as JSON, clipped at `ceiling`. */
function clip(
  body: Partial<Pick<IAdtWireResponse, 'data'>>,
  ceiling: number,
): string {
  const value = wireValueOf(body.data);
  const text = value.kind === 'text' ? value.text : JSON.stringify(body.data);
  if (text === undefined || text === null) return '';
  return clipText(text, ceiling);
}

/** A text as a log line shows it: clipped at `ceiling`, its size alone at `0`. */
function clipText(text: string | undefined, ceiling: number): string {
  if (text === undefined) return '';
  if (ceiling <= 0) return `(${text.length} chars, not logged)`;
  return text.length > ceiling
    ? `${text.slice(0, ceiling)}… (${text.length} chars)`
    : text;
}

function safeHeaders(headers: Readonly<Record<string, string>>): string {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    out[name] = isRedactedHeader(name) ? '[redacted]' : value;
  }
  return JSON.stringify(out);
}

/**
 * Wrap `makeAdtRequest` so each exchange prints. Returns the connection
 * untouched when the switch is off — no wrapper, no cost, no behaviour to
 * explain in production.
 */
/**
 * Every body the connection answers as text: bytes (a `Buffer`) decoded as
 * UTF-8 before anything reads them — an analyser, a reading, the raw
 * recorder — so an `exc:exception` on a `200` is refused whether it came as
 * bytes or as a string (Codex round 8). A refusal the connection throws
 * carries its response's body decoded too.
 */
export function withDecodedBodies<T extends IAbapConnection>(connection: T): T {
  const original = connection.makeAdtRequest.bind(connection);
  connection.makeAdtRequest = async (
    options: IAbapRequestOptions,
  ): Promise<IAdtWireResponse> => {
    try {
      const answer = await original(options);
      return answer.data instanceof Uint8Array
        ? { ...answer, data: new TextDecoder().decode(answer.data) }
        : answer;
    } catch (thrown) {
      // A thrown value is outside the type system: its response read as a
      // wire answer, and its bytes decoded in place on the thrown object.
      decodeThrownBody(thrown);
      throw thrown;
    }
  };
  return connection;
}

/** A thrown request failure's response body decoded to UTF-8 in place, when it is bytes. */
function decodeThrownBody(thrown: unknown): void {
  if (typeof thrown !== 'object' || thrown === null) return;
  decodeResponseBytes(Reflect.get(thrown, 'response'));
}

export function withHttpWireLog<T extends IAbapConnection>(connection: T): T {
  const { logWire, bodyChars } = httpWireOptions();
  // No wire log: the connection's own lines (`DEBUG_CONNECTORS`) still name
  // the exchange they belong to.
  if (!logWire) {
    return connectorsAsked() ? withExchangeScope(connection) : connection;
  }
  const original = connection.makeAdtRequest.bind(connection);
  const conn = wireConnectionId(connection);
  connection.makeAdtRequest = async (
    options: IAbapRequestOptions,
  ): Promise<IAdtWireResponse> => {
    // One prefix for every line of the exchange (`wireTrace.ts`): the
    // connection, the exchange's number in the process, the request id the
    // caller states, the call or run it serves.
    // `try` read per line: the request's lines are written before its first
    // attempt (`-`), the answer's after the attempt that answered.
    const exchange: WireExchange = {
      connection,
      x: nextExchange(),
      rid: statedRequestId(options.headers),
      tries: 0,
      outcomes: [],
    };
    const call = currentWireCall();
    const tag = () => `[WIRE ${wirePrefix(conn, exchange, call)}]`;
    // A thrown exchange's lines: the attempt whose send produced what the
    // connection threw, by identity (`attemptOf`) — `-` when none did.
    const thrownTag = (thrown: unknown) =>
      `[WIRE ${wirePrefix(conn, { ...exchange, tries: attemptOf(exchange, thrown) ?? 0 }, call)}]`;
    const send = (sent: IAbapRequestOptions) =>
      inExchange(exchange, () => original(sent));
    // `noLog` (spec §3.4): the method, the path without its query, the
    // integer status and the byte count — nothing of the request or the
    // answer beside, on either branch.
    if (options.noLog === true)
      return quietExchange(tag, thrownTag, options, send);
    writeWireLine(
      `${tag()} ${String(options.method ?? '?')} ${String(options.url ?? '?')}`,
    );
    if (wireValueOf(options.params).kind !== 'undefined') {
      writeWireLine(`${tag()} params ${JSON.stringify(options.params)}`);
    }
    if (options.headers !== undefined) {
      writeWireLine(`${tag()} headers ${safeHeaders(options.headers)}`);
    }
    if (wireValueOf(options.data).kind !== 'undefined') {
      writeWireLine(`${tag()} body ${clip(options, bodyChars)}`);
    }
    try {
      const answer = await send(options);
      writeWireLine(
        `${tag()} → ${String(answer.status ?? '?')} ${String(answer.statusText ?? '')}`,
      );
      if (wireValueOf(answer.data).kind !== 'undefined') {
        writeWireLine(`${tag()} → body ${clip(answer, bodyChars)}`);
      }
      return answer;
    } catch (error: unknown) {
      const status = childAt(error, 'response', 'status');
      const body = childAt(error, 'response', 'data');
      writeWireLine(
        `${thrownTag(error)} → threw ${String(status ?? '')} ${String(child(error, 'message') ?? error)}`,
      );
      if (body !== undefined) {
        writeWireLine(
          `${thrownTag(error)} → body ${clip({ data: body }, bodyChars)}`,
        );
      }
      throw error;
    }
  };
  return connection;
}

/**
 * Each request of `connection` run as an exchange of its own
 * (`wireTrace.ts`), so the lines the connection and its transport write
 * inside it carry its `x` — where no HTTP wire log runs it: an RFC
 * connection, or an HTTP one with `DEBUG_CONNECTORS` alone.
 */
function withExchangeScope<T extends IAbapConnection>(connection: T): T {
  const original = connection.makeAdtRequest.bind(connection);
  connection.makeAdtRequest = (
    options: IAbapRequestOptions,
  ): Promise<IAdtWireResponse> =>
    inExchange(
      {
        connection,
        x: nextExchange(),
        rid: statedRequestId(options.headers),
        tries: 0,
      },
      () => original(options),
    );
  return connection;
}

/**
 * The `sap-adt-request-id` the caller's headers state, its name in any case;
 * `undefined` when they state none — the connection then mints one after
 * this log's wrapper, and puts it on nothing it answers.
 */
function statedRequestId(
  headers: Readonly<Record<string, string>> | undefined,
): string | undefined {
  for (const [name, value] of Object.entries(headers ?? {})) {
    if (asciiLower(name) === 'sap-adt-request-id') return value;
  }
  return undefined;
}

/** A `noLog` exchange's wire lines: method and path, then the integer status and the bytes. */
async function quietExchange(
  tag: () => string,
  thrownTag: (thrown: unknown) => string,
  options: IAbapRequestOptions,
  send: (options: IAbapRequestOptions) => Promise<IAdtWireResponse>,
): Promise<IAdtWireResponse> {
  writeWireLine(
    `${tag()} ${String(options.method ?? '?')} ${pathnameOf(String(options.url ?? ''))}`,
  );
  try {
    const answer = await send(options);
    const count = byteCountOf(answer.data);
    const bytes = count === undefined ? '' : ` ${count} bytes`;
    writeWireLine(`${tag()} → ${integerOr(answer.status)}${bytes}`);
    return answer;
  } catch (error: unknown) {
    writeWireLine(
      `${thrownTag(error)} → threw ${integerOr(childAt(error, 'response', 'status'))}`,
    );
    throw error;
  }
}

/**
 * The pathname of a request URL, parsed (a relative one against a dummy
 * base): never its authority, userinfo, query or fragment; `?` when it is
 * no URL.
 */
function pathnameOf(url: string): string {
  try {
    return new URL(url, 'http://wire.invalid').pathname;
  } catch {
    return '?';
  }
}

/**
 * An answer body's byte count: a text's UTF-8 length, the byte length of an
 * `ArrayBuffer`, a `DataView` or any typed-array view; `undefined` for
 * anything else. The body itself is read for nothing more.
 * A byte length that throws leaves the line without a count; the request's own result is untouched.
 */
function byteCountOf(data: unknown): number | undefined {
  try {
    if (typeof data === 'string') return Buffer.byteLength(data);
    if (ArrayBuffer.isView(data)) return data.byteLength;
    if (data instanceof ArrayBuffer) return data.byteLength;
  } catch {
    return undefined;
  }
  return undefined;
}

/** A status as an integer, else `?`. */
function integerOr(status: unknown): string {
  return typeof status === 'number' && Number.isInteger(status)
    ? String(status)
    : '?';
}

/** How a connection was built, so a sibling can be opened exactly like it. */
export interface ConnectionRecord {
  settings: SapConfig;
  /**
   * The system kind it was built for, as stated when it was built: a sibling
   * is built for this kind, never for what `SAP_SYSTEM_TYPE` says later.
   */
  kind: AbapSystemKind;
  credential: SourcedCredential;
  logger?: ILogger | null | undefined;
  /** Where the destination's scripts call RFC beside HTTP (`withScriptRfc`). */
  scriptRfc?: SapRfcConfig | undefined;
}

const records = new WeakMap<object, ConnectionRecord>();

/**
 * The system kind a connection was built for: the kind the factory
 * recorded when it built it (`resolveSystemKind` then). A connection the
 * factory did not build (an embedder's own) has no settings: the kind the
 * server states for it (`declared`, the server's `systemType` option) wins,
 * then the kind declared for it (`declareSystemKind`), then — for a
 * server's connection only — `SAP_SYSTEM_TYPE`. A connection a handler
 * group registered on a plain McpServer handed its tool (`stateSystemKind`)
 * has the kind the group's context states, or none: the environment is not
 * read for it. `undefined` when none states one — the kind is never
 * guessed, not from the URL either. What a missing kind means is the
 * host's rules'.
 *
 * A call is dispatched on the one kind of the server, the registration or
 * the exporter that runs it, stamped on its connection before the call
 * (`declareSystemKind`, `stateSystemKind`); one whose recorded or declared
 * kind is another is refused `system_type_conflict` before (the owner,
 * 2026-11-17). This reads that kind; it records nothing.
 */
export function systemKindOf(
  connection: object,
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
  declared?: string,
): AbapSystemKind | undefined {
  const record = records.get(connection);
  if (record) return record.kind;
  if (declared) return statedSystemKind(declared);
  const stated = declaredSystemKindOf(connection);
  // A plain registration stated none: no kind, the environment not read.
  if (stated === 'none') return undefined;
  return stated ?? statedSystemKind(env.SAP_SYSTEM_TYPE);
}

/**
 * The one admission of a connection on the one kind (the owner,
 * 2026-11-17), wherever a connection is handed to work — the main one
 * (`getConnection`), a fresh one (`openFreshConnection`), a plain
 * registration's or an exporter's (`inStatedScope`): its recorded kind (the
 * factory's record) or declared kind (`declareSystemKind`), when it is
 * another than `kind`, is `system_type_conflict`, before it is connected or
 * used; a connection with no kind of its own is given `kind` (declared), so
 * its dispatch never falls back to `SAP_SYSTEM_TYPE`. A recorded or
 * declared kind is never overwritten. `undefined`: admitted, or no kind is
 * in force.
 */
export function admitOnKind(
  connection: object,
  kind: AbapSystemKind | undefined,
): ServerRefusal | undefined {
  if (kind === undefined) return undefined;
  const recorded = records.get(connection)?.kind;
  const declared = declaredSystemKindOf(connection);
  const stated = declared === 'none' ? undefined : declared;
  for (const other of [recorded, stated]) {
    if (other !== undefined && other !== kind) {
      return new ServerRefusal(
        'system_type_conflict',
        systemTypeConflictWords(other, kind),
      );
    }
  }
  if (recorded === undefined && stated === undefined) {
    declareSystemKind(connection, kind);
  }
  return undefined;
}

/**
 * Gives `view` — a connection built over `outer` (a batch connection, a
 * forwarding or recording view) — the system kind and the transport kind
 * (`carryConnectionKind`) `outer` has
 * (`systemKindOf`). An `outer` with no kind gives the view none, and nothing
 * (`SAP_SYSTEM_TYPE` above all) is read for the view later. Answers `view`.
 */
export function withSystemKindOf<V extends object>(
  view: V,
  outer: IAbapConnection,
): V {
  // The transport kind travels with the system kind (`isRfcConnection`).
  carryConnectionKind(view, outer);
  const kind = systemKindOf(outer);
  if (kind !== undefined) declareSystemKind(view, kind);
  else stateSystemKind(view, undefined);
  return view;
}

/**
 * The record of a connection this factory built — its settings, credential
 * and the kind it was built for, so a sibling is built exactly like it
 * (`createAbapConnection(…, record.kind)`); undefined for any other.
 */
export function siblingRecordOf(
  connection: object,
): ConnectionRecord | undefined {
  return records.get(connection);
}

/**
 * `built`, a connection of this factory over HTTP, recorded with the RFC
 * address its destination states for its scripts' calls; given none, as it
 * was. Nothing is opened: a run's first `mcp.rfcCall` opens its conversation.
 */
export function withScriptRfc<C extends object>(
  built: C,
  scriptRfc: SapRfcConfig | undefined,
): C {
  const record = records.get(built);
  if (record !== undefined && scriptRfc !== undefined) {
    records.set(built, { ...record, scriptRfc });
  }
  return built;
}

/** An RFC config handed to the factory for ABAP Cloud, which has only HTTP. */
export const CLOUD_OVER_RFC_WORDS =
  'ABAP Cloud is served over HTTP: an RFC config (connectionType rfc) is not built for it — SAP_SYSTEM_TYPE, SAP_CONNECTION_TYPE';

export function createAbapConnection(
  settings: SapConfig,
  /**
   * The credential the connection presents, from one of the three sources
   * (`credentialSources.ts`): a credential built anywhere else does not
   * compile here.
   */
  sourcedCredential: SourcedCredential,
  logger?: ILogger | null | undefined,
  sessionId?: string,
  /**
   * An existing SAP session to build the instance on (connection 17): the
   * cookies an earlier instance's `sessionCookies()` returned. `connect()`
   * then logs on nowhere and asks SAP, without the credential, whether that
   * session lives. HTTP only: over RFC connection refuses it.
   */
  session?: string,
  /**
   * The system kind to build for, when it is already known: a sibling of a
   * connection this factory built passes the kind recorded for it
   * (`siblingRecordOf`), never the current `SAP_SYSTEM_TYPE`. Absent, the
   * kind is what `SAP_SYSTEM_TYPE` states now (`resolveSystemKind`).
   */
  kind: AbapSystemKind = resolveSystemKind(settings),
): CreatedConnection {
  // connection's `createConnection` with the system and the wire stated: the
  // choice is this server's, made from the settings as before; the connector
  // and its transport are connection's (connection 16). Each spec's `config`
  // is built inside the branch that narrowed the settings' wire.
  const credential = sourcedCredential.provider;
  // The connection's own lines (`DEBUG_CONNECTORS`) name it once it exists.
  const named: { connection?: IAbapConnection } = {};
  const connectionLogger = connectorLogger(
    logger,
    named,
    connectionBodyChars(settings.connectionType === 'rfc' ? 'rfc' : 'http'),
  );
  const sessionPart = sessionId !== undefined ? { sessionId } : {};
  const resumed = session !== undefined ? { session } : {};
  const built = ((): CreatedConnection => {
    if (settings.connectionType === 'rfc') {
      // ABAP Cloud has one wire, HTTP: an RFC config is not built for it.
      if (kind === 'cloud') {
        throw new Error(CLOUD_OVER_RFC_WORDS);
      }
      // No `session` over RFC: its session is a conversation, which cannot
      // be taken over (no runtime file is kept of one).
      if (session !== undefined) {
        throw new Error(
          'An RFC session cannot be taken over by another process',
        );
      }
      const rfc = createConnection({
        config: settings,
        credential,
        logger: connectionLogger,
        ...sessionPart,
        system: 'onprem',
        transport: 'rfc',
        wireLogger: wireLogger(logger, named, connectionLogger),
        rfc: rfcWireOptions(),
      });
      // Its transport's lines name the exchange they belong to.
      return rfcWireOptions().logWire || connectorsAsked()
        ? withExchangeScope(rfc)
        : rfc;
    }

    if (kind === 'cloud') {
      return withHttpWireLog(
        createConnection({
          config: settings,
          credential,
          logger: connectionLogger,
          ...sessionPart,
          ...resumed,
          system: 'cloud',
          transport: 'http',
          wireLogger: connectionLogger,
          http: httpLogOptions(),
        }),
      );
    }

    // TLS material reaches the wire through the logon, not through the
    // transport's options.
    return withHttpWireLog(
      createConnection({
        config: settings,
        credential,
        logger: connectionLogger,
        ...sessionPart,
        ...resumed,
        system: 'onprem',
        transport: 'http',
        wireLogger: connectionLogger,
        http: httpLogOptions(),
      }),
    );
  })();

  named.connection = built;
  // Each request its transport sends numbered on its exchange (`try`), when
  // a log names exchanges at all.
  if (
    connectorsAsked() ||
    httpWireOptions().logWire ||
    rfcWireOptions().logWire
  ) {
    const transport: IAdtTransport = built.transport;
    countSends(built, transport);
  }
  withDecodedBodies(built);
  records.set(built, {
    settings,
    credential: sourcedCredential,
    logger,
    kind,
  });
  return built;
}
