/**
 * The route-order check's parts (routeOrder.test.ts): the classification of
 * a script's calls by route, the fake's plausible answers to the SQL read
 * and to RFC_READ_TABLE, and the check of a case's calls against the
 * README's order. Plain code over the calls; no regular expression.
 */

import type {
  JsonObject,
  JsonValue,
} from '../../../script-runs/src/runner/wire';
import type { LibraryRoute, RouteMeans } from '../header';

/** The routes in the README's order (rule 2). */
export const ROUTE_ORDER = [
  'adt',
  'sql',
  'rfc-table',
  'rfc',
  'temporary-class',
] as const;

/** A route of the README's order. */
export type Route = (typeof ROUTE_ORDER)[number];

/** One call a script made, by its route; `neutral` for the tools of no route (resources, envelopes, batches). */
export interface Classified {
  readonly route: Route | 'neutral';
  /** The tool or the function module called. */
  readonly what: string;
  /** Its arguments as one upper-case text: what a case's key is looked for in. */
  readonly text: string;
  /** The tables and function modules it reads, upper-case. */
  readonly facets: readonly string[];
  /** Whether the fake answered it with data (rows, outputs, a class's lines). */
  readonly withData: boolean;
}

/** The tools of no route: the store and the bundling of reads. */
const NEUTRAL = new Set([
  'WriteResource',
  'ReadResource',
  // Compact's store (2026-12-27).
  'HandlerResource',
  'CreateReadEnvelope',
  'ExecuteReadEnvelope',
  'HandlerBatch',
]);

/** The SQL read of each set. */
const SQL_TOOLS = new Set(['GetSqlQuery', 'HandlerGetData']);

/** The temporary class's tools, both sets (a lock in compact is the class's). */
const CLASS_TOOLS = new Set([
  'CreateClass',
  'UpdateClass',
  'ActivateClass',
  'RuntimeRunClass',
  'DeleteClass',
  'HandlerWrite',
  'HandlerRun',
]);

/** Whether `character` may be part of an ABAP name. */
function nameCharacter(character: string | undefined): boolean {
  if (character === undefined) return false;
  return (
    (character >= 'A' && character <= 'Z') ||
    (character >= '0' && character <= '9') ||
    character === '_' ||
    character === '/'
  );
}

/** The name in `text` from `at`, up to the first character no ABAP name holds. */
function nameAt(text: string, at: number): string {
  let end = at;
  while (nameCharacter(text[end])) end += 1;
  return text.slice(at, end);
}

/** Every name following `marker` in `text`, blanks after the marker skipped. */
function namesAfter(text: string, marker: string): string[] {
  const names: string[] = [];
  let from = 0;
  for (;;) {
    const at = text.indexOf(marker, from);
    if (at === -1) return names;
    let start = at + marker.length;
    while (text[start] === ' ' || text[start] === '\n') start += 1;
    if (text[start] === "'") start += 1;
    const name = nameAt(text, start);
    if (name !== '') names.push(name);
    from = at + marker.length;
  }
}

/**
 * The tables and function modules an SQL statement or a class source reads:
 * the names after FROM and JOIN, and after CALL FUNCTION (a table named as
 * a type is not read).
 */
function facetsOf(text: string): string[] {
  const facets = new Set<string>();
  for (const name of namesAfter(text, ' FROM ')) facets.add(name);
  for (const name of namesAfter(text, ' JOIN ')) facets.add(name);
  for (const name of namesAfter(text, 'CALL FUNCTION ')) facets.add(name);
  return [...facets];
}

/** A JSON value's member, or `undefined`. */
function member(
  value: JsonValue | undefined,
  key: string,
): JsonValue | undefined {
  return value !== null &&
    value !== undefined &&
    typeof value === 'object' &&
    !Array.isArray(value)
    ? value[key]
    : undefined;
}

/** Whether `value` is a non-empty list, a non-empty object or a non-empty text. */
function filled(value: JsonValue | undefined): boolean {
  if (value === undefined || value === null) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.values(value).some(filled);
  if (typeof value === 'string') return value.trim() !== '';
  return true;
}

/**
 * A tool call by its route: the SQL read, the class tools, the neutral
 * ones; every other tool is the server's own, ADT. `answer` is the data the
 * fake answered it with.
 */
