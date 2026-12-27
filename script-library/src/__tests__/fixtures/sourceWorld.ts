/**
 * Objects given by their sources alone, played as SAP answers them to the
 * corpus script: the outline with the units the analyzer cuts from each
 * source (an event goes on through the includes it names until a block or
 * another event ends it), and the source reads. It tells, over what the
 * corpus stored, how many units hold each line of each source.
 *
 * The cut is made line by line, one statement's first word a line: enough for
 * the code the suites write, no parser of ABAP.
 */
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../../script-runs/src/runner/wire';
import {
  FixtureServer,
  ownSourceRead,
  sapRefusal,
  sourceAnswer,
} from './analysisCorpus';
import { legacyRead } from './legacyRead';
import { placedLines } from './storedCode';

export interface WorldSource {
  /** An include's name; `definitions`, `implementations`, `macros` or `testclasses` of a class; absent, the object's own source. */
  readonly name?: string;
  readonly text: string;
  /** Not in the outline: only the code names it. */
  readonly unlisted?: boolean;
  /** SAP refuses it with this status. */
  readonly refused?: number;
  /** A function module's source: its include's code, read as the module. */
  readonly module?: boolean;
  /** A function module's name where it is not its include's: the module is read and addressed by it, the include by `name`. */
  readonly moduleName?: string;
}

/** A source code plug-in in a source of an object. */
export interface WorldPlugin {
  readonly name: string;
  /** The include whose list names it; absent, the object's own source. */
  readonly include?: string;
  readonly line: number;
  readonly option: string;
  readonly mode: 'static' | 'dynamic';
  readonly replacing: boolean;
  readonly text: string;
  /** The list carries no source: it is read by the name of the plug-in. */
  readonly unlistedSource?: boolean;
  /** Its place has a mode and no position. */
  readonly placeless?: boolean;
  /** No read answers its source. */
  readonly lost?: boolean;
}

export interface WorldObject {
  readonly type: 'PROG/P' | 'FUGR/F' | 'CLAS/OC' | 'INTF/OI';
  readonly name: string;
  readonly sources: readonly WorldSource[];
  readonly database?: string;
  readonly plugins?: readonly WorldPlugin[];
  /** The analyzer refuses the code of every method of the class, as of one with a database procedure. */
  readonly methodsRefused?: boolean;
}

interface Cut {
  readonly type: string;
  readonly name: string;
  readonly scope: readonly string[];
  readonly segments: readonly JsonObject[];
}

const LOCAL = new Set([
  'definitions',
  'implementations',
  'macros',
  'testclasses',
]);
const EVENTS = new Set([
  'LOAD-OF-PROGRAM',
  'INITIALIZATION',
  'START-OF-SELECTION',
  'END-OF-SELECTION',
  'TOP-OF-PAGE',
  'END-OF-PAGE',
]);
const BLOCKS: { readonly [word: string]: string } = {
  METHOD: 'ENDMETHOD',
  FORM: 'ENDFORM',
  MODULE: 'ENDMODULE',
};

