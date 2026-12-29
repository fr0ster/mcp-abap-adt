/**
 * The script-run tools (spec §2, §4): `RunScript`, `StopScript`,
 * `GetScriptRun` and compact's `HandlerScript` (`run`, `stop`, `get`,
 * `list`), called by an MCP client on a server instance whose
 * host gave an owner of script runs — each answer's shape exactly, every
 * refusal with nothing reserved; listed only with an owner; a run is
 * `[read-only]` in no set: its program reaches the run tools, in `ro` too.
 *
 * Runs in the unit suite: an injected instance on recording connections,
 * the runner's children fakes speaking its wire (`runHarness.ts`).
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import {
  latch,
  resetProcessLatchForTests,
  shutdownRefusalAnswer,
} from '../../../lib/activeTools';
import {
  FRESH_CONNECTION_UNAVAILABLE_WORDS,
  NO_RUN_CONNECTION_SOURCE_WORDS,
  SCRIPT_OWNER_UNKNOWN_WORDS,
  SCRIPT_RUN_DISCARD_FAILED_WORDS,
  SCRIPT_RUN_NOT_AVAILABLE_WORDS,
  SCRIPT_RUNS_UNAVAILABLE_WORDS,
  SCRIPT_TOOL_NAME_CONFLICT_WORDS,
  SCRIPT_TOOLS_UNAVAILABLE_WORDS,
  scriptRunLimitWords,
  serverRefusalOf,
} from '../../../lib/auth/serverRefusal';
import {
  capabilitiesJson,
  UNKNOWN_CAPABILITIES,
} from '../../../lib/capabilities/capabilityMap';
import { partsOfDescription } from '../../../lib/description';
import { noopLogger } from '../../../lib/handlerLogger';
import type { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import { ResourceHandlersGroup } from '../../../lib/resources/group';
import { scriptEligible } from '../../../lib/scriptRuns/eligibility';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import {
  type ScriptRunToolsSource,
  scriptRunTools,
} from '../../../lib/scriptRuns/port';
import { SCRIPT_RUNNER_UNAVAILABLE_WORDS } from '../../../lib/scriptRuns/run';
import { startsScriptRun } from '../../../lib/scriptRuns/tools';
import { LongSession } from '../../../lib/state/longSession';
import {
  compactReadOnlyToolSetOf,
  compactToolSetOf,
  fullReadOnlyToolSet,
  fullToolSet,
  registryOf,
  type ToolSet,
} from '../../../lib/toolSet';
import { clientOf } from '../backgroundRuns/harness';
import { noteFaults, purposeFaults } from '../descriptions/descriptionRules';
import {
  boundRuns,
  type FakeChild,
  fakeRunner,
  RecordingStore,
  sapConnection,
  until,
} from './runHarness';

/** What a start tells `mcp.capabilities()` where no discovery was adopted. */
const NO_CAPABILITIES = capabilitiesJson(UNKNOWN_CAPABILITIES);

afterEach(() => {
  resetProcessLatchForTests();
});

const SETS: ReadonlyArray<readonly [string, ToolSet]> = [
  ['core', fullToolSet],
  ['core-ro', fullReadOnlyToolSet],
  [
    'compact',
    compactToolSetOf({
      readOnly: compactReadOnlyEntries,
      data: compactDataEntries,
      modify: compactModifyEntries,
    }),
  ],
  [
    'compact-ro',
    compactReadOnlyToolSetOf({
      readOnly: compactReadOnlyEntries,
      data: compactDataEntries,
      run: compactRunEntries,
    }),
  ],
];

const FULL_NAMES = [
  'RunScript',
  'RunScripts',
  'StopScript',
  'GetScriptRun',
] as const;
const COMPACT_NAMES = ['HandlerScript'] as const;
const scriptEntryNames: ReadonlySet<string> = new Set([
  ...FULL_NAMES,
  ...COMPACT_NAMES,
]);
const namesOf = (kind: string) =>
  kind.startsWith('compact') ? COMPACT_NAMES : FULL_NAMES;

/** An instance on an injected connection, registering `registry`. */
class ScriptServer extends BaseMcpServer {
  constructor(
    connection: IAbapConnection,
    registry: CompositeHandlersRegistry,
    options: { owner?: ScriptRunOwner } = {},
  ) {
    super({
      name: 'script-tools',
      logger: noopLogger,
      systemType: 'onprem',
      ...(options.owner !== undefined ? { scriptRunOwner: options.owner } : {}),
    });
    this.setConnectionContext({ kind: 'injected', connection });
    this.registerHandlers(registry);
  }
  /** The snapshot a run started now would take. */
  source() {
    return this.scriptRunSource(new AbortController().signal);
  }
}

/** A stand: an owner on a recording store and fake children, a server of `set`. */
function stand(
  set: ToolSet = fullToolSet,
  options: {
    startingUser?: string;
    runnerFails?: boolean;
    scriptRunsParallel?: number;
  } = {},
) {
  const events: string[] = [];
  const store = new RecordingStore(events);
  const runner = fakeRunner(events, {
    ...(options.runnerFails === true ? { fails: true } : {}),
  });
  const owner = new ScriptRunOwner({
    store,
    runner,
    ...(options.scriptRunsParallel !== undefined
      ? { scriptRunsParallel: options.scriptRunsParallel }
      : {}),
  });
  const starting = sapConnection(
    'starting',
    options.startingUser ?? 'EMBEDDED_SAP',
    events,
  );
  registerFreshConnectionFactory(starting, async () =>
    sapConnection('run', 'EMBEDDED_SAP', events),
  );
  const server = new ScriptServer(
    starting,
    registryOf(set, 'stdio', { dataTools: false }),
    { owner },
  );
  return { events, store, runner, owner, server };
}

