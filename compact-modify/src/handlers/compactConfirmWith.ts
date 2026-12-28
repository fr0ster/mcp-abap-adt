/**
 * The full transport writes say how to confirm them, and what to do next,
 * by naming the full set's tools. Compact has none of them under those
 * names: the same reads are `HandlerRead` with `object_type: TRANSPORT`. So
 * the compact tools rewrite those sentences in the answer, and nothing
 * else — the full tools keep naming the full tools.
 */

import {
  isJsonObject,
  type JsonValue,
  jsonAt,
  jsonOf,
} from '@mcp-abap-adt/lib/compact-shared';

/** Each full tool an answer names, and the compact call that does the same. */
const COMPACT_CALLS: ReadonlyArray<readonly [string, string]> = [
  ['ReadTransportObjects', 'HandlerRead with object_type TRANSPORT'],
  [
    'ReadTransportActionLog',
    'HandlerRead with object_type TRANSPORT and part action_log',
  ],
  ['GetTransport', 'HandlerRead with object_type TRANSPORT and part metadata'],
  ['AddTransportObject', 'HandlerTransport with action add_object'],
];

/** The fields of an answer that hold a sentence of the server's own. */
const SENTENCES = ['confirm_with', 'note', 'read_back'] as const;

type Answer = { isError?: boolean; content?: { type: string; text: string }[] };

/** `sentence` with each full tool's name as its compact call. */
function inCompactWords(sentence: string): string {
  return COMPACT_CALLS.reduce(
    (text, [full, compact]) => text.replaceAll(full, compact),
    sentence,
  );
}

/** The sentences of `payload` that name a full tool, rewritten by field. */
function rewritten(payload: JsonValue): Record<string, JsonValue> {
  const changed: Record<string, JsonValue> = {};
  for (const field of SENTENCES) {
    const sentence = jsonAt(payload, field);
    if (typeof sentence !== 'string') continue;
    const words = inCompactWords(sentence);
    if (words !== sentence) changed[field] = words;
  }
  // A task left untyped says so beside the answer, whatever its level.
  const cleanup = jsonAt(payload, 'cleanup');
  const message = jsonAt(cleanup, 'message');
  if (
    cleanup !== undefined &&
    isJsonObject(cleanup) &&
    typeof message === 'string'
  ) {
    const words = inCompactWords(message);
    if (words !== message) changed.cleanup = { ...cleanup, message: words };
  }
  return changed;
}

/** `answer` with the full tools its own sentences name written as compact's calls. */
export function namingCompactTools<T extends Answer>(answer: T): T {
  // A refused step after a write that landed is an error at raw, its note
  // beside SAP's answers: so an error's own sentences are rewritten too.
  if (!answer.content) return answer;
  const content = answer.content.map((part) => {
    if (part.type !== 'text') return part;
    const payload = jsonOf(part.text);
    if (payload === undefined || !isJsonObject(payload)) return part;
    const changed = rewritten(payload);
    return Object.keys(changed).length === 0
      ? part
      : { ...part, text: JSON.stringify({ ...payload, ...changed }) };
  });
  return { ...answer, content };
}
