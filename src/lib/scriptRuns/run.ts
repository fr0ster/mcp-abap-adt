/**
 * One script run's state machine (spec §5.4): `starting` (reserved,
 * initialising) → `running` (committed) → `finishing` (the script settled,
 * the calls in flight still settling) → cleanup → recorded `finished`,
 * `failed` or `stopped`.
 *
 * - **A stop wins at every phase before cleanup**: in `starting`, `running`
 *   or `finishing` it moves the run to `stopping` — the connection latch
 *   (`latch(run)`) first, in the same tick, then the call latch, the child's
 *   `SIGKILL` and every in-flight call's abort — and the run ends `stopped`
 *   with the first stop's `stopped_by`; later stops join. A result or an
 *   error the script already reported (`finishing`) is kept beside it.
 * - **Calls in flight**: up to the owner's bound (`parallelCalls`, handed
 *   to the runner on `start`), their ids in order; the runner queues the
 *   rest, so a call past the bound or out of order is malformed. Each
 *   answer goes back under its own id, in the order the calls settle.
 * - **Otherwise the script's end decides**: `done` or `failed` closes the
 *   call latch; the run enters cleanup once every call in flight settled
 *   (their SAP effects are real, spec §7). The child's unexpected exit, a
 *   malformed message or an answer that could not be sent enters cleanup at
 *   once, `failed`, every call in flight aborted as a stop aborts it. A startup failure (spec §5.2) does too, its step named.
 * - **Entering cleanup is the single winner's**: the terminal state is fixed
 *   there; every later event joins.
 * - **Its sub-runs** (a script's `RunScript`): each nested
 *   call registers with the run before its first await (`adopt`) — a start
 *   still pending included —, and only while a stop still changes the run:
 *   from its stop or its decision no sub-run is admitted. A stop stops them
 *   first, each with its own sub-runs before it (deepest first), with the
 *   stop's `stopped_by`; a failure stops them `stop`, by the abort of the
 *   nested calls in flight. The cleanup's first
 *   step joins them: every nested call ended, each sub-run's cleanup done,
 *   before anything of this run is ended.
 * - **Cleanup**, in order: (0) its sub-runs joined; (0') its own debugger
 *   ended (`endDebugger`) on the connections it still holds — the listener
 *   stopped, a held debuggee released, the breakpoints deleted; what could
 *   not be undone is a cleanup failure, what SAP keeps after a final
 *   refusal a cleanup note; at the host's shutdown nothing is sent —;
 *   (a) the child confirmed exited — its `exit`
 *   event, after a `SIGKILL` if it is still alive; a kill that fails leaves
 *   it owned (`liveChildren`, killed again at shutdown) and is a cleanup
 *   failure; (a') every session of the run ended on its own, all at once
 *   (`endSessions`): a session that holds no lock and takes none logged off
 *   at once; each other one's turn taken — after the call in flight on it
 *   answered —, a wait only the host's shutdown cuts (then nothing is sent,
 *   the logoff ends the lock), its locks released in it, then logged off; a
 *   lock not released is a cleanup failure; (b) once every session ended,
 *   every other connection the run owns logged off
 *   (`closeOwnedConnections(run)`); one whose logoff did not complete stays
 *   owned (`retainUntilLogoffCompleted`) and is a cleanup failure — a logoff
 *   that failed is not sent again: the run's SAP session ends by SAP's own
 *   timeout, and its locks with it; (c) the
 *   run's state and held locks disposed, closed to a late handler. A
 *   startup step still pending (the connect, the user check) is awaited
 *   first, and the run's connections' logoffs start before that wait, so
 *   the step settles by its connection's end.
 * - **Record**: the owner holds the run until the store kept its terminal
 *   record (`finish`, asked once, under the session key captured at the
 *   start); a refusal keeps it with `store_failure`, and no second record is
 *   made. A record refused because the run's session ended
 *   (`state_unavailable`) is kept nowhere: the owner lets the run go, and
 *   nothing of the ended session survives (spec §2.4).
 *
 * No timer anywhere: every wait ends by an event — a message, the child's
 * exit, a settled promise, a stop.
 */

import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { Logger } from '@mcp-abap-adt/logger';
import type { CallAnswer } from '../../embeddable/admission/admitAndExecute';
import { latch, registerActiveTool } from '../activeTools';
import { ServerRefusal } from '../auth/serverRefusal';
import {
  type CapabilityMap,
  capabilitiesJson,
  UNKNOWN_CAPABILITIES,
} from '../capabilities/capabilityMap';
import type { JsonObject, JsonValue } from '../json';
import {
  closeOwnedConnections,
  ownedConnections,
  retainUntilLogoffCompleted,
} from '../ownedConnections';
import type { ResourceTools } from '../resources/port';
import { parseScriptHeader } from '../scriptHeader';
import type { HeldLockEntry } from '../state/heldLocks';
import {
  currentCallOrigin,
  inRunPhase,
  inScriptRun,
  type WireCallOrigin,
} from '../wireTrace';
import { withAnswerData } from './answerData';
import { answerWriteOn, placeAnswer } from './answerPlacement';
import type { ScriptRunAnswer, ScriptRunListing } from './contract';
import {
  type RfcAnswer,
  type RfcOpener,
  type RfcStatus,
  type RunRfc,
  rfcRefusal,
} from './rfc';
import type { SessionScriptRuns } from './sessionRuns';
import {
  answerText,
  deletionWords,
  type RunTemporaryObjects,
  TEMPORARY_SHUTDOWN_WORDS,
  type TemporaryDeletion,
  type TemporaryObjectsStatus,
  temporaryObjectsStatus,
} from './temporaryObjects';

/** Who stopped a run. */
export type ScriptRunStoppedBy = NonNullable<ScriptRunAnswer['stopped_by']>;

