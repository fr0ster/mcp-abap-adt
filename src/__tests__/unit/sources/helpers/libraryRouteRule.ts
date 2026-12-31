/**
 * The rule of the script library's routes, read from a script's header:
 * every script declares the ways it can take (`@route`) by the library's
 * own names, and its answer states those it took in `routes`, a list.
 * Applied to the shipped scripts by `static/libraryScriptRoute.test.ts`;
 * that the answered list holds what the calls took is asserted by the
 * library's `routeOrder.test.ts`.
 */
import {
  parseScriptHeader,
  type ScriptHeaderTag,
} from '../../../../lib/scriptHeader';

/** The names of a route, one per way: what the script read, or wrote, by. */
const ROUTE_NAMES: readonly string[] = [
  /** The server's own tools. */
  'adt',
  /** The SQL read. */
  'sql',
  /** `RFC_READ_TABLE`. */
  'rfc-table',
  /** Another function module over RFC. */
  'rfc',
  /** A temporary class the script creates and deletes. */
  'temporary-class',
  /** What an earlier script of the library stored; nothing of the system. */
  'library',
];

/** A `@route` tag: its name's parts, and the kinds of what it needs (`tool`, `rfc`, `temporary-class`). */
interface Declared {
  readonly name: string;
  readonly parts: readonly string[];
  readonly kinds: readonly string[];
}

function declaredOf(tag: ScriptHeaderTag): Declared {
  const colon = tag.text.indexOf(':');
  const name = (colon === -1 ? tag.text : tag.text.slice(0, colon)).trim();
  const rest = colon === -1 ? '' : tag.text.slice(colon + 1);
  const needs = rest.split(';')[0] ?? '';
  return {
    name,
    parts: name.split('+'),
    kinds: needs
      .split(',')
      .map((each) => each.trim().split(' ')[0] ?? '')
      .filter((kind) => kind !== ''),
  };
}

/**
 * The names a script may give its routes itself: those of routes that
 * need a means another of its routes needs too, which the library's names
 * alone could not tell apart.
 */
function ownNames(routes: readonly Declared[]): string[] {
  return routes
    .filter((route) =>
      route.kinds.some(
        (kind) =>
          routes.filter((other) => other.kinds.includes(kind)).length > 1,
      ),
    )
    .map((route) => route.name);
}

const isObject = (
  value: unknown,
): value is { readonly [key: string]: unknown } =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What breaks the rule in the script of `source`, each in words; empty where it keeps it. */
export function routeRuleProblems(source: string): string[] {
  const header = parseScriptHeader(source);
  if (header === undefined) return ['no header'];
  if ('problems' in header) return [...header.problems];
  const routes = header.tags
    .filter((tag) => tag.name === 'route')
    .map(declaredOf);
  if (routes.length === 0) return ['no @route: it declares no way it takes'];
  const problems: string[] = [];
  const own = ownNames(routes);
  const parts = [...new Set(routes.flatMap((route) => route.parts))];
  for (const part of parts) {
    if (!ROUTE_NAMES.includes(part) && !own.includes(part)) {
      problems.push(
        `@route ${part}: not a name of the library (${ROUTE_NAMES.join(', ')}), and no other route of the script needs the same means`,
      );
    }
  }
  const output = header.outputSource;
  const properties = isObject(output?.properties) ? output.properties : {};
  if ('summary' in properties && 'data' in properties) {
    if (!JSON.stringify(output).includes('routes')) {
      problems.push('@output says nothing of routes in its summary');
    }
  } else {
    const stated = isObject(properties.routes) ? properties.routes : {};
    const items = isObject(stated.items) ? stated.items : {};
    const names = Array.isArray(items.enum) ? items.enum : [];
    if (stated.type !== 'array' || !same(names, parts)) {
      problems.push(
        `@output's routes is not an array whose enum is the declared routes (${parts.join(', ')})`,
      );
    }
    const required = Array.isArray(output?.required) ? output.required : [];
    if (!required.includes('routes')) {
      problems.push('@output does not require routes');
    }
  }
  const code = source.slice(source.indexOf('*/'));
  if (!code.includes('routes')) problems.push('its code answers no routes');
  return problems;
}

function same(names: readonly unknown[], parts: readonly string[]): boolean {
  return (
    names.length === parts.length && parts.every((part) => names.includes(part))
  );
}

/** The route names a script declares, in its order. */
export function routeNames(source: string): string[] {
  const header = parseScriptHeader(source);
  if (header === undefined || 'problems' in header) return [];
  return header.tags
    .filter((tag) => tag.name === 'route')
    .map((tag) => declaredOf(tag).name);
}
