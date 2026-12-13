/**
 * The debugger in a script (spec "The debugger in a script"): a script's
 * calls reach every debugger tool, on a debug session that is its run's own
 * — one `DebuggerInstance` per run, its handle the run's state's —, and the
 * run's cleanup ends it before the run's sessions end and its connections
 * are logged off — as the model's DebugStop ends the model's: the listener
 * stopped (the SAP user's, whoever of that user listens), the breakpoints
 * deleted by id only when that fails, a held debuggee released. On the
 * host's shutdown nothing is sent.
 *
 * Runs in the unit suite: the run's stand (`runHarness.ts`: a fake runner
 * child, fake connections), the debugger's port fakes (`debugger/fakes.ts`);
 * the cases about the cleanup's own connection run the live debugger ports
 * (`liveDebugPorts`) over the stand's connections. Nothing leaves the
 * process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { AmdpDebugger } from '@mcp-abap-adt/adt-clients';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import * as z from 'zod';
import type { CallAnswer } from '../../../embeddable/admission/admitAndExecute';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { ClosedInstanceRefusal } from '../../../lib/auth/failures';
import {
  compactDebugBatchEntries,
  compactDebugEntries,
} from '../../../lib/compact/debug/group';
import type { AmdpSessionPorts } from '../../../lib/debugger/AmdpSession';
import type { DebuggerPorts } from '../../../lib/debugger/DebuggerInstance';
import {
  DebugSession,
  type DebugSessionPorts,
} from '../../../lib/debugger/DebugSession';
import * as debuggerPorts from '../../../lib/debugger/ports';
import { debugBatchToolEntries } from '../../../lib/handlers/groups/DebugBatchHandlersGroup';
import { DebugHandlersGroup } from '../../../lib/handlers/groups/DebugHandlersGroup';
import { scriptRunEntries } from '../../../lib/handlers/groups/ScriptRunHandlersGroup';
import {
  defineTool,
  type HandlerContext,
  type HandlerEntry,
} from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import {
  openFreshConnection,
  registerFreshConnectionFactory,
} from '../../../lib/packageSessions';
import { runWithRequestSignal } from '../../../lib/requestSignal';
import type { ScriptRunAnswer } from '../../../lib/scriptRuns/contract';
import {
  detachedContext,
  type ScriptRunSnapshot,
} from '../../../lib/scriptRuns/dispatcher';
import {
  STATE_HANDLE_NOT_THE_RUNS_WORDS,
  scriptArgumentWords,
  scriptExcludedWords,
} from '../../../lib/scriptRuns/exclusions';
import {
  declaredReadOnly,
  type MappedTool,
} from '../../../lib/scriptRuns/front';
import { DEBUGGER_NOT_ENDED_WORDS } from '../../../lib/scriptRuns/run';
import type { StartAnswer } from '../../../lib/scriptRuns/start';
import { okResponse, refusedResponse } from '../../helpers/fakeClient';
import { recordingConnection } from '../../helpers/recordingConnection';
import {
  AMDP_BREAK,
  AMDP_START,
  AMDP_STOPPED,
  AMDP_SYNCED,
  amdpBreak,
  CONFLICT_409,
  fakeWorld,
  LISTEN_CATCH,
  LISTEN_NOTHING,
  NOT_AUTHORIZED,
} from '../debugger/fakes';
import {
  CALLER,
  deferred,
  type FakeChild,
  fakeConnection,
  type Stand,
  type StandOptions,
  settledWithin,
  stand,
  turns,
  until,
} from './runHarness';

afterEach(() => resetProcessLatchForTests());

/** The live debugger ports as the package ships them, read before the mock below. */
const liveDebugPorts = debuggerPorts.liveDebugPorts;
const liveAmdpPorts = debuggerPorts.liveAmdpPorts;

/**
 * The ports the next run's debugger is made with. A run's debugger works on
 * the live ports (`runDebugger`); the stand replaces them at the module
 * boundary — the one place they are read — with the ports of the stand
 * made last. Both sides of one debugger come from one call of it.
 */
const mocked: {
  ports: (() => DebuggerPorts) | undefined;
  made: DebuggerPorts | undefined;
} = { ports: undefined, made: undefined };
mock.method(debuggerPorts, 'liveDebugPorts', () => {
  if (mocked.ports === undefined) return liveDebugPorts();
  mocked.made = mocked.ports();
  return mocked.made.abap;
});
mock.method(debuggerPorts, 'liveAmdpPorts', () =>
  mocked.ports === undefined || mocked.made === undefined
    ? liveAmdpPorts()
    : mocked.made.amdp,
);

type World = ReturnType<typeof fakeWorld>;

/** The one breakpoint a start needs. */
const BP = [{ statement: 'WRITE' }];

const AMDP_MAIN = '/sap/bc/adt/amdp/debugger/main';

/**
 * The AMDP debugger's wire, answered by the case: the real client
 * (`AmdpDebugger`) over connections that answer each request by what it
 * asks — the start, a sync, a step, a delete of a debuggee, the stop — and
 * hold each event read until the case answers it.
 */
function amdpWorld(events: string[]) {
  const reads: Array<ReturnType<typeof deferred<string>>> = [];
  const calls: string[] = [];
  const closed: unknown[] = [];
  let opened = 0;
  const said = (call: string) => {
    calls.push(call);
    events.push(`amdp ${call}`);
  };
  /** What the case holds back: a step's acknowledgment. */
  const hold: {
    step: Promise<void>;
    cancel: Promise<void>;
    stopAnswers: string;
    stopWakes: boolean;
  } = {
    step: Promise.resolve(),
    // A debuggee's delete, acknowledged once the case lets it.
    cancel: Promise.resolve(),
    // What the open event read answers once the stop is accepted.
    stopAnswers: AMDP_STOPPED,
    // `false`: the stop is acknowledged and the open event read stays open.
    stopWakes: true,
  };
  /** What a request is answered with: its body and headers, once it may be. */
  const answerTo = async (
    method: string,
    url: string,
  ): Promise<Partial<IAdtWireResponse>> => {
    const [path = '', query = ''] = url.split('?');
    const parts = path.slice(AMDP_MAIN.length).split('/').filter(Boolean);
    if (method === 'GET') {
      const read = deferred<string>();
      reads.push(read);
      return { data: await read.promise };
    }
    if (method === 'POST' && parts.length === 0) {
      said('start');
      return { data: AMDP_START.data, headers: AMDP_START.headers };
    }
    if (method === 'POST' && parts[1] === 'breakpoints') {
      said('sync');
      return { headers: { location: 'Q1' } };
    }
    if (method === 'POST' && parts[1] === 'debuggees') {
      said(`step:${parts[2] ?? ''}:${query}`);
      // Its acknowledgment, held where the case holds it.
      await hold.step;
      return { headers: { location: 'Q2' } };
    }
    if (method === 'DELETE' && parts[1] === 'debuggees') {
      said(`delete:${parts[2] ?? ''}`);
      await hold.cancel;
      return { headers: { location: 'Q3' } };
    }
    if (method === 'DELETE') {
      said('stop');
      // As the system does: an accepted stop answers the open event read.
      if (hold.stopWakes)
        for (const read of reads) read.resolve(hold.stopAnswers);
      return { headers: { location: 'Q4' } };
    }
    throw new Error(
      `an AMDP request the stand does not answer: ${method} ${url}`,
    );
  };
  const connection = (): IAbapConnection => {
    // Each request's answer is queued right before the request is served.
    const answers: Array<Partial<IAdtWireResponse> | undefined> = [];
    const inner = recordingConnection(answers);
    let served = 0;
    return {
      ...inner,
      async makeAdtRequest(options: IAbapRequestOptions) {
        const answer = await answerTo(options.method, String(options.url));
        answers[served] = answer;
        served += 1;
        return inner.makeAdtRequest(options);
      },
    };
  };
  const ports: AmdpSessionPorts<HandlerContext> = {
    openConnection: async () => {
      opened += 1;
      return connection();
    },
    closeConnection: async (closing) => {
      closed.push(closing);
      events.push('amdp close');
    },
    dropConnection: () => undefined,
    amdpDebugger: (onConnection) => AmdpDebugger.create(onConnection),
    requestUser: async () => 'SAPUSER01',
    run: async () => ({ ok: true, output: '' }),
  };
  return { ports, reads, calls, closed, hold, opened: () => opened };
}

/** The ABAP fake's ports for a run: every debugger request named in `events` as it is sent. */
function abapPorts(
  world: World,
  events: string[],
): DebugSessionPorts<HandlerContext> {
  return {
    openConnection: (_origin, session) => {
      events.push('debugger open');
      return world.ports.openConnection('run', session);
    },
    closeConnection: async (connection) => {
      events.push('debugger close');
      await world.ports.closeConnection(connection);
    },
    dropConnection: (connection) => world.ports.dropConnection(connection),
    abapDebugger: (connection, mode) => {
      const made = world.ports.abapDebugger(connection, mode);
      return new Proxy(made, {
        get: (target, key, receiver) => {
          const member: unknown = Reflect.get(target, key, receiver);
          if (typeof member !== 'function' || typeof key !== 'string') {
            return member;
          }
          return (...args: unknown[]) => {
            events.push(`debugger ${key}`);
            return Reflect.apply(member, target, args);
          };
        },
      });
    },
    requestUser: () => world.ports.requestUser('run'),
    run: (connection, target, debuggee) =>
      world.ports.run(connection, target, debuggee),
  };
}

interface DebugStand {
  readonly s: Stand;
  readonly world: World;
  readonly amdp: ReturnType<typeof amdpWorld>;
  readonly snapshot: ScriptRunSnapshot;
  /** How many runs asked for their debugger's ports. */
  made(): number;
}

/** The debugger's tools of both sets, as the sets register them. */
function debuggerEntries(): HandlerEntry[] {
  return [
    ...new DebugHandlersGroup(noConnectionContext()).getHandlers(),
    ...debugBatchToolEntries(),
    ...compactDebugEntries(),
    ...compactDebugBatchEntries(),
  ];
}

/**
 * A stand whose snapshot serves the debugger's tools; its runs' debuggers
 * work on `ports` — the fakes when absent.
 */
