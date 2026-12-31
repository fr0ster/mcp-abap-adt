/**
 * The decoder of the data clusters SAP keeps in database tables
 * (`EXPORT … TO DATABASE`): one module for every reader of such a table —
 * the long texts of `STXL` (`longTextLines.ts`, the one view today), the
 * application-log messages of `BALDAT` and the variant values of `VARI`
 * read by the same code.
 *
 * Format source: the published description of the cluster format in
 * aamelin1/sap-long-texts (MIT licence), checked against rows read on
 * premise (2026-12-23 `STXL`, 2026-12-24 `BALDAT` and `VARI`) and what
 * `RFC_READ_TEXT`, `BAPI_APPLICATIONLOG_GETDETAIL` and
 * `RS_VARIANT_CONTENTS_RFC` gave for them. This file is written for this
 * server; no code of that project is copied.
 *
 * What is read, in order:
 *
 * 1. **The rows.** A cluster is cut over rows of one key, numbered by
 *    `SRTF2` from 0 with no gap; each row's `CLUSTD` holds `CLUSTR` bytes
 *    of it (the data preview answers `CLUSTD` as hex of the whole field,
 *    zero-padded past `CLUSTR`; 7902 bytes in `STXL`, 2886 in `VARI`, 512 in
 *    `BALDAT`, where each `BLOCK` of a log is a cluster of its own). Joined
 *    in `SRTF2` order, sorted here.
 * 2. **The header**, in the first row only: `FF`, the version, the code
 *    page as four ASCII digits at bytes 8–11, the length of the
 *    decompressed data as a little-endian 32-bit integer at 16–19, then the
 *    LZH marker `12 1F 9D 02` at 20–23. Measured and read: version `06`
 *    with code page `4103` (UTF-16LE). Version `05` with `1100` (Latin-1)
 *    has its layout written below from the format description and one
 *    sample no second reader confirmed, so its header is refused
 *    (`version-not-measured`) until a sample is verified and committed.
 * 3. **The compressed stream** from byte 24: read least significant bit
 *    first, its first two bits give how many more bits to skip; after
 *    `2 + that` bits it is plain raw DEFLATE, inflated by node's zlib.
 * 4. **The objects**, one after another until `04` ends the cluster. Each
 *    opens with its kind — `01` a single field, `02` a flat structure (its
 *    fields, then one row as a single field has), `03` a table, `06` a deep
 *    table — its type, decimals and length, and its name (version 6: a
 *    32-byte header, the name's length at +11, the name in UTF-16 after it;
 *    version 5: 15 bytes, the length at +6, the name in Latin-1). Then its
 *    descriptors: `AA` a field (type at +1, decimals at +2 and its length in
 *    bytes at +3 on version 6; length at +2 on version 5), `AF` padding of
 *    a given length (not a value), `AD`/`AE` a row's begin and end, `A0`/`A1`
 *    and `AB`/`AC` a nested structure's begin and end (7 bytes each on
 *    version 6, 4 on version 5); a field inside a nested row (an `AD` within
 *    an `AD`) is a deep component. A table on version 6 then declares its
 *    row length and row count (`BE`, 4 bytes each). Rows follow: `BC`, a
 *    length and the bytes, then `BD` (version 6); `BB` and a row of the
 *    declared fields' length (version 5, no `BD`). A version-6 table ends
 *    with `BF`.
 *
 * Only what was measured is read; anything else is refused with a fixed
 * reason, never guessed: another version or code page, a marker not
 * listed, a row not as long as its fields, a field type not listed, a deep
 * table's rows (seen only empty — a deep table holding rows is refused,
 * named). Plain code, no regular expression; nothing here throws past its
 * caller — every malformed input is a refusal.
 */
import { constants as bufferConstants } from 'node:buffer';
import { inflateRawSync } from 'node:zlib';

