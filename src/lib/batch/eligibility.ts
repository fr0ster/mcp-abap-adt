/**
 * Which calls may be recorded into a communication batch: the table
 * `tools/batch-handlers.json`, read once, and nothing else.
 *
 * The one criterion (the owner, 2026-10-16): none of a recorded call's
 * requests needs another's answer — answers arrive only at the batch end, so a
 * handler that reads a first answer to build or decide a second request (a
 * create then its activation, a fallback after a `404`, a poll) cannot be
 * recorded; several requests sent together can. Long reads are judged the
 * same way. Every entry is proven by running its handler held open and
 * answered (`oneRequestPerEntry.test.ts`); a tool not listed, or a call whose
 * arguments no entry admits, is refused.
 *
 * An entry may narrow its tool with `when` — every rule must hold — and with
 * `connection: 'http'` when its one request holds only over HTTP (a package
 * lock over RFC opens an ABAP session of its own, outside the batch).
 */

import * as path from 'node:path';
import { isSourcelessName } from '../compact/sourceless.js';
import type { ToolArgs, ToolArgValue } from '../handlers/interfaces.js';
import { type JsonValue, jsonAt, jsonOf } from '../json';
import { argMember, isArgList } from '../toolArgValue';

/**
 * One condition on a named argument; an entry's `when` holds when all of them
 * do. With `field`, the argument is a list and `equals` / `notEquals` hold
 * for the member `field` of each of its entries (a list absent has none).
 * With `filled`, a blank text is none: a function module's blank group is
 * searched for as an absent one is. With `forTypes`, the rule binds a call of these `object_type`s alone.
 */
export type WhenRule = {
  argument: string;
  field?: string;
  equals?: string[];
  notEquals?: string[];
  present?: boolean;
  filled?: true;
  forTypes?: string[];
}[];

/**
 * The set an entry admits calls of: `compact` for compact batch mode
 * (`HandlerBatch`), `core` for the envelopes of the core and core-ro sets.
 */
export type BatchSet = 'compact' | 'core';

/** The sets an entry may name, in the order the page lists them. */
export const BATCH_SETS: readonly BatchSet[] = ['compact', 'core'];

/** One row of `tools/batch-handlers.json`. */
export interface BatchEntry {
  tool: string;
  /** The set whose calls of `tool` the entry admits. */
  set: BatchSet;
  /** `path#function`, from the repository root. */
  handler: string;
  /** The requests the call sends, in words. */
  sends: string;
  when?: WhenRule;
  connection?: 'http';
  /**
   * The entry's arguments in words, said in place of its rules where those
   * would name a word of form (a `part` called `fields`): what the call
   * reads, in ABAP's terms.
   */
  words?: string;
}

export type Eligibility =
  | { ok: true }
  | { ok: false; reason: 'not-listed' | 'arguments' | 'connection' };

/**
 * The table's place: `tools/` at the package root, three levels above this
 * module both in `src/lib/batch` and in `dist/lib/batch` (the package ships
 * the file, `package.json` `files`). The table is loaded by a `require` of
 * this same place written as a literal, so a bundler (the portable build's
 * single executable, which has no file beside its code) carries it inside.
 */
export const BATCH_HANDLERS_FILE = path.join(
  __dirname,
  '..',
  '..',
  '..',
  'tools',
  'batch-handlers.json',
);

let table: readonly BatchEntry[] | undefined;

/** A list of strings, or `undefined` when `value` is not one. */
function stringsOf(value: JsonValue): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const strings = value.filter((v): v is string => typeof v === 'string');
  return strings.length === value.length ? strings : undefined;
}

/** One `when` rule of a row, or `undefined` when `value` is not one. */
function whenRuleOf(value: JsonValue): WhenRule[number] | undefined {
  const argument = jsonAt(value, 'argument');
  if (typeof argument !== 'string') return undefined;
  const rule: WhenRule[number] = { argument };
  const field = jsonAt(value, 'field');
  if (field !== undefined) {
    if (typeof field !== 'string') return undefined;
    rule.field = field;
  }
  for (const name of ['equals', 'notEquals', 'forTypes'] as const) {
    const given = jsonAt(value, name);
    if (given === undefined) continue;
    const strings = stringsOf(given);
    if (strings === undefined) return undefined;
    rule[name] = strings;
  }
  const present = jsonAt(value, 'present');
  if (present !== undefined) {
    if (typeof present !== 'boolean') return undefined;
    rule.present = present;
  }
  const filled = jsonAt(value, 'filled');
  if (filled !== undefined) {
    if (filled !== true) return undefined;
    rule.filled = filled;
  }
  return rule;
}

