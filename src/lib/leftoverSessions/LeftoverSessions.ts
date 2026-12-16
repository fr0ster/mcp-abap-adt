/**
 * The SAP sessions a server process holds, kept as files so that a process
 * killed from outside (`SIGKILL`, OOM, a host that kills its child) leaves
 * them behind for the user to see and log off, through the two
 * leftover-session tools, and so that the next stdio process of the same
 * destination is born on the one it finds (`claimTheOne`). It logs off
 * nothing and picks nothing among several: with more than one, none is
 * taken, and they stay for the user.
 *
 * **The owner.** One object per process, created by the host (the launcher,
 * or an embedder) and handed to its server instances; no module global. An
 * instance without one keeps no file and answers the tools "not available
 * here".
 *
 * **The runtime file.** `<config dir>/runtime/` (`runtimeDirectory`), the
 * directory `0700`, each file `0600`, named by its session's handle (128
 * random bits). One per owned HTTP connection that holds a session: an
 * instance's own (`built`) and each debugger connection (`debugger`). It
 * holds everything a resume needs beside what the process already has from
 * its destination: the writing process (pid and start time), the role, the
 * destination's name and where it points (URL, client, system kind, wire),
 * the backend user the destination states (none for a token credential:
 * shown in the listing only), the system information the session was
 * looked up with (on ABAP Cloud the user and system id `systeminformation`
 * answered; `null` until known, and on-premise) and the session's cookies
 * (`sessionCookies()`) — no credential. Written once the connection holds
 * a session, again once its system information is known, and again after a
 * request whose answer changed its cookies;
 * marked `logoff: "written"` once that connection's logoff was written
 * (`whenLogoffWritten`: the answer not seen yet); deleted only once its
 * logoff completed — written, and its `flushGoodbye()` settled
 * (`whenLogoffCompleted`) — so it survives a process that died without its
 * logoff and one that exited before the logoff completed (the forced close
 * exits after the writes, without the flush): the next process of the
 * destination lists it, a marked one as `logoff: "written-unanswered"` —
 * very probably already ended by SAP (measured 2026-12-16) — and an
 * unmarked one as `logoff: "unwritten"` (a record written before the mark
 * existed, 2026-12-16, is unmarked too). The mark keeps `written_at` (the
 * session's last write) and adds `logoff_written_at`. No timer. Never logged, never shown to the
 * model: the cookies act as the user while the session lives.
 *
 * RFC connections get no file: an RFC session is its conversation (a
 * socket) and cannot be picked up by another process.
 *
 * **Whose file.** A file is the caller's when it names the caller's
 * destination — its name and where it points (URL, client, system kind,
 * wire) — read from the file and the destination alone: nothing is asked of
 * SAP to list, resume or log off. On stdio the destination is who calls: the
 * user and the credential are fixed for the process. Someone else's file
 * and an unknown handle get the same answer: not available. A file whose
 * process is alive (pid and start time) is never listed or touched — it is
 * that process's, this one's included. No TTL: a file stays until the user
 * acts, and SAP's answer decides whether its session is alive.
 *
 * **Claims.** Before a resume (at a stdio start) or a logoff, a process claims the file by
 * renaming it to `<handle>.claimed.<pid>.<start>`: an atomic rename, so of
 * two processes one acts and the other answers "not available". A claimed
 * file whose claimer died is available again, as any dead process's file.
 *
 * **Format.** `format: 3`, with `logoff` (`"written"`, or `null` /
 * absent: not marked) and `logoff_written_at` since 2026-12-16. A file of another format (format 1
 * named no destination, format 2 no system information) is not read: never
 * listed, resumed or logged off.
 */

import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { SapConfig } from '@mcp-abap-adt/connection';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { resolveSystemKind } from '../connectionFactory';
import { type JsonValue, jsonAt, parseJson } from '../json';
import {
  isEnded,
  whenLogoffCompleted,
  whenLogoffWritten,
} from '../ownedConnections';
import type { AbapSystemKind } from '../systemKind';
import {
  nodeProcessProbe,
  type ProcessProbe,
  type ProcessStamp,
} from './processStamp';

