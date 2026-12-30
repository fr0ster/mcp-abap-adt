/**
 * The variant view of a cluster (`exportCluster.ts`): the values of one
 * selection-screen variant, as `VARI` keeps them under `RELID` `VA` — one
 * cluster per program and variant, one object per screen element
 * (measured on premise 2026-12-24 against `RS_VARIANT_CONTENTS_RFC`,
 * `MOVE_OR_WRITE` `M`):
 *
 * - a parameter is a single field holding its value, of a measured type
 *   (C, D, T, N, P); X (upper-case hex) and I (a number in text) are read
 *   as the decoder renders them, not measured, and named so;
 * - a select-option is a table of four fields — sign (C 1), option (C 2),
 *   low and high of one type —, a row per range; no row is a select-option
 *   left empty.
 *
 * An object of another shape (a deep table, a table of another layout, a
 * field of more than one value) was not seen: it is refused, named, never
 * guessed — that element alone; the others are read. `VB`, the screen's own descriptor, is not read: the values name
 * their elements. Plain code, no regular expression.
 */
import {
  CLUSTER_REFUSAL_WORDS,
  type ClusterObject,
  type ClusterRefusal,
  type ClusterRow,
  type ClusterVersion,
  type Decoded,
  decodedCluster,
  rowValues,
} from './exportCluster';

/** A parameter: its value as stored, trailing blanks trimmed. */
export interface VariantParameter {
  readonly kind: 'parameter';
  readonly name: string;
  readonly value: string;
}

/** One range of a select-option. */
export interface VariantRange {
  readonly sign: string;
  readonly option: string;
  readonly low: string;
  readonly high: string;
}

/** A select-option: its ranges, none where it is left empty. */
export interface VariantSelectOption {
  readonly kind: 'select-option';
  readonly name: string;
  readonly ranges: readonly VariantRange[];
}

/** One screen element's value. */
export type VariantValue = VariantParameter | VariantSelectOption;

/** The refusals of the variant view beside the cluster's. */
export type VariantRefusal =
  | ClusterRefusal
  | 'element-kind-not-measured'
  | 'select-option-layout-not-measured';

/** The words of the view's own refusals. */
export const VARIANT_REFUSAL_WORDS: Readonly<
  Record<Exclude<VariantRefusal, ClusterRefusal>, string>
> = {
  'element-kind-not-measured':
    'the variant holds an element that is neither a single field nor a table (a deep table), which is not read yet',
  'select-option-layout-not-measured':
    'the variant holds a table that is not a select-option of sign (C 1), option (C 2), low and high',
};

/** The words of every refusal of the view, the cluster's included. */
export const VARIANT_VALUE_REFUSAL_WORDS: Readonly<
  Record<VariantRefusal, string>
> = {
  ...CLUSTER_REFUSAL_WORDS,
  ...VARIANT_REFUSAL_WORDS,
};

/** Whether a select-option's fields, padding left out, are sign C 1, option C 2, then low and high of one type and length. */
export function isSelectOption(object: ClusterObject): boolean {
  const fields = object.fields.filter((field) => !field.padding);
  const [sign, option, low, high] = fields;
  return (
    fields.length === 4 &&
    sign !== undefined &&
    option !== undefined &&
    low !== undefined &&
    high !== undefined &&
    sign.type === 'C' &&
    sign.length === 2 &&
    option.type === 'C' &&
    option.length === 4 &&
    low.type !== undefined &&
    low.type === high.type &&
    low.length === high.length &&
    low.decimals === high.decimals
  );
}

/** `text` without its trailing blanks: a blank time or date field reads as empty, as the RFC gives it. */
function blanksTrimmed(text: string): string {
  let end = text.length;
  while (end > 0 && text.charCodeAt(end - 1) === 0x20) end -= 1;
  return text.slice(0, end);
}

/** The value of one element, or why it is not read. */
function elementValue(
  object: ClusterObject,
  version: ClusterVersion,
): Decoded<VariantValue, VariantRefusal> {
  const texts = (row: Buffer): Decoded<string[], VariantRefusal> => {
    const read = rowValues(object, row, version);
    return read.ok
      ? {
          ok: true,
          value: read.value.map((value) => blanksTrimmed(String(value))),
        }
      : { ...read, object: object.name };
  };
  if (object.kind === 'field') {
    const [row] = object.rows;
    if (object.fields.filter((field) => !field.padding).length !== 1) {
      return {
        ok: false,
        reason: 'element-kind-not-measured',
        object: object.name,
      };
    }
    if (row === undefined || object.rows.length !== 1) {
      return { ok: false, reason: 'field-rows-not-one', object: object.name };
    }
    const read = texts(row);
    if (!read.ok) return read;
    return {
      ok: true,
      value: {
        kind: 'parameter',
        name: object.name,
        value: read.value[0] ?? '',
      },
    };
  }
  if (object.kind !== 'table') {
    return {
      ok: false,
      reason: 'element-kind-not-measured',
      object: object.name,
    };
  }
  if (!isSelectOption(object)) {
    return {
      ok: false,
      reason: 'select-option-layout-not-measured',
      object: object.name,
    };
  }
  const ranges: VariantRange[] = [];
  for (const row of object.rows) {
    const read = texts(row);
    if (!read.ok) return read;
    const [sign = '', option = '', low = '', high = ''] = read.value;
    ranges.push({ sign, option, low, high });
  }
  return {
    ok: true,
    value: { kind: 'select-option', name: object.name, ranges },
  };
}

/** An element whose value is not read: its name and why. */
export interface RefusedElement {
  readonly element: string;
  readonly reason: VariantRefusal;
}

/** The types read but not measured against `RS_VARIANT_CONTENTS_RFC`: X as upper-case hex, I as a number in text. */
export type UnmeasuredType = 'X' | 'I';

/** An element read whose value has a type not measured: its name and the type. */
export interface UnmeasuredElement {
  readonly element: string;
  readonly type: UnmeasuredType;
}

/** What one variant's cluster gives: the values read, the elements refused, and the elements of a type not measured. */
export interface VariantRead {
  readonly values: readonly VariantValue[];
  readonly refused: readonly RefusedElement[];
  readonly unmeasured: readonly UnmeasuredElement[];
}

/** The type of `object`'s value not measured, if it has one: a parameter's field, or a select-option's low. */
function unmeasuredTypeOf(object: ClusterObject): UnmeasuredType | undefined {
  const fields = object.fields.filter((field) => !field.padding);
  const valueField = object.kind === 'field' ? fields[0] : fields[2];
  const type = valueField?.type;
  return type === 'X' || type === 'I' ? type : undefined;
}

/**
 * The values the `VARI` `VA` rows of one variant hold, in the order the
 * cluster stores its elements. A cluster that cannot be read refuses the
 * variant; an element that cannot be read is refused alone, named, and the
 * others are read.
 */
export function variantValues(
  rows: readonly ClusterRow[],
): Decoded<VariantRead, VariantRefusal> {
  const cluster = decodedCluster(rows);
  if (!cluster.ok) return cluster;
  const values: VariantValue[] = [];
  const refused: RefusedElement[] = [];
  const unmeasured: UnmeasuredElement[] = [];
  for (const object of cluster.value.objects) {
    const read = elementValue(object, cluster.value.version);
    if (!read.ok) {
      refused.push({ element: object.name, reason: read.reason });
      continue;
    }
    values.push(read.value);
    const type = unmeasuredTypeOf(object);
    if (type !== undefined) unmeasured.push({ element: object.name, type });
  }
  return { ok: true, value: { values, refused, unmeasured } };
}
