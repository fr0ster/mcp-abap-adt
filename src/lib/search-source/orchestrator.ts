import type { AdtCodes } from '../adtProjections';
import { appendAll } from '../appendAll';
import {
  type PhaseResult,
  runPhaseOrAlone,
  withSequentialFallback,
} from '../batch/phases';
import { createAdtClient } from '../clients';
import type { HandlerContext } from '../handlers/interfaces';
import {
  assembleList,
  type LevelReader,
  type NodeAnswer,
  type NodeRequest,
  nodeStructureOn,
  readNode,
  type WalkedItem,
  walkPackages,
} from '../strategies/packageWalk';
import { ourUtils } from '../strategies/resultSets';
import type { AnswerLevel } from './answerLevel';
import type { LineMatchStrategy } from './lineMatch';
import {
  createPackageContentsFetcher,
  type EmptyPackage,
  type EnumeratedObject,
  type EnumerateInput,
  enumerateScanTargets,
  type IncompleteTarget,
  type NotLoadedNode,
  type ObjectTarget,
  objectTargets,
  type PackageContentsFetcher,
  SCAN_OBJECT_TYPES,
  type ScanCode,
  type ScanObjectType,
  scannedNodes,
} from './packageEnumerator';
import {
  answeredSearch,
  createPackagePatternResolver,
  type PackageResolverDeps,
  type ResolvedPackages,
  resolvePackagePatterns,
  type SearchObjectsArgs,
  searchPackagesInPhase,
} from './packageResolver';
import {
  envelopeFailure,
  failedRead,
  notingRefusals,
  type Refusals,
  type SapAnswerStrategy,
} from './readFailure';
import {
  type AnsweredReads,
  answeredAnEnd,
  answeredReaderDeps,
  createSourceReaderDeps,
  type GroupMember,
  noAnsweredReads,
  type Read,
  type ReadSourceUnitsDeps,
  readingOnce,
  readSourcesInPhase,
  readSourceUnits,
  type SkippedSource,
  type SourceUnit,
  type SourceVersion,
  sourceReadKey,
} from './sourceReader';

/** The scan types whose sources are ABAP, statements ending at a period. */
const ABAP_SOURCE_TYPES: ReadonlySet<ScanObjectType> = new Set<ScanObjectType>([
  'PROG',
  'FUGR',
  'CLAS',
  'INTF',
]);
export interface OrchestratorInput {
  query: string;
  query2?: string | undefined;
  exclude?: string[] | undefined;
  /** The packages walked for their objects; give this or `objects`. */
  packages?: string[] | undefined;
  /** The objects searched, each with its includes; give this or `packages`. */
  objects?: readonly ObjectTarget[] | undefined;
  include_subpackages?: boolean | undefined;
  object_filter?: string | undefined;
  object_types?: readonly ScanObjectType[] | undefined;
  exclude_comments?: boolean | undefined;
  /** The most hits answered per object; absent, an object's hits are not limited. */
  max_hits_per_object?: number | undefined;
  /** The most hits of the whole answer; reached, no new target starts. Absent, no limit. */
  max_hits?: number | undefined;
  /** What each hit is answered as (`snippets` when absent). */
  answer?: AnswerLevel | undefined;
  concurrency?: number | undefined;
  version?: SourceVersion | undefined;
}

/**
 * The type a hit of a scanned object is answered under: its main type, or
 * its ADT code where the main type is read by two tools (DO27): a program
 * `PROG`, a program include `PROG/I`.
 */
export type ObjectHitType = ScanObjectType | AdtCodes<'PROG/I'>;

/** A hit's type by the code its object was listed under. */
const HIT_TYPE_OF: Readonly<Record<ScanCode, ObjectHitType>> = {
  'PROG/P': 'PROG',
  'PROG/I': 'PROG/I',
  'CLAS/OC': 'CLAS',
  'INTF/OI': 'INTF',
  'FUGR/F': 'FUGR',
  'DDLS/DF': 'DDLS',
  'BDEF/BDO': 'BDEF',
  'DDLX/EX': 'DDLX',
  'SRVD/SRV': 'SRVD',
};

/** A hit in a source of a scanned object: its include names the source. */
export interface ObjectHit {
  devclass: string;
  object_type: ObjectHitType;
  object_name: string;
  include: string;
  line: number;
  snippet: string;
}

