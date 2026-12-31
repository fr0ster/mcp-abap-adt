/**
 * The JSON Schema a script header declares (`@input`, `@output`): the
 * subset a script needs, read from the parsed JSON by plain code, checked
 * against a value and rendered on one line. Plain code, no pattern.
 *
 * Keywords: `type` (one of `string`, `number`, `integer`, `boolean`,
 * `object`, `array`, `null`, or a list of them), `enum`, `properties`,
 * `required`, `additionalProperties` (a boolean), `items`, `anyOf`, and the
 * annotations `description`, `title`, `default`, `examples` and `dataKind`
 * (the kind of data an arg takes, a kebab-case name with a `.part` where it
 * takes a part of that data: `corpus-index`, `code-facts.enhancement_calls`;
 * words for the model, never checked at a run). Any other
 * keyword is refused when the header is read: a constraint the server
 * would not check is never declared.
 */
import { isJsonObject, type JsonObject, type JsonValue } from '../json';

/** A type a schema names. */
export const SCHEMA_TYPES = [
  'string',
  'number',
  'integer',
  'boolean',
  'object',
  'array',
  'null',
] as const;
export type SchemaType = (typeof SCHEMA_TYPES)[number];

/** A schema as the header declares it, read. */
export interface ScriptSchema {
  readonly types?: readonly SchemaType[] | undefined;
  readonly enum?: readonly JsonValue[] | undefined;
  readonly properties?:
    | readonly { readonly name: string; readonly schema: ScriptSchema }[]
    | undefined;
  readonly required?: readonly string[] | undefined;
  readonly additionalProperties?: boolean | undefined;
  readonly items?: ScriptSchema | undefined;
  readonly anyOf?: readonly ScriptSchema[] | undefined;
  readonly description?: string | undefined;
  /** The kind of data the value is: `corpus-index`, `code-facts.enhancement_calls`. */
  readonly dataKind?: string | undefined;
}

const ANNOTATIONS: readonly string[] = [
  'description',
  'title',
  'default',
  'examples',
  'dataKind',
];

/** Whether `text` is lower-case letters and digits, from `extra` too, in runs that `separator` joins. */
function joinedRuns(text: string, separator: string, extra: string): boolean {
  const runs = separator === '' ? [text] : text.split(separator);
  return runs.every(
    (run) =>
      run !== '' &&
      [...run].every(
        (character) =>
          (character >= 'a' && character <= 'z') ||
          (character >= '0' && character <= '9') ||
          extra.includes(character),
      ),
  );
}

/**
 * Whether `text` names a kind of data: a kebab-case name
 * (`corpus-index`), with `.` and a part (`code-facts.enhancement_calls`)
 * where it is a part of that data.
 */
export function isDataKind(text: string): boolean {
  const dot = text.indexOf('.');
  const kind = dot === -1 ? text : text.slice(0, dot);
  const part = dot === -1 ? undefined : text.slice(dot + 1);
  return (
    joinedRuns(kind, '-', '') &&
    (part === undefined || joinedRuns(part, '', '_'))
  );
}
const KEYWORDS: readonly string[] = [
  'type',
  'enum',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'anyOf',
  ...ANNOTATIONS,
];

/** `name` as a schema type, or `undefined`. */
function schemaType(name: JsonValue): SchemaType | undefined {
  return SCHEMA_TYPES.find((type) => type === name);
}

/** A list of strings, or `undefined` when `value` is not one. */
function stringsOf(value: JsonValue): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const strings: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') return undefined;
    strings.push(item);
  }
  return strings;
}

/**
 * The schema `json` declares, or the problems found, each naming its place
 * (`at`, a JSON pointer-like path): an unknown keyword, a keyword of the
 * wrong shape, a `required` name with no property where `properties` is
 * given.
 */
