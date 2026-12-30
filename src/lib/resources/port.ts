import {
  resourceContentRefusalWords,
  resourceInUseWords,
  resourceKindNotKeptWords,
  resourceTooLargeWords,
  ServerRefusal,
} from '../auth/serverRefusal.js';
import type { LibraryScriptInterface } from '../description/librarySection.js';
import { throwIfRequestAborted } from '../requestSignal.js';
import type { LiveSessionKeys, SessionKey } from '../state/sessionKeys.js';
import {
  descriptionOf,
  type FindableScripts,
  type IResourceStore,
  offeredResourceScopes,
  type ProviderKind,
  type ResourceInput,
  type ResourceKind,
  type ResourceRecord,
  type ResourceReference,
} from './index.js';
import { GUIDE_FORMAT_WORDS, guideFaults } from './ownGuides.js';
import {
  ownProfileFaults,
  PROFILE_FORMAT_WORDS,
  type ProfileRules,
} from './ownProfiles.js';
import {
  isListedPrompt,
  ownPromptFaults,
  PROMPT_FORMAT_WORDS,
  promptsThatNeed,
} from './ownPrompts.js';
import { listedScripts } from './ownScripts.js';
import {
  matchesQuery,
  type ProviderEntry,
  type ResourceProvider,
} from './providers.js';
import type { ProviderSetKind, ProviderView } from './providerView.js';
import { checkNameFree } from './scriptConflicts.js';

/** The scope a provider's resource is listed and read with. */
export const PROVIDER_SCOPE = 'provider';

/**
 * A resource as the port lists it: a store's reference, or a provider's
 * entry (`scope: 'provider'`, its kind possibly `catalog`).
 */
export interface ListedResource extends Omit<ResourceReference, 'kind'> {
  readonly kind: ProviderKind;
}

/** A resource as the port reads it: its listing and its text. */
export interface ReadResourceRecord extends ListedResource {
  readonly text: string;
}

/** A resource just written. */
export interface WrittenResource extends ResourceReference {
  /** A script whose name could not be checked against every other: some could not be read. */
  readonly nameUnchecked?: boolean | undefined;
}

/**
 * The resource operations a tool or a script's own call reaches: bound to
 * one session key and the live-key registry, never a bare store (spec
 * §2.3), and to the server's resource providers.
 */
export interface ResourceTools {
  read(uri: string): Promise<ReadResourceRecord>;
  write(input: ResourceInput): Promise<WrittenResource>;
  /** The resources the caller reaches whose URI or description holds every word of `query`. */
  list(query?: string): Promise<readonly ListedResource[]>;
  /** The providers' resources alone, the store not asked. */
  listProvided(): readonly ListedResource[];
  /** The user's own scripts the caller reaches, with their texts, for the script finder: the store's, no provider's. */
  ownScripts(): Promise<FindableScripts>;
  /** The scripts the providers serve to be run by their URI, each with its header. */
  libraryScripts(): readonly LibraryScriptInterface[];
  /** The family of the server's tools: how its words name them. */
  readonly setKind: ProviderSetKind;
  /** The URI discarded. */
  discard(uri: string): Promise<string>;
}

interface ResourceToolsCommon {
  /**
   * The session key the server resolved for the call — for a script's own
   * call, the key captured at its start. `undefined` outside a long
   * session: the store is asked without a key (what it reaches is the
   * store's), and a write is refused.
   */
  readonly key: SessionKey | undefined;
  readonly signal?: AbortSignal | undefined;
  /** The family of the server's tools; absent: core. */
  readonly setKind?: ProviderSetKind | undefined;
}

/** The store and its live-key port, in either mode; or none, providers only. */
type ResourceToolsStore =
  | {
      readonly store: IResourceStore;
      /** The kinds the store is asked to write (`offeredResourceKinds`). */
      readonly kinds: readonly ResourceKind[];
      /** The host's registry of live keys: the one port to the store. */
      readonly keys: LiveSessionKeys;
      /** What a write of an own profile or prompt is judged by. */
      readonly profileRules: ProfileRules;
      /**
       * A prompt a server lists was written or discarded; `shared`: every
       * session reaches it, not this one alone.
       */
      readonly promptsChanged?: ((shared: boolean) => void) | undefined;
      /** `all` (the default): the store and the providers. */
      readonly mode?: 'all' | undefined;
    }
  | {
      readonly store?: undefined;
      readonly kinds?: undefined;
      readonly keys?: undefined;
      readonly profileRules?: undefined;
      readonly promptsChanged?: undefined;
      /**
       * No store: the providers alone, listed and read; a write is
       * `resource_store_unavailable`. A store is never given with this
       * mode.
       */
      readonly mode: 'providers-only';
    };