/** The lines of a source: what follows its last line break is none. */
export function linesOf(text: string): string[] {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

/** The words of a line in capitals, its full stop, colon and commas away; none for a comment. */
function wordsOf(line: string): string[] {
  if (line.startsWith('*')) return [];
  const [code = ''] = line.split('"');
  return code
    .toUpperCase()
    .split('.')
    .join(' ')
    .split(':')
    .join(' ')
    .split(',')
    .join(' ')
    .split(' ')
    .filter((word) => word !== '');
}

const isEvent = (
  [first = '', second = '']: readonly string[],
  length: number,
) =>
  (EVENTS.has(first) && length === 1) ||
  (first === 'AT' &&
    ['SELECTION-SCREEN', 'LINE-SELECTION', 'USER-COMMAND'].includes(second)) ||
  (first === 'GET' && length === 2);

const addressOf = (object: WorldObject, source: WorldSource): string => {
  const own = encodeURIComponent(object.name.toLowerCase()).toLowerCase();
  const name = source.name;
  if (object.type === 'INTF/OI') {
    return `/sap/bc/adt/oo/interfaces/${own}/source/main`;
  }
  if (object.type === 'CLAS/OC' && (name === undefined || LOCAL.has(name))) {
    const base = `/sap/bc/adt/oo/classes/${own}`;
    return name === undefined
      ? `${base}/source/main`
      : `${base}/includes/${name}`;
  }
  if (name === undefined) {
    return object.type === 'PROG/P'
      ? `/sap/bc/adt/programs/programs/${own}/source/main`
      : `/sap/bc/adt/functions/groups/${own}/source/main`;
  }
  const include = encodeURIComponent(name.toLowerCase()).toLowerCase();
  const module = encodeURIComponent(
    (source.moduleName ?? name).toLowerCase(),
  ).toLowerCase();
  return source.module === true
    ? `/sap/bc/adt/functions/groups/${own}/fmodules/${module}/source/main`
    : `/sap/bc/adt/programs/includes/${include}/source/main`;
};

/** The units of an object's sources. */
function cutsOf(object: WorldObject): Cut[] {
  const cuts: Cut[] = [];
  const main = object.type.slice(0, 4);
  const inClass = main === 'CLAS';
  const readable = object.sources.filter((each) => each.refused === undefined);
  const segment = (source: WorldSource, first: number, last: number) => ({
    kind: 'source',
    include: addressOf(object, source),
    first_line: first,
    last_line: last,
    text: linesOf(source.text)
      .slice(first - 1, last)
      .join('\n'),
  });
  /** Walks an event from `start` (1-based) of `source`: whether a statement there ended it. */
  const walk = (
    source: WorldSource,
    start: number,
    segments: JsonObject[],
    opened: boolean,
  ): boolean => {
    const lines = linesOf(source.text);
    let from = start;
    for (let at = start; at <= lines.length; at += 1) {
      const words = wordsOf(lines[at - 1] ?? '');
      const [first = '', name = ''] = words;
      if (opened && at === start) continue;
      if (
        first in BLOCKS ||
        first === 'CLASS' ||
        isEvent(words, words.length)
      ) {
        if (at > from) segments.push(segment(source, from, at - 1));
        return true;
      }
      if (first !== 'INCLUDE' || ['TYPE', 'STRUCTURE'].includes(name)) continue;
      segments.push(segment(source, from, at));
      from = at + 1;
      const included = object.sources.find((each) => each.name === name);
      if (included === undefined || included.refused !== undefined) {
        segments.push({
          kind: 'gap',
          include: addressOf(object, source),
          line: at,
          name,
          reason: 'sap',
          error: {
            code: 'ExceptionResourceNotFound',
            message: 'the include could not be read',
          },
        });
      } else if (walk(included, 1, segments, false)) return true;
    }
    if (from <= lines.length)
      segments.push(segment(source, from, lines.length));
    return false;
  };
  for (const source of readable) {
    // A function module's unit is its source, whole.
    if (source.module === true) {
      cuts.push({
        type: `${main}/FF`,
        name: source.moduleName ?? source.name ?? '',
        scope: [],
        segments: [segment(source, 1, linesOf(source.text).length)],
      });
      continue;
    }
    let owner: string | undefined;
    let open:
      | { readonly first: number; readonly words: readonly string[] }
      | undefined;
    linesOf(source.text).forEach((line, index) => {
      const at = index + 1;
      const words = wordsOf(line);
      const [first = '', second = '', third = ''] = words;
      if (open !== undefined) {
        const [kind = '', name = ''] = open.words;
        if (first !== BLOCKS[kind]) return;
        const local = owner !== undefined && owner !== object.name;
        const type = {
          METHOD: inClass ? (local ? 'OLD' : 'OM') : 'PLM',
          FORM: 'PU',
          MODULE: 'PM',
        }[kind];
        cuts.push({
          type: `${main}/${type}`,
          name,
          scope: kind === 'METHOD' && owner !== undefined ? [owner] : [],
          segments: [segment(source, open.first, at)],
        });
        open = undefined;
        return;
      }
      if (first === 'CLASS') {
        owner = third === 'IMPLEMENTATION' ? second : undefined;
      } else if (first in BLOCKS) open = { first: at, words };
      else if (isEvent(words, words.length)) {
        const segments: JsonObject[] = [];
        walk(source, at, segments, true);
        cuts.push({
          type: `${main}/PE`,
          name: words.join(' '),
          scope: [],
          segments,
        });
      }
    });
  }
  return cuts;
}

/**
 * The outline with the units' sources beside it; with `carries`, each source
 * a unit of one piece was read from, whole (`include_texts`), as the server
 * answers it.
 */
function outlineOf(object: WorldObject, carries = false): McpResult {
  const cuts = cutsOf(object);
  const isRefused = (cut: Cut) =>
    object.methodsRefused === true && cut.type === 'CLAS/OM';
  const includes = object.sources.flatMap((source): JsonObject[] =>
    source.name === undefined ||
    LOCAL.has(source.name) ||
    source.unlisted === true ||
    source.module === true
      ? []
      : [
          {
            type: `${object.type.slice(0, 4)}/I`,
            name: source.name,
            scope: [],
            include: addressOf(object, source),
            readable: false,
          },
        ],
  );
  const methods = object.sources.flatMap((source): JsonObject[] =>
    object.type !== 'CLAS/OC' && object.type !== 'INTF/OI'
      ? []
      : linesOf(source.text).flatMap((line, at) =>
          ['METHODS', 'CLASS-METHODS'].includes(wordsOf(line)[0] ?? '')
            ? [
                {
                  include: addressOf(object, source),
                  first_line: at + 1,
                  text: line,
                },
              ]
            : [],
        ),
  );
  const data = {
    version: 'active',
    elements: [
      ...includes,
      ...cuts.map((cut) => ({
        type: cut.type,
        name: cut.name,
        scope: [...cut.scope],
        include: cut.segments[0]?.include ?? null,
        readable: true,
      })),
    ],
    interfaces: methods,
    errors: [],
    parts: cuts.flatMap((cut, at): JsonObject[] => {
      if (isRefused(cut)) return [];
      const target_index = includes.length + at;
      const [only] = cut.segments;
      const part: JsonObject =
        cut.segments.length === 1 && only !== undefined
          ? { ...only, kind: 'part', target_index }
          : {
              kind: 'expanded',
              target_index,
              complete: cut.segments.every((each) => each.kind === 'source'),
              segments: [...cut.segments],
            };
      return [part];
    }),
    ...(carries ? { include_texts: carriedTexts(object, cuts) } : {}),
    part_errors: cuts.flatMap((cut, at): JsonObject[] =>
      isRefused(cut)
        ? [
            {
              target_index: includes.length + at,
              code: 'bad_nesting',
              message: 'METHOD is not permitted where it stands',
            },
          ]
        : [],
    ),
  } satisfies JsonObject;
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    structuredContent: { answer: { kind: 'answer', data } },
  };
}

