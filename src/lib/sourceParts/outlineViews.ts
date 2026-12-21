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
import { cutSource, withLfLineEnds } from '../handlers/sourceRange';
import type { AnswerObject, JsonObject } from '../json';
import {
  type ExpandedSourcePart,
  type FullAddressSchema,
  type IncludeText,
  type ItemError,
  identity,
  type LocatedSourcePart,
  locatedError,
  outlineElements,
  outlineStructure,
  sourceObjectRecord,
  structuredLocatedFailure,
} from '../structuredAnswers';
import { addressFields, failedEntry, refusalAnswer } from './answers';
import type { HeldText, OnceAnalyzer } from './codeAnalyzer';
import { shortRefsOf } from './shortRefs';
import type {
  CodeAnalyzer,
  ElementInterface,
  InterfaceAnswer,
  Located,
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
      'Omit for the standard outline. kinds: counts by type and include, the smallest answer. parts: flat elements with addresses, refs and interfaces, narrowed by element_types, element_name and parent. A view answers terse at every detail.',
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
  source_of: z
    .array(z.string())
    .optional()
    .describe(
      'Parts view: ADT element types whose source comes with the elements.',
    ),
};

/** The view and filters a call gave. */
export interface OutlineViewArgs {
  readonly view?: 'kinds' | 'parts' | undefined;
  readonly element_types?: readonly string[] | undefined;
  readonly element_name?: string | undefined;
  readonly parent?: string | undefined;
  readonly source_of?: readonly string[] | undefined;
}

/** The filters a call gave, by name: what `filter_without_parts` names. */
function filtersGiven(args: OutlineViewArgs): string[] {
  return [
    ...(args.element_types === undefined ? [] : ['element_types']),
    ...(args.element_name === undefined ? [] : ['element_name']),
    ...(args.parent === undefined ? [] : ['parent']),
    ...(args.source_of === undefined ? [] : ['source_of']),
  ];
}

