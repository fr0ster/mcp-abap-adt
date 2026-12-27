/**
 * The application-log read, pinned on each variant on `recordingConnection`:
 * `GetApplicationLog`, and compact `HandlerRead` with `object_type`
 * `APPLICATION_LOG` through the same handler, send the `BALHDR` read, the
 * `BALDAT` read joined with `BALHDR` under the same conditions, and the
 * `T100` read of the messages' short texts, each to the free-style data
 * preview, the row count the largest SAP accepts, no `ORDER BY`. SAP's
 * answers are preview documents of a header row, of a real log's `BALDAT`
 * rows (`tests/fixtures/clusters`, on premise, 2026-12-24) and of its texts.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe } from 'node:test';
import { previewXml } from '../../helpers/longTextPreview';
import { type McpResult, pinCases } from '../../helpers/pinCases';
import { repositoryRoot } from '../../helpers/repoRoot';

interface LogFixture {
  readonly log_handle: string;
  readonly lognumber: string;
  readonly rows: readonly {
    readonly BLOCK: string;
    readonly SRTF2: string;
    readonly CLUSTR: string;
    readonly CLUSTD: string;
  }[];
}

const LOG: LogFixture = JSON.parse(
  fs.readFileSync(
    path.join(
      repositoryRoot(__dirname),
      'tests',
      'fixtures',
      'clusters',
      'BALDAT_00000000000013235115.json',
    ),
    'utf8',
  ),
);

const answers = [
  {
    status: 200,
    data: previewXml(
      ['LOGNUMBER', 'LOG_HANDLE', 'OBJECT', 'SUBOBJECT', 'MSG_CNT_AL'],
      [
        {
          LOGNUMBER: LOG.lognumber,
          LOG_HANDLE: LOG.log_handle,
          OBJECT: 'ZOBJ',
          SUBOBJECT: 'ZSUB',
          MSG_CNT_AL: '000003',
        },
      ],
    ),
  },
  {
    status: 200,
    data: previewXml(
      ['LOG_HANDLE', 'BLOCK', 'SRTF2', 'CLUSTR', 'CLUSTD'],
      LOG.rows.map((row) => ({
        LOG_HANDLE: LOG.log_handle,
        BLOCK: row.BLOCK,
        SRTF2: `${row.SRTF2} `,
        CLUSTR: row.CLUSTR,
        CLUSTD: row.CLUSTD,
      })),
    ),
  },
  {
    status: 200,
    data: previewXml(
      ['ARBGB', 'MSGNR', 'TEXT'],
      [{ ARBGB: 'SWF_RUN_SERVICES', MSGNR: '038', TEXT: '&2 &3 (&1)' }],
    ),
  },
];

/** The answer holds the log's three messages, the third with its text. */
function readsTheMessages(answer: McpResult): void {
  const [first] = answer.content ?? [];
  const payload = JSON.parse(first?.text ?? 'null');
  const [log] = payload.logs;
  assert.equal(log.messages.length, 3);
  assert.equal(log.messages[2].text, '/WF/JOBS WIM_ACTION (1)');
}