/**
 * A hit in a module or an include addressed under a function group, its own
 * object (DO18, DO27), answered under its ADT code (`FUGR/FF`, `FUGR/I`, as
 * the group's node structure names them): its name and its group — what
 * `GetFunctionModule` and `GetFunctionInclude` take —, no include.
 */
export interface GroupMemberHit {
  devclass: string;
  object_type: AdtCodes<'FUGR/FF' | 'FUGR/I'>;
  object_name: string;
  function_group_name: string;
  line: number;
  snippet: string;
}

export type SearchHit = ObjectHit | GroupMemberHit;

/** A hit answered at the `lines` level: no snippet. */
export type LineHit =
  | Omit<ObjectHit, 'snippet'>
  | Omit<GroupMemberHit, 'snippet'>;

/** One object and include with hits, at the `objects` level: the hits answered for it. */
export type ObjectEntry =
  | (Omit<ObjectHit, 'line' | 'snippet'> & { hits: number })
  | (Omit<GroupMemberHit, 'line' | 'snippet'> & { hits: number });

/** The hits as the level asks them. */
function answeredAs(
  level: AnswerLevel,
  hits: readonly SearchHit[],
): SearchHit[] | LineHit[] | ObjectEntry[] {
  switch (level) {
    case 'snippets':
      return [...hits];
    case 'lines':
      return hits.map((hit): LineHit => {
        const { snippet: _snippet, ...line } = hit;
        return line;
      });
    case 'objects': {
      const entries = new Map<string, ObjectEntry>();
      for (const hit of hits) {
        const { line: _line, snippet: _snippet, ...object } = hit;
        const key = JSON.stringify(object);
        const found = entries.get(key);
        if (found !== undefined) found.hits += 1;
        else entries.set(key, { ...object, hits: 1 });
      }
      return [...entries.values()];
    }
    default: {
      const unreachable: never = level;
      return unreachable;
    }
  }
}

/** Something asked that gave no source to search: an object, a package or a mask of packages. */
export interface NotSearched {
  /** Its type and name (`FUGR ZGROUP`, `package ZPKG`, `packages ZPKG*`). */
  what: string;
  why: string;
}

/** What the answer of a call that read no source opens with. */
const NOTHING_SEARCHED =
  'no source was read, so this answer does not say whether the text is there';

/**
 * What of the packages asked was not searched: each part SAP refused, with
 * its words; each entry — a name or a mask — that gave no object, with why.
 */
function packagesNotSearched(
  asked: readonly string[],
  resolution: ResolvedPackages,
  empty: ReadonlyMap<string, EmptyPackage>,
  refusals: Refusals,
): NotSearched[] {
  const found = new Map<string, NotSearched>();
  const add = (what: string, why: string): void => {
    if (!found.has(what)) found.set(what, { what, why });
  };
  for (const { place, why } of refusals.noted()) {
    switch (place.kind) {
      case 'mask':
        add(`packages ${place.mask}`, why);
        break;
      case 'package':
        add(`package ${place.package.toUpperCase()}`, why);
        break;
      case 'level':
        add(
          'subpackage' in place.level
            ? `package ${place.level.subpackage.toUpperCase()}`
            : `package ${place.package.toUpperCase()}, its ${place.level.node.type} objects`,
          why,
        );
        break;
      // A source or a structure not read is named in `unread`.
      case 'source':
      case 'structure':
        break;
    }
  }
  const nothingIn = (filtered: boolean): string =>
    filtered
      ? 'none of its objects of the types searched matches object_filter'
      : 'SAP lists no object of the types searched in it';
  for (const entry of asked) {
    const matched = resolution.masks?.get(entry);
    if (matched === undefined) {
      const own = empty.get(entry.toUpperCase());
      if (own === undefined) continue;
      add(
        `package ${entry.toUpperCase()}`,
        own.filtered
          ? nothingIn(true)
          : `${nothingIn(false)}; a package that does not exist is answered the same`,
      );
      continue;
    }
    if (matched.length === 0) {
      add(`packages ${entry}`, 'no package matches it');
      continue;
    }
    const owns = matched.map((name) => empty.get(name.toUpperCase()));
    if (owns.every((own) => own !== undefined)) {
      add(
        `packages ${entry}`,
        `${matched.length} matched: ${nothingIn(owns.some((own) => own.filtered))}`,
      );
    }
  }
  return [...found.values()];
}