/** What the server sends the runner (the runner's wire, spec §3.4). */
export type RunnerParentMessage =
  | {
      readonly type: 'start';
      readonly script: string;
      /** The program's global `args` (RunScript's `args`); absent, the runner gives `{}`. */
      readonly args?: JsonObject;
      /** How many of the script's calls the runner keeps in flight at once. */
      readonly parallelCalls: number;
      /** What `mcp.rfc` tells the script: an RFC connection, and the allowed modules. */
      readonly rfc: RfcStatus;
      /** What `mcp.temporaryObjects` tells the script: whether, where and under which names. */
      readonly temporaryObjects: TemporaryObjectsStatus;
      /** What `mcp.writes` tells the script: whether the served set writes. */
      readonly writes: boolean;
      /** What `mcp.capabilities()` answers: the system's capability map. */
      readonly capabilities: JsonObject;
    }
  | {
      readonly type: 'answer';
      readonly id: number;
      readonly result: CallAnswer;
    }
  | {
      /** The answer to an `rfc` call: its outputs, or its failure. */
      readonly type: 'rfc-answer';
      readonly id: number;
      readonly answer: RfcAnswer;
    };

/**
 * Why the runner failed outside the script, on its `failed` message (#478):
 * for the server's log only — the run's error keeps the runner's fixed
 * words.
 */
export interface RunnerFault {
  readonly cause:
    | 'guest-host-exception'
    | 'quickjs-abort'
    | 'worker-out-of-memory'
    | 'worker-error'
    | 'worker-exit'
    | 'ipc';
  readonly exit_code?: number;
  readonly error_class?: string;
}

/** What the runner sends the server, as the host's reader read it (spec §3.4). */
export type RunnerChildMessage =
  | { readonly type: 'ready' }
  | {
      readonly type: 'call';
      readonly id: number;
      readonly name: string;
      readonly args: JsonValue;
      /** The session the call runs on: a whole number, at least 0. */
      readonly session: number;
      readonly log: string[];
    }
  | {
      /** `mcp.rfcCall(module, parameters)`: in the same order and bound as the calls. */
      readonly type: 'rfc';
      readonly id: number;
      readonly module: string;
      readonly parameters: JsonObject;
      readonly log: string[];
    }
  | {
      readonly type: 'done';
      readonly result?: JsonValue;
      readonly log: string[];
    }
  | {
      readonly type: 'failed';
      readonly error: { readonly message: string; readonly stack?: string };
      readonly log: string[];
      /** A fault of the runner itself: its cause. */
      readonly fault?: RunnerFault;
    };

/**
 * A run's child process, as the run uses it: the members of Node's
 * `ChildProcess` it calls (a forked runner is one).
 */
export interface RunnerChild {
  /** `undefined` when the process was never spawned. */
  readonly pid?: number | undefined;
  readonly exitCode: number | null;
  readonly signalCode: NodeJS.Signals | null;
  send(
    message: RunnerParentMessage,
    callback: (error: Error | null) => void,
  ): boolean;
  kill(signal: NodeJS.Signals): boolean;
  /** `message` is data from outside the type system: read by `readMessage`. */
  on(event: 'message', listener: (message: unknown) => void): unknown;
  on(
    event: 'exit',
    listener: (code: number | null, signal: NodeJS.Signals | null) => void,
  ): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
}

/**
 * The host's runner (`@mcp-abap-adt/script-runs`): forks a child running
 * the runner module, and reads a child's message strictly (its
 * `readChildMessage`): `undefined` for a malformed one.
 */
export interface ScriptRunner {
  /** A new child; may throw (the runner missing). */
  launch(): RunnerChild;
  readMessage(raw: unknown): RunnerChildMessage | undefined;
}

/** What the run's detached context does for it (`detachedContext`). */
/** What a run holds of locks: its held locks, and its lock-taking calls in flight. */
export interface RunLocks {
  readonly held: readonly HeldLockEntry[];
  readonly inFlight: number;
}

export interface RunContext {
  /** Opens the run's main connection, owned by the run (spec §5.2 step 3). */
  connect(): Promise<IAbapConnection>;
  /** Whether the run's connection authenticates as the starting session's user (spec §5.1). */
  sameUser(connection: IAbapConnection): Promise<boolean>;
  /** One tool call of the script, admitted and executed (spec §6). */
  dispatch(
    name: string,
    args: JsonValue,
    signal: AbortSignal,
    /** The session the script named for the call (0 by default); the bound's range is checked by the dispatcher. */
    session: number,
  ): Promise<CallAnswer>;
  /**
   * Ends the run's sessions, each on its own: one holding or taking a lock
   * releases it in its own session after its call in flight, under `signal`
   * (aborted only by the host's shutdown), then logs off; every other logs
   * off at once. `false` when any lock was not released. Cleanup asks it
   * before the run's other logoffs.
   */
  endSessions(signal: AbortSignal): Promise<boolean>;
  /**
   * Ends the run's own debugger, where its context has one (`runDebugger`),
   * on the connections the run still holds: asked after its sub-runs ended,
   * before its sessions end. `shutdown` is aborted by the host's shutdown
   * alone: then nothing is sent. Never throws.
   */
  endDebugger?(shutdown: AbortSignal): Promise<{
    readonly failures: readonly string[];
    readonly notes: readonly string[];
  }>;
  /**
   * The host's shutdown reached the run, told at once — before the run
   * joined its sub-runs and its cleanup began: its debugger sends nothing
   * from here on.
   */
  debuggerShutdown?(): void;
  /** The run's state and held locks let go; a late handler repopulates nothing. */
  dispose(): Promise<void>;
  /**
   * The locks the run's sessions hold now, and how many lock-taking calls
   * are in flight on them: a long session's close is refused while either
   * is not none.
   */
  heldLocks(): RunLocks;
  /** Where the run's own lines go (a runner fault's cause); none, nothing is logged. */
  readonly logger?: Logger | undefined;
  /**
   * The opener of the run's RFC conversation, from its main connection
   * (`connection`, opened at the start); `undefined` where that connection
   * is no RFC one. Absent: `rfcOpenerOf` — the destination the server built
   * the connection for.
   */
  rfcOpener?(connection: IAbapConnection): RfcOpener | undefined;
  /**
   * The run's temporary objects (`--allow-workaround`): the rule its
   * calls are judged by and the classes it created. Absent: no permission,
   * and `mcp.temporaryObjects` tells none allowed.
   */
  readonly temporaryObjects?: RunTemporaryObjects | undefined;
  /**
   * The system type the server states: where the run may create no
   * temporary class, `mcp.temporaryObjects.refused` says why from it (ABAP
   * Cloud, or no permission). Absent: none stated.
   */
  readonly systemType?: string | undefined;
  /** What `mcp.writes` tells the script: whether the served set writes. Absent: `false`. */
  readonly writes?: boolean | undefined;
  /**
   * The capability map of the system the run's calls reach: what
   * `mcp.capabilities()` answers. Absent: every capability `unknown`.
   */
  readonly capabilities?: CapabilityMap | undefined;
  /**
   * The resource tools a top run's answer is placed in (`answerWriteOn`):
   * the store `WriteResource` uses, bound to the key of the session that
   * started the run, with its bound per resource. Absent (the host keeps
   * no store): a large answer goes whole, with a warning.
   */
  readonly answerResources?:
    | ((signal: AbortSignal) => ResourceTools)
    | undefined;
  /**
   * The cleanup's deletion of the temporary classes the run left: the locks
   * its sessions hold released in them first, then each deletion on
   * session 0, under the run's cleanup permit, in the order given; one
   * answer per deletion. `undefined` once `shutdown` (the host's shutdown
   * alone) is aborted: nothing is sent.
   */
  removeTemporary?(
    deletions: readonly TemporaryDeletion[],
    shutdown: AbortSignal,
  ): Promise<readonly CallAnswer[] | undefined>;
}

