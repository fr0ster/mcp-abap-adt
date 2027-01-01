import {
  ADT_SEARCH_TYPES_ONPREM,
  type AdtTypeCode,
} from '@mcp-abap-adt/interfaces-adt';
import type { AdtCodes, TableMainOf } from '../adtProjections';
import { tableCodeOf } from '../adtTypeCode';
import { createAdtClient } from '../clients';
import type { HandlerContext } from '../handlers/interfaces';
import { globMatches } from '../plainText';
import {
  assembleList,
  kindOf,
  nodeStructureOn,
  type PackageItem,
  type WalkOptions,
  walkPackage,
} from '../strategies/packageWalk';
import { ourUtils } from '../strategies/resultSets';
import { failedRead, type SapAnswerStrategy } from './readFailure';

/**
 * The codes a scan reads: every source-bearing object a package lists —
 * programs and program includes, function groups, classes, interfaces, CDS
 * data definitions, behavior definitions, metadata extensions and service
 * definitions.
 */
export type ScanCode = AdtCodes<
  | 'PROG/P'
  | 'PROG/I'
  | 'FUGR/F'
  | 'CLAS/OC'
  | 'INTF/OI'
  | 'DDLS/DF'
  | 'BDEF/BDO'
  | 'DDLX/EX'
  | 'SRVD/SRV'
>;

/**
 * What a scan names an object by: the main type the tables state for its
 * code (`PROG/I`'s main type is `PROG`, as `PROG/P`'s).
 */
export type ScanObjectType = TableMainOf<ScanCode>;

/**
 * The contents item as the walk hands it over.
 *
 * `IPackageContentItem` — the type this alias used to point at — no longer
 * exists in `@mcp-abap-adt/interfaces` at all (`getPackageContentsList`'s own
 * type went with the member). `PackageItem` from `packageWalk.ts` carries the
 * same fields this module reads (`isPackage`, `type`, `name`, `packageName`)
 * — the flat-list assembly `handleGetPackageContents.ts` already produces
 * from the same walk.
 */
export type PackageContentItem = PackageItem;

export interface EnumeratedObject {
  devclass: string;
  object_type: ScanObjectType;
  object_name: string;
  /** The code SAP listed the object under: which reader reads it. */
  code: ScanCode;
  /**
   * A program or an include named in `objects`: every include its source
   * names is read with it, down to the last. Absent for a listed target,
   * whose includes are listed and read as targets of their own.
   */
  includes?: boolean | undefined;
}

export interface EnumerateInput {
  packages: string[];
  include_subpackages: boolean;
  object_filter?: string | undefined;
  object_types: readonly ScanObjectType[];
}

/**
 * What the walk of one asked package is told: whether its subpackages are
 * walked, the packages of the call (each asked once, `WalkOptions.walked`)
 * and the type nodes the search needs (`WalkOptions.readsNode`).
 */
export interface PackageContentsOptions {
  includeSubpackages: boolean;
  walked: NonNullable<WalkOptions['walked']>;
  readsNode: NonNullable<WalkOptions['readsNode']>;
}

/**
 * The walk of one asked package. It throws when the package's own root was
 * refused or is not there; a refused level below it excludes only its
 * branch (DO19).
 */
export type PackageContentsFetcher = (
  packageName: string,
  options: PackageContentsOptions,
) => Promise<PackageContentItem[]>;

/** The family of each code a scan reads, by the tables' main type. */
const FAMILY_OF: Readonly<Record<ScanCode, ScanObjectType>> = {
  'PROG/P': 'PROG',
  'PROG/I': 'PROG',
  'FUGR/F': 'FUGR',
  'CLAS/OC': 'CLAS',
  'INTF/OI': 'INTF',
  'DDLS/DF': 'DDLS',
  'BDEF/BDO': 'BDEF',
  'DDLX/EX': 'DDLX',
  'SRVD/SRV': 'SRVD',
};

/** Every code a scan reads, in the order the tables list them: what `objects` takes. */
export const SCAN_CODES = [
  'PROG/P',
  'PROG/I',
  'FUGR/F',
  'CLAS/OC',
  'INTF/OI',
  'DDLS/DF',
  'BDEF/BDO',
  'DDLX/EX',
  'SRVD/SRV',
] as const satisfies readonly ScanCode[];

/**
 * The main types `objects` takes beside the codes: those of one code, read
 * as it, and `PROG`, read as a program (an include is `PROG/I`).
 */
export const SCAN_MAIN_TYPES_OF_ONE = [
  'PROG',
  'FUGR',
  'CLAS',
  'INTF',
  'DDLS',
  'BDEF',
  'DDLX',
  'SRVD',
] as const satisfies readonly ScanObjectType[];

/** What `objects` takes as an entry's type: a code, or a main type of one code. */
export type ObjectTargetType =
  | ScanCode
  | (typeof SCAN_MAIN_TYPES_OF_ONE)[number];

