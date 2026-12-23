/**
 * The discovery read at a connection's logon (`discoveredPairs.ts` says what
 * it decides). One request, `GET /sap/bc/adt/discovery`.
 */

import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { ILogger } from '@mcp-abap-adt/interfaces-utils';
import { createAdtClient } from '../clients';
import { analyseException, utilDiscoveryReading } from '../readings';
import { ourUtils } from '../strategies/resultSets';
import type { SystemDiscovery } from './discoveredPairs';

/**
 * The discovery of the system `connection` reaches. Answers `undefined` when
 * it cannot be read or answers no collection. Its workspaces' titles and
 * its collections' template parameters are kept beside the collections:
 * the capability map reads them (`capabilities/capabilityMap.ts`). A
 * collection listed by an absolute URL counts by its path where that URL
 * is under the system's own origin (`getBaseUrl`, asked only then); one on
 * another origin is not this system's and is dropped.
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
    // The system's origin is asked for only when a collection is listed by
    // an absolute URL: a discovery of paths alone asks for nothing more.
    const absolute = [
      ...reading.accepts.keys(),
      ...reading.templates.keys(),
    ].some((href) => !href.startsWith('/'));
    const origin = absolute ? await originOf(connection) : undefined;
    const accepts = placed(reading.accepts, origin, (kept, more) => [
      ...kept,
      ...more,
    ]);
    if (accepts.size === 0) return undefined;
    return {
      accepts,
      workspaces: reading.workspaces,
      templates: placed(
        reading.templates,
        origin,
        (kept, more) => new Set([...kept, ...more]),
      ),
    };
  } catch {
    return undefined;
  }
}

/** The origin of the system `connection` reaches (`https://host:port`); `undefined` when it names none. */
async function originOf(
  connection: IAbapConnection,
): Promise<string | undefined> {
  try {
    const base = await connection.getBaseUrl();
    return base === undefined || base === '' ? undefined : new URL(base).origin;
  } catch {
    return undefined;
  }
}

/**
 * `byHref` keyed by each collection's path: a path as listed; an absolute
 * URL by its path where it is under `origin` (the system's own), else
 * dropped — another host's collection is not this system's. Two hrefs of
 * one path are joined by `join`.
 */
function placed<V>(
  byHref: ReadonlyMap<string, V>,
  origin: string | undefined,
  join: (kept: V, more: V) => V,
): ReadonlyMap<string, V> {
  const out = new Map<string, V>();
  for (const [href, value] of byHref) {
    const path = pathOf(href, origin);
    if (path === undefined) continue;
    const kept = out.get(path);
    out.set(path, kept === undefined ? value : join(kept, value));
  }
  return out;
}

/** The path of a collection `href`, as `placed` reads it. */
function pathOf(href: string, origin: string | undefined): string | undefined {
  if (href.startsWith('/')) return href;
  if (origin === undefined) return undefined;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return undefined;
  }
  return url.origin === origin ? url.pathname : undefined;
}
