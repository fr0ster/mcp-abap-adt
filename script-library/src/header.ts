/**
 * The header of a library script (spec §4): the script's typed header —
 * `@script`, `@description`, `@input`, `@output`, read by lib's
 * `parseScriptHeader`, the one source of its interface — and the library's
 * own tags. Plain code, no pattern.
 *
 * ```js
 * /**
 *  * @script corpus
 *  * @description What the script does and returns, and whether it stores
 *  * resources — or that it returns nothing.
 *  * @input {"type": "object", "properties": {…}, "required": […]}
 *  * @output {"type": "object", "description": "…", "properties": {…}}
 *  * @calls <tool> [<action> [<TYPE>]] (one per tool and value it calls:
 *                                       the value of a dispatch field it
 *                                       sends where it sends one — an
 *                                       action, or a type — and, after the
 *                                       action, the type it sends with it;
 *                                       `[tool]` marks one it calls only
 *                                       where served)
 *  * @runs <group>/<name>               (one per library script it runs)
 *  * @stores <kind>                    (one per kind of data it stores in a
 *                                       resource, a kebab-case name, with a
 *                                       .part where it is a part of it: an
 *                                       arg of another script takes it,
 *                                       declared with "dataKind" in @input)
 *  * @rfc <MODULE> [writes]            (one per function module it calls with
 *                                       mcp.rfcCall; `[MODULE]` marks one it
 *                                       calls only where allowed, with
 *                                       another path elsewhere; `writes`,
 *                                       the author's word that the module
 *                                       changes the system)
 *  * @tables <TABLE>[, <TABLE>…]      (the tables it reads with the SQL
 *                                       read tool of its set, which
 *                                       @calls names: upper-case names)
 *  * @purpose <one sentence>          (what it does, for the catalog: at
 *                                       most 160 characters, opening with
 *                                       a verb, ending with a full stop)
 *  * @route <name>, or <name>: <means>, …[; when <words>]
 *                                      (one per way it can take, in its
 *                                       order of preference; <name> the
 *                                       route its answer names in `routes`,
 *                                       alone where it needs only the tools
 *                                       @calls names; a means is
 *                                       `tool <Tool>` served to scripts,
 *                                       `rfc <MODULE>` on the RFC allow
 *                                       list, or `temporary-class`: a
 *                                       temporary class it creates and
 *                                       deletes at the end, `temporary-class
 *                                       writes` where the class changes the
 *                                       system; `when` the
 *                                       case the route alone serves)
 *  * @needs <capability>[, <capability>…]
 *                                      (the discovery collections it cannot
 *                                       do without, as `mcp.capabilities()`
 *                                       names them: `datapreview/freestyle`,
 *                                       `oo/classrun`, …; a route it can take
 *                                       without one reads the map itself)
 *  * @kind onprem|cloud                 (listed on that system kind only)
 *  * @set core|compact
 *  * @group <group>
 *  *\/
 * ```
 */
import {
  type AbapSystemKind,
  type Capability,
  declaredRfcModules,
  isCapability,
  isRfcModuleName,
  parseScriptHeader,
  type ScriptHeader,
} from '@mcp-abap-adt/lib/embeddable';

/**
 * A tool a script calls and, where it sends one, the dispatch value it
 * sends (an action or a type), and the type it sends beside an action.
 */
export interface LibraryCall {
  readonly tool: string;
  readonly value?: string;
  /** The type sent with the action `value` (`@calls HandlerWrite create CLASS`). */
  readonly type?: string;
}

/** What a route needs of the server: a tool, a function module, or the permission to create a temporary class. */
export type RouteMeans =
  | { readonly kind: 'tool'; readonly tool: string }
  | {
      readonly kind: 'rfc';
      readonly module: string;
      /** Declared `@rfc <MODULE> writes`: the module changes the system. */
      readonly writes: boolean;
    }
  | {
      readonly kind: 'temporary-class';
      /**
       * Written `temporary-class writes`: the author's word that the class
       * changes the system (a development object, through the modules it
       * calls), not only reads it.
       */
      readonly writes: boolean;
    };

