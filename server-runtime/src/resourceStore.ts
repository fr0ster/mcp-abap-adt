/**
 * The launchers' resource store (spec §3): session resources in memory,
 * keyed by the long session's key; global resources on disk where the
 * operator configured `MCP_RESOURCE_DIR`; operator scripts read from
 * `MCP_SCRIPT_DIR`. Nothing expires and nothing is counted: the one bound is
 * the size of one resource's text and description together.
 *
 * ## The scopes (`standaloneResourceStore`)
 *
 * - A **session** resource lives in memory under the session key: every
 *   `transfer`, and every other kind where no directory is configured or
 *   the write asks for `session`. It ends by its discard or by its
 *   session's end (`endSession`).
 * - A **global** resource is one of any kind but `transfer` on disk, where the
 *   operator configured a directory: every caller of the server reads,
 *   lists and discards it, from any long session, and with no session at
 *   all.
 * - An **operator** script (`mcp-abap://scripts/<name>.js`) is read only;
 *   it is neither listed nor discarded, and no write reaches its catalog.
 *
 * The store offers `session`, and `global` where a directory is
 * configured: WriteResource shows them as its `scope` argument. A call
 * outside a long session (no key) reaches the global resources and the
 * operator scripts only.
 *
 * ## The global directory: start and confinement (spec §3.4)
 *
 * At construction the configured directory is created when missing (mode
 * `0700`), then `lstat`ed as configured — not a resolved path — and must be
 * a directory, not a link; its device and inode are recorded. Any failure
 * throws `ResourceDirectoryRefusal`: the start stops. No subdirectory is
 * created then, so a read-only directory starts, an empty one too: one
 * that is there passes the same check, one that is missing holds nothing
 * and is made by the first write into it (mode `0700`). Where one appears after the start, by this store's write or
 * another server's, the first operation that meets it checks and records
 * it.
 *
 * Every later operation keeps the invariant "every file the store opens,
 * creates or removes is an entry of one of the subdirectories recorded" by one mechanism, the same for read, write, list and discard:
 *
 * 1. **Reach** (`reach`): `lstat` of the configured directory and of the
 *    subdirectory, each a directory (not a link) whose device and inode are
 *    the recorded ones.
 * 2. The entry's path is the configured directory (made absolute against
 *    the working directory, never normalised), the fixed subdirectory
 *    name and a checked 32-hex id — nothing else from a caller.
 * 3. The entry is opened with `O_NOFOLLOW` (a link in its place is refused
 *    by the kernel), created with `O_CREAT | O_EXCL | O_NOFOLLOW`.
 * 4. The opened descriptor is the entry looked up: `fstat`'s device and
 *    inode equal those of the entry's `lstat`.
 *    A write opens `<id>.tmp`, which no read or list takes for a record,
 *    writes the whole record and renames it to `<id>.json`: neither a
 *    write that fails nor another server meets half a record. It removes
 *    the temporary file where it can; one left behind is never read.
 * 5. **Reach** again, after the open (and after a listing's `readdir`): the
 *    subdirectory is still the recorded one; a write does so before the
 *    record's bytes and again before the rename.
 *
 * Steps 1 and 5 bracket the lookup: a subdirectory swapped for a link (or
 * another directory) before an operation fails step 1, and one swapped
 * during it and left so fails step 5 — nothing is read, written or removed;
 * the answer is `resource_store_unavailable`.
 *
 * **Residual — what this does not catch.** A swap made after step 1 and
 * undone before step 5 is not seen: the entry's `lstat` (step 4) goes
 * through the same swapped path as the open, so both name the same foreign
 * file and agree. In that window a read can reach a foreign `<id>.json`, a
 * write can create and write a file in a foreign directory, and a discard
 * can unlink a foreign `<id>.json`. It takes rename rights in the
 * configured directory (or in its parent, for the directory itself): write
 * permission there: whoever the directory's owner and mode allow to write in it — the
 * operator's to set (the store creates a missing directory 0700).
 * So can a first write, which makes its subdirectory: in a directory put in
 * the configured one's place meanwhile it can leave that subdirectory,
 * empty, before it is refused.
 * The files are that one user's: the owner accepted this residual
 * (2026-12-05) — no `openat` mechanism and no further re-check.
 */