/** What a run needs of its owner. */
export interface RunOwnerPort {
  readonly runner: ScriptRunner;
  /** The children whose end is not confirmed: killed again at shutdown. */
  readonly liveChildren: Set<RunnerChild>;
  /** How many of a run's calls may be in flight at once: a whole number of at least 1. */
  readonly parallelCalls: number;
  /** The function modules a script may call with `mcp.rfcCall`. */
  readonly rfcModules: readonly string[];
  /**
   * The threshold of a script's answer in bytes: a top run's `result`
   * above it is placed (`placeAnswer`) before it is recorded.
   */
  readonly answerMaxBytes: number;
  now(): Date;
  /** The store kept the run's terminal record: the owner lets it go. */
  kept(run: ScriptRun): void;
}

/** The fixed words of a child that did not start, or ended before `ready`. */
export const SCRIPT_RUNNER_UNAVAILABLE_WORDS =
  'script_runner_unavailable: the script process did not start, or ended before it was ready';

/** The fixed words of a run whose own connection could not be opened. */
export const FRESH_CONNECTION_UNAVAILABLE_WORDS =
  'fresh_connection_unavailable: the run could not open a connection of its own to the system';

/** The fixed words of a run whose connection source returned a connection that is not a new one (spec §6.3). */
export const FRESH_CONNECTION_NOT_NEW_WORDS =
  'fresh_connection_unavailable: the connection factory returned a connection that is not a new one';

/** The fixed words of a run whose context could not be built (spec §1). */
export const SCRIPT_CONTEXT_UNAVAILABLE_WORDS =
  "script_context_unavailable: the run's context could not be built; no script code ran";

/** The words a `ScriptStartFailure` may carry: the start-failure constants of this file. */
export type ScriptStartWords = typeof FRESH_CONNECTION_NOT_NEW_WORDS;

/**
 * What a context's `connect()` rejects with to name its start failure
 * (spec §1): the start records its words. Built only with one of the
 * constants above.
 */
export class ScriptStartFailure extends Error {
  readonly words: ScriptStartWords;

  constructor(words: ScriptStartWords) {
    super(words);
    this.name = 'ScriptStartFailure';
    this.words = words;
  }
}

/** The fixed words of a run whose own connection authenticates as another user. */
export const SCRIPT_OWNER_MISMATCH_WORDS =
  "script_owner_mismatch: the run's own connection does not authenticate as the user who started it";

/** The fixed words of a run whose own connection's user could not be read. */
export const SCRIPT_OWNER_UNREADABLE_WORDS =
  "script_owner_mismatch: the user the run's own connection authenticates as could not be read, so the run did not start";

/** The fixed words of a malformed message from the child. */
export const MALFORMED_CHILD_MESSAGE_WORDS =
  'the script process sent a malformed message';

/** The fixed words of an answer the server could not send to the child. */
export const ANSWER_NOT_SENT_WORDS =
  'the server could not send a tool answer to the script process';

/** The fixed words of a script the server could not hand to the child. */
export const START_NOT_SENT_WORDS =
  'the server could not send the script to the script process: no script code ran';

/** The fixed words of a dispatch that threw instead of answering. */
export const DISPATCH_FAILED_WORDS =
  "the server could not run the script's tool call";

/** Cleanup (a): the child's end could not be confirmed. */
export const CHILD_NOT_ENDED_WORDS =
  'the script process could not be confirmed ended: it stays owned by the server and is killed at its shutdown';

/** Cleanup (b): a logoff that did not complete. */
export const LOGOFF_NOT_COMPLETED_WORDS =
  "a connection of the run was not logged off completely: the run's SAP session then ends by SAP's own timeout, and its locks with it; the server does not send the logoff again";

/** Cleanup (b'): a lock the script left held, not released before its session's logoff. */
export const LOCK_NOT_RELEASED_WORDS =
  "a lock the script left held could not be released; its session's logoff follows";

/** Cleanup (0'): the words before what the end of the run's debugger could not undo. */
export const DEBUGGER_NOT_ENDED_WORDS =
  "the run's debugger could not be ended completely; what is left ends with the run's logoff, or stays on the system until its listener is stopped";

/** Cleanup (a''): the run's RFC conversation could not be closed. */
export const RFC_NOT_CLOSED_WORDS =
  "the run's RFC conversation could not be closed: SAP ends it by its own timeout";

/** Cleanup: the deletion of a temporary class threw. */
const TEMPORARY_NOT_DELETED_WORDS = 'its deletion failed without an answer';

/** Cleanup (c): the run's state could not be let go. */
export const STATE_NOT_DISPOSED_WORDS =
  "the run's state and held locks could not be let go";

/** The answer's placement failed without an answer: the result is given whole. */
export const ANSWER_NOT_PLACED_WORDS =
  "the server could not place the script's answer by its size, so it is given whole";

/** The store refused the run's terminal record. */
export const STORE_FAILURE_WORDS =
  "the store refused the run's terminal record: the server keeps it until it is discarded";

