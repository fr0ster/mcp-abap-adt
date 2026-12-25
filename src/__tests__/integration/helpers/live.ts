/**
 * Live coverage cases (spec §8, "Live"; plan C1): a permanent node:test case
 * calls a tool by name on the on-premise system or the BTP trial and asserts
 * the operation itself.
 *
 * - `liveSuite(systems, title, body)` states where its cases run; without a
 *   config, or on a system it does not name, it skips and logs the reason.
 *   Its `beforeEach` sets the current test — the file and `t.fullName` —
 *   and its `afterEach` clears it (D27, spec §3): a file's cases run one at
 *   a time, so one variable holds it.
 * - `livePrepare(tool, args)` makes a case's prerequisite through a tool,
 *   its key not recorded;
 * - `liveCall(tool, args)` calls the tool — soft mode: the registered
 *   entry's `call` on the live connection, or an in-process server for the
 *   server-dispatched tools; hard mode: the MCP tool — and records its key
 *   against the current test's full name in the run's call log. Whether the
 *   key passed is the test's completed result, read by the run's reporter;
 *   nothing here decides it.
 * - `expectAbsent` / `expectCleared` assert a delete by its contract;
 *   `expectNameFree` reads a name before its create; `recordCreated` and
 *   `deleteRecorded` delete only what the test created, children first.
 * - Transport requests: the numbers a test created (`recordCreatedRequest`),
 *   a refused create reconciled around the call (`prepareRequestCreate` /
 *   `reconcileRequestCreate`, the task pair likewise), the entries it made
 *   (`recordTransportEntry`), and their cleanup (`deleteRecordedRequests`).
 *
 * **The refusal stop.** Every helper here refuses before it sends once the
 * run's credential-refusal marker exists, and an answer that is a
 * credential refusal writes it. Below them the connection itself is guarded
 * (`refusalGuard.ts`): the live connection, the in-process server's (handed
 * in as that connection) and every sibling either opens; a launched server
 * in hard mode answers to the parent (`launchedServers.ts`).
 *
 * The run's files (the marker, the call log, the leftovers named) live in
 * the run's directory (`coverageReport/reportFormat.ts`) — never in the
 * repository.
 */

import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  after,
  afterEach,
  before,
  beforeEach,
  describe,
  type TestContext,
} from 'node:test';
import { transportDocuments } from '@mcp-abap-adt/adt-clients';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import type { McpResult } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import type { ToolArgs } from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { isStrictJsonObject } from '../../../lib/json';
import { HeldLocks } from '../../../lib/state/heldLocks';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { fullToolSet } from '../../../lib/toolSet';
import { servedTools as plainEntries } from '../../helpers/batchHarness';
import {
  inProcessServer,
  type PinServer,
  type ServerRestriction,
  type ServerSource,
} from '../../helpers/pinServer';
import { repositoryRoot } from '../../helpers/repoRoot';
import { servedEntries } from '../../helpers/servedEntries';
import type { SystemKind } from '../../helpers/servedTools';
import { toolAnswer } from '../../helpers/toolAnswer';
import { type CoverageKey, keyOf } from '../../unit/coverage/coverageKeys';
import {
  appendCall,
  appendLeftover,
  type CallLogEntry,
  readCallLog,
  readLeftovers,
  sourcePathOf,
} from '../coverageReport/reportFormat';
import { getTestDestination } from './authHelpers';
import { configuredSystemKind, loadTestConfig } from './configHelpers';
import { NO_KIND_STATED } from './configuredSystemKind';
import { heldLocksOf, leavesALock } from './heldLiveLocks';
import { closeEvery } from './launchedServers';
import { endTestConnection, trackConnection } from './openConnections';
import { primeSystemContext } from './primeSystemContext';
import {
  credentialRefused,
  type GuardedConnection,
  guardedTestConnection,
  markCredentialRefused,
  refusalAnswered,
  refuseAfterMarker,
} from './refusalGuard';
import { answerOutcome, StepFailure } from './stepOutcome';
import { testConfigPathFromEnv } from './testConfigPath';
import {
  createHardModeClient,
  type HardModeClient,
  type HardModeSet,
  isHardModeEnabled,
} from './testers/hardMode';

export { runDirectory } from '../coverageReport/reportFormat';
export type { ToolArgs };
export { type CallLogEntry, credentialRefused, markCredentialRefused };

/** A tool's answer, with its text joined. */
export interface LiveAnswer extends McpResult {
  readonly text: string;
}

// ---------------------------------------------------------------------------
// The run's files

/** The run's call log, as written. */
export function callLog(): CallLogEntry[] {
  return readCallLog();
}

/** Names what a run left behind for the owner to remove (the run report). */
function reportLeftover(what: string): void {
  appendLeftover(what);
}

// ---------------------------------------------------------------------------
// Answers

/** A JSON value's member, read by shape. */
function member(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null && key in value
    ? Reflect.get(value, key)
    : undefined;
}

/** An answer's text as JSON; `undefined` when it is not. */
function jsonOf(answer: LiveAnswer): unknown {
  try {
    return JSON.parse(answer.text);
  } catch {
    return undefined;
  }
}

/** Whether an answer is a credential refusal: `authentication_failed`, or a `401` SAP answered. */
function isCredentialRefusal(answer: LiveAnswer): boolean {
  return refusalAnswered(answer.isError, answer.text);
}

/**
 * Whether an answer is "not found": SAP's `404`, or the strategies' explicit
 * not-found verdict — a refusal (`origin: 'refusal'`) of code
 * `ADT_OBJECT_NOT_FOUND`. A message class message has no ADT resource of its
 * own: SAP answers its parent class read with `200`, and the message's
 * absence is that refusal (`analyseMessageClassMessage`). Nothing broader:
 * no other refusal, no other code.
 */