/** What a held session is to its instance. */
export type LeftoverRole = 'built' | 'debugger';

/**
 * Whose a session is: the destination it was opened for — its name and where
 * it points — and, for the listing only, the backend user it states.
 */
export interface SessionIdentity {
  /** The destination's name, as the process serves it. */
  destination: string;
  /** The system's URL, without a trailing slash. */
  url: string;
  /** The client; `''` when none is stated. */
  client: string;
  system: 'onprem' | 'cloud';
  /** Only HTTP sessions are kept. */
  wire: 'http';
  /**
   * The backend user the destination states, upper case; `null` when it
   * states none (a token credential). Shown, never matched.
   */
  user: string | null;
}

/** A leftover session, as the list tool shows it: no cookie. */
export interface LeftoverListing {
  handle: string;
  role: LeftoverRole;
  destination: {
    name: string;
    url: string;
    client: string;
    system: 'onprem' | 'cloud';
  };
  user: string | null;
  written_at: string;
  /**
   * `written-unanswered`: the ended process wrote its logoff and ended
   * before SAP's answer was seen — the session is very probably ended;
   * `unwritten`: not marked written — no logoff of it was written, or the
   * record is older than the mark (written before 2026-12-16).
   */
  logoff: LeftoverLogoff;
}

/** Whether a leftover session's logoff was written by its ended process. */
export type LeftoverLogoff = 'written-unanswered' | 'unwritten';

/**
 * The system information a session was looked up with (ABAP Cloud's
 * `systeminformation`: the session user as the responsible, the system id as
 * the master system), as the server keeps it. Each is absent when the system
 * named none.
 */
export interface KnownSystem {
  responsible?: string | undefined;
  masterSystem?: string | undefined;
}

/**
 * A leftover session claimed for one operation of this process: its file
 * renamed to a name carrying this process (`<handle>.claimed.<pid>.<start>`),
 * so another process cannot act on it at the same time.
 */
export interface ClaimedSession {
  handle: string;
  role: LeftoverRole;
  /** The session's cookies: a secret, handed only to the connection. */
  cookies: string;
  /** The system information the file carries; absent when it carries none. */
  system?: KnownSystem;
  /** The claimed file's name in the runtime directory. */
  file: string;
}

/** The system information as the file holds it. */
type FileSystem = {
  responsible: string | null;
  master_system: string | null;
};

/** What the file holds. */
interface RuntimeFile {
  format: 3;
  pid: number;
  start: string | null;
  role: LeftoverRole;
  destination: {
    name: string;
    url: string;
    client: string;
    system: 'onprem' | 'cloud';
    wire: 'http';
  };
  user: string | null;
  /** `null`: not known (not yet looked up, or on-premise, where nothing is). */
  system: FileSystem | null;
  cookies: string;
  written_at: string;
  /** `written`: its logoff was written, its answer not seen; `null`: not marked. */
  logoff: 'written' | null;
  /** When the mark was written; `null` without the mark. `written_at` keeps the last session write. */
  logoff_written_at: string | null;
}

/** A connection whose session this process keeps a file of. */
interface Tracked {
  handle: string;
  role: LeftoverRole;
  identity: SessionIdentity;
  /** The cookies last written; `null` before the first write. */
  cookies: string | null;
  /** The system information to write; `null` while not known. */
  system: FileSystem | null;
  /** Its logoff completed: nothing is written for it any more. */
  ended: boolean;
  /** Its logoff was written (`whenLogoffWritten`): the file says so. */
  logoffWritten: boolean;
  /** The `written_at` of the last write; `null` before the first. */
  writtenAt: string | null;
  /** The claimed file of a resumed session, kept until `<handle>` landed. */
  claimedFile?: string;
}