type Stand = ReturnType<typeof stand>;

/** Starts a run through `tool`, playing the child up to `ready`. */
async function started(
  s: Stand,
  call: Awaited<ReturnType<typeof clientOf>>['call'],
  tool = 'RunScript',
) {
  const before = s.runner.children.length;
  const answer = call(...startCall(tool, 'return 1', false));
  await until(() => s.runner.children.length > before);
  const child = s.runner.children[before] as FakeChild;
  child.ready();
  return { answer: oneOf(await answer), child };
}

/**
 * The call that starts one script through `tool`: `RunScript` with the
 * script, or compact's `HandlerScript` `run` with a list of one.
 */
function startCall(
  tool: string,
  script: string,
  wait?: boolean,
): [string, Record<string, unknown>] {
  const waits = wait === undefined ? {} : { wait };
  return tool === 'HandlerScript'
    ? [tool, { action: 'run', runs: [{ script }], ...waits }]
    : [tool, { script, ...waits }];
}

/** An answer of one run: compact's list of one, as its one item. */
function oneOf<T extends { payload: Record<string, unknown> }>(answer: T): T {
  const runs = answer.payload.runs;
  if (!Array.isArray(runs) || runs.length !== 1 || 'handle' in answer.payload)
    return answer;
  const [item] = runs;
  assert.ok(typeof item === 'object' && item !== null);
  return { ...answer, payload: { ...item } };
}