/** The fixed words of a child that ended without `done` / `failed`. */
export function childEndedWords(
  code: number | null,
  signal: NodeJS.Signals | null,
): string {
  return signal !== null
    ? `the script process ended without an answer (signal ${signal})`
    : `the script process ended without an answer (exit code ${code ?? 'unknown'})`;
}

type Phase =
  | 'starting'
  | 'running'
  | 'finishing'
  | 'stopping'
  | 'cleanup'
  | 'ended';

/** What the script reported at its end (`done` / `failed`). */
type ScriptEnd =
  | { readonly kind: 'done'; readonly result?: JsonValue }
  | {
      readonly kind: 'failed';
      readonly error: { readonly message: string; readonly stack?: string };
    };

/** The end decided by entering cleanup without a stop. */
type Decided =
  | { readonly state: 'finished'; readonly end: ScriptEnd }
  | {
      readonly state: 'failed';
      readonly error: { readonly message: string; readonly stack?: string };
    };

/** A run, from its reservation until the store kept its record (or its discard). */
export class ScriptRun {
  private phase: Phase = 'starting';
  /** `begin` was recorded: the run is listed `running`. */
  private committed = false;
  private calls = 0;
  private readonly log: string[] = [];
  private scriptEnd: ScriptEnd | undefined;
  private decided: Decided | undefined;
  private stoppedBy: ScriptRunStoppedBy | undefined;
  /** No new call is admitted (the script ended, or a stop). */
  private callLatched = false;
  /** The calls in flight, by id: each one's abort. */
  private readonly inFlight = new Map<number, AbortController>();
  /** A startup step still pending when a stop came: awaited before cleanup. */
  private pendingStep: Promise<unknown> | undefined;
  /** Whether `pendingStep` has not settled yet. */
  private stepPending = false;
  private child: RunnerChild | undefined;
  private exitSeen = false;
  /** A kill was sent and taken: the child's end is awaited, not killed again. */
  private killSent = false;
  private exited: Promise<void> = Promise.resolve();
  private onReady:
    | ((outcome: 'ready' | 'gone' | 'malformed') => void)
    | undefined;
  private context: RunContext | undefined;
  /** The run's RFC (`mcp.rfcCall`), set at the start once its connection is known. */
  private rfc: RunRfc | undefined;
  private terminal: ScriptRunAnswer | undefined;
  /** The script's `@script` name, read at its start; `script` without one. */
  private scriptName = 'script';
  private storeFailure: string | undefined;
  private readonly unregister: () => void;
  /** Aborted by the host's shutdown alone: the cleanup's lock releases run under it. */
  private readonly releases = new AbortController();
  /**
   * The nested calls of the run's script still under way (`adopt`): each
   * one's stop, and its end — the sub-runs it started ended, their cleanup
   * done.
   */
  private readonly nested = new Set<{
    readonly stop: (by: ScriptRunStoppedBy) => void;
    readonly ended: Promise<void>;
  }>();
  private resolveEnded: () => void = () => {};
  /** Settles once cleanup completed and `finish` was asked. */
  readonly ended: Promise<void>;
  /**
   * The `tools/call` that started the run, as its wire lines name it
   * (`wireTrace.ts`): read where the run is made, inside that call.
   */
  /**
   * The `tools/call` the run was started in, as its wire lines name it
   * (`wireTrace.ts`): its script's calls and its startup carry it.
   */
  readonly startedBy: WireCallOrigin | undefined = currentCallOrigin();

  constructor(
    readonly handle: string,
    /** The store bound to the key of the session that started the run. */
    readonly runs: SessionScriptRuns,
    /** The instance whose call started the run: its session-ending close cuts it. */
    readonly instance: object,
    readonly startedAt: string,
    private readonly port: RunOwnerPort,
    /** The run's registration among the live tools: the shutdown names it. */
    unregister: () => void,
    /** The process's interruption (the host's shutdown). */
    shutdown: AbortSignal,
    /**
     * A run of one call (RunScripts): outside the session's runs — the
     * owner's `list`, `get` and `stop` never show or touch it.
     */
    readonly callLocal: boolean = false,
    /**
     * How many runs are above this one: 0 for a run the model started, its
     * parent's plus one for a script's sub-run.
     */
    readonly depth: number = 0,
    /** The SAP system's id the starting call reached (`ScriptRunSnapshot.systemId`); none: not named. */
    readonly system: string | undefined = undefined,
  ) {
    this.unregister = unregister;
    // The cleanup's lock releases are cut by the host's shutdown alone: its
    // interruption, or its stop of this run.
    if (shutdown.aborted) this.releases.abort();
    else {
      shutdown.addEventListener('abort', () => this.releases.abort(), {
        once: true,
      });
    }
    this.ended = new Promise<void>((resolve) => {
      this.resolveEnded = resolve;
    });
    // Its connections stay owned until their logoff completed (D4).
    retainUntilLogoffCompleted(this);
  }

  /** How many of the run's calls may be in flight at once (its owner's bound). */
  get parallelCalls(): number {
    return this.port.parallelCalls;
  }

  /** Whether a stop still changes this run (`starting`, `running`, `finishing`). */
  get stoppable(): boolean {
    return (
      this.phase === 'starting' ||
      this.phase === 'running' ||
      this.phase === 'finishing'
    );
  }

  /** Whether a stop was chosen (the startup never resumes). */
  get stopping(): boolean {
    return this.stoppedBy !== undefined;
  }

  /** Whether the run ended and its record was asked (the owner keeps it after a refusal). */
  get recorded(): boolean {
    return this.phase === 'ended';
  }

  /** The terminal state once decided (`undefined` before cleanup). */
  terminalState(): 'finished' | 'failed' | 'stopped' | undefined {
    if (this.stoppedBy !== undefined) return 'stopped';
    return this.decided?.state;
  }

  /** The run as its owner answers it (spec §4). */
  answer(): ScriptRunAnswer {
    if (this.terminal !== undefined) {
      return this.storeFailure === undefined
        ? this.terminal
        : { ...this.terminal, store_failure: this.storeFailure };
    }
    return {
      state: this.committed ? 'running' : 'starting',
      ...(this.system !== undefined ? { system: this.system } : {}),
      started_at: this.startedAt,
      calls: this.calls,
      log: [...this.log],
    };
  }

