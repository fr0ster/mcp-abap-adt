/**
 * Every value a tool is offered reaches a served path (#329, review focus 5).
 *
 * For each argument projected from the ADT type tables
 * (`PROJECTED_ARGUMENTS`, `src/lib/adtProjections.ts`), on each variant,
 * every value of its projection is sent through the tool's own handler over
 * a recording connection declared that variant — real adt-clients code, no
 * SAP — and must reach the client: at least one request is sent (a refusal
 * before the wire, an "unsupported type" branch, a variant refusal send
 * none), and, for an operation on the object itself, a request names the
 * collection the table gives the value's API (its address, in the URL, the
 * parameters or the body).
 *
 * The compact tools' arguments are read from their member tables on that
 * variant (`memberTokens`, `MEMBER(arg*, …)`): what the table promises is what is sent.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { format } from 'node:util';
import {
  ADT_TYPES_CLOUD,
  ADT_TYPES_ONPREM,
  ADT_UTILITY_CODES_CLOUD,
  ADT_UTILITY_CODES_ONPREM,
  type AdtApiName,
  type AdtApiTable,
  type AdtUtilityCodeTable,
} from '@mcp-abap-adt/interfaces-adt';
import { handleHandlerRun } from '../../../../compact-modify/src/handlers/handleHandlerRun';
import {
  TOOL_DEFINITION as HandlerRead,
  handleHandlerRead,
} from '../../../../compact-readonly-entries/src/handlers/handleHandlerRead';
import { handleHandlerTest } from '../../../../compact-readonly-entries/src/handlers/handleHandlerTest';
import { handleHandlerWriteReads } from '../../../../compact-readonly-entries/src/handlers/handleHandlerWriteReads';
import { handleActivateObjects } from '../../../handlers/common/high/handleActivateObjects';
import { handleDeleteOnly } from '../../../handlers/common/low/handleDeleteOnly';
import { handleUpdateUnderLock } from '../../../handlers/common/low/handleUpdateUnderLock';
import { handleGetObjectVersionDiff } from '../../../handlers/common/readonly/handleGetObjectVersionDiff';
import { handleGetObjectVersionSource } from '../../../handlers/common/readonly/handleGetObjectVersionSource';
import { handleGetObjectVersions } from '../../../handlers/common/readonly/handleGetObjectVersions';
import { handleGetWhereUsed } from '../../../handlers/system/readonly/handleGetWhereUsed';
import {
  ACTIVATION_CODES,
  ACTIVATION_NAMES,
  COMPACT_ACTIVATE,
  COMPACT_ACTIVATE_ROUTES,
  COMPACT_CHECK,
  COMPACT_CHECK_ROUTES,
  COMPACT_CREATE,
  COMPACT_CREATE_ROUTES,
  COMPACT_DELETE,
  COMPACT_DELETE_ROUTES,
  COMPACT_DELETION_CHECK,
  COMPACT_DELETION_CHECK_ROUTES,
  COMPACT_LOCK,
  COMPACT_LOCK_ROUTES,
  COMPACT_PROFILE,
  COMPACT_PROFILE_ROUTES,
  COMPACT_READ_ROUTES,
  COMPACT_UNLOCK,
  COMPACT_UNLOCK_ROUTES,
  COMPACT_UPDATE,
  COMPACT_UPDATE_ROUTES,
  COMPACT_VALIDATE,
  COMPACT_VALIDATE_ROUTES,
  LONG_TEXT_READS,
  PROJECTION_VARIANTS,
  type ProjectionVariant,
  SINGLE_ACTIVATION,
  SINGLE_ACTIVATION_ROUTES,
  TABLE_READS,
  TYPE_NAMES,
  type VariantValues,
  VERSION_LIST_KINDS,
  VERSION_SOURCE_KINDS,
  VERSIONED_KINDS,
  VERSIONED_ROUTES,
  WHERE_USED_CODES,
  WHERE_USED_NAMES,
} from '../../../lib/adtProjections';
import {
  isObjectTypeTool,
  memberTokens,
} from '../../../lib/compact/compactDescriptions';
import { isMessageClassType } from '../../../lib/compact/compactObjectTypes';
import { READ_TYPES } from '../../../lib/compact/readGroup';
import type {
  HandlerContext,
  ToolArgs,
} from '../../../lib/handlers/interfaces';
import { resetSystemContextCache } from '../../../lib/systemContext';
import { declareSystemKind } from '../../../lib/systemKind';
import {
  callActivate,
  callLock,
  callWrite,
} from '../../helpers/handlerWriteCalls';
import { holding } from '../../helpers/heldLocks';
import { setSystemContext } from '../../helpers/processSystemContext';
import { PROJECTED_ARGUMENTS } from '../../helpers/projectedArguments';
import {
  type RecordedRequest,
  type RecordingAnswer,
  recordingConnection,
} from '../../helpers/recordingConnection';

/** An unlock: HandlerWrite's `action: 'unlock'`. */
const handleHandlerUnlock = (context: HandlerContext, args: ToolArgs) =>
  callLock(context, { ...args, action: 'unlock' });

