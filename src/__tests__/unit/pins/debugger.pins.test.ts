/**
 * The ABAP debugger at a stop, and the AMDP debugger at a break, pinned on
 * each variant through the server's dispatch (`pinServer`: the debugger, its
 * listener and control connections to the stand-in).
 *
 * **The stop.** Each debugger case's `before` starts a listener
 * (`DebugStartListener`); the stand-in answers, by the index the request
 * arrives at, the breakpoints set, the listen (a debuggee waiting), the
 * attach and the stack with the documents the corpus captured
 * (`debugger-conversation`), so the start answers `stopped` and the case's
 * own call runs at the stop. Its window holds what it sends and nothing else.
 *
 * **The memory snapshots.** `MemorySnapshotGet` and `MemorySnapshotDelta`
 * need no stop: their one read each.
 *
 * The built connection's kind is what `SAP_SYSTEM_TYPE` states (the server
 * builds it from settings), so each variant's cases run with it stated as
 * that variant.
 */

import assert from 'node:assert/strict';
import { after, before, describe } from 'node:test';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import { corpusBody } from '../../helpers/adtCorpus';
import { envelopeResponse } from '../../helpers/batchEnvelope';
import { PIN_STAND_HOST, pinCases } from '../../helpers/pinCases';

type Answer = Partial<IAdtWireResponse> | undefined;

const XML = { 'content-type': 'application/xml' };

/** A corpus document, answered `200`. */
const corpus = (name: string, contentType = 'application/xml'): Answer => ({
  status: 200,
  headers: { 'content-type': contentType },
  data: corpusBody(name),
});

/** The stop: SAP's answers to the start's breakpoints, listen, attach and stack. */
const STOP = {
  breakpoints: corpus('debugger-conversation--01-breakpoints-set'),
  listen: corpus(
    'debugger-conversation--04-listen',
    'application/vnd.sap.as+xml; charset=utf-8; dataname=com.sap.adt.debugger.DebuggeesList',
  ),
  attach: corpus('debugger-conversation--05-attach'),
  stack: corpus('debugger-conversation--06-stack'),
};

/**
 * Where each of the stop's answers goes, per variant: the index its request
 * arrives at the stand-in, counted from the pin server's logon; and where
 * the case's own requests begin.
 */
const AT = {
  onprem: { breakpoints: 5, listen: 7, attach: 9, stack: 10, own: 11 },
  cloud: { breakpoints: 7, listen: 10, attach: 13, stack: 14, own: 15 },
} as const;

/** The answers of a case at the stop: the stop's, then the case's own, in order. */
function atStop(
  variant: 'onprem' | 'cloud',
  own: readonly Answer[] = [],
): Answer[] {
  const at = AT[variant];
  const answers: Answer[] = Array.from({ length: at.own }, () => undefined);
  answers[at.breakpoints] = STOP.breakpoints;
  answers[at.listen] = STOP.listen;
  answers[at.attach] = STOP.attach;
  answers[at.stack] = STOP.stack;
  return [...answers, ...own];
}

/** The start every debugger case runs first: one line breakpoint, no run. */
const START = {
  tool: 'DebugStartListener',
  args: {
    breakpoints: [
      { object_type: 'CLAS', object_name: 'ZCL_MCP_PIN_DBG', line: 9 },
    ],
  },
};

/** The breakpoint the corpus's stop placed, as the list names it. */
const PLACED =
  'KIND=0.SOURCETYPE=ABAP.MAIN_PROGRAM=ZCL_CV_DBG_MEASURE============CP.INCLUDE=ZCL_CV_DBG_MEASURE============CM002.LINE_NR=9';

/**
 * DebugListBreakpoints sends nothing: it answers the breakpoints the session
 * armed, the one the stop placed among them.
 */
