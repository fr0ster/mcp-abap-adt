import {
  behaviorDefinitionDocuments,
  classDocuments,
  ddlDocuments,
  functionIncludeDocuments,
  functionModuleDocuments,
  includeDocuments,
  interfaceDocuments,
  metadataExtensionDocuments,
  programDocuments,
  serviceDefinitionDocuments,
} from '@mcp-abap-adt/adt-clients';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import type { AdtCodes } from '../adtProjections';
import { tableCodeOf } from '../adtTypeCode';
import { type PhaseResult, runPhaseOrAlone } from '../batch/phases';
import { createAdtClient } from '../clients';
import type { HandlerContext } from '../handlers/interfaces';
import type { ReadVersion } from '../handlers/readVersion';
import { linesOf } from '../plainText';
import { analyseException } from '../readings';
import { includeStatementsOf } from '../strategies/abapIncludeStatement';
import {
  type FugrChild,
  functionGroupStructure,
} from '../strategies/functionGroupStructure';
import { ourUtils } from '../strategies/resultSets';
import { carryingFailure } from '../strategies/step';
import type { EnumeratedObject, ScanObjectType } from './packageEnumerator';
import { ENVELOPE_DUMPED, readAlone } from './readAlone';
import {
  dumpedOverRfc,
  endsTheSearch,
  envelopeFailure,
  failedRead,
  type SapAnswerPlace,
  type SapAnswerStrategy,
} from './readFailure';

/** The version a source read names: the call's, active by default. */
export type SourceVersion = ReadVersion;

export interface SourceUnit {
  include: string;
  lines: string[];
  /** The source's identity in the call (`sourceReadKey`): the same for every object that names it. */
  source: string;
  /**
   * The object of a function group this source is (DO18, DO27): a module or
   * an include the group lists, its own scan object, named by its ADT code
   * and its name (and the group, when addressed under it). Absent for every
   * other source, which belongs to the object read.
   */
  member?: GroupMember | undefined;
  /** Whether this is the last source the object's reads name: none follows it. */
  last: boolean;
}

/**
 * A source a function group lists, as its own scan object (DO27): a module
 * (`FUGR/FF`) or an include addressed under the group (`FUGR/I`), each with
 * the group; an include addressed under `/programs/includes/` (`PROG/I`).
 */
export type GroupMember =
  | {
      object_type: AdtCodes<'FUGR/FF' | 'FUGR/I'>;
      name: string;
      group: string;
    }
  | { object_type: AdtCodes<'PROG/I'>; name: string };

/** The member of a group a read of its structure names: by the reader. */
function memberOf(read: SourceRead): GroupMember | undefined {
  switch (read.reader) {
    case 'functionModule':
      return { object_type: 'FUGR/FF', name: read.name, group: read.group };
    case 'functionInclude':
      return { object_type: 'FUGR/I', name: read.name, group: read.group };
    case 'include':
      return { object_type: 'PROG/I', name: read.name };
    default:
      return undefined;
  }
}

export type { FugrChild };

/** A class's local includes, by the name ADT gives each in its address. */
export type ClassIncludeKind =
  | 'definitions'
  | 'implementations'
  | 'macros'
  | 'testclasses';

/** The four local includes of a class, in the order they are read. */
const CLASS_INCLUDES: readonly ClassIncludeKind[] = [
  'definitions',
  'implementations',
  'macros',
  'testclasses',
];

/** The readers of an object's own source, by name. */
export type NamedReader =
  | 'program'
  | 'include'
  | 'class'
  | 'interface'
  | 'ddl'
  | 'behaviorDefinition'
  | 'metadataExtension'
  | 'serviceDefinition';

/** One source read: its reader, the source's names and the version. */
export type SourceRead =
  | { reader: NamedReader; name: string; version: SourceVersion }
  | {
      reader: 'functionModule' | 'functionInclude';
      group: string;
      name: string;
      version: SourceVersion;
    }
  | {
      reader: 'classInclude';
      name: string;
      include: ClassIncludeKind;
      version: SourceVersion;
    };

