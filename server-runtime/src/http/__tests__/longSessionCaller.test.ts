/**
 * Possession of a long session's handle is not authorization (owner,
 * 2026-12-23): every POST that names a long session by its handle is
 * checked with the pair (handle, who is calling) — the target system
 * (`x-sap-url`, `x-sap-client`) and the SAP user (`x-sap-login`) of the
 * request against those of the `SessionOpen` that opened it. A foreign pair
 * is answered exactly as an unknown handle is, and touches nothing: no run
 * is started, no SAP request is sent, a cancel stops nothing.
 *
 * Both eras: the legacy JSON-RPC POST and the 2026-07-28 binding.
 *
 * Runs in `npm test`: the real Streamable HTTP server on 127.0.0.1:0 over
 * real sockets, an owner of script runs whose children are fakes
 * (`runHarness.ts`), beside the ADT stand-in; nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import {
  type FakeChild,
  fakeRunner,
  RecordingStore,
} from '../../../../src/__tests__/unit/scriptRuns/runHarness';
import { ScriptRunHandlersGroup } from '../../../../src/lib/handlers/groups/ScriptRunHandlersGroup';
import { ScriptRunOwner } from '../../../../src/lib/scriptRuns/owner';
import {
  modernHeaders,
  modernMeta,
  type Posted,
  post,
  resultOfPosted,
} from './modernClient';
import {
  basicHeaders,
  type HttpStand,
  httpStand,
  turns,
  until,
} from './shutdown/harness';

const placeholder = { connection: undefined } as unknown as HandlerContext;

type Era = 'modern' | 'legacy';

let s: HttpStand;
let runner: ReturnType<typeof fakeRunner>;

beforeEach(async () => {
  mock.method(console, 'error', () => {});
  const events: string[] = [];
  runner = fakeRunner(events);
  s = await httpStand({
    stateIdleMinutes: 30,
    server: {
      scriptRunOwner: new ScriptRunOwner({
        store: new RecordingStore(events),
        runner,
      }),
    },
    groups: [new ScriptRunHandlersGroup(placeholder)],
  });
});

afterEach(async () => {
  for (const child of runner.children) child.exit(0);
  await turns(20);
  await s.close();
  mock.restoreAll();
});

/** The session's own caller: the stand's basic user on the stand-in. */
const owner = () => basicHeaders(s.standIn.url);

/** The same system, another SAP user (its own password). */
const otherUser = () => ({
  ...owner(),
  'x-sap-login': 'OTHER_USER',
  'x-sap-password': 'other-password',
});

/** The same user on another client of the system: another target. */
const otherSystem = () => ({ ...owner(), 'x-sap-client': '200' });

async function open(): Promise<string> {
  const opened = await s.call('SessionOpen', {});
  assert.equal(opened.isError, false, opened.text);
  return String(JSON.parse(opened.text).state_handle);
}

/** One POST of `body` in `era`, with `sap` as its x-sap-* headers and `handle` as its header. */
function postAs(
  era: Era,
  body: { id?: number; method: string; params: Record<string, unknown> },
  sap: Record<string, string>,
  handle: string | undefined,
  name?: string,
): Promise<Posted> {
  return post(
    s.url,
    {
      jsonrpc: '2.0',
      ...body,
      params:
        era === 'modern'
          ? { ...body.params, _meta: modernMeta(true) }
          : body.params,
    },
    {
      ...sap,
      ...(era === 'modern' && modernHeaders(body.method, name)),
      ...(handle !== undefined && { 'x-mcp-state-handle': handle }),
    },
  );
}

/** A `RunScript` of `return <n>` in `handle` as `sap`, with request id `id`. */
function runAs(
  era: Era,
  id: number,
  sap: Record<string, string>,
  handle: string,
  n = 1,
): Promise<Posted> {
  return postAs(
    era,
    {
      id,
      method: 'tools/call',
      params: {
        name: 'RunScript',
        arguments: { script: `return ${n}`, state_handle: handle },
      },
    },
    sap,
    handle,
    'RunScript',
  );
}

/** The child at `index`, readied, its program sent. */
async function ready(index: number): Promise<FakeChild> {
  await until(() => runner.children.length > index);
  const child = runner.children[index];
  assert.ok(child !== undefined);
  child.ready();
  await until(() => child.sent.some((message) => message.type === 'start'));
  return child;
}

/** The text of a tool answer's one content item. */
function textOf(posted: Posted): string {
  const content = resultOfPosted(posted).content;
  assert.ok(Array.isArray(content), posted.text);
  return String(content[0]?.text);
}

for (const era of ['modern', 'legacy'] as const) {
  describe(`a long session's handle and its caller (${era})`, () => {
    for (const [what, sap] of [
      ['another SAP user', otherUser],
      ['another target system', otherSystem],
    ] as const) {
      it(`the session's handle with ${what}: not available, as an unknown handle; no run, no SAP request`, async () => {
        const handle = await open();
        const sent = s.standIn.requests.length;
        const foreign = await runAs(era, 41, sap(), handle);
        const unknown = await runAs(era, 41, sap(), `${handle}x`);
        // Byte for byte the unknown handle's answer.
        assert.equal(foreign.status, unknown.status);
        assert.equal(foreign.text, unknown.text);
        assert.ok(
          textOf(foreign).includes('state is not available'),
          foreign.text,
        );
        await turns(40);
        assert.equal(runner.children.length, 0);
        assert.equal(s.standIn.requests.length, sent);
      });
    }

    it("a destination instead of credentials, with the session's handle: refused 400 before any routing, nothing run", async () => {
      // Streamable HTTP has no destination mode (destinations are stdio's):
      // no session is ever a destination's, so none has a caller of none.
      const handle = await open();
      const sent = s.standIn.requests.length;
      const posted = await runAs(
        era,
        44,
        { ...owner(), 'x-mcp-destination': 'SOME_DESTINATION' },
        handle,
      );
      assert.equal(posted.status, 400, posted.text);
      await turns(40);
      assert.equal(runner.children.length, 0);
      assert.equal(s.standIn.requests.length, sent);
    });

    it("the session's own pair is served: the run answers in its call", async () => {
      const handle = await open();
      const answer = runAs(era, 42, owner(), handle, 5);
      const child = await ready(0);
      child.done(5);
      const posted = await answer;
      assert.equal(posted.status, 200, posted.text);
      const document = JSON.parse(textOf(posted));
      assert.equal(document.state, 'finished', posted.text);
      assert.equal(document.result, 5);
    });

    it("a cancel with the session's handle and another user stops nothing: the same 202, the run finishes", async () => {
      const handle = await open();
      const answer = runAs(era, 43, owner(), handle, 7);
      const child = await ready(0);
      const cancelled = await postAs(
        era,
        {
          method: 'notifications/cancelled',
          params: { requestId: 43, reason: 'not mine' },
        },
        otherUser(),
        handle,
      );
      assert.equal(cancelled.status, 202, cancelled.text);
      await turns(40);
      assert.deepEqual(child.kills, []);
      child.done(7);
      const posted = await answer;
      const document = JSON.parse(textOf(posted));
      assert.equal(document.state, 'finished', posted.text);
      assert.equal(document.result, 7);
    });
  });
}
