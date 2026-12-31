/**
 * What each operation of a tool accepts, per variant, projected from the ADT
 * type tables (#329, spec 5): the **accepted ADT codes** and the **accepted
 * friendly names** of each argument that names an object's type.
 *
 * **Derived by the compiler, listed once.** Each projection is a type over
 * the variant's table (`ADT_TYPES_ONPREM`, `ADT_TYPES_CLOUD`): the codes
 * whose entry lists an operation ({@link AcceptedCode}), the APIs and kinds
 * that do ({@link AcceptedApi}, {@link AcceptedKind}), or, for a tool's own
 * names, the names of its route table whose need the table serves
 * ({@link ServedName}, {@link ServedCodeName}). The runtime list a schema
 * enum and a description need is written out once, `as const`, and handed to
 * {@link projected}, which compiles only when the list is exactly its
 * projection — a member missing or one too many fails at the list. A table
 * that changes fails the build here, never a tool at run time.
 *
 * A list holds what the tool's handler routes and the table serves: a name
 * the handler does not route is in no list, whatever the table says, and a
 * name the table does not list for the operation is in no list, whatever
 * the handler routes.
 */

import type {
  AdtActivationCode,
  AdtWhereUsedCode,
} from '@mcp-abap-adt/adt-clients';
import type {
  ADT_TYPES_CLOUD,
  ADT_TYPES_ONPREM,
  AdtApiName,
  AdtApiWith,
  AdtOperation,
  AdtTypeCode,
  AdtTypeCodeOf,
  AdtTypeCodeWith,
  AdtUtilityCode,
  AtcObjectType,
} from '@mcp-abap-adt/interfaces-adt';
import type { CompactObjectType } from './compact/compactObjectTypes';
import { LONG_TEXT_KIND_NAMES } from './longTexts/kinds';
import type { AbapSystemKind } from './systemKind';

/**
 * Codes written out in a type, checked against the tables: `AdtCodes<'FUGR/FF'
 * | 'FUGR/I'>` is that union, and a code no table holds does not compile. A
 * code of the type tables, or one of the utility tables' group-only codes.
 */
export type AdtCodes<C extends AdtUtilityCode> = C;

/** A variant the server serves: the table its tool set is built from. */
export type ProjectionVariant = AbapSystemKind;

/** The variants, in the order every per-variant record is written. */
export const PROJECTION_VARIANTS = [
  'onprem',
  'cloud',
] as const satisfies readonly ProjectionVariant[];

/** The table of each variant, as a type. */
interface VariantTables {
  readonly onprem: typeof ADT_TYPES_ONPREM;
  readonly cloud: typeof ADT_TYPES_CLOUD;
}

/** The accepted ADT codes of `Op` on `V`: the codes whose entry lists it. */
export type AcceptedCode<
  V extends ProjectionVariant,
  Op extends AdtOperation,
> = AdtTypeCodeWith<V, Op>;

/** The APIs one code (or the codeless entry) of which lists `Op` on `V`. */
export type AcceptedApi<
  V extends ProjectionVariant,
  Op extends AdtOperation,
> = AdtApiWith<V, Op>;

/** The kind `V`'s table gives API `A`. */
type KindOf<V extends ProjectionVariant, A> = A extends keyof VariantTables[V]
  ? VariantTables[V][A] extends { readonly kind: infer K }
    ? K
    : never
  : never;

/** The accepted kinds of `Op` on `V`: the kinds of {@link AcceptedApi}. */
export type AcceptedKind<
  V extends ProjectionVariant,
  Op extends AdtOperation,
> = KindOf<V, AcceptedApi<V, Op>>;

/**
 * The operations some table lists for API `A` (one of its codes, or its
 * codeless entry): a need naming another does not compile.
 */
type AdtOperationOf<A extends AdtApiName> = {
  [Op in AdtOperation]: A extends
    | AdtApiWith<'onprem', Op>
    | AdtApiWith<'cloud', Op>
    | AdtApiWith<'basis740', Op>
    ? Op
    : never;
}[AdtOperation];

/** What a route needs of the variant's table: one operation of one API. */
export type AdtNeed = {
  [A in AdtApiName]: {
    readonly api: A;
    readonly operation: AdtOperationOf<A>;
  };
}[AdtApiName];

/** Whether `V`'s table serves need `N`. */
type Serves<V extends ProjectionVariant, N> = N extends {
  readonly api: infer A;
  readonly operation: infer Op extends AdtOperation;
}
  ? [A] extends [AcceptedApi<V, Op>]
    ? true
    : false
  : false;

/** The names of route table `R` (name → need) whose need `V` serves. */
export type ServedName<V extends ProjectionVariant, R> = {
  [K in keyof R]: Serves<V, R[K]> extends true ? K : never;
}[keyof R] &
  string;

/** The names of route table `R` (name → code) whose code is one of `P`. */
export type ServedCodeName<R, P> = {
  [K in keyof R]: R[K] extends P ? K : never;
}[keyof R] &
  string;

/** Compiles only when `Listed` names every member of `All`. */
type Complete<Listed, All> = [Exclude<All, Listed>] extends [never]
  ? Record<never, never>
  : { readonly missingFromTheList: Exclude<All, Listed> };

/** One argument's values on each variant. */
export interface VariantValues<
  On extends string = string,
  Cl extends string = string,
> {
  readonly onprem: readonly On[];
  readonly cloud: readonly Cl[];
}

/**
 * The values of one argument on each variant, each list exactly its
 * projection: `projected<OnPremProjection, CloudProjection>()({ onprem,
 * cloud })`. A list naming a value outside its projection does not compile
 * (the element type), nor one leaving a value of it out ({@link Complete}).
 */
export function projected<On extends string, Cl extends string>() {
  return <
    const LO extends readonly On[],
    const LC extends readonly Cl[],
  >(values: {
    readonly onprem: LO & Complete<LO[number], On>;
    readonly cloud: LC & Complete<LC[number], Cl>;
  }): { readonly onprem: LO; readonly cloud: LC } => values;
}

/** `Supported: A, B, C.` — the values an argument's description names. */
export function supported(values: readonly string[]): string {
  return `Supported: ${values.join(', ')}.`;
}

/**
 * The sentence a description that lists codes adds for the main types the
 * argument takes (#329, S4b).
 */
export const MAIN_TYPE_SENTENCE =
  "A main type, the part of a code before its slash, stands for its code when exactly one listed code has it. In upper case, a search name of the system's object types list stands for the listed code its list item has (e.g. STRU for TABL/DS).";

/**
 * The sentence a description that lists names standing for codes adds for
 * how a value's case reads it (#329, the owner's rule): a name in lower
 * case, a code, main type or search name in upper case.
 */
export const NAME_CASE_SENTENCE =
  "A name is written in lower case: view is a CDS view (DDLS/DF). A value in upper case is a code, a main type or a search name of the system's object types list first, so VIEW is the dictionary views (VIEW/DV); it is a name only when it is none of these (CLASS is class).";

// ---------------------------------------------------------------------------
// Main types: the TADIR type a code belongs to (spec 2.4)
// ---------------------------------------------------------------------------

/**
 * The codes of an object's sub-resources: a program's or a function group's
 * text elements (`PROG/PX`), a class's (`CLAS/OCX`) and a table's technical
 * settings (`TABL/DTT`). Each is named as its code; its main type stands for
 * the object itself, so a main type never resolves to one of these.
 */
export const SUB_RESOURCE_CODES = [
  'PROG/PX',
  'CLAS/OCX',
  'TABL/DTT',
] as const satisfies readonly AdtTypeCode[];

/** A code of {@link SUB_RESOURCE_CODES}. */
export type SubResourceCode = (typeof SUB_RESOURCE_CODES)[number];

/** The `codes` objects of table `T`, one per API that lists codes. */
type CodesIn<T> = {
  [A in keyof T]: T[A] extends { readonly codes: infer C } ? C : never;
}[keyof T];

/** The `main` the code entries of `E` (a union of `codes` objects) state for `C`. */
type MainStated<E, C extends string> = E extends E
  ? C extends keyof E
    ? E[C] extends { readonly main: infer M extends string }
      ? M
      : never
    : never
  : never;

/**
 * The main type of code `C`, the TADIR object type of `R3TR <type>`, as the
 * variants' tables state it: the `main` of `C`'s code entry (interfaces-adt
 * 24, spec 2.4). A code no table holds — a group-only code (`VIEW/DV`), a
 * code a release answers but no API serves — has none (`never`): nothing is
 * cut from a code's text.
 */
export type TableMainOf<C extends AdtUtilityCode> = MainStated<
  CodesIn<VariantTables['onprem']> | CodesIn<VariantTables['cloud']>,
  C
>;

/**
 * The codes of projection `P` that carry a main type of their own: those
 * whose entry states a main type other than the code itself (a code without
 * a slash, `AUTH`, is its own main type and is just a code), sub-resources
 * ({@link SUB_RESOURCE_CODES}) left out.
 */
type CodeWithMainType<P extends AdtUtilityCode> = {
  [C in Exclude<P, SubResourceCode>]: [TableMainOf<C>] extends [never]
    ? never
    : TableMainOf<C> extends C
      ? never
      : C;
}[Exclude<P, SubResourceCode>];

/** The codes of projection `P` whose main type (`main`) is `M`. */
export type CodesOfMainType<P extends AdtUtilityCode, M extends string> = {
  [C in CodeWithMainType<P>]: TableMainOf<C> extends M ? C : never;
}[CodeWithMainType<P>];

/** Whether `T` is exactly one member. */
type IsOne<T, All = T> = [T] extends [never]
  ? false
  : T extends T
    ? [All] extends [T]
      ? true
      : false
    : never;

/**
 * The main types projection `P` reads as a code: each main type exactly one
 * code of `P` has, mapped to that code.
 */
export type MainTypeCodes<P extends AdtUtilityCode> = {
  readonly [M in TableMainOf<CodeWithMainType<P>> as IsOne<
    CodesOfMainType<P, M>
  > extends true
    ? M
    : never]: CodesOfMainType<P, M>;
};

/**
 * The main types projection `P` refuses as ambiguous: each main type two or
 * more codes of `P` share, mapped to those codes.
 */
export type AmbiguousMainTypes<P extends AdtUtilityCode> = {
  readonly [M in TableMainOf<CodeWithMainType<P>> as IsOne<
    CodesOfMainType<P, M>
  > extends true
    ? never
    : M]: readonly CodesOfMainType<P, M>[];
};

/** The main types projection `P` reads as a code ({@link MainTypeCodes}). */
export type MainTypeOfOne<P extends AdtUtilityCode> = keyof MainTypeCodes<P> &
  string;

// ---------------------------------------------------------------------------
// The names the tools have always taken for a code
// ---------------------------------------------------------------------------

/**
 * The names the tools took for a type before adt-clients 38 stopped reading
 * them, each with the code of the tables it addressed: the friendly names of
 * its where-used aliases (adt-clients 37.2.0), `function` and `func` for the
 * function module (`func` the releases' quick-search name `FUNC`),
 * `functiongroup` for the function group, `stru` for the structure and
 * `dbview` for a dictionary view (`VIEW/DV`; `view` is a CDS view). The
 * tools' arguments name them, so the server reads them now; each code is
 * checked against the tables here. A main type (`CLAS`, `TABL`, …) is no
 * name: it reads as a code only through the argument's projection
 * ({@link MainTypeCodes}).
 */