/** The fixed words of a runtime file that could not be written or deleted. */
export const RUNTIME_FILE_FAILED_WORDS =
  '[MCP] A runtime file of a held SAP session could not be written or deleted';

const HEX = '0123456789abcdef';

/** A handle: 32 lower-case hex digits (128 bits). Plain code. */
export function isHandle(value: string): boolean {
  if (value.length !== 32) return false;
  for (const c of value) if (!HEX.includes(c)) return false;
  return true;
}

function newHandle(): string {
  return randomBytes(16).toString('hex');
}

function withoutTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end -= 1;
  return url.slice(0, end);
}

/**
 * The identity of a session opened for `destination` with `settings`: where
 * they point, and the backend user they state (`SAP_USERNAME`, or the
 * destination's login) — `null` when none (a token credential). `undefined`
 * over RFC: an RFC session is its conversation and keeps no file.
 */
export function sessionIdentity(
  destination: string,
  settings: SapConfig,
  login?: string,
  /** The kind the session is built for (the server's); absent, `SAP_SYSTEM_TYPE`. */
  kind?: AbapSystemKind,
): SessionIdentity | undefined {
  // Narrowed by the wire: an HTTP config states its URL.
  if (settings.connectionType === 'rfc') return undefined;
  const user = (settings.username ?? login ?? '').trim().toUpperCase();
  return {
    destination,
    url: withoutTrailingSlashes(settings.url.trim()),
    client: (settings.client ?? '').trim(),
    system: kind ?? resolveSystemKind(settings),
    wire: 'http',
    user: user === '' ? null : user,
  };
}

/** A runtime file's name: `<handle>`, or `<handle>.claimed.<pid>.<start in hex>`. */
interface FileName {
  name: string;
  handle: string;
  /** The process that claimed it, when it is claimed. */
  claimer?: ProcessStamp;
}

const CLAIMED = '.claimed.';

function claimedName(handle: string, by: ProcessStamp): string {
  const start = by.start === null ? '' : Buffer.from(by.start).toString('hex');
  return `${handle}${CLAIMED}${by.pid}.${start}`;
}

/** A runtime file's name read back; `undefined` for anything else. Plain code. */
function parseName(name: string): FileName | undefined {
  if (name.length === 32) {
    return isHandle(name) ? { name, handle: name } : undefined;
  }
  const handle = name.slice(0, 32);
  if (!isHandle(handle) || !name.startsWith(CLAIMED, 32)) return undefined;
  const rest = name.slice(32 + CLAIMED.length);
  const dot = rest.indexOf('.');
  if (dot <= 0) return undefined;
  const pidText = rest.slice(0, dot);
  const hex = rest.slice(dot + 1);
  for (const c of pidText) if (c < '0' || c > '9') return undefined;
  if (hex.length % 2 !== 0) return undefined;
  for (const c of hex) if (!HEX.includes(c)) return undefined;
  const pid = Number(pidText);
  if (!Number.isSafeInteger(pid)) return undefined;
  return {
    name,
    handle,
    claimer: {
      pid,
      start: hex === '' ? null : Buffer.from(hex, 'hex').toString(),
    },
  };
}

/** Whether two sessions are the same caller's: the same destination, pointing to the same place. The user is not read. */
function sameCaller(a: SessionIdentity, b: SessionIdentity): boolean {
  return (
    a.destination === b.destination &&
    a.url === b.url &&
    a.client === b.client &&
    a.system === b.system &&
    a.wire === b.wire
  );
}

/**
 * A connection as the leftover sessions read it: the members of
 * `IAbapConnection` they call, each optional here as the registry's are.
 */
type LeftoverConnection = Partial<
  Pick<
    IAbapConnection,
    'sessionCookies' | 'makeAdtRequest' | 'disconnect' | 'flushGoodbye'
  >
>;

