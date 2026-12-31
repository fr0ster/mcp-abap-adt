/**
 * Which arguments of which tools name a package, a request or a table
 * (spec §3.3, Appendix B), and the `AccessCall` a call's arguments make.
 * Packages and requests are checked only on a tool that changes something —
 * one the `-ro` twin does not serve; tables on the tools that read a table's
 * rows by its name.
 */

import { isAbapGitTool } from '../abapGit/tools';
import {
  ACTIVATION_CODES,
  ACTIVATION_NAMES,
  type TableMainOf,
} from '../adtProjections.js';
import { acceptedCodeOf } from '../adtTypeCode.js';
import { givenName } from '../givenName.js';
import type {
  ToolArgs,
  ToolArgValue,
  ToolDefinition,
} from '../handlers/interfaces.js';
import { LONG_TEXT_KIND_NAMES } from '../longTexts/kinds';
import { isArgList, isArgObject } from '../toolArgValue.js';
import type { AccessCall, NamedValue } from './accessChecks.js';
import { readActionsOf } from './compactReadOnlyTools';

/** The arguments that name a package. */
export const PACKAGE_ARGUMENTS: readonly string[] = [
  'package_name',
  'super_package',
];

/**
 * The argument naming a package's parent, checked only where it is sent: on
 * a package create (`isPackageCreate`). Elsewhere (a lock, a check) the
 * tool accepts it and sends nothing of it.
 */
const PARENT_ARGUMENT = 'super_package';

/** The tools that can create a package, and so send its parent. */
const PACKAGE_CREATE_TOOLS: ReadonlySet<string> = new Set([
  'CreatePackage',
  'HandlerWrite',
]);

/**
 * The tools that lock or unlock an object named by `object_type` and
 * `object_name`: with `PACKAGE`, the object is a package, checked by that
 * name.
 */
const PACKAGE_OBJECT_TOOLS: ReadonlySet<string> = new Set([
  'HandlerWrite',
  'LockObjectLow',
  'UnlockObjectLow',
]);

/** The arguments naming a call's object and its type. */
const OBJECT_NAME = 'object_name';
const OBJECT_TYPE = 'object_type';
/** The argument a compact group's call names its action by. */
const ACTION_ARGUMENT = 'action';

/** The arguments that name a transport request or task. */
export const REQUEST_ARGUMENTS: readonly string[] = [
  'transport_request',
  'transport_number',
  'target_number',
];

/** The tools that read a table's rows, and the argument naming the table. */
export const TABLE_ARGUMENTS: ReadonlyMap<string, string> = new Map([
  ['GetTableContents', 'table_name'],
  ['HandlerGetData', 'object_name'],
]);

/**
 * The tools that read fixed tables whatever their arguments, and the tables
 * each reads: while a table list is configured, each is checked like a
 * named table, under the argument {@link FIXED_TABLES_ARGUMENT}.
 */
export const FIXED_TABLES: ReadonlyMap<string, readonly string[]> = new Map([
  ['GetLongText', ['STXH', 'STXL']],
  ['GetApplicationLog', ['BALHDR', 'BALDAT', 'T100']],
  ['GetProgramVariant', ['VARID', 'VARIT', 'VARI']],
]);

/** The tables one argument's values read: each value with its tables. */
export interface TypeTables {
  readonly argument: string;
  readonly tables: ReadonlyMap<string, readonly string[]>;
}

/**
 * The tools that read fixed tables for some values of one argument, and the
 * tables each value reads: `HandlerRead`'s SAPscript text types read `STXH`
 * and `STXL`, as `GetLongText` does; its application logs `BALHDR`,
 * `BALDAT` and `T100`, as `GetApplicationLog` does; its program variants
 * `VARID`, `VARIT` and `VARI`, as `GetProgramVariant` does.
 */
export const TYPE_TABLES: ReadonlyMap<string, TypeTables> = new Map([
  [
    'HandlerRead',
    {
      argument: 'object_type',
      tables: new Map<string, readonly string[]>([
        // Every kind of SAPscript text, from the one mapping: a kind added
        // there is checked against STXH and STXL here.
        ...LONG_TEXT_KIND_NAMES.map(
          (kind) => [kind, ['STXH', 'STXL']] as const,
        ),
        // The core tool's own list, so the two never differ.
        ['APPLICATION_LOG', FIXED_TABLES.get('GetApplicationLog') ?? []],
        ['PROGRAM_VARIANT', FIXED_TABLES.get('GetProgramVariant') ?? []],
      ]),
    },
  ],
]);