const argument = (args: JsonValue, key: string): string | undefined => {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    return undefined;
  }
  const value = args[key];
  return typeof value === 'string' ? value : undefined;
};

/** The hosts whose list of enhancements SAP refuses. */
const REFUSED_HOSTS = new Set(['ZREFUSED']);

/** The server over `world`; `asked` counts the reads of each source and outline. */
/** The place `plugin` hooks `host` at, as ADT names it. */
const anchorIn = (host: string, plugin: WorldPlugin): JsonObject => ({
  id: '1',
  full_name: plugin.option,
  mode: plugin.mode,
  replacing: plugin.replacing,
  ...(plugin.placeless === true
    ? {}
    : {
        position_uri: `/sap/bc/adt/programs/includes/${encodeURIComponent(host.toLowerCase())}/source/main#start=${plugin.line},0`,
      }),
});

/** Each source a unit of one piece of `cuts` was read from, once, whole. */
function carriedTexts(object: WorldObject, cuts: readonly Cut[]): JsonObject[] {
  const texts = new Map<string, string>();
  for (const cut of cuts) {
    const [only] = cut.segments;
    const include = only?.include;
    if (cut.segments.length !== 1 || only?.kind !== 'source') continue;
    if (typeof include !== 'string') continue;
    const source = object.sources.find(
      (each) => addressOf(object, each) === include,
    );
    if (source !== undefined) texts.set(include, source.text);
  }
  return [...texts].map(([include, text]) => ({ include, text }));
}