import { isUtf8 } from 'node:buffer';
import { randomBytes } from 'node:crypto';
import { type BigIntStats, constants, lstatSync, mkdirSync } from 'node:fs';
import {
  type FileHandle,
  lstat,
  open,
  readdir,
  rename,
  unlink,
} from 'node:fs/promises';
import { isAbsolute, join, sep } from 'node:path';
import {
  DEFAULT_RESOURCE_MAX_MB,
  descriptionOf,
  type IResourceStore,
  isAbsentOrPrintable,
  MIME_TYPE_MAX_LENGTH,
  mimeTypeOf,
  OPERATOR_SCRIPT_URI_PREFIX,
  RESOURCE_INPUT_OUTSIDE_DOMAIN_WORDS,
  RESOURCE_KINDS,
  RESOURCE_URI_LENGTH,
  RESOURCE_URI_PREFIX,
  type ResourceInput,
  type ResourceKind,
  type ResourceRecord,
  type ResourceReference,
  type ResourceRefused,
  type ResourceScopeInfo,
  type ResourceTooLarge,
  recordMaxBytes,
  resourceContentBytes,
  resourceInputProblem,
  resourceMaxBytes,
} from '@mcp-abap-adt/lib/embeddable';
import type { SessionKey } from '@mcp-abap-adt/lib/state';
import { type JsonValue, jsonAt, parseJson } from '@mcp-abap-adt/lib/utils';
import { operatorScripts, scriptsOf } from './findableScripts.js';

/** A store's constructor options. */
export interface ResourceStoreOptions {
  /**
   * The bound of one resource's text and description together, in
   * MiB: a whole number from 4 (the default) to `RESOURCE_MAX_MB_LIMIT`;
   * any other value throws.
   */
  readonly maxMegabytes?: number | undefined;
}

/** The bound of one store, as given and in bytes. */
interface Bound {
  readonly megabytes: number;
  readonly bytes: number;
}

function boundOf(options: ResourceStoreOptions): Bound {
  const megabytes = options.maxMegabytes ?? DEFAULT_RESOURCE_MAX_MB;
  return { megabytes, bytes: resourceMaxBytes(megabytes) };
}

/** The input checked against the store's domain: refused for its size, thrown outside the domain. */
function admitted(
  input: ResourceInput,
  bound: Bound,
): ResourceTooLarge | undefined {
  const problem = resourceInputProblem(input, bound.bytes);
  if (problem === 'outside-domain') {
    throw new TypeError(RESOURCE_INPUT_OUTSIDE_DOMAIN_WORDS);
  }
  return problem === 'too-large'
    ? { refused: 'too-large', maxMegabytes: bound.megabytes }
    : undefined;
}

function newRecord(
  input: ResourceInput,
  scope: 'session' | 'global',
): ResourceRecord {
  return {
    uri: RESOURCE_URI_PREFIX + randomBytes(16).toString('hex'),
    kind: input.kind,
    scope,
    mime_type: mimeTypeOf(input),
    bytes: Buffer.byteLength(input.text),
    ...descriptionOf(input),
    text: input.text,
  };
}

function referenceOf(record: ResourceRecord): ResourceReference {
  const { uri, kind, scope, mime_type, bytes } = record;
  return { uri, kind, scope, mime_type, bytes, ...descriptionOf(record) };
}

/**
 * Session resources in memory, under the session key: no expiry, no count,
 * no total. Each ends by its discard or by its session's end.
 */
export class MemoryResourceStore implements IResourceStore {
  private readonly sessions = new Map<
    SessionKey,
    Map<string, ResourceRecord>
  >();
  private readonly bound: Bound;

  constructor(options: ResourceStoreOptions = {}) {
    this.bound = boundOf({ ...options });
  }

  async write(
    key: SessionKey,
    input: ResourceInput,
  ): Promise<ResourceReference | ResourceTooLarge> {
    const refused = admitted(input, this.bound);
    if (refused !== undefined) return refused;
    const record = newRecord(input, 'session');
    let held = this.sessions.get(key);
    if (held === undefined) {
      held = new Map();
      this.sessions.set(key, held);
    }
    held.set(record.uri, record);
    return referenceOf(record);
  }

  async read(
    key: SessionKey | undefined,
    uri: string,
  ): Promise<ResourceRecord | undefined> {
    if (key === undefined) return undefined;
    const record = this.sessions.get(key)?.get(uri);
    return record === undefined ? undefined : { ...record };
  }

