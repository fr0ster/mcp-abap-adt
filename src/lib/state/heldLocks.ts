/**
 * The locks an instance holds between requests: a part of its state.
 *
 * Streamable HTTP takes an instance per request, from the pool when the
 * request names one by its `state_handle`. A lock taken in an instance's SAP
 * session lives in that session until its UNLOCK or the session's logoff, so
 * the write and the unlock under it must reach the same instance: compact
 * `HandlerWrite` lock keeps the handle it answered here (the instance then holds
 * state and answers its `state_handle`), and `HandlerWrite` update / unlock
 * write and unlock only under a handle kept here. The state ends at the
 * UNLOCK; the instance's logoff (its end, the idle bound's terminal close)
 * ends it in SAP. No clock of its own.
 *
 * Every transport gives each instance its own (#4): the Streamable HTTP
 * server each pooled instance, the stdio server its one instance. SAP releases a session's lock on an
 * UNLOCK whatever handle it names, so only the handles kept here tell a
 * lock this instance took from one it did not.
 */
import { raceRequestSignal } from '../requestSignal';
import type { StatePart } from './InstanceState';

/**
 * The words of a write or an unlock under a lock this instance does not
 * hold, where the host routes a call to its instance by the `state_handle`
 * (Streamable HTTP). An unknown handle and another instance's get these
 * same words.
 */
export const LOCK_NOT_HELD_WORDS =
  'lock_handle is not held by this instance: send the state_handle HandlerWrite lock answered as the state_handle argument (or in the x-mcp-state-handle header)';

/**
 * The same refusal where the host routes nothing by a `state_handle` (stdio,
 * an embedder's instance): a lock handle works only in the instance
 * that issued it.
 */
export const LOCK_NOT_HELD_HERE_WORDS =
  'lock_handle is not held by this instance: a lock handle works only in the server instance whose HandlerWrite lock issued it';

/**
 * Where a lock lives: the instance's own SAP session (`main`), or a session
 * of its own (a package lock over RFC), which the instance's connection
 * changes do not end.
 */
export type LockSession = 'main' | 'own';

/**
 * How a held lock is released by its holder's host (a script run's cleanup,
 * spec "Connections"): the UNLOCK the tool that took it would send, in the
 * session it lives in. `signal` is the host's (aborted by its shutdown
 * alone): the release checks it right before the UNLOCK is sent, after any
 * read that precedes it, and sends nothing once it aborted. Answers whether
 * the lock was released.
 */
export type LockRelease = (signal: AbortSignal) => Promise<boolean>;

/** The object a lock was taken on, as the tool that took it named it. */
export interface LockedObject {
  readonly object_type: string;
  readonly object_name: string;
  /** A function include's group, as HandlerWrite's unlock takes it beside `object_name`. */
  readonly parent_name?: string | undefined;
}

/** One held lock: its handle and, where its tool named it, its object. */
export interface HeldLockEntry {
  readonly lock_handle: string;
  readonly object?: LockedObject | undefined;
}

/** What a handler does with the instance's held locks: keep, ask, let go. */
export interface HeldLockPort {
  hold(
    handle: string,
    session?: LockSession,
    release?: LockRelease,
    object?: LockedObject,
  ): void;
  holds(handle: string): boolean;
  release(handle: string): void;
  /** The instance's live SAP session, as a token that changes when it ends. */
  session(): number;
  /** Whether the host routes a call to this instance by its `state_handle`. */
  readonly routedByStateHandle: boolean;
}

export interface HeldLocksOptions {
  /**
   * The host routes a call to its instance by the `state_handle` (Streamable
   * HTTP's pool): the refusal tells the caller to send it. Default `false`.
   */
  routedByStateHandle?: boolean;
}

export class HeldLocks implements StatePart, HeldLockPort {
  readonly routedByStateHandle: boolean;
  private readonly handles = new Map<string, LockSession>();
  /** How each held lock is released, where its tool said. */
  private readonly releases = new Map<string, LockRelease>();
  /** The object of each held lock, where its tool named it. */
  private readonly objects = new Map<string, LockedObject>();
  /** The sessions whose locks the last disposal let go of. */
  private dropped = new Set<LockSession>();
  private readonly listeners: Array<() => void> = [];
  /** Which SAP session of the instance is live: one more at every end of one. */
  private generation = 0;

  constructor(options: HeldLocksOptions = {}) {
    this.routedByStateHandle = options.routedByStateHandle === true;
  }

  /**
   * Keeps `handle` as held by this instance, in `session`; `release`, when
   * the tool gives one, is how its host releases it (`releaseHeld`).
   */
  hold(
    handle: string,
    session: LockSession = 'main',
    release?: LockRelease,
    object?: LockedObject,
  ): void {
    this.handles.set(handle, session);
    if (release !== undefined) this.releases.set(handle, release);
    else this.releases.delete(handle);
    if (object !== undefined) this.objects.set(handle, { ...object });
    else this.objects.delete(handle);
    this.notify();
  }