/**
 * A table of a tool's fixed or type tables that the call reads only when one
 * of its arguments says so: checked then, and only then (owner, 2026-12-24:
 * the table lists check what the call reads).
 */
interface ConditionalTable {
  readonly table: string;
  /** Where one tool reads the table for several values of an argument: the value the condition holds for; any other value reads it whatever the call says. */
  readonly of?: { readonly argument: string; readonly value: string };
  readonly argument: string;
  /** `given`: read when the argument holds a value; `unless-false`: read unless it is `false`. */
  readonly read: 'given' | 'unless-false';
}

/** `HandlerRead`'s application logs: the type its log conditions hold for. */
const APPLICATION_LOG_TYPE = {
  argument: 'object_type',
  value: 'APPLICATION_LOG',
} as const;

/** `HandlerRead`'s program variants: the type its variant conditions hold for. */
const PROGRAM_VARIANT_TYPE = {
  argument: 'object_type',
  value: 'PROGRAM_VARIANT',
} as const;

/**
 * The application-log read reads `T100` only with a language and `BALDAT`
 * unless its messages are declined; the variant read `VARIT` only with a
 * language and `VARI` unless its values are declined; compact `HandlerRead`
 * the same under its own argument names.
 */
export const CONDITIONAL_TABLES: ReadonlyMap<
  string,
  readonly ConditionalTable[]
> = new Map([
  [
    'GetApplicationLog',
    [
      { table: 'T100', argument: 'language', read: 'given' },
      { table: 'BALDAT', argument: 'messages', read: 'unless-false' },
    ],
  ],
  [
    'GetProgramVariant',
    [
      { table: 'VARIT', argument: 'language', read: 'given' },
      { table: 'VARI', argument: 'values', read: 'unless-false' },
    ],
  ],
  [
    'HandlerRead',
    [
      {
        table: 'T100',
        of: APPLICATION_LOG_TYPE,
        argument: 'log_language',
        read: 'given',
      },
      {
        table: 'BALDAT',
        of: APPLICATION_LOG_TYPE,
        argument: 'log_messages',
        read: 'unless-false',
      },
      {
        table: 'VARIT',
        of: PROGRAM_VARIANT_TYPE,
        argument: 'variant_language',
        read: 'given',
      },
      {
        table: 'VARI',
        of: PROGRAM_VARIANT_TYPE,
        argument: 'variant_values',
        read: 'unless-false',
      },
    ],
  ],
]);

/** Whether the call of `tool` with `args` reads `table`: unless a condition of it says otherwise. */
export function callReadsTable(
  tool: string,
  args: ToolArgs,
  table: string,
): boolean {
  const condition = CONDITIONAL_TABLES.get(tool)?.find(
    (entry) =>
      entry.table === table &&
      (entry.of === undefined ||
        named(args, entry.of.argument) === entry.of.value),
  );
  if (condition === undefined) return true;
  return condition.read === 'given'
    ? named(args, condition.argument) !== undefined
    : args[condition.argument] !== false;
}

/** The argument a fixed table is named under in a refusal. */
export const FIXED_TABLES_ARGUMENT = 'tables read';

/**
 * The SAP Gateway error log's tables: the hub's (`/IWFND/SU_ERRLOG`, the
 * Frontend errors) and the backend's (`/IWBEP/SU_ERRLOG`, the Backend
 * errors) — the two `/IWBEP/CL_ERROR_LOG_FEED_PROV->read_error_log_int`
 * reads, the feed's own source.
 */
export const GATEWAY_ERROR_TABLES = [
  '/IWFND/SU_ERRLOG',
  '/IWBEP/SU_ERRLOG',
] as const;

/**
 * The tables a classic (Code Inspector) check variant is stored in: its
 * header, its texts and its content.
 */
export const CLASSIC_CHECK_VARIANT_TABLES = [
  'SCICHKV_HD',
  'SCICHKV_TX',
  'SCICHKV_PA',
] as const;

/**
 * The tools that read some tables only where the table lists allow them —
 * when what ADT answers does not cover the request (owner, 2026-12-25): a
 * table outside the lists never refuses the call, the tool answers what ADT
 * gave and says first that it is partial. Each call is told which of these
 * it may read (`HandlerContext.readableTables`).
 */
export const OPTIONAL_TABLES: ReadonlyMap<string, readonly string[]> = new Map<
  string,
  readonly string[]
