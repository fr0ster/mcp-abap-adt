/**
 * The check-variant view of a cluster (`exportCluster.ts`): the checks of a
 * classic (Code Inspector) check variant, as `SCICHKV_PA` keeps them under
 * `RELID` `AR` — one cluster per variant (measured on premise 2026-12-30,
 * 117 variants; the checks of two repository variants equal what ADT
 * answers of them).
 *
 * The cluster is the table `PARAMETER` — the check's class (C30), its
 * attributes (an xstring) and the attributes' version (N3) —, then the
 * reference to a remote variant (`REM_VAR_USER`, `REM_VAR_NAME`). A row is
 * the class, the xstring between `CA` and `CB`, and the version. The table's
 * descriptors were the same bytes in every cluster, so they are compared
 * whole: another layout is refused, never guessed.
 *
 * A check's attributes are a cluster of their own, compressed or not, one
 * object per parameter under the check's internal name (ADT names the same
 * parameter otherwise). Attributes that are not read are named with the
 * reason — that parameter, or that check's parameters — and the others are
 * answered.
 */
import {
  CLUSTER_REFUSAL_WORDS,
  type ClusterObject,
  type ClusterRefusal,
  type ClusterRow,
  clusterObjects,
  type Decoded,
  inflatedCluster,
  joinedRows,
  rowValues,
} from './exportCluster';
import { isSelectOption, type VariantRange } from './variantValues';

/** A parameter's value: one, the ranges of a selection, or the rows of a table (each a value, or a list of its fields). */
export type ClassicParameterValue =
  | string
  | readonly VariantRange[]
  | readonly string[]
  | readonly (readonly string[])[];

/** A parameter of a check: its internal name and its value. */
export interface ClassicParameter {
  readonly name: string;
  readonly value: ClassicParameterValue;
}

/** What is not read of a check: one parameter, or all of them without `parameter`. */
export interface ClassicUnread {
  readonly class: string;
  readonly parameter?: string | undefined;
  readonly reason: ClusterRefusal;
  readonly words: string;
}

/** A check of a classic variant: the class that implements it and its parameters. */
export interface ClassicCheck {
  readonly class: string;
  readonly parameters: readonly ClassicParameter[];
}

/** The content of a classic variant. */
export interface ClassicVariantContent {
  readonly checks: readonly ClassicCheck[];
  /** The variant of the remote system this one stands for. */
  readonly remoteVariant?: string | undefined;
  readonly unread: readonly ClassicUnread[];
}

/** The `PARAMETER` table's header, name and descriptors, as measured. */
const PARAMETER_TABLE = Buffer.from(
  [
    '060f000000004c0000000009000000000000000000000000000000000000000050004100520041004d004500540045005200',
    'ad0f000000004c',
    'aa00000000003c',
    'aa140000000008',
    'aa060000000006',
    'af040000000002',
    'ae0f000000004c',
  ].join(''),
  'hex',
);
const ROWS_DECLARED = 0xbe;
const VALUE_BEGIN = 0xbc;
const VALUE_END = 0xbd;
const STRING_BEGIN = 0xca;
const STRING_END = 0xcb;
const TABLE_END = 0xbf;
const CLASS_BYTES = 60;
const VERSION_BYTES = 8;

/** A cluster's header without compression, and the byte that says there is none. */
const PLAIN_HEADER_LENGTH = 16;
const COMPRESSION_AT = 4;
const NOT_COMPRESSED = 0x01;

function refused<T>(reason: ClusterRefusal, at?: number): Decoded<T> {
  return { ok: false, reason, ...(at === undefined ? {} : { at }) };
}

/** The bytes a marked, sized value holds at `at`, and where the next record starts. */
function valueAt(
  data: Buffer,
  at: number,
  begin: number,
  end: number,
): Decoded<{ readonly bytes: Buffer; readonly next: number }> {
  if (at + 5 > data.length) return refused('record-truncated', at);
  if (data[at] !== begin) return refused('record-out-of-order', at);
  const start = at + 5;
  const stop = start + data.readUInt32BE(at + 1);
  if (stop + 1 > data.length) return refused('record-truncated', at);
  if (data[stop] !== end) return refused('record-out-of-order', stop);
  return {
    ok: true,
    value: { bytes: data.subarray(start, stop), next: stop + 1 },
  };
}

/** A row of `PARAMETER`: the check's class and its attributes as stored. */
interface ParameterRow {
  readonly class: string;
  readonly attributes: Buffer;
}

