/**
 * Script runs as MCP tasks on Streamable HTTP (MCP Tasks spec §3, §7.2): a
 * task exists only inside a long session and is checked by that long
 * session alone — the task id, the run's handle, is a bearer value routed
 * by the pool to the instance that started it; no caller fingerprint, no
 * `x-sap-*` header asked of a poll. An unknown task and a task of a closed
 * session answer the same `-32602`. A `tasks/*` never takes the
 * instance's turn, and counts as a call for the idle bound.
 *
 * Runs in `npm test`: the real Streamable HTTP server on 127.0.0.1:0 over
 * real sockets, an owner of script runs whose children are fakes
 * (`runHarness.ts`), beside the ADT stand-in; nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { CompactModifyHandlersGroup } from '@mcp-abap-adt/compact-modify';
import {
  CLIENT_CAPABILITIES_META,
  DISCARDED_TASK_WORDS,
} from '@mcp-abap-adt/lib/embeddable';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import {
  type FakeChild,
  fakeRunner,
  RecordingStore,
} from '../../../../src/__tests__/unit/scriptRuns/runHarness';
import { LONG_SESSION_LOCKED_WORDS } from '../../../../src/lib/auth/serverRefusal';
import { ScriptRunHandlersGroup } from '../../../../src/lib/handlers/groups/ScriptRunHandlersGroup';
import { ScriptRunOwner } from '../../../../src/lib/scriptRuns/owner';
import {
  errorOfPosted,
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
const MINUTE = 60_000;
const NOT_FOUND = {
  code: -32602,
  message: 'Failed to retrieve task: Task not found',
};

let s: HttpStand;
let runner: ReturnType<typeof fakeRunner>;
let store: RecordingStore;
let events: string[];
let nextId = 1;

interface PoolInternals {
  taskInstance(taskId: string): object | undefined;
}
const pool = () => (s.mcp as unknown as { pool: PoolInternals }).pool;

beforeEach(async () => {
  mock.method(console, 'error', () => {});
  events = [];
  store = new RecordingStore(events);
  runner = fakeRunner(events);
  s = await httpStand({
    stateIdleMinutes: 30,
    server: {
      scriptRunOwner: new ScriptRunOwner({ store, runner }),
    },
    groups: [
      new ScriptRunHandlersGroup(placeholder),
      new CompactModifyHandlersGroup(placeholder),
    ],
  });
});

afterEach(async () => {
  for (const child of runner.children) child.exit(0);
  await turns(20);
  await s.close();
  mock.restoreAll();
});

/** The x-sap-* headers of the stand's basic user. */
const sap = () => basicHeaders(s.standIn.url);

/** Another user's x-sap-* headers: a bearer task answers them alike. */
const otherSap = () => ({
  ...basicHeaders(s.standIn.url),
  'x-sap-login': 'OTHER_USER',
  'x-sap-password': 'other-password',
});

async function open(): Promise<string> {
  const opened = await s.call('SessionOpen', {});
  assert.equal(opened.isError, false, opened.text);
  return String(JSON.parse(opened.text).state_handle);
}

/** A modern `tools/call` of `name`, in the long session `handle` when given. */
function modernCall(
  name: string,
  args: Record<string, unknown>,
  options: { withTasks?: boolean; handle?: string } = {},
): Promise<Posted> {
  return post(
    s.url,
    {
      jsonrpc: '2.0',
      id: nextId++,
      method: 'tools/call',
      params: {
        name,
        arguments: args,
        _meta: modernMeta(options.withTasks === true),
      },
    },
    {
      ...sap(),
      ...modernHeaders('tools/call', name),
      ...(options.handle !== undefined && {
        'x-mcp-state-handle': options.handle,
      }),
    },
  );
}

/** A legacy `tools/call` of `name` naming the extension in `_meta` (no version claimed), in the long session `handle`. */
function legacyCall(
  name: string,
  args: Record<string, unknown>,
  handle: string,
): Promise<Posted> {
  return post(
    s.url,
    {
      jsonrpc: '2.0',
      id: nextId++,
      method: 'tools/call',
      params: {
        name,
        arguments: args,
        // The extension named, no version claimed: a legacy request.
        _meta: {
          [CLIENT_CAPABILITIES_META]:
            modernMeta(true)[CLIENT_CAPABILITIES_META],
        },
      },
    },
    { ...sap(), 'x-mcp-state-handle': handle },
  );
}

