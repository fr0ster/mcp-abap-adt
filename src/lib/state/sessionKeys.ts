/**
 * Session keys and the one registry of the live ones (spec §1.1, §2.3, §2.4).
 *
 * Every long session gets a session key when it begins — stdio: the
 * instance's start; SSE: the connection's instance; Streamable HTTP: its
 * `SessionOpen` — 128 random bits, never shown to a caller. Caller-visible
 * state is stored under it. The key lives exactly as long as its long
 * session: a redraw of the instance's state handle (`InstanceState`) does not
 * change it, and ending one part of the state (a lock released, a debug
 * session stopped) does not end it.
 *
 * The host creates one `LiveSessionKeys` beside its stores and hands it to
 * its instances, as it hands them the stores; never a module global. It is
 * the one port to the stores of caller-visible state: an ordinary store
 * operation passes through `operate`, which refuses a key that is not live
 * (`state_unavailable`) and counts the operation as in flight while it runs.
 * A retired key is not remembered: anything not in the registry is not
 * live. The only thing done with a retired key is the server's own cleanup,
 * reached through the `RetiredSession` that `retire` answers — no other way
 * names one — and run in the order of spec §2.4: the session's runs stopped,
 * the store operations in flight awaited, then each store's `endSession`.
 *
 * No timer and no clock: a session ends by its transport's end event, its
 * close tool or (Streamable HTTP) the idle bound, never by this registry.
 */
import { randomBytes } from 'node:crypto';
import { ServerRefusal } from '../auth/serverRefusal';
import { type StateLogger, stderrStateLogger } from './InstanceState';

declare const sessionKeyBrand: unique symbol;

/** A long session's key: opaque, 128 random bits, never shown to a caller. */
export type SessionKey = string & { readonly [sessionKeyBrand]: true };

/**
 * What a store of caller-visible state does when a long session ends: drops
 * every record of `key` (its session resources, its runs). Called once per
 * retired key, by the server's own cleanup alone, after the session's runs
 * were stopped and its store operations in flight settled. Globals are
 * untouched.
 */
export interface SessionScopedStore {
  endSession(key: SessionKey): Promise<void>;
}

export interface LiveSessionKeysOptions {
  /**
   * The stores of caller-visible state the host shares between its
   * instances: each is told `endSession` when a long session ends. Absent:
   * none.
   */
  readonly stores?: readonly SessionScopedStore[] | undefined;
  /** Where a store's failed `endSession` is reported; default stderr. */
  readonly logger?: StateLogger | undefined;
  /** The random source (16 bytes asked); default `crypto.randomBytes`. For tests. */
  readonly randomSource?: ((size: number) => Buffer) | undefined;
}

/** A key just retired: the one way to its cleanup (`end`). */
export interface RetiredSession {
  readonly key: SessionKey;
  /**
   * The end of the retired session's store state, in this order: `stopRuns`
   * awaited (its failure changes nothing), every store operation that was in
   * flight when the key was retired settled, then `endSession(key)` on each
   * store — one store's failure does not skip the others; it is reported in
   * fixed words. Once per retirement: a second call joins the first. Never
   * rejects.
   */
  end(stopRuns: () => Promise<unknown>): Promise<void>;
}

/** The store operations in flight under one live key. */
interface LiveEntry {
  readonly inFlight: Set<Promise<unknown>>;
}

/** What a draw of 16 random bytes gives: 32 hex characters, a key. */
const isDrawnKey = (value: string): value is SessionKey => value.length === 32;

/** A random source that did not answer the 16 bytes asked: no key can be drawn from it. */
export const SESSION_KEY_DRAW_WORDS =
  'the random source did not answer the 16 bytes a session key takes';

const settledQuietly = (work: Promise<unknown>): Promise<void> =>
  work.then(
    () => undefined,
    () => undefined,
  );

export class LiveSessionKeys {
  private readonly live = new Map<SessionKey, LiveEntry>();
  private readonly stores: readonly SessionScopedStore[];
  private readonly log: StateLogger;
  private readonly randomSource: (size: number) => Buffer;

  constructor(options: LiveSessionKeysOptions = {}) {
    this.stores = [...(options.stores ?? [])];
    this.log = options.logger ?? stderrStateLogger;
    this.randomSource = options.randomSource ?? randomBytes;
  }

  /** A long session begins: a new key, live from now on. */
  begin(): SessionKey {
    for (;;) {
      const key = this.randomSource(16).toString('hex');
      // A wrong draw is the source's fault: drawing again would never end.
      if (!isDrawnKey(key)) throw new Error(SESSION_KEY_DRAW_WORDS);
      // Only a collision with a live key is drawn again.
      if (this.live.has(key)) continue;
      this.live.set(key, { inFlight: new Set() });
      return key;
    }
  }

  /** Whether `key` names a long session that has not ended. */
  isLive(key: SessionKey): boolean {
    return this.live.has(key);
  }

  /**
   * The port every ordinary store operation passes through: refused
   * `state_unavailable`, `operation` not called, when `key` is not live (an
   * unknown key and a retired one alike); otherwise `operation` runs and
   * counts as in flight under `key` until it settles. The check and the
   * count happen in the call's own tick.
   */
  operate<T>(key: SessionKey, operation: () => Promise<T>): Promise<T> {
    const entry = this.live.get(key);
    if (entry === undefined) {
      return Promise.reject(new ServerRefusal('state_unavailable'));
    }
    let running: Promise<T>;
    try {
      running = operation();
    } catch (error) {
      return Promise.reject(error);
    }
    const tracked = settledQuietly(running);
    entry.inFlight.add(tracked);
    void tracked.then(() => entry.inFlight.delete(tracked));
    return running;
  }

  /**
   * A long session ends: its key leaves the registry in this tick — every
   * ordinary operation with it is refused from here on — and the answer is
   * its cleanup. `undefined` for a key that is not live: nothing to end.
   */
  retire(key: SessionKey): RetiredSession | undefined {
    const entry = this.live.get(key);
    if (entry === undefined) return undefined;
    this.live.delete(key);
    let ending: Promise<void> | undefined;
    return {
      key,
      end: (stopRuns) => {
        ending ??= this.endRetired(key, entry, stopRuns);
        return ending;
      },
    };
  }

  private async endRetired(
    key: SessionKey,
    entry: LiveEntry,
    stopRuns: () => Promise<unknown>,
  ): Promise<void> {
    try {
      await stopRuns();
    } catch {
      // A run that could not be stopped cleanly still ends with the session.
    }
    // Operations admitted before the retirement complete; nothing is admitted
    // after it, so the set only shrinks.
    await Promise.all([...entry.inFlight]);
    const results = await Promise.allSettled(
      this.stores.map((store) =>
        Promise.resolve().then(() => store.endSession(key)),
      ),
    );
    if (results.some((result) => result.status === 'rejected')) {
      this.log.error(
        "session end: a store could not drop the ended session's state",
      );
    }
  }
}
