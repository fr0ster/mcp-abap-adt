/**
 * A part of a resource, as ReadResource answers it when asked for one: the
 * resource's outline (its parts and their sizes) instead of its text, or one
 * part — a JSON member by its path, a list's items kept by a field, a range
 * of items or of a text's lines. Without a selection the read answers the
 * whole text, as before: nothing is ever cut from a read asked whole.
 *
 * A selected answer says first what it holds (`selected`: what was taken, of
 * how many), so a part is never read as the whole. A selection that does
 * not apply to the resource — a path that is not in it, `where` on what is
 * not a list — is answered with words that say why; nothing is guessed.
 */

import {
  isJsonObject,
  type JsonObject,
  type JsonValue,
  parseJson,
} from '../json';
import type { ReadResourceRecord } from './port';

/** A value `where.equals` compares a field with: a JSON scalar. */
export type JsonScalar = string | number | boolean | null;

/** Which items of a list a read keeps: those whose `field` equals one of `equals`, or holds `contains`. */
export interface ItemFilter {
  readonly field: string;
  readonly equals?: readonly JsonScalar[] | undefined;
  readonly contains?: string | undefined;
}

/** What ReadResource is asked for beside the URI. */
export interface ResourceSelection {
  readonly outline?: boolean | undefined;
  readonly path?: readonly string[] | undefined;
  readonly where?: ItemFilter | undefined;
  readonly from?: number | undefined;
  readonly to?: number | undefined;
}

/** What a selected read adds to the resource's reference: its outline, or a part and what it is. */
export type SelectedPart =
  | { readonly outline: JsonObject }
  | { readonly selected: JsonObject; readonly json: JsonValue }
  | { readonly selected: JsonObject; readonly text: string };

/** A selection the resource cannot answer: the words say why. */
export type SelectionRefusal = { readonly refused: string };

/** Whether anything beside the URI was asked for. */
export function isSelection(selection: ResourceSelection): boolean {
  return (
    selection.outline === true ||
    selection.path !== undefined ||
    selection.where !== undefined ||
    selection.from !== undefined ||
    selection.to !== undefined
  );
}

/** Whether a MIME type names JSON: `application/json` or a `+json` type. */
function isJsonMime(mime: string): boolean {
  const type = mime.split(';')[0]?.trim().toLowerCase() ?? '';
  return type === 'application/json' || type.endsWith('+json');
}

/** The resource's text as JSON, when its MIME type names JSON and the text is JSON. */
function jsonText(record: ReadResourceRecord): JsonValue | undefined {
  return isJsonMime(record.mime_type) ? parseJson(record.text) : undefined;
}

/** The UTF-8 bytes of `value`'s JSON text. */
function jsonBytes(value: JsonValue): number {
  return Buffer.byteLength(JSON.stringify(value), 'utf8');
}

/** A JSON value's type in the outline: `object`, `array`, `string`, `number`, `boolean` or `null`. */
function typeOf(value: JsonValue): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

/** The fields the object items of a list carry, each once, in the order first seen. */
function fieldsOf(items: readonly JsonValue[]): string[] {
  const fields = new Set<string>();
  for (const item of items) {
    if (isJsonObject(item))
      for (const key of Object.keys(item)) fields.add(key);
  }
  return [...fields];
}

/** One value in the outline: its type and size, a list's items and fields, an object's keys. */
function outlineOf(value: JsonValue): JsonObject {
  const entry: JsonObject = { type: typeOf(value), bytes: jsonBytes(value) };
  if (Array.isArray(value)) {
    entry.items = value.length;
    const fields = fieldsOf(value);
    if (fields.length > 0) entry.fields = fields;
  } else if (isJsonObject(value)) {
    entry.keys = Object.keys(value);
  }
  return entry;
}

/** A JSON resource's outline: the root's, and for an object each member's. */
function jsonOutline(value: JsonValue): JsonObject {
  const root = outlineOf(value);
  if (!isJsonObject(value)) return root;
  const { keys: _keys, ...rest } = root;
  return {
    ...rest,
    members: Object.entries(value).map(([key, member]) => ({
      key,
      ...outlineOf(member),
    })),
  };
}

/** A text's lines, split at each line feed. */
function linesOf(text: string): string[] {
  return text.split('\n');
}

/** A text resource's outline: its lines, and each heading line (`# …`) with its number. */
function textOutline(text: string): JsonObject {
  const lines = linesOf(text);
  const starts: number[] = [];
  lines.forEach((line, index) => {
    if (line.startsWith('# ')) starts.push(index);
  });
  // Each section runs from its heading to the line before the next one (the
  // last to the text's end): `to` and `lines` let a section be read by its
  // range and chosen by its size.
  const headings: JsonObject[] = starts.map((start, i) => {
    const end = starts[i + 1] ?? lines.length;
    return {
      line: start + 1,
      to: end,
      lines: end - start,
      text: lines[start] ?? '',
    };
  });
  return {
    type: 'text',
    bytes: Buffer.byteLength(text, 'utf8'),
    lines: lines.length,
    ...(headings.length > 0 ? { headings } : {}),
  };
}

