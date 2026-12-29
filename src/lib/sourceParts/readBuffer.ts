/**
 * The read buffer (docs/architecture/ARCHITECTURE.md "Transport Servers"): the answers the partial reads
 * keep — for one server instance in the binaries, for an embedder's long
 * session under the scope it hands its instances — and the members that
 * use them.
 *
 * A kept answer is the very response SAP sent at the `200`, and it is used
 * only when SAP answered `304` on this read to the conditional request that
 * stands for it: an include's, a program's, an interface's or a function
 * group's or module's source on its own `ETag`; a class's own source and its
 * outline on the class metadata's `ETag`. A read that fails returns the
 * failure as it is and drops what it stood on. The third kind is a stored
 * ATC result as `GetATCResult` read it (#497: matched against its worklist,
 * its lines placed), kept by its display id and served without a request
 * when a part of it is asked: a stored result does not change. No timer, no
 * expiry: a bound
 * drops the entries used longest ago first, and the buffer ends with the
 * instance or the embedder's session that holds it.
 */

import type {
  AnalyzerMembers,
  IncludeReaders,
} from '@mcp-abap-adt/adt-code-analyzer';
import type {
  AdtObjectIdentity,
  AdtOutlineCode,
  AdtReadVersion,
  IAdtAnalyseOptions,
  IAdtMetadataReadable,
  IAdtObjectOutlineOptions,
  IAdtObjectOutlineReadable,
  IAdtOperationOptions,
  IAdtReadable,
  IAdtResponse,
  IAdtSuccess,
  IClassConfig,
} from '@mcp-abap-adt/interfaces-adt';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import type { AtcResultTexts } from '../strategies/atcResultTexts';

/** The class metadata reader a class's source and outline stand on. */
export type ClassMetadataReader = IAdtMetadataReadable<
  IClassConfig,
  IAdtWireResponse,
  'className'
>;

/** A kept answer: SAP's response at the `200`, the `ETag` it stands on, its text's size. */
export interface Kept<V> {
  readonly response: IAdtSuccess<V>;
  readonly etag: string;
  /** The kept text's length × 2. */
  readonly textBytes: number;
}

/** A stored ATC result as read (#497), its text's size: no `ETag`, it does not change. */
export interface KeptAtcResult {
  readonly texts: AtcResultTexts;
  /** Its JSON text's length × 2. */
  readonly textBytes: number;
}

export type Entry =
  | { readonly kind: 'source'; readonly kept: Kept<IAdtWireResponse> }
  | { readonly kind: 'outline'; readonly kept: Kept<string> }
  | { readonly kind: 'atcResult'; readonly kept: KeptAtcResult };

const BYTES_PER_MEGABYTE = 1024 * 1024;

/**
 * What every kept entry weighs beside its text, key and `ETag`: so no entry
 * weighs nothing, and many small entries still reach the bound.
 */
export const ENTRY_OVERHEAD_BYTES = 256;

/**
 * An entry and its weight: text, key (the scope's prefix included) and
 * `ETag` (none for an ATC result) × 2, plus the overhead.
 */
interface Weighed {
  readonly entry: Entry;
  readonly weight: number;
}

/** `maxMegabytes` when it is a positive whole number, else a throw. */
function checkedMegabytes(maxMegabytes: number): number {
  if (!Number.isInteger(maxMegabytes) || maxMegabytes <= 0)
    throw new Error(
      'The read buffer bound must be a positive whole number of megabytes',
    );
  return maxMegabytes;
}

/**
 * What a host is told of its instances' buffers (ARCHITECTURE.md "Transport Servers"): the bound of
 * each instance's own, or `false` for none.
 */
export type ReadBufferSettings = { maxMegabytes?: number | undefined } | false;

/**
 * A host's maker of each instance's own buffer: a new one per call, with
 * the settings' bound (absent: unbounded, nothing is evicted), or `false`
 * for none. The bound is checked here, at the host's start, not at an
 * instance's first request.
 */