/** A modern `tasks/*` of `taskId`, with `headers` beside the binding's (default none). */
function taskRequest(
  method: string,
  taskId: string,
  headers: Record<string, string> = {},
): Promise<Posted> {
  return post(
    s.url,
    {
      jsonrpc: '2.0',
      id: nextId++,
      method,
      params: { taskId, _meta: modernMeta(true) },
    },
    { ...headers, ...modernHeaders(method, taskId) },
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

/** A run started as a task in the long session `handle`: its answer, id and child. */
async function startTask(handle: string) {
  const index = runner.children.length;
  const pending = modernCall(
    'RunScript',
    { script: 'return 1' },
    { withTasks: true, handle },
  );
  const child = await ready(index);
  const posted = await pending;
  assert.equal(posted.status, 200, posted.text);
  const answer = resultOfPosted(posted);
  assert.equal(answer.resultType, 'task', posted.text);
  const taskId = answer.taskId;
  assert.ok(typeof taskId === 'string');
  return { answer, taskId, child };
}

/** The status of a `tasks/get` answer. */
async function statusOf(posted: Posted): Promise<unknown> {
  assert.equal(posted.status, 200, posted.text);
  return resultOfPosted(posted).status;
}

/** Polls `tasks/get` of `taskId` until it answers `status` (a bounded number of polls). */
async function untilStatus(taskId: string, status: string): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    if ((await statusOf(await taskRequest('tasks/get', taskId))) === status) {
      return;
    }
    await turns(5);
  }
  assert.fail(`task never ${status}`);
}

/** `pending`'s value once it settled, failing after the harness's real-time bound (`until`). */
async function answeredInTime<T>(pending: Promise<T>): Promise<T> {
  let outcome: { value: T } | { error: unknown } | undefined;
  pending.then(
    (value) => {
      outcome = { value };
    },
    (error: unknown) => {
      outcome = { error };
    },
  );
  await until(() => outcome !== undefined);
  if (outcome === undefined) throw new Error('never answered');
  if ('error' in outcome) throw outcome.error;
  return outcome.value;
}

/** The JSON document of a tool result's one text. */
function documentOf(result: Record<string, unknown>): Record<string, unknown> {
  const content = result.content;
  assert.ok(Array.isArray(content), JSON.stringify(result));
  return JSON.parse(String(content[0]?.text));
}