export const TYPE_NAMES = {
  class: 'CLAS/OC',
  program: 'PROG/P',
  include: 'PROG/I',
  function: 'FUGR/FF',
  functiongroup: 'FUGR/F',
  interface: 'INTF/OI',
  package: 'DEVC/K',
  table: 'TABL/DT',
  structure: 'TABL/DS',
  domain: 'DOMA/DD',
  dataelement: 'DTEL/DE',
  view: 'DDLS/DF',
  functionmodule: 'FUGR/FF',
  function_module: 'FUGR/FF',
  func: 'FUGR/FF',
  stru: 'TABL/DS',
  dbview: 'VIEW/DV',
} as const satisfies Readonly<Record<string, AdtUtilityCode>>;

/** A name of {@link TYPE_NAMES}. */
export type TypeName = keyof typeof TYPE_NAMES;

/** The names of {@link TYPE_NAMES} whose code is one of `P`. */
export type TypeNameFor<P> = ServedCodeName<typeof TYPE_NAMES, P>;

/**
 * The codes the interface tables list (interfaces-adt 34) that no tool of
 * this server serves yet: the application log objects and the application
 * job catalogs and templates (`APLO/TYP`, `SAJC`, `SAJT`),
 * fr0ster/mcp-abap-adt#404's. Left out of every projection that lists codes
 * from the tables (where-used, activation, every code of a table), so no
 * schema names them before their tools exist; each of those changes takes
 * its codes out of this list.
 */
export const NOT_YET_SERVED = [
  'APLO/TYP',
  'SAJC',
  'SAJT',
] as const satisfies readonly AdtTypeCode[];

/** A code of {@link NOT_YET_SERVED}. */
export type NotYetServedCode = (typeof NOT_YET_SERVED)[number];

// ---------------------------------------------------------------------------
// Where-used (GetWhereUsed, HandlerSearch's where_used)
// ---------------------------------------------------------------------------

/**
 * The codes GetWhereUsed asks where-used of on `V`: adt-clients'
 * `getWhereUsed` codes but `TABL/DTT` — SAP serves no where-used for a
 * table's technical settings: `usageReferences?uri=/sap/bc/adt/ddic/db/settings/{t}`
 * answered 200 "Where-Used List is not supported for Technical Table
 * Settings.", 0 results, on premise and on the cloud (measured 2026-11-19) —
 * and the ATC check variant's (`CHKV/TYP`), answered the same way (on
 * premise, 2026-12-29).
 * `PROG/PX` names its container (`GetWhereUsed`'s `container`).
 */
export type WhereUsedCode<V extends ProjectionVariant> = Exclude<
  AdtWhereUsedCode<V>,
  (typeof NOT_WHERE_USED)[number] | NotYetServedCode
>;

/** The where-used codes GetWhereUsed leaves out ({@link WhereUsedCode}). */
const NOT_WHERE_USED = [
  'TABL/DTT',
  'CHKV/TYP',
] as const satisfies readonly AdtTypeCode[];

/** GetWhereUsed's `object_type` codes. */
export const WHERE_USED_CODES = projected<
  WhereUsedCode<'onprem'>,
  WhereUsedCode<'cloud'>
>()({
  onprem: [
    'CLAS/OC',
    'INTF/OI',
    'PROG/P',
    'PROG/I',
    'FUGR/F',
    'FUGR/FF',
    'DEVC/K',
    'DDLS/DF',
    'VIEW/DV',
    'TABL/DT',
    'TABL/DS',
    'TTYP/DA',
    'DOMA/DD',
    'DTEL/DE',
    'DCLS/DL',
    'BDEF/BDO',
    'DDLX/EX',
    'SRVD/SRV',
    'SRVB/SVB',
    'DSFD/SCF',
    'DSFI/SFI',
    'XSLT/VT',
    'MSAG/N',
    'MSAG/NN',
    'FTG2/FT',
    'AUTH',
    'ENHO/XHH',
    'ENHO/XHB',
    'ENHS/XSB',
    'TYPE/DG',
    'SFPF/5F',
    'PROG/PX',
  ],
  cloud: [
    'CLAS/OC',
    'INTF/OI',
    'PROG/P',
    'PROG/I',
    'FUGR/F',
    'FUGR/FF',
    'DEVC/K',
    'DDLS/DF',
    'VIEW/DV',
    'TABL/DT',
    'TABL/DS',
    'TTYP/DA',
    'DOMA/DD',
    'DTEL/DE',
    'DCLS/DL',
    'BDEF/BDO',
    'DDLX/EX',
    'SRVD/SRV',
    'SRVB/SVB',
    'DSFD/SCF',
    'DSFI/SFI',
    'XSLT/VT',
    'MSAG/N',
    'MSAG/NN',
    'FTG2/FT',
    'AUTH',
    'ENHO/XHH',
    'ENHO/XHB',
    'ENHS/XSB',
    'TYPE/DG',
    'PROG/PX',
  ],
});

/** Every name of {@link TYPE_NAMES}, in its order. */
export const TYPE_NAME_LIST = [
  'class',
  'program',
  'include',
  'function',
  'functiongroup',
  'interface',
  'package',
  'table',
  'structure',
  'domain',
  'dataelement',
  'view',
  'functionmodule',
  'function_module',
  'func',
  'stru',
  'dbview',
] as const satisfies readonly TypeName[];

/** {@link TYPE_NAME_LIST} names every name of {@link TYPE_NAMES}. */
export const ALL_TYPE_NAMES = projected<TypeName, TypeName>()({
  onprem: TYPE_NAME_LIST,
  cloud: TYPE_NAME_LIST,
});

/**
 * The names of {@link TYPE_NAMES} whose code is a code of the variant's
 * table: what a tool whose request names a type of the table takes (a node
 * structure, an object structure). `dbview` (`VIEW/DV`, a group-only code)
 * is in no table.
 */
export const TYPE_NAME_VALUES = projected<
  TypeNameFor<AdtTypeCodeOf<'onprem'>>,
  TypeNameFor<AdtTypeCodeOf<'cloud'>>
>()({
  onprem: TYPE_NAME_LIST.filter((name) => name !== 'dbview'),
  cloud: TYPE_NAME_LIST.filter((name) => name !== 'dbview'),
});

/** The names of {@link TYPE_NAMES} GetWhereUsed takes for a where-used code. */
export const WHERE_USED_NAMES = projected<
  TypeNameFor<WhereUsedCode<'onprem'>>,
  TypeNameFor<WhereUsedCode<'cloud'>>
>()({ onprem: TYPE_NAME_LIST, cloud: TYPE_NAME_LIST });

/**
 * The codes of `codes`, each followed by the names of `names` that stand for
 * it: `CLAS/OC (class), TABL/DS (structure, stru), DSFD/SCF`.
 */
export function codesWithNames(
  codes: readonly AdtUtilityCode[],
  names: readonly TypeName[],
): string {
  return codes
    .map((code) => {
      const standing = names.filter((name) => TYPE_NAMES[name] === code);
      return standing.length === 0 ? code : `${code} (${standing.join(', ')})`;
    })
    .join(', ');
}

/**
 * What GetWhereUsed's `object_type` takes on `variant`: a where-used code
 * (`WHERE_USED_CODES`) or a name standing for one (`WHERE_USED_NAMES`).
 */
export function whereUsedTypeDescription(variant: ProjectionVariant): string {
  return `Type of the ABAP object: an ADT type code (either case), or a name standing for one (in brackets after it): ${codesWithNames(WHERE_USED_CODES[variant], WHERE_USED_NAMES[variant])}. A function module and a message (MSAG/NN) are named as object_name says. PROG/PX is a program's or a function group's text elements; container says which. ${NAME_CASE_SENTENCE} ${MAIN_TYPE_SENTENCE}`;
}

// ---------------------------------------------------------------------------
// Activation (ActivateObjects, HandlerWrite `activate`)
// ---------------------------------------------------------------------------

/**
 * The codes ActivateObjects activates on `V` (`activateObjectsGroup`), the
 * text elements (`PROG/PX`, `CLAS/OCX`) among them: each an ordinary
 * reference at its own address (`handleActivateObject`).
 */
export type ActivationCode<V extends ProjectionVariant> = Exclude<
  AdtActivationCode<V>,
  NotYetServedCode
>;

/** ActivateObjects' `objects[].type` codes: what a group activation takes. */
export const ACTIVATION_CODES = projected<
  ActivationCode<'onprem'>,
  ActivationCode<'cloud'>
>()({
  onprem: [
    'CLAS/OC',
    'INTF/OI',
    'PROG/P',
    'PROG/I',
    'FUGR/F',
    'FUGR/FF',
    'FUGR/I',
    'DEVC/K',
    'DDLS/DF',
    'VIEW/DV',
    'TABL/DT',
    'TABL/DS',
    'TTYP/DA',
    'DOMA/DD',
    'DTEL/DE',
    'DCLS/DL',
    'BDEF/BDO',
    'DDLX/EX',
    'SRVD/SRV',
    'SRVB/SVB',
    'DSFD/SCF',
    'DSFI/SFI',
    'XSLT/VT',
    'FTG2/FT',
    'AUTH',
    'ENHO/XHH',
    'ENHO/XHB',
    'ENHS/XSB',
    'TYPE/DG',
    'SFPF/5F',
    'CHKV/TYP',
    'PROG/PX',
    'CLAS/OCX',
  ],
  cloud: [
    'CLAS/OC',
    'INTF/OI',
    'FUGR/F',
    'FUGR/FF',
    'FUGR/I',
    'DEVC/K',
    'DDLS/DF',
    'VIEW/DV',
    'TABL/DT',
    'TABL/DS',
    'TTYP/DA',
    'DOMA/DD',
    'DTEL/DE',
    'DCLS/DL',
    'BDEF/BDO',
    'DDLX/EX',
    'SRVD/SRV',
    'SRVB/SVB',
    'DSFD/SCF',
    'DSFI/SFI',
    'XSLT/VT',
    'AUTH',
    'ENHO/XHH',
    'ENHO/XHB',
    'ENHS/XSB',
    'PROG/PX',
    'CLAS/OCX',
  ],
});

/** The names of {@link TYPE_NAMES} a group activation takes for its code. */
export const ACTIVATION_NAMES = projected<
  TypeNameFor<ActivationCode<'onprem'>>,
  TypeNameFor<ActivationCode<'cloud'>>
>()({
  onprem: TYPE_NAME_LIST,
  cloud: TYPE_NAME_LIST.filter(
    (name) => name !== 'program' && name !== 'include',
  ),
});

/**
 * The codes a single object of which the activation tools activate through
 * its family's own `activate()` (`handleActivateObject`), each with the API
 * whose activation it is.
 */
const SINGLE_ACTIVATION_CODE_ROUTES = {
  'CLAS/OC': { api: 'class', operation: 'activate' },
  'PROG/P': { api: 'program', operation: 'activate' },
  'INTF/OI': { api: 'interface', operation: 'activate' },
  'FUGR/F': { api: 'functionGroup', operation: 'activate' },
  'TABL/DT': { api: 'table', operation: 'activate' },
  'TABL/DS': { api: 'structure', operation: 'activate' },
  'DDLS/DF': { api: 'ddl', operation: 'activate' },
  'DOMA/DD': { api: 'domain', operation: 'activate' },
  'DTEL/DE': { api: 'dataElement', operation: 'activate' },
  'BDEF/BDO': { api: 'behaviorDefinition', operation: 'activate' },
  'DDLX/EX': { api: 'metadataExtension', operation: 'activate' },
} as const satisfies Partial<Record<AdtTypeCode, AdtNeed>>;

/**
 * The kinds one object alone is also activated by through its family, beside
 * {@link SINGLE_ACTIVATION_CODE_ROUTES}' codes: names no code stands for in
 * {@link TYPE_NAMES}. A name of {@link TYPE_NAMES} is read as its code at the
 * boundary and routed by that code.
 */