/** A function group's structure read: its nodes. */
export interface StructureRead {
  reader: 'functionGroupStructure';
  name: string;
}

/** Any read of the source reader. */
export type Read = SourceRead | StructureRead;

/** A read's answer: its value, or SAP's failed answer as it came. */
export type ReadAnswer<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: IAdtError };

/**
 * The reads `readSourceUnits` makes. `undefined` is the answer of a read not
 * answered yet: the batched version names its reads first
 * (`answeredReaderDeps`); a reader over a connection always answers.
 */
export interface ReadSourceUnitsDeps {
  readSource(read: SourceRead): Promise<ReadAnswer<string> | undefined>;
  readStructure(
    functionGroup: string,
  ): Promise<ReadAnswer<FugrChild[]> | undefined>;
}

/** The reader over a connection: every read answered. */
export interface SourceReader extends ReadSourceUnitsDeps {
  readSource(read: SourceRead): Promise<ReadAnswer<string>>;
  readStructure(functionGroup: string): Promise<ReadAnswer<FugrChild[]>>;
}

/**
 * A name as it enters an ADT address: lowercased and percent-encoded, as
 * the addresses ADT answers with.
 */
function seg(name: string): string {
  return encodeURIComponent(name.toLowerCase());
}

const ADT = '/sap/bc/adt';

/** A function group's ADT address: the identity of its structure read. */
export function functionGroupUri(group: string): string {
  return `${ADT}/functions/groups/${seg(group)}`;
}

/**
 * The ADT URI of the source a read reads, without the version: the
 * source's identity in the answer and in the call's one-read-per-source
 * cache. The address each reader sends is this one (pinned by test).
 */
export function sourceUriOf(read: SourceRead): string {
  switch (read.reader) {
    case 'program':
      return `${ADT}/programs/programs/${seg(read.name)}/source/main`;
    case 'include':
      return `${ADT}/programs/includes/${seg(read.name)}/source/main`;
    case 'class':
      return `${ADT}/oo/classes/${seg(read.name)}/source/main`;
    case 'classInclude':
      return `${ADT}/oo/classes/${seg(read.name)}/includes/${read.include}`;
    case 'interface':
      return `${ADT}/oo/interfaces/${seg(read.name)}/source/main`;
    case 'ddl':
      return `${ADT}/ddic/ddl/sources/${seg(read.name)}/source/main`;
    case 'behaviorDefinition':
      return `${ADT}/bo/behaviordefinitions/${seg(read.name)}/source/main`;
    case 'metadataExtension':
      return `${ADT}/ddic/ddlx/sources/${seg(read.name)}/source/main`;
    case 'serviceDefinition':
      return `${ADT}/ddic/srvd/sources/${seg(read.name)}/source/main`;
    case 'functionModule':
      return `${functionGroupUri(read.group)}/fmodules/${seg(read.name)}/source/main`;
    case 'functionInclude':
      return `${functionGroupUri(read.group)}/includes/${seg(read.name)}/source/main`;
  }
}

/** The step a read names, on a credential failure it ends the call with. */
const STEP: Readonly<Record<Read['reader'], string>> = {
  program: 'read program',
  include: 'read include',
  class: 'read class',
  classInclude: 'read class include',
  interface: 'read interface',
  ddl: 'read data definition',
  behaviorDefinition: 'read behavior definition',
  metadataExtension: 'read metadata extension',
  serviceDefinition: 'read service definition',
  functionModule: 'read function module',
  functionInclude: 'read function include',
  functionGroupStructure: 'read function group structure',
};

/** The key of one read: the source's URI and the version, or the structure's group. */
export function sourceReadKey(read: Read): string {
  return read.reader === 'functionGroupStructure'
    ? `structure|${read.name.toUpperCase()}`
    : `${sourceUriOf(read)}|${read.version}`;
}

