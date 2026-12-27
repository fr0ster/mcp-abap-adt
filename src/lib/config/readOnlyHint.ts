/**
 * Which tools are registered with `annotations: { readOnlyHint: true }`
 * (RunScripts design, "readOnlyHint"). Read-only means the ABAP system
 * only.
 *
 * - Nothing given: the tools whose description is tagged `[read-only]`,
 *   except those in {@link ORDERED_TOOLS}; and the definitions that carry
 *   `readOnlyHint: true` — the run tools whose programs reach only reads (an
 *   exporter's reads). The run tools of our own sets have neither: a script
 *   there can run code, `ro` included.
 * - A list: exactly the tools it matches, as a deny list names tools
 *   (`GetClass`, `Run*`, `*`); a value pattern (`HandlerRead.CLASS`) is
 *   refused. The empty list — `none` on the CLI and in the environment,
 *   `[]` in YAML and as the lib option — switches the hint off everywhere.
 *
 * Plain code, no regular expression.
 */

import { parseDeniedEntry } from '../access/deniedActions.js';
import { opensWithTag } from '../description/toolDescription.js';
import type { JsonValue } from '../json.js';
import { type Parameter, ParameterRefusal } from './authParameters.js';

/** One tool-name pattern: a name, or a prefix of names (`*`: the empty prefix). */
export interface ToolPattern {
  /** The entry as given. */
  readonly text: string;
  readonly tool: string;
  readonly isPrefix: boolean;
}

/** The CLI and environment value that states the empty list. */
export const READ_ONLY_HINT_NONE = 'none';

/** The lib option, on the exporter and the transport servers. */
export interface ToolAnnotationsOption {
  /** Tool-name patterns; `[]` switches the hint off. Absent: the default. */
  readonly readOnlyHint?: readonly string[] | undefined;
}

/** The entries of a CLI or environment value: `none` is none, else split on `,`, each trimmed. */
function entriesOfText(raw: string): readonly string[] {
  if (raw.trim() === READ_ONLY_HINT_NONE) return [];
  const entries: string[] = [];
  let current = '';
  for (const c of raw) {
    if (c === ',') {
      entries.push(current.trim());
      current = '';
    } else {
      current += c;
    }
  }
  entries.push(current.trim());
  return entries;
}

/**
 * The patterns of `raw` — a CLI or environment value (`none`: none), or a
 * list (`[]`: none) —, each a tool name, a prefix or `*`. A value pattern,
 * an empty entry or a malformed name throws a `ParameterRefusal` naming
 * the entry in the form `name`.
 */
export function parseReadOnlyHintList(
  raw: string | readonly string[],
  name = 'toolAnnotations.readOnlyHint',
): readonly ToolPattern[] {
  const entries =
    typeof raw === 'string' ? entriesOfText(raw) : raw.map((e) => e.trim());
  return entries.map((text) => {
    const entry = parseDeniedEntry(text, name);
    if (entry.value !== undefined) {
      throw new ParameterRefusal(
        `Invalid ${name} entry "${text}": a read-only-hint pattern names tools, not values`,
      );
    }
    return { text, tool: entry.tool, isPrefix: entry.toolIsPrefix };
  });
}

/**
 * Tools tagged `[read-only]` that get no hint by default. A client may run
 * hinted calls side by side and send one again after a disconnect; these
 * write or drop what the server keeps, or hold a place in an order: the
 * state of a batch, an envelope taken once, the next event of a debugger, a
 * long session opened or closed.
 */
export const ORDERED_TOOLS: ReadonlySet<string> = new Set([
  'WriteResource',
  'WriteScript',
  'DiscardResource',
  'DiscardBackgroundRun',
  'StopScript',
  // Compact's: their hint comes from their mark alone, by their actions.
  'HandlerScript',
  'HandlerResource',
  'CreateReadEnvelope',
  'ExecuteReadEnvelope',
  'DiscardReadEnvelope',
  'HandlerBatch',
  'DebugBatchBegin',
  'DebugBatchAnswers',
  'DebugWait',
  'SessionOpen',
  'SessionClose',
  'HandlerSession',
  'AmdpDebugWait',
]);

