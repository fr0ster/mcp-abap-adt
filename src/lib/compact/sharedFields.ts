/**
 * The shared fields of the compact contract (spec §12.2, SC1–SC13): one
 * declaration per name — its type, its enum and its words — that every
 * group imports. A group never declares one of these names itself
 * (`contract.ts` refuses it at compile time), but where the shared object
 * table lists an exception (`SHARED_EXCEPTIONS`).
 *
 * A declaration is made only here: {@link SharedField} is a class with
 * private members whose constructor takes a token only this module holds,
 * so a field built elsewhere under a shared name — a literal, or a spread
 * of a declaration with another type or other words — does not compile
 * into a group; its schema is typed per name ({@link SharedSchemaOf}).
 */

import * as z from 'zod';
import type { TableMainOf } from '../adtProjections';
import { COMPACT_OBJECT_TYPES } from './compactObjectTypes';
import { FIELD_TEXTS } from './fieldTexts';
import type { ItemExceptionFieldOf } from './objectContract';
import { fieldLed, type Refusal } from './refusalPath';

const TEXTS = FIELD_TEXTS.common.contract;

/** SC4: a class's local includes. */
export const CLASS_INCLUDES = [
  'definitions',
  'implementations',
  'macros',
  'testclasses',
] as const;
/** SC5: the ADT states of a source. */
export const ADT_VERSIONS = ['active', 'inactive', 'workingArea'] as const;
/** SC6: the answer's detail. */
export const DETAIL_WORDS = ['terse', 'medium', 'full', 'raw'] as const;
/** SC3: the holder's type where the object's type does not fix it, in Search's ADT vocabulary. */
export const PARENT_TYPES: readonly [
  TableMainOf<'PROG/P'>,
  TableMainOf<'FUGR/F'>,
] = ['PROG', 'FUGR'];

/** The shared fields whose values are an enum, each with its values. */
const ENUMS = {
  object_type: COMPACT_OBJECT_TYPES,
  parent_type: PARENT_TYPES,
  include: CLASS_INCLUDES,
  version: ADT_VERSIONS,
  detail: DETAIL_WORDS,
} as const;

/** A shared field with an enum. */
export type SharedEnumName = keyof typeof ENUMS;

/** A value of the enum of `K`. */
export type SharedValue<K extends SharedEnumName> = (typeof ENUMS)[K][number];

/** The shared fields that are a string, each with its words. */
const STRINGS = {
  object_name: TEXTS.object_name,
  parent_name: TEXTS.parent_name,
  program_include: TEXTS.program_include,
  run_id: TEXTS.run_id,
  run_handle: TEXTS.run_handle,
  query: TEXTS.query,
} as const;

/** The shared counts (SC7), each with its least value and its words. */
const COUNTS = {
  max_results: { min: 1, text: TEXTS.max_results },
  limit: { min: 1, text: TEXTS.limit },
  offset: { min: 0, text: TEXTS.offset },
  top: { min: 1, text: TEXTS.top },
} as const;

/** One shared name (SC1–SC13). `objects` is the list whose items name objects (SC9). */
export type SharedFieldName =
  | SharedEnumName
  | keyof typeof STRINGS
  | keyof typeof COUNTS
  | 'background'
  | 'state_handle'
  | 'objects';

/** Every shared name, each once (the compiler holds the list to the type). */
const NAMES: { readonly [K in SharedFieldName]: true } = {
  object_type: true,
  parent_type: true,
  include: true,
  version: true,
  detail: true,
  object_name: true,
  parent_name: true,
  program_include: true,
  run_id: true,
  run_handle: true,
  query: true,
  max_results: true,
  limit: true,
  offset: true,
  top: true,
  background: true,
  state_handle: true,
  objects: true,
};

/** Whether `name` is a shared name. */
export function isSharedFieldName(name: string): name is SharedFieldName {
  return Object.hasOwn(NAMES, name);
}

/** Every shared name. */
export const SHARED_FIELD_NAMES: readonly SharedFieldName[] =
  Object.keys(NAMES).filter(isSharedFieldName);

