/**
 * The other two aspects a compact read can answer: the metadata document and the
 * URLs.
 *
 * **Why they are routes and not tools.** Compact decomposes by OPERATION, so a read
 * that can answer the source, the ADT metadata or the service URLs is one tool with
 * a `part`, not three. And `part` belongs here rather than in the object-oriented
 * tiers' shape because it is the same read either way — what differs is which
 * document the answer carries.
 *
 * **A part an object does not have is refused by name.** Falling back to the source
 * would answer something other than what was asked and look like success; naming the
 * parts the type does offer is what lets the caller correct itself in one step.
 * Which is why these are two separate maps: what is absent from them is the answer.
 */

import {
  type COMPACT_ACTION_LOG_MEMBERS,
  type COMPACT_CONTENTS_MEMBERS,
  type COMPACT_FIELDS_MEMBERS,
  type COMPACT_FORM_FILE_MEMBERS,
  COMPACT_MAIN_PROGRAMS,
  type COMPACT_METADATA_MEMBERS,
  COMPACT_SIZE_MEMBERS,
  type COMPACT_URL_MEMBERS,
  type CompactObjectType,
  type CompactRoute,
  dispatchCompact,
  HANDLER_GET_DRAFT_TYPES,
  isEnhancementHost,
  isSourceless,
} from '@mcp-abap-adt/lib/compact-shared';
import type { ToolResultLike } from '@mcp-abap-adt/lib/handlers';
import {
  defineTool,
  type HandlerContext,
  type ToolArgs,
  variantOf,
} from '@mcp-abap-adt/lib/handlers';
import {
  handleGetDdicFields,
  handleGetObjectDraft,
  handleGetPackageContents,
  handleGetServiceBindingPreviewUrl,
  handleReadTransportActionLog,
  READ_DEFINITIONS,
} from '@mcp-abap-adt/lib/handlers/read';
import { return_error } from '@mcp-abap-adt/lib/utils';
import {
  adobeFormPartRoute,
  compactReadRouterMap,
  compactSourceEntries,
  implementationMetadataRoute,
  includePartRoute,
  mainProgramsRoute,
  tableTypeRoute,
  transportRoute,
  typeGroupPartRoute,
} from './compactReadRoutes';

/** The source routes: the metadata part reads through the same entries. */
const route = compactSourceEntries;

/**
 * The metadata routes: the same target entries as the source reads, each
 * given `part` metadata by the read (`handleHandlerGet` passes it on).
 */
export const compactMetadataRoutes: Partial<
  Record<CompactObjectType, CompactRoute>
> = {
  PACKAGE: route.PACKAGE,
  DOMAIN: route.DOMAIN,
  DATA_ELEMENT: route.DATA_ELEMENT,
  TABLE: route.TABLE,
  STRUCTURE: route.STRUCTURE,
  TABLE_TYPE: tableTypeRoute,
  DDL: route.DDL,
  SERVICE_DEFINITION: route.SERVICE_DEFINITION,
  SERVICE_BINDING: route.SERVICE_BINDING,
  CLASS: route.CLASS,
  PROGRAM: route.PROGRAM,
  INCLUDE: includePartRoute('metadata'),
  TYPE_GROUP: typeGroupPartRoute('metadata'),
  ADOBE_FORM: adobeFormPartRoute('metadata'),
  INTERFACE: route.INTERFACE,
  FUNCTION_GROUP: route.FUNCTION_GROUP,
  ENHANCEMENT_IMPLEMENTATION: implementationMetadataRoute,
  ENHANCEMENT_SPOT: route.ENHANCEMENT_SPOT,
  FUNCTION_MODULE: route.FUNCTION_MODULE,
  BEHAVIOR_DEFINITION: route.BEHAVIOR_DEFINITION,
  BEHAVIOR_IMPLEMENTATION: route.BEHAVIOR_IMPLEMENTATION,
  METADATA_EXTENSION: route.METADATA_EXTENSION,
  MESSAGE_CLASS: route.MESSAGE_CLASS,
  MESSAGE_CLASS_MESSAGE: route.MESSAGE_CLASS_MESSAGE,
  // A transport request's or task's document: GetTransport's read (the
  // source part is the entries' read, ReadTransportObjects').
  TRANSPORT: transportRoute,
} satisfies Record<(typeof COMPACT_METADATA_MEMBERS)[number], CompactRoute>;

export const compactUrlRoutes: Partial<
  Record<CompactObjectType, CompactRoute>
> = {
  SERVICE_BINDING: defineTool(
    READ_DEFINITIONS.GetServiceBindingPreviewUrl,
    handleGetServiceBindingPreviewUrl,
  ),
} satisfies Record<(typeof COMPACT_URL_MEMBERS)[number], CompactRoute>;

export const compactActionLogRoutes: Partial<
  Record<CompactObjectType, CompactRoute>