/** Why a cluster was not decoded: one fixed reason each. */
export type ClusterRefusal =
  | 'no-rows'
  | 'row-number-unreadable'
  | 'row-number-repeated'
  | 'row-number-gap'
  | 'row-length-unreadable'
  | 'row-data-not-hex'
  | 'row-length-past-data'
  | 'header-truncated'
  | 'not-a-cluster'
  | 'version-not-measured'
  | 'code-page-not-measured'
  | 'compression-not-measured'
  | 'inflate-failed'
  | 'declared-length-too-large'
  | 'length-mismatch'
  | 'record-truncated'
  | 'record-not-measured'
  | 'record-out-of-order'
  | 'row-length-mismatch'
  | 'row-count-mismatch'
  | 'deep-table-rows'
  | 'field-rows-not-one'
  | 'text-length-odd'
  | 'packed-digit-not-decimal'
  | 'field-type-not-measured'
  | 'packed-sign-not-measured'
  | 'no-end'
  | 'data-after-end';

/** The words of each refusal: the one place they are made. */
export const CLUSTER_REFUSAL_WORDS: Readonly<Record<ClusterRefusal, string>> = {
  'no-rows': 'no cluster rows were read for this key',
  'row-number-unreadable': 'a row number (SRTF2) is not a whole number',
  'row-number-repeated': 'a row number (SRTF2) is given twice',
  'row-number-gap':
    'the row numbers (SRTF2) do not run from 0 without a gap: a row is missing',
  'row-length-unreadable': 'a row length (CLUSTR) is not a whole number',
  'row-data-not-hex': 'a row (CLUSTD) is not hexadecimal',
  'row-length-past-data':
    'a row length (CLUSTR) is longer than the row (CLUSTD) holds',
  'header-truncated': 'the cluster is shorter than its header',
  'not-a-cluster': 'the data does not start as a cluster (FF)',
  'version-not-measured':
    'the cluster version is not the one measured (06); 05 is refused until a sample is verified',
  'code-page-not-measured':
    'the cluster code page is not the one measured for its version (06: 4103, UTF-16LE; 05: 1100, Latin-1)',
  'compression-not-measured':
    'the cluster is not compressed the way measured (LZH, 12 1F 9D 02)',
  'inflate-failed': 'the compressed data does not inflate',
  'declared-length-too-large':
    'the header declares more decompressed data than one buffer can hold',
  'length-mismatch':
    'the decompressed data is not as long as the header declares',
  'record-truncated': 'a record of the cluster is cut short',
  'record-not-measured': 'a record of the cluster has a marker not measured',
  'record-out-of-order': 'a record of the cluster stands where none is read',
  'row-length-mismatch': 'a row is not as long as its declared fields',
  'row-count-mismatch': 'a table holds another number of rows than it declares',
  'field-rows-not-one': 'a single field holds another number of rows than one',
  'text-length-odd':
    'a character field of a UTF-16 cluster has an odd number of bytes',
  'packed-digit-not-decimal':
    'a packed number holds a digit nibble that is not decimal (0-9)',
  'deep-table-rows':
    'a deep table holds rows, which are not read yet (only empty ones were measured)',
  'field-type-not-measured': 'a field has a type not measured',
  'packed-sign-not-measured':
    'a packed number ends in a sign nibble not measured (C, D, F)',
  'no-end': 'the cluster ends before its end record',
  'data-after-end': 'data follows the end of the cluster',
};

/** A decoding's result: the value, or the refusal and where it was found. */
export type Decoded<T, R extends string = ClusterRefusal> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly reason: R;
      /** The byte offset in the data the refusal was found at, where one applies. */
      readonly at?: number | undefined;
      /** The object the refusal is about, where one applies. */
      readonly object?: string | undefined;
    };

/** A refusal of `reason`, at `at` and about `object` when given. */
function refused<T>(
  reason: ClusterRefusal,
  at?: number,
  object?: string,
): Decoded<T> {
  return {
    ok: false,
    reason,
    ...(at === undefined ? {} : { at }),
    ...(object === undefined ? {} : { object }),
  };
}

/** One row of a cluster table as the SQL read answers it: each field as text. */
export interface ClusterRow {
  /** `SRTF2`: the row's number within its key. */
  readonly srtf2: string;
  /** `CLUSTR`: how many bytes of `CLUSTD` belong to the cluster. */
  readonly clustr: string;
  /** `CLUSTD`: the row's bytes, as hex. */
  readonly clustd: string;
}