export function readSchema(
  json: JsonValue,
  at: string,
): ScriptSchema | { readonly problems: readonly string[] } {
  if (!isJsonObject(json)) return { problems: [`${at}: not an object`] };
  const problems: string[] = [];
  for (const key of Object.keys(json)) {
    if (!KEYWORDS.includes(key)) {
      problems.push(`${at}: the keyword ${key} is not one a script declares`);
    }
  }
  let types: SchemaType[] | undefined;
  const type = json.type;
  if (type !== undefined) {
    const names = typeof type === 'string' ? [type] : stringsOf(type);
    const read = (names ?? []).map(schemaType);
    if (names === undefined || names.length === 0 || read.includes(undefined)) {
      problems.push(
        `${at}.type: must be one of ${SCHEMA_TYPES.join(', ')}, or a list of them`,
      );
    } else {
      types = read.flatMap((each) => (each === undefined ? [] : [each]));
    }
  }
  let enumValues: JsonValue[] | undefined;
  if (json.enum !== undefined) {
    if (!Array.isArray(json.enum) || json.enum.length === 0) {
      problems.push(`${at}.enum: must be a list of at least one value`);
    } else {
      enumValues = json.enum;
    }
  }
  let properties: { name: string; schema: ScriptSchema }[] | undefined;
  if (json.properties !== undefined) {
    if (!isJsonObject(json.properties)) {
      problems.push(`${at}.properties: not an object`);
    } else {
      properties = [];
      for (const [name, value] of Object.entries(json.properties)) {
        const schema = readSchema(value, `${at}.properties.${name}`);
        if ('problems' in schema) problems.push(...schema.problems);
        else properties.push({ name, schema });
      }
    }
  }
  let required: string[] | undefined;
  if (json.required !== undefined) {
    required = stringsOf(json.required);
    if (required === undefined) {
      problems.push(`${at}.required: must be a list of property names`);
    } else if (properties !== undefined) {
      const declared = properties.map((property) => property.name);
      for (const name of required) {
        if (!declared.includes(name)) {
          problems.push(`${at}.required: ${name} is no property`);
        }
      }
    }
  }
  const additional = json.additionalProperties;
  if (additional !== undefined && typeof additional !== 'boolean') {
    problems.push(`${at}.additionalProperties: must be true or false`);
  }
  let items: ScriptSchema | undefined;
  if (json.items !== undefined) {
    const schema = readSchema(json.items, `${at}.items`);
    if ('problems' in schema) problems.push(...schema.problems);
    else items = schema;
  }
  let anyOf: ScriptSchema[] | undefined;
  if (json.anyOf !== undefined) {
    if (!Array.isArray(json.anyOf) || json.anyOf.length === 0) {
      problems.push(`${at}.anyOf: must be a list of at least one schema`);
    } else {
      anyOf = [];
      for (const [index, value] of json.anyOf.entries()) {
        const schema = readSchema(value, `${at}.anyOf[${index}]`);
        if ('problems' in schema) problems.push(...schema.problems);
        else anyOf.push(schema);
      }
    }
  }
  const description = json.description;
  if (description !== undefined && typeof description !== 'string') {
    problems.push(`${at}.description: must be a string`);
  }
  const dataKind = json.dataKind;
  if (
    dataKind !== undefined &&
    (typeof dataKind !== 'string' || !isDataKind(dataKind))
  ) {
    problems.push(
      `${at}.dataKind: must be a kebab-case name, with a .part where it takes a part`,
    );
  }
  if (problems.length > 0) return { problems };
  return {
    types,
    enum: enumValues,
    properties,
    required,
    additionalProperties:
      typeof additional === 'boolean' ? additional : undefined,
    items,
    anyOf,
    description: typeof description === 'string' ? description : undefined,
    dataKind: typeof dataKind === 'string' ? dataKind : undefined,
  };
}

/** The schema type `value` has; an integral number is both `integer` and `number`. */
function typesOfValue(value: JsonValue): SchemaType[] {
  if (value === null) return ['null'];
  if (Array.isArray(value)) return ['array'];
  if (typeof value === 'object') return ['object'];
  if (typeof value === 'string') return ['string'];
  if (typeof value === 'boolean') return ['boolean'];
  return Number.isInteger(value) ? ['integer', 'number'] : ['number'];
}

/** Whether two JSON values are equal, member by member. */
function sameJson(a: JsonValue, b: JsonValue): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, index) => {
        const other = b[index];
        return other !== undefined && sameJson(item, other);
      })
    );
  }
  if (isJsonObject(a) && isJsonObject(b)) {
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => {
        const mine = a[key];
        const theirs = b[key];
        return (
          mine !== undefined &&
          theirs !== undefined &&
          Object.hasOwn(b, key) &&
          sameJson(mine, theirs)
        );
      })
    );
  }
  return false;
}

