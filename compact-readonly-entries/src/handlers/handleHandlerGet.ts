import type {
  CompactObjectType,
  CompactRoute,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  acceptedOf,
  byVariant,
  CLASS_INCLUDE_MEMBERS,
  COMPACT_MAIN_PROGRAMS,
  COMPACT_OBJECT_TYPES,
  COMPACT_READ,
  compactGetParts,
  compactGetSchemaWithNamesFor,
  defaultReadPart,
  ENHANCEMENT_HOST_OPTIONS,
  HANDLER_GET_DRAFT_TYPES,
  isEnhancementHost,
  isMessageClassType,
  messageMemberArguments,
  routedListing,
  subResourceRefusal,
  supported,
  TABLE_CODES,
  toolDescription,
  withoutMessageArguments,
} from '@mcp-abap-adt/lib/compact-shared';
import type { ToolArgs, ToolResultLike } from '@mcp-abap-adt/lib/handlers';
import {
  answerFailure,
  compactAnswer,
  compactGetOutputSchema,
  defineTool,
  getOperation,
  type HandlerContext,
  moduleGroupOf,
  outputSchemaField,
  ruledOnAllGiven,
  schemaOn as schemaOnVariant,
  structuredGetRoute,
  type ToolDefinition,
  type ToolListing,
  variantOf,
  withInCallSchema,
} from '@mcp-abap-adt/lib/handlers';
import {
  handleGetActivationResults,
  handleGetActivationStatus,
  handleGetEnhancementBindings,
  handleGetEnhancements,
  handleGetNodeStructureOnce,
  handleGetObjectStructure,
  handleGetVirtualFolders,
  READ_DEFINITIONS,
} from '@mcp-abap-adt/lib/handlers/read';
import { return_error } from '@mcp-abap-adt/lib/utils';
import type * as z from 'zod';
import {
  ACTION_LOG_REFUSALS,
  CONTENTS_REFUSALS,
  draftRefusals,
  FIELDS_REFUSALS,
  LAYOUT_REFUSALS,
  METADATA_REFUSALS,
  mainProgramsRefusals,
  type RouteRefusal,
  SCHEMA_REFUSALS,
  SOURCE_REFUSALS,
  URL_REFUSALS,
} from './compactGetRefusals';
import {
  compactActionLogRoutes,
  compactContentsRoutes,
  compactDraftRoutes,
  compactFieldsRoutes,
  compactLayoutRoutes,
  compactMainProgramsRoutes,
  compactMetadataRoutes,
  compactSchemaRoutes,
  compactUrlRoutes,
  hasSizePart,
  hasSourcePart,
  partsFor,
  routeCompactPart,
} from './compactPartRoutes';
import {
  compactSourceEntries,
  includePartRoute,
  routeCompactRead,
} from './compactReadRoutes';

/** HandlerGet's fields on `variant`, before its rules. */
function fieldsOn(variant: AbapSystemKind) {
  return compactGetSchemaWithNamesFor(
    COMPACT_READ[variant],
    COMPACT_MAIN_PROGRAMS[variant],
    undefined,
    COMPACT_READ[variant],
    HANDLER_GET_DRAFT_TYPES[variant],
  );
}

/** The call's arguments, as HandlerGet's schema parses them. */
type HandlerGetGiven = z.output<ReturnType<typeof fieldsOn>>;

/** HandlerGet's schema on `variant`, its in-the-call twin beside it. */
function schemaOn(variant: AbapSystemKind) {
  const fields = fieldsOn(variant);
  const rules = handlerGetRules(variant);
  // Undeclared arguments reach the rules, which refuse them beside a message
  // class or a message; for any other type they are left unread, as before.
  return withInCallSchema(
    ruledOnAllGiven(fields, rules),
    ruledOnAllGiven(fields.omit({ background: true }), rules),
  );
}

/** The address parts' targets: each tool's entry, so its schema parses the call. */
export const ADDRESS_ROUTES = {
  virtual_folders: defineTool(
    READ_DEFINITIONS.GetVirtualFoldersLow,
    handleGetVirtualFolders,
  ),
  node_structure: defineTool(
    READ_DEFINITIONS.GetNodeStructureLow,
    handleGetNodeStructureOnce,
  ),
  object_structure: defineTool(
    READ_DEFINITIONS.GetObjectStructure,
    handleGetObjectStructure,
  ),
} as const satisfies Readonly<Record<string, CompactRoute>>;

