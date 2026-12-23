/**
 * Where a script's answer goes: to the model whole when its JSON text is at
 * most the threshold, else its data to session resources and the model a
 * summary of it plus where the data went.
 *
 * A result of exactly the keys `summary` and `data` is split: the summary
 * stays, the data is stored. Any other result is unsplit: it is stored whole
 * and the model gets its shape. The store's bound per resource is unknown
 * here; a write the store refuses as too large is what splits the data into
 * consecutive groups of its top-level items (array elements, object
 * members), halved until each fits. An item the store refuses alone is named
 * and skipped. Any other refusal — or nothing stored at all — leaves the
 * answer whole, with a warning that says why: nothing is lost.
 */

import {
  RESOURCE_STORE_UNAVAILABLE_WORDS,
  type ServerRefusalCode,
  serverRefusalOf,
} from '../auth/serverRefusal';
import { isJsonObject, type JsonValue } from '../json';
import type { ResourceTools } from '../resources/port';

/**
 * The store's refusal of a write larger than one resource: the one refusal
 * that splits the data instead of stopping the storing.
 */
export const RESOURCE_TOO_LARGE: ServerRefusalCode = 'resource_too_large';

/** The store's refusal of a write: its code, and its words as the store gives them. */
export type StoreRefusal = {
  readonly code: ServerRefusalCode;
  readonly words: string;
};

/**
 * The write the run hands the placement: one part's JSON text and its
 * description, stored as a session resource of kind `transfer` (mime
 * `application/json`), answered with its URI or the store's refusal.
 */
export type AnswerWrite = (part: {
  text: string;
  description: string;
}) => Promise<{ uri: string } | { refusal: StoreRefusal }>;

/**
 * The write of an answer's parts over the resource tools `WriteResource`
 * uses (`resourceTools`, bound to the run's session key, so the store's
 * bound per resource holds): each part a session resource of kind
 * `transfer`, mime `application/json`. A refusal of the port or the store
 * is answered with its code and words; anything else thrown — an abort at
 * the host's shutdown — as `resource_store_unavailable`. No resource tools
 * (the host keeps no store): every write is refused so, nothing thrown.
 */
export function answerWriteOn(
  resources: ResourceTools | undefined,
): AnswerWrite {
  return async ({ text, description }) => {
    if (resources === undefined) return { refusal: STORE_UNAVAILABLE };
    try {
      const written = await resources.write({
        kind: 'transfer',
        scope: 'session',
        mime_type: 'application/json',
        text,
        description,
      });
      return { uri: written.uri };
    } catch (thrown) {
      return { refusal: serverRefusalOrUnavailable(thrown) };
    }
  };
}

/** The server's refusal `thrown` is, else `resource_store_unavailable` in its fixed words. */
function serverRefusalOrUnavailable(thrown: unknown): StoreRefusal {
  return serverRefusalOf(thrown) ?? STORE_UNAVAILABLE;
}

/** `resource_store_unavailable` in its fixed words. */
const STORE_UNAVAILABLE: StoreRefusal = {
  code: 'resource_store_unavailable',
  words: RESOURCE_STORE_UNAVAILABLE_WORDS,
};

/** A part of the answer that went to a resource: its URI and what it holds. */
export type StoredPart = { readonly uri: string; readonly holds: string };

/** The answer as placed: what the model gets, what was stored, and why it differs. */
export type PlacedAnswer = {
  readonly result: JsonValue;
  readonly stored: readonly StoredPart[];
  readonly warning?: string;
};

/** The UTF-8 bytes of `result`'s JSON text. */
export function answerBytes(result: JsonValue): number {
  return Buffer.byteLength(JSON.stringify(result), 'utf8');
}

/** `result` split into its summary and data: an object of exactly those two own keys. */
export function splitOf(
  result: JsonValue,
): { summary: JsonValue; data: JsonValue } | undefined {
  if (!isJsonObject(result)) return undefined;
  const keys = Object.keys(result);
  if (keys.length !== 2) return undefined;
  const summary = Object.hasOwn(result, 'summary') ? result.summary : undefined;
  const data = Object.hasOwn(result, 'data') ? result.data : undefined;
  if (summary === undefined || data === undefined) return undefined;
  return { summary, data };
}

/**
 * `result` placed by its size against `maxBytes`: whole when it fits, else
 * its data (or all of it, unsplit) written through `write`, the parts'
 * descriptions naming `script`.
 */
