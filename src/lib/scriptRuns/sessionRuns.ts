/**
 * The script-run store bound to one session key (spec §2.2, §2.3): what a
 * run, a tool call and a run's own record reach — never a bare store. Every
 * operation under the key passes the live-key port (`keys.operate`): a key
 * that is no longer live is refused `state_unavailable` ("the session this
 * run belonged to has ended"), and the operation counts as in flight for the
 * session's end sequence until it settles.
 *
 * Without a key (a Streamable HTTP call outside a long session) nothing is
 * asked of the store: no run is visible (`get` answers none, `list` an empty
 * list, `discard` not available) and a reservation is refused
 * `long_session_required`.
 */

import { ServerRefusal } from '../auth/serverRefusal';
import type { LiveSessionKeys, SessionKey } from '../state/sessionKeys';
import type {
  IScriptRuns,
  ScriptRunAnswer,
  ScriptRunDiscarded,
  ScriptRunListing,
  ScriptRunReserved,
} from './contract';

/** The store as one session reaches it. */
export interface SessionScriptRuns {
  /** The session key the store is bound to; `undefined` outside a long session. */
  readonly key: SessionKey | undefined;
  /** Whether the bound session is still live (a run held after its end is stopped). */
  live(): boolean;
  reserve(startedAt: string): Promise<ScriptRunReserved>;
  begin(handle: string): Promise<void>;
  finish(handle: string, answer: ScriptRunAnswer): Promise<'kept' | 'refused'>;
  get(handle: string): Promise<ScriptRunAnswer | undefined>;
  list(): Promise<ScriptRunListing[]>;
  discard(handle: string): Promise<ScriptRunDiscarded>;
}

export interface SessionScriptRunsOptions {
  readonly store: IScriptRuns;
  /** The host's registry of live keys: the one port to the store. */
  readonly keys: LiveSessionKeys;
  /** The key the server resolved for the call; a run's own, captured at its start. */
  readonly key: SessionKey | undefined;
}

/** Binds `store` to `key` through the live-key port. */
export function sessionScriptRuns(
  options: SessionScriptRunsOptions,
): SessionScriptRuns {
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
    reserve: (startedAt) =>
      under(
        (own) => store.reserve(own, startedAt),
        () => {
          throw new ServerRefusal('long_session_required');
        },
      ),
    begin: (handle) =>
      under(
        (own) => store.begin(own, handle),
        () => undefined,
      ),
    finish: (handle, answer) =>
      under(
        (own) => store.finish(own, handle, answer),
        () => 'refused' as const,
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
