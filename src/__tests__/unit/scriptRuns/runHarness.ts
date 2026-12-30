/**
 * The stand the script-run suites run on, inside the unit suite: a fake
 * runner child that speaks the runner's wire (read by the runner's own
 * strict reader, `readChildMessage`), a store that records what it is
 * asked (`InMemoryScriptRuns` underneath, its answers overridable per
 * case), a snapshot whose connections are fakes owned by the run, and a few
 * tools. Nothing leaves the process. The kill cases fork the real runner
 * instead (`realRunner`).
 */

import { EventEmitter } from 'node:events';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import * as z from 'zod';
import { InMemoryScriptRuns } from '../../../../script-runs/src/InMemoryScriptRuns';
import {
  launchConfiguration,
  launchRunner,
} from '../../../../script-runs/src/launch';
import { readChildMessage } from '../../../../script-runs/src/runner/wire';
import type {
  CallAnswer,
  SiteTool,
} from '../../../embeddable/admission/admitAndExecute';
import { COMPACT_READ_ONLY_TOOL_NAMES } from '../../../lib/access/compactReadOnlyTools';
import { noopLogger } from '../../../lib/handlerLogger';
import { withInCallSchema } from '../../../lib/handlers/argumentRules';
import {
  defineTool,
  type HandlerContext,
  type HandlerEntry,
  type IHandlerGroup,
} from '../../../lib/handlers/interfaces';
import { own } from '../../../lib/ownedConnections';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import { currentRequestSignal } from '../../../lib/requestSignal';
import type { ResourceInput } from '../../../lib/resources/index';
import type { ResourceTools } from '../../../lib/resources/port';
import type {
  IScriptRuns,
  ScriptRunAnswer,
} from '../../../lib/scriptRuns/contract';
import {
  detachedContext,
  type ScriptRunSnapshot,
} from '../../../lib/scriptRuns/dispatcher';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import type { RfcOpener } from '../../../lib/scriptRuns/rfc';
import type {
  RunnerChild,
  RunnerParentMessage,
  ScriptRunner,
} from '../../../lib/scriptRuns/run';
import {
  type SessionScriptRuns,
  sessionScriptRuns,
} from '../../../lib/scriptRuns/sessionRuns';
import type { ScriptRunStartInput } from '../../../lib/scriptRuns/start';
import {
  LiveSessionKeys,
  type SessionKey,
} from '../../../lib/state/sessionKeys';
import {
  type RecordedRequest,
  recordingConnection,
} from '../../helpers/recordingConnection';

/** The starting connection's identity in the stands: what the strategy is told, never the owner. */
export const CALLER = {
  system: 'SYS',
  client: '100',
  user: 'RUN_USER',
} as const;

/** A promise and its settlers. */
export function deferred<T = void>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
} {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * `promise`'s value once it settled within a bounded number of event-loop
 * turns (`until`): a case whose rule is broken fails at once instead of
 * waiting open-ended for a run that never ends.
 */
export async function settledWithin<T>(promise: Promise<T>): Promise<T> {
  let outcome: { value: T } | { error: unknown } | undefined;
  promise.then(
    (value) => {
      outcome = { value };
    },
    (error: unknown) => {
      outcome = { error };
    },
  );
  await until(() => outcome !== undefined);
  if (outcome === undefined) throw new Error('never settled');
  if ('error' in outcome) throw outcome.error;
  return outcome.value;
}

/** Turns of the event loop until `done()` holds (no clock); fails after many. */
export async function until(done: () => boolean, turns = 2000): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    if (done()) return;
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  throw new Error('the condition never held');
}

/**
 * Turns of the event loop until `done()` holds or `pending` settles
 * (`until`), a handler attached to `pending` at once: its rejection is
 * thrown here as it is, never left unhandled while the case waits. Answers
 * `pending`'s value when it settled first.
 */
export async function untilOrSettled<T>(
  pending: Promise<T>,
  done: () => boolean,
): Promise<{ readonly value: T } | undefined> {
  let outcome: { value: T } | { error: unknown } | undefined;
  pending.then(
    (value) => {
      outcome = { value };
    },
    (error: unknown) => {
      outcome = { error };
    },
  );
  await until(() => outcome !== undefined || done());
  if (outcome !== undefined && 'error' in outcome) throw outcome.error;
  return outcome;
}