/**
 * Whether any read of `reads` was answered with what ends the call — a
 * credential refusal, thrown or SAP's answered `401` — so no later envelope
 * of the call is sent.
 */
export function answeredAnEnd(
  answers: AnsweredReads,
  reads: readonly Read[],
): boolean {
  return reads.some((read) => {
    const key = sourceReadKey(read);
    const result =
      read.reader === 'functionGroupStructure'
        ? answers.structures.get(key)
        : answers.sources.get(key);
    if (result === undefined) return false;
    if (!result.ok) return endsTheSearch(result.error);
    return (
      !result.value.ok &&
      endsTheSearch(thrownOf(result.value.error, STEP[read.reader]))
    );
  });
}

/** A failed answer as a thrown failure, with its step. */
function thrownOf(error: IAdtError, step: string): Error {
  return carryingFailure(new Error(error.message), error, step);
}

/**
 * What a read answered, when it could be read: its value; `undefined` for a
 * read not answered yet, a failed answer or a read that threw — a source
 * that cannot be read is skipped (DO17). A credential failure, answered or
 * thrown, ends the call, thrown.
 */
async function readable<T>(
  step: string,
  failed: (failure: unknown, key: unknown) => void,
  read: () => Promise<ReadAnswer<T> | undefined>,
  absent: (error: IAdtError) => boolean = () => false,
): Promise<T | undefined> {
  let answer: ReadAnswer<T> | undefined;
  try {
    answer = await read();
  } catch (error) {
    failed(error, error);
    return undefined;
  }
  if (answer === undefined) return undefined;
  if (answer.ok) return answer.value;
  if (absent(answer.error)) return undefined;
  // An answered failure is carried before it is classified (an answered
  // `401` is a credential refusal only so), and decided under its error,
  // the object every replay of the answer hands on.
  failed(thrownOf(answer.error, step), answer.error);
  return undefined;
}

/** One source of an object, read: its text, or nothing when it cannot be read. */
async function readText(
  deps: ReadSourceUnitsDeps,
  sapAnswers: SapAnswerStrategy,
  target: EnumeratedObject,
  read: SourceRead,
  skipped: OnSkipped | undefined,
): Promise<string | undefined> {
  const uri = sourceUriOf(read);
  const place: SapAnswerPlace = {
    kind: 'source',
    devclass: target.devclass,
    object_type: target.object_type,
    object_name: target.object_name,
    source: {
      name: read.name,
      uri,
      key: sourceReadKey(read),
    },
  };
  return readable(
    STEP[read.reader],
    (failure, key) => {
      // `skip` returns here; any other decision leaves thrown.
      failedRead(sapAnswers, failure, place, key);
      skipped?.({
        object_type: target.object_type,
        object_name: target.object_name,
        uri,
      });
    },
    () => deps.readSource(read),
    // D23a, measured: a class without this local include answers 404 — an absence, never a failed read.
    (error) => read.reader === 'classInclude' && error.response?.status === 404,
  );
}

/** One source of an object, read: its unit, or nothing when it cannot be read. */
async function* readOne(
  deps: ReadSourceUnitsDeps,
  sapAnswers: SapAnswerStrategy,
  target: EnumeratedObject,
  read: SourceRead,
  unitName: string,
  last: boolean,
  member: GroupMember | undefined,
  skipped: OnSkipped | undefined,
): AsyncGenerator<SourceUnit, void, undefined> {
  const text = await readText(deps, sapAnswers, target, read, skipped);
  if (text === undefined) return;
  yield {
    include: unitName,
    lines: linesOf(text),
    source: sourceReadKey(read),
    member,
    last,
  };
}

