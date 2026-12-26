/**
 * Leftover sessions, pinned on each variant through the server's dispatch
 * (`pinServer` with `setup: 'leftover-session'`: the runtime file of a
 * session a killed process left on the stand-in, under the pin
 * destination).
 *
 * - `ListLeftoverSessions` / `HandlerSession` `leftover_list` send nothing: they
 *   read the runtime files and answer the session left behind.
 * - `LogoffLeftoverSession` / `HandlerSession` `leftover_logoff` send the
 *   session's logoff alone, credential-free, by its handle — the handle the
 *   seeded random source gives the left session's file.
 *
 * The built connection's kind is what `SAP_SYSTEM_TYPE` states (the server
 * builds it from settings), so each variant's cases run with it stated as
 * that variant.
 */

import assert from 'node:assert/strict';
import { after, before, describe } from 'node:test';
import type { McpResult } from '../../helpers/pinCases';
import { PIN_STAND_HOST, pinCases } from '../../helpers/pinCases';

/** The sessions a list answered. */
function sessionsOf(answer: McpResult): unknown[] {
  const parsed: unknown = JSON.parse(answer.content[0]?.text ?? 'null');
  const sessions =
    typeof parsed === 'object' && parsed !== null
      ? Reflect.get(parsed, 'sessions')
      : undefined;
  return Array.isArray(sessions) ? sessions : [];
}

/** A list answered the one session left behind. */
function expectOneLeft(answer: McpResult): void {
  assert.equal(sessionsOf(answer).length, 1);
}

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
      tool: 'ListLeftoverSessions',
      variant: 'onprem',
      stand: 'server',
      setup: 'leftover-session',
      args: {},
      expected: 'none',
      ran: expectOneLeft,
    },
    {
      tool: 'HandlerSession',
      variant: 'onprem',
      stand: 'server',
      setup: 'leftover-session',
      args: { action: 'leftover_list' },
      expected: 'none',
      ran: expectOneLeft,
    },
    {
      tool: 'LogoffLeftoverSession',
      variant: 'onprem',
      stand: 'server',
      setup: 'leftover-session',
      args: { handle: 'ca95a3da75f3bd34841687cebcbb2f7f' },
      expected: [
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': 'f3ebe15e-f12a-4af4-a34c-8eefb076fb15',
            'sap-adt-request-id': '8eced77bf823472ba7c6218d560ab6bb',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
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
      tool: 'HandlerSession',
      variant: 'onprem',
      stand: 'server',
      setup: 'leftover-session',
      args: {
        action: 'leftover_logoff',
        handle: '08331a2099aeb60e090b423e167310a4',
      },
      expected: [
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': 'c7447e86-821f-451c-a60c-e2c5fb327ab4',
            'sap-adt-request-id': 'abfdd3b01d814530ae5d6aa43bd38e19',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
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
      tool: 'ListLeftoverSessions',
      variant: 'cloud',
      stand: 'server',
      setup: 'leftover-session',
      args: {},
      expected: 'none',
      ran: expectOneLeft,
    },
    {
      tool: 'HandlerSession',
      variant: 'cloud',
      stand: 'server',
      setup: 'leftover-session',
      args: { action: 'leftover_list' },
      expected: 'none',
      ran: expectOneLeft,
    },
    {
      tool: 'LogoffLeftoverSession',
      variant: 'cloud',
      stand: 'server',
      setup: 'leftover-session',
      args: { handle: '9e45761b08e6b6e193e1c2004d3cabfa' },
      expected: [
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': 'e841e5a5-9c41-447a-a585-ec28312e165f',
            'sap-adt-request-id': 'fc707d85eb84448ca3444b095ac25261',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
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
      tool: 'HandlerSession',
      variant: 'cloud',
      stand: 'server',
      setup: 'leftover-session',
      args: {
        action: 'leftover_logoff',
        handle: '467a482b3a7954ecb11bbd836633cc77',
      },
      expected: [
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': '63370d79-ba78-44fe-a27a-2ede060ea1cc',
            'sap-adt-request-id': '34b0af66edbe47fca4ecec0b4ce63953',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
  ]);
});
