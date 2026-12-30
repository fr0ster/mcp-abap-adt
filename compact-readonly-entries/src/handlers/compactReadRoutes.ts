/**
 * The compact READ routes: `object_type` to the handler that reads it.
 *
 * Half of the compact router, and the half that changes nothing on the system.
 * It is a module of its own so that a read-only tool list can be assembled
 * without a single write route in its module graph — capability enforced by what
 * is imported rather than by a flag someone can pass. `compactRoutesCoverMatrix`
 * checks that this half plus the write half is exactly the CRUD matrix, so a
 * route cannot go missing by landing in neither file.
 */

import {
  type CompactHandler,
  type CompactObjectType,
  type CompactRoute,
  type CompactRouterMap,
  dispatchCompact,
  type LongTextKind,
} from '@mcp-abap-adt/lib/compact-shared';
import type { ToolResultLike } from '@mcp-abap-adt/lib/handlers';
import {
  defineTool,
  type HandlerContext,
  type ToolArgs,
} from '@mcp-abap-adt/lib/handlers';
import {
  handleGetAdobeForm,
  handleGetApplicationLog,
  handleGetBehaviorDefinition,
  handleGetBehaviorImplementation,
  handleGetCdsUnitTestResultOnce,
  handleGetCheckVariant,
  handleGetClass,
  handleGetDataElement,
  handleGetDdl,
  handleGetDomain,
  handleGetEnhancementMetadata,
  handleGetEnhancementSource,
  handleGetEnhancementSpot,
  handleGetFunctionGroup,
  handleGetFunctionModule,
  handleGetIncludePart,
  handleGetInterface,
  handleGetLocalDefinitions,
  handleGetLocalMacros,
  handleGetLocalTestClass,
  handleGetLocalTypes,
  handleGetLongText,
  handleGetMainPrograms,
  handleGetMessageClass,
  handleGetMessageClassMessage,
  handleGetMetadataExtension,
  handleGetPackage,
  handleGetProgram,
  handleGetProgramVariant,
  handleGetServiceBinding,
  handleGetServiceDefinition,
  handleGetStructure,
  handleGetTable,
  handleGetTableSettings,
  handleGetTableType,
  handleGetTextElements,
  handleGetTransport,
  handleGetTypeGroupPart,
  handleGetUnitTestResultOnce,
  handleReadTransportObjects,
  READ_DEFINITIONS,
} from '@mcp-abap-adt/lib/handlers/read';

const D = READ_DEFINITIONS;

/** GetTextElements' entry: the text elements reads go through it. */
const textElements = defineTool(D.GetTextElements, handleGetTextElements);

/** GetTextElements' arguments for the object the read names. */
export function textElementsArgsOf(
  kind: 'program' | 'function_group' | 'class',
  name: unknown,
  args: ToolArgs,
): ToolArgs {
  return {
    object_kind: kind,
    object_name: name,
    ...(args.version === undefined ? {} : { version: args.version }),
    ...(args.parts === undefined ? {} : { parts: args.parts }),
  };
}

export const implementationSourceDefinition = {
  ...D.GetEnhancementImpl,
  description:
    'Reads the active source code of an enhancement implementation by name.',
  inputSchema: D.GetEnhancementImpl.inputSchema.pick({
    enhancement_name: true,
  }),
};
const implementation = defineTool(
  implementationSourceDefinition,
  handleGetEnhancementSource,
);
export const implementationMetadataDefinition = {
  ...implementationSourceDefinition,
  description:
    'Reads the metadata of an enhancement implementation by name, of a BAdI implementation too.',
};
const implementationMetadata = defineTool(
  implementationMetadataDefinition,
  // The type is found by the name: one search, then the read.
  (context, args) => handleGetEnhancementMetadata(context, args),
);
const spot = defineTool(D.GetEnhancementSpot, handleGetEnhancementSpot);

export function implementationArgsOf(args: ToolArgs): ToolArgs {
  return {
    enhancement_name: args.enhancement_name ?? args.object_name,
  };
}