export function classifyCall(
  name: string,
  args: JsonValue,
  answer: JsonValue,
): Classified {
  const text = JSON.stringify(args).toUpperCase();
  if (NEUTRAL.has(name)) {
    return { route: 'neutral', what: name, text, facets: [], withData: false };
  }
  if (SQL_TOOLS.has(name)) {
    const statement = ` ${String(member(args, 'sql_query') ?? '').toUpperCase()}`;
    return {
      route: 'sql',
      what: name,
      text,
      facets: facetsOf(statement),
      withData: filled(member(answer, 'rows')),
    };
  }
  if (CLASS_TOOLS.has(name)) {
    const source = String(member(args, 'source_code') ?? '').toUpperCase();
    return {
      route: 'temporary-class',
      what: name,
      text,
      facets: facetsOf(` ${source}`),
      withData: filled(member(answer, 'output')),
    };
  }
  return { route: 'adt', what: name, text, facets: [name], withData: false };
}

/** An RFC call by its route: RFC_READ_TABLE the table read, any other module its own. */
export function classifyRfc(
  module: string,
  parameters: JsonObject,
  answered: { outputs: JsonObject } | { error: JsonObject },
): Classified {
  const text = JSON.stringify(parameters).toUpperCase();
  const outputs = 'outputs' in answered ? answered.outputs : undefined;
  if (module === 'RFC_READ_TABLE') {
    const table = String(parameters.QUERY_TABLE ?? '').toUpperCase();
    return {
      route: 'rfc-table',
      what: module,
      text,
      facets: [table],
      withData: filled(member(outputs, 'DATA')),
    };
  }
  return {
    route: 'rfc',
    what: module,
    text,
    facets: [module],
    withData: filled(outputs),
  };
}

/** The literal that starts at `at` (its opening quote), its `''` read as one quote. */
function literalAt(text: string, at: number): string {
  let value = '';
  let index = at + 1;
  while (index < text.length) {
    const character = text[index];
    if (character === "'") {
      if (text[index + 1] === "'") {
        value += "'";
        index += 2;
        continue;
      }
      return value;
    }
    value += character;
    index += 1;
  }
  return value;
}

/** A LIKE pattern as one text that meets it: `%` as nothing, `_` as itself, `#` escaping the next character. */
function meetingText(pattern: string): string {
  let value = '';
  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern[index];
    if (character === '#' && index + 1 < pattern.length) {
      value += pattern[index + 1];
      index += 1;
    } else if (character !== '%') {
      value += character;
    }
  }
  return value;
}

/** The value a condition (upper-case) gives `column` — `=`, `IN (`, `LIKE` —, or `undefined`. */
function conditionValue(condition: string, column: string): string | undefined {
  for (const operator of [' = ', ' EQ ', ' IN ( ', ' IN (', ' LIKE ']) {
    let from = 0;
    for (;;) {
      const at = condition.indexOf(`${column}${operator}`, from);
      if (at === -1) break;
      from = at + 1;
      if (nameCharacter(condition[at - 1]) && condition[at - 1] !== '~')
        continue;
      let quote = at + column.length + operator.length;
      while (condition[quote] === ' ') quote += 1;
      if (condition[quote] !== "'") continue;
      const value = literalAt(condition, quote);
      return operator === ' LIKE ' ? meetingText(value) : value;
    }
  }
  return undefined;
}

/** A plausible value of `column` where no condition names one: a date, a time, else `1`. */
function plausible(column: string): string {
  if (
    column.endsWith('DATE') ||
    column.endsWith('DAT') ||
    column.includes('DATUM')
  ) {
    return '20261201';
  }
  if (
    column.endsWith('TIME') ||
    column.endsWith('TIM') ||
    column.includes('ZEIT')
  ) {
    return '120000';
  }
  return '1';
}

/** The columns a SELECT list names, upper-case: an alias where it gives one, the column after `~`. */
function selectedColumns(list: string): string[] {
  const columns: string[] = [];
  for (const raw of list.split(',')) {
    let part = raw.trim();
    if (part.startsWith('DISTINCT '))
      part = part.slice('DISTINCT '.length).trim();
    const alias = part.lastIndexOf(' AS ');
    if (alias !== -1) part = part.slice(alias + ' AS '.length).trim();
    const tilde = part.lastIndexOf('~');
    if (tilde !== -1) part = part.slice(tilde + 1);
    if (part.includes('(')) part = part.slice(0, part.indexOf('(')).trim();
    if (part !== '' && part !== '*') columns.push(part);
  }
  return columns;
}

/** One row of `columns`, each from `condition` where it names one, else plausible. */
function rowOf(columns: readonly string[], condition: string): JsonObject {
  const row: JsonObject = {};
  for (const column of columns) {
    row[column] = conditionValue(condition, column) ?? plausible(column);
  }
  return row;
}

/**
 * The fake's answer to an SQL read: one row of the columns its SELECT
 * names, each the value its WHERE gives it, else plausible.
 */
