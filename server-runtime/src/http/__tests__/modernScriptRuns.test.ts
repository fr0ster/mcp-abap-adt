/**
 * Script runs on Streamable HTTP in the 2026-07-28 era: a `RunScript`
 * answers in its call, also from a client whose request lists the tasks
 * extension — there are no tasks (`tasks/*` is a method the server does
 * not know, `-32601`). A run started with `wait: false` runs on in its long
 * session, and its locks refuse the session's close until it is stopped.
 *
 * Runs in `npm test`: the real Streamable HTTP server on 127.0.0.1:0 over
 * real sockets, an owner of script runs whose children are fakes
 * (`runHarness.ts`), beside the ADT stand-in; nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { CompactModifyHandlersGroup } from '@mcp-abap-adt/compact-modify';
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

let s: HttpStand;
let runner: ReturnType<typeof fakeRunner>;
let store: RecordingStore;
let events: string[];
let nextId = 1;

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

async function open(): Promise<string> {
  const opened = await s.call('SessionOpen', {});
  assert.equal(opened.isError, false, opened.text);
  return String(JSON.parse(opened.text).state_handle);
}

/** A modern `tools/call` of `name` whose `_meta` lists the tasks extension, in the long session `handle` when given. */
function modernCall(
  name: string,
  args: Record<string, unknown>,
  handle?: string,
): Promise<Posted> {
  return post(
    s.url,
    {
      jsonrpc: '2.0',
      id: nextId++,
      method: 'tools/call',
      params: { name, arguments: args, _meta: modernMeta(true) },
    },
    {
      ...sap(),
      ...modernHeaders('tools/call', name),
      ...(handle !== undefined && { 'x-mcp-state-handle': handle }),
    },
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

/** The JSON document of a tool result's one text. */
function documentOf(result: Record<string, unknown>): Record<string, unknown> {
  const content = result.content;
  assert.ok(Array.isArray(content), JSON.stringify(result));
  return JSON.parse(String(content[0]?.text));
}

/** A run started with `wait: false` in the long session `handle`: its handle and child. */
/** Stops `run` of the long session `handle`; a run already stopped is answered as such. */
async function stopRun(handle: string, run: string): Promise<void> {
  await s.call('StopScript', { handle: run, state_handle: handle });
}

async function startInBackground(
  handle: string,
): Promise<{ run: string; child: FakeChild }> {
  const index = runner.children.length;
  const pending = modernCall(
    'RunScript',
    { script: 'return 1', wait: false },
    handle,
  );
  const child = await ready(index);
  const posted = await pending;
  assert.equal(posted.status, 200, posted.text);
  const result = resultOfPosted(posted);
  assert.equal(result.resultType, 'complete', posted.text);
  const document = documentOf(result);
  assert.equal(document.state, 'running', posted.text);
  return { run: String(document.handle), child };
}

describe('a script run answers in its call', () => {
  it('RunScript from a client listing the tasks extension waits for its run: resultType complete, the run document', async () => {
    const handle = await open();
    const index = runner.children.length;
    const pending = modernCall('RunScript', { script: 'return 7' }, handle);
    const child = await ready(index);
    await turns(40);
    child.done(7);
    const posted = await pending;
    assert.equal(posted.status, 200, posted.text);
    const result = resultOfPosted(posted);
    assert.equal(result.resultType, 'complete', posted.text);
    assert.ok(!('taskId' in result), posted.text);
    assert.ok(!posted.text.includes('mcp-abap-adt/script-task'), posted.text);
    const document = documentOf(result);
    assert.equal(document.state, 'finished');
    assert.equal(document.result, 7);
  });

  it('wait:false answers the handle document, no task', async () => {
    const handle = await open();
    const { run, child } = await startInBackground(handle);
    assert.equal(typeof run, 'string');
    child.done(1);
  });

  it('tasks/get is a method the server does not know: -32601', async () => {
    const posted = await post(
      s.url,
      {
        jsonrpc: '2.0',
        id: nextId++,
        method: 'tasks/get',
        params: { taskId: 'T-any', _meta: modernMeta(true) },
      },
      { ...sap(), ...modernHeaders('tasks/get') },
    );
    // An unknown method, as any other: the binding's 404 with the SDK's -32601.
    assert.equal(posted.status, 404, posted.text);
    assert.equal(errorOfPosted(posted).code, -32601, posted.text);
  });

  it('outside a long session: long_session_required, nothing started', async () => {
    // The server's refusal line goes to stderr: asserted here, never printed.
    const written: string[] = [];
    mock.method(process.stderr, 'write', (chunk: unknown) => {
      written.push(String(chunk));
      return true;
    });
    const posted = await modernCall('RunScript', { script: 'return 1' });
    assert.deepEqual(written, ['[MCP] long_session_required\n']);
    assert.equal(posted.status, 200, posted.text);
    const result = resultOfPosted(posted);
    assert.equal(result.resultType, 'complete');
    assert.equal(result.isError, true);
    assert.ok(posted.text.includes('long_session_required'), posted.text);
    assert.equal(runner.children.length, 0);
  });
});

describe('a background run and the close of its long session', () => {
  it('a lock a running script holds refuses SessionClose: the object and the run named, nothing stopped; once the run is stopped (its cleanup unlocks) the close goes through', async () => {
    const handle = await open();
    const { run, child } = await startInBackground(handle);
    // A failed assertion cannot leave the run going: it is stopped here.
    try {
      child.call(1, 'HandlerWrite', {
        action: 'lock',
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
        { object_type: 'CLASS', object_name: 'ZCL_LOCKED', run },
      ]);
      await turns(20);
      assert.equal(child.kills.length, 0);
      assert.equal(s.standIn.logoffs(), 0);

      const stopped = await s.call('StopScript', {
        handle: run,
        state_handle: handle,
      });
      assert.equal(stopped.isError, false, stopped.text);
      await until(() =>
        s.standIn.requests.some((r) => r.url.includes('_action=UNLOCK')),
      );
      await turns(40);
      const closed = await s.call('SessionClose', { state_handle: handle });
      assert.equal(closed.isError, false, closed.text);
    } finally {
      await stopRun(handle, run);
    }
  });

  it('a script lock call still in flight refuses SessionClose: listed as the run, in_flight; once it answered, the run holds the lock', async () => {
    const handle = await open();
    const { run, child } = await startInBackground(handle);
    // A failed assertion cannot leave the run going: it is stopped here.
    try {
      const lock = s.standIn.hold((r) => r.url.includes('_action=LOCK'));
      child.call(1, 'HandlerWrite', {
        action: 'lock',
        object_type: 'CLASS',
        object_name: 'ZCL_LOCKED',
      });
      await lock.arrived;
      const refused = await s.call('SessionClose', { state_handle: handle });
      assert.equal(refused.isError, true, refused.text);
      assert.deepEqual(JSON.parse(refused.text).locks, [
        { run, in_flight: true },
      ]);
      lock.release();
      await until(() =>
        child.sent.some((sent) => sent.type === 'answer' && sent.id === 1),
      );
      const held = await s.call('SessionClose', { state_handle: handle });
      assert.deepEqual(JSON.parse(held.text).locks, [
        { object_type: 'CLASS', object_name: 'ZCL_LOCKED', run },
      ]);
    } finally {
      await stopRun(handle, run);
    }
  });

  it("a nested sub-run's lock refuses SessionClose too, named by the sub-run", async () => {
    const handle = await open();
    const { run, child } = await startInBackground(handle);
    // A failed assertion cannot leave the run going: it is stopped here.
    try {
      const index = runner.children.length;
      // A script's own RunScript waits for its sub-run (the only form a script may start).
      child.call(1, 'RunScript', { script: 'return 2' });
      const sub = await ready(index);
      sub.call(1, 'HandlerWrite', {
        action: 'lock',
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
      assert.notEqual(locks[0]?.run, run);
      assert.equal(typeof locks[0]?.run, 'string');
    } finally {
      await stopRun(handle, run);
    }
  });

  it('SessionClose with no lock held while a run runs: the run stopped (its process killed, its records ended with the session), every SAP session logged off', async () => {
    const handle = await open();
    const { child } = await startInBackground(handle);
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
  });
});
