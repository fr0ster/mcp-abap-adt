/**
 * The generated half of a guide: the tools a view allows, each with what it
 * is for and, where only a script reaches it, how a script calls it; on
 * compact, the values of its dispatch fields and an example. Everything is
 * read from the view: a tool's description and the input schema it is
 * registered with, which already lack what the access decision denies (the
 * guide adds no check of its own). An input schema is JSON from outside
 * the type system, read with checks.
 */
import {
  type ProviderView,
  uriRunnable,
  type ViewTool,
} from '@mcp-abap-adt/lib/embeddable';
import {
  COMPACT_EXAMPLES,
  type Example,
  type ExampleValue,
} from './compactExamples.js';
import type { GroupTool } from './compactGroups.js';

/** The fields a compact tool dispatches on, as its schemas name them. */
export const DISPATCH_FIELDS = [
  'object_type',
  'action',
  'operation',
  'target_type',
] as const;

/** One field a compact tool dispatches on. */
export type DispatchField = (typeof DISPATCH_FIELDS)[number];

/** `value`'s member `key`, when `value` is an object. */
function memberOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

/** Whether `value` is an array: its items still unknown. */
function isList(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

/** The strings of `value`, when it is an array; else none. */
function stringsOf(value: unknown): string[] {
  return isList(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

/** The property `field` of an input schema. */
function propertyOf(schema: unknown, field: string): unknown {
  return memberOf(memberOf(schema, 'properties'), field);
}

/**
 * The values a schema's `field` offers: its `enum`, or its `const` where
 * one value is left (zod writes a one-value enum as `const`); none when it
 * has neither.
 */
export function enumOf(schema: unknown, field: string): string[] {
  const property = propertyOf(schema, field);
  const single = memberOf(property, 'const');
  if (typeof single === 'string') return [single];
  return stringsOf(memberOf(property, 'enum'));
}

/** Whether an input schema has the property `field`. */
export function hasProperty(schema: unknown, field: string): boolean {
  return propertyOf(schema, field) !== undefined;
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

/**
 * The values one view's tool offers for each dispatch field; for the field
 * `entry` restricts, only those within its values.
 */
function valuesOf(
  tool: ViewTool | undefined,
  entry: GroupTool,
): Map<string, string[]> {
  const values = new Map<string, string[]>();
  if (tool === undefined) return values;
  for (const field of DISPATCH_FIELDS) {
    const offered = enumOf(tool.inputSchema, field).filter(
      (value) =>
        !('field' in entry) ||
        entry.field !== field ||
        entry.values.includes(value),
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
 * none of the values of the field the entry restricts is left out;
 * `undefined` when no caller is left.
 */
export function entryValues(
  view: ProviderView,
  entry: GroupTool,
): EntryValues | undefined {
  const keep = (tool: ViewTool | undefined) => {
    const values = valuesOf(tool, entry);
    return 'field' in entry && !values.has(entry.field)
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

/** Whether an example value is a list. */
function isExampleList(value: ExampleValue): value is readonly ExampleValue[] {
  return Array.isArray(value);
}

/** An example value as a call writes it. */
function written(value: ExampleValue): string {
  if (typeof value === 'string') return `'${value}'`;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (isExampleList(value)) return `[${value.map(written).join(', ')}]`;
  return argumentList(
    Object.entries(value).map(([key, item]) => `${key}: ${written(item)}`),
  );
}

/** Whether an example runs a script by its URI, at any depth (`runs[…].script_uri`). */
function runsByUri(value: ExampleValue): boolean {
  if (typeof value !== 'object') return false;
  if (isExampleList(value)) return value.some(runsByUri);
  return Object.entries(value).some(
    ([key, item]) => key === 'script_uri' || runsByUri(item),
  );
}

/**
 * The example of `name` for one caller: the hand table's first whose route
 * — its value of each dispatch field the tool's schema lists values for —
 * is among `values`, the values that caller's registered schema offers
 * within the entry, and that runs a script by URI only where the caller
 * may (`byUri`, the host's `uriRunnable`). `undefined` where none is (no
 * example rather than a wrong one).
 */
function exampleOf(
  name: string,
  tool: ViewTool,
  values: ReadonlyMap<string, readonly string[]>,
  byUri: boolean,
): string | undefined {
  const routed = (example: Example) =>
    DISPATCH_FIELDS.every((field) => {
      if (enumOf(tool.inputSchema, field).length === 0) return true;
      const value = example[field];
      if (value === undefined) return true;
      return (
        typeof value === 'string' && (values.get(field) ?? []).includes(value)
      );
    });
  // Every argument must be one the registered schema has: a schema that
  // lost a route's arguments (the SQL read alone) takes none of its examples.
  const fits = (example: Example) =>
    Object.keys(example).every((key) => hasProperty(tool.inputSchema, key));
  const example = (COMPACT_EXAMPLES[name] ?? []).find(
    (each) => routed(each) && fits(each) && (byUri || !runsByUri(each)),
  );
  if (example === undefined) return undefined;
  return argumentList(
    Object.entries(example).map(([key, value]) => `${key}: ${written(value)}`),
  );
}

/**
 * The first example of `name` whose route `tool`'s registered schema
 * offers, as a call writes its arguments; `undefined` where none is.
 */
export function toolExample(
  name: string,
  tool: ViewTool,
  byUri: boolean,
): string | undefined {
  const values = new Map<string, readonly string[]>();
  for (const field of DISPATCH_FIELDS) {
    values.set(field, enumOf(tool.inputSchema, field));
  }
  return exampleOf(name, tool, values, byUri);
}

/** A tool as a compact guide lists it: its heading, line, values and example. */
export function compactEntry(
  view: ProviderView,
  name: string,
  left: EntryValues,
): string {
  // The description sentence only for a tool with no dispatch values: for
  // one with them it lists every type or action the tool serves, which the
  // values line already says within this guide.
  const lines: string[] = [`### ${name}`];
  const tool = left.model ?? left.script;
  if (
    tool !== undefined &&
    left.modelValues.size === 0 &&
    left.scriptValues.size === 0
  ) {
    lines.push(firstSentence(tool.description));
  }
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
    const example = exampleOf(
      name,
      left.model,
      left.modelValues,
      uriRunnable(view, 'model'),
    );
    if (example !== undefined) {
      lines.push(`- Example: \`${name}(${example})\``);
    }
  } else if (left.script !== undefined) {
    const scriptValues = [...left.scriptValues].map(([field, values]) =>
      valueList(field, values),
    );
    if (scriptValues.length > 0) {
      lines.push(`- From a script only: ${scriptValues.join('; ')}`);
    }
    const example = exampleOf(
      name,
      left.script,
      left.scriptValues,
      uriRunnable(view, 'script'),
    );
    lines.push(
      example === undefined
        ? '- Only from a script.'
        : `- Only from a script: \`mcp.call('${name}', ${example})\``,
    );
  }
  return lines.join('\n');
}
