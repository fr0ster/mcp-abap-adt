/**
 * Every connection the server owns ends with a logoff: the
 * connection-ends registry.
 *
 * A connection the server builds, or takes ownership of (a consumer's
 * `freshConnection` one once returned), is recorded here at once, with
 * the server instance it belongs to and its role. It ends through
 * `endConnection` alone: `disconnect()` — the logoff, which releases the
 * locks its SAP session holds — called **once** whoever asks (connection 16
 * rejects a second call), a second caller joining the first; a failure is
 * logged in fixed words and never thrown. On connection 16 `disconnect()`
 * resolves once the logoff is **written** to the socket, not answered,
 * so nothing here waits on SAP.
 *
 * Three ends read it:
 *
 * - **the terminal close** (`closeOwnedConnections(instance)`): every
 *   connection the instance owns — the one it built, held state's own,
 *   package lock sessions, fresh connections still open. The instance close
 *   (`closeInstance`: a transport that closed, an embedder's close) runs
 *   it at once, under the requests in flight, without a state undo; the
 *   pool's eviction and the idle bound run it after their undo, whatever
 *   the undo answered;
 * - **the process's logoffs** (`forceClose()`): every connection the
 *   process owns, the background runs' included, awaiting nothing that
 *   waits on a tool, a request or a state undo — the process shutdown
 *   (stdio's client close included) runs it at once (`logOffAtOnce`), and
 *   the forced close again;
 * - each site's own end (a fresh connection when its operation ends, a lock
 *   session at its unlock, the debugger's at its stop).
 *
 * An injected connection is never recorded: it is the consumer's to close.
 * Which instance owns a connection a tool opens is the instance whose call
 * runs (`runAsOwner`, entered by the tool wrapper); outside any call, none —
 * the forced close still reaches it.
 *
 * **A closed instance owns nothing new.** Once its owner is latched — the
 * instance's close (`latch(instance)`) or the process's shutdown (`latch()`)
 * began — the terminal close has already swept what it owned, so nothing
 * opened after would ever be logged off. Every site that opens a connection
 * asks `refuseIfClosed()` before it builds or logs on anything, and `own()`
 * refuses too: the connection is ended at once (its logoff, when it holds a
 * session) and `ClosedInstanceRefusal` is thrown. A connection whose
 * `connect()` was under way when the latch closed was swept with the rest
 * (connection 17 queues its logoff behind the connect); the site asks
 * `refuseWhenClosed(connection)` once the connect settled, so the caller gets
 * the refusal, never a connection whose session is gone.
 *
 * **One exception: the owner's own cleanup** (`withCleanupPermit`). A script
 * run's cleanup stops its debugger after the run's latch, and that stop may
 * need a connection the run no longer holds; inside the cleanup's own flow
 * the same sites admit it, owned by the run and ended by its terminal close.
 * Nothing else of a latched owner is admitted, and nothing at all once the
 * process's shutdown began.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { isLatched } from './activeTools';
import { ClosedInstanceRefusal } from './auth/failures';

/** What an owned connection is to its instance. */
export type ConnectionRole =
  /** The instance's own, built from its source (`BaseMcpServer.getConnection`). */
  | 'built'
  /** Opened for one operation (`openFreshConnection`, `inOwnSessionOverRfc`). */
  | 'fresh'
  /** Holding a package lock until its unlock (`connectionForPackageLock`). */
  | 'lock'
  /** Held state's own (the debugger's sessions). */
  | 'state'
  /** A listed long tool's own, for one read (`runLongCall`). */
  | 'long'
  /**
   * A background run's own, until SAP answers (`startBackgroundRun`): owned
   * by the host's strategy, not an instance — no instance's terminal close
   * cuts it; the instance close of the instance that started it
   * (`cutBackgroundRuns`) and the process's logoffs (`forceClose`) do.
   */
  | 'background';

/**
 * A connection, as the registry keeps it: the two members of
 * `IAbapConnection` it calls, each optional there.
 */
type OwnedConnection = Pick<IAbapConnection, 'disconnect' | 'flushGoodbye'>;

interface Owned {
  owner: object | undefined;
  role: ConnectionRole;
}

/**
 * Owned, in creation order: until its end began — a retaining owner's
 * (`retainUntilLogoffCompleted`) until its logoff completed, or was written
 * on a connection whose completion is not observable (no `flushGoodbye()`).
 */