export function readBufferMaker(
  settings: ReadBufferSettings | undefined,
): () => InstanceReadBuffer | false {
  if (settings === false) return () => false;
  const maxMegabytes = settings?.maxMegabytes;
  if (maxMegabytes !== undefined) checkedMegabytes(maxMegabytes);
  return () => new InstanceReadBuffer({ maxMegabytes });
}

/**
 * The key of a scope of a buffer (`InstanceReadBuffer.scope`): a string or
 * an object, each its own set of keys. In the binaries a server instance
 * reads its own buffer through one scope keyed by the instance itself; an
 * embedder keys a scope by its long session (one SAP user's) and hands it
 * to every instance of the session. The host decides who reaches an
 * instance or a session, so no key inside it names a user or a credential.
 */
export type ReadBufferScopeKey = string | object;

/**
 * One scope of a buffer: what `bufferedMembers` reads and keeps through.
 * Its keys are the scope's alone; a call reads through one scope — its
 * instance's own in the binaries, its long session's for an embedder.
 */
export interface ReadBufferScope {
  /** The source kept under `key`. */
  source(key: string): Kept<IAdtWireResponse> | undefined;
  /** The outline kept under `key`. */
  outline(key: string): Kept<string> | undefined;
  /** The stored ATC result kept under `key`, now the entry used last. */
  atcResult(key: string): KeptAtcResult | undefined;
  /**
   * Keep `entry` under `key` as the one used last, replacing what the key
   * held; an entry larger than the bound is not kept (the key is emptied).
   */
  keep(key: string, entry: Entry): void;
  /** Forget what `key` holds. */
  drop(key: string): void;
}

/**
 * The answers kept by its holder — a server instance in the binaries, an
 * embedder's long session — under its scopes, the entries used longest ago
 * dropped first.
 */
export class InstanceReadBuffer {
  private readonly bound: number;
  /**
   * In order of use: the first is the one used longest ago. Keyed by the
   * scope's prefix and the entry's key.
   */
  private readonly entries = new Map<string, Weighed>();
  private used = 0;
  /** The number naming each object scope key in this buffer's keys. */
  private readonly objectIds = new WeakMap<object, number>();
  private nextObjectId = 0;

  /** `maxMegabytes` absent: the buffer is unbounded and evicts nothing. */
  constructor(options: { maxMegabytes?: number | undefined } = {}) {
    this.bound =
      options.maxMegabytes === undefined
        ? Number.POSITIVE_INFINITY
        : checkedMegabytes(options.maxMegabytes) * BYTES_PER_MEGABYTE;
  }

  /**
   * The scope of `scopeKey`: every key it reads, keeps or drops is
   * prefixed with the scope key, unambiguously (a string by its length, an object by
   * a number this buffer gives it). An entry weighs its whole key, the
   * prefix included.
   */
  scope(scopeKey: ReadBufferScopeKey): ReadBufferScope {
    const prefix =
      typeof scopeKey === 'string'
        ? `s${scopeKey.length}:${scopeKey}|`
        : `o${this.objectIdOf(scopeKey)}|`;
    return {
      source: (key) => {
        const entry = this.entries.get(prefix + key)?.entry;
        return entry?.kind === 'source' ? entry.kept : undefined;
      },
      outline: (key) => {
        const entry = this.entries.get(prefix + key)?.entry;
        return entry?.kind === 'outline' ? entry.kept : undefined;
      },
      // Served with nothing sent, so the read is its use: the entry
      // becomes the one used last, as a source's 304 re-keeps it.
      atcResult: (key) => {
        const held = this.entries.get(prefix + key);
        if (held?.entry.kind !== 'atcResult') return undefined;
        this.entries.delete(prefix + key);
        this.entries.set(prefix + key, held);
        return held.entry.kept;
      },
      keep: (key, entry) => this.keep(prefix + key, entry),
      drop: (key) => this.drop(prefix + key),
    };
  }

  private objectIdOf(scopeKey: object): number {
    const held = this.objectIds.get(scopeKey);
    if (held !== undefined) return held;
    const id = this.nextObjectId;
    this.nextObjectId += 1;
    this.objectIds.set(scopeKey, id);
    return id;
  }