/** The words of an alternative that only requires properties: `a and b`. */
function requiredOnly(schema: ScriptSchema): string | undefined {
  const names = schema.required ?? [];
  const onlyRequired =
    names.length > 0 &&
    schema.types === undefined &&
    schema.enum === undefined &&
    schema.properties === undefined &&
    schema.items === undefined &&
    schema.anyOf === undefined;
  return onlyRequired ? names.join(' and ') : undefined;
}

/**
 * What in `value` breaks `schema`, each problem with the place it is at
 * (`at`, `args.root.type`): a required member absent, a value of another
 * type, a value outside the enum, a member not declared where
 * `additionalProperties` is false, no alternative of `anyOf` met. `[]`
 * when the value matches.
 */
export function schemaProblems(
  schema: ScriptSchema,
  value: JsonValue,
  at: string,
): string[] {
  if (schema.types !== undefined) {
    const has = typesOfValue(value);
    if (!schema.types.some((type) => has.includes(type))) {
      return [`${at}: must be ${schema.types.join(' or ')}`];
    }
  }
  if (
    schema.enum !== undefined &&
    !schema.enum.some((allowed) => sameJson(allowed, value))
  ) {
    return [
      `${at}: must be one of ${schema.enum.map((each) => JSON.stringify(each)).join(', ')}`,
    ];
  }
  const problems: string[] = [];
  if (isJsonObject(value)) {
    for (const name of schema.required ?? []) {
      if (!Object.hasOwn(value, name)) problems.push(`${at}.${name}: required`);
    }
    const declared = schema.properties ?? [];
    for (const [name, member] of Object.entries(value)) {
      const property = declared.find((each) => each.name === name);
      if (property !== undefined) {
        problems.push(
          ...schemaProblems(property.schema, member, `${at}.${name}`),
        );
      } else if (schema.additionalProperties === false) {
        problems.push(`${at}.${name}: not taken`);
      }
    }
  }
  if (Array.isArray(value) && schema.items !== undefined) {
    const items = schema.items;
    for (const [index, item] of value.entries()) {
      problems.push(...schemaProblems(items, item, `${at}[${index}]`));
    }
  }
  if (schema.anyOf !== undefined) {
    const met = schema.anyOf.some(
      (alternative) => schemaProblems(alternative, value, at).length === 0,
    );
    if (!met) {
      const words = schema.anyOf.map(requiredOnly);
      problems.push(
        words.every((each) => each !== undefined)
          ? `${at}: give ${words.join(', or ')}`
          : `${at}: matches none of its alternatives`,
      );
    }
  }
  return problems;
}

/** One type of a property on one line: its enum, an array's items, an object's members. */
function typeText(schema: ScriptSchema, short = false): string {
  if (schema.enum !== undefined) {
    return schema.enum.map((each) => JSON.stringify(each)).join('|');
  }
  const types = schema.types ?? [];
  return types.length === 0
    ? 'any'
    : types
        .map((type) => {
          if (type === 'array' && schema.items !== undefined) {
            const item = typeText(schema.items, short);
            return item.includes('|') ? `(${item})[]` : `${item}[]`;
          }
          if (type === 'object' && (schema.properties ?? []).length > 0) {
            if (short) return '{…}';
            const names = (schema.properties ?? []).map((each) =>
              (schema.required ?? []).includes(each.name)
                ? each.name
                : `${each.name}?`,
            );
            return `{ ${names.join(', ')} }`;
          }
          return type;
        })
        .join('|');
}

/**
 * An object schema's members on one line, as a signature's parameters:
 * `root?: { type, name }, depth?: number`, each required one without `?`;
 * an `anyOf` of required-only alternatives after them (`; give a, or b`).
 * Above 120 characters it is written short: `root?: {…}`, a `string`
 * member by its name alone.
 */
export function membersText(schema: ScriptSchema): string {
  const full = membersOf(schema, false);
  return full.length > LONG_MEMBERS ? membersOf(schema, true) : full;
}

/** Members' text above this many characters is written short. */
const LONG_MEMBERS = 120;

/**
 * `membersText`'s text, `short` or not. Short: an object's members are
 * `{…}` and a plain `string` is left unwritten (a member with no type is a
 * string); every enum, array and other type stays.
 */
