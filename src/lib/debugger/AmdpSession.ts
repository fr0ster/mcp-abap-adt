/**
 * The AMDP debugger's state — one per server instance, one AMDP session at a
 * time. Events on one session, commands on another (measured); events are read
 * in the background so a wait is bounded by its own hold. A sync is answered
 * with a request id and confirmed by its SYNC_BREAKPOINTS event, correlated
 * apart from the public event queue; a run starts only after that. A stop never
 * releases a suspended debuggee (measured), so stop() deletes it first. A stop
 * the system accepted ends the open event read (a STOP event ~260 ms later,
 * measured on premise 2026-10-11), so stop() returns once that read answered
 * and the read loop, with its last batch, released a break it carries and
 * closed both connections. Only the call that sent the accepted stop waits,
 * outside the serial: other calls, a retried stop and a dispose go on. A stop
 * that was not accepted does not wait: the read then ends when the system says. Nothing ends on a timer of ours; the
 * one bounded wait is a sync's confirmation, inside its own call, at
 * WAIT_MAX_SECONDS.
 */

import { randomUUID } from 'node:crypto';
import {
  AdtBatchConnection,
  type AmdpDebugger,
  type amdpDebuggerDocuments,
  type ResultValuesOf,
} from '@mcp-abap-adt/adt-clients';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import type {
  IAbapConnection,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import type { ILogger } from '@mcp-abap-adt/interfaces-utils';
import {
  type AdtHeadersContext,
  withAdtHeaders,
} from '../adtHeaders/withAdtHeaders';
import type { HandlerContext } from '../handlers/interfaces';
import { currentRequestSignal } from '../requestSignal';
import { spentBy } from '../sessionLoss';
import {
  carryingFailure,
  carryingPayload,
  noteLeftBehind,
} from '../strategies/step';
import {
  type AmdpBreakpointState,
  type AmdpEvent,
  locationId,
  readAmdpEvents,
  readAmdpPreview,
  readAmdpStart,
} from './amdpReadings';
import {
  DebugCleanupError,
  DebugListenerError,
  DebugRequestError,
  DebugStateError,
  type DebugView,
  type RunOutcome,
  type RunTarget,
  WAIT_MAX_SECONDS,
} from './DebugSession';
import {
  asFailure,
  credentialRefusalIn,
  type DebugFailure,
  describeFailures,
  failedEntry,
  isFromThrow,
  leaveBehind,
  thrownFailure,
} from './failures';
import { type BreakpointLabel, lineUriOf } from './objectUri';
import { failureText } from './readings';
import { Serial } from './serial';

/** An AMDP breakpoint's object: the class whose method is the procedure. */
const AMDP_LABEL: BreakpointLabel = 'CLAS';

export type AmdpDebuggerT = AmdpDebugger<
  ResultValuesOf<typeof amdpDebuggerDocuments>
>;
export interface AmdpSessionPorts<O = HandlerContext> {
  /** A connection of its own, `stateful` unless `session` says otherwise. */
  openConnection(
    origin: O,
    session?: 'stateful' | 'stateless',
  ): Promise<IAbapConnection>;
  closeConnection(c: IAbapConnection): Promise<void>;
  /**
   * Takes out a connection whose SAP session is gone: nothing more is sent
   * on it, not even a logoff of the session that ended.
   */
  dropConnection(c: IAbapConnection): void;
  amdpDebugger(c: IAbapConnection): AmdpDebuggerT;
  requestUser(origin: O): Promise<string>;
  /**
   * The header port of the origin's system (`withAdtHeaders`): the pair each
   * header-taking call is sent with. Absent, the default pairs.
   */
  headersOf?(origin: O): AdtHeadersContext;
  run(c: IAbapConnection, target: RunTarget): Promise<RunOutcome>;
}
export interface AmdpSessionOptions {
  /**
   * A script run's session: its cleanup is the run's end. On the
   * one-request path it then deletes every debuggee an event read answered
   * at a break and the script left there, before the stop — a stop alone
   * leaves a suspended debuggee held (measured). Absent (the model's
   * session): the one-request cleanup sends the stop alone, as before.
   */
  runOwned?: boolean;
}
export interface AmdpBreakpoint {
  class_name: string;
  line: number;
}
export type AmdpState =
  | { state: 'idle' }
  | { state: 'waiting' }
  | { state: 'event'; events: AmdpEvent[] }
  | { state: 'ended'; reason: 'run_finished'; run: RunOutcome };

interface Open {
  events: IAbapConnection;
  commands: IAbapConnection;
  onEvents: AmdpDebuggerT;
  onCommands: AmdpDebuggerT;
  mainId: string;
  hanaSession: string;
  stopping: boolean; // retired: stop() (or a failure) took it; the read loop's next batch is its last
  released: Set<string>; // debuggees already deleted
  unreleased: Set<string>; // debuggees still owed a deletion
  cleared: boolean; // the empty breakpoint sync was answered ok
  stopped: boolean; // the stop request was answered ok
  readDone: boolean; // the read loop's last batch arrived (its cleanup may still run)
  /** What the last batch could not undo, set once its cleanup finished and was recorded. */
  lastBatchFailures?: DebugFailure[];
  /** The steps the last cleanup did not attempt once the credential was refused. */
  notAttempted?: string[];
  readFailed?: string; // the event read failed: a sync waiting for confirmation hears it at once
  readFailedWith?: IAdtError; // the method's error behind `readFailed`, when the read answered one
  readThrown?: DebugFailure; // the entry of the throw behind `readFailed`, when the read threw (step `read events`)
  failureReported: boolean; // that failure was already thrown by a sync
}

/** What a stop's serial step leaves: its failures, the steps not attempted, the session whose last batch it awaits. */
interface StopDone {
  failures: DebugFailure[];
  notAttempted: readonly string[];
  ending?: Open;
}

/** The AMDP session of the one-request path: its two connections and the ids `start` answered. */
interface OnceAmdp {
  events: IAbapConnection;
  commands: IAbapConnection;
  onEvents: AmdpDebuggerT;
  onCommands: AmdpDebuggerT;
  mainId: string;
  hanaSession: string;
  /** The stop request was answered ok. */
  stopped: boolean;
  /**
   * The ledger of the debuggees at a break: each with the place, in the
   * order the events arrived, of the break that holds it. Written by every
   * event read's answer as it arrives; a step or a delete SAP accepted
   * takes a debuggee out unless a break of it arrived after the request
   * was sent. A run's cleanup deletes what is in it.
   */
  suspended: Map<string, number>;
  /** Counts the events its reads answered. */
  arrived: number;
  /** The event reads sent and not yet answered, each settled once the ledger read its answer. */
  reads: Set<Promise<void>>;
}

const bodyOf = (a: IAdtResponse<string | void>): string =>
  a.ok ? String(a.getResult().value ?? '') : '';
const messageOf = (a: IAdtResponse<string | void>): string =>
  a.ok ? '' : failureText(a.getError());
const thrown = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** A debug error that carries the method's error as it is, with its step. */
const failedAt = <E extends Error>(
  error: E,
  a: IAdtResponse<string | void>,
  step: string,
): E =>
  a.ok || isFromThrow(a.getError())
    ? error
    : carryingFailure(error, a.getError(), step);
/** The frame a start or a command answers, as the library's reading keeps it. */
type Wire = Partial<Pick<IAdtWireResponse, 'headers' | 'data'>>;
const wireOf = (a: IAdtResponse<IAdtWireResponse>): Wire =>
  (a.ok ? a.getResult().value : undefined) ?? {};

export class AmdpSession<O = HandlerContext> {
  private readonly serial = new Serial();
  private origin?: O;
  private open?: Open | undefined;
  private closing?: Open | undefined; // retired, its cleanup not finished
  private debuggeeId?: string | undefined;
  private breaks = 0; // counts ON_BREAK, to tell a break that came during a step
  private ends = 0;
  /** The session's end began (`endWaits`): no stop waits for a debuggee any more. */
  private sessionEnding = false; // counts ON_WARNING, ON_EXECUTION_END and STOP: a debuggee's cancel or release has finished
  private queue: AmdpEvent[] = [];
  private readonly syncs = new Map<string, AmdpEvent>(); // SYNC_BREAKPOINTS by request id, apart from the queue
  private readonly abandoned = new Set<string>(); // syncs no call waits for any more
  private notices: AmdpState[] = [];
  private failure?: string | undefined;
  /** The failed event read behind `failure`: the method's error, and what was not undone. */
  private failedRead?:
    | {
        error?: IAdtError;
        thrown?: DebugFailure;
        failures: DebugFailure[];
      }
    | undefined;
  private cleanupFailures: DebugFailure[] = [];
  /** Runs in flight, each its own token: stop() forgets them all, so a late end changes nothing. */
  private readonly runs = new Set<{ connection?: IAbapConnection }>();
  private readonly waiters = new Set<() => void>();
  private readonly closedConnections = new WeakSet<object>();
  /** Connections whose work is done but whose close threw: the next stop closes them. */
  private readonly unclosed = new Set<IAbapConnection>();
  private changed?: () => void;

  /** A script run's session (`AmdpSessionOptions.runOwned`). */
  private readonly runOwned: boolean;
  /** The debuggee a stop cancelled last, and what its end is counted from: on a run's session a later stop of the same AMDP session waits for that end too. */
  private cancelPending?:
    | { open: Open; debuggee: string; endsBefore: number }
    | undefined;
  /**
   * A run's session: the one-request sessions a restart retired with a
   * debuggee still at a break. Their connections stay open (`retiredOnce`),
   * and the cleanup — or an end, before its logoffs — deletes each debuggee
   * on its own session's commands connection.
   */
  private readonly retiredSuspended = new Set<OnceAmdp>();

  constructor(
    private readonly ports: AmdpSessionPorts<O>,
    options: AmdpSessionOptions = {},
  ) {
    this.runOwned = options.runOwned === true;
  }
  bind(origin: O): this {
    this.origin = origin;
    return this;
  }
  observe(onChange: () => void): void {
    this.changed = onChange;
  }

  // --- plumbing -------------------------------------------------------------
  private requireOrigin(): O {
    if (this.origin === undefined)
      throw new DebugStateError('the debugger has no connection yet');
    return this.origin;
  }

  /** The header port of the bound origin's system, as the ports name it. */
  private headersContext(): AdtHeadersContext {
    if (this.origin === undefined || this.ports.headersOf === undefined) {
      return {};
    }
    return this.ports.headersOf(this.origin);
  }
  private requireOpen(): Open {
    if (!this.open)
      throw new DebugStateError('no AMDP debug session is running');
    return this.open;
  }
  private requireDebuggee(): string {
    if (!this.debuggeeId)
      throw new DebugStateError('no AMDP debuggee is stopped');
    return this.debuggeeId;
  }
  private notify(): void {
    for (const w of [...this.waiters]) w();
    this.changed?.();
  }
  /** Every change goes through here: one at a time, and observers hear of it afterwards — whatever it did. */
  private mutate<T>(work: () => Promise<T>): Promise<T> {
    return this.serial.run(async () => {
      try {
        return await work();
      } finally {
        this.notify();
      }
    });
  }
  /** Closes once; a port that throws leaves the connection unmarked, so a later cleanup tries again. */
  private async close(c: IAbapConnection | undefined): Promise<void> {
    if (!c || this.closedConnections.has(c)) return;
    await this.ports.closeConnection(c);
    this.closedConnections.add(c);
  }
  /** A close that throws keeps the connection for the next stop and is named. */
  private async closeOrKeep(
    c: IAbapConnection | undefined,
    what: string,
    failures: DebugFailure[],
  ): Promise<void> {
    if (!c) return;
    try {
      await this.close(c);
      this.unclosed.delete(c);
    } catch (e) {
      this.unclosed.add(c);
      failures.push(thrownFailure(e, `close ${what}`));
    }
  }
  /** Inside the serial: the session is no longer the running one; its cleanup is owed. */
  private retire(open: Open): void {
    if (this.debuggeeId && !open.released.has(this.debuggeeId))
      open.unreleased.add(this.debuggeeId);
    open.stopping = true;
    if (this.open === open) this.open = undefined;
    this.closing = open;
    this.debuggeeId = undefined;
    this.syncs.clear();
  }

  // --- start -------------------------------------------------------------------
  start(options: {
    stopExisting: boolean;
    breakpoints: AmdpBreakpoint[];
    run?: RunTarget | undefined;
  }): Promise<{ mainId: string; breakpoints: AmdpBreakpointState[] }> {
    return this.mutate(async () => {
      if (this.open || this.closing)
        throw new DebugStateError(
          'an AMDP debug session is already running for this debug session',
        );
      const origin = this.requireOrigin();
      this.sessionEnding = false; // a new session: its stop waits again
      const user = (await this.ports.requestUser(origin)).toUpperCase();
      // Until the session is recorded as ours, whatever was opened is closed on any failure.
      let events: IAbapConnection | undefined;
      let commands: IAbapConnection | undefined;
      let open: Open;
      try {
        events = await this.ports.openConnection(origin);
        commands = await this.ports.openConnection(origin);
        const onEvents = this.ports.amdpDebugger(events);
        const onCommands = this.ports.amdpDebugger(commands);
        const started = await onEvents.start(user, {
          stopExisting: options.stopExisting,
        });
        if (!started.ok) {
          throw failedAt(
            new DebugListenerError(messageOf(started)),
            started,
            'start',
          );
        }
        const { mainId, hanaSession } = readAmdpStart(wireOf(started));
        if (!mainId)
          throw new DebugListenerError(
            'the AMDP debugger started without naming its session',
          );
        open = {
          events,
          commands,
          onEvents,
          onCommands,
          mainId,
          hanaSession,
          stopping: false,
          released: new Set(),
          unreleased: new Set(),
          cleared: false,
          stopped: false,
          readDone: false,
          failureReported: false,
        };
      } catch (error) {
        const failures: DebugFailure[] = [];
        await this.closeOrKeep(events, "the events' connection", failures);
        await this.closeOrKeep(commands, "the commands' connection", failures);
        throw withNotUndone(error, failures);
      }
      this.open = open;
      this.failure = undefined;
      this.cleanupFailures = [];
      void this.readLoop(open);
      try {
        const states = await this.sync(open, options.breakpoints);
        if (options.run) this.startRun(options.run);
        return { mainId: open.mainId, breakpoints: states };
      } catch (error) {
        // A start that fails leaves no session: the same retained cleanup as a stop;
        // what it could not undo is named in the error and kept for the next stop.
        this.retire(open);
        const failures = await this.finishClosing(open, []);
        this.cleanupFailures = failures;
        throw withNotUndone(error, failures);
      }
    });
  }

  /** Sends a sync and waits, inside this call, for its own SYNC_BREAKPOINTS. */
  private async sync(
    open: Open,
    list: AmdpBreakpoint[],
  ): Promise<AmdpBreakpointState[]> {
    const breakpoints = list.map((b) => ({
      clientId: randomUUID(),
      uri: lineUriOf(
        { object_type: AMDP_LABEL, object_name: b.class_name },
        b.line,
      ),
    }));
    const answer = await open.onCommands.syncBreakpoints(
      open.mainId,
      breakpoints,
    );
    if (!answer.ok) {
      throw failedAt(
        new DebugRequestError(messageOf(answer)),
        answer,
        'set breakpoints',
      );
    }
    const requestId = locationId(wireOf(answer));
    if (!requestId)
      throw new DebugRequestError(
        'the breakpoints were sent but the answer named no request to confirm them by',
      );
    const settled = () =>
      this.syncs.has(requestId) ||
      this.open !== open ||
      open.readFailed !== undefined;
    if (!settled()) {
      await new Promise<void>((resolve) => {
        const done = () => {
          if (!settled()) return;
          clearTimeout(timer);
          this.waiters.delete(done);
          resolve();
        };
        // The brief's explicit bound for a call that waits on the system, not a session timeout.
        const timer = setTimeout(() => {
          this.waiters.delete(done);
          resolve();
        }, WAIT_MAX_SECONDS * 1000);
        this.waiters.add(done);
      });
    }
    const event = this.syncs.get(requestId);
    this.syncs.delete(requestId);
    if (event) return event.breakpoints;
    if (open.readFailed !== undefined) {
      open.failureReported = true;
      const failed = new DebugListenerError(open.readFailed);
      if (open.readFailedWith !== undefined)
        throw carryingFailure(failed, open.readFailedWith, 'read events');
      if (open.readThrown !== undefined)
        throw carryingPayload(failed, open.readThrown);
      throw failed;
    }
    this.abandoned.add(requestId); // a late confirmation is dropped, not kept
    throw new DebugRequestError(
      'the breakpoints were sent but the system did not confirm them within this call; nothing was run',
    );
  }

  // --- the event read -----------------------------------------------------------
  /** Takes a batch of a running session — synchronous, so it lands even while a command is in the serial. */
  private take(events: AmdpEvent[]): void {
    for (const e of events) {
      if (e.kind === 'SYNC_BREAKPOINTS') {
        if (this.abandoned.delete(e.requestId)) continue;
        this.syncs.set(e.requestId, e);
        continue;
      }
      if (e.kind === 'ON_BREAK') {
        this.debuggeeId = e.debuggeeId;
        this.breaks++;
      }
      if (e.kind === 'ON_EXECUTION_END' && e.debuggeeId === this.debuggeeId)
        this.debuggeeId = undefined;
      if (
        e.kind === 'ON_WARNING' ||
        e.kind === 'ON_EXECUTION_END' ||
        e.kind === 'STOP'
      )
        this.ends++;
      this.queue.push(e);
    }
  }

  /** Never rejects: whatever throws in it becomes the session's failure, reported by the next wait. */
  private async readLoop(open: Open): Promise<void> {
    try {
      for (;;) {
        const answer = await open.onEvents
          .getEvents(open.mainId)
          .catch(asFailure);
        let events: AmdpEvent[] = [];
        let failed = answer.ok ? undefined : messageOf(answer);
        if (answer.ok) {
          try {
            events = readAmdpEvents(bodyOf(answer));
          } catch (e) {
            failed = `the events could not be read: ${thrown(e)}`;
          }
        }
        const current = !open.stopping && this.open === open;
        if (current && failed === undefined) {
          this.take(events);
          this.notify();
          continue;
        }
        if (current && failed !== undefined) {
          open.readFailed = failed;
          if (!answer.ok && !isFromThrow(answer.getError()))
            open.readFailedWith = answer.getError();
          else if (!answer.ok)
            open.readThrown = failedEntry(answer, 'read events');
          this.notify(); // a sync waiting in the serial hears it now, not after its bound
        }
        await this.lastBatch(open, events);
        return;
      }
    } catch (error) {
      // Thrown outside an answer (the ask itself, an observer): the same end as a failed read.
      // A stale loop changes nothing.
      const message = `the event read failed: ${thrown(error)}`;
      if (!open.stopping && this.open === open) {
        if (open.readFailed === undefined)
          open.readThrown = thrownFailure(error, 'read events');
        open.readFailed ??= message;
      }
      try {
        await this.lastBatch(open, []);
      } catch {
        if (this.open === open || this.closing === open) {
          open.readDone = true;
          this.failure ??= open.readFailed ?? message;
        }
        open.lastBatchFailures ??= []; // the failure is the next wait's
        this.notify(); // a stop waiting for this read's end hears it
      }
    }
  }

  /**
   * The read loop's last turn, in the serial. A session still running failed: it is
   * retired through the same retained cleanup as a stop, and its failure, with what
   * that cleanup could not undo, is what the next wait throws. A retired one: this
   * batch is its last; it releases a break it carries and closes what is left.
   */
  private lastBatch(open: Open, events: AmdpEvent[]): Promise<void> {
    return this.mutate(async () => {
      open.readDone = true;
      const failedHere = !open.stopping && this.open === open;
      if (failedHere) this.retire(open);
      const owed = this.closing === open;
      const failures = owed ? await this.finishClosing(open, events) : [];
      if (owed) this.cleanupFailures = failures;
      if (failedHere && !open.failureReported) {
        this.failure = `${open.readFailed ?? 'the event read failed'}${
          failures.length ? `; not undone: ${describeFailures(failures)}` : ''
        }`;
        this.failedRead =
          open.readFailedWith !== undefined
            ? { error: open.readFailedWith, failures }
            : open.readThrown !== undefined
              ? { thrown: open.readThrown, failures }
              : undefined;
      }
      // Last: a stop waiting for this batch returns only now, with what it could not undo.
      open.lastBatchFailures = failures;
    });
  }

  /**
   * Inside the serial: release every break known to be suspended — the last
   * batch's and any kept from a failed attempt — clear the breakpoints and stop
   * the session where that was not answered yet, and close both sessions once
   * the read loop is done and nothing is left. Nothing already accepted is
   * sent again. What fails stays in `closing` for the next stop(). Never
   * throws: it answers what it could not undo.
   */
  private async finishClosing(
    open: Open,
    lastBatch: AmdpEvent[],
  ): Promise<DebugFailure[]> {
    if (this.closing !== open) return [];
    for (const e of lastBatch)
      if (e.kind === 'ON_BREAK' && !open.released.has(e.debuggeeId))
        open.unreleased.add(e.debuggeeId);
    const failures: DebugFailure[] = [];
    // A credential failure stops it: no request after it is sent — each would
    // ask the credential again — and each step left is named, kept for the
    // next stop.
    const notAttempted: string[] = [];
    open.notAttempted = notAttempted;
    const skipped = (step: string): boolean => {
      if (credentialRefusalIn(failures) === undefined) return false;
      notAttempted.push(step);
      return true;
    };
    if (!open.cleared) {
      const cleared = await open.onCommands
        .syncBreakpoints(open.mainId, [])
        .catch(asFailure);
      if (cleared.ok) open.cleared = true;
      else if (spentBy(cleared.getError())) return this.dropSpent(open);
      else failures.push(failedEntry(cleared, 'clear breakpoints'));
    }
    for (const id of [...open.unreleased]) {
      if (skipped(`release debuggee ${id}`)) continue;
      const released = await open.onCommands
        .deleteDebuggee(open.mainId, id)
        .catch(asFailure);
      if (released.ok) {
        open.unreleased.delete(id);
        open.released.add(id);
      } else if (spentBy(released.getError())) return this.dropSpent(open);
      else failures.push(failedEntry(released, `release debuggee ${id}`));
    }
    if (!open.stopped && !skipped('stop')) {
      const stopped = await open.onCommands.stop(open.mainId).catch(asFailure);
      if (stopped.ok) open.stopped = true;
      else if (spentBy(stopped.getError())) return this.dropSpent(open);
      else failures.push(failedEntry(stopped, 'stop'));
    }
    // A stopped session owes no breakpoint clear: SAP removes a breakpoint
    // left behind on its own. A refused clear is answered, and nothing is
    // kept open for it.
    if (open.stopped) open.cleared = true;
    const owed = failures.filter((f) => f.step !== 'clear breakpoints');
    if (owed.length || !open.readDone) return failures; // kept: retried by stop(), or finished by the read loop
    // Done with the session; a connection whose close throws stays in `unclosed` for the next stop.
    this.closing = undefined;
    await this.closeOrKeep(open.events, "the events' connection", failures);
    await this.closeOrKeep(open.commands, "the commands' connection", failures);
    return failures;
  }

  // --- commands ------------------------------------------------------------------
  setBreakpoints(
    list: AmdpBreakpoint[],
  ): Promise<DebugView<AmdpBreakpointState[]>> {
    return this.mutate(async () => {
      const states = await this.sync(this.requireOpen(), list);
      return { value: states, raw: JSON.stringify(states) };
    });
  }

  async wait(holdSeconds = 10): Promise<AmdpState> {
    const ms = Math.min(Math.max(holdSeconds, 0), WAIT_MAX_SECONDS) * 1000;
    const ready = () =>
      this.failure !== undefined ||
      this.queue.length > 0 ||
      this.notices.length > 0 ||
      !this.open;
    if (!ready() && ms > 0) {
      await new Promise<void>((resolve) => {
        const finish = () => {
          clearTimeout(timer);
          this.waiters.delete(done);
          resolve();
        };
        const done = () => {
          if (ready()) finish();
        };
        const timer = setTimeout(finish, ms);
        this.waiters.add(done);
      });
    }
    if (this.failure !== undefined) {
      const message = this.failure;
      const read = this.failedRead;
      this.failure = undefined;
      this.failedRead = undefined;
      this.changed?.(); // consuming it may leave nothing held
      const failed = new DebugListenerError(message);
      if (read === undefined) throw failed;
      if (read.error !== undefined)
        carryingFailure(failed, read.error, 'read events');
      else if (read.thrown !== undefined) carryingPayload(failed, read.thrown);
      if (read.failures.length > 0) {
        noteLeftBehind(failed, {
          message: 'not undone',
          failures: read.failures,
        });
      }
      throw failed;
    }
    if (this.queue.length) {
      const events = this.queue.splice(0);
      this.changed?.();
      return { state: 'event', events };
    }
    const notice = this.notices.shift();
    if (notice) {
      this.changed?.();
      return notice;
    }
    return this.open ? { state: 'waiting' } : { state: 'idle' };
  }

  step(step: 'over' | 'continue'): Promise<DebugView<string>> {
    return this.mutate(async () => {
      const open = this.requireOpen();
      const debuggee = this.requireDebuggee();
      const breaksBefore = this.breaks;
      const answer = await open.onCommands.step(open.mainId, debuggee, step);
      if (!answer.ok) {
        throw failedAt(
          new DebugRequestError(messageOf(answer)),
          answer,
          'step',
        );
      }
      // Moving until the next ON_BREAK — unless one already arrived while the step was answered.
      if (this.breaks === breaksBefore) this.debuggeeId = undefined;
      return { value: 'moving', raw: '' };
    });
  }

  getTable(
    variable: string,
    query: string | undefined,
    rowNumber: number,
  ): Promise<
    DebugView<{ rows: Array<Record<string, string>>; columns: string[] }>
  > {
    return this.mutate(async () => {
      const open = this.requireOpen();
      const answer = await withAdtHeaders(
        this.headersContext(),
        'amdpDebugger.getDataPreview',
        (headers) =>
          open.onCommands.getDataPreview({
            sessionId: open.hanaSession,
            debuggerId: open.mainId,
            debuggeeId: this.requireDebuggee(),
            variableName: variable.toUpperCase(),
            rowNumber,
            ...(query ? { query } : {}),
            headers,
          }),
      );
      if (!answer.ok) {
        throw failedAt(
          new DebugRequestError(messageOf(answer)),
          answer,
          'read table',
        );
      }
      const raw = bodyOf(answer);
      return { value: readAmdpPreview(raw), raw };
    });
  }

  cancel(): Promise<void> {
    return this.mutate(async () => {
      const open = this.requireOpen();
      const debuggee = this.requireDebuggee();
      const answer = await open.onCommands.deleteDebuggee(
        open.mainId,
        debuggee,
      );
      if (!answer.ok) {
        throw failedAt(
          new DebugRequestError(messageOf(answer)),
          answer,
          'cancel',
        );
      }
      open.released.add(debuggee);
      this.debuggeeId = undefined;
    });
  }

  // --- the debugger batch (spec §7) ---------------------------------------------
  /**
   * Whether the session stands at a break the debugger batch can work on:
   * the running session with a stopped debuggee, or a running one-request
   * session (its debuggee is named by each call).
   */
  atBreak(): boolean {
    return (
      (!!this.open && !this.open.stopping && this.debuggeeId !== undefined) ||
      (!!this.once && !this.once.stopped)
    );
  }

  /**
   * The debugger batch of the break: an `AdtBatchConnection` with endpoint
   * `debugger` over the session's command connection, whose envelope goes
   * out on it. Sends nothing; refused with no break.
   */
  openBatch(
    options: {
      logger?: ILogger;
      /** What the batch's envelopes go out through, placed over the connection (the envelope watch). */
      through?: (connection: IAbapConnection) => IAbapConnection;
    } = {},
  ): AdtBatchConnection {
    const commands =
      this.open && !this.open.stopping && this.debuggeeId !== undefined
        ? this.open.commands
        : this.once && !this.once.stopped
          ? this.once.commands
          : undefined;
    if (commands === undefined)
      throw new DebugStateError('no AMDP debuggee is stopped');
    return new AdtBatchConnection(options.through?.(commands) ?? commands, {
      endpoint: 'debugger',
      ...(options.logger !== undefined ? { logger: options.logger } : {}),
    });
  }

  /**
   * The batch path: each `record…` checks there is a break and sends its one
   * request on a fresh AMDP debugger over `recorder` — a per-call recorder of
   * the debugger batch — so the request is recorded and its answer comes
   * when the batch is sent. It runs outside the serial: the second recorded
   * call records while the first waits for its answer. The session's state
   * stays as it is, whatever the answer says; the next event read tells it.
   */
  private batchSession(recorder: IAbapConnection): {
    open: Open;
    debuggee: string;
    dbg: AmdpDebuggerT;
  } {
    const open = this.requireOpen();
    const debuggee = this.requireDebuggee();
    return { open, debuggee, dbg: this.ports.amdpDebugger(recorder) };
  }
  private batchOnce(recorder: IAbapConnection): {
    once: OnceAmdp;
    dbg: AmdpDebuggerT;
  } {
    return {
      once: this.requireOnce(),
      dbg: this.ports.amdpDebugger(recorder),
    };
  }
  /** Batch path: the stopped debuggee steps over or continues. */
  async recordStep(
    recorder: IAbapConnection,
    step: 'over' | 'continue',
  ): Promise<DebugView<string>> {
    const { open, debuggee, dbg } = this.batchSession(recorder);
    const answer = await dbg.step(open.mainId, debuggee, step);
    if (!answer.ok)
      throw failedAt(new DebugRequestError(messageOf(answer)), answer, 'step');
    return { value: 'moving', raw: '' };
  }
  /**
   * Batch path: the rows of a table variable at the break, as many as asked.
   * SAP requires the count: a request without one is refused `400`, SY 530
   * (on premise and on the cloud, measured 2026-11-30).
   */
  async recordTable(
    recorder: IAbapConnection,
    variable: string,
    query: string | undefined,
    rowNumber: number,
  ): Promise<
    DebugView<{ rows: Array<Record<string, string>>; columns: string[] }>
  > {
    const { open, debuggee, dbg } = this.batchSession(recorder);
    const answer = await withAdtHeaders(
      this.headersContext(),
      'amdpDebugger.getDataPreview',
      (headers) =>
        dbg.getDataPreview({
          sessionId: open.hanaSession,
          debuggerId: open.mainId,
          debuggeeId: debuggee,
          variableName: variable.toUpperCase(),
          rowNumber,
          ...(query ? { query } : {}),
          headers,
        }),
    );
    if (!answer.ok)
      throw failedAt(
        new DebugRequestError(messageOf(answer)),
        answer,
        'read table',
      );
    const raw = bodyOf(answer);
    return { value: readAmdpPreview(raw), raw };
  }
  /** Batch path, one-request session: `debuggeeId` steps over or continues; SAP answers the request id. */
  async recordStepOnce(
    recorder: IAbapConnection,
    debuggeeId: string,
    step: 'over' | 'continue',
  ): Promise<DebugView<{ requestId: string }>> {
    const { once, dbg } = this.batchOnce(recorder);
    const answer = await dbg.step(once.mainId, debuggeeId, step);
    if (!answer.ok)
      throw failedAt(new DebugRequestError(messageOf(answer)), answer, 'step');
    const value = { requestId: locationId(wireOf(answer)) };
    return { value, raw: JSON.stringify(value) };
  }
  /** Batch path, one-request session: the rows of a table variable of `debuggeeId`. */
  async recordDataPreviewOnce(
    recorder: IAbapConnection,
    options: {
      debuggeeId: string;
      variable: string;
      query?: string;
      rowNumber: number;
    },
  ): Promise<
    DebugView<{ rows: Array<Record<string, string>>; columns: string[] }>
  > {
    const { once, dbg } = this.batchOnce(recorder);
    const answer = await withAdtHeaders(
      this.headersContext(),
      'amdpDebugger.getDataPreview',
      (headers) =>
        dbg.getDataPreview({
          sessionId: once.hanaSession,
          debuggerId: once.mainId,
          debuggeeId: options.debuggeeId,
          variableName: options.variable.toUpperCase(),
          rowNumber: options.rowNumber,
          ...(options.query ? { query: options.query } : {}),
          headers,
        }),
    );
    if (!answer.ok)
      throw failedAt(
        new DebugRequestError(messageOf(answer)),
        answer,
        'read table',
      );
    const raw = bodyOf(answer);
    return { value: readAmdpPreview(raw), raw };
  }

  // --- one request per call (the compact debugger) -----------------------------
  /**
   * Each method below sends exactly one `AmdpDebugger` request and answers what
   * SAP answered, read; no event read runs in the background and no command
   * waits for its confirmation event. The two connections are opened by
   * `startOnce` (an open sends nothing) and closed by the cleanup.
   */
  private once?: OnceAmdp | undefined;
  /** Connections of an earlier one-request session: the cleanup closes them. */
  private readonly retiredOnce = new Set<IAbapConnection>();

  private requireOnce(): OnceAmdp {
    if (!this.once || this.once.stopped)
      throw new DebugStateError('no AMDP debug session is running');
    return this.once;
  }

  /** One request: the AMDP debugger started for the connected user; its session id and HANA session. */
  startOnce(
    stopExisting: boolean,
  ): Promise<DebugView<{ mainId: string; hanaSession: string }>> {
    return this.mutate(async () => {
      if (this.open || this.closing || (this.once && !this.once.stopped))
        throw new DebugStateError(
          'an AMDP debug session is already running for this debug session',
        );
      const origin = this.requireOrigin();
      const user = (await this.ports.requestUser(origin)).toUpperCase();
      if (this.once) {
        if (this.runOwned && this.once.suspended.size > 0)
          this.retiredSuspended.add(this.once);
        this.retiredOnce.add(this.once.events);
        this.retiredOnce.add(this.once.commands);
        this.once = undefined;
      }
      const events = await this.ports.openConnection(origin);
      this.retiredOnce.add(events);
      const commands = await this.ports.openConnection(origin);
      this.retiredOnce.add(commands);
      const onEvents = this.ports.amdpDebugger(events);
      const answer = await onEvents.start(user, { stopExisting });
      if (!answer.ok)
        throw failedAt(
          new DebugListenerError(messageOf(answer)),
          answer,
          'start',
        );
      const { mainId, hanaSession } = readAmdpStart(wireOf(answer));
      if (!mainId)
        throw new DebugListenerError(
          'the AMDP debugger started without naming its session',
        );
      this.retiredOnce.delete(events);
      this.retiredOnce.delete(commands);
      this.once = {
        events,
        commands,
        onEvents,
        onCommands: this.ports.amdpDebugger(commands),
        mainId,
        hanaSession,
        stopped: false,
        suspended: new Map(),
        arrived: 0,
        reads: new Set(),
      };
      return {
        value: { mainId, hanaSession },
        raw: JSON.stringify({ mainId, hanaSession }),
      };
    });
  }

  /**
   * One request: the events SAP answers on the events connection. It runs
   * outside the serial, so the commands go on while it holds.
   */
  async getEventsOnce(): Promise<DebugView<AmdpEvent[]>> {
    const once = await this.mutate(async () => this.requireOnce());
    try {
      const sent = once.onEvents.getEvents(once.mainId);
      // The ledger reads the answer first, in arrival order, whoever waits.
      const read: Promise<void> = sent.then(
        (answer) => {
          once.reads.delete(read);
          if (!answer.ok) return;
          for (const event of readAmdpEvents(bodyOf(answer))) {
            if (!event.debuggeeId) continue;
            once.arrived += 1;
            // A break holds its debuggee; any other event of a debuggee
            // says it moved on or ended.
            if (event.kind === 'ON_BREAK')
              once.suspended.set(event.debuggeeId, once.arrived);
            else once.suspended.delete(event.debuggeeId);
          }
        },
        () => {
          once.reads.delete(read);
        },
      );
      once.reads.add(read);
      await read;
      const answer = await sent;
      if (!answer.ok)
        throw failedAt(
          new DebugRequestError(messageOf(answer)),
          answer,
          'read events',
        );
      const raw = bodyOf(answer);
      return { value: readAmdpEvents(raw), raw };
    } finally {
      this.notify();
    }
  }

  /** One request: the breakpoints replaced; SAP answers the request id its SYNC_BREAKPOINTS event names. */
  syncBreakpointsOnce(list: AmdpBreakpoint[]): Promise<
    DebugView<{
      requestId: string;
      breakpoints: Array<{ clientId: string; uri: string }>;
    }>
  > {
    return this.mutate(async () => {
      const once = this.requireOnce();
      const breakpoints = list.map((b) => ({
        clientId: randomUUID(),
        uri: lineUriOf(
          { object_type: AMDP_LABEL, object_name: b.class_name },
          b.line,
        ),
      }));
      const answer = await once.onCommands.syncBreakpoints(
        once.mainId,
        breakpoints,
      );
      if (!answer.ok)
        throw failedAt(
          new DebugRequestError(messageOf(answer)),
          answer,
          'sync breakpoints',
        );
      const value = { requestId: locationId(wireOf(answer)), breakpoints };
      return { value, raw: JSON.stringify(value) };
    });
  }

  /** One request: the stopped debuggee steps over or continues; SAP answers the request id. */
  stepOnce(
    debuggeeId: string,
    step: 'over' | 'continue',
  ): Promise<DebugView<{ requestId: string }>> {
    return this.moved('step', debuggeeId, (once) =>
      once.onCommands.step(once.mainId, debuggeeId, step),
    );
  }

  /** One request: the debuggee deleted — its execution cancelled. */
  deleteDebuggeeOnce(
    debuggeeId: string,
  ): Promise<DebugView<{ requestId: string }>> {
    return this.moved('delete debuggee', debuggeeId, (once) =>
      once.onCommands.deleteDebuggee(once.mainId, debuggeeId),
    );
  }

  /**
   * A command that moves `debuggeeId` off its break (a step, a delete): once
   * SAP accepted it the debuggee leaves the ledger — unless a break of that
   * debuggee arrived after the request was sent, which holds it again.
   */
  private moved(
    step: string,
    debuggeeId: string,
    send: (once: OnceAmdp) => Promise<IAdtResponse<IAdtWireResponse>>,
  ): Promise<DebugView<{ requestId: string }>> {
    let sentAt = 0;
    return this.command(
      step,
      (once) => {
        sentAt = once.arrived;
        return send(once);
      },
      (once) => {
        if ((once.suspended.get(debuggeeId) ?? 0) <= sentAt)
          once.suspended.delete(debuggeeId);
      },
    );
  }

  /** One request: the AMDP session stopped. */
  stopOnce(): Promise<DebugView<{ requestId: string }>> {
    return this.mutate(async () => {
      const once = this.requireOnce();
      const answer = await once.onCommands.stop(once.mainId);
      // The commands connection spent: the AMDP debug session went with its
      // SAP session. The answer stays as it came; the session goes with it,
      // both connections dropped without a request, so nothing more is sent.
      if (!answer.ok && spentBy(answer.getError())) {
        this.once = undefined;
        this.ports.dropConnection(once.commands);
        this.ports.dropConnection(once.events);
      }
      if (!answer.ok)
        throw failedAt(
          new DebugRequestError(messageOf(answer)),
          answer,
          'stop',
        );
      once.stopped = true;
      const value = { requestId: locationId(wireOf(answer)) };
      return { value, raw: JSON.stringify(value) };
    });
  }

  /** One request: the rows of a table variable of the stopped debuggee. */
  getDataPreviewOnce(options: {
    debuggeeId: string;
    variable: string;
    query?: string;
    rowNumber: number;
  }): Promise<
    DebugView<{ rows: Array<Record<string, string>>; columns: string[] }>
  > {
    return this.mutate(async () => {
      const once = this.requireOnce();
      const answer = await withAdtHeaders(
        this.headersContext(),
        'amdpDebugger.getDataPreview',
        (headers) =>
          once.onCommands.getDataPreview({
            sessionId: once.hanaSession,
            debuggerId: once.mainId,
            debuggeeId: options.debuggeeId,
            variableName: options.variable.toUpperCase(),
            rowNumber: options.rowNumber,
            ...(options.query ? { query: options.query } : {}),
            headers,
          }),
      );
      if (!answer.ok)
        throw failedAt(
          new DebugRequestError(messageOf(answer)),
          answer,
          'read table',
        );
      const raw = bodyOf(answer);
      return { value: readAmdpPreview(raw), raw };
    });
  }

  private command(
    step: string,
    send: (once: OnceAmdp) => Promise<IAdtResponse<IAdtWireResponse>>,
    accepted?: (once: OnceAmdp) => void,
  ): Promise<DebugView<{ requestId: string }>> {
    return this.mutate(async () => {
      const once = this.requireOnce();
      const answer = await send(once);
      if (!answer.ok)
        throw failedAt(new DebugRequestError(messageOf(answer)), answer, step);
      accepted?.(once);
      const value = { requestId: locationId(wireOf(answer)) };
      return { value, raw: JSON.stringify(value) };
    });
  }

  /** Inside stop: the one-request session stopped where it runs, its connections closed. */
  private async finishOnce(failures: DebugFailure[]): Promise<void> {
    await this.deleteRetiredSuspended(failures);
    const once = this.once;
    if (once) {
      const refused = new Set<string>();
      if (!once.stopped) {
        // A run's session: a debuggee left at a break is deleted first — a
        // stop alone leaves it held. A delete that fails is answered; the
        // stop is sent all the same: the session is ending.
        if (this.runOwned) await this.deleteSuspended(once, failures, refused);
        const stopped = await once.onCommands
          .stop(once.mainId)
          .catch(asFailure);
        if (stopped.ok) once.stopped = true;
        else if (spentBy(stopped.getError())) {
          // The commands connection spent: the AMDP debug session went with
          // its SAP session. Both connections are dropped without a request.
          this.once = undefined;
          this.ports.dropConnection(once.commands);
          this.ports.dropConnection(once.events);
          return this.closeRetiredOnce(failures);
        } else failures.push(failedEntry(stopped, 'stop'));
      }
      // A run's session, once the stop was accepted — this cleanup's, or the
      // script's own before it: the stop answers the event reads still
      // open, and a debuggee at a break then — one a read carried too late
      // for the deletes above, or one the script left there when it stopped
      // — is deleted now; what SAP refuses is a failure.
      if (once.stopped && this.runOwned) {
        await Promise.all([...once.reads]);
        await this.deleteSuspended(once, failures, refused);
      }
      this.once = undefined;
      this.retiredOnce.add(once.events);
      this.retiredOnce.add(once.commands);
    }
    await this.closeRetiredOnce(failures);
  }

  /**
   * A run's session: every debuggee in the ledger deleted, but those a
   * delete already failed for (`refused`); a delete that fails is answered.
   */
  private async deleteSuspended(
    once: OnceAmdp,
    failures: DebugFailure[],
    refused: Set<string>,
  ): Promise<void> {
    for (const debuggeeId of [...once.suspended.keys()]) {
      if (refused.has(debuggeeId)) continue;
      const deleted = await once.onCommands
        .deleteDebuggee(once.mainId, debuggeeId)
        .catch(asFailure);
      if (deleted.ok) once.suspended.delete(debuggeeId);
      else {
        refused.add(debuggeeId);
        failures.push(failedEntry(deleted, `delete debuggee ${debuggeeId}`));
      }
    }
  }

  /**
   * A run's session: the debuggees at a break of the sessions a restart
   * retired, each deleted on its own session; a delete that fails is
   * answered. Asked once: their connections close next.
   */
  private async deleteRetiredSuspended(
    failures: DebugFailure[],
  ): Promise<void> {
    for (const retired of [...this.retiredSuspended]) {
      this.retiredSuspended.delete(retired);
      await this.deleteSuspended(retired, failures, new Set());
    }
  }

  /** The one-request sessions' retired connections, each closed; a close that throws is kept. */
  private async closeRetiredOnce(failures: DebugFailure[]): Promise<void> {
    for (const c of [...this.retiredOnce]) {
      const before = failures.length;
      await this.closeOrKeep(c, 'a connection', failures);
      if (failures.length === before) this.retiredOnce.delete(c);
    }
  }

  /**
   * The end of the one-request path: one logoff per connection the AMDP
   * session opened — the events and the commands connection, the retired ones
   * — and nothing else: no stop, no breakpoint sync (a run's session first
   * deletes the debuggees it knows at a break). The logoff of both ends
   * the AMDP debug session (measured 2026-10-17). A close that throws keeps
   * its connection for a later end or stop, and is answered.
   */
  endOnce(): Promise<DebugView<{ ended: true; logoffs: number }>> {
    return this.mutate(async () => {
      const failures: DebugFailure[] = [];
      let logoffs = 0;
      const once = this.once;
      this.once = undefined;
      // A run's session: a debuggee known at a break is deleted while its
      // session's connections still stand — the logoffs below end the AMDP
      // session, and no later cleanup could reach it. A delete that fails
      // is answered.
      if (this.runOwned) {
        await this.deleteRetiredSuspended(failures);
        if (once) await this.deleteSuspended(once, failures, new Set());
      }
      const connections = [
        ...(once ? [once.events, once.commands] : []),
        ...this.retiredOnce,
        ...this.unclosed,
      ];
      this.retiredOnce.clear();
      for (const c of connections) {
        logoffs += 1;
        await this.closeOrKeep(c, 'a connection', failures);
      }
      this.cleanupFailures = failures;
      if (failures.length) throw new DebugCleanupError(failures);
      return { value: { ended: true, logoffs }, raw: '' };
    });
  }

  // --- lifecycle -------------------------------------------------------------
  /**
   * Releases a suspended debuggee, empties the breakpoints, stops the session.
   * A second call retries what a first left (`closing`, `unclosed`). The
   * connections close when the read loop's last batch has arrived and nothing
   * is left to undo. Never throws anything but DebugCleanupError.
   */
  async stop(): Promise<void> {
    // 1. In the serial: a debuggee at a break is cancelled. A refused cancel
    // sends no stop — a stop leaves a suspended debuggee where it stands —
    // unless the session is ending: the stop fails, and the session stays for
    // the next stop. With nothing to wait for, the whole stop is this one
    // serial step.
    const before: DebugFailure[] = [];
    const first = await this.mutate(
      async (): Promise<
        | { refused: true }
        | { done: StopDone }
        | { wait: { open: Open; debuggee: string; endsBefore: number } }
      > => {
        const cancelled = await this.cancelForStop(before);
        if (cancelled === 'refused') return { refused: true };
        if (cancelled === undefined)
          return { done: await this.stopLocked([...before]) };
        return { wait: cancelled };
      },
    );
    if ('refused' in first) {
      this.cleanupFailures = before;
      this.notify();
      throw new DebugCleanupError(before);
    }
    let done: StopDone;
    if ('wait' in first) {
      // 2. Outside the serial: the cancelled debuggee's end, so no other call
      // — a retried stop, a dispose — waits behind it.
      const target = first.wait;
      const ended = await this.waitDebuggeeEnd(target, before);
      // A run's call cut by the run's own stop before the debuggee ended:
      // nothing more is sent by it, and the session stays as it is for the
      // run's cleanup, whose stop waits for the same end.
      if (!ended && this.runOwned && currentRequestSignal()?.aborted === true) {
        this.cleanupFailures = before;
        this.notify();
        throw new DebugCleanupError(before);
      }
      // 3. In the serial: the stop and the cleanup of the session captured in
      // step 1 — none of a session started since, when another stop took it.
      done = await this.mutate(async () =>
        this.open === target.open || this.closing === target.open
          ? this.stopLocked([...before])
          : { failures: before, notAttempted: [] },
      );
    } else done = first.done;
    if (done.failures.length)
      throw new DebugCleanupError(done.failures, [], done.notAttempted);
    // Outside the serial: the read's last batch, and what it could not undo is this
    // stop's failure too — its own, not whatever a later call left in cleanupFailures.
    if (done.ending) {
      const failures = await this.lastBatchHandled(done.ending);
      if (failures.length)
        throw new DebugCleanupError(
          failures,
          [],
          done.ending.notAttempted ?? [],
        );
    }
  }

  /**
   * Inside the serial: the stop and the cleanup — owed closes, the
   * one-request session, the running session retired and its cleanup, the
   * runs' connections, what the session held. Never throws: answers the
   * failures, what was not attempted, and the session whose last batch the
   * stop then awaits outside the serial.
   */
  private async stopLocked(failures: DebugFailure[]): Promise<StopDone> {
    let ending: Open | undefined;
    let notAttempted: readonly string[] = [];
    try {
      for (const c of [...this.unclosed])
        await this.closeOrKeep(c, 'a connection', failures);
      await this.finishOnce(failures);
      if (this.open) this.retire(this.open);
      if (this.closing) {
        const open = this.closing;
        const stoppedBefore = open.stopped;
        failures.push(...(await this.finishClosing(open, [])));
        notAttempted = open.notAttempted ?? [];
        // Accepted in this call: the system answers the open read now, and the read loop
        // handles that answer as the last batch. This call waits for it outside the serial,
        // so a read that never answers holds this call only — never another call, a
        // retried stop, a dispose or a shutdown.
        if (!stoppedBefore && open.stopped && !open.readDone) ending = open;
      }
    } catch (error) {
      failures.push(thrownFailure(error, 'stop'));
    } finally {
      // A run's request is the one a suspended debuggee stands in: its logoff
      // would end that session. While a debuggee is still owed a release, the
      // runs stay for the stop that releases it; the instance's terminal close
      // and the process's logoffs close them whatever is held.
      const owesRelease = (this.closing?.unreleased.size ?? 0) > 0;
      const runs = owesRelease ? [] : [...this.runs];
      if (!owesRelease) this.runs.clear();
      for (const run of runs)
        await this.closeOrKeep(
          run.connection,
          "the run's connection",
          failures,
        );
      this.queue = [];
      this.notices = [];
      this.failure = undefined;
      this.syncs.clear();
      this.abandoned.clear();
      this.cleanupFailures = failures;
    }
    return { failures, notAttempted, ...(ending ? { ending } : {}) };
  }

  /**
   * A closing session whose commands connection is spent (the owner's
   * decision): the AMDP debug session went with its SAP session, and SAP's
   * logoff freed what it held. Nothing more is sent on it; both connections
   * are dropped without a request, and nothing is owed.
   */
  private dropSpent(open: Open): DebugFailure[] {
    if (this.closing === open) this.closing = undefined;
    open.stopped = true;
    open.cleared = true;
    open.unreleased.clear();
    open.readDone = true;
    this.ports.dropConnection(open.commands);
    this.ports.dropConnection(open.events);
    return [];
  }

  /**
   * Inside stop, before the session is retired: a debuggee standing at a
   * break is cancelled, and the stop waits until it has ended — the event
   * read reports `ON_WARNING`, `ON_EXECUTION_END` or `STOP`, and every run
   * in flight has returned — as Eclipse does. Measured on premise
   * (2026-10-19): a stop and logoffs sent while the cancel was still under
   * way left the AMDP debugger's ABAP sessions and their RFCs alive; sent
   * after it had finished, nothing stayed. No timer: the wait ends with the
   * debuggee, the session's failed read, or the stop call's own signal — and
   * then the answer says the debuggee had not ended. A cancel that is
   * refused is left to the retired session's cleanup, which sends it again
   * and names it.
   */
  /**
   * Inside the serial, step 1 of a stop: a debuggee standing at a break of
   * the running session is cancelled. Answers what the stop then waits for;
   * `refused` when the cancel was refused (its failure in `failures`) and the
   * session is not ending; nothing to wait for otherwise. A refused cancel at
   * the session's end is left to the retired session's cleanup, which sends
   * it once more and stops.
   */
  private async cancelForStop(
    failures: DebugFailure[],
  ): Promise<
    { open: Open; debuggee: string; endsBefore: number } | 'refused' | undefined
  > {
    const open = this.open;
    const debuggee = this.debuggeeId;
    if (!open || open.stopping) return undefined;
    if (debuggee === undefined) {
      // A run's session: a stop of the script's own cancelled the debuggee
      // and its end has not been reported — the run's cleanup, the stop
      // that follows, waits for that same end and sends no stop before it.
      // (The model's second stop goes on at once, as before: it is what
      // ends a stop whose debuggee never ends.)
      const pending = this.runOwned ? this.cancelPending : undefined;
      return pending !== undefined &&
        pending.open === open &&
        !(this.ends > pending.endsBefore && this.runs.size === 0)
        ? pending
        : undefined;
    }
    const endsBefore = this.ends;
    const cancelled = await open.onCommands
      .deleteDebuggee(open.mainId, debuggee)
      .catch(asFailure);
    if (!cancelled.ok) {
      // The commands connection spent: the AMDP debug session went with its
      // SAP session, so there is nothing to cancel or wait for. The session
      // is retired and dropped here, so nothing more is sent on it; the stop
      // goes on with what else it holds — whether the session is ending or
      // not.
      if (spentBy(cancelled.getError())) {
        this.retire(open);
        this.dropSpent(open);
        return undefined;
      }
      if (this.sessionEnding) return undefined;
      failures.push(failedEntry(cancelled, `release debuggee ${debuggee}`));
      return 'refused';
    }
    open.released.add(debuggee);
    if (this.debuggeeId === debuggee) this.debuggeeId = undefined;
    this.cancelPending = { open, debuggee, endsBefore };
    return this.cancelPending;
  }

  /**
   * Outside the serial, step 2 of a stop: the cancelled debuggee's end — the
   * event read reports `ON_WARNING`, `ON_EXECUTION_END` or `STOP`, and every
   * run in flight has returned — as Eclipse does. Measured on premise
   * (2026-10-19): a stop and logoffs sent while the cancel was still under
   * way left the AMDP debugger's ABAP sessions and their RFCs alive; sent
   * after it had finished, nothing stayed. No timer: the wait also ends when
   * the session is retired (another stop), its event read failed, the
   * session is ending (`endWaits`: dispose, the instance's close), or the
   * stop call's own signal aborts — and then the answer names the debuggee
   * that had not ended.
   */
  private async waitDebuggeeEnd(
    target: { open: Open; debuggee: string; endsBefore: number },
    failures: DebugFailure[],
  ): Promise<boolean> {
    const { open, debuggee, endsBefore } = target;
    const signal = currentRequestSignal();
    const debuggeeEnded = () => this.ends > endsBefore && this.runs.size === 0;
    const settled = () =>
      debuggeeEnded() ||
      this.open !== open ||
      open.stopping ||
      open.readFailed !== undefined ||
      this.sessionEnding ||
      signal?.aborted === true;
    await new Promise<void>((resolve) => {
      const check = () => {
        if (!settled()) return;
        this.waiters.delete(check);
        signal?.removeEventListener('abort', check);
        resolve();
      };
      this.waiters.add(check);
      signal?.addEventListener('abort', check);
      check();
    });
    if (debuggeeEnded()) return true;
    failures.push(
      thrownFailure(
        new Error(
          `the debuggee ${debuggee} had not ended when the stop was sent`,
        ),
        'wait for the debuggee to end',
      ),
    );
    return false;
  }

  /**
   * The session is ending (a dispose, the instance's close): a stop waiting
   * for a debuggee's end goes on at once, and a refused cancel no longer
   * holds the stop back. A new start waits again.
   */
  endWaits(): void {
    this.sessionEnding = true;
    this.notify();
  }

  /**
   * The read arriving is not enough: its last batch's release and close must have
   * finished and been recorded. Anything else that wakes the waiters meanwhile (a
   * run ending, a wait) changes nothing.
   */
  private lastBatchHandled(open: Open): Promise<DebugFailure[]> {
    return new Promise((resolve) => {
      const check = () => {
        const failures = open.lastBatchFailures;
        if (!failures) return;
        this.waiters.delete(check);
        resolve(failures);
      };
      this.waiters.add(check);
      check();
    });
  }

  /** Runs a target on a connection of its own; its outcome arrives through wait(). */
  /** Never rejects: a failed run or close becomes the run's outcome or an owed close. */
  startRun(target: RunTarget): void {
    const origin = this.requireOrigin();
    const run: { connection?: IAbapConnection } = {};
    this.runs.add(run);
    void (async () => {
      let connection: IAbapConnection | undefined;
      let outcome: RunOutcome;
      try {
        // A run is one request: a stateless session.
        connection = await this.ports.openConnection(origin, 'stateless');
        if (this.runs.has(run)) run.connection = connection;
        outcome = await this.ports.run(connection, target);
      } catch (error) {
        outcome = { ok: false, message: thrown(error) };
      }
      try {
        await this.close(connection);
        if (connection) this.unclosed.delete(connection);
      } catch {
        if (connection) this.unclosed.add(connection); // the next stop closes it
      }
      if (this.runs.delete(run)) {
        this.notices.push({
          state: 'ended',
          reason: 'run_finished',
          run: outcome,
        });
      }
      this.notify();
    })().catch(() => this.notify());
  }

  holdsState(): boolean {
    return (
      !!this.open ||
      !!this.closing ||
      this.queue.length > 0 ||
      this.notices.length > 0 ||
      this.runs.size > 0 ||
      this.failure !== undefined ||
      this.cleanupFailures.length > 0 ||
      this.unclosed.size > 0 ||
      !!this.once ||
      this.retiredOnce.size > 0
    );
  }

  /** Still finishing on its own: retired, the last event batch not yet arrived or its cleanup not yet done. */
  pending(): boolean {
    return !!this.closing && this.closing.lastBatchFailures === undefined;
  }

  /** What the last cleanup could not undo, each in the shape of every other failure. */
  failures(): DebugFailure[] {
    return [...this.cleanupFailures];
  }
}

/** The original error, with what could not be undone beside it, each as an entry. */
function withNotUndone(error: unknown, failures: DebugFailure[]): unknown {
  if (failures.length === 0) return error;
  const failed =
    error instanceof Error ? error : new DebugListenerError(thrown(error));
  leaveBehind(failed, { message: 'not undone', failures });
  failed.message = `${failed.message}; not undone: ${describeFailures(failures)}`;
  return failed;
}