/**
 * A program's or an include's source and every include it names, down to
 * the last (`INCLUDE` statements), each read
 * once for the object: the object's units, each named by its include. An
 * include named again — a cycle, or a second place — is not read again; a
 * read not answered yet names nothing below it until it is answered (the
 * batched version reads the next level in its next round).
 */
async function* readWithIncludes(
  deps: ReadSourceUnitsDeps,
  sapAnswers: SapAnswerStrategy,
  target: EnumeratedObject,
  own: 'program' | 'include',
  version: SourceVersion,
  skipped: OnSkipped | undefined,
): AsyncGenerator<SourceUnit, void, undefined> {
  const root = target.object_name.toUpperCase();
  const seen = new Set<string>([root]);
  // Level by level: every include a level names is read at once — one
  // round of the batched version, requests in flight on a connection — and
  // the units are answered in the order the sources name them.
  let level: SourceRead[] = [
    { reader: own, name: target.object_name, version },
  ];
  while (level.length > 0) {
    const texts = await Promise.all(
      level.map((read) => readText(deps, sapAnswers, target, read, skipped)),
    );
    const next: SourceRead[] = [];
    for (const text of texts) {
      if (text === undefined) continue;
      for (const name of includeStatementsOf(text)) {
        if (seen.has(name)) continue;
        seen.add(name);
        next.push({ reader: 'include', name, version });
      }
    }
    const answered = level.flatMap((read, at) => {
      const text = texts[at];
      return text === undefined ? [] : [{ read, text }];
    });
    for (const [at, { read, text }] of answered.entries()) {
      yield {
        include: read.name.toUpperCase(),
        lines: linesOf(text),
        source: sourceReadKey(read),
        member: undefined,
        last: next.length === 0 && at === answered.length - 1,
      };
    }
    level = next;
  }
}

/**
 * A source the scan could not read and skipped (DO17): named in the answer,
 * so an answer that left a source out says so. `uri` is the source's ADT
 * address (`sourceUriOf`), or the group's for its structure.
 */
export interface SkippedSource {
  object_type: ScanObjectType;
  object_name: string;
  uri: string;
  /** SAP's status and words, where it answered the read with a refusal. */
  why?: string;
}

/** Told each source the scan skipped: what the answer names as not read. */
export type OnSkipped = (source: SkippedSource) => void;

/** A source of a function group's structure: its read. */
interface FugrSource {
  kind: 'fm' | 'include';
  read: SourceRead;
}

/**
 * The name in `path` after `marker`, up to the next `/`: decoded and
 * upper-cased, as SAP names the object. `undefined` when absent.
 */
function segmentAfter(path: string, marker: string): string | undefined {
  const at = path.indexOf(marker);
  if (at < 0) return undefined;
  const rest = path.slice(at + marker.length);
  const end = rest.indexOf('/');
  const raw = end < 0 ? rest : rest.slice(0, end);
  if (raw === '') return undefined;
  try {
    return decodeURIComponent(raw).toUpperCase();
  } catch {
    // An address SAP sent that does not decode: the name as written.
    return raw.toUpperCase();
  }
}

/**
 * What a structure node's source is, read from its `objecturi` — SAP's own
 * address of it, its query and fragment left out: a function module (`…/functions/groups/<g>/fmodules/<f>`),
 * a function include (`…/functions/groups/<g>/includes/<i>`, read through
 * the function include reader) or a program include
 * (`…/programs/includes/<i>`). Any other address (a screen, a GUI status or
 * title: `/sap/bc/adt/vit/wb/…`) has no source. A node without `objecturi`
 * is read by its type: `FUGR/FF` a function module of the group, `FUGR/I`
 * an include of the group, through the function include reader (DO27).
 */