>([
  ['RuntimeGetGatewayErrorLog', GATEWAY_ERROR_TABLES],
  ['RuntimeListFeeds', GATEWAY_ERROR_TABLES],
  ['HandlerFeed', GATEWAY_ERROR_TABLES],
  ['GetCheckVariant', CLASSIC_CHECK_VARIANT_TABLES],
  ['HandlerRead', CLASSIC_CHECK_VARIANT_TABLES],
]);

/**
 * The tools that send a free SQL query, and the argument holding it (#443):
 * while a table list is configured, the tables the query reads are checked
 * like a named table.
 */
export const SQL_ARGUMENTS: ReadonlyMap<string, string> = new Map([
  ['GetSqlQuery', 'sql_query'],
  ['HandlerGetData', 'sql_query'],
]);

/**
 * The tools that take an ABAP Unit run target, and the argument holding it:
 * a target of kind `package` names a package in its `name`, checked as
 * `<argument>.name`. The named package alone is checked, not the
 * subpackages a run with `include_subpackages` covers; an object target
 * names no package.
 */
export const PACKAGE_TARGET_ARGUMENTS: ReadonlyMap<string, string> = new Map([
  ['RunAbapUnit', 'target'],
  ['HandlerRun', 'target'],
]);

/**
 * The tools that activate a list of objects, `objects[]`, each a `name` and a
 * `type`: an entry whose type the activation reads as a package (`DEVC/K`)
 * names that package. `HandlerWrite`'s activate also takes one object by
 * `object_name` with `object_type` or `object_adt_type`.
 */
const ACTIVATION_TOOLS: ReadonlySet<string> = new Set([
  'ActivateObjects',
  'ActivateObjectLow',
  'HandlerWrite',
]);
const ACTIVATION_OBJECTS = 'objects';
const ACTIVATION_ADT_TYPE = 'object_adt_type';

/**
 * The tools that send transport entries, each `pgmid` `type` `name`: a move
 * sends a list, `objects[]` of `object_name`, `object_type` and `pgmid`; an
 * add or a remove one object by the same arguments. An entry whose
 * type starts with `DEVC` names a package, whatever its program id (`pgmid`).
 */
const TRANSPORT_LIST_TOOLS: ReadonlySet<string> = new Set([
  'MoveTransportObjects',
  'HandlerTransport',
]);
const TRANSPORT_OBJECT_TOOLS: ReadonlySet<string> = new Set([
  'AddTransportObject',
  'RemoveTransportObject',
  'HandlerTransport',
]);
const TRANSPORT_OBJECTS = 'objects';
/** A package's object-directory type: the main type of its code. */
const PACKAGE_DIRECTORY_TYPE: TableMainOf<'DEVC/K'> = 'DEVC';

/** The arguments a tool dispatches on. */
const DISPATCH_ARGUMENTS: readonly string[] = [
  'object_type',
  'target_type',
  'action',
  'operation',
];

/** What a tool's calls are checked on, computed once at registration. */
export interface CheckedArguments {
  readonly packages: readonly string[];
  /** The run-target argument whose package kind names a package (`PACKAGE_TARGET_ARGUMENTS`). */
  readonly packageTarget: string | undefined;
  readonly requests: readonly string[];
  readonly table: string | undefined;
  /** The argument holding a free SQL query (`SQL_ARGUMENTS`). */
  readonly sql: string | undefined;
  /** The tables the tool reads whatever its arguments (`FIXED_TABLES`). */
  readonly fixedTables: readonly string[];
  /** The tables the tool reads for some values of one argument (`TYPE_TABLES`). */
  readonly typeTables: TypeTables | undefined;
  readonly dispatch: string | undefined;
  /**
   * The argument naming the object of a call whose `object_type` is
   * `PACKAGE`: the package itself, checked as a package.
   */
  readonly packageObject: string | undefined;
  /**
   * An activation (`ACTIVATION_TOOLS`): its package entries of `objects[]`
   * are checked, and with `single` its one object named by `object_name`.
   */
  readonly activation: { readonly single: boolean } | undefined;
  /**
   * Transport entries (`TRANSPORT_LIST_TOOLS`, `TRANSPORT_OBJECT_TOOLS`):
   * a `DEVC` entry's name is checked as a package; `both` for a tool whose
   * actions take the one or the other.
   */
  readonly transportEntries: 'list' | 'object' | 'both' | undefined;
  /**
   * The read actions of a tool that also writes (`readActionsOf`): a call
   * of one is checked as a read tool's is — no package or request
   * argument, its tables still.
   */
  readonly readActions: readonly string[];
}

