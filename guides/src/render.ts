/**
 * The generated half of a guide: the tools a view allows, each with what it
 * is for and, where only a script reaches it, how a script calls it; on
 * compact, the values of its dispatch fields and an example. Everything is
 * read from the view: a tool's description and the input schema it is
 * registered with, which already lack what the access decision denies (the
 * guide adds no check of its own). An input schema is JSON from outside
 * the type system, read with checks.
 */
import type { ProviderView, ViewTool } from '@mcp-abap-adt/lib/embeddable';
import type { OperationTool, Particular } from './compactOperations.js';

/** The fields a compact tool dispatches on, as its schemas name them. */
export const DISPATCH_FIELDS = [
  'object_type',
  'action',
  'operation',
  'target_type',
] as const;

/** `value`'s member `key`, when `value` is an object. */
function memberOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

/** The strings of `value`, when it is an array; else none. */
function stringsOf(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

/** The property `field` of an input schema. */
function propertyOf(schema: unknown, field: string): unknown {
  return memberOf(memberOf(schema, 'properties'), field);
}

/** The values a schema's `field` offers (its `enum`); none when it has no list. */
export function enumOf(schema: unknown, field: string): string[] {
  return stringsOf(memberOf(propertyOf(schema, field), 'enum'));
}

/** The required arguments of an input schema, in its order. */
export function requiredOf(schema: unknown): string[] {
  return stringsOf(memberOf(schema, 'required'));
}

/** Whether `character` is an uppercase letter of the Latin alphabet. */
function isUpper(character: string | undefined): boolean {
  return (
    character !== undefined &&
    character >= 'A' &&
    character <= 'Z' &&
    character.length === 1
  );
}

/**
 * The first sentence of a description: up to the first full stop followed
 * by a space and an uppercase letter, or the first line break; the whole
 * text when neither occurs. Plain code, no pattern.
 */
export function firstSentence(description: string): string {
  const lineEnd = description.indexOf('\n');
  const line = lineEnd === -1 ? description : description.slice(0, lineEnd);
  for (let at = 0; at < line.length - 2; at += 1) {
    if (line[at] === '.' && line[at + 1] === ' ' && isUpper(line[at + 2])) {
      return line.slice(0, at + 1);
    }
  }
  return line.trim();
}

/** An argument's placeholder in an example, by its schema's type. */
function placeholderOf(schema: unknown, field: string): string {
  const property = propertyOf(schema, field);
  const values = stringsOf(memberOf(property, 'enum'));
  const first = values[0];
  if (first !== undefined) return `'${first}'`;
  switch (memberOf(property, 'type')) {
    case 'array':
      return '[…]';
    case 'object':
      return '{…}';
    case 'number':
    case 'integer':
      return '1';
    case 'boolean':
      return 'true';
    default:
      return "'…'";
  }
}

/** `{ a, b }`: the arguments a call names, or `{}`. */
function argumentList(entries: readonly string[]): string {
  return entries.length === 0 ? '{}' : `{ ${entries.join(', ')} }`;
}

/** A script's call of `tool` with its required arguments named. */
export function scriptCall(tool: ViewTool): string {
  return `mcp.call('${tool.name}', ${argumentList(requiredOf(tool.inputSchema))})`;
}

/** A tool as a core guide lists it: one line, and a script's call where only a script reaches it. */
export function coreEntry(
  view: ProviderView,
  name: string,
): string | undefined {
  const model = view.modelTools.get(name);
  const script = view.scriptTools.get(name);
  const tool = model ?? script;
  if (tool === undefined) return undefined;
  const line = `- **${name}** — ${firstSentence(tool.description)}`;
  return model === undefined && script !== undefined
    ? `${line} Only from a script: \`${scriptCall(script)}\`.`
    : line;
}

/** The values one view's tool offers for each dispatch field, within `allowed`. */
function valuesOf(
  tool: ViewTool | undefined,
  allowed: readonly string[] | undefined,
): Map<string, string[]> {
  const values = new Map<string, string[]>();
  if (tool === undefined) return values;
  for (const field of DISPATCH_FIELDS) {
    const offered = enumOf(tool.inputSchema, field).filter(
      (value) => allowed === undefined || allowed.includes(value),
    );
    if (offered.length > 0) values.set(field, offered);
  }
  return values;
}

/** The values a compact entry leaves for the model and for a script. */
export interface EntryValues {
  readonly model: ViewTool | undefined;
  readonly script: ViewTool | undefined;
  readonly modelValues: ReadonlyMap<string, readonly string[]>;
  readonly scriptValues: ReadonlyMap<string, readonly string[]>;
}

/**
 * What `entry` leaves in `view`: the tool in each caller's map and the
 * values its registered schema offers there. A caller whose tool offers
 * none of an entry's restricted values is left out; `undefined` when no
 * caller is left.
 */
export function entryValues(
  view: ProviderView,
  entry: OperationTool,
): EntryValues | undefined {
  const keep = (tool: ViewTool | undefined) => {
    const values = valuesOf(tool, entry.values);
    return entry.values !== undefined && values.size === 0
      ? { tool: undefined, values }
      : { tool, values };
  };
  const model = keep(view.modelTools.get(entry.tool));
  const script = keep(view.scriptTools.get(entry.tool));
  if (model.tool === undefined && script.tool === undefined) return undefined;
  return {
    model: model.tool,
    script: script.tool,
    modelValues: model.values,
    scriptValues: script.values,
  };
}

/** `field `a`, `b``: one field's values. */
function valueList(field: string, values: readonly string[]): string {
  return `${field} ${values.map((value) => `\`${value}\``).join(', ')}`;
}

/** An example of `tool`'s arguments: its first dispatch value, then its required arguments. */
function exampleArguments(
  tool: ViewTool,
  values: ReadonlyMap<string, readonly string[]>,
): string {
  const named: string[] = [];
  const seen = new Set<string>();
  for (const [field, offered] of values) {
    const first = offered[0];
    if (first === undefined) continue;
    named.push(`${field}: '${first}'`);
    seen.add(field);
  }
  for (const field of requiredOf(tool.inputSchema)) {
    if (seen.has(field)) continue;
    named.push(`${field}: ${placeholderOf(tool.inputSchema, field)}`);
  }
  return argumentList(named);
}

/** A tool as a compact guide lists it: its heading, line, values and example. */
export function compactEntry(name: string, left: EntryValues): string {
  const lines: string[] = [`### ${name}`];
  const tool = left.model ?? left.script;
  if (tool !== undefined) lines.push(firstSentence(tool.description));
  if (left.model !== undefined) {
    for (const [field, values] of left.modelValues) {
      lines.push(
        `- ${field}: ${values.map((value) => `\`${value}\``).join(', ')}`,
      );
    }
    const scriptOnly: string[] = [];
    if (left.script !== undefined) {
      for (const [field, values] of left.scriptValues) {
        const own = left.modelValues.get(field) ?? [];
        const extra = values.filter((value) => !own.includes(value));
        if (extra.length > 0) scriptOnly.push(valueList(field, extra));
      }
    }
    if (scriptOnly.length > 0) {
      lines.push(`- From a script only: ${scriptOnly.join('; ')}`);
    }
    lines.push(
      `- Example: \`${name}(${exampleArguments(left.model, left.modelValues)})\``,
    );
  } else if (left.script !== undefined) {
    const scriptValues = [...left.scriptValues].map(([field, values]) =>
      valueList(field, values),
    );
    if (scriptValues.length > 0) {
      lines.push(`- From a script only: ${scriptValues.join('; ')}`);
    }
    lines.push(
      `- Only from a script: \`mcp.call('${name}', ${exampleArguments(left.script, left.scriptValues)})\``,
    );
  }
  return lines.join('\n');
}

/** The rows of `particulars` whose object type a listed tool still offers. */
export function particularsTable(
  particulars: readonly Particular[],
  offered: ReadonlySet<string>,
): string | undefined {
  const rows = particulars.filter((row) => offered.has(row.objectClass));
  if (rows.length === 0) return undefined;
  return [
    '| Object type | What is particular |',
    '|---|---|',
    ...rows.map((row) => `| \`${row.objectClass}\` | ${row.note} |`),
  ].join('\n');
}