export function isNotFound(answer: LiveAnswer): boolean {
  if (!answer.isError) return false;
  const payload = jsonOf(answer);
  return (
    member(payload, 'status') === 404 ||
    (member(payload, 'origin') === 'refusal' &&
      member(payload, 'code') === 'ADT_OBJECT_NOT_FOUND')
  );
}

/** The path every deletion-framework request starts with. */
const DELETION_FRAMEWORK = '/sap/bc/adt/deletion/';

/**
 * Whether a delete's answer says the object is gone: "not found"
 * (`isNotFound`) of the object itself. A `404` of the deletion framework's
 * own endpoint (`/sap/bc/adt/deletion/…`, as a path or a full URL; a 7.40
 * system serves none) says nothing about the object, and is not gone.
 */
export function isNotFoundOnDelete(answer: LiveAnswer): boolean {
  if (!isNotFound(answer)) return false;
  const url = member(member(jsonOf(answer), 'request'), 'url');
  if (typeof url !== 'string') return true;
  // A path or a full URL alike: its path, read by the URL parser.
  const path = URL.canParse(url, 'http://path.invalid')
    ? new URL(url, 'http://path.invalid').pathname
    : url;
  return !path.startsWith(DELETION_FRAMEWORK);
}

/**
 * Whether a delete's refusal says the object is already gone: SAP's deletion
 * check refusing it (`origin: 'refusal'`, step `delete check`, `200`) with
 * nothing but `E` messages that each read exactly `<name>: Object does not
 * exist`, `name` one of `names` (the record's own arguments). SAP's text and
 * the refusal's shape together; nothing broader — no other step, text or
 * severity (measured on the cloud system, 2026-11-15: a second delete of a
 * deleted service binding and service definition).
 */
export function isGoneOnDelete(
  answer: LiveAnswer,
  names: readonly string[],
): boolean {
  if (!answer.isError) return false;
  const payload = jsonOf(answer);
  if (
    member(payload, 'origin') !== 'refusal' ||
    member(payload, 'step') !== 'delete check' ||
    member(payload, 'status') !== 200
  ) {
    return false;
  }
  const messages = member(payload, 'messages');
  if (!Array.isArray(messages) || messages.length === 0) return false;
  const gone = new Set(
    names.map((name) => `${name.toUpperCase()}: Object does not exist`),
  );
  return messages.every(
    (message) =>
      member(message, 'type') === 'E' &&
      typeof member(message, 'text') === 'string' &&
      gone.has(String(member(message, 'text'))),
  );
}

