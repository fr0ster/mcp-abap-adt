/**
 * The check-variant view of a cluster (`lib/clusters/checkVariantCluster.ts`)
 * over real `SCICHKV_PA` rows (`tests/fixtures/clusters`, variants SAP
 * delivers, on premise, 2026-12-30). ADT serves one of the two: its document
 * names the same checks, and the class of each stands in the check catalogue.
 * What is not read is named, and another layout is refused, never guessed.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { classicVariantContent } from '../../../lib/clusters/checkVariantCluster';
import {
  type ClusterRow,
  inflatedCluster,
  joinedRows,
} from '../../../lib/clusters/exportCluster';
import { parseCheckVariant } from '../../../lib/strategies/checkVariantDocument';
import { corpusBody } from '../../helpers/adtCorpus';
import { repositoryRoot } from '../../helpers/repoRoot';

interface ClusterFixture {
  readonly rows: readonly {
    readonly SRTF2: string;
    readonly CLUSTR: string;
    readonly CLUSTD: string;
  }[];
}

function rowsOf(variant: string): ClusterRow[] {
  const file = path.join(
    repositoryRoot(__dirname),
    'tests',
    'fixtures',
    'clusters',
    `SCICHKV_PA_${variant}.json`,
  );
  const read: ClusterFixture = JSON.parse(fs.readFileSync(file, 'utf8'));
  return read.rows.map((row) => ({
    srtf2: row.SRTF2,
    clustr: row.CLUSTR,
    clustd: row.CLUSTD,
  }));
}

function contentOf(rows: readonly ClusterRow[]) {
  const content = classicVariantContent(rows);
  assert.ok(content.ok, JSON.stringify(content));
  return content.value;
}

function reasonOf(rows: readonly ClusterRow[]): string {
  const content = classicVariantContent(rows);
  assert.equal(content.ok, false);
  return content.ok ? '' : content.reason;
}

/** The variant's content without the cluster's header and compression. */
function dataOf(variant: string): Buffer {
  const joined = joinedRows(rowsOf(variant));
  assert.ok(joined.ok);
  const inflated = inflatedCluster(joined.value);
  assert.ok(inflated.ok);
  return Buffer.from(inflated.value.data);
}

/** A row of `data` compressed as SAP writes it: two bits saying no more to skip, then the DEFLATE data. */
function rowOf(data: Buffer): ClusterRow {
  const deflated = deflateRawSync(data);
  const stream = Buffer.alloc(deflated.length + 1);
  for (let i = 0; i < stream.length; i += 1) {
    stream[i] =
      (((deflated[i] ?? 0) << 2) & 0xff) | ((deflated[i - 1] ?? 0) >> 6);
  }
  const header = Buffer.alloc(24);
  header[0] = 0xff;
  header[1] = 0x06;
  header.write('4103', 8, 'latin1');
  header.writeUInt32LE(data.length, 16);
  Buffer.from([0x12, 0x1f, 0x9d, 0x02]).copy(header, 20);
  const bytes = Buffer.concat([header, stream]);
  return {
    srtf2: '0',
    clustr: String(bytes.length),
    clustd: bytes.toString('hex').toUpperCase(),
  };
}

const READ = 'SAP_CP_READINESS';
const PARTLY = 'SAP_CP_READINESS_INTERNAL';