/** `text` read as a whole non-negative number: digits only, white space around dropped. */
function wholeNumber(text: string): number | undefined {
  const digits = text.trim();
  if (digits.length === 0) return undefined;
  let value = 0;
  for (const char of digits) {
    const digit = char.charCodeAt(0) - 48;
    if (digit < 0 || digit > 9) return undefined;
    value = value * 10 + digit;
    if (!Number.isSafeInteger(value)) return undefined;
  }
  return value;
}

/** The value of one hex digit, `undefined` for any other character. */
function hexDigit(code: number): number | undefined {
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 65 && code <= 70) return code - 55;
  if (code >= 97 && code <= 102) return code - 87;
  return undefined;
}

/** The first `count` bytes of the hex `text`, or `undefined` when they are not hex. */
function hexBytes(text: string, count: number): Buffer | undefined {
  if (text.length < count * 2) return undefined;
  const bytes = Buffer.alloc(count);
  for (let i = 0; i < count; i += 1) {
    const high = hexDigit(text.charCodeAt(2 * i));
    const low = hexDigit(text.charCodeAt(2 * i + 1));
    if (high === undefined || low === undefined) return undefined;
    bytes[i] = high * 16 + low;
  }
  return bytes;
}

/**
 * The cluster the rows of one key hold: sorted by `SRTF2`, which must run
 * from 0 with no gap, and each row's first `CLUSTR` bytes joined.
 */
export function joinedRows(rows: readonly ClusterRow[]): Decoded<Buffer> {
  if (rows.length === 0) return refused('no-rows');
  const numbered: { readonly n: number; readonly row: ClusterRow }[] = [];
  for (const row of rows) {
    const n = wholeNumber(row.srtf2);
    if (n === undefined) return refused('row-number-unreadable');
    numbered.push({ n, row });
  }
  numbered.sort((a, b) => a.n - b.n);
  const parts: Buffer[] = [];
  for (let i = 0; i < numbered.length; i += 1) {
    const entry = numbered[i];
    if (entry === undefined) return refused('no-rows');
    if (entry.n !== i) {
      return refused(entry.n < i ? 'row-number-repeated' : 'row-number-gap');
    }
    const length = wholeNumber(entry.row.clustr);
    if (length === undefined) return refused('row-length-unreadable');
    const hex = entry.row.clustd.trim();
    if (hex.length < length * 2) return refused('row-length-past-data');
    const bytes = hexBytes(hex, length);
    if (bytes === undefined) return refused('row-data-not-hex');
    parts.push(bytes);
  }
  return { ok: true, value: Buffer.concat(parts) };
}

/** The header's measured values. */
const CLUSTER_MARK = 0xff;
/** The measured versions and the code page each was measured with. */
export type ClusterVersion = 5 | 6;
/** The versions whose header is read: those measured against another reader. */
const MEASURED_VERSIONS: ReadonlySet<number> = new Set([6]);
const CODE_PAGES: Readonly<Record<ClusterVersion, string>> = {
  6: '4103',
  5: '1100',
};
const LZH_MARK = [0x12, 0x1f, 0x9d, 0x02] as const;
const HEADER_LENGTH = 24;

/** What a cluster's header says. */
export interface ClusterHeader {
  readonly version: ClusterVersion;
  /** The code page, as its four ASCII characters. */
  readonly codePage: string;
  /** The length of the decompressed data. */
  readonly length: number;
}

/** The header of `cluster`, refused where it is not one measured. */
export function clusterHeader(cluster: Buffer): Decoded<ClusterHeader> {
  if (cluster.length < HEADER_LENGTH) return refused('header-truncated');
  if (cluster[0] !== CLUSTER_MARK) return refused('not-a-cluster', 0);
  const byte = cluster[1];
  if (byte !== 6 || !MEASURED_VERSIONS.has(byte)) {
    return refused('version-not-measured', 1);
  }
  const version: ClusterVersion = byte;
  const codePage = cluster.toString('latin1', 8, 12);
  if (codePage !== CODE_PAGES[version]) {
    return refused('code-page-not-measured', 8);
  }
  for (let i = 0; i < LZH_MARK.length; i += 1) {
    if (cluster[20 + i] !== LZH_MARK[i]) {
      return refused('compression-not-measured', 20 + i);
    }
  }
  return {
    ok: true,
    value: { version, codePage, length: cluster.readUInt32LE(16) },
  };
}

