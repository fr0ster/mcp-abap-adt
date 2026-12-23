/**
 * Whether the system a connection reaches serves abapGit through ADT
 * (spec §4.5), read from the system's capability map
 * (`capabilities/capabilityMap.ts`): built from the discovery its logon
 * read, kept for the system by the owner of the header pairs
 * (`AdtHeaderPairs`). Discovery does not tell the two route sets apart
 * (spec §2.1): the route set is the system kind's, whether abapGit is there
 * at all the map's.
 *
 * - `served` (the discovery lists `/sap/bc/adt/abapgit/repos`): served.
 * - `not-served` (it lists the `abapGit Repositories` workspace without
 *   the collection): not served — the call is refused `abapgit_not_served`
 *   with nothing sent.
 * - `unknown` (no discovery adopted for the system, or one not listing that
 *   workspace): the call goes on and SAP's answer decides, as for every
 *   unknown capability.
 *
 * Nothing is sent to decide it, nothing is kept here, and no call reads the
 * discovery.
 */

import type { CapabilityMap } from '../capabilities/capabilityMap';

/** The collection whose presence in the discovery means abapGit is served. */
export const ABAPGIT_REPOS_COLLECTION = '/sap/bc/adt/abapgit/repos';

/** Whether the system whose capability map is `map` may be sent an abapGit call. */
export function abapGitServedIn(map: CapabilityMap): boolean {
  return map['abapgit/repos'].state !== 'not-served';
}