/**
 * Row `at` of the table, read: the file is data, read as it is written —
 * a row this reading does not recognise stops the load with its index.
 */
export function batchEntryOf(value: JsonValue, at: number): BatchEntry {
  const malformed = () =>
    new Error(`tools/batch-handlers.json: row ${at} is malformed`);
  const tool = jsonAt(value, 'tool');
  const set = jsonAt(value, 'set');
  const handler = jsonAt(value, 'handler');
  const sends = jsonAt(value, 'sends');
  if (
    typeof tool !== 'string' ||
    (set !== 'compact' && set !== 'core') ||
    typeof handler !== 'string' ||
    typeof sends !== 'string'
  ) {
    throw malformed();
  }
  const entry: BatchEntry = { tool, set, handler, sends };
  const when = jsonAt(value, 'when');
  if (when !== undefined) {
    if (!Array.isArray(when)) throw malformed();
    const rules: WhenRule = [];
    for (const given of when) {
      const rule = whenRuleOf(given);
      if (rule === undefined) throw malformed();
      rules.push(rule);
    }
    entry.when = rules;
  }
  const connection = jsonAt(value, 'connection');
  if (connection !== undefined) {
    if (connection !== 'http') throw malformed();
    entry.connection = connection;
  }
  const words = jsonAt(value, 'words');
  if (words !== undefined) {
    if (typeof words !== 'string' || words.trim() === '') throw malformed();
    entry.words = words;
  }
  return entry;
}

/** The entries, in file order — loaded at the first use, then kept. */
function loadedEntries(): readonly BatchEntry[] {
  if (table === undefined) {
    // `BATCH_HANDLERS_FILE`, as a literal a bundler inlines.
    // The table, checked once as JSON: typed from here on.
    const file = jsonOf(require('../../../tools/batch-handlers.json'));
    if (!Array.isArray(file)) {
      throw new Error('tools/batch-handlers.json: the table is not a list');
    }
    table = file.map(batchEntryOf);
  }
  return table;
}

/** The entries of `set` naming `tool`, in file order. */
function entriesOf(tool: string, set: BatchSet): BatchEntry[] {
  return loadedEntries().filter(
    (entry) => entry.tool === tool && entry.set === set,
  );
}

/** Every entry of the table, in file order within each tool. */
export function batchEntries(): BatchEntry[] {
  const byTool = new Map<string, BatchEntry[]>();
  for (const entry of loadedEntries()) {
    const listed = byTool.get(entry.tool) ?? [];
    listed.push(entry);
    byTool.set(entry.tool, listed);
  }
  return [...byTool.values()].flat();
}

/**
 * What an absent argument reads as, per tool — the handler's own default:
 * `HandlerRead` reads `part ?? 'source'` (`metadata` for a type with no
 * source, `absentReadsAs` with the call's arguments), `RuntimeListFeeds`
 * `feed_type ?? 'descriptors'`, the unit-test start tools `runner ?? 'async'`.
 */
const ABSENT_READS_AS: Readonly<Record<string, Record<string, string>>> = {
  HandlerRead: { part: 'source' },
  GetFunctionModule: { part: 'source' },
  HandlerRun: { runner: 'async' },
  RunUnitTest: { runner: 'async' },
  RunProgramUnitTest: { runner: 'async' },
  RunFunctionGroupUnitTest: { runner: 'async' },
  RunFunctionModuleUnitTest: { runner: 'async' },
  RuntimeListFeeds: { feed_type: 'descriptors' },
};

/**
 * What `tool`'s absent `argument` reads as, or `undefined` when nothing is
 * assumed. With the call's `args`, `HandlerRead`'s `part` is its type's
 * (`defaultReadPart`): `metadata` for a type with no source.
 */
export function absentReadsAs(
  tool: string,
  argument: string,
  args?: ToolArgs,
): string | undefined {
  if (tool === 'HandlerRead' && argument === 'part' && args !== undefined) {
    const type = args.object_type;
    return typeof type === 'string' && isSourcelessName(type)
      ? 'metadata'
      : 'source';
  }
  return ABSENT_READS_AS[tool]?.[argument];
}

/** An argument's value as the rules compare it: a string or boolean, upper-cased. */
function compared(value: ToolArgValue): string | undefined {
  if (typeof value === 'string' || typeof value === 'boolean') {
    return String(value).toUpperCase();
  }
  return undefined;
}

/**
 * An argument as the call states it, read from the arguments before the
 * tool's schema. An empty list is no argument: the handlers dispatch on a
 * list only when it holds an entry (`HandlerWrite` activate's `objects: []` is its
 * single form).
 */