describe('the checks of a check variant, from its cluster', () => {
  it('every check by its class, its parameters by their internal names', () => {
    const { checks, unread, remoteVariant } = contentOf(rowsOf(READ));
    assert.deepEqual(unread, []);
    assert.equal(remoteVariant, undefined);
    assert.deepEqual(
      checks.map((each) => each.class),
      [
        'CL_CI_TEST_ADMISSIBLE_4_CLOUD',
        'CL_CLS_CI_CHECK_ENVIRONMENT',
        'CL_CI_TEST_NO_ORDER_BY',
        'CL_CI_TEST_SEARCH_DB_OPS_IN_PC',
        'CL_CI_TEST_CRITICAL_STATEMENTS',
        'CL_CI_TEST_FIND_DYN_SQL',
        'CL_CI_TEST_SEARCH_ABAP_PATTERN',
        'CL_CI_TEST_EXTENDED_CHECK_VERS',
      ],
    );
  });

  it('as many checks as ADT names of the same variant, a value and a list of values the same', () => {
    const { checks } = contentOf(rowsOf(READ));
    const adt = parseCheckVariant(
      corpusBody(
        'atc-check-variant-repository--01-checkvariants-sap_cp_readiness',
      ),
    );
    assert.equal(checks.length, adt.checks.length);
    const values = (of: readonly { readonly name: string }[] | undefined) =>
      (of ?? []).map((each) => ('value' in each ? each.value : undefined));
    assert.deepEqual(
      values(
        checks.find((each) => each.class === 'CL_CI_TEST_SEARCH_ABAP_PATTERN')
          ?.parameters,
      ),
      values(
        adt.checks.find((each) => each.check === 'CI_SEARCH_ABAP_PATTERN')
          ?.parameters,
      ),
    );
  });

  it('a table that is not read is named with its check, the other checks answered', () => {
    const { checks, unread } = contentOf(rowsOf(PARTLY));
    assert.equal(checks.length, 2);
    assert.equal(checks[0]?.parameters.length, 4);
    assert.deepEqual(
      unread.map(({ class: name, reason }) => [name, reason]),
      [['CL_CLS_CI_CHECK_ENVIRONM_IMPR', 'deep-table-rows']],
    );
  });

  it('the variant of a remote system is answered when the cluster names one', () => {
    const data = dataOf(READ);
    const name = Buffer.from('REM_VAR_NAME', 'utf16le');
    const at = data.indexOf(name);
    assert.ok(at > 0);
    const value = data.indexOf(0xbc, at + name.length) + 5;
    data.write('ZREMOTE', value, 'utf16le');
    assert.equal(contentOf([rowOf(data)]).remoteVariant, 'ZREMOTE');
  });
});

/** A check whose first parameter is a structure (marker `02`), as SAP stores it (on premise, 2026-12-31). */
const CHECK_WITH_STRUCTURE = Buffer.from(
  [
    'bc0000003c43004c005f00430049005f0054004500530054005f005000520045',
    '005400540059005f005000520049004e00540020002000200020002000200020',
    '00bdca000000aeff060201010280003431303300000000020e000000000a0000',
    '00690400000000000000000000000000000000000000004300410053004500ab',
    '0e000000000aaa000000000002aa000000000002aa000000000002aa00000000',
    '0002aa000000000002ac0e000000000abc0000000a20002000200020005800bd',
    '0100000000000200000034060000000000000000000000000000000000000000',
    '49004e00440045004e005400bc000000025800bd04cbbc000000083000300030',
    '000000bd',
  ].join(''),
  'hex',
);

/** A variant of one check: the `PARAMETER` table's measured header, one row declared, `check`, and the ends. */
function variantOf(check: Buffer): Buffer {
  const data = dataOf(READ);
  const header = data.subarray(0, data.indexOf(0xbe) + 5);
  return Buffer.concat([
    header,
    Buffer.from([0, 0, 0, 1]),
    check,
    Buffer.from([0xbf, 0x04]),
  ]);
}

describe('a parameter that is a structure', () => {
  it('its values are answered in their order, and the parameters after it', () => {
    const content = contentOf([rowOf(variantOf(CHECK_WITH_STRUCTURE))]);
    assert.deepEqual(content.unread, []);
    assert.deepEqual(content.checks, [
      {
        class: 'CL_CI_TEST_PRETTY_PRINT',
        parameters: [
          { name: 'CASE', value: ['', '', '', '', 'X'] },
          { name: 'INDENT', value: 'X' },
        ],
      },
    ]);
  });

  it('a structure as long as its fields are not is refused, named with its check', () => {
    const check = Buffer.from(CHECK_WITH_STRUCTURE);
    // The first field's length: 4 bytes for the 2 that are there.
    check[check.indexOf(Buffer.from('aa000000000002', 'hex')) + 6] = 4;
    const content = contentOf([rowOf(variantOf(check))]);
    assert.deepEqual(
      content.unread.map((each) => [each.class, each.reason]),
      [['CL_CI_TEST_PRETTY_PRINT', 'row-length-mismatch']],
    );
  });
});

describe('another layout is refused with its reason', () => {
  it('a descriptor that was not measured', () => {
    const data = dataOf(READ);
    // The length of the class's field.
    data[56] = 0x3e;
    assert.equal(reasonOf([rowOf(data)]), 'record-not-measured');
  });

  it('content that ends inside the checks', () => {
    const data = dataOf(READ);
    assert.equal(reasonOf([rowOf(data.subarray(0, 200))]), 'record-truncated');
  });

  it('no rows', () => {
    assert.equal(reasonOf([]), 'no-rows');
  });
});
