/**
 * A script run's start and its commit boundary (spec §5.2, §2.1, §9
 * Lifecycle): the start order, no script code before `begin`, a stop that
 * wins over every startup step, startup failures recorded `failed` and
 * logged off, a start that never reports ready, the limit and the shutdown
 * refused with nothing reserved.
 *
 * Runs in the unit suite on a fake runner child (`runHarness.ts`); nothing
 * leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import {
  interrupt,
  latch,
  resetProcessLatchForTests,
} from '../../../lib/activeTools';
import {
  capabilitiesJson,
  UNKNOWN_CAPABILITIES,
} from '../../../lib/capabilities/capabilityMap';
import { noopLogger } from '../../../lib/handlerLogger';
import { closeInstance } from '../../../lib/instanceClose';
import { runDocument, startDocument } from '../../../lib/scriptRuns/answers';
import { detachedContext } from '../../../lib/scriptRuns/dispatcher';
import { scriptRunTools } from '../../../lib/scriptRuns/port';
import {
  FRESH_CONNECTION_NOT_NEW_WORDS,
  FRESH_CONNECTION_UNAVAILABLE_WORDS,
  type RunContext,
  SCRIPT_CONTEXT_UNAVAILABLE_WORDS,
  SCRIPT_OWNER_MISMATCH_WORDS,
  SCRIPT_OWNER_UNREADABLE_WORDS,
  SCRIPT_RUNNER_UNAVAILABLE_WORDS,
  ScriptStartFailure,
  START_NOT_SENT_WORDS,
} from '../../../lib/scriptRuns/run';
import {
  deferred,
  type Stand,
  settledWithin,
  stand,
  turns,
  until,
} from './runHarness';

/** What a start tells `mcp.capabilities()` where no discovery was adopted. */
const NO_CAPABILITIES = capabilitiesJson(UNKNOWN_CAPABILITIES);

/** An instance as a host builds one. */
class ScriptServer extends BaseMcpServer {}