describe('a run as a task, inside a long session', () => {
  it('RunScript with the extension → a task; tasks/get with the same headers, no state handle: working, then completed', async () => {
    const handle = await open();
    const { answer, taskId, child } = await startTask(handle);
    assert.equal(answer.status, 'working');
    assert.equal(answer.ttlMs, null);
    assert.equal(answer.pollIntervalMs, 10000);
    assert.ok(pool().taskInstance(taskId) !== undefined, 'the task is routed');

    assert.equal(
      await statusOf(await taskRequest('tasks/get', taskId, sap())),
      'working',
    );
    child.done(7);
    await untilStatus(taskId, 'completed');
    const completed = resultOfPosted(
      await taskRequest('tasks/get', taskId, sap()),
    );
    assert.equal(completed.status, 'completed');
    const result = Object(completed.result);
    assert.equal(result.resultType, 'complete');
    const document = documentOf(result);
    assert.equal(document.handle, taskId);
    assert.equal(document.state, 'finished');
  });

  it('outside a long session: long_session_required as today, no task', async () => {
    // The server's refusal line goes to stderr: asserted here, never printed.
    const written: string[] = [];
    mock.method(process.stderr, 'write', (chunk: unknown) => {
      written.push(String(chunk));
      return true;
    });
    const posted = await modernCall(
      'RunScript',
      { script: 'return 1' },
      { withTasks: true },
    );
    assert.deepEqual(written, ['[MCP] long_session_required\n']);
    assert.equal(posted.status, 200, posted.text);
    const result = resultOfPosted(posted);
    assert.equal(result.resultType, 'complete');
    assert.equal(result.isError, true);
    assert.ok(posted.text.includes('long_session_required'), posted.text);
    assert.ok(!('taskId' in result));
    assert.equal(runner.children.length, 0);
  });

  it('an unknown task id and the task of a closed session answer the same -32602', async () => {
    const handle = await open();
    const { taskId } = await startTask(handle);
    const closed = await s.call('SessionClose', { state_handle: handle });
    assert.equal(closed.isError, false, closed.text);
    await turns(40);
    const ofClosed = await taskRequest('tasks/get', taskId, sap());
    const unknown = await taskRequest('tasks/get', 'T-never-minted', sap());
    assert.equal(ofClosed.status, 200);
    assert.equal(unknown.status, 200);
    assert.deepEqual(errorOfPosted(ofClosed), NOT_FOUND);
    assert.equal(
      JSON.stringify(errorOfPosted(ofClosed)),
      JSON.stringify(errorOfPosted(unknown)),
    );
    assert.ok(pool().taskInstance(taskId) === undefined, 'the route is gone');
  });

  it('the task id is a bearer handle: another user and no headers at all read the task alike', async () => {
    const handle = await open();
    const { taskId, child } = await startTask(handle);
    assert.equal(
      await statusOf(await taskRequest('tasks/get', taskId, otherSap())),
      'working',
    );
    assert.equal(
      await statusOf(await taskRequest('tasks/get', taskId)),
      'working',
    );
    child.done(3);
    await untilStatus(taskId, 'completed');
    assert.equal(
      await statusOf(await taskRequest('tasks/get', taskId, otherSap())),
      'completed',
    );
    assert.equal(
      await statusOf(await taskRequest('tasks/get', taskId)),
      'completed',
    );
  });

  it('a modern then a legacy RunScript with the extension on one long session: the legacy call blocks, no marker', async () => {
    const handle = await open();
    const { child: first, taskId } = await startTask(handle);
    first.done(1);
    await untilStatus(taskId, 'completed');
    const index = runner.children.length;
    const pending = legacyCall('RunScript', { script: 'return 2' }, handle);
    const child = await ready(index);
    await turns(40);
    child.done(2);
    const posted = await pending;
    assert.equal(posted.status, 200, posted.text);
    assert.ok(!posted.text.includes('mcp-abap-adt/script-task'), posted.text);
    const result = resultOfPosted(posted);
    assert.ok(!('resultType' in result), posted.text);
    assert.ok(!('taskId' in result));
    assert.equal(documentOf(result).state, 'finished');
  });

  it('two modern tool calls in one long session both answer', async () => {
    const handle = await open();
    for (let i = 0; i < 2; i += 1) {
      const posted = await modernCall('GetScriptRun', {}, { handle });
      assert.equal(posted.status, 200, posted.text);
      const result = resultOfPosted(posted);
      assert.equal(result.resultType, 'complete');
      assert.notEqual(result.isError, true, posted.text);
    }
  });

  it('StopScript discarding the ended run: tasks/get cancelled with the discard named, the route kept; gone with its session', async () => {
    const handle = await open();
    const { taskId, child } = await startTask(handle);
    child.done(4);
    await untilStatus(taskId, 'completed');
    const stopped = await s.call('StopScript', {
      handle: taskId,
      state_handle: handle,
    });
    assert.equal(stopped.isError, false, stopped.text);
    assert.deepEqual(JSON.parse(stopped.text), {
      handle: taskId,
      state: 'discarded',
    });
    assert.ok(pool().taskInstance(taskId) !== undefined, 'the route is kept');
    const posted = await taskRequest('tasks/get', taskId);
    assert.equal(posted.status, 200, posted.text);
    const got = resultOfPosted(posted);
    assert.equal(got.status, 'cancelled');
    assert.equal(got.statusMessage, DISCARDED_TASK_WORDS);
    assert.equal('result' in got, false);
    // The session's end takes the trace: not found, as an unknown task.
    const closed = await s.call('SessionClose', { state_handle: handle });
    assert.equal(closed.isError, false, closed.text);
    await turns(40);
    assert.deepEqual(
      errorOfPosted(await taskRequest('tasks/get', taskId, sap())),
      NOT_FOUND,
    );
  });

  it('a lock a running script holds refuses SessionClose: the object and the run named, nothing stopped; once the run is stopped (its cleanup unlocks) the close goes through', async () => {
    const handle = await open();
    const { taskId, child } = await startTask(handle);
    child.call(1, 'HandlerLock', {
      object_type: 'CLASS',
      object_name: 'ZCL_LOCKED',
    });
    await until(() =>
      child.sent.some((sent) => sent.type === 'answer' && sent.id === 1),
    );
    const refused = await s.call('SessionClose', { state_handle: handle });
    assert.equal(refused.isError, true, refused.text);
    const answer = JSON.parse(refused.text);
    assert.equal(answer.error, 'long_session_locked');
    assert.equal(answer.message, LONG_SESSION_LOCKED_WORDS);
    assert.deepEqual(answer.locks, [
      { object_type: 'CLASS', object_name: 'ZCL_LOCKED', run: taskId },
    ]);
    await turns(20);
    assert.equal(child.kills.length, 0);
    assert.equal(s.standIn.logoffs(), 0);

    const stopped = await s.call('StopScript', {
      handle: taskId,
      state_handle: handle,
    });
    assert.equal(stopped.isError, false, stopped.text);
    await until(() =>
      s.standIn.requests.some((r) => r.url.includes('_action=UNLOCK')),
    );
    await turns(40);
    const closed = await s.call('SessionClose', { state_handle: handle });
    assert.equal(closed.isError, false, closed.text);
  });

  it('a script lock call still in flight refuses SessionClose: listed as the run, in_flight; once it answered, the run holds the lock', async () => {
    const handle = await open();
    const { taskId, child } = await startTask(handle);
    const lock = s.standIn.hold((r) => r.url.includes('_action=LOCK'));
    child.call(1, 'HandlerLock', {
      object_type: 'CLASS',
      object_name: 'ZCL_LOCKED',
    });
    await lock.arrived;
    const refused = await s.call('SessionClose', { state_handle: handle });
    assert.equal(refused.isError, true, refused.text);
    assert.deepEqual(JSON.parse(refused.text).locks, [
      { run: taskId, in_flight: true },
    ]);
    lock.release();
    await until(() =>
      child.sent.some((sent) => sent.type === 'answer' && sent.id === 1),
    );
    const held = await s.call('SessionClose', { state_handle: handle });
    assert.deepEqual(JSON.parse(held.text).locks, [
      { object_type: 'CLASS', object_name: 'ZCL_LOCKED', run: taskId },
    ]);
  });

  it("a nested sub-run's lock refuses SessionClose too, named by the sub-run", async () => {
    const handle = await open();
    const { taskId, child } = await startTask(handle);
    const index = runner.children.length;
    // A script's own RunScript waits for its sub-run (the only form a script may start).
    child.call(1, 'RunScript', { script: 'return 2' });
    const sub = await ready(index);
    sub.call(1, 'HandlerLock', {
      object_type: 'CLASS',
      object_name: 'ZCL_NESTED',
    });
    await until(() =>
      sub.sent.some((sent) => sent.type === 'answer' && sent.id === 1),
    );
    const refused = await s.call('SessionClose', { state_handle: handle });
    assert.equal(refused.isError, true, refused.text);
    const locks = JSON.parse(refused.text).locks as Array<
      Record<string, unknown>
    >;
    assert.equal(locks.length, 1, refused.text);
    assert.equal(locks[0]?.object_name, 'ZCL_NESTED');
    assert.notEqual(locks[0]?.run, taskId);
    assert.equal(typeof locks[0]?.run, 'string');
  });

  it('SessionClose with no lock held while a task runs: the run stopped (its process killed, its records ended with the session), every SAP session logged off, then -32602, the route gone', async () => {
    const handle = await open();
    const { taskId, child } = await startTask(handle);
    const closed = await s.call('SessionClose', { state_handle: handle });
    assert.equal(closed.isError, false, closed.text);
    // The run is stopped (stopped_by 'session_closed'): its child killed;
    // the session's records end with it, its unread answer never kept.
    await until(() => child.kills.length > 0);
    await until(() => events.includes('end session'));
    assert.deepEqual(store.finished, []);
    await until(() => s.standIn.logoffs() > 0);
    await turns(40);
    const sessions = [
      ...new Set(
        s.standIn.requests
          .filter((r) => !r.url.includes('logoff'))
          .map((r) => r.session),
      ),
    ];
    assert.deepStrictEqual(s.standIn.loggedOff().sort(), sessions.sort());
    assert.ok(pool().taskInstance(taskId) === undefined, 'the route is gone');
    assert.deepEqual(
      errorOfPosted(await taskRequest('tasks/get', taskId)),
      NOT_FOUND,
    );
  });

  it("tasks/cancel stops the run (stopped_by 'stop'); tasks/update acks", async () => {
    const handle = await open();
    const { taskId } = await startTask(handle);
    const updated = await taskRequest('tasks/update', taskId);
    assert.deepEqual(resultOfPosted(updated), { resultType: 'complete' });
    const cancelled = await taskRequest('tasks/cancel', taskId);
    assert.deepEqual(resultOfPosted(cancelled), { resultType: 'complete' });
    await until(() =>
      store.finished.some((answer) => answer.state === 'stopped'),
    );
    assert.equal(
      await statusOf(await taskRequest('tasks/get', taskId)),
      'cancelled',
    );
    const run = await s.call('GetScriptRun', {
      handle: taskId,
      state_handle: handle,
    });
    assert.equal(JSON.parse(run.text).stopped_by, 'stop');
  });

  it("a tasks/get is answered while a blocking call of the same long session is in flight: it takes no instance's turn", async () => {
    const handle = await open();
    const { taskId } = await startTask(handle);
    const index = runner.children.length;
    const blocking = modernCall(
      'RunScript',
      { script: 'return 9' },
      { handle },
    );
    const child = await ready(index);
    // Bounded: a tasks/get queued behind the blocking call would wait for
    // it, and it ends only after this answer.
    assert.equal(
      await statusOf(await answeredInTime(taskRequest('tasks/get', taskId))),
      'working',
    );
    child.done(9);
    const posted = await blocking;
    assert.equal(posted.status, 200, posted.text);
    assert.equal(documentOf(resultOfPosted(posted)).state, 'finished');
  });
});

