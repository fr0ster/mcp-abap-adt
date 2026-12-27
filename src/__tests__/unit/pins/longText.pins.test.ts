/**
 * The long-text read, pinned on each variant on `recordingConnection`:
 * `GetLongText`, and compact `HandlerRead` with `object_type` `FORM`,
 * `STYLE`, `STANDARD_TEXT` and `LONG_TEXT` through the same handler, send the `STXH` read, then the `STXL` read of the same
 * selection, both to the free-style data preview, the row count the largest
 * SAP accepts, no `ORDER BY`. SAP's answers are preview documents of a
 * header row and of a real text's `STXL` rows (`tests/fixtures/long-texts`,
 * on premise, 2026-12-23).
 */

import assert from 'node:assert/strict';
import { describe } from 'node:test';
import {
  HEADER_COLUMNS,
  headerRow,
  LINE_COLUMNS,
  lineRows,
  longTextFixture,
  previewXml,
} from '../../helpers/longTextPreview';
import { type McpResult, pinCases } from '../../helpers/pinCases';

const TEXT = longTextFixture('TEXT_HG-E_ST_E.json');

const answers = [
  { status: 200, data: previewXml(HEADER_COLUMNS, [headerRow('HG-E')]) },
  { status: 200, data: previewXml(LINE_COLUMNS, lineRows(TEXT, 'HG-E')) },
];

/** The answer holds the text's one line, as RFC_READ_TEXT gave it. */
function readsTheLine(answer: McpResult): void {
  const [first] = answer.content ?? [];
  const payload = JSON.parse(first?.text ?? 'null');
  const [expected] = TEXT.expected;
  assert.deepEqual(payload.texts[0].lines, [
    [expected?.TDFORMAT, expected?.TDLINE],
  ]);
}

describe('onprem', () => {
  pinCases([
    {
      tool: 'GetLongText',
      variant: 'onprem',
      stand: 'recording',
      args: { kind: 'FORM', name: 'HG-E', language: 'E' },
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'FORM'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'FORM'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
    {
      tool: 'GetLongText',
      variant: 'onprem',
      stand: 'recording',
      args: { kind: 'STYLE', name: 'HG-E', language: 'E' },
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'STYLE'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'STYLE'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
    {
      tool: 'GetLongText',
      variant: 'onprem',
      stand: 'recording',
      args: { kind: 'STANDARD_TEXT', name: 'HG-E', language: 'E' },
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'TEXT'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'TEXT'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
    {
      tool: 'GetLongText',
      variant: 'onprem',
      stand: 'recording',
      args: { kind: 'LONG_TEXT', object: 'VBBK', name: 'HG-E', language: 'E' },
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'VBBK'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'VBBK'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: {
        part: 'source',
        object_type: 'FORM',
        object_name: 'HG-E',
        text_id: 'DEF',
        text_language: 'E',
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'FORM'\r\nAND TDNAME = 'HG-E'\r\nAND TDID = 'DEF'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'FORM'\r\nAND TDNAME = 'HG-E'\r\nAND TDID = 'DEF'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: {
        part: 'source',
        object_type: 'STYLE',
        object_name: 'HG-E',
        text_language: 'E',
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'STYLE'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'STYLE'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: {
        part: 'source',
        object_type: 'LONG_TEXT',
        text_object: 'VBBK',
        object_name: 'HG-E',
        text_language: 'E',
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'VBBK'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'VBBK'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
    {
      tool: 'GetLongText',
      variant: 'onprem',
      stand: 'recording',
      args: { object: 'TEXT', name: 'HG-E', id: 'ST', language: 'E' },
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'TEXT'\r\nAND TDNAME = 'HG-E'\r\nAND TDID = 'ST'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'TEXT'\r\nAND TDNAME = 'HG-E'\r\nAND TDID = 'ST'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: {
        part: 'source',
        object_type: 'STANDARD_TEXT',
        object_name: 'HG-E',
        text_id: 'ST',
        text_language: 'E',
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'TEXT'\r\nAND TDNAME = 'HG-E'\r\nAND TDID = 'ST'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'TEXT'\r\nAND TDNAME = 'HG-E'\r\nAND TDID = 'ST'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
  ]);
});

describe('cloud', () => {
  pinCases([
    {
      tool: 'GetLongText',
      variant: 'cloud',
      stand: 'recording',
      args: { kind: 'FORM', name: 'HG-E', language: 'E' },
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'FORM'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'FORM'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
    {
      tool: 'GetLongText',
      variant: 'cloud',
      stand: 'recording',
      args: { kind: 'STYLE', name: 'HG-E', language: 'E' },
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'STYLE'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'STYLE'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
    {
      tool: 'GetLongText',
      variant: 'cloud',
      stand: 'recording',
      args: { kind: 'STANDARD_TEXT', name: 'HG-E', language: 'E' },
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'TEXT'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'TEXT'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
    {
      tool: 'GetLongText',
      variant: 'cloud',
      stand: 'recording',
      args: { kind: 'LONG_TEXT', object: 'VBBK', name: 'HG-E', language: 'E' },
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'VBBK'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'VBBK'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
    {
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'recording',
      args: {
        part: 'source',
        object_type: 'FORM',
        object_name: 'HG-E',
        text_id: 'DEF',
        text_language: 'E',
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'FORM'\r\nAND TDNAME = 'HG-E'\r\nAND TDID = 'DEF'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'FORM'\r\nAND TDNAME = 'HG-E'\r\nAND TDID = 'DEF'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
    {
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'recording',
      args: {
        part: 'source',
        object_type: 'STYLE',
        object_name: 'HG-E',
        text_language: 'E',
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'STYLE'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'STYLE'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
    {
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'recording',
      args: {
        part: 'source',
        object_type: 'LONG_TEXT',
        text_object: 'VBBK',
        object_name: 'HG-E',
        text_language: 'E',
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'VBBK'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'VBBK'\r\nAND TDNAME = 'HG-E'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
    {
      tool: 'GetLongText',
      variant: 'cloud',
      stand: 'recording',
      args: { object: 'TEXT', name: 'HG-E', id: 'ST', language: 'E' },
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'TEXT'\r\nAND TDNAME = 'HG-E'\r\nAND TDID = 'ST'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'TEXT'\r\nAND TDNAME = 'HG-E'\r\nAND TDID = 'ST'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
    {
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'recording',
      args: {
        part: 'source',
        object_type: 'STANDARD_TEXT',
        object_name: 'HG-E',
        text_id: 'ST',
        text_language: 'E',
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
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, TDTITLE, TDSTYLE, TDFORM, TDFUSER, TDFDATE, TDLUSER, TDLDATE\r\nFROM STXH\r\nWHERE TDOBJECT = 'TEXT'\r\nAND TDNAME = 'HG-E'\r\nAND TDID = 'ST'\r\nAND TDSPRAS = 'E'",
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2147483646',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: "SELECT TDOBJECT, TDNAME, TDID, TDSPRAS, SRTF2, CLUSTR, CLUSTD\r\nFROM STXL\r\nWHERE RELID = 'TX'\r\nAND TDOBJECT = 'TEXT'\r\nAND TDNAME = 'HG-E'\r\nAND TDID = 'ST'\r\nAND TDSPRAS = 'E'",
        },
      ],
      ran: readsTheLine,
    },
  ]);
});