function fugrSourceOf(
  group: string,
  node: FugrChild,
  version: SourceVersion,
): FugrSource | undefined {
  const uri = node.objecturi;
  if (uri !== undefined && uri !== '') {
    // The address without its fragment and its query: a program include
    // the group names carries `?context=<the group>` (measured on premise,
    // 2026-12-25), which names no part of the include.
    const hash = uri.indexOf('#');
    const unhashed = hash === -1 ? uri : uri.slice(0, hash);
    const query = unhashed.indexOf('?');
    const path = query === -1 ? unhashed : unhashed.slice(0, query);
    const owner = segmentAfter(path, '/functions/groups/') ?? group;
    const module = segmentAfter(path, '/fmodules/');
    if (module !== undefined) {
      return {
        kind: 'fm',
        read: { reader: 'functionModule', group: owner, name: module, version },
      };
    }
    if (path.includes('/functions/groups/')) {
      const include = segmentAfter(path, '/includes/');
      if (include === undefined) return undefined;
      return {
        kind: 'include',
        read: {
          reader: 'functionInclude',
          group: owner,
          name: include,
          version,
        },
      };
    }
    const include = segmentAfter(path, '/programs/includes/');
    if (include === undefined) return undefined;
    return {
      kind: 'include',
      read: { reader: 'include', name: include, version },
    };
  }
  const code = tableCodeOf(node.objecttype);
  if (code === 'FUGR/FF') {
    return {
      kind: 'fm',
      read: {
        reader: 'functionModule',
        group,
        name: node.objectname,
        version,
      },
    };
  }
  if (code === 'FUGR/I') {
    return {
      kind: 'include',
      read: {
        reader: 'functionInclude',
        group,
        name: node.objectname,
        version,
      },
    };
  }
  return undefined;
}

/** Function modules first, then includes, each by name. */
function sortFugrSources(sources: FugrSource[]): FugrSource[] {
  return [...sources].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'fm' ? -1 : 1;
    const x = a.read.name;
    const y = b.read.name;
    return x < y ? -1 : x > y ? 1 : 0;
  });
}

/** The reader of an object's own source, by the code SAP listed it under. */
function ownReaderOf(code: EnumeratedObject['code']): NamedReader | undefined {
  switch (code) {
    case 'PROG/P':
      return 'program';
    case 'PROG/I':
      return 'include';
    case 'CLAS/OC':
      return 'class';
    case 'INTF/OI':
      return 'interface';
    case 'DDLS/DF':
      return 'ddl';
    case 'BDEF/BDO':
      return 'behaviorDefinition';
    case 'DDLX/EX':
      return 'metadataExtension';
    case 'SRVD/SRV':
      return 'serviceDefinition';
    case 'FUGR/F':
      return undefined;
  }
}

/**
 * Every source of `target` that can be read, each read at `version`, in
 * order; a source that cannot be read is skipped, told to `skipped`, and the
 * reads go on after it (DO17). A target asked with its includes (a program
 * or an include named in `objects`) reads every include its source names.
 * A function group whose structure names no source is told to `noSource`.
 * A credential failure ends the call, thrown.
 */