/** `count` turns of the event loop (no clock). */
export async function turns(count = 20): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

/** A child that speaks the runner's wire, driven by the case. */
export class FakeChild extends EventEmitter implements RunnerChild {
  pid: number | undefined = 4242;
  exitCode: number | null = null;
  signalCode: NodeJS.Signals | null = null;
  readonly sent: RunnerParentMessage[] = [];
  readonly kills: string[] = [];
  /** `false`: `kill()` fails and the child stays alive. */
  killable = true;
  /**
   * Windows: the first kill terminates the process at once, its `exit` is
   * reported a few turns later, and a kill sent meanwhile answers `false`
   * (the process is already gone) — measured on the CI's Windows cell.
   */
  windowsKill = false;
  private killed = false;

  constructor(private readonly events: string[] = []) {
    super();
  }

  send(
    message: RunnerParentMessage,
    callback: (error: Error | null) => void,
  ): boolean {
    this.sent.push(message);
    this.events.push(`send ${message.type}`);
    queueMicrotask(() => callback(null));
    return true;
  }

  kill(signal: NodeJS.Signals): boolean {
    this.kills.push(signal);
    if (!this.killable) return false;
    if (this.windowsKill) {
      if (this.killed) return false;
      this.killed = true;
      setImmediate(() => setImmediate(() => this.exit(1, null)));
      return true;
    }
    queueMicrotask(() => this.exit(null, signal));
    return true;
  }

  /** The process ends. */
  exit(code: number | null, signal: NodeJS.Signals | null = null): void {
    if (this.exitCode !== null || this.signalCode !== null) return;
    this.exitCode = code;
    this.signalCode = signal;
    this.emit('exit', code, signal);
  }

  /** The runner sends `message`. */
  say(message: unknown): void {
    this.emit('message', message);
  }

  ready(): void {
    this.say({ type: 'ready' });
  }

  call(
    id: number,
    name: string,
    args: unknown,
    log: string[] = [],
    session = 0,
  ): void {
    this.say({ type: 'call', id, name, args, session, log });
  }

  done(result?: unknown, log: string[] = []): void {
    this.say(
      result === undefined
        ? { type: 'done', log }
        : { type: 'done', result, log },
    );
    // The runner exits after its end.
    queueMicrotask(() => this.exit(0));
  }

  /** `mcp.rfcCall(module, parameters)` as the runner sends it. */
  rfc(
    id: number,
    module: string,
    parameters: unknown,
    log: string[] = [],
  ): void {
    this.say({ type: 'rfc', id, module, parameters, log });
  }

  failed(message: string, log: string[] = []): void {
    this.say({ type: 'failed', error: { message }, log });
    queueMicrotask(() => this.exit(0));
  }
}

/** A runner whose children are fakes (`next()` makes each), or that cannot launch. */
export function fakeRunner(
  events: string[],
  options: { fails?: boolean } = {},
): ScriptRunner & { readonly children: FakeChild[] } {
  const children: FakeChild[] = [];
  return {
    children,
    launch: () => {
      events.push('fork');
      if (options.fails === true) throw new Error('runner missing');
      const child = new FakeChild(events);
      children.push(child);
      return child;
    },
    readMessage: (raw) => readChildMessage(raw),
  };
}

/** The real runner, as the host launches it. */
export function realRunner(): ScriptRunner {
  const configuration = launchConfiguration();
  return {
    launch: () => launchRunner(configuration),
    readMessage: (raw) => readChildMessage(raw),
  };
}

/** A connection whose logoff is written and answered — or not, as the case says. */
export interface FakeConnection extends IAbapConnection {
  readonly name: string;
  logoffs: number;
  /** Every request sent on it, in order. */
  readonly requests: RecordedRequest[];
  /**
   * The session mode each request went out in, index for index with
   * `requests`: as `setSessionType` last set it, `stateless` before any.
   */
  readonly requestModes: Array<'stateful' | 'stateless'>;
}

/**
 * The tools the stands declare as changing nothing (`readOnlyToolNames` on a
 * real server): the compact read-only half, and the test tool `Echo`.
 */
export const READ_ONLY_TEST_TOOLS: ReadonlySet<string> = new Set([
  ...COMPACT_READ_ONLY_TOOL_NAMES,
  'Echo',
]);