const SINGLE_ACTIVATION_NAME_ROUTES = {
  function_group: { api: 'functionGroup', operation: 'activate' },
  ddl: { api: 'ddl', operation: 'activate' },
  data_element: { api: 'dataElement', operation: 'activate' },
  behavior_definition: { api: 'behaviorDefinition', operation: 'activate' },
  metadata_extension: { api: 'metadataExtension', operation: 'activate' },
} as const satisfies Readonly<Record<string, AdtNeed>>;

/**
 * The single objects the activation tools activate through their family's
 * own `activate()` (`handleActivateObject`): each code, and each kind, with
 * the API whose activation it is.
 */
export const SINGLE_ACTIVATION_ROUTES = {
  ...SINGLE_ACTIVATION_CODE_ROUTES,
  ...SINGLE_ACTIVATION_NAME_ROUTES,
};

/** The codes and kinds of a single-object activation on each variant. */
export const SINGLE_ACTIVATION = projected<
  ServedName<'onprem', typeof SINGLE_ACTIVATION_ROUTES>,
  ServedName<'cloud', typeof SINGLE_ACTIVATION_ROUTES>
>()({
  onprem: [
    'CLAS/OC',
    'PROG/P',
    'INTF/OI',
    'FUGR/F',
    'TABL/DT',
    'TABL/DS',
    'DDLS/DF',
    'DOMA/DD',
    'DTEL/DE',
    'BDEF/BDO',
    'DDLX/EX',
    'function_group',
    'ddl',
    'data_element',
    'behavior_definition',
    'metadata_extension',
  ],
  cloud: [
    'CLAS/OC',
    'INTF/OI',
    'FUGR/F',
    'TABL/DT',
    'TABL/DS',
    'DDLS/DF',
    'DOMA/DD',
    'DTEL/DE',
    'BDEF/BDO',
    'DDLX/EX',
    'function_group',
    'ddl',
    'data_element',
    'behavior_definition',
    'metadata_extension',
  ],
});

/**
 * The names of {@link TYPE_NAMES} whose code is a single-object activation
 * code on each variant: one object of such a name is activated exactly as one
 * object of its code (the boundary reads the name as its code).
 */
export const SINGLE_ACTIVATION_NAMES = projected<
  TypeNameFor<ServedName<'onprem', typeof SINGLE_ACTIVATION_CODE_ROUTES>>,
  TypeNameFor<ServedName<'cloud', typeof SINGLE_ACTIVATION_CODE_ROUTES>>
>()({
  onprem: [
    'class',
    'program',
    'functiongroup',
    'interface',
    'table',
    'structure',
    'domain',
    'dataelement',
    'view',
    'stru',
  ],
  cloud: [
    'class',
    'functiongroup',
    'interface',
    'table',
    'structure',
    'domain',
    'dataelement',
    'view',
    'stru',
  ],
});

/**
 * HandlerWrite `activate`'s `object_type`: each compact name with the code it is
 * activated as — through its family when {@link SINGLE_ACTIVATION} names it,
 * else in a group activation. A function module is activated in a group
 * activation under its function group, which the call names; a behaviour
 * implementation is a class. The text elements are activated alone, as
 * their codes (`PROG/PX` a program's or, with its group, a function
 * group's; `CLAS/OCX` a class's).
 */
export const COMPACT_ACTIVATE_ROUTES = {
  CLASS: 'CLAS/OC',
  PROGRAM: 'PROG/P',
  INCLUDE: 'PROG/I',
  TYPE_GROUP: 'TYPE/DG',
  ADOBE_FORM: 'SFPF/5F',
  CHECK_VARIANT: 'CHKV/TYP',
  INTERFACE: 'INTF/OI',
  FUNCTION_GROUP: 'FUGR/F',
  TABLE: 'TABL/DT',
  STRUCTURE: 'TABL/DS',
  TABLE_TYPE: 'TTYP/DA',
  DDL: 'DDLS/DF',
  DOMAIN: 'DOMA/DD',
  DATA_ELEMENT: 'DTEL/DE',
  BEHAVIOR_DEFINITION: 'BDEF/BDO',
  METADATA_EXTENSION: 'DDLX/EX',
  PACKAGE: 'DEVC/K',
  SERVICE_DEFINITION: 'SRVD/SRV',
  SERVICE_BINDING: 'SRVB/SVB',
  FUNCTION_MODULE: 'FUGR/FF',
  BEHAVIOR_IMPLEMENTATION: 'CLAS/OC',
  PROGRAM_TEXT_ELEMENTS: 'PROG/PX',
  FUNCTION_GROUP_TEXT_ELEMENTS: 'PROG/PX',
  CLASS_TEXT_ELEMENTS: 'CLAS/OCX',
} as const satisfies Readonly<Partial<Record<CompactObjectType, AdtTypeCode>>>;

/** HandlerWrite `activate`'s `object_type`. */
export const COMPACT_ACTIVATE = projected<
  ServedCodeName<typeof COMPACT_ACTIVATE_ROUTES, ActivationCode<'onprem'>>,
  Exclude<
    ServedCodeName<typeof COMPACT_ACTIVATE_ROUTES, ActivationCode<'cloud'>>,
    'PROGRAM_TEXT_ELEMENTS'
  >
>()({
  onprem: [
    'CLASS',
    'PROGRAM',
    'INCLUDE',
    'TYPE_GROUP',
    'ADOBE_FORM',
    'CHECK_VARIANT',
    'INTERFACE',
    'FUNCTION_GROUP',
    'TABLE',
    'STRUCTURE',
    'TABLE_TYPE',
    'DDL',
    'DOMAIN',
    'DATA_ELEMENT',
    'BEHAVIOR_DEFINITION',
    'METADATA_EXTENSION',
    'PACKAGE',
    'SERVICE_DEFINITION',
    'SERVICE_BINDING',
    'FUNCTION_MODULE',
    'BEHAVIOR_IMPLEMENTATION',
    'PROGRAM_TEXT_ELEMENTS',
    'FUNCTION_GROUP_TEXT_ELEMENTS',
    'CLASS_TEXT_ELEMENTS',
  ],
  // ABAP Cloud holds no program of the customer's: nothing writes a program's
  // text elements there (`COMPACT_UPDATE`, `COMPACT_LOCK`), so there is none
  // to activate. Their code stays: it is a function group's too.
  cloud: [
    'CLASS',
    'INTERFACE',
    'FUNCTION_GROUP',
    'TABLE',
    'STRUCTURE',
    'TABLE_TYPE',
    'DDL',
    'DOMAIN',
    'DATA_ELEMENT',
    'BEHAVIOR_DEFINITION',
    'METADATA_EXTENSION',
    'PACKAGE',
    'SERVICE_DEFINITION',
    'SERVICE_BINDING',
    'FUNCTION_MODULE',
    'BEHAVIOR_IMPLEMENTATION',
    'FUNCTION_GROUP_TEXT_ELEMENTS',
    'CLASS_TEXT_ELEMENTS',
  ],
});

/** The compact names whose code {@link SINGLE_ACTIVATION_ROUTES} activates directly on `V`. */
type CompactSingleActivation<V extends ProjectionVariant> = {
  [K in keyof typeof COMPACT_ACTIVATE_ROUTES]: (typeof COMPACT_ACTIVATE_ROUTES)[K] extends ServedName<
    V,
    typeof SINGLE_ACTIVATION_ROUTES
  >
    ? K
    : never;
}[keyof typeof COMPACT_ACTIVATE_ROUTES];

/** The compact names HandlerWrite `activate` activates directly, one object alone. */
export const COMPACT_SINGLE_ACTIVATION = projected<
  CompactSingleActivation<'onprem'>,
  CompactSingleActivation<'cloud'>
>()({
  onprem: [
    'CLASS',
    'PROGRAM',
    'INTERFACE',
    'FUNCTION_GROUP',
    'TABLE',
    'STRUCTURE',
    'DDL',
    'DOMAIN',
    'DATA_ELEMENT',
    'BEHAVIOR_DEFINITION',
    'METADATA_EXTENSION',
    'BEHAVIOR_IMPLEMENTATION',
  ],
  cloud: [
    'CLASS',
    'INTERFACE',
    'FUNCTION_GROUP',
    'TABLE',
    'STRUCTURE',
    'DDL',
    'DOMAIN',
    'DATA_ELEMENT',
    'BEHAVIOR_DEFINITION',
    'METADATA_EXTENSION',
    'BEHAVIOR_IMPLEMENTATION',
  ],
});

// ---------------------------------------------------------------------------
// ATC (RunATC)
// ---------------------------------------------------------------------------

/**
 * Each object kind ATC checks (adt-clients' `AtcObjectType`, every one of
 * them) with the code of the object it checks: an include is checked as the
 * object that owns it, but a program include and a function include are
 * objects of their own codes, and a class include is its class's.
 */
export const ATC_OBJECT_CODES = {
  class: 'CLAS/OC',
  interface: 'INTF/OI',
  function_group: 'FUGR/F',
  package: 'DEVC/K',
  ddl_source: 'DDLS/DF',
  table: 'TABL/DT',
  behavior_definition: 'BDEF/BDO',
  program: 'PROG/P',
  program_include: 'PROG/I',
  function_include: 'FUGR/I',
  class_include: 'CLAS/OC',
} as const satisfies Readonly<Record<AtcObjectType, AdtTypeCode>>;

/**
 * The ATC kinds RunATC offers on `V`: those whose object the variant's table
 * lets the caller create, i.e. hold as development of their own — ATC checks
 * the caller's development, and ABAP cloud holds no program or program
 * include of the caller's (`ADT_TYPES_CLOUD` lists neither with `create`;
 * adt-clients' `AtcObjectType`: "ABAP Cloud refuses to hold either").
 */
export type AtcKindOn<V extends ProjectionVariant> = {
  [K in keyof typeof ATC_OBJECT_CODES]: (typeof ATC_OBJECT_CODES)[K] extends AcceptedCode<
    V,
    'create'
  >
    ? K
    : never;
}[keyof typeof ATC_OBJECT_CODES];

/** RunATC's `objects[].type` on each variant. */
export const ATC_OBJECT_TYPES = projected<
  AtcKindOn<'onprem'>,
  AtcKindOn<'cloud'>
>()({
  onprem: [
    'class',
    'interface',
    'function_group',
    'package',
    'ddl_source',
    'table',
    'behavior_definition',
    'program',
    'program_include',
    'function_include',
    'class_include',
  ],
  cloud: [
    'class',
    'interface',
    'function_group',
    'package',
    'ddl_source',
    'table',
    'behavior_definition',
    'function_include',
    'class_include',
  ],
});

// ---------------------------------------------------------------------------
// Versions (GetObjectVersions, GetObjectVersionSource, GetObjectVersionDiff)
// ---------------------------------------------------------------------------

/**
 * The kinds whose version sources SAP serves, each with its API: the
 * version tools' source and diff (GetObjectVersionSource,
 * GetObjectVersionDiff, Get<X>VersionSource, Get<X>VersionDiff).
 *
 * The transformation, the access control and the service definition: feed
 * and content measured on premise (2026-12-14). An enhancement is read as a
 * source code plugin (`ENHO/XHH`), the one subtype whose feed and content
 * were measured. A class enhancement has no feed of its own: its code is in
 * two program includes, read as includes. The include (`PROG/I`), the
 * function group (`FUGR/F`, the function pool's main source), the service
 * binding (`SRVB/SVB`, its content JSON text) and the ATC check variant
 * (`CHKV/TYP`, its content JSON text too) are listed for versions on
 * premise only (interfaces-adt 34.5.0, measured 2026-12-14 and 2026-12-29).
 */
