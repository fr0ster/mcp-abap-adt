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
import { compactReadOnlyEntries } from '@mcp-abap-adt/compact-readonly-entries';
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
import { withAnswerData } from '../../../lib/scriptRuns/answerData';
import {
  detachedContext,
  dispatchScriptCall,
  LOCK_ON_ANOTHER_SESSION_WORDS,
  runSessions,
  runState,
  SESSION_OUT_OF_RANGE_WORDS,
} from '../../../lib/scriptRuns/dispatcher';
import {
  scriptArgumentWords,
  scriptExcludedWords,
} from '../../../lib/scriptRuns/exclusions';
import {
  libraryDispatch,
  type MappedTool,
} from '../../../lib/scriptRuns/front';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import type { ScriptedRun } from '../../../lib/scriptRuns/start';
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
  CALLER as STAND_CALLER,
  type Stand,
  type StandOptions,
  sapConnection,
  settledWithin,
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

  it("runs a listed long tool in the call, on its session's connection: none of its own", async () => {
    const w = world();
    const { snapshot } = await snapshotOf(w);
    const { callSite, context } = detachedContext(snapshot, {}, 1);
    const site = callSite();
    const main = await context.connect();
    const answer = await dispatchScriptCall(site, 'SearchObject', {
      query: 'ZCL',
    });
    assert.equal(answer.isError, undefined);
    assert.equal(textOf(answer), 'found ZCL');
    // In the call, on session 0's connection: nothing else opened.
    assert.equal(w.seen[0]?.context.connection, main);
    assert.equal(w.fresh.length, 1);
    assert.ok(!w.events.some((event) => event.startsWith('logoff ')));
  });

  for (const [tool, args, answered] of [
    ['GetWhereUsed', { object_name: 'ZCL_X' }, 'used ZCL_X'],
    ['GetPackageContents', { package_name: 'ZPKG' }, 'contents ZPKG'],
  ] as const) {
    it(`runs ${tool} (an object-level rule; measured on premise) in the call where the session lists it with background`, async () => {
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
    it(`serves the compact HandlerRead's run mode (${label}) where the session lists it with background, as the model's same call is`, async () => {
      const w = world(new InMemoryBackgroundRuns());
      const { snapshot } = await snapshotOf(w);
      const { callSite, context } = detachedContext(snapshot, {}, 1);
      const site = callSite();
      assert.equal(
        'background' in
          (site.tools.get('HandlerRead')?.inputSchema.shape ?? {}),
        true,
      );
      await context.connect();
      const answer = await dispatchScriptCall(site, 'HandlerRead', { ...args });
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
    // The held locks of session 0, the site's own.
    assert.ok(seen?.heldLocks instanceof HeldLocks);
    assert.equal(seen?.heldLocks, site.heldLocks);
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
      result: withAnswerData({ content: [{ type: 'text', text: 'after' }] }),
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
        result: withAnswerData({ content: [{ type: 'text', text: 'after' }] }),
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
 * A run's sessions by key (spec "Connections", the owner's revision): a
 * call runs on the session its `{ session: n }` names, 0 by default; each
 * session's connection is opened by its first call, key 0's being the run's
 * main one; calls on one session run one at a time, in order, and sessions
 * run in parallel. From a lock until its unlock a session takes any call,
 * another lock included; a key outside the run's sessions is refused at
 * once, and a handle held on another session is refused in the session's
 * turn, in fixed words, nothing sent.
 */
describe("a script run's sessions by key", () => {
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

  /** Whether the run answered call `id` yet. */
  const answered = (child: FakeChild, id: number) =>
    child.sent.some(
      (message) => message.type === 'answer' && message.id === id,
    );

  /** Which of the run's connections sent requests whose URL holds `part`. */
  const sentOn = (s: Stand, part: string) =>
    s.opened
      .filter((connection) =>
        connection.requests.some((request) => request.url.includes(part)),
      )
      .map((connection) => connection.name);

  /** Every request the run's connections sent. */
  const allSent = (s: Stand) => s.opened.flatMap((c) => c.requests);

  const lock = { action: 'lock', object_type: 'CLASS', object_name: 'ZCL_A' };
  const update = {
    action: 'update',
    object_type: 'CLASS',
    object_name: 'ZCL_A',
    source_code: 'source text',
    lock_handle: HANDLE,
  };
  const unlock = { ...lock, action: 'unlock', lock_handle: HANDLE };

  /** A lock taken on session `session` by call `id`, answered. */
  async function locked(child: FakeChild, id: number, session = 0) {
    child.call(id, 'HandlerWrite', lock, [], session);
    const answer = await answerOf(child, id);
    assert.notEqual(answer.isError, true, answer.content[0]?.text);
    assert.equal(JSON.parse(answer.content[0]?.text ?? '').lock_handle, HANDLE);
  }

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

  it('bound 1: the compact chain lock → HandlerRead → update → unlock completes on session 0, the read sent stateless', async () => {
    const handlerGet = compactReadOnlyEntries().filter(
      (entry) => entry.toolDefinition.name === 'HandlerRead',
    );
    // Every connection a request went out on.
    const used = new Set<FakeConnection>();
    const { s, handle, child } = await running({
      parallelCalls: 1,
      entries: [...compactModifyEntries(), ...handlerGet],
      beforeRequest: async (connection) => {
        used.add(connection);
      },
    });
    await locked(child, 1);
    child.call(2, 'HandlerRead', {
      object_type: 'CLASS',
      object_name: 'ZCL_A',
    });
    const read = await answerOf(child, 2);
    assert.notEqual(read.isError, true, read.content[0]?.text);
    child.call(3, 'HandlerWrite', update);
    const updated = await answerOf(child, 3);
    assert.notEqual(updated.isError, true, updated.content[0]?.text);
    child.call(4, 'HandlerWrite', unlock);
    const unlocked = await answerOf(child, 4);
    assert.notEqual(unlocked.isError, true, unlocked.content[0]?.text);
    // One connection, the run's main one: everything ran on session 0,
    // the long read included.
    assert.equal(s.opened.length, 1);
    const [main] = s.opened;
    assert.ok(main !== undefined);
    assert.deepEqual([...used], [main]);
    const modeOf = (find: (url: string) => boolean) =>
      main.requests.flatMap((request, at) =>
        find(request.url) ? [main.requestModes[at]] : [],
      );
    // The lock in the session's stateful context; the read outside it.
    assert.deepEqual(
      modeOf((url) => url.includes('_action=LOCK')),
      ['stateful'],
    );
    // The read on the same connection, sent stateless: outside the lock's
    // context.
    const reads = main.requests.flatMap((request, at) =>
      request.method === 'GET' && request.url.includes('/oo/classes/zcl_a')
        ? [main.requestModes[at]]
        : [],
    );
    assert.ok(reads.length > 0, 'the read was sent');
    assert.ok(
      reads.every((mode) => mode === 'stateless'),
      reads.join(', '),
    );
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it('two sessions run in parallel, each on a connection of its own', async () => {
    const { s, handle, child } = await running({ parallelCalls: 2 });
    child.call(1, 'Wait', {}, [], 0);
    child.call(2, 'Wait', {}, [], 1);
    // Both in flight at once.
    await until(() => s.seen.length === 2);
    const [first, second] = s.seen.map((seen) => seen.context.connection);
    assert.ok(first !== undefined && second !== undefined);
    assert.notEqual(first, second);
    assert.equal(s.opened.length, 2);
    assert.notEqual(s.seen[0]?.context.heldLocks, s.seen[1]?.context.heldLocks);
    s.gate.resolve();
    await answerOf(child, 1);
    await answerOf(child, 2);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it("one session's calls run one at a time, in the order they came, on its one connection", async () => {
    const { s, handle, child } = await running({ parallelCalls: 3 });
    child.call(1, 'Wait', {}, [], 1);
    child.call(2, 'Echo', { text: 'second' }, [], 1);
    child.call(3, 'Echo', { text: 'third' }, [], 1);
    await until(() => s.seen.length === 1);
    await turns();
    // The later calls wait for the first: nothing of theirs ran.
    assert.equal(s.seen.length, 1);
    assert.equal(answered(child, 2), false);
    assert.equal(answered(child, 3), false);
    s.gate.resolve();
    await answerOf(child, 3);
    assert.deepEqual(
      s.events.filter((event) => event.startsWith('tool ')),
      [
        'tool Wait',
        'tool Wait answered',
        'tool Echo second',
        'tool Echo third',
      ],
    );
    // Session 1's one connection beside the main one, opened by its first call.
    assert.equal(s.opened.length, 2);
    const connections = new Set(s.seen.map((seen) => seen.context.connection));
    assert.deepEqual([...connections], [s.opened[1]]);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it('a session = the bound is refused at once, nothing opened or sent', async () => {
    const { s, handle, child } = await running({ parallelCalls: 2 });
    child.call(1, 'Echo', { text: 'out' }, [], 2);
    const refused = await answerOf(child, 1);
    assert.equal(refused.isError, true);
    assert.ok(
      refused.content[0]?.text.includes(SESSION_OUT_OF_RANGE_WORDS),
      refused.content[0]?.text,
    );
    assert.equal(s.opened.length, 1);
    assert.deepEqual(allSent(s), []);
    assert.equal(s.seen.length, 0);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it('an excluded or unknown tool on a session whose call is in flight is answered before that call settles', async () => {
    const { s, handle, child } = await running({ parallelCalls: 2 });
    child.call(1, 'Wait', {});
    await until(() => s.seen.length === 1);
    child.call(2, 'Session', {});
    const excluded = await answerOf(child, 2);
    assert.equal(excluded.isError, true);
    assert.ok(
      excluded.content[0]?.text.includes(scriptExcludedWords('Session')),
      excluded.content[0]?.text,
    );
    child.call(3, 'NoSuchTool', {});
    const unknown = await answerOf(child, 3);
    assert.equal(unknown.isError, true);
    assert.ok(
      unknown.content[0]?.text.includes('Tool NoSuchTool not found'),
      unknown.content[0]?.text,
    );
    // The call in flight on that session has not settled.
    assert.equal(answered(child, 1), false);
    s.gate.resolve();
    await answerOf(child, 1);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it('a negative session is refused at once by the dispatch, nothing opened or sent', async () => {
    const s = stand({ entries: compactModifyEntries() });
    const { context } = detachedContext(s.snapshot, { name: 'run' }, 2);
    const refused = await context.dispatch(
      'Echo',
      { text: 'out' },
      new AbortController().signal,
      -1,
    );
    assert.equal(refused.isError, true);
    assert.ok(textOf(refused).includes(SESSION_OUT_OF_RANGE_WORDS));
    assert.equal(s.opened.length, 0);
    assert.equal(s.seen.length, 0);
  });

  it('between a lock and its unlock, a create, an activate and a lock of another object run on that session', async () => {
    const { s, handle, child } = await running({ parallelCalls: 2 });
    await locked(child, 1);
    const [main] = s.opened;
    assert.ok(main !== undefined);
    // A create and an activate name no handle: they go on the locked
    // session (adt-clients sends them stateless, outside the lock's
    // context), refused by no gate.
    const sentBefore = main.requests.length;
    child.call(2, 'HandlerWrite', {
      action: 'create',
      object_type: 'CLASS',
      object_name: 'ZCL_NEW',
      description: 'new',
      package_name: '$TMP',
    });
    await answerOf(child, 2);
    child.call(3, 'HandlerWrite', {
      action: 'activate',
      objects: [{ object_name: 'ZCL_A', object_adt_type: 'CLAS/OC' }],
    });
    await answerOf(child, 3);
    assert.ok(
      main.requests
        .slice(sentBefore)
        .some((request) => request.method === 'POST'),
      'the create and the activate were sent on the locked session',
    );
    assert.equal(s.opened.length, 1);
    // A lock of another object on the same session: sent there (SAP alone
    // refuses a second lock of the same object).
    child.call(4, 'HandlerWrite', {
      ...lock,
      action: 'lock',
      object_name: 'ZCL_B',
    });
    const second = await answerOf(child, 4);
    assert.notEqual(second.isError, true, textOf(second));
    assert.ok(
      main.requests.some(
        (request) =>
          request.url.toLowerCase().includes('zcl_b') &&
          request.url.includes('_action=LOCK'),
      ),
    );
    assert.equal(s.opened.length, 1);
    // The calls naming the handle still run.
    child.call(5, 'HandlerWrite', update);
    assert.notEqual((await answerOf(child, 5)).isError, true);
    child.call(6, 'HandlerWrite', unlock);
    assert.notEqual((await answerOf(child, 6)).isError, true);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it('another session takes any call while one session holds a lock', async () => {
    const { s, handle, child } = await running({ parallelCalls: 2 });
    await locked(child, 1);
    child.call(
      2,
      'HandlerWrite',
      { ...lock, action: 'lock', object_name: 'ZCL_B' },
      [],
      1,
    );
    const other = await answerOf(child, 2);
    assert.notEqual(other.isError, true, other.content[0]?.text);
    assert.equal(s.opened.length, 2);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it("a handle held on another session is refused in the session's turn, nothing opened or sent", async () => {
    const { s, handle, child } = await running({ parallelCalls: 2 });
    await locked(child, 1);
    const before = allSent(s).length;
    child.call(2, 'HandlerWrite', update, [], 1);
    child.call(3, 'HandlerWrite', unlock, [], 1);
    for (const id of [2, 3]) {
      const refused = await answerOf(child, id);
      assert.equal(refused.isError, true, `call ${id}`);
      assert.ok(
        refused.content[0]?.text.includes(LOCK_ON_ANOTHER_SESSION_WORDS),
        refused.content[0]?.text,
      );
    }
    assert.equal(allSent(s).length, before);
    assert.equal(s.opened.length, 1);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it("a call under a handle the run does not hold is refused in the session's turn, sent on no connection", async () => {
    const { s, handle, child } = await running({ parallelCalls: 2 });
    child.call(1, 'HandlerWrite', update);
    const refused = await answerOf(child, 1);
    assert.equal(refused.isError, true);
    assert.ok(refused.content[0]?.text.includes(LOCK_NOT_HELD_HERE_WORDS));
    assert.deepEqual(allSent(s), []);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it("another run's lock handle is unknown to this run", async () => {
    const a = await running({ parallelCalls: 2 });
    await locked(a.child, 1);
    const b = await running({ parallelCalls: 2 });
    b.child.call(1, 'HandlerWrite', update);
    const refused = await answerOf(b.child, 1);
    assert.equal(refused.isError, true);
    assert.ok(refused.content[0]?.text.includes(LOCK_NOT_HELD_HERE_WORDS));
    assert.deepEqual(allSent(b.s), []);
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
    child.call(1, 'HandlerWrite', lock);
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

  it('core: two parallel writes on two sessions each lock, write and unlock inside their own call, each in its own session', async () => {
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
    child.call(
      1,
      'UpdateClass',
      { class_name: 'ZCL_A', source_code: 'source a' },
      [],
      0,
    );
    child.call(
      2,
      'UpdateClass',
      { class_name: 'ZCL_B', source_code: 'source b' },
      [],
      1,
    );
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

  it("one editor per lock: another session's end leaves the lock alone; its own session's end drops it", async () => {
    const { s, handle, child } = await running({ parallelCalls: 2 });
    child.call(1, 'Echo', { text: 'opens session 1' }, [], 1);
    await answerOf(child, 1);
    await locked(child, 2);
    const [main, other] = s.opened;
    assert.ok(main !== undefined && other !== undefined);
    assert.deepEqual(sentOn(s, '_action=LOCK'), [main.name]);
    // Session 1's SAP session ends; its next call replaces it on its key.
    await endConnection(other);
    child.call(3, 'Echo', { text: 'elsewhere' }, [], 1);
    await answerOf(child, 3);
    assert.equal(s.opened.length, 3);
    assert.equal(s.seen.at(-1)?.context.connection, s.opened[2]);
    // The lock is still held, on session 0.
    child.call(4, 'HandlerWrite', update);
    const updated = await answerOf(child, 4);
    assert.notEqual(updated.isError, true, updated.content[0]?.text);
    assert.deepEqual(sentOn(s, `lockHandle=${HANDLE}`), [main.name]);
    // Session 0's own SAP session ends (SAP reports it gone): replaced, and
    // the lock went with it.
    main.isConnected = () => false;
    child.call(5, 'HandlerWrite', unlock);
    const unlocked = await answerOf(child, 5);
    assert.equal(unlocked.isError, true);
    assert.ok(unlocked.content[0]?.text.includes(LOCK_NOT_HELD_HERE_WORDS));
    assert.deepEqual(sentOn(s, '_action=UNLOCK'), []);
    // A call that is no read runs again on session 0: its lock is gone.
    child.call(6, 'Wait', {});
    s.gate.resolve();
    assert.notEqual((await answerOf(child, 6)).isError, true);
    assert.equal(s.opened.length, 4);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it('a stop while a call under the lock is in flight: the UNLOCK goes out only after that call settles', async () => {
    const busy = deferred();
    const got: IAbapConnection[] = [];
    const { s, handle, child } = await running({
      parallelCalls: 2,
      entries: [
        ...compactModifyEntries(),
        heldTool('UnderLock', busy.promise, got, true),
      ],
    });
    await locked(child, 1, 1);
    const [lockerName] = sentOn(s, '_action=LOCK');
    child.call(2, 'UnderLock', { lock_handle: HANDLE }, [], 1);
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
    for (const connection of s.opened) {
      assert.equal(connection.logoffs, 1, connection.name);
    }
  });

  it('a stop while a lock is being taken on a session holding none: the UNLOCK goes out after the lock settles, then the logoff', async () => {
    const lockSent = deferred();
    let locking = false;
    const unlocks: string[] = [];
    const { s, handle, child } = await running({
      parallelCalls: 2,
      beforeRequest: async (connection, url) => {
        if (url.includes('_action=UNLOCK')) {
          unlocks.push(connection.name);
          s.events.push(`unlock ${connection.name}`);
        }
        if (url.includes('_action=LOCK')) {
          locking = true;
          await lockSent.promise;
        }
      },
    });
    child.call(1, 'HandlerWrite', lock, [], 1);
    await until(() => locking);
    const [, locker] = s.opened;
    assert.ok(locker !== undefined);
    const ofLocker = () =>
      s.events.filter(
        (event) =>
          event === `unlock ${locker.name}` ||
          event === `logoff ${locker.name}`,
      );
    let stopped = false;
    const stopping = s.owner.stop(handle, s.runs, 'stop').then((answer) => {
      stopped = true;
      return answer;
    });
    try {
      await turns();
      // The lock call is in flight on session 1: nothing logged off there
      // yet, the stop not yet answered.
      assert.equal(stopped, false);
      assert.deepEqual(ofLocker(), []);
    } finally {
      lockSent.resolve();
    }
    await stopping;
    assert.deepEqual(sentOn(s, '_action=LOCK'), [locker.name]);
    assert.deepEqual(unlocks, [locker.name]);
    assert.deepEqual(ofLocker(), [
      `unlock ${locker.name}`,
      `logoff ${locker.name}`,
    ]);
    const record = await s.runs.get(handle);
    assert.deepEqual(record?.cleanup_failures ?? [], []);
  });
});

/**
 * The long session's own connection stays the model's (the owner's check):
 * a run never takes it — its sessions open their own — and the model's calls
 * on it go through the instance's main flow one at a time, whatever the run
 * has in flight.
 */
describe("a run's sessions beside the long session", () => {
  it("the model's calls stay serial on the session's connection while the run's calls run in parallel on its own sessions", async () => {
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
      // The run's two calls in flight, each on a session of its own.
      child.call(1, 'Wait', {}, [], 0);
      child.call(2, 'Wait', {}, [], 1);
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
 * A real instance's source (`BaseMcpServer`'s snapshot), not the stands'
 * injected set: on a session holding a lock, any call runs — the compact
 * HandlerRead, `Echo` (which the real source does not declare read-only) and
 * a lock of another object.
 */
describe("a run's sessions on an instance's own source", () => {
  it('a lock, then HandlerRead, a call naming no handle and a lock of another object on the same session run', async () => {
    const events: string[] = [];
    const seen: Seen[] = [];
    const starting = sapConnection('starting', 'EMB', events);
    registerFreshConnectionFactory(starting, async () =>
      sapConnection('fresh', 'EMB', events),
    );
    const instance = new Instance(starting);
    instance.serve(
      new TestGroup([
        ...testEntries({ seen, events }),
        ...compactModifyEntries(),
      ]),
    );
    const source = await instance.source();
    assert.ok('snapshot' in source);
    const { context } = detachedContext(source.snapshot, {}, 1);
    await context.connect();
    const signal = new AbortController().signal;
    const lock = await context.dispatch(
      'HandlerWrite',
      { action: 'lock', object_type: 'CLASS', object_name: 'ZCL_A' },
      signal,
      0,
    );
    assert.notEqual(lock.isError, true, textOf(lock));
    const read = await context.dispatch(
      'HandlerRead',
      { object_type: 'CLASS', object_name: 'ZCL_A' },
      signal,
      0,
    );
    assert.notEqual(read.isError, true, textOf(read));
    assert.equal(textOf(read), 'got CLASS');
    const echo = await context.dispatch('Echo', { text: 'a write' }, signal, 0);
    assert.notEqual(echo.isError, true, textOf(echo));
    assert.ok(events.includes('tool Echo a write'));
    const second = await context.dispatch(
      'HandlerWrite',
      { action: 'lock', object_type: 'CLASS', object_name: 'ZCL_B' },
      signal,
      0,
    );
    assert.notEqual(second.isError, true, textOf(second));
    await context.dispose();
  });
});

/**
 * A session's turn (spec "Connections"): handed to its calls in the order
 * they asked; a waiter aborted before its turn is skipped. The cleanup's
 * release of a lock a script left held goes into its session only in that
 * session's turn: after the call in flight on it settles. Only the host's
 * shutdown cuts the wait, and then nothing is sent.
 */
describe("a session's turn", () => {
  const open = () => {
    let opens = 0;
    return async () => {
      opens += 1;
      return fakeConnectionFor(`c${opens}`);
    };
  };
  const any = { lockHandle: undefined, takesLock: false } as const;

  it("comes back on every refusal path of admit: refused, thrown, aborted — the session's next call runs", async () => {
    const sessions = runSessions({
      open: open(),
      runState: runState(),
      systemType: undefined,
      kindRequired: false,
    });
    const map = new Map([
      ['Tool', { entry: {}, readOnly: false }],
    ]) satisfies ReadonlyMap<string, MappedTool>;
    const ran: string[] = [];
    const callOn = (
      admit: ScriptedRun['admit'],
      label: string,
      signal: AbortSignal,
    ) =>
      libraryDispatch(
        { caller: STAND_CALLER, admit },
        map,
        'Tool',
        {},
        signal,
        async () => {
          ran.push(label);
          return { content: [] };
        },
        {
          notOfferedWords: true,
          place: (scope) => sessions.place(0, scope),
        },
      );
    const allowed: ScriptedRun['admit'] = () => ({ allowed: true });
    /** The session's next call: observed, so a turn kept fails at once. */
    const nextRuns = async (label: string) => {
      const stop = new AbortController();
      let settled = false;
      const next = callOn(allowed, label, stop.signal).then(
        () => {
          settled = true;
        },
        () => undefined,
      );
      try {
        await turns();
        assert.equal(settled, true, `the turn did not come back (${label})`);
      } finally {
        stop.abort();
        await next;
      }
    };
    const live = new AbortController().signal;
    // Refused by admit.
    const refusedAnswer = await callOn(
      () => ({ allowed: false, words: 'no' }),
      'refused',
      live,
    );
    assert.equal(refusedAnswer.isError, true);
    await nextRuns('after a refusal');
    // admit throws.
    const thrownAnswer = await callOn(
      () => {
        throw new Error('admit threw');
      },
      'thrown',
      live,
    );
    assert.equal(thrownAnswer.isError, true);
    await nextRuns('after a throw');
    // Aborted during an admit that never settles.
    const stop = new AbortController();
    const aborted = callOn(
      () => new Promise(() => undefined),
      'aborted',
      stop.signal,
    );
    // Observed, not awaited: an abort that does not end the admit fails at
    // once rather than waiting.
    let abortedWith: unknown;
    aborted.then(
      () => {
        abortedWith = 'answered';
      },
      (thrown: unknown) => {
        abortedWith = thrown;
      },
    );
    await turns();
    stop.abort();
    await turns();
    assert.ok(abortedWith instanceof RequestAbortedError, String(abortedWith));
    await nextRuns('after an abort');
    assert.deepEqual(ran, [
      'after a refusal',
      'after a throw',
      'after an abort',
    ]);
  });

  it('goes to the calls in the order they asked; an aborted waiter is skipped', async () => {
    const sessions = runSessions({
      open: open(),
      runState: runState(),
      systemType: undefined,
      kindRequired: false,
    });
    const signal = new AbortController().signal;
    const order: string[] = [];
    const first = await sessions.turn(0, any, signal);
    assert.ok(!('refused' in first));
    const stop = new AbortController();
    const turnOf = (name: string, given: AbortSignal) =>
      sessions.turn(0, any, given).then((turn) => {
        order.push(name);
        return turn;
      });
    const second = turnOf('second', signal);
    const aborted = turnOf('aborted', stop.signal);
    const refused = assert.rejects(aborted, RequestAbortedError);
    const third = turnOf('third', signal);
    stop.abort();
    await refused;
    await turns();
    assert.deepEqual(order, []);
    first.release();
    const got = await second;
    assert.ok(!('refused' in got));
    await turns();
    assert.deepEqual(order, ['second']);
    got.release();
    const last = await third;
    assert.ok(!('refused' in last));
    assert.deepEqual(order, ['second', 'third']);
    last.release();
  });

  it('comes back when admitting a call throws: the next call on that session runs', async () => {
    const opened: FakeConnection[] = [];
    const sessions = runSessions({
      open: async () => {
        const connection = fakeConnectionFor(`c${opened.length + 1}`);
        opened.push(connection);
        return connection;
      },
      runState: runState(),
      systemType: undefined,
      kindRequired: false,
    });
    const signal = new AbortController().signal;
    const locker = await sessions.turn(0, any, signal);
    assert.ok(!('refused' in locker));
    const first = await locker.take(signal);
    locker.heldLocks.hold('H1');
    // A held-locks listener that throws once, at the next change.
    let armed = true;
    locker.heldLocks.observe(() => {
      if (!armed) return;
      armed = false;
      throw new Error('a listener threw');
    });
    locker.release();
    // SAP ended the session: the next turn drops its locks, which notifies.
    first.isConnected = () => false;
    await assert.rejects(sessions.turn(0, any, signal), /a listener threw/);
    // The turn came back: the session's next call takes it at once. Observed
    // rather than awaited, so a turn kept is a failure, not a wait; the
    // case's own abort settles it either way.
    const nextStop = new AbortController();
    const taking = sessions.turn(0, any, nextStop.signal);
    let granted = false;
    taking.then(
      () => {
        granted = true;
      },
      () => undefined,
    );
    try {
      await turns();
      assert.equal(granted, true, 'the turn did not come back');
    } finally {
      nextStop.abort();
    }
    const next = await taking;
    assert.ok(!('refused' in next));
    const replaced = await next.take(signal);
    assert.notEqual(replaced, first);
    assert.equal(opened.length, 2);
    next.release();
  });

  async function inFlightUnderLock() {
    const sent: string[] = [];
    const sessions = runSessions({
      open: open(),
      runState: runState(),
      systemType: undefined,
      kindRequired: false,
    });
    await sessions.connect();
    const signal = new AbortController().signal;
    const locker = await sessions.turn(0, any, signal);
    assert.ok(!('refused' in locker));
    await locker.take(signal);
    locker.heldLocks.hold('H1', 'main', async () => {
      sent.push('UNLOCK');
      return true;
    });
    locker.release();
    const routed = await sessions.turn(
      0,
      { lockHandle: 'H1', takesLock: false },
      signal,
    );
    assert.ok(!('refused' in routed));
    await routed.take(signal);
    return { sessions, routed, sent };
  }

  it('the cleanup waits for the call in flight on the locked session, then unlocks', async () => {
    const { sessions, routed, sent } = await inFlightUnderLock();
    const releases = new AbortController();
    let answer: boolean | undefined;
    const releasing = sessions.endSessions(releases.signal).then((all) => {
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

  it('a lock held with no release is not released: the cleanup answers false', async () => {
    const sessions = runSessions({
      open: open(),
      runState: runState(),
      systemType: undefined,
      kindRequired: false,
    });
    await sessions.connect();
    const signal = new AbortController().signal;
    const locker = await sessions.turn(0, any, signal);
    assert.ok(!('refused' in locker));
    await locker.take(signal);
    locker.heldLocks.hold('H1', 'own');
    locker.release();
    assert.equal(await settledWithin(sessions.endSessions(signal)), false);
    assert.equal(locker.heldLocks.holds('H1'), false);
  });

  it('a lock whose session SAP ended went with it: nothing sent, no failure', async () => {
    const opened: FakeConnection[] = [];
    const sessions = runSessions({
      open: async () => {
        const connection = fakeConnectionFor(`c${opened.length + 1}`);
        opened.push(connection);
        return connection;
      },
      runState: runState(),
      systemType: undefined,
      kindRequired: false,
    });
    await sessions.connect();
    const signal = new AbortController().signal;
    const locker = await sessions.turn(0, any, signal);
    assert.ok(!('refused' in locker));
    await locker.take(signal);
    const sent: string[] = [];
    locker.heldLocks.hold('H1', 'main', async () => {
      sent.push('UNLOCK');
      return true;
    });
    locker.heldLocks.hold('H2', 'main');
    locker.release();
    const [main] = opened;
    assert.ok(main !== undefined);
    main.isConnected = () => false;
    assert.equal(await settledWithin(sessions.endSessions(signal)), true);
    assert.deepEqual(sent, []);
  });

  it("the host's shutdown cuts a release under way: the session is logged off at once, a late answer starts nothing", async () => {
    const opened: FakeConnection[] = [];
    const sessions = runSessions({
      open: async () => {
        const connection = fakeConnectionFor(`c${opened.length + 1}`);
        opened.push(connection);
        return connection;
      },
      runState: runState(),
      systemType: undefined,
      kindRequired: false,
    });
    await sessions.connect();
    const signal = new AbortController().signal;
    const locker = await sessions.turn(0, any, signal);
    assert.ok(!('refused' in locker));
    await locker.take(signal);
    const unlock = deferred<boolean>();
    let releases = 0;
    locker.heldLocks.hold('H1', 'main', () => {
      releases += 1;
      return unlock.promise;
    });
    locker.release();
    const shutdown = new AbortController();
    const ending = sessions.endSessions(shutdown.signal);
    try {
      await until(() => releases === 1);
      shutdown.abort();
      assert.equal(await settledWithin(ending), false);
      const [main] = opened;
      assert.equal(main?.logoffs, 1);
    } finally {
      unlock.resolve(true);
    }
    await turns();
    assert.equal(releases, 1);
  });

  it('a logoff the run sent itself is not SAP ending the session: the lock left is recorded not released', async () => {
    const opened: FakeConnection[] = [];
    const sessions = runSessions({
      open: async () => {
        const connection = fakeConnectionFor(`c${opened.length + 1}`);
        opened.push(connection);
        return connection;
      },
      runState: runState(),
      systemType: undefined,
      kindRequired: false,
    });
    await sessions.connect();
    const signal = new AbortController().signal;
    const locker = await sessions.turn(0, any, signal);
    assert.ok(!('refused' in locker));
    await locker.take(signal);
    locker.heldLocks.hold('H1', 'main', async () => true);
    locker.release();
    const [main] = opened;
    assert.ok(main !== undefined);
    // The process's shutdown: its forced logoff, then the run's cleanup
    // under the aborted signal.
    await endConnection(main);
    const shutdown = new AbortController();
    shutdown.abort();
    assert.equal(
      await settledWithin(sessions.endSessions(shutdown.signal)),
      false,
    );
  });

  it("a session's connection still opening is logged off by that session's own end, while a locked session waits", async () => {
    const opening = fakeConnectionFor('opening');
    let opens = 0;
    const sessions = runSessions({
      open: async (born) => {
        opens += 1;
        if (opens === 1) return fakeConnectionFor('main');
        born(opening);
        // Its connect never settles on its own.
        return new Promise<IAbapConnection>(() => undefined);
      },
      runState: runState(),
      systemType: undefined,
      kindRequired: false,
    });
    await sessions.connect();
    const signal = new AbortController().signal;
    // Session 0 holds a lock and has a call in flight.
    const locker = await sessions.turn(0, any, signal);
    assert.ok(!('refused' in locker));
    await locker.take(signal);
    locker.heldLocks.hold('H1', 'main', async () => true);
    locker.release();
    const busy = await sessions.turn(0, any, signal);
    assert.ok(!('refused' in busy));
    // Session 1's call opens its connection, which is still connecting.
    const stop = new AbortController();
    const second = await sessions.turn(1, any, stop.signal);
    assert.ok(!('refused' in second));
    const taking = second.take(stop.signal);
    taking.catch(() => undefined);
    await until(() => opens === 2);
    stop.abort();
    second.release();
    const releases = new AbortController();
    const ending = sessions.endSessions(releases.signal);
    try {
      await until(() => opening.logoffs === 1);
    } finally {
      busy.release();
    }
    assert.equal(await settledWithin(ending), true);
  });

  it("the host's shutdown cuts the cleanup's wait: nothing is sent, the release is not done", async () => {
    const { sessions, routed, sent } = await inFlightUnderLock();
    const releases = new AbortController();
    const releasing = sessions.endSessions(releases.signal);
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
