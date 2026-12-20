/**
 * The reads of one tool call, each sent once: the sources and the navigation
 * answers of the analyzer's calls in it. `GetObjectOutline`'s parts view runs
 * several analyzer calls on one object — the interfaces, then the units'
 * sources — and each analyzer call keeps only its own reads; over these
 * members a later one takes the first answer, whatever SAP answered.
 *
 * The answers are held for that one call and by it alone: a later tool call
 * reads the system again.
 */

import type {
  AnalyzerMembers,
  IncludeReaders,
} from '@mcp-abap-adt/adt-code-analyzer';
import type {
  AdtObjectIdentity,
  AdtReadVersion,
  IAdtAnalyseOptions,
  IAdtNavigationTargetOptions,
  IAdtNavigationTargetReadable,
  IAdtReadable,
  IAdtResponse,
} from '@mcp-abap-adt/interfaces-adt';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import { keyOf, type ReadOptions } from './readBuffer';

/** What one tool call has read, by request. */
export interface HeldReads {
  readonly sources: Map<string, IAdtResponse<IAdtWireResponse>>;
  readonly targets: Map<string, IAdtResponse<string>>;
}

export function heldReads(): HeldReads {
  return { sources: new Map(), targets: new Map() };
}

/** `inner`, its answer taken from `held` where the call read it before. */
function heldReader<TConfig, TRequired extends keyof TConfig & string>(
  reader: keyof IncludeReaders,
  inner: IAdtReadable<TConfig, IAdtWireResponse, TRequired>,
  held: HeldReads,
  names: readonly TRequired[],
): IAdtReadable<TConfig, IAdtWireResponse, TRequired> {
  return {
    async read(
      config: AdtObjectIdentity<TConfig, TRequired>,
      version?: AdtReadVersion,
      options?: ReadOptions,
    ): Promise<IAdtResponse<IAdtWireResponse>> {
      const key = keyOf(
        reader,
        names.map((name) => String(config[name])),
        version,
      );
      const before = held.sources.get(key);
      if (before !== undefined) return before;
      const answer = await inner.read(config, version, options);
      held.sources.set(key, answer);
      return answer;
    },
  };
}

/** `members` with every source and navigation read once into `held`; the outline is the caller's to pass on. */
export function readingOnce(
  members: AnalyzerMembers,
  held: HeldReads,
): AnalyzerMembers {
  const { sources } = members;
  const navigation: IAdtNavigationTargetReadable<string> = {
    async getNavigationTarget(
      uri: string,
      options?: IAdtNavigationTargetOptions & IAdtAnalyseOptions,
    ): Promise<IAdtResponse<string>> {
      const key =
        options?.source === undefined ? uri : `${uri}\n${options.source}`;
      const before = held.targets.get(key);
      if (before !== undefined) return before;
      const answer = await members.navigation.getNavigationTarget(uri, options);
      held.targets.set(key, answer);
      return answer;
    },
  };
  const ofClass = ['className'] as const;
  return {
    outline: members.outline,
    navigation,
    sources: {
      class: heldReader('class', sources.class, held, ofClass),
      localTypes: heldReader('localTypes', sources.localTypes, held, ofClass),
      localDefinitions: heldReader(
        'localDefinitions',
        sources.localDefinitions,
        held,
        ofClass,
      ),
      localMacros: heldReader(
        'localMacros',
        sources.localMacros,
        held,
        ofClass,
      ),
      localTestClass: heldReader(
        'localTestClass',
        sources.localTestClass,
        held,
        ofClass,
      ),
      interface: heldReader('interface', sources.interface, held, [
        'interfaceName',
      ]),
      program: heldReader('program', sources.program, held, ['programName']),
      include: heldReader('include', sources.include, held, ['includeName']),
      functionInclude: heldReader(
        'functionInclude',
        sources.functionInclude,
        held,
        ['functionGroupName', 'includeName'],
      ),
      functionModule: heldReader(
        'functionModule',
        sources.functionModule,
        held,
        ['functionGroupName', 'functionModuleName'],
      ),
      functionGroup: heldReader('functionGroup', sources.functionGroup, held, [
        'functionGroupName',
      ]),
    },
  };
}

/** The read of one include link: the key its answer is held under, and the read. */
export interface IncludeRead {
  /** The reader it goes through: a class's own source stands on the class metadata, every other on its own `ETag`. */
  readonly reader: keyof IncludeReaders;
  readonly key: string;
  read(sources: IncludeReaders): Promise<IAdtResponse<IAdtWireResponse>>;
}

const ADT = '/sap/bc/adt/';

/** A link's name segment as a name; `undefined` when it names nothing. */
function nameIn(segment: string | undefined): string | undefined {
  if (segment === undefined || segment === '') return undefined;
  try {
    return decodeURIComponent(segment).toUpperCase();
  } catch {
    return undefined;
  }
}

/**
 * The read an include link names, by its path's segments — the shapes the
 * analyzer reads; `undefined` for any other, which the analyzer answers.
 */
export function includeReadOf(
  include: string,
  version: AdtReadVersion,
): IncludeRead | undefined {
  if (!include.startsWith(ADT)) return undefined;
  const [area, kind, outer, part, inner, ...rest] = include
    .slice(ADT.length)
    .split('/');
  const name = nameIn(outer);
  if (name === undefined) return undefined;
  const under = `${area}/${kind}`;
  const main = part === 'source' && inner === 'main' && rest.length === 0;
  if (main && under === 'oo/classes')
    return {
      reader: 'class',
      key: keyOf('class', [name], version),
      read: (sources) => sources.class.read({ className: name }, version),
    };
  if (main && under === 'oo/interfaces')
    return {
      reader: 'interface',
      key: keyOf('interface', [name], version),
      read: (sources) =>
        sources.interface.read({ interfaceName: name }, version),
    };
  if (main && under === 'programs/programs')
    return {
      reader: 'program',
      key: keyOf('program', [name], version),
      read: (sources) => sources.program.read({ programName: name }, version),
    };
  if (main && under === 'programs/includes')
    return {
      reader: 'include',
      key: keyOf('include', [name], version),
      read: (sources) => sources.include.read({ includeName: name }, version),
    };
  if (under === 'oo/classes' && part === 'includes' && rest.length === 0) {
    const local = {
      implementations: 'localTypes',
      definitions: 'localDefinitions',
      macros: 'localMacros',
      testclasses: 'localTestClass',
    } as const;
    for (const [segment, reader] of Object.entries(local))
      if (segment === inner)
        return {
          reader,
          key: keyOf(reader, [name], version),
          read: (sources) => sources[reader].read({ className: name }, version),
        };
    return undefined;
  }
  const own = nameIn(inner);
  if (
    own === undefined ||
    under !== 'functions/groups' ||
    rest.length !== 2 ||
    rest[0] !== 'source' ||
    rest[1] !== 'main'
  )
    return undefined;
  if (part === 'includes')
    return {
      reader: 'functionInclude',
      key: keyOf('functionInclude', [name, own], version),
      read: (sources) =>
        sources.functionInclude.read(
          { functionGroupName: name, includeName: own },
          version,
        ),
    };
  if (part === 'fmodules')
    return {
      reader: 'functionModule',
      key: keyOf('functionModule', [name, own], version),
      read: (sources) =>
        sources.functionModule.read(
          { functionGroupName: name, functionModuleName: own },
          version,
        ),
    };
  return undefined;
}