function debugStand(
  options: StandOptions & {
    ports?: (parts: {
      world: World;
      events: string[];
      amdp: ReturnType<typeof amdpWorld>;
    }) => DebuggerPorts;
  } = {},
): DebugStand {
  const { ports, ...rest } = options;
  const s = stand({
    parallelCalls: 2,
    ...rest,
    entries: [...debuggerEntries(), ...(rest.entries ?? [])],
  });
  const world = fakeWorld();
  const amdp = amdpWorld(s.events);
  let made = 0;
  mocked.ports = () => {
    made += 1;
    return (
      ports?.({ world, events: s.events, amdp }) ?? {
        abap: abapPorts(world, s.events),
        amdp: amdp.ports,
      }
    );
  };
  mocked.made = undefined;
  return { s, world, amdp, snapshot: s.snapshot, made: () => made };
}

/** A run of `d`, started and running: its start's answer and its child. */
async function running(
  d: DebugStand,
  snapshot: ScriptRunSnapshot = d.snapshot,
): Promise<{ started: StartAnswer; child: FakeChild; cancel: () => void }> {
  const at = d.s.runner.children.length;
  // The waiting call's own signal: its abort is the call's cancellation.
  const call = new AbortController();
  const pending = d.s.owner.start({
    ...d.s.input(),
    snapshot,
    cancel: call.signal,
  });
  await until(() => d.s.runner.children.length > at);
  const child = d.s.runner.children[at];
  assert.ok(child !== undefined);
  child.ready();
  const started = await pending;
  assert.ok(!('refused' in started));
  assert.equal(started.state, 'running');
  return { started, child, cancel: () => call.abort() };
}

/** The answer the child was sent under `id`, once it was. */
async function answered(child: FakeChild, id: number): Promise<CallAnswer> {
  const find = () =>
    child.sent.find((sent) => sent.type === 'answer' && sent.id === id);
  await until(() => find() !== undefined);
  const answer = find();
  assert.ok(answer?.type === 'answer');
  return answer.result;
}

const textOf = (answer: CallAnswer): string => answer.content[0]?.text ?? '';

/** A debugger answer's document. */
function documentOf(answer: CallAnswer): Record<string, unknown> {
  const parsed: unknown = JSON.parse(textOf(answer));
  assert.ok(typeof parsed === 'object' && parsed !== null);
  return { ...parsed };
}

/** A string member of a debugger answer. */
function handleOf(answer: CallAnswer): string {
  assert.notEqual(answer.isError, true, textOf(answer));
  const handle = documentOf(answer).state_handle;
  assert.ok(typeof handle === 'string' && handle !== '', textOf(answer));
  return handle;
}

/** The script's DebugStartListener, answered once its first poll came back empty. */
async function listening(
  d: DebugStand,
  child: FakeChild,
  id = 1,
): Promise<string> {
  const polls = d.world.polls.length;
  child.call(id, 'DebugStartListener', { breakpoints: BP });
  await until(() => d.world.polls.length === polls + 1);
  d.world.polls[polls]?.resolve(LISTEN_NOTHING());
  const handle = handleOf(await answered(child, id));
  // The listener polls on, in the background.
  await until(() => d.world.polls.length === polls + 2);
  return handle;
}

/** The run's terminal answer. */
async function ended(started: StartAnswer): Promise<ScriptRunAnswer> {
  // Within a bounded number of turns: a cleanup that waits for something
  // that never comes fails the case instead of holding it open.
  return settledWithin(started.ended());
}

const count = (list: readonly string[], item: string): number =>
  list.filter((entry) => entry === item).length;

/** Whether every event of `first` came before the first `then`. */
function before(events: readonly string[], first: string, then: string) {
  const last = events.lastIndexOf(first);
  const at = events.indexOf(then);
  assert.ok(last >= 0, `${first} never happened: ${events.join(', ')}`);
  assert.ok(at >= 0, `${then} never happened: ${events.join(', ')}`);
  assert.ok(last < at, `${first} after ${then}: ${events.join(', ')}`);
}

describe("a script's debugger tools", () => {
  it('a start answers a handle its follow-up wait, step, read and stop accept', async () => {
    const d = debugStand();
    const { started, child } = await running(d);
    const handle = await listening(d, child);
    // A debuggee is caught: the listener attaches it.
    d.world.polls[1]?.resolve(LISTEN_CATCH());
    await until(() => d.world.calls.includes('getStack'));
    child.call(2, 'DebugWait', { state_handle: handle, hold_seconds: 0 });
    const waited = await answered(child, 2);
    assert.equal(documentOf(waited).state, 'stopped', textOf(waited));
    child.call(3, 'DebugStep', { state_handle: handle, action: 'over' });
    assert.notEqual((await answered(child, 3)).isError, true);
    assert.ok(d.world.calls.some((call) => call.startsWith('step:')));
    child.call(4, 'DebugGetStack', { state_handle: handle });
    assert.notEqual((await answered(child, 4)).isError, true);
    child.call(5, 'DebugStop', { state_handle: handle });
    const stopped = await answered(child, 5);
    assert.notEqual(stopped.isError, true, textOf(stopped));
    assert.equal(count(d.world.calls, 'stopListener'), 1);
    // Stopped: the handle ended with the debug state.
    child.call(6, 'DebugWait', { state_handle: handle, hold_seconds: 0 });
    const late = await answered(child, 6);
    assert.equal(late.isError, true);
    assert.ok(textOf(late).includes('state is not available'));
    child.done(0);
    const answer = await ended(started);
    assert.equal(answer.state, 'finished');
    assert.equal(answer.cleanup_failures, undefined);
    // Nothing was left for the cleanup: no second stop of the listener.
    assert.equal(count(d.world.calls, 'stopListener'), 1);
    assert.equal(d.made(), 1);
  });

  it('the compact tools work on the same run-owned state: a handle opened without one, taken by the next call', async () => {
    const d = debugStand();
    const { started, child } = await running(d);
    child.call(1, 'HandlerDebugBreakpoints', {
      kind: 'abap',
      operation: 'setBreakpoints',
      breakpoints: BP,
    });
    const handle = handleOf(await answered(child, 1));
    child.call(2, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'checkListener',
      state_handle: handle,
    });
    const checked = await answered(child, 2);
    assert.notEqual(checked.isError, true, textOf(checked));
    assert.ok(d.world.calls.includes('checkListener'));
    child.done(0);
    assert.equal((await ended(started)).state, 'finished');
  });

  it('the same powers as the model: another user, take-over and terminal mode reach SAP as the script gave them', async () => {
    const d = debugStand();
    const { started, child } = await running(d);
    child.call(1, 'DebugTakeOverListener', {
      breakpoints: BP,
      request_user: 'other_user',
    });
    await until(() => d.world.polls.length === 1);
    d.world.polls[0]?.resolve(LISTEN_NOTHING());
    const taken = await answered(child, 1);
    const handle = handleOf(taken);
    assert.equal(documentOf(taken).request_user, 'OTHER_USER');
    assert.equal(documentOf(taken).debugging_mode, 'user');
    assert.ok(d.world.modes.includes('takeOver'), d.world.modes.join(', '));
    const listen = d.world.log.find((entry) => entry.call === 'listen');
    const identity: unknown = listen?.args[0];
    assert.ok(typeof identity === 'object' && identity !== null);
    assert.equal(Reflect.get(identity, 'requestUser'), 'OTHER_USER');
    // The ids are the run's debugger's own, answered like the model's.
    assert.equal(Reflect.get(identity, 'ideId'), documentOf(taken).ide_id);
    child.call(2, 'DebugStop', { state_handle: handle });
    assert.notEqual((await answered(child, 2)).isError, true);
    // A new session of the same run, in terminal mode.
    child.call(3, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'checkListener',
      debugging_mode: 'terminal',
    });
    const terminal = await answered(child, 3);
    assert.equal(documentOf(terminal).debugging_mode, 'terminal');
    child.done(0);
    await ended(started);
  });

  it("another run's handle is refused, nothing asked of any debugger; an unknown one alike", async () => {
    const d = debugStand();
    const first = await running(d);
    const handle = await listening(d, first.child);
    const second = await running(d);
    const sentBefore = d.world.calls.length;
    for (const [id, given] of [
      [1, handle],
      [2, 'F'.repeat(32)],
    ] as const) {
      second.child.call(id, 'DebugWait', {
        state_handle: given,
        hold_seconds: 0,
      });
      const refused = await answered(second.child, id);
      assert.equal(refused.isError, true);
      assert.equal(textOf(refused), STATE_HANDLE_NOT_THE_RUNS_WORDS);
    }
    // The compact form, and a starting tool given a handle: the same answer.
    second.child.call(3, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'checkListener',
      state_handle: handle,
    });
    assert.equal(
      textOf(await answered(second.child, 3)),
      STATE_HANDLE_NOT_THE_RUNS_WORDS,
    );
    assert.equal(d.world.calls.length, sentBefore);
    // The second run never made a debugger; the first's handle still works.
    assert.equal(d.made(), 1);
    first.child.call(2, 'DebugListBreakpoints', { state_handle: handle });
    assert.notEqual((await answered(first.child, 2)).isError, true);
    // A state_handle on any other tool stays refused as an argument.
    second.child.call(4, 'Echo', { value: 'x', state_handle: handle });
    assert.equal(
      textOf(await answered(second.child, 4)),
      scriptArgumentWords('state_handle'),
    );
    second.child.done(0);
    first.child.done(0);
    await Promise.all([ended(first.started), ended(second.started)]);
  });

  it("a call carrying the run's handle takes its session's turn like any other", async () => {
    const d = debugStand();
    const { started, child } = await running(d);
    const handle = await listening(d, child);
    child.call(2, 'Wait', {});
    await until(() => d.s.events.includes('tool Wait'));
    child.call(3, 'DebugListBreakpoints', { state_handle: handle });
    await turns();
    assert.equal(
      child.sent.some((sent) => sent.type === 'answer' && sent.id === 3),
      false,
    );
    d.s.gate.resolve();
    assert.notEqual((await answered(child, 3)).isError, true);
    child.done(0);
    await ended(started);
  });

  it('the debug batch tools stay out of scripts, core and compact', async () => {
    const d = debugStand();
    const { started, child } = await running(d);
    const tools = [
      ['DebugBatchBegin', {}],
      ['DebugBatchEnd', {}],
      ['DebugBatchAnswers', {}],
      ['HandlerDebugBatch', { action: 'begin' }],
    ] as const;
    let id = 0;
    for (const [tool, args] of tools) {
      id += 1;
      child.call(id, tool, args);
      const refused = await answered(child, id);
      assert.equal(refused.isError, true);
      assert.equal(textOf(refused), scriptExcludedWords(tool));
    }
    assert.equal(d.made(), 0);
    child.done(0);
    await ended(started);
  });
});