  /** The run as listed. */
  listing(): ScriptRunListing {
    const answer = this.answer();
    return {
      handle: this.handle,
      state: answer.state,
      started_at: answer.started_at,
      ...(answer.ended_at !== undefined ? { ended_at: answer.ended_at } : {}),
    };
  }

  // ---- startup (driven by `start.ts`) ----

  /** A startup step pending: awaited by a stop's cleanup, never resumed. */
  step<T>(pending: Promise<T>): Promise<T> {
    this.stepPending = true;
    const settled = () => {
      this.stepPending = false;
    };
    this.pendingStep = pending.then(settled, settled);
    return pending;
  }

  /** The run's locks now; none before its context is built. */
  heldLocks(): RunLocks {
    return this.context?.heldLocks() ?? { held: [], inFlight: 0 };
  }

  /** The run's detached context, built at step 3. */
  attach(context: RunContext): void {
    this.context = context;
    // The host's shutdown is told to the run's debugger as it begins.
    const told = () => context.debuggerShutdown?.();
    if (this.releases.signal.aborted) told();
    else this.releases.signal.addEventListener('abort', told, { once: true });
  }

  /**
   * Step 4: forks the child and resolves once it reported `ready`
   * (`'ready'`), or `'gone'` when it did not start, ended or sent anything
   * else first. No timer: a child that never reports ready keeps this
   * pending until a stop kills it.
   */
  fork(): Promise<'ready' | 'gone'> {
    let child: RunnerChild;
    try {
      child = this.port.runner.launch();
    } catch {
      return Promise.resolve('gone');
    }
    this.child = child;
    this.port.liveChildren.add(child);
    let exited: () => void = () => {};
    this.exited = new Promise<void>((resolve) => {
      exited = resolve;
    });
    const ready = new Promise<'ready' | 'gone'>((resolve) => {
      this.onReady = (outcome) => {
        this.onReady = undefined;
        resolve(outcome === 'ready' ? 'ready' : 'gone');
      };
    });
    child.on('exit', (code, signal) => {
      this.exitSeen = true;
      this.port.liveChildren.delete(child);
      exited();
      this.childExited(code, signal);
    });
    child.on('error', () => {
      // A spawn that failed: the process never existed, and no exit follows.
      if (child.pid === undefined && !this.exitSeen) {
        this.exitSeen = true;
        this.port.liveChildren.delete(child);
        exited();
        this.childExited(null, null);
      }
    });
    child.on('message', (raw) => this.received(raw));
    return ready;
  }

  /** The run's RFC, its connection known (step 3): what `mcp.rfc` tells and where `mcp.rfcCall` goes. */
  attachRfc(rfc: RunRfc): void {
    this.rfc = rfc;
  }

  /** Step 5 done: the run is committed. */
  commit(): void {
    this.committed = true;
  }

  /**
   * Step 6: the script handed to the child, with its `args` when the start
   * gave them (never recorded: they travel only here); the run is `running`. `false`
   * when the submission failed at once (the IPC channel refused it): the run
   * then entered cleanup, `failed` (`START_NOT_SENT_WORDS`), and the start
   * answers that. A failure the channel reports later fails the run as any
   * message that could not be sent.
   */
  sendStart(script: string, args?: JsonObject): boolean {
    this.phase = 'running';
    const header = parseScriptHeader(script);
    if (header !== undefined && !('problems' in header)) {
      this.scriptName = header.name;
    }
    return this.sendToChild(
      {
        type: 'start',
        script,
        ...(args !== undefined ? { args } : {}),
        parallelCalls: this.port.parallelCalls,
        rfc: this.rfc?.status() ?? {
          connected: false,
          modules: [...this.port.rfcModules],
        },
        temporaryObjects: temporaryObjectsStatus(
          this.context?.temporaryObjects?.served.classes === true,
          this.context?.systemType,
        ),
        writes: this.context?.writes === true,
        capabilities: capabilitiesJson(
          this.context?.capabilities ?? UNKNOWN_CAPABILITIES,
        ),
      },
      START_NOT_SENT_WORDS,
    );
  }

  /** A startup failure after the reservation: recorded `failed`, its step named. */
  failStartup(words: string): void {
    this.decide({ state: 'failed', error: { message: words } });
  }

  // ---- sub-runs ----

  /**
   * Registers a nested call of the run's script (a `RunScript` it made),
   * synchronously, before that call awaits anything:
   * `stop` is called — once, with the reason — when the run stops while
   * the call is under way (a run that fails aborts the call instead), and
   * the run's cleanup waits for the
   * returned `ended()` (idempotent), which the call makes once everything
   * it started ended. `undefined` when the run admits no sub-run any more:
   * a stop or its end was decided.
   */
  adopt(stop: (by: ScriptRunStoppedBy) => void): (() => void) | undefined {
    if (!this.stoppable) return undefined;
    let settle: () => void = () => {};
    const entry = {
      stop,
      ended: new Promise<void>((resolve) => {
        settle = resolve;
      }),
    };
    this.nested.add(entry);
    return () => {
      this.nested.delete(entry);
      settle();
    };
  }

  /** Stops every nested call under way (`by`), each once; a throw stops none of the others. */
  private stopNested(by: ScriptRunStoppedBy): void {
    for (const entry of [...this.nested]) {
      try {
        entry.stop(by);
      } catch {
        // One nested call's fault leaves the others stopped.
      }
    }
  }

  // ---- stop ----

