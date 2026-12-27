import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
/**
 * Streamable HTTP's admission by the long session (spec §1.2), before
 * anything is sent: every row of the table, with the handle as the
 * `state_handle` argument and as the `x-mcp-state-handle` header.
 *
 * - no handle, `SessionOpen` / `HandlerSession` open: opens, answers the
 *   handle;
 * - no handle, a call that creates no state: runs as today;
 * - no handle, a call that creates state (a compact lock, a debugger-start
 *   shape, a batch begin, `background: true`): `long_session_required`,
 *   nothing sent, no instance kept;
 * - a handle naming no open long session — unknown, closed, or an instance
 *   whose long session ended while it still holds state (kept for a
 *   disposal's retry): the unavailable answer, nothing sent, never run as a
 *   call without a handle;
 * - a handle of an open long session: runs inside it.
 *
 * A compact tool whose actions differ (`HandlerLock`: lock creates state,
 * unlock does not), and long reads: in the call by default, with or
 * without a session; `background: true` refused without one, in the
 * background inside one.
 *
 * Runs in `npm test` over real sockets against the ADT stand-in; no system.
 */
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import { CompactModifyHandlersGroup } from '@mcp-abap-adt/compact-modify';
import type {
  HandlerContext,
  HandlerEntry,
  IHandlerGroup,
} from '@mcp-abap-adt/lib/handlers';
import { STATE_UNAVAILABLE_WORDS } from '@mcp-abap-adt/lib/state';
import * as z from 'zod';
import { LONG_SESSION_REQUIRED_WORDS } from '../../../../src/lib/auth/serverRefusal';
import { CompactBatchHandlersGroup } from '../../../../src/lib/compact/batch/group';
import { CompactDebugHandlersGroup } from '../../../../src/lib/compact/debug/group';
import { CompactSessionHandlersGroup } from '../../../../src/lib/compact/session/group';
import { SESSION_ACTIONS_ON } from '../../../../src/lib/compact/session/handleHandlerSession';
import { LongSessionHandlersGroup } from '../../../../src/lib/handlers/groups/LongSessionHandlersGroup';
import {
  basicHeaders,
  type HttpStand,
  httpStand,
  turns,
} from './shutdown/harness';

const placeholder = { connection: undefined } as unknown as HandlerContext;

/**
 * `GetSqlQuery`, a listed long read's shape: one `GET` of its id on the
 * connection it is given; answers `in-call <id>`. In the background the call
 * answers the run's handle instead.
 */
const longReadGroup: IHandlerGroup = {
  getName: () => 'long-read',
  registerHandlers: () => {},
  getHandlers: (): HandlerEntry[] => [
    {
      toolDefinition: {
        name: 'GetSqlQuery',
        description: 'a long read',
        inputSchema: z.object({
          id: z.string(),
          background: z.boolean().optional(),
        }),
      } as never,
      call: (async (
        context: {
          connection: { makeAdtRequest(o: object): Promise<unknown> };
        },
        args: { id: string },
      ) => {
        await context.connection.makeAdtRequest({
          url: `/sap/bc/adt/longread/${args.id}`,
          method: 'GET',
          timeout: 10_000,
        });
        return { content: [{ type: 'text', text: `in-call ${args.id}` }] };
      }) as never,
    },
  ],
} as unknown as IHandlerGroup;

let s: HttpStand;

interface PoolView {
  size(): number;
  index: Map<string, { instance: unknown }>;
}
const pool = () => (s.mcp as unknown as { pool: PoolView }).pool;
const sent = () => s.standIn.requests.filter((r) => !r.url.includes('logoff'));

const LOCK = { object_type: 'CLASS', object_name: 'ZCL_LOCKED' };

beforeEach(async () => {
  mock.method(console, 'error', () => {});
  s = await httpStand({
    server: {
      backgroundRuns: new InMemoryBackgroundRuns(),
      batch: { keepRawParts: false },
    },
    groups: [
      new CompactModifyHandlersGroup(placeholder),
      new LongSessionHandlersGroup(placeholder),
      new CompactSessionHandlersGroup(placeholder, SESSION_ACTIONS_ON.http),
      new CompactBatchHandlersGroup(placeholder),
      new CompactDebugHandlersGroup(placeholder),
      longReadGroup,
    ],
  });
});

afterEach(async () => {
  await turns(20);
  await s.close();
  mock.restoreAll();
});

const handleOf = (text: string): string =>
  (JSON.parse(text) as { state_handle: string }).state_handle;

async function open(): Promise<string> {
  const opened = await s.call('SessionOpen', {});
  assert.equal(opened.isError, false, opened.text);
  return handleOf(opened.text);
}