/** One way a script can take (`@route`): its name, what it needs, the case it alone serves. */
export interface LibraryRoute {
  /** The route its answer names in `routes`; `a+b` names two taken together, each by itself there. */
  readonly name: string;
  /**
   * Every means the route needs, all of them given; empty where it needs
   * nothing but the tools `@calls` names (`@route <name>` alone).
   */
  readonly needs: readonly RouteMeans[];
  /** The case the route alone serves, in words; absent, every case. */
  readonly when?: string;
}

/** What a library script's header declares. */
export interface LibraryHeader {
  /** Its interface: name, description, input and output. */
  readonly script: ScriptHeader;
  /**
   * The tools the script calls, each with the dispatch value it sends
   * (`@calls HandlerGet CLASS`) where it sends one.
   */
  readonly calls: readonly LibraryCall[];
  /**
   * Written `[tool]`: a tool the script calls only where it is served, and
   * does without elsewhere; the catalog does not hide the script for it.
   */
  readonly callsWhenServed: readonly string[];
  /** The library scripts it runs by their URI, each `<group>/<name>`. */
  readonly runs: readonly string[];
  /**
   * The kinds of data it stores in resources (`@stores <kind>`): an arg
   * that takes data of that kind (`"dataKind"` in `@input`) takes what it
   * stores, as it takes the same kind from an earlier run or the user.
   */
  readonly stores: readonly string[];
  /**
   * The function modules it calls with `mcp.rfcCall` and cannot do without
   * (`@rfc <MODULE>`): it is listed only on an RFC destination whose allow
   * list holds every one.
   */
  readonly rfc: readonly string[];
  /**
   * Written `[MODULE]`: a function module it calls only where allowed, and
   * does without elsewhere; the catalog does not hide the script for it.
   */
  readonly rfcWhenAllowed: readonly string[];
  /**
   * Of `rfc` and `rfcWhenAllowed`, those declared `writes`
   * (`@rfc <MODULE> writes`): the author's word that the module changes
   * the system.
   */
  readonly rfcWrites: readonly string[];
  /**
   * The tables it reads with the SQL read tool (`@tables`), upper-case, in
   * the order declared: what a table list of the operator meets.
   */
  readonly tables: readonly string[];
  /** What it does in one sentence (`@purpose`); absent where the header gives none. */
  readonly purpose?: string;
  /**
   * The ways it can take (`@route`), in its order of preference: it takes
   * the first whose means the server gives.
   */
  readonly routes: readonly LibraryRoute[];
  /**
   * The capabilities it cannot do without (`@needs`), in the order
   * declared: words for the reader and the model. Nothing refuses or hides
   * the script by them; where the system's map reads one `not-served`, the
   * script's calls that need it are refused (`capability_not_served`).
   */
  readonly needs: readonly Capability[];
  /** The one system kind the script is listed on; absent, any. */
  readonly kind?: AbapSystemKind;
  readonly set: 'core' | 'compact';
  readonly group: string;
}

/** `@calls`' text: a tool and, each after one space, at most an action and a type. */
function callOf(text: string): LibraryCall | undefined {
  const [tool, value, type, ...more] = text.split(' ');
  if (
    tool === undefined ||
    tool === '' ||
    value === '' ||
    type === '' ||
    more.length > 0
  ) {
    return undefined;
  }
  if (value === undefined) return { tool };
  if (type === undefined) return { tool, value };
  return { tool, value, type };
}

/** `@runs`' text: `<group>/<name>`, both non-empty, one slash. */
function isScriptPath(text: string): boolean {
  const slash = text.indexOf('/');
  return (
    slash > 0 &&
    slash < text.length - 1 &&
    text.indexOf('/', slash + 1) === -1 &&
    !text.includes(' ')
  );
}

/** Lower-case letters and digits, `extra` too, in non-empty runs that `separator` joins. */
function joinedRuns(text: string, separator: string, extra: string): boolean {
  const runs = separator === '' ? [text] : text.split(separator);
  return runs.every(
    (run) =>
      run !== '' &&
      [...run].every(
        (character) =>
          (character >= 'a' && character <= 'z') ||
          (character >= '0' && character <= '9') ||
          extra.includes(character),
      ),
  );
}

