/**
 * A script run's dispatcher and its detached context (spec §5.3, §6, §9
 * Admission and Lifecycle): the run's call site is built from scratch and
 * shares no member with the instance's; the dispatcher refuses the tools a
 * script may not call and a `state_handle` or `background` argument, and
 * runs a listed long tool in the call; a handler's context is the run's —
 * its connection, its own held locks, a state with no idle bound —; and a
 * call dispatched after the instance was evicted still runs
 * (`dispatch after eviction`).
 *
 * Runs in the unit suite on an injected instance whose connections are
 * recording ones; nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import * as z from 'zod';
import type { CallSite } from '../../../embeddable/admission/admitAndExecute';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import {
  handleUpdateClass,
  TOOL_DEFINITION as UPDATE_CLASS,
} from '../../../handlers/class/high/handleUpdateClass';
import type { IAccessChecks } from '../../../lib/access/accessChecks';
import { parseTableEntry } from '../../../lib/access/accessLists';
import { listedAccessChecks } from '../../../lib/access/listedAccessChecks';
import type { IBackgroundRuns } from '../../../lib/backgroundRuns/contract';
import { noopLogger } from '../../../lib/handlerLogger';
import { defineTool } from '../../../lib/handlers/interfaces';
import { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { endConnection } from '../../../lib/ownedConnections';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import { RequestAbortedError } from '../../../lib/requestSignal';
import {
  detachedContext,
  dispatchScriptCall,
  runConnectionPool,
  runState,
} from '../../../lib/scriptRuns/dispatcher';
import {
  scriptArgumentWords,
  scriptExcludedWords,
} from '../../../lib/scriptRuns/exclusions';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import {
  HeldLocks,
  LOCK_NOT_HELD_HERE_WORDS,
} from '../../../lib/state/heldLocks';
import { NO_IDLE_BOUND } from '../../../lib/state/idleBound';
import { adtStandIn } from '../../helpers/adtStandIn';
import { clientOf, StandServer, silent } from '../backgroundRuns/harness';
import {
  boundRuns,
  deferred,
  type FakeChild,
  type FakeConnection,
  fakeConnection as fakeConnectionFor,
  fakeRunner,
  RecordingStore,
  type Seen,
  type Stand,
  type StandOptions,
  sapConnection,
  stand,
  TestGroup,
  testEntries,
  turns,
  until,
} from './runHarness';

/** A built instance (a source of settings, as http's headers give them). */
class BuiltInstance extends StandServer {
  source() {
    return this.scriptRunSource(new AbortController().signal);
  }
}

/** An embedder's instance serving the test tools, its call site within reach. */
class Instance extends BaseMcpServer {
  constructor(
    connection: IAbapConnection,
    backgroundRuns?: IBackgroundRuns,
    sqlLineBreak?: 'crlf' | 'lf',
    accessChecks?: IAccessChecks,
  ) {
    super({
      name: 'dispatcher',
      logger: noopLogger,
      systemType: 'onprem',
      scriptRunPrincipal: 'principal',
      ...(backgroundRuns !== undefined && { backgroundRuns }),
      ...(sqlLineBreak !== undefined && { sqlLineBreak }),
      ...(accessChecks !== undefined && { accessChecks }),
    });
    this.setConnectionContext({ kind: 'injected', connection });
  }
  serve(group: TestGroup): void {
    this.registerHandlers(new CompositeHandlersRegistry([group]));
  }
  site(): CallSite {
    return this.callSite();
  }
  source() {
    return this.scriptRunSource(new AbortController().signal);
  }
}

interface World {
  instance: Instance;
  starting: FakeConnection;
  /** The connections the host's factory returned, in order. */
  fresh: FakeConnection[];
  seen: Seen[];
  events: string[];
}

/**
 * `backgroundRuns`: the host gave a store, so the session lists its long
 * tools with `background` (as the shipped servers do); without one they are
 * listed in the call, already without it.
 */
function world(
  backgroundRuns?: IBackgroundRuns,
  sqlLineBreak?: 'crlf' | 'lf',
): World {
  const events: string[] = [];
  const seen: Seen[] = [];
  const starting = sapConnection('starting', 'EMB', events);
  const fresh: FakeConnection[] = [];
  registerFreshConnectionFactory(starting, async () => {
    const connection = sapConnection(`fresh${fresh.length + 1}`, 'EMB', events);
    fresh.push(connection);
    return connection;
  });
  const instance = new Instance(starting, backgroundRuns, sqlLineBreak);
  instance.serve(new TestGroup(testEntries({ seen, events })));
  return { instance, starting, fresh, seen, events };
}

async function snapshotOf(w: World) {
  const source = await w.instance.source();
  assert.ok('snapshot' in source);
  return source;
}

const textOf = (answer: { content: { text: string }[] }) =>
  answer.content.map((entry) => entry.text).join('');

describe("a script run's call site", () => {
  it("is built from scratch: it shares no member with the instance's", async () => {
    const w = world();
    const { snapshot } = await snapshotOf(w);
    const run = {};
    const site = detachedContext(snapshot, run, 1).callSite();
    const theirs = w.instance.site();
    // The admission snapshot's values are the server's start's, equal by
    // design (spec §5.3): the logger, the access-check strategy, the
    // restrictions. Every other member — each function, each part — is the
    // run's own.
    const snapshotValues = new Set(['logger', 'accessChecks', 'restrictions']);
    const compare = (ours: object, instance: object, path: string) => {
      for (const [key, value] of Object.entries(ours)) {
        const other = (instance as Record<string, unknown>)[key];
        if (snapshotValues.has(key)) {
          assert.equal(value, other, `${path}.${key} is the snapshot's`);
          continue;
        }
        if (
          (typeof value === 'object' && value !== null) ||
          typeof value === 'function'
        ) {
          assert.notEqual(value, other, `${path}.${key} is the instance's`);
        }
      }
    };
    compare(site, theirs, 'site');
    for (const part of [
      'connections',
      'envelopes',
      'batch',
      'background',
      'abapGit',
      'handlerParts',
    ] as const) {
      compare(site[part], theirs[part], part);
    }
    assert.notEqual(site.tools, theirs.tools);
    assert.notEqual(site.state, theirs.state);
    assert.notEqual(site.heldLocks, theirs.heldLocks);
  });

  it('holds its own HeldLocks (not routed by state_handle) and a state with no idle bound', async () => {
    const w = world();
    const { snapshot } = await snapshotOf(w);
    const site = detachedContext(snapshot, {}, 1).callSite();
    assert.ok(site.heldLocks instanceof HeldLocks);
    assert.equal(site.heldLocks.routedByStateHandle, false);
    assert.equal(site.state.idleMinutes, NO_IDLE_BOUND);
  });
});