const owned = new Map<OwnedConnection, Owned>();
/** Each `disconnect()` asked for, so a second caller joins it. */
const ending = new WeakMap<OwnedConnection, Promise<void>>();
const endListeners = new WeakMap<OwnedConnection, Array<() => void>>();
/**
 * Who wants to know a connection's logoff COMPLETED — written, and its
 * `flushGoodbye()` settled (SAP's answer, or its transport's failure): the
 * leftover-session files, deleted only then. Run inside the follow-up of the
 * answer (`answering`), before it settles, so whoever awaits the answers (the
 * orderly end, an instance's terminal close) awaits them too. The forced
 * close does not wait for the answers, so its sessions keep their files.
 */
const logoffListeners = new WeakMap<OwnedConnection, Array<() => void>>();
/**
 * Who wants to know a connection's logoff was WRITTEN — its `disconnect()`
 * resolved — before its answer is followed: the leftover-session files,
 * marked then ("logoff written, answer not seen"), so a file the forced
 * close leaves behind says so. Run inside the end's own promise, before it
 * settles, so the forced close (which awaits the writes) awaits them too.
 */
const writtenListeners = new WeakMap<OwnedConnection, Array<() => void>>();
/**
 * Each ended connection's completion: `true` once its logoff was written
 * and its `flushGoodbye()` resolved; `false` when the logoff was not
 * written, the connection has no `flushGoodbye()`, or it rejected.
 */
const completions = new WeakMap<OwnedConnection, Promise<boolean>>();
/**
 * Logoffs asked for and not yet written: a connection leaves `owned` when
 * its end begins, and stays here until its `disconnect()` settles, so the
 * forced close awaits a logoff already under way instead of exiting before
 * it is written.
 */
const writing = new Set<Promise<void>>();
/**
 * The same logoffs, per owner: a terminal close that comes after another
 * end of the instance began (its transport's close, then a host's
 * `terminalClose()`) joins them, so it too resolves only once they are
 * written.
 */
const writingFor = new WeakMap<object, Set<Promise<void>>>();
/**
 * Logoffs written and not yet answered: each followed through the
 * connection's `flushGoodbye()` — with no bound, so the connection sets no
 * timer — until SAP's answer or its transport's failure; nothing reads the
 * answer. SAP ends a security session, and every user session in it, only
 * once it has received the logoff request whole (`CL_HTTP_EXT_LOGOFF`); a
 * socket closed before that ends nothing (measured on premise 2026-10-19:
 * sessions whose logoff went out right before the process ended stayed in
 * SM05 until their timeout; measured again 2026-12-16 over the local tunnel
 * on HTTP: 3 of 3 forced closes, which await each logoff's write, ended
 * their sessions). The orderly end and an instance's terminal close wait
 * for them; the forced close does not — its files are marked written
 * (`whenLogoffWritten`), not deleted.
 */
const answering = new Set<Promise<void>>();
/** The same, per owner. */
const answeringFor = new WeakMap<object, Set<Promise<void>>>();
const ownerScope = new AsyncLocalStorage<object>();
/** Each recorded connection's owner, kept past its end for `refuseWhenClosed`. */
const owners = new WeakMap<OwnedConnection, object | undefined>();
/**
 * Owners whose connections stay owned until their logoff COMPLETED
 * (`retainUntilLogoffCompleted`): a script run's.
 */
const retaining = new WeakSet<object>();

/** The fixed words of a close that failed. */
export const CLOSE_FAILED_WORDS =
  '[MCP] A connection the server owns could not be closed (its logoff was not written)';

/**
 * Keeps every connection `owner` owns in the owned set until its logoff
 * completed (`logoffCompleted`), not only until its end began: a logoff not
 * written, or written and not answered, leaves the connection owned —
 * listed by `ownedConnections(owner)` and reached by `forceClose()` — so
 * recording that its logoff did not complete never gives it up (a script
 * run's cleanup, spec §5.4 D4). Other owners' connections leave the set
 * when their end begins, as before.
 */
export function retainUntilLogoffCompleted(owner: object): void {
  retaining.add(owner);
}

/** Whether `connection`'s owner keeps it owned until its logoff completed. */
function retained(connection: OwnedConnection): boolean {
  const owner = owners.get(connection);
  return owner !== undefined && retaining.has(owner);
}

/** A cleanup permit: its owner, and whether its cleanup still runs. */
interface CleanupPermit {
  readonly owner: object;
  live: boolean;
}

/**
 * The cleanup permit in force: the owner whose cleanup may still open a
 * connection of its own after its latch (`withCleanupPermit`).
 */
const cleanupPermit = new AsyncLocalStorage<CleanupPermit>();
/**
 * The connections a cleanup permit admitted, each with its permit: kept
 * past their owner's latch while that cleanup runs.
 */