/**
 * `stream` shifted right by `bits` (fewer than 8), least significant bit
 * first: byte `i` takes the high bits of byte `i` and the low bits of the
 * next.
 */
function shiftedRight(stream: Buffer, bits: number): Buffer {
  const shifted = Buffer.alloc(stream.length);
  for (let i = 0; i < stream.length; i += 1) {
    const low = (stream[i] ?? 0) >> bits;
    const high = ((stream[i + 1] ?? 0) << (8 - bits)) & 0xff;
    shifted[i] = low | high;
  }
  return shifted;
}

/** A cluster's decompressed data and its header. */
export interface InflatedCluster {
  readonly header: ClusterHeader;
  readonly data: Buffer;
}

/** The decompressed data of `cluster`, as long as its header declares. */
export function inflatedCluster(cluster: Buffer): Decoded<InflatedCluster> {
  const header = clusterHeader(cluster);
  if (!header.ok) return header;
  const stream = cluster.subarray(HEADER_LENGTH);
  if (stream.length === 0) return refused('inflate-failed', HEADER_LENGTH);
  // The first two bits say how many more to skip before the DEFLATE data.
  const skip = 2 + ((stream[0] ?? 0) & 0b11);
  // zlib refuses a `maxOutputLength` above one buffer's size for the
  // option itself: a declaration that large is its own refusal.
  if (header.value.length > bufferConstants.MAX_LENGTH) {
    return refused('declared-length-too-large', 16);
  }
  let data: Buffer;
  try {
    // The declared length bounds the output: the data's own, not ours.
    data = inflateRawSync(shiftedRight(stream, skip), {
      maxOutputLength: Math.max(1, header.value.length),
    });
  } catch (thrown) {
    // zlib refuses output past `maxOutputLength` with a RangeError: the
    // data is longer than declared. Anything else is a stream it cannot read.
    return thrown instanceof RangeError
      ? refused('length-mismatch')
      : refused('inflate-failed', HEADER_LENGTH);
  }
  if (data.length !== header.value.length) return refused('length-mismatch');
  return { ok: true, value: { header: header.value, data } };
}

/** The field types measured, by their type byte. */
export type FieldType = 'C' | 'D' | 'P' | 'T' | 'X' | 'N' | 'I';
const FIELD_TYPES: ReadonlyMap<number, FieldType> = new Map([
  [0, 'C'],
  [1, 'D'],
  [2, 'P'],
  [3, 'T'],
  [4, 'X'],
  [6, 'N'],
  [8, 'I'],
]);

/** One declared field of an object's row. */
export interface ClusterField {
  /** The type byte as stored; its letter where measured. */
  readonly typeByte: number;
  readonly type: FieldType | undefined;
  /** The decimals of a packed field (version 6; 0 on version 5). */
  readonly decimals: number;
  /** The field's length in bytes. */
  readonly length: number;
  /** Alignment padding (`AF`): bytes of the row that are no value. */
  readonly padding: boolean;
}

/** What an object of a cluster is. */
export type ClusterObjectKind = 'field' | 'structure' | 'table' | 'deep-table';

/** One object of a cluster: its kind, name, declared fields and rows. */
export interface ClusterObject {
  readonly kind: ClusterObjectKind;
  readonly name: string;
  /** The fields of a row, padding included, in order. */
  readonly fields: readonly ClusterField[];
  /** Each row's bytes, as long as its fields together. */
  readonly rows: readonly Buffer[];
}

/** A decoded cluster: its version (which says how its text is encoded) and its objects. */
export interface ClusterObjects {
  readonly version: ClusterVersion;
  readonly objects: readonly ClusterObject[];
}