/** Every property a definition declares, on any variant. */
function declaredArguments(definition: ToolDefinition): ReadonlySet<string> {
  const keys = new Set(Object.keys(definition.inputSchema.shape));
  for (const stated of Object.values(definition.variants ?? {})) {
    for (const key of Object.keys(stated.inputSchema.shape)) keys.add(key);
  }
  return keys;
}

/**
 * The arguments of `definition` a call is checked on: its package and
 * request arguments when `readOnly` (the tools the `-ro` twins serve) lacks
 * it, its table argument; `undefined` when nothing is checked.
 */
export function checkedArgumentsOf(
  definition: ToolDefinition,
  readOnly: ReadonlySet<string>,
): CheckedArguments | undefined {
  // An abapGit tool is checked by its own admission (spec §4.3, §4.4):
  // link and pull refused under any restriction, the rest against the
  // repository's package — never by its arguments here.
  if (isAbapGitTool(definition.name)) return undefined;
  const declared = declaredArguments(definition);
  const changes = !readOnly.has(definition.name);
  const packages = changes
    ? PACKAGE_ARGUMENTS.filter(
        (argument) =>
          declared.has(argument) &&
          (argument !== PARENT_ARGUMENT ||
            PACKAGE_CREATE_TOOLS.has(definition.name)),
      )
    : [];
  const targetArgument = PACKAGE_TARGET_ARGUMENTS.get(definition.name);
  const packageTarget =
    changes && targetArgument !== undefined && declared.has(targetArgument)
      ? targetArgument
      : undefined;
  // A lock or unlock: with `object_type` `PACKAGE` its `object_name` is the
  // package itself.
  const packageObject =
    changes &&
    PACKAGE_OBJECT_TOOLS.has(definition.name) &&
    declared.has(OBJECT_NAME) &&
    declared.has(OBJECT_TYPE)
      ? OBJECT_NAME
      : undefined;
  const activation =
    changes &&
    ACTIVATION_TOOLS.has(definition.name) &&
    declared.has(ACTIVATION_OBJECTS)
      ? {
          single:
            declared.has(OBJECT_NAME) &&
            (declared.has(OBJECT_TYPE) || declared.has(ACTIVATION_ADT_TYPE)),
        }
      : undefined;
  const listed =
    changes &&
    TRANSPORT_LIST_TOOLS.has(definition.name) &&
    declared.has(TRANSPORT_OBJECTS);
  const single =
    changes &&
    TRANSPORT_OBJECT_TOOLS.has(definition.name) &&
    declared.has(OBJECT_NAME) &&
    declared.has(OBJECT_TYPE);
  const transportEntries = listed
    ? single
      ? 'both'
      : 'list'
    : single
      ? 'object'
      : undefined;
  const requests = changes
    ? REQUEST_ARGUMENTS.filter((argument) => declared.has(argument))
    : [];
  const readActions =
    changes && declared.has(ACTION_ARGUMENT)
      ? readActionsOf(definition.name)
      : [];
  const tableArgument = TABLE_ARGUMENTS.get(definition.name);
  const table =
    tableArgument !== undefined && declared.has(tableArgument)
      ? tableArgument
      : undefined;
  const sqlArgument = SQL_ARGUMENTS.get(definition.name);
  const sql =
    sqlArgument !== undefined && declared.has(sqlArgument)
      ? sqlArgument
      : undefined;
  const fixedTables = FIXED_TABLES.get(definition.name) ?? [];
  const typeRead = TYPE_TABLES.get(definition.name);
  const typeTables =
    typeRead !== undefined && declared.has(typeRead.argument)
      ? typeRead
      : undefined;
  if (
    fixedTables.length === 0 &&
    typeTables === undefined &&
    packages.length === 0 &&
    packageTarget === undefined &&
    requests.length === 0 &&
    table === undefined &&
    sql === undefined &&
    packageObject === undefined &&
    activation === undefined &&
    transportEntries === undefined
  ) {
    return undefined;
  }
  return {
    packages,
    packageTarget,
    requests,
    table,
    sql,
    fixedTables,
    typeTables,
    // A transport entry's `object_type` names the object, not the operation.
    dispatch: (transportEntries === undefined
      ? DISPATCH_ARGUMENTS
      : DISPATCH_ARGUMENTS.filter((argument) => argument !== OBJECT_TYPE)
    ).find((argument) => declared.has(argument)),
    packageObject,
    activation,
    transportEntries,
    readActions,
  };
}

