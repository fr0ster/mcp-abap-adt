/**
 * What the launchers' store gives the script finder
 * (`IResourceStore.findableScripts`): the session's scripts, the global
 * ones and the operator's files, each read at the call as `read` reads it.
 * The operator's files are found here and still not listed (owner,
 * 2026-12-30).
 */
import { readdir } from 'node:fs/promises';
import {
  type FindableScripts,
  OPERATOR_SCRIPT_URI_PREFIX,
  type ResourceRecord,
  type ResourceReference,
} from '@mcp-abap-adt/lib/embeddable';

/** The URIs one place of a store holds. */
type Listed = readonly Pick<ResourceReference, 'uri'>[];

/** The `.js` files of the operator's `directory` by name, each by its URI; none where none is configured. */
export async function operatorScripts(
  directory: string | undefined,
): Promise<Listed> {
  if (directory === undefined) return [];
  return (await readdir(directory))
    .filter((name) => name.endsWith('.js'))
    .sort()
    .map((name) => ({
      uri: OPERATOR_SCRIPT_URI_PREFIX + encodeURIComponent(name),
    }));
}

/**
 * Every script `places` list, in their order, each as `read` answers it:
 * what it does not take for a script is none. A place that cannot be
 * listed, or a script that cannot be read, hides nothing else: `unread`
 * says there was one.
 */
export async function scriptsOf(
  places: readonly (() => Promise<Listed>)[],
  read: (uri: string) => Promise<ResourceRecord | undefined>,
): Promise<FindableScripts> {
  const scripts: ResourceRecord[] = [];
  let unread = false;
  for (const place of places) {
    try {
      for (const { uri } of await place()) {
        try {
          const record = await read(uri);
          if (record?.kind === 'script') scripts.push(record);
        } catch {
          unread = true;
        }
      }
    } catch {
      unread = true;
    }
  }
  return { scripts, unread };
}