  /**
   * A stop (spec §5.4): wins in `starting`, `running` and `finishing`.
   * Synchronous, in this tick: the connection latch first, then the call
   * latch, its sub-runs' stops (each with its own before it: deepest
   * first), the child's `SIGKILL`, every in-flight call's abort; cleanup
   * then runs once a startup step still pending settled. Resolves when the
   * run ended (its record asked). A later stop joins — the host's shutdown
   * (`host_shutdown`) still cuts the cleanup's lock releases.
   */
  stop(by: ScriptRunStoppedBy): Promise<void> {
    // The host's shutdown cuts a cleanup already under way too (a stop's or
    // a decision's): no UNLOCK is sent after it; the run keeps its first
    // terminal decision and `stopped_by`.
    if (by === 'host_shutdown') this.releases.abort();
    if (!this.stoppable) return this.ended;
    this.stoppedBy = by;
    this.phase = 'stopping';
    latch(this);
    this.callLatched = true;
    this.stopNested(by);
    this.killChild();
    for (const controller of this.inFlight.values()) controller.abort();
    this.onReady?.('gone');
    // Its cleanup's wire lines name the call that stopped it, else (the
    // host's shutdown, a close) the one that started it.
    void inRunPhase(
      currentCallOrigin() ?? this.startedBy,
      this.handle,
      'cleanup',
      () => this.cleanup(),
    );
    return this.ended;
  }

  // ---- the child's messages ----

  private received(raw: unknown): void {
    if (!this.stoppable) return;
    const message = this.port.runner.readMessage(raw);
    if (this.phase === 'starting') {
      // A runner that failed before `ready` (QuickJS not started) names its
      // cause too: logged here, the start failing in its own words.
      if (message?.type === 'failed' && message.fault !== undefined) {
        this.logFault(message.fault);
      }
      // Before `start` only `ready`, once.
      if (this.onReady !== undefined) {
        this.onReady(message?.type === 'ready' ? 'ready' : 'malformed');
      } else {
        this.failStartup(SCRIPT_RUNNER_UNAVAILABLE_WORDS);
      }
      return;
    }
    if (message === undefined) {
      this.decide({
        state: 'failed',
        error: { message: MALFORMED_CHILD_MESSAGE_WORDS },
      });
      return;
    }
    switch (message.type) {
      case 'call':
      case 'rfc':
        this.called(message);
        return;
      case 'done':
        this.log.push(...message.log);
        this.scriptEnded(
          message.result === undefined
            ? { kind: 'done' }
            : { kind: 'done', result: message.result },
        );
        return;
      case 'failed':
        this.log.push(...message.log);
        if (message.fault !== undefined) this.logFault(message.fault);
        this.scriptEnded({ kind: 'failed', error: message.error });
        return;
      default:
        // `ready` again: not what the run expects now.
        this.decide({
          state: 'failed',
          error: { message: MALFORMED_CHILD_MESSAGE_WORDS },
        });
    }
  }

  /**
   * A runner fault's cause, to the run's logger: the cause and what the
   * runner says of it — its exit code, the class of what was thrown. A
   * logger that throws changes nothing.
   */
  private logFault(fault: RunnerFault): void {
    const logger = this.context?.logger;
    if (logger === undefined) return;
    const parts = [`cause=${fault.cause}`];
    if (fault.exit_code !== undefined) {
      parts.push(`exit_code=${fault.exit_code}`);
    }
    if (fault.error_class !== undefined) {
      parts.push(`error_class=${JSON.stringify(fault.error_class)}`);
    }
    try {
      logger.warn(
        `[ScriptRun] the script runner failed outside the script: ${parts.join(' ')}`,
      );
    } catch {
      // A logger that throws changes nothing.
    }
  }

  /** A `call` or an `rfc`: up to the bound in flight, ids in order; dropped after the call latch. */
  private called(
    message: Extract<RunnerChildMessage, { type: 'call' | 'rfc' }>,
  ): void {
    if (this.callLatched) return;
    if (
      this.inFlight.size >= this.port.parallelCalls ||
      message.id !== this.calls + 1
    ) {
      this.decide({
        state: 'failed',
        error: { message: MALFORMED_CHILD_MESSAGE_WORDS },
      });
      return;
    }
    this.log.push(...message.log);
    this.calls = message.id;
    const context = this.context;
    if (context === undefined) {
      // A call before the run has a context cannot be answered: the run
      // ends, never leaving the child waiting.
      this.decide({
        state: 'failed',
        error: { message: DISPATCH_FAILED_WORDS },
      });
      return;
    }
    const controller = new AbortController();
    const id = message.id;
    this.inFlight.set(id, controller);
    if (message.type === 'rfc') {
      this.rfcCalled(message, controller);
      return;
    }
    void (async () => {
      let answer: CallAnswer;
      try {
        // The temporary objects' rule first: a call it refuses sends nothing.
        const temporary = context.temporaryObjects;
        const refused = temporary?.refusal(message.name, message.args);
        if (refused !== undefined) {
          answer = {
            content: [{ type: 'text', text: refused }],
            isError: true,
          };
        } else {
          // Its wire lines name the run and the script's call (`wireTrace.ts`).
          answer = await inScriptRun(this.startedBy, this.handle, id, () =>
            context.dispatch(
              message.name,
              message.args,
              controller.signal,
              message.session,
            ),
          );
          temporary?.answered(message.name, message.args, answer);
          answer = withAnswerData(answer);
        }
      } catch {
        answer = {
          content: [{ type: 'text', text: DISPATCH_FAILED_WORDS }],
          isError: true,
        };
      }
      if (this.inFlight.get(id) !== controller) return;
      this.inFlight.delete(id);
      if (this.phase === 'running') {
        this.sendToChild({ type: 'answer', id, result: answer });
      } else if (this.phase === 'finishing' && this.inFlight.size === 0) {
        this.afterScriptEnd();
      }
      // Stopping or in cleanup: the late answer is ignored.
    })();
  }

  /**
   * An `rfc` call, `controller` its place in flight: on the run's RFC
   * conversation (`RunRfc`), in the order made. A run whose connection is no
   * RFC one answers `rfc_not_connected`; a stop aborts a call not yet sent,
   * and the answer of one already sent is dropped as any late answer is.
   */
  private rfcCalled(
    message: Extract<RunnerChildMessage, { type: 'rfc' }>,
    controller: AbortController,
  ): void {
    const id = message.id;
    const rfc = this.rfc;
    void (async () => {
      let answer: RfcAnswer;
      try {
        answer =
          rfc === undefined
            ? rfcRefusal('rfc_not_connected')
            : await inScriptRun(this.startedBy, this.handle, id, () =>
                rfc.call(message.module, message.parameters, controller.signal),
              );
      } catch {
        answer = {
          error: { reason: 'rfc_call_failed', message: DISPATCH_FAILED_WORDS },
        };
      }
      if (this.inFlight.get(id) !== controller) return;
      this.inFlight.delete(id);
      if (this.phase === 'running') {
        this.sendToChild({ type: 'rfc-answer', id, answer });
      } else if (this.phase === 'finishing' && this.inFlight.size === 0) {
        this.afterScriptEnd();
      }
    })();
  }