describe("a script's call", () => {
  it('refuses a tool a script may not call, running nothing', async () => {
    const w = world();
    const { snapshot } = await snapshotOf(w);
    const site = detachedContext(snapshot, {}, 1).callSite();
    const answer = await dispatchScriptCall(site, 'Session', {});
    assert.equal(answer.isError, true);
    assert.ok(textOf(answer).includes(scriptExcludedWords('Session')));
  });

  for (const argument of ['state_handle', 'background'] as const) {
    it(`refuses a ${argument} argument, running nothing`, async () => {
      const w = world();
      const { snapshot } = await snapshotOf(w);
      const site = detachedContext(snapshot, {}, 1).callSite();
      const answer = await dispatchScriptCall(site, 'Echo', {
        text: 'x',
        [argument]: argument === 'background' ? false : 'H',
      });
      assert.equal(answer.isError, true);
      assert.ok(textOf(answer).includes(scriptArgumentWords(argument)));
      assert.equal(w.seen.length, 0);
    });
  }

  it('runs a listed long tool in the call, on a connection of its own', async () => {
    const w = world();
    const { snapshot } = await snapshotOf(w);
    const { callSite, context } = detachedContext(snapshot, {}, 1);
    const site = callSite();
    await context.connect();
    const answer = await dispatchScriptCall(site, 'SearchObject', {
      query: 'ZCL',
    });
    assert.equal(answer.isError, undefined);
    assert.equal(textOf(answer), 'found ZCL');
    // In the call: on a fresh connection of its own, logged off after.
    assert.equal(w.seen[0]?.context.connection, w.fresh[1]);
    assert.ok(w.events.includes('logoff fresh2'));
  });

  for (const [tool, args, answered] of [
    ['GetWhereUsed', { object_name: 'ZCL_X' }, 'used ZCL_X'],
    ['GetPackageContents', { package_name: 'ZPKG' }, 'contents ZPKG'],
  ] as const) {
    it(`runs ${tool} (an object-level rule; measured on E19) in the call where the session lists it with background`, async () => {
      const w = world(new InMemoryBackgroundRuns());
      const { snapshot } = await snapshotOf(w);
      // Building the run's site narrows no schema: it does not throw.
      const { callSite, context } = detachedContext(snapshot, {}, 1);
      const site = callSite();
      assert.equal(
        'background' in (site.tools.get(tool)?.inputSchema.shape ?? {}),
        true,
      );
      await context.connect();
      const answer = await dispatchScriptCall(site, tool, { ...args });
      assert.equal(answer.isError, undefined);
      assert.equal(textOf(answer), answered);
      // In the call: the result itself, not a background run's handle.
      assert.equal(w.seen.length, 1);
      // The rule still holds.
      const refused = await dispatchScriptCall(site, tool, {});
      assert.equal(refused.isError, true);
    });
  }

  for (const [label, args, answered] of [
    [
      'UNIT_TEST',
      { object_type: 'UNIT_TEST', object_name: 'RUN1' },
      'got UNIT_TEST',
    ],
    [
      'part ACTIVATION_STATUS',
      { object_type: 'CLAS', object_name: 'RUN1', part: 'ACTIVATION_STATUS' },
      'got CLAS ACTIVATION_STATUS',
    ],
  ] as const) {
    it(`serves the compact HandlerGet's run mode (${label}) where the session lists it with background, as the model's same call is`, async () => {
      const w = world(new InMemoryBackgroundRuns());
      const { snapshot } = await snapshotOf(w);
      const { callSite, context } = detachedContext(snapshot, {}, 1);
      const site = callSite();
      assert.equal(
        'background' in (site.tools.get('HandlerGet')?.inputSchema.shape ?? {}),
        true,
      );
      await context.connect();
      const answer = await dispatchScriptCall(site, 'HandlerGet', { ...args });
      assert.equal(answer.isError, undefined, textOf(answer));
      assert.equal(textOf(answer), answered);
      assert.equal(w.seen.length, 1);
    });
  }

  it("runs on the run's own connection, with its session's held locks and the run's state", async () => {
    const w = world();
    const { snapshot } = await snapshotOf(w);
    const { callSite, context } = detachedContext(snapshot, {}, 1);
    const site = callSite();
    const main = await context.connect();
    const answer = await dispatchScriptCall(site, 'Echo', { text: 'hi' });
    assert.equal(textOf(answer), 'hi');
    const seen = w.seen[0]?.context;
    assert.equal(seen?.connection, main);
    assert.notEqual(seen?.connection, w.starting);
    // The held locks of the leased connection's session; the call answered,
    // the site leases nothing and holds none.
    assert.ok(seen?.heldLocks instanceof HeldLocks);
    assert.notEqual(seen?.heldLocks, site.heldLocks);
    assert.equal(seen?.state, site.state);
    assert.equal(seen?.state.idleMinutes, NO_IDLE_BOUND);
  });

  it("a script's call carries the server's SQL line break (#363)", async () => {
    const w = world(undefined, 'lf');
    const { snapshot } = await snapshotOf(w);
    const { callSite, context } = detachedContext(snapshot, {}, 1);
    const site = callSite();
    await context.connect();
    const answer = await dispatchScriptCall(site, 'Echo', { text: 'hi' });
    assert.equal(textOf(answer), 'hi');
    assert.equal(w.seen[0]?.context.sqlLineBreak, 'lf');
  });

  it('dispatch after eviction', async () => {
    const w = world();
    const source = await snapshotOf(w);
    const events: string[] = [];
    const runner = fakeRunner(events);
    const store = new RecordingStore(events);
    const runs = boundRuns(store);
    const owner = new ScriptRunOwner({
      store,
      runner,
    });
    const answer = owner.start({
      instance: w.instance,
      runs,
      script: 'return 1',
      snapshot: source.snapshot,
    });
    await until(() => runner.children.length === 1);
    const child = runner.children[0];
    assert.ok(child !== undefined);
    child.ready();
    const started = await answer;
    assert.ok('handle' in started && started.state === 'running');
    // The pool evicts the instance: its state undone, its connections closed.
    await w.instance.dispose();
    await w.instance.terminalClose();
    child.call(1, 'Echo', { text: 'after' });
    await until(() => child.sent.length === 2);
    assert.deepEqual(child.sent[1], {
      type: 'answer',
      id: 1,
      result: { content: [{ type: 'text', text: 'after' }] },
    });
    // On the run's own connection.
    assert.equal(w.seen[0]?.context.connection, w.fresh[0]);
    await owner.stop(started.handle, runs, 'stop');
  });
  it("dispatch after eviction: a built connection (Streamable HTTP), its session replaced from the evicted instance's settings", async () => {
    const standIn = await adtStandIn();
    try {
      standIn.systemInformation('RUN_USER');
      const seen: Seen[] = [];
      const events: string[] = [];
      const server = new BuiltInstance({
        name: 'built',
        logger: silent,
        systemType: 'onprem',
        transportCloseEndsSession: false,
      });
      server.use({
        settings: {
          url: standIn.url,
          client: '100',
          authType: 'basic',
          username: 'RUN_USER',
        },
        credential: new BasicAuthProvider('RUN_USER', 'secret'),
      });
      server.register(
        new CompositeHandlersRegistry([
          new TestGroup(testEntries({ seen, events })),
        ]),
      );
      const source = await server.source();
      assert.ok('snapshot' in source);
      const runner = fakeRunner(events);
      const store = new RecordingStore(events);
      const runs = boundRuns(store);
      const owner = new ScriptRunOwner({
        store,
        runner,
      });
      const answer = owner.start({
        instance: server,
        runs,
        script: 'return 1',
        snapshot: source.snapshot,
      });
      await until(() => runner.children.length === 1);
      const child = runner.children[0];
      assert.ok(child !== undefined);
      child.ready();
      const started = await answer;
      assert.ok('handle' in started && started.state === 'running');
      child.call(1, 'Echo', { text: 'before' });
      await until(() => child.sent.length === 2);
      const first = seen[0]?.context.connection;
      assert.ok(first !== undefined);
      // The pool evicts the instance; then SAP ends the run's session.
      await server.dispose();
      await server.terminalClose();
      await endConnection(first);
      child.call(2, 'Echo', { text: 'after' });
      await until(() => child.sent.length === 3);
      assert.deepEqual(child.sent[2], {
        type: 'answer',
        id: 2,
        result: { content: [{ type: 'text', text: 'after' }] },
      });
      // A new session of the run's own, from the evicted instance's settings.
      const second = seen[1]?.context.connection;
      assert.ok(second !== undefined);
      assert.notEqual(second, first);
      await owner.stop(started.handle, runs, 'stop');
    } finally {
      await standIn.close();
    }
  });
});