describe("the run's debugger is cleaned up at the run's end", () => {
  type End = 'finished' | 'failed' | 'stopped' | 'session end' | 'cancel';
  const ENDS: readonly End[] = [
    'finished',
    'failed',
    'stopped',
    'session end',
    'cancel',
  ];

  /** Ends the run of `started` as `how` says. */
  async function end(
    d: DebugStand,
    run: { started: StartAnswer; child: FakeChild; cancel: () => void },
    how: End,
  ): Promise<ScriptRunAnswer> {
    if (how === 'finished') run.child.done(0);
    else if (how === 'failed') run.child.failed('the script threw');
    else if (how === 'stopped') {
      void d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    } else if (how === 'session end') {
      void d.s.owner.cutSession(d.s.key, 'session_closed');
    } else run.cancel();
    return ended(run.started);
  }

  for (const how of ENDS) {
    it(`${how}: the listener is stopped and the debugger's connections closed before the run's logoff`, async () => {
      const d = debugStand();
      const run = await running(d);
      await listening(d, run.child);
      const answer = await end(d, run, how);
      assert.equal(
        answer.state,
        how === 'finished'
          ? 'finished'
          : how === 'failed'
            ? 'failed'
            : 'stopped',
      );
      assert.equal(answer.cleanup_failures, undefined);
      assert.equal(answer.cleanup_notes, undefined);
      assert.equal(count(d.world.calls, 'stopListener'), 1);
      // The control connection and the listener's: both closed.
      assert.equal(d.world.closed.length, d.world.opened.length);
      before(d.s.events, 'debugger stopListener', 'logoff main1');
      before(d.s.events, 'debugger close', 'logoff main1');
    });
  }

  it('a held debuggee is released after the listener stopped, before the logoff', async () => {
    const d = debugStand();
    const run = await running(d);
    await listening(d, run.child);
    d.world.polls[1]?.resolve(LISTEN_CATCH());
    await until(() => d.world.calls.includes('getStack'));
    void d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    const answer = await ended(run.started);
    assert.equal(answer.cleanup_failures, undefined);
    const stopAt = d.world.calls.indexOf('stopListener');
    const releaseAt = d.world.calls.findIndex((call) =>
      call.startsWith('step:stepContinue'),
    );
    assert.ok(stopAt >= 0 && releaseAt > stopAt, d.world.calls.join(', '));
    before(d.s.events, 'debugger step', 'logoff main1');
  });

  it('what the cleanup could not undo is a cleanup failure, and the state is not disposed again after the logoff', async () => {
    const d = debugStand();
    const run = await running(d);
    await listening(d, run.child);
    d.world.override.stopListener = async () => {
      d.world.calls.push('stopListener');
      return refusedResponse('listener busy');
    };
    run.child.done(0);
    const answer = await ended(run.started);
    assert.equal(answer.state, 'finished');
    assert.equal(answer.cleanup_failures?.length, 1);
    const failure = answer.cleanup_failures?.[0] ?? '';
    assert.ok(failure.startsWith(DEBUGGER_NOT_ENDED_WORDS), failure);
    assert.ok(failure.includes('stop listener: listener busy'), failure);
    // Deleted by id instead; asked once — never again once logged off.
    assert.ok(d.world.calls.includes('deleteBreakpoint:ID1'));
    assert.equal(count(d.world.calls, 'stopListener'), 1);
    const logoff = d.s.events.indexOf('logoff main1');
    assert.ok(logoff >= 0);
    assert.equal(
      d.s.events.slice(logoff).some((event) => event.startsWith('debugger ')),
      false,
      d.s.events.join(', '),
    );
  });

  it("a final refusal of the listener's stop: the breakpoints SAP keeps are in the run's cleanup notes, no failure", async () => {
    const d = debugStand();
    const run = await running(d);
    await listening(d, run.child);
    d.world.override.stopListener = async () => {
      d.world.calls.push('stopListener');
      // Nothing wakes the open poll when the listener was not stopped.
      for (const poll of d.world.polls) poll.resolve(LISTEN_NOTHING());
      return NOT_AUTHORIZED();
    };
    run.child.done(0);
    const answer = await ended(run.started);
    assert.equal(answer.state, 'finished');
    assert.equal(answer.cleanup_failures, undefined);
    assert.equal(answer.cleanup_notes?.length, 1);
    const note = answer.cleanup_notes?.[0] ?? '';
    assert.ok(note.includes('stop listener'), note);
    assert.ok(
      note.includes(
        'the breakpoints placed stay on the system: ID1 (statement WRITE)',
      ),
      note,
    );
    // Not SAP's to remove for a lack of rights: no delete by id.
    assert.equal(
      d.world.calls.some((call) => call.startsWith('deleteBreakpoint')),
      false,
    );
  });

  it('a compact listen without any arming: its open poll is ended by a stop sent on a control connection opened for the cleanup', async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'listen',
      hold_seconds: 60,
    });
    await until(() => d.world.polls.length === 1);
    // Only the polling connection is open.
    assert.equal(d.world.opened.length, 1);
    // Not waited for: the stop is what ends the open listen, as the model's.
    void d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    const answer = await ended(run.started);
    assert.equal(answer.state, 'stopped');
    assert.equal(answer.cleanup_failures, undefined);
    assert.equal(d.world.opened.length, 2);
    assert.equal(count(d.world.calls, 'stopListener'), 1);
    assert.equal(d.world.closed.length, 2);
    before(d.s.events, 'debugger stopListener', 'logoff main1');
    before(d.s.events, 'debugger close', 'logoff main1');
  });

  for (const how of [
    'stopped',
    'cancel',
    'cancel, from a request whose signal aborted',
  ] as const) {
    it(`an AMDP session at a break, the run ${how}: the debuggee is deleted, the stop sent and the run logged off, in that order — nothing waits for an event read`, async () => {
      const d = debugStand();
      const run = await running(d);
      run.child.call(1, 'AmdpDebugStart', {
        breakpoints: [{ class_name: 'ZCL_A', line: 14 }],
      });
      await until(() => d.amdp.reads.length === 1);
      d.amdp.reads[0]?.resolve(AMDP_SYNCED('Q1'));
      const startAnswer = await answered(run.child, 1);
      assert.notEqual(startAnswer.isError, true, textOf(startAnswer));
      await until(() => d.amdp.reads.length === 2);
      d.amdp.reads[1]?.resolve(AMDP_BREAK);
      await until(() => d.amdp.reads.length === 3);
      // The debuggee stands at the break, its end never reported, and the
      // open event read is answered by nothing — not by the stop either.
      d.amdp.hold.stopWakes = false;
      const at = d.amdp.calls.length;
      if (how === 'stopped' || how === 'cancel')
        void end(d, run, how).catch(() => undefined);
      else {
        // As a client's cancellation reaches the run: inside the request
        // it cancelled.
        const cancelled = new AbortController();
        cancelled.abort();
        runWithRequestSignal(cancelled.signal, () => run.cancel());
      }
      const answer = await ended(run.started);
      assert.equal(answer.cleanup_failures, undefined);
      // The delete, the breakpoints' clear, the stop: nothing else, and no
      // event read was sent for them.
      assert.deepEqual(d.amdp.calls.slice(at), ['delete:D1', 'sync', 'stop']);
      assert.equal(d.amdp.reads.length, 3);
      before(d.s.events, 'amdp delete:D1', 'amdp stop');
      before(d.s.events, 'amdp stop', 'logoff main1');
      before(d.s.events, 'amdp close', 'logoff main1');
    });
  }

  it('a compact end, then a new session, then the run exits: the handle ended, the new session works, the breakpoints left are deleted', async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugBreakpoints', {
      kind: 'abap',
      operation: 'setBreakpoints',
      breakpoints: BP,
    });
    const handle = handleOf(await answered(run.child, 1));
    run.child.call(2, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'end',
      state_handle: handle,
    });
    const endAnswer = await answered(run.child, 2);
    assert.notEqual(endAnswer.isError, true, textOf(endAnswer));
    // The end sends no stopListener: the breakpoints stay on the system.
    assert.equal(count(d.world.calls, 'stopListener'), 0);
    // The handle ended with the state.
    run.child.call(3, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'checkListener',
      state_handle: handle,
    });
    assert.equal(
      textOf(await answered(run.child, 3)),
      STATE_HANDLE_NOT_THE_RUNS_WORDS,
    );
    // A fresh session opens without a handle, and works.
    run.child.call(4, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'checkListener',
    });
    const reopened = await answered(run.child, 4);
    const fresh = handleOf(reopened);
    assert.notEqual(fresh, handle);
    run.child.call(5, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'checkListener',
      state_handle: fresh,
    });
    assert.notEqual((await answered(run.child, 5)).isError, true);
    // The new session changed nothing on the system; the ended one did:
    // its identity's listener is stopped, which deletes its breakpoints.
    run.child.done(0);
    const answer = await ended(run.started);
    assert.equal(answer.cleanup_failures, undefined);
    assert.equal(count(d.world.calls, 'stopListener'), 1);
    before(d.s.events, 'debugger stopListener', 'logoff main1');
  });

  it('a compact end with no new session: the run still deletes what the end left; a session that armed again stops its listener once', async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugBreakpoints', {
      kind: 'abap',
      operation: 'setBreakpoints',
      breakpoints: BP,
    });
    const handle = handleOf(await answered(run.child, 1));
    run.child.call(2, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'end',
      state_handle: handle,
    });
    await answered(run.child, 2);
    run.child.done(0);
    await ended(run.started);
    assert.equal(count(d.world.calls, 'stopListener'), 1);

    // The same identity armed again after the end: one stop covers both.
    const again = debugStand();
    const second = await running(again);
    for (const id of [1, 3]) {
      second.child.call(id, 'HandlerDebugBreakpoints', {
        kind: 'abap',
        operation: 'setBreakpoints',
        breakpoints: BP,
      });
      const armed = handleOf(await answered(second.child, id));
      if (id === 3) break;
      second.child.call(2, 'HandlerDebugSession', {
        kind: 'abap',
        operation: 'end',
        state_handle: armed,
      });
      await answered(second.child, 2);
    }
    second.child.done(0);
    await ended(second.started);
    assert.equal(count(again.world.calls, 'stopListener'), 1);
  });

  it("a compact listen SAP refuses leaves the holder's listener and breakpoints alone: no stop is sent for it", async () => {
    const d = debugStand();
    const run = await running(d);
    d.world.override.listen = async () => CONFLICT_409();
    run.child.call(1, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'listen',
      hold_seconds: 5,
    });
    const refused = await answered(run.child, 1);
    assert.equal(refused.isError, true);
    run.child.done(0);
    const answer = await ended(run.started);
    assert.equal(answer.cleanup_failures, undefined);
    assert.equal(count(d.world.calls, 'stopListener'), 0);
    assert.equal(
      d.world.calls.some((call) => call.startsWith('deleteBreakpoint')),
      false,
    );
    // Its own connection is closed all the same.
    assert.equal(d.world.closed.length, d.world.opened.length);
  });

  it('a refused compact listen after an arming: the cleanup the arming owes still runs', async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugBreakpoints', {
      kind: 'abap',
      operation: 'setBreakpoints',
      breakpoints: BP,
    });
    const handle = handleOf(await answered(run.child, 1));
    d.world.override.listen = async () => CONFLICT_409();
    run.child.call(2, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'listen',
      hold_seconds: 5,
      state_handle: handle,
    });
    assert.equal((await answered(run.child, 2)).isError, true);
    run.child.done(0);
    await ended(run.started);
    // As the model's stop: the arming owes the stopListener.
    assert.equal(count(d.world.calls, 'stopListener'), 1);
  });

  it("the host's shutdown sends nothing for the debugger: only the logoffs", async () => {
    const d = debugStand();
    const run = await running(d);
    await listening(d, run.child);
    const sent = d.world.calls.length;
    const opened = d.world.opened.length;
    d.s.owner.killAll();
    const answer = await ended(run.started);
    assert.equal(answer.state, 'stopped');
    assert.equal(answer.stopped_by, 'host_shutdown');
    assert.equal(d.world.calls.length, sent, d.world.calls.join(', '));
    assert.equal(d.world.opened.length, opened);
    assert.equal(d.world.closed.length, 0);
    assert.equal(answer.cleanup_notes, undefined);
    assert.equal(
      (answer.cleanup_failures ?? []).some((failure) =>
        failure.startsWith(DEBUGGER_NOT_ENDED_WORDS),
      ),
      false,
    );
    assert.ok(d.s.events.includes('logoff main1'));
  });

  for (const how of ['stop', 'session end', 'cancel'] as const) {
    it(`a sub-run waiting on a debuggee when its parent ends by ${how}: the sub-run's debugger is cleaned before the parent's connections are logged off`, async () => {
      const d = debugStand({
        entries: [...scriptRunEntries('all')],
        scriptNestingDepth: 1,
      });
      const parent = await running(d);
      parent.child.call(1, 'RunScript', { script: 'sub' });
      await until(() => d.s.runner.children.length === 2);
      const sub = d.s.runner.children[1];
      assert.ok(sub !== undefined);
      sub.ready();
      await until(() => sub.sent.some((sent) => sent.type === 'start'));
      const handle = await listening(d, sub);
      // The sub-run waits on a debuggee: a wait in flight, nothing caught.
      sub.call(2, 'DebugWait', { state_handle: handle, hold_seconds: 30 });
      await until(() => d.s.opened.length === 2);
      if (how === 'stop') {
        void d.s.owner.stop(parent.started.handle, d.s.runs, 'stop');
      } else if (how === 'session end') {
        void d.s.owner.cutSession(d.s.key, 'session_closed');
      } else parent.cancel();
      const answer = await ended(parent.started);
      assert.equal(answer.state, 'stopped');
      assert.equal(count(d.world.calls, 'stopListener'), 1);
      assert.equal(d.world.closed.length, d.world.opened.length);
      // The sub-run's own logoff (main2) and the parent's (main1): both
      // after the sub-run's debugger was ended.
      before(d.s.events, 'debugger stopListener', 'logoff main2');
      before(d.s.events, 'debugger close', 'logoff main2');
      before(d.s.events, 'debugger close', 'logoff main1');
      before(d.s.events, 'logoff main2', 'logoff main1');
    });
  }
});