export const VERSION_SOURCE_ROUTES = {
  class: { api: 'class', operation: 'versions' },
  program: { api: 'program', operation: 'versions' },
  interface: { api: 'interface', operation: 'versions' },
  function_module: { api: 'functionModule', operation: 'versions' },
  table: { api: 'table', operation: 'versions' },
  structure: { api: 'structure', operation: 'versions' },
  ddl: { api: 'ddl', operation: 'versions' },
  behavior_definition: { api: 'behaviorDefinition', operation: 'versions' },
  metadata_extension: { api: 'metadataExtension', operation: 'versions' },
  type_group: { api: 'typeGroup', operation: 'versions' },
  transformation: { api: 'transformation', operation: 'versions' },
  access_control: { api: 'accessControl', operation: 'versions' },
  service_definition: { api: 'serviceDefinition', operation: 'versions' },
  enhancement: { api: 'enhancement', operation: 'versions' },
  include: { api: 'include', operation: 'versions' },
  function_group: { api: 'functionGroup', operation: 'versions' },
  service_binding: { api: 'serviceBinding', operation: 'versions' },
  check_variant: { api: 'checkVariant', operation: 'versions' },
} as const satisfies Readonly<Record<string, AdtNeed>>;

/**
 * The kinds whose version list alone ADT serves, each with its API: the
 * domain and the data element, listed for `versionList` on premise only
 * (interfaces-adt 34.7.0, adt-clients 49.3.0). SAP refuses a version's
 * content (403 `ExceptionActionNotSupported`, measured on premise
 * 2026-12-14), so the version source and diff tools take them only to say
 * so and name the guide that reads beyond the list.
 */
export const VERSION_LIST_ROUTES = {
  domain: { api: 'domain', operation: 'versionList' },
  data_element: { api: 'dataElement', operation: 'versionList' },
} as const satisfies Readonly<Record<string, AdtNeed>>;

/**
 * The kinds whose version list the version tools read, each with its API:
 * every kind with a version source, the table type, whose list SAP serves
 * and whose version source it refuses (403 "Request version for TTYP is not
 * supported": measured on premise 2026-11-01, on ABAP cloud 2026-11-02), and
 * the kinds whose list alone ADT serves ({@link VERSION_LIST_ROUTES}).
 */
export const VERSIONED_ROUTES = {
  ...VERSION_SOURCE_ROUTES,
  table_type: { api: 'tableType', operation: 'versions' },
  ...VERSION_LIST_ROUTES,
} as const satisfies Readonly<Record<string, AdtNeed>>;

/** A kind whose version list the version tools read. */
export type VersionedKind = keyof typeof VERSIONED_ROUTES;

/** A kind whose version source the version tools read. */
export type VersionSourceKind = keyof typeof VERSION_SOURCE_ROUTES;

/** GetObjectVersions' `object_type`. */
export const VERSIONED_KINDS = projected<
  ServedName<'onprem', typeof VERSIONED_ROUTES>,
  ServedName<'cloud', typeof VERSIONED_ROUTES>
>()({
  onprem: [
    'class',
    'program',
    'interface',
    'function_module',
    'table',
    'structure',
    'ddl',
    'behavior_definition',
    'metadata_extension',
    'type_group',
    'transformation',
    'access_control',
    'service_definition',
    'enhancement',
    'include',
    'function_group',
    'service_binding',
    'check_variant',
    'table_type',
    'domain',
    'data_element',
  ],
  cloud: [
    'class',
    'program',
    'interface',
    'function_module',
    'table',
    'structure',
    'ddl',
    'behavior_definition',
    'metadata_extension',
    'type_group',
    'transformation',
    'access_control',
    'service_definition',
    'enhancement',
    'table_type',
  ],
});

/**
 * The kinds GetObjectVersionSource and GetObjectVersionDiff take only to
 * answer that SAP refuses their versions' content ({@link VERSION_LIST_ROUTES}).
 */
export const VERSION_LIST_KINDS = projected<
  ServedName<'onprem', typeof VERSION_LIST_ROUTES>,
  ServedName<'cloud', typeof VERSION_LIST_ROUTES>
>()({ onprem: ['domain', 'data_element'], cloud: [] });

/** A kind whose version list alone ADT serves. */
export type VersionListKind = keyof typeof VERSION_LIST_ROUTES;

/** GetObjectVersionSource's and GetObjectVersionDiff's `object_type`. */
export const VERSION_SOURCE_KINDS = projected<
  ServedName<'onprem', typeof VERSION_SOURCE_ROUTES>,
  ServedName<'cloud', typeof VERSION_SOURCE_ROUTES>
>()({
  onprem: [
    'class',
    'program',
    'interface',
    'function_module',
    'table',
    'structure',
    'ddl',
    'behavior_definition',
    'metadata_extension',
    'type_group',
    'transformation',
    'access_control',
    'service_definition',
    'enhancement',
    'include',
    'function_group',
    'service_binding',
    'check_variant',
  ],
  cloud: [
    'class',
    'program',
    'interface',
    'function_module',
    'table',
    'structure',
    'ddl',
    'behavior_definition',
    'metadata_extension',
    'type_group',
    'transformation',
    'access_control',
    'service_definition',
    'enhancement',
  ],
});

// ---------------------------------------------------------------------------
// The compact tools whose `object_type` (or `target_type`) picks the API
// ---------------------------------------------------------------------------
//
// A cloud list is its on-premise list without `PROGRAM` (and `INCLUDE`)
// where ABAP cloud serves no program (or include) for the operation: the
// filter's narrowed element type is what `projected` checks against the
// cloud projection.

/** What `HandlerWrite` `create` creates, each with its API. */
export const COMPACT_CREATE_ROUTES = {
  PACKAGE: { api: 'package', operation: 'create' },
  DOMAIN: { api: 'domain', operation: 'create' },
  DATA_ELEMENT: { api: 'dataElement', operation: 'create' },
  TABLE: { api: 'table', operation: 'create' },
  STRUCTURE: { api: 'structure', operation: 'create' },
  TABLE_TYPE: { api: 'tableType', operation: 'create' },
  DDL: { api: 'ddl', operation: 'create' },
  SERVICE_DEFINITION: { api: 'serviceDefinition', operation: 'create' },
  SERVICE_BINDING: { api: 'serviceBinding', operation: 'create' },
  CLASS: { api: 'class', operation: 'create' },
  // The full set's CreateCdsUnitTest: the view's check, the class, its tests.
  CDS_UNIT_TEST: { api: 'class', operation: 'create' },
  PROGRAM: { api: 'program', operation: 'create' },
  INCLUDE: { api: 'include', operation: 'create' },
  TYPE_GROUP: { api: 'typeGroup', operation: 'create' },
  ADOBE_FORM: { api: 'adobeForm', operation: 'create' },
  CHECK_VARIANT: { api: 'checkVariant', operation: 'create' },
  INTERFACE: { api: 'interface', operation: 'create' },
  FUNCTION_GROUP: { api: 'functionGroup', operation: 'create' },
  FUNCTION_MODULE: { api: 'functionModule', operation: 'create' },
  BEHAVIOR_DEFINITION: { api: 'behaviorDefinition', operation: 'create' },
  BEHAVIOR_IMPLEMENTATION: {
    api: 'behaviorImplementation',
    operation: 'create',
  },
  METADATA_EXTENSION: { api: 'metadataExtension', operation: 'create' },
  MESSAGE_CLASS: { api: 'messageClass', operation: 'create' },
  MESSAGE_CLASS_MESSAGE: { api: 'messageClassMessage', operation: 'update' },
} as const satisfies Readonly<Partial<Record<CompactObjectType, AdtNeed>>>;

const CREATE_ONPREM = [
  'PACKAGE',
  'DOMAIN',
  'DATA_ELEMENT',
  'TABLE',
  'STRUCTURE',
  'TABLE_TYPE',
  'DDL',
  'SERVICE_DEFINITION',
  'SERVICE_BINDING',
  'CLASS',
  'PROGRAM',
  'INCLUDE',
  'TYPE_GROUP',
  'ADOBE_FORM',
  'CHECK_VARIANT',
  'INTERFACE',
  'FUNCTION_GROUP',
  'FUNCTION_MODULE',
  'BEHAVIOR_DEFINITION',
  'BEHAVIOR_IMPLEMENTATION',
  'METADATA_EXTENSION',
  'MESSAGE_CLASS',
  'MESSAGE_CLASS_MESSAGE',
  'CDS_UNIT_TEST',
] as const;

/** HandlerWrite `create`'s `object_type`. */
export const COMPACT_CREATE = projected<
  ServedName<'onprem', typeof COMPACT_CREATE_ROUTES>,
  ServedName<'cloud', typeof COMPACT_CREATE_ROUTES>
>()({
  onprem: CREATE_ONPREM,
  // Adobe forms and check variants are served on premise only (the cloud's
  // table lists no `SFPF/5F` and no `CHKV/TYP`).
  cloud: CREATE_ONPREM.filter(
    (member) =>
      member !== 'PROGRAM' &&
      member !== 'INCLUDE' &&
      member !== 'TYPE_GROUP' &&
      member !== 'ADOBE_FORM' &&
      member !== 'CHECK_VARIANT',
  ),
});

/** What `HandlerRead` reads, each with its API. */
export const COMPACT_READ_ROUTES = {
  PACKAGE: { api: 'package', operation: 'readMetadata' },
  DOMAIN: { api: 'domain', operation: 'readMetadata' },
  DATA_ELEMENT: { api: 'dataElement', operation: 'readMetadata' },
  TABLE: { api: 'table', operation: 'read' },
  STRUCTURE: { api: 'structure', operation: 'read' },
  TABLE_TYPE: { api: 'tableType', operation: 'readMetadata' },
  DDL: { api: 'ddl', operation: 'read' },
  SERVICE_DEFINITION: { api: 'serviceDefinition', operation: 'read' },
  SERVICE_BINDING: { api: 'serviceBinding', operation: 'read' },
  CLASS: { api: 'class', operation: 'read' },
  LOCAL_TEST_CLASS: { api: 'localTestClass', operation: 'read' },
  LOCAL_TYPES: { api: 'localTypes', operation: 'read' },
  LOCAL_DEFINITIONS: { api: 'localDefinitions', operation: 'read' },
  LOCAL_MACROS: { api: 'localMacros', operation: 'read' },
  PROGRAM: { api: 'program', operation: 'read' },
  INCLUDE: { api: 'include', operation: 'read' },
  TYPE_GROUP: { api: 'typeGroup', operation: 'read' },
  ADOBE_FORM: { api: 'adobeForm', operation: 'read' },
  INTERFACE: { api: 'interface', operation: 'read' },
  FUNCTION_GROUP: { api: 'functionGroup', operation: 'read' },
  FUNCTION_MODULE: { api: 'functionModule', operation: 'read' },
  BEHAVIOR_DEFINITION: { api: 'behaviorDefinition', operation: 'read' },
  BEHAVIOR_IMPLEMENTATION: { api: 'behaviorImplementation', operation: 'read' },
  METADATA_EXTENSION: { api: 'metadataExtension', operation: 'read' },
  UNIT_TEST: { api: 'class', operation: 'unitTestResult' },
  CDS_UNIT_TEST: { api: 'class', operation: 'unitTestResult' },
  TRANSPORT: { api: 'request', operation: 'readObjects' },
  ENHANCEMENT_IMPLEMENTATION: { api: 'enhancement', operation: 'read' },
  ENHANCEMENT_SPOT: { api: 'enhancement', operation: 'readMetadata' },
  TABLE_SETTINGS: { api: 'tableSettings', operation: 'readMetadata' },
  PROGRAM_TEXT_ELEMENTS: { api: 'textElements', operation: 'read' },
  FUNCTION_GROUP_TEXT_ELEMENTS: { api: 'textElements', operation: 'read' },
  CLASS_TEXT_ELEMENTS: { api: 'textElements', operation: 'read' },
  MESSAGE_CLASS: { api: 'messageClass', operation: 'readMetadata' },
  MESSAGE_CLASS_MESSAGE: { api: 'messageClassMessage', operation: 'read' },
  CHECK_VARIANT: { api: 'checkVariant', operation: 'readMetadata' },
} as const satisfies Readonly<Partial<Record<CompactObjectType, AdtNeed>>>;

