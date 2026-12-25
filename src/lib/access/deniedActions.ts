/**
 * The deny grammar (spec §2.1): an entry names a tool (`DeleteClass`), a
 * prefix of tool names (`Delete*`), one value of a tool's dispatching
 * argument or one ADT type code (`HandlerDelete.CLASS`,
 * `HandlerActivate.CLAS/OC`), or a prefix of those (`HandlerDebugSession.get*`).
 * A second value narrows the first to a pair: an action of a type
 * (`HandlerLock.unlock.CLASS`) or a part of a type (`HandlerGet.CLASS.source`),
 * with `*` on the last segment (`HandlerLock.unlock.*`). Segments are split
 * on `.` only, so a code holding `/` is one value. Tool names and values
 * are matched exactly, case included. Plain code, no
 * regular expression.
 */
import { ParameterRefusal } from '../config/authParameters.js';
import type { BinaryFamily } from '../config/binaries.js';
import { isScriptRunTool } from '../scriptRuns/tools.js';

/** One parsed deny entry. */
export interface DeniedEntry {
  /** The entry as configured. */
  readonly text: string;
  /** The tool name, or the prefix of tool names when `toolIsPrefix`. */
  readonly tool: string;
  readonly toolIsPrefix: boolean;
  /** The value (or its prefix when `valueIsPrefix`); `undefined` for a tool entry. */
  readonly value: string | undefined;
  readonly valueIsPrefix: boolean;
  /**
   * The second value (or its prefix when `secondIsPrefix`) of a two-value
   * entry; absent from every entry that names fewer.
   */
  readonly second?: string;
  readonly secondIsPrefix?: boolean;
}

/**
 * The 23.x unlock tool, now HandlerLock's action unlock: an entry naming it
 * (`HandlerUnlock`, a prefix of it) denies that action.
 */
export const UNLOCK_TOOL = 'HandlerUnlock';

/**
 * A name that left. `family` says where it is refused: `all`, by every
 * start; `compact`, only by a compact start (under core the same name is
 * a valid tool). `kind`: `moved` names where it went (`now`, one entry or
 * several); `removed` names what reads the same facts now (`now` is those
 * words, one string).
 */
export interface LeftName {
  readonly old: string;
  readonly now: readonly string[];
  readonly family: 'compact' | 'all';
  readonly kind: 'moved' | 'removed';
}

/**
 * The tools, and the values of a tool, that left for an action of another
 * one, or left with nothing in their place. An entry of any restriction
 * list that still names one stops the start with that entry, so no list
 * goes on without what it stated. A moved name is matched by prefix too;
 * a removed one only exactly. A later rename is one more line.
 */
export const LEFT: readonly LeftName[] = [
  {
    old: 'HandlerTransportCreate',
    now: ['HandlerTransport.create_request'],
    family: 'all',
    kind: 'moved',
  },
  {
    old: 'HandlerTransportMoveObjects',
    now: ['HandlerTransport.move_objects'],
    family: 'all',
    kind: 'moved',
  },
  {
    old: 'HandlerTransportSortAndCompress',
    now: ['HandlerTransport.sort_and_compress'],
    family: 'all',
    kind: 'moved',
  },
  {
    old: 'HandlerCreate.TRANSPORT',
    now: ['HandlerTransport.create_request'],
    family: 'all',
    kind: 'moved',
  },
  {
    old: 'HandlerDumpList',
    now: ['HandlerFeed.list'],
    family: 'all',
    kind: 'moved',
  },
  {
    old: 'HandlerDumpView',
    now: ['HandlerFeed.view'],
    family: 'all',
    kind: 'moved',
  },
  {
    old: 'GetIncludesList',
    now: [
      "GetObjectOutline lists a program's includes (elements of type PROG/I), then GetInclude or GetSourcePart reads one",
    ],
    family: 'all',
    kind: 'removed',
  },
  {
    old: 'HandlerRepository.include_tree',
    now: [
      "HandlerGetPartial lists a program's includes in its outline (elements of type PROG/I), then reads one",
    ],
    family: 'all',
    kind: 'removed',
  },
];

