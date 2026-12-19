/**
 * What a page's link needs on one set, with the name the page calls it by:
 * a source link (`pages.ts`) read for the core or the compact names.
 */
import type { ProviderSetKind } from '@mcp-abap-adt/lib/embeddable';
import type { Link, ToolNames } from './pages.js';
import type { Need, ToolNeed } from './pieces.js';

/** Every guide's URI starts with it. */
export const GUIDE_PREFIX = 'mcp-abap://guide/';

const LIBRARY_PREFIX = 'mcp-abap://library/';

/** The scripts guide, as a need. */
export const SCRIPTS_GUIDE: Need = {
  kind: 'scriptsGuide',
  name: `\`${GUIDE_PREFIX}scripts\``,
};

/** The URI of the library script `<group>/<name>`. */
export function libraryUri(path: string): string {
  return `${LIBRARY_PREFIX}${path}.js`;
}

/** The library script `<group>/<name>`, as a need. */
export function scriptNeed(path: string): Need {
  const uri = libraryUri(path);
  const slash = path.indexOf('/');
  return {
    kind: 'script',
    name: `\`${uri}\``,
    uri,
    catalog: `${LIBRARY_PREFIX}${slash === -1 ? path : path.slice(0, slash)}`,
  };
}

/**
 * The tool `names` stands for on `set`, as a page names it: on compact
 * with its value (`HandlerSystem` `where_used`) and after it its part with
 * the field (`HandlerGet` `PACKAGE` part `contents`, `HandlerGetPartial`
 * `PROGRAM` list `EVENTS`). `undefined` where the set has none.
 */
export function toolNeed(
  names: ToolNames,
  set: ProviderSetKind,
): ToolNeed | undefined {
  const tool = set === 'compact' ? names.compact : names.core;
  if (tool === undefined) return undefined;
  if (set !== 'compact') return { kind: 'tool', name: `\`${tool}\``, tool };
  const { compactValue, compactProperty, compactPart } = names;
  const named =
    compactValue === undefined
      ? `\`${tool}\``
      : `\`${tool}\` \`${compactValue}\``;
  const field = names.compactField ?? 'part';
  return {
    kind: 'tool',
    name:
      compactPart === undefined
        ? named
        : `${named} ${field} \`${compactPart}\``,
    tool,
    ...(compactValue === undefined ? {} : { value: compactValue }),
    ...(compactProperty === undefined ? {} : { property: compactProperty }),
    ...(compactPart === undefined
      ? {}
      : { part: { field, value: compactPart } }),
  };
}

/** What `link` needs on `set`; `always` where the set alone serves it, `never` where the set cannot. */
export function needOf(
  link: Link,
  set: ProviderSetKind,
): Need | 'always' | 'never' {
  if ('hint' in link) {
    return {
      kind: 'hint',
      name: `\`${GUIDE_PREFIX}tools/${link.hint}\``,
      group: link.hint,
    };
  }
  if ('workaround' in link) {
    return {
      kind: 'workaround',
      name: `\`${GUIDE_PREFIX}workaround/${link.workaround}\``,
      page: link.workaround,
    };
  }
  if ('script' in link) return scriptNeed(link.script);
  if ('scriptsGuide' in link) return SCRIPTS_GUIDE;
  if ('anyOf' in link) {
    const of: Need[] = [];
    for (const each of link.anyOf) {
      const need = needOf(each, set);
      if (need === 'always') return 'always';
      if (need !== 'never') of.push(need);
    }
    return of.length === 0 ? 'never' : { kind: 'anyOf', of };
  }
  if ('nestedRuns' in link) return { kind: 'nestedRuns' };
  if ('sessionKeys' in link) {
    return { kind: 'sessionKeys', keys: link.sessionKeys };
  }
  if ('on' in link) {
    if (link.on !== set) return 'always';
    // Never named itself: a need without a name of its own.
    const need = needOf(link.link, set);
    return typeof need === 'string' ? need : { kind: 'anyOf', of: [need] };
  }
  if ('kind' in link) return { kind: 'system', system: link.kind };
  if ('codeRuns' in link) return { kind: 'codeRuns' };
  if ('library' in link) return { kind: 'library' };
  if ('caller' in link) {
    const need = needOf(link.link, set);
    return typeof need === 'string'
      ? need
      : { kind: 'caller', caller: link.caller, of: need };
  }
  return toolNeed(link.tool, set) ?? 'never';
}

/** What every one of `links` needs on `set`; `undefined` where one can never be served. */
export function needsOf(
  links: readonly Link[],
  set: ProviderSetKind,
): Need[] | undefined {
  const needs: Need[] = [];
  for (const link of links) {
    const need = needOf(link, set);
    if (need === 'never') return undefined;
    if (need !== 'always') needs.push(need);
  }
  return needs;
}
