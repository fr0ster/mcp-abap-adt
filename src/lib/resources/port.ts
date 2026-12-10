import { resourceTooLargeWords, ServerRefusal } from '../auth/serverRefusal.js';
import { throwIfRequestAborted } from '../requestSignal.js';
import type { LiveSessionKeys, SessionKey } from '../state/sessionKeys.js';
import type {
  IResourceStore,
  ResourceInput,
  ResourceRecord,
  ResourceReference,
} from './index.js';

/**
 * The resource operations a tool or a script's own call reaches: bound to
 * one session key and the live-key registry, never a bare store (spec
 * §2.3).
 */
export interface ResourceTools {
  read(uri: string): Promise<ResourceRecord>;
  write(input: ResourceInput): Promise<ResourceReference>;
  list(): Promise<readonly ResourceReference[]>;
  /** The URI discarded. */
  discard(uri: string): Promise<string>;
}

export interface ResourceToolsOptions {
  readonly store: IResourceStore;
  /** The host's registry of live keys: the one port to the store. */
  readonly keys: LiveSessionKeys;
  /**
   * The session key the server resolved for the call — for a script's own
   * call, the key captured at its start. `undefined` outside a long
   * session: the store is asked without a key (what it reaches is the
   * store's), and a write is refused.
   */
  readonly key: SessionKey | undefined;
  readonly signal?: AbortSignal | undefined;
}

/**
 * Binds the store to the call's session key through the live-key port:
 * every operation under a key passes `keys.operate`, which refuses a key
 * that is not live (`state_unavailable`: the session ended) and counts the
 * operation as in flight until it settles. Without a key the store is asked
 * for what no session owns; a write is refused `long_session_required`. A
 * store's own failure is `resource_store_unavailable`; a write larger than
 * the store's bound `resource_too_large`; a write the store refused for its
 * scope `resource_scope_refused`, in fixed words (the store's reason is
 * never stated). The input, its `scope` included, reaches the store as
 * given: the port routes nothing.
 */
export function resourceTools(options: ResourceToolsOptions): ResourceTools {
  const { store, keys, key, signal } = { ...options };

  function operation<T>(
    run: (key: SessionKey | undefined) => Promise<T>,
  ): Promise<T> {
    if (signal !== undefined) throwIfRequestAborted(signal);
    const asked = async (): Promise<T> => {
      try {
        return await run(key);
      } catch {
        if (signal !== undefined) throwIfRequestAborted(signal);
        throw new ServerRefusal('resource_store_unavailable');
      }
    };
    // The port's own refusal (a key no longer live) reaches the caller as it is.
    return key === undefined ? asked() : keys.operate(key, asked);
  }

  return {
    async read(uri) {
      const record = await operation((own) => store.read(own, uri));
      if (record === undefined)
        throw new ServerRefusal('resource_not_available');
      return record;
    },
    async write(input) {
      if (key === undefined) throw new ServerRefusal('long_session_required');
      const written = await operation(() => store.write(key, input));
      if ('refused' in written) {
        if (written.refused === 'scope') {
          throw new ServerRefusal('resource_scope_refused');
        }
        throw new ServerRefusal(
          'resource_too_large',
          resourceTooLargeWords(written.maxMegabytes),
        );
      }
      return written;
    },
    list: async () => operation((own) => store.list(own)),
    async discard(uri) {
      const discarded = await operation((own) => store.discard(own, uri));
      if (!discarded) throw new ServerRefusal('resource_not_available');
      return uri;
    },
  };
}
