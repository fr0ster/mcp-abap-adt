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
  DISPATCH_FIELDS,
  type ProviderView,
  type ResourceProvider,
  uriRunnable,
  type ViewTool,
} from '@mcp-abap-adt/lib/embeddable';
import { type Advice, TOOL_ADVICE } from './advice.js';
import {
  COMPACT_EXAMPLES,
  COMPACT_UNIT_EXAMPLES,
  type Example,
  type ExampleValue,
} from './compactExamples.js';
import type { GroupTool } from './compactGroups.js';
import { SCRIPT_EXAMPLES } from './scriptExamples.js';

/** The fields a compact tool dispatches on, as its schemas name them: lib's one list. */
export { DISPATCH_FIELDS };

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

/** The description of the property `field` of an input schema; `undefined` where it has none. */
export function descriptionOf(
  schema: unknown,
  field: string,
): string | undefined {
  const description = memberOf(propertyOf(schema, field), 'description');
  return typeof description === 'string' ? description : undefined;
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

/**
 * A script's call of `tool`: with its example's arguments where
 * `SCRIPT_EXAMPLES` has one (a tool whose required list alone is refused)
 * or, for a compact tool, its first example (`COMPACT_EXAMPLES`); else with
 * its required arguments named.
 */
export function scriptCall(tool: ViewTool): string {
  const example =
    SCRIPT_EXAMPLES[tool.name] ?? COMPACT_EXAMPLES[tool.name]?.[0];
  if (example !== undefined) {
    return `mcp.call('${tool.name}', ${written(example)})`;
  }
  return `mcp.call('${tool.name}', ${argumentList(requiredOf(tool.inputSchema))})`;
}

/** A tool as a core guide lists it: one line, and a script's call where only a script reaches it. */
/** Whether `view` serves `name` to the model or to a script. */
function served(view: ProviderView, name: string): boolean {
  return view.modelTools.has(name) || view.scriptTools.has(name);
}

/** Whether `library` serves the script `<group>/<name>` in `view`. */
export function scriptServed(
  view: ProviderView,
  library: ResourceProvider | undefined,
  path: string,
): boolean {
  return library?.read(`mcp-abap://library/${path}.js`, view) !== undefined;
}

/**
 * The advice line of `tool` in `group` (`TOOL_ADVICE`): the group's own
 * where it is shown, else the tool's own; `undefined` where neither is.
 * A line is not shown where a tool it names is not served, where `library`
 * does not serve a script it names, where the tool's schema lacks the
 * argument it speaks of, or where it does not offer a value it names.
 */
export function adviceOf(
  view: ProviderView,
  group: string,
  tool: string,
  library: ResourceProvider | undefined,
): string | undefined {
  for (const stated of [TOOL_ADVICE[`${group}:${tool}`], TOOL_ADVICE[tool]]) {
    let advice: Advice | undefined = stated;
    for (; advice !== undefined; advice = advice.otherwise) {
      if (shown(view, tool, advice, library)) return advice.text;
    }
  }
  return undefined;
}

/** Whether `advice` of `tool` is shown in `view`: everything it names is served. */
function shown(
  view: ProviderView,
  tool: string,
  advice: Advice,
  library: ResourceProvider | undefined,
): boolean {
  if (!(advice.names ?? []).every((name) => served(view, name))) {
    return false;
  }
  if (
    !(advice.scripts ?? []).every((path) => scriptServed(view, library, path))
  ) {
    return false;
  }
  const schemas = [view.modelTools.get(tool), view.scriptTools.get(tool)];
  const offers = (field: string, value: string) =>
    schemas.some(
      (each) =>
        each !== undefined && enumOf(each.inputSchema, field).includes(value),
    );
  const { property, values } = advice;
  if (
    values !== undefined &&
    !values.every((value) =>
      DISPATCH_FIELDS.some((field) => offers(field, value)),
    )
  ) {
    return false;
  }
  if (
    !(advice.fieldValues ?? []).every(({ field, values: listed }) =>
      listed.every((value) => offers(field, value)),
    )
  ) {
    return false;
  }
  return (
    property === undefined ||
    schemas.some(
      (each) => each !== undefined && hasProperty(each.inputSchema, property),
    )
  );
}

/** How a core hint lists one tool: an advice or call line, or its name alone. */
export type CoreEntry = { readonly line: string } | { readonly name: string };

/**
 * A tool as a core or tiny hint lists it: its advice line where there is
 * one; a tool only a script reaches also with its call from a script; a
 * tool the model has with nothing to say, by name alone (the closing
 * line). `undefined` where the view serves it to no caller.
 */
export function coreEntry(
  view: ProviderView,
  group: string,
  name: string,
  /** Where a tool only a script reaches has its schema page. */
  schemaUri: (name: string) => string,
  /** The library beside the guides: advice naming a script needs it. */
  library: ResourceProvider | undefined,
): CoreEntry | undefined {
  const model = view.modelTools.get(name);
  const script = view.scriptTools.get(name);
  if (model === undefined && script === undefined) return undefined;
  const advice = adviceOf(view, group, name, library);
  if (model === undefined && script !== undefined) {
    const call = `From a script: \`${scriptCall(script)}\`; its arguments and result: \`${schemaUri(name)}\`.`;
    return {
      line: `- **${name}** — ${advice === undefined ? call : `${advice} ${call}`}`,
    };
  }
  return advice === undefined
    ? { name }
    : { line: `- **${name}** — ${advice}` };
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
  return examplesOf(COMPACT_EXAMPLES[name] ?? [], tool, values, byUri)[0];
}

/**
 * The examples of `table` for one caller, as a call writes their
 * arguments: each whose route is among `values`, whose arguments the
 * registered schema has, and that runs a script by URI only where the
 * caller may.
 */
function examplesOf(
  table: readonly Example[],
  tool: ViewTool,
  values: ReadonlyMap<string, readonly string[]>,
  byUri: boolean,
): string[] {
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
  // And a value of a field with an enum must be one it lists (a narrowed
  // `HandlerGetPartial` lists no `read` of a type it no longer serves).
  const fits = (example: Example) =>
    Object.entries(example).every(([key, value]) => {
      if (!hasProperty(tool.inputSchema, key)) return false;
      const listed = enumOf(tool.inputSchema, key);
      return (
        listed.length === 0 ||
        (typeof value === 'string' && listed.includes(value))
      );
    });
  return table
    .filter((each) => routed(each) && fits(each) && (byUri || !runsByUri(each)))
    .map((example) =>
      argumentList(
        Object.entries(example).map(
          ([key, value]) => `${key}: ${written(value)}`,
        ),
      ),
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
  group: string,
  name: string,
  left: EntryValues,
  /** The library beside the guides: advice naming a script needs it. */
  library: ResourceProvider | undefined,
): string | undefined {
  // No description sentence: the model has it from the tool's listing. A
  // tool the model has with no advice, no values and no example is named
  // in the closing line alone (`undefined`).
  const lines: string[] = [`### ${name}`];
  const advice = adviceOf(view, group, name, library);
  if (advice !== undefined) lines.push(advice);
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
    for (const unit of examplesOf(
      COMPACT_UNIT_EXAMPLES[name] ?? [],
      left.model,
      left.modelValues,
      uriRunnable(view, 'model'),
    )) {
      lines.push(`- By name: \`${name}(${unit})\``);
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
  return lines.length === 1 ? undefined : lines.join('\n');
}