/** The type each shared field declares, by name. */
type SharedSchemas = {
  readonly [K in SharedEnumName]: z.ZodEnum<Readonly<Record<string, string>>>;
} & {
  readonly [K in keyof typeof COUNTS]: z.ZodNumber;
} & {
  readonly [K in keyof typeof STRINGS | 'state_handle']: z.ZodString;
} & {
  readonly background: z.ZodBoolean;
  readonly objects: z.ZodArray<z.ZodObject>;
};

/** The type the shared field `K` declares: the compiler holds a declaration to it. */
export type SharedSchemaOf<K extends SharedFieldName> = SharedSchemas[K];

/** The token only this module holds: a declaration is made nowhere else. */
const MADE_HERE: unique symbol = Symbol('compact shared field');

/**
 * A shared field's declaration, as a group takes it. A class with private
 * members, so it is nominal: a literal, a copy or a spread of one with
 * another `schema` is not one, and only this module can make one (its
 * constructor takes {@link MADE_HERE}).
 */
export class SharedField<K extends SharedFieldName = SharedFieldName> {
  readonly #name: K;
  readonly #schema: SharedSchemaOf<K>;
  readonly #text: (open: readonly string[]) => string;

  constructor(
    made: typeof MADE_HERE,
    name: K,
    schema: SharedSchemaOf<K>,
    text: (open: readonly string[]) => string,
  ) {
    void made;
    this.#name = name;
    this.#schema = schema;
    this.#text = text;
  }

  /** Its shared name. */
  get name(): K {
    return this.#name;
  }

  /** Its type, without words. */
  get schema(): SharedSchemaOf<K> {
    return this.#schema;
  }

  /** Its words with `open` the actions served (the background tails, the opening actions). */
  textFor(open: readonly string[]): string {
    return this.#text(open);
  }
}

function declared<K extends SharedFieldName>(
  name: K,
  schema: SharedSchemaOf<K>,
  textFor: (open: readonly string[]) => string,
): SharedField<K> {
  return new SharedField(MADE_HERE, name, schema, textFor);
}

/**
 * The words of {@link FIELD_TEXTS} `common.contract` for an enum field; a
 * `version` says only its values (`versionWords`).
 */
const ENUM_TEXTS: {
  readonly [K in Exclude<SharedEnumName, 'version'>]: string;
} = {
  object_type: TEXTS.object_type,
  parent_type: TEXTS.parent_type,
  include: TEXTS.include,
  detail: FIELD_TEXTS.common.detail,
};

/** `values` of `all` that `open` keep, in `all`'s order. */
const among = (all: readonly string[], open: readonly string[]) =>
  all.filter((value) => open.includes(value));

/** Which actions read in the background and which run (SC8). */
export interface BackgroundActions {
  readonly read?: readonly string[];
  readonly run?: readonly string[];
}

/** SC8: one lead, the tail of each kind open (scoped when both are), the HTTP clause once. */
export function backgroundText(
  actions: BackgroundActions,
  open: readonly string[],
): string {
  const reads = among(actions.read ?? [], open);
  const runs = among(actions.run ?? [], open);
  const both = reads.length > 0 && runs.length > 0;
  const tail = (of: readonly string[], words: string) =>
    of.length === 0 ? [] : [both ? `${of.join(', ')}: ${words}` : words];
  return [
    TEXTS.background.lead,
    ...tail(reads, TEXTS.background.read),
    ...tail(runs, TEXTS.background.run),
    TEXTS.background.http,
  ].join(' ');
}

/** SC10: the instance's handle; the opening actions open answer it when omitted. */
export function stateHandleText(
  opening: readonly string[],
  open: readonly string[],
): string {
  const answering = among(opening, open);
  const { lead, http } = TEXTS.state_handle;
  return answering.length === 0
    ? `${lead} ${http.charAt(0).toUpperCase()}${http.slice(1)}`
    : `${lead} ${answering.join(', ')} ${TEXTS.state_handle.opening}; ${http}`;
}

/** The shared enum field `name`, with `values` (a subset of its enum: SC5, SC6) where the group takes fewer. */
export function sharedEnum<K extends SharedEnumName>(
  name: K,
  values: readonly SharedValue<K>[] = ENUMS[name],
): SharedField<K> {
  return declared(name, z.enum(values), () => enumText(name, values));
}