const READ_ONPREM = [
  'PACKAGE',
  'DOMAIN',
  'DATA_ELEMENT',
  'TABLE',
  'STRUCTURE',
  'TABLE_TYPE',
  'DDL',
  'SERVICE_DEFINITION',
  'SERVICE_BINDING',
  'CLASS',
  'LOCAL_TEST_CLASS',
  'LOCAL_TYPES',
  'LOCAL_DEFINITIONS',
  'LOCAL_MACROS',
  'PROGRAM',
  'INCLUDE',
  'TYPE_GROUP',
  'ADOBE_FORM',
  'INTERFACE',
  'FUNCTION_GROUP',
  'FUNCTION_MODULE',
  'BEHAVIOR_DEFINITION',
  'BEHAVIOR_IMPLEMENTATION',
  'METADATA_EXTENSION',
  'UNIT_TEST',
  'CDS_UNIT_TEST',
  'TRANSPORT',
  'TABLE_SETTINGS',
  'PROGRAM_TEXT_ELEMENTS',
  'FUNCTION_GROUP_TEXT_ELEMENTS',
  'CLASS_TEXT_ELEMENTS',
  'ENHANCEMENT_IMPLEMENTATION',
  'ENHANCEMENT_SPOT',
  'MESSAGE_CLASS',
  'MESSAGE_CLASS_MESSAGE',
  'CHECK_VARIANT',
] as const;

/**
 * HandlerRead's reads no ADT object API serves: SAPscript texts, read from
 * `STXH` / `STXL` through the data preview as `GetLongText` reads them
 * (its need is the free-style read, `toolNeeds.ts`).
 */
export const LONG_TEXT_READS =
  LONG_TEXT_KIND_NAMES satisfies readonly CompactObjectType[];

/** One of {@link LONG_TEXT_READS}. */
export type LongTextRead = (typeof LONG_TEXT_READS)[number];

/**
 * HandlerRead's other reads no ADT API serves: application logs, read from
 * `BALHDR` / `BALDAT` / `T100` as `GetApplicationLog` reads them, and
 * program variants, from `VARID` / `VARIT` / `VARI` as `GetProgramVariant`
 * reads them.
 */
export const TABLE_READS = [
  'APPLICATION_LOG',
  'PROGRAM_VARIANT',
] as const satisfies readonly CompactObjectType[];

/** One of {@link TABLE_READS}. */
export type TableRead = (typeof TABLE_READS)[number];

/** HandlerRead's `object_type`: a program and an include are read on both variants. */
export const COMPACT_READ = projected<
  ServedName<'onprem', typeof COMPACT_READ_ROUTES> | LongTextRead | TableRead,
  ServedName<'cloud', typeof COMPACT_READ_ROUTES> | LongTextRead | TableRead
>()({
  onprem: [...READ_ONPREM, ...LONG_TEXT_READS, ...TABLE_READS],
  // Adobe forms and check variants are served on premise only (the cloud's
  // table lists no `SFPF/5F` and no `CHKV/TYP`).
  cloud: [...READ_ONPREM, ...LONG_TEXT_READS, ...TABLE_READS].filter(
    (member) => member !== 'ADOBE_FORM' && member !== 'CHECK_VARIANT',
  ),
});

/** What `HandlerWrite` `update` writes, each with its API. */
export const COMPACT_UPDATE_ROUTES = {
  PACKAGE: { api: 'package', operation: 'updateMetadata' },
  DOMAIN: { api: 'domain', operation: 'updateMetadata' },
  DATA_ELEMENT: { api: 'dataElement', operation: 'updateMetadata' },
  TABLE_TYPE: { api: 'tableType', operation: 'updateMetadata' },
  FUNCTION_GROUP: { api: 'functionGroup', operation: 'update' },
  TABLE: { api: 'table', operation: 'update' },
  STRUCTURE: { api: 'structure', operation: 'update' },
  DDL: { api: 'ddl', operation: 'update' },
  SERVICE_DEFINITION: { api: 'serviceDefinition', operation: 'update' },
  CLASS: { api: 'class', operation: 'update' },
  LOCAL_TEST_CLASS: { api: 'localTestClass', operation: 'update' },
  LOCAL_TYPES: { api: 'localTypes', operation: 'update' },
  LOCAL_DEFINITIONS: { api: 'localDefinitions', operation: 'update' },
  LOCAL_MACROS: { api: 'localMacros', operation: 'update' },
  UNIT_TEST: { api: 'localTestClass', operation: 'update' },
  CDS_UNIT_TEST: { api: 'localTestClass', operation: 'update' },
  PROGRAM: { api: 'program', operation: 'update' },
  INCLUDE: { api: 'include', operation: 'update' },
  TYPE_GROUP: { api: 'typeGroup', operation: 'update' },
  ADOBE_FORM: { api: 'adobeForm', operation: 'update' },
  CHECK_VARIANT: { api: 'checkVariant', operation: 'updateMetadata' },
  INTERFACE: { api: 'interface', operation: 'update' },
  FUNCTION_MODULE: { api: 'functionModule', operation: 'update' },
  BEHAVIOR_DEFINITION: { api: 'behaviorDefinition', operation: 'update' },
  BEHAVIOR_IMPLEMENTATION: {
    api: 'behaviorImplementation',
    operation: 'update',
  },
  METADATA_EXTENSION: { api: 'metadataExtension', operation: 'update' },
  SERVICE_BINDING: { api: 'serviceBinding', operation: 'update' },
  TABLE_SETTINGS: { api: 'tableSettings', operation: 'updateMetadata' },
  PROGRAM_TEXT_ELEMENTS: { api: 'textElements', operation: 'update' },
  FUNCTION_GROUP_TEXT_ELEMENTS: { api: 'textElements', operation: 'update' },
  CLASS_TEXT_ELEMENTS: { api: 'textElements', operation: 'update' },
  MESSAGE_CLASS: { api: 'messageClass', operation: 'updateMetadata' },
  MESSAGE_CLASS_MESSAGE: { api: 'messageClassMessage', operation: 'update' },
} as const satisfies Readonly<Partial<Record<CompactObjectType, AdtNeed>>>;

const UPDATE_ONPREM = [
  'PACKAGE',
  'DOMAIN',
  'DATA_ELEMENT',
  'TABLE_TYPE',
  'FUNCTION_GROUP',
  'TABLE',
  'STRUCTURE',
  'DDL',
  'SERVICE_DEFINITION',
  'CLASS',
  'LOCAL_TEST_CLASS',
  'LOCAL_TYPES',
  'LOCAL_DEFINITIONS',
  'LOCAL_MACROS',
  'UNIT_TEST',
  'CDS_UNIT_TEST',
  'PROGRAM',
  'INCLUDE',
  'TYPE_GROUP',
  'ADOBE_FORM',
  'CHECK_VARIANT',
  'INTERFACE',
  'FUNCTION_MODULE',
  'BEHAVIOR_DEFINITION',
  'BEHAVIOR_IMPLEMENTATION',
  'METADATA_EXTENSION',
  'SERVICE_BINDING',
  'TABLE_SETTINGS',
  'PROGRAM_TEXT_ELEMENTS',
  'FUNCTION_GROUP_TEXT_ELEMENTS',
  'CLASS_TEXT_ELEMENTS',
  'MESSAGE_CLASS',
  'MESSAGE_CLASS_MESSAGE',
] as const;

/** HandlerWrite `update`'s `object_type`. */
export const COMPACT_UPDATE = projected<
  ServedName<'onprem', typeof COMPACT_UPDATE_ROUTES>,
  Exclude<
    ServedName<'cloud', typeof COMPACT_UPDATE_ROUTES>,
    'PROGRAM_TEXT_ELEMENTS'
  >
>()({
  onprem: UPDATE_ONPREM,
  // ABAP Cloud holds no program of the customer's: neither it nor its text
  // elements are written there (the text elements' lock refuses a delivered
  // program, Code on the cloud: `RS_ACCESS_PERMISSION`, `RS_EXTEND_CHECK`).
  cloud: UPDATE_ONPREM.filter(
    (member) =>
      member !== 'PROGRAM' &&
      member !== 'INCLUDE' &&
      member !== 'TYPE_GROUP' &&
      member !== 'ADOBE_FORM' &&
      member !== 'CHECK_VARIANT' &&
      member !== 'PROGRAM_TEXT_ELEMENTS',
  ),
});

/**
 * What `HandlerWrite` `delete` removes, each with its API. A class include and the
 * unit tests are deleted by writing the include empty under the class's
 * lock (`handleDeleteOnly`).
 */
export const COMPACT_DELETE_ROUTES = {
  PACKAGE: { api: 'package', operation: 'delete' },
  DOMAIN: { api: 'domain', operation: 'delete' },
  DATA_ELEMENT: { api: 'dataElement', operation: 'delete' },
  TABLE: { api: 'table', operation: 'delete' },
  STRUCTURE: { api: 'structure', operation: 'delete' },
  TABLE_TYPE: { api: 'tableType', operation: 'delete' },
  DDL: { api: 'ddl', operation: 'delete' },
  SERVICE_DEFINITION: { api: 'serviceDefinition', operation: 'delete' },
  SERVICE_BINDING: { api: 'serviceBinding', operation: 'delete' },
  CLASS: { api: 'class', operation: 'delete' },
  CDS_UNIT_TEST: { api: 'class', operation: 'delete' },
  PROGRAM: { api: 'program', operation: 'delete' },
  INCLUDE: { api: 'include', operation: 'delete' },
  TYPE_GROUP: { api: 'typeGroup', operation: 'delete' },
  ADOBE_FORM: { api: 'adobeForm', operation: 'delete' },
  CHECK_VARIANT: { api: 'checkVariant', operation: 'delete' },
  INTERFACE: { api: 'interface', operation: 'delete' },
  FUNCTION_GROUP: { api: 'functionGroup', operation: 'delete' },
  FUNCTION_MODULE: { api: 'functionModule', operation: 'delete' },
  BEHAVIOR_DEFINITION: { api: 'behaviorDefinition', operation: 'delete' },
  BEHAVIOR_IMPLEMENTATION: {
    api: 'behaviorImplementation',
    operation: 'delete',
  },
  METADATA_EXTENSION: { api: 'metadataExtension', operation: 'delete' },
  LOCAL_TEST_CLASS: { api: 'localTestClass', operation: 'update' },
  LOCAL_TYPES: { api: 'localTypes', operation: 'update' },
  LOCAL_DEFINITIONS: { api: 'localDefinitions', operation: 'update' },
  LOCAL_MACROS: { api: 'localMacros', operation: 'update' },
  UNIT_TEST: { api: 'localTestClass', operation: 'update' },
  MESSAGE_CLASS: { api: 'messageClass', operation: 'delete' },
  MESSAGE_CLASS_MESSAGE: { api: 'messageClassMessage', operation: 'update' },
} as const satisfies Readonly<Partial<Record<CompactObjectType, AdtNeed>>>;

