/**
 * The cluster decoder (`lib/clusters/exportCluster.ts`) and its long-text
 * view (`longTextLines.ts`) over real `STXL` rows: each fixture holds the
 * rows the data preview answered for one text (on premise, 2026-12-23) and
 * the lines `RFC_READ_TEXT` gave for it; the decoded lines must be those,
 * line for line. Then every malformed input is refused with its reason,
 * nothing thrown. Runs in the unit suite; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import {
  CLUSTER_REFUSAL_WORDS,
  type ClusterRow,
  clusterObjects,
  decodedCluster,
  inflatedCluster,
  joinedRows,
  rowValues,
} from '../../../lib/clusters/exportCluster';
import { longTextLines } from '../../../lib/clusters/longTextLines';
import {
  longTextFixture as fixture,
  type LongTextFixture,
  longTextFixtureNames,
} from '../../helpers/longTextPreview';
import { repositoryRoot } from '../../helpers/repoRoot';

function rowsOf(f: LongTextFixture): ClusterRow[] {
  return f.stxl.map((row) => ({
    srtf2: row.SRTF2,
    clustr: row.CLUSTR,
    clustd: row.CLUSTD,
  }));
}

const NAMES = longTextFixtureNames();

describe('every committed fixture decodes to the lines RFC_READ_TEXT gave', () => {
  it('the fixtures are there, one of them cut over several rows', () => {
    assert.ok(NAMES.length >= 4, NAMES.join(', '));
    assert.ok(NAMES.some((name) => fixture(name).stxl.length > 1));
  });

  for (const name of NAMES) {
    it(name, () => {
      const f = fixture(name);
      const decoded = longTextLines(rowsOf(f));
      assert.ok(decoded.ok, JSON.stringify(decoded));
      assert.deepEqual(
        decoded.value.map((l) => ({ TDFORMAT: l.format, TDLINE: l.line })),
        f.expected,
      );
    });
  }

  it('the rows are joined in SRTF2 order whatever order they come in', () => {
    const f = fixture('TEXT_EDI_RECHNUNG_ST_D_SPLIT.json');
    const reversed = [...rowsOf(f)].reverse();
    const decoded = longTextLines(reversed);
    assert.ok(decoded.ok, JSON.stringify(decoded));
    assert.equal(decoded.value.length, f.expected.length);
  });

  it('umlauts are read as UTF-16LE', () => {
    const f = fixture('TEXT_EDI_RECHNUNG_ST_D.json');
    const decoded = longTextLines(rowsOf(f));
    assert.ok(decoded.ok);
    const umlaut = (text: string) =>
      [...text].some((char) => 'äöüÄÖÜß'.includes(char));
    assert.ok(decoded.value.some((l) => umlaut(l.line)));
  });
});

/** The one row of the HG-E fixture, its bytes. */
function smallCluster(): { readonly row: ClusterRow; readonly bytes: Buffer } {
  const [first] = rowsOf(fixture('TEXT_HG-E_ST_E.json'));
  assert.ok(first !== undefined);
  const joined = joinedRows([first]);
  assert.ok(joined.ok);
  return { row: first, bytes: joined.value };
}

/** `bytes` as one row of the data preview's shape. */
function rowOf(bytes: Buffer, srtf2 = '0 '): ClusterRow {
  return {
    srtf2,
    clustr: String(bytes.length),
    clustd: bytes.toString('hex').toUpperCase(),
  };
}

/** The reason `longTextLines` refuses `rows` with. */
function reasonOf(rows: readonly ClusterRow[]): string {
  const decoded = longTextLines(rows);
  assert.equal(decoded.ok, false);
  return decoded.ok ? '' : decoded.reason;
}

/**
 * A cluster of the measured header around `data` deflated: the stream
 * written as SAP writes it, two bits saying no more to skip (`00`), then the
 * DEFLATE data shifted left by those two bits.
 */
