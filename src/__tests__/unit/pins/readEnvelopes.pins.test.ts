/**
 * The read envelopes, pinned (#392): the four tools through the server's
 * dispatch (`pinServer`, its envelope owner), on each variant.
 *
 * Each case opens a long session first (`SessionOpen`): an envelope is the
 * long session's state (26.5.1 spec §2.1, §6).
 *
 * - `CreateReadEnvelope`, `ListReadEnvelopes`, `DiscardReadEnvelope` send
 *   nothing: each case asserts what it answered.
 * - `ExecuteReadEnvelope` sends the one ADT batch envelope of the read a
 *   `before` step recorded (`GetClass` with the envelope's handle, which
 *   sent nothing), and answers the read under its number.
 */

import assert from 'node:assert/strict';
import { describe } from 'node:test';
import type { McpResult } from '../../helpers/pinCases';
import { pinCases } from '../../helpers/pinCases';

/** The JSON of an answer's first item. */
function payloadOf(answer: McpResult): unknown {
  return JSON.parse(answer.content[0]?.text ?? 'null');
}

/** A member of a JSON value, read by shape. */
function member(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

const HANDLE = { envelope_handle: { from: 1, field: 'envelope_handle' } };

/** An envelope is state of the long session: it is opened first (spec §2.1, §6). */
const OPEN = { tool: 'SessionOpen', args: {} };

/** A new envelope's handle: 32 upper-case hex characters. */
function expectHandle(answer: McpResult): void {
  const handle = member(payloadOf(answer), 'envelope_handle');
  assert.equal(typeof handle, 'string');
  assert.match(String(handle), /^[0-9A-F]{32}$/);
}

/** The one envelope a `before` step created, listed with nothing recorded. */
function expectOneListed(answer: McpResult): void {
  const listed = payloadOf(answer);
  assert.ok(Array.isArray(listed));
  assert.equal(listed.length, 1);
  assert.equal(member(listed[0], 'recorded'), 0);
}

/** The envelope discarded, nothing recorded in it. */
function expectNoneDiscarded(answer: McpResult): void {
  assert.equal(member(payloadOf(answer), 'discarded'), 0);
}

describe('onprem', () => {
  pinCases([
    {
      tool: 'CreateReadEnvelope',
      variant: 'onprem',
      stand: 'server',
      before: [OPEN],
      args: {},
      expected: 'none',
      ran: expectHandle,
    },
    {
      tool: 'ListReadEnvelopes',
      variant: 'onprem',
      stand: 'server',
      before: [OPEN, { tool: 'CreateReadEnvelope', args: {} }],
      args: {},
      expected: 'none',
      ran: expectOneListed,
    },
    {
      tool: 'DiscardReadEnvelope',
      variant: 'onprem',
      stand: 'server',
      before: [OPEN, { tool: 'CreateReadEnvelope', args: {} }],
      bind: HANDLE,
      args: {},
      expected: 'none',
      ran: expectNoneDiscarded,
    },
    {
      tool: 'ExecuteReadEnvelope',
      variant: 'onprem',
      stand: 'server',
      before: [
        OPEN,
        { tool: 'CreateReadEnvelope', args: {} },
        { tool: 'GetClass', args: { class_name: 'CLAS_A' }, bind: HANDLE },
      ],
      bind: HANDLE,
      args: {},
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            accept: 'multipart/mixed',
            'content-type':
              'multipart/mixed; boundary=batch_5f2a8b37-3d30-4cd2-a042-2beaf48ee94f',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': '2de09fd9-8405-4c95-af0f-ae5a2539dce3',
            'sap-adt-request-id': '3f2b6c12accd4ba3a32d09e0a947b66d',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
            'content-length': '260',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: '127.0.0.1:<stand-in>',
            connection: 'keep-alive',
          },
          body: '--batch_5f2a8b37-3d30-4cd2-a042-2beaf48ee94f\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/oo/classes/clas_a/source/main?version=active HTTP/1.1\r\nAccept: text/plain\r\n\r\n\r\n\r\n--batch_5f2a8b37-3d30-4cd2-a042-2beaf48ee94f--\r\n',
        },
      ],
    },
  ]);
});

describe('cloud', () => {
  pinCases([
    {
      tool: 'CreateReadEnvelope',
      variant: 'cloud',
      stand: 'server',
      before: [OPEN],
      args: {},
      expected: 'none',
      ran: expectHandle,
    },
    {
      tool: 'ListReadEnvelopes',
      variant: 'cloud',
      stand: 'server',
      before: [OPEN, { tool: 'CreateReadEnvelope', args: {} }],
      args: {},
      expected: 'none',
      ran: expectOneListed,
    },
    {
      tool: 'DiscardReadEnvelope',
      variant: 'cloud',
      stand: 'server',
      before: [OPEN, { tool: 'CreateReadEnvelope', args: {} }],
      bind: HANDLE,
      args: {},
      expected: 'none',
      ran: expectNoneDiscarded,
    },
    {
      tool: 'ExecuteReadEnvelope',
      variant: 'cloud',
      stand: 'server',
      before: [
        OPEN,
        { tool: 'CreateReadEnvelope', args: {} },
        { tool: 'GetClass', args: { class_name: 'CLAS_A' }, bind: HANDLE },
      ],
      bind: HANDLE,
      args: {},
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            accept: 'multipart/mixed',
            'content-type':
              'multipart/mixed; boundary=batch_b3d11ac1-27f6-4c84-ae35-9a72aa177c4c',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '7ac364e8-2f26-4505-af9f-b09501d10c2a',
            'sap-adt-request-id': '5b59b8998d574d66a2ae64a755f48042',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
            'content-length': '260',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: '127.0.0.1:<stand-in>',
            connection: 'keep-alive',
          },
          body: '--batch_b3d11ac1-27f6-4c84-ae35-9a72aa177c4c\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/oo/classes/clas_a/source/main?version=active HTTP/1.1\r\nAccept: text/plain\r\n\r\n\r\n\r\n--batch_b3d11ac1-27f6-4c84-ae35-9a72aa177c4c--\r\n',
        },
      ],
    },
  ]);
});
