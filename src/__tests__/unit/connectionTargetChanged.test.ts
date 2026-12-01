/**
 * A held connection serves the system, client and user it was born for: a
 * kept instance (as a Streamable HTTP pooled instance, reached by its
 * state_handle, takes each request's context) whose next request names
 * another `x-sap-url`, `x-sap-client` or basic `x-sap-login` is refused
 * `connection_target_changed` before anything is sent, and keeps its
 * connection; the same target and user — a renewed password, a login that
 * differs by case, a URL that differs by a trailing slash — goes on, on the
 * same connection. An
 * injected connection (an embedder's) is the host's and is used as given
 * (`readBufferWiring.test.ts` calls through one).
 */

import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import * as z from 'zod';
import type { HandlerContext } from '../../handlers/interfaces';
import { CONNECTION_TARGET_CHANGED_WORDS } from '../../lib/auth/serverRefusal';
import type { IHandlerGroup } from '../../lib/handlers/interfaces';
import { headerContext } from '../../lib/httpTransport/headerSource';
import type { PartAnswer } from '../helpers/batchEnvelope';
import { batchStand, payloadOf } from '../helpers/batchStand';

process.env.SAP_SYSTEM_TYPE = 'onprem';

afterEach(() => mock.restoreAll());

const A = {
  'x-sap-url': 'https://system-a.invalid',
  'x-sap-client': '100',
  'x-sap-login': 'USER_A',
  'x-sap-password': 'secret-a',
};

const sap = (): PartAnswer => ({
  status: 200,
  statusText: 'OK',
  headers: { 'content-type': 'text/plain' },
  body: 'answer',
});

/** One tool that sends one request on its connection. */
const sender: IHandlerGroup = {
  getName: () => 'target-probe',
  getHandlers: () => [
    {
      toolDefinition: {
        name: 'SendOne',
        description: 'sends one request',
        inputSchema: z.object({}),
      },
      call: async (context: HandlerContext, _args: unknown) => {
        await context.connection.makeAdtRequest({
          url: '/sap/bc/adt/programs/programs/prog_a/source/main',
          method: 'GET',
          timeout: 0,
        });
        return { content: [{ type: 'text', text: 'sent' }] };
      },
    },
  ],
  registerHandlers: () => {},
} as unknown as IHandlerGroup;

/** Requests on one instance: `A`'s headers, `second`'s, then `A`'s again. */
async function twoRequests(second: Record<string, string>) {
  const s = await batchStand({ tools: [], part: sap, groups: [sender] });
  try {
    s.useContext(headerContext(A));
    const before = await s.call('SendOne');
    assert.notEqual(before.isError, true, JSON.stringify(before));
    s.useContext(headerContext(second));
    const after = await s.call('SendOne');
    const built = s.built.length;
    const sent = s.built.flatMap((b) => b.directs).length;
    // The first request's target again: the kept connection serves it.
    s.useContext(headerContext(A));
    const back = await s.call('SendOne');
    return { after, built, sent, back, builtAtEnd: s.built.length };
  } finally {
    await s.close();
  }
}

describe('a held connection serves its own system and client', () => {
  it('the same target and user, a renewed password: the call goes on, on the same connection', async () => {
    const { after, built, sent } = await twoRequests({
      ...A,
      'x-sap-password': 'secret-a-renewed',
    });
    assert.notEqual(after.isError, true, JSON.stringify(after));
    assert.equal(built, 1);
    assert.equal(sent, 2);
  });

  it('a login that differs by case is the same user', async () => {
    const { after, built } = await twoRequests({
      ...A,
      'x-sap-login': 'user_a',
    });
    assert.notEqual(after.isError, true, JSON.stringify(after));
    assert.equal(built, 1);
  });

  it('a URL that differs by a trailing slash is the same target', async () => {
    const { after, built } = await twoRequests({
      ...A,
      'x-sap-url': 'https://system-a.invalid/',
    });
    assert.notEqual(after.isError, true, JSON.stringify(after));
    assert.equal(built, 1);
  });

  for (const [name, change] of [
    ['another URL', { 'x-sap-url': 'https://system-b.invalid' }],
    ['another client', { 'x-sap-client': '200' }],
    ['another user', { 'x-sap-login': 'USER_B', 'x-sap-password': 'secret-b' }],
  ] as const) {
    it(`${name}: refused connection_target_changed, nothing sent, the connection kept`, async () => {
      const { after, built, sent, back, builtAtEnd } = await twoRequests({
        ...A,
        ...change,
      });
      assert.equal(after.isError, true);
      assert.deepStrictEqual(
        {
          error: payloadOf(after).error,
          message: payloadOf(after).message,
        },
        {
          error: 'connection_target_changed',
          message: CONNECTION_TARGET_CHANGED_WORDS,
        },
      );
      assert.equal(built, 1);
      assert.equal(sent, 1);
      assert.notEqual(back.isError, true, JSON.stringify(back));
      assert.equal(builtAtEnd, 1);
    });
  }
});