describe("a run's cleanup sends the debugger what the model's DebugStop sends for the same state", () => {
  const ARM = { kind: 'abap', operation: 'setBreakpoints', breakpoints: BP };
  const LISTEN = { kind: 'abap', operation: 'listen', hold_seconds: 60 };

  /** The model's own session over a fake world of its own. */
  function model() {
    const world = fakeWorld();
    const abap = new DebugSession<string>(world.ports, {
      terminalId: 'T'.repeat(32),
      ideId: 'I'.repeat(32),
    }).bind('model');
    return { world, abap };
  }

  /** What the world was sent from `at` on. */
  const since = (world: World, at: number) => world.calls.slice(at);

  it('breakpoints armed, nothing listened: the stopListener, no delete by id', async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugBreakpoints', ARM);
    await answered(run.child, 1);
    const at = d.world.calls.length;
    run.child.done(0);
    assert.equal((await ended(run.started)).cleanup_failures, undefined);

    const m = model();
    await m.abap.setBreakpointsOnce({}, [
      { kind: 'statement', statement: 'WRITE' },
    ]);
    const from = m.world.calls.length;
    await m.abap.stop();
    assert.deepEqual(since(d.world, at), since(m.world, from));
    assert.deepEqual(since(d.world, at), ['stopListener']);
    before(d.s.events, 'debugger stopListener', 'logoff main1');
  });

  it('breakpoints armed and a listen SAP accepted: one stopListener', async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugBreakpoints', ARM);
    const handle = handleOf(await answered(run.child, 1));
    run.child.call(2, 'HandlerDebugSession', {
      ...LISTEN,
      state_handle: handle,
    });
    await until(() => d.world.polls.length === 1);
    d.world.polls[0]?.resolve(LISTEN_NOTHING());
    await answered(run.child, 2);
    const at = d.world.calls.length;
    run.child.done(0);
    assert.equal((await ended(run.started)).cleanup_failures, undefined);

    const m = model();
    await m.abap.setBreakpointsOnce({}, [
      { kind: 'statement', statement: 'WRITE' },
    ]);
    const listening = m.abap.listenOnce({}, 60, 'refuse');
    await until(() => m.world.polls.length === 1);
    m.world.polls[0]?.resolve(LISTEN_NOTHING());
    await listening;
    const from = m.world.calls.length;
    await m.abap.stop();
    assert.deepEqual(since(d.world, at), since(m.world, from));
    assert.deepEqual(since(d.world, at), ['stopListener']);
  });

  it('a listen SAP has not answered: the stopListener at once, which ends it', async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugSession', LISTEN);
    await until(() => d.world.polls.length === 1);
    const at = d.world.calls.length;
    void d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    assert.equal((await ended(run.started)).cleanup_failures, undefined);

    const m = model();
    void m.abap.listenOnce({}, 60, 'refuse');
    await until(() => m.world.polls.length === 1);
    const from = m.world.calls.length;
    await m.abap.stop();
    assert.deepEqual(since(d.world, at), since(m.world, from));
    assert.deepEqual(since(d.world, at), ['stopListener']);
  });

  it('a listen SAP refused, nothing armed: nothing is sent', async () => {
    const d = debugStand();
    const run = await running(d);
    d.world.override.listen = async () => CONFLICT_409();
    run.child.call(1, 'HandlerDebugSession', LISTEN);
    assert.equal((await answered(run.child, 1)).isError, true);
    const at = d.world.calls.length;
    run.child.done(0);
    assert.equal((await ended(run.started)).cleanup_failures, undefined);

    const m = model();
    m.world.override.listen = async () => CONFLICT_409();
    await m.abap.listenOnce({}, 60, 'refuse').catch(() => undefined);
    const from = m.world.calls.length;
    await m.abap.stop();
    assert.deepEqual(since(d.world, at), since(m.world, from));
    assert.deepEqual(since(d.world, at), []);
  });

  it('the stopListener fails: the breakpoints are deleted by id, and the failure is reported', async () => {
    const failing = (world: World) => {
      world.override.stopListener = async () => {
        world.calls.push('stopListener');
        return refusedResponse('listener busy');
      };
    };
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugBreakpoints', ARM);
    await answered(run.child, 1);
    failing(d.world);
    const at = d.world.calls.length;
    run.child.done(0);
    const answer = await ended(run.started);
    assert.equal(answer.cleanup_failures?.length, 1);
    assert.ok(
      (answer.cleanup_failures?.[0] ?? '').startsWith(DEBUGGER_NOT_ENDED_WORDS),
    );

    const m = model();
    await m.abap.setBreakpointsOnce({}, [
      { kind: 'statement', statement: 'WRITE' },
    ]);
    failing(m.world);
    const from = m.world.calls.length;
    await m.abap.stop().catch(() => undefined);
    assert.deepEqual(since(d.world, at), since(m.world, from));
    assert.deepEqual(since(d.world, at), [
      'stopListener',
      'deleteBreakpoint:ID1',
    ]);
  });
});