/** The rows of `PARAMETER`, and where the next object starts. */
function parameterRows(
  data: Buffer,
): Decoded<{ readonly rows: readonly ParameterRow[]; readonly next: number }> {
  const header = PARAMETER_TABLE.length;
  if (data.length < header + 9) return refused('record-truncated', 0);
  if (!data.subarray(0, header).equals(PARAMETER_TABLE)) {
    return refused('record-not-measured', 0);
  }
  if (data[header] !== ROWS_DECLARED) {
    return refused('record-out-of-order', header);
  }
  const declared = data.readUInt32BE(header + 5);
  let at = header + 9;
  const rows: ParameterRow[] = [];
  while (data[at] === VALUE_BEGIN) {
    const name = valueAt(data, at, VALUE_BEGIN, VALUE_END);
    if (!name.ok) return name;
    if (name.value.bytes.length !== CLASS_BYTES) {
      return refused('row-length-mismatch', at);
    }
    const attributes = valueAt(data, name.value.next, STRING_BEGIN, STRING_END);
    if (!attributes.ok) return attributes;
    const version = valueAt(
      data,
      attributes.value.next,
      VALUE_BEGIN,
      VALUE_END,
    );
    if (!version.ok) return version;
    if (version.value.bytes.length !== VERSION_BYTES) {
      return refused('row-length-mismatch', attributes.value.next);
    }
    rows.push({
      class: name.value.bytes.toString('utf16le').trimEnd(),
      attributes: attributes.value.bytes,
    });
    at = version.value.next;
  }
  if (at >= data.length) return refused('no-end', at);
  if (data[at] !== TABLE_END) return refused('record-out-of-order', at);
  if (rows.length !== declared) return refused('row-count-mismatch', at);
  return { ok: true, value: { rows, next: at + 1 } };
}

/** The objects of a check's attributes: a cluster of its own, compressed or not. */
function attributeObjects(
  attributes: Buffer,
): Decoded<readonly ClusterObject[]> {
  if (attributes[COMPRESSION_AT] !== NOT_COMPRESSED) {
    const inflated = inflatedCluster(attributes);
    return inflated.ok
      ? clusterObjects(inflated.value.data, inflated.value.header.version)
      : inflated;
  }
  if (attributes[0] !== 0xff) return refused('not-a-cluster', 0);
  if (attributes[1] !== 6) return refused('version-not-measured', 1);
  return clusterObjects(attributes.subarray(PLAIN_HEADER_LENGTH), 6);
}

/** The value of a parameter's object. */
function parameterValue(object: ClusterObject): Decoded<ClassicParameterValue> {
  const rows: string[][] = [];
  for (const row of object.rows) {
    const values = rowValues(object, row, 6);
    if (!values.ok) return values;
    rows.push(values.value.map((value) => String(value).trimEnd()));
  }
  if (object.kind === 'field') {
    const [first = []] = rows;
    return { ok: true, value: first.length === 1 ? (first[0] ?? '') : first };
  }
  // A structure's fields have no names in the cluster: its values, in order.
  if (object.kind === 'structure') return { ok: true, value: rows[0] ?? [] };
  if (isSelectOption(object)) {
    return {
      ok: true,
      value: rows.map(([sign = '', option = '', low = '', high = '']) => ({
        sign,
        option,
        low,
        high,
      })),
    };
  }
  return {
    ok: true,
    value: rows.every((row) => row.length === 1)
      ? rows.map(([only = '']) => only)
      : rows,
  };
}

/** One check read, and what of its parameters is not. */
function checkOf(row: ParameterRow): {
  readonly check: ClassicCheck;
  readonly unread: readonly ClassicUnread[];
} {
  if (row.attributes.length === 0) {
    return { check: { class: row.class, parameters: [] }, unread: [] };
  }
  const notRead = (
    reason: ClusterRefusal,
    parameter?: string,
  ): ClassicUnread => ({
    class: row.class,
    ...(parameter === undefined ? {} : { parameter }),
    reason,
    words: CLUSTER_REFUSAL_WORDS[reason],
  });
  const objects = attributeObjects(row.attributes);
  if (!objects.ok) {
    return {
      check: { class: row.class, parameters: [] },
      unread: [notRead(objects.reason)],
    };
  }
  const parameters: ClassicParameter[] = [];
  const unread: ClassicUnread[] = [];
  for (const object of objects.value) {
    const value = parameterValue(object);
    if (value.ok) parameters.push({ name: object.name, value: value.value });
    else unread.push(notRead(value.reason, object.name));
  }
  return { check: { class: row.class, parameters }, unread };
}

/** The content of the variant whose `SCICHKV_PA` rows are `rows`; the refusal when its checks cannot be read. */
export function classicVariantContent(
  rows: readonly ClusterRow[],
): Decoded<ClassicVariantContent> {
  const joined = joinedRows(rows);
  if (!joined.ok) return joined;
  const inflated = inflatedCluster(joined.value);
  if (!inflated.ok) return inflated;
  const { data } = inflated.value;
  const table = parameterRows(data);
  if (!table.ok) return table;
  const rest = clusterObjects(data.subarray(table.value.next), 6);
  if (!rest.ok) return rest;
  const remote = rest.value.find((object) => object.name === 'REM_VAR_NAME');
  const named = remote === undefined ? undefined : parameterValue(remote);
  if (named !== undefined && !named.ok) return named;
  const remoteVariant = named?.value;
  const read = table.value.rows.map(checkOf);
  return {
    ok: true,
    value: {
      checks: read.map((each) => each.check),
      ...(typeof remoteVariant === 'string' && remoteVariant !== ''
        ? { remoteVariant }
        : {}),
      unread: read.flatMap((each) => each.unread),
    },
  };
}