  private keep(scoped: string, entry: Entry): void {
    this.drop(scoped);
    const etag = entry.kind === 'atcResult' ? '' : entry.kept.etag;
    const weight =
      entry.kept.textBytes +
      (scoped.length + etag.length) * 2 +
      ENTRY_OVERHEAD_BYTES;
    if (weight > this.bound) return;
    this.entries.set(scoped, { entry, weight });
    this.used += weight;
    for (const [oldest, held] of this.entries) {
      if (this.used <= this.bound) break;
      this.entries.delete(oldest);
      this.used -= held.weight;
    }
  }

  private drop(scoped: string): void {
    const held = this.entries.get(scoped);
    if (held === undefined) return;
    this.entries.delete(scoped);
    this.used -= held.weight;
  }
}

/**
 * The key of an entry: the reader, the object's names upper-cased, the
 * version — `active`, `inactive`, `workingArea`, or absent (`-`), four keys.
 */
export function keyOf(
  reader: string,
  names: readonly string[],
  version: AdtReadVersion | undefined,
): string {
  return [
    reader,
    ...names.map((name) => name.toUpperCase()),
    version ?? '-',
  ].join('\n');
}

/** The `ETag` SAP sent with an answer; headers come from the wire. */
export function etagOf(answer: IAdtWireResponse): string | undefined {
  for (const [name, value] of Object.entries(answer.headers))
    if (name.toLowerCase() === 'etag' && typeof value === 'string')
      return value;
  return undefined;
}

/** The size of a text as kept: its length × 2 bytes. */
const bytesOf = (text: string): number => text.length * 2;

/** A source to keep; none when its body is not text (it comes from the wire). */
function sourceEntry(
  response: IAdtSuccess<IAdtWireResponse>,
  etag: string,
): Entry | undefined {
  const { data } = response.getResult().value;
  if (typeof data !== 'string') return undefined;
  return { kind: 'source', kept: { response, etag, textBytes: bytesOf(data) } };
}

/** A stored ATC result to keep (#497): it weighs its JSON text. */
export function atcResultEntry(texts: AtcResultTexts): Entry {
  return {
    kind: 'atcResult',
    kept: { texts, textBytes: bytesOf(JSON.stringify(texts)) },
  };
}

function outlineEntry(response: IAdtSuccess<string>, etag: string): Entry {
  const textBytes = bytesOf(response.getResult().value);
  return { kind: 'outline', kept: { response, etag, textBytes } };
}

export type ReadOptions = {
  withLongPolling?: boolean;
  ifNoneMatch?: string | undefined;
} & IAdtOperationOptions;

/**
 * An include-like reader over its own `ETag`: the read sent with the kept
 * answer's `ETag`; a `304` answers the kept response, a `200` replaces it
 * (or empties the key when it carries no `ETag`), a failure empties the key.
 */
function keptReader<TConfig, TRequired extends keyof TConfig & string>(
  reader: keyof IncludeReaders,
  inner: IAdtReadable<TConfig, IAdtWireResponse, TRequired>,
  buffer: ReadBufferScope,
  names: readonly TRequired[],
): IAdtReadable<TConfig, IAdtWireResponse, TRequired> {
  return {
    async read(
      config: AdtObjectIdentity<TConfig, TRequired>,
      version?: AdtReadVersion,
      options?: ReadOptions,
    ): Promise<IAdtResponse<IAdtWireResponse>> {
      // A caller's own conditional read is its own.
      if (options?.ifNoneMatch !== undefined)
        return inner.read(config, version, options);
      const key = keyOf(
        reader,
        names.map((name) => String(config[name])),
        version,
      );
      const held = buffer.source(key);
      let answer: IAdtResponse<IAdtWireResponse>;
      try {
        answer = await inner.read(
          config,
          version,
          held === undefined ? options : { ...options, ifNoneMatch: held.etag },
        );
      } catch (thrown) {
        buffer.drop(key);
        throw thrown;
      }
      if (!answer.ok) {
        buffer.drop(key);
        return answer;
      }
      const result = answer.getResult();
      if (result.notModified === true) {
        if (held === undefined) {
          buffer.drop(key);
          return answer;
        }
        buffer.keep(key, { kind: 'source', kept: held });
        return held.response;
      }
      keepRead(buffer, key, answer);
      return answer;
    },
  };
}

