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
              'multipart/mixed; boundary=batch_dc3be31d-2470-436a-a3a5-b7a333f33eaa',
            'sap-adt-saplb': 'fetch',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': 'a0b1e978-d975-4b6d-a05b-afe2a1d60c6b',
            'sap-adt-request-id': '0cfd9a694206465ea8b93a18a554f412',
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
          body: '--batch_dc3be31d-2470-436a-a3a5-b7a333f33eaa\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/debugger/stack?emode=_&semanticURIs=true HTTP/1.1\r\nAccept: application/xml\r\nX-sap-adt-sessiontype: stateful\r\n\r\n\r\n\r\n--batch_dc3be31d-2470-436a-a3a5-b7a333f33eaa--\r\n',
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
              'multipart/mixed; boundary=batch_d4745cbe-eb76-40ae-a127-a77311cda031',
            'sap-adt-saplb': 'fetch',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': '5a38b130-f72f-4403-a426-94922f46931d',
            'sap-adt-request-id': '27c8c08d82644206a41aa9af4e8fa219',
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
          body: '--batch_d4745cbe-eb76-40ae-a127-a77311cda031\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/debugger/stack?emode=_&semanticURIs=true HTTP/1.1\r\nAccept: application/xml\r\nX-sap-adt-sessiontype: stateful\r\n\r\n\r\n\r\n--batch_d4745cbe-eb76-40ae-a127-a77311cda031--\r\n',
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
            'sap-adt-connection-id': '49bff5a1-15f3-48ba-ac02-57d064964f18',
            'sap-adt-request-id': 'd1788c4c309d4602a2441e09387d263e',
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
            'sap-adt-connection-id': '49bff5a1-15f3-48ba-ac02-57d064964f18',
            'sap-adt-request-id': 'c631550629804926a8bafc6dad32469a',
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
            'sap-adt-connection-id': '938f891c-4ce5-4564-a244-6478de6e02a7',
            'sap-adt-request-id': 'a343dcf507cd48dcaf419c4cd69f6f3d',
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
            'sap-adt-connection-id': '02d30e87-60f9-4137-a984-c3a6de81f026',
            'sap-adt-request-id': '49b62f800bf34777aa7878501c0414c8',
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
            'sap-adt-connection-id': '102167fe-6950-4f77-a04b-b129fb7f8746',
            'sap-adt-request-id': 'ebfd84fbb84f4e68a907588f73e1d5e8',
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
            'sap-adt-connection-id': '135f041f-e6bd-4daf-a87a-ac2bba7f8dd0',
            'sap-adt-request-id': '74bc8ea553e94a75ac4dce064e10c882',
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
          url: '/sap/bc/adt/debugger/breakpoints/KIND%3D0.SOURCETYPE%3DABAP.MAIN_PROGRAM%3DZCL_CV_DBG_MEASURE%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3DCP.INCLUDE%3DZCL_CV_DBG_MEASURE%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3DCM002.LINE_NR%3D9?scope=external&debuggingMode=user&requestUser=STAND_IN_USER&terminalId=F4B1ECCC3BE92DF64AEAA984303348DB&ideId=3DCA79E73C771F4077F873A78C6990CF',
          headers: {
            accept: 'application/xml, application/json, text/plain, */*',
            'sap-adt-saplb': 'fetch',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': 'bd0f2b34-8093-4cdb-a3de-780d12962152',
            'sap-adt-request-id': 'bb1ecb6351194bbcaad1346c8eecfd7d',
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
            'sap-adt-connection-id': '39ce3d4c-6f19-4fef-a768-529a4bdd8079',
            'sap-adt-request-id': '799f8195a27644c6a545cc1956ad1afd',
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
            'sap-adt-request-id': '859eb5701cd646d4a9a74c00096b50c8',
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
            'sap-adt-request-id': '329d08fff51342fea1962f23bc9948f4',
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
              'multipart/mixed; boundary=batch_2dc86487-588a-4225-a1ce-fd06c5985cc6',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': '2fff00bb-19cc-46a7-ae62-f5e570caf325',
            'sap-adt-request-id': '9398d5d153bc4cb0a7a7528bc815be32',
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
          body: '--batch_2dc86487-588a-4225-a1ce-fd06c5985cc6\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/debugger/stack?emode=_&semanticURIs=true HTTP/1.1\r\nAccept: application/xml\r\nX-sap-adt-sessiontype: stateful\r\n\r\n\r\n\r\n--batch_2dc86487-588a-4225-a1ce-fd06c5985cc6--\r\n',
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
              'multipart/mixed; boundary=batch_d322ca70-5c40-4d71-a3cd-9bc420de163b',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': 'dc84e058-a237-4edb-a85c-bab44c7dd306',
            'sap-adt-request-id': 'e8bd0fd7991e4206a904b938eb749aec',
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
          body: '--batch_d322ca70-5c40-4d71-a3cd-9bc420de163b\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/debugger/stack?emode=_&semanticURIs=true HTTP/1.1\r\nAccept: application/xml\r\nX-sap-adt-sessiontype: stateful\r\n\r\n\r\n\r\n--batch_d322ca70-5c40-4d71-a3cd-9bc420de163b--\r\n',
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
            'sap-adt-connection-id': '361bfcb3-ea4e-46c6-a556-e102e2464ecf',
            'sap-adt-request-id': 'f9e79befbec743d7a4024f0e59193d45',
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
            'sap-adt-connection-id': '361bfcb3-ea4e-46c6-a556-e102e2464ecf',
            'sap-adt-request-id': '923712bed6264a8fa9b949f1b6211714',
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
            'sap-adt-connection-id': '8d8cf99d-a39d-4b79-a2c6-9c0a191ffd77',
            'sap-adt-request-id': '4e4c16661a39404aa341b7afa8710ad5',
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
            'sap-adt-connection-id': 'b44fdf03-6c55-4586-aa1a-ee2f9ab40396',
            'sap-adt-request-id': 'efb8eb9041414ec8af8d0de70e957b81',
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
            'sap-adt-connection-id': '0d576986-1a0b-478a-a1ef-7a7d045f64d3',
            'sap-adt-request-id': '7271e9ceef1140faa9694a3403453cbe',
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
            'sap-adt-connection-id': '7d95c90e-2c5b-4502-a22c-c21e2b1cde3d',
            'sap-adt-request-id': '85719c03d87b4b38ab04823b1b4b168e',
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
          url: '/sap/bc/adt/debugger/breakpoints/KIND%3D0.SOURCETYPE%3DABAP.MAIN_PROGRAM%3DZCL_CV_DBG_MEASURE%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3DCP.INCLUDE%3DZCL_CV_DBG_MEASURE%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3DCM002.LINE_NR%3D9?scope=external&debuggingMode=user&requestUser=STAND_IN_USER&terminalId=38E2B47F2C995989901B60BB6508248B&ideId=47C2F3013675EE10B614AFC8DC22CB06',
          headers: {
            accept: 'application/xml, application/json, text/plain, */*',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'x-sap-adt-sessiontype': 'stateful',
            'sap-adt-connection-id': '020bf6ae-33c0-4416-a980-0302110d7800',
            'sap-adt-request-id': '27b48b13255a478aaa1e9ea50e35bdeb',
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
            'sap-adt-connection-id': 'fdc7dc00-78ec-4010-a927-a2f54bcaa29a',
            'sap-adt-request-id': '28364c729c294856a9de7e47e82e00aa',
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
            'sap-adt-request-id': 'eb9f7a5ebee74e56a5cc4d4c340f175e',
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
            'sap-adt-request-id': 'd5c937ce82b34925aa68b04bb4a4ce18',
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