const TABLES: { readonly [V in ProjectionVariant]: AdtApiTable<string> } = {
  onprem: ADT_TYPES_ONPREM,
  cloud: ADT_TYPES_CLOUD,
};

/** The utility codes of each variant: what `getUtils()` takes beyond the tables. */
const UTILITY_CODES: {
  readonly [V in ProjectionVariant]: AdtUtilityCodeTable<string>;
} = {
  onprem: ADT_UTILITY_CODES_ONPREM,
  cloud: ADT_UTILITY_CODES_CLOUD,
};

/** The collection `variant`'s table gives `api`. */
function collectionOfApi(variant: ProjectionVariant, api: AdtApiName): string {
  const entry = TABLES[variant][api];
  if (entry === undefined) throw new Error(`${api} is not in the table`);
  return entry.collection;
}

/**
 * The collection `variant`'s table gives `code` (its own, else its API's),
 * or, for a group-only code (`VIEW/DV`), its utility table's.
 */
function collectionOfCode(variant: ProjectionVariant, code: string): string {
  for (const entry of Object.values(TABLES[variant])) {
    if (entry === undefined) continue;
    const facts = Object.entries(entry.codes).find(([own]) => own === code);
    if (facts !== undefined) return facts[1].collection ?? entry.collection;
  }
  const utility = Object.entries(UTILITY_CODES[variant]).find(
    ([own]) => own === code,
  )?.[1].collection;
  if (utility !== undefined) return utility;
  throw new Error(`${code} is not in the table`);
}

/** A route's API and operation, or a code (`undefined` operation). */
type Route = {
  readonly collection: (variant: ProjectionVariant) => string;
  /** Whether a request must name the collection (an operation on the object). */
  readonly addressed: boolean;
};

/** The operations whose requests carry no address of the object itself. */
const UNADDRESSED = new Set<string>([
  // A run, a profile and a unit-test result are asked by their own resources.
  'run',
  'profile',
  'unitTestResult',
  // A validation asks the collection's validation resource with the name.
  'validate',
]);

/**
 * The needs whose request is addressed to another resource: a service
 * binding's write is its publication job, a function group's includes are
 * read from its node structure (by its code, not its address).
 */
const UNADDRESSED_NEEDS = new Set<string>([
  'serviceBinding.update',
  'functionGroup.readMetadata',
]);

const needRoute = (need: {
  readonly api: AdtApiName;
  readonly operation: string;
}): Route => ({
  collection: (variant) => collectionOfApi(variant, need.api),
  addressed:
    !UNADDRESSED.has(need.operation) &&
    !UNADDRESSED_NEEDS.has(`${need.api}.${need.operation}`),
});

const codeRoute = (code: string): Route => ({
  collection: (variant) => collectionOfCode(variant, code),
  addressed: true,
});

const routesOf = (
  routes: Readonly<
    Record<string, { readonly api: AdtApiName; readonly operation: string }>
  >,
): ReadonlyMap<string, Route> =>
  new Map(
    Object.entries(routes).map(([name, need]) => [name, needRoute(need)]),
  );

const typeNameRoutes = new Map<string, Route>(
  Object.entries(TYPE_NAMES).map(([name, code]) => [name, codeRoute(code)]),
);

