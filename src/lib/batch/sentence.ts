/**
 * The one sentence every tool's description but a batch tool's ends with (spec §3, "Wording"): appended at registration
 * (`BaseMcpServer.registerHandlers`, and a registry's own tools through its
 * `registerTool`), so no handler file carries it.
 *
 * Which sentence a tool gets is read from the eligibility table alone
 * (`tools/batch-handlers.json`): a tool every call of which is recorded, a
 * tool recorded only for some arguments (the table's `when` and
 * `connection`, rendered into words), or a tool that runs outside batch
 * mode. The words name no batch tool, so every set uses the same ones.
 *
 * Given the fields of the schema the tool is served with, the sentence names
 * only the values that schema offers: the schema already follows the variant,
 * the profile and the restrictions, so nothing here reads them again.
 */
import { SOURCELESS } from '../compact/sourceless.js';
import type { ToolFields } from '../schemaFields.js';
import {
  absentReadsAs,
  type BatchEntry,
  type BatchSet,
  batchEntries,
  type WhenRule,
} from './eligibility';

/**
 * The sentence of a tool every call of which is recorded (spec §3). The
 * same words serve every set: they name no batch tool.
 */
export const RECORDABLE_SENTENCE =
  'Recordable: in batch mode a call is recorded under the next number, and its answer comes back under that number after the batch ends.';

/** The sentence of a tool recorded only for some arguments, `when` in words. */
export function recordableWhenSentence(when: string): string {
  return `When ${when}, recordable: in batch mode a call is recorded under the next number, and its answer comes back under that number after the batch ends.`;
}

/**
 * The sentence of every other tool: one whose request depends on another's
 * answer, one that sends no request, works on a connection of its own (the
 * debugger) or on none (the background-run and leftover-session tools), and
 * a registry's own tool.
 */
export const OUTSIDE_BATCH_SENTENCE = 'Runs outside batch mode.';

const listed = (values: readonly string[]): string =>
  values.length === 1 ? values[0] : values.join(', ');

/**
 * Of `values`, those the argument offers in the served schema; all of them
 * where no schema is given or the argument lists no values (a free text).
 */
function offeredOf<T extends string>(
  values: readonly T[],
  argument: string,
  member: string | undefined,
  fields: ToolFields | undefined,
): readonly T[] {
  const offered = fields?.values(argument, member) ?? [];
  if (offered.length === 0) return values;
  const named = new Set(offered.map((value) => value.toUpperCase()));
  return values.filter((value) => named.has(value.toUpperCase()));
}

/**
 * `entry` with the values the served schema offers: `undefined` where a rule
 * asks for a value it offers none of, or for an argument it does not take, so
 * no call the caller can make is admitted, and where a rule excludes every
 * value it offers (the table excludes values of arguments a call of its form
 * always gives); a rule that only excludes what it does not offer falls away.
 */
function servedEntry(
  entry: BatchEntry,
  fields: ToolFields | undefined,
): BatchEntry | undefined {
  if (fields === undefined || entry.when === undefined) return entry;
  const when: WhenRule = [];
  for (const { equals, notEquals, forTypes, ...rule } of entry.when) {
    // A rule for types the schema does not offer binds no call.
    const bound =
      forTypes && offeredOf(forTypes, 'object_type', undefined, fields);
    if (bound?.length === 0) continue;
    if (!fields.has(rule.argument)) {
      if (equals !== undefined || rule.present === true) return undefined;
      continue;
    }
    // A list whose entries cannot be named is never given.
    if (rule.field !== undefined && !fields.has(rule.argument, rule.field)) {
      return undefined;
    }
    const among = (values: readonly string[]) => [
      ...offeredOf(values, rule.argument, rule.field, fields),
    ];
    const asked = equals === undefined ? undefined : among(equals);
    if (asked?.length === 0) return undefined;
    const excluded = notEquals === undefined ? [] : among(notEquals);
    const out = new Set(excluded.map((value) => value.toUpperCase()));
    const offered = fields.values(rule.argument, rule.field);
    if (
      offered.length > 0 &&
      offered.every((value) => out.has(value.toUpperCase()))
    ) {
      return undefined;
    }
    if (
      asked === undefined &&
      excluded.length === 0 &&
      rule.present === undefined
    ) {
      continue;
    }
    when.push({
      ...rule,
      ...(bound === undefined ? {} : { forTypes: [...bound] }),
      ...(asked === undefined ? {} : { equals: asked }),
      ...(excluded.length === 0 ? {} : { notEquals: excluded }),
    });
  }
  return { ...entry, when };
}

/** The entries `tool`'s sentence names in `set`, each as the served schema leaves it. */
function servedEntries(
  tool: string,
  set: BatchSet,
  fields: ToolFields | undefined,
): BatchEntry[] {
  return batchEntries()
    .filter((entry) => entry.tool === tool && entry.set === set)
    .flatMap((entry) => servedEntry(entry, fields) ?? []);
}

/**
 * The words saying that an absent argument reads as one of `values`:
 * `HandlerGet`'s absent `part` reads as `metadata` for a type with no source
 * (`defaultReadPart`) and as `source` for every other type. Of those types
 * the words name the ones the entry records.
 */