export async function* readSourceUnits(
  deps: ReadSourceUnitsDeps,
  target: EnumeratedObject,
  version: SourceVersion,
  sapAnswers: SapAnswerStrategy,
  skipped?: OnSkipped,
  noSource?: () => void,
): AsyncGenerator<SourceUnit, void, undefined> {
  const own = ownReaderOf(target.code);
  if (target.includes === true && (own === 'program' || own === 'include')) {
    yield* readWithIncludes(deps, sapAnswers, target, own, version, skipped);
    return;
  }
  if (own !== undefined) {
    yield* readOne(
      deps,
      sapAnswers,
      target,
      { reader: own, name: target.object_name, version },
      target.object_name,
      own !== 'class',
      undefined,
      skipped,
    );
    if (own === 'class') {
      for (const [at, include] of CLASS_INCLUDES.entries()) {
        yield* readOne(
          deps,
          sapAnswers,
          target,
          {
            reader: 'classInclude',
            name: target.object_name,
            include,
            version,
          },
          include,
          at === CLASS_INCLUDES.length - 1,
          undefined,
          skipped,
        );
      }
    }
    return;
  }

  // A function group: its structure, then every source it names.
  const group = target.object_name;
  const structure = await readable(
    STEP.functionGroupStructure,
    (failure, key) => {
      failedRead(
        sapAnswers,
        failure,
        { kind: 'structure', group, uri: functionGroupUri(group) },
        key,
      );
      skipped?.({
        object_type: target.object_type,
        object_name: group,
        uri: functionGroupUri(group),
      });
    },
    () => deps.readStructure(group),
  );
  if (structure === undefined) return;
  // One read per source: an include is named by every element inside it,
  // so the structure lists it under several types.
  const seen = new Set<string>();
  const sources: FugrSource[] = [];
  for (const node of structure) {
    if (!node.objecttype.startsWith('FUGR/')) continue;
    const source = fugrSourceOf(group, node, version);
    if (source === undefined) continue;
    const key = sourceReadKey(source.read);
    if (seen.has(key)) continue;
    seen.add(key);
    sources.push(source);
  }
  const ordered = sortFugrSources(sources);
  if (ordered.length === 0) noSource?.();
  for (const [at, source] of ordered.entries()) {
    yield* readOne(
      deps,
      sapAnswers,
      target,
      source.read,
      source.read.name,
      at === ordered.length - 1,
      memberOf(source.read),
      skipped,
    );
  }
}

/** An adt-clients answer as a read's answer. */
function answerOf<T>(response: IAdtResponse<T>): ReadAnswer<T> {
  return response.ok
    ? { ok: true, value: response.getResult().value }
    : { ok: false, error: response.getError() };
}

/**
 * The reader over the context's connection. Every read passes the call's
 * version and `analyseException`, so SAP's refusal answers `ok: false` with
 * SAP's document; a read that throws (the connection, the chain) throws.
 */
export function createSourceReaderDeps(ctx: HandlerContext): SourceReader {
  const client = createAdtClient(ctx.connection, ctx.logger);
  const options = { analyse: analyseException };
  const readClassInclude = async (
    className: string,
    include: ClassIncludeKind,
    version: SourceVersion,
  ): Promise<ReadAnswer<string>> => {
    const config = { className };
    switch (include) {
      case 'definitions':
        return answerOf(
          await client
            .getLocalDefinitions(classDocuments)
            .read(config, version, options),
        );
      case 'implementations':
        return answerOf(
          await client
            .getLocalTypes(classDocuments)
            .read(config, version, options),
        );
      case 'macros':
        return answerOf(
          await client
            .getLocalMacros(classDocuments)
            .read(config, version, options),
        );
      case 'testclasses':
        return answerOf(
          await client
            .getLocalTestClass(classDocuments)
            .read(config, version, options),
        );
    }
  };
  const readSource = async (read: SourceRead): Promise<ReadAnswer<string>> => {
    const { version } = read;
    switch (read.reader) {
      case 'program':
        return answerOf(
          await client
            .getProgram(programDocuments)
            .read({ programName: read.name }, version, options),
        );
      case 'include':
        return answerOf(
          await client
            .getInclude(includeDocuments)
            .read({ includeName: read.name }, version, options),
        );
      case 'class':
        return answerOf(
          await client
            .getClass(classDocuments)
            .read({ className: read.name }, version, options),
        );
      case 'classInclude':
        return readClassInclude(read.name, read.include, version);
      case 'interface':
        return answerOf(
          await client
            .getInterface(interfaceDocuments)
            .read({ interfaceName: read.name }, version, options),
        );
      case 'ddl':
        return answerOf(
          await client
            .getDdl(ddlDocuments)
            .read({ ddlName: read.name }, version, options),
        );
      case 'behaviorDefinition':
        return answerOf(
          await client
            .getBehaviorDefinition(behaviorDefinitionDocuments)
            .read({ name: read.name }, version, options),
        );
      case 'metadataExtension':
        return answerOf(
          await client
            .getMetadataExtension(metadataExtensionDocuments)
            .read({ name: read.name }, version, options),
        );
      case 'serviceDefinition':
        return answerOf(
          await client
            .getServiceDefinition(serviceDefinitionDocuments)
            .read({ serviceDefinitionName: read.name }, version, options),
        );
      case 'functionModule':
        return answerOf(
          await client
            .getFunctionModule(functionModuleDocuments)
            .read(
              { functionGroupName: read.group, functionModuleName: read.name },
              version,
              options,
            ),
        );
      case 'functionInclude':
        return answerOf(
          await client
            .getFunctionInclude(functionIncludeDocuments)
            .read(
              { functionGroupName: read.group, includeName: read.name },
              version,
              options,
            ),
        );
    }
  };
  return {
    readSource,
    async readStructure(functionGroup) {
      return answerOf(
        await client
          .getUtils({ ...ourUtils, objectStructure: functionGroupStructure })
          .getObjectStructure('FUGR/F', functionGroup, options),
      );
    },
  };
}

