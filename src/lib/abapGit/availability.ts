/**
 * Whether the system a connection reaches serves abapGit through ADT: its
 * discovery lists `/sap/bc/adt/abapgit/repos` (spec §4.5). Discovery does
 * not tell the two route sets apart (spec §2.1): the route set is the
 * system kind's, whether abapGit is there at all the discovery's.
 *
 * The answer is kept by the system the connection reaches (its system key,
 * `adtSystemKey`), never by `state_handle` or instance, for the process: no
 * clock expires it. A failed or unreadable discovery is not kept — that
 * request answers "not served" (fail closed) and the next one reads again.
 * The connection-reset hook drops every kept answer.
 *
 * A server keeps the answer from the discovery it reads at a connection's
 * logon (`keepAbapGitServed`), so a call to a system whose logon read the
 * discovery sends no discovery of its own; the read at call time is only for
 * a system whose logon read none (an unreadable discovery, a host's own
 * connection, an embedder) or after a reset.
 */

import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { ILogger } from '@mcp-abap-adt/interfaces-utils';
import { createAdtClient } from '../clients';
import { registerConnectionResetHook } from '../connectionEvents';
import { analyseException, utilDiscoveryCollections } from '../readings';
import { ourUtils } from '../strategies/resultSets';

/** The collection whose presence in the discovery means abapGit is served. */
export const ABAPGIT_REPOS_COLLECTION = '/sap/bc/adt/abapgit/repos';

/** The kept answers, by system key. */
const servedBySystem = new Map<string, boolean>();

/** The read in flight per system key, shared by every concurrent caller. */
const reading = new Map<string, Promise<boolean>>();

/**
 * The cache's generation: the reset hook bumps it, so a read started before
 * a reset never fills the cache after it.
 */
let generation = 0;

registerConnectionResetHook(() => {
  generation += 1;
  servedBySystem.clear();
  reading.clear();
});

/**
 * Keeps, for `system` (its system key, `adtSystemKey`), whether abapGit is
 * served, from the collections of the discovery its logon read: no
 * collection answered keeps nothing, as an unreadable read does.
 */
export function keepAbapGitServed(
  system: string,
  collections: ReadonlyMap<string, unknown>,
): void {
  if (collections.size === 0) return;
  servedBySystem.set(system, collections.has(ABAPGIT_REPOS_COLLECTION));
}

/**
 * Whether the system `connection` reaches serves abapGit. `system` is that
 * system's key (`adtSystemKey`); `undefined` when it cannot be named — the
 * answer is then read and not kept. One discovery read per system key: a
 * kept answer, else the read in flight, shared by concurrent callers; a
 * failed read, or a discovery that answers no collection, answers `false`
 * and keeps nothing; a read started before a reset keeps nothing either.
 */
export async function abapGitServed(
  connection: IAbapConnection,
  system: string | undefined,
  logger?: ILogger,
): Promise<boolean> {
  if (system === undefined) {
    return (await readServed(connection, logger)) ?? false;
  }
  const kept = servedBySystem.get(system);
  if (kept !== undefined) return kept;
  const inFlight = reading.get(system);
  if (inFlight !== undefined) return inFlight;
  const started = generation;
  const read = readServed(connection, logger).then((served) => {
    if (generation === started) {
      reading.delete(system);
      if (served !== undefined) servedBySystem.set(system, served);
    }
    return served ?? false;
  });
  reading.set(system, read);
  return read;
}

/** The discovery's answer: served or not, `undefined` when it cannot be read. */
async function readServed(
  connection: IAbapConnection,
  logger: ILogger | undefined,
): Promise<boolean | undefined> {
  let collections: ReadonlySet<string>;
  try {
    const read = await createAdtClient(connection, logger)
      .getUtils({ ...ourUtils, discovery: utilDiscoveryCollections })
      .discovery({}, { analyse: analyseException });
    if (!read.ok) return undefined;
    collections = read.getResult().value;
  } catch {
    return undefined;
  }
  if (collections.size === 0) return undefined;
  return collections.has(ABAPGIT_REPOS_COLLECTION);
}