describe('onprem', () => {
  pinCases([
    {
      tool: 'GetApplicationLog',
      variant: 'onprem',
      stand: 'recording',
      args: { object: 'ZOBJ', date_from: '20261101', language: 'E' },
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
          body: "SELECT LOGNUMBER, LOG_HANDLE, OBJECT, SUBOBJECT, EXTNUMBER, ALDATE, ALTIME, ALUSER, ALTCODE, ALPROG, MSG_CNT_AL, MSG_CNT_A, MSG_CNT_E, MSG_CNT_W, MSG_CNT_I, MSG_CNT_S\r\nFROM BALHDR\r\nWHERE OBJECT = 'ZOBJ'\r\nAND ALDATE >= '20261101'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT BALDAT~LOG_HANDLE, BALDAT~BLOCK, BALDAT~SRTF2, BALDAT~CLUSTR, BALDAT~CLUSTD\r\nFROM BALDAT INNER JOIN BALHDR ON BALHDR~LOG_HANDLE = BALDAT~LOG_HANDLE\r\nWHERE BALDAT~RELID = 'AL'\r\nAND BALHDR~OBJECT = 'ZOBJ'\r\nAND BALHDR~ALDATE >= '20261101'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT ARBGB, MSGNR, TEXT\r\nFROM T100\r\nWHERE SPRSL = 'E'\r\nAND ( ( ARBGB = 'SWF_RUN_SERVICES' AND MSGNR IN ('054', '055', '038') ) )",
        },
      ],
      ran: readsTheMessages,
    },
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: {
        part: 'source',
        object_type: 'APPLICATION_LOG',
        log_object: 'ZOBJ',
        log_date_from: '20261101',
        log_language: 'E',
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
          body: "SELECT LOGNUMBER, LOG_HANDLE, OBJECT, SUBOBJECT, EXTNUMBER, ALDATE, ALTIME, ALUSER, ALTCODE, ALPROG, MSG_CNT_AL, MSG_CNT_A, MSG_CNT_E, MSG_CNT_W, MSG_CNT_I, MSG_CNT_S\r\nFROM BALHDR\r\nWHERE OBJECT = 'ZOBJ'\r\nAND ALDATE >= '20261101'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT BALDAT~LOG_HANDLE, BALDAT~BLOCK, BALDAT~SRTF2, BALDAT~CLUSTR, BALDAT~CLUSTD\r\nFROM BALDAT INNER JOIN BALHDR ON BALHDR~LOG_HANDLE = BALDAT~LOG_HANDLE\r\nWHERE BALDAT~RELID = 'AL'\r\nAND BALHDR~OBJECT = 'ZOBJ'\r\nAND BALHDR~ALDATE >= '20261101'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT ARBGB, MSGNR, TEXT\r\nFROM T100\r\nWHERE SPRSL = 'E'\r\nAND ( ( ARBGB = 'SWF_RUN_SERVICES' AND MSGNR IN ('054', '055', '038') ) )",
        },
      ],
      ran: readsTheMessages,
    },
  ]);
});

describe('cloud', () => {
  pinCases([
    {
      tool: 'GetApplicationLog',
      variant: 'cloud',
      stand: 'recording',
      args: { object: 'ZOBJ', date_from: '20261101', language: 'E' },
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
          body: "SELECT LOGNUMBER, LOG_HANDLE, OBJECT, SUBOBJECT, EXTNUMBER, ALDATE, ALTIME, ALUSER, ALTCODE, ALPROG, MSG_CNT_AL, MSG_CNT_A, MSG_CNT_E, MSG_CNT_W, MSG_CNT_I, MSG_CNT_S\r\nFROM BALHDR\r\nWHERE OBJECT = 'ZOBJ'\r\nAND ALDATE >= '20261101'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT BALDAT~LOG_HANDLE, BALDAT~BLOCK, BALDAT~SRTF2, BALDAT~CLUSTR, BALDAT~CLUSTD\r\nFROM BALDAT INNER JOIN BALHDR ON BALHDR~LOG_HANDLE = BALDAT~LOG_HANDLE\r\nWHERE BALDAT~RELID = 'AL'\r\nAND BALHDR~OBJECT = 'ZOBJ'\r\nAND BALHDR~ALDATE >= '20261101'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT ARBGB, MSGNR, TEXT\r\nFROM T100\r\nWHERE SPRSL = 'E'\r\nAND ( ( ARBGB = 'SWF_RUN_SERVICES' AND MSGNR IN ('054', '055', '038') ) )",
        },
      ],
      ran: readsTheMessages,
    },
    {
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'recording',
      args: {
        part: 'source',
        object_type: 'APPLICATION_LOG',
        log_object: 'ZOBJ',
        log_date_from: '20261101',
        log_language: 'E',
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
          body: "SELECT LOGNUMBER, LOG_HANDLE, OBJECT, SUBOBJECT, EXTNUMBER, ALDATE, ALTIME, ALUSER, ALTCODE, ALPROG, MSG_CNT_AL, MSG_CNT_A, MSG_CNT_E, MSG_CNT_W, MSG_CNT_I, MSG_CNT_S\r\nFROM BALHDR\r\nWHERE OBJECT = 'ZOBJ'\r\nAND ALDATE >= '20261101'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT BALDAT~LOG_HANDLE, BALDAT~BLOCK, BALDAT~SRTF2, BALDAT~CLUSTR, BALDAT~CLUSTD\r\nFROM BALDAT INNER JOIN BALHDR ON BALHDR~LOG_HANDLE = BALDAT~LOG_HANDLE\r\nWHERE BALDAT~RELID = 'AL'\r\nAND BALHDR~OBJECT = 'ZOBJ'\r\nAND BALHDR~ALDATE >= '20261101'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT ARBGB, MSGNR, TEXT\r\nFROM T100\r\nWHERE SPRSL = 'E'\r\nAND ( ( ARBGB = 'SWF_RUN_SERVICES' AND MSGNR IN ('054', '055', '038') ) )",
        },
      ],
      ran: readsTheMessages,
    },
  ]);
});