/** `filter_without_parts` when a filter is given without `view: "parts"`, else `undefined`. */
export function filterRefusal(args: OutlineViewArgs): McpResult | undefined {
  const filters = filtersGiven(args);
  if (filters.length === 0 || args.view === 'parts') return undefined;
  return refusalAnswer({
    code: 'filter_without_parts',
    message: `${filters.join(', ')} ${args.source_of === undefined ? 'narrow' : 'shape'} the parts view: give view "parts" with them`,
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

/**
 * An interface entry as the answer carries it: its text with LF line ends,
 * as every source read answers it (`withLfLineEnds`); its lines are SAP's.
 */
function interfaceFields(value: ElementInterface): AnswerObject {
  if (value.kind === 'statement') {
    return {
      kind: 'statement',
      include: value.include,
      first_line: value.firstLine,
      last_line: value.lastLine,
      text: withLfLineEnds(value.text),
    };
  }
  const part = value.part;
  return {
    kind: 'definition',
    include: part.include,
    first_line: part.firstLine,
    last_line: part.lastLine,
    text: withLfLineEnds(linesOf(part.text, part.firstLine, part.lastLine)),
    shares: part.shares,
  };
}

/** An element of the `parts` view, before its interface's answer: its short ref (`shortRefs.ts`). */
function elementFields(
  element: OutlineElement,
  refOf: (element: OutlineElement) => string | undefined,
): AnswerObject {
  const ref = refOf(element);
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
    ...(ref === undefined ? {} : { ref }),
  };
}

export interface OutlineIndexArgs extends OutlineViewArgs {
  readonly limit?: number | undefined;
  readonly offset?: number | undefined;
}

/**
 * An element of the `index` view's text: its type and name; its scope only
 * when it has one; its include as the index into the answer's `includes`
 * (one include is named once, not on each of its elements); its lines;
 * `readable: false` when it cannot be read; `informational` with its reason
 * when it is one. A readable element is read by its short address — its type
 * and name — when no other element of the outline has both (`unique`), so it
 * carries nothing more; the others carry their `ref` (or, without one, their
 * address).
 */
function indexElementFields(
  element: OutlineElement,
  includeAt: (include: string) => number,
  unique: (element: OutlineElement) => boolean,
  refOf: (element: OutlineElement) => string | undefined,
): AnswerObject {
  const ref = refOf(element);
  return {
    type: element.type,
    name: element.name,
    ...(element.scope.length === 0 ? {} : { scope: [...element.scope] }),
    include: includeAt(element.include),
    ...(element.lines === undefined
      ? {}
      : { first_line: element.lines.first, last_line: element.lines.last }),
    ...(element.readable ? {} : { readable: false }),
    ...(element.informational === undefined
      ? {}
      : { informational: element.informational.reason }),
    ...(!element.readable || unique(element)
      ? {}
      : ref !== undefined
        ? { ref }
        : element.address === undefined
          ? {}
          : { address: addressFields(element.address) }),
  };
}

/** The key of an element's shortest address: its type and name. */
function shortAddressKey(element: OutlineElement): string {
  return JSON.stringify([element.type, element.name]);
}

/**
 * Whether an element's type and name name it alone among `elements`
 * (`GetSourcePart` resolves a short address only when it matches uniquely).
 */
function uniqueShortAddress(
  elements: readonly OutlineElement[],
): (element: OutlineElement) => boolean {
  const counts = new Map<string, number>();
  for (const element of elements) {
    const key = shortAddressKey(element);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return (element) => counts.get(shortAddressKey(element)) === 1;
}

/** How an element of the index is read: the one line the index answers it with. */
const INDEX_READ_WITH =
  'Read an element by targets [{address:{type,name}}]; an element listed with a ref by [{ref}] verbatim.';

/**
 * The requested index window over the filtered outline, without reading
 * interfaces. The index is a map to read from, so it says each thing once:
 * the text lists the window's includes once (`includes`), each element as
 * `indexElementFields` gives it, and how an element is read (`read_with`).
 * The structured answer is that same window under the outline's header —
 * one answer for both channels, never a larger copy. Measured on premise
 * (2026-12-14): a 271-element report index answered 95 KB of text and 137 KB
 * of structured content before, each element naming its include, its
 * address and a `ref` of that address (an event's `ref` lists every event of
 * the program); in the bench's direct replay (2026-12-17) the structured
 * index was still 3.8 times its text, each element naming its include and
 * its record identity.
 */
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
  const { errors, totals } = outlineElements(object, outline, window);
  const unique = uniqueShortAddress(outline.elements);
  const refOf = shortRefsOf(outline);
  const includes: string[] = [];
  const includeAt = (include: string): number => {
    const at = includes.indexOf(include);
    if (at >= 0) return at;
    includes.push(include);
    return includes.length - 1;
  };
  const listed = window.map((element) =>
    indexElementFields(element, includeAt, unique, refOf),
  );
  const page = {
    offset,
    ...(end < kept.length ? { next_offset: end } : {}),
    read_with: INDEX_READ_WITH,
    includes,
    elements: listed,
  };
  // One answer for both channels: the structured index is the text's
  // window, under the outline's header.
  const structured = outlineStructure({
    object: sourceObjectRecord(object),
    version,
    view: 'index',
    errors,
    totals: { ...totals, elements: kept.length },
    ...page,
  });
  return answered(
    { ...head, view: 'index', total: kept.length, ...page },
    structured,
  );
}

/**
 * The `parts` view of the kept elements, with the interfaces answered for
 * them; each readable element's ref is its short ref in `outline`
 * (`shortRefs.ts`), never the analyzer's, which repeats the address and,
 * for an event, the include's handler list.
 */
export function partsView(
  outline: SourceOutline,
  kept: readonly OutlineElement[],
  answered: InterfaceAnswer | undefined,
): AnswerObject {
  const refOf = shortRefsOf(outline);
  const byIndex = new Map(
    (answered?.elements ?? []).map((each) => [each.index, each]),
  );
  return {
    elements: kept.map((element, index) => {
      const fields = elementFields(element, refOf);
      const entry = byIndex.get(index);
      if (entry === undefined) return fields;
      const address = entry.address;
      const addressed =
        address === undefined
          ? {}
          : address.kind === 'ok'
            ? { address: addressFields(address.value.address) }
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

/** The element kinds whose interface is read from their own include: a program's parts by their statement, the rest by their definition. */
const DECLARED_KINDS: ReadonlySet<string> = new Set([
  'PU',
  'PM',
  'PL',
  'PN',
  'OM',
  'IO',
  'OCL',
  'OLD',
]);

/**
 * The includes the kept elements' interfaces and the sources of the types
 * `wanted` are read from, as far as the outline tells them; a local method's
 * is known only after its navigation.
 */
function includesRead(
  kept: readonly OutlineElement[],
  wanted: ReadonlySet<string>,
): string[] {
  return kept.flatMap(({ type, address }) => {
    if (address === undefined) return [];
    const kind = type.slice(type.indexOf('/') + 1);
    const statement = kind === 'PU' || kind === 'PM';
    const declared =
      DECLARED_KINDS.has(kind) && (statement || address.side === 'definition');
    return declared || wanted.has(type.toUpperCase()) ? [address.include] : [];
  });
}

/** An element whose source is asked, by its index in the view. */
interface WantedElement {
  readonly index: number;
  readonly target:
    | { address: z.infer<typeof FullAddressSchema> }
    | { ref: string };
}

/** Reads the sources of the elements asked, each under its index in the view. */
export type ElementSources = (
  analyzer: CodeAnalyzer,
  object: SourceObject,
  wanted: readonly WantedElement[],
  version: AdtReadVersion,
  outline: SourceOutline,
  heldText: (include: string) => HeldText | undefined,
) => Promise<
  Located<{
    parts: (
      | z.infer<typeof LocatedSourcePart>
      | z.infer<typeof ExpandedSourcePart>
    )[];
    errors: ItemError[];
    includes: z.infer<typeof IncludeText>[];
  }>
>;

/**
 * The source of every readable element of `source_of`'s types, beside the
 * view: `parts` and `part_errors`, or `source_refused` where none could be
 * read. A definition side is left out: its interface holds its text.
 */
async function elementSources(
  once: OnceAnalyzer,
  object: SourceObject,
  elements: ReturnType<typeof outlineElements>['elements'],
  wanted: ReadonlySet<string>,
  version: AdtReadVersion,
  outline: SourceOutline,
  read: ElementSources,
) {
  const targets = elements.flatMap(
    ({ type, readable, address, ref }, index): WantedElement[] => {
      if (!readable || ref === undefined || !wanted.has(type.toUpperCase()))
        return [];
      if (address === undefined) return [{ index, target: { ref } }];
      return address.side === 'definition'
        ? []
        : [{ index, target: { address } }];
    },
  );
  if (targets.length === 0)
    return { parts: [], part_errors: [], include_texts: [] };
  await once.together(
    targets.flatMap(({ target }) =>
      'address' in target ? [target.address.include] : [],
    ),
    version,
  );
  const sources = await read(
    once.analyzer,
    object,
    targets,
    version,
    outline,
    (include) => once.heldText(include, version),
  );
  return sources.kind === 'ok'
    ? {
        parts: sources.value.parts,
        part_errors: sources.value.errors,
        include_texts: sources.value.includes,
      }
    : {
        source_refused: locatedError(
          sources,
          identity(object.type, object.name),
        ),
      };
}

/**
 * The view asked, answered from the outline the analyzer read: `kinds` from
 * it alone; `parts` with each kept element's interface, by one `interfaces`
 * call (which sends nothing when no kept element has one), the includes it
 * reads read together before it; with `source_of`, the sources of those
 * types by `read`, over the same includes and navigations.
 */
export async function outlineViewAnswer(
  once: OnceAnalyzer,
  object: SourceObject,
  outline: SourceOutline,
  args: OutlineViewArgs & { readonly view: 'kinds' | 'parts' },
  version: AdtReadVersion,
  head: AnswerObject,
  read: ElementSources,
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
  const wanted = new Set(
    (args.source_of ?? []).map((type) => type.toUpperCase()),
  );
  await once.together(includesRead(kept, wanted), version);
  const interfaces = await once.analyzer.interfaces(object, kept, {
    version,
    outline,
  });
  if (interfaces.kind !== 'ok')
    return structuredLocatedFailure(
      interfaces,
      identity(object.type, object.name),
    );
  const projected = outlineElements(object, outline, kept, interfaces.value);
  const sources =
    args.source_of === undefined
      ? {}
      : await elementSources(
          once,
          object,
          projected.elements,
          wanted,
          version,
          outline,
          read,
        );
  const structured = outlineStructure({
    object: sourceObjectRecord(object),
    version,
    view: 'parts',
    ...projected,
    ...sources,
    totals: { ...projected.totals, elements: kept.length },
  });
  return answered(
    {
      ...head,
      view: 'parts',
      ...partsView(outline, kept, interfaces.value),
      ...sources,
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