/**
 * The arguments a compact member takes, as `description` names them: the
 * starred names inside `MEMBER(…)`, up to its first alternative (`;`, `or`).
 * A name taken `as GROUP|MODULE` is given that way.
 */
function argumentsNamed(
  description: string,
  member: string,
): Array<readonly [string, string | undefined]> {
  const opening = `${member}(`;
  let start = description.indexOf(opening);
  while (start > 0 && /[A-Z_]/.test(description.charAt(start - 1))) {
    start = description.indexOf(opening, start + 1);
  }
  if (start < 0) throw new Error(`${member} is not named in the description`);
  const inner = description.slice(
    start + opening.length,
    description.indexOf(')', start),
  );
  const first = inner.split(';')[0].split(', or ')[0];
  return [...first.matchAll(/(\w+)\*( as GROUP\|MODULE)?/g)].map(
    (match) => [match[1], match[2] ? 'ZFG_A|Z_FM_A' : undefined] as const,
  );
}

/** A value for each argument a compact member may be given. */
const VALUES: Readonly<Record<string, string>> = {
  text_name: 'ZTEXT_A',
  text_object: 'VBBK',
  log_object: 'ZLOG_A',
  log_number: '00000000000000000001',
  package_name: 'ZPKG_A',
  super_package: 'ZPKG_SUPER',
  description: 'A description',
  domain_name: 'ZDOM_A',
  data_element_name: 'ZDTEL_A',
  table_name: 'ZTAB_A',
  structure_name: 'ZSTRU_A',
  ddl_name: 'ZDDL_A',
  service_definition_name: 'ZSRVD_A',
  service_binding_name: 'ZSRVB_A',
  class_name: 'ZCL_A',
  program_name: 'ZPROG_A',
  include_name: 'ZINCL_A',
  enhancement_name: 'ZENHO_A',
  enhancement_spot: 'ZENHS_A',
  type_group_name: 'ZTG_A',
  adobe_form_name: 'ZAF_A',
  table_type_name: 'ZTTYP_A',
  interface_name: 'ZIF_A',
  function_group_name: 'ZFG_A',
  function_module_name: 'Z_FM_A',
  name: 'ZOBJ_A',
  implementation_type: 'Managed',
  root_entity: 'ZBDEF_A',
  behavior_definition_name: 'ZBDEF_A',
  behavior_implementation_name: 'ZBP_A',
  behavior_definition: 'ZBDEF_A',
  cds_view_name: 'ZDDL_A',
  metadata_extension_name: 'ZDDLX_A',
  source_code: 'X',
  ddl_code: 'X',
  ddl_source: 'X',
  test_class_code: 'X',
  local_types_code: 'X',
  definitions_code: 'X',
  macros_code: 'X',
  test_class_source: 'X',
  implementation_code: 'X',
  desired_publication_state: 'published',
  binding_variant: 'ODATA_V4_UI',
  lock_handle: 'LOCKHANDLE',
  // An Adobe form's update names the part it writes.
  part: 'metadata',
  run_id: 'RUN0001',
  transport_number: 'XXXK900001',
  object_name: 'ZOBJ_A',
  parent_name: 'ZPARENT_A',
  message_class_name: 'ZMSAG_A',
  msgno: '001',
  msgtext: 'X',
};

/** The arguments of one compact member, from its tool's description. */
function compactArguments(
  description: string,
  member: string,
): Record<string, string> {
  const args: Record<string, string> = {};
  for (const [name, given] of argumentsNamed(description, member)) {
    const value = given ?? VALUES[name];
    if (value === undefined) throw new Error(`no value for ${name}`);
    args[name] = value;
  }
  return args;
}

/** The types HandlerRead reads only the metadata of. */
const METADATA_ONLY = new Set<string>([
  'PACKAGE',
  'DOMAIN',
  'DATA_ELEMENT',
  'FUNCTION_GROUP',
  'TABLE_TYPE',
  'ENHANCEMENT_SPOT',
  'MESSAGE_CLASS',
  'MESSAGE_CLASS_MESSAGE',
]);