const DELETE_ONPREM = [
  'PACKAGE',
  'DOMAIN',
  'DATA_ELEMENT',
  'TABLE',
  'STRUCTURE',
  'TABLE_TYPE',
  'DDL',
  'SERVICE_DEFINITION',
  'SERVICE_BINDING',
  'CLASS',
  'CDS_UNIT_TEST',
  'PROGRAM',
  'INCLUDE',
  'TYPE_GROUP',
  'ADOBE_FORM',
  'CHECK_VARIANT',
  'INTERFACE',
  'FUNCTION_GROUP',
  'FUNCTION_MODULE',
  'BEHAVIOR_DEFINITION',
  'BEHAVIOR_IMPLEMENTATION',
  'METADATA_EXTENSION',
  'LOCAL_TEST_CLASS',
  'LOCAL_TYPES',
  'LOCAL_DEFINITIONS',
  'LOCAL_MACROS',
  'UNIT_TEST',
  'MESSAGE_CLASS',
  'MESSAGE_CLASS_MESSAGE',
] as const;

/** HandlerWrite `delete`'s `object_type`. */
export const COMPACT_DELETE = projected<
  ServedName<'onprem', typeof COMPACT_DELETE_ROUTES>,
  ServedName<'cloud', typeof COMPACT_DELETE_ROUTES>
>()({
  onprem: DELETE_ONPREM,
  // Adobe forms and check variants are served on premise only (the cloud's
  // table lists no `SFPF/5F` and no `CHKV/TYP`).
  cloud: DELETE_ONPREM.filter(
    (member) =>
      member !== 'PROGRAM' &&
      member !== 'INCLUDE' &&
      member !== 'TYPE_GROUP' &&
      member !== 'ADOBE_FORM' &&
      member !== 'CHECK_VARIANT',
  ),
});

/** What `HandlerWrite` `lock` locks, each with its API. */
export const COMPACT_LOCK_ROUTES = {
  CLASS: { api: 'class', operation: 'lock' },
  PROGRAM: { api: 'program', operation: 'lock' },
  INCLUDE: { api: 'include', operation: 'lock' },
  TYPE_GROUP: { api: 'typeGroup', operation: 'lock' },
  ADOBE_FORM: { api: 'adobeForm', operation: 'lock' },
  CHECK_VARIANT: { api: 'checkVariant', operation: 'lock' },
  INTERFACE: { api: 'interface', operation: 'lock' },
  FUNCTION_GROUP: { api: 'functionGroup', operation: 'lock' },
  FUNCTION_MODULE: { api: 'functionModule', operation: 'lock' },
  FUNCTION_INCLUDE: { api: 'functionInclude', operation: 'lock' },
  TABLE: { api: 'table', operation: 'lock' },
  STRUCTURE: { api: 'structure', operation: 'lock' },
  TABLE_TYPE: { api: 'tableType', operation: 'lock' },
  DDL: { api: 'ddl', operation: 'lock' },
  DOMAIN: { api: 'domain', operation: 'lock' },
  DATA_ELEMENT: { api: 'dataElement', operation: 'lock' },
  PACKAGE: { api: 'package', operation: 'lock' },
  BEHAVIOR_DEFINITION: { api: 'behaviorDefinition', operation: 'lock' },
  BEHAVIOR_IMPLEMENTATION: { api: 'behaviorImplementation', operation: 'lock' },
  METADATA_EXTENSION: { api: 'metadataExtension', operation: 'lock' },
  SERVICE_DEFINITION: { api: 'serviceDefinition', operation: 'lock' },
  SERVICE_BINDING: { api: 'serviceBinding', operation: 'lock' },
  TABLE_SETTINGS: { api: 'tableSettings', operation: 'lock' },
  PROGRAM_TEXT_ELEMENTS: { api: 'textElements', operation: 'lock' },
  FUNCTION_GROUP_TEXT_ELEMENTS: { api: 'textElements', operation: 'lock' },
  CLASS_TEXT_ELEMENTS: { api: 'textElements', operation: 'lock' },
} as const satisfies Readonly<Partial<Record<CompactObjectType, AdtNeed>>>;

/** What `HandlerWrite` `unlock` unlocks, each with its API. */
export const COMPACT_UNLOCK_ROUTES = {
  CLASS: { api: 'class', operation: 'unlock' },
  PROGRAM: { api: 'program', operation: 'unlock' },
  INCLUDE: { api: 'include', operation: 'unlock' },
  TYPE_GROUP: { api: 'typeGroup', operation: 'unlock' },
  ADOBE_FORM: { api: 'adobeForm', operation: 'unlock' },
  CHECK_VARIANT: { api: 'checkVariant', operation: 'unlock' },
  INTERFACE: { api: 'interface', operation: 'unlock' },
  FUNCTION_GROUP: { api: 'functionGroup', operation: 'unlock' },
  FUNCTION_MODULE: { api: 'functionModule', operation: 'unlock' },
  FUNCTION_INCLUDE: { api: 'functionInclude', operation: 'unlock' },
  TABLE: { api: 'table', operation: 'unlock' },
  STRUCTURE: { api: 'structure', operation: 'unlock' },
  TABLE_TYPE: { api: 'tableType', operation: 'unlock' },
  DDL: { api: 'ddl', operation: 'unlock' },
  DOMAIN: { api: 'domain', operation: 'unlock' },
  DATA_ELEMENT: { api: 'dataElement', operation: 'unlock' },
  PACKAGE: { api: 'package', operation: 'unlock' },
  BEHAVIOR_DEFINITION: { api: 'behaviorDefinition', operation: 'unlock' },
  BEHAVIOR_IMPLEMENTATION: {
    api: 'behaviorImplementation',
    operation: 'unlock',
  },
  METADATA_EXTENSION: { api: 'metadataExtension', operation: 'unlock' },
  SERVICE_DEFINITION: { api: 'serviceDefinition', operation: 'unlock' },
  SERVICE_BINDING: { api: 'serviceBinding', operation: 'unlock' },
  TABLE_SETTINGS: { api: 'tableSettings', operation: 'unlock' },
  PROGRAM_TEXT_ELEMENTS: { api: 'textElements', operation: 'unlock' },
  FUNCTION_GROUP_TEXT_ELEMENTS: { api: 'textElements', operation: 'unlock' },
  CLASS_TEXT_ELEMENTS: { api: 'textElements', operation: 'unlock' },
} as const satisfies Readonly<Partial<Record<CompactObjectType, AdtNeed>>>;

const LOCK_ONPREM = [
  'CLASS',
  'PROGRAM',
  'INCLUDE',
  'TYPE_GROUP',
  'ADOBE_FORM',
  'CHECK_VARIANT',
  'INTERFACE',
  'FUNCTION_GROUP',
  'FUNCTION_MODULE',
  'FUNCTION_INCLUDE',
  'TABLE',
  'STRUCTURE',
  'TABLE_TYPE',
  'DDL',
  'DOMAIN',
  'DATA_ELEMENT',
  'PACKAGE',
  'BEHAVIOR_DEFINITION',
  'BEHAVIOR_IMPLEMENTATION',
  'METADATA_EXTENSION',
  'SERVICE_DEFINITION',
  'SERVICE_BINDING',
  'TABLE_SETTINGS',
  'PROGRAM_TEXT_ELEMENTS',
  'FUNCTION_GROUP_TEXT_ELEMENTS',
  'CLASS_TEXT_ELEMENTS',
] as const;

/** HandlerWrite `lock`'s `object_type`. */
export const COMPACT_LOCK = projected<
  ServedName<'onprem', typeof COMPACT_LOCK_ROUTES>,
  Exclude<
    ServedName<'cloud', typeof COMPACT_LOCK_ROUTES>,
    'PROGRAM_TEXT_ELEMENTS'
  >
>()({
  onprem: LOCK_ONPREM,
  // ABAP Cloud holds no program of the customer's: its text elements are
  // locked for no write (HandlerWrite `update` leaves them out there; the lock of a
  // delivered program is refused, Code on the cloud: `RS_ACCESS_PERMISSION`,
  // `RS_EXTEND_CHECK`, design fact T11).
  cloud: LOCK_ONPREM.filter(
    (member) =>
      member !== 'PROGRAM' &&
      member !== 'INCLUDE' &&
      member !== 'TYPE_GROUP' &&
      member !== 'ADOBE_FORM' &&
      member !== 'CHECK_VARIANT' &&
      member !== 'PROGRAM_TEXT_ELEMENTS',
  ),
});

/** HandlerWrite `unlock`'s `object_type`. */
export const COMPACT_UNLOCK = projected<
  ServedName<'onprem', typeof COMPACT_UNLOCK_ROUTES>,
  Exclude<
    ServedName<'cloud', typeof COMPACT_UNLOCK_ROUTES>,
    'PROGRAM_TEXT_ELEMENTS'
  >
>()({
  onprem: LOCK_ONPREM,
  // ABAP Cloud holds no program of the customer's: its text elements are
  // locked for no write (HandlerWrite `update` leaves them out there; the lock of a
  // delivered program is refused, Code on the cloud: `RS_ACCESS_PERMISSION`,
  // `RS_EXTEND_CHECK`, design fact T11).
  cloud: LOCK_ONPREM.filter(
    (member) =>
      member !== 'PROGRAM' &&
      member !== 'INCLUDE' &&
      member !== 'TYPE_GROUP' &&
      member !== 'ADOBE_FORM' &&
      member !== 'CHECK_VARIANT' &&
      member !== 'PROGRAM_TEXT_ELEMENTS',
  ),
});

/** What `HandlerWrite` `validate` validates, each with its API. */
export const COMPACT_VALIDATE_ROUTES = {
  CLASS: { api: 'class', operation: 'validate' },
  PROGRAM: { api: 'program', operation: 'validate' },
  INCLUDE: { api: 'include', operation: 'validate' },
  TYPE_GROUP: { api: 'typeGroup', operation: 'validate' },
  ADOBE_FORM: { api: 'adobeForm', operation: 'validate' },
  CHECK_VARIANT: { api: 'checkVariant', operation: 'validate' },
  INTERFACE: { api: 'interface', operation: 'validate' },
  FUNCTION_GROUP: { api: 'functionGroup', operation: 'validate' },
  FUNCTION_MODULE: { api: 'functionModule', operation: 'validate' },
  TABLE: { api: 'table', operation: 'validate' },
  STRUCTURE: { api: 'structure', operation: 'validate' },
  TABLE_TYPE: { api: 'tableType', operation: 'validate' },
  DDL: { api: 'ddl', operation: 'validate' },
  DOMAIN: { api: 'domain', operation: 'validate' },
  DATA_ELEMENT: { api: 'dataElement', operation: 'validate' },
  PACKAGE: { api: 'package', operation: 'validate' },
  BEHAVIOR_DEFINITION: { api: 'behaviorDefinition', operation: 'validate' },
  BEHAVIOR_IMPLEMENTATION: {
    api: 'behaviorImplementation',
    operation: 'validate',
  },
  METADATA_EXTENSION: { api: 'metadataExtension', operation: 'validate' },
  SERVICE_BINDING: { api: 'serviceBinding', operation: 'validate' },
} as const satisfies Readonly<Partial<Record<CompactObjectType, AdtNeed>>>;

const VALIDATE_ONPREM = [
  'CLASS',
  'PROGRAM',
  'INCLUDE',
  'TYPE_GROUP',
  'ADOBE_FORM',
  'CHECK_VARIANT',
  'INTERFACE',
  'FUNCTION_GROUP',
  'FUNCTION_MODULE',
  'TABLE',
  'STRUCTURE',
  'TABLE_TYPE',
  'DDL',
  'DOMAIN',
  'DATA_ELEMENT',
  'PACKAGE',
  'BEHAVIOR_DEFINITION',
  'BEHAVIOR_IMPLEMENTATION',
  'METADATA_EXTENSION',
  'SERVICE_BINDING',
] as const;