/** The words of each version value (§12.4: only the values a field takes). */
const VERSION_WORDS: ReadonlyMap<string, string> = new Map(
  Object.entries(FIELD_TEXTS.common.version_values),
);

/** The words of a `version` that takes `values`: each value's, in order. */
export function versionWords(values: readonly string[]): string {
  return `${values.map((value) => VERSION_WORDS.get(value) ?? `"${value}"`).join(', ')}.`;
}

/** The words of the shared enum `name` with `values`: a narrowed `version` says only its values. */
function enumText(name: SharedEnumName, values: readonly string[]): string {
  return name === 'version' ? versionWords(values) : ENUM_TEXTS[name];
}

/**
 * `object_type` with `values`, its words the table's then `facts` of the
 * actions open: what a member's call does that its verb does not say.
 */
export function sharedObjectType(
  values: readonly SharedValue<'object_type'>[],
  facts: (open: readonly string[]) => readonly string[],
): SharedField<'object_type'> {
  return declared('object_type', z.enum(values), (open) =>
    [ENUM_TEXTS.object_type, ...facts(open)].join(' '),
  );
}

/**
 * `version` (SC5) with `values`, a subset of its enum: `fact`, what a version
 * means for the group's objects that the values do not say, then their words.
 */
export function sharedVersion(
  values: readonly SharedValue<'version'>[],
  fact: string,
): SharedField<'version'> {
  return declared(
    'version',
    z.enum(values),
    () => `${fact} ${versionWords(values)}`,
  );
}

/**
 * `detail` (SC6) with `levels`, a subset of its enum where the group takes
 * fewer, and `words`: the table's text naming only those levels (the
 * `levelWords` of `levels`, as every tool's detail text does).
 */
export function sharedDetail(
  levels: readonly SharedValue<'detail'>[],
  words: string,
): SharedField<'detail'> {
  return declared('detail', z.enum(levels), () => words);
}

/** The shared string field `name`. */
export function sharedString<K extends keyof typeof STRINGS>(
  name: K,
): SharedField<K> {
  const words = STRINGS[name];
  return declared(name, z.string(), () => words);
}

/** The shared count `name` (SC7). */
export function sharedCount<K extends keyof typeof COUNTS>(
  name: K,
): SharedField<K> {
  const { min, text } = COUNTS[name];
  return declared(name, z.number().int().min(min), () => text);
}

/** `background` (SC8), with the actions that read and those that run. */
export function sharedBackground(
  actions: BackgroundActions,
): SharedField<'background'> {
  return declared('background', z.boolean(), (open) =>
    backgroundText(actions, open),
  );
}

/** `state_handle` (SC10), with the actions that open the state (answer it when omitted). */
export function sharedStateHandle(
  opening: readonly string[],
): SharedField<'state_handle'> {
  return declared('state_handle', z.string(), (open) =>
    stateHandleText(opening, open),
  );
}

/** A field of an `objects` item of the group's own: its type and its words. */
export interface ItemField {
  readonly schema: z.ZodType;
  readonly text: string;
}

/**
 * An `objects` item (SC9) of `tool`: the group's single-form fields — the
 * shared ones the shared module's declarations, those `optional` lists
 * optional in the item; the item's own never a shared name, but where the
 * shared table lists `objects[].<name>` for `tool` (an own field's schema
 * states its own optionality).
 */
export interface ObjectItem<
  Tool extends string,
  S extends SharedFieldName,
  O extends string,
> {
  readonly tool: Tool;
  readonly shared: { readonly [K in S]: SharedField<K> };
  readonly optional?: readonly NoInfer<S>[];
  readonly own: {
    readonly [K in O]: K extends SharedFieldName
      ? K extends ItemExceptionFieldOf<Tool, 'objects'>
        ? ItemField
        : never
      : ItemField;
  };
}

/** The names `item` lists optional. */
type OptionalOf<I> = I extends { readonly optional: readonly (infer N)[] }
  ? N
  : never;

/** The output of a shared declaration's type. */
type SharedOutput<F> =
  F extends SharedField<infer N> ? z.output<SharedSchemaOf<N>> : never;

/**
 * One `objects` item as `item` (an {@link ObjectItem}, kept as typed)
 * declares it: its shared fields' outputs, those it lists optional given or
 * absent, and its own fields' outputs.
 */
