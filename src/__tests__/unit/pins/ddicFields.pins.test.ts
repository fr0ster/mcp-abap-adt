/**
 * The field list, pinned on each variant on `recordingConnection`: one GET
 * of the element info, for GetDdicFields and for compact HandlerGet part
 * `fields` of a table and of a structure. SAP's answer is the document
 * measured on premise (2026-12-14), sanitised.
 */

import { describe } from 'node:test';
import { pinCases } from '../../helpers/pinCases';
import { TABLE_DOCUMENT } from '../ddicFields/elementInfoStandIn';

/** The element info read: SAP's document. */
const read = { status: 200, data: TABLE_DOCUMENT };

describe('onprem', () => {
  pinCases([
    {
      tool: 'GetDdicFields',
      variant: 'onprem',
      stand: 'recording',
      args: { object_name: 'ZFX_TAB' },
      answers: [read],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/elementinfo?path=zfx_tab',
          headers: { Accept: 'application/vnd.sap.adt.elementinfo+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerGet',
      variant: 'onprem',
      stand: 'recording',
      args: { object_type: 'TABLE', part: 'fields', table_name: 'ZFX_TAB' },
      answers: [read],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/elementinfo?path=zfx_tab',
          headers: { Accept: 'application/vnd.sap.adt.elementinfo+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerGet',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'STRUCTURE',
        part: 'fields',
        structure_name: 'ZFX_STRU',
      },
      answers: [read],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/elementinfo?path=zfx_stru',
          headers: { Accept: 'application/vnd.sap.adt.elementinfo+xml' },
          body: undefined,
        },
      ],
    },
  ]);
});

describe('cloud', () => {
  pinCases([
    {
      tool: 'GetDdicFields',
      variant: 'cloud',
      stand: 'recording',
      args: { object_name: 'ZFX_TAB' },
      answers: [read],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/elementinfo?path=zfx_tab',
          headers: { Accept: 'application/vnd.sap.adt.elementinfo+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerGet',
      variant: 'cloud',
      stand: 'recording',
      args: { object_type: 'TABLE', part: 'fields', table_name: 'ZFX_TAB' },
      answers: [read],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/elementinfo?path=zfx_tab',
          headers: { Accept: 'application/vnd.sap.adt.elementinfo+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerGet',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'STRUCTURE',
        part: 'fields',
        structure_name: 'ZFX_STRU',
      },
      answers: [read],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/elementinfo?path=zfx_stru',
          headers: { Accept: 'application/vnd.sap.adt.elementinfo+xml' },
          body: undefined,
        },
      ],
    },
  ]);
});