/** HandlerWrite `validate`'s `object_type`. */
export const COMPACT_VALIDATE = projected<
  ServedName<'onprem', typeof COMPACT_VALIDATE_ROUTES>,
  ServedName<'cloud', typeof COMPACT_VALIDATE_ROUTES>
>()({
  onprem: VALIDATE_ONPREM,
  // Adobe forms and check variants are served on premise only (the cloud's
  // table lists no `SFPF/5F` and no `CHKV/TYP`).
  cloud: VALIDATE_ONPREM.filter(
    (member) =>
      member !== 'PROGRAM' &&
      member !== 'INCLUDE' &&
      member !== 'ADOBE_FORM' &&
      member !== 'CHECK_VARIANT',
  ),
});

/** What `HandlerTest`'s syntax checks, each with its API. */
export const COMPACT_CHECK_ROUTES = {
  CLASS: { api: 'class', operation: 'check' },
  PROGRAM: { api: 'program', operation: 'check' },
  INTERFACE: { api: 'interface', operation: 'check' },
  FUNCTION_GROUP: { api: 'functionGroup', operation: 'check' },
  FUNCTION_MODULE: { api: 'functionModule', operation: 'check' },
  TABLE: { api: 'table', operation: 'check' },
  STRUCTURE: { api: 'structure', operation: 'check' },
  TABLE_TYPE: { api: 'tableType', operation: 'check' },
  DDL: { api: 'ddl', operation: 'check' },
  DOMAIN: { api: 'domain', operation: 'check' },
  DATA_ELEMENT: { api: 'dataElement', operation: 'check' },
  PACKAGE: { api: 'package', operation: 'check' },
  BEHAVIOR_DEFINITION: { api: 'behaviorDefinition', operation: 'check' },
  METADATA_EXTENSION: { api: 'metadataExtension', operation: 'check' },
} as const satisfies Readonly<Partial<Record<CompactObjectType, AdtNeed>>>;

const CHECK_ONPREM = [
  'CLASS',
  'PROGRAM',
  'INTERFACE',
  'FUNCTION_GROUP',
  'FUNCTION_MODULE',
  'TABLE',
  'STRUCTURE',
  'TABLE_TYPE',
  'DDL',
  'DOMAIN',
  'DATA_ELEMENT',
  'PACKAGE',
  'BEHAVIOR_DEFINITION',
  'METADATA_EXTENSION',
] as const;

/** HandlerTest syntax's `object_type`: a program is checked on both variants. */
export const COMPACT_CHECK = projected<
  ServedName<'onprem', typeof COMPACT_CHECK_ROUTES>,
  ServedName<'cloud', typeof COMPACT_CHECK_ROUTES>
>()({ onprem: CHECK_ONPREM, cloud: CHECK_ONPREM });

/** What `HandlerWrite` `delete_check` asks about, each with its API. */
export const COMPACT_DELETION_CHECK_ROUTES = {
  PACKAGE: { api: 'package', operation: 'deletionCheck' },
  DOMAIN: { api: 'domain', operation: 'deletionCheck' },
  DATA_ELEMENT: { api: 'dataElement', operation: 'deletionCheck' },
  TABLE: { api: 'table', operation: 'deletionCheck' },
  STRUCTURE: { api: 'structure', operation: 'deletionCheck' },
  TABLE_TYPE: { api: 'tableType', operation: 'deletionCheck' },
  DDL: { api: 'ddl', operation: 'deletionCheck' },
  SERVICE_DEFINITION: { api: 'serviceDefinition', operation: 'deletionCheck' },
  SERVICE_BINDING: { api: 'serviceBinding', operation: 'deletionCheck' },
  CLASS: { api: 'class', operation: 'deletionCheck' },
  CDS_UNIT_TEST: { api: 'class', operation: 'deletionCheck' },
  PROGRAM: { api: 'program', operation: 'deletionCheck' },
  INCLUDE: { api: 'include', operation: 'deletionCheck' },
  INTERFACE: { api: 'interface', operation: 'deletionCheck' },
  FUNCTION_GROUP: { api: 'functionGroup', operation: 'deletionCheck' },
  FUNCTION_MODULE: { api: 'functionModule', operation: 'deletionCheck' },
  BEHAVIOR_DEFINITION: {
    api: 'behaviorDefinition',
    operation: 'deletionCheck',
  },
  BEHAVIOR_IMPLEMENTATION: {
    api: 'behaviorImplementation',
    operation: 'deletionCheck',
  },
  METADATA_EXTENSION: { api: 'metadataExtension', operation: 'deletionCheck' },
  MESSAGE_CLASS: { api: 'messageClass', operation: 'deletionCheck' },
} as const satisfies Readonly<Partial<Record<CompactObjectType, AdtNeed>>>;

const DELETION_CHECK_ONPREM = [
  'PACKAGE',
  'DOMAIN',
  'DATA_ELEMENT',
  'TABLE',
  'STRUCTURE',
  'TABLE_TYPE',
  'DDL',
  'SERVICE_DEFINITION',
  'SERVICE_BINDING',
  'CLASS',
  'CDS_UNIT_TEST',
  'PROGRAM',
  'INCLUDE',
  'INTERFACE',
  'FUNCTION_GROUP',
  'FUNCTION_MODULE',
  'BEHAVIOR_DEFINITION',
  'BEHAVIOR_IMPLEMENTATION',
  'METADATA_EXTENSION',
  'MESSAGE_CLASS',
] as const;

/** HandlerWrite `delete_check`'s `object_type`: a program's and an include's on both variants. */
export const COMPACT_DELETION_CHECK = projected<
  ServedName<'onprem', typeof COMPACT_DELETION_CHECK_ROUTES>,
  ServedName<'cloud', typeof COMPACT_DELETION_CHECK_ROUTES>
>()({ onprem: DELETION_CHECK_ONPREM, cloud: DELETION_CHECK_ONPREM });

/** What `HandlerRun` `run` runs under the profiler, each with its API. */
export const COMPACT_PROFILE_ROUTES = {
  CLASS: { api: 'class', operation: 'profile' },
  PROGRAM: { api: 'program', operation: 'profile' },
} as const satisfies Readonly<Partial<Record<CompactObjectType, AdtNeed>>>;

const PROFILE_ONPREM = ['CLASS', 'PROGRAM'] as const;

/** HandlerRun run's `object_type`. */
export const COMPACT_PROFILE = projected<
  ServedName<'onprem', typeof COMPACT_PROFILE_ROUTES>,
  ServedName<'cloud', typeof COMPACT_PROFILE_ROUTES>
>()({
  onprem: PROFILE_ONPREM,
  cloud: PROFILE_ONPREM.filter((member) => member !== 'PROGRAM'),
});

// ---------------------------------------------------------------------------
// Every code of a variant's table: what a tool whose request names a type,
// but asks no operation of the tables of it, takes (a node structure, an
// object structure, a search filter)
// ---------------------------------------------------------------------------

const TABLE_CODE_LIST = [
  'CLAS/OC',
  'INTF/OI',
  'PROG/P',
  'PROG/I',
  'FUGR/F',
  'FUGR/FF',
  'FUGR/I',
  'DEVC/K',
  'DDLS/DF',
  'TABL/DT',
  'TABL/DS',
  'TTYP/DA',
  'DOMA/DD',
  'DTEL/DE',
  'DCLS/DL',
  'BDEF/BDO',
  'DDLX/EX',
  'SRVD/SRV',
  'SRVB/SVB',
  'DSFD/SCF',
  'DSFI/SFI',
  'XSLT/VT',
  'MSAG/N',
  'MSAG/NN',
  'FTG2/FT',
  'AUTH',
  'ENHO/XHH',
  'ENHO/XHB',
  'ENHS/XSB',
  'TABL/DTT',
  'TYPE/DG',
  'SFPF/5F',
  'CHKV/TYP',
  'PROG/PX',
  'CLAS/OCX',
] as const satisfies readonly AdtTypeCode[];

/**
 * Every code of each variant's table. Adobe forms (`SFPF/5F`) and check
 * variants (`CHKV/TYP`) are on the on-premise table only.
 */
export const TABLE_CODES = projected<
  Exclude<AdtTypeCodeOf<'onprem'>, NotYetServedCode>,
  Exclude<AdtTypeCodeOf<'cloud'>, NotYetServedCode>
>()({
  onprem: TABLE_CODE_LIST,
  cloud: TABLE_CODE_LIST.filter(
    (code) => code !== 'SFPF/5F' && code !== 'CHKV/TYP',
  ),
});

// ---------------------------------------------------------------------------
// The kinds the object tools behind the compact lifecycle tools take
// (CheckObjectLow, LockObjectLow, UnlockObjectLow, ValidateObjectLow)
// ---------------------------------------------------------------------------

/** The name of route table `R` whose need is of API `A`. */
type NameOfApi<R, A> = {
  [K in keyof R]: R[K] extends { readonly api: A } ? K : never;
}[keyof R] &
  string;

/**
 * Each name of compact route table `C` with the name of kind route table
 * `K` whose need is of the same API: what a compact member is handed on as.
 */
export type KindsOf<C, K> = {
  readonly [M in keyof C]: C[M] extends { readonly api: infer A }
    ? NameOfApi<K, A>
    : never;
};

/** What `CheckObjectLow` checks, by kind. */
export const CHECK_KIND_ROUTES = {
  class: { api: 'class', operation: 'check' },
  program: { api: 'program', operation: 'check' },
  interface: { api: 'interface', operation: 'check' },
  function_group: { api: 'functionGroup', operation: 'check' },
  function_module: { api: 'functionModule', operation: 'check' },
  table: { api: 'table', operation: 'check' },
  structure: { api: 'structure', operation: 'check' },
  table_type: { api: 'tableType', operation: 'check' },
  ddl: { api: 'ddl', operation: 'check' },
  domain: { api: 'domain', operation: 'check' },
  data_element: { api: 'dataElement', operation: 'check' },
  package: { api: 'package', operation: 'check' },
  behavior_definition: { api: 'behaviorDefinition', operation: 'check' },
  metadata_extension: { api: 'metadataExtension', operation: 'check' },
} as const satisfies Readonly<Record<string, AdtNeed>>;

/** A kind `CheckObjectLow` checks. */
export type CheckKind = keyof typeof CHECK_KIND_ROUTES;

const CHECK_KIND_LIST = [
  'class',
  'program',
  'interface',
  'function_group',
  'function_module',
  'table',
  'structure',
  'table_type',
  'ddl',
  'domain',
  'data_element',
  'package',
  'behavior_definition',
  'metadata_extension',
] as const;

/** `CheckObjectLow`'s `object_type`: a program is checked on both variants. */
export const CHECK_KINDS = projected<
  ServedName<'onprem', typeof CHECK_KIND_ROUTES>,
  ServedName<'cloud', typeof CHECK_KIND_ROUTES>
>()({ onprem: CHECK_KIND_LIST, cloud: CHECK_KIND_LIST });

/** HandlerTest syntax's members, each with the kind it is checked as. */
export const COMPACT_CHECK_KINDS = {
  CLASS: 'class',
  PROGRAM: 'program',
  INTERFACE: 'interface',
  FUNCTION_GROUP: 'function_group',
  FUNCTION_MODULE: 'function_module',
  TABLE: 'table',
  STRUCTURE: 'structure',
  TABLE_TYPE: 'table_type',
  DDL: 'ddl',
  DOMAIN: 'domain',
  DATA_ELEMENT: 'data_element',
  PACKAGE: 'package',
  BEHAVIOR_DEFINITION: 'behavior_definition',
  METADATA_EXTENSION: 'metadata_extension',
} as const satisfies KindsOf<
  typeof COMPACT_CHECK_ROUTES,
  typeof CHECK_KIND_ROUTES