/** The connection's session cookies; `null` without. */
function cookiesOf(connection: LeftoverConnection): string | null {
  try {
    return connection.sessionCookies?.() || null;
  } catch {
    return null;
  }
}

/** A parsed file, or `undefined` for anything that is not one. */
function parseFile(text: string): RuntimeFile | undefined {
  const value = parseJson(text);
  if (value === undefined) return undefined;
  const format = jsonAt(value, 'format');
  const pid = jsonAt(value, 'pid');
  const start = jsonAt(value, 'start');
  const role = jsonAt(value, 'role');
  const user = jsonAt(value, 'user');
  const system = jsonAt(value, 'system');
  const cookies = jsonAt(value, 'cookies');
  const writtenAt = jsonAt(value, 'written_at');
  const logoff = jsonAt(value, 'logoff');
  const logoffWrittenAt = jsonAt(value, 'logoff_written_at');
  const destination = jsonAt(value, 'destination');
  const name = jsonAt(destination, 'name');
  const url = jsonAt(destination, 'url');
  const client = jsonAt(destination, 'client');
  const kind = jsonAt(destination, 'system');
  const wire = jsonAt(destination, 'wire');
  if (
    format !== 3 ||
    !isFileSystem(system) ||
    typeof pid !== 'number' ||
    !(start === null || typeof start === 'string') ||
    (role !== 'built' && role !== 'debugger') ||
    typeof name !== 'string' ||
    typeof url !== 'string' ||
    typeof client !== 'string' ||
    (kind !== 'onprem' && kind !== 'cloud') ||
    wire !== 'http' ||
    !(user === null || typeof user === 'string') ||
    typeof cookies !== 'string' ||
    cookies === '' ||
    typeof writtenAt !== 'string' ||
    !(logoff === undefined || logoff === null || logoff === 'written') ||
    !(
      logoffWrittenAt === undefined ||
      logoffWrittenAt === null ||
      typeof logoffWrittenAt === 'string'
    )
  ) {
    return undefined;
  }
  return {
    format,
    pid,
    start,
    role,
    destination: { name, url, client, system: kind, wire },
    user,
    system,
    cookies,
    written_at: writtenAt,
    logoff: logoff === 'written' ? 'written' : null,
    logoff_written_at:
      typeof logoffWrittenAt === 'string' ? logoffWrittenAt : null,
  };
}

/** Whether `value` is a file's system information: `null`, or both fields a string or `null`. */
function isFileSystem(
  value: JsonValue | undefined,
): value is FileSystem | null {
  if (value === null) return true;
  const responsible = jsonAt(value, 'responsible');
  const master = jsonAt(value, 'master_system');
  return (
    (responsible === null || typeof responsible === 'string') &&
    (master === null || typeof master === 'string')
  );
}

/** The file's system information as the server keeps it; `undefined` when it carries none. */
function knownSystemOf(system: FileSystem | null): KnownSystem | undefined {
  if (system === null) return undefined;
  return {
    ...(system.responsible !== null && { responsible: system.responsible }),
    ...(system.master_system !== null && {
      masterSystem: system.master_system,
    }),
  };
}

function identityOfFile(file: RuntimeFile): SessionIdentity {
  return {
    destination: file.destination.name,
    url: file.destination.url,
    client: file.destination.client,
    system: file.destination.system,
    wire: file.destination.wire,
    user: file.user,
  };
}

export interface LeftoverSessionsOptions {
  /** The runtime directory (`runtimeDirectory()`). */
  directory: string;
  /** Who this process is and whether another lives; default this machine's. */
  probe?: ProcessProbe;
  /** The clock of `written_at`. */
  now?: () => Date;
  /** Where a failed write or delete is said, in fixed words; default stderr. */
  report?: (line: string) => void;
}

