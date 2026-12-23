/**
 * What a system's discovery (`GET /sap/bc/adt/discovery`) tells the server
 * about that system. It is read once when a connection logs on, and kept for
 * the system (`AdtHeaderPairs.adopt`). No tool reads it during a call.
 *
 * - **The class type.** This is the media type the discovery names for
 *   `/sap/bc/adt/oo/classes`. A class create sends it as Accept and
 *   Content-Type (`class.create`, `behaviorImplementation.create`), and a
 *   class metadata read sends it as Accept.
 *   - When the discovery names one or more of the class types this server
 *     writes (`application/vnd.sap.adt.oo.classes.v1+xml` … `v4+xml`), the
 *     newest of them. The S/4HANA and ABAP cloud discoveries name `v4`
 *     alone, which is today's default.
 *   - When it names none of those, the unversioned
 *     `application/vnd.sap.adt.oo.classes+xml`. This covers a discovery that
 *     names only the unversioned type, names no type for the collection, or
 *     does not list the collection at all. Measured on a 7.40 system: its
 *     discovery names no type for any collection (one lists the classes
 *     collection without an `app:accept`, another lists only its Enterprise
 *     Services workspace). Its classes resource serves the unversioned type
 *     alone; `v1` … `v4` are answered `ExceptionContentHandlerNotFound`.
 *   - When it names only class types this server does not write (a newer
 *     version), nothing is decided: the default (`v4`) stays.
 * - **The deletion framework.** This is whether the discovery lists
 *   `/sap/bc/adt/deletion/delete`. A 7.40 discovery does not, and a delete
 *   through it is answered `404` there. A delete is refused, with nothing
 *   sent, where the collection is not listed (`deleteIfDeletable`).
 *
 * A discovery that cannot be read, or that answers no collection, decides
 * nothing: today's defaults stay, and the logon logs that it read none.
 */

import type { IAdtHeaders } from '@mcp-abap-adt/interfaces-adt';
import type { AdtOperation } from './defaultPairs';

/** The collection a class is created in. */
export const CLASSES_COLLECTION = '/sap/bc/adt/oo/classes';

/** The deletion framework's delete. */
export const DELETION_COLLECTION = '/sap/bc/adt/deletion/delete';

/** The unversioned class type, what a system naming no versioned one takes. */
export const UNVERSIONED_CLASS_TYPE = 'application/vnd.sap.adt.oo.classes+xml';

/** The versioned class types this server writes, oldest first. */
export const WRITTEN_CLASS_TYPES = Object.freeze([
  'application/vnd.sap.adt.oo.classes.v1+xml',
  'application/vnd.sap.adt.oo.classes.v2+xml',
  'application/vnd.sap.adt.oo.classes.v3+xml',
  'application/vnd.sap.adt.oo.classes.v4+xml',
] as const);

/** The prefix every class media type starts with. */
const CLASS_TYPE_PREFIX = 'application/vnd.sap.adt.oo.classes';

/** The operations whose pair is the class type. */
const CLASS_TYPE_OPERATIONS: readonly AdtOperation[] = [
  'class.create',
  'behaviorImplementation.create',
];

/** A system's discovery: each collection's path and the types it accepts. */
export interface SystemDiscovery {
  readonly accepts: ReadonlyMap<string, readonly string[]>;
}

/**
 * The class type for what the discovery names for the classes collection.
 * `accepts` holds its `app:accept` types, or is `undefined` when the
 * collection is not listed. Answers `undefined` when the discovery names only
 * class types this server does not write (see the file header).
 */
export function classTypeOf(
  accepts: readonly string[] | undefined,
): string | undefined {
  const named = accepts ?? [];
  for (let i = WRITTEN_CLASS_TYPES.length - 1; i >= 0; i -= 1) {
    const type = WRITTEN_CLASS_TYPES[i];
    if (type !== undefined && named.includes(type)) return type;
  }
  if (named.includes(UNVERSIONED_CLASS_TYPE)) return UNVERSIONED_CLASS_TYPE;
  const namesAClassType = named.some((type) =>
    type.startsWith(CLASS_TYPE_PREFIX),
  );
  return namesAClassType ? undefined : UNVERSIONED_CLASS_TYPE;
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