export function spotArgsOf(args: ToolArgs): ToolArgs {
  return { enhancement_spot: args.enhancement_spot ?? args.object_name };
}

const longText = defineTool(D.GetLongText, handleGetLongText);

/** A SAPscript text given to the read: its `text_object`, when it is a text. */
export function textObjectOf(args: ToolArgs): string | undefined {
  return typeof args.text_object === 'string' ? args.text_object : undefined;
}

/**
 * GetLongText's arguments of a `type` read: the type as its kind, the
 * object from `text_object` (the rule of the two, `kindObjectProblem`, is
 * applied in compact's names first, `compactGetRefusals.ts`).
 */
export function longTextArgsOf(type: LongTextKind, args: ToolArgs): ToolArgs {
  const object = textObjectOf(args);
  return {
    kind: type,
    ...(object !== undefined && { object }),
    name: args.text_name ?? args.object_name,
    ...(args.text_id !== undefined && { id: args.text_id }),
    ...(args.text_language !== undefined && { language: args.text_language }),
  };
}

/** The read of a SAPscript text `type`: GetLongText's, the same answer. */
const longTextRoute = (type: LongTextKind): CompactRoute => ({
  toolDefinition: longText.toolDefinition,
  call: (context: HandlerContext, args: ToolArgs) =>
    longText.call(context, longTextArgsOf(type, args)),
});

const applicationLog = defineTool(D.GetApplicationLog, handleGetApplicationLog);

/** The read's `log_` arguments and the core tool's each one names. */
const LOG_ARGUMENTS = [
  ['log_number', 'log_number'],
  ['log_object', 'object'],
  ['log_subobject', 'subobject'],
  ['log_external_id', 'external_id'],
  ['log_program', 'program'],
  ['log_transaction', 'transaction'],
  ['log_user', 'user'],
  ['log_date_from', 'date_from'],
  ['log_date_to', 'date_to'],
  ['log_language', 'language'],
  ['log_messages', 'messages'],
] as const;

/** GetApplicationLog's arguments of an `APPLICATION_LOG` read: each `log_` argument under the core tool's name. */
export function applicationLogArgsOf(args: ToolArgs): ToolArgs {
  return Object.fromEntries(
    LOG_ARGUMENTS.flatMap(([compact, core]) =>
      args[compact] === undefined ? [] : [[core, args[compact]]],
    ),
  );
}

const programVariant = defineTool(D.GetProgramVariant, handleGetProgramVariant);

/** The read's program-variant arguments and the core tool's each one names. */
const VARIANT_ARGUMENTS = [
  ['program_name', 'program'],
  ['variant_name', 'variant'],
  ['variant_language', 'language'],
  ['variant_values', 'values'],
] as const;

/** GetProgramVariant's arguments of a `PROGRAM_VARIANT` read: each argument under the core tool's name. */
export function programVariantArgsOf(args: ToolArgs): ToolArgs {
  return Object.fromEntries(
    VARIANT_ARGUMENTS.flatMap(([compact, core]) =>
      args[compact] === undefined ? [] : [[core, args[compact]]],
    ),
  );
}

/** The metadata read of an enhancement implementation, by its name alone. */
export const implementationMetadataRoute: CompactRoute = {
  toolDefinition: implementationMetadata.toolDefinition,
  call: (context, args) =>
    implementationMetadata.call(context, implementationArgsOf(args)),
};