describe('a script run starts', () => {
  it('in order: reserve, connection, owner check, fork, ready, begin, start', async () => {
    const s = stand();
    const answer = s.owner.start(s.input('return 1'));
    await until(() => s.runner.children.length === 1);
    s.runner.children[0]?.ready();
    const started = await answer;
    assert.deepEqual(s.events, [
      'reserve',
      'connection',
      'owner check',
      'fork',
      'begin',
      'begun',
      'send start',
    ]);
    assert.ok('handle' in started);
    assert.equal(started.state, 'running');
    assert.deepEqual(s.runner.children[0]?.sent, [
      {
        type: 'start',
        script: 'return 1',
        parallelCalls: 16,
        rfc: { connected: false, modules: [] },
        temporaryObjects: {
          allowed: false,
          package: '',
          prefix: '',
          refused: 'no-permission',
        },
        writes: false,
        capabilities: NO_CAPABILITIES,
      },
    ]);
  });

  it('runs no script code before begin: start is sent only once begin is recorded', async () => {
    const s = stand();
    const gate = deferred();
    s.store.beginGate = gate.promise;
    const answer = s.owner.start(s.input());
    await until(() => s.runner.children.length === 1);
    const child = s.runner.children[0];
    child?.ready();
    await until(() => s.events.includes('begin'));
    // begin pending: nothing handed to the child.
    assert.deepEqual(child?.sent, []);
    gate.resolve();
    const started = await answer;
    assert.ok('handle' in started && started.state === 'running');
    assert.equal(
      s.events.indexOf('begun') < s.events.indexOf('send start'),
      true,
    );
  });

  it('a stop while begin is pending wins: no start is sent, the run is stopped', async () => {
    const s = stand();
    const gate = deferred();
    s.store.beginGate = gate.promise;
    const answer = s.owner.start(s.input());
    await until(() => s.runner.children.length === 1);
    const child = s.runner.children[0];
    child?.ready();
    await until(() => s.events.includes('begin'));
    const handle = (await s.owner.list(s.runs))[0]?.handle ?? '';
    const stopped = s.owner.stop(handle, s.runs, 'stop');
    gate.resolve();
    assert.deepEqual(await stopped, { handle, state: 'stopped' });
    const started = await answer;
    assert.ok('handle' in started);
    assert.equal(started.state, 'stopped');
    assert.equal(
      child?.sent.some((message) => message.type === 'start'),
      false,
    );
    const kept = await s.owner.get(handle, s.runs);
    assert.equal(kept?.state, 'stopped');
    assert.equal(kept?.stopped_by, 'stop');
    // The run's connection was logged off.
    assert.ok(s.events.includes('logoff main1'));
  });

  it('the runner missing: recorded failed (script_runner_unavailable) and logged off', async () => {
    const s = stand({ runnerFails: true });
    const started = await s.owner.start(s.input());
    assert.ok('handle' in started);
    assert.equal(started.state, 'failed');
    assert.deepEqual(started.error, {
      message: SCRIPT_RUNNER_UNAVAILABLE_WORDS,
    });
    assert.ok(s.events.includes('logoff main1'));
    assert.equal(s.store.finished[0]?.state, 'failed');
    assert.equal(
      (await s.owner.get(started.handle, s.runs))?.error?.message,
      SCRIPT_RUNNER_UNAVAILABLE_WORDS,
    );
  });

  it('the child exits before ready: recorded failed and logged off', async () => {
    const s = stand();
    const answer = s.owner.start(s.input());
    await until(() => s.runner.children.length === 1);
    s.runner.children[0]?.exit(1);
    const started = await answer;
    assert.ok('handle' in started);
    assert.equal(started.state, 'failed');
    assert.deepEqual(started.error, {
      message: SCRIPT_RUNNER_UNAVAILABLE_WORDS,
    });
    assert.ok(s.events.includes('logoff main1'));
  });

  it('a runner that fails before ready (QuickJS not started): recorded failed (script_runner_unavailable)', async () => {
    const s = stand();
    const answer = s.owner.start(s.input());
    await until(() => s.runner.children.length === 1);
    s.runner.children[0]?.failed('the script runner could not start QuickJS');
    const started = await answer;
    assert.ok('handle' in started);
    assert.equal(started.state, 'failed');
    assert.deepEqual(started.error, {
      message: SCRIPT_RUNNER_UNAVAILABLE_WORDS,
    });
    assert.ok(s.events.includes('logoff main1'));
  });

  it("an owner mismatch: the run's connection authenticates as another user — failed, logged off, no fork", async (t) => {
    const s = stand({ runUser: 'SOMEONE_ELSE' });
    // A red case leaves no run behind, and fails without waiting on it.
    t.after(() => s.owner.killAll());
    const started = await settledWithin(s.owner.start(s.input()));
    assert.ok('handle' in started);
    assert.equal(started.state, 'failed');
    assert.deepEqual(started.error, { message: SCRIPT_OWNER_MISMATCH_WORDS });
    assert.equal(s.events.includes('fork'), false);
    assert.ok(s.events.includes('logoff main1'));
  });

  it("a failure to read the run connection's user: failed in its own words, logged off, no fork", async () => {
    const s = stand({ sapUserFails: true });
    const started = await s.owner.start(s.input());
    assert.ok('handle' in started);
    assert.equal(started.state, 'failed');
    assert.deepEqual(started.error, { message: SCRIPT_OWNER_UNREADABLE_WORDS });
    assert.notEqual(SCRIPT_OWNER_UNREADABLE_WORDS, SCRIPT_OWNER_MISMATCH_WORDS);
    assert.equal(s.events.includes('fork'), false);
    assert.ok(s.events.includes('logoff main1'));
  });

  it("an unknown user on the run's connection is a mismatch too", async (t) => {
    const s = stand({ runUser: undefined });
    // A red case leaves no run behind, and fails without waiting on it.
    t.after(() => s.owner.killAll());
    const started = await settledWithin(s.owner.start(s.input()));
    assert.ok('handle' in started);
    assert.deepEqual(started.error, { message: SCRIPT_OWNER_MISMATCH_WORDS });
  });

  it("the run's connection cannot be opened: failed (fresh_connection_unavailable)", async () => {
    const s = stand({ connectFails: true });
    const started = await s.owner.start(s.input());
    assert.ok('handle' in started);
    assert.equal(started.state, 'failed');
    assert.deepEqual(started.error, {
      message: FRESH_CONNECTION_UNAVAILABLE_WORDS,
    });
    assert.equal(s.events.includes('fork'), false);
  });

  it('a stop while the connection is pending wins: the connect is only awaited for cleanup', async () => {
    const connect = deferred();
    const s = stand({ connectGate: connect.promise });
    const answer = s.owner.start(s.input());
    await until(() => s.events.includes('connection'));
    const handle = (await s.owner.list(s.runs))[0]?.handle ?? '';
    const stopped = s.owner.stop(handle, s.runs, 'stop');
    connect.resolve();
    assert.deepEqual(await stopped, { handle, state: 'stopped' });
    const started = await answer;
    assert.ok('handle' in started && started.state === 'stopped');
    assert.equal(s.events.includes('fork'), false);
    assert.equal(s.events.includes('owner check'), false);
  });

  it('a stop while a connect that never settles on its own is pending: the stop ends the connection, the step settles, the run ends stopped', async () => {
    const s = stand({ connectHangs: true });
    const answer = s.owner.start(s.input());
    await until(() => s.events.includes('connection'));
    const handle = (await s.owner.list(s.runs))[0]?.handle ?? '';
    let settled = false;
    const stopped = s.owner.stop(handle, s.runs, 'stop').then((value) => {
      settled = true;
      return value;
    });
    // No clock: the stop settles by the connection's end alone.
    await until(() => settled);
    assert.deepEqual(await stopped, { handle, state: 'stopped' });
    assert.ok(s.events.includes('logoff hanging'));
    const started = await answer;
    assert.ok('handle' in started && started.state === 'stopped');
    assert.equal(s.events.includes('fork'), false);
  });

  for (const [ending, end, stoppedBy] of [
    [
      'a stop',
      (s: ReturnType<typeof stand>, handle: string) =>
        s.owner.stop(handle, s.runs, 'stop'),
      'stop',
    ],
    [
      'the session close',
      (s: ReturnType<typeof stand>) =>
        s.owner.cutBy(s.instance, 'session_closed'),
      'session_closed',
    ],
    [
      'the shutdown',
      (s: ReturnType<typeof stand>) => {
        s.owner.killAll();
        return Promise.resolve();
      },
      'host_shutdown',
    ],
  ] as const) {
    it(`a start that never reports ready is listed starting and ended by ${ending}`, async () => {
      const s = stand();
      const answer = s.owner.start(s.input());
      await until(() => s.runner.children.length === 1);
      const listed = await s.owner.list(s.runs);
      assert.equal(listed.length, 1);
      assert.equal(listed[0]?.state, 'starting');
      const handle = listed[0]?.handle ?? '';
      assert.equal((await s.owner.get(handle, s.runs))?.state, 'starting');
      await end(s, handle);
      const started = await answer;
      assert.ok('handle' in started);
      assert.equal(started.state, 'stopped');
      const kept = await s.owner.get(handle, s.runs);
      assert.equal(kept?.stopped_by, stoppedBy);
      // Killed with SIGKILL (the shutdown's kill is idempotent: it may come twice).
      const kills = s.runner.children[0]?.kills ?? [];
      assert.ok(kills.length >= 1);
      assert.ok(kills.every((signal) => signal === 'SIGKILL'));
      assert.equal(s.owner.liveChildren(), 0);
    });
  }

  it('refused at the limit with nothing more reserved', async () => {
    const s = stand();
    for (let i = 0; i < 16; i += 1) {
      await s.store.inner.reserve(s.key, new Date().toISOString());
    }
    const refused = await s.owner.start(s.input());
    assert.deepEqual(refused, { refused: 'script_run_limit', limit: 16 });
    assert.equal(s.events.includes('connection'), false);
  });

  it('a shutdown while the reservation is pending stops the run (host_shutdown): nothing opened', async () => {
    const s = stand();
    const gate = deferred();
    s.store.reserveGate = gate.promise;
    const answer = s.owner.start(s.input());
    await until(() => s.events.includes('reserve'));
    // The shutdown's tick: the latch, then every live call interrupted.
    latch();
    interrupt();
    try {
      gate.resolve();
      const started = await answer;
      assert.ok('handle' in started);
      assert.equal(started.state, 'stopped');
      const kept = await s.owner.get(started.handle, s.runs);
      assert.equal(kept?.stopped_by, 'host_shutdown');
      assert.equal(s.events.includes('connection'), false);
    } finally {
      resetProcessLatchForTests();
    }
  });

  it('refused once the shutdown began, before anything is reserved', async () => {
    const s = stand();
    latch();
    try {
      assert.deepEqual(await s.owner.start(s.input()), { refused: 'shutdown' });
      assert.deepEqual(s.events, []);
    } finally {
      resetProcessLatchForTests();
    }
  });

  /**
   * RunScript as an instance serves it (`scriptRunTools`): the caller's
   * source read — the systeminformation read on its connection — held
   * until the case releases it.
   */
  const startingOn = (s: Stand) => {
    const server = new ScriptServer({
      name: 'scripts',
      logger: noopLogger,
      scriptRunOwner: s.owner,
    });
    const read = deferred();
    const tools = scriptRunTools({
      owner: s.owner,
      instance: server,
      runs: s.runs,
      source: async () => {
        s.events.push('systeminformation');
        await read.promise;
        return { snapshot: s.snapshot };
      },
    });
    return { server, read, tools };
  };

  it('a session close during the source read (systeminformation) stops the run (session_closed): its connection never opened', async () => {
    const s = stand();
    const { server, read, tools } = startingOn(s);
    const answer = tools.start('return 1');
    await until(() => s.events.includes('systeminformation'));
    await closeInstance(server);
    read.resolve();
    // Ended without the child's ready: no clock, a bounded wait.
    await until(() => s.store.finished.length === 1);
    const started = await answer;
    assert.ok('handle' in started);
    assert.equal(started.state, 'stopped');
    const kept = await s.owner.get(started.handle, s.runs);
    assert.equal(kept?.stopped_by, 'session_closed');
    assert.equal(s.events.includes('connection'), false);
    assert.equal(s.events.includes('fork'), false);
  });

  it('a session close while the reservation is pending stops the run (session_closed): nothing opened', async () => {
    const s = stand();
    const { server, read, tools } = startingOn(s);
    const gate = deferred();
    s.store.reserveGate = gate.promise;
    read.resolve();
    const answer = tools.start('return 1');
    await until(() => s.events.includes('reserve'));
    await closeInstance(server);
    gate.resolve();
    await until(() => s.store.finished.length === 1);
    const started = await answer;
    assert.ok('handle' in started);
    assert.equal(started.state, 'stopped');
    const kept = await s.owner.get(started.handle, s.runs);
    assert.equal(kept?.stopped_by, 'session_closed');
    assert.equal(s.events.includes('connection'), false);
  });

  it("an HTTP instance's eviction during the start (its undo, its terminal close) leaves the run starting: it runs", async () => {
    const s = stand();
    const { server, read, tools } = startingOn(s);
    const answer = tools.start('return 1');
    await until(() => s.events.includes('systeminformation'));
    // The pool evicts the instance: no close of its session.
    await server.dispose();
    await server.terminalClose();
    read.resolve();
    await until(() => s.runner.children.length === 1);
    s.runner.children[0]?.ready();
    const started = await answer;
    assert.ok('handle' in started);
    assert.equal(started.state, 'running');
    assert.equal(s.events.includes('connection'), true);
    await s.owner.stop(started.handle, s.runs, 'stop');
  });

  it('an asynchronous store: a stop of a reservation the store already shows reaches the run, never its record', async () => {
    const s = stand();
    const handover = deferred();
    s.store.handoverGates.push(handover.promise);
    const answer = s.owner.start(s.input());
    await until(() => s.events.includes('reserved'));
    // The store shows the run; its start does not hold it yet.
    const handle = (await s.store.list(s.key))[0]?.handle ?? '';
    assert.notEqual(handle, '');
    const stopped = s.owner.stop(handle, s.runs, 'stop');
    handover.resolve();
    assert.deepEqual(await stopped, { handle, state: 'stopped' });
    const started = await answer;
    assert.ok('handle' in started && started.state === 'stopped');
    // Stopped as a live run: its record kept, nothing discarded, nothing opened.
    assert.equal(s.events.includes('discard'), false);
    assert.equal((await s.owner.get(handle, s.runs))?.stopped_by, 'stop');
    assert.equal(s.events.includes('connection'), false);
  });

  it('an asynchronous store: a stop waits only for its own reservation, never an unrelated one, and answers stopped', async () => {
    const s = stand();
    const first = deferred();
    const second = deferred();
    s.store.handoverGates.push(first.promise, second.promise);
    const answerA = s.owner.start(s.input());
    const answerB = s.owner.start(s.input());
    await until(
      () => s.events.filter((event) => event === 'reserved').length === 2,
    );
    const [a, b] = (await s.store.list(s.key)).map((run) => run.handle);
    assert.ok(a !== undefined && b !== undefined);
    let answered: unknown;
    const stopped = s.owner.stop(a, s.runs, 'stop').then((answer) => {
      answered = answer;
      return answer;
    });
    first.resolve();
    // A's run is stopped, cleaned up and kept while B's reservation is pending.
    await until(() => answered !== undefined);
    assert.deepEqual(answered, { handle: a, state: 'stopped' });
    assert.equal(s.events.includes('discard'), false);
    assert.equal((await s.owner.get(a, s.runs))?.stopped_by, 'stop');
    const startedA = await answerA;
    assert.ok('handle' in startedA && startedA.state === 'stopped');
    // B, unrelated, starts as usual once handed over.
    second.resolve();
    await until(() => s.runner.children.length === 1);
    s.runner.children[0]?.ready();
    const startedB = await answerB;
    assert.ok('handle' in startedB && startedB.handle === b);
    assert.equal(startedB.state, 'running');
    await stopped;
    await s.owner.stop(b, s.runs, 'stop');
  });

  it('an asynchronous store whose get answers after the start took the run: the stop stops the live run, never discards it', async () => {
    const s = stand();
    const handover = deferred();
    s.store.handoverGates.push(handover.promise);
    const answer = s.owner.start(s.input());
    await until(() => s.events.includes('reserved'));
    const handle = (await s.store.list(s.key))[0]?.handle ?? '';
    const got = deferred();
    s.store.getGates.push(got.promise);
    const stopped = s.owner.stop(handle, s.runs, 'stop');
    await until(() => s.events.includes('got'));
    // The start takes the run and commits it while the get is pending.
    handover.resolve();
    await until(() => s.runner.children.length === 1);
    s.runner.children[0]?.ready();
    const started = await answer;
    assert.ok('handle' in started && started.state === 'running');
    got.resolve();
    assert.deepEqual(await stopped, { handle, state: 'stopped' });
    assert.equal(s.events.includes('discard'), false);
    assert.equal((await s.owner.get(handle, s.runs))?.stopped_by, 'stop');
  });

  it('a start the IPC channel refuses at once: answered failed in fixed words, the run cleaned up', async () => {
    const s = stand();
    const answer = s.owner.start(s.input());
    await until(() => s.runner.children.length === 1);
    const child = s.runner.children[0];
    assert.ok(child !== undefined);
    child.send = () => {
      throw new Error('channel closed');
    };
    child.ready();
    const started = await answer;
    assert.ok('handle' in started);
    assert.equal(started.state, 'failed');
    assert.deepEqual(started.error, { message: START_NOT_SENT_WORDS });
    const kept = await s.owner.get(started.handle, s.runs);
    assert.equal(kept?.state, 'failed');
    assert.equal(s.opened[0]?.logoffs, 1);
    assert.deepEqual(child.kills, ['SIGKILL']);
  });

  it("a session close joins a run already stopping: it settles only after that run's cleanup, with no second stop", async () => {
    const connect = deferred();
    const s = stand({ connectGate: connect.promise });
    const answer = s.owner.start(s.input());
    await until(() => s.events.includes('connection'));
    const handle = (await s.owner.list(s.runs))[0]?.handle ?? '';
    // The stop's cleanup is held by the pending connect.
    const stopped = s.owner.stop(handle, s.runs, 'stop');
    let closed = false;
    const cut = s.owner.cutBy(s.instance, 'session_closed').then(() => {
      closed = true;
    });
    await turns();
    assert.equal(closed, false);
    connect.resolve();
    await cut;
    assert.equal(s.store.finished.length, 1);
    assert.deepEqual(await stopped, { handle, state: 'stopped' });
    await answer;
    // The first stop decided: no second stop.
    assert.equal((await s.owner.get(handle, s.runs))?.stopped_by, 'stop');
  });
});