export class WorldServer extends FixtureServer {
  readonly asked = new Map<string, number>();
  /** The units outline carries the sources its units were read from (`include_texts`). */
  carries = false;

  constructor(private readonly world: readonly WorldObject[]) {
    super();
  }

  private count(read: string): void {
    this.asked.set(read, (this.asked.get(read) ?? 0) + 1);
  }

  /** SAP refuses the lists of enhancements, all of them. */
  listsRefused = false;
  /** The host whose list names no place of its plug-ins. */
  placesRefused = '';

  /** The plug-ins in the list of `host`, an object or an include, once; undefined where SAP has no such host. */
  private pluginsIn(host: string): WorldPlugin[] | undefined {
    const object = this.world.find((each) => each.name === host);
    if (object !== undefined) {
      return (object.plugins ?? []).filter(
        (each) => each.include === undefined,
      );
    }
    const owner = this.world.find((each) =>
      each.sources.some((source) => source.name === host),
    );
    return owner === undefined
      ? undefined
      : (owner.plugins ?? []).filter((each) => each.include === host);
  }

  /** The enhancement reads: of a list of hosts with their source, of one with their places, of a plug-in by its name. */
  private enhancements(name: string, args: JsonValue): McpResult | undefined {
    const answered = (data: JsonValue): McpResult => ({
      content: [{ type: 'text', text: JSON.stringify(data) }],
    });
    const plugin = argument(args, 'enhancement_name');
    if (plugin !== undefined) {
      this.count(`plug-in ${plugin}`);
      const found = this.world
        .flatMap((object) => object.plugins ?? [])
        .find((each) => each.name === plugin && each.lost !== true);
      return found === undefined
        ? sapRefusal(404, 'no source to read')
        : answered({ enhancement_name: plugin, source_code: found.text });
    }
    if (
      name !== 'GetEnhancements' &&
      argument(args, 'part') !== 'enhancements'
    ) {
      return undefined;
    }
    const objects =
      args === null || typeof args !== 'object' || Array.isArray(args)
        ? undefined
        : args.objects;
    if (this.listsRefused) return sapRefusal(500, 'no list today');
    if (!Array.isArray(objects)) return undefined;
    return answered(
      objects.map((each) => {
        const host = argument(each, 'object_name') ?? '';
        const object_type = argument(each, 'object_type') ?? '';
        this.count(`enhancements ${host}`);
        const plugins = this.pluginsIn(host);
        return plugins === undefined || REFUSED_HOSTS.has(host)
          ? { object_name: host, object_type, error: 'it could not be read' }
          : {
              object_name: host,
              object_type,
              enhancements: plugins.map((own) => ({
                name: own.name,
                type: 'ENHO/XHH',
                ...(host !== this.placesRefused
                  ? { anchors: [anchorIn(host, own)] }
                  : {}),
                ...(own.unlistedSource === true || own.lost === true
                  ? {}
                  : { sourceCode: own.text }),
              })),
            };
      }),
    );
  }