/** Each read route: its target tool's entry, its definition and its call. */
const route = {
  PACKAGE: defineTool(D.GetPackage, handleGetPackage),
  DOMAIN: defineTool(D.GetDomain, handleGetDomain),
  DATA_ELEMENT: defineTool(D.GetDataElement, handleGetDataElement),
  TRANSPORT: defineTool(D.ReadTransportObjects, handleReadTransportObjects),
  TABLE: defineTool(D.GetTable, handleGetTable),
  STRUCTURE: defineTool(D.GetStructure, handleGetStructure),
  TABLE_TYPE: defineTool(D.GetTableType, handleGetTableType),
  DDL: defineTool(D.GetDdl, handleGetDdl),
  SERVICE_DEFINITION: defineTool(
    D.GetServiceDefinition,
    handleGetServiceDefinition,
  ),
  SERVICE_BINDING: defineTool(D.GetServiceBinding, handleGetServiceBinding),
  CLASS: defineTool(D.GetClass, handleGetClass),
  // A unit-test run's result, read once: the status is the caller's to read.
  // Both read what GetUnitTestResult declares (a run of either kind).
  UNIT_TEST: defineTool(D.GetUnitTestResult, (context, args) =>
    handleGetUnitTestResultOnce(context, args),
  ),
  CDS_UNIT_TEST: defineTool(
    { ...D.GetCdsUnitTestResult, inputSchema: D.GetUnitTestResult.inputSchema },
    (context, args) => handleGetCdsUnitTestResultOnce(context, args),
  ),
  LOCAL_TEST_CLASS: defineTool(D.GetLocalTestClass, handleGetLocalTestClass),
  LOCAL_TYPES: defineTool(D.GetLocalTypes, handleGetLocalTypes),
  LOCAL_DEFINITIONS: defineTool(
    D.GetLocalDefinitions,
    handleGetLocalDefinitions,
  ),
  LOCAL_MACROS: defineTool(D.GetLocalMacros, handleGetLocalMacros),
  PROGRAM: defineTool(D.GetProgram, handleGetProgram),
  INCLUDE: defineTool(D.GetInclude, handleGetIncludePart),
  TYPE_GROUP: defineTool(D.GetTypeGroup, handleGetTypeGroupPart),
  ADOBE_FORM: defineTool(D.GetAdobeForm, handleGetAdobeForm),
  INTERFACE: defineTool(D.GetInterface, handleGetInterface),
  FUNCTION_GROUP: defineTool(D.GetFunctionGroup, handleGetFunctionGroup),
  ENHANCEMENT_IMPLEMENTATION: {
    toolDefinition: implementation.toolDefinition,
    call: (context: HandlerContext, args: ToolArgs) =>
      implementation.call(context, implementationArgsOf(args)),
  },
  ENHANCEMENT_SPOT: {
    toolDefinition: spot.toolDefinition,
    call: (context: HandlerContext, args: ToolArgs) =>
      spot.call(context, spotArgsOf(args)),
  },
  FORM: longTextRoute('FORM'),
  STYLE: longTextRoute('STYLE'),
  STANDARD_TEXT: longTextRoute('STANDARD_TEXT'),
  LONG_TEXT: longTextRoute('LONG_TEXT'),
  APPLICATION_LOG: {
    toolDefinition: applicationLog.toolDefinition,
    call: (context: HandlerContext, args: ToolArgs) =>
      applicationLog.call(context, applicationLogArgsOf(args)),
  },
  PROGRAM_VARIANT: {
    toolDefinition: programVariant.toolDefinition,
    call: (context: HandlerContext, args: ToolArgs) =>
      programVariant.call(context, programVariantArgsOf(args)),
  },
  FUNCTION_MODULE: defineTool(D.GetFunctionModule, handleGetFunctionModule),
  BEHAVIOR_DEFINITION: defineTool(
    D.GetBehaviorDefinition,
    handleGetBehaviorDefinition,
  ),
  BEHAVIOR_IMPLEMENTATION: defineTool(
    D.GetBehaviorImplementation,
    handleGetBehaviorImplementation,
  ),
  METADATA_EXTENSION: defineTool(
    D.GetMetadataExtension,
    handleGetMetadataExtension,
  ),
  MESSAGE_CLASS: defineTool(D.GetMessageClass, handleGetMessageClass),
  MESSAGE_CLASS_MESSAGE: defineTool(
    D.GetMessageClassMessage,
    handleGetMessageClassMessage,
  ),
  CHECK_VARIANT: defineTool(D.GetCheckVariant, handleGetCheckVariant),
  TABLE_SETTINGS: defineTool(D.GetTableSettings, handleGetTableSettings),
  // The text elements of the object the read names by its own argument:
  // GetTextElements' read of every part the kind has.
  PROGRAM_TEXT_ELEMENTS: {
    toolDefinition: textElements.toolDefinition,
    call: (context, args) =>
      textElements.call(
        context,
        textElementsArgsOf('program', args.program_name, args),
      ),
  },
  FUNCTION_GROUP_TEXT_ELEMENTS: {
    toolDefinition: textElements.toolDefinition,
    call: (context, args) =>
      textElements.call(
        context,
        textElementsArgsOf('function_group', args.function_group_name, args),
      ),
  },
  CLASS_TEXT_ELEMENTS: {
    toolDefinition: textElements.toolDefinition,
    call: (context, args) =>
      textElements.call(
        context,
        textElementsArgsOf('class', args.class_name, args),
      ),
  },
} as const satisfies Partial<Record<CompactObjectType, CompactRoute>>;