export class LeftoverSessions {
  readonly directory: string;
  private readonly probe: ProcessProbe;
  private readonly now: () => Date;
  private readonly report: (line: string) => void;
  /** Keyed weakly: each kept connection's file. */
  private readonly tracked = new WeakMap<object, Tracked>();
  /** Keyed weakly: what each connection was built for, so a sibling inherits it. */
  private readonly identities = new WeakMap<object, SessionIdentity>();

  constructor(options: LeftoverSessionsOptions) {
    this.directory = options.directory;
    this.probe = options.probe ?? nodeProcessProbe();
    this.now = options.now ?? (() => new Date());
    this.report =
      options.report ??
      ((line) => {
        process.stderr.write(`${line}\n`);
      });
  }

  /**
   * Keeps a file of `connection`'s session from now on, under `handle` (a
   * new one by default): written now if it holds a session, again after a
   * request whose answer changed its cookies, deleted once its logoff
   * completed (written, then its `flushGoodbye()` settled) and never on the
   * write alone. A connection already ended, or already kept, is left alone.
   */
  track(
    connection: LeftoverConnection,
    role: LeftoverRole,
    identity: SessionIdentity,
    handle: string = newHandle(),
  ): void {
    this.identities.set(connection, identity);
    if (isEnded(connection) || this.tracked.has(connection)) return;
    const entry: Tracked = {
      handle,
      role,
      identity,
      cookies: null,
      system: null,
      ended: false,
      logoffWritten: false,
      writtenAt: null,
    };
    this.tracked.set(connection, entry);
    // Written, its answer not seen yet: the file says so, so a process that
    // ends before the answer (the forced close) leaves it marked.
    whenLogoffWritten(connection, () => {
      entry.logoffWritten = true;
      if (entry.cookies !== null && !entry.ended) {
        this.write(entry, entry.cookies);
      }
    });
    whenLogoffCompleted(connection, () => {
      entry.ended = true;
      if (entry.cookies !== null) this.remove(entry.handle);
    });
    this.watch(connection);
    this.refresh(connection);
  }

  /**
   * Keeps a file of a connection opened beside `origin` (a debugger's own),
   * for the identity `origin` was built for. Nothing when that is unknown.
   */
  trackSibling(
    connection: LeftoverConnection,
    role: LeftoverRole,
    origin: LeftoverConnection,
  ): void {
    const identity = this.identities.get(origin);
    if (identity !== undefined) this.track(connection, role, identity);
  }

  /** The caller's leftover sessions: dead processes' files of `identity`. */
  list(identity: SessionIdentity): LeftoverListing[] {
    const listed: LeftoverListing[] = [];
    const seen = new Set<string>();
    for (const entry of this.available()) {
      if (seen.has(entry.handle)) continue;
      const file = this.read(entry.name);
      if (file === undefined || this.alive(file)) continue;
      if (!sameCaller(identityOfFile(file), identity)) continue;
      seen.add(entry.handle);
      listed.push({
        handle: entry.handle,
        role: file.role,
        destination: {
          name: file.destination.name,
          url: file.destination.url,
          client: file.destination.client,
          system: file.destination.system,
        },
        user: file.user,
        written_at: file.written_at,
        logoff: file.logoff === 'written' ? 'written-unanswered' : 'unwritten',
      });
    }
    return listed.sort((a, b) => a.written_at.localeCompare(b.written_at));
  }

  /**
   * The leftover session `handle` names, claimed for one operation of this
   * process — or `undefined`, the same for an unknown handle, someone
   * else's file, a live process's file and one another process claimed
   * first. The claim is the file's atomic rename to a name carrying this
   * process: of two processes renaming the same file, one wins and the
   * other finds nothing. A file whose claimer died is available again, as
   * any dead process's file. Ends with `release` (the session stays a
   * leftover), `forget` (logged off) or `adopt` (resumed here).
   */
  claim(handle: string, identity: SessionIdentity): ClaimedSession | undefined {
    if (!isHandle(handle)) return undefined;
    const entry = this.available().find((e) => e.handle === handle);
    if (entry === undefined) return undefined;
    const file = this.read(entry.name);
    if (file === undefined || this.alive(file)) return undefined;
    if (!sameCaller(identityOfFile(file), identity)) return undefined;
    const mine = claimedName(handle, this.probe.self());
    try {
      fs.renameSync(
        path.join(this.directory, entry.name),
        path.join(this.directory, mine),
      );
    } catch {
      // Another process renamed it first.
      return undefined;
    }
    const system = knownSystemOf(file.system);
    return {
      handle,
      role: file.role,
      cookies: file.cookies,
      ...(system !== undefined && { system }),
      file: mine,
    };
  }