export function fakeConnection(
  name: string,
  events: string[] = [],
  options: { logoffAnswered?: boolean; noFlush?: boolean } = {},
): FakeConnection {
  const base = recordingConnection();
  const requestModes: Array<'stateful' | 'stateless'> = [];
  let mode: 'stateful' | 'stateless' = 'stateless';
  const connection: FakeConnection = {
    ...base,
    name,
    logoffs: 0,
    requestModes,
    setSessionType(type) {
      mode = type;
    },
    makeAdtRequest: ((options) => {
      requestModes.push(mode);
      return base.makeAdtRequest(options);
    }) as IAbapConnection['makeAdtRequest'],
    async disconnect() {
      connection.logoffs += 1;
      events.push(`logoff ${name}`);
    },
    async flushGoodbye() {
      if (options.logoffAnswered === false) throw new Error('no answer');
    },
  };
  // A connection whose logoff's completion is not observable.
  if (options.noFlush === true) delete connection.flushGoodbye;
  return connection;
}

/** A store that records what it is asked, its answers overridable. */
export class RecordingStore implements IScriptRuns {
  readonly inner = new InMemoryScriptRuns({ prefix: 'T' });
  /** Held until the case resolves it: `begin` pending. */
  beginGate: Promise<void> | undefined;
  /** Held until the case resolves it: `reserve` pending. */
  reserveGate: Promise<void> | undefined;
  /**
   * One per reservation, in order, each held until the case resolves it:
   * the reservation already made (a get and a list show it), its answer not
   * yet handed back — an asynchronous store's window.
   */
  readonly handoverGates: Promise<void>[] = [];
  finishAnswer: 'kept' | 'refused' | undefined;
  discardAnswer: 'refused' | undefined;
  readonly finished: ScriptRunAnswer[] = [];

  constructor(private readonly events: string[]) {}

  async reserve(key: SessionKey, startedAt: string) {
    this.events.push('reserve');
    if (this.reserveGate !== undefined) await this.reserveGate;
    const reserved = this.inner.reserve(key, startedAt);
    const handover = this.handoverGates.shift();
    if (handover !== undefined) {
      this.events.push('reserved');
      await handover;
    }
    return reserved;
  }
  async begin(key: SessionKey, handle: string): Promise<void> {
    this.events.push('begin');
    if (this.beginGate !== undefined) await this.beginGate;
    this.events.push('begun');
    this.inner.begin(key, handle);
  }
  finish(
    key: SessionKey,
    handle: string,
    answer: ScriptRunAnswer,
  ): 'kept' | 'refused' {
    this.events.push(`finish ${answer.state}`);
    this.finished.push(answer);
    if (this.finishAnswer === 'refused') return 'refused';
    return this.inner.finish(key, handle, answer);
  }
  /** One per `get`, in order, each held until the case resolves it: the answer read, not yet handed back. */
  readonly getGates: Promise<void>[] = [];
  async get(key: SessionKey, handle: string) {
    const answer = this.inner.get(key, handle);
    const gate = this.getGates.shift();
    if (gate !== undefined) {
      this.events.push('got');
      await gate;
      // An asynchronous store answers what it holds now.
      return this.inner.get(key, handle);
    }
    return answer;
  }
  list(key: SessionKey) {
    return this.inner.list(key);
  }
  discard(key: SessionKey, handle: string) {
    this.events.push('discard');
    if (this.discardAnswer === 'refused') return 'refused' as const;
    return this.inner.discard(key, handle);
  }
  endSession(key: SessionKey): Promise<void> {
    this.events.push('end session');
    return this.inner.endSession(key);
  }
}

/** A tool of the snapshot, as the instance's site registers it. */
export function siteTool(entry: HandlerEntry): SiteTool {
  return {
    entry,
    inputSchema: entry.toolDefinition.inputSchema,
    checked: undefined,
    stateHandleDeclared: false,
    envelopeDeclared: undefined,
  };
}

/** What a tool's call saw of its context. */
export interface Seen {
  context: HandlerContext;
  args: Record<string, unknown>;
  /** The call's request signal, as the handler sees it. */
  signal: AbortSignal | undefined;
}

const text = (value: string) => ({
  isError: false,
  content: [{ type: 'text' as const, text: value }],
});

/** The tools the cases call, as a snapshot holds them. */
export function testTools(stand: {
  seen: Seen[];
  gate?: Promise<void>;
  events: string[];
}): Map<string, SiteTool> {
  return new Map(
    testEntries(stand).map((entry) => [
      entry.toolDefinition.name,
      siteTool(entry),
    ]),
  );
}

