/**
 * Script runs on every channel an exporter serves, live (spec §10 Live), on
 * both systems: `HandlerExporterOptions.scriptRuns { owner, tools }` alone
 * gives the three script tools on each of the exporter's paths, and a
 * model's script runs in the real runner — a QuickJS child forked under the
 * permission flags, as the launchers fork it — and calls the path's tools on
 * a real SAP system. One suite per path:
 *
 * - `getHandlerEntries()`: the entries called directly, as an embedder
 *   calls them, a throw converted as the plain registration converts one
 *   (`plainToolAnswer`);
 * - `registerOnServer()`: the exporter's tools on a plain `McpServer`,
 *   behind an in-process MCP client;
 * - `createRegistry()`: an `TestMcpServer` given the exporter's
 *   registry, behind an in-process MCP client, the runs keyed by its
 *   `scriptRunPrincipal` (the connection's SAP user).
 *
 * Every path runs on the configured destination's guarded connection
 * (`guardedTestConnection`, as `liveSuite`'s runner opens one), logged on and
 * primed. A run's own connections — its main one, its lock sessions, its
 * long reads — are the connection's guarded siblings: the exporter's
 * `scriptRuns.freshConnection` (the server's `freshConnection` on
 * `createRegistry()`) opens them, and the suite collects them to log off
 * whatever a run left connected. Each path has its own owner of script runs
 * (the in-memory store, the runner of `@mcp-abap-adt/script-runs`) and its
 * own strategy: it admits every library tool but `DeleteClass`, which it
 * refuses in its own words, and offers one embedder tool (`EchoForScript`)
 * that answers a fixed text and the arguments it got.
 *
 * The cases, on each path:
 *
 * - a script searches the shared package (`GetPackageContents`), reads the
 *   outlines of two shared classes in it (`GetObjectOutline`) and returns
 *   each one's method count — the classes the case `script_runs` /
 *   `outline_method_counts` names (`shared_dependencies.classes`), read
 *   only;
 * - a script calls a library tool (`GetObjectOutline`) and the embedder
 *   tool, and returns both answers: each is asserted, and what the embedder
 *   tool was given (its arguments, the caller's SAP user);
 * - a script calls `DeleteClass` on the path's own class: the strategy's
 *   refusal reaches it in the §8.3 sentence, and the class still reads;
 * - a script writes the path's own class twice with `UpdateClass`, each
 *   write under the lock its call takes in a session of the run and
 *   releases. No path serves a lock tool (the exporter serves the full set,
 *   which has none), so the script cannot take the lock itself; the case
 *   expects the second write to go through, which it can only once the
 *   first released its lock. The second source is the class's inactive one,
 *   and after the run a write of the same source through the path goes
 *   through: the run left no lock on the class.
 *
 * The path's own class — its name read free before its create, recorded
 * for cleanup before it, deleted after and read absent — is created in
 * `$TMP` on premise and in the configured package on the cloud
 * (`ownPackage`), through the path itself.
 *
 * Each run ends `finished`, no error, no cleanup or store failure, with the
 * calls its script made; it is read with `GetScriptRun`, then stopped with
 * `StopScript`, which answers it `already_ended` and keeps it readable.
 *
 * **What is waited on.** A run's end is waited for on the store — its
 * terminal record kept (`finish`), after the run's cleanup logged its
 * connections off — never polled and never timed; then it is read once. At
 * a suite's close, after `killAll()`, the end of every run the store
 * reserved is awaited (`endedAll`) before any connection is logged off, so
 * a case that failed mid-run leaves no run session — and no lock — behind.
 *
 * **What is covered.** Each script-run tool is called with `liveCall` in
 * the case's body; the calls that prepare or check a case go through
 * `livePrepare`.
 */

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { scriptRunner } from '../../../../script-runs/src/host';
import { InMemoryScriptRuns } from '../../../../script-runs/src/InMemoryScriptRuns';
import {
  launchConfiguration,
  SCRIPT_RUNS_UNSUPPORTED,
  scriptRunsSupported,
} from '../../../../script-runs/src/launch';
import { noopLogger } from '../../../lib/handlerLogger';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import type { JsonValue } from '../../../lib/json';
import { defaultSystemContextResolver } from '../../../lib/requestSystemResolution';
import type {
  IScriptRuns,
  ScriptRunAnswer,
} from '../../../lib/scriptRuns/contract';
import { sapUserOf } from '../../../lib/scriptRuns/identity';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import type {
  IScriptTools,
  ScriptToolAnswer,
} from '../../../lib/scriptRuns/scriptTools';
import type { SessionKey } from '../../../lib/state/sessionKeys';
import { plainToolAnswer } from '../../../lib/toolResult';
import type { SystemKind } from '../../helpers/servedTools';
import { TestMcpServer } from '../../helpers/TestMcpServer';
import { getTestDestination } from '../helpers/authHelpers';
import { configuredSystemKind, getTestCase } from '../helpers/configHelpers';
import {
  deleteRecorded,
  expectAbsent,
  expectNameFree,
  type LiveAnswer,
  type LiveRunner,
  liveAnswerOf,
  liveCall,
  livePrepare,
  liveSuite,
  recordCreated,
  useLiveRunner,
} from '../helpers/live';
import { assertEquals } from '../helpers/liveAssert';
import { endTestConnection, trackConnection } from '../helpers/openConnections';
import { primeSystemContext } from '../helpers/primeSystemContext';
import {
  type GuardedConnection,
  guardedTestConnection,
} from '../helpers/refusalGuard';
import { skipRunningTest } from '../helpers/runningTest';
import { McpSession } from '../helpers/testers/hardMode';
import { member, onRequest, ownPackage, succeeded } from './ownObjects';