/** The row `entry` names exactly, when the row is a removed one. */
function removedFor(
  entry: DeniedEntry,
  table: readonly LeftName[],
  families: readonly LeftName['family'][],
): LeftName | undefined {
  if (entry.toolIsPrefix || entry.valueIsPrefix) return undefined;
  const named =
    entry.value === undefined ? entry.tool : `${entry.tool}.${entry.value}`;
  return table.find(
    (row) =>
      row.kind === 'removed' &&
      families.includes(row.family) &&
      row.old === named,
  );
}

/**
 * The moved row `entry` names: the name itself, or a prefix that covers it
 * and not the tool it went to (`HandlerTransport*` still covers
 * `HandlerTransport`). A value prefix is left alone: what it covered was
 * served under another name beside it. Of several replacements, one
 * covered tool covers the row.
 */
function movedTo(
  entry: DeniedEntry,
  table: readonly LeftName[],
  families: readonly LeftName['family'][],
): LeftName | undefined {
  return table.find((row) => {
    if (row.kind !== 'moved' || !families.includes(row.family)) return false;
    const [tool = '', value] = row.old.split('.');
    const nowTools = row.now.map((now) => now.split('.')[0] ?? '');
    return value === undefined
      ? namesText(entry.tool, entry.toolIsPrefix, tool) &&
          !(
            entry.toolIsPrefix &&
            nowTools.some((nowTool) => namesText(entry.tool, true, nowTool))
          )
      : entry.tool === tool && !entry.valueIsPrefix && entry.value === value;
  });
}

/** The words that refuse `entry` for the row it names. */
function leftWords(row: LeftName): string {
  if (row.kind === 'removed') {
    return `${row.old} was removed in 26.6.0: ${row.now.join('; ')}`;
  }
  const [only, ...more] = row.now;
  if (only !== undefined && more.length === 0) {
    const [tool = '', action = ''] = only.split('.');
    return `${row.old} is ${tool}'s action ${action} since 26.6.0: write ${only}`;
  }
  return `${row.old} moved since 26.6.0: write one of ${row.now.join(', ')}`;
}

/** A list of entries a start holds, and where it stands (the form that names it). */
export interface NamedEntries {
  readonly form: string;
  readonly entries: readonly DeniedEntry[];
}

/**
 * The first entry of `lists` that names a name left for a compact start
 * (a row of family `compact`), as its refusal naming the list it stands
 * in; `undefined` for core, under which the name is a valid tool. Entries
 * that name a row of family `all` never get here: parsing refused them.
 * Called where the set kind is known, at the start.
 */
export function refusedUnderFamily(
  lists: readonly NamedEntries[],
  family: BinaryFamily,
  table: readonly LeftName[] = LEFT,
): ParameterRefusal | undefined {
  if (family !== 'compact') return undefined;
  for (const { form, entries } of lists) {
    for (const entry of entries) {
      const row =
        removedFor(entry, table, ['compact']) ??
        movedTo(entry, table, ['compact']);
      if (row !== undefined) return refused(form, entry.text, leftWords(row));
    }
  }
  return undefined;
}

/** The denied actions of a start: none when nothing is configured. */
export type DeniedActions = readonly DeniedEntry[];

/** One parsed grant, always an exact tool or action name. */
export interface AllowedEntry extends DeniedEntry {
  readonly toolIsPrefix: false;
  readonly valueIsPrefix: false;
}

/** Explicit grants and the decision for actions that match no rule. */
export interface ToolActionPolicy {
  readonly allowedActions?: readonly AllowedEntry[];
  readonly defaultAction?: 'allow' | 'deny';
  /** Hidden from the model, callable from scripts: the deny grammar. */
  readonly scriptOnlyActions?: DeniedActions | undefined;
}

function isLetterOrDigit(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122)
  );
}

/** Whether every character of `text` is an ASCII letter or digit. */
function lettersAndDigits(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    if (!isLetterOrDigit(text.charCodeAt(i))) return false;
  }
  return true;
}