/** A handler group of `entries`, as a registry serves it. */
export class TestGroup implements IHandlerGroup {
  constructor(private readonly entries: HandlerEntry[]) {}
  getName(): string {
    return 'script-run-tests';
  }
  getHandlers(): HandlerEntry[] {
    return this.entries;
  }
  registerHandlers(): void {}
}

/**
 * A connection whose session authenticates as `user`: `systeminformation`
 * names it; every other request answers as `recordingConnection` does.
 */
export function sapConnection(
  name: string,
  user: string,
  events: string[] = [],
): FakeConnection {
  const connection = fakeConnection(name, events);
  const answer = connection.makeAdtRequest.bind(connection);
  return Object.assign(connection, {
    makeAdtRequest: (async (options) => {
      if (options.url.includes('systeminformation')) {
        return {
          data: JSON.stringify({ userName: user, systemID: 'SID' }),
          status: 200,
          statusText: 'OK',
          headers: {},
        };
      }
      return answer(options);
    }) as IAbapConnection['makeAdtRequest'],
  });
}

/** The tools the cases call: an echo, one held until released, a lock, an excluded one, a long read. */
export function testEntries(stand: {
  seen: Seen[];
  gate?: Promise<void>;
  events: string[];
}): HandlerEntry[] {
  return [
    defineTool(
      {
        name: 'Echo',
        description: 'echo',
        inputSchema: z.object({ text: z.string() }),
      },
      async (context, args) => {
        stand.seen.push({ context, args, signal: currentRequestSignal() });
        stand.events.push(`tool Echo ${args.text}`);
        return text(args.text);
      },
    ),
    defineTool(
      {
        name: 'Wait',
        description: 'held until the case releases it',
        inputSchema: z.object({}),
      },
      async (context, args) => {
        stand.seen.push({ context, args, signal: currentRequestSignal() });
        stand.events.push('tool Wait');
        await stand.gate;
        stand.events.push('tool Wait answered');
        return text('waited');
      },
    ),
    defineTool(
      {
        name: 'Lock',
        description: 'opens a lock session of its own and holds a lock',
        inputSchema: z.object({}),
      },
      async (context) => {
        const session = fakeConnection('lock', stand.events);
        own(session, { role: 'lock' });
        context.heldLocks?.hold('LOCK1', 'own');
        stand.events.push('tool Lock');
        return text('locked');
      },
    ),
    defineTool(
      {
        name: 'LateOpen',
        description: 'opens a connection once the case releases it',
        inputSchema: z.object({}),
      },
      async () => {
        stand.events.push('tool LateOpen');
        await stand.gate;
        try {
          own(fakeConnection('late', stand.events), { role: 'fresh' });
          stand.events.push('late owned');
        } catch {
          stand.events.push('late refused');
        }
        return text('late');
      },
    ),
    {
      ...defineTool(
        {
          name: 'Session',
          description: 'a session-bound tool',
          inputSchema: z.object({}),
        },
        async () => text('never'),
      ),
      scriptExcluded: 'session',
    },
    defineTool(
      {
        name: 'SearchObject',
        description: 'a listed long read',
        inputSchema: z.object({
          query: z.string(),
          background: z.boolean().optional(),
        }),
      },
      async (context, args) => {
        stand.seen.push({ context, args, signal: currentRequestSignal() });
        return text(`found ${args.query}`);
      },
    ),
    // The compact HandlerRead, a listed long tool with run modes (a unit-test
    // run, an activation run) read in the call, `background` listed beside.
    defineTool(
      {
        name: 'HandlerRead',
        description: 'a listed long tool with run modes',
        inputSchema: z.object({
          object_type: z.string(),
          object_name: z.string().optional(),
          part: z.string().optional(),
          background: z.boolean().optional(),
        }),
      },
      async (context, args) => {
        stand.seen.push({ context, args, signal: currentRequestSignal() });
        return text(`got ${args.object_type} ${args.part ?? ''}`.trim());
      },
    ),
    // A listed long tool whose schema carries an object-level rule and an
    // in-the-call twin, as GetWhereUsed's does.
    defineTool(
      {
        name: 'GetWhereUsed',
        description: 'a listed long read with a refined schema',
        inputSchema: withInCallSchema(
          z
            .object({
              object_name: z.string().optional(),
              objects: z.array(z.string()).optional(),
              background: z.boolean().optional(),
            })
            .superRefine(oneForm),
          z
            .object({
              object_name: z.string().optional(),
              objects: z.array(z.string()).optional(),
            })
            .superRefine(oneForm),
        ),
      },
      async (context, args) => {
        stand.seen.push({ context, args, signal: currentRequestSignal() });
        return text(`used ${args.object_name ?? ''}`);
      },
    ),
    // Another listed long tool with an object-level rule and its twin, as
    // GetPackageContents's: the run's site must not narrow it either.
    defineTool(
      {
        name: 'GetPackageContents',
        description: 'a listed long read with a refined schema',
        inputSchema: withInCallSchema(
          z
            .object({
              package_name: z.string().optional(),
              package_names: z.array(z.string()).optional(),
              background: z.boolean().optional(),
            })
            .superRefine(onePackage),
          z
            .object({
              package_name: z.string().optional(),
              package_names: z.array(z.string()).optional(),
            })
            .superRefine(onePackage),
        ),
      },
      async (context, args) => {
        stand.seen.push({ context, args, signal: currentRequestSignal() });
        return text(`contents ${args.package_name ?? ''}`);
      },
    ),
  ];
}