/** An include's read of `part`: GetInclude's, with the part fixed — with the tool it calls. */
export const includePartRoute = (
  part: 'source' | 'metadata' | 'size',
): CompactRoute => ({
  toolDefinition: route.INCLUDE.toolDefinition,
  call: (context, args) => route.INCLUDE.call(context, { ...args, part }),
});

/** A type group's read of `part`: GetTypeGroup's, with the part fixed — with the tool it calls. */
export const typeGroupPartRoute = (
  part: 'source' | 'metadata',
): CompactRoute => ({
  toolDefinition: route.TYPE_GROUP.toolDefinition,
  call: (context, args) => route.TYPE_GROUP.call(context, { ...args, part }),
});

/** An Adobe form's read of `part`: GetAdobeForm's, with the part fixed — with the tool it calls. */
export const adobeFormPartRoute = (
  part: 'source' | 'metadata' | 'layout' | 'schema',
): CompactRoute => ({
  toolDefinition: route.ADOBE_FORM.toolDefinition,
  call: (context, args) => route.ADOBE_FORM.call(context, { ...args, part }),
});

/** An include's main programs (`part: 'main_programs'`): GetMainPrograms' entry. */
export const mainProgramsRoute: CompactRoute = defineTool(
  D.GetMainPrograms,
  handleGetMainPrograms,
);

/** A transport request's or task's read (TRANSPORT, part metadata): GetTransport's entry. */
export const transportRoute: CompactRoute = defineTool(
  D.GetTransport,
  handleGetTransport,
);

/** The table type's read: GetTableType's entry (metadata, its one part). */
export const tableTypeRoute: CompactRoute = route.TABLE_TYPE;

/** An include's read of `part`, as a call (the route's: `includePartRoute`). */
export const readIncludePart =
  (part: 'source' | 'metadata' | 'size'): CompactHandler =>
  (context, args) =>
    includePartRoute(part).call(context, args);

/** A type group's read of `part`, as a call (the route's: `typeGroupPartRoute`). */
export const readTypeGroupPart =
  (part: 'source' | 'metadata'): CompactHandler =>
  (context, args) =>
    typeGroupPartRoute(part).call(context, args);

/** An include's main programs, as a call (`mainProgramsRoute`'s). */
export const readMainPrograms: CompactHandler = mainProgramsRoute.call;

/** A transport request's or task's read, as a call (`transportRoute`'s). */
export const readTransport: CompactHandler = transportRoute.call;

/** The table type's read, as a call (`tableTypeRoute`'s). */
export const readTableType: CompactHandler = tableTypeRoute.call;

/**
 * The source read of each object type: the route `part: 'source'` takes,
 * with the tool each calls — what `routeCompactRead` dispatches by and
 * HandlerRead's listing is walked from.
 */