/** What the hint is decided by: a tool's definition, or the parts of one. */
export interface HintedDefinition {
  readonly name: string;
  readonly description: string;
  readonly readOnlyHint?: true;
}

/** Whether a pattern of `list` matches the tool `name`. */
export function namedByHintList(
  name: string,
  list: readonly ToolPattern[],
): boolean {
  return list.some((pattern) =>
    pattern.isPrefix ? name.startsWith(pattern.tool) : name === pattern.tool,
  );
}

/**
 * Whether the tool `definition` is registered with `readOnlyHint`: with no
 * list, its own mark, or its `[read-only]` tag where it is no ordered tool;
 * with one, whether a pattern matches its name.
 */
export function readOnlyHintOf(
  definition: HintedDefinition,
  list: readonly ToolPattern[] | undefined,
): boolean {
  if (list !== undefined) return namedByHintList(definition.name, list);
  return (
    definition.readOnlyHint === true ||
    (opensWithTag(definition.description, 'read-only') &&
      !ORDERED_TOOLS.has(definition.name))
  );
}

/** The registration's `annotations` for `definition`: present only when the hint is. */
export function readOnlyHintAnnotations(
  definition: HintedDefinition,
  list: readonly ToolPattern[] | undefined,
): { readonly readOnlyHint: true } | undefined {
  return readOnlyHintOf(definition, list) ? { readOnlyHint: true } : undefined;
}

/** The lib option read into patterns: absent, `undefined` (the default). */
export function readOnlyHintOption(
  option: ToolAnnotationsOption | undefined,
): readonly ToolPattern[] | undefined {
  const list = option?.readOnlyHint;
  return list === undefined ? undefined : parseReadOnlyHintList(list);
}

/** The row's reader: the entries as given, checked; `none` and `[]` give `[]`. */
function readEntries(raw: JsonValue, name: string): readonly string[] {
  if (typeof raw === 'string') {
    return parseReadOnlyHintList(raw, name).map((pattern) => pattern.text);
  }
  if (!Array.isArray(raw)) {
    throw new ParameterRefusal(
      `Invalid ${name}: a list of tool names separated by ","`,
    );
  }
  const entries: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') {
      throw new ParameterRefusal(
        `Invalid ${name}: every item is a string (a tool name)`,
      );
    }
    entries.push(item);
  }
  return parseReadOnlyHintList(entries, name).map((pattern) => pattern.text);
}

export const READ_ONLY_HINT_CLI = '--read-only-hint-actions';
export const READ_ONLY_HINT_ENV = 'MCP_READ_ONLY_HINT_ACTIONS';
export const READ_ONLY_HINT_YAML = 'annotations.read-only-hint';

/**
 * `--read-only-hint-actions` / `MCP_READ_ONLY_HINT_ACTIONS` / YAML
 * `annotations.read-only-hint`: in the table of every binary.
 */
export const READ_ONLY_HINT_ROW: Parameter = {
  key: 'readOnlyHintActions',
  cli: READ_ONLY_HINT_CLI,
  env: READ_ONLY_HINT_ENV,
  yaml: READ_ONLY_HINT_YAML,
  kind: 'custom',
  parse: readEntries,
  valueHint: '=<a,b>',
  section: 'OPTIONS',
  help: 'Tools registered with the MCP annotation readOnlyHint (read-only on the ABAP system): Tool (GetClass), Prefix* (Get*) or * (all); tool names only, no values. none (YAML: []) marks no tool. Some clients then run the tool without asking and may retry it: do not list a tool that changes the system. Default (not given or blank): the tools that only read, as their descriptions are tagged; never a tool that runs a script.',
};

/** The row's value as read: the entries, `[]` kept; `undefined` when no form gives one. */
export function readOnlyHintActionsValue(
  value: string | number | boolean | readonly string[] | undefined,
): readonly string[] | undefined {
  return typeof value === 'object' ? value : undefined;
}