export const TOOL_DEFINITION = {
  name: 'HandlerGet',
  available_in: ['onprem', 'cloud'] as const,
  ...byVariant((variant) => ({
    description: toolDescription(compactGetParts(variant)),
    inputSchema: schemaOn(variant),
    ...outputSchemaField(
      compactGetOutputSchema(
        COMPACT_READ[variant],
        COMPACT_MAIN_PROGRAMS[variant],
        HANDLER_GET_DRAFT_TYPES[variant],
        TABLE_CODES[variant],
        true,
      ),
    ),
    members: COMPACT_READ[variant],
  })),
  // No variant stated: the fields alone, the members' rules unread (the
  // call refuses `system_type_required`).
  inputSchema: fieldsOn('onprem'),
  listing: handlerGetListing(),
} as const;

/** A route table: each object type's route, with the tool it calls. */
type RouteTable = Partial<Record<CompactObjectType, CompactRoute>>;

/** The listing of each route of `table` whose tool writes one, by its object type. */
function byObjectType(table: RouteTable): ToolListing {
  return routedListing(
    'object_type',
    Object.fromEntries(
      Object.entries(table).map(([member, route]) => [
        member,
        route?.toolDefinition.listing,
      ]),
    ),
  );
}

/** The routes of `variant`'s table and of the other's, joined: a part's listing is the same on every variant. */
function onEveryVariant(
  table: (variant: AbapSystemKind) => RouteTable,
): RouteTable {
  return { ...table('onprem'), ...table('cloud') };
}

/**
 * HandlerGet's listing, walked from the tables it dispatches with: for each
 * part and object type, the listing of the tool its route calls, where
 * that tool's terse answer is one. A source read is routed only for a type
 * with a source (`hasSourcePart`); `size` answers a size, never a listing.
 */
function handlerGetListing(): ToolListing {
  const source: RouteTable = compactSourceEntries;
  const sourced: RouteTable = Object.fromEntries(
    COMPACT_OBJECT_TYPES.filter((member) => hasSourcePart(member)).map(
      (member) => [member, source[member]],
    ),
  );
  // A call that names no part reads the source.
  return routedListing(
    'part',
    {
      source: byObjectType(sourced),
      metadata: byObjectType(compactMetadataRoutes),
      urls: byObjectType(compactUrlRoutes),
      contents: byObjectType(compactContentsRoutes),
      fields: byObjectType(compactFieldsRoutes),
      layout: byObjectType(compactLayoutRoutes),
      schema: byObjectType(compactSchemaRoutes),
      action_log: byObjectType(compactActionLogRoutes),
      main_programs: byObjectType(onEveryVariant(compactMainProgramsRoutes)),
      draft: byObjectType(onEveryVariant(compactDraftRoutes)),
      ...Object.fromEntries(
        Object.entries(ADDRESS_ROUTES).map(([part, route]) => [
          part,
          route.toolDefinition.listing,
        ]),
      ),
    },
    'source',
  );
}

/** The arguments past the boundary of object_type: the member it names. */
type HandlerGetArgs = Omit<HandlerGetGiven, 'object_type'> & {
  object_type?: CompactObjectType | undefined;
};

const ENHANCEMENT_NAME_FIELDS = {
  PROGRAM: 'program_name',
  INCLUDE: 'include_name',
  CLASS: 'class_name',
  FUNCTION_GROUP: 'function_group_name',
} as const;

function isFunctionGroupAlias(type: string, name: string): boolean {
  return (
    type === 'PROGRAM' &&
    name.length > 4 &&
    name.toUpperCase().startsWith('SAPL')
  );
}

const FUNCTION_GROUP_ALIAS_REFUSAL =
  'Use object_type FUNCTION_GROUP and the function group name to read these enhancements';

/** A typed object name outside the argument for this enhancement host. */
function otherEnhancementName(
  args: HandlerGetArgs,
  allowed?: string,
): string | undefined {
  return Object.entries(args).find(
    ([field, value]) =>
      value !== undefined &&
      field !== 'object_name' &&
      field !== allowed &&
      (field.endsWith('_name') || field === 'enhancement_spot'),
  )?.[0];
}