  async list(
    key: SessionKey | undefined,
  ): Promise<readonly ResourceReference[]> {
    if (key === undefined) return [];
    return [...(this.sessions.get(key)?.values() ?? [])].map(referenceOf);
  }

  async discard(key: SessionKey | undefined, uri: string): Promise<boolean> {
    if (key === undefined) return false;
    return this.sessions.get(key)?.delete(uri) ?? false;
  }

  async endSession(key: SessionKey): Promise<void> {
    this.sessions.delete(key);
  }
}

/** The kinds kept on disk, each in its subdirectory, made at its first write (the first two: the layout of 26.5.0). */
const SUBDIRECTORIES = {
  script: 'scripts',
  checkpoint: 'checkpoints',
  guide: 'guides',
  profile: 'profiles',
  prompt: 'prompts',
} as const;
type StoredKind = keyof typeof SUBDIRECTORIES;
const STORED_KINDS: readonly StoredKind[] = Object.freeze([
  'script',
  'checkpoint',
  'guide',
  'profile',
  'prompt',
]);

const storedKindOf = (kind: JsonValue | undefined): StoredKind | undefined =>
  STORED_KINDS.find((stored) => stored === kind);

/** A recorded directory: where it is, and which one it is. */
interface RecordedDirectory {
  readonly path: string;
  readonly dev: bigint;
  readonly ino: bigint;
}

/** The start of a file store refused: its words name no path. */
export const RESOURCE_DIRECTORY_REFUSAL_WORDS =
  'the resource directory and its scripts, checkpoints, guides, profiles and prompts subdirectories must be directories reached without following a link (the directory is created at start when missing, a subdirectory at its first write, mode 0700)';

/** The file store's start failed: the configured directory cannot be used. */
export class ResourceDirectoryRefusal extends Error {
  constructor() {
    super(RESOURCE_DIRECTORY_REFUSAL_WORDS);
    this.name = 'ResourceDirectoryRefusal';
  }
}

/** A directory or an entry is not the one recorded or looked up: nothing is read or written. */
class ConfinementBroken extends Error {
  constructor() {
    super('the resource directory is not the one recorded');
    this.name = 'ConfinementBroken';
  }
}

function errorCode(error: unknown): unknown {
  return error instanceof Error && 'code' in error ? error.code : undefined;
}

/** A file that is not there, or a link in place of one (`O_NOFOLLOW`'s refusal). */
function isAbsentEntry(error: unknown): boolean {
  const code = errorCode(error);
  return code === 'ENOENT' || code === 'ELOOP' || code === 'ENOTDIR';
}

/** Whether anything is at `path`, a link included. */
async function isPresent(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    return errorCode(error) !== 'ENOENT';
  }
}

/** The start's check of one directory as configured: a directory, not a link. */
function recordedDirectory(path: string): RecordedDirectory {
  const stat = lstatSync(path, { bigint: true });
  if (!stat.isDirectory()) throw new ResourceDirectoryRefusal();
  return { path, dev: stat.dev, ino: stat.ino };
}

/** `recordedDirectory`, or `undefined` where nothing is at `path`. */
function recordedWhenPresent(path: string): RecordedDirectory | undefined {
  try {
    return recordedDirectory(path);
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return undefined;
    throw error;
  }
}

/** Creates `path` when missing, mode `0700`; an existing entry is checked after. */
function createdWhenMissing(path: string, recursive: boolean): void {
  try {
    mkdirSync(path, { recursive, mode: 0o700 });
  } catch (error) {
    if (errorCode(error) !== 'EEXIST') throw error;
  }
}

/** The directory at `path`, not a link; `undefined` where nothing is there. */
async function directoryAt(
  path: string,
): Promise<RecordedDirectory | undefined> {
  let stat: BigIntStats;
  try {
    stat = await lstat(path, { bigint: true });
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return undefined;
    throw new ConfinementBroken();
  }
  if (!stat.isDirectory()) throw new ConfinementBroken();
  return { path, dev: stat.dev, ino: stat.ino };
}

/** Refuses a directory that is not the one `recorded` any more. */
async function unchanged(recorded: RecordedDirectory): Promise<void> {
  const now = await directoryAt(recorded.path);
  if (now?.dev !== recorded.dev || now.ino !== recorded.ino) {
    throw new ConfinementBroken();
  }
}