const permitted = new WeakMap<OwnedConnection, CleanupPermit>();

/**
 * Runs `fn` — `owner`'s own cleanup — with a permit to open connections for
 * `owner` although it is latched closed: what the cleanup still has to send
 * (a script run's debugger, whose stop needs a control connection when only
 * a polling one is left) goes through the same sites and the same ownership
 * checks as any open, and the connection is `owner`'s — its terminal close
 * ends it. Only inside `fn`'s own asynchronous flow, and only until `fn`
 * settles: any other open of the latched owner (a handler still running)
 * stays refused, and so does anything `fn` started and left behind — a
 * continuation that resumes later opens nothing, and a connection of the
 * permit still connecting then is ended. Once the process's shutdown began
 * the permit admits nothing.
 */
export async function withCleanupPermit<T>(
  owner: object,
  fn: () => Promise<T>,
): Promise<T> {
  const permit: CleanupPermit = { owner, live: true };
  try {
    return await cleanupPermit.run(permit, fn);
  } finally {
    permit.live = false;
  }
}

/** The live cleanup permit of `owner` in force here, when the process is not shutting down. */
function permitOf(owner: object | undefined): CleanupPermit | undefined {
  if (owner === undefined || isLatched()) return undefined;
  const permit = cleanupPermit.getStore();
  return permit !== undefined && permit.live && permit.owner === owner
    ? permit
    : undefined;
}

/** Whether a cleanup permit of `owner` is in force here, and still admits (its cleanup runs, no process shutdown). */
export function hasCleanupPermit(owner: object): boolean {
  return permitOf(owner) !== undefined;
}

/** Whether `owner` is closed to a new connection here: latched, and no cleanup permit of it in force. */
function closedTo(owner: object | undefined): boolean {
  if (isLatched()) return true;
  if (permitOf(owner) !== undefined) return false;
  return isLatched(owner);
}

/** Runs `fn` with `owner` as the instance a connection opened inside belongs to. */
export function runAsOwner<T>(owner: object, fn: () => T): T {
  return ownerScope.run(owner, fn);
}

/** The instance whose call this code runs for; `undefined` outside any call. */
export function currentOwner(): object | undefined {
  return ownerScope.getStore();
}

/**
 * Records `connection` as the server's own: its instance (`owner`, else the
 * instance whose call runs) and its role. Recording it again changes its role
 * (a fresh connection the debugger keeps becomes the state's), also once its
 * owner is latched (a stop while an RFC package lock was being taken): it is
 * not a new acquisition. An ended connection is not recorded again.
 */
export function own(
  connection: OwnedConnection,
  options: { role: ConnectionRole; owner?: object | undefined },
): void {
  if (ending.has(connection)) return;
  const known = owned.get(connection);
  const owner = options.owner ?? known?.owner ?? currentOwner();
  if (known !== undefined && known.owner === owner) {
    // A new role for a connection its owner already holds — not a new
    // acquisition: a latched owner's close reaches it still (its sweep has
    // not run yet, or the connection would be ending), so it is kept, not
    // refused.
    owned.set(connection, { owner, role: options.role });
    return;
  }
  owners.set(connection, owner);
  if (closedTo(owner)) {
    // Its owner's terminal close already ran: nothing would end it later.
    void endConnection(connection);
    throw new ClosedInstanceRefusal(isLatched());
  }
  // Admitted by its owner's cleanup permit: its connect is not refused for
  // the latch either, while that cleanup runs (`refuseWhenClosed`).
  const permit = isLatched(owner) ? permitOf(owner) : undefined;
  if (permit !== undefined) permitted.set(connection, permit);
  owned.set(connection, { owner, role: options.role });
}

/**
 * Throws `ClosedInstanceRefusal` when `owner` — by default the instance whose
 * call runs; outside any call, the process — is latched closed. Asked by every
 * site before it builds or logs on a connection: nothing is sent.
 */
export function refuseIfClosed(
  owner: object | undefined = currentOwner(),
): void {
  if (closedTo(owner)) throw new ClosedInstanceRefusal(isLatched());
}

/**
 * Asked once a recorded connection's `connect()` settled: when its owner was
 * latched closed meanwhile, the connection is ended (joined, if the terminal
 * close already asked for its logoff) and `ClosedInstanceRefusal` thrown.
 */
export function refuseWhenClosed(connection: OwnedConnection): void {
  if (!owners.has(connection)) return;
  if (!isLatched(owners.get(connection))) return;
  // A cleanup permit's connection outlives its owner's latch while that
  // cleanup runs; the cleanup's end and the process's shutdown end it like
  // any other.
  if (permitted.get(connection)?.live === true && !isLatched()) return;
  void endConnection(connection);
  throw new ClosedInstanceRefusal(isLatched());
}

