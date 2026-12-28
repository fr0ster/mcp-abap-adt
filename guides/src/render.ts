/**
 * The half of a guide that follows the server's tools: those a view
 * allows, each with its advice and, where only a script reaches it, how a
 * script calls it; on compact, the values of its dispatch fields and an
 * example. The words are finished pieces (`pieces.ts`); which are shown is
 * read from the view: its tools by name and the fields of the schemas they
 * are registered with, which already lack what the access decision denies
 * (the guide adds no check of its own). An input schema read whole is JSON
 * from outside the type system, read with checks.
 */
import {
  DISPATCH_FIELDS,
  type ProviderView,
  type ResourceProvider,
  toolFields,
  uriRunnable,
  type ViewTool,
} from '@mcp-abap-adt/lib/embeddable';
import type {
  AdvicePiece,
  ExamplePiece,
  HintEntry,
  ToolPiece,
} from './pieces.js';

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
 * A script's call of `tool`: the one its example writes (`call`, where its
 * piece has one); else with its required arguments named.
 */
export function scriptCall(tool: ViewTool, call: string | undefined): string {
  return (
    call ??
    `mcp.call('${tool.name}', ${argumentList(requiredOf(tool.inputSchema))})`
  );
}

/**
 * The advice line of `tool` in `group`: the group's own where one is
 * shown, else the tool's own; `undefined` where neither is. A line is not
 * shown where a tool it names is not served, where `library` does not
 * serve a script it names, where the tool's schema lacks the argument it
 * speaks of, or where it does not offer a value it names.
 */
export function adviceOf(
  view: ProviderView,
  group: string,
  tool: string,
  piece: ToolPiece,
  library: ResourceProvider | undefined,
  /**
   * The dispatch values a compact entry lists: a value the line names must
   * be among them, not merely in the schema (an entry of `HandlerRun`'s test
   * runs takes no line about `run`). Absent: the schema's.
   */
  listed?: ReadonlyMap<string, readonly string[]>,
): string | undefined {
  return [...(piece.groupAdvice?.[group] ?? []), ...(piece.advice ?? [])].find(
    (advice) => shown(view, tool, advice, library, listed),
  )?.text;
}