export const compactSourceEntries = {
  PACKAGE: route.PACKAGE,
  DOMAIN: route.DOMAIN,
  DATA_ELEMENT: route.DATA_ELEMENT,
  TRANSPORT: route.TRANSPORT,
  TABLE: route.TABLE,
  STRUCTURE: route.STRUCTURE,
  TABLE_TYPE: tableTypeRoute,
  DDL: route.DDL,
  SERVICE_DEFINITION: route.SERVICE_DEFINITION,
  SERVICE_BINDING: route.SERVICE_BINDING,
  CLASS: route.CLASS,
  UNIT_TEST: route.UNIT_TEST,
  CDS_UNIT_TEST: route.CDS_UNIT_TEST,
  LOCAL_TEST_CLASS: route.LOCAL_TEST_CLASS,
  LOCAL_TYPES: route.LOCAL_TYPES,
  LOCAL_DEFINITIONS: route.LOCAL_DEFINITIONS,
  LOCAL_MACROS: route.LOCAL_MACROS,
  PROGRAM: route.PROGRAM,
  INCLUDE: includePartRoute('source'),
  TYPE_GROUP: typeGroupPartRoute('source'),
  ADOBE_FORM: adobeFormPartRoute('source'),
  INTERFACE: route.INTERFACE,
  FUNCTION_GROUP: route.FUNCTION_GROUP,
  ENHANCEMENT_IMPLEMENTATION: route.ENHANCEMENT_IMPLEMENTATION,
  ENHANCEMENT_SPOT: route.ENHANCEMENT_SPOT,
  FORM: route.FORM,
  STYLE: route.STYLE,
  STANDARD_TEXT: route.STANDARD_TEXT,
  LONG_TEXT: route.LONG_TEXT,
  APPLICATION_LOG: route.APPLICATION_LOG,
  PROGRAM_VARIANT: route.PROGRAM_VARIANT,
  FUNCTION_MODULE: route.FUNCTION_MODULE,
  BEHAVIOR_DEFINITION: route.BEHAVIOR_DEFINITION,
  BEHAVIOR_IMPLEMENTATION: route.BEHAVIOR_IMPLEMENTATION,
  METADATA_EXTENSION: route.METADATA_EXTENSION,
  MESSAGE_CLASS: route.MESSAGE_CLASS,
  MESSAGE_CLASS_MESSAGE: route.MESSAGE_CLASS_MESSAGE,
  CHECK_VARIANT: route.CHECK_VARIANT,
  TABLE_SETTINGS: route.TABLE_SETTINGS,
  PROGRAM_TEXT_ELEMENTS: route.PROGRAM_TEXT_ELEMENTS,
  FUNCTION_GROUP_TEXT_ELEMENTS: route.FUNCTION_GROUP_TEXT_ELEMENTS,
  CLASS_TEXT_ELEMENTS: route.CLASS_TEXT_ELEMENTS,
} as const satisfies Partial<Record<CompactObjectType, CompactRoute>>;