/** The object name a lifecycle tool takes: a function module's as GROUP|MODULE. */
const objectNameOf = (member: string): string =>
  member === 'FUNCTION_MODULE' ? 'ZFG_A|Z_FM_A' : 'ZOBJ_A';

/** The lock's group of a function include, which it names beside it. */
const groupOf = (member: string): { function_group_name?: string } =>
  member === 'FUNCTION_INCLUDE' ? { function_group_name: 'ZFG_A' } : {};

/** The object HandlerWrite's reads name: a function module alone, its group beside it (SC2). */
const writeObjectOf = (member: string) =>
  member === 'FUNCTION_MODULE'
    ? { object_name: 'Z_FM_A', parent_name: 'ZFG_A' }
    : { object_name: objectNameOf(member) };

/** One value of one walk: how it is sent, and where it must go. */
/** SAP's verdict that a CDS view can be tested with test doubles. */
const TEST_DOUBLES_OK =
  '<?xml version="1.0" encoding="utf-8"?><asx:abap version="1.0" xmlns:asx="http://www.sap.com/abapxml">' +
  '<asx:values><DATA><SEVERITY>OK</SEVERITY></DATA></asx:values></asx:abap>';

interface Step {
  readonly value: string;
  readonly send: (context: HandlerContext) => Promise<unknown>;
  readonly route: Route;
  /**
   * A value the tool takes only to answer, sending nothing, that SAP
   * refuses what it would read: a domain's or a data element's version
   * content (`VERSION_LIST_KINDS`).
   */
  readonly unsent: boolean;
  /** What the connection answers first, in order (else its default answer). */
  readonly answers: readonly RecordingAnswer[];
}

/** How the walk sends each value of one projected argument. */
interface Walk {
  readonly values: (variant: ProjectionVariant) => readonly string[];
  readonly steps: (variant: ProjectionVariant) => readonly Step[];
}

/**
 * A walk over `values` (a projection, typed), each sent by `send` and routed
 * by `routes`.
 */
function walk<M extends string>(spec: {
  readonly values: VariantValues<M, M>;
  readonly send: (
    context: HandlerContext,
    value: M,
    variant: ProjectionVariant,
  ) => Promise<unknown>;
  readonly routes: ReadonlyMap<string, Route>;
  /** The values answered without a request ({@link Step.unsent}). */
  readonly unsent?: VariantValues<M, M>;
  /** What the connection answers first for a value ({@link Step.answers}). */
  readonly answers?: Readonly<Partial<Record<M, readonly RecordingAnswer[]>>>;
}): Walk {
  return {
    values: (variant) => spec.values[variant],
    steps: (variant) =>
      spec.values[variant].map((value) => {
        const route = spec.routes.get(value);
        if (route === undefined) throw new Error(`no route for ${value}`);
        return {
          value,
          send: (context) => spec.send(context, value, variant),
          route,
          unsent: spec.unsent?.[variant].includes(value) ?? false,
          answers: spec.answers?.[value] ?? [],
        };
      }),
  };
}

/** The members a compact tool takes on `variant`, with their arguments. */
const stated = (
  definition: { readonly name: string },
  variant: ProjectionVariant,
) => {
  const tool = definition.name;
  if (!isObjectTypeTool(tool)) throw new Error(`${tool} takes no object_type`);
  return memberTokens(tool, variant);
};

const versionContent = (kind: string, variant: ProjectionVariant) => {
  const route = Object.entries(VERSIONED_ROUTES).find(
    ([name]) => name === kind,
  );
  if (route === undefined) throw new Error(`${kind} has no route`);
  const collection = collectionOfApi(variant, route[1].api);
  const parent =
    kind === 'function_module'
      ? '/zgroup/fmodules'
      : kind === 'enhancement'
        ? '/enhoxhh'
        : '';
  const source = {
    class: '/includes/main',
    ddl: '',
    access_control: '',
    service_binding: '',
  };
  const suffix =
    Object.entries(source).find(([name]) => kind === name)?.[1] ??
    '/source/main';
  return `${collection}${parent}/zobj_a${suffix}/versions/20260101000000/00001/content`;
};

/** A read through the free-style data preview: no object collection to name. */
const PREVIEW_ROUTE: Route = {
  collection: () => '/sap/bc/adt/datapreview/freestyle',
  addressed: false,
};

