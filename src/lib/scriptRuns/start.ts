/**
 * A script run's start and its commit boundary (spec §5.2):
 *
 * 1. registered among the live tools — a shutdown already begun (the
 *    process's, or the owner's own `killAll()`) refuses here, nothing
 *    reserved (the starting connection's identity was resolved before);
 * 2. `reserve(started_at)` under the starting session's key — a place taken
 *    atomically, or refused at the session's limit; refused
 *    `state_unavailable` once that session ended; the run exists from
 *    here, `starting`, listed and stoppable — a shutdown begun meanwhile
 *    stops it `host_shutdown`, the end of its session (its instance's close,
 *    or its key retired by any end) begun before it was held stops it
 *    `session_closed`, nothing opened;
 * 3. the run's detached context built, its main connection opened (owned by
 *    the run), its authenticated user compared with the starting session's;
 *    its RFC from that connection (`RunRfc`): a script whose typed header
 *    declares an `@rfc` module the run cannot call fails here, naming it;
 * 4. the child forked; its `ready` awaited — no timer;
 * 5. `begin(handle)`: the commit boundary — no script code ran before it;
 * 6. `start` sent: `{ handle, state: 'running', started_at }`; a send the
 *    IPC channel refused at once fails the run, answered `failed`.
 *
 * **One winner between the startup and a stop (D2):** every step, once its
 * await settled, first reads whether a stop was chosen; then the startup
 * never resumes — no further step, no `start`, no script code — and a step
 * still pending is awaited only by the cleanup. The run then answers
 * `stopped`. A failure of steps 3–5 is a failed run, recorded with its
 * step named, and answered `failed`.
 */

import { isLatched } from '../activeTools';
import type { JsonObject } from '../json';
import { inRunPhase } from '../wireTrace';
import type { CallScope } from './callRuns';
import type { ScriptRunAnswer } from './contract';
import { detachedContext, type ScriptRunSnapshot } from './dispatcher';
import type { NestedRunPorts } from './port';
import { RunRfc, rfcOpenerOf, rfcStartRefusal } from './rfc';
import {
  FRESH_CONNECTION_UNAVAILABLE_WORDS,
  type RunContext,
  type RunOwnerPort,
  registerRun,
  SCRIPT_CONTEXT_UNAVAILABLE_WORDS,
  SCRIPT_OWNER_MISMATCH_WORDS,
  SCRIPT_OWNER_UNREADABLE_WORDS,
  SCRIPT_RUNNER_UNAVAILABLE_WORDS,
  ScriptRun,
  ScriptStartFailure,
} from './run';
import type {
  EmbedderScriptRunTools,
  EmbedderScriptTool,
  IScriptTools,
  ScriptCaller,
} from './scriptTools';
import type { SessionScriptRuns } from './sessionRuns';

/** The fixed words of a store that could not record the run as running. */
export const BEGIN_NOT_RECORDED_WORDS =
  'the store could not record the run as running: no script code ran';

/**
 * What a start is given: the store bound to the starting session's key (the
 * run's owner, captured here), its script, its instance's snapshot.
 */
export type ScriptRunStartInput = (
  | {
      /** The instance whose call starts the run: its session-ending close cuts it. */
      readonly instance: object;
      readonly runs: SessionScriptRuns;
      readonly script: string;
      /** The program's global `args`; absent, `{}`. Handed to the child, never recorded. */
      readonly args?: JsonObject | undefined;
      readonly snapshot: ScriptRunSnapshot;
      readonly cancel?: AbortSignal | undefined;
    }
  | {
      readonly instance: object;
      readonly runs: SessionScriptRuns;
      readonly script: string;
      /** The program's global `args`; absent, `{}`. Handed to the child, never recorded. */
      readonly args?: JsonObject | undefined;
      /**
       * Builds the run's context once the run is held (spec §1), given the
       * run's bound of calls in flight and what its script's own
       * `RunScript` calls reach (`NestedRunPorts`).
       */
      readonly context: RunContextBuilder;
      readonly scripted?: ScriptedRun;
      /**
       * The waiting call's cancellation (either form of the input): its
       * abort stops the run (`stopped_by` `stop`) from its hold on — an
       * abort that came before stops it as it is held, so no step of the
       * startup runs and no program is sent. The host's shutdown and the
       * session's end, which abort it too, are read first and win. Absent: nothing of the call
       * reaches the run once it started (`wait: false`).
       */
      readonly cancel?: AbortSignal | undefined;
    }
) &
  CallLocalStart;

/**
 * Builds a run's context for `run` (the run's key: its connections' owner,
 * its calls' instance) with its bound of calls in flight; `nested`, when
 * given, is what the run's script reaches with a script-run tool.
 */
export type RunContextBuilder = (
  run: object,
  parallelCalls: number,
  nested?: NestedRunPorts | undefined,
) => RunContext;