/** The object markers measured. */
const OBJECT_KINDS: ReadonlyMap<number, ClusterObjectKind> = new Map([
  [0x01, 'field'],
  [0x02, 'structure'],
  [0x03, 'table'],
  [0x06, 'deep-table'],
]);
/** The descriptor markers. */
const FIELD = 0xaa;
const PADDING = 0xaf;
const ROW_BEGIN = 0xad;
const ROW_END_DESCRIPTOR = 0xae;
const GROUP_MARKS: ReadonlySet<number> = new Set([
  ROW_BEGIN,
  ROW_END_DESCRIPTOR,
  0xa0,
  0xa1,
  0xab,
  0xac,
]);
const ROWS_DECLARED = 0xbe;
const ROW_SIZED = 0xbc;
const ROW_FIXED = 0xbb;
const ROW_END = 0xbd;
const TABLE_END = 0xbf;
const CLUSTER_END = 0x04;

/** The layout of one version's records. */
interface Layout {
  readonly objectHeader: number;
  /** Where in an object's header its name's length stands. */
  readonly nameLengthAt: number;
  readonly nameBytesPerChar: number;
  readonly nameEncoding: 'utf16le' | 'latin1';
  readonly descriptor: number;
  /** Where in a descriptor its length stands, and how many bytes it takes. */
  readonly lengthAt: number;
  readonly lengthBytes: 2 | 4;
  readonly decimalsAt: number | undefined;
  /** Rows end with `BD`; tables declare their rows (`BE`) and end with `BF`. */
  readonly framed: boolean;
}

const LAYOUTS: Readonly<Record<ClusterVersion, Layout>> = {
  6: {
    objectHeader: 32,
    nameLengthAt: 11,
    nameBytesPerChar: 2,
    nameEncoding: 'utf16le',
    descriptor: 7,
    lengthAt: 3,
    lengthBytes: 4,
    decimalsAt: 2,
    framed: true,
  },
  5: {
    objectHeader: 15,
    nameLengthAt: 6,
    nameBytesPerChar: 1,
    nameEncoding: 'latin1',
    descriptor: 4,
    lengthAt: 2,
    lengthBytes: 2,
    decimalsAt: undefined,
    framed: false,
  },
};

/** `data` holds `length` bytes from `at`. */
function holds(data: Buffer, at: number, length: number): boolean {
  return at + length <= data.length;
}

/** The big-endian length of `bytes` bytes at `at`. */
function lengthAt(data: Buffer, at: number, bytes: 2 | 4): number {
  return bytes === 4 ? data.readUInt32BE(at) : data.readUInt16BE(at);
}

/** One object read, and where the next record starts. */
interface ReadObject {
  readonly object: ClusterObject;
  readonly next: number;
}

