/**
 * The HTTP-transport shutdown: one sequence for http
 * and sse — the latch and the transport's `begin` in the trigger's tick,
 * stop listening, then the logoffs at once: every connection the process
 * owns logged off and every running call interrupted, in one tick; no
 * running tool awaited; then `release`, exit `0`. A later signal while a
 * logoff is still being written forces: exit `1` naming the step. The
 * host's script runs are joined after the logoffs — a run with its
 * sub-runs —, which they never delay.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { it } from 'node:test';
import {
  isLatched,
  registerActiveTool,
  resetProcessLatchForTests,
} from '../../../lib/activeTools';
import { scriptRunEntries } from '../../../lib/handlers/groups/ScriptRunHandlersGroup';
import { installTransportShutdown } from '../../../lib/httpTransport/shutdown';
import { own } from '../../../lib/ownedConnections';
import {
  deferred,
  type FakeChild,
  stand,
  until,
} from '../scriptRuns/runHarness';

const turns = async (n = 10) => {
  for (let i = 0; i < n; i += 1) await new Promise((r) => setImmediate(r));
};

function setup() {
  resetProcessLatchForTests();
  const order: string[] = [];
  const exits: number[] = [];
  const stderr: string[] = [];
  const processLike = new EventEmitter();
  installTransportShutdown({
    begin: () => order.push(`begin latched=${isLatched()}`),
    stopListening: () => order.push('stop listening'),
    release: () => order.push('release'),
    exit: (code) => {
      order.push(`exit(${code})`);
      exits.push(code);
    },
    stderr: (line) => stderr.push(line),
    processLike,
  });
  return { order, exits, stderr, processLike };
}

it('SIGTERM: latch and begin in its tick, stop listening, the logoffs at once with the tools interrupted, release, exit 0 — the running tool not awaited', async () => {
  const s = setup();
  const controller = new AbortController();
  const tool = registerActiveTool(controller, { name: 'UpdateClass' });
  own(
    {
      disconnect: async () => {
        s.order.push('logoff');
      },
    },
    { owner: {}, role: 'built' },
  );
  s.processLike.emit('SIGTERM');
  // The logoff is asked for in the trigger's tick, the interruption beside it.
  assert.deepStrictEqual(s.order, [
    'begin latched=true',
    'stop listening',
    'logoff',
  ]);
  assert.equal(controller.signal.aborted, true);
  await turns();
  // The tool never settled: the exit does not wait for it.
  assert.deepStrictEqual(s.order, [
    'begin latched=true',
    'stop listening',
    'logoff',
    'release',
    'exit(0)',
  ]);
  tool?.();
});

it('a second signal while a logoff is still being written: exit 1 naming the step', async () => {
  const s = setup();
  let written!: () => void;
  own(
    {
      disconnect: () =>
        new Promise<void>((r) => {
          written = r;
        }),
    },
    { owner: {}, role: 'built' },
  );
  s.processLike.emit('SIGTERM');
  await turns();
  assert.deepStrictEqual(s.exits, []);
  s.processLike.emit('SIGTERM');
  await turns();
  assert.deepStrictEqual(s.exits, []);
  // The forced close joins the logoff under way: exit once it is written.
  written();
  await turns();
  assert.deepStrictEqual(s.exits, [1]);
  assert.deepStrictEqual(s.stderr, [
    '[MCP] Not finished at the forced close: the logoffs',
  ]);
});

it('a script run whose sub-run is still ending: the logoffs at once, then the tree joined, then release and exit 0', async () => {
  resetProcessLatchForTests();
  const s = stand({ entries: scriptRunEntries('all') });
  const order: string[] = [];
  const stderr: string[] = [];
  const processLike = new EventEmitter();
  installTransportShutdown({
    stopListening: () => order.push('stop listening'),
    release: () => order.push('release'),
    exit: (code) => order.push(`exit(${code})`),
    stderr: (line) => stderr.push(line),
    processLike,
    scriptRuns: s.owner,
  });
  const ready = async (index: number): Promise<FakeChild> => {
    await until(() => s.runner.children.length > index);
    const child = s.runner.children[index];
    assert.ok(child !== undefined);
    child.ready();
    await until(() => child.sent.some((message) => message.type === 'start'));
    return child;
  };
  const pending = s.owner.start(s.input('top'));
  const top = await ready(0);
  const started = await pending;
  assert.ok(!('refused' in started));
  top.call(1, 'RunScript', { script: 'sub' });
  const sub = await ready(1);
  // The sub-run's process takes its kill and ends only when the case says.
  sub.kill = (signal) => {
    sub.kills.push(signal);
    return true;
  };
  processLike.emit('SIGTERM');
  // In the trigger's tick: both runs stopped, both children killed.
  assert.equal(top.kills[0], 'SIGKILL');
  assert.equal(sub.kills[0], 'SIGKILL');
  await turns();
  // The logoffs did not wait for the tree: both runs' connections are
  // logged off while the sub-run's process is still ending.
  assert.ok(s.events.includes('logoff main1'), s.events.join(', '));
  assert.ok(s.events.includes('logoff main2'), s.events.join(', '));
  assert.deepStrictEqual(order, ['stop listening']);
  assert.equal(s.owner.heldRuns(), 2);
  sub.exit(null, 'SIGKILL');
  await until(() => order.includes('exit(0)'));
  assert.deepStrictEqual(order, ['stop listening', 'release', 'exit(0)']);
  assert.equal(s.owner.heldRuns(), 0);
  assert.equal((await started.ended()).stopped_by, 'host_shutdown');
  assert.deepStrictEqual(stderr, []);
  resetProcessLatchForTests();
});

it('a script run still ending at a second signal: the forced close names the step', async () => {
  resetProcessLatchForTests();
  const order: string[] = [];
  const stderr: string[] = [];
  const processLike = new EventEmitter();
  installTransportShutdown({
    stopListening: () => order.push('stop listening'),
    release: () => order.push('release'),
    exit: (code) => order.push(`exit(${code})`),
    stderr: (line) => stderr.push(line),
    processLike,
    scriptRuns: {
      killAll: () => order.push('kill script runs'),
      joined: () => new Promise<void>(() => {}),
    },
  });
  processLike.emit('SIGTERM');
  await turns();
  assert.equal(order.includes('release'), false);
  processLike.emit('SIGTERM');
  await turns();
  assert.deepStrictEqual(stderr, [
    '[MCP] Not finished at the forced close: the script runs',
  ]);
  assert.equal(order.at(-1), 'exit(1)');
  resetProcessLatchForTests();
});

it('a run whose reservation is still under way in an asynchronous store: the exit waits for it to be held, stopped host_shutdown and recorded', async () => {
  resetProcessLatchForTests();
  const s = stand();
  const reservation = deferred();
  s.store.reserveGate = reservation.promise;
  const order: string[] = [];
  let recordedAtExit: boolean | undefined;
  const processLike = new EventEmitter();
  installTransportShutdown({
    stopListening: () => order.push('stop listening'),
    release: () => order.push('release'),
    exit: (code) => {
      recordedAtExit = s.events.includes('finish stopped');
      order.push(`exit(${code})`);
    },
    stderr: () => {},
    processLike,
    scriptRuns: s.owner,
  });
  const pending = s.owner.start(s.input('top'));
  await until(() => s.events.includes('reserve'));
  processLike.emit('SIGTERM');
  await turns();
  // The store has not answered the reservation: no exit yet.
  assert.deepStrictEqual(order, ['stop listening']);
  reservation.resolve();
  await until(() => order.includes('exit(0)'));
  assert.equal(recordedAtExit, true);
  const started = await pending;
  assert.ok(!('refused' in started));
  assert.equal(started.state, 'stopped');
  assert.equal((await started.ended()).stopped_by, 'host_shutdown');
  // Nothing was opened or forked for it.
  assert.equal(s.events.includes('connection'), false);
  assert.equal(s.events.includes('fork'), false);
  resetProcessLatchForTests();
});