> = {
  TRANSPORT: defineTool(
    READ_DEFINITIONS.ReadTransportActionLog,
    handleReadTransportActionLog,
  ),
} satisfies Record<(typeof COMPACT_ACTION_LOG_MEMBERS)[number], CompactRoute>;

/** GetPackageContents' entry: the contents part reads through it. */
const packageContents = defineTool(
  READ_DEFINITIONS.GetPackageContents,
  handleGetPackageContents,
);

export const compactContentsRoutes: Partial<
  Record<CompactObjectType, CompactRoute>
> = {
  // GetPackageContents' answer at the level asked (compact parity): every
  // member, nothing cut.
  PACKAGE: packageContents,
} satisfies Record<(typeof COMPACT_CONTENTS_MEMBERS)[number], CompactRoute>;

/** GetDdicFields' entry: the fields part reads through it. */
const ddicFields = defineTool(
  READ_DEFINITIONS.GetDdicFields,
  handleGetDdicFields,
);

/** The argument that names the object, per type the fields part reads. */
const FIELDS_NAME_ARGUMENT = {
  TABLE: 'table_name',
  STRUCTURE: 'structure_name',
} as const satisfies Partial<Record<CompactObjectType, string>>;

/** The arguments the fields read hands GetDdicFields: the type's own name argument as `object_name`. */
export function fieldsArgsOf(
  member: keyof typeof FIELDS_NAME_ARGUMENT,
  args: ToolArgs,
): ToolArgs {
  return { object_name: args[FIELDS_NAME_ARGUMENT[member]] };
}

/** `part: 'fields'` of `member`: GetDdicFields, on the type's own name argument. */
function fieldsRoute(member: keyof typeof FIELDS_NAME_ARGUMENT): CompactRoute {
  return {
    toolDefinition: ddicFields.toolDefinition,
    call: (context, args) =>
      ddicFields.call(context, fieldsArgsOf(member, args)),
  };
}

export const compactFieldsRoutes: Partial<
  Record<CompactObjectType, CompactRoute>
> = {
  // The resolved field list, includes and appends expanded: one element
  // info read (GetDdicFields).
  TABLE: fieldsRoute('TABLE'),
  STRUCTURE: fieldsRoute('STRUCTURE'),
} satisfies Record<(typeof COMPACT_FIELDS_MEMBERS)[number], CompactRoute>;

/** `part: 'layout'`: an Adobe form's XDP, GetAdobeForm's read of it. */
export const compactLayoutRoutes: Partial<
  Record<CompactObjectType, CompactRoute>
> = {
  ADOBE_FORM: adobeFormPartRoute('layout'),
} satisfies Record<(typeof COMPACT_FORM_FILE_MEMBERS)[number], CompactRoute>;

/** `part: 'schema'`: the XSD of an Adobe form's data provider, GetAdobeForm's read of it. */
export const compactSchemaRoutes: Partial<
  Record<CompactObjectType, CompactRoute>
> = {
  ADOBE_FORM: adobeFormPartRoute('schema'),
} satisfies Record<(typeof COMPACT_FORM_FILE_MEMBERS)[number], CompactRoute>;

/** A system type of `COMPACT_MAIN_PROGRAMS`. */
type MainProgramsVariant = keyof typeof COMPACT_MAIN_PROGRAMS;

/**
 * `part: 'main_programs'` — an include's main programs (`GetMainPrograms`), on
 * the system types whose `COMPACT_MAIN_PROGRAMS` lists the member: the same
 * table the schema offers the part from.
 */
export function compactMainProgramsRoutes(
  variant: MainProgramsVariant,
): Partial<Record<CompactObjectType, CompactRoute>> {
  const routes: Partial<Record<CompactObjectType, CompactRoute>> = {};
  for (const member of COMPACT_MAIN_PROGRAMS[variant]) {
    routes[member] = mainProgramsRoute;
  }
  return routes;
}

/** The argument that names the object, per type the draft part reads. */
const DRAFT_NAME_ARGUMENT: ReadonlyMap<string, string> = new Map(
  Object.entries({
    PROGRAM: 'program_name',
    INCLUDE: 'include_name',
    INTERFACE: 'interface_name',
    CLASS: 'class_name',
    BEHAVIOR_IMPLEMENTATION: 'behavior_implementation_name',
    FUNCTION_MODULE: 'function_module_name',
    FUNCTION_GROUP: 'function_group_name',
    DDL: 'ddl_name',
    BEHAVIOR_DEFINITION: 'behavior_definition_name',
    METADATA_EXTENSION: 'metadata_extension_name',
    SERVICE_DEFINITION: 'service_definition_name',
    TABLE: 'table_name',
    STRUCTURE: 'structure_name',
    DOMAIN: 'domain_name',
    DATA_ELEMENT: 'data_element_name',
    TABLE_TYPE: 'table_type_name',
  } satisfies Partial<Record<CompactObjectType, string>>),
);

const objectDraft = defineTool(
  READ_DEFINITIONS.GetObjectDraft,
  handleGetObjectDraft,
);