export function sqlAnswer(statement: string): JsonObject[] {
  const upper = ` ${statement.toUpperCase().split('\n').join(' ')} `;
  const select = upper.indexOf(' SELECT ');
  const from = upper.indexOf(' FROM ', select + 1);
  if (select === -1 || from === -1) return [];
  const where = upper.indexOf(' WHERE ', from);
  const condition = where === -1 ? '' : upper.slice(where);
  return [
    rowOf(
      selectedColumns(upper.slice(select + ' SELECT '.length, from)),
      condition,
    ),
  ];
}

/** A list of objects of an RFC parameter, or none. */
function objectsOf(value: JsonValue | undefined): JsonObject[] {
  if (!Array.isArray(value)) return [];
  const objects: JsonObject[] = [];
  for (const each of value) {
    if (each !== null && typeof each === 'object' && !Array.isArray(each)) {
      objects.push(each);
    }
  }
  return objects;
}

/**
 * The fake's answer to RFC_READ_TABLE: one row of the fields asked for,
 * each the value its OPTIONS give it, else plausible, in fixed columns
 * (`FIELDS` with their offsets) or, with a `DELIMITER`, joined by it.
 */
export function readTableAnswer(parameters: JsonObject): JsonObject {
  const names = objectsOf(parameters.FIELDS).map((each) =>
    String(each.FIELDNAME ?? '')
      .trim()
      .toUpperCase(),
  );
  const condition = ` ${objectsOf(parameters.OPTIONS)
    .map((each) => String(each.TEXT ?? ''))
    .join(' ')
    .toUpperCase()} `;
  const delimiter =
    typeof parameters.DELIMITER === 'string' ? parameters.DELIMITER : '';
  const row = rowOf(names, condition);
  const fields: JsonObject[] = [];
  let offset = 0;
  const parts: string[] = [];
  for (const name of names) {
    const value = String(row[name] ?? '');
    const length = Math.max(value.length, 10);
    fields.push({
      FIELDNAME: name,
      OFFSET: String(offset).padStart(6, '0'),
      LENGTH: String(length).padStart(6, '0'),
      TYPE: 'C',
      FIELDTEXT: name,
    });
    parts.push(value.padEnd(length, ' '));
    offset += length + delimiter.length;
  }
  return { FIELDS: fields, DATA: [{ WA: parts.join(delimiter) }] };
}

/**
 * Whether a call belongs to the case of `key`: it names the key. A call
 * that names no key of the run (a class's create, activate, run and
 * delete, a probe of a route's means) reads nothing of a case.
 */
const ofCase = (call: Classified, key: string): boolean =>
  call.text.includes(key);

/** A call in words: its route and its tool or module. */
const named = (call: Classified): string => `${call.what} (${call.route})`;

/**
 * What breaks the README's order in `calls` for the case of each of `keys`
 * (upper-case): a call of an earlier route after one of a later route, and
 * a call of a later route that reads a table or a module an earlier
 * route's call of that key already answered with data.
 */
export function orderProblems(
  calls: readonly Classified[],
  keys: readonly string[],
): string[] {
  const problems: string[] = [];
  const rank = (route: Route): number => ROUTE_ORDER.indexOf(route);
  for (const key of keys) {
    let latest: Classified | undefined;
    const before: Classified[] = [];
    for (const call of calls) {
      if (call.route === 'neutral' || !ofCase(call, key)) continue;
      const route = call.route;
      if (
        latest !== undefined &&
        latest.route !== 'neutral' &&
        rank(route) < rank(latest.route)
      ) {
        problems.push(
          `${key}: ${named(call)} after ${named(latest)}: back to an earlier route`,
        );
      }
      for (const earlier of before) {
        if (earlier.route === 'neutral' || rank(earlier.route) >= rank(route))
          continue;
        if (!earlier.withData) continue;
        const again = call.facets.filter((facet) =>
          earlier.facets.includes(facet),
        );
        if (again.length > 0) {
          problems.push(
            `${key}: ${named(call)} reads ${again.join(', ')} again, which ${named(earlier)} answered`,
          );
        }
      }
      if (
        latest === undefined ||
        latest.route === 'neutral' ||
        rank(route) >= rank(latest.route)
      ) {
        latest = call;
      }
      before.push(call);
    }
  }
  return problems;
}

/** A route's rank in the README's order. */
const rankOf = (route: Route): number => ROUTE_ORDER.indexOf(route);