describe("a start's ended answer (RunScript wait): read from the run itself", () => {
  /** A run started and handed its script. */
  async function running(s: Stand) {
    const answer = s.owner.start(s.input());
    await until(() => s.runner.children.length === 1);
    const child = s.runner.children[0];
    assert.ok(child !== undefined);
    child.ready();
    const started = await answer;
    assert.ok('handle' in started && started.state === 'running');
    return { started, child };
  }

  /** Ends the stand's session as the server does: retire, stop its runs, then the stores. */
  function endSession(s: Stand): Promise<void> {
    const retired = s.keys.retire(s.key);
    assert.ok(retired !== undefined);
    return retired.end(() => s.owner.cutSession(s.key, 'session_closed'));
  }

  it('the session ends while it is awaited: stopped, stopped_by session_closed, though the store dropped the record', async () => {
    const s = stand();
    const { started } = await running(s);
    const ended = started.ended();
    await endSession(s);
    const answer = await ended;
    assert.equal(answer.state, 'stopped');
    assert.equal(answer.stopped_by, 'session_closed');
    // The session's store is gone: a read by the handle is refused.
    await assert.rejects(s.owner.get(started.handle, s.runs), {
      serverRefusal: 'state_unavailable',
    });
  });

  it("the session retired before the wait began: it still settles only at the run's end", async () => {
    const s = stand();
    const { started } = await running(s);
    const retired = s.keys.retire(s.key);
    assert.ok(retired !== undefined);
    let settled = false;
    const ended = started.ended().then((answer) => {
      settled = true;
      return answer;
    });
    await turns();
    assert.equal(settled, false);
    await retired.end(() => s.owner.cutSession(s.key, 'session_closed'));
    const answer = await ended;
    assert.equal(answer.state, 'stopped');
    assert.equal(answer.stopped_by, 'session_closed');
  });

  it("names the SAP system's id the snapshot carries in the start, the record and the documents; none without it", async () => {
    const s = stand();
    const answer = s.owner.start({
      ...s.input(),
      snapshot: { ...s.snapshot, systemId: 'SID' },
    });
    await until(() => s.runner.children.length === 1);
    const child = s.runner.children[0];
    assert.ok(child !== undefined);
    child.ready();
    const started = await answer;
    assert.ok('handle' in started && started.state === 'running');
    assert.equal(started.system, 'SID');
    assert.equal(startDocument(started).system, 'SID');
    const ended = started.ended();
    child.done({ n: 1 });
    const record = await ended;
    assert.equal(record.system, 'SID');
    assert.equal(runDocument(started.handle, record).system, 'SID');
    // A snapshot without the id: no system key at all.
    const bare = stand();
    const plain = await running(bare);
    assert.equal('system' in startDocument(plain.started), false);
    const plainEnded = plain.started.ended();
    plain.child.done(1);
    assert.equal(
      'system' in runDocument(plain.started.handle, await plainEnded),
      false,
    );
  });

  it('a discard of the ended run takes nothing from the answer awaited', async () => {
    const s = stand();
    const { started, child } = await running(s);
    const ended = started.ended();
    child.done({ n: 1 }, ['a line']);
    // Kept by the store: the owner holds it no more.
    await until(() => s.owner.heldRuns() === 0);
    assert.deepEqual(await s.owner.stop(started.handle, s.runs, 'stop'), {
      handle: started.handle,
      state: 'discarded',
    });
    const answer = await ended;
    assert.equal(answer.state, 'finished');
    assert.deepEqual(answer.result, { n: 1 });
    assert.deepEqual(answer.log, ['a line']);
  });
});