const codeRoutes = (codes: readonly string[]) =>
  new Map(codes.map((code): [string, Route] => [code, codeRoute(code)]));

/**
 * The member tables the walk reads a write's arguments from: the old route
 * names, by which the projections and their tables are still named.
 */
const HandlerCreate = { name: 'HandlerCreate' };
const HandlerUpdate = { name: 'HandlerUpdate' };
const HandlerDelete = { name: 'HandlerDelete' };

/**
 * HandlerWrite's update and delete, through its entry; the unit tests, which
 * HandlerWrite does not write (D5), through the target alone.
 */
const handleHandlerUpdate = (
  context: HandlerContext,
  args: Record<string, unknown>,
) =>
  args.object_type === 'UNIT_TEST'
    ? handleUpdateUnderLock(context, args as never)
    : callWrite('update', context, args);
const handleHandlerDelete = (
  context: HandlerContext,
  args: Record<string, unknown>,
) =>
  args.object_type === 'UNIT_TEST'
    ? handleDeleteOnly(context, args as never)
    : callWrite('delete', context, args);

const WALKS: Readonly<Record<string, Walk>> = {
  'HandlerCreate.object_type': walk({
    values: COMPACT_CREATE,
    send: (context, value, variant) =>
      callWrite('create', context, {
        ...compactArguments(stated(HandlerCreate, variant), value),
        object_type: value,
      }),
    routes: routesOf(COMPACT_CREATE_ROUTES),
    // CreateCdsUnitTest checks the view first: an OK verdict lets it reach
    // the class create its route names.
    answers: { CDS_UNIT_TEST: [{ data: TEST_DOUBLES_OK }] },
  }),
  'HandlerRead.object_type': walk({
    values: READ_TYPES,
    send: (context, value, variant) =>
      handleHandlerRead(context, {
        ...compactArguments(stated(HandlerRead, variant), value),
        // A function module's group, named: no search for it.
        ...(value === 'FUNCTION_MODULE' ? { parent_name: 'ZFG_A' } : {}),
        // The types whose one part is their metadata (the description's
        // "Parts per type").
        ...(METADATA_ONLY.has(value) ? { part: 'metadata' } : {}),
        // A profiler trace is read by its views: its hit list here.
        ...(value === 'RUNTIME_PROFILE'
          ? { part: 'hitlist', object_name: 'ZTRACE_A' }
          : {}),
        object_type: value,
      }),
    // The SAPscript text reads send no object request: they read STXH and
    // STXL through the data preview (pinned in `pins/longText.pins.test.ts`).
    routes: new Map([
      ...routesOf(COMPACT_READ_ROUTES),
      ...LONG_TEXT_READS.map((type): [string, Route] => [type, PREVIEW_ROUTE]),
      // The application logs too (BALHDR, BALDAT, T100; `pins/applicationLog.pins.test.ts`).
      ...TABLE_READS.map((type): [string, Route] => [type, PREVIEW_ROUTE]),
      // The types HandlerRead gained (26.6.0), by their ADT codes.
      // A transaction is read by its properties (`pins/repositoryCompact.pins.test.ts`).
      [
        'TRANSACTION',
        {
          collection: () =>
            '/sap/bc/adt/repository/informationsystem/objectproperties/values',
          addressed: true,
        },
      ],
      ['TRANSFORMATION', codeRoute('XSLT/VT')],
      ['ACCESS_CONTROL', codeRoute('DCLS/DL')],
      // A profiler trace (2026-12-27), by its id under the traces.
      [
        'RUNTIME_PROFILE',
        {
          collection: () => '/sap/bc/adt/runtime/traces/abaptraces',
          addressed: true,
        },
      ],
    ]),
  }),
  'HandlerUpdate.object_type': walk({
    values: COMPACT_UPDATE,
    send: (context, value, variant) =>
      handleHandlerUpdate(context, {
        ...compactArguments(stated(HandlerUpdate, variant), value),
        // A sub-resource writes what is named: a setting, or a part.
        ...(value === 'TABLE_SETTINGS' ? { data_class: 'APPL1' } : {}),
        ...(value.endsWith('_TEXT_ELEMENTS')
          ? { symbols: [{ key: '001', text: 'Text', max_length: 10 }] }
          : {}),
        // An Adobe form's metadata part: the document as read back.
        ...(value === 'ADOBE_FORM' ? { source_code: 'X' } : {}),
        // The message types' writes take their own locks.
        lock_handle: isMessageClassType(value) ? undefined : 'LOCKHANDLE',
        object_type: value,
      }),
    routes: routesOf(COMPACT_UPDATE_ROUTES),
  }),
  'HandlerDelete.object_type': walk({
    values: COMPACT_DELETE,
    send: (context, value, variant) =>
      handleHandlerDelete(context, {
        ...compactArguments(stated(HandlerDelete, variant), value),
        object_type: value,
      }),
    routes: routesOf(COMPACT_DELETE_ROUTES),
  }),
  'HandlerActivate.object_type': walk({
    values: COMPACT_ACTIVATE,
    // A function module is named under its group, as the description says.
    send: (context, value) =>
      callActivate(context, {
        object_type: value,
        object_name: objectNameOf(value),
      }),
    routes: new Map(
      Object.entries(COMPACT_ACTIVATE_ROUTES).map(
        ([name, code]): [string, Route] => [
          name,
          // A function group's text elements are PROG/PX under the group.
          name === 'FUNCTION_GROUP_TEXT_ELEMENTS'
            ? {
                collection: () => '/sap/bc/adt/textelements/functiongroups',
                addressed: true,
              }
            : codeRoute(code),
        ],
      ),
    ),
  }),
  'HandlerLock.object_type': walk({
    values: COMPACT_LOCK,
    send: (context, value, variant) =>
      callLock(context, {
        ...compactArguments(stated({ name: 'HandlerLock' }, variant), value),
        object_type: value,
        object_name: objectNameOf(value),
        ...groupOf(value),
      }),
    routes: routesOf(COMPACT_LOCK_ROUTES),
  }),
  // HandlerLock's action unlock: its own routes, walked beside the lock's.
  'HandlerLock unlock.object_type': walk({
    values: COMPACT_UNLOCK,
    send: (context, value) =>
      handleHandlerUnlock(context, {
        object_type: value,
        object_name: objectNameOf(value),
        ...groupOf(value),
        lock_handle: 'LOCKHANDLE',
      }),
    routes: routesOf(COMPACT_UNLOCK_ROUTES),
  }),
  // HandlerWrite validate, walked under the name the projected values keep.
  'HandlerValidate.object_type': walk({
    values: COMPACT_VALIDATE,
    send: (context, value, variant) =>
      handleHandlerWriteReads(context, {
        ...compactArguments(
          stated({ name: 'HandlerValidate' }, variant),
          value,
        ),
        action: 'validate',
        object_type: value,
        ...writeObjectOf(value),
      }),
    routes: routesOf(COMPACT_VALIDATE_ROUTES),
  }),
  'HandlerTest.object_type': walk({
    values: COMPACT_CHECK,
    send: (context, value) =>
      handleHandlerTest(context, {
        action: 'syntax',
        object_type: value,
        // A function module named alone, its group beside it (SC2).
        ...(value === 'FUNCTION_MODULE'
          ? { object_name: 'Z_FM_A', parent_name: 'ZFG_A' }
          : { object_name: objectNameOf(value) }),
      }),
    routes: routesOf(COMPACT_CHECK_ROUTES),
  }),
  // HandlerWrite delete_check, walked under the name the projected values keep.
  'HandlerDeletionCheck.object_type': walk({
    values: COMPACT_DELETION_CHECK,
    send: (context, value) =>
      handleHandlerWriteReads(context, {
        action: 'delete_check',
        object_type: value,
        ...writeObjectOf(value),
      }),
    routes: routesOf(COMPACT_DELETION_CHECK_ROUTES),
  }),
  'HandlerRun.object_type': walk({
    values: COMPACT_PROFILE,
    send: (context, value) =>
      handleHandlerRun(context, {
        action: 'run',
        object_type: value,
        object_name: value === 'CLASS' ? 'ZCL_A' : 'ZPROG_A',
      }),
    routes: routesOf(COMPACT_PROFILE_ROUTES),
  }),
  'GetWhereUsed.object_type': walk({
    values: {
      onprem: [...WHERE_USED_CODES.onprem, ...WHERE_USED_NAMES.onprem],
      cloud: [...WHERE_USED_CODES.cloud, ...WHERE_USED_NAMES.cloud],
    },
    send: (context, value) =>
      handleGetWhereUsed(context, {
        object_type: value,
        // PROG/PX names its container: a program's, at its code's collection.
        ...(value === 'PROG/PX' ? { container: 'program' as const } : {}),
        object_name:
          value === 'FUGR/FF' ||
          value === 'functionmodule' ||
          value === 'function_module' ||
          value === 'function' ||
          value === 'func'
            ? 'ZFG_A|Z_FM_A'
            : // A message is named CLASS|NUMBER (34.8.0).
              value === 'MSAG/NN'
              ? 'ZOBJ_A|1'
              : 'ZOBJ_A',
      }),
    routes: new Map([
      ...typeNameRoutes,
      ...codeRoutes(WHERE_USED_CODES.onprem),
    ]),
  }),
  'ActivateObjects.objects[].type': walk({
    values: {
      onprem: [...ACTIVATION_CODES.onprem, ...ACTIVATION_NAMES.onprem],
      cloud: [...ACTIVATION_CODES.cloud, ...ACTIVATION_NAMES.cloud],
    },
    // Two objects: a group activation, whatever the type.
    send: (context, value) =>
      handleActivateObjects(context, {
        objects: [
          // A PROG/PX with a parent is a function group's text elements:
          // the walk names the program's, at its code's collection.
          ...['ZOBJ_A', 'ZOBJ_B'].map((name) => ({
            name,
            type: value,
            ...(value === 'PROG/PX' ? {} : { parentName: 'ZFG_A' }),
          })),
        ],
      }),
    routes: new Map([
      ...typeNameRoutes,
      ...codeRoutes(ACTIVATION_CODES.onprem),
    ]),
  }),
  'ActivateObjects.preaudit': walk({
    values: SINGLE_ACTIVATION,
    // One object: its own type's activation.
    send: (context, value) =>
      handleActivateObjects(context, {
        objects: [{ name: 'ZOBJ_A', type: value }],
      }),
    routes: routesOf(SINGLE_ACTIVATION_ROUTES),
  }),
  // HandlerRead's versions part (26.6.0): each versioned kind, read
  // through the type HandlerRead names it by.
  'HandlerRead versions.object_type': walk({
    values: VERSIONED_KINDS,
    send: (context, value) =>
      handleHandlerRead(context, {
        part: 'versions',
        object_type:
          value === 'enhancement'
            ? 'ENHANCEMENT_IMPLEMENTATION'
            : value.toUpperCase(),
        object_name: 'ZOBJ_A',
        ...(value === 'function_module' ? { parent_name: 'ZFG_A' } : {}),
      }),
    routes: routesOf(VERSIONED_ROUTES),
  }),
  'GetObjectVersions.object_type': walk({
    values: VERSIONED_KINDS,
    send: (context, value) =>
      handleGetObjectVersions(context, {
        object_type: value,
        object_name: 'ZOBJ_A',
        function_group_name: 'ZFG_A',
      }),
    routes: routesOf(VERSIONED_ROUTES),
  }),
  'GetObjectVersionSource.object_type': walk({
    values: {
      onprem: [...VERSION_SOURCE_KINDS.onprem, ...VERSION_LIST_KINDS.onprem],
      cloud: [...VERSION_SOURCE_KINDS.cloud, ...VERSION_LIST_KINDS.cloud],
    },
    send: (context, value, variant) =>
      handleGetObjectVersionSource(context, {
        object_type: value,
        content_uri: versionContent(value, variant),
      }),
    routes: routesOf(VERSIONED_ROUTES),
    unsent: VERSION_LIST_KINDS,
  }),
  'GetObjectVersionDiff.object_type': walk({
    values: {
      onprem: [...VERSION_SOURCE_KINDS.onprem, ...VERSION_LIST_KINDS.onprem],
      cloud: [...VERSION_SOURCE_KINDS.cloud, ...VERSION_LIST_KINDS.cloud],
    },
    send: (context, value, variant) =>
      handleGetObjectVersionDiff(context, {
        object_type: value,
        content_uri_from: versionContent(value, variant),
        content_uri_to: versionContent(value, variant),
      }),
    routes: routesOf(VERSIONED_ROUTES),
    unsent: VERSION_LIST_KINDS,
  }),
};

