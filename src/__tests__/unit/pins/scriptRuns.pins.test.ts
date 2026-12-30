/**
 * The script-run tools, pinned (spec §8, "Pinned"): `RunScript`,
 * `RunScripts`, `GetScriptRun`, `StopScript` and compact's
 * `HandlerScript` `run`, `get`, `list` and `stop`, on each variant, through the
 * server's dispatch (`pinServer`: its owner of script runs over the
 * launchers' in-memory store, its runner's child a fake that speaks the
 * runner's wire — ready once launched, `done` with `{ script_length }` once
 * started; nothing is forked, nothing leaves the process but the requests
 * to the ADT stand-in).
 *
 * - `RunScript`, and `RunScripts` / `HandlerScript` `run` with one
 *   script: the caller's SAP user read on the
 *   instance's connection (`systeminformation`), the run's own connection
 *   logged on and its user read, the child started; the run ends and its
 *   connection is logged off (`settle: 'own-session'`, so the logoff is in
 *   the window). Inside a long session (`SessionOpen` first: a run is its
 *   long session's); the instance's connection is logged on in the window,
 *   before the caller's user is read.
 * - `GetScriptRun` / `HandlerScript` `get` and `list`, `StopScript` /
 *   `HandlerScript` `stop` (the compact run started with `wait: false`, so
 *   it is a run of the session): the run a `before` step started has ended — its terminal record kept,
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

/**
 * HandlerResource `list` on a server with the launcher's providers: the one
 * resource of the session written before, beside the providers' (no guide
 * page among them).
 */
function listedOneOfSession(answer: McpResult): void {
  const resources = payloadOf(answer).resources;
  assert.ok(Array.isArray(resources), JSON.stringify(resources));
  const own = resources.filter(
    (each) =>
      typeof each === 'object' &&
      each !== null &&
      'scope' in each &&
      each.scope === 'session',
  );
  assert.equal(own.length, 1, JSON.stringify(resources));
  assert.equal(
    resources.some(
      (each) =>
        typeof each === 'object' &&
        each !== null &&
        'uri' in each &&
        typeof each.uri === 'string' &&
        each.uri.startsWith('mcp-abap://guide/'),
    ),
    false,
  );
}

/** DiscardResource: the URI it discarded. */
function discardedOne(answer: McpResult): void {
  assert.equal(typeof payloadOf(answer).discarded, 'string');
}

/** GetScriptRun / HandlerScript `get`: the ended run, read from the owner. */
function gotFinished(answer: McpResult): void {
  assert.equal(payloadOf(answer).state, 'finished');
}

/** HandlerScript `list`: the one ended run, listed. */
function listedFinished(answer: McpResult): void {
  const { runs } = payloadOf(answer);
  assert.ok(Array.isArray(runs) && runs.length === 1, JSON.stringify(runs));
  const [run] = runs;
  assert.ok(typeof run === 'object' && run !== null && 'state' in run);
  assert.equal(run.state, 'finished');
}