describe('a run built from a context, and its start failures', () => {
  /** The stand's own context, handed over as a builder. */
  const contextOf =
    (s: Stand, change: (base: RunContext) => RunContext = (c) => c) =>
    (run: object): RunContext =>
      change(detachedContext(s.snapshot, run as never, 1).context);

  it('starts from a context builder', async () => {
    const s = stand();
    const answer = s.owner.start({
      instance: s.instance,
      runs: s.runs,
      script: 'return 1',
      context: contextOf(s),
    });
    await until(() => s.runner.children.length === 1);
    s.runner.children[0]?.ready();
    const started = await answer;
    assert.ok('handle' in started);
    assert.equal(started.state, 'running');
    assert.deepEqual(s.runner.children[0]?.sent, [
      {
        type: 'start',
        script: 'return 1',
        parallelCalls: 16,
        rfc: { connected: false, modules: [] },
        temporaryObjects: {
          allowed: false,
          package: '',
          prefix: '',
          refused: 'no-permission',
        },
        writes: false,
        capabilities: NO_CAPABILITIES,
      },
    ]);
  });

  it('a builder that throws: failed, recorded, nothing left starting', async () => {
    const s = stand();
    const started = await s.owner.start({
      instance: s.instance,
      runs: s.runs,
      script: 'return 1',
      context: () => {
        throw new Error('secret detail');
      },
    });
    assert.ok('handle' in started);
    assert.equal(started.state, 'failed');
    assert.deepEqual(started.error, {
      message: SCRIPT_CONTEXT_UNAVAILABLE_WORDS,
    });
    assert.equal(s.events.includes('fork'), false);
    const kept = await s.owner.get(started.handle, s.runs);
    assert.equal(kept?.state, 'failed');
    assert.deepEqual(
      (await s.owner.list(s.runs)).filter((r) => r.state === 'starting'),
      [],
    );
  });

  it('connect() rejecting with ScriptStartFailure records its words', async () => {
    const s = stand();
    const started = await s.owner.start({
      instance: s.instance,
      runs: s.runs,
      script: 'return 1',
      context: contextOf(s, (base) => ({
        ...base,
        connect: async () => {
          throw new ScriptStartFailure(FRESH_CONNECTION_NOT_NEW_WORDS);
        },
      })),
    });
    assert.ok('handle' in started);
    assert.deepEqual(started.error, {
      message: FRESH_CONNECTION_NOT_NEW_WORDS,
    });
    assert.equal((await s.owner.get(started.handle, s.runs))?.state, 'failed');
  });

  it('any other rejection of connect() records the fresh-connection words', async () => {
    const s = stand();
    const started = await s.owner.start({
      instance: s.instance,
      runs: s.runs,
      script: 'return 1',
      context: contextOf(s, (base) => ({
        ...base,
        connect: async () => {
          throw new Error('no connection');
        },
      })),
    });
    assert.ok('handle' in started);
    assert.deepEqual(started.error, {
      message: FRESH_CONNECTION_UNAVAILABLE_WORDS,
    });
  });

  it('sameUser false keeps the 26.2.0 words on the context form', async () => {
    const s = stand();
    const started = await s.owner.start({
      instance: s.instance,
      runs: s.runs,
      script: 'return 1',
      context: contextOf(s, (base) => ({
        ...base,
        sameUser: async () => false,
      })),
    });
    assert.ok('handle' in started);
    assert.deepEqual(started.error, { message: SCRIPT_OWNER_MISMATCH_WORDS });
  });
});