describe('the idle bound', () => {
  /**
   * The test's clock for the idle bound, as `longSessionIdle.test.ts`'s: a
   * `setTimeout` of a minute or more is the bound's and is held here, run
   * by `advance`; every other timer is the real one.
   */
  interface Held {
    fn: () => void;
    due: number;
    handle: object;
  }
  let held: Held[] = [];
  let now = 0;
  const realSetTimeout = global.setTimeout;
  const realClearTimeout = global.clearTimeout;
  function advance(ms: number): void {
    now += ms;
    for (const h of [...held].sort((x, y) => x.due - y.due)) {
      if (h.due <= now) {
        held = held.filter((x) => x !== h);
        h.fn();
      }
    }
  }
  beforeEach(() => {
    held = [];
    now = 0;
    global.setTimeout = ((fn: () => void, ms?: number, ...rest: unknown[]) => {
      if (typeof ms === 'number' && ms >= MINUTE) {
        const handle = { unref() {}, ref() {} };
        held.push({ fn, due: now + ms, handle });
        return handle;
      }
      return (realSetTimeout as (...a: unknown[]) => unknown)(fn, ms, ...rest);
    }) as unknown as typeof setTimeout;
    global.clearTimeout = ((handle: object) => {
      const before = held.length;
      held = held.filter((h) => h.handle !== handle);
      if (held.length === before) realClearTimeout(handle as never);
    }) as unknown as typeof clearTimeout;
  });
  afterEach(() => {
    global.setTimeout = realSetTimeout;
    global.clearTimeout = realClearTimeout;
  });

  /** A completed task in a long session of its own. */
  async function completedTask(): Promise<string> {
    const handle = await open();
    const { taskId, child } = await startTask(handle);
    child.done(1);
    await untilStatus(taskId, 'completed');
    assert.equal(
      await statusOf(await taskRequest('tasks/get', taskId)),
      'completed',
    );
    return taskId;
  }

  it('polls every 10 minutes keep the long session alive past 30 minutes without a tool call', async () => {
    const taskId = await completedTask();
    for (let i = 0; i < 5; i += 1) {
      advance(10 * MINUTE);
      await turns(40);
      assert.equal(
        await statusOf(await taskRequest('tasks/get', taskId)),
        'completed',
      );
    }
  });

  it('without them the session ends at the bound, and the task with it', async () => {
    const taskId = await completedTask();
    advance(30 * MINUTE);
    await turns(40);
    await until(() => pool().taskInstance(taskId) === undefined);
    assert.deepEqual(
      errorOfPosted(await taskRequest('tasks/get', taskId)),
      NOT_FOUND,
    );
  });
});