/** GetWhereUsed's object-level rule, as the stand's tool states it. */
function oneForm(
  value: { object_name?: string | undefined; objects?: string[] | undefined },
  ctx: z.RefinementCtx,
): void {
  if (value.object_name === undefined && value.objects === undefined) {
    ctx.addIssue({ code: 'custom', message: 'object_name or objects' });
  }
}

/** GetPackageContents's object-level rule, as the stand's tool states it. */
function onePackage(
  value: {
    package_name?: string | undefined;
    package_names?: string[] | undefined;
  },
  ctx: z.RefinementCtx,
): void {
  if (value.package_name === undefined && value.package_names === undefined) {
    ctx.addIssue({ code: 'custom', message: 'one package form' });
  }
}

export interface Stand {
  events: string[];
  store: RecordingStore;
  runner: ReturnType<typeof fakeRunner>;
  owner: ScriptRunOwner;
  instance: object;
  seen: Seen[];
  /** The connections the snapshot opened for runs, in order. */
  opened: FakeConnection[];
  gate: ReturnType<typeof deferred<void>>;
  snapshot: ScriptRunSnapshot;
  /** The stand's registry of live keys, holding its store. */
  keys: LiveSessionKeys;
  /** The starting session's key, and its store bound to it. */
  key: SessionKey;
  runs: SessionScriptRuns;
  /** Another live session of the same SAP user, and its store bound to it. */
  otherKey: SessionKey;
  otherRuns: SessionScriptRuns;
  input(script?: string): ScriptRunStartInput;
}

export interface StandOptions {
  runnerFails?: boolean;
  /** The SAP user the run's connection authenticates as. */
  runUser?: string | undefined;
  /** Held until resolved: the connect pending. */
  connectGate?: Promise<void>;
  /** The run's connection cannot be opened. */
  connectFails?: boolean;
  /**
   * The run's connection, owned, whose connect never settles on its own:
   * it fails only once the connection is ended (its socket gone).
   */
  connectHangs?: boolean;
  /** Logoffs written but not answered. */
  logoffAnswered?: boolean;
  /** Connections without `flushGoodbye()`: completion not observable. */
  noFlush?: boolean;
  /** Reading the run connection's user fails (a transport failure). */
  sapUserFails?: boolean;
  runner?: ScriptRunner;
  /** The owner's bound of calls in flight per run; absent, its default. */
  parallelCalls?: number;
  /** The owner's bound of scripts of one RunScripts call; absent, its default. */
  scriptRunsParallel?: number;
  /** The owner's nesting depth of scripts; absent, its default. */
  scriptNestingDepth?: number;
  /** Tools the snapshot serves beside the test tools. */
  entries?: readonly HandlerEntry[];
  /**
   * Asked before a run connection answers a request (its own failure the
   * request's): a case holds a request, or fails it, by its URL.
   */
  beforeRequest?: (connection: FakeConnection, url: string) => Promise<void>;
  /** The opens (counted from 1) that fail: the source rejects. */
  openFails?: readonly number[];
  /** The run's connections are RFC ones (`getConfig().connectionType`). */
  rfc?: boolean;
  /** The open (counted from 1) held until `gate` settles, before its connection exists. */
  openHeld?: { readonly at: number; readonly gate: Promise<void> };
  /** The owner's RFC allow list (`rfcModules`); absent, none. */
  rfcModules?: readonly string[];
  /**
   * The opener each run's context answers for its RFC conversation
   * (`RunContext.rfcOpener`): the input is then built from a context over
   * the stand's snapshot. Absent: the snapshot's context, whose fake
   * connections are no RFC ones.
   */
  rfcOpener?: RfcOpener;
  /** The snapshot's starting connection whose record opens RFC (`rfcConnection`). */
  rfcConnection?: IAbapConnection;
  /** The owner's answer threshold in KiB (`answerMaxKb`); absent, its default. */
  answerMaxKb?: number;
  /** The run's resource tools (`ScriptRunSnapshot.resources`); absent, none. */
  resources?: ResourceTools;
}

