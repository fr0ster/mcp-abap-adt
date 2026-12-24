/**
 * The script-run tools, pinned (spec §8, "Pinned"): `RunScript`,
 * `RunScripts`, `GetScriptRun`, `StopScript` and compact's
 * `HandlerScriptRun`, `HandlerScriptRuns`, `HandlerScriptGet`,
 * `HandlerScriptStop`, on each variant, through the
 * server's dispatch (`pinServer`: its owner of script runs over the
 * launchers' in-memory store, its runner's child a fake that speaks the
 * runner's wire — ready once launched, `done` with `{ script_length }` once
 * started; nothing is forked, nothing leaves the process but the requests
 * to the ADT stand-in).
 *
 * - `RunScript` / `HandlerScriptRun`, and `RunScripts` /
 *   `HandlerScriptRuns` with one script: the caller's SAP user read on the
 *   instance's connection (`systeminformation`), the run's own connection
 *   logged on and its user read, the child started; the run ends and its
 *   connection is logged off (`settle: 'own-session'`, so the logoff is in
 *   the window). Inside a long session (`SessionOpen` first: a run is its
 *   long session's); the instance's connection is logged on in the window,
 *   before the caller's user is read.
 * - `GetScriptRun` / `HandlerScriptGet`, `StopScript` / `HandlerScriptStop`:
 *   the run a `before` step started has ended — its terminal record kept,
 *   its connection logged off (`settle: 'script-runs'`) — before the case;
 *   the tool sends nothing (the run is its long session's) and answers from
 *   the owner. What
 *   each tool answers is asserted by `scriptRuns/tools.test.ts`.
 * - The four resource tools send nothing to SAP (spec §4): inside a long
 *   session (`SessionOpen` first), each answers from the store alone.
 *
 * The built connection's kind is what `SAP_SYSTEM_TYPE` states (the
 * server builds it from settings), so each variant's cases run with it
 * stated as that variant.
 */

import assert from 'node:assert/strict';
import { after, before, describe } from 'node:test';
import {
  type McpResult,
  PIN_STAND_HOST,
  pinCases,
} from '../../helpers/pinCases';

/** The script every run is handed. */
const SCRIPT = 'return 1;';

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

/** A resource tool's JSON answer. */
function payloadOf(answer: McpResult): Record<string, unknown> {
  return JSON.parse(answer.content[0]?.text ?? '{}');
}

/** WriteResource / WriteScript: the reference of a session script (no directory here). */
function writtenScript(answer: McpResult): void {
  const payload = payloadOf(answer);
  assert.equal(payload.kind, 'script');
  assert.equal(payload.scope, 'session');
  assert.equal(payload.text, undefined);
}

/** ReadResource: the script written before, its text and scope. */
function readScript(answer: McpResult): void {
  const payload = payloadOf(answer);
  assert.equal(payload.text, SCRIPT);
  assert.equal(payload.scope, 'session');
}

/** ListResources: the one resource written before. */
function listedOne(answer: McpResult): void {
  const resources = payloadOf(answer).resources;
  assert.ok(Array.isArray(resources) && resources.length === 1);
}

/** DiscardResource: the URI it discarded. */
function discardedOne(answer: McpResult): void {
  assert.equal(typeof payloadOf(answer).discarded, 'string');
}

/** GetScriptRun / HandlerScriptGet: the ended run, read from the owner. */
function gotFinished(answer: McpResult): void {
  assert.equal(payloadOf(answer).state, 'finished');
}

/** StopScript / HandlerScriptStop on an ended run: its record let go. */
function stoppedDiscarded(answer: McpResult): void {
  assert.equal(payloadOf(answer).state, 'discarded');
}