/** The source read of each object type, as a call (`compactSourceEntries` holds the routes). */
export const compactSourceRoutes = {
  PACKAGE: route.PACKAGE.call,
  DOMAIN: route.DOMAIN.call,
  DATA_ELEMENT: route.DATA_ELEMENT.call,
  TRANSPORT: route.TRANSPORT.call,
  TABLE: route.TABLE.call,
  STRUCTURE: route.STRUCTURE.call,
  TABLE_TYPE: route.TABLE_TYPE.call,
  DDL: route.DDL.call,
  SERVICE_DEFINITION: route.SERVICE_DEFINITION.call,
  SERVICE_BINDING: route.SERVICE_BINDING.call,
  CLASS: route.CLASS.call,
  UNIT_TEST: route.UNIT_TEST.call,
  CDS_UNIT_TEST: route.CDS_UNIT_TEST.call,
  LOCAL_TEST_CLASS: route.LOCAL_TEST_CLASS.call,
  LOCAL_TYPES: route.LOCAL_TYPES.call,
  LOCAL_DEFINITIONS: route.LOCAL_DEFINITIONS.call,
  LOCAL_MACROS: route.LOCAL_MACROS.call,
  PROGRAM: route.PROGRAM.call,
  INCLUDE: route.INCLUDE.call,
  TYPE_GROUP: route.TYPE_GROUP.call,
  ADOBE_FORM: route.ADOBE_FORM.call,
  INTERFACE: route.INTERFACE.call,
  FUNCTION_GROUP: route.FUNCTION_GROUP.call,
  ENHANCEMENT_IMPLEMENTATION: route.ENHANCEMENT_IMPLEMENTATION.call,
  ENHANCEMENT_SPOT: route.ENHANCEMENT_SPOT.call,
  FORM: route.FORM.call,
  STYLE: route.STYLE.call,
  STANDARD_TEXT: route.STANDARD_TEXT.call,
  LONG_TEXT: route.LONG_TEXT.call,
  APPLICATION_LOG: route.APPLICATION_LOG.call,
  PROGRAM_VARIANT: route.PROGRAM_VARIANT.call,
  FUNCTION_MODULE: route.FUNCTION_MODULE.call,
  BEHAVIOR_DEFINITION: route.BEHAVIOR_DEFINITION.call,
  BEHAVIOR_IMPLEMENTATION: route.BEHAVIOR_IMPLEMENTATION.call,
  METADATA_EXTENSION: route.METADATA_EXTENSION.call,
  MESSAGE_CLASS: route.MESSAGE_CLASS.call,
  MESSAGE_CLASS_MESSAGE: route.MESSAGE_CLASS_MESSAGE.call,
  CHECK_VARIANT: route.CHECK_VARIANT.call,
  TABLE_SETTINGS: route.TABLE_SETTINGS.call,
  PROGRAM_TEXT_ELEMENTS: route.PROGRAM_TEXT_ELEMENTS.call,
  FUNCTION_GROUP_TEXT_ELEMENTS: route.FUNCTION_GROUP_TEXT_ELEMENTS.call,
  CLASS_TEXT_ELEMENTS: route.CLASS_TEXT_ELEMENTS.call,
} as const satisfies Partial<Record<CompactObjectType, CompactHandler>>;

/** A router map no one can change: each type's routes, read-only. */
export type ReadonlyRouterMap = {
  readonly [T in keyof CompactRouterMap]: Readonly<CompactRouterMap[T]>;
};

/** `map` and each of its entries frozen. */
function frozenRouterMap(map: CompactRouterMap): ReadonlyRouterMap {
  for (const routes of Object.values(map)) Object.freeze(routes);
  return Object.freeze(map);
}

/**
 * The read router map: per object type, the call of its source entry in
 * `compactSourceEntries` — one table, the map its calls (a test holds each
 * to be the entry's). `routeCompactRead` dispatches through it.
 *
 * Read-only from 26.5.12, by type and frozen: HandlerRead's dispatch and its
 * `listing` both come from the shipped routes, so what the listing states
 * is what is called. A consumer that replaced an entry wraps HandlerRead
 * instead.
 */