/** The description of the first field `name` anywhere in a JSON schema. */
function fieldDescription(schema: unknown, name: string): string | undefined {
  if (typeof schema !== 'object' || schema === null) return undefined;
  const properties: unknown = Reflect.get(schema, 'properties');
  if (typeof properties === 'object' && properties !== null) {
    const field: unknown = Reflect.get(properties, name);
    if (typeof field === 'object' && field !== null) {
      const description: unknown = Reflect.get(field, 'description');
      if (typeof description === 'string') return description;
    }
  }
  for (const value of Object.values(schema)) {
    const found = Array.isArray(value)
      ? value.map((each) => fieldDescription(each, name)).find(Boolean)
      : fieldDescription(value, name);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** The set of `kind`. */
function setNamed(kind: string): ToolSet {
  const set = SETS.find(([each]) => each === kind)?.[1];
  assert.ok(set !== undefined, kind);
  return set;
}

/** The entry named `name` in any set. */
function entryNamed(name: string) {
  const entry = SETS.flatMap(([, set]) =>
    set
      .groups(noConnectionContext(), 'stdio', { dataTools: false })
      .flatMap((group) => group.getHandlers()),
  ).find((each) => each.toolDefinition.name === name);
  assert.ok(entry !== undefined, name);
  return entry;
}

/**
 * An instance as Streamable HTTP serves one: every tool declares
 * `state_handle`, calls are admitted by its long session, and this
 * request carried no handle (no `SessionOpen` before).
 */
class LongSessionScriptServer extends BaseMcpServer {
  constructor(
    connection: IAbapConnection,
    registry: CompositeHandlersRegistry,
    owner: ScriptRunOwner,
  ) {
    super({
      name: 'script-tools-http',
      logger: noopLogger,
      systemType: 'onprem',
      scriptRunOwner: owner,
      stateHandleArgument: true,
      longSession: new LongSession(),
    });
    this.setConnectionContext({ kind: 'injected', connection });
    this.registerHandlers(registry);
  }
}

describe('the script-run tools are listed', () => {
  for (const [kind, set] of SETS) {
    it(`in ${kind} with an owner of script runs, and not without one`, async () => {
      const connection = sapConnection('c', 'U');
      const registry = registryOf(set, 'stdio', { dataTools: false });
      const withOwner = new ScriptServer(connection, registry, {
        owner: new ScriptRunOwner({
          store: new RecordingStore([]),
          runner: fakeRunner([]),
        }),
      });
      const without = new ScriptServer(connection, registry);
      for (const [server, listed] of [
        [withOwner, true],
        [without, false],
      ] as const) {
        const client = await clientOf(server);
        try {
          const names = new Set(
            (await client.list()).tools.map((tool) => tool.name),
          );
          for (const name of namesOf(kind)) {
            assert.equal(names.has(name), listed, `${kind} ${name}`);
          }
          // The other names' tools are never listed in this set.
          for (const name of kind.startsWith('compact')
            ? FULL_NAMES
            : COMPACT_NAMES) {
            assert.equal(names.has(name), false, `${kind} ${name}`);
          }
        } finally {
          await client.close();
        }
      }
    });
  }
});

describe('the [read-only] tag of the script-run tools', () => {
  for (const [kind, set] of SETS) {
    it(`${kind}: every script-run tool is [read-only] but the run`, () => {
      const entries = set
        .groups(noConnectionContext(), 'stdio', { dataTools: true })
        .flatMap((group) => group.getHandlers())
        .filter((entry) =>
          (namesOf(kind) as readonly string[]).includes(
            entry.toolDefinition.name,
          ),
        );
      assert.equal(entries.length, kind.startsWith('compact') ? 1 : 4);
      for (const entry of entries) {
        const name = entry.toolDefinition.name;
        // The run changes the system through the set's writes; the stop
        // ends a process and the read reads: both change nothing in SAP.
        const run = startsScriptRun(name);
        assert.equal(
          entry.toolDefinition.description.startsWith('[read-only] '),
          !run,
          name,
        );
        // Connectionless; a script starts its sub-runs with the single
        // run tool alone: several runs in one call are the model's, and a
        // sub-run has no handle to read or stop.
        // Compact's one tool is a run start by its `run` action; a script
        // reaches no other action (scriptExcludedAction).
        const single = name === 'RunScript' || name === 'HandlerScript';
        assert.equal(entry.connectionless, true, name);
        assert.equal(entry.scriptExcluded, single ? undefined : 'script', name);
        assert.equal(entry.scriptRunStart, single ? true : undefined, name);
        assert.equal(scriptEligible(entry), single, name);
      }
    });
  }

  for (const [kind, full] of [
    ['core-ro', fullToolSet],
    ['compact-ro', SETS[2]?.[1]],
  ] as const) {
    it(`${kind}: a script reaches only the read tools the set serves`, async () => {
      const set = SETS.find(([each]) => each === kind)?.[1];
      assert.ok(set !== undefined && full !== undefined);
      const served = (each: ToolSet) =>
        new Set(
          each
            .groups(noConnectionContext(), 'stdio', { dataTools: false })
            .flatMap((group) => group.getHandlers())
            .filter(scriptEligible)
            .map((entry) => entry.toolDefinition.name),
        );
      const readNames = served(set);
      const writeOnly = [...served(full)].filter(
        (name) => !readNames.has(name),
      );
      assert.ok(writeOnly.length > 0);
      const { server } = stand(set);
      const source = await server.source();
      assert.ok('snapshot' in source);
      // What the run's dispatcher admits: the session's tools its
      // eligibility leaves (spec §6.2).
      const reachable = [...source.snapshot.tools]
        .filter(([, tool]) => scriptEligible(tool.entry))
        .map(([name]) => name);
      assert.ok(reachable.length > 0);
      assert.deepEqual(
        reachable.filter((name) => writeOnly.includes(name)),
        [],
      );
      assert.deepEqual(
        reachable.filter((name) => !readNames.has(name)),
        [],
      );
    });
  }
});

describe('RunScript (spec §2.1)', () => {
  it('wait: false answers { handle, state: running, started_at } once the script was handed over', async () => {
    const s = stand();
    const client = await clientOf(s.server);
    try {
      const { answer, child } = await started(s, client.call);
      assert.equal(answer.isError, false);
      assert.deepEqual(Object.keys(answer.payload), [
        'handle',
        'state',
        'started_at',
      ]);
      assert.equal(answer.payload.state, 'running');
      assert.equal(typeof answer.payload.handle, 'string');
      assert.equal(
        new Date(String(answer.payload.started_at)).toISOString(),
        answer.payload.started_at,
      );
      assert.deepEqual(child.sent, [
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
    } finally {
      await client.close();
    }
  });

  it('a startup failure after the reservation: { handle, state: failed, started_at, error }', async () => {
    const s = stand(fullToolSet, { runnerFails: true });
    const client = await clientOf(s.server);
    try {
      const answer = await client.call('RunScript', {
        script: 'return 1',
        wait: false,
      });
      assert.equal(answer.isError, false);
      assert.deepEqual(Object.keys(answer.payload), [
        'handle',
        'state',
        'started_at',
        'error',
      ]);
      assert.equal(answer.payload.state, 'failed');
      assert.deepEqual(answer.payload.error, {
        message: SCRIPT_RUNNER_UNAVAILABLE_WORDS,
      });
    } finally {
      await client.close();
    }
  });

  it('refused script_owner_unknown with nothing reserved: SAP names no user for the starting connection', async () => {
    const s = stand(fullToolSet, { startingUser: '' });
    const client = await clientOf(s.server);
    try {
      const answer = await client.call('RunScript', { script: 'return 1' });
      assert.equal(answer.isError, true);
      assert.deepEqual(answer.payload, {
        error: 'script_owner_unknown',
        message: SCRIPT_OWNER_UNKNOWN_WORDS,
      });
      assert.equal(s.events.includes('reserve'), false);
      assert.equal(s.runner.children.length, 0);
    } finally {
      await client.close();
    }
  });

  it('refused script_runs_unavailable with nothing reserved: no system', async () => {
    const s = stand();
    const connection = sapConnection('nowhere', 'U');
    connection.getBaseUrl = async () => undefined as never;
    const server = new ScriptServer(
      connection,
      registryOf(fullToolSet, 'stdio', { dataTools: false }),
      { owner: s.owner },
    );
    const client = await clientOf(server);
    try {
      const answer = await client.call('RunScript', { script: 'return 1' });
      assert.equal(answer.isError, true);
      assert.deepEqual(answer.payload, {
        error: 'script_runs_unavailable',
        message: SCRIPT_RUNS_UNAVAILABLE_WORDS,
      });
      assert.equal(s.events.includes('reserve'), false);
    } finally {
      await client.close();
    }
  });

  for (const tool of ['RunScript', 'HandlerScript'] as const) {
    it(`${tool} refused script_run_limit at the session's limit of executing runs; nothing reserved`, async () => {
      const set =
        tool === 'RunScript' ? fullToolSet : (SETS[2]?.[1] as ToolSet);
      const s = stand(set);
      s.store.reserve = async () => {
        s.events.push('reserve');
        return { refused: 'limit' as const, limit: 16 };
      };
      const client = await clientOf(s.server);
      try {
        // Compact's runs held in the session are its `wait: false` ones: the
        // refusal is the item's, the call's list answered.
        const compact = tool === 'HandlerScript';
        const answer = oneOf(
          await client.call(
            ...startCall(tool, 'return 1', compact ? false : undefined),
          ),
        );
        const refusal = compact ? answer.payload.error : answer.payload;
        assert.equal(answer.isError, !compact);
        if (compact) assert.equal(answer.payload.state, 'failed');
        assert.deepEqual(refusal, {
          error: 'script_run_limit',
          message: scriptRunLimitWords(16),
        });
        assert.equal(
          scriptRunLimitWords(16),
          '16 runs are executing in this session; wait for one to end or stop one',
        );
        assert.equal(s.runner.children.length, 0);
      } finally {
        await client.close();
      }
    });
  }

  it('refused with the shutdown refusal once the shutdown began, nothing reserved', async () => {
    const s = stand();
    const client = await clientOf(s.server);
    try {
      latch();
      const answer = await client.call('RunScript', { script: 'return 1' });
      assert.equal(answer.isError, true);
      assert.deepEqual(
        answer.content,
        shutdownRefusalAnswer().content as unknown,
      );
      assert.equal(s.events.includes('reserve'), false);
    } finally {
      resetProcessLatchForTests();
      await client.close();
    }
  });
});

describe('RunScript with wait: the call answers once the run ended', () => {
  /** Starts a run with `wait` through `tool`, playing the child up to `ready`. */
  async function startedWaiting(
    s: Stand,
    call: Awaited<ReturnType<typeof clientOf>>['call'],
    tool = 'RunScript',
  ) {
    const before = s.runner.children.length;
    let settled = false;
    const answer = call(...startCall(tool, 'return 1', true)).then((value) => {
      settled = true;
      return value;
    });
    await until(() => s.runner.children.length > before);
    const child = s.runner.children[before] as FakeChild;
    child.ready();
    await until(() => child.sent.length > 0);
    return { answer, child, settled: () => settled };
  }

  it('HandlerScript run waits: answers nothing while the script runs, then a list of one ended run, held in no session list', async () => {
    const s = stand(setNamed('compact'));
    const client = await clientOf(s.server);
    try {
      const run = await startedWaiting(s, client.call, 'HandlerScript');
      const listed = await client.call('HandlerScript', { action: 'list' });
      assert.equal(run.settled(), false);
      // A waiting run is the call's alone: no handle, no session record.
      assert.deepEqual(listed.payload.runs, []);
      run.child.done({ n: 1 }, ['a line']);
      const done = await run.answer;
      assert.equal(done.isError, false);
      assert.equal((done.payload.runs as unknown[]).length, 1);
      const answer = oneOf(done);
      assert.equal(answer.payload.state, 'finished');
      assert.deepEqual(answer.payload.result, { n: 1 });
      assert.deepEqual(answer.payload.log, ['a line']);
      assert.equal('handle' in answer.payload, false);
    } finally {
      await client.close();
    }
  });

  for (const tool of ['RunScript'] as const) {
    it(`${tool}: answers nothing while the script runs, then GetScriptRun's ended document`, async () => {
      const set = SETS.find(([kind]) => kind === 'core')?.[1];
      assert.ok(set);
      const s = stand(set);
      const client = await clientOf(s.server);
      try {
        const run = await startedWaiting(s, client.call, tool);
        const listed = await client.call('GetScriptRun', {});
        assert.equal(run.settled(), false);
        const runs = listed.payload.runs as Array<{ state: string }>;
        assert.equal(runs[0]?.state, 'running');
        run.child.done({ n: 1 }, ['a line']);
        const answer = await run.answer;
        assert.equal(answer.isError, false);
        assert.deepEqual(Object.keys(answer.payload), [
          'handle',
          'state',
          'started_at',
          'ended_at',
          'result',
          'calls',
          'log',
        ]);
        assert.equal(answer.payload.state, 'finished');
        assert.deepEqual(answer.payload.result, { n: 1 });
        assert.deepEqual(answer.payload.log, ['a line']);
        const read = await client.call('GetScriptRun', {
          handle: answer.payload.handle,
        });
        assert.deepEqual(read.payload, answer.payload);
      } finally {
        await client.close();
      }
    });
  }

  it('a script that throws: the ended document with its error', async () => {
    const s = stand();
    const client = await clientOf(s.server);
    try {
      const run = await startedWaiting(s, client.call);
      run.child.failed('boom');
      const answer = await run.answer;
      assert.equal(answer.payload.state, 'failed');
      assert.deepEqual(answer.payload.error, { message: 'boom' });
      assert.equal('result' in answer.payload, false);
    } finally {
      await client.close();
    }
  });

  it('a stop from another call ends the wait: stopped, stopped_by stop', async () => {
    const s = stand();
    const client = await clientOf(s.server);
    try {
      const run = await startedWaiting(s, client.call);
      const listed = await client.call('GetScriptRun', {});
      const handle = (listed.payload.runs as Array<{ handle: string }>)[0]
        ?.handle;
      assert.equal(typeof handle, 'string');
      await client.call('StopScript', { handle });
      const answer = await run.answer;
      assert.equal(answer.payload.handle, handle);
      assert.equal(answer.payload.state, 'stopped');
      assert.equal(answer.payload.stopped_by, 'stop');
    } finally {
      await client.close();
    }
  });

  it('a startup failure: the ended document of the failed run, at once', async () => {
    const s = stand(fullToolSet, { runnerFails: true });
    const client = await clientOf(s.server);
    try {
      const answer = await client.call('RunScript', {
        script: 'return 1',
        wait: true,
      });
      assert.equal(answer.isError, false);
      assert.equal(answer.payload.state, 'failed');
      assert.deepEqual(answer.payload.error, {
        message: SCRIPT_RUNNER_UNAVAILABLE_WORDS,
      });
      assert.equal(typeof answer.payload.ended_at, 'string');
    } finally {
      await client.close();
    }
  });

  for (const tool of ['RunScript', 'HandlerScript'] as const) {
    it(`${tool} without wait waits: answers nothing while the script runs, then the ended document`, async () => {
      const set = SETS.find(([kind]) =>
        tool === 'RunScript' ? kind === 'core' : kind === 'compact',
      )?.[1];
      assert.ok(set);
      const s = stand(set);
      const client = await clientOf(s.server);
      try {
        const before = s.runner.children.length;
        let settled = false;
        const pending = client
          .call(...startCall(tool, 'return 1'))
          .then((value) => {
            settled = true;
            return value;
          });
        await until(() => s.runner.children.length > before);
        const child = s.runner.children[before] as FakeChild;
        child.ready();
        await until(() => child.sent.length > 0);
        if (tool === 'RunScript') await client.call('GetScriptRun', {});
        else await client.call('HandlerScript', { action: 'list' });
        assert.equal(settled, false);
        child.done(7);
        const answer = oneOf(await pending);
        assert.equal(answer.isError, false);
        assert.equal(answer.payload.state, 'finished');
        assert.equal(answer.payload.result, 7);
        assert.equal(typeof answer.payload.ended_at, 'string');
      } finally {
        await client.close();
      }
    });
  }

  it('wait: false answers at the start, with the start document', async () => {
    const s = stand();
    const client = await clientOf(s.server);
    try {
      const before = s.runner.children.length;
      const pending = client.call('RunScript', {
        script: 'return 1',
        wait: false,
      });
      await until(() => s.runner.children.length > before);
      (s.runner.children[before] as FakeChild).ready();
      const answer = await pending;
      assert.deepEqual(Object.keys(answer.payload), [
        'handle',
        'state',
        'started_at',
      ]);
      assert.equal(answer.payload.state, 'running');
    } finally {
      await client.close();
    }
  });
});

describe('GetScriptRun (spec §2.2, §4)', () => {
  it('while running: { handle, state, started_at, calls, log }; then the ended document', async () => {
    const s = stand();
    const client = await clientOf(s.server);
    try {
      const { answer, child } = await started(s, client.call);
      const handle = String(answer.payload.handle);
      const running = await client.call('GetScriptRun', { handle });
      assert.equal(running.isError, false);
      assert.deepEqual(running.payload, {
        handle,
        state: 'running',
        started_at: answer.payload.started_at,
        calls: 0,
        log: [],
      });
      child.done({ n: 1 }, ['a line']);
      await until(() => s.events.includes('finish finished'));
      const ended = await client.call('GetScriptRun', { handle });
      assert.deepEqual(Object.keys(ended.payload), [
        'handle',
        'state',
        'started_at',
        'ended_at',
        'result',
        'calls',
        'log',
      ]);
      assert.equal(ended.payload.state, 'finished');
      assert.deepEqual(ended.payload.result, { n: 1 });
      assert.deepEqual(ended.payload.log, ['a line']);
    } finally {
      await client.close();
    }
  });

  it('a stopped run names stopped_by after its state; a failed one its error', async () => {
    const s = stand();
    const client = await clientOf(s.server);
    try {
      const first = await started(s, client.call);
      const stoppedHandle = String(first.answer.payload.handle);
      await client.call('StopScript', { handle: stoppedHandle });
      const stopped = await client.call('GetScriptRun', {
        handle: stoppedHandle,
      });
      assert.deepEqual(Object.keys(stopped.payload).slice(0, 4), [
        'handle',
        'state',
        'stopped_by',
        'started_at',
      ]);
      assert.equal(stopped.payload.stopped_by, 'stop');
      const second = await started(s, client.call);
      const failedHandle = String(second.answer.payload.handle);
      second.child.failed('boom');
      await until(() => s.events.includes('finish failed'));
      const failed = await client.call('GetScriptRun', {
        handle: failedHandle,
      });
      assert.equal(failed.payload.state, 'failed');
      assert.deepEqual(failed.payload.error, { message: 'boom' });
      assert.equal('result' in failed.payload, false);
      assert.equal('stopped_by' in failed.payload, false);
    } finally {
      await client.close();
    }
  });

  it("without a handle: { runs: [{ handle, state, started_at, ended_at? }] }, the caller's alone", async () => {
    const s = stand();
    const client = await clientOf(s.server);
    try {
      const { answer, child } = await started(s, client.call);
      const handle = String(answer.payload.handle);
      const listed = await client.call('GetScriptRun', {});
      assert.deepEqual(listed.payload, {
        runs: [
          { handle, state: 'running', started_at: answer.payload.started_at },
        ],
      });
      child.done(1);
      await until(() => s.events.includes('finish finished'));
      const after = await client.call('GetScriptRun', {});
      const runs = after.payload.runs as Array<Record<string, unknown>>;
      assert.equal(runs.length, 1);
      assert.deepEqual(Object.keys(runs[0] ?? {}), [
        'handle',
        'state',
        'started_at',
        'ended_at',
      ]);
      // Another long session of the same SAP user lists none of them.
      const other = new ScriptServer(
        sapConnection('other', 'EMBEDDED_SAP'),
        registryOf(fullToolSet, 'stdio', { dataTools: false }),
        { owner: s.owner },
      );
      const otherClient = await clientOf(other);
      try {
        assert.deepEqual((await otherClient.call('GetScriptRun', {})).payload, {
          runs: [],
        });
      } finally {
        await otherClient.close();
      }
    } finally {
      await client.close();
    }
  });

  it("an unknown handle and another session's (same SAP user) answer the same: script_run_not_available", async () => {
    const s = stand();
    const client = await clientOf(s.server);
    try {
      const { answer } = await started(s, client.call);
      const handle = String(answer.payload.handle);
      const other = new ScriptServer(
        sapConnection('other', 'EMBEDDED_SAP'),
        registryOf(fullToolSet, 'stdio', { dataTools: false }),
        { owner: s.owner },
      );
      const otherClient = await clientOf(other);
      try {
        const refused = {
          error: 'script_run_not_available',
          message: SCRIPT_RUN_NOT_AVAILABLE_WORDS,
        };
        for (const [who, name, args] of [
          [otherClient, 'GetScriptRun', { handle }],
          [otherClient, 'StopScript', { handle }],
          [client, 'GetScriptRun', { handle: 'no-such-handle' }],
          [client, 'StopScript', { handle: 'no-such-handle' }],
        ] as const) {
          const answered = await who.call(name, args);
          assert.equal(answered.isError, true, `${name} ${args.handle}`);
          assert.deepEqual(answered.payload, refused);
        }
        // The run is untouched: still running, its owner's.
        assert.equal(
          (await client.call('GetScriptRun', { handle })).payload.state,
          'running',
        );
      } finally {
        await otherClient.close();
      }
    } finally {
      await client.close();
    }
  });
});

describe('StopScript (spec §2.3)', () => {
  it('a running run: { handle, state: stopped }; an ended one: { handle, state: discarded }, then forgotten', async () => {
    const s = stand();
    const client = await clientOf(s.server);
    try {
      const { answer } = await started(s, client.call);
      const handle = String(answer.payload.handle);
      const stopped = await client.call('StopScript', { handle });
      assert.equal(stopped.isError, false);
      assert.deepEqual(stopped.payload, { handle, state: 'stopped' });
      const discarded = await client.call('StopScript', { handle });
      assert.deepEqual(discarded.payload, { handle, state: 'discarded' });
      const gone = await client.call('GetScriptRun', { handle });
      assert.equal(gone.isError, true);
      assert.equal(gone.payload.error, 'script_run_not_available');
    } finally {
      await client.close();
    }
  });

  it('a discard the store refuses: script_run_discard_failed, the run still readable', async () => {
    const s = stand();
    const client = await clientOf(s.server);
    try {
      const { answer, child } = await started(s, client.call);
      const handle = String(answer.payload.handle);
      child.done(1);
      await until(() => s.events.includes('finish finished'));
      s.store.discardAnswer = 'refused';
      const refused = await client.call('StopScript', { handle });
      assert.equal(refused.isError, true);
      assert.deepEqual(refused.payload, {
        error: 'script_run_discard_failed',
        message: SCRIPT_RUN_DISCARD_FAILED_WORDS,
      });
      assert.equal(
        (await client.call('GetScriptRun', { handle })).payload.state,
        'finished',
      );
    } finally {
      await client.close();
    }
  });

  it('the compact tools answer the same documents', async () => {
    const s = stand(SETS[2]?.[1] as ToolSet);
    const client = await clientOf(s.server);
    try {
      const { answer } = await started(s, client.call, 'HandlerScript');
      const handle = String(answer.payload.handle);
      assert.equal(answer.payload.state, 'running');
      assert.equal(
        (await client.call('HandlerScript', { action: 'get', handle })).payload
          .state,
        'running',
      );
      assert.deepEqual(
        (await client.call('HandlerScript', { action: 'list' })).payload.runs,
        [{ handle, state: 'running', started_at: answer.payload.started_at }],
      );
      assert.deepEqual(
        (await client.call('HandlerScript', { action: 'stop', handle }))
          .payload,
        { handle, state: 'stopped' },
      );
    } finally {
      await client.close();
    }
  });
});

describe('the descriptions (spec §8)', () => {
  const entries = SETS.flatMap(([, set]) =>
    set
      .groups(noConnectionContext(), 'stdio', { dataTools: false })
      .flatMap((group) => group.getHandlers())
      .filter((entry) => scriptEntryNames.has(entry.toolDefinition.name)),
  );

  it('keep the description rules: one purpose sentence of the function, notes with no word of form', () => {
    // Four per core set, compact's one HandlerScript per compact set.
    assert.equal(entries.length, 10);
    const faults: string[] = [];
    for (const entry of entries) {
      const { name, description } = entry.toolDefinition;
      const parts = partsOfDescription(description);
      if (parts === undefined) {
        faults.push(`${name}: written whole`);
        continue;
      }
      // A compact purpose pairs its actions' words: counted as purpose.test
      // counts it (its pairs as one word).
      for (const fault of purposeFaults(
        parts.purpose.text,
        parts.purpose.types,
      )) {
        faults.push(`${name}: its purpose ${fault}`);
      }
      for (const note of parts.notes ?? []) {
        for (const fault of noteFaults(note.text, 'batch')) {
          faults.push(`${name}: its note ${fault}`);
        }
      }
    }
    assert.deepEqual([...new Set(faults)], []);
  });

  it('RunScript describes QuickJS, the available tools and the exclusions', () => {
    const run = entries.find(
      (entry) => entry.toolDefinition.name === 'RunScript',
    );
    const text = run?.toolDefinition.description ?? '';
    for (const words of [
      'Runs JavaScript in QuickJS',
      "the session's MCP tools",
      'resource tools when available',
      'mcp.call(name, args)',
      'the session-bound ones (long and leftover sessions, the debugger batch)',
      'the background-run tools and the script tools, except that the program may start a script and wait for it',
    ]) {
      assert.ok(text.includes(words), words);
    }
    // A JavaScript program is no ABAP program: no type code beside it.
    assert.equal(text.includes('(PROG)'), false);
  });

  it('a program that may run again: saved as a resource and run by its uri, in every set (#455)', () => {
    const runs = entries.filter((entry) =>
      ['RunScript', 'HandlerScript'].includes(entry.toolDefinition.name),
    );
    assert.equal(runs.length, 4);
    for (const entry of runs) {
      const { name, description, inputSchema } = entry.toolDefinition;
      assert.ok(
        description.includes(
          'Where the resource tools are available, a program that may run again is better saved once as a script and run by its uri as script_uri than sent again through the context; args carry what changes between runs.',
        ),
        name,
      );
      // RunScript's own field, or the field of compact's items of `runs`.
      const scriptUri = fieldDescription(
        inputSchema.toJSONSchema(),
        'script_uri',
      );
      // Compact's resources are HandlerResource's (2026-12-27).
      assert.ok(
        scriptUri?.includes(
          name === 'HandlerScript'
            ? 'The uri of a resource of kind script (HandlerResource write with kind script answers one)'
            : 'The uri WriteScript gave, or of another resource of kind script (WriteResource with kind script gives one, ListResources lists them)',
        ),
        `${name}: script_uri says where its uri comes from`,
      );
    }
  });

  it('WriteResource says a script runs by its uri, naming no script tool of one set (#455)', () => {
    const write = new ResourceHandlersGroup(noConnectionContext())
      .getHandlers()
      .find((entry) => entry.toolDefinition.name === 'WriteResource');
    const kind = (
      write?.toolDefinition.inputSchema.toJSONSchema() as
        | { properties?: Record<string, { description?: string }> }
        | undefined
    )?.properties?.kind?.description;
    assert.ok(
      kind?.includes('script: JavaScript, run by its uri as script_uri') &&
        !kind.includes('RunScript'),
      kind,
    );
  });
});

describe('the port forwards a source refusal with its words', () => {
  const sourceAnswering = (
    answer: Awaited<ReturnType<ScriptRunToolsSource['source']>>,
  ): ScriptRunToolsSource => ({
    owner: new ScriptRunOwner({
      store: new RecordingStore([]),
      runner: fakeRunner([]),
    }),
    instance: {},
    runs: boundRuns(new RecordingStore([])),
    source: async () => answer,
  });

  it('fresh_connection_unavailable with words: the exporter words', async () => {
    const port = scriptRunTools(
      sourceAnswering({
        refused: 'fresh_connection_unavailable',
        words: NO_RUN_CONNECTION_SOURCE_WORDS,
      }),
    );
    await assert.rejects(port.start('return 1'), (error: unknown) => {
      const refusal = serverRefusalOf(error);
      assert.equal(refusal?.code, 'fresh_connection_unavailable');
      assert.equal(refusal?.words, NO_RUN_CONNECTION_SOURCE_WORDS);
      return true;
    });
  });

  it('fresh_connection_unavailable without words: the canonical words', async () => {
    const port = scriptRunTools(
      sourceAnswering({ refused: 'fresh_connection_unavailable' }),
    );
    await assert.rejects(port.start('return 1'), (error: unknown) => {
      assert.equal(
        serverRefusalOf(error)?.words,
        FRESH_CONNECTION_UNAVAILABLE_WORDS,
      );
      return true;
    });
  });

  it('the two new codes carry their fixed words', async () => {
    for (const [code, words] of [
      ['script_tool_name_conflict', SCRIPT_TOOL_NAME_CONFLICT_WORDS],
      ['script_tools_unavailable', SCRIPT_TOOLS_UNAVAILABLE_WORDS],
    ] as const) {
      const port = scriptRunTools(sourceAnswering({ refused: code }));
      await assert.rejects(port.start('return 1'), (error: unknown) => {
        const refusal = serverRefusalOf(error);
        assert.equal(refusal?.code, code);
        assert.equal(refusal?.words, words);
        return true;
      });
    }
  });
});

describe('RunScripts and HandlerScript run', () => {
  const PLURAL = [
    ['core', 'RunScripts'],
    ['core-ro', 'RunScripts'],
    ['compact', 'HandlerScript'],
    ['compact-ro', 'HandlerScript'],
  ] as const;
  /** The arguments of a call of several runs through `tool`. */
  const several = (tool: string, runs: unknown): Record<string, unknown> =>
    tool === 'HandlerScript' ? { action: 'run', runs } : { runs };
  const BOUND = (n: number) =>
    `At most ${n} run at once; the rest wait in order and start as these end. They run outside the session's runs and its limit, and only the call's result reports them.`;

  it('the schema: runs has at least one item, each exactly one of script and script_uri, args beside it', () => {
    for (const [, tool] of PLURAL) {
      const schema = entryNamed(tool).toolDefinition.inputSchema;
      assert.equal(schema.safeParse(several(tool, [])).success, false, tool);
      assert.equal(
        schema.safeParse(
          several(tool, [{ script: 'return 1', script_uri: 'x' }]),
        ).success,
        false,
        tool,
      );
      assert.equal(schema.safeParse(several(tool, [{}])).success, false, tool);
      assert.equal(
        schema.safeParse(
          several(tool, [
            { script: 'return 1', args: { a: 1 } },
            { script_uri: 'u' },
          ]),
        ).success,
        true,
        tool,
      );
    }
  });

  it("RunScripts' purpose, RunScript's notes; HandlerScript states its own words", () => {
    const full = entryNamed('RunScripts').toolDefinition.description;
    const parts = partsOfDescription(full);
    assert.equal(
      parts?.purpose.text,
      'Runs several JavaScript programs in QuickJS in parallel, each with its own sessions of the MCP tools, until all have ended.',
    );
    const runScript = partsOfDescription(
      entryNamed('RunScript').toolDefinition.description,
    );
    assert.deepEqual(
      parts?.notes?.map((note) => note.text),
      runScript?.notes?.map((note) => note.text),
    );
    // Compact's texts are its own (src/lib/compact/fieldTexts.ts): its
    // purpose pairs its actions' words, the run's first; its notes are the
    // run's, in its own words.
    const compact = partsOfDescription(
      entryNamed('HandlerScript').toolDefinition.description,
    );
    assert.ok(
      compact?.purpose.text.startsWith(
        "Runs JavaScript programs in QuickJS with access to the session's MCP tools, in parallel, until each has ended",
      ),
      compact?.purpose.text,
    );
    assert.equal(compact?.notes?.length, runScript?.notes?.length);
  });

  for (const [kind, tool] of PLURAL) {
    it(`${tool} of ${kind}: the description names the call's bound and the calls' bound of the server`, async () => {
      const s = stand(setNamed(kind), { scriptRunsParallel: 5 });
      const client = await clientOf(s.server);
      try {
        const listed = (await client.list()).tools.find(
          (each) => each.name === tool,
        );
        const description = listed?.description ?? '';
        assert.ok(description.includes(BOUND(5)), description);
        // Cancelling is the transport's (the docs say per transport): on
        // Streamable HTTP a cancellation does not reach the call.
        assert.ok(!description.includes('Cancelling'), description);
        assert.ok(
          description.includes('Runs up to 16 SAP sessions at once'),
          description,
        );
      } finally {
        await client.close();
      }
    });
  }

  for (const [kind, tool] of [
    ['core', 'RunScripts'],
    ['compact', 'HandlerScript'],
  ] as const) {
    it(`${tool} through the server: the scripts run, the answer once all ended, in input order`, async () => {
      const s = stand(setNamed(kind));
      const client = await clientOf(s.server);
      try {
        const answer = client.call(
          tool,
          several(tool, [{ script: 'return "a"' }, { script: 'return "b"' }]),
        );
        await until(() => s.runner.children.length === 2);
        const children = s.runner.children.slice(0, 2) as FakeChild[];
        for (const child of children) child.ready();
        await until(() =>
          children.every((child) =>
            child.sent.some((message) => message.type === 'start'),
          ),
        );
        // Each run answers its own program as its result.
        for (const child of children) {
          for (const message of child.sent) {
            if (message.type === 'start') child.done(message.script);
          }
        }
        const done = await answer;
        assert.equal(done.isError, false);
        const runs = done.payload.runs as Array<Record<string, unknown>>;
        assert.deepEqual(
          runs.map((run) => [run.state, run.result, 'handle' in run]),
          [
            ['finished', 'return "a"', false],
            ['finished', 'return "b"', false],
          ],
        );
      } finally {
        await client.close();
      }
    });
  }

  it('on Streamable HTTP without SessionOpen: refused long_session_required as RunScript is, nothing started', async () => {
    const events: string[] = [];
    const runner = fakeRunner(events);
    const owner = new ScriptRunOwner({
      store: new RecordingStore(events),
      runner,
    });
    const connection = sapConnection('starting', 'EMBEDDED_SAP', events);
    const server = new LongSessionScriptServer(
      connection,
      registryOf(fullToolSet, 'http', { dataTools: false }),
      owner,
    );
    const client = await clientOf(server);
    try {
      for (const [tool, args] of [
        ['RunScript', { script: 'return 1' }],
        ['RunScripts', { runs: [{ script: 'return 1' }] }],
      ] as const) {
        const answer = await client.call(tool, args);
        assert.equal(answer.isError, true, tool);
        assert.equal(answer.payload.error, 'long_session_required', tool);
      }
      assert.equal(runner.children.length, 0);
    } finally {
      await client.close();
    }
  });
});