function enhancementReadOf(args: HandlerGetArgs) {
  const type = args.object_type;
  if (args.version !== undefined && args.version !== 'active') {
    return {
      ok: false,
      refusal: 'enhancements are read at their active version',
      path: 'version',
    } as const;
  }
  if (args.objects !== undefined) {
    if (
      type !== undefined ||
      args.object_name !== undefined ||
      otherEnhancementName(args) !== undefined
    ) {
      return {
        ok: false,
        refusal: 'Give objects or name one enhancement host, not both',
        path: 'objects',
      } as const;
    }
    if (
      args.objects.some(({ object_type, object_name }) =>
        isFunctionGroupAlias(object_type, object_name),
      )
    ) {
      return {
        ok: false,
        refusal: FUNCTION_GROUP_ALIAS_REFUSAL,
        path: 'objects',
      } as const;
    }
    return { ok: true, input: { objects: args.objects } } as const;
  }
  if (!isEnhancementHost(type)) {
    return {
      ok: false,
      refusal:
        'enhancements requires PROGRAM, INCLUDE, CLASS, FUNCTION_GROUP or objects',
      path: 'object_type',
    } as const;
  }
  const nameField = ENHANCEMENT_NAME_FIELDS[type];
  const otherName = otherEnhancementName(args, nameField);
  if (otherName !== undefined) {
    return {
      ok: false,
      refusal: `${otherName} does not name a ${type} enhancement host`,
      path: otherName,
    } as const;
  }
  const typedName = args[nameField]?.trim().toUpperCase();
  const genericName = args.object_name?.trim().toUpperCase();
  const name = typedName || genericName;
  if (!name || (typedName && genericName && typedName !== genericName)) {
    return {
      ok: false,
      refusal: `Give the enhancement host as ${nameField} or object_name; both must name the same object`,
      path: nameField,
    } as const;
  }
  // Compact grants are checked against the supplied type before dispatch.
  // Core's SAPL alias would read a different type from the one checked.
  if (isFunctionGroupAlias(type, name)) {
    return {
      ok: false,
      refusal: FUNCTION_GROUP_ALIAS_REFUSAL,
      path: nameField,
    } as const;
  }
  return {
    ok: true,
    input: { object_type: type, object_name: name },
  } as const;
}

function enhancementArgumentRefusal(
  args: HandlerGetArgs,
  part: NonNullable<HandlerGetArgs['part']>,
): { path: string; message: string } | undefined {
  const hasInclude =
    args.object_type === 'INCLUDE' ||
    args.objects?.some((host) => host.object_type === 'INCLUDE');
  const misplaced = [...ENHANCEMENT_HOST_OPTIONS, 'program' as const].find(
    (option) =>
      // A `false` asks for nothing: a model that fills in defaults is not refused.
      args[option] !== undefined &&
      args[option] !== false &&
      (part !== 'enhancements' ||
        (option === 'program' && !hasInclude) ||
        (option === 'max_includes' && args.include_nested !== true)),
  );
  if (misplaced !== undefined) {
    const applies =
      misplaced === 'program'
        ? ' with an INCLUDE host'
        : misplaced === 'max_includes'
          ? ' and include_nested true'
          : '';
    return {
      path: misplaced,
      message: `${misplaced} requires part enhancements${applies}`,
    };
  }

  const type = args.object_type;
  if (
    !(
      type === 'ENHANCEMENT_IMPLEMENTATION' &&
      (part === 'source' || part === 'metadata')
    ) &&
    !(type === 'ENHANCEMENT_SPOT' && part === 'metadata')
  )
    return undefined;

  const nameField =
    type === 'ENHANCEMENT_SPOT' ? 'enhancement_spot' : 'enhancement_name';
  const typedName = args[nameField]?.trim().toUpperCase();
  const genericName = args.object_name?.trim().toUpperCase();
  if (
    typedName !== undefined &&
    genericName !== undefined &&
    typedName !== genericName
  ) {
    return {
      path: nameField,
      message: `Give the name as ${nameField} or object_name; both must name the same object`,
    };
  }
  if (args.version !== undefined && args.version !== 'active') {
    return {
      path: 'version',
      message: 'Named enhancement reads take only the active version',
    };
  }
  if (args.detail !== undefined && args.detail !== 'terse') {
    return {
      path: 'detail',
      message: 'Named enhancement reads accept only terse detail',
    };
  }
  if (
    type === 'ENHANCEMENT_IMPLEMENTATION' &&
    args.enhancement_spot !== undefined
  ) {
    return {
      path: 'enhancement_spot',
      message:
        'Use enhancement_name or object_name to name an enhancement implementation',
    };
  }
  return undefined;
}

