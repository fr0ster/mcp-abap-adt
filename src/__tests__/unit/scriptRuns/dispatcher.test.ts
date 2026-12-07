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
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import * as z from 'zod';
import type { CallSite } from '../../../embeddable/admission/admitAndExecute';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import type { IAccessChecks } from '../../../lib/access/accessChecks';
import { parseTableEntry } from '../../../lib/access/accessLists';
import { listedAccessChecks } from '../../../lib/access/listedAccessChecks';
import type { IBackgroundRuns } from '../../../lib/backgroundRuns/contract';
import { noopLogger } from '../../../lib/handlerLogger';
import { defineTool } from '../../../lib/handlers/interfaces';
import { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { endConnection } from '../../../lib/ownedConnections';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import {
  detachedContext,
  dispatchScriptCall,
} from '../../../lib/scriptRuns/dispatcher';
import {
  scriptArgumentWords,
  scriptExcludedWords,
} from '../../../lib/scriptRuns/exclusions';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import { HeldLocks } from '../../../lib/state/heldLocks';
import { NO_IDLE_BOUND } from '../../../lib/state/idleBound';
import { adtStandIn } from '../../helpers/adtStandIn';
import { StandServer, silent } from '../backgroundRuns/harness';
import {
  boundRuns,
  type FakeConnection,
  fakeRunner,
  RecordingStore,
  type Seen,
  sapConnection,
  TestGroup,
  testEntries,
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
    const { site } = detachedContext(snapshot, run);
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
    const { site } = detachedContext(snapshot, {});
    assert.ok(site.heldLocks instanceof HeldLocks);
    assert.equal(site.heldLocks.routedByStateHandle, false);
    assert.equal(site.state.idleMinutes, NO_IDLE_BOUND);
  });
});

describe("a script's call", () => {
  it('refuses a tool a script may not call, running nothing', async () => {
    const w = world();
    const { snapshot } = await snapshotOf(w);
    const { site } = detachedContext(snapshot, {});
    const answer = await dispatchScriptCall(site, 'Session', {});
    assert.equal(answer.isError, true);
    assert.ok(textOf(answer).includes(scriptExcludedWords('Session')));
  });

  for (const argument of ['state_handle', 'background'] as const) {
    it(`refuses a ${argument} argument, running nothing`, async () => {
      const w = world();
      const { snapshot } = await snapshotOf(w);
      const { site } = detachedContext(snapshot, {});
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
    const { site, context } = detachedContext(snapshot, {});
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
      const { site, context } = detachedContext(snapshot, {});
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
      const { site, context } = detachedContext(snapshot, {});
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

  it("runs on the run's own connection, with the run's held locks and state", async () => {
    const w = world();
    const { snapshot } = await snapshotOf(w);
    const { site, context } = detachedContext(snapshot, {});
    const main = await context.connect();
    const answer = await dispatchScriptCall(site, 'Echo', { text: 'hi' });
    assert.equal(textOf(answer), 'hi');
    const seen = w.seen[0]?.context;
    assert.equal(seen?.connection, main);
    assert.notEqual(seen?.connection, w.starting);
    assert.equal(seen?.heldLocks, site.heldLocks);
    assert.equal(seen?.state, site.state);
    assert.equal(seen?.state.idleMinutes, NO_IDLE_BOUND);
  });

  it("a script's call carries the server's SQL line break (#363)", async () => {
    const w = world(undefined, 'lf');
    const { snapshot } = await snapshotOf(w);
    const { site, context } = detachedContext(snapshot, {});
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
    const { site, context } = detachedContext(source.snapshot, {});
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
