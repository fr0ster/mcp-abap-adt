/**
 * The deny grammar (spec §2.1): an entry names a tool (`DeleteClass`), a
 * prefix of tool names (`Delete*`), one value of a tool's dispatching
 * argument or one ADT type code (`HandlerGetData.sql`,
 * `HandlerWrite.delete`), or a prefix of those (`HandlerDebug.get_*`).
 * A second value narrows the first to a pair: an action of a type or an
 * ADT code (`HandlerWrite.unlock.CLASS`, `HandlerWrite.activate.CLAS/OC`) or
 * a part of a type (`HandlerRead.CLASS.source`), with `*` on the last segment
 * (`HandlerWrite.unlock.*`). Segments are split
 * on `.` only, so a code holding `/` is one value. Tool names and values
 * are matched exactly, case included. Plain code, no
 * regular expression.
 */
import { ParameterRefusal } from '../config/authParameters.js';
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
 * The 23.x unlock tool, now HandlerWrite's action unlock: an entry naming it
 * (`HandlerUnlock`, a prefix of it) denies that action.
 */
export const UNLOCK_TOOL = 'HandlerUnlock';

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
  return entryOf(text, name);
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
  // 24.0.0: HandlerUnlock is the action unlock (HandlerWrite's since 26.6.0). A value entry on
  // it would deny an unlock of one type, which no schema states: refused,
  // so that it never fails open.
  if (tool.body === UNLOCK_TOOL) {
    throw refused(
      name,
      text,
      "HandlerUnlock is HandlerWrite's action unlock: deny HandlerWrite.unlock for every unlock, or HandlerWrite.unlock.<TYPE> for an unlock of one type",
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