/** The object whose header starts at `p`. */
function objectAt(
  data: Buffer,
  start: number,
  kind: ClusterObjectKind,
  layout: Layout,
): Decoded<ReadObject> {
  if (!holds(data, start, layout.objectHeader)) {
    return refused('record-truncated', start);
  }
  const nameLength =
    (data[start + layout.nameLengthAt] ?? 0) * layout.nameBytesPerChar;
  const nameStart = start + layout.objectHeader;
  if (!holds(data, nameStart, nameLength)) {
    return refused('record-truncated', start);
  }
  const name = data.toString(
    layout.nameEncoding,
    nameStart,
    nameStart + nameLength,
  );
  const headerType = data[start + 1] ?? 0;
  const headerField: ClusterField = {
    typeByte: headerType,
    type: FIELD_TYPES.get(headerType),
    decimals: layout.decimalsAt === undefined ? 0 : (data[start + 2] ?? 0),
    length: lengthAt(data, start + layout.lengthAt, layout.lengthBytes),
    padding: false,
  };
  let p = nameStart + nameLength;
  // The descriptors: the fields of a row, at the row's own depth.
  const fields: ClusterField[] = [];
  let depth = 0;
  let deep = false;
  while (p < data.length) {
    const marker = data[p] ?? 0;
    if (marker !== FIELD && marker !== PADDING && !GROUP_MARKS.has(marker)) {
      break;
    }
    if (!holds(data, p, layout.descriptor)) {
      return refused('record-truncated', p, name);
    }
    if (marker === ROW_BEGIN) {
      depth += 1;
      if (depth > 1) deep = true;
    } else if (marker === ROW_END_DESCRIPTOR) {
      depth -= 1;
      // A row's end before its begin: the descriptors do not nest.
      if (depth < 0) return refused('record-out-of-order', p, name);
    } else if ((marker === FIELD || marker === PADDING) && depth <= 1) {
      const typeByte = data[p + 1] ?? 0;
      fields.push({
        typeByte,
        type: FIELD_TYPES.get(typeByte),
        decimals:
          layout.decimalsAt === undefined
            ? 0
            : (data[p + layout.decimalsAt] ?? 0),
        length: lengthAt(data, p + layout.lengthAt, layout.lengthBytes),
        padding: marker === PADDING,
      });
    }
    p += layout.descriptor;
  }
  if (kind === 'field' && fields.length === 0) fields.push(headerField);
  /** One row, neither declared nor ended: a field and a structure. */
  const single = kind === 'field' || kind === 'structure';
  let rowLength = 0;
  for (const field of fields) rowLength += field.length;
  let rowCount: number | undefined;
  if (layout.framed && !single) {
    if (data[p] !== ROWS_DECLARED)
      return refused('record-out-of-order', p, name);
    if (!holds(data, p, 9)) return refused('record-truncated', p, name);
    const declaredLength = data.readUInt32BE(p + 1);
    rowCount = data.readUInt32BE(p + 5);
    if (kind === 'deep-table' && rowCount > 0) {
      return refused('deep-table-rows', p, name);
    }
    if (declaredLength !== rowLength && !(deep && rowCount === 0)) {
      return refused('row-length-mismatch', p, name);
    }
    p += 9;
  }
  const rows: Buffer[] = [];
  while (p < data.length) {
    const marker = data[p];
    if (marker === ROW_SIZED && layout.framed) {
      if (!holds(data, p, 5)) return refused('record-truncated', p, name);
      const length = data.readUInt32BE(p + 1);
      if (length !== rowLength) return refused('row-length-mismatch', p, name);
      if (!holds(data, p + 5, length + 1)) {
        return refused('record-truncated', p, name);
      }
      if (data[p + 5 + length] !== ROW_END) {
        return refused('record-out-of-order', p + 5 + length, name);
      }
      rows.push(data.subarray(p + 5, p + 5 + length));
      p += 5 + length + 1;
    } else if (marker === ROW_FIXED && !layout.framed) {
      if (!holds(data, p + 1, rowLength)) {
        return refused('record-truncated', p, name);
      }
      rows.push(data.subarray(p + 1, p + 1 + rowLength));
      p += 1 + rowLength;
    } else {
      break;
    }
  }
  // A single field or structure holds exactly one row (measured: one `BC`, no `BE`/`BF`).
  if (single && rows.length !== 1) {
    return refused('field-rows-not-one', p, name);
  }
  if (layout.framed && !single) {
    if (p >= data.length) return refused('no-end', p, name);
    if (data[p] !== TABLE_END) return refused('record-out-of-order', p, name);
    if (rows.length !== rowCount) {
      return refused('row-count-mismatch', p, name);
    }
    p += 1;
  }
  return { ok: true, value: { object: { kind, name, fields, rows }, next: p } };
}

/**
 * The objects of a decompressed cluster of `version`, read record by
 * record until its end: each object's header, descriptors, declared rows
 * and rows, each row checked against its fields' length.
 */
export function clusterObjects(
  data: Buffer,
  version: ClusterVersion,
): Decoded<readonly ClusterObject[]> {
  const layout = LAYOUTS[version];
  const objects: ClusterObject[] = [];
  let p = 0;
  while (p < data.length) {
    const marker = data[p] ?? 0;
    if (marker === CLUSTER_END) {
      if (p + 1 !== data.length) return refused('data-after-end', p + 1);
      return { ok: true, value: objects };
    }
    const kind = OBJECT_KINDS.get(marker);
    if (kind === undefined) {
      return GROUP_MARKS.has(marker) ||
        marker === FIELD ||
        marker === PADDING ||
        marker === ROWS_DECLARED ||
        marker === ROW_SIZED ||
        marker === ROW_FIXED ||
        marker === ROW_END ||
        marker === TABLE_END
        ? refused('record-out-of-order', p)
        : refused('record-not-measured', p);
    }
    const read = objectAt(data, p, kind, layout);
    if (!read.ok) return read;
    objects.push(read.value.object);
    p = read.value.next;
  }
  return refused('no-end', data.length);
}