/**
 * Whether `connection` was ever recorded as the server's own (`own()`) —
 * its end begun or not: a connection already owned, by any owner.
 */
export function isRecorded(connection: OwnedConnection): boolean {
  return owners.has(connection);
}

/** Whether `connection` is recorded as `owner`'s own. */
export function isOwnedBy(connection: OwnedConnection, owner: object): boolean {
  return owners.has(connection) && owners.get(connection) === owner;
}

/** Whether `connection` was ended here (its `disconnect()` was asked for). */
export function isEnded(connection: OwnedConnection): boolean {
  return ending.has(connection);
}

/** Calls `listener` once `connection` ends (now, if it already has). */
export function whenEnded(
  connection: OwnedConnection,
  listener: () => void,
): void {
  if (ending.has(connection)) {
    listener();
    return;
  }
  const listeners = endListeners.get(connection) ?? [];
  listeners.push(listener);
  endListeners.set(connection, listeners);
}

/**
 * Calls `listener` once `connection`'s logoff completed — its one
 * `disconnect()` resolved (written) and then its `flushGoodbye()` resolved —
 * and never otherwise: not when the `disconnect()` failed, not when the
 * connection has no `flushGoodbye()` or it rejected, not when the process
 * ended before (the forced close exits after the writes). Run
 * synchronously inside the answer's follow-up, before it settles, so
 * whoever awaits the answers (`logoffsAnswered`: the orderly end, an
 * instance's terminal close) awaits it. A connection whose end already
 * began is not followed: its listener never runs.
 */
export function whenLogoffCompleted(
  connection: OwnedConnection,
  listener: () => void,
): void {
  if (ending.has(connection)) return;
  const listeners = logoffListeners.get(connection) ?? [];
  listeners.push(listener);
  logoffListeners.set(connection, listeners);
}

/**
 * Calls `listener` once `connection`'s logoff was written — its one
 * `disconnect()` resolved — and never otherwise: not when it failed, not
 * for a connection without `disconnect()`, not when the connection's end
 * already began. Run synchronously before the
 * end's promise settles (and before its answer is followed), so whoever
 * awaits the writes (`forceClose`) awaits it.
 */
export function whenLogoffWritten(
  connection: OwnedConnection,
  listener: () => void,
): void {
  if (ending.has(connection)) return;
  const listeners = writtenListeners.get(connection) ?? [];
  listeners.push(listener);
  writtenListeners.set(connection, listeners);
}

/**
 * Ends `connection`: `disconnect()` once, joined by any later caller; a
 * failure is reported through `onFailure` (default: one stderr line in fixed
 * words), never thrown. Resolves when the logoff is written (connection 16).
 */
export function endConnection(
  connection: OwnedConnection,
  onFailure: () => void = () => {
    process.stderr.write(`${CLOSE_FAILED_WORDS}\n`);
  },
): Promise<void> {
  const running = ending.get(connection);
  if (running) return running;
  // A retained connection leaves the set only once its logoff completed
  // (`followAnswer`).
  if (!retained(connection)) owned.delete(connection);
  let complete: (completed: boolean) => void = () => {};
  completions.set(
    connection,
    new Promise<boolean>((resolve) => {
      complete = resolve;
    }),
  );
  // No disconnect, no logoff written: nothing is told it was.
  const writes = connection.disconnect !== undefined;
  const closing = (async () => {
    try {
      await connection.disconnect?.();
    } catch {
      logoffListeners.delete(connection);
      writtenListeners.delete(connection);
      complete(false);
      try {
        onFailure();
      } catch {
        // A reporter that throws changes nothing of the close.
      }
      return;
    }
    const written = writes ? (writtenListeners.get(connection) ?? []) : [];
    writtenListeners.delete(connection);
    for (const listener of written) {
      try {
        listener();
      } catch {
        // A listener that throws changes nothing of the close.
      }
    }
    followAnswer(connection, complete);
  })();
  ending.set(connection, closing);
  writing.add(closing);
  const owner = owners.get(connection);
  const ofOwner =
    owner === undefined ? undefined : (writingFor.get(owner) ?? new Set());
  if (owner !== undefined && ofOwner !== undefined) {
    ofOwner.add(closing);
    writingFor.set(owner, ofOwner);
  }
  void closing.finally(() => {
    writing.delete(closing);
    ofOwner?.delete(closing);
  });
  const listeners = endListeners.get(connection) ?? [];
  endListeners.delete(connection);
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // A listener that throws changes nothing of the close.
    }
  }
  return closing;
}