/**
 * Resource tools that keep what is written in memory and count the writes:
 * what a run's answer is placed in, where a case needs no store's rules.
 */
export function memoryResources(): ResourceTools & {
  readonly written: ResourceInput[];
} {
  const written: ResourceInput[] = [];
  const uriOf = (index: number) => `transfer://answer/${index + 1}`;
  return {
    written,
    read: async (uri) => {
      const index = written.findIndex((_, at) => uriOf(at) === uri);
      const input = written[index];
      if (input === undefined) throw new Error('not written');
      return {
        uri,
        kind: input.kind,
        scope: input.scope ?? 'session',
        mime_type: input.mime_type ?? 'text/plain',
        bytes: Buffer.byteLength(input.text, 'utf8'),
        text: input.text,
      };
    },
    write: async (input) => {
      written.push(input);
      return {
        uri: uriOf(written.length - 1),
        kind: input.kind,
        scope: input.scope ?? 'session',
        mime_type: input.mime_type ?? 'text/plain',
        bytes: Buffer.byteLength(input.text, 'utf8'),
      };
    },
    list: async () => [],
    listProvided: () => [],
    ownScripts: async () => ({ scripts: [], unread: false }),
    libraryScripts: () => [],
    setKind: 'core',
    discard: async (uri) => uri,
  };
}

