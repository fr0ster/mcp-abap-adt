/**
 * `GetObjectOutline`, pinned by literal (plan D5): one key per value of its
 * `object_type` on each variant — class, interface, program and function
 * group on both (the cloud's programs are SAP's own). Each request is
 * D1's measured one: `GET <object uri>/objectstructure` with Accept
 * `application/vnd.sap.adt.objectstructure.v2+xml`, the version stated.
 * SAP's answers are the documents D1 captured.
 */

import { corpusBody } from '../../helpers/adtCorpus';
import { pinCases } from '../../helpers/pinCases';
import { fixture } from '../../helpers/sourcePartsWorld';

const CLASS = [
  { status: 200, data: corpusBody('read-outline-class--01-objectstructure') },
];
const INTERFACE = [
  {
    status: 200,
    data: corpusBody('read-outline-interface--01-objectstructure'),
  },
];
const PROGRAM = [
  { status: 200, data: corpusBody('read-outline-program--01-objectstructure') },
];
const FUNCTION_GROUP = [
  {
    status: 200,
    data: corpusBody('read-outline-function-group--01-objectstructure'),
  },
];

pinCases([
  {
    tool: 'GetObjectOutline',
    variant: 'onprem',
    stand: 'recording',
    args: { object_type: 'CLAS/OC', object_name: 'ZMCP_D1_9E25_CL' },
    answers: CLASS,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/oo/classes/zmcp_d1_9e25_cl/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectOutline',
    variant: 'cloud',
    stand: 'recording',
    args: { object_type: 'CLAS/OC', object_name: 'ZMCP_D1_9E25_CL' },
    answers: CLASS,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/oo/classes/zmcp_d1_9e25_cl/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectOutline',
    variant: 'onprem',
    stand: 'recording',
    args: { object_type: 'INTF/OI', object_name: 'ZMCP_D1_9E25_IF' },
    answers: INTERFACE,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/oo/interfaces/zmcp_d1_9e25_if/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectOutline',
    variant: 'cloud',
    stand: 'recording',
    args: { object_type: 'INTF/OI', object_name: 'ZMCP_D1_9E25_IF' },
    answers: INTERFACE,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/oo/interfaces/zmcp_d1_9e25_if/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectOutline',
    variant: 'onprem',
    stand: 'recording',
    args: { object_type: 'PROG/P', object_name: 'ZMCP_D1_9E25_PR' },
    answers: PROGRAM,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/programs/zmcp_d1_9e25_pr/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectOutline',
    variant: 'cloud',
    stand: 'recording',
    args: { object_type: 'PROG/P', object_name: 'ZMCP_D1_9E25_PR' },
    answers: PROGRAM,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/programs/zmcp_d1_9e25_pr/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectOutline',
    variant: 'onprem',
    stand: 'recording',
    args: { object_type: 'FUGR/F', object_name: 'ZMCP_D19E25' },
    answers: FUNCTION_GROUP,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/functions/groups/zmcp_d19e25/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectOutline',
    variant: 'cloud',
    stand: 'recording',
    args: { object_type: 'FUGR/F', object_name: 'ZMCP_D19E25' },
    answers: FUNCTION_GROUP,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/functions/groups/zmcp_d19e25/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
    ],
  },
]);

/** An include's outline, for the function group's TOP include. */
const INCLUDE_OUTLINE = {
  status: 200,
  data: fixture('program-outline.xml'),
};

/**
 * `HandlerRead` `part: "outline"` (26.6.0): each type whose outline it
 * browses, on both variants — the outline read `GetObjectOutline` sends;
 * a function group's outline reads its TOP include's outline too.
 */
pinCases([
  {
    tool: 'HandlerRead',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'CLASS',
      object_name: 'ZMCP_D1_9E25_CL',
      part: 'outline',
    },
    answers: CLASS,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/oo/classes/zmcp_d1_9e25_cl/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerRead',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'CLASS',
      object_name: 'ZMCP_D1_9E25_CL',
      part: 'outline',
    },
    answers: CLASS,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/oo/classes/zmcp_d1_9e25_cl/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerRead',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'INTERFACE',
      object_name: 'ZMCP_D1_9E25_IF',
      part: 'outline',
    },
    answers: INTERFACE,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/oo/interfaces/zmcp_d1_9e25_if/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerRead',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'INTERFACE',
      object_name: 'ZMCP_D1_9E25_IF',
      part: 'outline',
    },
    answers: INTERFACE,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/oo/interfaces/zmcp_d1_9e25_if/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerRead',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'PROGRAM',
      object_name: 'ZMCP_D1_9E25_PR',
      part: 'outline',
    },
    answers: PROGRAM,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/programs/zmcp_d1_9e25_pr/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerRead',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'PROGRAM',
      object_name: 'ZMCP_D1_9E25_PR',
      part: 'outline',
    },
    answers: PROGRAM,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/programs/zmcp_d1_9e25_pr/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerRead',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'FUNCTION_GROUP',
      object_name: 'ZMCP_D19E25',
      part: 'outline',
    },
    answers: [...FUNCTION_GROUP, INCLUDE_OUTLINE],
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/functions/groups/zmcp_d19e25/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/includes/lzmcp_d19e25top/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerRead',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'FUNCTION_GROUP',
      object_name: 'ZMCP_D19E25',
      part: 'outline',
    },
    answers: [...FUNCTION_GROUP, INCLUDE_OUTLINE],
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/functions/groups/zmcp_d19e25/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/includes/lzmcp_d19e25top/objectstructure?version=active',
        headers: { Accept: 'application/vnd.sap.adt.objectstructure.v2+xml' },
        body: undefined,
      },
    ],
  },
]);