/** The route of one means a `@route` needs: the SQL read, RFC_READ_TABLE, another module, a temporary class, else an ADT tool. */
export function routeOfMeans(means: RouteMeans): Route {
  if (means.kind === 'temporary-class') return 'temporary-class';
  if (means.kind === 'rfc') {
    return means.module === 'RFC_READ_TABLE' ? 'rfc-table' : 'rfc';
  }
  if (SQL_TOOLS.has(means.tool)) return 'sql';
  return CLASS_TOOLS.has(means.tool) ? 'temporary-class' : 'adt';
}

/** A declared route's place in the README's order: that of the costliest means it needs. */
export function declaredRank(route: LibraryRoute): number {
  return Math.max(...route.needs.map((means) => rankOf(routeOfMeans(means))));
}

/**
 * What breaks the README's order in a script's `@route` list, given in its
 * order of preference: a route whose costliest means comes earlier in the
 * README's order than that of a route declared before it.
 */
export function declaredOrderProblems(
  routes: readonly LibraryRoute[],
): string[] {
  const problems: string[] = [];
  let costliest: LibraryRoute | undefined;
  for (const route of routes) {
    if (
      costliest !== undefined &&
      declaredRank(route) < declaredRank(costliest)
    ) {
      problems.push(
        `@route ${route.name} (${ROUTE_ORDER[declaredRank(route)]}) is declared after @route ${costliest.name} (${ROUTE_ORDER[declaredRank(costliest)]})`,
      );
    }
    if (
      costliest === undefined ||
      declaredRank(route) >= declaredRank(costliest)
    ) {
      costliest = route;
    }
  }
  return problems;
}

/**
 * The routes taken in `calls` for the case of `key`: those of its calls
 * that name the key, a refused call included (it was tried).
 */
function takenFor(calls: readonly Classified[], key: string): Classified[] {
  return calls.filter((call) => call.route !== 'neutral' && ofCase(call, key));
}

/**
 * The routes skipped for the case of each of `keys`: a declared route of
 * the case (`routes`) whose every means is open in the run (`open`) and
 * that comes before the costliest route the case took, of which a means
 * was never called for the case.
 */
export function skipProblems(
  calls: readonly Classified[],
  keys: readonly string[],
  routes: readonly LibraryRoute[],
  open: (route: Route) => boolean,
): string[] {
  const problems: string[] = [];
  for (const key of keys) {
    const taken = takenFor(calls, key);
    let latest: Classified | undefined;
    for (const call of taken) {
      if (call.route === 'neutral') continue;
      if (
        latest === undefined ||
        latest.route === 'neutral' ||
        rankOf(call.route) > rankOf(latest.route)
      ) {
        latest = call;
      }
    }
    if (latest === undefined || latest.route === 'neutral') continue;
    const reached = rankOf(latest.route);
    const tried = new Set(taken.map((call) => call.route));
    for (const route of routes) {
      const means = route.needs.map(routeOfMeans);
      if (!means.every(open) || declaredRank(route) >= reached) continue;
      const untried = means.filter((each) => !tried.has(each));
      if (untried.length > 0) {
        problems.push(
          `skipped ${route.name} for ${key}: it is open, its ${[...new Set(untried)].join(', ')} never called, and ${named(latest)} was taken`,
        );
      }
    }
  }
  return problems;
}

/**
 * What is wrong with the `routes` a run answered (at the top, or in its
 * summary), against its calls: none stated, a name no `@route` declares, a
 * route none of whose calls was made, or a route that gave data for a key
 * the run asked for and is not named, where `every` says the script names
 * each such route.
 */
export function answeredProblems(
  answered: readonly string[],
  calls: readonly Classified[],
  keys: readonly string[],
  routes: readonly LibraryRoute[],
): string[] {
  if (answered.length === 0) return ['the answer names no route'];
  const classOf = (name: string): Route | undefined =>
    ROUTE_ORDER.find((each) => each === name) ??
    routes
      .find((route) => route.name === name)
      ?.needs.map(routeOfMeans)
      .at(-1);
  const declared = routes.flatMap((route) => route.name.split('+'));
  const problems: string[] = [];
  for (const name of answered) {
    if (!declared.includes(name)) {
      problems.push(`the answer names ${name}, which no @route declares`);
    } else if (!calls.some((call) => call.route === classOf(name))) {
      problems.push(`the answer names ${name}, and no call took it`);
    }
  }
  const named = answered.map(classOf);
  for (const key of keys) {
    for (const call of calls) {
      if (call.route === 'neutral' || !call.withData || !ofCase(call, key)) {
        continue;
      }
      if (!named.includes(call.route)) {
        problems.push(
          `${call.what} (${call.route}) gave data for ${key}, and the answer does not name it`,
        );
      }
    }
  }
  return [...new Set(problems)];
}
