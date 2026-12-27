/**
 * Script runs, live (spec §9 Live), on both systems: a model's script runs
 * in the real runner — a QuickJS child forked under the permission flags,
 * as the launchers fork it — and calls the session's tools on a real SAP
 * system through the server's own dispatch:
 *
 * - `RunScript`: a script searches the shared package (`GetPackageContents`),
 *   reads the outlines of two shared classes in it (`GetObjectOutline`) and
 *   returns each one's method count. Read only: the classes are the shared
 *   ones the suites already have (`shared_dependencies.classes`), named by
 *   the case `script_runs` / `outline_method_counts`; nothing is created.
 * - `HandlerScript` `run`: a script takes a class's lock (HandlerWrite
 *   `lock`), writes its source under the handle it got (HandlerWrite
 *   `update` with `lock_handle`) and releases the lock (`unlock`). The class
 *   is the test's own — its name read free before its create, recorded for
 *   cleanup before it, deleted after and read absent — in `$TMP` on premise
 *   and in the configured package on the cloud (`ownPackage`). On premise,
 *   a second script locks the same class and returns without its unlock:
 *   the run ends with no cleanup failure (its cleanup released the lock),
 *   and the model's own lock and unlock of the class then succeed.
 *
 * - `RunScripts` / `HandlerScript` `run` (on premise: each session key opens
 *   a SAP connection of its own): one call of several scripts, each reading
 *   another shared object — the two classes' sources and the package's
 *   metadata (`GetClass`, `GetPackage`; compact `HandlerRead`) — on a session
 *   of its own; the call answers each run's document in input order, each
 *   `finished` with its own read and no other's. A suite of its own gives
 *   the owner `scriptRunsParallel: 2`: three scripts all answered, the third
 *   started once one of the first two ended (their `started_at` / `ended_at`).
 *
 * Each case asserts what the script returned (the run's `result`) and the
 * run's end as `GetScriptRun` / `HandlerScript` `get` reads it — `finished`,
 * no error, no cleanup failure, the calls the script made — then discards
 * the run with `StopScript` / `HandlerScript` `stop` and reads it gone.
 *
 * **Where the calls go.** The suite is a `liveSuite`; its cases go to an
 * in-process server of their own (`useLiveRunner`), as in
 * `backgroundRuns.live.test.ts`: the full and the compact sets on a guarded
 * connection opened as `liveSuite`'s runner opens one, given an owner of
 * script runs as the launchers give theirs — the in-memory store and the
 * runner of `@mcp-abap-adt/script-runs`, its launch configuration resolved
 * once — the runs' owner's user the SAP user of that connection
 * (`scriptRunPrincipal`). A run's own connection, and the lock session its
 * script opens, are the connection's guarded siblings (the fresh-connection
 * factory registered for it). The server is reached over an in-memory MCP
 * transport (`McpSession`): no SDK client, so no request timer.
 *
 * **What is waited on.** A run's end is waited for on the store — its
 * terminal record kept (`finish`), after the run's cleanup logged its
 * connections off — never polled and never timed; then it is read once.
 *
 * **What is covered.** Each script-run tool is called with `liveCall` in
 * the case's body (its coverage key, its ledger row's live file; the unit
 * pins are `scriptRuns.pins.test.ts`); the calls that prepare or check a
 * case — the class's create, the direct outline reads, the read after a
 * discard — go through `livePrepare`.
 */

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { compactToolSet } from '../../../../compact/src/launcher';
import { scriptRunner } from '../../../../script-runs/src/host';
import { InMemoryScriptRuns } from '../../../../script-runs/src/InMemoryScriptRuns';
import {
  launchConfiguration,
  SCRIPT_RUNS_UNSUPPORTED,
  scriptRunsSupported,
} from '../../../../script-runs/src/launch';
import { MemoryResourceStore } from '../../../../server-runtime/src/resourceStore';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import { defaultSystemContextResolver } from '../../../lib/requestSystemResolution';
import type {
  IScriptRuns,
  ScriptRunAnswer,
} from '../../../lib/scriptRuns/contract';
import { sapUserOf } from '../../../lib/scriptRuns/identity';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import type { SessionKey } from '../../../lib/state/sessionKeys';
import { fullToolSet } from '../../../lib/toolSet';
import type { SystemKind } from '../../helpers/servedTools';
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
  throughServer,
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

  reserve(key: SessionKey, startedAt: string) {
    return this.kept.reserve(key, startedAt);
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
// The in-process server, and its runner

class LiveScriptServer extends BaseMcpServer {
  use(connection: IAbapConnection, destination: string): void {
    this.setConnectionContext({
      kind: 'injected',
      connection,
      // An RFC connection answers no URL: the host states the system a run
      // is kept for, here the destination, which names one system.
      system: destination,
      destination,
    });
  }
  register(): void {
    const context = noConnectionContext();
    this.registerHandlers(
      new CompositeHandlersRegistry(
        [fullToolSet, compactToolSet].flatMap((toolSet) =>
          toolSet.groups(context, 'stdio', { dataTools: true }),
        ),
      ),
    );
  }
}

const silent = { info() {}, debug() {}, warn() {}, error() {} };

/** The served runs' store, while the suite's server runs. */
let served: ObservedScriptRuns | undefined;

function runs(): ObservedScriptRuns {
  if (served === undefined) throw new Error('no server: inside the suite only');
  return served;
}

/**
 * The runner of the suite: the configured destination's guarded connection
 * (as `liveSuite`'s runner opens it), injected into an in-process server
 * serving the full and the compact sets with an owner of script runs; every
 * call goes through the server's dispatch. The connection's fresh
 * connections are the test's guarded siblings.
 */
async function serverRunner(
  system: SystemKind,
  options: ServedOptions,
): Promise<LiveRunner> {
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

  const own: GuardedConnection[] = [];
  registerFreshConnectionFactory(connection, async () => {
    const fresh = open();
    own.push(fresh);
    return fresh;
  });

  const store = new ObservedScriptRuns();
  const owner = new ScriptRunOwner({
    store,
    resources: new MemoryResourceStore(),
    runner: scriptRunner(launchConfiguration()),
    scriptRunsParallel: options.scriptRunsParallel,
  });
  const server = new LiveScriptServer({
    name: 'live-script-runs',
    logger: silent,
    systemType: system,
    systemContextResolver: defaultSystemContextResolver,
    scriptRunOwner: owner,
    scriptRunPrincipal: user,
  });
  server.use(connection, destination.destination);
  server.register();
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  // No SDK Client: it arms a request timer on every call, and a live step
  // waits on SAP for as long as SAP takes (biome.json's noRestrictedImports).
  const client = new McpSession(clientSide);
  await server.connect(serverSide);
  await client.initialize();

  served = store;
  return {
    system,
    user: destination.settings.username ?? '',
    connection: () => connection,
    call: async (tool, args) => liveAnswerOf(await client.callTool(tool, args)),
    close: async () => {
      served = undefined;
      await client.close();
      await server.terminalClose();
      // The host's shutdown: no child outlives the suite.
      owner.killAll();
      // A fresh connection the server did not log off (none, when every
      // run ended its cleanup) is logged off here.
      for (const fresh of own) {
        if (fresh.isConnected()) await endTestConnection(fresh);
      }
    },
  };
}

/** The configured system, inside a `liveSuite` that runs on it. */
function configuredSystem(): SystemKind {
  const kind = configuredSystemKind();
  if (kind !== 'onprem' && kind !== 'cloud') {
    throw new Error(`no system this suite runs on is configured: ${kind}`);
  }
  return kind;
}

/** What the suite's owner of script runs is given beside the launchers' parts. */
interface ServedOptions {
  /** The bound of one RunScripts call's scripts; absent, the owner's default. */
  readonly scriptRunsParallel?: number | undefined;
}

/**
 * The cases of the enclosing describe go to the script-run server: its
 * runner is the suite's from before them until after them, when `cleanup`
 * runs on it first, then it is closed and its connection logged off. On a
 * Node that cannot launch the runner no server is started; each case skips.
 */
function servedWithScriptRuns(
  cleanup: () => Promise<void>,
  options: ServedOptions = {},
): void {
  let runner: LiveRunner | undefined;
  before(async () => {
    if (!scriptRunsSupported()) return;
    runner = await serverRunner(configuredSystem(), options);
    useLiveRunner(runner);
  });
  after(async () => {
    const ending = runner;
    runner = undefined;
    if (ending === undefined) return;
    try {
      await cleanup();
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
function startedHandle(tool: string, answer: LiveAnswer): string {
  const payload = payloadOf(succeeded(tool, answer));
  // Compact's `HandlerScript` `run` answers a list: one item started here.
  const listed = member(payload, 'runs');
  const started = Array.isArray(listed) ? listed[0] : payload;
  const handle = member(started, 'handle');
  if (typeof handle !== 'string' || handle === '') {
    throw new Error(`${tool} answered no handle: ${JSON.stringify(started)}`);
  }
  assertEquals(
    { state: member(started, 'state'), error: member(started, 'error') },
    { state: 'running', error: undefined },
  );
  return handle;
}

/** The run's document as a read answered it, for `handle`. */
function runRead(tool: string, answer: LiveAnswer, handle: string): unknown {
  const read = payloadOf(succeeded(tool, answer));
  assert.equal(member(read, 'handle'), handle);
  return read;
}

/** The ended run discarded by a stop. */
function discardedBy(tool: string, answer: LiveAnswer, handle: string): void {
  assertEquals(payloadOf(succeeded(tool, answer)), {
    handle,
    state: 'discarded',
  });
}

/** A read after the discard: "not available". */
function notAvailable(answer: LiveAnswer): void {
  assert.equal(answer.isError, true, answer.text);
  assert.equal(member(payloadOf(answer), 'error'), 'script_run_not_available');
}

/**
 * The run ended `finished` with `calls` tool calls, no error, no cleanup or
 * store failure; its result is answered.
 */
function finishedResult(run: unknown, calls: number): unknown {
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

// ---------------------------------------------------------------------------
// The read case: its configuration, and the counts read directly

/** The package and the two shared classes the read case names, or why not. */
function outlineCase():
  | { packageName: string; classNames: [string, string] }
  | { skipped: string } {
  const key = 'script_runs.test_cases[name=outline_method_counts].params';
  const params = getTestCase('script_runs', 'outline_method_counts')?.params;
  const packageName = member(params, 'package_name');
  const classNames = member(params, 'class_names');
  if (typeof packageName !== 'string' || packageName === '') {
    return { skipped: `${key}.package_name is not set` };
  }
  if (
    !Array.isArray(classNames) ||
    classNames.length !== 2 ||
    !classNames.every((name) => typeof name === 'string' && name !== '')
  ) {
    return { skipped: `${key}.class_names does not name two classes` };
  }
  const [first, second] = classNames.map((name) => String(name).toUpperCase());
  if (first === undefined || second === undefined) {
    return { skipped: `${key}.class_names does not name two classes` };
  }
  return {
    packageName: packageName.toUpperCase(),
    classNames: [first, second],
  };
}

/** A class's methods as its outline states them: its `CLAS/OM` components. */
async function methodCount(className: string): Promise<number> {
  const answer = succeeded(
    `GetObjectOutline ${className}`,
    await livePrepare('GetObjectOutline', {
      object_type: 'CLAS/OC',
      object_name: className,
      detail: 'medium',
    }),
  );
  const children = member(member(payloadOf(answer), 'outline'), 'children');
  if (!Array.isArray(children)) {
    throw new Error(
      `the outline of ${className} has no children: ${answer.text}`,
    );
  }
  return children.filter((child) => member(child, 'type') === 'CLAS/OM').length;
}

/**
 * The read script: the package searched, each named class found in it, its
 * outline read and its methods counted, the counts returned by name.
 */
function outlineScript(packageName: string, classNames: readonly string[]) {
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

/**
 * The parallel script: three reads started together on sessions 1 to 3 and
 * awaited with `Promise.all`, each answer returned under the read's own
 * name.
 */
function parallelReadsScript(classNames: readonly [string, string]): string {
  return `
const [first, second] = ${JSON.stringify(classNames)};
const textOf = (answer) => answer.content[0].text;
const [firstClass, secondClass, outline] = await Promise.all([
  mcp.call('GetClass', { class_name: first }, { session: 1 }),
  mcp.call('GetClass', { class_name: second }, { session: 2 }),
  mcp.call('GetObjectOutline', { object_type: 'CLAS/OC', object_name: first, detail: 'medium' }, { session: 3 }),
]);
for (const [name, answer] of [['GetClass ' + first, firstClass], ['GetClass ' + second, secondClass], ['GetObjectOutline ' + first, outline]]) {
  if (answer.isError) throw new Error(name + ': ' + textOf(answer));
}
return {
  firstClass: textOf(firstClass),
  secondClass: textOf(secondClass),
  methods: JSON.parse(textOf(outline)).outline.children.filter((child) => child.type === 'CLAS/OM').length,
};
`;
}

// ---------------------------------------------------------------------------
// The calls of several scripts (RunScripts, HandlerScript run): one read each

/** One script of a call: the read it makes, on its own session. */
interface ScriptRead {
  /** The object read: a class, or the package. */
  readonly name: string;
  readonly tool: string;
  readonly input: Readonly<Record<string, string>>;
  /** The script's session key: each script on its own. */
  readonly session: number;
}

/**
 * The read script: the one read its args name, on the session they name;
 * the answer's text returned under the object's name.
 */
const READ_SCRIPT = `
const textOf = (answer) => answer.content[0].text;
const read = await mcp.call(args.tool, args.input, { session: args.session });
if (read.isError) throw new Error(args.tool + ' ' + args.name + ': ' + textOf(read));
return { name: args.name, text: textOf(read) };
`;

/** The call's items: the read script each time, its read in its args. */
function readItems(reads: readonly ScriptRead[]) {
  return reads.map((read) => ({
    script: READ_SCRIPT,
    args: {
      name: read.name,
      tool: read.tool,
      input: read.input,
      session: read.session,
    },
  }));
}

/** The runs a call of several scripts answered: `count` documents, in input order. */
function itemsOf(tool: string, answer: LiveAnswer, count: number): unknown[] {
  const items = member(payloadOf(succeeded(tool, answer)), 'runs');
  if (!Array.isArray(items) || items.length !== count) {
    throw new Error(`${tool} answered no ${count} runs: ${answer.text}`);
  }
  return items;
}

/**
 * An item's run: no handle, `finished` with its one read, its result the
 * read of `name`; the read's text.
 */
function itemRead(item: unknown, name: string): string {
  assert.equal(member(item, 'handle'), undefined, JSON.stringify(item));
  const result = finishedResult(item, 1);
  assert.equal(member(result, 'name'), name, JSON.stringify(item));
  const text = member(result, 'text');
  if (typeof text !== 'string') {
    throw new Error(
      `the read of ${name} answered no text: ${JSON.stringify(item)}`,
    );
  }
  return text;
}

/** What a class's source states first: its definition. */
function definitionOf(className: string): string {
  return `CLASS ${className.toUpperCase()} DEFINITION`;
}

/** The read is `own`'s source: it defines `own` and none of `others`. */
function definesOnly(
  text: string,
  own: string,
  others: readonly string[],
): void {
  const source = text.toUpperCase();
  assert.ok(source.includes(definitionOf(own)), `the read of ${own}: ${text}`);
  for (const other of others) {
    assert.ok(
      !source.includes(definitionOf(other)),
      `the read of ${own} is ${other}'s: ${text}`,
    );
  }
}

/** The read is the package's metadata (`GetPackage`, detail medium), no class's source. */
function packageOnly(
  text: string,
  packageName: string,
  classNames: readonly string[],
): void {
  const read: unknown = JSON.parse(text);
  assert.equal(member(member(read, 'metadata'), 'name'), packageName, text);
  const upper = text.toUpperCase();
  for (const className of classNames) {
    assert.ok(
      !upper.includes(definitionOf(className)),
      `the read of ${packageName} is ${className}'s: ${text}`,
    );
  }
}

/**
 * The three reads of the full set: the two shared classes' sources and the
 * shared package's metadata, on sessions 1 to 3.
 */
function threeReads(
  packageName: string,
  classNames: readonly [string, string],
): ScriptRead[] {
  const [first, second] = classNames;
  return [
    {
      name: first,
      tool: 'GetClass',
      input: { class_name: first },
      session: 1,
    },
    {
      name: second,
      tool: 'GetClass',
      input: { class_name: second },
      session: 2,
    },
    {
      name: packageName,
      tool: 'GetPackage',
      input: { package_name: packageName, detail: 'medium' },
      session: 3,
    },
  ];
}

/** The answers of `threeReads`, each its own read's, in input order. */
function threeReadsAnswered(
  items: readonly unknown[],
  packageName: string,
  classNames: readonly [string, string],
): void {
  const [first, second] = classNames;
  const [firstItem, secondItem, packageItem] = items;
  definesOnly(itemRead(firstItem, first), first, [second]);
  definesOnly(itemRead(secondItem, second), second, [first]);
  packageOnly(itemRead(packageItem, packageName), packageName, classNames);
}

/** A time a run document states (`started_at`, `ended_at`), in milliseconds. */
function timeOf(item: unknown, field: 'started_at' | 'ended_at'): number {
  const stated = member(item, field);
  const time = typeof stated === 'string' ? Date.parse(stated) : Number.NaN;
  if (Number.isNaN(time)) {
    throw new Error(`the run states no ${field}: ${JSON.stringify(item)}`);
  }
  return time;
}

// ---------------------------------------------------------------------------
// The write case: its own class

const SUFFIX = randomBytes(2).toString('hex').toUpperCase();
const CLASS = `ZMCP_SR${SUFFIX}`;
const MARKER = 'lv_script_wrote';
const CHAIN_MARKER = 'lv_script_chain';

/** The class's source the script writes: it declares the marker. */
const WRITTEN_SOURCE = [
  `CLASS ${CLASS.toLowerCase()} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
  '  PUBLIC SECTION.',
  `    DATA ${MARKER} TYPE i.`,
  'ENDCLASS.',
  `CLASS ${CLASS.toLowerCase()} IMPLEMENTATION.`,
  'ENDCLASS.',
].join('\n');

/**
 * The write script: the class locked, its source written under the handle
 * the lock gave, the lock released whatever the write answered; what each
 * step answered returned.
 */
function writeScript(): string {
  return `
const className = ${JSON.stringify(CLASS)};
const onRequest = ${JSON.stringify(onRequest())};
const textOf = (answer) => answer.content[0].text;
const locked = await mcp.call('HandlerWrite', { action: 'lock', object_type: 'CLASS', object_name: className });
if (locked.isError) throw new Error('HandlerWrite lock: ' + textOf(locked));
const handle = JSON.parse(textOf(locked)).lock_handle;
let written;
try {
  written = await mcp.call('HandlerWrite', {
    action: 'update',
    object_type: 'CLASS',
    object_name: className,
    source_code: ${JSON.stringify(WRITTEN_SOURCE)},
    lock_handle: handle,
    ...onRequest,
  });
} finally {
  const unlocked = await mcp.call('HandlerWrite', { action: 'unlock', object_type: 'CLASS', object_name: className, lock_handle: handle });
  if (unlocked.isError) throw new Error('HandlerWrite unlock: ' + textOf(unlocked));
}
if (written.isError) throw new Error('HandlerWrite update: ' + textOf(written));
return { locked: typeof handle === 'string' && handle !== '', written: true, unlocked: true };
`;
}

/** The class's source the compact chain writes: it declares the chain's marker. */
const CHAIN_SOURCE = WRITTEN_SOURCE.replace(MARKER, CHAIN_MARKER);

/**
 * The compact chain on session 0, the default: lock, a read of the class's
 * source, the write under the handle, the unlock. The read goes between the
 * lock and the write, on the locked session; each step's answer is returned.
 */
function chainScript(): string {
  return `
const className = ${JSON.stringify(CLASS)};
const onRequest = ${JSON.stringify(onRequest())};
const textOf = (answer) => answer.content[0].text;
const locked = await mcp.call('HandlerWrite', { action: 'lock', object_type: 'CLASS', object_name: className });
if (locked.isError) throw new Error('HandlerWrite lock: ' + textOf(locked));
const handle = JSON.parse(textOf(locked)).lock_handle;
let read;
let written;
try {
  read = await mcp.call('HandlerRead', { object_type: 'CLASS', part: 'source', object_name: className });
  if (read.isError) throw new Error('HandlerRead: ' + textOf(read));
  written = await mcp.call('HandlerWrite', {
    action: 'update',
    object_type: 'CLASS',
    object_name: className,
    source_code: ${JSON.stringify(CHAIN_SOURCE)},
    lock_handle: handle,
    ...onRequest,
  });
} finally {
  const unlocked = await mcp.call('HandlerWrite', { action: 'unlock', object_type: 'CLASS', object_name: className, lock_handle: handle });
  if (unlocked.isError) throw new Error('HandlerWrite unlock: ' + textOf(unlocked));
}
if (written.isError) throw new Error('HandlerWrite update: ' + textOf(written));
return { locked: typeof handle === 'string' && handle !== '', source: textOf(read), written: true, unlocked: true };
`;
}

/**
 * The left-lock script: the class locked, the script returning without its
 * unlock — the run's cleanup releases it.
 */
function leftLockScript(): string {
  return `
const locked = await mcp.call('HandlerWrite', { action: 'lock', object_type: 'CLASS', object_name: ${JSON.stringify(CLASS)} });
if (locked.isError) throw new Error('HandlerWrite lock: ' + locked.content[0].text);
const handle = JSON.parse(locked.content[0].text).lock_handle;
return { locked: typeof handle === 'string' && handle !== '' };
`;
}

// ---------------------------------------------------------------------------
// The cases

liveSuite(['onprem', 'cloud'], 'Script runs', () => {
  servedWithScriptRuns(async () => {
    await deleteRecorded();
    await expectAbsent({ tool: 'GetClass', args: { class_name: CLASS } });
  });

  it('writes and reads a resource and executes the stored source', async () => {
    if (!scriptRunsHere()) return;
    const source = 'return 42;';
    const written = await liveCall('WriteResource', {
      kind: 'script',
      text: source,
    });
    const writtenPayload = payloadOf(succeeded('WriteResource', written));
    const uri = member(writtenPayload, 'uri');
    assert.equal(typeof uri, 'string');
    assert.equal(member(writtenPayload, 'text'), undefined);
    const read = await liveCall('ReadResource', { uri });
    assert.equal(
      member(payloadOf(succeeded('ReadResource', read)), 'text'),
      source,
    );
    const started = await livePrepare('RunScript', {
      script_uri: uri,
      wait: false,
    });
    const handle = startedHandle('RunScript', started);
    try {
      await runs().ended(handle);
      const answer = await livePrepare('GetScriptRun', { handle });
      assertEquals(
        finishedResult(runRead('GetScriptRun', answer, handle), 0),
        42,
      );
    } finally {
      discardedBy(
        'StopScript',
        await livePrepare('StopScript', { handle }),
        handle,
      );
    }
    const list = await liveCall('ListResources', {});
    const listed = member(
      payloadOf(succeeded('ListResources', list)),
      'resources',
    );
    assert.ok(
      Array.isArray(listed) &&
        listed.some((resource) => member(resource, 'uri') === uri),
    );
    const discarded = await liveCall('DiscardResource', { uri });
    assertEquals(payloadOf(succeeded('DiscardResource', discarded)), {
      discarded: uri,
    });
  });

  it('WriteScript saves a script that RunScript runs by its uri, twice with other args', async () => {
    if (!scriptRunsHere()) return;
    const written = await liveCall('WriteScript', {
      script: 'return args.n * 2;',
    });
    const writtenPayload = payloadOf(succeeded('WriteScript', written));
    const uri = member(writtenPayload, 'uri');
    assert.equal(typeof uri, 'string');
    assert.equal(member(writtenPayload, 'kind'), 'script');
    // The same uri twice, other args each time: the text is sent once.
    for (const [n, doubled] of [
      [21, 42],
      [5, 10],
    ] as const) {
      const started = await livePrepare('RunScript', {
        script_uri: uri,
        args: { n },
        wait: false,
      });
      const handle = startedHandle('RunScript', started);
      try {
        await runs().ended(handle);
        const answer = await livePrepare('GetScriptRun', { handle });
        assertEquals(
          finishedResult(runRead('GetScriptRun', answer, handle), 0),
          doubled,
        );
      } finally {
        discardedBy(
          'StopScript',
          await livePrepare('StopScript', { handle }),
          handle,
        );
      }
    }
    const discarded = await liveCall('DiscardResource', { uri });
    assertEquals(payloadOf(succeeded('DiscardResource', discarded)), {
      discarded: uri,
    });
  });

  it('WriteScript keeps a typed script with its header line alone, an untyped one with its description', async () => {
    if (!scriptRunsHere()) return;
    const typed = [
      '/**',
      ' * @script add',
      ' * @description Adds two numbers; returns the sum; stores nothing.',
      ' * @input {"type": "object", "properties": {"a": {"type": "number"}, "b": {"type": "number"}}, "required": ["a", "b"]}',
      ' * @output {"type": "object", "properties": {"sum": {"type": "number"}}, "required": ["sum"]}',
      ' */',
      'return { sum: args.a + args.b };',
    ].join('\n');
    const typedWrite = await liveCall('WriteScript', {
      script: typed,
      description: 'my own words',
    });
    const typedUri = member(
      payloadOf(succeeded('WriteScript', typedWrite)),
      'uri',
    );
    const plainWrite = await liveCall('WriteScript', {
      script: 'return 1;',
      description: 'plain words',
    });
    const plainUri = member(
      payloadOf(succeeded('WriteScript', plainWrite)),
      'uri',
    );
    const listing = await liveCall('ListResources', {});
    const listed = member(
      payloadOf(succeeded('ListResources', listing)),
      'resources',
    );
    assert.ok(Array.isArray(listed));
    const described = (uri: unknown) =>
      member(
        listed.find((resource) => member(resource, 'uri') === uri),
        'description',
      );
    assert.equal(
      described(typedUri),
      'add(a: number, b: number) → { sum: number } — Adds two numbers; returns the sum; stores nothing.',
    );
    assert.equal(described(plainUri), 'plain words');
    const typedDiscarded = await liveCall('DiscardResource', { uri: typedUri });
    succeeded('DiscardResource', typedDiscarded);
    const plainDiscarded = await liveCall('DiscardResource', { uri: plainUri });
    succeeded('DiscardResource', plainDiscarded);
  });

  it("RunScript: a script searches the shared package, reads two classes' outlines and returns their method counts", async () => {
    if (!scriptRunsHere()) return;
    const named = outlineCase();
    if ('skipped' in named) {
      skipRunningTest(named.skipped);
      return;
    }
    const { packageName, classNames } = named;
    const started = await liveCall('RunScript', {
      script: outlineScript(packageName, classNames),
      wait: false,
    });
    const handle = startedHandle('RunScript', started);
    // Its end is waited for on the store, then read once.
    await runs().ended(handle);
    const read = await liveCall('GetScriptRun', { handle });
    // One search and two outline reads.
    const result = finishedResult(runRead('GetScriptRun', read, handle), 3);

    // The counts the outlines state, read directly: each class has a method.
    const expected: Record<string, number> = {};
    for (const name of classNames) {
      const count = await methodCount(name);
      assert.ok(count > 0, `${name}: its outline states no method`);
      expected[name] = count;
    }
    assertEquals(result, expected);

    const stopped = await liveCall('StopScript', { handle });
    discardedBy('StopScript', stopped, handle);
    notAvailable(await livePrepare('GetScriptRun', { handle }));
  });

  it('RunScript: a script reads three objects in parallel with Promise.all and each answer is its own read', async () => {
    if (!scriptRunsHere()) return;
    // Each session key has a SAP connection of its own: on premise.
    if (configuredSystem() !== 'onprem') {
      skipRunningTest('parallel script calls are covered on premise only');
      return;
    }
    const named = outlineCase();
    if ('skipped' in named) {
      skipRunningTest(named.skipped);
      return;
    }
    const { classNames } = named;
    const started = await liveCall('RunScript', {
      script: parallelReadsScript(classNames),
      wait: false,
    });
    const handle = startedHandle('RunScript', started);
    await runs().ended(handle);
    const read = await liveCall('GetScriptRun', { handle });
    // Three reads, made together.
    const result = finishedResult(runRead('GetScriptRun', read, handle), 3);

    // Each answer is its own read's: a class's source names that class, and
    // the outline's count is the one read directly.
    const [first, second] = classNames;
    const firstClass = String(member(result, 'firstClass')).toUpperCase();
    const secondClass = String(member(result, 'secondClass')).toUpperCase();
    const definition = (name: string) =>
      `CLASS ${name.toUpperCase()} DEFINITION`;
    // Each source defines its own class and not the other: no answer is
    // another read's.
    assert.ok(
      firstClass.includes(definition(first)),
      `the first read: ${firstClass}`,
    );
    assert.ok(
      !firstClass.includes(definition(second)),
      `the first read: ${firstClass}`,
    );
    assert.ok(
      secondClass.includes(definition(second)),
      `the second read: ${secondClass}`,
    );
    assert.ok(
      !secondClass.includes(definition(first)),
      `the second read: ${secondClass}`,
    );
    assert.equal(member(result, 'methods'), await methodCount(first));

    const stopped = await liveCall('StopScript', { handle });
    discardedBy('StopScript', stopped, handle);
    notAvailable(await livePrepare('GetScriptRun', { handle }));
  });

  it('RunScripts: three scripts, each reading another shared object on its own session, answer in input order, each its own read', async () => {
    if (!scriptRunsHere()) return;
    // Each session key has a SAP connection of its own: on premise.
    if (configuredSystem() !== 'onprem') {
      skipRunningTest(
        'parallel script runs open a SAP connection per session key: covered on premise only',
      );
      return;
    }
    const named = outlineCase();
    if ('skipped' in named) {
      skipRunningTest(named.skipped);
      return;
    }
    const { packageName, classNames } = named;
    const answer = await liveCall('RunScripts', {
      runs: readItems(threeReads(packageName, classNames)),
    });
    threeReadsAnswered(
      itemsOf('RunScripts', answer, 3),
      packageName,
      classNames,
    );
  });

  it('HandlerScript run: two scripts, each reading another shared class through HandlerRead on its own session, answer in input order, each its own read', async () => {
    if (!scriptRunsHere()) return;
    // Each session key has a SAP connection of its own: on premise.
    if (configuredSystem() !== 'onprem') {
      skipRunningTest(
        'parallel script runs open a SAP connection per session key: covered on premise only',
      );
      return;
    }
    const named = outlineCase();
    if ('skipped' in named) {
      skipRunningTest(named.skipped);
      return;
    }
    const [first, second] = named.classNames;
    const reads: ScriptRead[] = [first, second].map((name, index) => ({
      name,
      tool: 'HandlerRead',
      input: { object_type: 'CLASS', part: 'source', object_name: name },
      session: index + 1,
    }));
    const answer = await liveCall('HandlerScript', {
      action: 'run',
      runs: readItems(reads),
    });
    const [firstItem, secondItem] = itemsOf('HandlerScript run', answer, 2);
    definesOnly(itemRead(firstItem, first), first, [second]);
    definesOnly(itemRead(secondItem, second), second, [first]);
  });

  describe('a write under a lock the script takes', () => {
    before(async () => {
      if (!scriptRunsSupported()) return;
      await expectNameFree({ tool: 'GetClass', args: { class_name: CLASS } });
      recordCreated('DeleteClass', { class_name: CLASS, ...onRequest() });
      succeeded(
        'CreateClass',
        await livePrepare('CreateClass', {
          class_name: CLASS,
          package_name: ownPackage(),
          description: 'MCP script run live case',
          ...onRequest(),
        }),
      );
    });

    it('HandlerScript run: a script locks its class, writes it under the handle and unlocks it', async () => {
      if (!scriptRunsHere()) return;
      const started = await liveCall('HandlerScript', {
        action: 'run',
        runs: [{ script: writeScript() }],
        wait: false,
      });
      const handle = startedHandle('HandlerScript run', started);
      await runs().ended(handle);
      // The session's runs list it, ended.
      const listing = await liveCall('HandlerScript', { action: 'list' });
      const listed = payloadOf(succeeded('HandlerScript list', listing));
      const own = member(listed, 'runs');
      assertEquals(
        Array.isArray(own)
          ? own
              .filter((each) => member(each, 'handle') === handle)
              .map((each) => member(each, 'state'))
          : own,
        ['finished'],
      );
      const got = await liveCall('HandlerScript', { action: 'get', handle });
      const run = runRead('HandlerScript get', got, handle);
      // The lock, the write and the unlock.
      assertEquals(finishedResult(run, 3), {
        locked: true,
        written: true,
        unlocked: true,
      });

      // The write is the class's inactive source.
      const read = succeeded(
        'GetClass inactive',
        await livePrepare('GetClass', {
          class_name: CLASS,
          version: 'inactive',
        }),
      );
      assert.ok(read.text.includes(`DATA ${MARKER} TYPE i.`), read.text);

      const stopped = await liveCall('HandlerScript', {
        action: 'stop',
        handle,
      });
      discardedBy('HandlerScript stop', stopped, handle);
      notAvailable(
        await livePrepare('HandlerScript', { action: 'get', handle }),
      );
    });

    it('HandlerScript run: lock, HandlerRead, HandlerWrite update under the handle and unlock complete on session 0 at the default bound', async () => {
      if (!scriptRunsHere()) return;
      // The lock's stateful session and the read on it: on premise.
      if (configuredSystem() !== 'onprem') {
        skipRunningTest('the compact chain is covered on premise only');
        return;
      }
      const started = await liveCall('HandlerScript', {
        action: 'run',
        runs: [{ script: chainScript() }],
        wait: false,
      });
      const handle = startedHandle('HandlerScript run', started);
      await runs().ended(handle);
      const got = await liveCall('HandlerScript', { action: 'get', handle });
      const run = runRead('HandlerScript get', got, handle);
      // The lock, the read, the write and the unlock.
      const result = finishedResult(run, 4);
      assertEquals(
        {
          locked: member(result, 'locked'),
          written: member(result, 'written'),
          unlocked: member(result, 'unlocked'),
        },
        { locked: true, written: true, unlocked: true },
      );
      // The read answered this class's source, as it stood before the write.
      const source = String(member(result, 'source')).toUpperCase();
      assert.ok(source.includes(`CLASS ${CLASS} DEFINITION`), source);
      assert.ok(!source.includes(CHAIN_MARKER.toUpperCase()), source);

      // The write is the class's inactive source.
      const after = succeeded(
        'GetClass inactive',
        await livePrepare('GetClass', {
          class_name: CLASS,
          version: 'inactive',
        }),
      );
      assert.ok(
        after.text.includes(`DATA ${CHAIN_MARKER} TYPE i.`),
        after.text,
      );

      const stopped = await liveCall('HandlerScript', {
        action: 'stop',
        handle,
      });
      discardedBy('HandlerScript stop', stopped, handle);
      notAvailable(
        await livePrepare('HandlerScript', { action: 'get', handle }),
      );
    });

    it("HandlerScript run: a lock the script leaves is released by the run's cleanup; the model then locks and unlocks the class", async () => {
      if (!scriptRunsHere()) return;
      // The cleanup's unlock in the lock's own session: on premise.
      if (configuredSystem() !== 'onprem') {
        skipRunningTest(
          "the cleanup's release of a left lock is covered on premise only",
        );
        return;
      }
      const started = await liveCall('HandlerScript', {
        action: 'run',
        runs: [{ script: leftLockScript() }],
        wait: false,
      });
      const handle = startedHandle('HandlerScript run', started);
      await runs().ended(handle);
      const got = await liveCall('HandlerScript', { action: 'get', handle });
      // The lock alone; no cleanup failure: the release was answered.
      assertEquals(
        finishedResult(runRead('HandlerScript get', got, handle), 1),
        { locked: true },
      );

      // The class is locked by nobody: the model's own lock and unlock.
      const locked = succeeded(
        'HandlerWrite lock',
        await livePrepare('HandlerWrite', {
          action: 'lock',
          object_type: 'CLASS',
          object_name: CLASS,
        }),
      );
      const lockHandle = member(payloadOf(locked), 'lock_handle');
      assert.ok(
        typeof lockHandle === 'string' && lockHandle !== '',
        locked.text,
      );
      succeeded(
        'HandlerWrite unlock',
        await livePrepare('HandlerWrite', {
          action: 'unlock',
          object_type: 'CLASS',
          object_name: CLASS,
          lock_handle: lockHandle,
        }),
      );

      const stopped = await liveCall('HandlerScript', {
        action: 'stop',
        handle,
      });
      discardedBy('HandlerScript stop', stopped, handle);
      notAvailable(
        await livePrepare('HandlerScript', { action: 'get', handle }),
      );
    });
  });
});

liveSuite(['onprem', 'cloud'], 'Compact resources', () => {
  // The store alone: nothing is sent to SAP, nothing created there.
  throughServer({ toolSets: [compactToolSet], toolSetKind: 'compact' });

  it('HandlerResource writes, reads, lists and discards a script, and reads no guide page', async () => {
    const source = 'return 42;';
    const written = await liveCall('HandlerResource', {
      action: 'write',
      kind: 'script',
      text: source,
    });
    const writtenPayload = payloadOf(
      succeeded('HandlerResource write', written),
    );
    const uri = member(writtenPayload, 'uri');
    assert.equal(typeof uri, 'string');
    assert.equal(member(writtenPayload, 'kind'), 'script');
    const read = await liveCall('HandlerResource', { action: 'read', uri });
    assert.equal(
      member(payloadOf(succeeded('HandlerResource read', read)), 'text'),
      source,
    );
    const list = await liveCall('HandlerResource', { action: 'list' });
    const listed = member(
      payloadOf(succeeded('HandlerResource list', list)),
      'resources',
    );
    assert.ok(
      Array.isArray(listed) &&
        listed.some((resource) => member(resource, 'uri') === uri),
    );
    // A guide page is HandlerHelp read_guide's alone (2026-12-27).
    const guide = await livePrepare('HandlerResource', {
      action: 'read',
      uri: 'mcp-abap://guide/index',
    });
    assert.equal(guide.isError, true, guide.text);
    const discarded = await liveCall('HandlerResource', {
      action: 'discard',
      uri,
    });
    assertEquals(payloadOf(succeeded('HandlerResource discard', discarded)), {
      discarded: uri,
    });
  });
});

liveSuite(['onprem'], 'Script runs, two scripts of a call at once', () => {
  // The owner's bound of one call's scripts: two. Nothing is created.
  servedWithScriptRuns(async () => {}, { scriptRunsParallel: 2 });

  it('RunScripts at scriptRunsParallel 2: three scripts all answered, the third started once one of the first two ended', async () => {
    if (!scriptRunsHere()) return;
    const named = outlineCase();
    if ('skipped' in named) {
      skipRunningTest(named.skipped);
      return;
    }
    const { packageName, classNames } = named;
    const answer = await liveCall('RunScripts', {
      runs: readItems(threeReads(packageName, classNames)),
    });
    const items = itemsOf('RunScripts', answer, 3);
    threeReadsAnswered(items, packageName, classNames);
    // Two places: the third item waited in the call's queue until one of
    // the first two ended, and started from its place.
    const [firstItem, secondItem, thirdItem] = items;
    const freed = Math.min(
      timeOf(firstItem, 'ended_at'),
      timeOf(secondItem, 'ended_at'),
    );
    assert.ok(
      timeOf(thirdItem, 'started_at') >= freed,
      `the third run started before a place was free: ${answer.text}`,
    );
  });
});