  /**
   * Releases every held lock, one after another, each in its own session,
   * under `signal`: `false` when any was not released — a lock held with no
   * release named (`hold(handle)`) cannot be, so it counts as not released.
   * A lock whose session is known to have ended is not held any more
   * (`mainSessionEnded`), so it is not counted. Each is held no more
   * afterwards, released or not — the logoff of its session follows. Each
   * release is raced with `signal` (no timer): once it aborts, the release
   * under way is not waited for — it counts as not released, and its late
   * answer changes nothing.
   */
  async releaseHeld(signal: AbortSignal): Promise<boolean> {
    let all = true;
    for (const handle of [...this.handles.keys()]) {
      const release = this.releases.get(handle);
      if (release === undefined || signal.aborted) all = false;
      else {
        try {
          const released = await raceRequestSignal(
            new Promise<boolean>((resolve) => resolve(release(signal))),
            signal,
          );
          if (!released) all = false;
        } catch {
          all = false;
        }
      }
      this.release(handle);
    }
    return all;
  }

  /**
   * The instance's SAP session ended — SAP ended it (a timeout, a logoff,
   * an administrator) and the connection was replaced: the locks it held
   * went with it, and are held no more. Another credential does not end it:
   * the held connection takes that credential over and keeps its session
   * and its locks (`BaseMcpServer.getConnection`).
   */
  mainSessionEnded(): void {
    this.generation += 1;
    let changed = false;
    for (const [handle, session] of this.handles) {
      if (session === 'main') {
        this.handles.delete(handle);
        this.releases.delete(handle);
        this.objects.delete(handle);
        changed = true;
      }
    }
    if (changed) this.notify();
  }

  /** The instance's live SAP session, as a token that changes when it ends. */
  session(): number {
    return this.generation;
  }

  /**
   * The held locks as a recorded call sees them when its number is read
   * (batch mode): a lock in the main session is kept only when `sentIn()` —
   * the session its batch's envelope went out on — is still the live one.
   * A lock read after that session ended went with it: the read answers it,
   * and the instance does not hold it, so a write or an unlock under it is
   * refused here, sending nothing.
   */
  heldIn(sentIn: () => number | undefined): HeldLockPort {
    return {
      hold: (handle, session = 'main', release, object) => {
        if (session === 'main' && sentIn() !== this.generation) return;
        this.hold(handle, session, release, object);
      },
      holds: (handle) => this.holds(handle),
      release: (handle) => this.release(handle),
      session: () => this.session(),
      routedByStateHandle: this.routedByStateHandle,
    };
  }

  /** How many locks this instance holds. */
  count(): number {
    return this.handles.size;
  }

  /** Every lock this instance holds: its handle and, where its tool named it, its object. */
  held(): HeldLockEntry[] {
    return [...this.handles.keys()].map((handle) => ({
      lock_handle: handle,
      object: this.objects.get(handle),
    }));
  }

  /** Whether `handle` is held by this instance. */
  holds(handle: string): boolean {
    return this.handles.has(handle);
  }

  /** The UNLOCK of `handle` was answered: it is held no more. */
  release(handle: string): void {
    this.releases.delete(handle);
    this.objects.delete(handle);
    if (this.handles.delete(handle)) this.notify();
  }

  holdsState(): boolean {
    return this.handles.size > 0;
  }

  pending(): boolean {
    return false;
  }

  failures(): string[] {
    return [];
  }

  /**
   * Lets the handles go. The locks themselves end in SAP with the logoff of
   * the session that holds them — the terminal close that follows every
   * disposal of a pooled instance.
   */
  async dispose(): Promise<void> {
    this.dropped = new Set(this.handles.values());
    this.releases.clear();
    this.objects.clear();
    if (this.handles.size === 0) return;
    this.handles.clear();
    this.notify();
  }

  /**
   * The sessions whose locks the last disposal let go of, once: the idle
   * bound's stop reads it to end those sessions, so no lock outlives its
   * handle in SAP.
   */
  takeDropped(): ReadonlySet<LockSession> {
    const dropped = this.dropped;
    this.dropped = new Set();
    return dropped;
  }

  observe(onChange: () => void): void {
    this.listeners.push(onChange);
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener();
  }
}

/**
 * Whether a write, a delete or an unlock under `lockHandle` may be sent on
 * this instance: only under a handle this instance holds. An instance whose
 * host gave it no held locks holds none. SAP releases a session's lock on an
 * UNLOCK whatever handle it names (measured on premise), so the check is the
 * server's.
 */
export function lockHeldHere(
  heldLocks: HeldLockPort | undefined,
  lockHandle: string,
): boolean {
  return heldLocks !== undefined && heldLocks.holds(lockHandle);
}

/**
 * The refusal of a handle `heldLocks` does not hold: one answer for an
 * unknown handle and another instance's; the `state_handle` advice only
 * where the host routes by it.
 */
export function lockNotHeldWords(heldLocks: HeldLockPort | undefined): string {
  return heldLocks?.routedByStateHandle === true
    ? LOCK_NOT_HELD_WORDS
    : LOCK_NOT_HELD_HERE_WORDS;
}