function expectPlaced(answer: { content: Array<{ text: string }> }): void {
  const listed: unknown = JSON.parse(answer.content[0]?.text ?? 'null');
  assert.deepStrictEqual(
    Array.isArray(listed)
      ? listed.map((row: unknown) =>
          typeof row === 'object' && row !== null
            ? Reflect.get(row, 'id')
            : row,
        )
      : listed,
    [PLACED],
  );
}

/**
 * The debugger batch at the stop: begun, one stack read recorded (it sends
 * nothing), and its end — one envelope on the stop's connection, answered
 * with the stack as one part.
 */
const BATCH_BEGUN = {
  full: [START, { tool: 'DebugBatchBegin', args: {} }],
  compact: [
    START,
    {
      tool: 'HandlerDebug',
      args: { action: 'batch_begin' },
      bind: { state_handle: { from: 0, field: 'state_handle' } },
    },
  ],
};

/** The stack read the batch records, as each set calls it. */
const STACK_READ = {
  full: {
    tool: 'DebugGetStack',
    args: {},
    bind: { state_handle: { from: 0, field: 'state_handle' } },
  },
  compact: {
    tool: 'HandlerDebug',
    args: { kind: 'abap', action: 'get_stack' },
    bind: { state_handle: { from: 0, field: 'state_handle' } },
  },
};

/** The batch's steps before its end. */
const BATCH_RECORDED = {
  full: [...BATCH_BEGUN.full, STACK_READ.full],
  compact: [...BATCH_BEGUN.compact, STACK_READ.compact],
};

/** The batch's steps through its end, before its answers are read. */
const BATCH_ENDED = {
  full: [...BATCH_RECORDED.full, { tool: 'DebugBatchEnd', args: {} }],
  compact: [
    ...BATCH_RECORDED.compact,
    {
      tool: 'HandlerDebug',
      args: { action: 'batch_end' },
      bind: { state_handle: { from: 0, field: 'state_handle' } },
    },
  ],
};

/** SAP's answer to the envelope: the stack, its one part. */
const ENVELOPE: Answer = envelopeResponse([
  {
    status: 200,
    statusText: 'OK',
    headers: XML,
    body: corpusBody('debugger-conversation--06-stack'),
  },
]);

/** DebugBatchBegin / `begin` sends nothing: the batch is on. */
function expectBatchOn(answer: { content: Array<{ text: string }> }): void {
  const begun: unknown = JSON.parse(answer.content[0]?.text ?? 'null');
  assert.equal(
    typeof begun === 'object' && begun !== null
      ? Reflect.get(begun, 'debug_batch')
      : begun,
    'on',
  );
}

/** The batch end's summary: one call recorded, sent and answered. */
function expectOneSent(answer: { content: Array<{ text: string }> }): void {
  assert.deepStrictEqual(JSON.parse(answer.content[0]?.text ?? 'null'), {
    recorded: 1,
    sent: 1,
    received: 1,
  });
}

/** The answers read send nothing: the stack read, number 1, answered. */
function expectStackAnswered(answer: {
  content: Array<{ text: string }>;
}): void {
  const entries: unknown = JSON.parse(answer.content[0]?.text ?? 'null');
  assert.deepStrictEqual(
    Array.isArray(entries)
      ? entries.map((entry: unknown) =>
          typeof entry === 'object' && entry !== null
            ? [
                Reflect.get(entry, 'number'),
                Reflect.get(entry, 'isError') === true,
              ]
            : entry,
        )
      : entries,
    [[1, false]],
  );
}

/** A watchpoint document, as SAP answers its create and its list. */
const WATCHPOINTS: Answer = {
  status: 200,
  headers: XML,
  data: '<?xml version="1.0" encoding="utf-8"?><dbg:watchpoints xmlns:dbg="http://www.sap.com/adt/debugger"><dbg:watchpoint id="1" variableName="LV_COUNTER" kind="local" active="true" expired="false" procedure="IF_OO_ADT_CLASSRUN~MAIN" condition="" oldValue="1" currentValue="1"/></dbg:watchpoints>',
};

