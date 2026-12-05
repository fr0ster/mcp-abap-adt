import { ServerRefusal } from '../auth/serverRefusal.js';
import { throwIfRequestAborted } from '../requestSignal.js';
import type {
  IResourceStore,
  ResourceInput,
  ResourceOwner,
  ResourceRecord,
  ResourceReference,
} from './index.js';

export interface ResourceTools {
  read(uri: string): Promise<ResourceRecord>;
  write(input: ResourceInput): Promise<ResourceReference>;
}

/** Bind the store to the authenticated caller, never to arguments supplied by a tool. */
export function resourceTools(
  store: IResourceStore,
  owner: () => ResourceOwner | Promise<ResourceOwner>,
  signal?: AbortSignal,
): ResourceTools {
  async function operation<T>(
    run: (scope: ResourceOwner) => Promise<T>,
  ): Promise<T> {
    const scope = await owner();
    if (signal !== undefined) throwIfRequestAborted(signal);
    try {
      return await run(scope);
    } catch {
      if (signal !== undefined) throwIfRequestAborted(signal);
      throw new ServerRefusal('resource_store_unavailable');
    }
  }

  return {
    async read(uri) {
      const record = await operation((scope) => store.read(scope, uri));
      if (record === undefined)
        throw new ServerRefusal('resource_not_available');
      return record;
    },
    write: (input) => operation((scope) => store.write(scope, input)),
  };
}