/** One object of `objects`, by its type and name. */
export interface ObjectTarget {
  object_type: ObjectTargetType;
  object_name: string;
}

/** The code of an `objects` entry's type: the main type of one code read as it. */
function codeOfTarget(type: ObjectTargetType): ScanCode {
  switch (type) {
    case 'PROG':
      return 'PROG/P';
    case 'FUGR':
      return 'FUGR/F';
    case 'CLAS':
      return 'CLAS/OC';
    case 'INTF':
      return 'INTF/OI';
    case 'DDLS':
      return 'DDLS/DF';
    case 'BDEF':
      return 'BDEF/BDO';
    case 'DDLX':
      return 'DDLX/EX';
    case 'SRVD':
      return 'SRVD/SRV';
    default:
      return type;
  }
}

/**
 * The scan targets `objects` names, in its order, each once: no package is
 * walked, so none is named (`devclass` empty). A program or an include is
 * read with every include its source names.
 */
export function objectTargets(
  objects: readonly ObjectTarget[],
): EnumeratedObject[] {
  const seen = new Set<string>();
  const targets: EnumeratedObject[] = [];
  for (const object of objects) {
    const code = codeOfTarget(object.object_type);
    const name = object.object_name.trim().toUpperCase();
    const key = `${code} ${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    targets.push({
      devclass: '',
      object_type: FAMILY_OF[code],
      object_name: name,
      code,
      ...(code === 'PROG/P' || code === 'PROG/I' ? { includes: true } : {}),
    });
  }
  return targets;
}

/** Whether a table code is one a scan reads. */
function isScanCode(code: AdtTypeCode): code is ScanCode {
  return code in FAMILY_OF;
}

/** The code of a type SAP answered in a package listing, if it is scanned. */
function scanCodeOf(type: string): ScanCode | undefined {
  const code = tableCodeOf(type);
  return code !== undefined && isScanCode(code) ? code : undefined;
}

/** The type a package lists a logical database under, as the search types name it. */
const LOGICAL_DATABASE_TYPE = ADT_SEARCH_TYPES_ONPREM.LDBA.type;

/**
 * A logical database's program, as SAP names it: `SAPDB<ldb>`, a namespace
 * kept in front (`/NS/LDB` → `/NS/SAPDBLDB`).
 */
export function logicalDatabaseProgram(ldb: string): string {
  const name = ldb.toUpperCase();
  const cut = name.lastIndexOf('/') + 1;
  return `${name.slice(0, cut)}SAPDB${name.slice(cut)}`;
}

/**
 * What a listed item is scanned as: its own code and name, or — a logical
 * database — its program (`PROG/P`, `SAPDB<ldb>`). The package
 * lists the logical database, not its program: the program is filed under
 * it (TADIR LDBA; measured on premise, 2026-12-17: FREP lists SDF
 * and no `SAPDBSDF`), so a scan of the package's programs reads it through
 * its logical database. The program's own includes are ordinary includes
 * (`PROG/I`), listed and scanned in their packages (SAPDBSDF's six: five in
 * FREP, one in FBAS, measured the same day).
 */
function scannedAs(
  type: string,
  name: string,
): { code: ScanCode; name: string } | undefined {
  if (type === LOGICAL_DATABASE_TYPE && name !== '')
    return { code: 'PROG/P', name: logicalDatabaseProgram(name) };
  const code = scanCodeOf(type);
  return code === undefined ? undefined : { code, name };
}

/**
 * The type nodes a search over `objectTypes` asks for: those whose objects it
 * scans — a logical database's with the programs, as its program is — and the
 * packages', which name the subpackages.
 */
export function scannedNodes(
  objectTypes: readonly ScanObjectType[],
): (type: string) => boolean {
  const wanted = new Set<ScanObjectType>(objectTypes);
  return (type) => {
    if (kindOf(type) === 'package') return true;
    if (type === LOGICAL_DATABASE_TYPE) return wanted.has('PROG');
    const code = scanCodeOf(type);
    return code !== undefined && wanted.has(FAMILY_OF[code]);
  };
}

/** Every family a scan reads: the default of `object_types`. */
export const SCAN_OBJECT_TYPES = [
  'PROG',
  'FUGR',
  'CLAS',
  'INTF',
  'DDLS',
  'BDEF',
  'DDLX',
  'SRVD',
] as const satisfies readonly ScanObjectType[];

/** The scan targets of a walk. */
export interface EnumeratedTargets {
  targets: EnumeratedObject[];
  /** The type nodes SAP could not load in a scanned package: what was not scanned. */
  notLoaded?: NotLoadedNode[];
  /** The objects SAP listed without a name: what could not be read, so was not scanned. */
  incomplete?: IncompleteTarget[];
  /** The packages of the call with nothing to scan, by their upper-case names. */
  empty?: ReadonlyMap<string, EmptyPackage>;
}

/** Why a package had nothing to scan: `filtered` when `object_filter` left out what it holds. */
export interface EmptyPackage {
  filtered: boolean;
}

/** An object SAP listed without a name, in its package: what tells it apart. */
export interface IncompleteTarget {
  package: string;
  type: string;
  tech_name?: string;
  uri?: string;
}

/** A type node SAP could not load, in its package. */
export interface NotLoadedNode {
  package: string;
  type: string;
}

export async function enumerateScanTargets(
  fetch: PackageContentsFetcher,
  input: EnumerateInput,
): Promise<EnumeratedTargets> {
  const wantedFamilies = new Set<ScanObjectType>(input.object_types);
  const filter = input.object_filter;
  const seen = new Set<string>();
  const out: EnumeratedObject[] = [];
  const notLoaded: NotLoadedNode[] = [];
  const incomplete: IncompleteTarget[] = [];
  const empty = new Map<string, EmptyPackage>();

  // The call's packages, shared by its walks: each is asked once.
  const walked = new Set(input.packages.map((name) => name.toUpperCase()));
  const readsNode = scannedNodes(input.object_types);

  for (const pkg of input.packages) {
    // A failed read of the walk is decided at its place (the walker's
    // branch rule, `failedRead`): a skipped package answers nothing, any
    // other outcome passes through as decided.
    const items = await fetch(pkg.toUpperCase(), {
      includeSubpackages: input.include_subpackages,
      walked,
      readsNode,
    });
    let filtered = false;
    const before = out.length + notLoaded.length + incomplete.length;
    for (const item of items) {
      if (item.notLoaded === true) {
        notLoaded.push({ package: item.packageName, type: item.type });
        continue;
      }
      // A subpackage SAP listed without a name: never read, listed.
      if (item.isPackage) {
        if (item.name === '') {
          incomplete.push({
            package: item.packageName,
            type: item.type,
            ...(item.techName !== undefined
              ? { tech_name: item.techName }
              : {}),
            ...(item.uri !== undefined ? { uri: item.uri } : {}),
          });
        }
        continue;
      }
      const scanned = scannedAs(item.type, item.name);
      if (scanned === undefined) continue;
      const { code, name } = scanned;
      const family = FAMILY_OF[code];
      if (!wantedFamilies.has(family)) continue;
      // A target with no name cannot be read: it is listed, never scanned.
      if (item.name === '') {
        incomplete.push({
          package: item.packageName,
          type: item.type,
          ...(item.techName !== undefined ? { tech_name: item.techName } : {}),
          ...(item.uri !== undefined ? { uri: item.uri } : {}),
        });
        continue;
      }
      if (filter && !globMatches(filter, name)) {
        filtered = true;
        continue;
      }
      const key = `${item.packageName} ${family} ${name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        devclass: item.packageName,
        object_type: family,
        object_name: name,
        code,
      });
    }
    if (out.length + notLoaded.length + incomplete.length === before) {
      empty.set(pkg.toUpperCase(), { filtered });
    }
  }

  out.sort((a, b) => {
    if (a.devclass !== b.devclass) return a.devclass < b.devclass ? -1 : 1;
    if (a.object_type !== b.object_type)
      return a.object_type < b.object_type ? -1 : 1;
    return a.object_name < b.object_name ? -1 : 1;
  });

  return {
    targets: out,
    ...(notLoaded.length > 0 ? { notLoaded } : {}),
    ...(incomplete.length > 0 ? { incomplete } : {}),
    ...(empty.size > 0 ? { empty } : {}),
  };
}

/**
 * `getPackageContentsList`'s replacement: the same walk
 * `handleGetPackageContents.ts` already assembles into a flat list, per the
 * guide's "Walks are yours" table and mcp-abap-adt-clients#141 (`walkPackage`
 * itself is filed against that issue — see its own doc comment).
 */
export function createPackageContentsFetcher(
  ctx: HandlerContext,
  sapAnswers: SapAnswerStrategy,
): PackageContentsFetcher {
  const client = createAdtClient(ctx.connection, ctx.logger);
  const utils = nodeStructureOn(ctx, client.getUtils(ourUtils));
  return async (packageName, options) =>
    assembleList(
      packageName,
      await walkPackage(utils, packageName, {
        includeSubpackages: options.includeSubpackages,
        walked: options.walked,
        readsNode: options.readsNode,
        // A level SAP answers 404 is scope the scan did not read: the root's
        // refusal, never an empty level; below the root, only that branch
        // is excluded.
        missingLevel: 'refused',
        branchRule: {
          onFailure: (failure, place) => failedRead(sapAnswers, failure, place),
        },
      }),
    );
}