describe("races at the run's end", () => {
  const LISTEN = { kind: 'abap', operation: 'listen', hold_seconds: 60 };
  const ARM = { kind: 'abap', operation: 'setBreakpoints', breakpoints: BP };

  /** A run whose compact listen is held by the case: SAP has not answered it. */
  async function listenHeld(d: DebugStand, armedFirst = false) {
    const run = await running(d);
    let id = 0;
    let handle: string | undefined;
    if (armedFirst) {
      id += 1;
      run.child.call(id, 'HandlerDebugBreakpoints', ARM);
      handle = handleOf(await answered(run.child, id));
    }
    const answer = deferred<unknown>();
    d.world.override.listen = () => {
      d.world.calls.push('listen');
      return answer.promise;
    };
    run.child.call(id + 1, 'HandlerDebugSession', {
      ...LISTEN,
      ...(handle !== undefined ? { state_handle: handle } : {}),
    });
    await until(() => d.world.calls.includes('listen'));
    return { run, answer };
  }

  it("a stop while a compact listen is unanswered sends the stopListener at once, as the model's stop does; a 409 that comes after it changes nothing", async () => {
    const d = debugStand();
    const { run, answer } = await listenHeld(d);
    void d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    // The race accepted for the model (2026-10-12) holds for a run: the
    // stop is the SAP user's, whoever of that user listens.
    await until(() => count(d.world.calls, 'stopListener') === 1);
    assert.equal(d.s.events.includes('logoff main1'), false);
    answer.resolve(CONFLICT_409());
    const ended_ = await ended(run.started);
    assert.equal(ended_.cleanup_failures, undefined);
    assert.equal(count(d.world.calls, 'stopListener'), 1);
    assert.equal(d.world.closed.length, d.world.opened.length);
    before(d.s.events, 'debugger stopListener', 'logoff main1');
    before(d.s.events, 'debugger close', 'logoff main1');
  });

  it("the unanswered listen answers empty to the stop: the run's logoff waits for that answer", async () => {
    const d = debugStand();
    const { run, answer } = await listenHeld(d);
    void d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    await until(() => count(d.world.calls, 'stopListener') === 1);
    await turns(40);
    assert.equal(d.s.events.includes('logoff main1'), false);
    answer.resolve(LISTEN_NOTHING());
    const ended_ = await ended(run.started);
    assert.equal(ended_.cleanup_failures, undefined);
    assert.equal(count(d.world.calls, 'stopListener'), 1);
    before(d.s.events, 'debugger stopListener', 'logoff main1');
  });

  it('the unanswered listen answers the stop with a catch: the debuggee is attached and released after the stop of the listener', async () => {
    const d = debugStand();
    const { run, answer } = await listenHeld(d);
    void d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    await until(() => count(d.world.calls, 'stopListener') === 1);
    answer.resolve(LISTEN_CATCH());
    const ended_ = await ended(run.started);
    assert.equal(ended_.cleanup_failures, undefined);
    const stopAt = d.world.calls.indexOf('stopListener');
    const attachAt = d.world.calls.findIndex((c) => c.startsWith('attach:'));
    const releaseAt = d.world.calls.findIndex((c) =>
      c.startsWith('step:stepContinue'),
    );
    assert.ok(stopAt >= 0, d.world.calls.join(', '));
    assert.ok(attachAt > stopAt, d.world.calls.join(', '));
    assert.ok(releaseAt > attachAt, d.world.calls.join(', '));
    assert.equal(d.world.closed.length, d.world.opened.length);
    before(d.s.events, 'debugger step', 'logoff main1');
  });

  it("a compact end, then the script's own stopListener, then an end: nothing is owed — the run's exit sends no second stop", async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugBreakpoints', ARM);
    const first = handleOf(await answered(run.child, 1));
    run.child.call(2, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'end',
      state_handle: first,
    });
    await answered(run.child, 2);
    run.child.call(3, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'stopListener',
    });
    const second = handleOf(await answered(run.child, 3));
    assert.equal(count(d.world.calls, 'stopListener'), 1);
    run.child.call(4, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'end',
      state_handle: second,
    });
    await answered(run.child, 4);
    run.child.done(0);
    await ended(run.started);
    assert.equal(count(d.world.calls, 'stopListener'), 1);
  });

  it('a compact AMDP session with a debuggee at a break: the debuggee is deleted before the stop, before the logoff', async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugSession', {
      kind: 'amdp',
      operation: 'start',
    });
    const handle = handleOf(await answered(run.child, 1));
    run.child.call(2, 'HandlerDebugSession', {
      kind: 'amdp',
      operation: 'getEvents',
      state_handle: handle,
    });
    await until(() => d.amdp.reads.length === 1);
    d.amdp.reads[0]?.resolve(AMDP_BREAK);
    assert.notEqual((await answered(run.child, 2)).isError, true);
    run.child.done(0);
    const ended_ = await ended(run.started);
    assert.equal(ended_.cleanup_failures, undefined);
    assert.ok(d.amdp.calls.includes('delete:D1'), d.amdp.calls.join(', '));
    assert.ok(
      d.amdp.calls.indexOf('delete:D1') < d.amdp.calls.indexOf('stop'),
      d.amdp.calls.join(', '),
    );
    before(d.s.events, 'amdp stop', 'logoff main1');
  });

  it("a compact AMDP debuggee at a break after the script's own stop is still deleted by the cleanup", async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugSession', {
      kind: 'amdp',
      operation: 'start',
    });
    const handle = handleOf(await answered(run.child, 1));
    run.child.call(2, 'HandlerDebugSession', {
      kind: 'amdp',
      operation: 'getEvents',
      state_handle: handle,
    });
    await until(() => d.amdp.reads.length === 1);
    d.amdp.reads[0]?.resolve(AMDP_BREAK);
    assert.notEqual((await answered(run.child, 2)).isError, true);
    run.child.call(3, 'HandlerDebugSession', {
      kind: 'amdp',
      operation: 'stop',
      state_handle: handle,
    });
    const stopped = await answered(run.child, 3);
    assert.notEqual(stopped.isError, true, textOf(stopped));
    assert.equal(d.amdp.calls.includes('delete:D1'), false);
    run.child.done(0);
    const ended_ = await ended(run.started);
    assert.equal(ended_.cleanup_failures, undefined);
    // SAP's stop alone leaves a suspended debuggee held.
    assert.equal(count(d.amdp.calls, 'delete:D1'), 1, d.amdp.calls.join(', '));
    assert.equal(count(d.amdp.calls, 'stop'), 1, d.amdp.calls.join(', '));
    before(d.s.events, 'amdp delete:D1', 'logoff main1');
  });

  it('a compact AMDP debuggee the script continued or deleted is not deleted by the cleanup', async () => {
    for (const operation of ['stepContinue', 'deleteDebuggee'] as const) {
      const d = debugStand();
      const run = await running(d);
      run.child.call(1, 'HandlerDebugSession', {
        kind: 'amdp',
        operation: 'start',
      });
      const handle = handleOf(await answered(run.child, 1));
      run.child.call(2, 'HandlerDebugSession', {
        kind: 'amdp',
        operation: 'getEvents',
        state_handle: handle,
      });
      await until(() => d.amdp.reads.length === 1);
      d.amdp.reads[0]?.resolve(AMDP_BREAK);
      await answered(run.child, 2);
      run.child.call(
        3,
        operation === 'stepContinue'
          ? 'HandlerDebugStep'
          : 'HandlerDebugSession',
        { kind: 'amdp', operation, debuggee_id: 'D1', state_handle: handle },
      );
      const moved = await answered(run.child, 3);
      assert.notEqual(moved.isError, true, textOf(moved));
      const deletes = count(d.amdp.calls, 'delete:D1');
      run.child.done(0);
      await ended(run.started);
      assert.equal(count(d.amdp.calls, 'delete:D1'), deletes, operation);
      assert.ok(d.amdp.calls.includes('stop'));
    }
  });

  it('debugger work queued behind a held request when the run stops is not sent once that request answers', async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugBreakpoints', ARM);
    const handle = handleOf(await answered(run.child, 1));
    const held = deferred();
    d.world.override.checkListener = async () => {
      d.world.calls.push('checkListener');
      await held.promise;
      return okResponse(undefined);
    };
    run.child.call(2, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'checkListener',
      state_handle: handle,
    });
    await until(() => d.world.calls.includes('checkListener'));
    // On the run's other session: queued in the debug session behind it.
    run.child.call(
      3,
      'HandlerDebugBreakpoints',
      { ...ARM, state_handle: handle },
      [],
      1,
    );
    await until(() => d.s.opened.length === 2);
    await turns(40);
    const armings = () =>
      d.world.calls.filter((call) => call.startsWith('setBreakpoints')).length;
    assert.equal(armings(), 1);
    void d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    await turns(40);
    held.resolve();
    const ended_ = await ended(run.started);
    assert.equal(ended_.cleanup_failures, undefined);
    assert.equal(armings(), 1, d.world.calls.join(', '));
    assert.equal(count(d.world.calls, 'stopListener'), 1);
  });

  it("the owner's killAll while the cleanup of a run that holds a caught debuggee is under way: no connection is opened and no debugger request is sent", async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'listen',
      hold_seconds: 60,
    });
    await until(() => d.world.polls.length === 1);
    d.world.polls[0]?.resolve(LISTEN_CATCH());
    assert.notEqual((await answered(run.child, 1)).isError, true);
    const held = deferred();
    d.world.override.stopListener = async () => {
      d.world.calls.push('stopListener');
      await held.promise;
      return okResponse(undefined);
    };
    void d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    await until(() => d.world.calls.includes('stopListener'));
    d.s.owner.killAll();
    const sent = d.world.calls.length;
    const opened = d.world.opened.length;
    held.resolve();
    await ended(run.started);
    await turns(40);
    // The release of the caught debuggee would take a connection of its
    // own: none is opened once the shutdown began, and nothing is sent.
    assert.equal(d.world.opened.length, opened);
    assert.equal(d.world.calls.length, sent, d.world.calls.join(', '));
    assert.ok(d.s.events.includes('logoff main1'));
  });

  it("a cleanup under way when the host's shutdown begins sends nothing more", async () => {
    const d = debugStand();
    const run = await running(d);
    await listening(d, run.child);
    const held = deferred();
    d.world.override.stopListener = async () => {
      d.world.calls.push('stopListener');
      await held.promise;
      return refusedResponse('listener busy');
    };
    void d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    await until(() => d.world.calls.includes('stopListener'));
    d.s.owner.killAll();
    const sent = d.world.calls.length;
    held.resolve();
    await ended(run.started);
    await turns(40);
    // The delete by id that follows a failed stop is not sent any more.
    assert.equal(d.world.calls.length, sent, d.world.calls.join(', '));
  });
});