/**
 * The answer: the hits, and counters of what was done — the objects read (at
 * least one source), the sources read and the objects with a hit. What
 * cannot be read is skipped and not counted (DO17). No package is counted
 * (DO26): SAP answers a package that does not exist as an empty one.
 */
export interface OrchestratorResult {
  /** Present, and first, when no source was read: the empty result says nothing about the text. */
  nothing_searched?: string;
  /** Present when something asked gave no source to search: each with why. */
  not_searched?: NotSearched[];
  results: SearchHit[] | LineHit[] | ObjectEntry[];
  scanned: {
    objects: number;
    sources: number;
    objects_with_hits: number;
  };
  truncated: {
    /** A given `max_hits_per_object` left out an object's further hits. */
    by_object_cap: boolean;
    /** Present when `max_hits` was given: hits were omitted, or sources left unread. */
    by_max_hits?: boolean;
    /** Present when a source could not be read (`unread`): the answer is not whole. */
    by_unread?: true;
  };
  /** Present when a scanned package has a type node SAP could not load: its objects were not scanned. */
  not_loaded?: NotLoadedNode[];
  /** Present when SAP listed a target without a name: it was not scanned. */
  incomplete?: IncompleteTarget[];
  /** Present when a source could not be read: it was skipped, not searched (DO17). */
  unread?: SkippedSource[];
}

export interface OrchestratorDeps {
  /** Which lines of a source are hits: required, the orchestrator has no match of its own. */
  lineMatch: LineMatchStrategy;
  /** What a SAP answer to a failed read leads to (DO22): required, the orchestrator has no rule of its own. */
  sapAnswers: SapAnswerStrategy;
  /** What the call's reads were refused, where its readers share one; absent, the scan notes its own. */
  refusals?: Refusals | undefined;
  fetchPackageContents: PackageContentsFetcher;
  sourceReader: ReadSourceUnitsDeps;
  resolvePackages: (entries: string[]) => Promise<ResolvedPackages>;
}

/** The version a search reads when it names none. */
const DEFAULT_VERSION: SourceVersion = 'active';

const DEFAULTS = {
  include_subpackages: true,
  object_types: SCAN_OBJECT_TYPES,
  exclude_comments: false,
  version: DEFAULT_VERSION,
};

/** A hit's include, for the order of the answer: a group member's hit has none. */
function includeOf(hit: SearchHit): string {
  return 'include' in hit ? hit.include : '';
}

/** One object's answer: what it adds to the result. */
interface ObjectAnswer {
  hits: SearchHit[];
  capped: boolean;
  /** This object's sources read: none, and the object was not read. */
  sources: number;
  /** The hits answered so far, against `max_hits_per_object`. */
  total: number;
  /** The program include this object is (DO28), by its call-wide key; `undefined` for any other object. */
  programInclude: string | undefined;
}

/**
 * The program include a unit of `target` is (DO28): a `PROG/I` node read as
 * its own target, or a `/programs/includes/` include a function group lists
 * — one object of the call, keyed by its name, however many list it.
 */
function programIncludeOf(
  target: EnumeratedObject,
  unit: SourceUnit,
): string | undefined {
  if (unit.member !== undefined) {
    return unit.member.object_type === 'PROG/I'
      ? unit.member.name.toUpperCase()
      : undefined;
  }
  return target.code === 'PROG/I'
    ? target.object_name.toUpperCase()
    : undefined;
}

async function runWithLimit<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
  stopped: () => boolean = () => false,
): Promise<void> {
  let next = 0;
  // A failure the worker does not answer as its item's (a credential
  // failure, a defect) ends the run: no pump takes another item, and the
  // failure is answered once every pump has stopped — nothing runs on after
  // the call has answered.
  let failed: { error: unknown } | undefined;
  async function pump(): Promise<void> {
    while (true) {
      if (failed || stopped()) return;
      const idx = next++;
      if (idx >= items.length) return;
      const item = items[idx];
      if (item === undefined) return;
      try {
        await worker(item);
      } catch (error) {
        failed ??= { error };
        return;
      }
    }
  }
  const n = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: n }, () => pump()));
  if (failed) throw failed.error;
}

/** The checks every version of the scan makes before anything is sent. */
function checkInput(input: OrchestratorInput): void {
  if (!input.query || input.query.length === 0) {
    throw new Error('query must be a non-empty string');
  }
  const objects = input.objects?.length ?? 0;
  const packages = input.packages?.length ?? 0;
  if ((objects === 0) === (packages === 0)) {
    throw new Error(
      'give packages or objects: exactly one, with at least one entry',
    );
  }
}