/**
 * Whether the run is one call's (RunScripts): a session's run carries
 * neither mark nor scope; a call's run is marked, and may be bound to the
 * call's scope — the compiler refuses a scope on a session's run.
 */
export type CallLocalStart =
  | {
      readonly callLocal?: undefined;
      readonly scope?: undefined;
      readonly depth?: undefined;
    }
  | {
      /**
       * The run is the call's, outside the session's runs
       * (`callScriptRuns`): kept on the run, so the owner's `list`, `get`
       * and `stop` never show it.
       */
      readonly callLocal: true;
      /** The call's scope: its stop stops the run; a stopped scope stops it at its hold. */
      readonly scope?: CallScope | undefined;
      /**
       * How many runs are above this one: a script's sub-run, its parent's
       * depth plus one; absent, 0 (a run the model started).
       */
      readonly depth?: number | undefined;
    };

/** The run's strategy part (spec §1, §2.3): captured at the start. */
export interface ScriptedRun {
  readonly caller: ScriptCaller;
  readonly admit: IScriptTools['admit'];
  /** The run's tools and its dispatcher, as `list` answered at its start. */
  readonly embedder?: {
    readonly names: ReadonlyMap<string, EmbedderScriptTool>;
    readonly call: EmbedderScriptRunTools['call'];
  };
}

/** A start's answer once a place was reserved (spec §2.1). */
export interface StartAnswer {
  readonly handle: string;
  readonly state: 'running' | 'stopped' | 'failed';
  /** The SAP system's id the starting call reached, where SAP named it. */
  readonly system?: string | undefined;
  readonly started_at: string;
  readonly error?: ScriptRunAnswer['error'];
  /**
   * The run's answer once it ended (its record asked), read from the run
   * itself: neither its session's end nor a discard of its record takes it
   * away. Settles only by the run's own end, never by a timer.
   */
  readonly ended: () => Promise<ScriptRunAnswer>;
}

/** A start refused with nothing reserved. */
export type StartRefusal =
  | { readonly refused: 'script_run_limit'; readonly limit: number }
  | { readonly refused: 'shutdown' };

/** What the start needs of the owner beside the run's port. */
export interface StartPort extends RunOwnerPort {
  /**
   * The run exists from its reservation: the owner holds it, and registers
   * its stop with `scope` synchronously (a stopped scope stops it here).
   */
  hold(run: ScriptRun, scope: CallScope | undefined): void;
  /**
   * A reservation begins: until the returned settle is called — right after
   * `hold`, or once the reservation was refused or threw — a stop of a
   * handle the owner does not hold awaits it, so a stop of a run whose
   * reservation an asynchronous store already shows reaches the held run.
   */
  reserving(): () => void;
  /** Whether the owner's own shutdown began (`killAll()`): nothing starts from here. */
  closed(): boolean;
  /**
   * What the script of `run` reaches with a script-run tool: starts of its
   * sub-runs, from the same source `input` started `run` from.
   */
  nested(run: ScriptRun, input: ScriptRunStartInput): NestedRunPorts;
}