/** Refuses a `path` that is not the file `opened` any more. */
async function isStill(path: string, opened: BigIntStats): Promise<void> {
  const entry = await lstat(path, { bigint: true });
  if (opened.dev !== entry.dev || opened.ino !== entry.ino) {
    throw new ConfinementBroken();
  }
}

/**
 * `name` under `directory`, joined by text: `path.join` would normalise
 * `link/..` lexically, which is not what the file system does.
 */
function under(directory: string, name: string): string {
  return directory.endsWith(sep) || directory.endsWith('/')
    ? directory + name
    : directory + sep + name;
}

/** The 32 lowercase hex of a written resource's URI, checked before any path is built. */
function resourceId(uri: string): string | undefined {
  if (
    uri.length !== RESOURCE_URI_LENGTH ||
    !uri.startsWith(RESOURCE_URI_PREFIX)
  ) {
    return undefined;
  }
  const id = uri.slice(RESOURCE_URI_PREFIX.length);
  return [...id].every((character) => '0123456789abcdef'.includes(character))
    ? id
    : undefined;
}

/**
 * The configured directory, absolute: no lexical normalisation, so `link/..`
 * keeps the meaning the file system gives it. A trailing separator would
 * make `lstat` follow a link in the last component: it is dropped.
 */
function absoluteDirectory(directory: string): string {
  let given = directory;
  while (given.length > 1 && (given.endsWith(sep) || given.endsWith('/'))) {
    given = given.slice(0, -1);
  }
  return isAbsolute(given) ? given : under(process.cwd(), given);
}

/** The kinds a start judges: what it serves by their text. */
export type JudgedKind = 'profile' | 'prompt';

/**
 * The file a store over `directory` keeps `uri`, of `kind`, in, for the
 * operator alone, never an answer to a caller; `undefined` where no
 * directory is configured or the URI is none of the store's.
 */
export function resourceFileOf(
  directory: string | undefined,
  kind: JudgedKind,
  uri: string,
): string | undefined {
  const id = resourceId(uri);
  return id === undefined || !directory?.trim()
    ? undefined
    : under(
        under(absoluteDirectory(directory), SUBDIRECTORIES[kind]),
        `${id}.json`,
      );
}

/** The opened, validated record of an entry; its descriptor stays open for a discard. */
interface Validated {
  readonly record: ResourceRecord;
  /** The recorded subdirectory the entry is in. */
  readonly directory: RecordedDirectory;
  readonly handle: FileHandle;
  readonly opened: BigIntStats;
}

/**
 * Global resources on disk: `<id>.json` in the kind's subdirectory of
 * `<dir>` (`SUBDIRECTORIES`), each `{owner, record}` (the 26.5.0 layout).
 * `owner` is written `null` and read nowhere: a 26.5.0 record's owner key
 * is ignored, so it is global like the rest. The global half of
 * `standaloneResourceStore`; not a store of session resources.
 */
export class FileResourceStore {
  private readonly root: RecordedDirectory;
  /** The subdirectories recorded: at start, or when first made or met. */
  private readonly subdirectories = new Map<StoredKind, RecordedDirectory>();
  private readonly bound: Bound;
  /** The largest record on disk this store reads (spec §3.4). */
  readonly recordMax: number;

  /** The start: throws `ResourceDirectoryRefusal` when the directory cannot be used. */
  constructor(directory: string, options: ResourceStoreOptions = {}) {
    this.bound = boundOf({ ...options });
    this.recordMax = recordMaxBytes(this.bound.bytes);
    const path = absoluteDirectory(directory);
    try {
      createdWhenMissing(path, true);
      this.root = recordedDirectory(path);
      for (const kind of STORED_KINDS) {
        const sub = recordedWhenPresent(under(path, SUBDIRECTORIES[kind]));
        if (sub !== undefined) this.subdirectories.set(kind, sub);
      }
    } catch {
      throw new ResourceDirectoryRefusal();
    }
  }

  /**
   * Steps 1 and 5: the directory and the subdirectory are the ones
   * recorded. `undefined` where the subdirectory was never made. One met
   * for the first time is checked as at start and recorded, between two
   * checks of the configured directory.
   */
  private async reach(
    kind: StoredKind,
  ): Promise<RecordedDirectory | undefined> {
    await unchanged(this.root);
    if (!this.subdirectories.has(kind)) {
      const path = under(this.root.path, SUBDIRECTORIES[kind]);
      const met = await directoryAt(path);
      if (met === undefined) return undefined;
      await unchanged(this.root);
      // Another operation may have recorded it meanwhile: that one stands.
      if (!this.subdirectories.has(kind)) this.subdirectories.set(kind, met);
    }
    const sub = this.subdirectories.get(kind);
    if (sub !== undefined) await unchanged(sub);
    return sub;
  }

