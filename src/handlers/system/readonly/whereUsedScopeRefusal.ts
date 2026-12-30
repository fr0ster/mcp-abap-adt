/**
 * The refusal of a type filter the object's where-used scope does not offer.
 * A scope names some usages by codes no type table holds: a data element's
 * offers a code for the fields of tables and one for those of structures,
 * not `TABL/DT` (measured on premise, 2026-12). So a code refused is
 * answered with the scope's own codes of the same main type, where it has
 * any.
 */

import { whereUsedScopeTypesOf } from '../../../lib/strategies/metadataFields';

/** What stands before a code's slash: the main type of a scope code no table holds. */
function mainOf(code: string): string {
  const slash = code.indexOf('/');
  return slash === -1 ? code : code.slice(0, slash);
}

/** `code`, with the codes of `available` that have its main type, where there are any. */
function withNearest(code: string, available: readonly string[]): string {
  const main = mainOf(code.trim().toUpperCase());
  const near = available.filter((each) => mainOf(each) === main);
  return near.length === 0
    ? code
    : `${code} (of ${main}, this object's scope has ${near.join(', ')})`;
}

/**
 * The words of `enable_only_types` naming a type the scope in `scopeXml`
 * does not offer; `undefined` when every one is offered.
 */
export function unsearchableTypes(
  asked: {
    readonly object_type?: string | undefined;
    readonly object_name?: string | undefined;
    readonly enable_only_types?: readonly string[] | undefined;
  },
  scopeXml: string,
): string | undefined {
  const available = [
    ...new Set<string>(whereUsedScopeTypesOf(scopeXml)),
  ].sort();
  const unknown = (asked.enable_only_types ?? []).filter(
    (type) => !available.includes(type),
  );
  if (unknown.length === 0) return undefined;
  return (
    `enable_only_types contains object type(s) not searchable in the where-used scope of ${asked.object_type}/${asked.object_name}: ${unknown.map((type) => withNearest(type, available)).join(', ')}. ` +
    `Supported types for this object: ${available.join(', ')}.`
  );
}