/**
 * A script's `mcp.call` of a free SQL query (#443) is checked as the model's
 * is: with a table list configured, a query reading a denied table — the
 * second one here — is refused and never reaches the handler; one whose
 * every table is admitted runs.
 */
describe("a script's free SQL query", () => {
  function sqlWorld() {
    const sent: string[] = [];
    const starting = sapConnection('starting', 'EMB');
    registerFreshConnectionFactory(starting, async () =>
      sapConnection('fresh', 'EMB'),
    );
    const instance = new Instance(
      starting,
      undefined,
      undefined,
      listedAccessChecks({ deniedTables: [parseTableEntry('MARC', 'test')] }),
    );
    instance.serve(
      new TestGroup([
        defineTool(
          {
            name: 'GetSqlQuery',
            description: 'a stand-in recording the query it is sent',
            inputSchema: z.object({ sql_query: z.string() }),
          },
          async (_context, args) => {
            sent.push(args.sql_query);
            return {
              isError: false,
              content: [{ type: 'text' as const, text: 'rows' }],
            };
          },
        ),
      ]),
    );
    return { instance, sent };
  }

  it('refuses a query with a denied table, running no handler; runs an admitted one', async () => {
    const w = sqlWorld();
    const source = await w.instance.source();
    assert.ok('snapshot' in source);
    const { callSite, context } = detachedContext(source.snapshot, {}, 1);
    const site = callSite();
    await context.connect();
    const refused = await dispatchScriptCall(site, 'GetSqlQuery', {
      sql_query: 'SELECT * FROM mara UNION SELECT * FROM marc',
    });
    assert.equal(refused.isError, true);
    assert.ok(textOf(refused).includes('table_not_allowed'), textOf(refused));
    assert.ok(
      textOf(refused).includes(
        'the data of MARC is not readable through this server',
      ),
    );
    assert.deepEqual(w.sent, []);
    const allowed = await dispatchScriptCall(site, 'GetSqlQuery', {
      sql_query: 'SELECT * FROM mara',
    });
    assert.equal(textOf(allowed), 'rows');
    assert.deepEqual(w.sent, ['SELECT * FROM mara']);
  });
});

/**
 * The run's connection pool (spec "Connections"): a connection per call in
 * flight, returned when the call answers; one editor per lock — a lock taken
 * by a call is held in that call's session only, and a later call under its
 * handle runs on that session's connection, waiting for it when busy.
 */