/** The server's resource providers and the view each is asked with; or none. */
type ResourceToolsProviders =
  | {
      readonly providers?: undefined;
      readonly view?: undefined;
    }
  | {
      readonly providers: readonly ResourceProvider[];
      readonly view: ProviderView;
    };

export type ResourceToolsOptions = ResourceToolsCommon &
  ResourceToolsStore &
  ResourceToolsProviders;

/** A provider's entry as the port lists it; its `bytes`, which a provider may have to count, only when read. */
function listedEntryOf(entry: ProviderEntry): ListedResource {
  const { uri, kind, mime_type, description } = entry;
  return {
    uri,
    kind,
    scope: PROVIDER_SCOPE,
    mime_type,
    get bytes(): number {
      return entry.bytes;
    },
    ...descriptionOf({ description }),
  };
}

/**
 * What is wrong with the document of a write, and what its kind's format
 * is; `undefined` where nothing is, and for a kind whose text is not read.
 */
async function contentFaults(
  { kind, text, scope }: ResourceInput,
  store: IResourceStore,
  key: SessionKey,
  rules: ProfileRules,
): Promise<
  { readonly faults: readonly string[]; readonly format: string } | undefined
> {
  const found =
    kind === 'guide'
      ? { faults: guideFaults(text), format: GUIDE_FORMAT_WORDS }
      : kind === 'profile'
        ? {
            faults: await ownProfileFaults(text, store, key, rules),
            format: PROFILE_FORMAT_WORDS,
          }
        : kind === 'prompt'
          ? {
              faults: await ownPromptFaults(
                text,
                scope ?? onlyScopeOf(store, kind),
                store,
                key,
                rules,
              ),
              format: PROMPT_FORMAT_WORDS,
            }
          : undefined;
  return found === undefined || found.faults.length === 0 ? undefined : found;
}

/** Where a write of `kind` that names no scope goes, where `store` offers one scope alone for it. */
function onlyScopeOf(
  store: IResourceStore,
  kind: ResourceKind,
): string | undefined {
  const [only, ...others] = offeredResourceScopes(store).filter(({ kinds }) =>
    kinds.includes(kind),
  );
  return others.length === 0 ? only?.name : undefined;
}

/**
 * Whether no session owns `uri`. A listing that fails says nothing of the
 * write or the discard it stands beside: then everyone is told.
 */
async function isShared(store: IResourceStore, uri: string): Promise<boolean> {
  try {
    return (await store.list(undefined)).some((each) => each.uri === uri);
  } catch {
    return true;
  }
}

/**
 * Binds the store to the call's session key through the live-key port:
 * every operation under a key passes `keys.operate`, which refuses a key
 * that is not live (`state_unavailable`: the session ended) and counts the
 * operation as in flight until it settles. Without a key the store is asked
 * for what no session owns; a write is refused `long_session_required`. A
 * write of a kind the store does not offer (`kinds`) is refused
 * `resource_kind_not_kept`, the store not asked; one of a guide, a
 * profile or a prompt with a fault `resource_content_invalid`, nothing
 * written; a script whose name another one in reach has
 * `script_name_conflict`, nothing written. A discard of a guide or a profile that a stored prompt in reach
 * names is `resource_in_use`. A
 * store's own failure is `resource_store_unavailable`; a write larger than
 * the store's bound `resource_too_large`; a write the store refused for its
 * scope `resource_scope_refused`, in fixed words (the store's reason is
 * never stated). The input, its `scope` included, reaches the store as
 * given: the port routes nothing.
 *
 * The providers (`providers`, asked with `view`) come after the store: a
 * listing is the store's references, then each provider's entries (scope
 * `provider`), every one filtered by `query` (`matchesQuery`); a URI under
 * a provider's prefix is read from that provider — `undefined` is
 * `resource_not_available` — and is never discarded
 * (`resource_not_available`). In `providers-only` mode (no store) the store
 * is neither listed nor read: any other URI is `resource_not_available`.
 */