/** StopScript / HandlerScript `stop` on an ended run: its record let go. */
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
    // Compact's resource actions (2026-12-27): the same, through
    // HandlerResource on a compact server.
    {
      tool: 'HandlerResource',
      variant: 'onprem',
      stand: 'server',
      setup: 'compact-launcher-providers',
      args: { action: 'write', kind: 'script', text: SCRIPT },
      expected: 'none',
      ran: writtenScript,
    },
    {
      tool: 'HandlerResource',
      variant: 'onprem',
      stand: 'server',
      setup: 'compact-launcher-providers',
      before: [
        {
          tool: 'HandlerResource',
          args: { action: 'write', kind: 'script', text: SCRIPT },
        },
      ],
      bind: { uri: { from: 0, field: 'uri' } },
      args: { action: 'read' },
      expected: 'none',
      ran: readScript,
    },
    {
      tool: 'HandlerResource',
      variant: 'onprem',
      stand: 'server',
      setup: 'compact-launcher-providers',
      before: [
        {
          tool: 'HandlerResource',
          args: { action: 'write', kind: 'script', text: SCRIPT },
        },
      ],
      args: { action: 'list' },
      expected: 'none',
      ran: listedOneOfSession,
    },
    {
      tool: 'HandlerResource',
      variant: 'onprem',
      stand: 'server',
      setup: 'compact-launcher-providers',
      before: [
        {
          tool: 'HandlerResource',
          args: { action: 'write', kind: 'script', text: SCRIPT },
        },
      ],
      bind: { uri: { from: 0, field: 'uri' } },
      args: { action: 'discard' },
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
            'sap-adt-request-id': '3bf45a49630641bda4822aada4fd8596',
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
            'sap-adt-connection-id': '3eb47659-db50-436f-aab8-58f632c73ada',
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
            'sap-adt-connection-id': '3eb47659-db50-436f-aab8-58f632c73ada',
            'sap-adt-request-id': 'e62cc05372aa44b9ac8222a932f8fc85',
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
            'sap-adt-connection-id': '3eb47659-db50-436f-aab8-58f632c73ada',
            'sap-adt-request-id': 'cc8c8b4025634c97a4db8fc11631b5f1',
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
      args: { action: 'run', runs: [{ script: SCRIPT }] },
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
            'sap-adt-request-id': '45fb1e787e2f46c0aa69268ed1d6f8fe',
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
            'sap-adt-connection-id': 'c2dd2eba-16a0-452d-a39f-18c667db7556',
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
            'sap-adt-connection-id': 'c2dd2eba-16a0-452d-a39f-18c667db7556',
            'sap-adt-request-id': 'ac969cbc8e074c25a2d09b3e06010fc9',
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
            'sap-adt-connection-id': 'c2dd2eba-16a0-452d-a39f-18c667db7556',
            'sap-adt-request-id': '2b255c9af2c146e8aa4344325a21b97f',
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
      tool: 'HandlerScript',
      variant: 'onprem',
      stand: 'server',
      settle: 'own-session',
      before: [{ tool: 'SessionOpen', args: {} }],
      args: { action: 'run', runs: [{ script: SCRIPT }] },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '3aa78d98-8689-4bbd-a1d8-b01e8befef5d',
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
            'sap-adt-connection-id': '3aa78d98-8689-4bbd-a1d8-b01e8befef5d',
            'sap-adt-request-id': 'f631d30e16e24a9aa45a449ec6764498',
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
            'sap-adt-request-id': '28fe8e27e9694ad7ad43bd08b009cfbe',
            'sap-adt-connection-id': '3aa78d98-8689-4bbd-a1d8-b01e8befef5d',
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
            'sap-adt-connection-id': '3aa78d98-8689-4bbd-a1d8-b01e8befef5d',
            'sap-adt-request-id': '2d29dacbe18f41caa8be9576589eae66',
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
            'sap-adt-connection-id': '593b5d69-a36a-4026-afb8-c8ba60084abd',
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
            'sap-adt-connection-id': '593b5d69-a36a-4026-afb8-c8ba60084abd',
            'sap-adt-request-id': '76b8f2c0af744dfcaf9f4cd242287178',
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
            'sap-adt-connection-id': '593b5d69-a36a-4026-afb8-c8ba60084abd',
            'sap-adt-request-id': '6c0ec63a71b6446aa252f3fd4cb38747',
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
      tool: 'HandlerScript',
      variant: 'onprem',
      stand: 'server',
      settle: 'script-runs',
      before: [
        { tool: 'SessionOpen', args: {} },
        {
          tool: 'HandlerScript',
          args: { action: 'run', runs: [{ script: SCRIPT }], wait: false },
        },
      ],
      bind: { handle: { from: 1, field: 'runs.0.handle' } },
      args: { action: 'get' },
      expected: 'none',
      ran: gotFinished,
    },
    {
      tool: 'HandlerScript',
      variant: 'onprem',
      stand: 'server',
      settle: 'script-runs',
      before: [
        { tool: 'SessionOpen', args: {} },
        {
          tool: 'HandlerScript',
          args: { action: 'run', runs: [{ script: SCRIPT }], wait: false },
        },
      ],
      args: { action: 'list' },
      expected: 'none',
      ran: listedFinished,
    },
    {
      tool: 'HandlerScript',
      variant: 'onprem',
      stand: 'server',
      settle: 'script-runs',
      before: [
        { tool: 'SessionOpen', args: {} },
        {
          tool: 'HandlerScript',
          args: { action: 'run', runs: [{ script: SCRIPT }], wait: false },
        },
      ],
      bind: { handle: { from: 1, field: 'runs.0.handle' } },
      args: { action: 'stop' },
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
    // Compact's resource actions (2026-12-27): the same, through
    // HandlerResource on a compact server.
    {
      tool: 'HandlerResource',
      variant: 'cloud',
      stand: 'server',
      setup: 'compact-launcher-providers',
      args: { action: 'write', kind: 'script', text: SCRIPT },
      expected: 'none',
      ran: writtenScript,
    },
    {
      tool: 'HandlerResource',
      variant: 'cloud',
      stand: 'server',
      setup: 'compact-launcher-providers',
      before: [
        {
          tool: 'HandlerResource',
          args: { action: 'write', kind: 'script', text: SCRIPT },
        },
      ],
      bind: { uri: { from: 0, field: 'uri' } },
      args: { action: 'read' },
      expected: 'none',
      ran: readScript,
    },
    {
      tool: 'HandlerResource',
      variant: 'cloud',
      stand: 'server',
      setup: 'compact-launcher-providers',
      before: [
        {
          tool: 'HandlerResource',
          args: { action: 'write', kind: 'script', text: SCRIPT },
        },
      ],
      args: { action: 'list' },
      expected: 'none',
      ran: listedOneOfSession,
    },
    {
      tool: 'HandlerResource',
      variant: 'cloud',
      stand: 'server',
      setup: 'compact-launcher-providers',
      before: [
        {
          tool: 'HandlerResource',
          args: { action: 'write', kind: 'script', text: SCRIPT },
        },
      ],
      bind: { uri: { from: 0, field: 'uri' } },
      args: { action: 'discard' },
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
            'sap-adt-request-id': 'c3307d9115be4deea6bb6c57791c71d1',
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
            'sap-adt-connection-id': '6f0ccef0-9175-4eda-a60e-a7d17a13eb5c',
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
            'sap-adt-connection-id': '6f0ccef0-9175-4eda-a60e-a7d17a13eb5c',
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
            'sap-adt-connection-id': '6f0ccef0-9175-4eda-a60e-a7d17a13eb5c',
            'sap-adt-request-id': '7acc164a23e94cd1a286d2f8c8957b1a',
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
            'sap-adt-connection-id': '6f0ccef0-9175-4eda-a60e-a7d17a13eb5c',
            'sap-adt-request-id': '7e69817f8c4d4461ae530c9cb7442686',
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
      args: { action: 'run', runs: [{ script: SCRIPT }] },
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
            'sap-adt-request-id': 'a21db4ce43c64e16acc57fab32976aaa',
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
            'sap-adt-connection-id': '14619126-0788-4ef7-a659-1a9d84dc8d83',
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
            'sap-adt-connection-id': '14619126-0788-4ef7-a659-1a9d84dc8d83',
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
            'sap-adt-connection-id': '14619126-0788-4ef7-a659-1a9d84dc8d83',
            'sap-adt-request-id': '288d7849aa70455fa93c319ba0b1fcd3',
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
            'sap-adt-connection-id': '14619126-0788-4ef7-a659-1a9d84dc8d83',
            'sap-adt-request-id': '2bd3a926091044dda9032f8f616991c1',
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
      tool: 'HandlerScript',
      variant: 'cloud',
      stand: 'server',
      settle: 'own-session',
      before: [{ tool: 'SessionOpen', args: {} }],
      args: { action: 'run', runs: [{ script: SCRIPT }] },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '8f5fd4f9-c373-40c9-a661-33e2e380b479',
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
            'sap-adt-connection-id': '8f5fd4f9-c373-40c9-a661-33e2e380b479',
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
            'sap-adt-connection-id': '8f5fd4f9-c373-40c9-a661-33e2e380b479',
            'sap-adt-request-id': 'c714595329454fd5aebdf7b77c42361b',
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
            'sap-adt-request-id': '52e15ac86a2e438ba83fbcab2361f32f',
            'sap-adt-connection-id': '8f5fd4f9-c373-40c9-a661-33e2e380b479',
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
            'sap-adt-connection-id': '8f5fd4f9-c373-40c9-a661-33e2e380b479',
            'sap-adt-request-id': '06a81acbc3b4448aa34ec7a4b9100d02',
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
            'sap-adt-connection-id': 'b9c0a4e5-0a46-4450-ae74-dd591e898752',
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
            'sap-adt-connection-id': 'b9c0a4e5-0a46-4450-ae74-dd591e898752',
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
            'sap-adt-connection-id': 'b9c0a4e5-0a46-4450-ae74-dd591e898752',
            'sap-adt-request-id': '828b4688ecaa4098a3a84c96f9e0cf89',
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
            'sap-adt-connection-id': 'b9c0a4e5-0a46-4450-ae74-dd591e898752',
            'sap-adt-request-id': '79a2cb95b6e245a4a959e322c651d117',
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
      tool: 'HandlerScript',
      variant: 'cloud',
      stand: 'server',
      settle: 'script-runs',
      before: [
        { tool: 'SessionOpen', args: {} },
        {
          tool: 'HandlerScript',
          args: { action: 'run', runs: [{ script: SCRIPT }], wait: false },
        },
      ],
      bind: { handle: { from: 1, field: 'runs.0.handle' } },
      args: { action: 'get' },
      expected: 'none',
      ran: gotFinished,
    },
    {
      tool: 'HandlerScript',
      variant: 'cloud',
      stand: 'server',
      settle: 'script-runs',
      before: [
        { tool: 'SessionOpen', args: {} },
        {
          tool: 'HandlerScript',
          args: { action: 'run', runs: [{ script: SCRIPT }], wait: false },
        },
      ],
      args: { action: 'list' },
      expected: 'none',
      ran: listedFinished,
    },
    {
      tool: 'HandlerScript',
      variant: 'cloud',
      stand: 'server',
      settle: 'script-runs',
      before: [
        { tool: 'SessionOpen', args: {} },
        {
          tool: 'HandlerScript',
          args: { action: 'run', runs: [{ script: SCRIPT }], wait: false },
        },
      ],
      bind: { handle: { from: 1, field: 'runs.0.handle' } },
      args: { action: 'stop' },
      expected: 'none',
      ran: stoppedDiscarded,
    },
  ]);
});