/**
 * `@stores`' text: a kind of data as lib's `dataKind` names one — a
 * kebab-case name, with `.` and a part where it is a part of that data.
 */
function isKind(text: string): boolean {
  const dot = text.indexOf('.');
  const kind = dot === -1 ? text : text.slice(0, dot);
  const part = dot === -1 ? undefined : text.slice(dot + 1);
  return (
    joinedRuns(kind, '-', '') &&
    (part === undefined || joinedRuns(part, '', '_'))
  );
}

/** The longest `@purpose`, in characters. */
export const PURPOSE_MOST = 160;

/** Whether `word` reads as a verb opening a sentence: a capital, then letters, ending in s. */
function isOpeningVerb(word: string): boolean {
  const first = word.charAt(0);
  return (
    word.length > 2 &&
    first >= 'A' &&
    first <= 'Z' &&
    word.endsWith('s') &&
    [...word.slice(1)].every(
      (character) => character >= 'a' && character <= 'z',
    )
  );
}

/** What is wrong with a `@purpose`'s text; none for a good one. */
function purposeProblems(text: string): string[] {
  const problems: string[] = [];
  if (text.length > PURPOSE_MOST) {
    problems.push(`@purpose is longer than ${PURPOSE_MOST} characters`);
  }
  const space = text.indexOf(' ');
  if (!isOpeningVerb(space === -1 ? text : text.slice(0, space))) {
    problems.push('@purpose opens with a verb');
  }
  const body = text.slice(0, -1);
  if (
    !text.endsWith('.') ||
    body.includes('. ') ||
    body.includes('? ') ||
    body.includes('! ')
  ) {
    problems.push('@purpose is one sentence ending with a full stop');
  }
  return problems;
}

/** The tools that create and delete a class, by family: what `temporary-class` needs declared. */
const CLASS_TOOLS = {
  core: ['CreateClass', 'DeleteClass'],
  compact: ['HandlerWrite'],
} as const;

/** The tools that read tables with SQL, by family: what `@tables` needs declared. */
const SQL_READ_TOOLS = {
  core: ['GetSqlQuery', 'GetTableContents'],
  compact: ['HandlerGetData'],
} as const;

/** Whether `name` is a table name as `@tables` states one: 1 to 30 of A-Z, 0-9, `_` and `/`. */
function isTableName(name: string): boolean {
  return (
    name.length > 0 &&
    name.length <= 30 &&
    [...name].every(
      (character) =>
        (character >= 'A' && character <= 'Z') ||
        (character >= '0' && character <= '9') ||
        character === '_' ||
        character === '/',
    )
  );
}

/**
 * The tables every `@tables` tag names, each once, in order; `undefined`
 * where a tag is empty or names anything but a table name.
 */
function tablesOf(
  tags: readonly { readonly name: string; readonly text: string }[],
): readonly string[] | undefined {
  const tables: string[] = [];
  for (const tag of tags) {
    if (tag.name !== 'tables') continue;
    for (const part of tag.text.split(',')) {
      const name = part.trim();
      if (!isTableName(name)) return undefined;
      if (!tables.includes(name)) tables.push(name);
    }
  }
  return tables;
}

/** The route name's characters: lower-case letters, `-` and `+`, in non-empty runs. */
function isRouteName(text: string): boolean {
  return (
    text !== '' &&
    [...text].every(
      (character) =>
        (character >= 'a' && character <= 'z') ||
        character === '-' ||
        character === '+',
    )
  );
}

/** One means of a route as written, or `undefined` where it is none; `writes`, the modules declared writing. */
function meansOf(
  text: string,
  writes: readonly string[],
): RouteMeans | undefined {
  if (text === 'temporary-class') {
    return { kind: 'temporary-class', writes: false };
  }
  if (text === 'temporary-class writes') {
    return { kind: 'temporary-class', writes: true };
  }
  const space = text.indexOf(' ');
  if (space === -1) return undefined;
  const word = text.slice(0, space);
  const name = text.slice(space + 1);
  if (name === '' || name.includes(' ')) return undefined;
  if (word === 'tool') return { kind: 'tool', tool: name };
  if (word === 'rfc') {
    return { kind: 'rfc', module: name, writes: writes.includes(name) };
  }
  return undefined;
}