/** `args[argument]` trimmed and upper-cased, when it is a non-blank string. */
function named(args: ToolArgs, argument: string): string | undefined {
  const value = args[argument];
  return typeof value === 'string' ? givenName(value) : undefined;
}

function namedValues(
  args: ToolArgs,
  argumentsOf: readonly string[],
): NamedValue[] {
  const values: NamedValue[] = [];
  for (const argument of argumentsOf) {
    const value = named(args, argument);
    if (value !== undefined) values.push({ argument, value });
  }
  return values;
}

/**
 * The package a run target names: `<argument>.name` when the target's kind
 * is `package`, trimmed and upper-cased; nothing for an object target.
 */
function packageTargetValues(
  args: ToolArgs,
  argument: string | undefined,
): NamedValue[] {
  if (argument === undefined) return [];
  const target = args[argument];
  if (!isArgObject(target) || target.kind !== 'package') return [];
  const value = named(target, 'name');
  return value === undefined ? [] : [{ argument: `${argument}.name`, value }];
}

/**
 * Whether an activation reads `type` as a package: the code `DEVC/K` in
 * either case, its main type, or a name standing for it, as the activation's
 * own boundary reads a type (`acceptedCodeOf`, `activationPlan`), on either
 * variant.
 */
function activatesPackage(type: ToolArgValue): boolean {
  if (typeof type !== 'string') return false;
  return (
    acceptedCodeOf(type, ACTIVATION_CODES.onprem, ACTIVATION_NAMES.onprem) ===
      'DEVC/K' ||
    acceptedCodeOf(type, ACTIVATION_CODES.cloud, ACTIVATION_NAMES.cloud) ===
      'DEVC/K'
  );
}

/**
 * The packages an activation names, in the order the handler reads its
 * arguments: a non-empty `objects[]` alone (each package entry's `name`, as
 * `objects[].name`, or HandlerWrite's `object_name`); else, with `single`, `object_name` when
 * `object_adt_type` is read as a package or, without it, `object_type` is
 * `PACKAGE`.
 */
function activationValues(
  args: ToolArgs,
  activation: CheckedArguments['activation'],
): NamedValue[] {
  if (activation === undefined) return [];
  // HandlerWrite activates only by its action `activate`.
  if (args.action !== undefined && args.action !== 'activate') return [];
  const objects = args[ACTIVATION_OBJECTS];
  if (isArgList(objects) && objects.length > 0) {
    const values: NamedValue[] = [];
    for (const entry of objects) {
      if (!isArgObject(entry)) continue;
      // HandlerWrite's items name `object_name` and `object_adt_type`.
      const field = entry.object_name === undefined ? 'name' : OBJECT_NAME;
      const type =
        entry.object_adt_type === undefined
          ? entry.type
          : entry.object_adt_type;
      if (!activatesPackage(type)) continue;
      const value = named(entry, field);
      if (value !== undefined) {
        values.push({ argument: `${ACTIVATION_OBJECTS}[].${field}`, value });
      }
    }
    return values;
  }
  if (!activation.single) return [];
  const adtType = args[ACTIVATION_ADT_TYPE];
  const single =
    typeof adtType === 'string' && adtType !== ''
      ? activatesPackage(adtType)
      : named(args, OBJECT_TYPE) === 'PACKAGE';
  if (!single) return [];
  return namedValues(args, [OBJECT_NAME]);
}

/**
 * Whether a transport entry names a package: its type, trimmed and in any
 * case, starts with `DEVC`. So `DEVC/K` is a package too, and a type that is
 * none only makes the check stricter. The program id is not read: such an
 * entry is checked under any.
 */
function namesPackageEntry(entry: ToolArgs): boolean {
  return named(entry, OBJECT_TYPE)?.startsWith(PACKAGE_DIRECTORY_TYPE) ?? false;
}

/**
 * The packages a call's transport entries name: each `DEVC` entry of
 * `objects[]` as `objects[].object_name`, or the one object as `object_name`.
 */