/** A call carrying `handle` in one of its two forms: the argument, the header. */
const callWith = (
  form: 'argument' | 'header',
  tool: string,
  handle: string,
  args: Record<string, unknown>,
) =>
  form === 'argument'
    ? s.call(tool, { ...args, state_handle: handle })
    : s.call(tool, args, {
        ...basicHeaders(s.standIn.url),
        'x-mcp-state-handle': handle,
      });

function assertRequired(answer: { isError: boolean; text: string }): void {
  assert.equal(answer.isError, true);
  assert.ok(
    answer.text.includes(LONG_SESSION_REQUIRED_WORDS),
    `not refused long_session_required: ${answer.text}`,
  );
}

function assertUnavailable(answer: { isError: boolean; text: string }): void {
  assert.equal(answer.isError, true);
  assert.equal(answer.text, STATE_UNAVAILABLE_WORDS);
}

describe('no handle', () => {
  it('SessionOpen and HandlerSession open open a long session and answer its handle, sending nothing', async () => {
    const handle = await open();
    assert.match(handle, /^[0-9A-F]{32}$/);
    const compact = await s.call('HandlerSession', { action: 'open' });
    assert.equal(compact.isError, false);
    assert.notEqual(handleOf(compact.text), handle);
    assert.deepStrictEqual(sent(), []);
    await turns(10);
    assert.equal(pool().size(), 2);
  });

  it('a call that creates no state runs as today, and keeps no instance', async () => {
    const probed = await s.call('ProbeAdt', { id: 'plain' });
    assert.equal(probed.isError, false);
    assert.equal(probed.text, 'plain');
    await turns(10);
    assert.equal(pool().size(), 0);
  });

  it('a lock is refused long_session_required: nothing sent, no instance kept', async () => {
    assertRequired(await s.call('HandlerWrite', { action: 'lock', ...LOCK }));
    assert.deepStrictEqual(sent(), []);
    await turns(10);
    assert.equal(pool().size(), 0);
  });

  it('a debugger start (held state of its own) is refused, nothing sent', async () => {
    assertRequired(await s.call('HoldState', { id: 'd1' }));
    assert.deepStrictEqual(sent(), []);
  });

  it('a batch begin is refused; the batch answers are not state', async () => {
    assertRequired(await s.call('HandlerBatch', { action: 'begin' }));
    const answers = await s.call('HandlerBatch', { action: 'answers' });
    assert.ok(!answers.text.includes(LONG_SESSION_REQUIRED_WORDS));
  });

  it("a compact tool's unlock is not refused for the session: it meets its own check (the lock is not held)", async () => {
    const unlocked = await s.call('HandlerWrite', {
      action: 'unlock',
      ...LOCK,
      lock_handle: 'L1',
    });
    assert.equal(unlocked.isError, true);
    assert.ok(!unlocked.text.includes(LONG_SESSION_REQUIRED_WORDS));
    assert.deepStrictEqual(sent(), []);
  });

  it('a long read runs in the call: its answer, no run handle', async () => {
    const read = await s.call('GetSqlQuery', { id: 'r1' });
    assert.equal(read.isError, false, read.text);
    assert.equal(read.text, 'in-call r1');
  });

  it('a long read with background true is refused long_session_required, never converted: nothing sent', async () => {
    assertRequired(await s.call('GetSqlQuery', { id: 'r2', background: true }));
    assert.deepStrictEqual(sent(), []);
  });

  it('background false runs in the call', async () => {
    const read = await s.call('GetSqlQuery', { id: 'r3', background: false });
    assert.equal(read.text, 'in-call r3');
  });
});

describe('an empty state_handle is no handle', () => {
  it('a call that creates no state runs as one without a handle; one that creates state is refused long_session_required', async () => {
    const probed = await s.call('ProbeAdt', { id: 'e1', state_handle: '' });
    assert.equal(probed.isError, false, probed.text);
    assert.equal(probed.text, 'e1');
    assertRequired(
      await s.call('HandlerWrite', {
        action: 'lock',
        ...LOCK,
        state_handle: '',
      }),
    );
    await turns(10);
    assert.equal(pool().size(), 0);
  });
});

/** The compact debugger's opening operation: a listener check (abap). */
const CHECK_LISTENER = { kind: 'abap', action: 'check_listener' };
const debuggerRequests = () =>
  sent().filter((r) => r.url.includes('/debugger'));
const DEBUG_STATE_HELD = 'this server holds a debug state';

describe('the compact debugger opens its debug state', () => {
  it('without a handle: refused long_session_required, nothing sent', async () => {
    assertRequired(await s.call('HandlerDebug', CHECK_LISTENER));
    assert.deepStrictEqual(sent(), []);
  });
});