  /**
   * The caller's one leftover session of an instance's own connection
   * (`built`), claimed — what a stdio process is born on at its start. None
   * when there is none, or more than one: no tie-break, they all stay
   * leftovers. A debugger's session is never one: it stays for the list and
   * the logoff, and is not counted.
   */
  claimTheOne(identity: SessionIdentity): ClaimedSession | undefined {
    const built = this.list(identity).filter((s) => s.role === 'built');
    const [only] = built;
    if (built.length !== 1 || only === undefined) return undefined;
    return this.claim(only.handle, identity);
  }

  /**
   * The system information `connection`'s session was looked up with: kept
   * in its file from now on (written again now when the file exists), so a
   * resume of it needs no lookup. Nothing for a connection not kept.
   */
  describeSystem(connection: LeftoverConnection, system: KnownSystem): void {
    const entry = this.tracked.get(connection);
    if (entry === undefined || entry.ended) return;
    const next: FileSystem = {
      responsible: system.responsible ?? null,
      master_system: system.masterSystem ?? null,
    };
    if (
      entry.system !== null &&
      entry.system.responsible === next.responsible &&
      entry.system.master_system === next.master_system
    ) {
      return;
    }
    entry.system = next;
    if (entry.cookies !== null && !isEnded(connection)) {
      this.write(entry, entry.cookies);
    }
  }

  /** The claimed session stays a leftover: its file is named by its handle again. */
  release(claimed: ClaimedSession): void {
    const target = path.join(this.directory, claimed.handle);
    try {
      // Never over a file of the same handle (one adopted meanwhile).
      if (fs.existsSync(target)) {
        this.removeFile(claimed.file);
        return;
      }
      fs.renameSync(path.join(this.directory, claimed.file), target);
    } catch {
      this.say();
    }
  }

  /**
   * The claimed session was logged off — its logoff completed (the caller
   * awaited `logoffCompleted`) — or is gone: its file is deleted.
   */
  forget(claimed: ClaimedSession): void {
    this.removeFile(claimed.file);
  }

  /**
   * A resumed session is this process's now: `connection` (built on it)
   * keeps the same handle, its file is written as this process's, and the
   * claimed one is deleted — only after that file landed: when the write
   * failed, or the connection holds no cookie yet, the claimed file stays,
   * so a crash still leaves a record.
   */
  adopt(
    claimed: ClaimedSession,
    connection: LeftoverConnection,
    identity: SessionIdentity,
  ): void {
    this.track(connection, claimed.role, identity, claimed.handle);
    const entry = this.tracked.get(connection);
    if (entry === undefined) return;
    entry.claimedFile = claimed.file;
    this.dropClaimedFile(entry);
  }

  /** Writes again whatever changed in `connection`'s cookies. */
  private refresh(connection: LeftoverConnection): void {
    const entry = this.tracked.get(connection);
    if (entry === undefined || entry.ended || isEnded(connection)) return;
    const cookies = cookiesOf(connection);
    if (cookies === null || cookies === entry.cookies) return;
    if (this.write(entry, cookies)) {
      entry.cookies = cookies;
      this.dropClaimedFile(entry);
    }
  }