function clusterAround(data: Buffer, codePage = '4103'): Buffer {
  const deflated = deflateRawSync(data);
  const stream = Buffer.alloc(deflated.length + 1);
  for (let i = 0; i < stream.length; i += 1) {
    const low = ((deflated[i] ?? 0) << 2) & 0xff;
    const high = (deflated[i - 1] ?? 0) >> 6;
    stream[i] = low | high;
  }
  const header = Buffer.alloc(24);
  header[0] = 0xff;
  header[1] = 0x06;
  header.write(codePage, 8, 'latin1');
  header.writeUInt32LE(data.length, 16);
  Buffer.from([0x12, 0x1f, 0x9d, 0x02]).copy(header, 20);
  return Buffer.concat([header, stream]);
}

describe('a malformed input is refused with its reason, nothing thrown', () => {
  it('no rows', () => {
    assert.equal(reasonOf([]), 'no-rows');
  });

  it('a gap in SRTF2', () => {
    const rows = rowsOf(fixture('TEXT_EDI_RECHNUNG_ST_D_SPLIT.json'));
    assert.equal(reasonOf(rows.filter((_, i) => i !== 1)), 'row-number-gap');
  });

  it('SRTF2 not starting at 0', () => {
    const rows = rowsOf(fixture('TEXT_EDI_RECHNUNG_ST_D_SPLIT.json'));
    assert.equal(reasonOf(rows.slice(1)), 'row-number-gap');
  });

  it('SRTF2 given twice', () => {
    const rows = rowsOf(fixture('TEXT_EDI_RECHNUNG_ST_D_SPLIT.json'));
    const [first] = rows;
    assert.ok(first !== undefined);
    assert.equal(reasonOf([...rows, first]), 'row-number-repeated');
  });

  it('SRTF2 or CLUSTR not a number, CLUSTD not hex or shorter than CLUSTR', () => {
    const { row } = smallCluster();
    assert.equal(reasonOf([{ ...row, srtf2: 'x' }]), 'row-number-unreadable');
    assert.equal(reasonOf([{ ...row, clustr: '-1' }]), 'row-length-unreadable');
    assert.equal(
      reasonOf([{ ...row, clustd: `ZZ${row.clustd.slice(2)}` }]),
      'row-data-not-hex',
    );
    assert.equal(
      reasonOf([{ ...row, clustr: String(row.clustd.length) }]),
      'row-length-past-data',
    );
  });

  it('truncated: a header cut short, a stream cut short', () => {
    const { bytes } = smallCluster();
    assert.equal(reasonOf([rowOf(bytes.subarray(0, 20))]), 'header-truncated');
    assert.equal(
      reasonOf([rowOf(bytes.subarray(0, bytes.length - 40))]),
      'inflate-failed',
    );
  });

  it('not a cluster, another version, another code page, no LZH', () => {
    const { bytes } = smallCluster();
    const changed = (at: number, value: number) => {
      const copy = Buffer.from(bytes);
      copy[at] = value;
      return [rowOf(copy)];
    };
    assert.equal(reasonOf(changed(0, 0xfe)), 'not-a-cluster');
    assert.equal(reasonOf(changed(1, 0x07)), 'version-not-measured');
    // Version 05 (code page 1100) is refused until a sample is verified:
    // whatever its code page says.
    assert.equal(reasonOf(changed(1, 0x05)), 'version-not-measured');
    const v5 = Buffer.from(bytes);
    v5[1] = 0x05;
    v5.write('1100', 8, 'latin1');
    assert.equal(reasonOf([rowOf(v5)]), 'version-not-measured');
    assert.equal(reasonOf(changed(8, 0x31)), 'code-page-not-measured');
    assert.equal(reasonOf(changed(21, 0x00)), 'compression-not-measured');
  });

  it('a wrong declared length', () => {
    const { bytes } = smallCluster();
    const copy = Buffer.from(bytes);
    copy.writeUInt32LE(copy.readUInt32LE(16) - 1, 16);
    assert.equal(reasonOf([rowOf(copy)]), 'length-mismatch');
    copy.writeUInt32LE(copy.readUInt32LE(16) + 2, 16);
    assert.equal(reasonOf([rowOf(copy)]), 'length-mismatch');
  });

  it('a zlib bomb: inflation stops at the declared length, refused, nothing past it kept', () => {
    // 64 MiB of zeros deflate to a few KiB; the header declares 100 bytes.
    const bomb = clusterAround(Buffer.alloc(64 * 1024 * 1024));
    bomb.writeUInt32LE(100, 16);
    const started = process.hrtime.bigint();
    assert.equal(reasonOf([rowOf(bomb)]), 'length-mismatch');
    // Bounded by the declaration: refused long before 64 MiB are inflated.
    assert.ok(process.hrtime.bigint() - started < 2_000_000_000n);
    // The largest declaration a header holds, over a small stream: refused
    // as the wrong length, the output only as large as the data.
    const { bytes } = smallCluster();
    const declared = Buffer.from(bytes);
    declared.writeUInt32LE(0xffffffff, 16);
    assert.equal(reasonOf([rowOf(declared)]), 'length-mismatch');
  });

  it('the cluster written here round-trips, so the record cases below test the records alone', () => {
    const { bytes } = smallCluster();
    const data = inflatedCluster(bytes);
    assert.ok(data.ok);
    const again = longTextLines([rowOf(clusterAround(data.value.data))]);
    assert.ok(again.ok, JSON.stringify(again));
    assert.equal(again.value.length, 1);
  });

  it('a bad record: a marker not measured, one cut short, rows not as declared, data after the end', () => {
    const { bytes } = smallCluster();
    const inflated = inflatedCluster(bytes);
    assert.ok(inflated.ok);
    const { data } = inflated.value;
    const reasonFor = (changed: Buffer) =>
      reasonOf([rowOf(clusterAround(changed))]);
    // A marker no record has, where the first one stands.
    const unknown = Buffer.from(data);
    unknown[0] = 0x77;
    assert.equal(reasonFor(unknown), 'record-not-measured');
    // The data stops inside the row.
    assert.equal(
      reasonFor(data.subarray(0, data.length - 100)),
      'record-truncated',
    );
    // The end record missing.
    assert.equal(reasonFor(data.subarray(0, data.length - 1)), 'no-end');
    // A byte after the end.
    assert.equal(
      reasonFor(Buffer.concat([data, Buffer.from([0x00])])),
      'data-after-end',
    );
    // The declared row count one more than the rows.
    const be = data.indexOf(0xbe);
    const counted = Buffer.from(data);
    counted.writeUInt32BE(counted.readUInt32BE(be + 5) + 1, be + 5);
    assert.equal(reasonFor(counted), 'row-count-mismatch');
    // The declared row length not the fields' sum.
    const long = Buffer.from(data);
    long.writeUInt32BE(long.readUInt32BE(be + 1) + 2, be + 1);
    assert.equal(reasonFor(long), 'row-length-mismatch');
    // The table marked a deep table: its rows are not read, the refusal names it.
    const deep = Buffer.from(data);
    deep[0] = 0x06;
    const refusedDeep = longTextLines([rowOf(clusterAround(deep))]);
    assert.equal(refusedDeep.ok, false);
    assert.equal(refusedDeep.ok ? '' : refusedDeep.reason, 'deep-table-rows');
    assert.equal(refusedDeep.ok ? '' : refusedDeep.object, 'TLINE');
  });

  it('a table that is not TLINE of a format and a line', () => {
    const { bytes } = smallCluster();
    const inflated = inflatedCluster(bytes);
    assert.ok(inflated.ok);
    const renamed = Buffer.from(inflated.value.data);
    // The first character of the table's name, after its 32-byte header.
    renamed.write('X', 32, 'utf16le');
    const objects = clusterObjects(renamed, 6);
    assert.ok(objects.ok);
    assert.equal(objects.value[0]?.name, 'XLINE');
    assert.equal(reasonOf([rowOf(clusterAround(renamed))]), 'not-a-text-table');
  });

  it('every refusal of the cluster has its words', () => {
    for (const words of Object.values(CLUSTER_REFUSAL_WORDS)) {
      assert.ok(words.length > 0);
    }
  });
});