  /** `reach` for a write: the subdirectory is made where it was not yet (mode `0700`). */
  private async reachForWrite(kind: StoredKind): Promise<RecordedDirectory> {
    const reached = await this.reach(kind);
    if (reached !== undefined) return reached;
    createdWhenMissing(under(this.root.path, SUBDIRECTORIES[kind]), false);
    const made = await this.reach(kind);
    if (made === undefined) throw new ConfinementBroken();
    return made;
  }

  async write(
    input: ResourceInput,
  ): Promise<ResourceReference | ResourceTooLarge> {
    const refused = admitted(input, this.bound);
    if (refused !== undefined) return refused;
    const kind = storedKindOf(input.kind);
    if (kind === undefined)
      throw new TypeError(RESOURCE_INPUT_OUTSIDE_DOMAIN_WORDS);
    const record = newRecord(input, 'global');
    const id = record.uri.slice(RESOURCE_URI_PREFIX.length);
    const sub = await this.reachForWrite(kind);
    // Whole under another name first: no reader takes it for a record.
    const temporary = under(sub.path, `${id}.tmp`);
    const handle = await open(
      temporary,
      constants.O_WRONLY |
        constants.O_CREAT |
        constants.O_EXCL |
        (constants.O_NOFOLLOW ?? 0),
      0o600,
    );
    let opened: BigIntStats | undefined;
    try {
      try {
        opened = await handle.stat({ bigint: true });
        await isStill(temporary, opened);
        await this.reach(kind);
        const { uri, mime_type, bytes, text } = record;
        await handle.writeFile(
          JSON.stringify({
            owner: null,
            record: {
              uri,
              kind,
              mime_type,
              bytes,
              ...descriptionOf(record),
              text,
            },
          }),
        );
        // On disk before its name is: a crash leaves no half record either.
        await handle.sync();
      } finally {
        await handle.close();
      }
      await this.reach(kind);
      await isStill(temporary, opened);
      await rename(temporary, under(sub.path, `${id}.json`));
    } catch (error) {
      if (opened !== undefined) await this.withdrawn(kind, temporary, opened);
      throw error;
    }
    return referenceOf(record);
  }

  /** Removes the temporary file of a failed write, where it is still the one opened and can be removed. */
  private async withdrawn(
    kind: StoredKind,
    temporary: string,
    opened: BigIntStats,
  ): Promise<void> {
    try {
      await this.reach(kind);
      await isStill(temporary, opened);
      await unlink(temporary);
    } catch {
      // Left behind: no record, and nothing reads it.
    }
  }

  async read(uri: string): Promise<ResourceRecord | undefined> {
    const id = resourceId(uri);
    if (id === undefined) return undefined;
    for (const kind of STORED_KINDS) {
      const validated = await this.validated(kind, id);
      if (validated !== undefined) {
        await validated.handle.close();
        return validated.record;
      }
    }
    return undefined;
  }

  /** Every valid record of `kinds`' subdirectories; what fails the read's checks is skipped. */
  async list(kinds = STORED_KINDS): Promise<readonly ResourceReference[]> {
    const references: ResourceReference[] = [];
    for (const kind of kinds) {
      const sub = await this.reach(kind);
      if (sub === undefined) continue;
      const names = await readdir(sub.path);
      await this.reach(kind);
      for (const name of names) {
        if (!name.endsWith('.json')) continue;
        const id = resourceId(RESOURCE_URI_PREFIX + name.slice(0, -5));
        if (id === undefined) continue;
        let validated: Validated | undefined;
        try {
          validated = await this.validated(kind, id);
        } catch (error) {
          // A confinement mismatch makes the store unavailable; an entry
          // that cannot be read (EACCES, …) is skipped like any other
          // failure (spec §3.4).
          if (error instanceof ConfinementBroken) throw error;
          continue;
        }
        if (validated === undefined) continue;
        await validated.handle.close();
        references.push(referenceOf(validated.record));
      }
    }
    return references;
  }