/**
 * Follows a written logoff until it is answered or its transport fails
 * (`answering`); once its `flushGoodbye()` resolved, the logoff completed:
 * the completion listeners run, before the follow-up settles.
 */
function followAnswer(
  connection: OwnedConnection,
  complete: (completed: boolean) => void,
): void {
  if (connection.flushGoodbye === undefined) {
    // Nothing to wait for the answer with: its completion is not
    // observable, so it is not reported completed — but its logoff was
    // written, so nothing more can be done with it: it leaves the owned
    // set (a retaining owner's too) and is no failure of its owner.
    logoffListeners.delete(connection);
    owned.delete(connection);
    complete(false);
    return;
  }
  const answered = (async () => {
    let completed = false;
    try {
      await connection.flushGoodbye?.();
      completed = true;
    } catch {
      // The library's flush never rejects; a stand-in that does ends the
      // wait, and the logoff did not complete.
    }
    const listeners = completed ? (logoffListeners.get(connection) ?? []) : [];
    logoffListeners.delete(connection);
    if (completed) owned.delete(connection);
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        // A listener that throws changes nothing of the close.
      }
    }
    complete(completed);
  })();
  answering.add(answered);
  const owner = owners.get(connection);
  const ofOwner =
    owner === undefined ? undefined : (answeringFor.get(owner) ?? new Set());
  if (owner !== undefined && ofOwner !== undefined) {
    ofOwner.add(answered);
    answeringFor.set(owner, ofOwner);
  }
  void answered.finally(() => {
    answering.delete(answered);
    ofOwner?.delete(answered);
  });
}

/**
 * Resolves once every logoff written so far — of `owner`, or of the whole
 * process — has been answered or its transport failed. Nothing reads the
 * answer; no timer.
 */
export async function logoffsAnswered(owner?: object): Promise<void> {
  const pendingNow =
    owner === undefined ? [...answering] : [...(answeringFor.get(owner) ?? [])];
  await Promise.all(pendingNow);
}

/**
 * Whether `connection`'s logoff completed: resolves `true` once its logoff
 * was written and its `flushGoodbye()` resolved (no timer: as long as SAP
 * takes to answer, or its transport to fail), `false` when the logoff was
 * not written or its flush did not complete. A connection whose end was
 * never asked for answers `false`.
 */
export function logoffCompleted(connection: OwnedConnection): Promise<boolean> {
  return completions.get(connection) ?? Promise.resolve(false);
}

/**
 * The connections `owner` owns (every owner's: none given): those whose
 * end has not begun, and a retaining owner's whose logoff has not
 * completed — not written, or written and not answered.
 */
export function ownedConnections(
  owner?: object,
  roles?: readonly ConnectionRole[],
): object[] {
  return [...owned]
    .filter(
      ([, entry]) =>
        (owner === undefined || entry.owner === owner) &&
        (roles === undefined || roles.includes(entry.role)),
    )
    .map(([connection]) => connection);
}

/**
 * **The terminal close**: `disconnect()` of every
 * connection `instance` owns — or only those of `roles` — each once; a
 * failure logged in fixed words. Never conditional on a state undo: the
 * instance close runs it with none, the pool and the idle bound after
 * theirs, whatever it answered. Resolves once each logoff is written — the
 * whole close (no `roles`) also joins the instance's logoffs already under
 * way, never a second `disconnect()`; it waits for no request in flight. An
 * injected connection was never recorded, so it is never closed.
 */
export async function closeOwnedConnections(
  instance: object,
  roles?: readonly ConnectionRole[],
): Promise<void> {
  const under =
    roles === undefined ? [...(writingFor.get(instance) ?? [])] : [];
  await Promise.all([
    ...ownedConnections(instance, roles).map((connection) =>
      endConnection(connection),
    ),
    ...under,
  ]);
  // The whole close lets the instance's logoffs finish: each answered, or
  // its transport failed.
  if (roles === undefined) await logoffsAnswered(instance);
}

/**
 * **The process's logoffs**: the logoff of every connection the
 * process owns, each `disconnect()` joined if one is already under way. It
 * awaits nothing that waits on a tool, a request, an instance close or a
 * state undo — only each logoff's write (connection 16). The process
 * shutdown runs it at once (`logOffAtOnce`), the forced close again.
 */
export async function forceClose(): Promise<void> {
  const owned_ = ownedConnections().map((connection) =>
    endConnection(connection),
  );
  // Every logoff under way too — joined, never a second `disconnect()`.
  await Promise.all([...owned_, ...writing]);
}