/** A stand: an owner over a recording store and a fake runner, one instance, a snapshot. */
export function stand(options: StandOptions = {}): Stand {
  const events: string[] = [];
  const store = new RecordingStore(events);
  const runner = fakeRunner(events, {
    ...(options.runnerFails !== undefined
      ? { fails: options.runnerFails }
      : {}),
  });
  const owner = new ScriptRunOwner({
    store,
    runner: options.runner ?? runner,
    ...(options.parallelCalls !== undefined
      ? { parallelCalls: options.parallelCalls }
      : {}),
    ...(options.scriptRunsParallel !== undefined
      ? { scriptRunsParallel: options.scriptRunsParallel }
      : {}),
    ...(options.scriptNestingDepth !== undefined
      ? { scriptNestingDepth: options.scriptNestingDepth }
      : {}),
    ...(options.rfcModules !== undefined
      ? { rfcModules: options.rfcModules }
      : {}),
    ...(options.answerMaxKb !== undefined
      ? { answerMaxKb: options.answerMaxKb }
      : {}),
  });
  const { resources } = options;
  const seen: Seen[] = [];
  const gate = deferred();
  const opened: FakeConnection[] = [];
  let opens = 0;
  const tools = testTools({ seen, gate: gate.promise, events });
  for (const entry of options.entries ?? []) {
    tools.set(entry.toolDefinition.name, siteTool(entry));
  }
  const snapshot: ScriptRunSnapshot = {
    tools,
    ...(options.rfcConnection !== undefined
      ? { rfcConnection: options.rfcConnection }
      : {}),
    readOnlyTools: READ_ONLY_TEST_TOOLS,
    ...(resources !== undefined ? { resources: () => resources } : {}),
    logger: noopLogger,
    systemType: 'onprem',
    accessChecks: undefined,
    abapGit: {
      restrictions: { packages: false, requests: false },
      rawContext: { kind: 'onprem', deniedAction: () => undefined },
      endpoints: { endpoints: [] },
      servedOn: async () => false,
    },
    searchStrategies: {},
    system: undefined,
    statedContext: undefined,
    requestContext: undefined,
    adtHeaders: undefined as never,
    batchAvailability: undefined,
    readFailure: () => undefined,
    openConnection: async () => {
      events.push('connection');
      opens += 1;
      const attempt = opens;
      if (options.openHeld?.at === attempt) await options.openHeld.gate;
      if (options.openFails?.includes(attempt) === true) {
        throw new Error('the source refused');
      }
      if (options.connectGate !== undefined) await options.connectGate;
      if (options.connectFails === true) throw new Error('no connection');
      if (options.connectHangs === true) {
        const hanging = fakeConnection('hanging', events);
        own(hanging, { role: 'fresh' });
        const gone = deferred();
        const disconnect = hanging.disconnect?.bind(hanging);
        hanging.disconnect = async () => {
          gone.reject(new Error('the connection ended'));
          await disconnect?.();
        };
        await gone.promise;
      }
      const connection = fakeConnection(`main${opened.length + 1}`, events, {
        ...(options.logoffAnswered !== undefined
          ? { logoffAnswered: options.logoffAnswered }
          : {}),
        ...(options.noFlush !== undefined ? { noFlush: options.noFlush } : {}),
      });
      const prepared = (made: FakeConnection) => {
        const { beforeRequest } = options;
        if (beforeRequest !== undefined) {
          const answer = made.makeAdtRequest.bind(made);
          made.makeAdtRequest = (async (request) => {
            await beforeRequest(made, request.url);
            return answer(request);
          }) as IAbapConnection['makeAdtRequest'];
        }
        // An RFC destination: a package lock takes a session of its own.
        if (options.rfc === true) {
          made.getConfig = () => ({ connectionType: 'rfc' }) as never;
        }
        return made;
      };
      prepared(connection);
      own(connection, { role: 'fresh' });
      registerFreshConnectionFactory(connection, async () =>
        prepared(fakeConnection('long', events)),
      );
      opened.push(connection);
      return connection;
    },
    expectedUser: 'RUN_USER',
    sapUserOf: async () => {
      events.push('owner check');
      if (options.sapUserFails === true) throw new Error('no answer');
      return 'runUser' in options ? options.runUser : 'RUN_USER';
    },
  };
  const instance = { name: 'instance' };
  const keys = new LiveSessionKeys({ stores: [store] });
  const key = keys.begin();
  const otherKey = keys.begin();
  const runs = sessionScriptRuns({ store, keys, key });
  const otherRuns = sessionScriptRuns({ store, keys, key: otherKey });
  return {
    keys,
    key,
    runs,
    otherKey,
    otherRuns,
    events,
    store,
    runner,
    owner,
    instance,
    seen,
    opened,
    gate,
    snapshot,
    input: (script = 'return 1') => {
      const { rfcOpener } = options;
      if (rfcOpener === undefined) return { instance, runs, script, snapshot };
      return {
        instance,
        runs,
        script,
        context: (run, parallelCalls, nested) => ({
          ...detachedContext(snapshot, run, parallelCalls, undefined, nested)
            .context,
          rfcOpener: () => rfcOpener,
        }),
      };
    },
  };
}

/** `store` bound to a fresh live session of a registry of its own. */
export function boundRuns(store: IScriptRuns): SessionScriptRuns {
  const keys = new LiveSessionKeys({ stores: [store] });
  return sessionScriptRuns({ store, keys, key: keys.begin() });
}

/**
 * What a script's `mcp.call` of `tool` answers: the run `start` starts on
 * `runner` (its next child), the call handed to it once ready, the answer's
 * result read off the wire, then the run ended.
 */
export async function answerInRun(
  start: () => Promise<unknown>,
  runner: Stand['runner'],
  tool: string,
  args: unknown,
): Promise<CallAnswer> {
  const at = runner.children.length;
  const started = start();
  await untilOrSettled(started, () => runner.children.length === at + 1);
  const child = runner.children[at];
  if (child === undefined) throw new Error('no run started');
  child.ready();
  await started;
  child.call(1, tool, args);
  await until(() =>
    child.sent.some((sent) => sent.type === 'answer' && sent.id === 1),
  );
  const answer = child.sent.find(
    (sent) => sent.type === 'answer' && sent.id === 1,
  );
  child.done(0);
  if (answer?.type !== 'answer') throw new Error('no answer');
  return answer.result;
}