function transportEntryValues(
  args: ToolArgs,
  entries: CheckedArguments['transportEntries'],
): NamedValue[] {
  if (entries === undefined) return [];
  const single =
    entries !== 'list' && namesPackageEntry(args)
      ? namedValues(args, [OBJECT_NAME])
      : [];
  if (entries === 'object') return single;
  const objects = args[TRANSPORT_OBJECTS];
  if (!isArgList(objects)) return single;
  const values: NamedValue[] = [...single];
  for (const entry of objects) {
    if (!isArgObject(entry) || !namesPackageEntry(entry)) continue;
    const value = named(entry, OBJECT_NAME);
    if (value !== undefined) {
      values.push({ argument: `${TRANSPORT_OBJECTS}[].${OBJECT_NAME}`, value });
    }
  }
  return values;
}

/**
 * The free SQL query `args[argument]` sends, trimmed and otherwise as given:
 * a string that is not blank, the one `HandlerGetData` reads before its
 * `object_name` (`stated`).
 */
function queryValues(
  args: ToolArgs,
  argument: string | undefined,
): NamedValue[] {
  if (argument === undefined) return [];
  const value = args[argument];
  if (typeof value !== 'string') return [];
  const query = value.trim();
  return query.length === 0 ? [] : [{ argument, value: query }];
}

/**
 * Whether the call creates a package under `super_package`: `CreatePackage`
 * (the package its `package_name`), or `HandlerWrite` create with
 * `object_type` `PACKAGE` (the package its `object_name`). No other call:
 * `CheckPackage` declares `super_package` and never sends it. The action is
 * read as the schema takes it, exactly; a type is read as given, upper-cased.
 */
export function isPackageCreate(tool: string, args: ToolArgs): boolean {
  if (tool === 'CreatePackage') return true;
  return (
    tool === 'HandlerWrite' &&
    args.action === 'create' &&
    named(args, 'object_type') === 'PACKAGE'
  );
}

/** The argument that names the package a package create creates, by tool. */
export function createdPackageArgument(tool: string): string {
  return tool === 'HandlerWrite' ? 'object_name' : 'package_name';
}

/**
 * What a call's arguments name, as given: string values only, trimmed and
 * upper-cased, a blank one left out; `undefined` when it names nothing
 * checked.
 */
export function accessCallOf(
  tool: string,
  checked: CheckedArguments,
  args: ToolArgs,
): AccessCall | undefined {
  const packageCreate = isPackageCreate(tool, args);
  // A read action of a tool that also writes sends no change: its
  // package and request arguments are not checked, as a read tool's are not.
  const reads = checked.readActions.some((action) => action === args.action);
  const packages: NamedValue[] = reads
    ? []
    : [
        ...namedValues(
          args,
          checked.packages.filter(
            (argument) => argument !== PARENT_ARGUMENT || packageCreate,
          ),
        ),
        ...packageTargetValues(args, checked.packageTarget),
        ...activationValues(args, checked.activation),
        ...transportEntryValues(args, checked.transportEntries),
      ];
  // An activation names its packages as the activation reads them
  // (`activationValues`): HandlerWrite's `activate` reads `objects[]` first,
  // so an `object_name` beside it is not the package object.
  if (
    !reads &&
    checked.packageObject !== undefined &&
    !(checked.activation !== undefined && args.action === 'activate') &&
    named(args, OBJECT_TYPE) === 'PACKAGE'
  ) {
    packages.push(...namedValues(args, [checked.packageObject]));
  }
  const requests = reads ? [] : namedValues(args, checked.requests);
  const queries = queryValues(args, checked.sql);
  // A stated query is what `HandlerGetData` reads, its `object_name` left
  // unread: the query's tables are checked, the unread name is not.
  const typed = checked.typeTables;
  const typeValue =
    typed === undefined ? undefined : named(args, typed.argument);
  const typeTables =
    typed === undefined || typeValue === undefined
      ? []
      : (typed.tables.get(typeValue) ?? []);
  const tables = [
    ...(checked.table === undefined || queries.length > 0
      ? []
      : namedValues(args, [checked.table])),
    ...[...checked.fixedTables, ...typeTables]
      .filter((value) => callReadsTable(tool, args, value))
      .map((value) => ({
        argument: FIXED_TABLES_ARGUMENT,
        value,
      })),
  ];
  if (
    packages.length === 0 &&
    requests.length === 0 &&
    tables.length === 0 &&
    queries.length === 0
  ) {
    return undefined;
  }
  const dispatchValue =
    checked.dispatch === undefined ? undefined : args[checked.dispatch];
  return {
    tool,
    dispatch: typeof dispatchValue === 'string' ? dispatchValue : undefined,
    packages,
    requests,
    tables,
    queries,
    packageCreate,
  };
}