export type ObjectItemArgs<I> = I extends {
  readonly shared: infer Shared;
  readonly own: infer Own;
}
  ? {
      readonly [K in keyof Shared as K extends OptionalOf<I>
        ? never
        : K]: SharedOutput<Shared[K]>;
    } & {
      readonly [K in keyof Shared as K extends OptionalOf<I> ? K : never]?:
        | SharedOutput<Shared[K]>
        | undefined;
    } & {
      readonly [K in keyof Own]: Own[K] extends {
        readonly schema: infer T extends z.ZodType;
      }
        ? z.output<T>
        : never;
    }
  : never;

/** `text`, then each open action's own words of `facts`, in the order the actions are open. */
export function withFacts(
  text: string,
  facts: Readonly<Record<string, string>> | undefined,
  open: readonly string[],
): string {
  const own = open.flatMap((action) => {
    const fact = facts?.[action];
    return fact === undefined ? [] : [fact];
  });
  return [text, ...own].join(' ');
}

/** `objects` (SC9), its items the group's single-form fields, and its words. */
export function sharedObjects<
  const Tool extends string,
  S extends SharedFieldName,
  O extends string,
>(
  item: ObjectItem<Tool, S, O>,
  text: string,
  facts?: Readonly<Record<string, string>>,
): SharedField<'objects'> {
  const shape: Record<string, z.ZodType> = {};
  const own: Readonly<Record<string, ItemField>> = item.own;
  for (const [name, field] of Object.entries(own)) {
    shape[name] = field.schema.describe(field.text);
  }
  const shared: { readonly [K in SharedFieldName]?: SharedField<K> } =
    item.shared;
  const optional: readonly SharedFieldName[] = item.optional ?? [];
  for (const field of Object.values(shared)) {
    const described = field.schema.describe(field.textFor([]));
    shape[field.name] = optional.includes(field.name)
      ? described.optional()
      : described;
  }
  return declared('objects', z.array(z.object(shape)).min(1), (open) =>
    withFacts(text, facts, open),
  );
}

/** The values a shared enum field takes in full: what a narrowed one may be a subset of. */
export function sharedValuesOf(name: SharedEnumName): readonly string[] {
  return ENUMS[name];
}

/** Whether `name` is a shared enum field. */
export function isSharedEnumName(name: string): name is SharedEnumName {
  return Object.hasOwn(ENUMS, name);
}

/** Whether `name` is a shared count (SC7). */
export function isSharedCountName(name: string): name is keyof typeof COUNTS {
  return Object.hasOwn(COUNTS, name);
}

/** The JSON type a shared field declares (`objects` an array of items). */
export function sharedJsonTypeOf(
  name: SharedFieldName,
): 'string' | 'integer' | 'boolean' | 'array' {
  if (name === 'objects') return 'array';
  if (name === 'background') return 'boolean';
  if (isSharedCountName(name)) return 'integer';
  return 'string';
}

/** SC12: a per-action required field is refused in one form. */
export function requiredForWords(field: string, action: string): string {
  return `${field} is required for ${action}`;
}

/** SC12's refusal of `field`, which `action` requires: led by the field. */
export function requiredFor(field: string, action: string): Refusal {
  return fieldLed(requiredForWords(field, action));
}

/**
 * SC12, SC6, SC11: the words a field's text starts with, of `open` the
 * actions served, `takes` those that take it and `needs` those that require
 * it. None where every open action requires it (the schema says it) or takes
 * it; `<needs>: required.` where only some require it; `<takes>: ` where only
 * some take it.
 */
export function fieldPrefix(
  open: readonly string[],
  takes: readonly string[],
  needs: readonly string[],
): string {
  const taking = among(takes, open);
  const needing = among(needs, open);
  const optional = taking.filter((action) => !needing.includes(action));
  if (needing.length > 0 && needing.length < open.length) {
    const rest =
      optional.length === 0 ? '' : ` ${optional.join(', ')}: optional.`;
    return `${needing.join(', ')}: ${TEXTS.required}${rest} `;
  }
  if (needing.length === 0 && taking.length < open.length) {
    return `${taking.join(', ')}: `;
  }
  return '';
}