/** A tool's answer, read as a live answer (its text joined). */
export function liveAnswerOf(value: unknown): LiveAnswer {
  const answer = toolAnswer(value);
  const content = answer.content.map((item) => ({
    type: 'text' as const,
    text: item.text,
  }));
  return {
    isError: answer.isError === true,
    content,
    text: content.map((item) => item.text).join('\n'),
    ...(typeof value === 'object' &&
    value !== null &&
    'structuredContent' in value &&
    isStrictJsonObject(value.structuredContent)
      ? { structuredContent: value.structuredContent }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// How calls reach the system

/** How a run's calls reach the system, and as whom. */
export interface LiveRunner {
  readonly system: SystemKind;
  /** The SAP user the calls run as. */
  readonly user: string;
  call(tool: string, args: ToolArgs): Promise<LiveAnswer>;
  /** The test's own connection, for what no tool does (a request's delete). */
  connection(): IAbapConnection;
  close(): Promise<void>;
}

let runner: LiveRunner | undefined;

/** Sets the runner `liveCall` and the helpers use; `liveSuite` sets it in a run. */
export function useLiveRunner(next: LiveRunner | undefined): void {
  runner = next;
}

function current(): LiveRunner {
  if (runner === undefined) {
    throw new Error('no live runner: call liveCall inside a liveSuite');
  }
  return runner;
}

/** The running suite's own connection: the configured user's, for what no tool does. */
export function liveConnection(): IAbapConnection {
  return current().connection();
}

/** The tools the server dispatches, not their entry: every set tool outside the plain groups. */
let serverDispatched: ReadonlySet<string> | undefined;

function isServerDispatched(tool: string, args: ToolArgs): boolean {
  if (args.background === true) return true;
  if (serverDispatched === undefined) {
    const plain = plainEntries(noConnectionContext());
    serverDispatched = new Set(
      [
        ...servedEntries('onprem').keys(),
        ...servedEntries('cloud').keys(),
      ].filter((name) => !plain.has(name)),
    );
  }
  return serverDispatched.has(tool);
}

/**
 * Soft mode: the entry's `call` on `connection`, or an in-process server
 * built from `source` for the tools the server dispatches.
 */
export function softRunner(options: {
  system: SystemKind;
  user: string;
  connection: IAbapConnection;
  source: ServerSource;
}): LiveRunner {
  let server: Promise<PinServer> | undefined;
  // The locks the run's entry calls take, as one server instance owns them:
  // a write or an unlock under a lock_handle goes only under one kept here.
  const heldLocks = new HeldLocks();
  return {
    system: options.system,
    user: options.user,
    connection: () => options.connection,
    call: async (tool, args) => {
      if (isServerDispatched(tool, args)) {
        server ??= inProcessServer(options.system, options.source);
        return liveAnswerOf(await (await server).call(tool, args));
      }
      const entry = servedEntries(options.system).get(tool);
      if (entry === undefined) {
        throw new Error(`the ${options.system} variant serves no tool ${tool}`);
      }
      return liveAnswerOf(
        await entry.call({ connection: options.connection, heldLocks }, args),
      );
    },
    close: async () => {
      if (server !== undefined) await (await server).close();
    },
  };
}

/** The full set's tool names: hard mode launches the compact binary for any other. */
let fullNames: ReadonlySet<string> | undefined;

function setOf(tool: string): HardModeSet {
  fullNames ??= new Set(
    (['stdio', 'http'] as const).flatMap((transport) =>
      fullToolSet
        .groups(noConnectionContext(), transport, { dataTools: true })
        .flatMap((group) =>
          group.getHandlers().map((entry) => entry.toolDefinition.name),
        ),
    ),
  );
  return fullNames.has(tool) ? 'full' : 'compact';
}

/**
 * Hard mode: the MCP tool of a launched server — the full binary for a full
 * tool, the compact one for a compact tool, each launched once its first
 * tool is called, guarded (`createHardModeClient`: the parent logs on before
 * the launch and reads every answer); the connection is the test's own.
 * Closing stops every launched child, also when another launch failed.
 */
function hardRunner(
  system: SystemKind,
  user: string,
  connection: IAbapConnection,
  structuredStdio: boolean,
): LiveRunner {
  const launches = new Map<HardModeSet, Promise<HardModeClient>>();
  const launchOf = (set: HardModeSet): Promise<HardModeClient> => {
    const known = launches.get(set);
    if (known !== undefined) return known;
    const launched = structuredStdio
      ? createHardModeClient(
          set,
          loadTestConfig(),
          ['--structured-content'],
          'stdio',
        )
      : createHardModeClient(set);
    launches.set(set, launched);
    return launched;
  };
  return {
    system,
    user,
    connection: () => connection,
    call: async (tool, args) =>
      liveAnswerOf(await (await launchOf(setOf(tool))).call(tool, args)),
    close: async () => {
      const launched = [...launches.values()];
      launches.clear();
      await closeEvery(launched);
    },
  };
}

/** Whether a test config exists for this run (not the template). */
export function hasTestConfig(): boolean {
  return (
    testConfigPathFromEnv() !== undefined ||
    fs.existsSync(
      path.join(repositoryRoot(__dirname), 'tests', 'test-config.yaml'),
    )
  );
}

const fileConnections = new Map<SystemKind, Promise<GuardedConnection>>();

/**
 * The file's run connection of `kind` (#394): opened and logged on once,
 * every suite of the file takes it, and the file's close logs it off (it is
 * tracked). A failed open is not kept: the next suite opens again.
 */
export function fileRunConnection(
  kind: SystemKind,
  open: () => Promise<GuardedConnection>,
): Promise<GuardedConnection> {
  const known = fileConnections.get(kind);
  if (known !== undefined) return known;
  const opened = open();
  fileConnections.set(kind, opened);
  opened.catch(() => fileConnections.delete(kind));
  return opened;
}

/** The runner of a live run on the configured destination. */
async function liveRunner(
  system: SystemKind,
  structuredStdio: boolean,
): Promise<LiveRunner> {
  const destination = await getTestDestination();
  if (destination === null) {
    throw new Error('the test config names no destination');
  }
  const open = () =>
    guardedTestConnection(destination.settings, destination.credential, {
      kind: system,
    });
  const user = destination.settings.username ?? '';
  const logOn = async () => {
    const connection = trackConnection(open());
    await connection.connect();
    // The responsible person and master system a change is made for, as
    // the integration testers state them.
    await primeSystemContext(connection);
    return connection;
  };
  if (isHardModeEnabled())
    return hardRunner(system, user, await logOn(), structuredStdio);
  // Soft mode: one run connection per file (#394), every suite's; its
  // registry sees its wire from the first request on.
  const connection = await fileRunConnection(system, async () => {
    const opened = await logOn();
    heldLocksOf(opened);
    return opened;
  });
  // The in-process server uses the guarded connection as given; its fresh
  // connections are guarded siblings.
  return softRunner({
    system,
    user,
    connection,
    source: { injected: connection },
  });
}

/**
 * Where a suite on `systems` runs: the configured kind when it is one of
 * them, else the reason it skips — no test config, no kind stated, or
 * another system configured.
 */
function placeOf(
  systems: readonly SystemKind[],
): { kind: SystemKind } | { skipped: string } {
  if (!hasTestConfig()) {
    return {
      skipped: 'no test config (tests/test-config.yaml or MCP_TEST_CONFIG)',
    };
  }
  const stated = configuredSystemKind();
  if (stated === undefined) return { skipped: NO_KIND_STATED };
  const kind = stated === 'onprem' || stated === 'cloud' ? stated : undefined;
  if (kind === undefined || !systems.includes(kind)) {
    return {
      skipped: `the configured system is ${stated}; this suite runs on ${systems.join(', ')}`,
    };
  }
  return { kind };
}

/**
 * A suite of live cases on `systems`. Without a config, or on a system it
 * does not name, it skips and logs the reason. A suite that inspects typed
 * answers can request structured stdio in hard mode; soft mode is unchanged.
 */
export function liveSuite(
  systems: readonly SystemKind[],
  title: string,
  body: () => void,
  options: { structuredStdio?: boolean } = {},
): void {
  const place = placeOf(systems);
  if ('skipped' in place) {
    console.log(`[liveSuite] ${title}: skipped — ${place.skipped}`);
    describe(title, { skip: place.skipped }, body);
    return;
  }
  const { kind } = place;
  liveDescribe(
    title,
    () => liveRunner(kind, options.structuredStdio === true),
    async (ending) => {
      await ending.close();
      // Soft mode: the file's one run connection is logged off by the
      // file's close (it is tracked), after every suite of the file.
      if (isHardModeEnabled()) await endTestConnection(ending.connection());
    },
    body,
  );
}

/**
 * A suite of the older testers (`HighTester`, `LambdaTester`, a direct
 * handler call) on `systems`, stated in code as `liveSuite` states it: on a
 * system it does not name, or without a config, it skips with the reason, so
 * a test config's `available_in` alone never decides whether a case that
 * calls a tool the system does not serve is sent. On a system it names it is
 * a plain `describe`: its cases run as they did.
 */
export function systemsDescribe(
  systems: readonly SystemKind[],
  title: string,
  body: () => void,
): void {
  const place = placeOf(systems);
  if ('skipped' in place) {
    console.log(`[liveSuite] ${title}: skipped — ${place.skipped}`);
    describe(title, { skip: place.skipped }, body);
    return;
  }
  describe(title, body);
}

/** The words a case skips with once the run was interrupted. */
export const INTERRUPTED =
  'the run was interrupted: no further case runs (the case running then finished, its cleanup included)';

/**
 * Whether the runner asked the running files to stop (D27, P8): it writes
 * the stop file it names in `MCP_ABAP_ADT_STOP_FILE` on the first
 * interrupt.
 */
export function stopRequested(): boolean {
  const file = process.env.MCP_ABAP_ADT_STOP_FILE;
  return file !== undefined && file !== '' && fs.existsSync(file);
}

/**
 * Whether the case running now is one the interrupt skipped: node:test runs
 * a skipped case's body all the same, so its calls are refused. The case
 * that was running at the interrupt, and every cleanup hook, still send.
 */
let skippedCase = false;

/** Refuses a call of a case the interrupt skipped. */
function refuseAfterStop(what: string): void {
  if (skippedCase) throw new Error(`${what} is not sent: ${INTERRUPTED}`);
}

/** The test running now: its file (repository source path) and name path. */
export interface CurrentTest {
  readonly file: string;
  readonly test: string;
}

let currentTest: CurrentTest | undefined;

/** The test running now; `undefined` outside one. */
export function runningTest(): CurrentTest | undefined {
  return currentTest;
}

/**
 * Sets the test running now; `liveDescribe`'s hooks set it around each
 * case, and a machinery test sets it around its own.
 */
export function useCurrentTest(next: CurrentTest | undefined): void {
  currentTest = next;
}

/** The current test of node:test's context `t` (`t.filePath`, `t.fullName`). */
export function currentTestOf(
  t: Pick<TestContext, 'filePath' | 'fullName'>,
): CurrentTest {
  const file = t.filePath;
  if (file === undefined) throw new Error('the test names no file');
  return {
    file: sourcePathOf(file, repositoryRoot(__dirname)),
    test: t.fullName,
  };
}

/**
 * The describe a live suite runs in: the runner opened before its cases and
 * closed after them, and the current test set around each case. `body` runs
 * in a describe of its own inside it, so a hook the body declares — a
 * cleanup `after` above all — runs while the runner is still there, and only
 * then is it dropped and closed. A case's name path is
 * `<title> > cases > <case>`.
 */
export function liveDescribe(
  title: string,
  open: () => Promise<LiveRunner>,
  close: (ending: LiveRunner) => Promise<void>,
  body: () => void,
): void {
  describe(title, () => {
    before(async () => {
      useLiveRunner(await open());
    });
    after(async () => {
      const ending = runner;
      useLiveRunner(undefined);
      if (ending !== undefined) await close(ending);
    });
    beforeEach((t) => {
      // A hook of a suite's case gets the case's context.
      if (!('fullName' in t)) return;
      // Interrupted: the case that ran finished; this one and the rest skip
      // (and their calls are refused before they send).
      if (stopRequested()) {
        skippedCase = true;
        t.skip(INTERRUPTED);
        return;
      }
      useCurrentTest(currentTestOf(t));
    });
    afterEach(() => {
      skippedCase = false;
      useCurrentTest(undefined);
    });
    describe('cases', body);
  });
}

/** The background runs of the `throughServer` describe running now: settles once each has ended. */
let serverRuns: (() => Promise<void>) | undefined;

/**
 * Settles once every background run the running `throughServer` describe's
 * server started has ended (its answer kept by the store): a run's end is
 * waited for on the store, never polled. Outside such a describe it throws.
 */
export function backgroundRunsEnded(): Promise<void> {
  if (serverRuns === undefined) {
    throw new Error('no in-process server: call it inside throughServer');
  }
  return serverRuns();
}

/**
 * The enclosing describe's cases run on an in-process server started with
 * `restriction` (nothing denied by default): every call, a read-back and a
 * cleanup included, goes through its dispatch, on the suite's own
 * connection and as its user — so a call the entry would answer alone (a
 * read recorded into a communication batch) is dispatched by the server
 * that owns the batch. In hard mode too: a launched binary takes no
 * restriction from a test. Installed in the describe's `before` over the
 * suite's runner, and the suite's runner restored and the server closed in
 * its `after`; one server per describe. Call it in a `describe` callback
 * inside a `liveSuite`.
 */
export function throughServer(
  restriction: ServerRestriction | (() => Promise<ServerRestriction>) = {},
): void {
  let outer: LiveRunner | undefined;
  let ownRuns: (() => Promise<void>) | undefined;
  before(async () => {
    const base = current();
    outer = base;
    // A restriction that needs the system (a package's super package) is
    // read here, on the suite's own runner.
    const stated =
      typeof restriction === 'function' ? await restriction() : restriction;
    // The server stands for the stdio binary a hard-mode run launches: the
    // instance is its own long session, so a call that creates state
    // (`background: true`) runs without a `SessionOpen`, as it does there.
    const server = await inProcessServer(
      base.system,
      { injected: base.connection() },
      undefined,
      { ...stated, longSession: 'instance' },
    );
    ownRuns = () => server.runsEnded();
    serverRuns = ownRuns;
    useLiveRunner({
      system: base.system,
      user: base.user,
      connection: () => base.connection(),
      call: async (tool, args) => liveAnswerOf(await server.call(tool, args)),
      close: () => server.close(),
    });
  });
  after(async () => {
    if (serverRuns === ownRuns) serverRuns = undefined;
    const restricted = runner;
    if (outer !== undefined) useLiveRunner(outer);
    if (restricted !== undefined && restricted !== outer) {
      await restricted.close();
    }
  });
}

/**
 * A suite's cases run on a server started with `restriction` (plan Task 14
 * Step 1b): `throughServer` in a describe of its own, carrying the denied
 * actions and the access-check strategy.
 */
export function withRestriction(
  title: string,
  restriction: ServerRestriction | (() => Promise<ServerRestriction>),
  body: () => void,
): void {
  describe(title, () => {
    throughServer(restriction);
    body();
  });
}

/** A call that is not the one under test (a read-back, a cleanup): the marker checked, nothing logged. */
async function send(tool: string, args: ToolArgs): Promise<LiveAnswer> {
  refuseAfterMarker(tool);
  refuseAfterStop(tool);
  const answer = await current().call(tool, args);
  if (isCredentialRefusal(answer)) markCredentialRefused();
  return judgedInSoftMode(tool, answer);
}

/**
 * Soft mode (#394): a lock the answer left behind is taken into the run
 * connection's registry, and a success that is not `ok` by its outcome — its
 * own unlock failed on the network, or its lock went with a lost session —
 * ends the step, whatever the suite checks of the answer. A failure answer
 * is the suite's to judge, as before. Hard mode: the answer as it came.
 */
function judgedInSoftMode(tool: string, answer: LiveAnswer): LiveAnswer {
  if (isHardModeEnabled()) return answer;
  if (leavesALock(answer)) {
    heldLocksOf(current().connection()).takeInLeftLocked(answer);
  }
  if (answer.isError) return answer;
  const outcome = answerOutcome(answer);
  if (outcome !== 'ok') throw new StepFailure(tool, outcome, answer.text);
  return answer;
}

/**
 * Calls `tool` with `args` and records its key against the current test's
 * full name. Await it in the test body; the guard refuses anything else.
 */
export async function liveCall(
  tool: string,
  args: ToolArgs,
): Promise<LiveAnswer> {
  refuseAfterMarker(tool);
  refuseAfterStop(tool);
  const running = currentTest;
  if (running === undefined) {
    throw new Error('liveCall runs inside a liveSuite case');
  }
  const run = current();
  appendCall({
    file: running.file,
    test: running.test,
    key: keyOf(tool, args),
    system: run.system,
  });
  const answer = await run.call(tool, args);
  if (isCredentialRefusal(answer)) markCredentialRefused();
  return judgedInSoftMode(tool, answer);
}

/**
 * A call that prepares a case — a prerequisite the test creates or writes
 * before the call under test: the marker checked, a credential refusal
 * latched, its key not recorded (the key a case stands for is its
 * `liveCall`'s). Await it in the test body.
 */
export async function livePrepare(
  tool: string,
  args: ToolArgs,
): Promise<LiveAnswer> {
  return send(tool, args);
}

/** A read: the tool and its arguments. */
export interface LiveRead {
  tool: string;
  args: ToolArgs;
}

/** The object reads "not found" (`404`). */
export async function expectAbsent(read: LiveRead): Promise<void> {
  const answer = await send(read.tool, read.args);
  if (!isNotFound(answer)) {
    throw new Error(
      `${read.tool} still reads the object it should not find: ${answer.text}`,
    );
  }
}

/** The part reads empty, and the object still reads. */
export async function expectCleared(read: LiveRead): Promise<void> {
  const answer = await send(read.tool, read.args);
  if (answer.isError) {
    throw new Error(`${read.tool} no longer reads the object: ${answer.text}`);
  }
  if (answer.text.trim() !== '') {
    throw new Error(`${read.tool} reads the part not empty: ${answer.text}`);
  }
}

/** A name is free: its read answers "not found". Nothing is created or deleted. */
export async function expectNameFree(read: LiveRead): Promise<void> {
  const answer = await send(read.tool, read.args);
  if (!isNotFound(answer)) {
    throw new Error(
      `the name ${JSON.stringify(read.args)} is taken (or unreadable): nothing is created or deleted`,
    );
  }
}

/** What the test created, each with the delete that removes it, in creation order. */
const created: Array<{ tool: string; args: ToolArgs }> = [];
/** Soft mode: deletes sent and not answered ok — never sent again (#394). */
const deleteSent: Array<{ tool: string; args: ToolArgs }> = [];

/** Records an object the test created, with the call that deletes it. */
export function recordCreated(deleteTool: string, args: ToolArgs): void {
  created.push({ tool: deleteTool, args });
}

/**
 * Forgets a recorded object once the test's own delete of it succeeded and
 * it reads absent (`expectAbsent`): the cleanup then does not send that
 * delete again. For a type whose delete of a missing object answers no
 * `404` — an Adobe form's answers `409` CTS_WBO_API 018 (measured
 * 2026-12-25) — a second delete would read as a leftover.
 */
export function forgetCreated(deleteTool: string, args: ToolArgs): void {
  const key = JSON.stringify(args);
  const at = created.findIndex(
    (record) =>
      record.tool === deleteTool && JSON.stringify(record.args) === key,
  );
  if (at >= 0) created.splice(at, 1);
}

/**
 * Deletes only what was recorded, children before parents (reverse creation
 * order). A record goes only once its delete succeeded (or the object is
 * already gone: a `404`, or SAP's deletion check saying it does not exist,
 * `isGoneOnDelete`): a failed delete keeps it, and a refused send (the marker)
 * keeps every one not yet deleted. Whatever is kept is named in the
 * leftovers report, and the cleanup fails.
 */
export async function deleteRecorded(): Promise<void> {
  if (isHardModeEnabled()) return deleteRecordedInHardMode();
  const failures: string[] = [];
  try {
    for (let at = created.length - 1; at >= 0; at -= 1) {
      const record = created[at];
      if (record === undefined) continue;
      // Refused before anything is sent (the marker, the stop): the record
      // stays, not sent.
      refuseAfterMarker(record.tool);
      refuseAfterStop(record.tool);
      // Sent once (#394): recorded as sent before it is sent; one not
      // answered ok is never sent again, and is reported.
      created.splice(at, 1);
      deleteSent.push(record);
      const names = Object.values(record.args).filter(
        (value): value is string => typeof value === 'string',
      );
      let answer: LiveAnswer;
      try {
        answer = await send(record.tool, record.args);
      } catch (error) {
        failures.push(
          `${record.tool} ${JSON.stringify(record.args)}: ${error instanceof Error ? error.message : String(error)}`,
        );
        continue;
      }
      // Judged by its outcome: a success whose own unlock failed is not
      // done (send() ends it above); an absent object is.
      const done =
        answerOutcome(answer) === 'ok' ||
        isNotFoundOnDelete(answer) ||
        isGoneOnDelete(answer, names);
      if (done) {
        deleteSent.splice(deleteSent.indexOf(record), 1);
      } else {
        failures.push(
          `${record.tool} ${JSON.stringify(record.args)}: ${answer.text}`,
        );
      }
    }
  } finally {
    if (created.length > 0 || deleteSent.length > 0) reportRemaining();
  }
  if (failures.length > 0) {
    throw new Error(`cleanup failed:\n${failures.join('\n')}`);
  }
}

/** Hard mode's cleanup, as on main: a failed delete keeps its record. */
async function deleteRecordedInHardMode(): Promise<void> {
  const failures: string[] = [];
  const kept: Array<{ tool: string; args: ToolArgs }> = [];
  try {
    for (let at = created.length - 1; at >= 0; at -= 1) {
      const record = created[at];
      if (record === undefined) continue;
      const answer = await send(record.tool, record.args);
      const names = Object.values(record.args).filter(
        (value): value is string => typeof value === 'string',
      );
      if (
        answer.isError &&
        !isNotFoundOnDelete(answer) &&
        !isGoneOnDelete(answer, names)
      ) {
        kept.unshift(record);
        failures.push(
          `${record.tool} ${JSON.stringify(record.args)}: ${answer.text}`,
        );
      }
      created.splice(at, 1);
    }
  } finally {
    created.push(...kept);
    if (created.length > 0) reportRemaining();
  }
  if (failures.length > 0) {
    throw new Error(`cleanup failed:\n${failures.join('\n')}`);
  }
}

// ---------------------------------------------------------------------------
// Transport requests

/** A transport entry's object. */
export interface TransportObjectRef {
  name: string;
  type: string;
  pgmid?: string;
}

/** The request and task numbers the test created, in creation order. */
const createdRequests: string[] = [];

/** The transport entries the test made. */
const journal: Array<{
  request: string;
  task: string;
  object: TransportObjectRef;
}> = [];

/**
 * The configured requests' entries as they were before the run touched them:
 * a counted list (task, pgmid, type, name), sorted — an object may be held on
 * two tasks, and each holding counts.
 */
const configured = new Map<string, readonly string[]>();

/** Records a request or task number the test created. */
export function recordCreatedRequest(transportNumber: string): void {
  if (!createdRequests.includes(transportNumber)) {
    createdRequests.push(transportNumber);
  }
}

/**
 * Forgets one recorded request or task number, once the test's own delete of
 * it succeeded and it reads absent: the cleanup then does not ask for it again.
 */
export function forgetRecordedRequest(transportNumber: string): void {
  const at = createdRequests.indexOf(transportNumber);
  if (at >= 0) createdRequests.splice(at, 1);
}

/** Records a transport entry the test made, once the call that made it succeeded. */
export function recordTransportEntry(entry: {
  request: string;
  task: string;
  object: TransportObjectRef;
}): void {
  journal.push(entry);
}

/**
 * Names in the leftovers report everything still recorded — objects,
 * requests and tasks, journalled entries — for the owner to remove.
 */
function reportRemaining(): void {
  for (const record of created) {
    reportLeftover(`object ${record.tool} ${JSON.stringify(record.args)}`);
  }
  for (const record of deleteSent) {
    reportLeftover(
      `object ${record.tool} ${JSON.stringify(record.args)} (deletion unconfirmed: sent once, not answered ok)`,
    );
  }
  for (const transportNumber of createdRequests) {
    reportLeftover(`request ${transportNumber}`);
  }
  for (const entry of journal) {
    reportLeftover(
      `entry ${entry.request}/${entry.task} ${entry.object.type} ${entry.object.name}`,
    );
  }
}

/** One entry a request (or task) holds. */
interface HeldEntry {
  name: string;
  type: string;
  pgmid: string;
  position: string;
  task: string;
}

const entryText = (held: HeldEntry): string =>
  `${held.task} ${held.pgmid} ${held.type} ${held.name}`;

/** The entries a request (or task) holds, with their task and position. */
async function transportObjects(transportNumber: string): Promise<HeldEntry[]> {
  // The entries as JSON, each with its task and position: detail medium
  // (terse answers TSV).
  const answer = await send('ReadTransportObjects', {
    transport_number: transportNumber,
    detail: 'medium',
  });
  if (answer.isError) {
    throw new Error(`ReadTransportObjects ${transportNumber}: ${answer.text}`);
  }
  const objects = member(jsonOf(answer), 'objects');
  if (!Array.isArray(objects)) return [];
  return objects.flatMap((each) => {
    const name = member(each, 'name');
    const type = member(each, 'type');
    const position = member(each, 'position');
    const pgmid = member(each, 'pgmid');
    const task = member(each, 'task');
    return typeof name === 'string' && typeof type === 'string'
      ? [
          {
            name,
            type,
            pgmid: typeof pgmid === 'string' ? pgmid : 'R3TR',
            position: typeof position === 'string' ? position : '',
            task: typeof task === 'string' ? task : transportNumber,
          },
        ]
      : [];
  });
}

/**
 * Reads a configured request's entries before the run changes it: the
 * state `deleteRecordedRequests` restores and verifies. Call it before the
 * first entry the test makes on that request.
 */
export async function rememberConfiguredRequest(
  transportNumber: string,
): Promise<void> {
  if (configured.has(transportNumber)) return;
  configured.set(
    transportNumber,
    (await transportObjects(transportNumber)).map(entryText).sort(),
  );
}

/** The object names a recorded delete names: its `…_name` arguments, upper-cased. */
function recordedNames(): Set<string> {
  const names = new Set<string>();
  for (const record of created) {
    for (const [field, value] of Object.entries(record.args)) {
      if (field.endsWith('_name') && typeof value === 'string') {
        names.add(value.toUpperCase());
      }
    }
  }
  return names;
}

/**
 * Cleans up what the test did to transport requests, in this order:
 * 1. the recorded objects deleted (`deleteRecorded`);
 * 2. every entry of a recorded object (journalled or not) detached
 *    (`RemoveTransportObject`) from every task it is on — the journalled
 *    ones and any the delete added — across the configured requests and
 *    the created ones; an entry a configured request held before the run
 *    stays;
 * 3. the final state read (`ReadTransportObjects`): each configured request
 *    back as it was (`rememberConfiguredRequest`), the created ones empty;
 * 4. only then the recorded tasks and requests deleted, the later created
 *    first (a task before its request), each asserted absent with
 *    `GetTransport`. The order is measured on premise and on the cloud
 *    (plan C2a): the tasks first, the later created first, then the
 *    request, each reading `404` after.
 * A record goes only once its step succeeded; when a step fails, or a send
 * is refused, everything still recorded is named in the leftovers report.
 */
export async function deleteRecordedRequests(): Promise<void> {
  try {
    const names = recordedNames();
    for (const entry of journal) names.add(entry.object.name.toUpperCase());
    await deleteRecorded();
    for (const entry of journal) {
      if (
        !configured.has(entry.request) &&
        !createdRequests.includes(entry.request)
      ) {
        throw new Error(
          `request ${entry.request} was not remembered before the run changed it (rememberConfiguredRequest)`,
        );
      }
    }
    const requests = [...configured.keys(), ...createdRequests];
    for (const request of requests) {
      // Membership only: an entry the request held before stays. A count
      // this misses (the same entry held more often now) fails the final
      // comparison below, which counts.
      const before = new Set(configured.get(request) ?? []);
      for (const held of await transportObjects(request)) {
        if (!names.has(held.name.toUpperCase())) continue;
        if (before.has(entryText(held))) continue;
        const answer = await send('RemoveTransportObject', {
          transport_number: held.task,
          object_name: held.name,
          object_type: held.type,
          position: held.position,
          pgmid: held.pgmid,
        });
        if (answer.isError) {
          throw new Error(
            `RemoveTransportObject ${held.task} ${held.name}: ${answer.text}`,
          );
        }
      }
    }
    for (const request of requests) {
      const now = (await transportObjects(request)).map(entryText).sort();
      const was = configured.get(request) ?? [];
      if (JSON.stringify(now) !== JSON.stringify(was)) {
        throw new Error(
          `request ${request} is not back as it was: it holds ${now.join(', ') || 'nothing'}, it held ${was.join(', ') || 'nothing'}`,
        );
      }
    }
    journal.length = 0;
    while (createdRequests.length > 0) {
      const transportNumber = createdRequests[createdRequests.length - 1];
      if (transportNumber === undefined) break;
      refuseAfterMarker(`the delete of ${transportNumber}`);
      const connection = current().connection();
      const deleted = await withAdtHeaders({}, 'request.delete', (headers) =>
        createAdtClient(connection)
          .getRequest(resultsFor(transportDocuments))
          .delete({ transportNumber }, { headers }),
      );
      if (!deleted.ok) {
        throw new Error(`the delete of ${transportNumber} was refused`);
      }
      const read = await send('GetTransport', {
        transport_number: transportNumber,
      });
      if (!isNotFound(read)) {
        throw new Error(`${transportNumber} still reads after its delete`);
      }
      createdRequests.pop();
    }
  } catch (error) {
    reportRemaining();
    throw error;
  }
}

/** The run's id: random per run, never a user or a system. */
const RUN_ID = randomBytes(4).toString('hex').toUpperCase();
let creates = 0;

/** Before a request create: its unique description and the user's modifiable requests now. */
export interface RequestCreatePlan {
  readonly description: string;
  readonly inventory: ReadonlySet<string>;
}

/** Before a task create under a test-owned request: the request's tasks now. */
export interface TaskCreatePlan {
  readonly parent: string;
  readonly tasks: ReadonlySet<string>;
}

/** The test user's modifiable requests: number → description. */
async function modifiableRequests(): Promise<Map<string, string>> {
  // The requests as JSON: detail medium (terse answers TSV).
  const answer = await send('ListTransports', {
    user: current().user,
    modifiable_only: true,
    detail: 'medium',
  });
  if (answer.isError) throw new Error(`ListTransports: ${answer.text}`);
  const listed = member(jsonOf(answer), 'transports');
  const out = new Map<string, string>();
  if (Array.isArray(listed)) {
    for (const each of listed) {
      const number = member(each, 'number');
      const description = member(each, 'description');
      if (typeof number === 'string') {
        out.set(number, typeof description === 'string' ? description : '');
      }
    }
  }
  return out;
}

/** A request's description, from its own document (`GetTransport`). */
async function descriptionOf(transportNumber: string): Promise<string> {
  const answer = await send('GetTransport', {
    transport_number: transportNumber,
  });
  if (answer.isError) {
    throw new Error(`GetTransport ${transportNumber}: ${answer.text}`);
  }
  const description = member(
    member(jsonOf(answer), 'transport'),
    'description',
  );
  return typeof description === 'string' ? description : '';
}

/** A request's task numbers. */
async function tasksOf(parent: string): Promise<Set<string>> {
  const answer = await send('GetTransport', { transport_number: parent });
  if (answer.isError) throw new Error(`GetTransport ${parent}: ${answer.text}`);
  const tasks = member(jsonOf(answer), 'tasks');
  return new Set(
    Array.isArray(tasks)
      ? tasks
          .map((task) => member(task, 'number'))
          .filter((number): number is string => typeof number === 'string')
      : [],
  );
}

export async function prepareRequestCreate(): Promise<RequestCreatePlan> {
  creates += 1;
  const description = `MCP COVERAGE ${RUN_ID} ${creates}`;
  return {
    description,
    inventory: new Set((await modifiableRequests()).keys()),
  };
}

export async function prepareTaskCreate(
  parent: string,
): Promise<TaskCreatePlan> {
  return { parent, tasks: await tasksOf(parent) };
}

/** A created number from an answer's JSON, under `field`. */
function numberIn(answer: LiveAnswer, field: string): string | undefined {
  const value = member(jsonOf(answer), field);
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/**
 * After a request create: on success the number is recorded at once. On a
 * non-credential failure the requests new against the inventory that carry
 * the plan's exact description are journalled, and the case fails; when
 * none is found, the description is reported. After a credential refusal
 * nothing more is sent, and the description is reported.
 */
export async function reconcileRequestCreate(
  plan: RequestCreatePlan,
  answer: LiveAnswer,
): Promise<void> {
  if (!answer.isError) {
    const created = numberIn(answer, 'transport_number');
    if (created === undefined) {
      reportLeftover(plan.description);
      throw new Error(
        `the create answered no number; look for "${plan.description}"`,
      );
    }
    recordCreatedRequest(created);
    return;
  }
  if (credentialRefused() || isCredentialRefusal(answer)) {
    reportLeftover(plan.description);
    throw new Error(
      `the create was refused for the credential; look for "${plan.description}"`,
    );
  }
  const found: Array<[string, string]> = [];
  for (const [number, listed] of await modifiableRequests()) {
    if (plan.inventory.has(number)) continue;
    // A listing that carries no description: the request's own document says.
    const description = listed !== '' ? listed : await descriptionOf(number);
    if (description === plan.description) found.push([number, description]);
  }
  for (const [number] of found) recordCreatedRequest(number);
  if (found.length === 0) {
    reportLeftover(plan.description);
    throw new Error(
      `the create failed and left nothing identifiable; look for "${plan.description}": ${answer.text}`,
    );
  }
  throw new Error(
    `the create failed; its leftover is journalled: ${answer.text}`,
  );
}

/**
 * After a task create: on success the task number is recorded at once. On a
 * non-credential failure the parent's tasks new against the plan's list are
 * journalled, and the case fails. After a credential refusal nothing more is
 * sent, and the parent's number is reported.
 */
export async function reconcileTaskCreate(
  plan: TaskCreatePlan,
  answer: LiveAnswer,
): Promise<void> {
  if (!answer.isError) {
    const created = numberIn(answer, 'task_number');
    if (created === undefined) {
      reportLeftover(plan.parent);
      throw new Error(
        `the task create answered no number under ${plan.parent}`,
      );
    }
    recordCreatedRequest(created);
    return;
  }
  if (credentialRefused() || isCredentialRefusal(answer)) {
    reportLeftover(plan.parent);
    throw new Error(
      `the task create was refused for the credential under ${plan.parent}`,
    );
  }
  const found = [...(await tasksOf(plan.parent))].filter(
    (task) => !plan.tasks.has(task),
  );
  for (const task of found) recordCreatedRequest(task);
  if (found.length === 0) {
    reportLeftover(plan.parent);
    throw new Error(
      `the task create failed and left nothing identifiable under ${plan.parent}: ${answer.text}`,
    );
  }
  throw new Error(
    `the task create failed; its leftover is journalled: ${answer.text}`,
  );
}

/** What the run report names as left behind: for the run report (C2) and the tests. */
export function leftovers(): string[] {
  return readLeftovers();
}

/** Forgets every record of this module: for the live helpers' own tests, between cases. */
export function resetLiveRecords(): void {
  created.length = 0;
  deleteSent.length = 0;
  createdRequests.length = 0;
  journal.length = 0;
  configured.clear();
}

/** The numbers recorded as created, in creation order: for the tests. */
export function recordedRequests(): readonly string[] {
  return [...createdRequests];
}