  /**
   * The files in the directory of `kind` named as a record (`.json`) that
   * cannot be opened or are no whole record of it, which `list` and `read`
   * pass over; one gone meanwhile is none. Rejects where the directory
   * cannot be read. For a start, which judges every one there is.
   */
  async broken(kind: JudgedKind): Promise<readonly string[]> {
    const sub = await this.reach(kind);
    if (sub === undefined) return [];
    const names = await readdir(sub.path);
    await this.reach(kind);
    const broken: string[] = [];
    for (const name of names.sort()) {
      if (!name.endsWith('.json')) continue;
      const path = under(sub.path, name);
      if (!(await this.isWhole(kind, name)) && (await isPresent(path))) {
        broken.push(path);
      }
    }
    return broken;
  }

  /** Whether the file `name` in the directory of `kind` is a whole record of it. */
  private async isWhole(kind: JudgedKind, name: string): Promise<boolean> {
    const id = resourceId(RESOURCE_URI_PREFIX + name.slice(0, -5));
    if (id === undefined) return false;
    let validated: Validated | undefined;
    try {
      validated = await this.validated(kind, id);
    } catch (error) {
      if (error instanceof ConfinementBroken) throw error;
      return false;
    }
    if (validated === undefined) return false;
    await validated.handle.close();
    return validated.record.kind === kind;
  }

  /**
   * Removes the record at `uri` only when it is a valid record of the store
   * and its entry is still the file validated (device and inode); a file
   * that is not a valid record stays.
   */
  async discard(uri: string): Promise<boolean> {
    const id = resourceId(uri);
    if (id === undefined) return false;
    for (const kind of STORED_KINDS) {
      const validated = await this.validated(kind, id);
      if (validated === undefined) continue;
      try {
        const path = under(validated.directory.path, `${id}.json`);
        await this.reach(kind);
        let entry: BigIntStats;
        try {
          entry = await lstat(path, { bigint: true });
        } catch (error) {
          if (isAbsentEntry(error)) return false;
          throw error;
        }
        if (
          !entry.isFile() ||
          entry.dev !== validated.opened.dev ||
          entry.ino !== validated.opened.ino
        ) {
          return false;
        }
        try {
          await unlink(path);
        } catch (error) {
          if (isAbsentEntry(error)) return false;
          throw error;
        }
        return true;
      } finally {
        await validated.handle.close();
      }
    }
    return false;
  }

  /**
   * The read of one entry, in the spec's order (§3.4): `lstat` a regular
   * file; open with `O_NOFOLLOW | O_NONBLOCK`; `fstat` the entry looked up,
   * a regular file of at most `recordMax`; a bounded read; valid UTF-8; the
   * JSON's shape. `undefined` for anything not a valid record; a throw for a
   * confinement mismatch or an unexpected I/O error. The descriptor stays
   * open on a valid record: the caller closes it.
   */
  private async validated(
    kind: StoredKind,
    id: string,
  ): Promise<Validated | undefined> {
    const sub = await this.reach(kind);
    if (sub === undefined) return undefined;
    const path = under(sub.path, `${id}.json`);
    let entry: BigIntStats;
    try {
      entry = await lstat(path, { bigint: true });
    } catch (error) {
      if (isAbsentEntry(error)) return undefined;
      throw error;
    }
    // A link, a FIFO, a directory: not a record.
    if (!entry.isFile()) return undefined;
    let handle: FileHandle;
    try {
      handle = await open(
        path,
        constants.O_RDONLY |
          (constants.O_NOFOLLOW ?? 0) |
          (constants.O_NONBLOCK ?? 0),
      );
    } catch (error) {
      if (isAbsentEntry(error)) return undefined;
      throw error;
    }
    let kept = false;
    try {
      const opened = await handle.stat({ bigint: true });
      if (opened.dev !== entry.dev || opened.ino !== entry.ino) {
        throw new ConfinementBroken();
      }
      await this.reach(kind);
      if (!opened.isFile() || opened.size > BigInt(this.recordMax)) {
        return undefined;
      }
      const bytes = await boundedRead(handle, Number(opened.size));
      if (bytes === undefined || !isUtf8(bytes)) return undefined;
      const parsed = parseJson(bytes.toString('utf8'));
      if (parsed === undefined) return undefined;
      const record = this.recordOf(parsed, RESOURCE_URI_PREFIX + id);
      if (record === undefined) return undefined;
      kept = true;
      return { record, directory: sub, handle, opened };
    } finally {
      if (!kept) await handle.close();
    }
  }