function membersOf(schema: ScriptSchema, short: boolean): string {
  const members = (schema.properties ?? []).map((property) => {
    const mark = (schema.required ?? []).includes(property.name) ? '' : '?';
    const type = typeText(property.schema, short);
    return short && type === 'string'
      ? `${property.name}${mark}`
      : `${property.name}${mark}: ${type}`;
  });
  const alternatives = (schema.anyOf ?? []).map(requiredOnly);
  const give =
    alternatives.length > 0 && alternatives.every((each) => each !== undefined)
      ? [`give ${alternatives.join(', or ')}`]
      : [];
  return [members.join(', '), ...give].filter((part) => part !== '').join('; ');
}

/** The types a member is shown with in {@link outputText}: a value, not a structure. */
const SCALAR_TYPES: readonly SchemaType[] = [
  'string',
  'number',
  'integer',
  'boolean',
  'null',
];

/** Whether `schema` is a value (an enum, or only scalar types), not an object or array. */
function isScalar(schema: ScriptSchema): boolean {
  if (schema.enum !== undefined) return true;
  const types = schema.types ?? [];
  return types.length > 0 && types.every((type) => SCALAR_TYPES.includes(type));
}

/**
 * What a script answers, on one line, from its `@output`: an object's
 * top-level members by name, each scalar one with its type
 * (`{ units: integer, resources, next }`), an array member by its name
 * alone, an object member by its own members, one level down
 * (`{ summary: { index_uri: string, next }, data: { objects } }`), or by its
 * name where it declares none; a schema with no members, its type.
 * The names are the fields a caller reads from the answer.
 */
export function outputText(schema: ScriptSchema): string {
  return (schema.properties ?? []).length === 0
    ? typeText(schema, true)
    : answeredText(schema, true);
}

/** The members of `schema` as {@link outputText} writes them, those of an object member too where `inner`. */
function answeredText(schema: ScriptSchema, inner: boolean): string {
  const members = (schema.properties ?? []).map(({ name, schema: member }) => {
    if (isScalar(member)) return `${name}: ${typeText(member)}`;
    return inner && (member.properties ?? []).length > 0
      ? `${name}: ${answeredText(member, false)}`
      : name;
  });
  return `{ ${members.join(', ')} }`;
}

/** The type of one member on one line, as `membersText` writes it. */
export function memberTypeText(schema: ScriptSchema): string {
  return typeText(schema);
}

/** Whether `schema` states more than one alternative at its top: an enum of several values, several types. */
function severalAlternatives(schema: ScriptSchema): boolean {
  if (schema.enum !== undefined) return schema.enum.length > 1;
  return (schema.types ?? []).length > 1;
}

/**
 * One type in full, as a description of a run's args lists it: an enum's
 * values, an array's items, an object's members each with its own type and
 * `?` after an optional one — nothing written short.
 */
export function fullTypeText(schema: ScriptSchema): string {
  if (schema.enum !== undefined) {
    return schema.enum.map((each) => JSON.stringify(each)).join('|');
  }
  const types = schema.types ?? [];
  if (types.length === 0) return 'any';
  return types
    .map((type) => {
      if (type === 'array' && schema.items !== undefined) {
        const item = fullTypeText(schema.items);
        return severalAlternatives(schema.items) ? `(${item})[]` : `${item}[]`;
      }
      if (type === 'object' && (schema.properties ?? []).length > 0) {
        return `{ ${fullMembersText(schema)} }`;
      }
      return type;
    })
    .join('|');
}

/** An object schema's members in full: `name: type`, `?` after an optional one. */
export function fullMembersText(schema: ScriptSchema): string {
  return (schema.properties ?? [])
    .map((property) => {
      const mark = (schema.required ?? []).includes(property.name) ? '' : '?';
      return `${property.name}${mark}: ${fullTypeText(property.schema)}`;
    })
    .join(', ');
}

/**
 * The alternatives of an `anyOf` that only require members, each as
 * `a and b`; `undefined` when there is none or one of them states more.
 */
export function requiredAlternatives(
  schema: ScriptSchema,
): readonly string[] | undefined {
  const alternatives = (schema.anyOf ?? []).map(requiredOnly);
  if (alternatives.length === 0) return undefined;
  const words: string[] = [];
  for (const each of alternatives) {
    if (each === undefined) return undefined;
    words.push(each);
  }
  return words;
}

/** A JSON object's text on one line: what a refusal quotes. */
export function schemaJsonText(source: JsonObject): string {
  return JSON.stringify(source);
}