/** Runs the start (see the file header). */
export async function startScriptRun(
  port: StartPort,
  input: ScriptRunStartInput,
): Promise<StartAnswer | StartRefusal> {
  // 1. Registered first: a shutdown already begun refuses here — the
  // owner's own (`killAll()`), which sets no process latch, included.
  if (port.closed()) return { refused: 'shutdown' };
  let run: ScriptRun | undefined;
  const key = {};
  const registered = registerRun(key, () => {
    void run?.stop('host_shutdown');
  });
  if (registered === undefined) return { refused: 'shutdown' };
  const { unregister, interrupted, shutdown } = registered;

  // 2. The reservation.
  const startedAt = port.now().toISOString();
  const settled = port.reserving();
  let reserved: Awaited<ReturnType<SessionScriptRuns['reserve']>>;
  try {
    reserved = await input.runs.reserve(startedAt);
  } catch (error) {
    settled();
    unregister();
    throw error;
  }
  if ('refused' in reserved) {
    settled();
    unregister();
    return { refused: 'script_run_limit', limit: reserved.limit };
  }
  const started = new ScriptRun(
    reserved.handle,
    input.runs,
    input.instance,
    startedAt,
    port,
    unregister,
    shutdown,
    input.callLocal === true,
    input.depth ?? 0,
    'snapshot' in input ? input.snapshot.systemId : undefined,
  );
  run = started;
  port.hold(started, input.scope);
  settled();

  const endedAnswer = async (): Promise<ScriptRunAnswer> => {
    await started.ended;
    return started.answer();
  };
  const ended = async (): Promise<StartAnswer> => {
    const answer = await endedAnswer();
    const state = answer.state === 'stopped' ? 'stopped' : 'failed';
    return {
      handle: started.handle,
      state,
      system: started.system,
      started_at: startedAt,
      ended: endedAnswer,
      ...(state === 'failed' && answer.error !== undefined
        ? { error: answer.error }
        : {}),
    };
  };
  const fail = (words: string): Promise<StartAnswer> => {
    started.failStartup(words);
    return ended();
  };

  // A stop that came while the reservation was handed over (an
  // asynchronous store showed it first), or the call's scope stopped
  // already: `hold` stopped the run.
  if (started.stopping) return ended();
  // The shutdown began while the reservation was pending — the process's,
  // or the owner's own (`killAll()` alone) —: its stop is this run's too.
  if (isLatched() || interrupted() || port.closed()) {
    void started.stop('host_shutdown');
    return ended();
  }
  // The instance's session-ending close began before the run was held —
  // during the caller's source read (systeminformation) or a pending
  // reservation —, so its cut (`cutBy`) did not reach this run: it is
  // stopped here, `session_closed`, nothing opened. Only `closeInstance`
  // latches an instance; an HTTP instance's eviction (its undo and its
  // terminal close) does not, and the run lives on (spec §5.3). From here
  // on the run is held, and the close's cut reaches it.
  if (isLatched(input.instance)) {
    void started.stop('session_closed');
    return ended();
  }
  // Its session ended while the reservation was pending (an end that is
  // not the instance's close: the idle bound, the pool's disposal, an
  // exporter server's close): its runs were cut before this one was held.
  if (!input.runs.live()) {
    void started.stop('session_closed');
    return ended();
  }
  // The waiting call's cancellation, from here on — the startup included:
  // every step reads the stop before it goes on. Read after the shutdown
  // and the session's end above: either aborts the call's signal too, and
  // a run both reached is stopped by them (`host_shutdown`,
  // `session_closed`), never by its call's own abort.
  const cancel = input.cancel;
  if (cancel !== undefined) {
    const cancelled = () => {
      void started.stop('stop');
    };
    if (cancel.aborted) {
      cancelled();
      return ended();
    }
    cancel.addEventListener('abort', cancelled, { once: true });
    const off = () => cancel.removeEventListener('abort', cancelled);
    void started.ended.then(off, off);
  }

  // 3. The detached context and the run's own connection.
  let context: RunContext;
  const nested = port.nested(started, input);
  if ('context' in input) {
    try {
      context = input.context(started, started.parallelCalls, nested);
    } catch {
      return fail(SCRIPT_CONTEXT_UNAVAILABLE_WORDS);
    }
  } else {
    context = detachedContext(
      input.snapshot,
      started,
      started.parallelCalls,
      undefined,
      nested,
    ).context;
  }
  started.attach(context);
  // The startup's wire lines (the run's connection, its owner check, its
  // RFC) name the run, its phase and the call that started it.
  const startPhase = <T>(fn: () => T): T =>
    inRunPhase(started.startedBy, started.handle, 'start', fn);
  let connection: Awaited<ReturnType<typeof context.connect>>;
  try {
    connection = await started.step(startPhase(() => context.connect()));
  } catch (error) {
    if (started.stopping) return ended();
    return fail(
      error instanceof ScriptStartFailure
        ? error.words
        : FRESH_CONNECTION_UNAVAILABLE_WORDS,
    );
  }
  if (started.stopping) return ended();
  let same: boolean;
  try {
    same = await started.step(startPhase(() => context.sameUser(connection)));
  } catch {
    // Fail closed: the user could not be read.
    if (started.stopping) return ended();
    return fail(SCRIPT_OWNER_UNREADABLE_WORDS);
  }
  if (started.stopping) return ended();
  if (!same) return fail(SCRIPT_OWNER_MISMATCH_WORDS);

  // 3'. The run's RFC, from its own connection: what `mcp.rfc` tells and
  // where `mcp.rfcCall` goes. A script whose typed header declares `@rfc`
  // modules the run cannot call is refused here, no script code run.
  const rfc = startPhase(
    () =>
      new RunRfc(
        (context.rfcOpener ?? rfcOpenerOf)(connection),
        port.rfcModules,
      ),
  );
  started.attachRfc(rfc);
  const rfcMissing = rfcStartRefusal(input.script, rfc.status());
  if (rfcMissing !== undefined) return fail(rfcMissing);

  // 4. The child, and its `ready`.
  const ready = await started.step(started.fork());
  if (!started.stoppable) return ended();
  if (ready !== 'ready') return fail(SCRIPT_RUNNER_UNAVAILABLE_WORDS);

  // 5. The commit boundary.
  try {
    await started.step(input.runs.begin(started.handle));
  } catch {
    if (!started.stoppable) return ended();
    return fail(BEGIN_NOT_RECORDED_WORDS);
  }
  if (!started.stoppable) return ended();
  started.commit();

  // 6. The script handed over: a submission the channel refused at once
  // failed the run, and the start answers so.
  if (!started.sendStart(input.script, input.args)) return ended();
  return {
    handle: started.handle,
    state: 'running',
    system: started.system,
    started_at: startedAt,
    ended: endedAnswer,
  };
}
