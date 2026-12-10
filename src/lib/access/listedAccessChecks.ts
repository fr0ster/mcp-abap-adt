/**
 * The simple strategy (spec §3.3): the configured lists matched by name and
 * prefix. It reads one thing from SAP: a package create's given parent
 * (`readableParent`). A subtree entry needs the package tree and is refused
 * at construction.
 */

import { accessRefusalWords, ServerRefusal } from '../auth/serverRefusal.js';
import { ParameterRefusal } from '../config/authParameters.js';
import {
  type AccessCall,
  type AccessVerdict,
  ALLOWED,
  type IAccessChecks,
  type IPackageReader,
  type NamedValue,
} from './accessChecks.js';
import {
  type AccessLists,
  type NameEntry,
  objectNameCharacters,
  type PackageEntry,
} from './accessLists.js';
import { sqlTablesOf } from './sqlTables.js';

/** Whether a name or prefix entry names `value`. */
export function entryNames(
  entry: NameEntry | PackageEntry,
  value: string,
): boolean {
  if (entry.kind === 'prefix') return value.startsWith(entry.name);
  return value === entry.name;
}

/** The first of `values` no entry names, if any. */
export function firstOutside(
  values: readonly NamedValue[],
  entries: readonly (NameEntry | PackageEntry)[],
): NamedValue | undefined {
  return values.find(
    (named) => !entries.some((entry) => entryNames(entry, named.value)),
  );
}

/** The verdict on the call's requests and tables, the packages left aside. */
export async function requestsAndTables(
  call: AccessCall,
  lists: AccessLists,
): Promise<AccessVerdict> {
  if (lists.allowedRequests !== undefined) {
    const outside = firstOutside(call.requests, lists.allowedRequests);
    if (outside !== undefined) {
      return { allowed: false, code: 'request_not_allowed', ...outside };
    }
  }
  // A table argument is read as `SELECT * FROM <table>`: while a table list
  // is configured, a value that is not one table name (an alias, a join, a
  // list of tables) is refused, since the list cannot speak for it.
  if (lists.deniedTables === undefined && lists.allowedTables === undefined) {
    return ALLOWED;
  }
  const notOneName = call.tables.find(
    (named) => !objectNameCharacters(named.value),
  );
  if (notOneName !== undefined) {
    return { allowed: false, code: 'table_not_allowed', ...notOneName };
  }
  // A free SQL query (#443) is parsed only here, while a table list is
  // configured: every table it reads is checked as a named table — one
  // denied or outside the allowed list refuses the whole query — and a query
  // whose tables cannot be read is refused, naming the query as `notOneName`
  // names its value.
  const tables: NamedValue[] = [...call.tables];
  for (const query of call.queries ?? []) {
    const read = await sqlTablesOf(query.value);
    if (!read.readable) {
      return { allowed: false, code: 'table_not_allowed', ...query };
    }
    for (const table of read.tables) {
      tables.push({ argument: query.argument, value: table });
    }
  }
  if (lists.deniedTables !== undefined) {
    const denied = tables.find((named) =>
      (lists.deniedTables ?? []).some((entry) =>
        entryNames(entry, named.value),
      ),
    );
    if (denied !== undefined) {
      return { allowed: false, code: 'table_not_allowed', ...denied };
    }
  }
  if (lists.allowedTables !== undefined) {
    const outside = firstOutside(tables, lists.allowedTables);
    if (outside !== undefined) {
      return { allowed: false, code: 'table_not_allowed', ...outside };
    }
  }
  return ALLOWED;
}

/**
 * A package create's given `super_package` read through `sap`: SAP creates
 * the package with no super package when the named one cannot be loaded
 * (`CL_PACKAGE->create_new_package`), so a parent the lists admit by name
 * alone could place the package outside the tree it was checked for. A
 * parent that cannot be read refuses the call `package_tree_unreadable`;
 * `undefined` when the call creates no package, names no parent, or the
 * parent is read.
 */
export async function readableParent(
  call: AccessCall,
  sap: IPackageReader,
): Promise<AccessVerdict | undefined> {
  if (!call.packageCreate) return undefined;
  const parent = call.packages.find(
    (named) => named.argument === 'super_package',
  );
  if (parent === undefined) return undefined;
  try {
    await sap.superPackageOf(parent.value);
  } catch {
    return { allowed: false, code: 'package_tree_unreadable', ...parent };
  }
  return undefined;
}

/** The simple strategy over `lists`; refuses a subtree entry. */
export function listedAccessChecks(lists: AccessLists): IAccessChecks {
  const own: AccessLists = { ...lists };
  const subtree = own.allowedPackages?.find(
    (entry) => entry.kind === 'subtree',
  );
  if (subtree !== undefined) {
    throw new ParameterRefusal(
      `allowed-packages: a subtree entry needs the package tree strategy: ${subtree.name}/**`,
    );
  }
  return {
    async check(call, sap) {
      if (own.allowedPackages !== undefined) {
        const outside = firstOutside(call.packages, own.allowedPackages);
        if (outside !== undefined) {
          return { allowed: false, code: 'package_not_allowed', ...outside };
        }
        const unread = await readableParent(call, sap);
        if (unread !== undefined) return unread;
      }
      return requestsAndTables(call, own);
    },
  };
}

/** The server's refusal for a refused verdict, in its fixed words. */
export function refusalOf(
  verdict: Extract<AccessVerdict, { allowed: false }>,
): ServerRefusal {
  return new ServerRefusal(
    verdict.code,
    accessRefusalWords(verdict.code, verdict.argument, verdict.value),
  );
}