  /**
   * The JSON's shape (spec §3.4, step 6); `owner` is not read, nor any
   * `name` an earlier build of 26.6.0 wrote. `description` is absent (a
   * 26.5 record) or printable text; the bound counts the text and the
   * description together.
   */
  private recordOf(parsed: JsonValue, uri: string): ResourceRecord | undefined {
    const at = (field: string) => jsonAt(parsed, 'record', field);
    const kind = storedKindOf(at('kind'));
    const text = at('text');
    const mimeType = at('mime_type');
    const description = at('description');
    if (
      !isAbsentOrPrintable(description) ||
      at('uri') !== uri ||
      kind === undefined ||
      typeof text !== 'string' ||
      typeof mimeType !== 'string' ||
      mimeType.length < 1 ||
      mimeType.length > MIME_TYPE_MAX_LENGTH
    ) {
      return undefined;
    }
    // Checked above: absent, or a printable string.
    const described = {
      description: typeof description === 'string' ? description : undefined,
    };
    const bytes = Buffer.byteLength(text);
    if (
      at('bytes') !== bytes ||
      resourceContentBytes({ text, ...described }) > this.bound.bytes
    ) {
      return undefined;
    }
    return {
      uri,
      kind,
      scope: 'global',
      mime_type: mimeType,
      bytes,
      ...descriptionOf(described),
      text,
    };
  }
}

/**
 * At most `size` bytes from the start of `handle`: one byte more is read to
 * see the file grew since its `fstat`, which is then not a record.
 */
async function boundedRead(
  handle: FileHandle,
  size: number,
): Promise<Buffer | undefined> {
  const buffer = Buffer.alloc(size + 1);
  let offset = 0;
  while (offset < buffer.length) {
    const { bytesRead } = await handle.read(
      buffer,
      offset,
      buffer.length - offset,
      offset,
    );
    if (bytesRead === 0) break;
    offset += bytesRead;
  }
  return offset > size ? undefined : buffer.subarray(0, offset);
}

function scriptName(uri: string): string | undefined {
  const encoded = uri.slice(OPERATOR_SCRIPT_URI_PREFIX.length);
  if (encoded.includes('?') || encoded.includes('#')) return undefined;
  try {
    const name = decodeURIComponent(encoded);
    return name.length > '.js'.length &&
      name.endsWith('.js') &&
      [...name].every(
        (character) => character >= ' ' && !'/\\:*?"<>|'.includes(character),
      )
      ? name
      : undefined;
  } catch {
    return undefined;
  }
}

/** Read a regular script placed in the catalog by the server operator: scope `operator`. */
async function readNamedScript(
  directory: string,
  uri: string,
  maxBytes: number,
): Promise<ResourceRecord | undefined> {
  const name = scriptName(uri);
  if (name === undefined) return undefined;
  const path = join(directory, name);
  try {
    if (!(await lstat(path)).isFile()) return undefined;
    const file = await open(
      path,
      constants.O_RDONLY |
        (constants.O_NOFOLLOW ?? 0) |
        (constants.O_NONBLOCK ?? 0),
    );
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size > maxBytes) return undefined;
      const data = await boundedRead(file, stat.size);
      if (data === undefined || !isUtf8(data)) return undefined;
      return {
        uri,
        kind: 'script',
        scope: 'operator',
        mime_type: 'text/javascript',
        bytes: data.length,
        text: data.toString('utf8'),
      };
    } finally {
      await file.close();
    }
  } catch (error) {
    if (isAbsentEntry(error)) return undefined;
    throw error;
  }
}

/**
 * The files of `kind` in `directory` no store over it can serve
 * (`FileResourceStore.broken`); none where no directory is
 * configured.
 */
export async function brokenResourceFiles(
  directory: string | undefined,
  kind: JudgedKind,
  options: ResourceStoreOptions = {},
): Promise<readonly string[]> {
  return directory?.trim()
    ? new FileResourceStore(directory, options).broken(kind)
    : [];
}

/** Whether a directory is configured and nothing is there yet; one that cannot be looked up is not missing: the store refuses it. */
export function resourceDirectoryMissing(
  directory: string | undefined,
): boolean {
  if (!directory?.trim()) return false;
  try {
    return (
      lstatSync(absoluteDirectory(directory), { throwIfNoEntry: false }) ===
      undefined
    );
  } catch {
    return false;
  }
}