export const compactReadRouterMap: ReadonlyRouterMap = frozenRouterMap({
  PACKAGE: { get: compactSourceEntries.PACKAGE.call },
  DOMAIN: { get: compactSourceEntries.DOMAIN.call },
  DATA_ELEMENT: { get: compactSourceEntries.DATA_ELEMENT.call },
  TRANSPORT: { get: compactSourceEntries.TRANSPORT.call },
  TABLE: { get: compactSourceEntries.TABLE.call },
  STRUCTURE: { get: compactSourceEntries.STRUCTURE.call },
  TABLE_TYPE: { get: compactSourceEntries.TABLE_TYPE.call },
  DDL: { get: compactSourceEntries.DDL.call },
  SERVICE_DEFINITION: { get: compactSourceEntries.SERVICE_DEFINITION.call },
  SERVICE_BINDING: { get: compactSourceEntries.SERVICE_BINDING.call },
  CLASS: { get: compactSourceEntries.CLASS.call },
  UNIT_TEST: { get: compactSourceEntries.UNIT_TEST.call },
  CDS_UNIT_TEST: { get: compactSourceEntries.CDS_UNIT_TEST.call },
  LOCAL_TEST_CLASS: { get: compactSourceEntries.LOCAL_TEST_CLASS.call },
  LOCAL_TYPES: { get: compactSourceEntries.LOCAL_TYPES.call },
  LOCAL_DEFINITIONS: { get: compactSourceEntries.LOCAL_DEFINITIONS.call },
  LOCAL_MACROS: { get: compactSourceEntries.LOCAL_MACROS.call },
  PROGRAM: { get: compactSourceEntries.PROGRAM.call },
  INCLUDE: { get: compactSourceEntries.INCLUDE.call },
  TYPE_GROUP: { get: compactSourceEntries.TYPE_GROUP.call },
  ADOBE_FORM: { get: compactSourceEntries.ADOBE_FORM.call },
  INTERFACE: { get: compactSourceEntries.INTERFACE.call },
  FUNCTION_GROUP: { get: compactSourceEntries.FUNCTION_GROUP.call },
  ENHANCEMENT_IMPLEMENTATION: { get: route.ENHANCEMENT_IMPLEMENTATION.call },
  ENHANCEMENT_SPOT: { get: route.ENHANCEMENT_SPOT.call },
  FORM: { get: route.FORM.call },
  STYLE: { get: route.STYLE.call },
  STANDARD_TEXT: { get: route.STANDARD_TEXT.call },
  LONG_TEXT: { get: route.LONG_TEXT.call },
  APPLICATION_LOG: { get: route.APPLICATION_LOG.call },
  PROGRAM_VARIANT: { get: route.PROGRAM_VARIANT.call },
  FUNCTION_MODULE: { get: compactSourceEntries.FUNCTION_MODULE.call },
  BEHAVIOR_DEFINITION: { get: compactSourceEntries.BEHAVIOR_DEFINITION.call },
  BEHAVIOR_IMPLEMENTATION: {
    get: compactSourceEntries.BEHAVIOR_IMPLEMENTATION.call,
  },
  METADATA_EXTENSION: { get: compactSourceEntries.METADATA_EXTENSION.call },
  MESSAGE_CLASS: { get: compactSourceEntries.MESSAGE_CLASS.call },
  MESSAGE_CLASS_MESSAGE: {
    get: compactSourceEntries.MESSAGE_CLASS_MESSAGE.call,
  },
  CHECK_VARIANT: { get: compactSourceEntries.CHECK_VARIANT.call },
  // No CRUD: a profiler run and a dump are read through their own tools.
  RUNTIME_PROFILE: {},
  RUNTIME_DUMP: {},
  // Locked and unlocked alone (HandlerWrite lock and unlock), for its part edits.
  FUNCTION_INCLUDE: {},
  // HandlerRead's own: a transaction code's properties (GetTransaction) and
  // two kinds read through their history parts alone; no source route.
  TRANSACTION: {},
  TRANSFORMATION: {},
  ACCESS_CONTROL: {},
  TABLE_SETTINGS: { get: compactSourceEntries.TABLE_SETTINGS.call },
  PROGRAM_TEXT_ELEMENTS: {
    get: compactSourceEntries.PROGRAM_TEXT_ELEMENTS.call,
  },
  FUNCTION_GROUP_TEXT_ELEMENTS: {
    get: compactSourceEntries.FUNCTION_GROUP_TEXT_ELEMENTS.call,
  },
  CLASS_TEXT_ELEMENTS: { get: compactSourceEntries.CLASS_TEXT_ELEMENTS.call },
});

/** Route a compact read. The only operation this half carries is `get`. */
export async function routeCompactRead(
  context: Parameters<typeof dispatchCompact>[0],
  args: { readonly object_type?: CompactObjectType | undefined } & ToolArgs,
): Promise<ToolResultLike> {
  return dispatchCompact(context, compactReadRouterMap, 'get', args);
}