/** `part: 'draft'`: the object's draft, read as the full set's draft tool reads it. */
/** The arguments the draft read hands GetObjectDraft: the type's own name argument as `object_name`. */
export function draftArgsOf(args: ToolArgs): ToolArgs {
  const type = args.object_type;
  const argument =
    typeof type === 'string' ? DRAFT_NAME_ARGUMENT.get(type) : undefined;
  const name = argument === undefined ? undefined : args[argument];
  return {
    object_type: type,
    object_name: name,
    ...(type === 'FUNCTION_MODULE'
      ? { function_group_name: args.function_group_name }
      : {}),
  };
}

const readDraft: CompactRoute = {
  toolDefinition: objectDraft.toolDefinition,
  call: (context, args) => objectDraft.call(context, draftArgsOf(args)),
};

/** `part: 'draft'`, on the members the draft part reads on `variant`. */
export function compactDraftRoutes(
  variant: MainProgramsVariant,
): Partial<Record<CompactObjectType, CompactRoute>> {
  const routes: Partial<Record<CompactObjectType, CompactRoute>> = {};
  for (const member of HANDLER_GET_DRAFT_TYPES[variant]) {
    routes[member] = readDraft;
  }
  return routes;
}

export type CompactReadPart =
  | 'source'
  | 'metadata'
  | 'urls'
  | 'contents'
  | 'fields'
  | 'layout'
  | 'schema'
  | 'main_programs'
  | 'draft'
  | 'action_log'
  | 'enhancements'
  | 'size';

/**
 * The types whose source read answers `part: 'size'` (spec §5.2): the
 * compact twins of the 18 sized reads (a function include has no compact
 * type).
 */
const SIZED_TYPES: ReadonlySet<CompactObjectType> = new Set(
  COMPACT_SIZE_MEMBERS,
);

/** Whether `part: 'size'` reads something for this type. */
export function hasSizePart(objectType: CompactObjectType): boolean {
  return SIZED_TYPES.has(objectType);
}

/** Whether `part: 'source'` reads something for this type. */
export function hasSourcePart(objectType: CompactObjectType): boolean {
  return (
    compactReadRouterMap[objectType]?.get !== undefined &&
    !isSourceless(objectType)
  );
}

/** The parts a type can answer, for a refusal that tells the caller what to ask. */
export function partsFor(
  objectType: CompactObjectType,
  hasSource: boolean,
  variant: MainProgramsVariant,
): CompactReadPart[] {
  const parts: CompactReadPart[] = [];
  if (hasSource) parts.push('source');
  if (hasSizePart(objectType)) parts.push('size');
  if (compactMetadataRoutes[objectType]) parts.push('metadata');
  if (compactUrlRoutes[objectType]) parts.push('urls');
  if (compactActionLogRoutes[objectType]) parts.push('action_log');
  if (compactContentsRoutes[objectType]) parts.push('contents');
  if (compactFieldsRoutes[objectType]) parts.push('fields');
  if (compactLayoutRoutes[objectType]) parts.push('layout');
  if (compactSchemaRoutes[objectType]) parts.push('schema');
  if (compactMainProgramsRoutes(variant)[objectType]) {
    parts.push('main_programs');
  }
  if (compactDraftRoutes(variant)[objectType]) parts.push('draft');
  if (isEnhancementHost(objectType)) parts.push('enhancements');
  return parts;
}

/** Route a non-source part, or refuse naming what this type does offer. */
export async function routeCompactPart(
  context: HandlerContext,
  part: Exclude<CompactReadPart, 'source' | 'size' | 'enhancements'>,
  args: { readonly object_type: CompactObjectType } & ToolArgs,
  hasSource: boolean,
): Promise<ToolResultLike> {
  const variant = variantOf(context.connection);
  const routes =
    part === 'metadata'
      ? compactMetadataRoutes
      : part === 'contents'
        ? compactContentsRoutes
        : part === 'fields'
          ? compactFieldsRoutes
          : part === 'layout'
            ? compactLayoutRoutes
            : part === 'schema'
              ? compactSchemaRoutes
              : part === 'action_log'
                ? compactActionLogRoutes
                : part === 'main_programs'
                  ? compactMainProgramsRoutes(variant)
                  : part === 'draft'
                    ? compactDraftRoutes(variant)
                    : compactUrlRoutes;
  const routed = routes[args.object_type];
  if (routed === undefined) {
    // Answered as a refusal rather than thrown, the way the router answers an
    // unsupported operation: both paths through this surface should have the same
    // shape, and a caller reads the message either way.
    const offered = partsFor(args.object_type, hasSource, variant);
    return return_error(
      new Error(
        `part=${part} is not available for object_type=${args.object_type}. ` +
          `It offers: ${offered.length === 0 ? 'nothing' : offered.join(', ')}.`,
      ),
    );
  }
  return dispatchCompact(
    context,
    { [args.object_type]: { get: routed.call } },
    'get',
    args,
  );
}
