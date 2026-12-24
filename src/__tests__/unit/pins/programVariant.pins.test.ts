/**
 * The program-variant read, pinned on each variant on `recordingConnection`:
 * `GetProgramVariant`, and compact `HandlerGet` with `object_type`
 * `PROGRAM_VARIANT` through the same handler, send the `VARID` read of the
 * headers, the `VARIT` read of their texts and the `VARI` read of their
 * values (`RELID` `VA`), each to the free-style data preview, the row count
 * the largest SAP accepts, no `ORDER BY`. SAP's answers are preview
 * documents of a header row, its text and a real variant's `VARI` rows
 * (`tests/fixtures/clusters`, on premise, 2026-12-24).
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe } from 'node:test';
import { previewXml } from '../../helpers/longTextPreview';
import { type McpResult, pinCases } from '../../helpers/pinCases';
import { repositoryRoot } from '../../helpers/repoRoot';

interface VariantFixture {
  readonly rows: readonly {
    readonly SRTF2: string;
    readonly CLUSTR: string;
    readonly CLUSTD: string;
  }[];
}

const VARIANT: VariantFixture = JSON.parse(
  fs.readFileSync(
    path.join(
      repositoryRoot(__dirname),
      'tests',
      'fixtures',
      'clusters',
      'VARI_VA_RMVKON00_MBW_ABR.json',
    ),
    'utf8',
  ),
);

const answers = [
  {
    status: 200,
    data: previewXml(
      ['VARIANT', 'ENAME', 'EDAT', 'AENAME', 'AEDAT'],
      [
        {
          VARIANT: 'MBW_ABR',
          ENAME: 'SAPUSER01',
          EDAT: '20241016',
          AENAME: 'SAPUSER01',
          AEDAT: '20241016',
        },
      ],
    ),
  },
  {
    status: 200,
    data: previewXml(
      ['VARIANT', 'VTEXT'],
      [{ VARIANT: 'MBW_ABR', VTEXT: 'Monthly run' }],
    ),
  },
  {
    status: 200,
    data: previewXml(
      ['VARIANT', 'SRTF2', 'CLUSTR', 'CLUSTD'],
      VARIANT.rows.map((row) => ({
        VARIANT: 'MBW_ABR',
        SRTF2: `${row.SRTF2} `,
        CLUSTR: row.CLUSTR,
        CLUSTD: row.CLUSTD,
      })),
    ),
  },
];

/** The answer holds the variant, its text and its sixteen values. */
function readsTheValues(answer: McpResult): void {
  const [first] = answer.content ?? [];
  const payload = JSON.parse(first?.text ?? 'null');
  const [variant] = payload.variants;
  assert.equal(variant.text, 'Monthly run');
  assert.equal(variant.values.length, 16);
}

describe('onprem', () => {
  pinCases([
    {
      tool: 'GetProgramVariant',
      variant: 'onprem',
      stand: 'recording',
      args: { program: 'RMVKON00', variant: 'MBW_ABR', language: 'E' },
      answers,
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT VARIANT, ENAME, EDAT, ETIME, AENAME, AEDAT, AETIME, PROTECTED, ENVIRONMNT, TRANSPORT\r\nFROM VARID\r\nWHERE REPORT = 'RMVKON00'\r\nAND VARIANT = 'MBW_ABR'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT VARIANT, VTEXT\r\nFROM VARIT\r\nWHERE LANGU = 'E'\r\nAND REPORT = 'RMVKON00'\r\nAND VARIANT = 'MBW_ABR'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT VARIANT, SRTF2, CLUSTR, CLUSTD\r\nFROM VARI\r\nWHERE RELID = 'VA'\r\nAND REPORT = 'RMVKON00'\r\nAND VARIANT = 'MBW_ABR'",
        },
      ],
      ran: readsTheValues,
    },
    {
      tool: 'HandlerGet',
      variant: 'onprem',
      stand: 'recording',
      args: {
        part: 'source',
        object_type: 'PROGRAM_VARIANT',
        program_name: 'RMVKON00',
        variant_name: 'MBW_ABR',
        variant_language: 'E',
      },
      answers,
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT VARIANT, ENAME, EDAT, ETIME, AENAME, AEDAT, AETIME, PROTECTED, ENVIRONMNT, TRANSPORT\r\nFROM VARID\r\nWHERE REPORT = 'RMVKON00'\r\nAND VARIANT = 'MBW_ABR'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT VARIANT, VTEXT\r\nFROM VARIT\r\nWHERE LANGU = 'E'\r\nAND REPORT = 'RMVKON00'\r\nAND VARIANT = 'MBW_ABR'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT VARIANT, SRTF2, CLUSTR, CLUSTD\r\nFROM VARI\r\nWHERE RELID = 'VA'\r\nAND REPORT = 'RMVKON00'\r\nAND VARIANT = 'MBW_ABR'",
        },
      ],
      ran: readsTheValues,
    },
  ]);
});

describe('cloud', () => {
  pinCases([
    {
      tool: 'GetProgramVariant',
      variant: 'cloud',
      stand: 'recording',
      args: { program: 'RMVKON00', variant: 'MBW_ABR', language: 'E' },
      answers,
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT VARIANT, ENAME, EDAT, ETIME, AENAME, AEDAT, AETIME, PROTECTED, ENVIRONMNT, TRANSPORT\r\nFROM VARID\r\nWHERE REPORT = 'RMVKON00'\r\nAND VARIANT = 'MBW_ABR'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT VARIANT, VTEXT\r\nFROM VARIT\r\nWHERE LANGU = 'E'\r\nAND REPORT = 'RMVKON00'\r\nAND VARIANT = 'MBW_ABR'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT VARIANT, SRTF2, CLUSTR, CLUSTD\r\nFROM VARI\r\nWHERE RELID = 'VA'\r\nAND REPORT = 'RMVKON00'\r\nAND VARIANT = 'MBW_ABR'",
        },
      ],
      ran: readsTheValues,
    },
    {
      tool: 'HandlerGet',
      variant: 'cloud',
      stand: 'recording',
      args: {
        part: 'source',
        object_type: 'PROGRAM_VARIANT',
        program_name: 'RMVKON00',
        variant_name: 'MBW_ABR',
        variant_language: 'E',
      },
      answers,
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT VARIANT, ENAME, EDAT, ETIME, AENAME, AEDAT, AETIME, PROTECTED, ENVIRONMNT, TRANSPORT\r\nFROM VARID\r\nWHERE REPORT = 'RMVKON00'\r\nAND VARIANT = 'MBW_ABR'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT VARIANT, VTEXT\r\nFROM VARIT\r\nWHERE LANGU = 'E'\r\nAND REPORT = 'RMVKON00'\r\nAND VARIANT = 'MBW_ABR'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT VARIANT, SRTF2, CLUSTR, CLUSTD\r\nFROM VARI\r\nWHERE RELID = 'VA'\r\nAND REPORT = 'RMVKON00'\r\nAND VARIANT = 'MBW_ABR'",
        },
      ],
      ran: readsTheValues,
    },
  ]);
});