describe('onprem', () => {
  statedAs('onprem');
  pinCases([
    // The resource tools send nothing to SAP (spec §4): no SAP user is
    // resolved for them. A write needs a long session.
    {
      tool: 'WriteResource',
      variant: 'onprem',
      stand: 'server',
      before: [{ tool: 'SessionOpen', args: {} }],
      args: { kind: 'script', text: SCRIPT },
      expected: 'none',
      ran: writtenScript,
    },
    {
      tool: 'WriteScript',
      variant: 'onprem',
      stand: 'server',
      before: [{ tool: 'SessionOpen', args: {} }],
      args: { script: SCRIPT },
      expected: 'none',
      ran: writtenScript,
    },
    {
      tool: 'ReadResource',
      variant: 'onprem',
      stand: 'server',
      before: [
        { tool: 'SessionOpen', args: {} },
        { tool: 'WriteResource', args: { kind: 'script', text: SCRIPT } },
      ],
      bind: { uri: { from: 1, field: 'uri' } },
      args: {},
      expected: 'none',
      ran: readScript,
    },
    {
      tool: 'ListResources',
      variant: 'onprem',
      stand: 'server',
      before: [
        { tool: 'SessionOpen', args: {} },
        { tool: 'WriteResource', args: { kind: 'script', text: SCRIPT } },
      ],
      args: {},
      expected: 'none',
      ran: listedOne,
    },
    {
      tool: 'DiscardResource',
      variant: 'onprem',
      stand: 'server',
      before: [
        { tool: 'SessionOpen', args: {} },
        { tool: 'WriteResource', args: { kind: 'script', text: SCRIPT } },
      ],
      bind: { uri: { from: 1, field: 'uri' } },
      args: {},
      expected: 'none',
      ran: discardedOne,
    },
    {
      tool: 'RunScript',
      variant: 'onprem',
      stand: 'server',
      settle: 'own-session',
      before: [{ tool: 'SessionOpen', args: {} }],
      args: { script: SCRIPT },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '869b4ad8-3d09-410d-aaa4-5bce6ee6572f',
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
            'sap-adt-connection-id': '869b4ad8-3d09-410d-aaa4-5bce6ee6572f',
            'sap-adt-request-id': '26926fe2d9be426ea29b17b67017fb74',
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
            'sap-adt-request-id': '3519c668886040bbaab373cee1946913',
            'sap-adt-connection-id': '869b4ad8-3d09-410d-aaa4-5bce6ee6572f',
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
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': '869b4ad8-3d09-410d-aaa4-5bce6ee6572f',
            'sap-adt-request-id': '9b6d65ba02334a00a5df7a7af86db6a6',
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
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'b094f412-0c33-4864-aa39-8094f775c10d',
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
            'sap-adt-connection-id': 'b094f412-0c33-4864-aa39-8094f775c10d',
            'sap-adt-request-id': '3eb47659db50436faab858f632c73ada',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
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
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': 'b094f412-0c33-4864-aa39-8094f775c10d',
            'sap-adt-request-id': 'e62cc05372aa44b9ac8222a932f8fc85',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'RunScripts',
      variant: 'onprem',
      stand: 'server',
      settle: 'own-session',
      before: [{ tool: 'SessionOpen', args: {} }],
      args: { runs: [{ script: SCRIPT }] },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '06ede66f-73ad-4baa-acc0-4db56a86f88a',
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
            'sap-adt-connection-id': '06ede66f-73ad-4baa-acc0-4db56a86f88a',
            'sap-adt-request-id': '88dd33e87f284dbca3a2476561fa7384',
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
            'sap-adt-request-id': 'f7f0d18e760447bca9ca4de16e3887e8',
            'sap-adt-connection-id': '06ede66f-73ad-4baa-acc0-4db56a86f88a',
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
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': '06ede66f-73ad-4baa-acc0-4db56a86f88a',
            'sap-adt-request-id': '666064452efd4b8da6f7a2003684e1ce',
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
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'dafe94ab-abdd-466f-ae44-e3cb255c6582',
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
            'sap-adt-connection-id': 'dafe94ab-abdd-466f-ae44-e3cb255c6582',
            'sap-adt-request-id': 'c2dd2eba16a0452da39f18c667db7556',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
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
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': 'dafe94ab-abdd-466f-ae44-e3cb255c6582',
            'sap-adt-request-id': 'ac969cbc8e074c25a2d09b3e06010fc9',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetScriptRun',
      variant: 'onprem',
      stand: 'server',
      settle: 'script-runs',
      before: [
        { tool: 'SessionOpen', args: {} },
        { tool: 'RunScript', args: { script: SCRIPT } },
      ],
      bind: { handle: { from: 1, field: 'handle' } },
      args: {},
      expected: 'none',
      ran: gotFinished,
    },
    {
      tool: 'StopScript',
      variant: 'onprem',
      stand: 'server',
      settle: 'script-runs',
      before: [
        { tool: 'SessionOpen', args: {} },
        { tool: 'RunScript', args: { script: SCRIPT } },
      ],
      bind: { handle: { from: 1, field: 'handle' } },
      args: {},
      expected: 'none',
      ran: stoppedDiscarded,
    },
    {
      tool: 'HandlerScriptRun',
      variant: 'onprem',
      stand: 'server',
      settle: 'own-session',
      before: [{ tool: 'SessionOpen', args: {} }],
      args: { script: SCRIPT },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'b8e6ff6f-2795-43e7-adab-193e3ad0e2aa',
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
            'sap-adt-connection-id': 'b8e6ff6f-2795-43e7-adab-193e3ad0e2aa',
            'sap-adt-request-id': 'f7249401abc3415aafd538059cf6eced',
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
            'sap-adt-request-id': '3f34a71a7b17460fa44d4d0113b271ca',
            'sap-adt-connection-id': 'b8e6ff6f-2795-43e7-adab-193e3ad0e2aa',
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
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': 'b8e6ff6f-2795-43e7-adab-193e3ad0e2aa',
            'sap-adt-request-id': '665d8ab6af1e4b1baa6a84fe2e6e39aa',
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
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'e9d1e7d6-aefe-43b6-a768-f17479e9a7db',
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
            'sap-adt-connection-id': 'e9d1e7d6-aefe-43b6-a768-f17479e9a7db',
            'sap-adt-request-id': '2a8bbcff6e1b40fba3190d7729bca622',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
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
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': 'e9d1e7d6-aefe-43b6-a768-f17479e9a7db',
            'sap-adt-request-id': '56fb818b29d34f0aad7414dd00087e76',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerScriptRuns',
      variant: 'onprem',
      stand: 'server',
      settle: 'own-session',
      before: [{ tool: 'SessionOpen', args: {} }],
      args: { runs: [{ script: SCRIPT }] },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '30573aa9-45a3-4980-a7a4-3a31224ab1f6',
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
            'sap-adt-connection-id': '30573aa9-45a3-4980-a7a4-3a31224ab1f6',
            'sap-adt-request-id': '5de7a5a9520d438ea8ad24c082d04d19',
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
            'sap-adt-request-id': '1e95bad6968d4f8facfd411b67488385',
            'sap-adt-connection-id': '30573aa9-45a3-4980-a7a4-3a31224ab1f6',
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
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': '30573aa9-45a3-4980-a7a4-3a31224ab1f6',
            'sap-adt-request-id': 'ad91587c5eae4c80a497dd113c983de9',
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
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'ccf6f30a-a031-4d70-a8be-0fbf49d2e9ff',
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
            'sap-adt-connection-id': 'ccf6f30a-a031-4d70-a8be-0fbf49d2e9ff',
            'sap-adt-request-id': '7d4cba7491824d71a711e13b6cb5505d',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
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
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': 'ccf6f30a-a031-4d70-a8be-0fbf49d2e9ff',
            'sap-adt-request-id': '62b3673590e34617af979965587dd361',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerScriptGet',
      variant: 'onprem',
      stand: 'server',
      settle: 'script-runs',
      before: [
        { tool: 'SessionOpen', args: {} },
        { tool: 'HandlerScriptRun', args: { script: SCRIPT } },
      ],
      bind: { handle: { from: 1, field: 'handle' } },
      args: {},
      expected: 'none',
      ran: gotFinished,
    },
    {
      tool: 'HandlerScriptStop',
      variant: 'onprem',
      stand: 'server',
      settle: 'script-runs',
      before: [
        { tool: 'SessionOpen', args: {} },
        { tool: 'HandlerScriptRun', args: { script: SCRIPT } },
      ],
      bind: { handle: { from: 1, field: 'handle' } },
      args: {},
      expected: 'none',
      ran: stoppedDiscarded,
    },
  ]);
});

