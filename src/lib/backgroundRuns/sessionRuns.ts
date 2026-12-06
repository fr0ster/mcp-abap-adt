/**
 * The background-run store bound to one session key (spec §2.2, §2.3): what
 * a run and a tool call reach — never a bare store. Every operation under
 * the key passes the live-key port (`keys.operate`): a key that is no longer
 * live is refused `state_unavailable` ("the session this run belonged to has
 * ended"), and the operation counts as in flight for the session's end
 * sequence until it settles.
 *
 * Without a key (a Streamable HTTP call outside a long session) nothing is
 * asked of the store: no run is visible (`get` answers none, `list` an empty
 * list, `discard` not available) and a start is refused
 * `long_session_required`.
 */

import { ServerRefusal } from '../auth/serverRefusal';
import type { LiveSessionKeys, SessionKey } from '../state/sessionKeys';
import type {
  BackgroundRunAnswer,
  BackgroundRunDiscarded,
  BackgroundRunListing,
  BackgroundRunRecord,
  BackgroundRunStart,
  BackgroundRunStarted,
  IBackgroundRuns,
} from './contract';

/** The store as one session reaches it. */
export interface SessionBackgroundRuns {
  /** The session key the store is bound to; `undefined` outside a long session. */
  readonly key: SessionKey | undefined;
  /** Whether the bound session is still live (a start that completed after its end runs nothing). */
  live(): boolean;
  start(run: BackgroundRunStart): Promise<BackgroundRunStarted>;
  finish(
    handle: string,
    answer: BackgroundRunAnswer,
    finishedAt: string,
  ): Promise<void>;
  get(handle: string): Promise<BackgroundRunRecord | undefined>;
  list(): Promise<BackgroundRunListing[]>;
  discard(handle: string): Promise<BackgroundRunDiscarded>;
}

export interface SessionBackgroundRunsOptions {
  readonly store: IBackgroundRuns;
  /** The host's registry of live keys: the one port to the store. */
  readonly keys: LiveSessionKeys;
  /** The key the server resolved for the call. */
  readonly key: SessionKey | undefined;
}

/** Binds `store` to `key` through the live-key port. */
export function sessionBackgroundRuns(
  options: SessionBackgroundRunsOptions,
): SessionBackgroundRuns {
  const { store, keys, key } = { ...options };
  const under = <T>(
    run: (key: SessionKey) => T | Promise<T>,
    without: () => T,
  ): Promise<T> =>
    key === undefined
      ? (async () => without())()
      : keys.operate(key, async () => run(key));
  return {
    key,
    live: () => key !== undefined && keys.isLive(key),
    start: (run) =>
      under(
        (own) => store.start(own, run),
        () => {
          throw new ServerRefusal('long_session_required');
        },
      ),
    finish: (handle, answer, finishedAt) =>
      under(
        (own) => store.finish(own, handle, answer, finishedAt),
        () => undefined,
      ),
    get: (handle) =>
      under(
        (own) => store.get(own, handle),
        () => undefined,
      ),
    list: () =>
      under(
        (own) => store.list(own),
        () => [],
      ),
    discard: (handle) =>
      under(
        (own) => store.discard(own, handle),
        () => 'not-available' as const,
      ),
  };
}