/**
 * The call with `include` read as the member that reads that include of the
 * class (`CLASS_INCLUDE_MEMBERS`); as it is when it names none, or the
 * refusal of an `include` the read has no use for.
 */
function classIncludeRead(
  args: HandlerGetArgs,
  part: NonNullable<HandlerGetArgs['part']>,
): { ok: true; args: HandlerGetArgs } | { ok: false; refusal: string } {
  const { include, ...read } = args;
  if (include === undefined) return { ok: true, args };
  if (args.object_type !== 'CLASS' || (part !== 'source' && part !== 'size')) {
    return {
      ok: false,
      refusal:
        'include names an include of a class: give it with object_type CLASS and part source or size',
    };
  }
  return {
    ok: true,
    args: { ...read, object_type: CLASS_INCLUDE_MEMBERS[include] },
  };
}

/** What every `HandlerGet` call may state beside what the message reads take. */
const MESSAGE_READ_COMMON = [
  'object_type',
  'object_name',
  'part',
  'background',
  // The host's, routed before the call.
  'state_handle',
];

/**
 * The first argument a read of a message class or of a message does not
 * take, or that only those reads take, given for another one.
 */
function messageArgumentRefusal(
  args: HandlerGetArgs,
  part: NonNullable<HandlerGetArgs['part']>,
): { path: string; message: string } | undefined {
  const type = args.object_type;
  const given =
    type !== undefined && isMessageClassType(type) && part === 'metadata'
      ? messageMemberArguments(type, args, [
          ...MESSAGE_READ_COMMON,
          ...Object.keys(
            (type === 'MESSAGE_CLASS'
              ? READ_DEFINITIONS.GetMessageClass
              : READ_DEFINITIONS.GetMessageClassMessage
            ).inputSchema.shape,
          ),
        ])
      : isMessageClassType(type)
        ? undefined
        : withoutMessageArguments(type, args);
  return given === undefined || given.ok
    ? undefined
    : { path: given.name, message: given.refusal };
}

async function readEnhancements(context: HandlerContext, args: HandlerGetArgs) {
  const target = enhancementReadOf(args);
  if (!target.ok) return return_error(new Error(target.refusal));
  const { input } = target;
  const detail = args.detail ?? (args.detailed === true ? 'full' : 'terse');
  const result =
    'object_type' in input &&
    input.object_type !== undefined &&
    args.include_nested !== true &&
    detail === 'terse'
      ? await handleGetEnhancementBindings(context, {
          ...input,
          program: args.program,
        })
      : await handleGetEnhancements(
          context,
          {
            ...input,
            program: args.program,
            include_nested: args.include_nested,
            max_includes: args.max_includes,
            detailed: args.detailed,
            detail,
          },
          true,
        );
  if (result.isError || detail !== 'terse') return result;
  const text = result.content.map((part) => part.text).join('\n');
  return {
    ...result,
    structuredContent: { answer: { kind: 'answer', detail, data: { text } } },
  };
}

/** The source-parts reads' entries: each tool's, so its schema parses the call. */
/** An address part's read: its target and the arguments it hands it, or the refusal. */
type AddressRead =
  | {
      readonly target:
        | 'virtual_folders'
        | 'node_structure'
        | 'object_structure';
      readonly args: ToolArgs;
    }
  | { readonly refusal: string };

