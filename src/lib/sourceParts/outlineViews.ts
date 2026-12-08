/**
 * The outline's two views (spec §5.3, design §6): `kinds` — each element type
 * with its count, and each include with its element count, no names — and
 * `parts` — the flat list of elements, a readable one with its address and
 * `ref`, each kept element with its interface (design §6.1), read through the
 * analyzer's `interfaces` with the outline already read (design §4.5's
 * interfaces sequence). Without `view` the outline answers as today, through
 * none of this.
 *
 * The filters (`element_types`, `element_name`, `parent`) narrow the `parts`
 * view only; given without it they are `filter_without_parts`, before any
 * request. Nothing switches a view by size.
 */

import type { AdtReadVersion } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import type { McpResult } from '../answer';
import { cutSource } from '../handlers/sourceRange';
import type { AnswerObject, JsonObject } from '../json';
import {
  identity,
  outlineElements,
  outlineStructure,
  sourceObjectRecord,
  structuredLocatedFailure,
} from '../structuredAnswers';
import { addressFields, failedEntry, refusalAnswer } from './answers';
import type {
  CodeAnalyzer,
  ElementInterface,
  InterfaceAnswer,
  OutlineElement,
  SourceObject,
  SourceOutline,
} from './types';

/** The view and filter fields of `GetObjectOutline`'s input. */
export const OUTLINE_VIEW_SHAPE = {
  view: z
    .enum(['kinds', 'parts'])
    .optional()
    .describe(
      'Omit for standard outline; kinds counts by type and include, parts lists flat elements with addresses, refs and interfaces.',
    ),
  element_types: z
    .array(z.string())
    .optional()
    .describe('ADT element types to keep (case ignored).'),
  element_name: z
    .string()
    .optional()
    .describe('Exact element name or * mask, case ignored.'),
  parent: z
    .string()
    .optional()
    .describe('Innermost enclosing element name, case ignored.'),
};

/** The view and filters a call gave. */
export interface OutlineViewArgs {
  readonly view?: 'kinds' | 'parts' | undefined;
  readonly element_types?: readonly string[] | undefined;
  readonly element_name?: string | undefined;
  readonly parent?: string | undefined;
}

/** The filters a call gave, by name: what `filter_without_parts` names. */
function filtersGiven(args: OutlineViewArgs): string[] {
  return [
    ...(args.element_types === undefined ? [] : ['element_types']),
    ...(args.element_name === undefined ? [] : ['element_name']),
    ...(args.parent === undefined ? [] : ['parent']),
  ];
}

/** `filter_without_parts` when a filter is given without `view: "parts"`, else `undefined`. */
export function filterRefusal(args: OutlineViewArgs): McpResult | undefined {
  const filters = filtersGiven(args);
  if (filters.length === 0 || args.view === 'parts') return undefined;
  return refusalAnswer({
    code: 'filter_without_parts',
    message: `${filters.join(', ')} narrow the parts view: give view "parts" with them`,
    filters,
  });
}

/** Whether `name` matches `mask`: exact, or `*` as any run of characters; case ignored. Plain code. */
export function nameMatches(name: string, mask: string): boolean {
  const text = name.toUpperCase();
  const pieces = mask.toUpperCase().split('*');
  const first = pieces[0] ?? '';
  if (pieces.length === 1) return text === first;
  if (!text.startsWith(first)) return false;
  let at = first.length;
  for (let i = 1; i < pieces.length - 1; i += 1) {
    const piece = pieces[i] ?? '';
    const found = text.indexOf(piece, at);
    if (found < 0) return false;
    at = found + piece.length;
  }
  const last = pieces[pieces.length - 1] ?? '';
  return text.length - last.length >= at && text.endsWith(last);
}

/** The elements the filters keep, in the outline's order. */
export function keptElements(
  elements: readonly OutlineElement[],
  args: OutlineViewArgs,
): OutlineElement[] {
  const types =
    args.element_types === undefined
      ? undefined
      : new Set(args.element_types.map((type) => type.toUpperCase()));
  const mask = args.element_name;
  const parent = args.parent?.toUpperCase();
  return elements.filter(
    (element) =>
      (types === undefined || types.has(element.type.toUpperCase())) &&
      (mask === undefined || nameMatches(element.name, mask)) &&
      (parent === undefined ||
        element.scope[element.scope.length - 1]?.toUpperCase() === parent),
  );
}

/** The `kinds` view: each type with its count, each include with its count. */
export function kindsView(outline: SourceOutline) {
  const types = new Map<string, number>();
  const includes = new Map<string, number>();
  for (const element of outline.elements) {
    types.set(element.type, (types.get(element.type) ?? 0) + 1);
    includes.set(element.include, (includes.get(element.include) ?? 0) + 1);
  }
  return {
    kinds: [...types].map(([type, count]) => ({ type, count })),
    includes: [...includes].map(([include, count]) => ({ include, count })),
  };
}

/** The lines `first`..`last` of `text`, as SAP holds them. */
function linesOf(text: string, first: number, last: number): string {
  const cut = cutSource(text, { start: first, end: last });
  return cut instanceof Error ? '' : cut.text;
}

