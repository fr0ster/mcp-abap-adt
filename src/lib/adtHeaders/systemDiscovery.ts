/**
 * The discovery read at a connection's logon (`discoveredPairs.ts` says what
 * it decides). One request, `GET /sap/bc/adt/discovery`.
 */

import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { ILogger } from '@mcp-abap-adt/interfaces-utils';
import { ADT_ROOT } from '../capabilities/capabilityMap';
import { createAdtClient } from '../clients';
import { analyseException, utilDiscoveryReading } from '../readings';
import { ourUtils } from '../strategies/resultSets';
import type { SystemDiscovery } from './discoveredPairs';

/**
 * The discovery of the system `connection` reaches. Answers `undefined` when
 * it cannot be read or answers no collection. Its workspaces' titles and
 * its collections' template parameters are kept beside the collections:
 * the capability map reads them (`capabilities/capabilityMap.ts`). A
 * collection listed by an absolute URL counts by its path under
 * `/sap/bc/adt/`, whatever its origin (a proxy, an approuter, a host alias):
 * no origin is matched, and the connection is asked nothing more.
 */
export async function readSystemDiscovery(
  connection: IAbapConnection,
  logger?: ILogger,
): Promise<SystemDiscovery | undefined> {
  try {
    const read = await createAdtClient(connection, logger)
      .getUtils({ ...ourUtils, discovery: utilDiscoveryReading })
      .discovery({}, { analyse: analyseException });
    if (!read.ok) return undefined;
    const reading = read.getResult().value;
    if (reading === undefined) return undefined;
    const accepts = placed(reading.accepts, (kept, more) => [...kept, ...more]);
    if (accepts.size === 0) return undefined;
    return {
      accepts,
      workspaces: reading.workspaces,
      templates: placed(
        reading.templates,
        (kept, more) => new Set([...kept, ...more]),
      ),
    };
  } catch {
    return undefined;
  }
}

/**
 * `byHref` keyed by each collection's path: a path as listed; an absolute
 * URL by its path when that is under `/sap/bc/adt/`, whatever its origin —
 * a proxy, an approuter or a host alias answers for the same system under
 * another host, so no origin is matched (and nothing more is asked of the
 * connection). Any other href is dropped. Two hrefs of one path are joined
 * by `join`.
 */
function placed<V>(
  byHref: ReadonlyMap<string, V>,
  join: (kept: V, more: V) => V,
): ReadonlyMap<string, V> {
  const out = new Map<string, V>();
  for (const [href, value] of byHref) {
    const path = pathOf(href);
    if (path === undefined) continue;
    const kept = out.get(path);
    out.set(path, kept === undefined ? value : join(kept, value));
  }
  return out;
}

/** The path of a collection `href`, as `placed` reads it. */
function pathOf(href: string): string | undefined {
  if (href.startsWith('/')) return href;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return undefined;
  }
  return url.pathname.startsWith(ADT_ROOT) ? url.pathname : undefined;
}