  /** `done` / `failed`: the call latch; cleanup once no call is in flight. */
  private scriptEnded(end: ScriptEnd): void {
    if (this.phase !== 'running') {
      this.decide({
        state: 'failed',
        error: { message: MALFORMED_CHILD_MESSAGE_WORDS },
      });
      return;
    }
    this.scriptEnd = end;
    this.callLatched = true;
    this.phase = 'finishing';
    if (this.inFlight.size === 0) this.afterScriptEnd();
  }

  /** The script ended and nothing is in flight: its end decides. */
  private afterScriptEnd(): void {
    const end = this.scriptEnd;
    if (end === undefined) return;
    this.decide(
      end.kind === 'done'
        ? { state: 'finished', end }
        : { state: 'failed', error: end.error },
    );
  }

  /** The child's exit: before its end message it is a crash. */
  private childExited(
    code: number | null,
    signal: NodeJS.Signals | null,
  ): void {
    if (this.phase === 'starting') {
      // Before `ready`, the wait answers it; after, the start fails here.
      if (this.onReady !== undefined) this.onReady('gone');
      else this.failStartup(SCRIPT_RUNNER_UNAVAILABLE_WORDS);
      return;
    }
    if (this.phase === 'running') {
      this.decide({
        state: 'failed',
        error: { message: childEndedWords(code, signal) },
      });
    }
  }

  /**
   * Sends `message` to the child; a failure fails the run in `words`.
   * `false` when the send threw at once (the run then failed here).
   */
  private sendToChild(
    message: RunnerParentMessage,
    words: string = ANSWER_NOT_SENT_WORDS,
  ): boolean {
    const child = this.child;
    const failed = () => {
      this.decide({ state: 'failed', error: { message: words } });
    };
    if (child === undefined) {
      failed();
      return false;
    }
    try {
      child.send(message, (error) => {
        if (error !== null) failed();
      });
    } catch {
      failed();
      return false;
    }
    return true;
  }

  // ---- cleanup ----

  /** Enters cleanup without a stop: the first decision only; calls still in flight are aborted. */
  private decide(decided: Decided): void {
    if (!this.stoppable) return;
    this.decided = decided;
    this.phase = 'cleanup';
    latch(this);
    this.callLatched = true;
    // A failed run aborts every call in flight, as a stop does — and with
    // them its sub-runs: a nested call's abort stops its scope
    // (`stopped_by` `stop`). A finished run has neither.
    for (const controller of this.inFlight.values()) controller.abort();
    // A failed run's process is killed at once, as a stop kills it: it may
    // still be running the script, and the cleanup first joins the sub-runs
    // and ends the debugger. Its exit is confirmed where it was
    // (`childEnded`). A finished run's process exits by itself.
    if (decided.state === 'failed') this.killChild();
    this.onReady?.('gone');
    // Ended by itself: its cleanup's wire lines name the call that started it.
    void inRunPhase(this.startedBy, this.handle, 'cleanup', () =>
      this.cleanup(),
    );
  }

  private killChild(): boolean {
    const child = this.child;
    if (child === undefined || this.exitSeen || this.killSent) return true;
    try {
      // On Windows a second kill of a process already terminated answers
      // false before its exit is reported (measured on CI): once a kill was
      // taken, the end is awaited, never judged by another kill.
      this.killSent = child.kill('SIGKILL');
      return this.killSent;
    } catch {
      return false;
    }
  }

  /** (a): the child's exit, after a kill if it is still alive. */
  private async childEnded(): Promise<boolean> {
    const child = this.child;
    if (child === undefined || this.exitSeen) return true;
    const killed = this.killChild();
    const gone = child.exitCode !== null || child.signalCode !== null;
    if (!killed && !gone) return false;
    await this.exited;
    return true;
  }

  private async cleanup(): Promise<void> {
    // A startup step pending when the stop came (the connect, the user
    // check): the run's connections end first, so a step waiting on one
    // settles by that connection's end — no timer —; then it is awaited,
    // its outcome changing nothing (spec §5.2).
    const ending = this.stepPending ? closeOwnedConnections(this) : undefined;
    await this.pendingStep;
    this.phase = 'cleanup';
    // Its sub-runs first: every nested call of the script ended — a start
    // still pending never started, a sub-run's own cleanup is done, its
    // own sub-runs' before it — before anything of this run is ended. No
    // timer: a nested call ends by its sub-runs' ends.
    while (this.nested.size > 0) {
      await Promise.all([...this.nested].map((entry) => entry.ended));
    }
    const failures: string[] = [];
    const notes: string[] = [];
    // The run's own debugger, after its sub-runs ended and before its
    // sessions end and its connections are logged off: its stop is sent on
    // connections still live. On the host's shutdown nothing is sent — the
    // process's logoffs end what it held.
    try {
      const debugged = await this.context?.endDebugger?.(this.releases.signal);
      failures.push(...(debugged?.failures ?? []));
      notes.push(...(debugged?.notes ?? []));
    } catch {
      failures.push(DEBUGGER_NOT_ENDED_WORDS);
    }
    if (!(await this.childEnded())) failures.push(CHILD_NOT_ENDED_WORDS);
    // The run's RFC conversation, once the call running on it (if any)
    // ended on SAP: its answer is dropped, no further call is sent.
    try {
      if (this.rfc !== undefined && !(await this.rfc.close())) {
        failures.push(RFC_NOT_CLOSED_WORDS);
      }
    } catch {
      failures.push(RFC_NOT_CLOSED_WORDS);
    }
    // The temporary classes the run created and left — a stopped run's, a
    // failed one's —, deleted before its sessions end: each one deleted is
    // a note, each one left a failure naming it.
    const temporary = await this.removeTemporary();
    failures.push(...temporary.failures);
    notes.push(...temporary.notes);
    await ending;
    // A lock the script left is released in its own session before that
    // session's logoff: an object may stay inactive, never locked. Each
    // session ends on its own: one without a lock is logged off at once. At
    // the host's shutdown nothing is sent: the lock is recorded as not
    // released, and its session's logoff ends it in SAP.
    let released = true;
    try {
      released =
        (await this.context?.endSessions(this.releases.signal)) ?? true;
    } catch {
      released = false;
    }
    if (!released) failures.push(LOCK_NOT_RELEASED_WORDS);
    await closeOwnedConnections(this);
    if (ownedConnections(this).length > 0) {
      failures.push(LOGOFF_NOT_COMPLETED_WORDS);
    }
    try {
      await this.context?.dispose();
    } catch {
      failures.push(STATE_NOT_DISPOSED_WORDS);
    }
    this.terminal = this.record(failures, notes, await this.placed());
    let kept = false;
    let sessionEnded = false;
    try {
      kept = (await this.runs.finish(this.handle, this.terminal)) === 'kept';
    } catch (error) {
      sessionEnded =
        error instanceof ServerRefusal &&
        error.serverRefusal === 'state_unavailable';
    }
    this.phase = 'ended';
    // Kept, or its session ended (the session's end drops its records):
    // the owner holds it no longer.
    if (kept || sessionEnded) this.port.kept(this);
    else this.storeFailure = STORE_FAILURE_WORDS;
    this.unregister();
    this.resolveEnded();
  }