/** What an address part reads, from the call's arguments: plain code, nothing sent. */
function addressReadOf(part: string, args: ToolArgs): AddressRead {
  if (part === 'virtual_folders') {
    return {
      target: 'virtual_folders',
      args: {
        object_search_pattern: args.object_search_pattern,
        preselection: args.preselection,
        facet_order: args.facet_order,
        with_versions: args.with_versions,
        ignore_short_descriptions: args.ignore_short_descriptions,
      },
    };
  }
  if (!args.object_adt_type || !args.object_name) {
    return { refusal: `part=${part} requires object_adt_type and object_name` };
  }
  if (part === 'node_structure') {
    return {
      target: 'node_structure',
      args: {
        parent_type: args.object_adt_type,
        parent_name: args.object_name,
        node_id: args.node_id,
        with_short_descriptions: args.with_short_descriptions,
        // The part answers as GetNodeStructureLow answers, at the level asked.
        detail: args.detail,
      },
    };
  }
  // GetObjectStructure's own arguments: `objecttype`, `objectname`.
  return {
    target: 'object_structure',
    // `detail` too: the part answers as GetObjectStructure answers, at the
    // level asked.
    args: {
      objecttype: args.object_adt_type,
      objectname: args.object_name,
      detail: args.detail,
    },
  };
}

function routeAddressPart(
  context: HandlerContext,
  part: string,
  args: ToolArgs,
): Promise<ToolResultLike> | ToolResultLike {
  const read = addressReadOf(part, args);
  if ('refusal' in read) return return_error(new Error(read.refusal));
  return ADDRESS_ROUTES[read.target].call(context, read.args);
}

/** An argument of `HandlerGet` that names an object. */
type NameArgument = Extract<keyof HandlerGetArgs, `${string}_name`>;

/**
 * The argument that names the object, per type `HandlerGet` reads by its
 * name. `object_name` names it as well — the name the write, lock and
 * delete tools take —, so a read takes the name either way.
 */
const NAME_ARGUMENT: Readonly<
  Partial<Record<CompactObjectType, NameArgument>>
> = {
  PACKAGE: 'package_name',
  DOMAIN: 'domain_name',
  DATA_ELEMENT: 'data_element_name',
  TABLE: 'table_name',
  STRUCTURE: 'structure_name',
  TABLE_TYPE: 'table_type_name',
  DDL: 'ddl_name',
  SERVICE_DEFINITION: 'service_definition_name',
  SERVICE_BINDING: 'service_binding_name',
  CLASS: 'class_name',
  LOCAL_TEST_CLASS: 'class_name',
  LOCAL_TYPES: 'class_name',
  LOCAL_DEFINITIONS: 'class_name',
  LOCAL_MACROS: 'class_name',
  PROGRAM: 'program_name',
  INCLUDE: 'include_name',
  TYPE_GROUP: 'type_group_name',
  ADOBE_FORM: 'adobe_form_name',
  INTERFACE: 'interface_name',
  FUNCTION_GROUP: 'function_group_name',
  FUNCTION_MODULE: 'function_module_name',
  BEHAVIOR_DEFINITION: 'behavior_definition_name',
  BEHAVIOR_IMPLEMENTATION: 'behavior_implementation_name',
  METADATA_EXTENSION: 'metadata_extension_name',
  TABLE_SETTINGS: 'table_name',
  PROGRAM_TEXT_ELEMENTS: 'program_name',
  FUNCTION_GROUP_TEXT_ELEMENTS: 'function_group_name',
  CLASS_TEXT_ELEMENTS: 'class_name',
  MESSAGE_CLASS: 'message_class_name',
  MESSAGE_CLASS_MESSAGE: 'message_class_name',
};

/**
 * The arguments with `object_name` given as the type's own name argument
 * (`NAME_ARGUMENT`) where that is not given; the same name in both is
 * taken, two different ones refused. A type named otherwise (a transport's
 * number, a run id) is left as it is. Nothing is sent.
 */
function namedByObjectName<A extends HandlerGetArgs>(
  args: A,
): { ok: true; args: A } | { ok: false; refusal: string } {
  const type = args.object_type;
  const name = args.object_name;
  if (type === undefined || name === undefined) return { ok: true, args };
  const own = NAME_ARGUMENT[type];
  if (own === undefined) return { ok: true, args };
  const given = args[own];
  if (given === undefined || given === '') {
    return { ok: true, args: { ...args, [own]: name } };
  }
  if (given !== name) {
    return {
      ok: false,
      refusal: `object_name names ${name}, ${own} names ${String(given)}: give the name once`,
    };
  }
  return { ok: true, args };
}

