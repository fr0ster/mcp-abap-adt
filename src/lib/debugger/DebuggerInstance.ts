import type { HandlerContext } from '../../handlers/interfaces';
import type { StatePart } from '../state/InstanceState';
import { AmdpSession, type AmdpSessionPorts } from './AmdpSession';
import {
  DebugCleanupError,
  DebugSession,
  type DebugSessionPorts,
  type DebugView,
} from './DebugSession';
import { type DebugFailure, thrownFailure } from './failures';
import {
  type BreakpointConflict,
  type DebuggerIds,
  resolveBreakpointConflict,
  resolveDebuggerIds,
} from './ids';
import { liveAmdpPorts, liveDebugPorts } from './ports';

/**
 * `thrown` when it is a stop's failure ({@link DebugCleanupError}), else
 * `undefined`: a reader of thrown values, for a settled side's rejection.
 */
function cleanupErrorOf(thrown: unknown): DebugCleanupError | undefined {
  return thrown instanceof DebugCleanupError ? thrown : undefined;
}

/** The ports of a debugger's two sessions. */
export interface DebuggerPorts {
  readonly abap: DebugSessionPorts<HandlerContext>;
  readonly amdp: AmdpSessionPorts<HandlerContext>;
}

/** One server instance's debugger — a part of its state: both kinds, the SAP ids. */
export class DebuggerInstance implements StatePart {
  readonly abap: DebugSession<HandlerContext>;
  readonly amdp: AmdpSession<HandlerContext>;

  constructor(sessions: {
    abap: DebugSession<HandlerContext>;
    amdp: AmdpSession<HandlerContext>;
  }) {
    this.abap = sessions.abap;
    this.amdp = sessions.amdp;
  }

  holdsState(): boolean {
    return this.abap.holdsState() || this.amdp.holdsState();
  }

  /** Only the AMDP session finishes a cleanup on its own (its last event batch). */
  pending(): boolean {
    return this.amdp.pending();
  }

  /**
   * What a cleanup could not undo, for the host's log line: each entry — the
   * method's error as it is, with its step — serialised whole.
   */
  failures(): string[] {
    return [...this.abap.failures(), ...this.amdp.failures()].map((entry) =>
      JSON.stringify(entry),
    );
  }

  observe(onChange: () => void): void {
    this.abap.observe(onChange);
    this.amdp.observe(onChange);
  }

  /**
   * Stops both; what either could not undo is reported, named, and stays for
   * another stop. Answers the notes that are no debt. When one side fails, the
   * notes the other answered go with the error: they are answered once, and a
   * later stop has nothing to answer them again.
   */
  async stop(): Promise<DebugFailure[]> {
    const results = await Promise.allSettled([
      this.abap.stop(),
      this.amdp.stop(),
    ]);
    // Each side's failures as entries: a side's cleanup error carries its
    // own; anything else it threw is one entry, with the step.
    // A side's rejection is a caught value: read by the thrown-value readers.
    const failures = results.flatMap((r, i) => {
      if (r.status !== 'rejected') return [];
      const cleanup = cleanupErrorOf(r.reason);
      return cleanup !== undefined
        ? [...cleanup.failures]
        : [thrownFailure(r.reason, i === 0 ? 'stop' : 'stop AMDP')];
    });
    const notes = results.flatMap((r) =>
      r.status === 'fulfilled' && Array.isArray(r.value) ? r.value : [],
    );
    if (failures.length) {
      const failedNotes = results.flatMap((r) =>
        r.status === 'rejected'
          ? [...(cleanupErrorOf(r.reason)?.notes ?? [])]
          : [],
      );
      // The steps either side did not attempt once the credential was refused.
      const notAttempted = results.flatMap((r) =>
        r.status === 'rejected'
          ? [...(cleanupErrorOf(r.reason)?.notAttempted ?? [])]
          : [],
      );
      throw new DebugCleanupError(
        failures,
        [...failedNotes, ...notes],
        notAttempted,
      );
    }
    return notes;
  }

  /**
   * The compact debugger's end: both kinds log off the connections they
   * opened, and send nothing else. The logoffs together; a failure of either
   * is answered with the other's done.
   */
  async endOnce(): Promise<DebugView<{ ended: true; logoffs: number }>> {
    const results = await Promise.allSettled([
      this.abap.endOnce(),
      this.amdp.endOnce(),
    ]);
    const failures = results.flatMap((r) => {
      if (r.status !== 'rejected') return [];
      const cleanup = cleanupErrorOf(r.reason);
      return cleanup !== undefined
        ? [...cleanup.failures]
        : [thrownFailure(r.reason, 'end')];
    });
    if (failures.length) throw new DebugCleanupError(failures);
    const logoffs = results.reduce(
      (n, r) => n + (r.status === 'fulfilled' ? r.value.value.logoffs : 0),
      0,
    );
    return { value: { ended: true, logoffs }, raw: '' };
  }

  /**
   * The end: an AMDP stop waiting for a debuggee's end goes on at once
   * (`endWaits`), then both sides stop.
   */
  async dispose(): Promise<void> {
    this.amdp.endWaits?.();
    await this.stop();
  }

  /**
   * A script run's end: the model's stop of both sides, answering the notes
   * that are no debt (SAP's final refusal, the breakpoints it keeps) for
   * the run's answer. Unlike `dispose()` it waits as the model's
   * `AmdpDebugStop` does for a cancelled AMDP debuggee's end before the
   * stop (measured 2026-10-19: a stop and logoffs sent before it leave the
   * AMDP debugger's sessions alive); the run's logoffs come after it.
   */
  end(): Promise<DebugFailure[]> {
    return this.stop();
  }
}

/**
 * The breakpoint conflict is the host's: the request scope, the environment,
 * then `options.breakpointConflict`; an embedder overriding
 * `BaseMcpServer.debuggerFor()` passes it here.
 */
export function createDebuggerInstance(
  ids: DebuggerIds & {
    stated: boolean;
    terminalStated?: boolean;
  } = resolveDebuggerIds(),
  options: {
    breakpointConflict?: BreakpointConflict;
    /** The sessions' ports; the live ones when absent. */
    ports?: DebuggerPorts | undefined;
    /** A script run's debugger: see `DebugSessionOptions.runOwned`, `AmdpSessionOptions.runOwned`. */
    runOwned?: boolean;
  } = {},
): DebuggerInstance {
  return new DebuggerInstance({
    abap: new DebugSession(options.ports?.abap ?? liveDebugPorts(), ids, {
      breakpointConflict: resolveBreakpointConflict(options.breakpointConflict),
      ...(options.runOwned === true ? { runOwned: true } : {}),
    }),
    amdp: new AmdpSession(
      options.ports?.amdp ?? liveAmdpPorts(),
      options.runOwned === true ? { runOwned: true } : {},
    ),
  });
}