/** Whether every character of `text` is an ASCII letter, digit, `_` or `/`. */
function valueCharacters(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (!isLetterOrDigit(code) && code !== 95 && code !== 47) return false;
  }
  return true;
}

function refused(name: string, text: string, why: string): ParameterRefusal {
  return new ParameterRefusal(`Invalid ${name} entry "${text}": ${why}`);
}

/** `text` without a last `*`, and whether it had one. */
function withoutStar(text: string): { body: string; prefix: boolean } {
  return text.endsWith('*')
    ? { body: text.slice(0, -1), prefix: true }
    : { body: text, prefix: false };
}

/**
 * One deny entry, as given in the form `name` (`--deny-actions`,
 * `MCP_DENY_ACTIONS`, `restrictions.deny-actions (config file)`); throws a
 * `ParameterRefusal` naming that form for a malformed one.
 */
export function parseDeniedEntry(text: string, name: string): DeniedEntry {
  return parseDeniedEntryIn(text, name, LEFT);
}

/**
 * {@link parseDeniedEntry} over `table`: the rows of family `all` refuse
 * here, those of family `compact` only at a compact start
 * (`refusedUnderFamily`).
 */
export function parseDeniedEntryIn(
  text: string,
  name: string,
  table: readonly LeftName[],
): DeniedEntry {
  const entry = entryOf(text, name);
  const row =
    removedFor(entry, table, ['all']) ?? movedTo(entry, table, ['all']);
  if (row === undefined) return entry;
  throw refused(name, text, leftWords(row));
}

/** One entry read by the grammar alone. */
function entryOf(text: string, name: string): DeniedEntry {
  if (text.length === 0) throw refused(name, text, 'an entry is empty');
  // Segments are split on `.` only: the tool, the value, and a second value;
  // a code holding `/` is one segment.
  const segments = text.split('.');
  if (segments.length > 3) {
    throw refused(
      name,
      text,
      'an entry holds at most a tool and two values, separated by "."',
    );
  }
  const [toolPart = '', valuePart, secondPart] = segments;
  const tool = withoutStar(toolPart);
  if (tool.body.length === 0 && text !== '*') {
    throw refused(name, text, 'the tool part names no tool');
  }
  if (!lettersAndDigits(tool.body)) {
    throw refused(
      name,
      text,
      'a tool name holds ASCII letters and digits only, and "*" only at its end',
    );
  }
  if (valuePart === undefined) {
    return {
      text,
      tool: tool.body,
      toolIsPrefix: tool.prefix,
      value: undefined,
      valueIsPrefix: false,
    };
  }
  if (tool.prefix) {
    throw refused(
      name,
      text,
      'a tool prefix ("Tool*") takes no value: name the tool',
    );
  }
  const value = withoutStar(valuePart);
  if (value.body.length === 0) {
    throw refused(name, text, 'the value part names no value');
  }
  if (!valueCharacters(value.body)) {
    throw refused(
      name,
      text,
      'a value holds ASCII letters, digits, "_" and "/" only, and "*" only at its end',
    );
  }
  // `*` ends the last segment only: a first value followed by a second
  // takes none.
  if (secondPart !== undefined && value.prefix) {
    throw refused(
      name,
      text,
      'a "*" ends the last segment only: the first value of a two-value entry is exact',
    );
  }
  // 24.0.0: HandlerUnlock is HandlerLock's action unlock. A value entry on
  // it would deny an unlock of one type, which no schema states: refused,
  // so that it never fails open.
  if (tool.body === UNLOCK_TOOL) {
    throw refused(
      name,
      text,
      "HandlerUnlock is HandlerLock's action unlock: deny HandlerLock.unlock for every unlock, or HandlerLock.<TYPE> for both actions on a type",
    );
  }
  if (secondPart === undefined) {
    return {
      text,
      tool: tool.body,
      toolIsPrefix: false,
      value: value.body,
      valueIsPrefix: value.prefix,
    };
  }
  // The second value may be `*` alone: every second value.
  const second = withoutStar(secondPart);
  if (second.body.length === 0 && !second.prefix) {
    throw refused(name, text, 'the second value names no value');
  }
  if (!valueCharacters(second.body)) {
    throw refused(
      name,
      text,
      'a value holds ASCII letters, digits, "_" and "/" only, and "*" only at its end',
    );
  }
  return {
    text,
    tool: tool.body,
    toolIsPrefix: false,
    value: value.body,
    valueIsPrefix: false,
    second: second.body,
    secondIsPrefix: second.prefix,
  };
}