/** Whether `advice` of `tool` is shown in `view`: everything it names is served. */
function shown(
  view: ProviderView,
  tool: string,
  advice: AdvicePiece,
  library: ResourceProvider | undefined,
  listed: ReadonlyMap<string, readonly string[]> | undefined,
): boolean {
  const { names, scripts, property, values, fieldValues } = advice;
  const schemas = [
    view.modelTools.get(tool),
    view.scriptTools.get(tool),
  ].flatMap((each) => (each === undefined ? [] : [toolFields(each)]));
  const offers = (field: string, value: string) =>
    schemas.some((fields) => fields.values(field).includes(value));
  return (
    (names ?? []).every(
      (name) => view.modelTools.has(name) || view.scriptTools.has(name),
    ) &&
    (scripts ?? []).every((uri) => library?.read(uri, view) !== undefined) &&
    (values ?? []).every((value) =>
      DISPATCH_FIELDS.some((field) =>
        listed === undefined
          ? offers(field, value)
          : (listed.get(field) ?? []).includes(value),
      ),
    ) &&
    (fieldValues ?? []).every(({ field, values: listed }) =>
      listed.every((value) => offers(field, value)),
    ) &&
    (property === undefined || schemas.some((fields) => fields.has(property)))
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
  piece: ToolPiece,
  /** Where a tool only a script reaches has its schema page. */
  schemaUri: (name: string) => string,
  /** The library beside the guides: advice naming a script needs it. */
  library: ResourceProvider | undefined,
): CoreEntry | undefined {
  const model = view.modelTools.get(name);
  const script = view.scriptTools.get(name);
  if (model === undefined && script === undefined) return undefined;
  const advice = adviceOf(view, group, name, piece, library);
  if (model === undefined && script !== undefined) {
    const call = `From a script: \`${scriptCall(script, piece.call)}\`; its arguments and result: \`${schemaUri(name)}\`.`;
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
  entry: HintEntry,
): Map<string, string[]> {
  const values = new Map<string, string[]>();
  if (tool === undefined) return values;
  const fields = toolFields(tool);
  for (const field of DISPATCH_FIELDS) {
    if ((entry.omit ?? []).includes(field)) continue;
    const offered = fields
      .values(field)
      .filter(
        (value) =>
          (entry.field !== field || (entry.values ?? []).includes(value)) &&
          (field !== 'object_type' ||
            entry.types === undefined ||
            entry.types.includes(value)),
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
  entry: HintEntry,
): EntryValues | undefined {
  const keep = (tool: ViewTool | undefined) => {
    const values = valuesOf(tool, entry);
    return entry.field !== undefined && !values.has(entry.field)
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

/**
 * The examples of `table` for one caller, as a call writes their
 * arguments: each whose route — its value of each dispatch field the
 * tool's schema lists values for — is among `values`, the values that
 * caller's registered schema offers within the entry; whose arguments the
 * schema has; and that runs a script by URI only where the caller may
 * (`byUri`, the host's `uriRunnable`).
 */
function examplesOf(
  table: readonly ExamplePiece[],
  tool: ViewTool,
  values: ReadonlyMap<string, readonly string[]>,
  byUri: boolean,
): string[] {
  const fields = toolFields(tool);
  const dispatches = new Set<string>(DISPATCH_FIELDS);
  // Every argument must be one the registered schema has: a schema that
  // lost a route's arguments (the SQL read alone) takes none of its examples.
  // And a value of a field with an enum must be one it lists (a narrowed
  // `HandlerRead` lists no `read` of a type it no longer serves).
  const fits = (example: ExamplePiece) =>
    example.arguments.every(({ name, value }) => {
      if (!fields.has(name)) return false;
      const listed = fields.values(name);
      if (listed.length === 0) return true;
      const offered = dispatches.has(name) ? (values.get(name) ?? []) : listed;
      return (
        value !== undefined && listed.includes(value) && offered.includes(value)
      );
    });
  return table
    .filter((each) => (byUri || each.byUri !== true) && fits(each))
    .map((each) => each.text);
}

/**
 * The first of `table` whose route `tool`'s registered schema offers, as a
 * call writes its arguments; `undefined` where none is.
 */
export function toolExample(
  table: readonly ExamplePiece[],
  tool: ViewTool,
  byUri: boolean,
): string | undefined {
  return examplesOf(table, tool, valuesOf(tool, { tool: tool.name }), byUri)[0];
}

/** A tool as a compact guide lists it: its heading, line, values and example. */
export function compactEntry(
  view: ProviderView,
  group: string,
  name: string,
  piece: ToolPiece,
  left: EntryValues,
  /** The library beside the guides: advice naming a script needs it. */
  library: ResourceProvider | undefined,
  /** The entries joined into this one, by the field they restrict: an example each. */
  joined?: {
    readonly field: string;
    readonly joined: readonly (readonly string[])[];
  },
): string | undefined {
  // No description sentence: the model has it from the tool's listing. A
  // tool the model has with no advice, no values and no example is named
  // in the closing line alone (`undefined`).
  const lines: string[] = [`### ${name}`];
  const listed = new Map<string, readonly string[]>();
  for (const values of [left.modelValues, left.scriptValues]) {
    for (const [field, each] of values) {
      const held = listed.get(field) ?? [];
      listed.set(field, [...held, ...each.filter((v) => !held.includes(v))]);
    }
  }
  const advice = adviceOf(view, group, name, piece, library, listed);
  if (advice !== undefined) lines.push(advice);
  const examples = piece.examples ?? [];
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
    // No example rather than a wrong one, where none fits; a joined entry
    // keeps the first example of each entry it joined (T24).
    const model = left.model;
    const shown: string[] = [];
    for (const values of joined === undefined
      ? [left.modelValues]
      : joined.joined.map(
          (each) =>
            new Map([
              ...left.modelValues,
              [
                joined.field,
                (left.modelValues.get(joined.field) ?? []).filter((value) =>
                  each.includes(value),
                ),
              ],
            ]),
        )) {
      const [example] = examplesOf(
        examples,
        model,
        values,
        uriRunnable(view, 'model'),
      );
      if (example !== undefined && !shown.includes(example)) {
        shown.push(example);
      }
    }
    for (const example of shown) {
      lines.push(`- Example: \`${name}(${example})\``);
    }
    for (const unit of examplesOf(
      piece.units ?? [],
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
    const [example] = examplesOf(
      examples,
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