describe("what the run's cleanup releases, and what the run refuses from its latch on", () => {
  const ARM = { kind: 'abap', operation: 'setBreakpoints', breakpoints: BP };

  it('a catch a listen delivered just before the stop is attached and released by the cleanup', async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'listen',
      hold_seconds: 60,
    });
    await until(() => d.world.polls.length === 1);
    d.world.polls[0]?.resolve(LISTEN_CATCH());
    assert.notEqual((await answered(run.child, 1)).isError, true);
    void d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    const answer = await ended(run.started);
    assert.equal(answer.cleanup_failures, undefined);
    const stopAt = d.world.calls.indexOf('stopListener');
    const attachAt = d.world.calls.findIndex((c) => c.startsWith('attach:'));
    assert.ok(stopAt >= 0 && attachAt > stopAt, d.world.calls.join(', '));
    assert.ok(
      d.world.calls.some((c) => c.startsWith('step:stepContinue')),
      d.world.calls.join(', '),
    );
    assert.equal(d.world.closed.length, d.world.opened.length);
  });

  it('a catch the script attached itself is not attached again', async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'listen',
      hold_seconds: 60,
    });
    await until(() => d.world.polls.length === 1);
    d.world.polls[0]?.resolve(LISTEN_CATCH());
    const caught = await answered(run.child, 1);
    const handle = handleOf(caught);
    const debuggee = documentOf(caught).debuggee_id;
    assert.ok(typeof debuggee === 'string');
    run.child.call(2, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'attach',
      debuggee_id: debuggee,
      state_handle: handle,
    });
    assert.notEqual((await answered(run.child, 2)).isError, true);
    run.child.done(0);
    await ended(run.started);
    assert.equal(
      d.world.calls.filter((c) => c.startsWith('attach:')).length,
      1,
      d.world.calls.join(', '),
    );
  });

  it("two listens at once, the first refused and the second accepted: the second's listener is still stopped", async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'checkListener',
    });
    const handle = handleOf(await answered(run.child, 1));
    const answers: Array<ReturnType<typeof deferred<unknown>>> = [];
    d.world.override.listen = () => {
      const answer = deferred<unknown>();
      answers.push(answer);
      return answer.promise;
    };
    for (const [id, session] of [
      [2, 0],
      [3, 1],
    ] as const) {
      run.child.call(
        id,
        'HandlerDebugSession',
        {
          kind: 'abap',
          operation: 'listen',
          hold_seconds: 60,
          state_handle: handle,
        },
        [],
        session,
      );
      await until(() => answers.length === id - 1);
    }
    answers[0]?.resolve(CONFLICT_409());
    assert.equal((await answered(run.child, 2)).isError, true);
    answers[1]?.resolve(LISTEN_NOTHING());
    assert.notEqual((await answered(run.child, 3)).isError, true);
    run.child.done(0);
    await ended(run.started);
    assert.equal(count(d.world.calls, 'stopListener'), 1);
  });

  it('a compact AMDP break that arrives before the acknowledgment of the step before it is still deleted', async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugSession', {
      kind: 'amdp',
      operation: 'start',
    });
    const handle = handleOf(await answered(run.child, 1));
    run.child.call(2, 'HandlerDebugSession', {
      kind: 'amdp',
      operation: 'getEvents',
      state_handle: handle,
    });
    await until(() => d.amdp.reads.length === 1);
    d.amdp.reads[0]?.resolve(AMDP_BREAK);
    await answered(run.child, 2);
    // The next event read is out, then the step, its acknowledgment held;
    // the read answers the next break first.
    run.child.call(
      3,
      'HandlerDebugSession',
      { kind: 'amdp', operation: 'getEvents', state_handle: handle },
      [],
      1,
    );
    await until(() => d.amdp.reads.length === 2);
    const acknowledged = deferred();
    d.amdp.hold.step = acknowledged.promise;
    run.child.call(4, 'HandlerDebugStep', {
      kind: 'amdp',
      operation: 'stepContinue',
      debuggee_id: 'D1',
      state_handle: handle,
    });
    await until(() => d.amdp.calls.some((call) => call.startsWith('step:D1')));
    d.amdp.reads[1]?.resolve(AMDP_BREAK);
    await answered(run.child, 3);
    acknowledged.resolve();
    await answered(run.child, 4);
    run.child.done(0);
    await ended(run.started);
    assert.ok(
      d.amdp.calls.indexOf('delete:D1') >= 0 &&
        d.amdp.calls.indexOf('delete:D1') < d.amdp.calls.indexOf('stop'),
      d.amdp.calls.join(', '),
    );
  });

  it("from the run's latch on no queued debugger work is sent, while the run still joins its sub-run", async () => {
    const d = debugStand({
      entries: [...scriptRunEntries('all')],
      scriptNestingDepth: 1,
      parallelCalls: 3,
    });
    const run = await running(d);
    run.child.call(1, 'HandlerDebugBreakpoints', ARM);
    const handle = handleOf(await answered(run.child, 1));
    const held = deferred();
    d.world.override.checkListener = async () => {
      d.world.calls.push('checkListener');
      await held.promise;
      return okResponse(undefined);
    };
    run.child.call(2, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'checkListener',
      state_handle: handle,
    });
    await until(() => d.world.calls.includes('checkListener'));
    // Queued behind it, on the run's other session.
    run.child.call(
      3,
      'HandlerDebugBreakpoints',
      { ...ARM, state_handle: handle },
      [],
      1,
    );
    await until(() => d.s.opened.length === 2);
    await turns(40);
    const armings = () =>
      d.world.calls.filter((call) => call.startsWith('setBreakpoints')).length;
    assert.equal(armings(), 1);
    // A sub-run whose process takes a while to end keeps the run joining.
    run.child.call(4, 'RunScript', { script: 'sub' }, [], 2);
    await until(() => d.s.runner.children.length === 2);
    const sub = d.s.runner.children[1];
    assert.ok(sub !== undefined);
    sub.ready();
    await until(() => sub.sent.some((sent) => sent.type === 'start'));
    sub.windowsKill = true;
    // Stopped, and the held request answered in the same tick: the queued
    // arming's turn comes before the run's cleanup reaches its debugger.
    const stopping = d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    held.resolve();
    await stopping;
    assert.equal(armings(), 1, d.world.calls.join(', '));
  });
});

describe("no target is launched for the run's debugger from its latch on", () => {
  /**
   * A stand whose debugger ports hold the stateless open a target's run
   * takes, and record each launch.
   */
  function launching() {
    const held = deferred();
    const launched: string[] = [];
    const d = debugStand({
      entries: [...scriptRunEntries('all')],
      scriptNestingDepth: 1,
      parallelCalls: 3,
      ports: ({ world, events, amdp }) => {
        const abap = abapPorts(world, events);
        return {
          abap: {
            ...abap,
            openConnection: async (origin, session) => {
              if (session === 'stateless') await held.promise;
              return abap.openConnection(origin, session);
            },
            run: async () => {
              launched.push('abap');
              return { ok: true, output: '' };
            },
          },
          amdp: {
            ...amdp.ports,
            openConnection: async (origin, session) => {
              if (session === 'stateless') await held.promise;
              return amdp.ports.openConnection(origin, session);
            },
            run: async () => {
              launched.push('amdp');
              return { ok: true, output: '' };
            },
          },
        };
      },
    });
    return { d, held, launched };
  }

  /** A sub-run whose process takes a while to end keeps the run joining after its latch. */
  async function joining(d: DebugStand, child: FakeChild, id: number) {
    child.call(id, 'RunScript', { script: 'sub' }, [], 2);
    await until(() => d.s.runner.children.length === 2);
    const sub = d.s.runner.children[1];
    assert.ok(sub !== undefined);
    sub.ready();
    await until(() => sub.sent.some((sent) => sent.type === 'start'));
    sub.windowsKill = true;
  }

  it("an ABAP start's run whose connection opens after the latch is not launched", async () => {
    const { d, held, launched } = launching();
    const run = await running(d);
    run.child.call(1, 'DebugStartListener', {
      breakpoints: BP,
      run: { kind: 'class', name: 'zcl_probe' },
    });
    await until(() => d.world.polls.length === 1);
    d.world.polls[0]?.resolve(LISTEN_NOTHING());
    handleOf(await answered(run.child, 1));
    await joining(d, run.child, 2);
    // Latched, and the open answered in the same tick: the run's turn
    // comes before the cleanup reaches the debugger.
    const stopping = d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    held.resolve();
    await stopping;
    await ended(run.started);
    assert.deepEqual(launched, []);
  });

  it("an AMDP start's run whose connection opens after the latch is not launched", async () => {
    const { d, held, launched } = launching();
    const run = await running(d);
    run.child.call(1, 'AmdpDebugStart', {
      breakpoints: [{ class_name: 'ZCL_A', line: 14 }],
      run: { kind: 'class', name: 'zcl_probe' },
    });
    await until(() => d.amdp.reads.length === 1);
    d.amdp.reads[0]?.resolve(AMDP_SYNCED('Q1'));
    handleOf(await answered(run.child, 1));
    await joining(d, run.child, 2);
    const stopping = d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    held.resolve();
    await stopping;
    await ended(run.started);
    assert.deepEqual(launched, []);
  });
});

