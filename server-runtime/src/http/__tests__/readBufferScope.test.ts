/**
 * The read buffer through the real pooled dispatch (ARCHITECTURE.md "Transport Servers"): a long
 * session keeps one pooled instance, and each request carrying its
 * `state_handle` sets that instance's context from its own `x-sap-*`
 * headers. One user's renewed credential reads through the same scope of
 * its buffer (the scope names the user — system, client, login — as the
 * handle's binding does, never the credential). Another system, client or user on the handle gets
 * the unknown handle's answer, nothing sent (`InstancePool`). A probe tool
 * writes down its context's buffer and sends one request; nothing reaches
 * SAP but the ADT stand-in.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, it, mock } from 'node:test';
import type { AnalyzerMembers } from '@mcp-abap-adt/adt-code-analyzer';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import * as z from 'zod';
import { LongSessionHandlersGroup } from '../../../../src/lib/handlers/groups/LongSessionHandlersGroup';
import type { IHandlerGroup } from '../../../../src/lib/handlers/interfaces';
import { codeAnalyzerOf } from '../../../../src/lib/sourceParts/codeAnalyzer';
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

const unused = async (): Promise<never> => {
  throw new Error('not called here');
};

/**
 * A class source read as the analyzer reads it: the members `codeAnalyzerOf`
 * builds over the call's own connection, with the call's read buffer.
 */
const classProbe: IHandlerGroup = {
  getName: () => 'class-probe',
  getHandlers: () => [
    {
      toolDefinition: {
        name: 'ClassProbe',
        description: "reads a class's source as the analyzer does",
        inputSchema: z.object({ state_handle: z.string().optional() }),
      },
      call: async (context: HandlerContext, _args: unknown) => {
        let members: AnalyzerMembers | undefined;
        codeAnalyzerOf({
          ...context,
          codeAnalyzer: (client) => {
            members = client(context.connection);
            return {
              outline: unused,
              resolve: unused,
              part: unused,
              interfaces: unused,
            };
          },
        });
        if (members === undefined) throw new Error('no members built');
        const answer = await members.sources.class.read(
          { className: 'ZCL_PROBE' },
          undefined,
        );
        return {
          content: [{ type: 'text', text: answer.ok ? 'read' : 'failed' }],
        };
      },
    },
  ],
  registerHandlers: () => {},
} as unknown as IHandlerGroup;

const CLASS_URL = '/sap/bc/adt/oo/classes/zcl_probe';

/** The class requests the stand-in saw: path and `If-None-Match`. */
const classRequests = () =>
  s.standIn.requests
    .filter((r) => r.url.startsWith(CLASS_URL))
    .map((r) => [r.url.split('?')[0], r.headers['if-none-match'] ?? '-']);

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
    groups: [new LongSessionHandlersGroup(placeholder), scopeProbe, classProbe],
  });
});

afterEach(async () => {
  await turns(20);
  await s.close();
  mock.restoreAll();
});

it("one user's renewed credential on the state_handle reads through the same scope", async () => {
  const userA = basicHeaders(s.standIn.url);
  const renewed = { ...userA, 'x-sap-password': 'renewed-password' };
  const opened = await s.call('SessionOpen', {}, userA);
  const handle = (JSON.parse(opened.text) as { state_handle: string })
    .state_handle;
  for (const headers of [userA, renewed]) {
    const answer = await s.call(
      'ScopeProbe',
      { state_handle: handle },
      headers,
    );
    assert.equal(answer.isError, false, answer.text);
  }
  // One instance served both: one SAP session.
  const sessions = new Set(
    s.standIn.requests
      .filter((r) => r.url.startsWith('/sap/bc/adt/probe/'))
      .map((r) => r.session),
  );
  assert.equal(sessions.size, 1);
  const [a, b] = seen;
  assert.ok(a !== undefined && b !== undefined);
  a.keep('outline|ZCL|-', OUTLINE_ENTRY);
  assert.equal(b.outline('outline|ZCL|-'), OUTLINE_ENTRY.kept);
});

it('a one-request call (no kept instance) gets no buffer: the class is read whole, as without one', async () => {
  s.standIn.body(
    (r) => r.url.startsWith(CLASS_URL),
    'CLASS zcl_probe DEFINITION.\nENDCLASS.',
    { etag: 'e1' },
  );
  for (let call = 0; call < 2; call += 1) {
    const answer = await s.call('ClassProbe', {});
    assert.equal(answer.isError, false, answer.text);
    assert.equal(answer.text, 'read');
  }
  assert.equal((await s.call('ScopeProbe', {})).isError, false);
  assert.deepStrictEqual(seen, [undefined]);
  // No metadata request, no conditional request: source/main alone, twice.
  assert.deepStrictEqual(classRequests(), [
    [`${CLASS_URL}/source/main`, '-'],
    [`${CLASS_URL}/source/main`, '-'],
  ]);
});

it('a call on a kept instance (a long session) reads through the buffer', async () => {
  s.standIn.body(
    (r) => r.url.startsWith(CLASS_URL),
    'CLASS zcl_probe DEFINITION.\nENDCLASS.',
    { etag: 'e1' },
  );
  const opened = await s.call('SessionOpen', {});
  const handle = (JSON.parse(opened.text) as { state_handle: string })
    .state_handle;
  for (let call = 0; call < 2; call += 1) {
    const answer = await s.call('ClassProbe', { state_handle: handle });
    assert.equal(answer.isError, false, answer.text);
  }
  assert.equal(
    (await s.call('ScopeProbe', { state_handle: handle })).isError,
    false,
  );
  assert.ok(seen[0] !== undefined);
  // The metadata first, then the source; the next call's metadata is
  // conditional on the ETag kept.
  assert.deepStrictEqual(classRequests(), [
    [CLASS_URL, '-'],
    [`${CLASS_URL}/source/main`, '-'],
    [CLASS_URL, 'e1'],
    [`${CLASS_URL}/source/main`, '-'],
  ]);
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