/**
 * The deny list in the form a script-only list was given in: the CLI
 * option, the variable or the YAML key, bare or as a start names its form
 * (`parameterSource`: `… (config file)`); see `SCRIPT_ONLY_ACTIONS_ROW` and
 * `DENY_ACTIONS_ROW`, `config/accessRestrictions.ts`.
 */
const DENY_FORM_BESIDE: ReadonlyMap<string, string> = new Map([
  ['--script-only-actions', '--deny-actions'],
  ['MCP_SCRIPT_ONLY_ACTIONS', 'MCP_DENY_ACTIONS'],
  ['restrictions.script-only-actions', 'restrictions.deny-actions'],
  [
    'restrictions.script-only-actions (config file)',
    'restrictions.deny-actions (config file)',
  ],
]);

/**
 * One script-only entry: the deny grammar, except that an exact script-run
 * tool cannot be named. A script starts its sub-runs with `RunScript`, but
 * the first run is always the model's: a script cannot be the only way to
 * start scripts, and no script calls `RunScripts`, `StopScript` or
 * `GetScriptRun`. The script-run tools stay governed for the model as
 * before (an exact deny, a stated `default-action: deny`); for scripts they
 * follow the script view as any tool does — deny, allow, and a script-only
 * pattern that matches them. The refusal names the deny list in the form
 * `name` is; a name of no form (an embedder's own) gets "a deny entry".
 */
export function parseScriptOnlyEntry(text: string, name: string): DeniedEntry {
  const entry = parseDeniedEntry(text, name);
  if (!entry.toolIsPrefix && isScriptRunTool(entry.tool)) {
    throw refused(
      name,
      text,
      `the script-run tools start scripts; hide them with ${DENY_FORM_BESIDE.get(name) ?? 'a deny entry'}`,
    );
  }
  return entry;
}

/** An allow entry names exactly one tool or one of its actions. */
export function parseAllowedEntry(text: string, name: string): AllowedEntry {
  const entry = parseDeniedEntry(text, name);
  // The one wildcard a grant takes is `*` on the second value: every second
  // value of an exact first one.
  const widened =
    entry.secondIsPrefix === true && (entry.second ?? '').length > 0;
  if (entry.toolIsPrefix || entry.valueIsPrefix || widened) {
    throw refused(
      name,
      text,
      'allow entries require an exact tool or action name',
    );
  }
  return { ...entry, toolIsPrefix: false, valueIsPrefix: false };
}

/** Whether `pattern` (a prefix when `isPrefix`) names `candidate`, exactly, case included. */
export function namesText(
  pattern: string,
  isPrefix: boolean,
  candidate: string,
): boolean {
  return isPrefix ? candidate.startsWith(pattern) : candidate === pattern;
}

/**
 * Whether `entry` names the call whose values are `candidates` (a type, an
 * action, a part): the one-value entry names any of them, the two-value one
 * a pair of different candidates in either order (an action of a type, a
 * part of a type).
 */
export function namesAmong(
  entry: DeniedEntry,
  candidates: readonly string[],
): boolean {
  const value = entry.value;
  if (value === undefined) return false;
  const second = entry.second;
  return candidates.some(
    (name, at) =>
      namesText(value, entry.valueIsPrefix, name) &&
      (second === undefined ||
        candidates.some(
          (other, to) =>
            to !== at &&
            namesText(second, entry.secondIsPrefix === true, other),
        )),
  );
}