describe('what the run knew held when a call that would have worked it never did', () => {
  it("a core listener's catch whose attach connection is still opening when the run stops is attached and released by the cleanup", async () => {
    const hold = { next: false };
    let pending = 0;
    const d = debugStand({
      ports: ({ world, events, amdp }) => {
        const abap = abapPorts(world, events);
        return {
          abap: {
            ...abap,
            openConnection: async (origin, session) => {
              if (hold.next) {
                // This open alone never answers: the automatic attach's.
                hold.next = false;
                pending += 1;
                await deferred().promise;
              }
              return abap.openConnection(origin, session);
            },
          },
          amdp: amdp.ports,
        };
      },
    });
    const run = await running(d);
    await listening(d, run.child);
    hold.next = true;
    d.world.polls[1]?.resolve(LISTEN_CATCH());
    await until(() => pending === 1);
    void d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    const answer = await ended(run.started);
    assert.equal(answer.cleanup_failures, undefined);
    const stopAt = d.world.calls.indexOf('stopListener');
    const attachAt = d.world.calls.findIndex((c) => c.startsWith('attach:'));
    assert.ok(stopAt >= 0 && attachAt > stopAt, d.world.calls.join(', '));
    assert.ok(
      d.world.calls.some((c) => c.startsWith('step:stepContinue')),
      d.world.calls.join(', '),
    );
    before(d.s.events, 'debugger step', 'logoff main1');
  });

  /** A compact AMDP session with D1 at a break, stopped by the script itself. */
  async function stoppedAtBreak(d: DebugStand) {
    const run = await running(d);
    run.child.call(1, 'HandlerDebugSession', {
      kind: 'amdp',
      operation: 'start',
    });
    const handle = handleOf(await answered(run.child, 1));
    run.child.call(2, 'HandlerDebugSession', {
      kind: 'amdp',
      operation: 'getEvents',
      state_handle: handle,
    });
    await until(() => d.amdp.reads.length === 1);
    d.amdp.reads[0]?.resolve(AMDP_BREAK);
    assert.notEqual((await answered(run.child, 2)).isError, true);
    run.child.call(3, 'HandlerDebugSession', {
      kind: 'amdp',
      operation: 'stop',
      state_handle: handle,
    });
    assert.notEqual((await answered(run.child, 3)).isError, true);
    assert.equal(d.amdp.calls.includes('delete:D1'), false);
    return { run, handle };
  }

  it("a compact AMDP end after the script's own stop: the debuggee left at a break is deleted before the end's logoffs", async () => {
    const d = debugStand();
    const { run, handle } = await stoppedAtBreak(d);
    run.child.call(4, 'HandlerDebugSession', {
      kind: 'amdp',
      operation: 'end',
      state_handle: handle,
    });
    const ended_ = await answered(run.child, 4);
    assert.notEqual(ended_.isError, true, textOf(ended_));
    run.child.done(0);
    const answer = await ended(run.started);
    assert.equal(answer.cleanup_failures, undefined);
    assert.equal(count(d.amdp.calls, 'delete:D1'), 1, d.amdp.calls.join(', '));
    before(d.s.events, 'amdp delete:D1', 'amdp close');
  });

  it('a compact AMDP restart whose connection cannot be opened: the debuggee the stopped session left at a break is still deleted by the cleanup', async () => {
    const fail = { opens: false };
    const d = debugStand({
      ports: ({ world, events, amdp }) => ({
        abap: abapPorts(world, events),
        amdp: {
          ...amdp.ports,
          openConnection: async (origin, session) => {
            if (fail.opens) throw new Error('no connection');
            return amdp.ports.openConnection(origin, session);
          },
        },
      }),
    });
    const { run, handle } = await stoppedAtBreak(d);
    fail.opens = true;
    run.child.call(4, 'HandlerDebugSession', {
      kind: 'amdp',
      operation: 'start',
      state_handle: handle,
    });
    assert.equal((await answered(run.child, 4)).isError, true);
    fail.opens = false;
    run.child.done(0);
    const answer = await ended(run.started);
    assert.equal(answer.cleanup_failures, undefined);
    assert.equal(count(d.amdp.calls, 'delete:D1'), 1, d.amdp.calls.join(', '));
    before(d.s.events, 'amdp delete:D1', 'logoff main1');
  });
});

describe('an AMDP session at a break when the run ends: what else is in flight', () => {
  /** A run whose core AMDP session stands at a break of D1, its event read open. */
  async function atBreak(d: DebugStand) {
    const run = await running(d);
    run.child.call(1, 'AmdpDebugStart', {
      breakpoints: [{ class_name: 'ZCL_A', line: 14 }],
    });
    await until(() => d.amdp.reads.length === 1);
    d.amdp.reads[0]?.resolve(AMDP_SYNCED('Q1'));
    const handle = handleOf(await answered(run.child, 1));
    await until(() => d.amdp.reads.length === 2);
    d.amdp.reads[1]?.resolve(AMDP_BREAK);
    await until(() => d.amdp.reads.length === 3);
    return { run, handle };
  }

  it("the script's own AmdpDebugStop already cancelled the debuggee and waits for its end: the run's cleanup sends the stop without that end", async () => {
    const d = debugStand();
    const { run, handle } = await atBreak(d);
    run.child.call(2, 'AmdpDebugStop', { state_handle: handle });
    await until(() => d.amdp.calls.includes('delete:D1'));
    // The script's stop waits, as the model's: no stop yet.
    await turns(40);
    assert.equal(d.amdp.calls.includes('stop'), false);
    void d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    const answer = await ended(run.started);
    assert.equal(answer.cleanup_failures, undefined);
    assert.equal(count(d.amdp.calls, 'delete:D1'), 1);
    assert.equal(count(d.amdp.calls, 'stop'), 1);
    assert.equal(d.amdp.reads.length, 3);
    before(d.s.events, 'amdp stop', 'logoff main1');
  });

  it('a cancel of one debuggee acknowledged after another broke leaves that other on record: the cleanup deletes it', async () => {
    const d = debugStand();
    const { run, handle } = await atBreak(d);
    const acknowledged = deferred<void>();
    d.amdp.hold.cancel = acknowledged.promise;
    run.child.call(2, 'AmdpDebugCancel', { state_handle: handle });
    await until(() => d.amdp.calls.includes('delete:D1'));
    // While the cancel of D1 is unanswered, D2 breaks.
    d.amdp.reads[2]?.resolve(amdpBreak('D2'));
    await until(() => d.amdp.reads.length === 4);
    acknowledged.resolve();
    d.amdp.hold.cancel = Promise.resolve();
    assert.notEqual((await answered(run.child, 2)).isError, true);
    run.child.done(0);
    const answer = await ended(run.started);
    assert.equal(answer.cleanup_failures, undefined);
    assert.equal(count(d.amdp.calls, 'delete:D2'), 1, d.amdp.calls.join(', '));
    before(d.s.events, 'amdp delete:D2', 'amdp stop');
  });

  it('a compact AMDP session whose event read stays open past the stop: the debuggee known at a break is deleted, the stop sent, and the run logs off and answers', async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugSession', {
      kind: 'amdp',
      operation: 'start',
    });
    const handle = handleOf(await answered(run.child, 1));
    const events = {
      kind: 'amdp',
      operation: 'getEvents',
      state_handle: handle,
    };
    run.child.call(2, 'HandlerDebugSession', events);
    await until(() => d.amdp.reads.length === 1);
    d.amdp.reads[0]?.resolve(AMDP_BREAK);
    assert.notEqual((await answered(run.child, 2)).isError, true);
    // A second read, which nothing answers — not the stop either.
    run.child.call(3, 'HandlerDebugSession', events, [], 1);
    await until(() => d.amdp.reads.length === 2);
    d.amdp.hold.stopWakes = false;
    const at = d.amdp.calls.length;
    void d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    const answer = await ended(run.started);
    assert.equal(answer.state, 'stopped');
    assert.equal(answer.cleanup_failures, undefined);
    assert.deepEqual(d.amdp.calls.slice(at), ['delete:D1', 'stop']);
    before(d.s.events, 'amdp stop', 'logoff main1');
  });

  it("after the owner's killAll no event read is sent, while the run still joins its sub-run", async () => {
    const d = debugStand({
      entries: [...scriptRunEntries('all')],
      scriptNestingDepth: 1,
      parallelCalls: 3,
    });
    const { run } = await atBreak(d);
    // A sub-run whose process takes a while to end keeps the run joining.
    run.child.call(2, 'RunScript', { script: 'sub' }, [], 2);
    await until(() => d.s.runner.children.length === 2);
    const sub = d.s.runner.children[1];
    assert.ok(sub !== undefined);
    sub.ready();
    await until(() => sub.sent.some((sent) => sent.type === 'start'));
    sub.windowsKill = true;
    d.s.owner.killAll();
    // The read sent before the shutdown answers; no other follows it.
    d.amdp.reads[2]?.resolve(AMDP_SYNCED('Q1'));
    await turns(40);
    assert.equal(d.amdp.reads.length, 3);
    assert.deepEqual(
      d.amdp.calls.filter((call) => call !== 'start' && call !== 'sync'),
      [],
    );
  });
});