/** The scan's targets: the objects asked, or those the packages list. */
async function targetsOf(
  input: OrchestratorInput,
  resolvedPackages: string[],
  fetchPackageContents: PackageContentsFetcher,
): Promise<{
  targets: EnumeratedObject[];
  notLoaded?: NotLoadedNode[];
  incomplete?: IncompleteTarget[];
  empty?: ReadonlyMap<string, EmptyPackage>;
}> {
  if (input.objects !== undefined) {
    return { targets: objectTargets(input.objects) };
  }
  if (resolvedPackages.length === 0) return { targets: [] };
  const enumerateInput: EnumerateInput = {
    packages: resolvedPackages,
    include_subpackages:
      input.include_subpackages ?? DEFAULTS.include_subpackages,
    object_filter: input.object_filter,
    object_types: input.object_types ?? DEFAULTS.object_types,
  };
  return enumerateScanTargets(fetchPackageContents, enumerateInput);
}

/**
 * The scan. `onMaxHits` is told each time a source's hits leave the shared
 * count at `max_hits` or past it: what the batched version decides its next
 * reads on.
 */
export async function runSearchSource(
  deps: OrchestratorDeps,
  input: OrchestratorInput,
  onMaxHits?: () => void,
): Promise<OrchestratorResult> {
  checkInput(input);

  // Absent, an object's hits are not limited.
  const maxHits = input.max_hits_per_object;
  const maxTotal = input.max_hits;
  // The reads in flight: the caller's, as given (the handler hands the
  // consumer's `--requests-in-flight`); none given, one — no number and no
  // cap of the server's (#391).
  const concurrency = input.concurrency ?? 1;
  // The shared count stops new targets. Every target already started scans
  // its own hits so the answer can be selected in walk order.
  let matched = 0;
  let targetsStarted = 0;
  const version = input.version ?? DEFAULTS.version;
  const refusals = deps.refusals ?? notingRefusals(deps.sapAnswers);

  const resolution: ResolvedPackages =
    input.packages === undefined
      ? { packages: [] }
      : await deps.resolvePackages(input.packages);
  const enumerated = await targetsOf(
    input,
    resolution.packages,
    deps.fetchPackageContents,
  );
  const targets = enumerated.targets;
  // The sources skipped, each once per object, in the order met.
  const unread = new Map<string, SkippedSource>();
  // The function groups whose structure names no source, by their targets.
  const sourceless = new Set<number>();

  // Every source read, once however many objects name it (DO17: the
  // counters count the work done).
  const sourcesRead = new Set<string>();

  // Each program include of the call is one object (DO28): the position of
  // the target whose occurrence answers it — the first in walk order seen so
  // far. A later occurrence adds nothing; an earlier one finishing later
  // takes it over, and only the first in walk order is answered below.
  const includeOwners = new Map<string, number>();

  // Each target's answer, by its index.
  const answers: Array<ObjectAnswer[] | undefined> = Array.from(
    { length: targets.length },
    () => undefined,
  );

  await runWithLimit(
    targets.map((_, index) => index),
    concurrency,
    async (index) => {
      const target = targets[index];
      if (target === undefined) return;
      targetsStarted++;
      // Each object of the target its own bookkeeping (DO18, DO27): the
      // target itself, and every module and include read under it.
      const objects = new Map<string, ObjectAnswer>();
      const objectOf = (
        unit: SourceUnit,
        programInclude: string | undefined,
      ): ObjectAnswer => {
        const key =
          unit.member === undefined
            ? ''
            : `${unit.member.object_type}|${unit.member.name}`;
        const found = objects.get(key);
        if (found !== undefined) return found;
        const created: ObjectAnswer = {
          hits: [],
          capped: false,
          sources: 0,
          total: 0,
          programInclude,
        };
        objects.set(key, created);
        return created;
      };
      const memberHit = (
        member: GroupMember,
        line: number,
        snippet: string,
      ): SearchHit =>
        member.object_type === 'PROG/I'
          ? {
              devclass: target.devclass,
              object_type: member.object_type,
              object_name: member.name,
              include: member.name,
              line,
              snippet,
            }
          : {
              devclass: target.devclass,
              object_type: member.object_type,
              object_name: member.name,
              function_group_name: member.group,
              line,
              snippet,
            };
      const hitOf = (
        unit: SourceUnit,
        line: number,
        snippet: string,
      ): SearchHit =>
        unit.member === undefined
          ? {
              devclass: target.devclass,
              object_type: HIT_TYPE_OF[target.code],
              object_name: target.object_name,
              include: unit.include,
              line,
              snippet,
            }
          : memberHit(unit.member, line, snippet);

      // A source that cannot be read is skipped by the reader and its other
      // sources are read on; any other outcome of a failed read leaves the
      // reader as decided (`failedRead`).
      for await (const unit of readSourceUnits(
        deps.sourceReader,
        target,
        version,
        refusals.strategy,
        (skipped) => {
          // Each object that failed on a source is named: an include two
          // named programs share is named for both.
          const why = refusals.whyOf(skipped.uri);
          unread.set(
            `${skipped.object_type} ${skipped.object_name} ${skipped.uri}`,
            why === undefined ? skipped : { ...skipped, why },
          );
        },
        () => sourceless.add(index),
      )) {
        // A program include an earlier target answers: nothing here — no
        // hit, no count, no room of `max_hits` (the read was the call's one).
        const programInclude = programIncludeOf(target, unit);
        let firstOccurrence = true;
        if (programInclude !== undefined) {
          const owner = includeOwners.get(programInclude);
          if (owner !== undefined && owner < index) continue;
          // If an earlier target takes ownership, this same source's hits
          // have already counted toward the shared limit.
          firstOccurrence = owner === undefined;
          includeOwners.set(programInclude, index);
        }
        const object = objectOf(unit, programInclude);
        object.sources++;
        sourcesRead.add(unit.source);
        const terms = {
          query: input.query,
          query2: input.query2,
          exclude: input.exclude,
          exclude_comments: input.exclude_comments,
          abap_statements: ABAP_SOURCE_TYPES.has(target.object_type),
        };
        // A given limit caps the hits answered, never the reads. Past it a
        // source is only probed for a hit, which marks the cap.
        if (maxHits !== undefined && object.total >= maxHits) {
          if (object.capped) continue;
          const probe = deps.lineMatch.match(unit.lines, {
            ...terms,
            max_hits: 1,
          });
          if (probe.hits.length > 0) object.capped = true;
          continue;
        }
        const scan = deps.lineMatch.match(unit.lines, {
          ...terms,
          max_hits: maxHits === undefined ? undefined : maxHits - object.total,
        });
        for (const h of scan.hits) {
          object.hits.push(hitOf(unit, h.line, h.snippet));
        }
        object.total += scan.hits.length;
        if (firstOccurrence) matched += scan.hits.length;
        if (scan.capped) object.capped = true;
        if (maxTotal !== undefined && matched >= maxTotal) onMaxHits?.();
      }

      answers[index] = [...objects.values()];
    },
    () => maxTotal !== undefined && matched >= maxTotal,
  );

  const hits: SearchHit[] = [];
  let omittedHits = false;
  let objectsRead = 0;
  let objectsWithHits = 0;
  let truncatedByObjectCap = false;
  for (const [index, answer] of answers.entries()) {
    for (const object of answer ?? []) {
      // A program include answered by the first occurrence in walk order only.
      if (
        object.programInclude !== undefined &&
        includeOwners.get(object.programInclude) !== index
      ) {
        continue;
      }
      if (object.sources > 0) objectsRead++;
      if (object.hits.length > 0) objectsWithHits++;
      const selected =
        maxTotal === undefined
          ? object.hits
          : object.hits.slice(0, maxTotal - hits.length);
      if (selected.length < object.hits.length) {
        omittedHits = true;
      } else if (object.capped) {
        // The object's full allowance fit in the answer before sorting.
        truncatedByObjectCap = true;
      }
      appendAll(hits, selected);
    }
  }

  const stoppedWithMore =
    maxTotal !== undefined && (omittedHits || targetsStarted < targets.length);
  hits.sort((a, b) => {
    if (a.devclass !== b.devclass) return a.devclass < b.devclass ? -1 : 1;
    if (a.object_name !== b.object_name)
      return a.object_name < b.object_name ? -1 : 1;
    const x = includeOf(a);
    const y = includeOf(b);
    if (x !== y) return x < y ? -1 : 1;
    return a.line - b.line;
  });

  const notSearched: NotSearched[] = [
    ...packagesNotSearched(
      input.packages ?? [],
      resolution,
      enumerated.empty ?? new Map<string, EmptyPackage>(),
      refusals,
    ),
    ...targets.flatMap((target, index) =>
      sourceless.has(index)
        ? [
            {
              what: `${target.object_type} ${target.object_name}`,
              why: 'SAP lists no function module and no include of it; a group that does not exist is answered the same',
            },
          ]
        : [],
    ),
  ];

  // What makes the answer partial comes first: the sources not read, the
  // targets not searched, then the counters and the hits.
  const result: OrchestratorResult = {
    ...(sourcesRead.size === 0 ? { nothing_searched: NOTHING_SEARCHED } : {}),
    ...(notSearched.length > 0 ? { not_searched: notSearched } : {}),
    ...(unread.size > 0 ? { unread: [...unread.values()] } : {}),
    ...(enumerated.incomplete !== undefined
      ? { incomplete: enumerated.incomplete }
      : {}),
    ...(enumerated.notLoaded !== undefined
      ? { not_loaded: enumerated.notLoaded }
      : {}),
    truncated: {
      by_object_cap: truncatedByObjectCap,
      ...(maxTotal === undefined ? {} : { by_max_hits: stoppedWithMore }),
      ...(unread.size > 0 ? { by_unread: true as const } : {}),
    },
    scanned: {
      objects: objectsRead,
      sources: sourcesRead.size,
      objects_with_hits: objectsWithHits,
    },
    results: answeredAs(input.answer ?? 'snippets', hits),
  };
  return result;
}