/** SAP's empty `200`. */
const DONE: Answer = { status: 200, data: '' };

/** SAP's answer to a variable set: the variables it read after it. */
const VARIABLES = corpus(
  'debugger-conversation--10-variables-by-name',
  'application/vnd.sap.as+xml; charset=utf-8; dataname=com.sap.adt.debugger.Variables',
);

/** A memory snapshot overview. */
const OVERVIEW: Answer = {
  status: 200,
  headers: XML,
  data: '<?xml version="1.0" encoding="utf-8"?><memoryanalysis:overview xmlns:memoryanalysis="http://www.sap.com/adt/memoryanalysis"><memoryanalysis:rollMemory><memoryanalysis:internalTotalUsed value="4052256"/></memoryanalysis:rollMemory></memoryanalysis:overview>',
};

/** A memory read's answers: the logon in its window, then the overview. */
const LOGON = {
  onprem: [undefined, undefined, undefined, OVERVIEW],
  cloud: [undefined, undefined, undefined, undefined, OVERVIEW],
};

/** The snapshots the memory cases name. */
const SNAPSHOT_FROM = '0CC47A1E68C11FE1B2CA5067B3BB0001';
const SNAPSHOT_TO = '0CC47A1E68C11FE1B2CA5067B3BB0002';

/**
 * `SAP_SYSTEM_TYPE` stated as `variant` for the enclosing describe's
 * cases, and restored after them.
 */
function statedAs(variant: 'onprem' | 'cloud'): void {
  let previous: string | undefined;
  before(() => {
    previous = process.env.SAP_SYSTEM_TYPE;
    process.env.SAP_SYSTEM_TYPE = variant;
  });
  after(() => {
    if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = previous;
  });
}