export function resourceTools(options: ResourceToolsOptions): ResourceTools {
  const own = { ...options };
  const { key, signal } = own;
  const providers = own.providers ?? [];
  const view = own.view;
  const store =
    own.store === undefined
      ? undefined
      : {
          store: own.store,
          keys: own.keys,
          kinds: own.kinds,
          profileRules: own.profileRules,
          promptsChanged: own.promptsChanged,
        };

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
    return key === undefined || store === undefined
      ? asked()
      : store.keys.operate(key, asked);
  }

  /** The provider whose prefix `uri` is under; `undefined` for none. */
  function providerOf(uri: string): ResourceProvider | undefined {
    return providers.find((provider) => uri.startsWith(provider.prefix));
  }

  function provided(): readonly ListedResource[] {
    return view === undefined
      ? []
      : providers.flatMap((provider) => provider.list(view).map(listedEntryOf));
  }

  /** What the names of scripts are told by. */
  const names: Pick<
    ResourceTools,
    'libraryScripts' | 'ownScripts' | 'setKind'
  > = {
    setKind: own.setKind ?? 'core',
    libraryScripts: () =>
      view === undefined
        ? []
        : providers.flatMap(
            (provider) => provider.scriptInterfaces?.(view) ?? [],
          ),
    async ownScripts() {
      if (store === undefined) return { scripts: [], unread: false };
      const found = await operation(
        (key) =>
          store.store.findableScripts?.(key) ?? listedScripts(store.store, key),
      );
      if (signal !== undefined) throwIfRequestAborted(signal);
      return found;
    },
  };

  return {
    async read(uri) {
      const provider = providerOf(uri);
      if (provider !== undefined && view !== undefined) {
        if (signal !== undefined) throwIfRequestAborted(signal);
        const found = provider.read(uri, view);
        if (found === undefined) {
          throw new ServerRefusal('resource_not_available');
        }
        return { ...listedEntryOf(found.entry), text: found.text };
      }
      if (store === undefined) {
        throw new ServerRefusal('resource_not_available');
      }
      const record: ResourceRecord | undefined = await operation((key) =>
        store.store.read(key, uri),
      );
      if (record === undefined)
        throw new ServerRefusal('resource_not_available');
      return record;
    },
    async write(input) {
      if (store === undefined) {
        throw new ServerRefusal('resource_store_unavailable');
      }
      if (key === undefined) throw new ServerRefusal('long_session_required');
      const nameUnchecked =
        input.kind === 'script' &&
        store.kinds.includes('script') &&
        (await checkNameFree(names, input.text));
      // Inside the operation: a session that ended is told so first.
      const written = await operation(async () => {
        if (!store.kinds.includes(input.kind)) {
          return { refused: 'kind' as const };
        }
        const invalid = await contentFaults(
          input,
          store.store,
          key,
          store.profileRules,
        );
        if (invalid !== undefined) {
          return { refused: 'content' as const, ...invalid };
        }
        if (signal !== undefined) throwIfRequestAborted(signal);
        const kept = await store.store.write(key, input);
        if (
          !('refused' in kept) &&
          kept.kind === 'prompt' &&
          isListedPrompt(input.text, store.profileRules)
        ) {
          store.promptsChanged?.(await isShared(store.store, kept.uri));
        }
        return kept;
      });
      if ('refused' in written) {
        if (written.refused === 'kind') {
          throw new ServerRefusal(
            'resource_kind_not_kept',
            resourceKindNotKeptWords(store.kinds),
          );
        }
        if (written.refused === 'content') {
          throw new ServerRefusal(
            'resource_content_invalid',
            resourceContentRefusalWords(
              input.kind,
              written.faults,
              written.format,
            ),
          );
        }
        if (written.refused === 'scope') {
          throw new ServerRefusal('resource_scope_refused');
        }
        throw new ServerRefusal(
          'resource_too_large',
          resourceTooLargeWords(written.maxMegabytes),
        );
      }
      return nameUnchecked ? { ...written, nameUnchecked } : written;
    },
    async list(query) {
      const stored: readonly ListedResource[] =
        store === undefined
          ? []
          : await operation((key) => store.store.list(key));
      if (signal !== undefined) throwIfRequestAborted(signal);
      return [...stored, ...provided()].filter((resource) =>
        matchesQuery(resource, query),
      );
    },
    listProvided: provided,
    ...names,
    async discard(uri) {
      if (providerOf(uri) !== undefined || store === undefined) {
        throw new ServerRefusal('resource_not_available');
      }
      const answer = await operation(async (key) => {
        // Read only where a prompt can be discarded, or name what is.
        const record = store.kinds.includes('prompt')
          ? await store.store.read(key, uri)
          : undefined;
        const needed =
          record?.kind === 'guide' || record?.kind === 'profile'
            ? await promptsThatNeed(uri, store.store, key, store.profileRules)
            : [];
        if (needed.length > 0) return { needed };
        const listed =
          record?.kind === 'prompt' &&
          isListedPrompt(record.text, store.profileRules);
        const shared = listed && (await isShared(store.store, uri));
        const discarded = await store.store.discard(key, uri);
        if (discarded && listed) store.promptsChanged?.(shared);
        return { discarded };
      });
      if (answer.needed !== undefined) {
        throw new ServerRefusal(
          'resource_in_use',
          resourceInUseWords(answer.needed),
        );
      }
      if (!answer.discarded) throw new ServerRefusal('resource_not_available');
      return uri;
    },
  };
}