  /** The claimed file is deleted once the file under the handle is written. */
  private dropClaimedFile(entry: Tracked): void {
    if (entry.claimedFile === undefined || entry.cookies === null) return;
    this.removeFile(entry.claimedFile);
    delete entry.claimedFile;
  }

  /**
   * After each request on `connection`, its cookies are read again: a
   * stateful request brings the context cookie, which a resume needs to
   * reach the context its locks are in.
   */
  private watch(connection: LeftoverConnection): void {
    const original = connection.makeAdtRequest;
    if (original === undefined) return;
    // The request passes through as it was made, its arguments and answer
    // untouched: the wrapper only reads the cookies once it settled.
    connection.makeAdtRequest = new Proxy(original, {
      apply: async (
        original,
        _this,
        args: Parameters<IAbapConnection['makeAdtRequest']>,
      ) => {
        try {
          return await Reflect.apply(original, connection, args);
        } finally {
          this.refresh(connection);
        }
      },
    });
  }

  private write(entry: Tracked, cookies: string): boolean {
    const self: ProcessStamp = this.probe.self();
    const file: RuntimeFile = {
      format: 3,
      pid: self.pid,
      start: self.start,
      role: entry.role,
      destination: {
        name: entry.identity.destination,
        url: entry.identity.url,
        client: entry.identity.client,
        system: entry.identity.system,
        wire: entry.identity.wire,
      },
      user: entry.identity.user,
      system: entry.system,
      cookies,
      // The mark keeps the session's last write time; its own is apart.
      written_at:
        entry.logoffWritten && entry.writtenAt !== null
          ? entry.writtenAt
          : this.now().toISOString(),
      logoff: entry.logoffWritten ? 'written' : null,
      logoff_written_at: entry.logoffWritten ? this.now().toISOString() : null,
    };
    const target = path.join(this.directory, entry.handle);
    const partial = `${target}.partial`;
    try {
      fs.mkdirSync(this.directory, { recursive: true, mode: 0o700 });
      fs.chmodSync(this.directory, 0o700);
      fs.writeFileSync(partial, JSON.stringify(file), { mode: 0o600 });
      fs.chmodSync(partial, 0o600);
      fs.renameSync(partial, target);
      entry.writtenAt = file.written_at;
      return true;
    } catch {
      try {
        fs.rmSync(partial, { force: true });
      } catch {
        // Nothing more to tidy.
      }
      this.say();
      return false;
    }
  }

  private remove(handle: string): void {
    this.removeFile(handle);
  }

  private removeFile(name: string): void {
    try {
      fs.rmSync(path.join(this.directory, name), { force: true });
    } catch {
      this.say();
    }
  }

  private say(): void {
    try {
      this.report(RUNTIME_FILE_FAILED_WORDS);
    } catch {
      // A reporter that throws changes nothing.
    }
  }

  /**
   * The files no live process works on: every `<handle>`, and every claimed
   * file whose claimer is dead. Plain files first.
   */
  private available(): FileName[] {
    let names: string[];
    try {
      names = fs.readdirSync(this.directory);
    } catch {
      return [];
    }
    const parsed = names
      .map(parseName)
      .filter((entry): entry is FileName => entry !== undefined)
      .filter(
        (entry) =>
          entry.claimer === undefined || !this.stampAlive(entry.claimer),
      );
    return [
      ...parsed.filter((entry) => entry.claimer === undefined),
      ...parsed.filter((entry) => entry.claimer !== undefined),
    ];
  }

  private read(name: string): RuntimeFile | undefined {
    try {
      return parseFile(
        fs.readFileSync(path.join(this.directory, name), 'utf8'),
      );
    } catch {
      return undefined;
    }
  }

  private alive(file: RuntimeFile): boolean {
    return this.stampAlive({ pid: file.pid, start: file.start });
  }

  private stampAlive(stamp: ProcessStamp): boolean {
    try {
      return this.probe.isAlive(stamp);
    } catch {
      // Unknown is alive: a live process's file is never touched.
      return true;
    }
  }
}