/**
 * Keep `answer` — a source read sent whole, alone or in an envelope — under
 * `key` as an include-like reader keeps its `200`: with the `ETag` it came
 * with, or the key emptied when it carries none, is not text or failed.
 */
export function keepRead(
  buffer: ReadBufferScope,
  key: string,
  answer: IAdtResponse<IAdtWireResponse>,
): void {
  if (!answer.ok || answer.getResult().notModified === true) {
    buffer.drop(key);
    return;
  }
  const etag = etagOf(answer.getResult().value);
  keepOrDrop(
    buffer,
    key,
    etag === undefined ? undefined : sourceEntry(answer, etag),
  );
}

/** A class metadata answer of this call, and the `ETag` it was asked with. */
interface Validation {
  readonly sent: string | undefined;
  readonly answer: IAdtResponse<IAdtWireResponse>;
}

/**
 * The class metadata of one call: one conditional request per class and
 * version, sent with the `ETag` the class's kept source or outline stands
 * on; every later reader of that call takes the same answer.
 */
function classValidator(
  buffer: ReadBufferScope,
  classMetadata: ClassMetadataReader,
): (
  className: string,
  version: AdtReadVersion | undefined,
) => Promise<Validation> {
  const answered = new Map<string, Promise<Validation>>();
  return (className, version) => {
    const classKey = keyOf('class', [className], version);
    const pending = answered.get(classKey);
    if (pending !== undefined) return pending;
    const sent =
      buffer.source(classKey)?.etag ??
      buffer.outline(keyOf('outline', [className], version))?.etag;
    const validation = classMetadata
      .readMetadata(
        { className },
        {
          ...(version === undefined ? {} : { version }),
          ...(sent === undefined ? {} : { ifNoneMatch: sent }),
        },
      )
      .then((answer) => ({ sent, answer }));
    answered.set(classKey, validation);
    return validation;
  };
}

/**
 * A read that stands on the class metadata `ETag`: the metadata first; a
 * `304` with an entry standing on the `ETag` it was asked with answers the
 * kept response; otherwise the body is read whole and kept on the `ETag` the
 * metadata just answered. A failure of either — answered or thrown — drops
 * the class's entries. The metadata's failure is not the read's answer: the
 * body is then read whole, nothing kept, and its answer — or its throw — is
 * returned, so a class SAP does not answer (a `404`, any other failure)
 * answers exactly as without a buffer. The body's own failure is returned,
 * or rethrown, as it is.
 */
async function standingOnClass<V>(
  buffer: ReadBufferScope,
  validate: ReturnType<typeof classValidator>,
  className: string,
  version: AdtReadVersion | undefined,
  own: {
    readonly key: string;
    readonly held: Kept<V> | undefined;
    readonly entry: (
      response: IAdtSuccess<V>,
      etag: string,
    ) => Entry | undefined;
    readonly read: () => Promise<IAdtResponse<V>>;
  },
): Promise<IAdtResponse<V>> {
  const dropClass = () => {
    buffer.drop(keyOf('class', [className], version));
    buffer.drop(keyOf('outline', [className], version));
  };
  let validation: Validation | undefined;
  try {
    validation = await validate(className, version);
  } catch {
    // The metadata's throw is not the read's: the body answers below.
    validation = undefined;
  }
  if (validation === undefined || !validation.answer.ok) {
    dropClass();
    return settled(own.read, dropClass);
  }
  const { sent, answer: metadata } = validation;
  const confirmed = metadata.getResult().notModified === true;
  const { held } = own;
  if (confirmed && held !== undefined && held.etag === sent) {
    keepOrDrop(buffer, own.key, own.entry(held.response, held.etag));
    return held.response;
  }
  const current = confirmed ? sent : etagOf(metadata.getResult().value);
  const answer = await settled(own.read, dropClass);
  if (!answer.ok) {
    dropClass();
    return answer;
  }
  keepOrDrop(
    buffer,
    own.key,
    current === undefined ? undefined : own.entry(answer, current),
  );
  return answer;
}

