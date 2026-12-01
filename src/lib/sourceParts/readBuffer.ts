/**
 * The instance's read buffer (spec §4.1–§4.3): the answers the partial reads
 * keep for one server instance, and the members that use them.
 *
 * A kept answer is the very response SAP sent at the `200`, and it is used
 * only when SAP answered `304` on this read to the conditional request that
 * stands for it: an include's, a program's, an interface's or a function
 * group's or module's source on its own `ETag`; a class's own source and its
 * outline on the class metadata's `ETag`. A read that fails returns the
 * failure as it is and drops what it stood on. No timer, no expiry: a bound
 * drops the entries used longest ago first, and the buffer ends with the
 * instance that holds it.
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

/** The bound of a buffer no option states, in megabytes. */
export const DEFAULT_READ_BUFFER_MB = 64;

/** The class metadata reader a class's source and outline stand on. */
export type ClassMetadataReader = IAdtMetadataReadable<
  IClassConfig,
  IAdtWireResponse,
  'className'
>;

/** A kept answer: SAP's response at the `200`, the `ETag` it stands on, its size. */
interface Kept<V> {
  readonly response: IAdtSuccess<V>;
  readonly etag: string;
  readonly bytes: number;
}

type Entry =
  | { readonly kind: 'source'; readonly kept: Kept<IAdtWireResponse> }
  | { readonly kind: 'outline'; readonly kept: Kept<string> };

const BYTES_PER_MEGABYTE = 1024 * 1024;

/** The answers one instance keeps, the entries used longest ago dropped first. */
export class InstanceReadBuffer {
  private readonly bound: number;
  /** In order of use: the first is the one used longest ago. */
  private readonly entries = new Map<string, Entry>();
  private used = 0;

  constructor(options: { maxMegabytes: number }) {
    const { maxMegabytes } = options;
    if (!Number.isInteger(maxMegabytes) || maxMegabytes <= 0)
      throw new Error(
        'The read buffer bound must be a positive whole number of megabytes',
      );
    this.bound = maxMegabytes * BYTES_PER_MEGABYTE;
  }

  /** The source kept under `key`. */
  source(key: string): Kept<IAdtWireResponse> | undefined {
    const entry = this.entries.get(key);
    return entry?.kind === 'source' ? entry.kept : undefined;
  }

  /** The outline kept under `key`. */
  outline(key: string): Kept<string> | undefined {
    const entry = this.entries.get(key);
    return entry?.kind === 'outline' ? entry.kept : undefined;
  }

  /**
   * Keep `entry` under `key` as the one used last, replacing what the key
   * held; an entry larger than the bound is not kept (the key is emptied).
   */
  keep(key: string, entry: Entry): void {
    this.drop(key);
    if (entry.kept.bytes > this.bound) return;
    this.entries.set(key, entry);
    this.used += entry.kept.bytes;
    for (const [oldest, held] of this.entries) {
      if (this.used <= this.bound) break;
      this.entries.delete(oldest);
      this.used -= held.kept.bytes;
    }
  }

  /** Forget what `key` holds. */
  drop(key: string): void {
    const held = this.entries.get(key);
    if (held === undefined) return;
    this.entries.delete(key);
    this.used -= held.kept.bytes;
  }
}

/**
 * The key of an entry: the reader, the object's names upper-cased, the
 * version — `active`, `inactive`, `workingArea`, or absent (`-`), four keys.
 */
function keyOf(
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
function etagOf(answer: IAdtWireResponse): string | undefined {
  for (const [name, value] of Object.entries(answer.headers))
    if (name.toLowerCase() === 'etag' && typeof value === 'string')
      return value;
  return undefined;
}

/** The size of a text as kept: its length × 2 bytes. */
const bytesOf = (text: string): number => text.length * 2;

function sourceEntry(
  response: IAdtSuccess<IAdtWireResponse>,
  etag: string,
): Entry {
  const { data } = response.getResult().value;
  const bytes = typeof data === 'string' ? bytesOf(data) : 0;
  return { kind: 'source', kept: { response, etag, bytes } };
}

function outlineEntry(response: IAdtSuccess<string>, etag: string): Entry {
  const bytes = bytesOf(response.getResult().value);
  return { kind: 'outline', kept: { response, etag, bytes } };
}

type ReadOptions = {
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
  buffer: InstanceReadBuffer,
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
      const etag = etagOf(result.value);
      if (etag === undefined) buffer.drop(key);
      else buffer.keep(key, sourceEntry(answer, etag));
      return answer;
    },
  };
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
  buffer: InstanceReadBuffer,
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
 * metadata just answered. A failure of either drops the class's entries.
 */
async function standingOnClass<V>(
  buffer: InstanceReadBuffer,
  validate: ReturnType<typeof classValidator>,
  className: string,
  version: AdtReadVersion | undefined,
  own: {
    readonly key: string;
    readonly held: Kept<V> | undefined;
    readonly entry: (response: IAdtSuccess<V>, etag: string) => Entry;
    readonly read: () => Promise<IAdtResponse<V>>;
  },
): Promise<IAdtResponse<V>> {
  const dropClass = () => {
    buffer.drop(keyOf('class', [className], version));
    buffer.drop(keyOf('outline', [className], version));
  };
  const { sent, answer: metadata } = await validate(className, version);
  if (!metadata.ok) {
    dropClass();
    return metadata;
  }
  const confirmed = metadata.getResult().notModified === true;
  const { held } = own;
  if (confirmed && held !== undefined && held.etag === sent) {
    buffer.keep(own.key, own.entry(held.response, held.etag));
    return held.response;
  }
  const current = confirmed ? sent : etagOf(metadata.getResult().value);
  const answer = await own.read();
  if (!answer.ok) {
    dropClass();
    return answer;
  }
  if (current === undefined) buffer.drop(own.key);
  else buffer.keep(own.key, own.entry(answer, current));
  return answer;
}

/**
 * `members` reading through `buffer`: every source reader of the analyzer,
 * and a class's outline (`CLAS/OC`); every other outline and the navigation
 * as they are. The class metadata answer is remembered by this member set,
 * so one set — one call — sends one metadata request per class.
 */
export function bufferedMembers(
  members: AnalyzerMembers,
  buffer: InstanceReadBuffer,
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