export async function placeAnswer(
  result: JsonValue,
  options: {
    readonly maxBytes: number;
    readonly write: AnswerWrite;
    readonly script: string;
  },
): Promise<PlacedAnswer> {
  const bytes = answerBytes(result);
  if (bytes <= options.maxBytes) return { result, stored: [] };
  const split = splitOf(result);
  const data = split === undefined ? result : split.data;
  const label = `${options.script} / ${split === undefined ? 'result' : 'data'}`;
  const outcome = await storeData(data, label, options.write);
  const stopped =
    'stopped' in outcome
      ? outcome.stopped
      : outcome.stored.length === 0
        ? outcome.refused[0]?.refusal
        : undefined;
  if ('stopped' in outcome || outcome.stored.length === 0) {
    const why =
      stopped === undefined ? 'the store answered nothing' : stopped.words;
    // Parts written before the refusal stay where they are: named, so no
    // resource of this answer is left unknown to the model.
    const written =
      outcome.stored.length === 0
        ? ''
        : `; the parts written before the refusal stay as resources: ${outcome.stored.map((part) => part.uri).join(', ')}`;
    return {
      result,
      stored: outcome.stored,
      warning: `the answer is ${bytes} bytes, larger than the threshold of ${options.maxBytes} bytes; storing it was refused (${why}), so it is given whole${written}`,
    };
  }
  const dataStored: { [key: string]: JsonValue } = {
    resources: outcome.stored.map((part) => ({
      uri: part.uri,
      holds: part.holds,
    })),
    bytes: answerBytes(data),
  };
  if (split === undefined) dataStored.shape = shapeOf(result);
  if (outcome.refused.length > 0) {
    dataStored.refused = outcome.refused.map((entry) => ({
      ...('key' in entry ? { key: entry.key } : { item: entry.item }),
      code: entry.refusal.code,
      refusal: entry.refusal.words,
    }));
  }
  if (split === undefined) {
    return { result: { data_stored: dataStored }, stored: outcome.stored };
  }
  const placed = {
    result: { summary: split.summary, data_stored: dataStored },
    stored: outcome.stored,
  };
  const summaryBytes = answerBytes(split.summary);
  if (summaryBytes <= options.maxBytes) return placed;
  return {
    ...placed,
    warning: `the summary alone is ${summaryBytes} bytes, larger than the threshold of ${options.maxBytes} bytes`,
  };
}

/**
 * An item the store refused alone: an array element by its place (from 1),
 * an object member by its key, and the store's refusal.
 */
type RefusedItem =
  | { readonly item: number; readonly refusal: StoreRefusal }
  | { readonly key: string; readonly refusal: StoreRefusal };

/** What storing the data came to: stopped by a refusal, or done. */
type StoreOutcome =
  | { readonly stored: StoredPart[]; readonly stopped: StoreRefusal }
  | { readonly stored: StoredPart[]; readonly refused: RefusedItem[] };

/** The data's top-level items, each as the JSON a group of them is built from. */
type Items =
  | { readonly kind: 'array'; readonly items: readonly JsonValue[] }
  | {
      readonly kind: 'object';
      readonly items: readonly (readonly [string, JsonValue])[];
    };

/** `data`'s top-level items, or `undefined` for a scalar. */
function itemsOf(data: JsonValue): Items | undefined {
  if (Array.isArray(data)) return { kind: 'array', items: data };
  if (isJsonObject(data))
    return { kind: 'object', items: Object.entries(data) };
  return undefined;
}

/** The JSON text of the items from `start` up to `end` (exclusive). */
function groupText(items: Items, start: number, end: number): string {
  if (items.kind === 'array') {
    return JSON.stringify(items.items.slice(start, end));
  }
  return JSON.stringify(Object.fromEntries(items.items.slice(start, end)));
}

/** What a part holds: the label, and for a container its range of items. */
function holdsOf(
  label: string,
  range: { readonly start: number; readonly end: number; readonly of: number },
): string {
  if (range.of === 0) return `${label}, no items`;
  return `${label}, items ${range.start + 1} to ${range.end} of ${range.of}`;
}

/**
 * `data` written whole, and on a too-large refusal of a container, as
 * consecutive groups of its items, each refused group halved until it fits.
 * Sequential, so the parts are listed in item order.
 */
async function storeData(
  data: JsonValue,
  label: string,
  write: AnswerWrite,
): Promise<StoreOutcome> {
  const stored: StoredPart[] = [];
  const refused: RefusedItem[] = [];
  const items = itemsOf(data);
  if (items === undefined) {
    const answer = await write({
      text: JSON.stringify(data),
      description: label,
    });
    if ('refusal' in answer) return { stored, stopped: answer.refusal };
    stored.push({ uri: answer.uri, holds: label });
    return { stored, refused };
  }
  const of = items.items.length;
  // Each entry a range still to write; the next range to write is the last.
  const pending: Array<{ readonly start: number; readonly end: number }> = [
    { start: 0, end: of },
  ];
  for (;;) {
    const range = pending.pop();
    if (range === undefined) return { stored, refused };
    const holds = holdsOf(label, { ...range, of });
    const answer = await write({
      text: groupText(items, range.start, range.end),
      description: holds,
    });
    if ('uri' in answer) {
      stored.push({ uri: answer.uri, holds });
      continue;
    }
    if (answer.refusal.code !== RESOURCE_TOO_LARGE) {
      return { stored, stopped: answer.refusal };
    }
    if (range.end - range.start <= 1) {
      const refusedItem = refusedAt(items, range.start, answer.refusal);
      if (refusedItem !== undefined) refused.push(refusedItem);
      continue;
    }
    const middle = range.start + Math.ceil((range.end - range.start) / 2);
    pending.push({ start: middle, end: range.end });
    pending.push({ start: range.start, end: middle });
  }
}

/** The item at `index` as refused: its place for an array, its key for an object. */
function refusedAt(
  items: Items,
  index: number,
  refusal: StoreRefusal,
): RefusedItem | undefined {
  if (items.kind === 'array') {
    return index < items.items.length
      ? { item: index + 1, refusal }
      : undefined;
  }
  const member = items.items[index];
  return member === undefined ? undefined : { key: member[0], refusal };
}

/** The JSON type of `value`, with an object's top-level keys or an array's length. */
function shapeOf(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return { type: 'array', length: value.length };
  if (isJsonObject(value)) return { type: 'object', keys: Object.keys(value) };
  if (value === null) return { type: 'null' };
  return { type: typeof value };
}
