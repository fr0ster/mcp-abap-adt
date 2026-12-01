/**
 * The read buffer through the real pooled dispatch (spec §4.4): a long
 * session keeps one pooled instance, and each request carrying its
 * `state_handle` sets that instance's context from its own `x-sap-*`
 * headers. One user's renewed credential reads through another scope of
 * its buffer (the digest names the credential), the same credential again
 * through the first. Another system, client or user on the handle gets
 * the unknown handle's answer, nothing sent (`InstancePool`). A probe tool
 * writes down its context's buffer and sends one request; nothing reaches
 * SAP but the ADT stand-in.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, it, mock } from 'node:test';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import * as z from 'zod';
import { LongSessionHandlersGroup } from '../../../../src/lib/handlers/groups/LongSessionHandlersGroup';
import type { IHandlerGroup } from '../../../../src/lib/handlers/interfaces';
import type {
  Entry,
  ReadBufferScope,
} from '../../../../src/lib/sourceParts/readBuffer';
import {
  basicHeaders,
  type HttpStand,
  httpStand,
  turns,
} from './shutdown/harness';

const placeholder = { connection: undefined } as unknown as HandlerContext;

const seen: Array<ReadBufferScope | undefined> = [];

/** The probe: its context's buffer written down, one request sent. */
const scopeProbe: IHandlerGroup = {
  getName: () => 'scope-probe',
  getHandlers: () => [
    {
      toolDefinition: {
        name: 'ScopeProbe',
        description: 'writes down its read buffer and sends one request',
        inputSchema: z.object({ state_handle: z.string().optional() }),
      },
      call: async (context: HandlerContext, _args: unknown) => {
        seen.push(context.readBuffer);
        await context.connection.makeAdtRequest({
          url: '/sap/bc/adt/probe/scope',
          method: 'GET',
          timeout: 10_000,
        });
        return { content: [{ type: 'text', text: 'probed' }] };
      },
    },
  ],
  registerHandlers: () => {},
} as unknown as IHandlerGroup;

/** An outline entry, its response never read here. */
const OUTLINE_ENTRY: Entry = {
  kind: 'outline',
  kept: {
    response: {
      ok: true,
      getResult: () => {
        throw new Error('not read here');
      },
    },
    etag: 'm1',
    textBytes: 2,
  },
};

let s: HttpStand;

beforeEach(async () => {
  seen.length = 0;
  mock.method(console, 'error', () => {});
  s = await httpStand({
    groups: [new LongSessionHandlersGroup(placeholder), scopeProbe],
  });
});

afterEach(async () => {
  await turns(20);
  await s.close();
  mock.restoreAll();
});

it("one user's renewed credential on the state_handle reads through another scope; the same credential again through the first", async () => {
  const userA = basicHeaders(s.standIn.url);
  const userB = { ...userA, 'x-sap-password': 'renewed-password' };
  const opened = await s.call('SessionOpen', {}, userA);
  const handle = (JSON.parse(opened.text) as { state_handle: string })
    .state_handle;
  for (const headers of [userA, userB, userA]) {
    const answer = await s.call(
      'ScopeProbe',
      { state_handle: handle },
      headers,
    );
    assert.equal(answer.isError, false, answer.text);
  }
  // One instance served the three: one SAP session.
  const sessions = new Set(
    s.standIn.requests
      .filter((r) => r.url.startsWith('/sap/bc/adt/probe/'))
      .map((r) => r.session),
  );
  assert.equal(sessions.size, 1);
  const [a, b, again] = seen;
  assert.ok(a !== undefined && b !== undefined && again !== undefined);
  a.keep('outline|ZCL|-', OUTLINE_ENTRY);
  assert.equal(b.outline('outline|ZCL|-'), undefined);
  assert.equal(again.outline('outline|ZCL|-'), OUTLINE_ENTRY.kept);
});

it('equivalent URLs (scheme case, a trailing slash) reach the same kept instance on one state_handle', async () => {
  const userA = basicHeaders(s.standIn.url);
  const opened = await s.call('SessionOpen', {}, userA);
  const handle = (JSON.parse(opened.text) as { state_handle: string })
    .state_handle;
  const equivalent = {
    ...userA,
    'x-sap-url': `${s.standIn.url.replace('http://', 'HTTP://')}/`,
  };
  for (const headers of [userA, equivalent]) {
    const answer = await s.call(
      'ScopeProbe',
      { state_handle: handle },
      headers,
    );
    assert.equal(answer.isError, false, answer.text);
  }
  assert.equal(seen.length, 2);
  assert.equal(
    new Set(
      s.standIn.requests
        .filter((r) => r.url.startsWith('/sap/bc/adt/probe/'))
        .map((r) => r.session),
    ).size,
    1,
  );
});

for (const [name, change] of [
  ['another x-sap-client', { 'x-sap-client': '200' }],
  ['another x-sap-url', { 'x-sap-url': 'http://127.0.0.1:9' }],
  ['another user', { 'x-sap-login': 'OTHER_USER', 'x-sap-password': 'other' }],
] as const)
  it(`${name} on the state_handle: the unknown handle's answer, nothing sent; the instance still serves its own`, async () => {
    const userA = basicHeaders(s.standIn.url);
    const opened = await s.call('SessionOpen', {}, userA);
    const handle = (JSON.parse(opened.text) as { state_handle: string })
      .state_handle;
    assert.equal(
      (await s.call('ScopeProbe', { state_handle: handle }, userA)).isError,
      false,
    );
    const sentBefore = s.standIn.requests.length;
    const other = { ...userA, ...change };
    const refused = await s.call('ScopeProbe', { state_handle: handle }, other);
    const unknown = await s.call(
      'ScopeProbe',
      { state_handle: 'F'.repeat(32) },
      other,
    );
    assert.deepStrictEqual(refused, unknown);
    assert.equal(refused.isError, true);
    assert.equal(s.standIn.requests.length, sentBefore);
    assert.equal(seen.length, 1);
    // The instance, its session and its long session: untouched.
    assert.equal(
      (await s.call('ScopeProbe', { state_handle: handle }, userA)).isError,
      false,
    );
    assert.equal(seen.length, 2);
    assert.equal(
      new Set(
        s.standIn.requests
          .filter((r) => r.url.startsWith('/sap/bc/adt/probe/'))
          .map((r) => r.session),
      ).size,
      1,
    );
  });