/** A cluster fixture of another table (`tests/fixtures/clusters`). */
interface OtherFixture {
  readonly rows: readonly {
    readonly SRTF2: string;
    readonly CLUSTR: string;
    readonly CLUSTD: string;
  }[];
  readonly expected: readonly Readonly<Record<string, string>>[];
}

function otherFixture(name: string): OtherFixture {
  return JSON.parse(
    fs.readFileSync(
      path.join(
        repositoryRoot(__dirname),
        'tests',
        'fixtures',
        'clusters',
        name,
      ),
      'utf8',
    ),
  );
}

/** The objects of a fixture's cluster, decoded. */
function objectsOf(f: OtherFixture) {
  const decoded = decodedCluster(
    f.rows.map((row) => ({
      srtf2: row.SRTF2,
      clustr: row.CLUSTR,
      clustd: row.CLUSTD,
    })),
  );
  assert.ok(decoded.ok, JSON.stringify(decoded));
  return decoded.value;
}

/** The values of every row of `object`, decoded. */
function valuesOf(
  cluster: ReturnType<typeof objectsOf>,
  name: string,
): (readonly (string | number)[])[] {
  const object = cluster.objects.find((o) => o.name === name);
  assert.ok(object !== undefined, name);
  return object.rows.map((row) => {
    const values = rowValues(object, row, cluster.version);
    assert.ok(values.ok, JSON.stringify(values));
    return values.value;
  });
}