/**
 * The capabilities every `@needs` names, in order, each once; `undefined`
 * where one names no capability (`isCapability`) or is empty.
 */
function needsOf(
  tags: readonly { readonly name: string; readonly text: string }[],
): Capability[] | undefined {
  const needs: Capability[] = [];
  for (const tag of tags) {
    if (tag.name !== 'needs') continue;
    for (const part of tag.text.split(',')) {
      const name = part.trim();
      if (!isCapability(name)) return undefined;
      if (!needs.includes(name)) needs.push(name);
    }
  }
  return needs;
}

/** A `@route`'s text read: `<name>` alone, or `<name>: <means>, …[; when <words>]`; `undefined` where it is neither. */
function routeOf(
  text: string,
  writes: readonly string[],
): LibraryRoute | undefined {
  const colon = text.indexOf(':');
  if (colon === -1) {
    return isRouteName(text) ? { name: text, needs: [] } : undefined;
  }
  const name = text.slice(0, colon).trim();
  const rest = text.slice(colon + 1);
  const at = rest.indexOf(';');
  const needsText = at === -1 ? rest : rest.slice(0, at);
  const whenText = at === -1 ? undefined : rest.slice(at + 1).trim();
  if (!isRouteName(name)) return undefined;
  const needs: RouteMeans[] = [];
  for (const part of needsText.split(',')) {
    const means = meansOf(part.trim(), writes);
    if (means === undefined) return undefined;
    needs.push(means);
  }
  if (whenText === undefined) return { name, needs };
  if (!whenText.startsWith('when ')) return undefined;
  const when = whenText.slice('when '.length).trim();
  return when === '' ? undefined : { name, needs, when };
}

/**
 * The header of `code`, or what is wrong with it: the typed header's
 * problems (none at all is `no typed header (@script)`), no `@calls` but
 * `[tool]` ones (allowed where it declares a `@route`) or a `[]`, a `@calls` with more than a tool and one value,
 * a `@runs` that is not `<group>/<name>`, a `@stores` that names no kind, a
 * `@purpose` longer than `PURPOSE_MOST`, with no verb first or of more than
 * one sentence, a `@route` of another form, given twice or needing what
 * `@calls` / `@rfc` leave undeclared, a `@kind` other than `onprem` or
 * `cloud`, a `@set` other than `core` or `compact`, no `@group`. A single
 * tag given twice keeps its first.
 */
