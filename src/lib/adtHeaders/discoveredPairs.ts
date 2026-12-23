/**
 * What a system's discovery (`GET /sap/bc/adt/discovery`) tells the server
 * about that system. It is read once when a connection logs on, and kept for
 * the system (`AdtHeaderPairs.adopt`). No tool reads it during a call.
 *
 * **The class type** is a reading, never a rule: the media type the
 * discovery names for `/sap/bc/adt/oo/classes`. A class create sends it as
 * Accept and Content-Type (`class.create`, `behaviorImplementation.create`),
 * and a class metadata read sends it as Accept.
 * - When the discovery names one or more of the class types this server
 *   writes (`application/vnd.sap.adt.oo.classes.v1+xml` … `v4+xml`), the
 *   newest of them. The S/4HANA and ABAP cloud discoveries name `v4` alone,
 *   which is today's default.
 * - When it names the unversioned `application/vnd.sap.adt.oo.classes+xml`
 *   and none of those, the unversioned type.
 * - Otherwise nothing is decided and today's default (`v4`) stays: a
 *   collection with no type named, a discovery that does not list the
 *   collection, or only newer versions named. Measured on a 7.40 system
 *   (2026-12-23): its classes resource takes only the unversioned type, but
 *   no document it serves names that type — its discovery lists only its
 *   Enterprise Services workspace, its core discovery answers an empty body,
 *   its compatibility graph names features (`COM.SAP.ADT.OO classes`) and no
 *   media type. There a class create is answered SAP's refusal as it is.
 *
 * Nothing here decides a delete: whether the deletion framework is served is
 * not read from the discovery.
 *
 * A discovery that cannot be read, or that answers no collection, decides
 * nothing: today's defaults stay, and the logon logs that it read none.
 */

import type { IAdtHeaders } from '@mcp-abap-adt/interfaces-adt';
import type { AdtOperation } from './defaultPairs';

/** The collection a class is created in. */
export const CLASSES_COLLECTION = '/sap/bc/adt/oo/classes';

/** The unversioned class type. */
export const UNVERSIONED_CLASS_TYPE = 'application/vnd.sap.adt.oo.classes+xml';

/** The versioned class types this server writes, oldest first. */
export const WRITTEN_CLASS_TYPES = Object.freeze([
  'application/vnd.sap.adt.oo.classes.v1+xml',
  'application/vnd.sap.adt.oo.classes.v2+xml',
  'application/vnd.sap.adt.oo.classes.v3+xml',
  'application/vnd.sap.adt.oo.classes.v4+xml',
] as const);

/** The operations whose pair is the class type. */
const CLASS_TYPE_OPERATIONS: readonly AdtOperation[] = [
  'class.create',
  'behaviorImplementation.create',
];

/**
 * A system's discovery: each collection's path and the types it accepts,
 * and the titles of the workspaces it lists (what the capability map reads
 * as "this workspace is listed", `capabilities/capabilityMap.ts`).
 */
export interface SystemDiscovery {
  readonly accepts: ReadonlyMap<string, readonly string[]>;
  readonly workspaces: ReadonlySet<string>;
  /**
   * Each collection's template parameters (`{?a,b,…}` of its template
   * links; a collection with none, the empty set): what a support read
   * checks its form against (`supportReads/served.ts`).
   */
  readonly templates: ReadonlyMap<string, ReadonlySet<string>>;
}

/**
 * The class type the discovery names for the classes collection. `accepts`
 * holds its `app:accept` types, or is `undefined` when the collection is not
 * listed. Answers `undefined` when it names none this server writes (see the
 * file header).
 */
export function classTypeOf(
  accepts: readonly string[] | undefined,
): string | undefined {
  const named = accepts ?? [];
  for (let i = WRITTEN_CLASS_TYPES.length - 1; i >= 0; i -= 1) {
    const type = WRITTEN_CLASS_TYPES[i];
    if (type !== undefined && named.includes(type)) return type;
  }
  return named.includes(UNVERSIONED_CLASS_TYPE)
    ? UNVERSIONED_CLASS_TYPE
    : undefined;
}

/** The class type of `discovery` (`classTypeOf` of its classes collection). */
export function discoveredClassType(
  discovery: SystemDiscovery,
): string | undefined {
  return classTypeOf(discovery.accepts.get(CLASSES_COLLECTION));
}

/** The pairs `discovery` decides, by operation; an operation it does not decide is absent. */
export function discoveredPairs(
  discovery: SystemDiscovery,
): ReadonlyMap<AdtOperation, IAdtHeaders> {
  const pairs = new Map<AdtOperation, IAdtHeaders>();
  const type = discoveredClassType(discovery);
  if (type !== undefined) {
    const pair = Object.freeze({ accept: type, contentType: type });
    for (const operation of CLASS_TYPE_OPERATIONS) pairs.set(operation, pair);
  }
  return pairs;
}