for (const form of ['argument', 'header'] as const) {
  describe(`a handle (${form})`, () => {
    it('an unknown handle: unavailable, nothing sent, nothing run', async () => {
      assertUnavailable(
        await callWith(form, 'ProbeAdt', 'F'.repeat(32), { id: 'x' }),
      );
      assertUnavailable(
        await callWith(form, 'HandlerWrite', 'F'.repeat(32), {
          action: 'lock',
          ...LOCK,
        }),
      );
      assertUnavailable(
        await callWith(form, 'SessionOpen', 'F'.repeat(32), {}),
      );
      assert.deepStrictEqual(sent(), []);
    });

    it('a closed long session: unavailable, nothing sent', async () => {
      const handle = await open();
      const closed = await callWith(form, 'SessionClose', handle, {});
      assert.equal(closed.isError, false);
      await turns(10);
      assertUnavailable(await callWith(form, 'ProbeAdt', handle, { id: 'y' }));
      assertUnavailable(
        await callWith(form, 'HandlerWrite', handle, {
          action: 'lock',
          ...LOCK,
        }),
      );
      assert.deepStrictEqual(sent(), []);
    });

    it('an instance whose long session ended while it still holds a lock (kept for a retry): unavailable, never run without a handle', async () => {
      const handle = await open();
      const locked = await callWith(form, 'HandlerWrite', handle, {
        action: 'lock',
        ...LOCK,
      });
      assert.equal(locked.isError, false, locked.text);
      const instance = pool().index.get(handle)?.instance as {
        longSession: { dispose(): Promise<void> };
        sessionKey: unknown;
      };
      assert.ok(instance !== undefined);
      // The long session ends (as the idle bound ends it); the lock stays.
      await instance.longSession.dispose();
      assert.equal(instance.sessionKey, undefined);
      assert.ok(pool().index.has(handle), 'still filed: it holds the lock');
      const before = sent().length;
      assertUnavailable(await callWith(form, 'ProbeAdt', handle, { id: 'z' }));
      assertUnavailable(
        await callWith(form, 'HandlerWrite', handle, {
          ...LOCK,
          action: 'unlock',
          lock_handle: 'L',
        }),
      );
      assertUnavailable(await callWith(form, 'SessionOpen', handle, {}));
      assert.equal(sent().length, before);
    });

    it('a handle of an open long session: a lock and the calls under it run inside it, on one SAP session', async () => {
      const handle = await open();
      const locked = await callWith(form, 'HandlerWrite', handle, {
        action: 'lock',
        ...LOCK,
      });
      assert.equal(locked.isError, false, locked.text);
      const { lock_handle } = JSON.parse(locked.text) as {
        lock_handle: string;
      };
      const probed = await callWith(form, 'ProbeAdt', handle, { id: 'in' });
      assert.equal(probed.isError, false);
      const unlocked = await callWith(form, 'HandlerWrite', handle, {
        ...LOCK,
        action: 'unlock',
        lock_handle,
      });
      assert.equal(unlocked.isError, false, unlocked.text);
      assert.equal(new Set(sent().map((r) => r.session)).size, 1);
      await turns(10);
      assert.equal(pool().size(), 1, 'the session outlives its lock');
    });

    it("inside a long session the compact debugger's opening operation reaches the debugger: not refused, its request sent", async () => {
      const handle = await open();
      const checked = await callWith(
        form,
        'HandlerDebug',
        handle,
        CHECK_LISTENER,
      );
      assert.ok(
        !checked.text.includes(DEBUG_STATE_HELD),
        `refused by the instance's state: ${checked.text}`,
      );
      assert.ok(!checked.text.includes(LONG_SESSION_REQUIRED_WORDS));
      assert.ok(
        debuggerRequests().length > 0,
        `no debugger request: ${checked.text}`,
      );
    });

    it('inside a long session a long read answers in the call without background and with background false; background true answers a run_handle', async () => {
      const handle = await open();
      const omitted = await callWith(form, 'GetSqlQuery', handle, { id: 'b1' });
      assert.equal(omitted.isError, false, omitted.text);
      assert.equal(omitted.text, 'in-call b1');
      const inCall = await callWith(form, 'GetSqlQuery', handle, {
        id: 'b2',
        background: false,
      });
      assert.equal(inCall.text, 'in-call b2');
      const started = await callWith(form, 'GetSqlQuery', handle, {
        id: 'b3',
        background: true,
      });
      assert.equal(started.isError, false, started.text);
      assert.ok(started.text.includes('run_handle'), started.text);
      assert.notEqual(started.text, 'in-call b3');
    });
  });
}