describe('the same decoder reads the other clusters it is shared by', () => {
  it('an application log (BALDAT): many tables, the messages as BAPI_APPLICATIONLOG_GETDETAIL gave them', () => {
    const f = otherFixture('BALDAT_00000000000013235115.json');
    const cluster = objectsOf(f);
    assert.equal(cluster.version, 6);
    assert.ok(cluster.objects.length > 30);
    assert.ok(cluster.objects.every((o) => o.kind === 'table'));
    // The message table of this log, as its fields lie in this fixture:
    // the number, V1..V4, …, the type, the message class and its number.
    const messages = valuesOf(cluster, 'T_1300').map((v) => ({
      MSGNUMBER: v[0],
      TYPE: v[15],
      ID: v[16],
      NUMBER: v[17],
      V1: v[1],
      V2: v[2],
      V3: v[3],
      V4: v[4],
    }));
    assert.deepEqual(messages, f.expected);
    // A packed timestamp of 7 decimals and an integer read by their types.
    const [first] = valuesOf(cluster, 'T_1300');
    assert.equal(typeof first?.at(-1), 'number');
    assert.ok(String(first?.at(-2)).includes('.'));
  });

  it('a variant (VARI VA): single fields and select-option tables, as RS_VARIANT_CONTENTS_RFC gave them', () => {
    const f = otherFixture('VARI_VA_RMVKON00_MBW_ABR.json');
    const cluster = objectsOf(f);
    const read = cluster.objects.flatMap((o) => {
      const values = valuesOf(cluster, o.name);
      if (o.kind === 'field') {
        return [
          {
            SELNAME: o.name,
            KIND: 'P',
            SIGN: '',
            OPTION: '',
            LOW: String(values[0]?.[0] ?? '').trim(),
            HIGH: '',
          },
        ];
      }
      return values.length === 0
        ? [
            {
              SELNAME: o.name,
              KIND: 'S',
              SIGN: '',
              OPTION: '',
              LOW: '',
              HIGH: '',
            },
          ]
        : values.map(([sign, option, low, high]) => ({
            SELNAME: o.name,
            KIND: 'S',
            SIGN: String(sign),
            OPTION: String(option),
            LOW: String(low).trim(),
            HIGH: String(high).trim(),
          }));
    });
    assert.deepEqual(read, f.expected);
    assert.ok(cluster.objects.some((o) => o.kind === 'field'));
  });
});

/** A version-6 object header: kind, type, length, the name in UTF-16LE. */
function objectHeader(
  kind: number,
  type: number,
  length: number,
  name: string,
): Buffer {
  const header = Buffer.alloc(32);
  header[0] = kind;
  header[1] = type;
  header.writeUInt32BE(length, 3);
  header[11] = name.length;
  return Buffer.concat([header, Buffer.from(name, 'utf16le')]);
}

/** A version-6 descriptor of 7 bytes: marker, type, decimals, length. */
function descriptor(
  marker: number,
  type = 0,
  decimals = 0,
  length = 0,
): Buffer {
  const bytes = Buffer.alloc(7);
  bytes[0] = marker;
  bytes[1] = type;
  bytes[2] = decimals;
  bytes.writeUInt32BE(length, 3);
  return bytes;
}