/**
 * The shape of a function module's name: `function_module_name` as
 * `GROUP|MODULE`, or the module's name with `function_group_name`, or the
 * module's name alone. Both may be given when they name the same group.
 * Answers the module and the group it states (`undefined` when none), or
 * the refusal; nothing is sent.
 */
function functionModuleShape(
  args: HandlerGetArgs,
):
  | { ok: true; module: string; group: string | undefined }
  | { ok: false; refusal: string } {
  const given =
    typeof args.function_module_name === 'string'
      ? args.function_module_name.trim()
      : '';
  const separate =
    typeof args.function_group_name === 'string'
      ? args.function_group_name.trim().toUpperCase()
      : '';
  const segments = given.split('|');
  const named = segments.length > 1;
  const [first = '', second = ''] = named ? segments : ['', given];
  const group = named ? first.trim().toUpperCase() : separate;
  const module = second.trim();
  if (segments.length > 2 || (named && !group) || !module) {
    return {
      ok: false,
      refusal:
        'FUNCTION_MODULE is named GROUP|MODULE, with function_group_name, or alone: the module is required, and a group given is not blank',
    };
  }
  if (named && separate && separate !== group) {
    return {
      ok: false,
      refusal: `function_module_name names group ${group}, function_group_name names ${separate}: give the group once`,
    };
  }
  return { ok: true, module, group: group === '' ? undefined : group };
}

/**
 * A function module is read at its group (`functionModuleShape`): the group
 * the caller states, else the one SAP's repository search names (one
 * search). Answers the arguments with the module and its group apart, or
 * the refusal — tagged, so nothing of the caller's arguments reads as an
 * answer.
 */
async function functionModuleArgs<A extends HandlerGetArgs>(
  context: HandlerContext,
  args: A,
): Promise<
  { ok: true; args: A } | { ok: false; refusal: string | ToolResultLike }
> {
  const shape = functionModuleShape(args);
  if (!shape.ok) return shape;
  const found = await moduleGroupOf(context, shape.module, shape.group);
  if (!found.ok) return { ok: false, refusal: answerFailure(found.getError()) };
  return {
    ok: true,
    args: {
      ...args,
      function_module_name: shape.module,
      function_group_name: found.getResult().value,
    },
  };
}

export async function handleHandlerGet(
  context: HandlerContext,
  given: HandlerGetGiven,
) {
  // The boundary of object_type: one of the declared variant's members
  // (`COMPACT_READ`); past it, the type is typed by it.
  let args: HandlerGetArgs;
  if (given.object_type) {
    const variant = variantOf(context.connection);
    const member = acceptedOf(given.object_type, COMPACT_READ[variant]);
    if (member === undefined) {
      return return_error(
        new Error(
          `Unsupported read for object_type: ${given.object_type}. ${supported(COMPACT_READ[variant])}`,
        ),
      );
    }
    const legacy = subResourceRefusal(context, member);
    if (legacy !== undefined) return return_error(new Error(legacy));
    args = { ...given, object_type: member };
  } else {
    args = { ...given, object_type: undefined };
  }
  const part = args.part ?? defaultReadPart(args.object_type);
  const refusal =
    enhancementArgumentRefusal(args, part) ??
    messageArgumentRefusal(args, part);
  if (refusal !== undefined) return return_error(new Error(refusal.message));
  const included = classIncludeRead(args, part);
  if (!included.ok) return return_error(new Error(included.refusal));
  args = included.args;
  const result = await dispatchHandlerGet(context, args, part);
  return compactAnswer(
    result,
    getOperation(args.object_type, part),
    part === 'enhancements'
      ? result.structuredContent?.answer !== undefined
      : structuredGetRoute(args.object_type, part),
  );
}