/** The member at `path`: an object's own member by its key, a list's item by its place from 0. */
function memberAt(
  value: JsonValue,
  path: readonly string[],
): JsonValue | undefined {
  let node: JsonValue = value;
  for (const step of path) {
    if (Array.isArray(node)) {
      const index = Number(step);
      if (!Number.isSafeInteger(index) || String(index) !== step) {
        return undefined;
      }
      const item: JsonValue | undefined = node[index];
      if (item === undefined) return undefined;
      node = item;
    } else if (isJsonObject(node) && Object.hasOwn(node, step)) {
      const member: JsonValue | undefined = node[step];
      if (member === undefined) return undefined;
      node = member;
    } else {
      return undefined;
    }
  }
  return node;
}

/** Whether `item` passes `filter`: its field equals one of the values, or is a string holding the text (case ignored). */
function passes(item: JsonValue, filter: ItemFilter): boolean {
  if (!isJsonObject(item) || !Object.hasOwn(item, filter.field)) return false;
  const value = item[filter.field];
  if (filter.equals !== undefined) {
    return filter.equals.some((each) => each === value);
  }
  if (filter.contains !== undefined) {
    return (
      typeof value === 'string' &&
      value.toLowerCase().includes(filter.contains.toLowerCase())
    );
  }
  return false;
}

/**
 * Why `where` cannot be applied to `items`, or `undefined` when it can: an
 * item that is not an object (`where` compares an object's field), or a
 * field no item carries — a misspelt field would else read as no such
 * items; the fields the items do carry are named. An empty list fits.
 */
function whereUnfit(
  items: readonly JsonValue[],
  field: string,
): string | undefined {
  const index = items.findIndex((item) => !isJsonObject(item));
  const odd = items[index];
  if (odd !== undefined) {
    return `where compares a field of each item, and item ${index} of the list is ${typeOf(odd)}, not an object`;
  }
  if (items.length === 0) return undefined;
  if (items.some((item) => isJsonObject(item) && Object.hasOwn(item, field))) {
    return undefined;
  }
  return `no item of the list carries the field ${JSON.stringify(field)}; its items carry ${JSON.stringify(fieldsOf(items))}`;
}

/** The range `from`..`to` (from 1, both included) over `count` entries, as answered. */
function rangeOf(
  count: number,
  from: number | undefined,
  to: number | undefined,
): { readonly start: number; readonly end: number } {
  const start = Math.max((from ?? 1) - 1, 0);
  const end = Math.min(to ?? count, count);
  return { start, end: Math.max(end, start) };
}

/** What a range answered: its first and last place (from 1) and how many; none: `0` alone. */
function answered(range: {
  readonly start: number;
  readonly end: number;
}): JsonObject {
  const count = range.end - range.start;
  return count === 0
    ? { answered: 0 }
    : { from: range.start + 1, to: range.end, answered: count };
}

/**
 * `selection` read from `record`: its outline, or the part asked for, or
 * the words of why the resource cannot answer it. Called only with a
 * selection (`isSelection`).
 */
export function selectPart(
  record: ReadResourceRecord,
  selection: ResourceSelection,
): SelectedPart | SelectionRefusal {
  const { outline, path, where, from, to } = selection;
  if (
    outline === true &&
    (path !== undefined ||
      where !== undefined ||
      from !== undefined ||
      to !== undefined)
  ) {
    return {
      refused:
        'outline is read alone: give it without path, where, from and to',
    };
  }
  if (from !== undefined && to !== undefined && to < from) {
    return { refused: `to (${to}) is before from (${from})` };
  }
  const json = jsonText(record);
  if (json === undefined) {
    if (outline === true) return { outline: textOutline(record.text) };
    if (path !== undefined || where !== undefined) {
      return {
        refused: `path and where read a JSON resource; this one is ${record.mime_type} text: from and to take its lines`,
      };
    }
    const lines = linesOf(record.text);
    const range = rangeOf(lines.length, from, to);
    return {
      selected: { lines: lines.length, ...answered(range) },
      text: lines.slice(range.start, range.end).join('\n'),
    };
  }
  if (outline === true) return { outline: jsonOutline(json) };
  const node = path === undefined ? json : memberAt(json, path);
  if (node === undefined) {
    return {
      refused: `the resource has no member at path ${JSON.stringify(path)}: its outline (outline: true) names its members`,
    };
  }
  const at = path === undefined ? {} : { path: [...path] };
  if (where === undefined && from === undefined && to === undefined) {
    return { selected: { ...at, bytes: jsonBytes(node) }, json: node };
  }
  if (!Array.isArray(node)) {
    return {
      refused: `where, from and to select a list's items; the member at ${path === undefined ? 'the root' : `path ${JSON.stringify(path)}`} is ${typeOf(node)}`,
    };
  }
  if (where !== undefined) {
    const unfit = whereUnfit(node, where.field);
    if (unfit !== undefined) return { refused: unfit };
  }
  const kept =
    where === undefined ? node : node.filter((item) => passes(item, where));
  const range = rangeOf(kept.length, from, to);
  const items = kept.slice(range.start, range.end);
  return {
    selected: {
      ...at,
      items: node.length,
      ...(where === undefined
        ? {}
        : { where: whereOf(where), matched: kept.length }),
      ...answered(range),
      bytes: jsonBytes(items),
    },
    json: items,
  };
}

/** `where` as the answer repeats it. */
function whereOf(filter: ItemFilter): JsonObject {
  return {
    field: filter.field,
    ...(filter.equals !== undefined ? { equals: [...filter.equals] } : {}),
    ...(filter.contains !== undefined ? { contains: filter.contains } : {}),
  };
}
