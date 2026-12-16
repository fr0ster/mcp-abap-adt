/**
 * What a script may call, live, on premise (design "What a script may call",
 * plan Task 5): a script runs scripts, and a script debugs — its run's own
 * debug session, cleaned up at the run's end. Every step is a call of a tool
 * of a real server: the model's (`RunScript`, `Debug*`, `AmdpDebug*`, the
 * compact `HandlerDebug*`) sent by the test as an MCP client, a script's
 * through `mcp.call` in the real runner. Nothing is built by hand: no debug
 * session, no port, no request of the test's own.
 *
 * **Nothing else may debug for the same SAP user while this runs**: one
 * debugging slot per SAP user (breakpoints and the stopListener are the
 * user's), so an IDE or another run of the suites would be caught, or would
 * end what a case holds. The cases run one after another.
 *
 * **A script runs scripts.** One script starts two sub-scripts with
 * `RunScript` on two session keys at once (`Promise.all`); each reads another
 * shared class (`script_runs` / `outline_method_counts`) and the parent
 * returns both documents. A sub-script that starts a script itself is
 * refused `script_nesting_depth` at the default depth 1; the parent's
 * `RunScripts` is refused as excluded, its `RunScript` with `wait: false` in
 * the words of a sub-run that never outlives its parent.
 *
 * **A script debugs.** The probe is the test's own class, run as a console
 * application, created in `$TMP` (`ownPackage`), its name read free first,
 * recorded for cleanup before its create, deleted after and read absent.
 *
 * - *The trace.* A script listens with a breakpoint on key 1
 *   (`DebugStartListener`, no `run`), starts the probe on key 2
 *   (`RuntimeRunClass`, not awaited first), waits for the stop on key 1
 *   (`DebugWait`, a stated number of SAP's holds), steps once, reads the
 *   stack and the counter into a trace, frees the debugger, awaits the run,
 *   writes the trace (`WriteResource`) and returns its URI. The listener and
 *   the breakpoint are left to the run's cleanup.
 * - *Cancelled at a stop.* A script listens and holds a caught debuggee —
 *   the probe, run by another server instance of the same SAP user — when
 *   the client cancels its waiting `RunScript` (`notifications/cancelled`):
 *   the run ends `stopped`, and the other instance's run answers the probe's
 *   output — the debuggee was released and ran to its end.
 * - *The compact chain.* A script sets a breakpoint and ends its debug
 *   state (`HandlerDebugBreakpoints` `setBreakpoints`, `HandlerDebugSession`
 *   `end`): SAP keeps the breakpoint after an end, and the run's cleanup
 *   removes it.
 * - *AMDP.* A script starts an AMDP session with the shared class's run
 *   (`shared_dependencies.amdp_class`, default `ZMCP_SHR_DBG_AMDP`), reaches
 *   its break and is stopped there (`StopScript`): the run ends `stopped`
 *   with no cleanup failure, and the model's own AMDP session then starts
 *   without `stop_existing` and reaches the same break. Skipped, naming the
 *   reason, where the shared class is not on the system.
 * - *The model's compact debugger.* A listen SAP refuses (`409`: another
 *   instance of the same SAP user listens) with nothing armed owes no
 *   stopListener: after the model's stop the other instance still listens.
 *   The same SAP user under another IDE id is SAP's conflict, so no second
 *   SAP user is needed.
 *
 * **How "nothing is left" is read** (`listenAcrossTheProbe`). SAP has no
 * read of a user's breakpoints, and every arming replaces the set, so the
 * check arms nothing: the model's compact `checkListener` (a listener of
 * another IDE id of the user answers `409`), then one `listen` held while
 * the other instance runs the probe twice — a breakpoint left would catch
 * it. The second run starts once the first answered, so it runs inside the
 * hold; a hold that ends before that second run did fails the check as
 * inconclusive. The first debugger case proves the check: a breakpoint the
 * model's own compact `end` leaves is caught by it, and after the
 * `stopListener` it reads clean.
 *
 * **Where the calls go.** As in `scriptRuns.live.test.ts`: an in-process
 * server of the full and the compact sets on a guarded connection, given an
 * owner of script runs (the in-memory store and the runner of
 * `@mcp-abap-adt/script-runs`), reached over an in-memory MCP transport
 * (`McpSession`: no SDK client, no request timer). A second server of the
 * same kind, without script runs, on a connection of its own, is the other
 * instance: it runs the probe a case catches, and holds the listener the
 * model's listen is refused by.
 *
 * **What is waited on, never timed.** A run's end on the store (`finish`).
 * A script's progress on the host's resource store: the script writes a
 * resource under an agreed description (`WriteResource`), and the store
 * tells the test the write arrived — and, for a hold, keeps it unanswered
 * until the test lets it go, so the script stands where it wrote. A wait for
 * a stop or a break is SAP's own hold (`hold_seconds`).
 *
 * **What is covered.** `RunScript`, `GetScriptRun`, `StopScript` and
 * `ReadResource` are called with `liveCall` in the cases' bodies; every
 * other call prepares or checks a case (`livePrepare`).
 */

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, it } from 'node:test';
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
import { scriptNestingDepthWords } from '../../../lib/auth/serverRefusal';
import { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import { defaultSystemContextResolver } from '../../../lib/requestSystemResolution';
import type {
  IResourceStore,
  ResourceInput,
} from '../../../lib/resources/index';
import { WAIT_FALSE_IN_SCRIPT_WORDS } from '../../../lib/scriptRuns/answers';
import type {
  IScriptRuns,
  ScriptRunAnswer,
} from '../../../lib/scriptRuns/contract';
import { scriptExcludedWords } from '../../../lib/scriptRuns/exclusions';
import { sapUserOf } from '../../../lib/scriptRuns/identity';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import type { SessionKey } from '../../../lib/state/sessionKeys';
import { fullToolSet } from '../../../lib/toolSet';
import type { SystemKind } from '../../helpers/servedTools';
import { breakpointLineOf } from '../helpers/amdpFixture';
import { getTestDestination } from '../helpers/authHelpers';
import {
  configuredSystemKind,
  getSharedDependenciesConfig,
  getTestCase,
} from '../helpers/configHelpers';
import {
  deleteRecorded,
  expectAbsent,
  expectNameFree,
  isNotFound,
  type LiveAnswer,
  type LiveRunner,
  liveAnswerOf,
  liveCall,
  livePrepare,
  liveSuite,
  markCredentialRefused,
  recordCreated,
  type ToolArgs,
  useLiveRunner,
} from '../helpers/live';
import { assertEquals } from '../helpers/liveAssert';
import { endTestConnection, trackConnection } from '../helpers/openConnections';
import { primeSystemContext } from '../helpers/primeSystemContext';
import {
  type GuardedConnection,
  guardedTestConnection,
  refusalAnswered,
  refuseAfterMarker,
} from '../helpers/refusalGuard';
import { skipRunningTest } from '../helpers/runningTest';
import { type CancellableCall, McpSession } from '../helpers/testers/hardMode';
import { member, onRequest, ownPackage, succeeded } from './ownObjects';

// ---------------------------------------------------------------------------
// What the host's stores tell the test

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
 * terminal record awaitable — a run's end is waited for on the store, never
 * polled — and the handles it reserved, so a run started by a waiting call
 * (which answers its handle only at its end) can be named before it ends.
 */
class ObservedScriptRuns implements IScriptRuns {
  private readonly kept = new InMemoryScriptRuns();
  private readonly ends = new Map<string, Deferred>();
  private readonly handles: string[] = [];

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

  /** The handle of the run reserved last. */
  last(): string {
    const handle = this.handles.at(-1);
    if (handle === undefined) throw new Error('no run was reserved');
    return handle;
  }

  async reserve(key: SessionKey, startedAt: string) {
    const reserved = await this.kept.reserve(key, startedAt);
    if ('handle' in reserved) this.handles.push(reserved.handle);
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

/** A place a script reaches by writing a resource under an agreed description. */
interface Mark {
  /** Settles once the script's write arrived. */
  readonly reached: Promise<void>;
  /** Lets the write be answered: the script goes on. */
  letGo(): void;
}

/**
 * The servers' in-memory resource store, telling the test where a script
 * stands: a `WriteResource` whose description is a mark's name settles the
 * mark, and is answered only once the mark is let go — until then the
 * script stands at that call. Any other write, and every other operation,
 * is the store's own.
 */
class MarkedResources implements IResourceStore {
  private readonly kept = new MemoryResourceStore();
  private readonly marks = new Map<
    string,
    { readonly reached: Deferred; readonly passing: Deferred }
  >();

  /** A mark the script is held at until it is let go. */
  hold(name: string): Mark {
    const entry = { reached: deferred(), passing: deferred() };
    this.marks.set(name, entry);
    return {
      reached: entry.reached.promise,
      letGo: () => entry.passing.resolve(),
    };
  }

  /** A mark the script passes at once. */
  signal(name: string): Mark {
    const mark = this.hold(name);
    mark.letGo();
    return mark;
  }

  /** Every held write answered: no script stands at a mark any more. */
  letAllGo(): void {
    for (const entry of this.marks.values()) entry.passing.resolve();
  }

  async write(key: SessionKey, input: ResourceInput) {
    const mark =
      input.description === undefined
        ? undefined
        : this.marks.get(input.description);
    if (mark !== undefined) {
      mark.reached.resolve();
      await mark.passing.promise;
    }
    return this.kept.write(key, input);
  }

  read(key: SessionKey | undefined, uri: string) {
    return this.kept.read(key, uri);
  }

  list(key: SessionKey | undefined) {
    return this.kept.list(key);
  }

  discard(key: SessionKey | undefined, uri: string) {
    return this.kept.discard(key, uri);
  }

  endSession(key: SessionKey) {
    return this.kept.endSession(key);
  }
}

// ---------------------------------------------------------------------------
// The in-process servers

class LiveServer extends BaseMcpServer {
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

/** A server instance as the test reaches it. */
interface Served {
  readonly runner: LiveRunner;
  /** The MCP client of the instance: a call the client cancels goes here. */
  readonly session: McpSession;
}

/**
 * An in-process server of the full and the compact sets on a guarded
 * connection of its own to the configured destination (opened as
 * `liveSuite`'s runner opens one); with `scriptRuns`, given an owner of
 * script runs over those stores, the runs' owner's user the SAP user of the
 * connection. Its fresh connections are the test's guarded siblings.
 */
async function openServer(
  system: SystemKind,
  name: string,
  scriptRuns?: {
    readonly runs: ObservedScriptRuns;
    readonly marks: MarkedResources;
  },
): Promise<Served> {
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

  const own: GuardedConnection[] = [];
  registerFreshConnectionFactory(connection, async () => {
    const fresh = open();
    own.push(fresh);
    return fresh;
  });

  let owner: ScriptRunOwner | undefined;
  let user: string | undefined;
  if (scriptRuns !== undefined) {
    user = await sapUserOf(connection);
    if (user === undefined) {
      throw new Error('SAP names no user for the configured destination');
    }
    owner = new ScriptRunOwner({
      store: scriptRuns.runs,
      resources: scriptRuns.marks,
      runner: scriptRunner(launchConfiguration()),
    });
  }
  const server = new LiveServer({
    name,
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
  const session = new McpSession(clientSide);
  await server.connect(serverSide);
  await session.initialize();

  return {
    session,
    runner: {
      system,
      user: destination.settings.username ?? '',
      connection: () => connection,
      call: async (tool, args) =>
        liveAnswerOf(await session.callTool(tool, args)),
      close: async () => {
        await session.close();
        await server.terminalClose();
        // The host's shutdown: no child outlives the suite.
        owner?.killAll();
        // A fresh connection the server did not log off (none, when every
        // run and every debug state ended its cleanup) is logged off here.
        for (const fresh of own) {
          if (fresh.isConnected()) await endTestConnection(fresh);
        }
      },
    },
  };
}

/** The servers of the suite while it runs, and what its cases left open. */
interface Stage {
  readonly main: Served;
  readonly other: Served;
  readonly runs: ObservedScriptRuns;
  readonly marks: MarkedResources;
}

let stage: Stage | undefined;

function staged(): Stage {
  if (stage === undefined) throw new Error('no server: inside the suite only');
  return stage;
}

/**
 * The debug states a case opened and has not ended yet: ended by the
 * suite's cleanup when a case failed before its own end.
 */
const left: {
  /** The model's debug state on the suite's server. */
  model?: string | undefined;
  /** The model's AMDP session on the suite's server. */
  amdp?: string | undefined;
  /** The other instance's debug session. */
  other?: string | undefined;
} = {};

/** The configured system, inside a `liveSuite` that runs on it. */
function configuredSystem(): SystemKind {
  const kind = configuredSystemKind();
  if (kind !== 'onprem' && kind !== 'cloud') {
    throw new Error(`no system this suite runs on is configured: ${kind}`);
  }
  return kind;
}

/** Closes a server and logs its connection off. */
async function closeServer(served: Served): Promise<void> {
  try {
    await served.runner.close();
  } finally {
    await endTestConnection(served.runner.connection());
  }
}

/**
 * The cases of the enclosing describe go to the suite's server, the other
 * instance beside it, from before them until after them, when `cleanup`
 * runs first, then both are closed and their connections logged off. On a
 * Node that cannot launch the runner no server is started; each case skips.
 */
function servedForScriptCalls(cleanup: () => Promise<void>): void {
  before(async () => {
    if (!scriptRunsSupported()) return;
    const system = configuredSystem();
    const runs = new ObservedScriptRuns();
    const marks = new MarkedResources();
    const main = await openServer(system, 'live-script-calls', { runs, marks });
    let other: Served;
    try {
      other = await openServer(system, 'live-script-calls-other');
    } catch (error) {
      await closeServer(main);
      throw error;
    }
    stage = { main, other, runs, marks };
    useLiveRunner(main.runner);
  });
  after(async () => {
    const ending = stage;
    if (ending === undefined) return;
    try {
      // A script still standing at a mark goes on to its end.
      ending.marks.letAllGo();
      await cleanup();
    } finally {
      stage = undefined;
      useLiveRunner(undefined);
      try {
        await closeServer(ending.other);
      } finally {
        await closeServer(ending.main);
      }
    }
  });
}

/** Whether the case can run here; else it skips with the reason. */
function scriptRunsHere(): boolean {
  if (scriptRunsSupported()) return true;
  skipRunningTest(SCRIPT_RUNS_UNSUPPORTED);
  return false;
}

/**
 * A call of the other instance: the marker checked and a credential refusal
 * latched, as for a call of the suite's own server; nothing recorded.
 */
async function otherCall(tool: string, args: ToolArgs): Promise<LiveAnswer> {
  refuseAfterMarker(tool);
  const answer = await staged().other.runner.call(tool, args);
  if (refusalAnswered(answer.isError, answer.text)) markCredentialRefused();
  return answer;
}

/** A call sent and not awaited yet: its answer, and its settling whatever it is. */
interface InFlight {
  readonly answered: Promise<LiveAnswer>;
  settled(): Promise<void>;
}

/** `call` in flight: a failure of it is the awaiting step's, never unhandled. */
function inFlight(call: Promise<LiveAnswer>): InFlight {
  call.catch(() => undefined);
  return {
    answered: call,
    settled: async () => {
      await Promise.allSettled([call]);
    },
  };
}

// ---------------------------------------------------------------------------
// The runs and their answers

/** A text read as JSON. */
function parsed(text: string): unknown {
  return JSON.parse(text);
}

/** The JSON of an answer. */
function payloadOf(answer: LiveAnswer): unknown {
  return parsed(answer.text);
}

/** The handle a start answered, its run `running`. */
function startedHandle(tool: string, answer: LiveAnswer): string {
  const started = payloadOf(succeeded(tool, answer));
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

/** The handle of the ended run a waiting start answered. */
function endedHandle(tool: string, run: unknown): string {
  const handle = member(run, 'handle');
  if (typeof handle !== 'string' || handle === '') {
    throw new Error(`${tool} answered no handle: ${JSON.stringify(run)}`);
  }
  return handle;
}

/** A stop of the ended run: answered with its state and `already_ended`, kept. */
function endedKeptBy(tool: string, answer: LiveAnswer, handle: string): void {
  const stopped = payloadOf(succeeded(tool, answer));
  assert.equal(member(stopped, 'handle'), handle);
  assert.equal(member(stopped, 'already_ended'), true);
  assert.ok(
    ['finished', 'failed', 'stopped'].includes(
      String(member(stopped, 'state')),
    ),
    answer.text,
  );
}

/**
 * The run ended `finished`, no error, no cleanup or store failure; its
 * result. The number of its calls is the case's to state where it is fixed.
 */
function finishedResult(run: unknown): unknown {
  assertEquals(
    {
      state: member(run, 'state'),
      error: member(run, 'error'),
      cleanup_failures: member(run, 'cleanup_failures'),
      store_failure: member(run, 'store_failure'),
    },
    {
      state: 'finished',
      error: undefined,
      cleanup_failures: undefined,
      store_failure: undefined,
    },
    JSON.stringify(run),
  );
  return member(run, 'result');
}

/** The run ended `stopped` by a stop, its cleanup complete. */
function stoppedByAStop(run: unknown): void {
  assertEquals(
    {
      state: member(run, 'state'),
      stopped_by: member(run, 'stopped_by'),
      cleanup_failures: member(run, 'cleanup_failures'),
      store_failure: member(run, 'store_failure'),
    },
    {
      state: 'stopped',
      stopped_by: 'stop',
      cleanup_failures: undefined,
      store_failure: undefined,
    },
    JSON.stringify(run),
  );
}

/**
 * Waits until the script stands at `mark`; when its run ends first — the
 * script threw, or never got there — the case fails with the run's own
 * document (`ended` settles at the run's end, `document` reads it).
 */
async function standsAt(
  mark: Mark,
  what: string,
  ended: Promise<unknown>,
  document: () => Promise<string>,
): Promise<void> {
  const sooner = await Promise.race([
    mark.reached.then(() => 'reached' as const),
    ended.then(() => 'ended' as const),
  ]);
  if (sooner === 'ended') {
    throw new Error(`the run ended before ${what}: ${await document()}`);
  }
}

// ---------------------------------------------------------------------------
// The probe

const SUFFIX = randomBytes(2).toString('hex').toUpperCase();
const PROBE = `ZCL_MCP_SCD_${SUFFIX}`;

/** What the probe writes once it ran to its end. */
const PROBE_OUTPUT = 'counter 3';

/** The probe; `"BP:<name>` names a line a case stops at. */
function probeSource(name: string): string {
  const n = name.toLowerCase();
  return [
    `CLASS ${n} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    INTERFACES if_oo_adt_classrun.',
    'ENDCLASS.',
    '',
    `CLASS ${n} IMPLEMENTATION.`,
    '  METHOD if_oo_adt_classrun~main.',
    '    DATA lv_counter TYPE i.',
    '    lv_counter = 1. "BP:mark',
    '    lv_counter = lv_counter + 1.',
    '    lv_counter = lv_counter + 1.',
    '    out->write( |counter { lv_counter }| ).',
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');
}

/** The line the `"BP:mark` marker is on, from 1. */
const MARK_LINE =
  probeSource(PROBE)
    .split('\n')
    .findIndex((text) => text.includes('"BP:mark')) + 1;

/** The line breakpoint every case sets: the probe's marked line. */
const BREAKPOINT = {
  object_type: 'CLAS',
  object_name: PROBE,
  line: MARK_LINE,
};

/** A name of a mark of this run of the suite: printable, on one line. */
const markName = (what: string): string => `script calls ${SUFFIX} ${what}`;

/** The probe's run as it answered: it ran to its end. */
function ranToItsEnd(step: string, answer: LiveAnswer): void {
  const output = member(payloadOf(succeeded(step, answer)), 'output');
  assert.ok(
    typeof output === 'string' && output.includes(PROBE_OUTPUT),
    `${step}: the probe did not run to its end: ${answer.text}`,
  );
}

/** How many of SAP's 30-second holds a script waits for its stop or break. */
const WAITS = 4;

/** The scripts' own reading of an answer, and of a session key. */
const SCRIPT_HEAD = `
const doc = (answer) => {
  if (answer.isError) throw new Error(answer.content.map((c) => c.text).join('\\n'));
  return JSON.parse(answer.content[0].text);
};
const on = (session) => ({ session });
`;

/**
 * The trace script (SCRIPT_RUNS.md, "A trace of a program under debug", on
 * a console class): key 1 listens with one breakpoint; key 2 runs the probe,
 * started now and awaited at the end; key 1 waits for the stop, steps over,
 * reads the stack and the counter, frees the debugger; the run awaited, the
 * trace written, its URI returned. It names the probe nowhere itself: what
 * the trace says of the probe is SAP's.
 */
const TRACE_SCRIPT = `${SCRIPT_HEAD}
const { state_handle } = doc(await mcp.call('DebugStartListener', {
  breakpoints: [args.breakpoint],
}, on(1)));
const run = mcp.call('RuntimeRunClass', { class_name: args.breakpoint.object_name }, on(2));
let caught;
for (let i = 0; i < args.waits; i += 1) {
  caught = doc(await mcp.call('DebugWait', { state_handle, hold_seconds: 30 }, on(1)));
  if (caught.state !== 'listening') break;
}
if (caught.state !== 'stopped') throw new Error('the probe was not caught: ' + JSON.stringify(caught));
const trace = { caught };
trace.stepped = doc(await mcp.call('DebugStep', { state_handle, action: 'over' }, on(1)));
trace.stack = doc(await mcp.call('DebugGetStack', { state_handle }, on(1)));
trace.variables = doc(await mcp.call('DebugGetVariables', { state_handle, names: ['LV_COUNTER'] }, on(1)));
doc(await mcp.call('DebugStep', { state_handle, action: 'release_debugger' }, on(1)));
const ran = doc(await run);
trace.output = ran.output;
const written = doc(await mcp.call('WriteResource', {
  text: JSON.stringify(trace, null, 2),
  description: args.description,
}));
return written.uri;
`;

/**
 * The holding script: key 1 listens with one breakpoint and tells it does
 * (`args.listening`); it waits for a stop, and stands at `args.held` with
 * the debuggee caught and held. It runs no program: the other instance does.
 */
const HOLD_AT_A_STOP_SCRIPT = `${SCRIPT_HEAD}
const { state_handle } = doc(await mcp.call('DebugStartListener', {
  breakpoints: [args.breakpoint],
}, on(1)));
doc(await mcp.call('WriteResource', { text: 'listening', description: args.listening }));
let caught;
for (let i = 0; i < args.waits; i += 1) {
  caught = doc(await mcp.call('DebugWait', { state_handle, hold_seconds: 30 }, on(1)));
  if (caught.state !== 'listening') break;
}
if (caught.state !== 'stopped') throw new Error('the probe was not caught: ' + JSON.stringify(caught));
doc(await mcp.call('WriteResource', { text: JSON.stringify(caught), description: args.held }));
return 'let go';
`;

/**
 * The compact script: one breakpoint set, the debug state ended — SAP
 * keeps the breakpoint after an end. The rows SAP answered are returned.
 */
const COMPACT_SET_AND_END_SCRIPT = `${SCRIPT_HEAD}
const set = doc(await mcp.call('HandlerDebugBreakpoints', {
  kind: 'abap',
  operation: 'setBreakpoints',
  breakpoints: [args.breakpoint],
}, on(1)));
const ended = doc(await mcp.call('HandlerDebugSession', {
  kind: 'abap',
  operation: 'end',
  state_handle: set.state_handle,
}, on(1)));
return { rows: set.value, ended: ended.ended };
`;

/**
 * The AMDP holding script: an AMDP session started with one breakpoint and
 * the class's run; it waits for the break and stands at `args.held` with
 * the debuggee suspended there.
 */
const HOLD_AT_A_BREAK_SCRIPT = `${SCRIPT_HEAD}
const { state_handle } = doc(await mcp.call('AmdpDebugStart', {
  stop_existing: false,
  breakpoints: [{ class_name: args.className, line: args.line }],
  run: { kind: 'class', name: args.className },
}, on(1)));
let hit;
for (let i = 0; i < args.waits && hit === undefined; i += 1) {
  const waited = doc(await mcp.call('AmdpDebugWait', { state_handle, hold_seconds: 30 }, on(1)));
  if (waited.state === 'ended' || waited.state === 'idle') {
    throw new Error('the AMDP session is ' + waited.state + ': ' + JSON.stringify(waited));
  }
  hit = (waited.events ?? []).find((event) => event.kind === 'ON_BREAK');
}
if (hit === undefined) throw new Error('the AMDP run reached no break');
doc(await mcp.call('WriteResource', { text: JSON.stringify(hit), description: args.held }));
return 'let go';
`;

// ---------------------------------------------------------------------------
// A script runs scripts

/** The two shared classes the sub-scripts read, or why not. */
function sharedClasses():
  | { classNames: [string, string] }
  | { skipped: string } {
  const key = 'script_runs.test_cases[name=outline_method_counts].params';
  const classNames = member(
    getTestCase('script_runs', 'outline_method_counts')?.params,
    'class_names',
  );
  if (!Array.isArray(classNames) || classNames.length !== 2) {
    return { skipped: `${key}.class_names does not name two classes` };
  }
  const [first, second] = classNames.map((name) =>
    typeof name === 'string' ? name.toUpperCase() : '',
  );
  if (
    first === undefined ||
    second === undefined ||
    first === '' ||
    second === ''
  ) {
    return { skipped: `${key}.class_names does not name two classes` };
  }
  return { classNames: [first, second] };
}

/** The sub-script: the one class its args name read, the read returned under its name. */
const READ_CLASS_SCRIPT = `
const read = await mcp.call('GetClass', { class_name: args.name });
if (read.isError) throw new Error('GetClass ' + args.name + ': ' + read.content[0].text);
return { name: args.name, text: read.content[0].text };
`;

/** The sub-script that starts a script itself: what its own `RunScript` answered. */
const NESTING_SCRIPT = `
const deeper = await mcp.call('RunScript', { script: 'return 1;' });
return { isError: deeper.isError === true, text: deeper.content[0].text };
`;

/**
 * The parent script: two sub-scripts started together with `RunScript` on
 * session keys 1 and 2 and awaited with `Promise.all`; then, one at a time,
 * a sub-script that starts a script itself, `RunScripts`, and `RunScript`
 * with `wait: false`. Each call's answer is returned as it came.
 */
const PARENT_SCRIPT = `
const answerOf = (answer) => ({ isError: answer.isError === true, text: answer.content[0].text });
const subs = await Promise.all(args.names.map((name, index) =>
  mcp.call('RunScript', { script: args.reader, args: { name } }, { session: index + 1 }),
));
const nesting = await mcp.call('RunScript', { script: args.nesting }, { session: 1 });
const several = await mcp.call('RunScripts', { runs: [{ script: 'return 1;' }] });
const detached = await mcp.call('RunScript', { script: 'return 1;', wait: false });
return {
  subs: subs.map(answerOf),
  nesting: answerOf(nesting),
  several: answerOf(several),
  detached: answerOf(detached),
};
`;

/** A call's answer as the parent script returned it. */
function scriptAnswer(value: unknown): { isError: boolean; text: string } {
  const text = member(value, 'text');
  if (typeof text !== 'string') {
    throw new Error(`the script returned no answer: ${JSON.stringify(value)}`);
  }
  return { isError: member(value, 'isError') === true, text };
}

/** A sub-run's document, as its parent's `RunScript` answered it: no handle. */
function subRun(value: unknown): unknown {
  const answer = scriptAnswer(value);
  assert.equal(answer.isError, false, answer.text);
  const run = parsed(answer.text);
  assert.equal(member(run, 'handle'), undefined, answer.text);
  return run;
}

/** A time a run document states (`started_at`, `ended_at`), in milliseconds. */
function timeOf(run: unknown, field: 'started_at' | 'ended_at'): number {
  const stated = member(run, field);
  const time = typeof stated === 'string' ? Date.parse(stated) : Number.NaN;
  if (Number.isNaN(time)) {
    throw new Error(`the run states no ${field}: ${JSON.stringify(run)}`);
  }
  return time;
}

/** What a class's source states first: its definition. */
const definitionOf = (className: string): string =>
  `CLASS ${className.toUpperCase()} DEFINITION`;

/** The sub-run read `own`'s source: one call, its result `own`'s and not `other`'s. */
function readOnly(run: unknown, own: string, other: string): void {
  const result = finishedResult(run);
  assert.equal(member(run, 'calls'), 1, JSON.stringify(run));
  assert.equal(member(result, 'name'), own, JSON.stringify(run));
  const source = String(member(result, 'text')).toUpperCase();
  assert.ok(
    source.includes(definitionOf(own)),
    `the read of ${own}: ${source}`,
  );
  assert.ok(
    !source.includes(definitionOf(other)),
    `the read of ${own} is ${other}'s: ${source}`,
  );
}

// ---------------------------------------------------------------------------
// The model's compact debugger, and what is left on the system

/** How long SAP holds the check's listen, in seconds: the probe runs twice inside it. */
const LISTEN_HOLD_SECONDS = 10;

/** The state handle a debugger answer names. */
function stateHandleOf(step: string, answer: LiveAnswer): string {
  const handle = member(payloadOf(answer), 'state_handle');
  if (typeof handle !== 'string' || handle === '') {
    throw new Error(`${step} answered no state handle: ${answer.text}`);
  }
  return handle;
}

/** One request of the model's compact debug session on its state. */
function compactSession(
  state_handle: string,
  operation: string,
  more: ToolArgs = {},
): Promise<LiveAnswer> {
  return livePrepare('HandlerDebugSession', {
    kind: 'abap',
    operation,
    state_handle,
    ...more,
  });
}

/** What the check's listen heard of the probe's runs. */
type Heard =
  | { caught: false }
  /** `debuggee`: SAP's own naming of what it caught, as the listen answered it. */
  | { caught: true; debuggee: string };

/**
 * What a listener of the test user catches of the probe with nothing armed
 * by the check itself (the header: how "nothing is left" is read): the
 * model's compact `checkListener` — refused `409` while another debugger of
 * the user listens —, then a `listen` held while the other instance runs the
 * probe twice. A run caught is attached and detached, so it ends, and the
 * listener stopped, which deletes the breakpoints that caught it; the debug
 * state is ended on every path.
 */
async function listenAcrossTheProbe(): Promise<Heard> {
  const checked = succeeded(
    'HandlerDebugSession checkListener',
    await livePrepare('HandlerDebugSession', {
      kind: 'abap',
      operation: 'checkListener',
    }),
  );
  const handle = stateHandleOf('HandlerDebugSession checkListener', checked);
  left.model = handle;
  const runs: InFlight[] = [];
  let caught = false;
  try {
    // The listener's connection opened by a listen of its own, so the
    // listen the probe runs under is one request on an open connection.
    let heard = payloadOf(
      succeeded(
        'HandlerDebugSession listen (the connection opened)',
        await compactSession(handle, 'listen', { hold_seconds: 1 }),
      ),
    );
    if (member(heard, 'caught') === false) {
      const listening = inFlight(
        compactSession(handle, 'listen', {
          hold_seconds: LISTEN_HOLD_SECONDS,
        }),
      );
      const first = inFlight(
        otherCall('RuntimeRunClass', { class_name: PROBE }),
      );
      runs.push(first);
      const sooner = await Promise.race([
        listening.answered.then(() => 'heard' as const),
        first.answered.then(() => 'ran' as const),
      ]);
      let second: InFlight | undefined;
      let secondEnded = false;
      if (sooner === 'ran') {
        ranToItsEnd('the probe, run first', await first.answered);
        second = inFlight(otherCall('RuntimeRunClass', { class_name: PROBE }));
        runs.push(second);
        void second.answered.then(
          () => {
            secondEnded = true;
          },
          () => undefined,
        );
      }
      heard = payloadOf(
        succeeded('HandlerDebugSession listen', await listening.answered),
      );
      if (member(heard, 'caught') === false) {
        // Read at once: whether the second run answered before the hold ended.
        const inside = secondEnded;
        if (second === undefined || !inside) {
          throw new Error(
            `the check is inconclusive: the listen's hold of ${LISTEN_HOLD_SECONDS} s ended before the probe's second run did`,
          );
        }
        ranToItsEnd('the probe, run second', await second.answered);
        return { caught: false };
      }
    }
    caught = true;
    const debuggee = member(heard, 'debuggee_id');
    const server = member(heard, 'server');
    succeeded(
      'HandlerDebugSession attach',
      await compactSession(handle, 'attach', {
        debuggee_id: typeof debuggee === 'string' ? debuggee : '',
        ...(typeof server === 'string' ? { server } : {}),
      }),
    );
    succeeded(
      'HandlerDebugSession detachDebugger',
      await compactSession(handle, 'detachDebugger'),
    );
    for (const run of runs) {
      ranToItsEnd('the probe, let go', await run.answered);
    }
    return { caught: true, debuggee: JSON.stringify(heard) };
  } finally {
    try {
      if (caught) {
        succeeded(
          'HandlerDebugSession stopListener',
          await compactSession(handle, 'stopListener'),
        );
      }
    } finally {
      try {
        succeeded(
          'HandlerDebugSession end',
          await compactSession(handle, 'end'),
        );
        left.model = undefined;
      } finally {
        // A run SAP still holds ends by itself: awaited, never left behind.
        for (const run of runs) await run.settled();
      }
    }
  }
}

/** No listener and no breakpoint of the test user is left on the system. */
async function nothingLeft(): Promise<void> {
  const heard = await listenAcrossTheProbe();
  if (heard.caught) {
    throw new Error(
      `a breakpoint of the test user was left on the system: a run of the probe was caught (the check let it go, and stopped the listener): ${heard.debuggee}`,
    );
  }
}

// ---------------------------------------------------------------------------
// AMDP

/** The shared AMDP class the configuration names, else its default name. */
function amdpClass(): string {
  const named = member(getSharedDependenciesConfig(), 'amdp_class');
  return (
    typeof named === 'string' ? named : 'ZMCP_SHR_DBG_AMDP'
  ).toUpperCase();
}

/** The model's AmdpDebugWait until a break; the end, idle or an error fail. */
async function untilBreak(handle: string): Promise<unknown> {
  for (;;) {
    const answer = succeeded(
      'AmdpDebugWait',
      await livePrepare('AmdpDebugWait', {
        state_handle: handle,
        hold_seconds: 30,
      }),
    );
    const payload = payloadOf(answer);
    const state = member(payload, 'state');
    if (state === 'ended' || state === 'idle') {
      throw new Error(`the AMDP session is ${String(state)}: ${answer.text}`);
    }
    const events = member(payload, 'events');
    const hit = Array.isArray(events)
      ? events.find((event) => member(event, 'kind') === 'ON_BREAK')
      : undefined;
    if (hit !== undefined) return hit;
  }
}

// ---------------------------------------------------------------------------
// The cases

liveSuite(['onprem'], 'What a script may call', () => {
  servedForScriptCalls(async () => {
    // What a failed case left open, each in its own step.
    try {
      if (left.other !== undefined) {
        await otherCall('DebugStop', { state_handle: left.other });
      }
    } finally {
      try {
        if (left.amdp !== undefined) {
          await livePrepare('AmdpDebugStop', { state_handle: left.amdp });
        }
      } finally {
        try {
          if (left.model !== undefined) {
            await livePrepare('DebugStop', { state_handle: left.model });
          }
        } finally {
          await deleteRecorded();
          await expectAbsent({
            tool: 'GetClass',
            args: { class_name: PROBE },
          });
        }
      }
    }
  });

  before(async () => {
    if (!scriptRunsSupported()) return;
    await expectNameFree({ tool: 'GetClass', args: { class_name: PROBE } });
    recordCreated('DeleteClass', { class_name: PROBE, ...onRequest() });
    succeeded(
      'CreateClass',
      await livePrepare('CreateClass', {
        class_name: PROBE,
        package_name: ownPackage(),
        description: 'MCP script calls live case',
        ...onRequest(),
      }),
    );
    succeeded(
      'UpdateClass',
      await livePrepare('UpdateClass', {
        class_name: PROBE,
        source_code: probeSource(PROBE),
        activate: true,
        ...onRequest(),
      }),
    );
  });

  it('RunScript: a script runs two sub-scripts on two session keys at once and returns both; a third level, RunScripts and wait false are refused', async () => {
    if (!scriptRunsHere()) return;
    const named = sharedClasses();
    if ('skipped' in named) {
      skipRunningTest(named.skipped);
      return;
    }
    const [first, second] = named.classNames;
    const answer = await liveCall('RunScript', {
      script: PARENT_SCRIPT,
      args: {
        names: [first, second],
        reader: READ_CLASS_SCRIPT,
        nesting: NESTING_SCRIPT,
      },
    });
    const run = payloadOf(succeeded('RunScript', answer));
    const handle = endedHandle('RunScript', run);
    const result = finishedResult(run);
    // Two sub-runs, the nesting one, RunScripts and the detached start.
    assert.equal(member(run, 'calls'), 5, answer.text);

    // Each sub-run is a run of its own that read its own class.
    const subs = member(result, 'subs');
    if (!Array.isArray(subs) || subs.length !== 2) {
      throw new Error(`the script returned no two sub-runs: ${answer.text}`);
    }
    const [firstRun, secondRun] = subs.map(subRun);
    readOnly(firstRun, first, second);
    readOnly(secondRun, second, first);
    // At once: each started before the other ended.
    assert.ok(
      timeOf(firstRun, 'started_at') <= timeOf(secondRun, 'ended_at') &&
        timeOf(secondRun, 'started_at') <= timeOf(firstRun, 'ended_at'),
      `the sub-runs did not run at once: ${answer.text}`,
    );

    // A third level: the sub-run ran, and its own RunScript was refused at
    // the depth in effect, 1.
    const refused = scriptAnswer(
      finishedResult(subRun(member(result, 'nesting'))),
    );
    assert.equal(refused.isError, true, refused.text);
    assertEquals(parsed(refused.text), {
      error: 'script_nesting_depth',
      message: scriptNestingDepthWords(1),
    });

    // Several runs in one call stay the model's.
    const several = scriptAnswer(member(result, 'several'));
    assert.equal(several.isError, true, several.text);
    assert.equal(several.text, scriptExcludedWords('RunScripts'));

    // A sub-run never outlives its parent.
    const detached = scriptAnswer(member(result, 'detached'));
    assert.equal(detached.isError, true, detached.text);
    assert.ok(
      detached.text.includes(WAIT_FALSE_IN_SCRIPT_WORDS),
      detached.text,
    );

    const stoppedAgain = await liveCall('StopScript', { handle });
    endedKeptBy('StopScript', stoppedAgain, handle);
  });

  it("the model's compact debugger: a breakpoint its end leaves is caught by the next listen of the user, and after the stopListener nothing is", async () => {
    if (!scriptRunsHere()) return;
    const set = succeeded(
      'HandlerDebugBreakpoints setBreakpoints',
      await livePrepare('HandlerDebugBreakpoints', {
        kind: 'abap',
        operation: 'setBreakpoints',
        breakpoints: [BREAKPOINT],
      }),
    );
    const handle = stateHandleOf('HandlerDebugBreakpoints setBreakpoints', set);
    left.model = handle;
    succeeded('HandlerDebugSession end', await compactSession(handle, 'end'));
    left.model = undefined;

    // The end logged off and removed nothing: the breakpoint is the user's,
    // and the check's listen catches the probe at it.
    const heard = await listenAcrossTheProbe();
    if (!heard.caught) {
      throw new Error(
        "the probe ran through the listen: the breakpoint the model's end left was not caught, so the check reads nothing",
      );
    }
    assert.ok(heard.debuggee.toUpperCase().includes(PROBE), heard.debuggee);
    // The check stopped the listener, which deleted the breakpoint.
    await nothingLeft();
  });

  it('RunScript: a script listens on key 1, runs the probe on key 2, steps and reads the stop into a trace resource; its cleanup leaves no listener and no breakpoint', async () => {
    if (!scriptRunsHere()) return;
    const answer = await liveCall('RunScript', {
      script: TRACE_SCRIPT,
      args: {
        breakpoint: BREAKPOINT,
        waits: WAITS,
        description: `Trace of the script calls live case ${SUFFIX}`,
      },
    });
    const run = payloadOf(succeeded('RunScript', answer));
    const handle = endedHandle('RunScript', run);
    const uri = finishedResult(run);
    if (typeof uri !== 'string' || uri === '') {
      throw new Error(`the script returned no trace URI: ${answer.text}`);
    }

    const read = await liveCall('ReadResource', { uri });
    const text = member(payloadOf(succeeded('ReadResource', read)), 'text');
    if (typeof text !== 'string') {
      throw new Error(`the trace has no text: ${read.text}`);
    }
    const trace = parsed(text);
    // The stop: the probe, at the marked line — SAP's own naming of it.
    const caught = member(trace, 'caught');
    assert.equal(member(caught, 'state'), 'stopped', text);
    assert.equal(
      member(member(member(caught, 'at'), 'address'), 'line'),
      MARK_LINE,
      text,
    );
    assert.ok(JSON.stringify(caught).toUpperCase().includes(PROBE), text);
    // The step ran the marked line; the stack read after it names the probe
    // on the next line, and the counter is what that line left.
    const stack = member(trace, 'stack');
    assert.equal(
      member(member(member(stack, 'at'), 'address'), 'line'),
      MARK_LINE + 1,
      text,
    );
    assert.ok(JSON.stringify(stack).toUpperCase().includes(PROBE), text);
    const variables = member(trace, 'variables');
    const rows = Array.isArray(variables)
      ? variables
      : member(variables, 'variables');
    if (!Array.isArray(rows)) throw new Error(`no variables: ${text}`);
    const counter = rows.find(
      (row) => String(member(row, 'name')).toUpperCase() === 'LV_COUNTER',
    );
    assert.equal(String(member(counter, 'value')).trim(), '1', text);
    // Freed, the probe ran to its end on key 2.
    assert.ok(String(member(trace, 'output')).includes(PROBE_OUTPUT), text);

    const stoppedAgain = await liveCall('StopScript', { handle });
    endedKeptBy('StopScript', stoppedAgain, handle);
    succeeded('DiscardResource', await livePrepare('DiscardResource', { uri }));
    await nothingLeft();
  });

  it('RunScript cancelled by its client while the script holds a caught debuggee: the run stops, the debuggee runs to its end, and nothing of the run is left', async () => {
    if (!scriptRunsHere()) return;
    const { main, marks, runs } = staged();
    const listening = marks.signal(markName('listening'));
    const held = marks.hold(markName('held at a stop'));
    // The client's own call, so the client can cancel it: the marker
    // checked as for every call.
    refuseAfterMarker('RunScript');
    const call: CancellableCall = await main.session.callToolCancellable(
      'RunScript',
      {
        script: HOLD_AT_A_STOP_SCRIPT,
        args: {
          breakpoint: BREAKPOINT,
          waits: WAITS,
          listening: markName('listening'),
          held: markName('held at a stop'),
        },
      },
    );
    const answered = async () =>
      (await call.answered)?.content.map((item) => item.text).join('\n') ?? '';
    await standsAt(listening, 'it listened', call.answered, answered);
    // The other instance of the same SAP user runs the probe: the run's
    // listener catches it, and it is held until the run lets it go.
    const ran = inFlight(otherCall('RuntimeRunClass', { class_name: PROBE }));
    await standsAt(held, 'it held the debuggee', call.answered, answered);
    const handle = runs.last();

    await call.cancel();
    // The protocol answers a cancelled request with nothing.
    assert.equal(await call.answered, undefined);
    await runs.ended(handle);
    held.letGo();
    const read = await liveCall('GetScriptRun', { handle });
    stoppedByAStop(payloadOf(succeeded('GetScriptRun', read)));
    // Released by the run's cleanup, the probe ran to its end.
    ranToItsEnd('the probe the run held', await ran.answered);

    const stoppedAgain = await liveCall('StopScript', { handle });
    endedKeptBy('StopScript', stoppedAgain, handle);
    await nothingLeft();
  });

  it("RunScript: a script's compact setBreakpoints and end leave a breakpoint on SAP, and the run's cleanup removes it", async () => {
    if (!scriptRunsHere()) return;
    const answer = await liveCall('RunScript', {
      script: COMPACT_SET_AND_END_SCRIPT,
      args: { breakpoint: BREAKPOINT },
    });
    const run = payloadOf(succeeded('RunScript', answer));
    const handle = endedHandle('RunScript', run);
    const result = finishedResult(run);
    // The set and the end.
    assert.equal(member(run, 'calls'), 2, answer.text);
    // SAP placed the breakpoint: one row with its id; and the state ended.
    const rows = member(result, 'rows');
    if (!Array.isArray(rows) || rows.length !== 1) {
      throw new Error(`SAP answered no one breakpoint row: ${answer.text}`);
    }
    const id = member(rows[0], 'id');
    assert.ok(typeof id === 'string' && id !== '', answer.text);
    assert.equal(member(result, 'ended'), true, answer.text);

    const stoppedAgain = await liveCall('StopScript', { handle });
    endedKeptBy('StopScript', stoppedAgain, handle);
    // The model's own end leaves such a breakpoint (the case above); the
    // run's cleanup removed this one.
    await nothingLeft();
  });

  it("the model's compact debugger: a listen SAP refuses with nothing armed owes no stopListener — after its stop the other instance still listens", async () => {
    if (!scriptRunsHere()) return;
    // The holder: the other instance of the same SAP user, under its own
    // IDE id, listening.
    const holder = succeeded(
      'DebugStartListener (the other instance)',
      await otherCall('DebugStartListener', { breakpoints: [BREAKPOINT] }),
    );
    const holding = stateHandleOf('DebugStartListener', holder);
    left.other = holding;

    const refused = await livePrepare('HandlerDebugSession', {
      kind: 'abap',
      operation: 'listen',
      hold_seconds: 5,
    });
    assert.equal(refused.isError, true, refused.text);
    const [failure, extra] = refused.content;
    const failed = parsed(failure?.text ?? 'null');
    assertEquals(
      { step: member(failed, 'step'), status: member(failed, 'status') },
      { step: 'listen', status: 409 },
      refused.text,
    );
    // What the refused listen left held is stopped as the model stops it.
    const state = member(
      extra === undefined ? undefined : parsed(extra.text),
      'state_handle',
    );
    if (typeof state === 'string' && state !== '') {
      left.model = state;
      succeeded(
        'DebugStop',
        await livePrepare('DebugStop', { state_handle: state }),
      );
      left.model = undefined;
    }

    // A stopListener is the SAP user's: one sent by that stop would have
    // ended this listener.
    const still = succeeded(
      'DebugWait (the other instance)',
      await otherCall('DebugWait', { state_handle: holding, hold_seconds: 3 }),
    );
    assert.equal(member(payloadOf(still), 'state'), 'listening', still.text);

    succeeded(
      'DebugStop (the other instance)',
      await otherCall('DebugStop', { state_handle: holding }),
    );
    left.other = undefined;
    await nothingLeft();
  });

  it("RunScript stopped while the script holds an AMDP debuggee at a break: the run's cleanup ends its AMDP session, and the model's own then starts and breaks", async () => {
    if (!scriptRunsHere()) return;
    const className = amdpClass();
    const classRead = await livePrepare('GetClass', { class_name: className });
    if (isNotFound(classRead)) {
      skipRunningTest(
        `the shared AMDP class ${className} (shared_dependencies.amdp_class) is not on the system; npm run shared:setup creates it`,
      );
      return;
    }
    const source = member(
      payloadOf(succeeded(`GetClass ${className}`, classRead)),
      'source',
    );
    const line = breakpointLineOf(typeof source === 'string' ? source : '');
    if (line === 0) {
      throw new Error(
        `the shared class ${className} carries no breakpoint marker; run npm run shared:setup`,
      );
    }
    const { marks, runs } = staged();
    const held = marks.hold(markName('held at a break'));
    const started = await liveCall('RunScript', {
      script: HOLD_AT_A_BREAK_SCRIPT,
      args: {
        className,
        line,
        waits: WAITS,
        held: markName('held at a break'),
      },
      wait: false,
    });
    const handle = startedHandle('RunScript', started);
    await standsAt(
      held,
      'it reached its break',
      runs.ended(handle),
      async () => (await livePrepare('GetScriptRun', { handle })).text,
    );

    const stopped = await liveCall('StopScript', { handle });
    assertEquals(payloadOf(succeeded('StopScript', stopped)), {
      handle,
      state: 'stopped',
    });
    await runs.ended(handle);
    held.letGo();
    const read = await liveCall('GetScriptRun', { handle });
    stoppedByAStop(payloadOf(succeeded('GetScriptRun', read)));

    // The user's AMDP debugging is free again: a start that ends no session
    // left behind (`stop_existing` false) is accepted and reaches the break.
    const own = succeeded(
      'AmdpDebugStart',
      await livePrepare('AmdpDebugStart', {
        stop_existing: false,
        breakpoints: [{ class_name: className, line }],
        run: { kind: 'class', name: className },
      }),
    );
    const session = stateHandleOf('AmdpDebugStart', own);
    left.amdp = session;
    const hit = await untilBreak(session);
    assert.equal(member(hit, 'line'), line);
    succeeded(
      'AmdpDebugStop',
      await livePrepare('AmdpDebugStop', { state_handle: session }),
    );
    left.amdp = undefined;

    const stoppedAgain = await liveCall('StopScript', { handle });
    endedKeptBy('StopScript', stoppedAgain, handle);
  });
});