  /**
   * The cleanup's deletion of the temporary classes the run left, and the
   * removal of its temporary links: a note per class deleted or link
   * removed, a failure naming each one left (a link whose repository key the
   * run never read among them).
   */
  private async removeTemporary(): Promise<{
    readonly failures: readonly string[];
    readonly notes: readonly string[];
  }> {
    const deletions = this.context?.temporaryObjects?.left() ?? [];
    // A link whose key the run never read cannot be removed: named alone.
    const unknown = this.context?.temporaryObjects?.unknownLinks() ?? [];
    if (deletions.length === 0) return { failures: unknown, notes: [] };
    let answers: readonly CallAnswer[] | undefined;
    let why = TEMPORARY_SHUTDOWN_WORDS;
    try {
      answers = await this.context?.removeTemporary?.(
        deletions,
        this.releases.signal,
      );
    } catch {
      why = TEMPORARY_NOT_DELETED_WORDS;
    }
    const failures: string[] = [...unknown];
    const notes: string[] = [];
    deletions.forEach((deletion, index) => {
      const answer = answers?.[index];
      const words = deletionWords(deletion);
      if (answer === undefined) {
        failures.push(words.left(why));
      } else if (answer.isError === true) {
        failures.push(words.left(answerText(answer)));
      } else {
        notes.push(words.done);
      }
    });
    return { failures, notes };
  }

  /** What the script ended with: its end as decided, else as it reported it. */
  private end(): ScriptEnd | undefined {
    return this.decided?.state === 'finished'
      ? this.decided.end
      : this.scriptEnd;
  }

  /**
   * The script's `result` as the model gets it, placed once, here, before
   * the record — so the waiting answer and `GetScriptRun` are the one
   * placed document. Only a top run's (depth 0, a `RunScripts`
   * item's included): a sub-run's result reaches its caller script whole.
   * No `result`: nothing is placed.
   */
  private async placed(): Promise<
    { readonly result: JsonValue; readonly warning?: string } | undefined
  > {
    const end = this.end();
    if (end?.kind !== 'done' || end.result === undefined) return undefined;
    if (this.depth > 0) return { result: end.result };
    // A placement that throws (its port's factory, a fault of its own) ends
    // nothing: the answer goes whole, with fixed words, and the run ends.
    try {
      const resources = this.context?.answerResources?.(this.releases.signal);
      const placed = await placeAnswer(end.result, {
        maxBytes: this.port.answerMaxBytes,
        write: answerWriteOn(resources),
        script: this.scriptName,
      });
      return {
        result: placed.result,
        ...(placed.warning !== undefined ? { warning: placed.warning } : {}),
      };
    } catch {
      return { result: end.result, warning: ANSWER_NOT_PLACED_WORDS };
    }
  }

  /** The terminal record (spec §4). */
  private record(
    failures: readonly string[],
    notes: readonly string[],
    placed:
      | { readonly result: JsonValue; readonly warning?: string }
      | undefined,
  ): ScriptRunAnswer {
    const end = this.end();
    const error =
      this.decided?.state === 'failed'
        ? this.decided.error
        : end?.kind === 'failed'
          ? end.error
          : undefined;
    const result = placed?.result;
    const warning = placed?.warning;
    return {
      state:
        this.stoppedBy !== undefined
          ? 'stopped'
          : (this.decided?.state ?? 'failed'),
      ...(this.system !== undefined ? { system: this.system } : {}),
      started_at: this.startedAt,
      ended_at: this.port.now().toISOString(),
      ...(this.stoppedBy !== undefined ? { stopped_by: this.stoppedBy } : {}),
      ...(result !== undefined ? { result } : {}),
      ...(warning !== undefined ? { warning } : {}),
      ...(error !== undefined ? { error } : {}),
      calls: this.calls,
      log: [...this.log],
      ...(failures.length > 0 ? { cleanup_failures: [...failures] } : {}),
      ...(notes.length > 0 ? { cleanup_notes: [...notes] } : {}),
    };
  }
}

/**
 * Registers a run among the live tools (spec §5.2 step 1): refused —
 * `undefined` — once the process's shutdown began. The registration's
 * signal is the process's interruption (`interrupt()`): it stops the run,
 * `host_shutdown`; `interrupted()` tells a start whose run did not exist
 * yet when it came.
 */
export function registerRun(
  key: object,
  stop: () => void,
):
  | {
      unregister: () => void;
      interrupted: () => boolean;
      /** The process's interruption: aborted by the host's shutdown alone. */
      shutdown: AbortSignal;
    }
  | undefined {
  const controller = new AbortController();
  const unregister = registerActiveTool(controller, {
    instance: key,
    name: 'RunScript (script run)',
  });
  if (unregister === undefined) return undefined;
  controller.signal.addEventListener('abort', stop, { once: true });
  return {
    unregister,
    interrupted: () => controller.signal.aborted,
    shutdown: controller.signal,
  };
}