describe("a script run's connection pool", () => {
  const HANDLE = 'B92E65858E83454C783181344F429D4BFD8E395D';

  async function running(
    options: StandOptions,
  ): Promise<{ s: Stand; handle: string; child: FakeChild }> {
    const s = stand({ entries: compactModifyEntries(), ...options });
    const answer = s.owner.start(s.input());
    await until(() => s.runner.children.length === 1);
    const child = s.runner.children[0];
    assert.ok(child !== undefined);
    child.ready();
    const started = await answer;
    assert.ok('handle' in started && started.state === 'running');
    return { s, handle: started.handle, child };
  }

  /** The answer the run sent for call `id`, once sent. */
  async function answerOf(child: FakeChild, id: number) {
    const sent = () =>
      child.sent.find(
        (message) => message.type === 'answer' && message.id === id,
      );
    await until(() => sent() !== undefined);
    const message = sent();
    assert.ok(message?.type === 'answer' && 'result' in message);
    const result = message.result;
    assert.ok(typeof result === 'object' && result !== null);
    return result as { isError?: boolean; content: { text: string }[] };
  }

  /** Which pooled connection sent requests whose URL holds `part`. */
  const sentOn = (s: Stand, part: string) =>
    s.opened
      .filter((connection) =>
        connection.requests.some((request) => request.url.includes(part)),
      )
      .map((connection) => connection.name);

  /** Two parallel Waits, answered: the pool then holds two idle connections. */
  async function burst(s: Stand, child: FakeChild, first: number) {
    child.call(first, 'Wait', {});
    child.call(first + 1, 'Wait', {});
    await until(() => s.seen.length === 2);
    s.gate.resolve();
    await answerOf(child, first);
    await answerOf(child, first + 1);
  }

  const lock = { object_type: 'CLASS', object_name: 'ZCL_A' };
  const update = {
    object_type: 'CLASS',
    class_name: 'ZCL_A',
    source_code: 'source text',
    lock_handle: HANDLE,
  };
  const unlock = { ...lock, action: 'unlock', lock_handle: HANDLE };

  it('two parallel calls hold different connections', async () => {
    const { s, handle, child } = await running({ parallelCalls: 2 });
    child.call(1, 'Wait', {});
    child.call(2, 'Wait', {});
    await until(() => s.seen.length === 2);
    const [first, second] = s.seen.map((seen) => seen.context.connection);
    assert.ok(first !== undefined && second !== undefined);
    assert.notEqual(first, second);
    assert.notEqual(s.seen[0]?.context.heldLocks, s.seen[1]?.context.heldLocks);
    s.gate.resolve();
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it('a returned connection is reused by the next call', async () => {
    const { s, handle, child } = await running({ parallelCalls: 2 });
    await burst(s, child, 1);
    assert.equal(s.opened.length, 2);
    child.call(3, 'Echo', { text: 'again' });
    await answerOf(child, 3);
    assert.equal(s.opened.length, 2);
    assert.ok(s.opened.some((c) => c === s.seen[2]?.context.connection));
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it('bound 1 uses one connection, as before', async () => {
    const { s, handle, child } = await running({ parallelCalls: 1 });
    // The runner sends one call at a time under bound 1.
    child.call(1, 'Wait', {});
    await until(() => s.seen.length === 1);
    s.gate.resolve();
    await answerOf(child, 1);
    child.call(2, 'Echo', { text: 'next' });
    await answerOf(child, 2);
    assert.equal(s.opened.length, 1);
    assert.equal(s.seen[0]?.context.connection, s.seen[1]?.context.connection);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it("the lock flow: Lock, Update and Unlock run on the lock's own connection, another idle one beside it", async () => {
    const { s, handle, child } = await running({ parallelCalls: 2 });
    await burst(s, child, 1);
    assert.equal(s.opened.length, 2);
    child.call(3, 'HandlerLock', lock);
    const locked = await answerOf(child, 3);
    assert.notEqual(locked.isError, true, locked.content[0]?.text);
    assert.equal(JSON.parse(locked.content[0]?.text ?? '').lock_handle, HANDLE);
    child.call(4, 'HandlerUpdate', update);
    const updated = await answerOf(child, 4);
    assert.notEqual(updated.isError, true, updated.content[0]?.text);
    child.call(5, 'HandlerLock', unlock);
    const unlocked = await answerOf(child, 5);
    assert.notEqual(unlocked.isError, true, unlocked.content[0]?.text);
    const locker = sentOn(s, '_action=LOCK');
    assert.equal(locker.length, 1);
    assert.deepEqual(sentOn(s, `lockHandle=${HANDLE}`), locker);
    assert.deepEqual(sentOn(s, '_action=UNLOCK'), locker);
    assert.equal(s.opened.length, 2);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  /**
   * A tool held until `gate` settles, recording the connection it got; with
   * `lock`, it declares the lock handle it runs under (as compact's do).
   */
  function heldTool(
    name: string,
    gate: Promise<void>,
    got: IAbapConnection[],
    lock: boolean,
  ) {
    return {
      ...defineTool(
        {
          name,
          description: 'held until the case releases it',
          inputSchema: z.object({ lock_handle: z.string().optional() }),
        },
        async (context) => {
          got.push(context.connection);
          await gate;
          return {
            isError: false,
            content: [{ type: 'text' as const, text: name }],
          };
        },
      ),
      ...(lock
        ? {
            heldLockOf: (args: Readonly<Record<string, unknown>>) =>
              typeof args.lock_handle === 'string'
                ? args.lock_handle
                : undefined,
          }
        : {}),
    };
  }

  /** Whether the run answered call `id` yet. */
  const answered = (child: FakeChild, id: number) =>
    child.sent.some(
      (message) => message.type === 'answer' && message.id === id,
    );

  it("a call under a lock whose connection is busy waits for it, then runs on the lock's connection", async () => {
    const busy = deferred();
    const got: IAbapConnection[] = [];
    const { s, handle, child } = await running({
      parallelCalls: 3,
      entries: [
        ...compactModifyEntries(),
        heldTool('UnderLock', busy.promise, got, true),
      ],
    });
    await burst(s, child, 1);
    child.call(3, 'HandlerLock', lock);
    await answerOf(child, 3);
    const [lockerName] = sentOn(s, '_action=LOCK');
    const locker = s.opened.find((c) => c.name === lockerName);
    assert.ok(locker !== undefined);
    // A call under the lock occupies the lock's connection.
    child.call(4, 'UnderLock', { lock_handle: HANDLE });
    await until(() => got.length === 1);
    assert.equal(got[0], locker);
    child.call(5, 'HandlerUpdate', update);
    await turns();
    // Waiting: no answer, nothing sent anywhere, no connection opened.
    assert.equal(answered(child, 5), false);
    assert.deepEqual(sentOn(s, `lockHandle=${HANDLE}`), []);
    assert.equal(s.opened.length, 2);
    busy.resolve();
    await answerOf(child, 4);
    const updated = await answerOf(child, 5);
    // Its turn came on the lock's connection, the lock still held there.
    assert.notEqual(updated.isError, true, updated.content[0]?.text);
    assert.deepEqual(sentOn(s, `lockHandle=${HANDLE}`), [lockerName]);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it('a stop while a routed call is in flight: the UNLOCK goes out only after that call settles', async () => {
    const busy = deferred();
    const got: IAbapConnection[] = [];
    const { s, handle, child } = await running({
      parallelCalls: 2,
      entries: [
        ...compactModifyEntries(),
        heldTool('UnderLock', busy.promise, got, true),
      ],
    });
    child.call(1, 'HandlerLock', lock);
    await answerOf(child, 1);
    const [lockerName] = sentOn(s, '_action=LOCK');
    child.call(2, 'UnderLock', { lock_handle: HANDLE });
    await until(() => got.length === 1);
    let stopped = false;
    const stopping = s.owner.stop(handle, s.runs, 'stop').then((answer) => {
      stopped = true;
      return answer;
    });
    try {
      await turns();
      // The call ignores the stop and stays in flight: no UNLOCK into its
      // session, the stop not yet answered.
      assert.deepEqual(sentOn(s, '_action=UNLOCK'), []);
      assert.equal(stopped, false);
    } finally {
      busy.resolve();
    }
    await stopping;
    assert.deepEqual(sentOn(s, '_action=UNLOCK'), [lockerName]);
    const record = await s.runs.get(handle);
    assert.deepEqual(record?.cleanup_failures ?? [], []);
  });

  describe('a call under no lock handle takes, in order', () => {
    async function lockedPool(parallelCalls: number) {
      const hold = deferred();
      const got: IAbapConnection[] = [];
      const r = await running({
        parallelCalls,
        entries: [
          ...compactModifyEntries(),
          heldTool('Hold', hold.promise, got, false),
        ],
      });
      await burst(r.s, r.child, 1);
      r.child.call(3, 'HandlerLock', lock);
      await answerOf(r.child, 3);
      const [lockerName] = sentOn(r.s, '_action=LOCK');
      return { ...r, hold, got, lockerName };
    }

    it('an idle connection holding no lock', async () => {
      const { s, handle, child, lockerName } = await lockedPool(2);
      child.call(4, 'Echo', { text: 'free' });
      await answerOf(child, 4);
      assert.notEqual(
        s.seen.at(-1)?.context.connection,
        s.opened.find((c) => c.name === lockerName),
      );
      assert.equal(s.opened.length, 2);
      await s.owner.stop(handle, s.runs, 'stop');
    });

    it('else a new connection, within the bound', async () => {
      const { s, handle, child, hold, got, lockerName } = await lockedPool(3);
      // The one lock-free connection is busy.
      child.call(4, 'Hold', {});
      await until(() => got.length === 1);
      child.call(5, 'Echo', { text: 'new' });
      await answerOf(child, 5);
      assert.equal(s.opened.length, 3);
      assert.equal(s.seen.at(-1)?.context.connection, s.opened[2]);
      assert.notEqual(s.opened[2]?.name, lockerName);
      hold.resolve();
      await s.owner.stop(handle, s.runs, 'stop');
    });

    it('at the bound, never the idle locked connection: the next ordinary one given back', async () => {
      const { s, handle, child, hold, got, lockerName } = await lockedPool(2);
      child.call(4, 'Hold', {});
      await until(() => got.length === 1);
      const seenBefore = s.seen.length;
      child.call(5, 'Echo', { text: 'waits' });
      await turns();
      // Waiting: the locked connection is idle, and reserved for its lock.
      assert.equal(answered(child, 5), false);
      assert.equal(s.seen.length, seenBefore);
      assert.equal(s.opened.length, 2);
      hold.resolve();
      await answerOf(child, 5);
      assert.equal(s.seen.at(-1)?.context.connection, got[0]);
      assert.notEqual(
        s.seen.at(-1)?.context.connection,
        s.opened.find((c) => c.name === lockerName),
      );
      assert.equal(s.opened.length, 2);
      await s.owner.stop(handle, s.runs, 'stop');
    });
  });

  it('a call under a handle the run does not hold is refused at once, sent on no connection', async () => {
    const { s, handle, child } = await running({ parallelCalls: 2 });
    child.call(1, 'HandlerUpdate', update);
    const refused = await answerOf(child, 1);
    assert.equal(refused.isError, true);
    assert.ok(refused.content[0]?.text.includes(LOCK_NOT_HELD_HERE_WORDS));
    assert.deepEqual(
      s.opened.flatMap((c) => c.requests),
      [],
    );
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it("another run's lock handle is unknown to this run", async () => {
    const a = await running({ parallelCalls: 2 });
    a.child.call(1, 'HandlerLock', lock);
    await answerOf(a.child, 1);
    const b = await running({ parallelCalls: 2 });
    b.child.call(1, 'HandlerUpdate', update);
    const refused = await answerOf(b.child, 1);
    assert.equal(refused.isError, true);
    assert.ok(refused.content[0]?.text.includes(LOCK_NOT_HELD_HERE_WORDS));
    assert.deepEqual(
      b.s.opened.flatMap((c) => c.requests),
      [],
    );
    await a.s.owner.stop(a.handle, a.s.runs, 'stop');
    await b.s.owner.stop(b.handle, b.s.runs, 'stop');
  });

  it("a lock SAP refuses is the script's error, sent once, no retry", async () => {
    let locks = 0;
    const { s, handle, child } = await running({
      parallelCalls: 2,
      beforeRequest: async (_connection, url) => {
        if (url.includes('_action=LOCK')) {
          locks += 1;
          throw Object.assign(new Error('Request failed with status 403'), {
            isAxiosError: true,
            response: { status: 403, data: 'locked by another user' },
          });
        }
      },
    });
    child.call(1, 'HandlerLock', lock);
    const refused = await answerOf(child, 1);
    assert.equal(refused.isError, true);
    assert.ok(
      refused.content[0]?.text.includes('403'),
      refused.content[0]?.text,
    );
    // Sent once; nothing held, nothing tried again.
    assert.equal(locks, 1);
    assert.equal(s.opened.length, 1);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it('core: two parallel writes each lock, write and unlock inside their own call, each in its own session', async () => {
    const bothLocked = deferred();
    let locks = 0;
    const { s, handle, child } = await running({
      parallelCalls: 2,
      entries: [defineTool(UPDATE_CLASS, handleUpdateClass)],
      // Each lock is held until both calls locked: the writes overlap.
      beforeRequest: async (_connection, url) => {
        if (url.includes('_action=LOCK')) {
          locks += 1;
          if (locks === 2) bothLocked.resolve();
          await bothLocked.promise;
        }
      },
    });
    child.call(1, 'UpdateClass', {
      class_name: 'ZCL_A',
      source_code: 'source a',
    });
    child.call(2, 'UpdateClass', {
      class_name: 'ZCL_B',
      source_code: 'source b',
    });
    await answerOf(child, 1);
    await answerOf(child, 2);
    assert.equal(s.opened.length, 2);
    const sessions: string[] = [];
    for (const name of ['ZCL_A', 'ZCL_B']) {
      const path = `/classes/${name.toLowerCase()}`;
      const on = s.opened.filter((c) =>
        c.requests.some((r) => r.url.includes(path)),
      );
      // One session per call: its lock and its unlock in it.
      assert.equal(on.length, 1, name);
      const urls = on[0]?.requests.map((r) => r.url) ?? [];
      assert.ok(
        urls.some((u) => u.includes('_action=LOCK')),
        name,
      );
      assert.ok(
        urls.some((u) => u.includes('_action=UNLOCK')),
        name,
      );
      sessions.push(on[0]?.name ?? '');
    }
    assert.notEqual(sessions[0], sessions[1]);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it("one editor per lock: ending a parallel call's session leaves the lock alone; ending its own drops it", async () => {
    const { s, handle, child } = await running({ parallelCalls: 2 });
    await burst(s, child, 1);
    child.call(3, 'HandlerLock', lock);
    await answerOf(child, 3);
    const [lockerName] = sentOn(s, '_action=LOCK');
    const locker = s.opened.find((c) => c.name === lockerName);
    const other = s.opened.find((c) => c.name !== lockerName);
    assert.ok(locker !== undefined && other !== undefined);
    // The other call's session ends in SAP; its next call replaces it.
    await endConnection(other);
    child.call(4, 'Echo', { text: 'elsewhere' });
    await answerOf(child, 4);
    assert.equal(s.opened.length, 3);
    // The lock is still held, on its own connection.
    child.call(5, 'HandlerUpdate', update);
    const updated = await answerOf(child, 5);
    assert.notEqual(updated.isError, true, updated.content[0]?.text);
    assert.deepEqual(sentOn(s, `lockHandle=${HANDLE}`), [lockerName]);
    // Its own session ends: replaced, and the lock went with it.
    await endConnection(locker);
    child.call(6, 'HandlerLock', unlock);
    const unlocked = await answerOf(child, 6);
    assert.equal(unlocked.isError, true);
    assert.ok(unlocked.content[0]?.text.includes(LOCK_NOT_HELD_HERE_WORDS));
    assert.deepEqual(sentOn(s, '_action=UNLOCK'), []);
    await s.owner.stop(handle, s.runs, 'stop');
  });
});

/**
 * The long session's own connection stays the model's (the owner's check):
 * a run never takes it — its pool opens its own — and the model's calls on
 * it go through the instance's main flow one at a time, whatever the run
 * has in flight.
 */
describe("a run's pool beside the long session", () => {
  it("the model's calls stay serial on the session's connection while the run's calls run in parallel on its pool", async () => {
    const events: string[] = [];
    const seen: Seen[] = [];
    const scriptGate = deferred();
    const starting = sapConnection('starting', 'EMB', events);
    registerFreshConnectionFactory(starting, async () =>
      sapConnection('fresh', 'EMB', events),
    );
    const modelGates = [deferred(), deferred()];
    const model: IAbapConnection[] = [];
    let active = 0;
    let most = 0;
    const hold = defineTool(
      {
        name: 'Hold',
        description: "a model's call, held until the case releases it",
        inputSchema: z.object({ n: z.number() }),
      },
      async (context, args) => {
        active += 1;
        most = Math.max(most, active);
        model.push(context.connection);
        await modelGates[args.n]?.promise;
        active -= 1;
        return {
          isError: false,
          content: [{ type: 'text' as const, text: 'held' }],
        };
      },
    );
    const instance = new Instance(starting);
    instance.serve(
      new TestGroup([
        ...testEntries({ seen, gate: scriptGate.promise, events }),
        hold,
      ]),
    );
    const client = await clientOf(instance);
    const source = await instance.source();
    assert.ok('snapshot' in source);
    const runner = fakeRunner(events);
    const store = new RecordingStore(events);
    const runs = boundRuns(store);
    const owner = new ScriptRunOwner({ store, runner, parallelCalls: 2 });
    const answer = owner.start({
      instance,
      runs,
      script: 'return 1',
      snapshot: source.snapshot,
    });
    await until(() => runner.children.length === 1);
    const child = runner.children[0];
    assert.ok(child !== undefined);
    child.ready();
    const started = await answer;
    assert.ok('handle' in started && started.state === 'running');
    try {
      // The run's two calls in flight, each on a pooled connection.
      child.call(1, 'Wait', {});
      child.call(2, 'Wait', {});
      await until(() => seen.length === 2);
      // The model's two calls: the second waits for the first.
      const first = client.call('Hold', { n: 0 });
      const second = client.call('Hold', { n: 1 });
      await until(() => model.length === 1);
      await turns();
      assert.equal(model.length, 1);
      modelGates[0]?.resolve();
      await until(() => model.length === 2);
      modelGates[1]?.resolve();
      await first;
      await second;
      assert.equal(most, 1);
      assert.deepEqual(model, [starting, starting]);
      const pooled = seen.map((call) => call.context.connection);
      assert.equal(pooled.length, 2);
      assert.notEqual(pooled[0], pooled[1]);
      assert.ok(pooled.every((connection) => connection !== starting));
    } finally {
      scriptGate.resolve();
      await owner.stop(started.handle, runs, 'stop');
      await client.close();
    }
  });
});

/**
 * A lease that resolves after its call answered (the call's work settled
 * while its connection was still being opened): the connection goes back
 * to the pool at once, the late take is refused where it is awaited, and
 * nothing is rejected unobserved.
 */
describe('a late lease', () => {
  it('gives its connection back; the late take is refused, nothing unhandled', async () => {
    const unhandled: unknown[] = [];
    const record = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', record);
    try {
      const opening = deferred<IAbapConnection>();
      let opens = 0;
      const pool = runConnectionPool({
        open: () => {
          opens += 1;
          return opening.promise;
        },
        runState: runState(),
        parallelCalls: 2,
        systemType: undefined,
        kindRequired: false,
      });
      const lease = pool.lease(undefined);
      const late = lease.take(new AbortController().signal);
      const refused = assert.rejects(late, RequestAbortedError);
      // The call answered while its connection was being opened.
      lease.release();
      const connection = fakeConnectionFor('late');
      opening.resolve(connection);
      await refused;
      // Given back: the next call takes it, opening nothing.
      const next = pool.lease(undefined);
      assert.equal(await next.take(new AbortController().signal), connection);
      assert.equal(opens, 1);
      next.release();
      await turns();
      assert.deepEqual(unhandled, []);
    } finally {
      process.off('unhandledRejection', record);
    }
  });
});

/**
 * The bound counts opens in flight: calls that arrive while a connection
 * is being opened never open past the run's bound; at the bound they take
 * an idle connection holding a lock, and a failed open frees its place.
 */
describe("the pool's bound", () => {
  /** A pool of bound 2 whose first connection holds a lock and is idle. */
  async function lockedFirst(next: () => Promise<IAbapConnection>) {
    let opens = 0;
    const first = fakeConnectionFor('first');
    const pool = runConnectionPool({
      open: () => {
        opens += 1;
        return opens === 1 ? Promise.resolve(first) : next();
      },
      runState: runState(),
      parallelCalls: 2,
      systemType: undefined,
      kindRequired: false,
    });
    await pool.connect();
    const locker = pool.lease(undefined);
    assert.equal(await locker.take(new AbortController().signal), first);
    locker.heldLocks.hold('H1');
    locker.release();
    return { pool, first, opens: () => opens };
  }

  it('two calls at once behind an idle locked connection open one new connection: opens equal the bound', async () => {
    const opening = deferred<IAbapConnection>();
    const { pool, opens } = await lockedFirst(() => opening.promise);
    const one = pool.lease(undefined);
    const two = pool.lease(undefined);
    const signal = new AbortController().signal;
    const twoStop = new AbortController();
    const fresh = fakeConnectionFor('second');
    // Both at once, the first one's open still in flight; the open settles
    // whatever is asserted, so no take is left waiting on this case.
    const taking = one.take(signal);
    const waiting = two.take(twoStop.signal);
    try {
      await turns();
      // The bound is reached with the open in flight: one open, no more.
      assert.equal(opens(), 2);
    } finally {
      opening.resolve(fresh);
    }
    assert.equal(await taking, fresh);
    // The second waits (the locked one is reserved), then gets the one
    // given back.
    one.release();
    assert.equal(await waiting, fresh);
    assert.equal(opens(), 2);
    twoStop.abort();
    two.release();
  });

  it('a failed open frees its place: the next call opens', async () => {
    const results = [
      () => Promise.reject(new Error('the source refused')),
      () => Promise.resolve(fakeConnectionFor('second')),
    ];
    const { pool, first, opens } = await lockedFirst(() => {
      const result = results.shift();
      assert.ok(result !== undefined);
      return result();
    });
    const signal = new AbortController().signal;
    const failed = pool.lease(undefined);
    await assert.rejects(failed.take(signal), /the source refused/);
    failed.release();
    const next = pool.lease(undefined);
    const got = await next.take(signal);
    assert.notEqual(got, first);
    assert.equal(opens(), 3);
    next.release();
  });
});

/**
 * At the bound with every connection leased, a call waits: it opens
 * nothing, gets the next connection given back, and an aborted waiter
 * takes none. A failed open frees its place for a waiting call at once.
 * Every case settles what it leaves pending in `finally`, so a defect fails
 * the case instead of leaving it waiting.
 */
describe("the pool's wait at the bound", () => {
  /** A take observed without being awaited: its outcome, once settled. */
  function observed(take: Promise<IAbapConnection>) {
    const seen: { got?: IAbapConnection; refused?: unknown } = {};
    take.then(
      (got) => {
        seen.got = got;
      },
      (refused: unknown) => {
        seen.refused = refused;
      },
    );
    return seen;
  }

  it('a third call waits and opens nothing, gets a connection given back; an aborted waiter takes none', async () => {
    let opens = 0;
    const pool = runConnectionPool({
      open: async () => {
        opens += 1;
        return fakeConnectionFor(`c${opens}`);
      },
      runState: runState(),
      parallelCalls: 2,
      systemType: undefined,
      kindRequired: false,
    });
    await pool.connect();
    const signal = new AbortController().signal;
    const a = pool.lease(undefined);
    const b = pool.lease(undefined);
    const gotA = await a.take(signal);
    const gotB = await b.take(signal);
    assert.equal(opens, 2);
    const third = pool.lease(undefined);
    const fourth = pool.lease(undefined);
    const fifth = pool.lease(undefined);
    const thirdStop = new AbortController();
    const fourthStop = new AbortController();
    const fifthStop = new AbortController();
    const waiting = observed(third.take(thirdStop.signal));
    const aborted = observed(fourth.take(fourthStop.signal));
    try {
      await turns();
      // Waiting: nothing opened, nothing got.
      assert.equal(opens, 2);
      assert.deepEqual(waiting, {});
      // The fourth is aborted before any give-back: refused.
      fourthStop.abort();
      await turns();
      assert.ok(aborted.refused instanceof RequestAbortedError);
      // One connection given back: the waiting call gets it.
      a.release();
      await turns();
      assert.equal(waiting.got, gotA);
      // The other given back: the aborted one does not take it, so it is
      // idle for the next call.
      b.release();
      const next = observed(fifth.take(fifthStop.signal));
      await turns();
      assert.equal(next.got, gotB);
      assert.equal(opens, 2);
    } finally {
      thirdStop.abort();
      fourthStop.abort();
      fifthStop.abort();
      for (const lease of [a, b, third, fourth, fifth]) lease.release();
    }
  });

  it('a failed open frees its place: a call waiting at the bound opens at once', async () => {
    const failing = deferred<IAbapConnection>();
    const served = fakeConnectionFor('served');
    const results = [() => failing.promise, () => Promise.resolve(served)];
    let opens = 0;
    const pool = runConnectionPool({
      open: () => {
        opens += 1;
        if (opens === 1) return Promise.resolve(fakeConnectionFor('first'));
        const result = results.shift();
        assert.ok(result !== undefined);
        return result();
      },
      runState: runState(),
      parallelCalls: 2,
      systemType: undefined,
      kindRequired: false,
    });
    await pool.connect();
    const signal = new AbortController().signal;
    const first = pool.lease(undefined);
    await first.take(signal);
    const opener = pool.lease(undefined);
    const waiter = pool.lease(undefined);
    const waiterStop = new AbortController();
    const opening = observed(opener.take(signal));
    const waiting = observed(waiter.take(waiterStop.signal));
    try {
      await turns();
      // The bound is taken: the first connection leased, one open in flight.
      assert.deepEqual(waiting, {});
      failing.reject(new Error('the source refused'));
      await turns();
      assert.ok(opening.refused instanceof Error);
      // Served in the freed place, no give-back needed.
      assert.equal(opens, 3);
      assert.equal(waiting.got, served);
    } finally {
      failing.reject(new Error('the source refused'));
      waiterStop.abort();
      for (const lease of [first, opener, waiter]) lease.release();
    }
  });
});

/**
 * A connection whose session holds a lock is reserved from the lock until
 * its unlock (the owner's rule): only a call naming that lock's handle takes
 * it, even when it is idle; it counts against the bound; after the unlock
 * it is an ordinary connection again. Every case settles what it leaves
 * pending in `finally`.
 */
describe('a reserved connection', () => {
  /** A take observed without being awaited: its outcome, once settled. */
  function observed(take: Promise<IAbapConnection>) {
    const seen: { got?: IAbapConnection; refused?: unknown } = {};
    take.then(
      (got) => {
        seen.got = got;
      },
      (refused: unknown) => {
        seen.refused = refused;
      },
    );
    return seen;
  }

  /** A pool of `parallelCalls` whose first connection holds `H1`, idle. */
  async function reservedFirst(
    parallelCalls: number,
    release?: () => Promise<boolean>,
  ) {
    let opens = 0;
    const pool = runConnectionPool({
      open: async () => {
        opens += 1;
        return fakeConnectionFor(`c${opens}`);
      },
      runState: runState(),
      parallelCalls,
      systemType: undefined,
      kindRequired: false,
    });
    const first = await pool.connect();
    const locker = pool.lease(undefined);
    assert.equal(await locker.take(new AbortController().signal), first);
    locker.heldLocks.hold('H1', 'main', release);
    locker.release();
    return { pool, first, opens: () => opens };
  }

  it('is never leased to a call without its handle, even idle; after the unlock it is leased again', async () => {
    const { pool, first, opens } = await reservedFirst(1);
    const signal = new AbortController().signal;
    const other = pool.lease(undefined);
    const otherStop = new AbortController();
    const routed = pool.lease('H1');
    const waiting = observed(other.take(otherStop.signal));
    try {
      await turns();
      // Idle and reserved: the call without the handle waits, opens nothing.
      assert.deepEqual(waiting, {});
      assert.equal(opens(), 1);
      // The lock's own call takes it at once.
      assert.equal(await routed.take(signal), first);
      // Its unlock, then its give-back: the place is free for the waiter.
      routed.heldLocks.release('H1');
      routed.release();
      await turns();
      assert.equal(waiting.got, first);
      assert.equal(opens(), 1);
    } finally {
      otherStop.abort();
      routed.release();
      other.release();
    }
  });

  it('at bound 2 with one reserved, the other calls run one at a time on the other connection', async () => {
    const { pool, first, opens } = await reservedFirst(2);
    const signal = new AbortController().signal;
    const one = pool.lease(undefined);
    const two = pool.lease(undefined);
    const three = pool.lease(undefined);
    const twoStop = new AbortController();
    const threeStop = new AbortController();
    try {
      const gotOne = await one.take(signal);
      assert.notEqual(gotOne, first);
      assert.equal(opens(), 2);
      const second = observed(two.take(twoStop.signal));
      const third = observed(three.take(threeStop.signal));
      await turns();
      // The bound is taken: one reserved, one leased.
      assert.deepEqual(second, {});
      assert.deepEqual(third, {});
      one.release();
      await turns();
      assert.equal(second.got, gotOne);
      assert.deepEqual(third, {});
      two.release();
      await turns();
      assert.equal(third.got, gotOne);
      assert.equal(opens(), 2);
    } finally {
      twoStop.abort();
      threeStop.abort();
      for (const lease of [one, two, three]) lease.release();
    }
  });

  it("an unlock frees the place: a call waiting at the bound gets the lock's connection", async () => {
    const { pool, first } = await reservedFirst(2);
    const signal = new AbortController().signal;
    const busy = pool.lease(undefined);
    const waiter = pool.lease(undefined);
    const waiterStop = new AbortController();
    const routed = pool.lease('H1');
    try {
      const gotBusy = await busy.take(signal);
      const waiting = observed(waiter.take(waiterStop.signal));
      await turns();
      assert.deepEqual(waiting, {});
      assert.equal(await routed.take(signal), first);
      routed.heldLocks.release('H1');
      routed.release();
      await turns();
      // Not the busy one: the connection the unlock freed.
      assert.equal(waiting.got, first);
      assert.notEqual(waiting.got, gotBusy);
    } finally {
      waiterStop.abort();
      for (const lease of [busy, waiter, routed]) lease.release();
    }
  });
});

/**
 * The cleanup's release of a lock a script left held goes into its session
 * only in that session's turn: after the call in flight on it settles. Only
 * the host's shutdown cuts the wait, and then nothing is sent.
 */
describe("the cleanup's lock release", () => {
  async function routedInFlight() {
    const sent: string[] = [];
    let opens = 0;
    const pool = runConnectionPool({
      open: async () => {
        opens += 1;
        return fakeConnectionFor(`c${opens}`);
      },
      runState: runState(),
      parallelCalls: 2,
      systemType: undefined,
      kindRequired: false,
    });
    await pool.connect();
    const locker = pool.lease(undefined);
    await locker.take(new AbortController().signal);
    locker.heldLocks.hold('H1', 'main', async () => {
      sent.push('UNLOCK');
      return true;
    });
    locker.release();
    const routed = pool.lease('H1');
    await routed.take(new AbortController().signal);
    return { pool, routed, sent };
  }

  it('waits for the call in flight on the locked session, then unlocks', async () => {
    const { pool, routed, sent } = await routedInFlight();
    const releases = new AbortController();
    let answer: boolean | undefined;
    const releasing = pool.releaseLocks(releases.signal).then((all) => {
      answer = all;
    });
    try {
      await turns();
      assert.deepEqual(sent, []);
      assert.equal(answer, undefined);
      routed.release();
      await releasing;
      assert.deepEqual(sent, ['UNLOCK']);
      assert.equal(answer, true);
    } finally {
      routed.release();
      releases.abort();
      await releasing;
    }
  });

  it("the host's shutdown cuts the wait: nothing is sent, the release is not done", async () => {
    const { pool, routed, sent } = await routedInFlight();
    const releases = new AbortController();
    const releasing = pool.releaseLocks(releases.signal);
    try {
      await turns();
      releases.abort();
      assert.equal(await releasing, false);
      assert.deepEqual(sent, []);
    } finally {
      routed.release();
    }
  });
});