export function parseHeader(
  code: string,
): LibraryHeader | { readonly problems: readonly string[] } {
  const script = parseScriptHeader(code);
  if (script === undefined) {
    return { problems: ['no typed header (@script)'] };
  }
  if ('problems' in script) return { problems: script.problems };
  const first = (name: string): string =>
    script.tags.find((tag) => tag.name === name && tag.text !== '')?.text ?? '';
  const problems: string[] = [];
  const calls: LibraryCall[] = [];
  const callsWhenServed: string[] = [];
  const runs: string[] = [];
  const stores: string[] = [];
  let badStores = false;
  let badCall = false;
  let callTooLong = false;
  let badRun = false;
  for (const tag of script.tags) {
    if (tag.name === 'runs' && tag.text !== '') {
      if (isScriptPath(tag.text)) runs.push(tag.text);
      else badRun = true;
    }
    if (tag.name === 'stores') {
      if (isKind(tag.text)) stores.push(tag.text);
      else badStores = true;
    }
    if (tag.name !== 'calls' || tag.text === '') continue;
    if (tag.text.startsWith('[') && tag.text.endsWith(']')) {
      const tool = tag.text.slice(1, -1);
      if (tool === '') badCall = true;
      // A tool called only where served takes no value.
      else if (tool.includes(' ')) callTooLong = true;
      else callsWhenServed.push(tool);
    } else {
      const call = callOf(tag.text);
      if (call === undefined) callTooLong = true;
      else calls.push(call);
    }
  }
  // A script that declares routes is listed by them: every tool it calls may be one it calls only where served.
  const declaresRoutes = script.tags.some((tag) => tag.name === 'route');
  if ((calls.length === 0 && !declaresRoutes) || badCall) {
    problems.push('@calls is missing');
  }
  if (callTooLong) {
    problems.push('@calls takes a tool and at most an action and a type');
  }
  if (badRun) problems.push('@runs names <group>/<name>');
  if (badStores) {
    problems.push(
      '@stores names a kebab-case kind, with a .part where it stores a part',
    );
  }
  const rfc = declaredRfcModules(script);
  const emptyRfc = script.tags.some(
    (tag) => tag.name === 'rfc' && tag.text === '',
  );
  if (emptyRfc || ![...rfc.required, ...rfc.optional].every(isRfcModuleName)) {
    problems.push(
      '@rfc names one function module, or [one] where optional, with writes after it where the module changes the system',
    );
  }
  const tables = tablesOf(script.tags);
  if (tables === undefined) {
    problems.push(
      '@tables names upper-case table names (A-Z, 0-9, _ and /, at most 30), separated by ","',
    );
  }
  const kindText = first('kind');
  const kind =
    kindText === 'onprem' || kindText === 'cloud' ? kindText : undefined;
  if (kindText !== '' && kind === undefined) {
    problems.push('@kind must be onprem or cloud');
  }
  const setText = first('set');
  const set = setText === 'core' || setText === 'compact' ? setText : undefined;
  if (set === undefined) problems.push('@set must be core or compact');
  const group = first('group');
  if (group === '') problems.push('@group is missing');
  const purposeText = first('purpose');
  if (purposeText !== '') problems.push(...purposeProblems(purposeText));
  const declaredTools = [...calls.map((call) => call.tool), ...callsWhenServed];
  if (
    tables !== undefined &&
    tables.length > 0 &&
    set !== undefined &&
    !SQL_READ_TOOLS[set].some((tool) => declaredTools.includes(tool))
  ) {
    problems.push(
      `@tables needs the SQL read tool in @calls: ${SQL_READ_TOOLS[set].join(' or ')}`,
    );
  }
  const declaredModules = [...rfc.required, ...rfc.optional];
  const routes: LibraryRoute[] = [];
  for (const tag of script.tags) {
    if (tag.name !== 'route') continue;
    const route = routeOf(tag.text, rfc.writes);
    if (route === undefined) {
      problems.push('@route is <name>, or <name>: <means>, …[; when <words>]');
      continue;
    }
    if (routes.some((each) => each.name === route.name)) {
      problems.push(`@route ${route.name} is given twice`);
    }
    for (const means of route.needs) {
      if (means.kind === 'tool' && !declaredTools.includes(means.tool)) {
        problems.push(
          `@route ${route.name} needs ${means.tool}, which no @calls names`,
        );
      }
      if (means.kind === 'rfc' && !declaredModules.includes(means.module)) {
        problems.push(
          `@route ${route.name} needs ${means.module}, which no @rfc names`,
        );
      }
      if (
        means.kind === 'temporary-class' &&
        set !== undefined &&
        !CLASS_TOOLS[set].every((tool) => declaredTools.includes(tool))
      ) {
        problems.push(
          `@route ${route.name} needs a temporary class: @calls names ${CLASS_TOOLS[set].join(' and ')}`,
        );
      }
    }
    routes.push(route);
  }
  const needs = needsOf(script.tags);
  if (needs === undefined) {
    problems.push(
      '@needs names capabilities as mcp.capabilities() names them, separated by ","',
    );
  }
  if (problems.length > 0 || set === undefined) return { problems };
  return {
    script,
    calls,
    callsWhenServed,
    runs,
    stores,
    rfc: rfc.required,
    rfcWhenAllowed: rfc.optional,
    rfcWrites: rfc.writes,
    tables: tables ?? [],
    ...(purposeText === '' ? {} : { purpose: purposeText }),
    routes,
    needs: needs ?? [],
    ...(kind === undefined ? {} : { kind }),
    set,
    group,
  };
}