describe('cloud', () => {
  statedAs('cloud');
  pinCases([
    // The resource tools send nothing to SAP (spec §4): no SAP user is
    // resolved for them. A write needs a long session.
    {
      tool: 'WriteResource',
      variant: 'cloud',
      stand: 'server',
      before: [{ tool: 'SessionOpen', args: {} }],
      args: { kind: 'script', text: SCRIPT },
      expected: 'none',
      ran: writtenScript,
    },
    {
      tool: 'WriteScript',
      variant: 'cloud',
      stand: 'server',
      before: [{ tool: 'SessionOpen', args: {} }],
      args: { script: SCRIPT },
      expected: 'none',
      ran: writtenScript,
    },
    {
      tool: 'ReadResource',
      variant: 'cloud',
      stand: 'server',
      before: [
        { tool: 'SessionOpen', args: {} },
        { tool: 'WriteResource', args: { kind: 'script', text: SCRIPT } },
      ],
      bind: { uri: { from: 1, field: 'uri' } },
      args: {},
      expected: 'none',
      ran: readScript,
    },
    {
      tool: 'ListResources',
      variant: 'cloud',
      stand: 'server',
      before: [
        { tool: 'SessionOpen', args: {} },
        { tool: 'WriteResource', args: { kind: 'script', text: SCRIPT } },
      ],
      args: {},
      expected: 'none',
      ran: listedOne,
    },
    {
      tool: 'DiscardResource',
      variant: 'cloud',
      stand: 'server',
      before: [
        { tool: 'SessionOpen', args: {} },
        { tool: 'WriteResource', args: { kind: 'script', text: SCRIPT } },
      ],
      bind: { uri: { from: 1, field: 'uri' } },
      args: {},
      expected: 'none',
      ran: discardedOne,
    },
    {
      tool: 'RunScript',
      variant: 'cloud',
      stand: 'server',
      settle: 'own-session',
      before: [{ tool: 'SessionOpen', args: {} }],
      args: { script: SCRIPT },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '7d55ab3d-b308-42a4-ae93-c220332ceeee',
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
            'sap-adt-connection-id': '7d55ab3d-b308-42a4-ae93-c220332ceeee',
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
            'sap-adt-connection-id': '7d55ab3d-b308-42a4-ae93-c220332ceeee',
            'sap-adt-request-id': '08cee8db578840daae13b93098291923',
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
            'sap-adt-request-id': '5aeb099d0e914ad0ac20c679b8a10bcd',
            'sap-adt-connection-id': '7d55ab3d-b308-42a4-ae93-c220332ceeee',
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
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '7d55ab3d-b308-42a4-ae93-c220332ceeee',
            'sap-adt-request-id': '276139f954aa48f4aff5c66e61bbf606',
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
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '5597cb18-4575-4d7b-ab77-caa15c66dbd0',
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
            'sap-adt-connection-id': '5597cb18-4575-4d7b-ab77-caa15c66dbd0',
            'x-csrf-token': 'fetch',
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
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '5597cb18-4575-4d7b-ab77-caa15c66dbd0',
            'sap-adt-request-id': '6f0ccef091754edaa60ea7d17a13eb5c',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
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
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': '5597cb18-4575-4d7b-ab77-caa15c66dbd0',
            'sap-adt-request-id': '7acc164a23e94cd1a286d2f8c8957b1a',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'RunScripts',
      variant: 'cloud',
      stand: 'server',
      settle: 'own-session',
      before: [{ tool: 'SessionOpen', args: {} }],
      args: { runs: [{ script: SCRIPT }] },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '5bc2aeba-b297-417a-a76b-418fa4727cd5',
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
            'sap-adt-connection-id': '5bc2aeba-b297-417a-a76b-418fa4727cd5',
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
            'sap-adt-connection-id': '5bc2aeba-b297-417a-a76b-418fa4727cd5',
            'sap-adt-request-id': '22d1d5d17bcb4829a526e4c582463c62',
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
            'sap-adt-request-id': 'c065362416294f38adbaeddc70d7e0a4',
            'sap-adt-connection-id': '5bc2aeba-b297-417a-a76b-418fa4727cd5',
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
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '5bc2aeba-b297-417a-a76b-418fa4727cd5',
            'sap-adt-request-id': '37cecb61dda14612a161f641688c18d9',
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
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '49b17943-e98d-4542-ad6a-16fc5a6d4779',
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
            'sap-adt-connection-id': '49b17943-e98d-4542-ad6a-16fc5a6d4779',
            'x-csrf-token': 'fetch',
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
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '49b17943-e98d-4542-ad6a-16fc5a6d4779',
            'sap-adt-request-id': '1461912607884ef7a6591a9d84dc8d83',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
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
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': '49b17943-e98d-4542-ad6a-16fc5a6d4779',
            'sap-adt-request-id': '288d7849aa70455fa93c319ba0b1fcd3',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetScriptRun',
      variant: 'cloud',
      stand: 'server',
      settle: 'script-runs',
      before: [
        { tool: 'SessionOpen', args: {} },
        { tool: 'RunScript', args: { script: SCRIPT } },
      ],
      bind: { handle: { from: 1, field: 'handle' } },
      args: {},
      expected: 'none',
      ran: gotFinished,
    },
    {
      tool: 'StopScript',
      variant: 'cloud',
      stand: 'server',
      settle: 'script-runs',
      before: [
        { tool: 'SessionOpen', args: {} },
        { tool: 'RunScript', args: { script: SCRIPT } },
      ],
      bind: { handle: { from: 1, field: 'handle' } },
      args: {},
      expected: 'none',
      ran: stoppedDiscarded,
    },
    {
      tool: 'HandlerScriptRun',
      variant: 'cloud',
      stand: 'server',
      settle: 'own-session',
      before: [{ tool: 'SessionOpen', args: {} }],
      args: { script: SCRIPT },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '860dc38e-72f2-4a2b-a24c-eaa5e0634cfe',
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
            'sap-adt-connection-id': '860dc38e-72f2-4a2b-a24c-eaa5e0634cfe',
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
            'sap-adt-connection-id': '860dc38e-72f2-4a2b-a24c-eaa5e0634cfe',
            'sap-adt-request-id': '4a435e664aca4307a73ca3a3f2d16a46',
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
            'sap-adt-request-id': 'ee70e5e5706544baa5521b777f9b7f16',
            'sap-adt-connection-id': '860dc38e-72f2-4a2b-a24c-eaa5e0634cfe',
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
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '860dc38e-72f2-4a2b-a24c-eaa5e0634cfe',
            'sap-adt-request-id': 'b0c2551a9f184bcdab1aa6fbd3478df4',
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
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'c4b45695-c210-408b-a1ef-7fe4dfd2ec0b',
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
            'sap-adt-connection-id': 'c4b45695-c210-408b-a1ef-7fe4dfd2ec0b',
            'x-csrf-token': 'fetch',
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
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': 'c4b45695-c210-408b-a1ef-7fe4dfd2ec0b',
            'sap-adt-request-id': '4625d8116e364c50a100f997e65f67f8',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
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
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': 'c4b45695-c210-408b-a1ef-7fe4dfd2ec0b',
            'sap-adt-request-id': '595c21cc3d194071acaaf7c6a504cc19',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerScriptRuns',
      variant: 'cloud',
      stand: 'server',
      settle: 'own-session',
      before: [{ tool: 'SessionOpen', args: {} }],
      args: { runs: [{ script: SCRIPT }] },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'a5b66af9-e9cc-4695-a911-d0f009256d7f',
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
            'sap-adt-connection-id': 'a5b66af9-e9cc-4695-a911-d0f009256d7f',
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
            'sap-adt-connection-id': 'a5b66af9-e9cc-4695-a911-d0f009256d7f',
            'sap-adt-request-id': '2a2b74a85dda479fa9c98a1ab6479913',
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
            'sap-adt-request-id': 'f9671d86388a4811ac55faea485c21d9',
            'sap-adt-connection-id': 'a5b66af9-e9cc-4695-a911-d0f009256d7f',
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
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': 'a5b66af9-e9cc-4695-a911-d0f009256d7f',
            'sap-adt-request-id': '22306e4d8bb54b6dacdaaaf2fb1663ed',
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
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '836884cd-33f1-423d-af4f-8ad6b24881cf',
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
            'sap-adt-connection-id': '836884cd-33f1-423d-af4f-8ad6b24881cf',
            'x-csrf-token': 'fetch',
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
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '836884cd-33f1-423d-af4f-8ad6b24881cf',
            'sap-adt-request-id': 'e3e0e1dcae0341a5a8de04ba73750723',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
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
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': '836884cd-33f1-423d-af4f-8ad6b24881cf',
            'sap-adt-request-id': '263ea5a964d54720a5a0a87b86f60637',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerScriptGet',
      variant: 'cloud',
      stand: 'server',
      settle: 'script-runs',
      before: [
        { tool: 'SessionOpen', args: {} },
        { tool: 'HandlerScriptRun', args: { script: SCRIPT } },
      ],
      bind: { handle: { from: 1, field: 'handle' } },
      args: {},
      expected: 'none',
      ran: gotFinished,
    },
    {
      tool: 'HandlerScriptStop',
      variant: 'cloud',
      stand: 'server',
      settle: 'script-runs',
      before: [
        { tool: 'SessionOpen', args: {} },
        { tool: 'HandlerScriptRun', args: { script: SCRIPT } },
      ],
      bind: { handle: { from: 1, field: 'handle' } },
      args: {},
      expected: 'none',
      ran: stoppedDiscarded,
    },
  ]);
});
