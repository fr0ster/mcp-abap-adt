import type { ListedResource, ResourceTools } from '../../lib/resources/port';

/** The resource port of a server whose providers list `uris`; nothing else is asked of it. */
export function resourcesListing(uris: readonly string[]): ResourceTools {
  const listed: readonly ListedResource[] = uris.map((uri) => ({
    uri,
    kind: 'script',
    scope: 'provider',
    mime_type: 'text/javascript',
    bytes: 0,
  }));
  const unused = () => Promise.reject(new Error('not asked in this test'));
  return {
    read: unused,
    write: unused,
    list: unused,
    listProvided: () => listed,
    ownScripts: unused,
    libraryScripts: () => [],
    setKind: 'core',
    discard: unused,
  };
}
