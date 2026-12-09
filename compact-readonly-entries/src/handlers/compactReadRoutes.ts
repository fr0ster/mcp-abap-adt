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
  type CompactObjectType,
  type CompactRoute,
  type CompactRouterMap,
  dispatchCompact,
} from '@mcp-abap-adt/lib/compact-shared';
import type { ToolResultLike } from '@mcp-abap-adt/lib/handlers';
import { defineTool, type ToolArgs } from '@mcp-abap-adt/lib/handlers';
import {
  handleGetBehaviorDefinition,
  handleGetBehaviorImplementation,
  handleGetCdsUnitTestResultOnce,
  handleGetClass,
  handleGetDataElement,
  handleGetDdl,
  handleGetDomain,
  handleGetFunctionGroup,
  handleGetFunctionModule,
  handleGetIncludePart,
  handleGetInterface,
  handleGetLocalDefinitions,
  handleGetLocalMacros,
  handleGetLocalTestClass,
  handleGetLocalTypes,
  handleGetMainPrograms,
  handleGetMetadataExtension,
  handleGetPackage,
  handleGetProgram,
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

/** GetTextElements' arguments for the object HandlerGet names. */
export function textElementsArgsOf(
  kind: 'program' | 'function_group' | 'class',
  name: unknown,
  args: ToolArgs,
): ToolArgs {
  return {
    object_kind: kind,
    object_name: name,
    ...(args.version === undefined ? {} : { version: args.version }),
  };
}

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
    handleGetUnitTestResultOnce(context, args, 'HandlerGet'),
  ),
  CDS_UNIT_TEST: defineTool(
    { ...D.GetCdsUnitTestResult, inputSchema: D.GetUnitTestResult.inputSchema },
    (context, args) =>
      handleGetCdsUnitTestResultOnce(context, args, 'HandlerGet'),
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
  INTERFACE: defineTool(D.GetInterface, handleGetInterface),
  FUNCTION_GROUP: defineTool(D.GetFunctionGroup, handleGetFunctionGroup),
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
  TABLE_SETTINGS: defineTool(D.GetTableSettings, handleGetTableSettings),
  // The text elements of the object HandlerGet names by its own argument:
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

/** An include's read of `part`: GetInclude's, with the part fixed. */
export const readIncludePart = (
  part: 'source' | 'metadata' | 'size',
): CompactRoute => ({
  toolDefinition: route.INCLUDE.toolDefinition,
  call: (context, args) => route.INCLUDE.call(context, { ...args, part }),
});

/** A type group's read of `part`: GetTypeGroup's, with the part fixed. */
export const readTypeGroupPart = (
  part: 'source' | 'metadata',
): CompactRoute => ({
  toolDefinition: route.TYPE_GROUP.toolDefinition,
  call: (context, args) => route.TYPE_GROUP.call(context, { ...args, part }),
});

/** An include's main programs (`part: 'main_programs'`): GetMainPrograms'. */
export const readMainPrograms: CompactRoute = defineTool(
  D.GetMainPrograms,
  handleGetMainPrograms,
);

/** A transport request's or task's read (TRANSPORT, part metadata): GetTransport's. */
export const readTransport: CompactRoute = defineTool(
  D.GetTransport,
  handleGetTransport,
);

/** The table type's read: GetTableType's (metadata, its one part). */
export const readTableType: CompactRoute = route.TABLE_TYPE;

/** The source read of each object type, by its target tool's entry. */
export const compactSourceRoutes = route;

/**
 * The source read of each object type: the route `part: 'source'` takes
 * (`compactReadRouterMap` dispatches by these entries' calls), with the
 * tool each calls.
 */
export const compactSourceEntries = {
  PACKAGE: route.PACKAGE,
  DOMAIN: route.DOMAIN,
  DATA_ELEMENT: route.DATA_ELEMENT,
  TRANSPORT: route.TRANSPORT,
  TABLE: route.TABLE,
  STRUCTURE: route.STRUCTURE,
  TABLE_TYPE: readTableType,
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
  INCLUDE: readIncludePart('source'),
  TYPE_GROUP: readTypeGroupPart('source'),
  INTERFACE: route.INTERFACE,
  FUNCTION_GROUP: route.FUNCTION_GROUP,
  FUNCTION_MODULE: route.FUNCTION_MODULE,
  BEHAVIOR_DEFINITION: route.BEHAVIOR_DEFINITION,
  BEHAVIOR_IMPLEMENTATION: route.BEHAVIOR_IMPLEMENTATION,
  METADATA_EXTENSION: route.METADATA_EXTENSION,
  TABLE_SETTINGS: route.TABLE_SETTINGS,
  PROGRAM_TEXT_ELEMENTS: route.PROGRAM_TEXT_ELEMENTS,
  FUNCTION_GROUP_TEXT_ELEMENTS: route.FUNCTION_GROUP_TEXT_ELEMENTS,
  CLASS_TEXT_ELEMENTS: route.CLASS_TEXT_ELEMENTS,
} as const satisfies Partial<Record<CompactObjectType, CompactRoute>>;

export const compactReadRouterMap: CompactRouterMap = {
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
  INTERFACE: { get: compactSourceEntries.INTERFACE.call },
  FUNCTION_GROUP: { get: compactSourceEntries.FUNCTION_GROUP.call },
  FUNCTION_MODULE: { get: compactSourceEntries.FUNCTION_MODULE.call },
  BEHAVIOR_DEFINITION: { get: compactSourceEntries.BEHAVIOR_DEFINITION.call },
  BEHAVIOR_IMPLEMENTATION: {
    get: compactSourceEntries.BEHAVIOR_IMPLEMENTATION.call,
  },
  METADATA_EXTENSION: { get: compactSourceEntries.METADATA_EXTENSION.call },
  // No CRUD: a profiler run and a dump are read through their own tools.
  RUNTIME_PROFILE: {},
  RUNTIME_DUMP: {},
  // Locked and unlocked alone (HandlerLock), for HandlerUpdatePartial.
  FUNCTION_INCLUDE: {},
  TABLE_SETTINGS: { get: compactSourceEntries.TABLE_SETTINGS.call },
  PROGRAM_TEXT_ELEMENTS: {
    get: compactSourceEntries.PROGRAM_TEXT_ELEMENTS.call,
  },
  FUNCTION_GROUP_TEXT_ELEMENTS: {
    get: compactSourceEntries.FUNCTION_GROUP_TEXT_ELEMENTS.call,
  },
  CLASS_TEXT_ELEMENTS: { get: compactSourceEntries.CLASS_TEXT_ELEMENTS.call },
};

/** Route a compact read. The only operation this half carries is `get`. */
export async function routeCompactRead(
  context: Parameters<typeof dispatchCompact>[0],
  args: { readonly object_type?: CompactObjectType | undefined } & ToolArgs,
): Promise<ToolResultLike> {
  return dispatchCompact(context, compactReadRouterMap, 'get', args);
}