describe("what a run's listens answered, read once", () => {
  const CHECK = { kind: 'abap', operation: 'checkListener' };
  const LISTEN = { kind: 'abap', operation: 'listen', hold_seconds: 60 };
  const stops = (d: DebugStand) => count(d.world.calls, 'stopListener');

  /** A run with a debug state and listens the case answers one by one. */
  async function withListens(d: DebugStand) {
    const run = await running(d);
    run.child.call(1, 'HandlerDebugSession', CHECK);
    const handle = handleOf(await answered(run.child, 1));
    const answers: Array<ReturnType<typeof deferred<unknown>>> = [];
    d.world.override.listen = () => {
      d.world.calls.push('listen');
      const answer = deferred<unknown>();
      answers.push(answer);
      return answer.promise;
    };
    return { run, handle, answers };
  }

  it("a listen's empty answer that arrives after the script's own stopListener resurrects no stop", async () => {
    const d = debugStand();
    const { run, handle, answers } = await withListens(d);
    run.child.call(2, 'HandlerDebugSession', {
      ...LISTEN,
      state_handle: handle,
    });
    await until(() => answers.length === 1);
    d.world.override.stopListener = async () => {
      d.world.calls.push('stopListener');
      return okResponse(undefined);
    };
    run.child.call(
      3,
      'HandlerDebugSession',
      { kind: 'abap', operation: 'stopListener', state_handle: handle },
      [],
      1,
    );
    assert.notEqual((await answered(run.child, 3)).isError, true);
    assert.equal(stops(d), 1);
    // The stopped listen answers empty, late.
    answers[0]?.resolve(LISTEN_NOTHING());
    await answered(run.child, 2);
    run.child.done(0);
    await ended(run.started);
    assert.equal(stops(d), 1, d.world.calls.join(', '));
  });

  it('a catch delivered and not attached survives a compact end: the exit attaches and releases it', async () => {
    const d = debugStand();
    const { run, handle, answers } = await withListens(d);
    run.child.call(2, 'HandlerDebugSession', {
      ...LISTEN,
      state_handle: handle,
    });
    await until(() => answers.length === 1);
    answers[0]?.resolve(LISTEN_CATCH());
    assert.notEqual((await answered(run.child, 2)).isError, true);
    run.child.call(3, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'end',
      state_handle: handle,
    });
    await answered(run.child, 3);
    run.child.done(0);
    const answer = await ended(run.started);
    assert.equal(answer.cleanup_failures, undefined);
    assert.ok(
      d.world.calls.some((call) => call.startsWith('attach:')),
      d.world.calls.join(', '),
    );
    assert.ok(
      d.world.calls.some((call) => call.startsWith('step:stepContinue')),
    );
    assert.equal(d.world.closed.length, d.world.opened.length);
  });

  it('a delivered catch whose attach SAP refuses at the exit is a cleanup failure, never passed over', async () => {
    const d = debugStand();
    const { run, handle, answers } = await withListens(d);
    run.child.call(2, 'HandlerDebugSession', {
      ...LISTEN,
      state_handle: handle,
    });
    await until(() => answers.length === 1);
    answers[0]?.resolve(LISTEN_CATCH());
    await answered(run.child, 2);
    d.world.attachAnswers.push(async () => NOT_AUTHORIZED());
    run.child.done(0);
    const answer = await ended(run.started);
    assert.equal(answer.cleanup_failures?.length, 1);
    assert.ok(
      (answer.cleanup_failures?.[0] ?? '').includes('attach a debuggee caught'),
      answer.cleanup_failures?.[0],
    );
  });

  it('AMDP: a break of another debuggee while a step is answered leaves the stepped one resumed — only the one at a break is deleted', async () => {
    const d = debugStand();
    const run = await running(d);
    run.child.call(1, 'HandlerDebugSession', {
      kind: 'amdp',
      operation: 'start',
    });
    const handle = handleOf(await answered(run.child, 1));
    const events = {
      kind: 'amdp',
      operation: 'getEvents',
      state_handle: handle,
    };
    run.child.call(2, 'HandlerDebugSession', events);
    await until(() => d.amdp.reads.length === 1);
    d.amdp.reads[0]?.resolve(AMDP_BREAK);
    await answered(run.child, 2);
    run.child.call(3, 'HandlerDebugSession', events, [], 1);
    await until(() => d.amdp.reads.length === 2);
    const acknowledged = deferred();
    d.amdp.hold.step = acknowledged.promise;
    run.child.call(4, 'HandlerDebugStep', {
      kind: 'amdp',
      operation: 'stepContinue',
      debuggee_id: 'D1',
      state_handle: handle,
    });
    await until(() => d.amdp.calls.some((call) => call.startsWith('step:D1')));
    d.amdp.reads[1]?.resolve(amdpBreak('D2'));
    await answered(run.child, 3);
    acknowledged.resolve();
    await answered(run.child, 4);
    run.child.done(0);
    await ended(run.started);
    assert.equal(count(d.amdp.calls, 'delete:D1'), 0, d.amdp.calls.join(', '));
    assert.equal(count(d.amdp.calls, 'delete:D2'), 1, d.amdp.calls.join(', '));
  });
});

describe("the cleanup's own connection (the live debugger ports)", () => {
  /** The live ports' connections, the fakes' debugger clients on them. */
  const livePorts = (parts: { world: World; events: string[] }) => {
    const live = liveDebugPorts();
    const fake = abapPorts(parts.world, parts.events);
    return {
      abap: {
        ...live,
        abapDebugger: fake.abapDebugger,
        requestUser: fake.requestUser,
      },
      amdp: liveAmdpPorts(),
    };
  };

  /** A compact listen in flight on the run: one polling connection, no control one. */
  async function pollingOnly(d: DebugStand) {
    const run = await running(d);
    run.child.call(1, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'listen',
      hold_seconds: 60,
    });
    await until(() => d.world.polls.length === 1);
    assert.equal(count(d.s.events, 'logoff long'), 0);
    return run;
  }

  it('after the stop, the control connection the debugger stop needs is opened, owned by the run, used and logged off before the run', async () => {
    const d = debugStand({ ports: livePorts });
    const run = await pollingOnly(d);
    void d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    await turns(40);
    // The listen's hold ends: SAP answers it empty.
    d.world.polls[0]?.resolve(LISTEN_NOTHING());
    const answer = await ended(run.started);
    assert.equal(answer.state, 'stopped');
    assert.equal(answer.cleanup_failures, undefined);
    assert.equal(count(d.world.calls, 'stopListener'), 1);
    // The polling connection and the control one opened for the cleanup.
    assert.equal(count(d.s.events, 'logoff long'), 2);
    before(d.s.events, 'debugger stopListener', 'logoff main1');
    before(d.s.events, 'logoff long', 'logoff main1');
  });

  it('an ordinary open of the stopped run stays refused while its cleanup holds the permit', async () => {
    const gate = deferred();
    const lateOpen = defineTool(
      {
        name: 'LateOpen',
        description: 'Opens a fresh connection once released.',
        inputSchema: z.object({}),
      },
      async (context: HandlerContext) => {
        await gate.promise;
        try {
          await openFreshConnection(context.connection, context.logger);
          events.push('late open admitted');
        } catch (error) {
          events.push(
            error instanceof ClosedInstanceRefusal
              ? 'late open refused'
              : 'late open failed',
          );
        }
        return { content: [{ type: 'text' as const, text: 'done' }] };
      },
    );
    const d = debugStand({ ports: livePorts, entries: [lateOpen] });
    const events = d.s.events;
    const run = await pollingOnly(d);
    // On the run's other session: a call in flight that opens later.
    run.child.call(2, 'LateOpen', {}, [], 1);
    await until(() => d.s.opened.length === 2);
    // The cleanup is held at its stop of the listener, the permit in force.
    const held = deferred();
    d.world.override.stopListener = async () => {
      d.world.calls.push('stopListener');
      await held.promise;
      for (const poll of d.world.polls) poll.resolve(LISTEN_NOTHING());
      return okResponse(undefined);
    };
    void d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    await turns(40);
    d.world.polls[0]?.resolve(LISTEN_NOTHING());
    await until(() => d.world.calls.includes('stopListener'));
    gate.resolve();
    await until(() => events.some((event) => event.startsWith('late open')));
    assert.ok(events.includes('late open refused'), events.join(', '));
    held.resolve();
    const answer = await ended(run.started);
    assert.equal(answer.cleanup_failures, undefined);
    assert.equal(count(events, 'logoff long'), 2);
  });

  it('a debugger connection whose factory is pending at the stop is not waited for, and is closed on arrival', async () => {
    const d = debugStand({ ports: livePorts });
    const run = await running(d);
    const main = d.s.opened[0];
    assert.ok(main !== undefined);
    const factory = deferred();
    let asked = 0;
    const late = fakeConnection('late', d.s.events);
    registerFreshConnectionFactory(main, async () => {
      asked += 1;
      await factory.promise;
      return late;
    });
    run.child.call(1, 'HandlerDebugSession', {
      kind: 'abap',
      operation: 'checkListener',
    });
    await until(() => asked === 1);
    void d.s.owner.stop(run.started.handle, d.s.runs, 'stop');
    // The run ends while the factory still holds.
    const answer = await ended(run.started);
    assert.equal(answer.state, 'stopped');
    assert.equal(answer.cleanup_failures, undefined);
    assert.equal(late.logoffs, 0);
    // Released during the teardown's wake: closed on arrival, never used.
    factory.resolve();
    await until(() => late.logoffs === 1);
    assert.equal(late.requests.length, 0);
    assert.equal(d.world.calls.includes('checkListener'), false);
  });

  it("at the host's shutdown no connection is opened for the debugger", async () => {
    const d = debugStand({ ports: livePorts });
    const run = await pollingOnly(d);
    d.s.owner.killAll();
    const answer = await ended(run.started);
    assert.equal(answer.stopped_by, 'host_shutdown');
    assert.equal(count(d.world.calls, 'stopListener'), 0);
    // The polling connection alone, logged off with the run's.
    assert.equal(count(d.s.events, 'logoff long'), 1);
  });
});

describe('the strategy-backed server', () => {
  it("a debugger tool's foreign handle is refused before the strategy is asked; the run's own passes", async () => {
    const d = debugStand();
    const admitted: string[] = [];
    const map = new Map<string, MappedTool>();
    for (const [name, tool] of d.snapshot.tools) {
      map.set(name, {
        entry: tool.entry,
        readOnly: declaredReadOnly(tool.entry, name, d.snapshot.readOnlyTools),
      });
    }
    const scripted = {
      caller: CALLER,
      admit: async (call: { name: string }) => {
        admitted.push(call.name);
        return { allowed: true as const };
      },
    };
    const at = d.s.runner.children.length;
    const pending = d.s.owner.start({
      instance: d.s.instance,
      runs: d.s.runs,
      script: 'return 1',
      scripted,
      context: (run, parallelCalls, nested) =>
        detachedContext(
          d.snapshot,
          run,
          parallelCalls,
          { scripted, map },
          nested,
        ).context,
    });
    await until(() => d.s.runner.children.length > at);
    const child = d.s.runner.children[at];
    assert.ok(child !== undefined);
    child.ready();
    const started = await pending;
    assert.ok(!('refused' in started));
    child.call(1, 'DebugWait', {
      state_handle: 'F'.repeat(32),
      hold_seconds: 0,
    });
    const refused = await answered(child, 1);
    assert.equal(textOf(refused), STATE_HANDLE_NOT_THE_RUNS_WORDS);
    assert.deepEqual(admitted, []);
    assert.equal(d.made(), 0);
    const handle = await listening(d, child, 2);
    child.call(3, 'DebugListBreakpoints', { state_handle: handle });
    assert.notEqual((await answered(child, 3)).isError, true);
    assert.deepEqual(admitted, ['DebugStartListener', 'DebugListBreakpoints']);
    child.done(0);
    const answer = await ended(started);
    assert.equal(answer.cleanup_failures, undefined);
    assert.equal(count(d.world.calls, 'stopListener'), 1);
  });
});