  override async answer(
    calledName: string,
    calledArgs: JsonValue,
  ): Promise<McpResult> {
    // A HandlerRead call, as the retired read it replaces: the world below
    // knows those calls.
    const { name, args } = legacyRead(calledName, calledArgs);
    // What a BAdI implementation names is the fixture's, not a plug-in's.
    if (argument(args, 'enhancement_name') === 'ZENH_BADI') {
      return super.answer(name, args);
    }
    const enhancements = this.enhancements(name, args);
    if (enhancements !== undefined) return enhancements;
    const named = (wanted: string | undefined) =>
      this.world.find((each) => each.name === wanted);
    if (argument(args, 'view') === 'parts') {
      const object = named(argument(args, 'object_name'));
      if (object === undefined) return sapRefusal(404, 'no such object');
      this.count(`outline ${object.name}`);
      return outlineOf(object, this.carries);
    }
    if (argument(args, 'part') === 'metadata') {
      const object = named(argument(args, 'program_name'));
      const database = object?.database;
      const metadata =
        database === undefined
          ? '<program/>'
          : `<program><logicalDatabase><ref name="${database}"/></logicalDatabase></program>`;
      return {
        content: [{ type: 'text', text: JSON.stringify({ metadata }) }],
      };
    }
    const own = ownSourceRead(name, args);
    const include =
      name === 'GetInclude' ||
      (name === 'HandlerGet' && argument(args, 'object_type') === 'INCLUDE')
        ? argument(args, 'include_name')
        : undefined;
    if (own === undefined && include === undefined) {
      return super.answer(name, args);
    }
    this.count(
      include === undefined
        ? `source ${own?.object} ${own?.local ?? ''}`.trim()
        : `include ${include}`,
    );
    const source =
      include === undefined
        ? named(own?.object)?.sources.find((each) => each.name === own?.local)
        : this.world
            .flatMap((object) => object.sources)
            .find((each) => each.name === include);
    if (source === undefined)
      return sapRefusal(404, 'Resource does not exist.');
    if (source.refused !== undefined) {
      return sapRefusal(source.refused, 'it could not be read');
    }
    return sourceAnswer(name, source.text);
  }
}

export interface LineFault {
  readonly object: string;
  readonly source: string;
  readonly line: number;
  /** How many units hold the line; 1 where its text is not the source's. */
  readonly held: number;
}

/** What a source's lines are read by: the object's own name, a group's main program, an include's name, a class's local part. */
function codeNameOf(object: WorldObject, source: WorldSource): string {
  if (source.name === undefined) {
    if (object.type !== 'FUGR/F') return object.name;
    const cut = object.name.lastIndexOf('/') + 1;
    return `${object.name.slice(0, cut)}SAPL${object.name.slice(cut)}`;
  }
  return object.type === 'CLAS/OC'
    ? `${object.name} (${source.name})`
    : source.name;
}

/** The lines of the sources of `object` that are not in exactly one of `units` with their own text. */
export function faultsOf(
  object: WorldObject,
  units: readonly JsonObject[],
  textOf: (unit: JsonObject) => string,
): LineFault[] {
  const faults: LineFault[] = [];
  const texts = units.map((unit) => {
    const placed = placedLines(textOf(unit));
    return {
      segments: unit.segments as readonly JsonObject[],
      placed,
      lines: placed.map((line) => line.text),
    };
  });
  for (const source of object.sources) {
    if (source.refused !== undefined) continue;
    const address = addressOf(object, source);
    const name = codeNameOf(object, source);
    linesOf(source.text).forEach((line, index) => {
      const at = index + 1;
      const held = texts.flatMap(({ segments, lines }) =>
        segments
          .filter(
            (each) =>
              (each.include === address || each.include === source.name) &&
              Number(each.first_line) <= at &&
              at <= Number(each.last_line),
          )
          .map(
            (each) =>
              lines[Number(each.unit_line) - 1 + at - Number(each.first_line)],
          ),
      );
      // The resource itself says the same: the include's name and the number.
      const said = texts.flatMap(({ placed }) =>
        placed.filter((each) => each.include === name && each.line === at),
      );
      if (
        held.length === 1 &&
        held[0] === line &&
        said.length === 1 &&
        said[0]?.text === line
      ) {
        return;
      }
      faults.push({
        object: `${object.type.slice(0, 4)} ${object.name}`,
        source: source.name ?? object.name,
        line: at,
        held: held.length,
      });
    });
  }
  return faults;
}