function statedArgument(args: ToolArgs, name: string): ToolArgValue {
  const given = args[name];
  return isArgList(given) && given.length === 0 ? undefined : given;
}

const among = (value: string | undefined, values: string[]) =>
  value !== undefined && values.some((v) => v.toUpperCase() === value);

/** Whether a compared value holds a rule's `equals` and `notEquals`. */
function valueHolds(
  rule: WhenRule[number],
  value: string | undefined,
): boolean {
  if (rule.equals !== undefined && !among(value, rule.equals)) {
    return false;
  }
  return !(rule.notEquals !== undefined && among(value, rule.notEquals));
}

/**
 * Whether every rule of `when` holds for `args`. An argument the call does
 * not state reads as its fallback (`ABSENT_READS_AS`).
 */
export function whenHolds(
  tool: string,
  when: WhenRule | undefined,
  args: ToolArgs,
): boolean {
  for (const rule of when ?? []) {
    if (
      rule.forTypes !== undefined &&
      !among(compared(args.object_type), rule.forTypes)
    ) {
      continue;
    }
    const stated = statedArgument(args, rule.argument);
    const given =
      rule.filled === true && typeof stated === 'string' && stated.trim() === ''
        ? undefined
        : stated;
    const assumed =
      given === undefined
        ? absentReadsAs(tool, rule.argument, args)
        : undefined;
    const present = given !== undefined || assumed !== undefined;
    if (rule.present !== undefined && present !== rule.present) {
      return false;
    }
    if (rule.field !== undefined) {
      const field = rule.field;
      const members = isArgList(given) ? given : [];
      if (
        !members.every((member) =>
          valueHolds(rule, compared(argMember(member, field))),
        )
      ) {
        return false;
      }
      continue;
    }
    const value =
      given === undefined ? assumed?.toUpperCase() : compared(given);
    if (!valueHolds(rule, value)) return false;
  }
  return true;
}

/**
 * The calls of `tool` that `set`'s entries record, in words grouped by the
 * argument that chooses the work: `part source, metadata; object_type
 * RUNTIME_PROFILE`, a value an entry records only with an argument given
 * named `<value> with <argument>`. Empty for a tool no entry names. Said by
 * a refusal of a call no entry admits, so the caller knows which it may
 * record instead.
 */
export function recordedForms(tool: string, set: BatchSet): string {
  const byArgument = new Map<string, string[]>();
  for (const entry of entriesOf(tool, set)) {
    const rules = entry.when ?? [];
    const chooser =
      rules.find(
        (rule) =>
          (rule.argument === 'action' || rule.argument === 'part') &&
          rule.field === undefined &&
          rule.equals !== undefined,
      ) ??
      rules.find(
        (rule) =>
          rule.argument === 'object_type' &&
          rule.field === undefined &&
          rule.equals !== undefined &&
          rule.equals.length > 0,
      );
    if (chooser?.equals === undefined) continue;
    const given = rules
      .filter(
        (rule) =>
          rule.present === true &&
          rule.field === undefined &&
          rule.forTypes === undefined,
      )
      .map((rule) => rule.argument);
    const forms = byArgument.get(chooser.argument) ?? [];
    for (const value of chooser.equals) {
      const form =
        given.length === 0 ? value : `${value} with ${given.join(', ')}`;
      if (!forms.includes(form)) forms.push(form);
    }
    byArgument.set(chooser.argument, forms);
  }
  return [...byArgument]
    .map(([argument, forms]) => `${argument} ${forms.join(', ')}`)
    .join('; ');
}

/**
 * Whether a call of `tool` of `set` with `args` over `connection` may be
 * recorded: some entry of that set naming the tool admits the arguments
 * and the connection. An entry of the other set admits nothing here.
 */
export function eligible(
  tool: string,
  args: ToolArgs,
  connection: 'http' | 'rfc',
  set: BatchSet,
): Eligibility {
  return admits(entriesOf(tool, set), tool, args, connection);
}

/**
 * Whether one of `entries` — the entries of one set naming `tool` — admits
 * a call with `args` over `connection` (`eligible`'s reading, for a given
 * list of entries).
 */
export function admits(
  entries: readonly BatchEntry[],
  tool: string,
  args: ToolArgs,
  connection: 'http' | 'rfc',
): Eligibility {
  if (entries.length === 0) return { ok: false, reason: 'not-listed' };
  const admitted = entries.filter((e) => whenHolds(tool, e.when, args));
  if (admitted.length === 0) return { ok: false, reason: 'arguments' };
  if (
    admitted.some(
      (e) => e.connection === undefined || e.connection === connection,
    )
  ) {
    return { ok: true };
  }
  return { ok: false, reason: 'connection' };
}