/** An interface entry as the answer carries it. */
function interfaceFields(value: ElementInterface): AnswerObject {
  if (value.kind === 'statement') {
    return {
      kind: 'statement',
      include: value.include,
      first_line: value.firstLine,
      last_line: value.lastLine,
      text: value.text,
    };
  }
  const part = value.part;
  return {
    kind: 'definition',
    include: part.include,
    first_line: part.firstLine,
    last_line: part.lastLine,
    text: linesOf(part.text, part.firstLine, part.lastLine),
    shares: part.shares,
  };
}

/** An element of the `parts` view, before its interface's answer. */
function elementFields(element: OutlineElement): AnswerObject {
  return {
    type: element.type,
    name: element.name,
    scope: [...element.scope],
    include: element.include,
    readable: element.readable,
    ...(element.lines === undefined
      ? {}
      : { first_line: element.lines.first, last_line: element.lines.last }),
    ...(element.informational === undefined
      ? {}
      : { informational: element.informational.reason }),
    ...(element.address === undefined
      ? {}
      : { address: addressFields(element.address) }),
    ...(element.ref === undefined ? {} : { ref: element.ref }),
  };
}

export interface OutlineIndexArgs extends OutlineViewArgs {
  readonly limit?: number | undefined;
  readonly offset?: number | undefined;
}

/** The requested index window over the filtered outline, without reading interfaces. */
export function outlineIndexAnswer(
  object: SourceObject,
  version: AdtReadVersion,
  outline: SourceOutline,
  args: OutlineIndexArgs,
  head: AnswerObject,
): McpResult {
  const kept = keptElements(outline.elements, args);
  const offset = args.offset ?? 0;
  const end = Math.min(kept.length, offset + (args.limit ?? kept.length));
  const window = kept.slice(offset, end);
  const { elements, errors, totals } = outlineElements(object, outline, window);
  const structured = outlineStructure({
    object: sourceObjectRecord(object),
    version,
    view: 'index',
    elements,
    errors,
    totals: { ...totals, elements: kept.length },
    offset,
    ...(end < kept.length ? { next_offset: end } : {}),
  });
  return answered(
    {
      ...head,
      view: 'index',
      total: kept.length,
      offset,
      elements: kept.slice(offset, end).map(elementFields),
      ...(end < kept.length ? { next_offset: end } : {}),
    },
    structured,
  );
}

/** The `parts` view of the kept elements, with the interfaces answered for them. */
export function partsView(
  kept: readonly OutlineElement[],
  answered: InterfaceAnswer | undefined,
): AnswerObject {
  const byIndex = new Map(
    (answered?.elements ?? []).map((each) => [each.index, each]),
  );
  return {
    elements: kept.map((element, index) => {
      const fields = elementFields(element);
      const entry = byIndex.get(index);
      if (entry === undefined) return fields;
      const address = entry.address;
      const addressed =
        address === undefined
          ? {}
          : address.kind === 'ok'
            ? {
                address: addressFields(address.value.address),
                ref: address.value.ref,
              }
            : { address_refusal: failedEntry(address) };
      return { ...fields, ...addressed, interface: entry.entry };
    }),
    interfaces: (answered?.entries ?? []).map((entry) => ({
      id: entry.id,
      ...(entry.interface.kind === 'ok'
        ? interfaceFields(entry.interface.value)
        : failedEntry(entry.interface)),
    })),
  };
}

/**
 * The view asked, answered from the outline the analyzer read: `kinds` from
 * it alone; `parts` with each kept element's interface, by one `interfaces`
 * call (which sends nothing when no kept element has one).
 */
export async function outlineViewAnswer(
  analyzer: CodeAnalyzer,
  object: SourceObject,
  outline: SourceOutline,
  args: OutlineViewArgs & { readonly view: 'kinds' | 'parts' },
  version: AdtReadVersion,
  head: AnswerObject,
): Promise<McpResult> {
  if (args.view === 'kinds') {
    const kinds = kindsView(outline);
    const structured = outlineStructure({
      object: sourceObjectRecord(object),
      version,
      view: 'kinds',
      ...kinds,
      totals: { items: 0, containers: 0, elements: outline.elements.length },
      errors: [],
    });
    return answered({ ...head, view: 'kinds', ...kinds }, structured);
  }
  const kept = keptElements(outline.elements, args);
  // An element with no interface (an event, a function module, most
  // informational ones) adds no request: the analyzer's interfaces sequence.
  const interfaces = await analyzer.interfaces(object, kept, {
    version,
    outline,
  });
  if (interfaces.kind !== 'ok')
    return structuredLocatedFailure(
      interfaces,
      identity(object.type, object.name),
    );
  const projected = outlineElements(object, outline, kept, interfaces.value);
  const structured = outlineStructure({
    object: sourceObjectRecord(object),
    version,
    view: 'parts',
    ...projected,
    totals: { ...projected.totals, elements: kept.length },
  });
  return answered(
    {
      ...head,
      view: 'parts',
      ...partsView(kept, interfaces.value),
    },
    structured,
  );
}

function answered(
  payload: AnswerObject,
  structuredContent: JsonObject,
): McpResult {
  return {
    structuredContent,
    isError: false,
    content: [{ type: 'text', text: JSON.stringify(payload) }],
  };
}