/** Whether `request` names `collection`: in its URL, parameters or body. */
function names(request: RecordedRequest, collection: string): boolean {
  const lower = collection.toLowerCase();
  const text = [
    request.url,
    JSON.stringify(request.params ?? ''),
    typeof request.data === 'string'
      ? request.data
      : JSON.stringify(request.data ?? ''),
  ]
    .join(' ')
    .toLowerCase();
  return text.includes(lower) || safeDecode(text).includes(lower);
}

/** `text` with its percent-encoding read, or as it is where it has none. */
function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** What the handler answered, as text, for a failing case's message. */
function textOf(answered: unknown): string {
  try {
    return JSON.stringify(answered)?.slice(0, 400) ?? String(answered);
  } catch {
    return String(answered);
  }
}

const cases = Object.entries(WALKS).flatMap(([key, each]) =>
  PROJECTION_VARIANTS.flatMap((variant) =>
    each.steps(variant).map((step) => [key, variant, step] as const),
  ),
);

describe('every projected value reaches a served path', () => {
  const previous = process.env.SAP_SYSTEM_TYPE;

  beforeEach(() => {
    setSystemContext({
      masterSystem: 'SYSTEM_PLACEHOLDER',
      responsible: 'USER_PLACEHOLDER',
    });
  });

  afterEach(() => {
    resetSystemContextCache();
    if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = previous;
  });

  it('walks every projected argument, each with the values the tools are given', () => {
    for (const projected of PROJECTED_ARGUMENTS) {
      const key = `${projected.tool}.${projected.argument}`;
      const each = WALKS[key];
      assert.deepStrictEqual(
        { key, walked: each !== undefined },
        {
          key,
          walked: true,
        },
      );
      for (const variant of PROJECTION_VARIANTS) {
        assert.deepStrictEqual(
          { key, variant, values: each?.values(variant) },
          {
            key,
            variant,
            values: projected.values[variant],
          },
        );
      }
    }
    // Every projected argument walked, the unlock action of HandlerLock and
    // HandlerRead's versions part (its kinds, 2026-12-27).
    assert.equal(Object.keys(WALKS).length, PROJECTED_ARGUMENTS.length + 2);
    assert.ok(cases.length > 400);
  });

  for (const [key, variant, value, step] of cases.map(
    ([key, variant, step]) => [key, variant, step.value, step] as const,
  )) {
    it(format('%s on %s: %s', key, variant, value), async () => {
      const route = step.route;
      process.env.SAP_SYSTEM_TYPE = variant;
      const connection = recordingConnection([...step.answers]);
      declareSystemKind(connection, variant);
      // The instance locked what the walk writes under.
      const context: HandlerContext = {
        connection,
        heldLocks: holding('LOCKHANDLE'),
      };
      const answered = await step
        .send(context)
        .catch((thrown: unknown) => ({ thrown: String(thrown) }));
      const sent = connection.requests;
      if (step.unsent) {
        // Answered without a request: SAP refuses what it would read.
        assert.deepEqual(sent, [], `${key} ${value} on ${variant} sent`);
        assert.ok(
          textOf(answered).includes('refuses its versions'),
          textOf(answered),
        );
        return;
      }
      if (sent.length === 0) {
        throw new Error(
          `${key} ${value} on ${variant} sent nothing: ${textOf(answered)}`,
        );
      }
      if (route.addressed) {
        const collection = route.collection(variant);
        if (!sent.some((request) => names(request, collection))) {
          throw new Error(
            `${key} ${value} on ${variant} named no ${collection}: ${sent
              .map((request) => `${request.method} ${request.url}`)
              .join('; ')}`,
          );
        }
      }
    });
  }
});