>;

/** What `LockObjectLow` locks, by kind. */
export const LOCK_KIND_ROUTES = {
  class: { api: 'class', operation: 'lock' },
  program: { api: 'program', operation: 'lock' },
  include: { api: 'include', operation: 'lock' },
  type_group: { api: 'typeGroup', operation: 'lock' },
  adobe_form: { api: 'adobeForm', operation: 'lock' },
  check_variant: { api: 'checkVariant', operation: 'lock' },
  interface: { api: 'interface', operation: 'lock' },
  function_group: { api: 'functionGroup', operation: 'lock' },
  function_module: { api: 'functionModule', operation: 'lock' },
  function_include: { api: 'functionInclude', operation: 'lock' },
  table: { api: 'table', operation: 'lock' },
  structure: { api: 'structure', operation: 'lock' },
  table_type: { api: 'tableType', operation: 'lock' },
  ddl: { api: 'ddl', operation: 'lock' },
  domain: { api: 'domain', operation: 'lock' },
  data_element: { api: 'dataElement', operation: 'lock' },
  package: { api: 'package', operation: 'lock' },
  behavior_definition: { api: 'behaviorDefinition', operation: 'lock' },
  behavior_implementation: { api: 'behaviorImplementation', operation: 'lock' },
  metadata_extension: { api: 'metadataExtension', operation: 'lock' },
  service_definition: { api: 'serviceDefinition', operation: 'lock' },
  service_binding: { api: 'serviceBinding', operation: 'lock' },
  table_settings: { api: 'tableSettings', operation: 'lock' },
  program_text_elements: { api: 'textElements', operation: 'lock' },
  function_group_text_elements: { api: 'textElements', operation: 'lock' },
  class_text_elements: { api: 'textElements', operation: 'lock' },
} as const satisfies Readonly<Record<string, AdtNeed>>;

/** What `UnlockObjectLow` unlocks, by kind. */
export const UNLOCK_KIND_ROUTES = {
  class: { api: 'class', operation: 'unlock' },
  program: { api: 'program', operation: 'unlock' },
  include: { api: 'include', operation: 'unlock' },
  type_group: { api: 'typeGroup', operation: 'unlock' },
  adobe_form: { api: 'adobeForm', operation: 'unlock' },
  check_variant: { api: 'checkVariant', operation: 'unlock' },
  interface: { api: 'interface', operation: 'unlock' },
  function_group: { api: 'functionGroup', operation: 'unlock' },
  function_module: { api: 'functionModule', operation: 'unlock' },
  function_include: { api: 'functionInclude', operation: 'unlock' },
  table: { api: 'table', operation: 'unlock' },
  structure: { api: 'structure', operation: 'unlock' },
  table_type: { api: 'tableType', operation: 'unlock' },
  ddl: { api: 'ddl', operation: 'unlock' },
  domain: { api: 'domain', operation: 'unlock' },
  data_element: { api: 'dataElement', operation: 'unlock' },
  package: { api: 'package', operation: 'unlock' },
  behavior_definition: { api: 'behaviorDefinition', operation: 'unlock' },
  behavior_implementation: {
    api: 'behaviorImplementation',
    operation: 'unlock',
  },
  metadata_extension: { api: 'metadataExtension', operation: 'unlock' },
  service_definition: { api: 'serviceDefinition', operation: 'unlock' },
  service_binding: { api: 'serviceBinding', operation: 'unlock' },
  table_settings: { api: 'tableSettings', operation: 'unlock' },
  program_text_elements: { api: 'textElements', operation: 'unlock' },
  function_group_text_elements: { api: 'textElements', operation: 'unlock' },
  class_text_elements: { api: 'textElements', operation: 'unlock' },
} as const satisfies Readonly<Record<string, AdtNeed>>;

/** A kind `LockObjectLow` locks. */
export type LockKind = keyof typeof LOCK_KIND_ROUTES;

/** A kind `UnlockObjectLow` unlocks. */
export type UnlockKind = keyof typeof UNLOCK_KIND_ROUTES;

const LOCK_KIND_LIST = [
  'class',
  'program',
  'include',
  'type_group',
  'adobe_form',
  'check_variant',
  'interface',
  'function_group',
  'function_module',
  'function_include',
  'table',
  'structure',
  'table_type',
  'ddl',
  'domain',
  'data_element',
  'package',
  'behavior_definition',
  'behavior_implementation',
  'metadata_extension',
  'service_definition',
  'service_binding',
  'table_settings',
  'program_text_elements',
  'function_group_text_elements',
  'class_text_elements',
] as const;

/** `LockObjectLow`'s `object_type`. */
export const LOCK_KINDS = projected<
  ServedName<'onprem', typeof LOCK_KIND_ROUTES>,
  ServedName<'cloud', typeof LOCK_KIND_ROUTES>
>()({
  onprem: LOCK_KIND_LIST,
  cloud: LOCK_KIND_LIST.filter(
    // Adobe forms and check variants are served on premise only (the cloud's
    // table lists no `SFPF/5F` and no `CHKV/TYP`).
    (kind) =>
      kind !== 'program' &&
      kind !== 'include' &&
      kind !== 'type_group' &&
      kind !== 'adobe_form' &&
      kind !== 'check_variant',
  ),
});

/** `UnlockObjectLow`'s `object_type`. */
export const UNLOCK_KINDS = projected<
  ServedName<'onprem', typeof UNLOCK_KIND_ROUTES>,
  ServedName<'cloud', typeof UNLOCK_KIND_ROUTES>
>()({
  onprem: LOCK_KIND_LIST,
  cloud: LOCK_KIND_LIST.filter(
    // Adobe forms and check variants are served on premise only (the cloud's
    // table lists no `SFPF/5F` and no `CHKV/TYP`).
    (kind) =>
      kind !== 'program' &&
      kind !== 'include' &&
      kind !== 'type_group' &&
      kind !== 'adobe_form' &&
      kind !== 'check_variant',
  ),
});

/** HandlerWrite `lock`'s members, each with the kind it is locked as. */
export const COMPACT_LOCK_KINDS = {
  CLASS: 'class',
  PROGRAM: 'program',
  INCLUDE: 'include',
  TYPE_GROUP: 'type_group',
  ADOBE_FORM: 'adobe_form',
  CHECK_VARIANT: 'check_variant',
  INTERFACE: 'interface',
  FUNCTION_GROUP: 'function_group',
  FUNCTION_MODULE: 'function_module',
  FUNCTION_INCLUDE: 'function_include',
  TABLE: 'table',
  STRUCTURE: 'structure',
  TABLE_TYPE: 'table_type',
  DDL: 'ddl',
  DOMAIN: 'domain',
  DATA_ELEMENT: 'data_element',
  PACKAGE: 'package',
  BEHAVIOR_DEFINITION: 'behavior_definition',
  BEHAVIOR_IMPLEMENTATION: 'behavior_implementation',
  METADATA_EXTENSION: 'metadata_extension',
  SERVICE_DEFINITION: 'service_definition',
  SERVICE_BINDING: 'service_binding',
  TABLE_SETTINGS: 'table_settings',
  PROGRAM_TEXT_ELEMENTS: 'program_text_elements',
  FUNCTION_GROUP_TEXT_ELEMENTS: 'function_group_text_elements',
  CLASS_TEXT_ELEMENTS: 'class_text_elements',
} as const satisfies KindsOf<
  typeof COMPACT_LOCK_ROUTES,
  typeof LOCK_KIND_ROUTES
> &
  KindsOf<typeof COMPACT_UNLOCK_ROUTES, typeof UNLOCK_KIND_ROUTES>;

/** What `ValidateObjectLow` validates, by kind. */
export const VALIDATE_KIND_ROUTES = {
  class: { api: 'class', operation: 'validate' },
  program: { api: 'program', operation: 'validate' },
  include: { api: 'include', operation: 'validate' },
  type_group: { api: 'typeGroup', operation: 'validate' },
  adobe_form: { api: 'adobeForm', operation: 'validate' },
  check_variant: { api: 'checkVariant', operation: 'validate' },
  interface: { api: 'interface', operation: 'validate' },
  function_group: { api: 'functionGroup', operation: 'validate' },
  function_module: { api: 'functionModule', operation: 'validate' },
  table: { api: 'table', operation: 'validate' },
  structure: { api: 'structure', operation: 'validate' },
  table_type: { api: 'tableType', operation: 'validate' },
  ddl: { api: 'ddl', operation: 'validate' },
  domain: { api: 'domain', operation: 'validate' },
  data_element: { api: 'dataElement', operation: 'validate' },
  package: { api: 'package', operation: 'validate' },
  behavior_definition: { api: 'behaviorDefinition', operation: 'validate' },
  behavior_implementation: {
    api: 'behaviorImplementation',
    operation: 'validate',
  },
  metadata_extension: { api: 'metadataExtension', operation: 'validate' },
  'ddlx/ex': { api: 'metadataExtension', operation: 'validate' },
} as const satisfies Readonly<Record<string, AdtNeed>>;

/** A kind `ValidateObjectLow` validates. */
export type ValidateKind = keyof typeof VALIDATE_KIND_ROUTES;

const VALIDATE_KIND_LIST = [
  'class',
  'program',
  'include',
  'type_group',
  'adobe_form',
  'check_variant',
  'interface',
  'function_group',
  'function_module',
  'table',
  'structure',
  'table_type',
  'ddl',
  'domain',
  'data_element',
  'package',
  'behavior_definition',
  'behavior_implementation',
  'metadata_extension',
  'ddlx/ex',
] as const;

/** `ValidateObjectLow`'s `object_type`. */
export const VALIDATE_KINDS = projected<
  ServedName<'onprem', typeof VALIDATE_KIND_ROUTES>,
  ServedName<'cloud', typeof VALIDATE_KIND_ROUTES>
>()({
  onprem: VALIDATE_KIND_LIST,
  // Adobe forms and check variants are served on premise only (the cloud's
  // table lists no `SFPF/5F` and no `CHKV/TYP`).
  cloud: VALIDATE_KIND_LIST.filter(
    (kind) =>
      kind !== 'program' &&
      kind !== 'include' &&
      kind !== 'adobe_form' &&
      kind !== 'check_variant',
  ),
});

/**
 * HandlerWrite `validate`'s members, each with the kind it is validated as; a
 * service binding is validated by its own tool.
 */
export const COMPACT_VALIDATE_KINDS = {
  CLASS: 'class',
  PROGRAM: 'program',
  INCLUDE: 'include',
  TYPE_GROUP: 'type_group',
  ADOBE_FORM: 'adobe_form',
  CHECK_VARIANT: 'check_variant',
  INTERFACE: 'interface',
  FUNCTION_GROUP: 'function_group',
  FUNCTION_MODULE: 'function_module',
  TABLE: 'table',
  STRUCTURE: 'structure',
  TABLE_TYPE: 'table_type',
  DDL: 'ddl',
  DOMAIN: 'domain',
  DATA_ELEMENT: 'data_element',
  PACKAGE: 'package',
  BEHAVIOR_DEFINITION: 'behavior_definition',
  BEHAVIOR_IMPLEMENTATION: 'behavior_implementation',
  METADATA_EXTENSION: 'metadata_extension',
} as const satisfies KindsOf<
  Omit<typeof COMPACT_VALIDATE_ROUTES, 'SERVICE_BINDING'>,
  typeof VALIDATE_KIND_ROUTES
>;