/** `BE`: a table's row length and row count. */
function declared(rowLength: number, count: number): Buffer {
  const bytes = Buffer.alloc(9);
  bytes[0] = 0xbe;
  bytes.writeUInt32BE(rowLength, 1);
  bytes.writeUInt32BE(count, 5);
  return bytes;
}

/** `BC` <length> <row> `BD`: one row. */
function row(bytes: Buffer): Buffer {
  const head = Buffer.alloc(5);
  head[0] = 0xbc;
  head.writeUInt32BE(bytes.length, 1);
  return Buffer.concat([head, bytes, Buffer.from([0xbd])]);
}

/** A table `T` of one field of `type`, `length` bytes and `decimals`, holding `rows`. */
function oneFieldTable(
  type: number,
  length: number,
  rows: readonly Buffer[],
  decimals = 0,
): Buffer {
  return Buffer.concat([
    objectHeader(0x03, type, length, 'T'),
    descriptor(0xad),
    descriptor(0xaa, type, decimals, length),
    descriptor(0xae),
    declared(length, rows.length),
    ...rows.map(row),
    Buffer.from([0xbf, 0x04]),
  ]);
}

/** The cluster `data` decoded, or its refusal's reason. */
function decodedOf(data: Buffer) {
  return decodedCluster([rowOf(clusterAround(data))]);
}

/** The values of every row of the first object of `data`, or the refusal's reason. */
function firstValues(data: Buffer): unknown {
  const decoded = decodedOf(data);
  if (!decoded.ok) return decoded.reason;
  const [object] = decoded.value.objects;
  assert.ok(object !== undefined);
  return object.rows.map((bytes) => {
    const values = rowValues(object, bytes, decoded.value.version);
    return values.ok ? values.value : values.reason;
  });
}

describe('the records and fields a cluster holds are read only as measured', () => {
  it('a row end before its begin is out of order', () => {
    const data = Buffer.concat([
      objectHeader(0x03, 0, 4, 'T'),
      descriptor(0xae),
      descriptor(0xad),
      descriptor(0xaa, 0, 0, 4),
      descriptor(0xae),
      declared(4, 0),
      Buffer.from([0xbf, 0x04]),
    ]);
    const decoded = decodedOf(data);
    assert.equal(
      decoded.ok ? 'decoded' : decoded.reason,
      'record-out-of-order',
    );
  });

  it('a single field holds exactly one row', () => {
    const field = (rows: readonly Buffer[]) =>
      Buffer.concat([
        objectHeader(0x01, 0, 4, 'F'),
        ...rows.map(row),
        Buffer.from([0x04]),
      ]);
    const ab = Buffer.from('AB', 'utf16le');
    assert.deepEqual(firstValues(field([ab])), [['AB']]);
    assert.equal(firstValues(field([])), 'field-rows-not-one');
    assert.equal(firstValues(field([ab, ab])), 'field-rows-not-one');
  });

  it('a character field of a UTF-16 cluster with an odd number of bytes is refused', () => {
    assert.deepEqual(
      firstValues(oneFieldTable(0, 3, [Buffer.from([0x41, 0, 0x42])])),
      ['text-length-odd'],
    );
  });

  it('a lone surrogate is kept as its code unit, and JSON escapes it', () => {
    const [[value]] = firstValues(
      oneFieldTable(0, 2, [Buffer.from([0x00, 0xd8])]),
    ) as [[string]];
    assert.equal(value, '\ud800');
    assert.equal(JSON.stringify(value), '"\\ud800"');
  });

  it('a packed number: digits and sign read, a bad digit and a bad sign each its own reason', () => {
    assert.deepEqual(
      firstValues(oneFieldTable(2, 3, [Buffer.from([0x01, 0x23, 0x4d])], 2)),
      [['-12.34']],
    );
    assert.deepEqual(
      firstValues(oneFieldTable(2, 2, [Buffer.from([0x1a, 0x2c])])),
      ['packed-digit-not-decimal'],
    );
    assert.deepEqual(
      firstValues(oneFieldTable(2, 2, [Buffer.from([0x12, 0x3e])])),
      ['packed-sign-not-measured'],
    );
  });
});