/** `work`'s answer; on a throw, `onThrow` first, then the same value rethrown. */
async function settled<T>(
  work: () => Promise<T>,
  onThrow: () => void,
): Promise<T> {
  try {
    return await work();
  } catch (thrown) {
    onThrow();
    throw thrown;
  }
}

/** Keep `entry` under `key`, or empty the key when there is none to keep. */
function keepOrDrop(
  buffer: ReadBufferScope,
  key: string,
  entry: Entry | undefined,
): void {
  if (entry === undefined) buffer.drop(key);
  else buffer.keep(key, entry);
}

/**
 * `members` reading through `buffer`: every source reader of the analyzer,
 * and a class's outline (`CLAS/OC`); every other outline and the navigation
 * as they are. The class metadata answer is remembered by this member set,
 * so one set — one call — sends one metadata request per class.
 */
export function bufferedMembers(
  members: AnalyzerMembers,
  buffer: ReadBufferScope,
  classMetadata: ClassMetadataReader,
): AnalyzerMembers {
  const { sources } = members;
  const validate = classValidator(buffer, classMetadata);
  const classReader: IncludeReaders['class'] = {
    async read(
      config: AdtObjectIdentity<IClassConfig, 'className'>,
      version?: AdtReadVersion,
      options?: ReadOptions,
    ): Promise<IAdtResponse<IAdtWireResponse>> {
      if (options?.ifNoneMatch !== undefined)
        return sources.class.read(config, version, options);
      const key = keyOf('class', [config.className], version);
      return standingOnClass(buffer, validate, config.className, version, {
        key,
        held: buffer.source(key),
        entry: sourceEntry,
        read: () => sources.class.read(config, version, options),
      });
    },
  };
  const outline: IAdtObjectOutlineReadable<string> = {
    async getObjectOutline(
      objectType: AdtOutlineCode,
      objectName: string,
      options?: IAdtObjectOutlineOptions & IAdtAnalyseOptions,
    ): Promise<IAdtResponse<string>> {
      if (objectType !== 'CLAS/OC')
        return members.outline.getObjectOutline(
          objectType,
          objectName,
          options,
        );
      const version = options?.version;
      const key = keyOf('outline', [objectName], version);
      return standingOnClass(buffer, validate, objectName, version, {
        key,
        held: buffer.outline(key),
        entry: outlineEntry,
        read: () =>
          members.outline.getObjectOutline(objectType, objectName, options),
      });
    },
  };
  return {
    outline,
    navigation: members.navigation,
    sources: {
      class: classReader,
      localTypes: keptReader('localTypes', sources.localTypes, buffer, [
        'className',
      ]),
      localDefinitions: keptReader(
        'localDefinitions',
        sources.localDefinitions,
        buffer,
        ['className'],
      ),
      localMacros: keptReader('localMacros', sources.localMacros, buffer, [
        'className',
      ]),
      localTestClass: keptReader(
        'localTestClass',
        sources.localTestClass,
        buffer,
        ['className'],
      ),
      interface: keptReader('interface', sources.interface, buffer, [
        'interfaceName',
      ]),
      program: keptReader('program', sources.program, buffer, ['programName']),
      include: keptReader('include', sources.include, buffer, ['includeName']),
      functionInclude: keptReader(
        'functionInclude',
        sources.functionInclude,
        buffer,
        ['functionGroupName', 'includeName'],
      ),
      functionModule: keptReader(
        'functionModule',
        sources.functionModule,
        buffer,
        ['functionGroupName', 'functionModuleName'],
      ),
      functionGroup: keptReader(
        'functionGroup',
        sources.functionGroup,
        buffer,
        ['functionGroupName'],
      ),
    },
  };
}