// ---------------------------------------------------------------------------
// The store: the launchers' in-memory store, each run's end awaitable

/** A promise and its resolve, settled by the code under test. */
interface Deferred {
  readonly promise: Promise<void>;
  resolve(): void;
}

function deferred(): Deferred {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

/**
 * `InMemoryScriptRuns`, as the launchers' owner holds it, with each run's
 * terminal record awaitable: a run's end is waited for on the store, never
 * polled.
 */
class ObservedScriptRuns implements IScriptRuns {
  private readonly kept = new InMemoryScriptRuns();
  private readonly ends = new Map<string, Deferred>();

  private endOf(handle: string): Deferred {
    const known = this.ends.get(handle);
    if (known !== undefined) return known;
    const made = deferred();
    this.ends.set(handle, made);
    return made;
  }

  /** Settles once the run `handle`'s terminal record was asked for. */
  ended(handle: string): Promise<void> {
    return this.endOf(handle).promise;
  }

  /** Settles once every run reserved so far has had its terminal record asked for. */
  async endedAll(): Promise<void> {
    await Promise.all([...this.ends.values()].map((end) => end.promise));
  }

  reserve(key: SessionKey, startedAt: string) {
    const reserved = this.kept.reserve(key, startedAt);
    // Every reserved run reaches `finish` (a failed start included): its
    // end is awaited from the reservation on.
    if ('handle' in reserved) this.endOf(reserved.handle);
    return reserved;
  }

  begin(key: SessionKey, handle: string) {
    return this.kept.begin(key, handle);
  }

  async finish(
    key: SessionKey,
    handle: string,
    answer: ScriptRunAnswer,
  ): Promise<'kept' | 'refused'> {
    try {
      return await this.kept.finish(key, handle, answer);
    } finally {
      this.endOf(handle).resolve();
    }
  }

  get(key: SessionKey, handle: string) {
    return this.kept.get(key, handle);
  }

  list(key: SessionKey) {
    return this.kept.list(key);
  }

  discard(key: SessionKey, handle: string) {
    return this.kept.discard(key, handle);
  }

  endSession(key: SessionKey) {
    return this.kept.endSession(key);
  }
}

// ---------------------------------------------------------------------------
// The strategy: every library tool but DeleteClass, and one embedder tool

/** The library tool the strategy refuses, and its words. */
const REFUSED_TOOL = 'DeleteClass';
const REFUSAL_WORDS = 'this live suite lets no script delete a class';

/** The embedder's tool, and the text it answers beside the arguments. */
const EMBEDDER_TOOL = 'EchoForScript';
const EMBEDDER_TEXT = 'answered by the embedder';

/** What the embedder tool answers for `args`. */
function embedderAnswerFor(args: JsonValue): ScriptToolAnswer {
  return {
    content: [
      { type: 'text', text: JSON.stringify({ said: EMBEDDER_TEXT, args }) },
    ],
  };
}

/** What a path's strategy was asked: the library tools, the embedder calls. */
interface StrategyRecord {
  readonly admitted: string[];
  readonly embedderCalls: { name: string; args: JsonValue; user: string }[];
}

/** The path's strategy, recording into `record`. */
function strategyOf(record: StrategyRecord): IScriptTools {
  return {
    admit: (call) => {
      record.admitted.push(call.name);
      return call.name === REFUSED_TOOL
        ? { allowed: false, words: REFUSAL_WORDS }
        : { allowed: true };
    },
    embedderTools: {
      // The run's dispatcher, answered at its start for its caller.
      list: (caller) => ({
        tools: [
          {
            name: EMBEDDER_TOOL,
            inputSchema: {
              type: 'object',
              properties: { object: { type: 'string' } },
            },
          },
        ],
        call: (name, args) => {
          record.embedderCalls.push({ name, args, user: caller.user });
          return embedderAnswerFor(args);
        },
      }),
    },
  };
}

// ---------------------------------------------------------------------------
// The paths, and their runners

type PathName =
  | 'getHandlerEntries()'
  | 'registerOnServer()'
  | 'createRegistry()';

/** What a path's suite holds while it runs. */
interface Served {
  readonly store: ObservedScriptRuns;
  readonly record: StrategyRecord;
  /** The connection's SAP user, as SAP names it. */
  readonly user: string;
}

/** The running path's runs and strategy record, while its suite runs. */
let served: Served | undefined;

function current(): Served {
  if (served === undefined) throw new Error('no path: inside a suite only');
  return served;
}

/**
 * The runner of a path: the configured destination's guarded connection
 * (as `liveSuite`'s runner opens it), logged on and primed; an exporter
 * given `scriptRuns` (the path's owner, its strategy, and guarded siblings
 * as a run's own connections) and the system-context resolver; every call
 * goes through the path.
 */
async function pathRunner(
  path: PathName,
  system: SystemKind,
): Promise<PathRunner> {
  const destination = await getTestDestination();
  if (destination === null) {
    throw new Error('the test config names no destination');
  }
  const open = () =>
    guardedTestConnection(destination.settings, destination.credential, {
      kind: system,
    });
  const connection = trackConnection(open());
  await connection.connect();
  await primeSystemContext(connection);
  const user = await sapUserOf(connection);
  if (user === undefined) {
    throw new Error('SAP names no user for the configured destination');
  }

  // A run's own connections: guarded siblings, collected so the suite's
  // close logs off any a run left connected.
  const own: GuardedConnection[] = [];
  const fresh = async (): Promise<GuardedConnection> => {
    const opened = open();
    own.push(opened);
    return opened;
  };

  const store = new ObservedScriptRuns();
  const owner = new ScriptRunOwner({
    store,
    runner: scriptRunner(launchConfiguration()),
  });
  const record: StrategyRecord = { admitted: [], embedderCalls: [] };
  const exporter = new HandlerExporter({
    systemType: system,
    logger: noopLogger,
    systemContextResolver: defaultSystemContextResolver,
    scriptRuns: { owner, tools: strategyOf(record), freshConnection: fresh },
  });

  let call: LiveRunner['call'];
  let closeChannel: () => Promise<void>;
  if (path === 'getHandlerEntries()') {
    const entries = new Map(
      exporter
        .getHandlerEntries()
        .map((entry) => [entry.toolDefinition.name, entry] as const),
    );
    call = async (tool, args) => {
      const entry = entries.get(tool);
      if (entry === undefined) {
        throw new Error(`getHandlerEntries() hands out no ${tool}`);
      }
      try {
        return liveAnswerOf(
          await entry.call({ connection, logger: noopLogger }, args),
        );
      } catch (thrown) {
        // The embedder's answer to a throw: the plain registration's.
        return liveAnswerOf(plainToolAnswer({ thrown }));
      }
    };
    closeChannel = async () => {};
  } else {
    let connect: (transport: InMemoryTransport) => Promise<void>;
    let closeServer: () => Promise<void>;
    if (path === 'registerOnServer()') {
      // The embedder's own server, the exporter's tools registered on it.
      const server = new McpServer({
        name: 'live-script-tools',
        version: '1.0.0',
      });
      exporter.registerOnServer(server, () => connection);
      connect = (transport) => server.connect(transport);
      closeServer = () => server.close();
    } else {
      // A server given the exporter's registry: its runs keyed by the
      // principal, here the connection's SAP user.
      const server = new TestMcpServer({
        connection,
        systemType: system,
        logger: noopLogger,
        systemContextResolver: defaultSystemContextResolver,
        scriptRunPrincipal: user,
        // On this path the server's own factory opens a run's connections.
        freshConnection: fresh,
        handlersRegistry: exporter.createRegistry(),
      });
      connect = (transport) => server.connect(transport);
      closeServer = () => server.terminalClose();
    }
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    // No SDK Client: it arms a request timer on every call, and a live step
    // waits on SAP for as long as SAP takes (biome.json's noRestrictedImports).
    const client = new McpSession(clientSide);
    await connect(serverSide);
    await client.initialize();
    call = async (tool, args) =>
      liveAnswerOf(await client.callTool(tool, args));
    closeChannel = async () => {
      await client.close();
      await closeServer();
    };
  }

  // The host's shutdown: no child outlives the suite. Every run reserved
  // ends — its cleanup logs its sessions off, its locks with them —; then a
  // run's connection its cleanup did not log off (none, when every run
  // ended its cleanup) is logged off here. Idempotent.
  const endRuns = async (): Promise<void> => {
    owner.killAll();
    await store.endedAll();
    for (const opened of own) {
      if (opened.isConnected()) await endTestConnection(opened);
    }
  };

  served = { store, record, user };
  return {
    system,
    user: destination.settings.username ?? '',
    connection: () => connection,
    call,
    endRuns,
    close: async () => {
      served = undefined;
      await closeChannel();
      await endRuns();
    },
  };
}

/**
 * A path's runner: the live runner, and the end of every run the path's
 * owner holds (`endRuns`), which the suite's cleanup awaits before it
 * deletes anything a run may still hold a lock on.
 */
interface PathRunner extends LiveRunner {
  endRuns(): Promise<void>;
}

/** The configured system, inside a `liveSuite` that runs on it. */
function configuredSystem(): SystemKind {
  const kind = configuredSystemKind();
  if (kind !== 'onprem' && kind !== 'cloud') {
    throw new Error(`no system this suite runs on is configured: ${kind}`);
  }
  return kind;
}

/**
 * The cases of the enclosing suite go to `path`: its runner is the suite's
 * from before them until after them, when every run of the path's owner is
 * ended first (its sessions and locks gone), then the path's own class is
 * deleted on it and read absent, then it is closed and its connection
 * logged off — the logoffs whatever failed before them.
 * On a Node that cannot launch the runner nothing is started; each case
 * skips.
 */
function servedOn(path: PathName): void {
  let runner: PathRunner | undefined;
  before(async () => {
    if (!scriptRunsSupported()) return;
    runner = await pathRunner(path, configuredSystem());
    useLiveRunner(runner);
  });
  after(async () => {
    const ending = runner;
    runner = undefined;
    if (ending === undefined) return;
    try {
      try {
        // Every run ended first, its lock sessions logged off: a case that
        // failed mid-run leaves no lock in the way of the delete.
        await ending.endRuns();
      } finally {
        // Through the path, its channel still open.
        await deleteRecorded();
        await expectAbsent({
          tool: 'GetClass',
          args: { class_name: classOf(path) },
        });
      }
    } finally {
      useLiveRunner(undefined);
      await ending.close();
      await endTestConnection(ending.connection());
    }
  });
}

/** Whether the case can run here; else it skips with the reason. */
function scriptRunsHere(): boolean {
  if (scriptRunsSupported()) return true;
  skipRunningTest(SCRIPT_RUNS_UNSUPPORTED);
  return false;
}

// ---------------------------------------------------------------------------
// The runs and their answers

/** The JSON of an answer. */
function payloadOf(answer: LiveAnswer): unknown {
  return JSON.parse(answer.text);
}

/** The handle a start answered, its run `running`. */
function startedHandle(answer: LiveAnswer): string {
  const started = payloadOf(succeeded('RunScript', answer));
  const handle = member(started, 'handle');
  if (typeof handle !== 'string' || handle === '') {
    throw new Error(`RunScript answered no handle: ${JSON.stringify(started)}`);
  }
  assertEquals(
    { state: member(started, 'state'), error: member(started, 'error') },
    { state: 'running', error: undefined },
  );
  return handle;
}

/**
 * A case about to start its run: the strategy's record cleared, so what it
 * shows after the run is that run's. `undefined` (the case skips) as given.
 */
function prepared<T>(run: T | undefined): T | undefined {
  if (run === undefined) return undefined;
  const { record } = current();
  record.admitted.length = 0;
  record.embedderCalls.length = 0;
  return run;
}

/**
 * The run's document as `GetScriptRun` answered it for `handle`: ended
 * `finished` with `calls` tool calls, no error, no cleanup or store failure;
 * its result.
 */
function finishedResult(
  answer: LiveAnswer,
  handle: string,
  calls: number,
): unknown {
  const run = payloadOf(succeeded('GetScriptRun', answer));
  assert.equal(member(run, 'handle'), handle);
  assertEquals(
    {
      state: member(run, 'state'),
      error: member(run, 'error'),
      calls: member(run, 'calls'),
      cleanup_failures: member(run, 'cleanup_failures'),
      store_failure: member(run, 'store_failure'),
    },
    {
      state: 'finished',
      error: undefined,
      calls,
      cleanup_failures: undefined,
      store_failure: undefined,
    },
  );
  return member(run, 'result');
}

/** A `StopScript` of the ended run: answered `already_ended`, then still read. */
async function endedKept(answer: LiveAnswer, handle: string): Promise<void> {
  const stopped = payloadOf(succeeded('StopScript', answer));
  assert.equal(member(stopped, 'handle'), handle);
  assert.equal(member(stopped, 'already_ended'), true);
  const read = await livePrepare('GetScriptRun', { handle });
  assert.notEqual(read.isError, true, read.text);
  assert.equal(member(payloadOf(read), 'handle'), handle);
}

// ---------------------------------------------------------------------------
// The read cases: their configuration, and the counts read directly

/** The package and the two shared classes the read cases name. */
interface OutlineCase {
  readonly packageName: string;
  readonly classNames: [string, string];
}

/** The read cases' configuration, or the case skips with why not. */
function outlineCase(): OutlineCase | undefined {
  const key = 'script_runs.test_cases[name=outline_method_counts].params';
  const params = getTestCase('script_runs', 'outline_method_counts')?.params;
  const packageName = member(params, 'package_name');
  const classNames = member(params, 'class_names');
  if (typeof packageName !== 'string' || packageName === '') {
    skipRunningTest(`${key}.package_name is not set`);
    return undefined;
  }
  const named = Array.isArray(classNames)
    ? classNames.filter(
        (name): name is string => typeof name === 'string' && name !== '',
      )
    : [];
  const [first, second] = named.map((name) => name.toUpperCase());
  if (named.length !== 2 || first === undefined || second === undefined) {
    skipRunningTest(`${key}.class_names does not name two classes`);
    return undefined;
  }
  return {
    packageName: packageName.toUpperCase(),
    classNames: [first, second],
  };
}

/** The `CLAS/OM` components of an outline answer's text. */
function methodsIn(text: string, className: string): number {
  const children = member(member(JSON.parse(text), 'outline'), 'children');
  if (!Array.isArray(children)) {
    throw new Error(`the outline of ${className} has no children: ${text}`);
  }
  return children.filter((child) => member(child, 'type') === 'CLAS/OM').length;
}

/** A class's methods as its outline states them, read directly. */
async function methodCount(className: string): Promise<number> {
  const answer = succeeded(
    `GetObjectOutline ${className}`,
    await livePrepare('GetObjectOutline', {
      object_type: 'CLAS/OC',
      object_name: className,
      detail: 'medium',
    }),
  );
  const count = methodsIn(answer.text, className);
  assert.ok(count > 0, `${className}: its outline states no method`);
  return count;
}

/**
 * The read script: the package searched, each named class found in it, its
 * outline read and its methods counted, the counts returned by name.
 */
function outlineScript({ packageName, classNames }: OutlineCase): string {
  return `
const packageName = ${JSON.stringify(packageName)};
const classNames = ${JSON.stringify(classNames)};
const textOf = (answer) => answer.content[0].text;
const listed = await mcp.call('GetPackageContents', { package_name: packageName, detail: 'medium' });
if (listed.isError) throw new Error('GetPackageContents: ' + textOf(listed));
const objects = JSON.parse(textOf(listed));
const counts = {};
for (const name of classNames) {
  if (!objects.some((object) => object.name === name && object.type.startsWith('CLAS'))) {
    throw new Error(name + ' is not in ' + packageName);
  }
  const read = await mcp.call('GetObjectOutline', { object_type: 'CLAS/OC', object_name: name, detail: 'medium' });
  if (read.isError) throw new Error('GetObjectOutline ' + name + ': ' + textOf(read));
  counts[name] = JSON.parse(textOf(read)).outline.children.filter((child) => child.type === 'CLAS/OM').length;
}
return counts;
`;
}

/** The read script's result: the counts the outlines state, read directly. */
async function expectCounts(
  result: unknown,
  { classNames }: OutlineCase,
): Promise<void> {
  const expected: Record<string, number> = {};
  for (const name of classNames) expected[name] = await methodCount(name);
  assertEquals(result, expected);
  // One search and two outline reads, each admitted.
  assertEquals(current().record.admitted, [
    'GetPackageContents',
    'GetObjectOutline',
    'GetObjectOutline',
  ]);
}

/** The script calling a library tool and the embedder tool, returning both answers. */
function bothScript(className: string): string {
  return `
const className = ${JSON.stringify(className)};
const library = await mcp.call('GetObjectOutline', { object_type: 'CLAS/OC', object_name: className, detail: 'medium' });
const embedder = await mcp.call(${JSON.stringify(EMBEDDER_TOOL)}, { object: className });
return { library, embedder };
`;
}

/** Both answers as the script returned them, each checked. */
async function expectBoth(result: unknown, className: string): Promise<void> {
  const library = member(result, 'library');
  assert.notEqual(member(library, 'isError'), true, JSON.stringify(library));
  const content = member(library, 'content');
  const text = Array.isArray(content) ? member(content[0], 'text') : undefined;
  assert.equal(typeof text, 'string', JSON.stringify(library));
  assert.equal(
    methodsIn(String(text), className),
    await methodCount(className),
  );
  assertEquals(
    member(result, 'embedder'),
    embedderAnswerFor({ object: className }),
  );
  const { record, user } = current();
  // The library tool admitted; the embedder tool never asked of `admit`.
  assertEquals(record.admitted, ['GetObjectOutline']);
  assertEquals(record.embedderCalls, [
    { name: EMBEDDER_TOOL, args: { object: className }, user },
  ]);
}

// ---------------------------------------------------------------------------
// The path's own class

const SUFFIX = randomBytes(2).toString('hex').toUpperCase();

/** The class each path creates, deletes and writes. */
function classOf(path: PathName): string {
  const letter =
    path === 'getHandlerEntries()'
      ? 'E'
      : path === 'registerOnServer()'
        ? 'R'
        : 'C';
  return `ZMCP_ST${SUFFIX}${letter}`;
}

/** The enclosing describe's cases have the path's own class: created before them. */
function ownClass(path: PathName): void {
  before(async () => {
    if (!scriptRunsSupported()) return;
    const className = classOf(path);
    await expectNameFree({ tool: 'GetClass', args: { class_name: className } });
    recordCreated('DeleteClass', { class_name: className, ...onRequest() });
    succeeded(
      'CreateClass',
      await livePrepare('CreateClass', {
        class_name: className,
        package_name: ownPackage(),
        description: 'MCP script tools live case',
        ...onRequest(),
      }),
    );
  });
}

/** The script asking to delete `className`: the answer it got returned. */
function deleteScript(className: string): string {
  return `
return await mcp.call(${JSON.stringify(REFUSED_TOOL)}, { class_name: ${JSON.stringify(className)}, ...${JSON.stringify(onRequest())} });
`;
}

/** The refusal reached the script in the §8.3 sentence; the class still reads. */
async function expectRefused(
  result: unknown,
  className: string,
): Promise<void> {
  assertEquals(result, {
    content: [
      {
        type: 'text',
        text: `${REFUSED_TOOL} cannot be called from this script: ${REFUSAL_WORDS}; nothing was sent`,
      },
    ],
    isError: true,
  });
  assertEquals(current().record.admitted, [REFUSED_TOOL]);
  succeeded(
    'GetClass after the refused delete',
    await livePrepare('GetClass', { class_name: className }),
  );
}

/** The class's source declaring `marker`. */
function sourceDeclaring(className: string, marker: string): string {
  return [
    `CLASS ${className.toLowerCase()} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    `    DATA ${marker} TYPE i.`,
    'ENDCLASS.',
    `CLASS ${className.toLowerCase()} IMPLEMENTATION.`,
    'ENDCLASS.',
  ].join('\n');
}

const FIRST_MARKER = 'lv_script_first';
const SECOND_MARKER = 'lv_script_second';

/**
 * The write script: the class written twice, each `UpdateClass` taking the
 * class's lock in a session of the run and releasing it on its way out;
 * what each answered returned. The case expects both to go through: the
 * second can only once the first released its lock.
 */
function writeScript(className: string): string {
  return `
const className = ${JSON.stringify(className)};
const onRequest = ${JSON.stringify(onRequest())};
const textOf = (answer) => answer.content[0].text;
const first = await mcp.call('UpdateClass', { class_name: className, source_code: ${JSON.stringify(sourceDeclaring(className, FIRST_MARKER))}, ...onRequest });
if (first.isError) throw new Error('UpdateClass first: ' + textOf(first));
const second = await mcp.call('UpdateClass', { class_name: className, source_code: ${JSON.stringify(sourceDeclaring(className, SECOND_MARKER))}, ...onRequest });
if (second.isError) throw new Error('UpdateClass second: ' + textOf(second));
return { first: 'written', second: 'written' };
`;
}

/**
 * Both writes went through; the second is the class's inactive source; and
 * the run left no lock on the class: a write of the same source through the
 * path, in a session of its own, goes through (SAP refuses it while another
 * session holds the class's lock). No tool the path serves reads a lock's
 * state, and no read is refused by a held lock.
 */
async function expectWritten(
  result: unknown,
  className: string,
): Promise<void> {
  assertEquals(result, { first: 'written', second: 'written' });
  assertEquals(current().record.admitted, ['UpdateClass', 'UpdateClass']);
  const read = succeeded(
    'GetClass inactive',
    await livePrepare('GetClass', {
      class_name: className,
      version: 'inactive',
    }),
  );
  assert.ok(read.text.includes(`DATA ${SECOND_MARKER} TYPE i.`), read.text);
  assert.equal(read.text.includes(FIRST_MARKER), false, read.text);
  succeeded(
    'UpdateClass after the run: the class is not locked',
    await livePrepare('UpdateClass', {
      class_name: className,
      source_code: sourceDeclaring(className, SECOND_MARKER),
      ...onRequest(),
    }),
  );
}

// ---------------------------------------------------------------------------
// The cases, one suite per path

/** A case's run: the script it starts, and what its ended run must show. */
interface RunCase {
  readonly script: string;
  /** The run as `GetScriptRun` answered it for `handle`, and the system after it. */
  check(read: LiveAnswer, handle: string): Promise<void>;
}

/** The read case, or `undefined` when it skips (its reason given). */
function outlineRun(): RunCase | undefined {
  if (!scriptRunsHere()) return undefined;
  const named = outlineCase();
  if (named === undefined) return undefined;
  return {
    script: outlineScript(named),
    check: (read, handle) =>
      expectCounts(finishedResult(read, handle, 3), named),
  };
}

/** The library-and-embedder case, or `undefined` when it skips. */
function bothRun(): RunCase | undefined {
  if (!scriptRunsHere()) return undefined;
  const named = outlineCase();
  if (named === undefined) return undefined;
  const [className] = named.classNames;
  return {
    script: bothScript(className),
    check: (read, handle) =>
      expectBoth(finishedResult(read, handle, 2), className),
  };
}

/** The refused-write case on `path`'s class, or `undefined` when it skips. */
function refusedRun(path: PathName): RunCase | undefined {
  if (!scriptRunsHere()) return undefined;
  const className = classOf(path);
  return {
    script: deleteScript(className),
    check: (read, handle) =>
      expectRefused(finishedResult(read, handle, 1), className),
  };
}

/** The write case on `path`'s class, or `undefined` when it skips. */
function writeRun(path: PathName): RunCase | undefined {
  if (!scriptRunsHere()) return undefined;
  const className = classOf(path);
  return {
    script: writeScript(className),
    check: (read, handle) =>
      expectWritten(finishedResult(read, handle, 2), className),
  };
}

/**
 * The handle the start answered, its run `running`, once the run ended on
 * the store; the strategy's record was cleared before the start.
 */
async function ended(started: LiveAnswer): Promise<string> {
  const handle = startedHandle(started);
  await current().store.ended(handle);
  return handle;
}

/**
 * The case titles. Each path's `liveSuite` holds the same four cases, each
 * body the same eight lines over its `RunCase`: the coverage guard reads a
 * `liveCall` only in an `it` written inside its `liveSuite`
 * (`ledgerScan.ts`, `collected`), so the cases cannot be declared by a
 * shared helper.
 */
const OUTLINE_CASE =
  "a script searches the shared package, reads two classes' outlines and returns their method counts";
const BOTH_CASE =
  'a script calls a library tool and an embedder tool and returns both answers';
const OWN_CLASS = "the path's own class";
const REFUSED_CASE =
  'a strategy refusing DeleteClass: the script gets its words in the fixed sentence, the class stays';
const WRITE_CASE =
  'a script writes its class twice, each write under the lock its call takes and releases; no lock is left';

liveSuite(['onprem', 'cloud'], 'Script tools: getHandlerEntries()', () => {
  servedOn('getHandlerEntries()');

  it(OUTLINE_CASE, async () => {
    const run = prepared(outlineRun());
    if (run === undefined) return;
    const started = await liveCall('RunScript', {
      script: run.script,
      wait: false,
    });
    const handle = await ended(started);
    const read = await liveCall('GetScriptRun', { handle });
    await run.check(read, handle);
    const stopped = await liveCall('StopScript', { handle });
    await endedKept(stopped, handle);
  });

  it(BOTH_CASE, async () => {
    const run = prepared(bothRun());
    if (run === undefined) return;
    const started = await liveCall('RunScript', {
      script: run.script,
      wait: false,
    });
    const handle = await ended(started);
    const read = await liveCall('GetScriptRun', { handle });
    await run.check(read, handle);
    const stopped = await liveCall('StopScript', { handle });
    await endedKept(stopped, handle);
  });

  describe(OWN_CLASS, () => {
    ownClass('getHandlerEntries()');

    it(REFUSED_CASE, async () => {
      const run = prepared(refusedRun('getHandlerEntries()'));
      if (run === undefined) return;
      const started = await liveCall('RunScript', {
        script: run.script,
        wait: false,
      });
      const handle = await ended(started);
      const read = await liveCall('GetScriptRun', { handle });
      await run.check(read, handle);
      const stopped = await liveCall('StopScript', { handle });
      await endedKept(stopped, handle);
    });

    it(WRITE_CASE, async () => {
      const run = prepared(writeRun('getHandlerEntries()'));
      if (run === undefined) return;
      const started = await liveCall('RunScript', {
        script: run.script,
        wait: false,
      });
      const handle = await ended(started);
      const read = await liveCall('GetScriptRun', { handle });
      await run.check(read, handle);
      const stopped = await liveCall('StopScript', { handle });
      await endedKept(stopped, handle);
    });
  });
});

liveSuite(['onprem', 'cloud'], 'Script tools: registerOnServer()', () => {
  servedOn('registerOnServer()');

  it(OUTLINE_CASE, async () => {
    const run = prepared(outlineRun());
    if (run === undefined) return;
    const started = await liveCall('RunScript', {
      script: run.script,
      wait: false,
    });
    const handle = await ended(started);
    const read = await liveCall('GetScriptRun', { handle });
    await run.check(read, handle);
    const stopped = await liveCall('StopScript', { handle });
    await endedKept(stopped, handle);
  });

  it(BOTH_CASE, async () => {
    const run = prepared(bothRun());
    if (run === undefined) return;
    const started = await liveCall('RunScript', {
      script: run.script,
      wait: false,
    });
    const handle = await ended(started);
    const read = await liveCall('GetScriptRun', { handle });
    await run.check(read, handle);
    const stopped = await liveCall('StopScript', { handle });
    await endedKept(stopped, handle);
  });

  describe(OWN_CLASS, () => {
    ownClass('registerOnServer()');

    it(REFUSED_CASE, async () => {
      const run = prepared(refusedRun('registerOnServer()'));
      if (run === undefined) return;
      const started = await liveCall('RunScript', {
        script: run.script,
        wait: false,
      });
      const handle = await ended(started);
      const read = await liveCall('GetScriptRun', { handle });
      await run.check(read, handle);
      const stopped = await liveCall('StopScript', { handle });
      await endedKept(stopped, handle);
    });

    it(WRITE_CASE, async () => {
      const run = prepared(writeRun('registerOnServer()'));
      if (run === undefined) return;
      const started = await liveCall('RunScript', {
        script: run.script,
        wait: false,
      });
      const handle = await ended(started);
      const read = await liveCall('GetScriptRun', { handle });
      await run.check(read, handle);
      const stopped = await liveCall('StopScript', { handle });
      await endedKept(stopped, handle);
    });
  });
});

liveSuite(['onprem', 'cloud'], 'Script tools: createRegistry()', () => {
  servedOn('createRegistry()');

  it(OUTLINE_CASE, async () => {
    const run = prepared(outlineRun());
    if (run === undefined) return;
    const started = await liveCall('RunScript', {
      script: run.script,
      wait: false,
    });
    const handle = await ended(started);
    const read = await liveCall('GetScriptRun', { handle });
    await run.check(read, handle);
    const stopped = await liveCall('StopScript', { handle });
    await endedKept(stopped, handle);
  });

  it(BOTH_CASE, async () => {
    const run = prepared(bothRun());
    if (run === undefined) return;
    const started = await liveCall('RunScript', {
      script: run.script,
      wait: false,
    });
    const handle = await ended(started);
    const read = await liveCall('GetScriptRun', { handle });
    await run.check(read, handle);
    const stopped = await liveCall('StopScript', { handle });
    await endedKept(stopped, handle);
  });

  describe(OWN_CLASS, () => {
    ownClass('createRegistry()');

    it(REFUSED_CASE, async () => {
      const run = prepared(refusedRun('createRegistry()'));
      if (run === undefined) return;
      const started = await liveCall('RunScript', {
        script: run.script,
        wait: false,
      });
      const handle = await ended(started);
      const read = await liveCall('GetScriptRun', { handle });
      await run.check(read, handle);
      const stopped = await liveCall('StopScript', { handle });
      await endedKept(stopped, handle);
    });

    it(WRITE_CASE, async () => {
      const run = prepared(writeRun('createRegistry()'));
      if (run === undefined) return;
      const started = await liveCall('RunScript', {
        script: run.script,
        wait: false,
      });
      const handle = await ended(started);
      const read = await liveCall('GetScriptRun', { handle });
      await run.check(read, handle);
      const stopped = await liveCall('StopScript', { handle });
      await endedKept(stopped, handle);
    });
  });
});