describe('onprem', () => {
  statedAs('onprem');
  pinCases([
    {
      tool: 'DebugBatchBegin',
      variant: 'onprem',
      stand: 'server',
      before: [START],
      answers: atStop('onprem'),
      args: {},
      expected: 'none',
      ran: expectBatchOn,
    },
    {
      tool: 'DebugBatchEnd',
      variant: 'onprem',
      stand: 'server',
      before: BATCH_RECORDED.full,
      answers: atStop('onprem', [ENVELOPE]),
      args: {},
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/debugger/batch',
          headers: {
            accept: 'multipart/mixed',
            'content-type':
              'multipart/mixed; boundary=batch_78487ce2-db89-420c-aaf1-e42fab652118',
            'sap-adt-saplb': 'fetch',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': 'bfc9cb4c-49a9-47c9-a975-5fcbae381518',
            'sap-adt-request-id': 'dc3be31d2470436aa3a5b7a333f33eaa',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'content-length': '294',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: '--batch_78487ce2-db89-420c-aaf1-e42fab652118\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/debugger/stack?emode=_&semanticURIs=true HTTP/1.1\r\nAccept: application/xml\r\nX-sap-adt-sessiontype: stateful\r\n\r\n\r\n\r\n--batch_78487ce2-db89-420c-aaf1-e42fab652118--\r\n',
        },
      ],
      ran: expectOneSent,
    },
    {
      tool: 'DebugBatchAnswers',
      variant: 'onprem',
      stand: 'server',
      before: BATCH_ENDED.full,
      answers: atStop('onprem', [ENVELOPE]),
      args: { numbers: [1] },
      expected: 'none',
      ran: expectStackAnswered,
    },
    {
      tool: 'HandlerDebug',
      variant: 'onprem',
      stand: 'server',
      before: [START],
      answers: atStop('onprem'),
      args: { action: 'batch_begin' },
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      expected: 'none',
      ran: expectBatchOn,
    },
    {
      tool: 'HandlerDebug',
      variant: 'onprem',
      stand: 'server',
      before: BATCH_RECORDED.compact,
      answers: atStop('onprem', [ENVELOPE]),
      args: { action: 'batch_end' },
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/debugger/batch',
          headers: {
            accept: 'multipart/mixed',
            'content-type':
              'multipart/mixed; boundary=batch_9f904b40-5b54-4260-a995-c42d09eaca64',
            'sap-adt-saplb': 'fetch',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': 'c7f850ab-3d6b-4814-a27c-99d5f97497c9',
            'sap-adt-request-id': 'd4745cbeeb7640aea127a77311cda031',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'content-length': '294',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: '--batch_9f904b40-5b54-4260-a995-c42d09eaca64\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/debugger/stack?emode=_&semanticURIs=true HTTP/1.1\r\nAccept: application/xml\r\nX-sap-adt-sessiontype: stateful\r\n\r\n\r\n\r\n--batch_9f904b40-5b54-4260-a995-c42d09eaca64--\r\n',
        },
      ],
      ran: expectOneSent,
    },
    {
      tool: 'HandlerDebug',
      variant: 'onprem',
      stand: 'server',
      before: BATCH_ENDED.compact,
      answers: atStop('onprem', [ENVELOPE]),
      args: { action: 'batch_answers', number: 1 },
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      expected: 'none',
      ran: expectStackAnswered,
    },
    {
      tool: 'DebugListBreakpoints',
      variant: 'onprem',
      stand: 'server',
      before: [START],
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      answers: atStop('onprem'),
      args: {},
      expected: 'none',
      ran: expectPlaced,
    },
    {
      tool: 'DebugSetStackPosition',
      variant: 'onprem',
      stand: 'server',
      before: [START],
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      answers: atStop('onprem', [DONE, STOP.stack]),
      args: { position: 11 },
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/debugger?method=setStackPosition&position=11',
          headers: {
            accept: 'application/xml',
            'content-type': 'application/x-www-form-urlencoded',
            'sap-adt-saplb': 'fetch',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': '4e78de8f-0e4a-4c33-a2ab-175d65ffc0fb',
            'sap-adt-request-id': '2e8ea34b59c14f8ca0653dde54dad884',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
            'content-length': '0',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/debugger/stack?emode=_&semanticURIs=true',
          headers: {
            accept: 'application/xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': '4e78de8f-0e4a-4c33-a2ab-175d65ffc0fb',
            'sap-adt-request-id': 'd1788c4c309d4602a2441e09387d263e',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'DebugSetVariable',
      variant: 'onprem',
      stand: 'server',
      before: [START],
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      answers: atStop('onprem', [VARIABLES]),
      args: { name: 'LV_COUNTER', value: '41' },
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/debugger?method=setVariableValue&variableName=LV_COUNTER',
          headers: {
            accept: 'application/xml',
            'content-type': 'text/plain; charset=utf-8',
            'sap-adt-saplb': 'fetch',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': 'a56d6d2a-1a27-4833-a291-ac5daaed10e9',
            'sap-adt-request-id': 'c09e36af45d2402aaabc18a773f0d150',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'content-length': '2',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: '41',
        },
      ],
    },
    {
      tool: 'DebugCreateWatchpoint',
      variant: 'onprem',
      stand: 'server',
      before: [START],
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      answers: atStop('onprem', [WATCHPOINTS]),
      args: { name: 'LV_COUNTER' },
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/debugger/watchpoints?variableName=LV_COUNTER',
          headers: {
            accept: 'application/xml',
            'content-type': 'application/x-www-form-urlencoded',
            'sap-adt-saplb': 'fetch',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': '35f70e76-d816-4932-a093-ac35b308ea2e',
            'sap-adt-request-id': '6b06601b470140b2a360c223aa588628',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
            'content-length': '0',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'DebugListWatchpoints',
      variant: 'onprem',
      stand: 'server',
      before: [START],
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      answers: atStop('onprem', [WATCHPOINTS]),
      args: {},
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/debugger/watchpoints',
          headers: {
            accept: 'application/xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': 'edcf0cfe-5410-4019-adf2-7c257f92862d',
            'sap-adt-request-id': '05b3ea06578d4767ac27e07b14244ef4',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'DebugDeleteWatchpoint',
      variant: 'onprem',
      stand: 'server',
      before: [START],
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      answers: atStop('onprem', [DONE]),
      args: { watchpoint_id: '1' },
      expected: [
        {
          method: 'DELETE',
          url: '/sap/bc/adt/debugger/watchpoints/1',
          headers: {
            accept: 'application/xml, application/json, text/plain, */*',
            'sap-adt-saplb': 'fetch',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': 'd6a488ef-f7d6-49a0-a5cd-a63c6727d665',
            'sap-adt-request-id': '842c653804bd4ea2a3e4d79e5eab2616',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'DebugDeleteBreakpoint',
      variant: 'onprem',
      stand: 'server',
      before: [START],
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      answers: atStop('onprem', [STOP.breakpoints]),
      args: { breakpoint_id: PLACED },
      expected: [
        {
          method: 'DELETE',
          url: '/sap/bc/adt/debugger/breakpoints/KIND%3D0.SOURCETYPE%3DABAP.MAIN_PROGRAM%3DZCL_CV_DBG_MEASURE%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3DCP.INCLUDE%3DZCL_CV_DBG_MEASURE%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3DCM002.LINE_NR%3D9?scope=external&debuggingMode=user&requestUser=STAND_IN_USER&terminalId=5B65F6EE522670522659F14C0F1E5A42&ideId=F4B1ECCC3BE92DF64AEAA984303348DB',
          headers: {
            accept: 'application/xml, application/json, text/plain, */*',
            'sap-adt-saplb': 'fetch',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': '3dca79e7-3c77-4f40-a7f8-73a78c6990cf',
            'sap-adt-request-id': '3e3ebce7a35c4ceeaf279be9c85812ce',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'DebugTerminate',
      variant: 'onprem',
      stand: 'server',
      before: [START],
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      answers: atStop('onprem', [DONE]),
      args: {},
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/debugger?method=terminateDebuggee',
          headers: {
            accept: 'application/xml',
            'content-type': 'application/x-www-form-urlencoded',
            'sap-adt-saplb': 'fetch',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': 'c7d71b31-fbac-400d-a4e2-e66cad90d520',
            'sap-adt-request-id': '6597188f5d4c4a9aa0fe2a51574bb0a6',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
            'content-length': '0',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'MemorySnapshotGet',
      variant: 'onprem',
      stand: 'server',
      answers: LOGON.onprem,
      args: { snapshot_id: SNAPSHOT_FROM, max_objects: 50 },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '1f58b245-a366-45eb-a932-ee561bc6fd85',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': '1f58b245-a366-45eb-a932-ee561bc6fd85',
            'sap-adt-request-id': '27818ab873044796ac46637ea3282aa3',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-request-id': 'ffa0566b575544e2aa0ce09799281abc',
            'sap-adt-connection-id': '1f58b245-a366-45eb-a932-ee561bc6fd85',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/memory/snapshots/0CC47A1E68C11FE1B2CA5067B3BB0001/overview',
          headers: {
            accept: 'application/vnd.sap.adt.runtime.memory.overview.v1+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': '1f58b245-a366-45eb-a932-ee561bc6fd85',
            'sap-adt-request-id': '12487da00bef49b1a2788e254dfc2759',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'MemorySnapshotDelta',
      variant: 'onprem',
      stand: 'server',
      answers: LOGON.onprem,
      args: { from_id: SNAPSHOT_FROM, to_id: SNAPSHOT_TO, max_objects: 50 },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'ab5155aa-b9cd-47a9-afbc-17d3826a57c3',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': 'ab5155aa-b9cd-47a9-afbc-17d3826a57c3',
            'sap-adt-request-id': '2c4660f72e91444ca5be10666398e1f4',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-request-id': '4ae341cb513144b6ae046c545518fc85',
            'sap-adt-connection-id': 'ab5155aa-b9cd-47a9-afbc-17d3826a57c3',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/memory/snapdelta/overview?uri1=%2Fsap%2Fbc%2Fadt%2Fruntime%2Fmemory%2Fsnapshots%2F0CC47A1E68C11FE1B2CA5067B3BB0001&uri2=%2Fsap%2Fbc%2Fadt%2Fruntime%2Fmemory%2Fsnapshots%2F0CC47A1E68C11FE1B2CA5067B3BB0002',
          headers: {
            accept: 'application/vnd.sap.adt.runtime.memory.overview.v1+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': 'ab5155aa-b9cd-47a9-afbc-17d3826a57c3',
            'sap-adt-request-id': '55db75c546e749eaa362125ded8594e2',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
  ]);
});

describe('cloud', () => {
  statedAs('cloud');
  pinCases([
    {
      tool: 'DebugBatchBegin',
      variant: 'cloud',
      stand: 'server',
      before: [START],
      answers: atStop('cloud'),
      args: {},
      expected: 'none',
      ran: expectBatchOn,
    },
    {
      tool: 'DebugBatchEnd',
      variant: 'cloud',
      stand: 'server',
      before: BATCH_RECORDED.full,
      answers: atStop('cloud', [ENVELOPE]),
      args: {},
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/debugger/batch',
          headers: {
            accept: 'multipart/mixed',
            'content-type':
              'multipart/mixed; boundary=batch_b59a8dfd-5396-417c-aeed-f1abaf566640',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': 'c1483e39-af34-403a-a936-956e86605aea',
            'sap-adt-request-id': '2dc86487588a4225a1cefd06c5985cc6',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'content-length': '294',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: '--batch_b59a8dfd-5396-417c-aeed-f1abaf566640\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/debugger/stack?emode=_&semanticURIs=true HTTP/1.1\r\nAccept: application/xml\r\nX-sap-adt-sessiontype: stateful\r\n\r\n\r\n\r\n--batch_b59a8dfd-5396-417c-aeed-f1abaf566640--\r\n',
        },
      ],
      ran: expectOneSent,
    },
    {
      tool: 'DebugBatchAnswers',
      variant: 'cloud',
      stand: 'server',
      before: BATCH_ENDED.full,
      answers: atStop('cloud', [ENVELOPE]),
      args: { numbers: [1] },
      expected: 'none',
      ran: expectStackAnswered,
    },
    {
      tool: 'HandlerDebug',
      variant: 'cloud',
      stand: 'server',
      before: [START],
      answers: atStop('cloud'),
      args: { action: 'batch_begin' },
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      expected: 'none',
      ran: expectBatchOn,
    },
    {
      tool: 'HandlerDebug',
      variant: 'cloud',
      stand: 'server',
      before: BATCH_RECORDED.compact,
      answers: atStop('cloud', [ENVELOPE]),
      args: { action: 'batch_end' },
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/debugger/batch',
          headers: {
            accept: 'multipart/mixed',
            'content-type':
              'multipart/mixed; boundary=batch_1a2218b0-b800-40a5-ac8e-5b6406297e4b',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': '413e8ec3-fc0e-4b05-ae24-ab65ceb70a49',
            'sap-adt-request-id': 'd322ca705c404d71a3cd9bc420de163b',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'content-length': '294',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: '--batch_1a2218b0-b800-40a5-ac8e-5b6406297e4b\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/debugger/stack?emode=_&semanticURIs=true HTTP/1.1\r\nAccept: application/xml\r\nX-sap-adt-sessiontype: stateful\r\n\r\n\r\n\r\n--batch_1a2218b0-b800-40a5-ac8e-5b6406297e4b--\r\n',
        },
      ],
      ran: expectOneSent,
    },
    {
      tool: 'HandlerDebug',
      variant: 'cloud',
      stand: 'server',
      before: BATCH_ENDED.compact,
      answers: atStop('cloud', [ENVELOPE]),
      args: { action: 'batch_answers', number: 1 },
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      expected: 'none',
      ran: expectStackAnswered,
    },
    {
      tool: 'DebugListBreakpoints',
      variant: 'cloud',
      stand: 'server',
      before: [START],
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      answers: atStop('cloud'),
      args: {},
      expected: 'none',
      ran: expectPlaced,
    },
    {
      tool: 'DebugSetStackPosition',
      variant: 'cloud',
      stand: 'server',
      before: [START],
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      answers: atStop('cloud', [DONE, STOP.stack]),
      args: { position: 11 },
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/debugger?method=setStackPosition&position=11',
          headers: {
            accept: 'application/xml',
            'content-type': 'application/x-www-form-urlencoded',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': '4748e7fd-750f-461a-a0b0-c269ec46ee3e',
            'sap-adt-request-id': 'aa75fa2ac5934004a63a8cc4a44a1768',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
            'content-length': '0',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/debugger/stack?emode=_&semanticURIs=true',
          headers: {
            accept: 'application/xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': '4748e7fd-750f-461a-a0b0-c269ec46ee3e',
            'sap-adt-request-id': 'f9e79befbec743d7a4024f0e59193d45',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'DebugSetVariable',
      variant: 'cloud',
      stand: 'server',
      before: [START],
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      answers: atStop('cloud', [VARIABLES]),
      args: { name: 'LV_COUNTER', value: '41' },
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/debugger?method=setVariableValue&variableName=LV_COUNTER',
          headers: {
            accept: 'application/xml',
            'content-type': 'text/plain; charset=utf-8',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': '11700d36-ebf7-4efe-aea9-6c092780ceaa',
            'sap-adt-request-id': 'cfc662d73fb7417aa0c257e9a3ba0704',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'content-length': '2',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: '41',
        },
      ],
    },
    {
      tool: 'DebugCreateWatchpoint',
      variant: 'cloud',
      stand: 'server',
      before: [START],
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      answers: atStop('cloud', [WATCHPOINTS]),
      args: { name: 'LV_COUNTER' },
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/debugger/watchpoints?variableName=LV_COUNTER',
          headers: {
            accept: 'application/xml',
            'content-type': 'application/x-www-form-urlencoded',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': '16c6cad7-edd1-4b83-ac52-30a49160eaff',
            'sap-adt-request-id': '3dd8a3f8321e492aa864997fa2cf3a6a',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
            'content-length': '0',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'DebugListWatchpoints',
      variant: 'cloud',
      stand: 'server',
      before: [START],
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      answers: atStop('cloud', [WATCHPOINTS]),
      args: {},
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/debugger/watchpoints',
          headers: {
            accept: 'application/xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': '97acf6d9-36c9-41b4-ac45-7ff02610cf5c',
            'sap-adt-request-id': '0244540b6e934c74aa2b000398c6ce8b',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'DebugDeleteWatchpoint',
      variant: 'cloud',
      stand: 'server',
      before: [START],
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      answers: atStop('cloud', [DONE]),
      args: { watchpoint_id: '1' },
      expected: [
        {
          method: 'DELETE',
          url: '/sap/bc/adt/debugger/watchpoints/1',
          headers: {
            accept: 'application/xml, application/json, text/plain, */*',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': '70503c94-45c8-4d0a-abba-76ad38630345',
            'sap-adt-request-id': '25a6bfe9e4184697a3fd1167d7014c30',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'DebugDeleteBreakpoint',
      variant: 'cloud',
      stand: 'server',
      before: [START],
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      answers: atStop('cloud', [STOP.breakpoints]),
      args: { breakpoint_id: PLACED },
      expected: [
        {
          method: 'DELETE',
          url: '/sap/bc/adt/debugger/breakpoints/KIND%3D0.SOURCETYPE%3DABAP.MAIN_PROGRAM%3DZCL_CV_DBG_MEASURE%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3DCP.INCLUDE%3DZCL_CV_DBG_MEASURE%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3DCM002.LINE_NR%3D9?scope=external&debuggingMode=user&requestUser=STAND_IN_USER&terminalId=668981A71B43D6E19032C39449469E42&ideId=38E2B47F2C995989901B60BB6508248B',
          headers: {
            accept: 'application/xml, application/json, text/plain, */*',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': '47c2f301-3675-4e10-a614-afc8dc22cb06',
            'sap-adt-request-id': 'a7aa39fd4cef4a94af50943a737c7d54',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'DebugTerminate',
      variant: 'cloud',
      stand: 'server',
      before: [START],
      bind: { state_handle: { from: 0, field: 'state_handle' } },
      answers: atStop('cloud', [DONE]),
      args: {},
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/debugger?method=terminateDebuggee',
          headers: {
            accept: 'application/xml',
            'content-type': 'application/x-www-form-urlencoded',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': '98397b2f-ebee-4791-abcb-e55d2ca415fe',
            'sap-adt-request-id': '4642fab5a83d403ea9aeba94ad6787c2',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-4; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
            'content-length': '0',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'MemorySnapshotGet',
      variant: 'cloud',
      stand: 'server',
      answers: LOGON.cloud,
      args: { snapshot_id: SNAPSHOT_FROM, max_objects: 50 },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '382a98d6-3d95-425a-a4aa-2b7deb62afd9',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '382a98d6-3d95-425a-a4aa-2b7deb62afd9',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '382a98d6-3d95-425a-a4aa-2b7deb62afd9',
            'sap-adt-request-id': '8f33272da29b441aac7d25f93dd3f626',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-request-id': 'abd2c2d9a7f5471fa757243c6073cfaa',
            'sap-adt-connection-id': '382a98d6-3d95-425a-a4aa-2b7deb62afd9',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/memory/snapshots/0CC47A1E68C11FE1B2CA5067B3BB0001/overview',
          headers: {
            accept: 'application/vnd.sap.adt.runtime.memory.overview.v1+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '382a98d6-3d95-425a-a4aa-2b7deb62afd9',
            'sap-adt-request-id': '7e6c2f786b744b50ad6baee454758bbc',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'MemorySnapshotDelta',
      variant: 'cloud',
      stand: 'server',
      answers: LOGON.cloud,
      args: { from_id: SNAPSHOT_FROM, to_id: SNAPSHOT_TO, max_objects: 50 },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '22de1890-87e1-4f22-a96d-41087d2eb1eb',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '22de1890-87e1-4f22-a96d-41087d2eb1eb',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '22de1890-87e1-4f22-a96d-41087d2eb1eb',
            'sap-adt-request-id': 'd28090808aa6499fae8b182528bbfbfa',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-request-id': 'e460fa1f2e924ed1a8fd15c6dfe8facb',
            'sap-adt-connection-id': '22de1890-87e1-4f22-a96d-41087d2eb1eb',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/memory/snapdelta/overview?uri1=%2Fsap%2Fbc%2Fadt%2Fruntime%2Fmemory%2Fsnapshots%2F0CC47A1E68C11FE1B2CA5067B3BB0001&uri2=%2Fsap%2Fbc%2Fadt%2Fruntime%2Fmemory%2Fsnapshots%2F0CC47A1E68C11FE1B2CA5067B3BB0002',
          headers: {
            accept: 'application/vnd.sap.adt.runtime.memory.overview.v1+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '22de1890-87e1-4f22-a96d-41087d2eb1eb',
            'sap-adt-request-id': '010e0ee54d89434ba4193b059d9942ba',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
  ]);
});