/**
 * `deps` reading each source once per call: a read already asked answers
 * from the first one — its value, its failure, its throw — so a source two
 * objects name is sent once and answers both.
 */
export function readingOnce(deps: SourceReader): SourceReader {
  const sources = new Map<string, Promise<ReadAnswer<string>>>();
  const structures = new Map<string, Promise<ReadAnswer<FugrChild[]>>>();
  return {
    readSource(read) {
      const key = sourceReadKey(read);
      const found = sources.get(key);
      if (found !== undefined) return found;
      const asked = deps.readSource(read);
      sources.set(key, asked);
      return asked;
    },
    readStructure(functionGroup) {
      const key = sourceReadKey({
        reader: 'functionGroupStructure',
        name: functionGroup,
      });
      const found = structures.get(key);
      if (found !== undefined) return found;
      const asked = deps.readStructure(functionGroup);
      structures.set(key, asked);
      return asked;
    },
  };
}

/** What one read of a phase answers: a source's text or a structure's nodes. */
export type PhaseAnswer =
  | { kind: 'source'; answer: ReadAnswer<string> }
  | { kind: 'structure'; answer: ReadAnswer<FugrChild[]> };

/** The phases' answers, by `sourceReadKey`. */
export interface AnsweredReads {
  sources: Map<string, PhaseResult<ReadAnswer<string>>>;
  structures: Map<string, PhaseResult<ReadAnswer<FugrChild[]>>>;
}

/** An empty set of answers. */
export function noAnsweredReads(): AnsweredReads {
  return {
    sources: new Map<string, PhaseResult<ReadAnswer<string>>>(),
    structures: new Map<string, PhaseResult<ReadAnswer<FugrChild[]>>>(),
  };
}

/**
 * `ReadSourceUnitsDeps` answering from `answers`, for the batched version of
 * `SearchSource` (spec §11): a read answered there gives its answer (or
 * throws what its read threw, as it came); a read with no answer is recorded
 * in `asked` and answers `undefined`. `readSourceUnits` run over it names
 * the reads of the next phase; run once every phase answered, it yields the
 * units and failures exactly as over the connection.
 */
export function answeredReaderDeps(
  answers: AnsweredReads,
  asked: Read[],
): ReadSourceUnitsDeps {
  return {
    async readSource(read) {
      const found = answers.sources.get(sourceReadKey(read));
      if (found === undefined) {
        asked.push(read);
        return undefined;
      }
      if (!found.ok) throw found.error;
      return found.value;
    },
    async readStructure(functionGroup) {
      const read: StructureRead = {
        reader: 'functionGroupStructure',
        name: functionGroup,
      };
      const found = answers.structures.get(sourceReadKey(read));
      if (found === undefined) {
        asked.push(read);
        return undefined;
      }
      if (!found.ok) throw found.error;
      return found.value;
    },
  };
}