async function dispatchHandlerGet(
  context: HandlerContext,
  args: HandlerGetArgs,
  part: NonNullable<HandlerGetArgs['part']>,
) {
  switch (part) {
    case 'object_structure':
    case 'node_structure':
    case 'virtual_folders':
      return routeAddressPart(context, part, args);
    case 'enhancements':
      return readEnhancements(context, args);
    case 'activation_status':
      return handleGetActivationStatus(context, {
        run_id: args.run_id,
        with_long_polling: args.with_long_polling,
      });
    case 'activation_results':
      return handleGetActivationResults(context, { run_id: args.run_id });
  }
  // Every other part reads an object: without object_type the router
  // refuses it, in its own words and through its log, whatever the part.
  if (!args.object_type) {
    return routeCompactRead(context, args);
  }
  const hasSource = hasSourcePart(args.object_type);

  const aliased = namedByObjectName({
    ...args,
    object_type: args.object_type,
  });
  if (!aliased.ok) return return_error(new Error(aliased.refusal));
  let read = aliased.args;
  if (
    args.object_type === 'FUNCTION_MODULE' &&
    (part === 'source' ||
      part === 'metadata' ||
      part === 'draft' ||
      part === 'size')
  ) {
    const named = await functionModuleArgs(context, read);
    if (!named.ok) {
      return typeof named.refusal === 'string'
        ? return_error(new Error(named.refusal))
        : named.refusal;
    }
    read = named.args;
  }

  if (part === 'source') {
    const variant = variantOf(context.connection);
    if (!hasSource && partsFor(args.object_type, false, variant).length > 0) {
      // A type with a metadata document and no source: what it has, named.
      return return_error(
        new Error(
          `part=source is not available for object_type=${args.object_type}. ` +
            `It offers: ${partsFor(args.object_type, false, variant).join(', ')}.`,
        ),
      );
    }
    // The source read, one request; a type with no read at all is the
    // router's refusal, naming the operation.
    return routeCompactRead(context, read);
  }

  if (part === 'size') {
    if (!hasSizePart(args.object_type)) {
      const offered = partsFor(
        args.object_type,
        hasSource,
        variantOf(context.connection),
      );
      return return_error(
        new Error(
          `part=size is not available for object_type=${args.object_type}. ` +
            `It offers: ${offered.length === 0 ? 'nothing' : offered.join(', ')}.`,
        ),
      );
    }
    // The type's source read with part "size": its own requests, the size
    // answered. The include's source route names its part itself.
    return args.object_type === 'INCLUDE'
      ? includePartRoute('size').call(context, read)
      : routeCompactRead(context, read);
  }

  return routeCompactPart(context, part, read, hasSource);
}

/** A variant the compact read tables are stated on. */
type AbapSystemKind = keyof typeof COMPACT_READ;

/** The address parts' targets' schemas, on the arguments each is handed. */
const ADDRESS_REFUSALS = {
  virtual_folders: READ_DEFINITIONS.GetVirtualFoldersLow,
  node_structure: READ_DEFINITIONS.GetNodeStructureLow,
  object_structure: READ_DEFINITIONS.GetObjectStructure,
} as const;

/** The routes' target rules of `part` on `variant`, by object type. */
function partRefusals(
  part: string,
  variant: AbapSystemKind,
): Partial<Record<CompactObjectType, RouteRefusal>> {
  if (part === 'metadata') return METADATA_REFUSALS;
  if (part === 'contents') return CONTENTS_REFUSALS;
  if (part === 'fields') return FIELDS_REFUSALS;
  if (part === 'layout') return LAYOUT_REFUSALS;
  if (part === 'schema') return SCHEMA_REFUSALS;
  if (part === 'action_log') return ACTION_LOG_REFUSALS;
  if (part === 'main_programs') return mainProgramsRefusals(variant);
  if (part === 'draft') return draftRefusals(variant);
  return URL_REFUSALS;
}

/**
 * HandlerGet's rules on `variant`, its schema's: the same steps as
 * `handleHandlerGet` — the member, the part, the function module's
 * address, the route — then the route's target's own schema, each refusal
 * in the words the call answered. The run modes (`activation_status`,
 * `activation_results`) are their targets' to check.
 */