/** What `standaloneResourceStore` is built from. */
export interface StandaloneResourceStoreOptions extends ResourceStoreOptions {
  /** `MCP_RESOURCE_DIR`: where global resources live; none (blank) — no global resources. */
  readonly directory?: string | undefined;
  /** `MCP_SCRIPT_DIR`: the operator's scripts, read only. */
  readonly scriptDirectory?: string | undefined;
}

/** The scope of the session's resources, in memory: every kind. */
export const SESSION_RESOURCE_SCOPE: ResourceScopeInfo = Object.freeze({
  name: 'session',
  description:
    'kept for this long session only, until it is discarded or the session ends; any kind; without scope, every transfer, and every other kind where the server keeps no global resources',
  kinds: RESOURCE_KINDS,
});

/** The scope of the global resources, on disk where a directory is configured. */
export const GLOBAL_RESOURCE_SCOPE: ResourceScopeInfo = Object.freeze({
  name: 'global',
  description:
    'kept on the server for every caller, from any session, until it is discarded; any kind but transfer; without scope, every kind but transfer',
  kinds: STORED_KINDS,
});

/**
 * The launchers' store: transfers — and every other kind where no
 * directory is configured — are session resources in memory; every kind but
 * `transfer` is global on disk where one is; operator scripts are read
 * from their catalog. It offers `session`, and `global` where a directory
 * is configured; a write naming one goes there, and a write naming another
 * scope, or a kind its scope does not take, is refused (`ResourceRefused`).
 * Throws `ResourceDirectoryRefusal` when the configured directory cannot be
 * used, and in `resourceMaxMbRefusal`'s words for a bound out of range.
 */
export function standaloneResourceStore(
  options: StandaloneResourceStoreOptions = {},
): IResourceStore {
  const own = { ...options };
  const bound = boundOf(own);
  const memory = new MemoryResourceStore({ maxMegabytes: bound.megabytes });
  const files = own.directory?.trim()
    ? new FileResourceStore(own.directory, { maxMegabytes: bound.megabytes })
    : undefined;
  const namedDirectory = own.scriptDirectory?.trim()
    ? own.scriptDirectory
    : undefined;
  const isOperatorScript = (uri: string) =>
    uri.startsWith(OPERATOR_SCRIPT_URI_PREFIX);
  const scopes: readonly ResourceScopeInfo[] = Object.freeze(
    files === undefined
      ? [SESSION_RESOURCE_SCOPE]
      : [SESSION_RESOURCE_SCOPE, GLOBAL_RESOURCE_SCOPE],
  );
  const read: IResourceStore['read'] = async (key, uri) => {
    if (isOperatorScript(uri)) {
      return namedDirectory === undefined
        ? undefined
        : readNamedScript(namedDirectory, uri, bound.bytes);
    }
    return (await memory.read(key, uri)) ?? files?.read(uri);
  };
  return {
    scopes,
    write: async (
      key,
      input,
    ): Promise<ResourceReference | ResourceTooLarge | ResourceRefused> => {
      const asked = input.scope;
      if (asked === undefined) {
        // No scope asked for: by kind, as before scopes were offered.
        return files !== undefined && input.kind !== 'transfer'
          ? files.write(input)
          : memory.write(key, input);
      }
      const scope = scopes.find((offered) => offered.name === asked);
      if (scope === undefined || !scope.kinds.includes(input.kind)) {
        return { refused: 'scope', scope: asked };
      }
      return files !== undefined && scope === GLOBAL_RESOURCE_SCOPE
        ? files.write(input)
        : memory.write(key, input);
    },
    read,
    list: async (key) => [
      ...(await memory.list(key)),
      ...((await files?.list()) ?? []),
    ],
    findableScripts: (key) =>
      scriptsOf(
        [
          () => memory.list(key),
          async () => (await files?.list(['script'])) ?? [],
          () => operatorScripts(namedDirectory),
        ],
        (uri) => read(key, uri),
      ),
    // An operator script's URI names no written resource: neither store
    // holds one at it, so it is never discarded.
    discard: async (key, uri) =>
      (await memory.discard(key, uri)) ||
      ((await files?.discard(uri)) ?? false),
    endSession: (key) => memory.endSession(key),
  };
}
