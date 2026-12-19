/**
 * A source page or step rendered as the guides render its generated piece:
 * made into the piece of the view's set (`makePieces.ts`), then picked from
 * (`select.ts`). For suites whose pages are their own, and for those that
 * walk the sources beside what is served. And a schema's fields read from
 * its JSON, the other way round than the guides ask (`toolFields`).
 */
import type { Caller, ProviderView } from '@mcp-abap-adt/lib/embeddable';
import { pagePiece, stepPiece } from '../makePieces';
import { toolNeed } from '../needs';
import type { Page, Step, ToolNames } from '../pages';
import * as select from '../select';

export { setText } from '../makePieces';

/** The text of `page` under `links`; `undefined` where it is not served. */
export function renderPage(
  links: select.Links,
  page: Page,
): string | undefined {
  const piece = pagePiece(page, links.view.setKind);
  return piece === undefined ? undefined : select.pageText(links, piece);
}

/** `step` as a page shows it; `undefined` where it is left out. */
export function stepLine(links: select.Links, step: Step): string | undefined {
  const piece = stepPiece(step, links.view.setKind);
  return piece === undefined ? undefined : select.stepLine(links, piece);
}

/** Whether a step `page` shows can be taken. */
export function stepsTakeable(links: select.Links, page: Page): boolean {
  const piece = pagePiece(page, links.view.setKind);
  return piece !== undefined && select.stepsTakeable(links, piece);
}

/** The tool `names` stands for, as a page names it, where `caller` is served it. */
export function servedTool(
  view: ProviderView,
  names: ToolNames,
  caller?: Caller,
): string | undefined {
  const need = toolNeed(names, view.setKind);
  return need !== undefined && select.toolServed(view, need, caller)
    ? need.name
    : undefined;
}

/** `value`'s member `key`, when `value` is an object. */
function memberOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

/** The values a JSON schema's `field` offers: its `enum`, or its `const`; none when it has neither. */
export function enumOf(schema: unknown, field: string): string[] {
  const property = memberOf(memberOf(schema, 'properties'), field);
  const single = memberOf(property, 'const');
  if (typeof single === 'string') return [single];
  const values = memberOf(property, 'enum');
  return Array.isArray(values)
    ? values.filter((value) => typeof value === 'string')
    : [];
}

/** Whether a JSON schema has the property `field`. */
export function hasProperty(schema: unknown, field: string): boolean {
  return memberOf(memberOf(schema, 'properties'), field) !== undefined;
}