function absentWords(
  { tool, when }: BatchEntry,
  name: string,
  values: readonly string[],
  fields: ToolFields | undefined,
): string {
  const named = (value: string): boolean =>
    values.some((v) => v.toUpperCase() === value.toUpperCase());
  if (tool === 'HandlerGet' && name === 'part' && named('metadata')) {
    const recorded = when?.find(
      ({ argument }) => argument === 'object_type',
    )?.equals;
    const types = offeredOf(
      [...SOURCELESS],
      'object_type',
      undefined,
      fields,
    ).filter((type) => recorded === undefined || recorded.includes(type));
    return types.length === 0
      ? ''
      : ` (absent reads as metadata for ${listed(types)})`;
  }
  const absent = absentReadsAs(tool, name);
  return absent !== undefined && named(absent)
    ? ` (absent reads as ${absent})`
    : '';
}

/** One rule of an entry, in words. */
function ruleWords(
  entry: BatchEntry,
  rule: WhenRule[number],
  fields: ToolFields | undefined,
): string[] {
  const words: string[] = [];
  if (rule.forTypes !== undefined) {
    const types = listed(rule.forTypes);
    return [
      rule.orIn === undefined
        ? `a ${types}, if read, is named with ${rule.argument}`
        : `a ${types}, if read, is named GROUP|MODULE or with ${rule.argument}`,
    ];
  }
  const name =
    rule.field === undefined
      ? rule.argument
      : `the ${rule.field} of every ${rule.argument} item`;
  if (rule.present === true) words.push(`${name} is given`);
  if (rule.present === false) words.push(`${name} is absent`);
  if (rule.equals !== undefined) {
    const fallback = absentWords(entry, name, rule.equals, fields);
    words.push(
      rule.equals.length === 1
        ? `${name} is ${rule.equals[0]}${fallback}`
        : `${name} is one of ${listed(rule.equals)}${fallback}`,
    );
  }
  if (rule.notEquals !== undefined) {
    words.push(
      rule.notEquals.length === 1
        ? `${name} is any value but ${rule.notEquals[0]}`
        : `${name} is any value but ${listed(rule.notEquals)}`,
    );
  }
  return words;
}

/**
 * One entry's arguments and connection, in words — `''` for an entry that
 * admits every call (the eligibility page renders the table with it); an
 * entry's own `words` in place of its rules where it gives them.
 */
export function entryWords(entry: BatchEntry, fields?: ToolFields): string {
  const rules =
    entry.words === undefined
      ? (entry.when ?? []).flatMap((rule) => ruleWords(entry, rule, fields))
      : [entry.words];
  if (entry.connection === 'http') rules.push('the connection is HTTP');
  return rules.join(' and ');
}

/**
 * The sentence `tool`'s description ends with: recordable for every call,
 * recordable for some arguments (which, from its entries, in words), or —
 * for a tool the eligibility table does not list, or none of whose calls
 * `fields`, those of the schema it is served with, lets a caller record —
 * run outside batch mode.
 */
export function batchSentence(tool: string, fields?: ToolFields): string {
  const entries = servedEntries(tool, 'compact', fields);
  if (entries.length === 0) return OUTSIDE_BATCH_SENTENCE;
  return entries.some(admitsEvery)
    ? RECORDABLE_SENTENCE
    : recordableWhenSentence(formsOf(entries, fields));
}

/** Whether `entry` admits every call of its tool. */
const admitsEvery = ({ when, connection }: BatchEntry): boolean =>
  (when === undefined || when.length === 0) && connection === undefined;

/** The forms `entries` admit, in words. */
const formsOf = (
  entries: readonly BatchEntry[],
  fields: ToolFields | undefined,
): string => entries.map((entry) => entryWords(entry, fields)).join('; or ');

/** `description` with `tool`'s batch sentence appended. */
export function withBatchSentence(
  description: string,
  tool: string,
  fields?: ToolFields,
): string {
  const sentence = batchSentence(tool, fields);
  const trimmed = description.trimEnd();
  return trimmed.length === 0 ? sentence : `${trimmed} ${sentence}`;
}

/**
 * The sentence of a core tool every call of which an envelope records
 * (spec §5.1): with `envelope_handle`, the call is recorded, not sent.
 */
export const ENVELOPE_SENTENCE =
  'With envelope_handle, records the call under the next number for later execution; its result comes back with the others.';

/** The envelope sentence of a core tool recorded only for some arguments, `when` in words. */
export function envelopeWhenSentence(when: string): string {
  return `When ${when}, with envelope_handle, records the call under the next number for later execution; its result comes back with the others.`;
}

/**
 * The envelope sentence `tool`'s description ends with: from its core
 * entries, the always form or the "When …" form; `undefined` for a tool no
 * core entry names — a core tool an envelope does not record carries none —
 * and where `fields`, those of the schema it is served with, leaves none.
 */
export function envelopeSentence(
  tool: string,
  fields?: ToolFields,
): string | undefined {
  return envelopeSentenceOf(servedEntries(tool, 'core', fields), fields);
}

/** The envelope sentence of the core entries of one tool, `undefined` for none. */
export function envelopeSentenceOf(
  entries: readonly BatchEntry[],
  fields?: ToolFields,
): string | undefined {
  if (entries.length === 0) return undefined;
  return entries.some(admitsEvery)
    ? ENVELOPE_SENTENCE
    : envelopeWhenSentence(formsOf(entries, fields));
}
