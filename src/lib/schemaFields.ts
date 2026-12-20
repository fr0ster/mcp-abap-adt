/**
 * What a tool's input schema says of its fields: which it has, and the
 * values each offers. Asked of the schema a tool is registered with, so an
 * answer follows the variant, the profile and the restrictions the schema
 * was made for.
 */
import * as z from 'zod';

/** What a tool's input schema says of its fields, asked one field at a time. */
export interface ToolFields {
  /** Whether the schema has the property `field`. */
  has(field: string): boolean;
  /**
   * The values `field` offers: its `enum`, or its `const`; none for a field
   * with neither. With `member`, `field` is a list and the values are those
   * of that member of its entries.
   */
  values(field: string, member?: string): readonly string[];
}

/** `value`'s member `key`, when `value` is an object. */
export function memberOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

/** The strings a listed property offers: its `enum`, or its `const` (zod writes a one-value enum as one); none for neither. */
function offeredBy(property: unknown): readonly string[] {
  const single = memberOf(property, 'const');
  if (typeof single === 'string') return [single];
  const values: unknown = memberOf(property, 'enum');
  return Array.isArray(values)
    ? values.filter(
        (value: unknown): value is string => typeof value === 'string',
      )
    : [];
}

/** The listed property `member` of the entries of the listed list `property`. */
const entryMember = (property: unknown, member: string): unknown =>
  memberOf(memberOf(memberOf(property, 'items'), 'properties'), member);

/**
 * The values each registered property offers, read once per property: a
 * schema is never changed after it is made — a narrowed one is another
 * object —, so every server and every view that registers the property
 * reads the same answer, and nothing of a view is kept here.
 */
const offeredValues = new WeakMap<z.core.$ZodType, readonly string[]>();

const listedProperty = (property: z.core.$ZodType): unknown =>
  z.toJSONSchema(property, { target: 'draft-7', io: 'input' });

/** {@link ToolFields} of a schema as it is registered, without listing the whole of it. */
export function registeredFields(
  shape: Readonly<Record<string, z.core.$ZodType>>,
): ToolFields {
  return {
    has: (field) => Object.hasOwn(shape, field),
    values: (field, member) => {
      const property = Object.hasOwn(shape, field) ? shape[field] : undefined;
      if (property === undefined) return [];
      if (member !== undefined) {
        return offeredBy(entryMember(listedProperty(property), member));
      }
      const known = offeredValues.get(property);
      if (known !== undefined) return known;
      const values = Object.freeze(offeredBy(listedProperty(property)));
      offeredValues.set(property, values);
      return values;
    },
  };
}

/** {@link ToolFields} of an object schema as it is registered. */
export function schemaFields(schema: z.ZodObject): ToolFields {
  return registeredFields(schema.shape);
}

/** {@link ToolFields} of a JSON schema: a value from outside the type system, read with checks. */
export function listedFields(schema: () => unknown): ToolFields {
  const property = (field: string) =>
    memberOf(memberOf(schema(), 'properties'), field);
  return {
    has: (field) => property(field) !== undefined,
    values: (field, member) =>
      offeredBy(
        member === undefined
          ? property(field)
          : entryMember(property(field), member),
      ),
  };
}
