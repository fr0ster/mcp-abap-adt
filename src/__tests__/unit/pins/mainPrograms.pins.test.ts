/**
 * An include's main programs, pinned by literal: `GetMainPrograms` and
 * compact `HandlerRead` `INCLUDE` `part: 'main_programs'`, on each variant —
 * the cloud table lists `mainPrograms` on `PROG/I` (interfaces-adt 34.2.0).
 * Each is one `GET …/programs/includes/{name}/mainprograms` with Accept
 * `application/vnd.sap.adt.programs.includes.mainprograms+xml`. SAP's
 * answer is a minimal `adtcore:objectReferences` document.
 */

import { pinCases } from '../../helpers/pinCases';

/** One main program, as SAP answers the read. */
const ANSWERS = [
  {
    status: 200,
    data: '<?xml version="1.0" encoding="utf-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:objectReference adtcore:uri="/sap/bc/adt/programs/programs/prog_a" adtcore:type="PROG/P" adtcore:name="PROG_A"/></adtcore:objectReferences>',
  },
];

pinCases([
  {
    tool: 'GetMainPrograms',
    variant: 'onprem',
    stand: 'recording',
    args: { include_name: 'INCL_A' },
    answers: ANSWERS,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/includes/incl_a/mainprograms',
        headers: {
          Accept: 'application/vnd.sap.adt.programs.includes.mainprograms+xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetMainPrograms',
    variant: 'cloud',
    stand: 'recording',
    args: { include_name: 'INCL_A' },
    answers: ANSWERS,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/includes/incl_a/mainprograms',
        headers: {
          Accept: 'application/vnd.sap.adt.programs.includes.mainprograms+xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerRead',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'INCLUDE',
      part: 'main_programs',
      object_name: 'INCL_A',
    },
    answers: ANSWERS,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/includes/incl_a/mainprograms',
        headers: {
          Accept: 'application/vnd.sap.adt.programs.includes.mainprograms+xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerRead',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'INCLUDE',
      part: 'main_programs',
      object_name: 'INCL_A',
    },
    answers: ANSWERS,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/includes/incl_a/mainprograms',
        headers: {
          Accept: 'application/vnd.sap.adt.programs.includes.mainprograms+xml',
        },
        body: undefined,
      },
    ],
  },
]);