function handlerGetRules(variant: AbapSystemKind) {
  return (given: HandlerGetGiven, ctx: z.RefinementCtx): void => {
    const refuse = (message: string, path: string) =>
      ctx.addIssue({ code: 'custom', message, path: [path] });
    let read: HandlerGetArgs;
    if (given.object_type) {
      const member = acceptedOf(given.object_type, COMPACT_READ[variant]);
      if (member === undefined) {
        refuse(
          `Unsupported read for object_type: ${given.object_type}. ${supported(COMPACT_READ[variant])}`,
          'object_type',
        );
        return;
      }
      read = { ...given, object_type: member };
    } else {
      read = { ...given, object_type: undefined };
    }
    const part = read.part ?? defaultReadPart(read.object_type);
    const argument =
      enhancementArgumentRefusal(read, part) ??
      messageArgumentRefusal(read, part);
    if (argument !== undefined) {
      refuse(argument.message, argument.path);
      return;
    }
    const included = classIncludeRead(read, part);
    if (!included.ok) {
      refuse(included.refusal, 'include');
      return;
    }
    read = included.args;
    if (part === 'enhancements') {
      const target = enhancementReadOf(read);
      if (!target.ok) refuse(target.refusal, target.path);
      return;
    }
    if (
      part === 'object_structure' ||
      part === 'node_structure' ||
      part === 'virtual_folders'
    ) {
      const address = addressReadOf(part, read);
      if ('refusal' in address) {
        refuse(address.refusal, 'part');
        return;
      }
      targetRule(ADDRESS_REFUSALS[address.target], address.args, variant, ctx);
      return;
    }
    if (part === 'activation_status' || part === 'activation_results') {
      return;
    }
    const objectType = read.object_type;
    if (!objectType) {
      refuse('object_type is required', 'object_type');
      return;
    }
    const aliased = namedByObjectName({ ...read, object_type: objectType });
    if (!aliased.ok) {
      refuse(aliased.refusal, 'object_name');
      return;
    }
    let routed = aliased.args;
    if (
      objectType === 'FUNCTION_MODULE' &&
      (part === 'source' ||
        part === 'metadata' ||
        part === 'draft' ||
        part === 'size')
    ) {
      // The shape alone: a module named without its group is read at the
      // group the search names, when the call runs.
      const shape = functionModuleShape(routed);
      if (!shape.ok) {
        refuse(shape.refusal, 'function_module_name');
        return;
      }
      routed = {
        ...routed,
        function_module_name: shape.module,
        ...(shape.group === undefined
          ? {}
          : { function_group_name: shape.group }),
      };
    }
    const hasSource = hasSourcePart(objectType);
    if (part === 'size') {
      const rule = SOURCE_REFUSALS[objectType];
      if (!hasSizePart(objectType) || rule === undefined) {
        const offered = partsFor(objectType, hasSource, variant);
        refuse(
          `part=size is not available for object_type=${objectType}. ` +
            `It offers: ${offered.length === 0 ? 'nothing' : offered.join(', ')}.`,
          'part',
        );
        return;
      }
      rule(routed, variant, ctx);
      return;
    }
    if (part === 'source') {
      const offered = partsFor(objectType, false, variant);
      if (!hasSource && offered.length > 0) {
        refuse(
          `part=source is not available for object_type=${objectType}. ` +
            `It offers: ${offered.join(', ')}.`,
          'part',
        );
        return;
      }
      const rule = SOURCE_REFUSALS[objectType];
      if (rule === undefined) {
        refuse(`Unsupported get for object_type: ${objectType}`, 'object_type');
        return;
      }
      rule(routed, variant, ctx);
      return;
    }
    const rule = partRefusals(part, variant)[objectType];
    if (rule === undefined) {
      const offered = partsFor(objectType, hasSource, variant);
      refuse(
        `part=${part} is not available for object_type=${objectType}. ` +
          `It offers: ${offered.length === 0 ? 'nothing' : offered.join(', ')}.`,
        'part',
      );
      return;
    }
    rule(routed, variant, ctx);
  };
}

/** `definition`'s schema on the arguments an address part hands it. */
function targetRule(
  definition: ToolDefinition,
  args: ToolArgs,
  variant: AbapSystemKind,
  ctx: z.RefinementCtx,
): void {
  const parsed = schemaOnVariant(definition, variant).safeParse(args);
  if (parsed.success) return;
  for (const issue of parsed.error.issues) {
    ctx.addIssue({
      code: 'custom',
      message: `${definition.name}: ${issue.message}`,
      path: issue.path,
    });
  }
}