/** The objects the rows of one key hold: joined, inflated, read. */
export function decodedCluster(
  rows: readonly ClusterRow[],
): Decoded<ClusterObjects> {
  const joined = joinedRows(rows);
  if (!joined.ok) return joined;
  const inflated = inflatedCluster(joined.value);
  if (!inflated.ok) return inflated;
  const { header, data } = inflated.value;
  const objects = clusterObjects(data, header.version);
  if (!objects.ok) return objects;
  return {
    ok: true,
    value: { version: header.version, objects: objects.value },
  };
}

/** A field's value: text for the character types and packed numbers, a number for `I`. */
export type FieldValue = string | number;

/** `text` without the blanks at its end. */
function trimmedEnd(text: string): string {
  let end = text.length;
  while (end > 0 && text.charCodeAt(end - 1) === 0x20) end -= 1;
  return text.slice(0, end);
}

/** A packed number's digits with its decimals, its sign from the last nibble; or why it is not one. */
function packed(
  bytes: Buffer,
  decimals: number,
): FieldValue | 'packed-digit-not-decimal' | 'packed-sign-not-measured' {
  let digits = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const byte = bytes[i] ?? 0;
    const high = byte >> 4;
    const low = byte & 0x0f;
    // Every nibble is a digit but the last, which is the sign.
    if (high > 9 || (i < bytes.length - 1 && low > 9)) {
      return 'packed-digit-not-decimal';
    }
    digits += `${high}${i < bytes.length - 1 ? low : ''}`;
  }
  const sign =
    bytes.length === 0 ? 0x0c : (bytes[bytes.length - 1] ?? 0) & 0x0f;
  if (sign !== 0x0c && sign !== 0x0d && sign !== 0x0f) {
    return 'packed-sign-not-measured';
  }
  let number = digits;
  let first = 0;
  while (first < number.length - 1 && number[first] === '0') first += 1;
  number = number.slice(first);
  if (decimals > 0) {
    const padded = number.padStart(decimals + 1, '0');
    number = `${padded.slice(0, -decimals)}.${padded.slice(-decimals)}`;
  }
  return sign === 0x0d ? `-${number}` : number;
}

/**
 * The values of `row` of `object`, one per field that is no padding: `C`
 * trailing blanks trimmed, `D` `T` `N` as stored, `P` its digits with its
 * decimals, `X` upper-case hex, `I` a little-endian signed integer; text in
 * UTF-16LE on version 6, Latin-1 on version 5.
 */
export function rowValues(
  object: ClusterObject,
  row: Buffer,
  version: ClusterVersion,
): Decoded<readonly FieldValue[]> {
  const encoding = version === 6 ? 'utf16le' : 'latin1';
  const values: FieldValue[] = [];
  let at = 0;
  for (const field of object.fields) {
    const bytes = row.subarray(at, at + field.length);
    at += field.length;
    if (field.padding) continue;
    switch (field.type) {
      case 'C':
      case 'D':
      case 'T':
      case 'N': {
        if (encoding === 'utf16le' && bytes.length % 2 !== 0) {
          return refused('text-length-odd', undefined, object.name);
        }
        const text = bytes.toString(encoding);
        values.push(field.type === 'C' ? trimmedEnd(text) : text);
        break;
      }
      case 'X':
        values.push(bytes.toString('hex').toUpperCase());
        break;
      case 'I':
        if (bytes.length !== 4) {
          return refused('field-type-not-measured', undefined, object.name);
        }
        values.push(bytes.readInt32LE(0));
        break;
      case 'P': {
        const value = packed(bytes, field.decimals);
        if (
          value === 'packed-digit-not-decimal' ||
          value === 'packed-sign-not-measured'
        ) {
          return refused(value, undefined, object.name);
        }
        values.push(value);
        break;
      }
      default:
        return refused('field-type-not-measured', undefined, object.name);
    }
  }
  if (at !== row.length) {
    return refused('row-length-mismatch', undefined, object.name);
  }
  return { ok: true, value: values };
}