/** `read` on `deps`: one call of its reader. */
async function perform(deps: SourceReader, read: Read): Promise<PhaseAnswer> {
  return read.reader === 'functionGroupStructure'
    ? { kind: 'structure', answer: await deps.readStructure(read.name) }
    : { kind: 'source', answer: await deps.readSource(read) };
}

/**
 * Every read of `reads` in ADT batch envelopes (`runPhase`), each through
 * the source reader over the phase's batch connection; the answers added to
 * `answers`. The reads of an envelope SAP dumped on (a 500; over RFC the
 * SDK's return code) are asked again by themselves, at most `inFlight` at
 * once, and the envelopes after it are sent: one source SAP dumps on does
 * not hide the others. A credential failure ends the call, thrown, before
 * any answer is added.
 */
export async function readSourcesInPhase(
  ctx: HandlerContext,
  reads: readonly Read[],
  answers: AnsweredReads,
  alone = reads.length < 2,
  afterEnvelope?: (answered: readonly Read[]) => Promise<boolean>,
  inFlight = 1,
): Promise<void> {
  const store = (
    asked: readonly Read[],
    results: readonly (PhaseResult<PhaseAnswer> | undefined)[],
  ): void => {
    asked.forEach((read, i) => {
      const result = results[i];
      if (result !== undefined) keepAnswer(answers, read, result);
    });
  };
  // One read (`alone`) goes as a single request.
  const { results, envelope, unsent } = await runPhaseOrAlone(
    ctx,
    reads,
    (read, connection) =>
      perform(createSourceReaderDeps({ ...ctx, connection }), read),
    alone,
    afterEnvelope === undefined
      ? undefined
      : {
          // Each envelope's answers are kept as it answers, for the caller
          // to decide whether the next one is sent.
          after: async (asked, answered) => {
            store(asked, answered);
            return afterEnvelope(asked);
          },
        },
  );
  // A read whose envelope was not sent has no answer.
  const wasSent = (at: number): boolean => unsent?.has(at) !== true;
  if (!envelope.failed) {
    store(
      reads,
      results.map((result, at) => (wasSent(at) ? result : undefined)),
    );
    return;
  }
  // A failed envelope is decided here, once: its parts never reach the
  // per-read classification.
  const dumped =
    envelope.outer === ENVELOPE_DUMPED || dumpedOverRfc(envelope.error);
  if (!dumped || endsTheSearch(envelope.error)) {
    envelopeFailure(envelope.error);
  }
  const from = envelope.from ?? 0;
  const failed = reads.filter((_, at) => at >= from && wasSent(at));
  const later = reads.filter((_, at) => !wasSent(at));
  store(reads.slice(0, from), results);
  const deps = createSourceReaderDeps(ctx);
  store(
    failed,
    await readAlone(
      failed,
      (read) => perform(deps, read),
      inFlight,
      endsTheSearch,
    ),
  );
  if (later.length === 0 || (await afterEnvelope?.(failed)) === true) return;
  await readSourcesInPhase(
    ctx,
    later,
    answers,
    later.length < 2,
    afterEnvelope,
    inFlight,
  );
}

/** One read's settlement kept in `answers`, under its key. */
function keepAnswer(
  answers: AnsweredReads,
  read: Read,
  result: PhaseResult<PhaseAnswer>,
): void {
  {
    const key = sourceReadKey(read);
    if (!result.ok) {
      if (read.reader === 'functionGroupStructure') {
        answers.structures.set(key, result);
      } else {
        answers.sources.set(key, result);
      }
      return;
    }
    const value = result.value;
    if (value.kind === 'structure') {
      answers.structures.set(key, { ok: true, value: value.answer });
    } else {
      answers.sources.set(key, { ok: true, value: value.answer });
    }
  }
}