/**
 * Whether `read`'s answered source holds `query`, in either case: what the
 * shipped line match needs before a line can be a hit.
 */
function holdsQuery(
  answers: AnsweredReads,
  read: Read,
  query: string,
): boolean {
  if (read.reader === 'functionGroupStructure') return false;
  const answer = answers.sources.get(sourceReadKey(read));
  if (answer === undefined || !answer.ok || !answer.value.ok) return false;
  const text = answer.value.value;
  return (
    text.toUpperCase().includes(query.toUpperCase()) ||
    text.toLowerCase().includes(query.toLowerCase())
  );
}

/** The strategies a `SearchSource` call runs with: the line match and the SAP-answer one. */
export interface SearchSourceStrategies {
  lineMatch: LineMatchStrategy;
  sapAnswers: SapAnswerStrategy;
}

/**
 * The batched version of `SearchSource` (spec §11): its independent reads in
 * ADT batch envelopes — (1) the quickSearch of every package mask, one
 * envelope per round of the masks not resolved yet; (2) the package walk's levels (`walkPackages`: per level the root
 * node structures, then their type nodes), one envelope each; (3) the source
 * reads of every target — in one chunk; with `max_hits` in chunks of the
 * consumer's bound (`partsPerEnvelope`), else in chunks that double from its
 * requests in flight, so the scan stops as soon as it is reached —,
 * each chunk's rounds
 * (the objects' own sources and function group structures, then the function
 * groups' includes and function modules) in envelopes of at most the bound,
 * else one (`runPhaseOutcome`), each source once. The answer is assembled by
 * `runSearchSource` over the phases' answers, so the hits, the counters and
 * the limits are the sequential version's.
 */
async function runSearchSourceInPhases(
  ctx: HandlerContext,
  input: OrchestratorInput,
  strategies: SearchSourceStrategies,
): Promise<OrchestratorResult> {
  checkInput(input);
  const { lineMatch } = strategies;
  // One for the call: a failure is decided, and noted, once in all phases.
  const refusals = notingRefusals(strategies.sapAnswers);
  const sapAnswers = refusals.strategy;
  const version = input.version ?? DEFAULTS.version;
  // (1) The quickSearch of every package mask, a phase per round: each run
  // of the resolver names the next round of every mask not resolved yet; the
  // phases repeat until a run asks nothing — every mask resolved or refused.
  // Objects asked walk no package: no phase before the reads.
  const searches = new Map<string, PhaseResult<string[]>>();
  let resolution: ResolvedPackages = { packages: [] };
  const masks = input.packages ?? [];
  while (masks.length > 0) {
    const askedSearches: SearchObjectsArgs[] = [];
    resolution = await resolvePackagePatterns(
      {
        searchObjects: answeredSearch(searches, askedSearches),
        sapAnswers,
      },
      masks,
    );
    if (askedSearches.length === 0) break;
    const answered = await searchPackagesInPhase(ctx, askedSearches);
    for (const [key, answer] of answered) searches.set(key, answer);
  }
  const resolved = resolution.packages;

  // (2) The package walk's levels.
  const names = resolved.map((name) => name.toUpperCase());
  // Each level in one envelope; a failed envelope is decided here, once,
  // before any part reaches the walk.
  const levels: LevelReader<NodeRequest, NodeAnswer> = async (requests) => {
    // A level of one node structure is a single request.
    const { results, envelope } = await runPhaseOrAlone(
      ctx,
      requests,
      (request, connection) =>
        readNode(
          nodeStructureOn(
            ctx,
            createAdtClient(connection, ctx.logger).getUtils(ourUtils),
          ),
          request,
        ),
    );
    if (envelope.failed) envelopeFailure(envelope.error);
    return results;
  };
  const walked: PhaseResult<WalkedItem[]>[] =
    names.length === 0
      ? []
      : await walkPackages(levels, names, {
          includeSubpackages:
            input.include_subpackages ?? DEFAULTS.include_subpackages,
          walked: new Set(),
          readsNode: scannedNodes(input.object_types ?? DEFAULTS.object_types),
          missingLevel: 'refused',
          branchRule: {
            onFailure: (failure, place) =>
              failedRead(sapAnswers, failure, place),
          },
        });
  const fetchPackageContents: PackageContentsFetcher = async (packageName) => {
    const answer = walked[names.indexOf(packageName.toUpperCase())];
    if (answer === undefined) return [];
    if (!answer.ok) throw answer.error;
    return assembleList(packageName, answer.value);
  };
  const enumerated = await targetsOf(input, resolved, fetchPackageContents);
  // Every target: the final scan below (`runSearchSource`) reads the same
  // ones, so the reads sent here are the reads it answers from.
  const targets = enumerated.targets;

  // (3) The source reads of the targets, round by round: each round's reads
  // not answered yet — every source once, whichever objects name it. Without
  // `max_hits` every target is read together, each round's reads one phase
  // (`readSourcesInPhase`: one envelope, or the consumer's bound of reads per
  // envelope). With `max_hits` a round reads as many targets as the consumer's
  // bound on an envelope; none given, the rounds grow: the first reads as many
  // as its requests in flight (absent, and over RFC, one), each next one twice
  // the last, as a mask's search doubles its `maxResults`. A limit reached
  // early then reads little, and one never reached costs few envelopes.
  // The hits are counted after each envelope, one count
  // for all: once they reach `max_hits` no new target is read, only what the
  // targets before the last hit still miss, since those hits come first.
  // Either way an envelope that answered what ends the call (a credential
  // refusal) is the last one sent. No size is the server's own.
  const limited = input.max_hits !== undefined;
  const grows = limited && ctx.partsPerEnvelope === undefined;
  let round = limited
    ? (ctx.partsPerEnvelope ?? input.concurrency ?? 1)
    : targets.length;
  const sources = noAnsweredReads();
  // The scan over the answers read so far: `runSearchSource` over the
  // phases' answers, the sequential version's own.
  const scanAnswered = (
    asked: OrchestratorInput,
    unread: Read[] = [],
    onMaxHits?: () => void,
  ) =>
    runSearchSource(
      {
        lineMatch,
        sapAnswers,
        refusals,
        fetchPackageContents,
        sourceReader: answeredReaderDeps(sources, unread),
        resolvePackages: async () => resolution,
      },
      { ...asked, concurrency: 1 },
      onMaxHits,
    );
  // Once the answers hold `max_hits` hits, the reads that can still change
  // the answer: those not answered before the hit that reached the limit, in
  // walk order. An object's cap is known only from all its sources, so with
  // `max_hits_per_object` the rest of that hit's target belongs to them.
  // `undefined` while the limit is not reached.
  let missing: Read[] | undefined;
  // Counts the hits again after `answered`. A line match whose hits hold the
  // query (`hitsHoldQuery`, the shipped one) finds none in a step whose
  // sources hold no query text, so that step does not reach the limit; any
  // other line match is always asked.
  const countHits = async (answered: readonly Read[]): Promise<void> => {
    if (input.max_hits === undefined) return;
    if (
      missing === undefined &&
      lineMatch.hitsHoldQuery === true &&
      !answered.some((read) => holdsQuery(sources, read, input.query))
    ) {
      return;
    }
    const unread: Read[] = [];
    let before: number | undefined;
    await scanAnswered({ ...input, answer: 'snippets' }, unread, () => {
      before ??= unread.length;
    });
    if (before === undefined) return;
    missing =
      input.max_hits_per_object === undefined
        ? unread.slice(0, before)
        : unread;
  };
  /** The reads of `chunk` not answered yet. */
  const unansweredOf = async (
    chunk: readonly EnumeratedObject[],
  ): Promise<Read[]> => {
    const asked: Read[] = [];
    const naming = answeredReaderDeps(sources, asked);
    for (const target of chunk) {
      for await (const _unit of readSourceUnits(
        naming,
        target,
        version,
        sapAnswers,
      )) {
        // Only the reads it names are wanted here; the scan below answers
        // the units.
      }
    }
    return asked;
  };
  let ended = false;
  let at = 0;
  reading: while (at < targets.length) {
    const chunk = targets.slice(at, at + round);
    at += round;
    if (grows) round *= 2;
    for (;;) {
      const asked: Read[] = missing ?? (await unansweredOf(chunk));
      const unique = [
        ...new Map(asked.map((read) => [sourceReadKey(read), read])).values(),
      ];
      if (unique.length === 0) {
        if (missing !== undefined) break reading;
        break;
      }
      // A round of one target reads as single requests — but for the
      // rounds of `max_hits`, whose reads stay in envelopes; a round of one
      // read always does.
      // With `max_hits`, each envelope's answers are counted as it answers
      // (`readSourcesInPhase`'s hook): a credential refusal or `max_hits`
      // reached, and no later envelope of the round is sent.
      let stopped = false;
      const stops = async (answered: readonly Read[]): Promise<boolean> => {
        if (!answeredAnEnd(sources, answered)) await countHits(answered);
        stopped = answeredAnEnd(sources, answered) || missing !== undefined;
        return stopped;
      };
      await readSourcesInPhase(
        ctx,
        unique,
        sources,
        (chunk.length < 2 && !limited) || unique.length < 2,
        limited ? stops : undefined,
      );
      ended = answeredAnEnd(sources, unique);
      if (ended) break reading;
      if (!stopped) await countHits(unique);
    }
  }
  // What ends the call ends it whatever the hits: the scan without the limit
  // meets it and throws it as decided.
  if (ended) await scanAnswered({ ...input, max_hits: undefined });

  // The scan, over the phases' answers: the sequential version's own. With
  // `max_hits`, `scanned.sources` counts the sources read — those of the
  // chunk the scan stopped in included, read but not scanned.
  const unread: Read[] = [];
  const scanned = await scanAnswered(input, unread);
  if (input.max_hits === undefined) return scanned;
  const read = [...sources.sources.values()].filter(
    (answer) => answer.ok && answer.value.ok,
  ).length;
  return {
    ...scanned,
    scanned: { ...scanned.scanned, sources: read },
    truncated: {
      ...scanned.truncated,
      by_max_hits: scanned.truncated.by_max_hits === true || unread.length > 0,
    },
  };
}

/**
 * `SearchSource` on the call's connection: the batched version
 * (`runSearchSourceInPhases`), or — where the destination has no
 * communication batch — single requests with the caller's concurrency,
 * each source read once per call (`readingOnce`).
 */
export function runSearchSourceWithContext(
  ctx: HandlerContext,
  input: OrchestratorInput,
  strategies: SearchSourceStrategies,
): Promise<OrchestratorResult> {
  const { lineMatch } = strategies;
  return withSequentialFallback(
    ctx,
    () => runSearchSourceInPhases(ctx, input, strategies),
    () => {
      const refusals = notingRefusals(strategies.sapAnswers);
      const sapAnswers = refusals.strategy;
      const searchObjects = createPackagePatternResolver(ctx);
      const resolverDeps: PackageResolverDeps = { searchObjects, sapAnswers };
      return runSearchSource(
        {
          lineMatch,
          sapAnswers,
          refusals,
          fetchPackageContents: createPackageContentsFetcher(ctx, sapAnswers),
          sourceReader: readingOnce(createSourceReaderDeps(ctx)),
          resolvePackages: (entries) =>
            resolvePackagePatterns(resolverDeps, entries),
        },
        input,
      );
    },
  );
}
