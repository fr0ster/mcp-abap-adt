/**
 * HandlerRead's object parts (T23b): the source, metadata and other parts of
 * an object, its enhancements, and an object's structure by its ADT code.
 * The rules a call of them keeps (`getIssues`) and the routes that answer it
 * (`readGet`): the target tools are called directly, each with the
 * arguments its route hands it, the contract's default applied
 * (`READ_GET_DEFAULTS`). Plain code, nothing sent before the call is checked.
 */
import type {
  CompactObjectType,
  CompactRoute,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  acceptedOf,
  CLASS_INCLUDE_MEMBERS,
  COMPACT_OBJECT_TYPES,
  COMPACT_READ,
  defaultReadPart,
  ENHANCEMENT_HOST_OPTIONS,
  isEnhancementHost,
  isMessageClassType,
  messageMemberArguments,
  routedListing,
  subResourceRefusal,
  supported,
  withoutMessageArguments,
} from '@mcp-abap-adt/lib/compact-shared';
import type { ToolArgs, ToolResultLike } from '@mcp-abap-adt/lib/handlers';
import {
  answerFailure,
  compactAnswer,
  defineTool,
  getOperation,
  type HandlerContext,
  moduleGroupOf,
  schemaOn as schemaOnVariant,
  structuredGetRoute,
  type ToolDefinition,
  type ToolListing,
  variantOf,
} from '@mcp-abap-adt/lib/handlers';
import {
  handleGetEnhancementBindings,
  handleGetEnhancements,
  handleGetObjectStructure,
  READ_DEFINITIONS,
} from '@mcp-abap-adt/lib/handlers/read';
import { return_error } from '@mcp-abap-adt/lib/utils';
import type { FieldIssue } from './compactElementReads';
import {
  ACTION_LOG_REFUSALS,
  draftRefusals,
  FIELDS_REFUSALS,
  type IssueSink,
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
import type { ReadGiven } from './handleHandlerRead';

/** The parts of HandlerRead this module reads: an object's, its enhancements, a structure by ADT code. */
export const GET_PARTS = [
  'source',
  'metadata',
  'urls',
  'fields',
  'layout',
  'schema',
  'size',
  'enhancements',
  'action_log',
  'main_programs',
  'draft',
  'object_structure',
] as const;

/** A part of {@link GET_PARTS}. */
export type GetPart = (typeof GET_PARTS)[number];

/** `part` as one of {@link GET_PARTS}, where it is one. */
export function getPartOf(part: string): GetPart | undefined {
  return GET_PARTS.find((each) => each === part);
}

/** An argument of a read that names an object, its type's own (`NAME_ARGUMENT`). */
type OwnName =
  | 'package_name'
  | 'domain_name'
  | 'data_element_name'
  | 'table_name'
  | 'structure_name'
  | 'table_type_name'
  | 'ddl_name'
  | 'service_definition_name'
  | 'service_binding_name'
  | 'class_name'
  | 'program_name'
  | 'include_name'
  | 'type_group_name'
  | 'adobe_form_name'
  | 'interface_name'
  | 'function_group_name'
  | 'function_module_name'
  | 'behavior_definition_name'
  | 'behavior_implementation_name'
  | 'metadata_extension_name'
  | 'message_class_name'
  | 'check_variant_name';

/** The names a read takes beside `object_name`: its type's own, the holder's, a text's, a log's. */
export type GetNames = {
  readonly [K in
    | 'object_name'
    | OwnName
    | 'program'
    | 'msgno'
    | 'variant_name'
    | 'transport_number'
    | 'text_name'
    | 'log_number'
    | 'enhancement_name'
    | 'enhancement_spot']?: string | undefined;
};

/** A type whose enhancements are read: one `objects` may name. */
type EnhancementHost = Extract<
  CompactObjectType,
  'PROGRAM' | 'INCLUDE' | 'CLASS' | 'FUNCTION_GROUP'
>;

/** An enhancement host named in `objects`. */
export interface EnhancementHostItem {
  readonly object_type: EnhancementHost;
  readonly object_name: string;
}

/**
 * A call of an object part, in the arguments its routes read: HandlerRead's
 * fields, the object named by its type's own argument, the contract's
 * default applied. `part` is absent when the call names none: the type's
 * default part is read (`defaultReadPart`).
 */
export type GetGiven = Omit<
  ReadGiven,
  'object_type' | 'part' | 'parent_name' | 'objects'
> &
  GetNames & {
    readonly object_type?: string | undefined;
    readonly part?: GetPart | undefined;
    readonly objects?: EnhancementHostItem[] | undefined;
  };

/** The address part's target: GetObjectStructure, its entry. */
const OBJECT_STRUCTURE = defineTool(
  READ_DEFINITIONS.GetObjectStructure,
  handleGetObjectStructure,
);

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
 * The object parts' listing, walked from the tables they dispatch with: for
 * each part and object type, the listing of the tool its route calls, where
 * that tool's terse answer is one. A source read is routed only for a type
 * with a source (`hasSourcePart`); `size` answers a size, never a listing.
 */
export function getListing(): ToolListing {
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
      fields: byObjectType(compactFieldsRoutes),
      layout: byObjectType(compactLayoutRoutes),
      schema: byObjectType(compactSchemaRoutes),
      action_log: byObjectType(compactActionLogRoutes),
      main_programs: byObjectType(onEveryVariant(compactMainProgramsRoutes)),
      draft: byObjectType(onEveryVariant(compactDraftRoutes)),
      object_structure: OBJECT_STRUCTURE.toolDefinition.listing,
    },
    'source',
  );
}

/** The arguments past the boundary of object_type: the member it names. */
type GetArgs = Omit<GetGiven, 'object_type'> & {
  readonly object_type?: CompactObjectType | undefined;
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
  args: GetArgs,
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

function enhancementReadOf(args: GetArgs) {
  const type = args.object_type;
  if (args.version !== undefined && args.version !== 'active') {
    return {
      ok: false,
      refusal: 'enhancements are read at their active version',
      path: 'version',
      led: false,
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
        led: false,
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
        led: false,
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
      led: false,
    } as const;
  }
  const nameField = ENHANCEMENT_NAME_FIELDS[type];
  const otherName = otherEnhancementName(args, nameField);
  if (otherName !== undefined) {
    return {
      ok: false,
      refusal: `${otherName} does not name a ${type} enhancement host`,
      path: otherName,
      led: true,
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
      led: false,
    } as const;
  }
  // Compact grants are checked against the supplied type before dispatch.
  // Core's SAPL alias would read a different type from the one checked.
  if (isFunctionGroupAlias(type, name)) {
    return {
      ok: false,
      refusal: FUNCTION_GROUP_ALIAS_REFUSAL,
      path: nameField,
      led: false,
    } as const;
  }
  return {
    ok: true,
    input: { object_type: type, object_name: name },
  } as const;
}

/** A refusal at `path`, `led` where its words begin with that field (§12). */
interface PathRefusal {
  readonly path: string;
  readonly message: string;
  readonly led: boolean;
}

function enhancementArgumentRefusal(
  args: GetArgs,
  part: NonNullable<GetArgs['part']>,
): PathRefusal | undefined {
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
      led: true,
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
      led: false,
    };
  }
  if (args.version !== undefined && args.version !== 'active') {
    return {
      path: 'version',
      message: 'Named enhancement reads take only the active version',
      led: false,
    };
  }
  // One answer at every level, which names none; raw is no level of it.
  if (args.detail === 'raw') {
    return {
      path: 'detail',
      message:
        'Named enhancement reads have no raw answer; they answer the same at every other detail',
      led: false,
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
      led: false,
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
  args: GetArgs,
  part: NonNullable<GetArgs['part']>,
): { ok: true; args: GetArgs } | { ok: false; refusal: string } {
  const { include, ...read } = args;
  if (include === undefined) return { ok: true, args };
  // HandlerRead's enum has admitted the include: one of the class's.
  const member = classIncludeMemberOf(include);
  if (
    member === undefined ||
    args.object_type !== 'CLASS' ||
    (part !== 'source' && part !== 'size')
  ) {
    return {
      ok: false,
      refusal:
        'include names an include of a class: give it with object_type CLASS and part source or size',
    };
  }
  return { ok: true, args: { ...read, object_type: member } };
}

/** The member that reads the class's include `include` (`CLASS_INCLUDE_MEMBERS`). */
function classIncludeMemberOf(include: string) {
  for (const [name, member] of Object.entries(CLASS_INCLUDE_MEMBERS)) {
    if (name === include) return member;
  }
  return undefined;
}

/** The level an enhancement read answers at: GetEnhancements' levels. */
type EnhancementsDetail = NonNullable<
  Parameters<typeof handleGetEnhancements>[1]['detail']
>;

/** The levels of {@link EnhancementsDetail}, as HandlerRead's `detail` enum offers them. */
const ENHANCEMENTS_DETAILS = [
  'terse',
  'medium',
  'full',
  'raw',
] as const satisfies readonly EnhancementsDetail[];

/** What every object-part read may state beside what the message reads take. */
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
  args: GetArgs,
  part: NonNullable<GetArgs['part']>,
): PathRefusal | undefined {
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
    : { path: given.name, message: given.refusal, led: given.fieldLed };
}

async function readEnhancements(context: HandlerContext, args: GetArgs) {
  const target = enhancementReadOf(args);
  if (!target.ok) return return_error(new Error(target.refusal));
  const { input } = target;
  const asked = args.detail ?? (args.detailed === true ? 'full' : 'terse');
  // HandlerRead's enum has admitted the level: typed here as one.
  const detail = ENHANCEMENTS_DETAILS.find((level) => level === asked);
  if (detail === undefined) {
    return return_error(
      new Error(
        `part enhancements takes detail ${ENHANCEMENTS_DETAILS.join(', ')}`,
      ),
    );
  }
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

/** The address part's read: the arguments GetObjectStructure takes, or the refusal. */
type AddressRead = { readonly args: ToolArgs } | { readonly refusal: string };

/** What the address part reads, from the call's arguments: plain code, nothing sent. */
function addressReadOf(args: GetArgs): AddressRead {
  if (!args.object_adt_type || !args.object_name) {
    return {
      refusal: 'part=object_structure requires object_adt_type and object_name',
    };
  }
  // GetObjectStructure's own arguments: `objecttype`, `objectname`.
  return {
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
  args: GetArgs,
): Promise<ToolResultLike> | ToolResultLike {
  const read = addressReadOf(args);
  if ('refusal' in read) return return_error(new Error(read.refusal));
  return OBJECT_STRUCTURE.call(context, read.args);
}

/** An argument of a read that names an object. */
type NameArgument = Extract<keyof GetArgs, `${string}_name`>;

/**
 * The argument that names the object, per type a part reads by its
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
  CHECK_VARIANT: 'check_variant_name',
};

/**
 * The arguments with `object_name` given as the type's own name argument
 * (`NAME_ARGUMENT`) where that is not given; the same name in both is
 * taken, two different ones refused. A type named otherwise (a transport's
 * number, a run id) is left as it is. Nothing is sent.
 */
function namedByObjectName<A extends GetArgs>(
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
  args: GetArgs,
):
  | { ok: true; module: string; group: string | undefined }
  | { ok: false; refusal: string; led: boolean } {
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
      led: false,
    };
  }
  if (named && separate && separate !== group) {
    return {
      ok: false,
      refusal: `function_module_name names group ${group}, function_group_name names ${separate}: give the group once`,
      led: true,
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
async function functionModuleArgs<A extends GetArgs>(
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

/**
 * An object part of HandlerRead, checked by `getIssues`: the routes' own
 * boundary and refusals, then the route's target called with the arguments
 * its route hands it.
 */
export async function readGet(context: HandlerContext, given: GetGiven) {
  // The boundary of object_type: one of the declared variant's members
  // (`COMPACT_READ`); past it, the type is typed by it.
  let args: GetArgs;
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
  const result = await dispatchGet(context, args, part);
  return compactAnswer(
    result,
    getOperation(args.object_type, part),
    part === 'enhancements'
      ? result.structuredContent?.answer !== undefined
      : structuredGetRoute(args.object_type, part),
  );
}

async function dispatchGet(
  context: HandlerContext,
  args: GetArgs,
  part: GetPart,
) {
  if (part === 'object_structure') return routeAddressPart(context, args);
  if (part === 'enhancements') return readEnhancements(context, args);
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

/** The routes' target rules of `part` on `variant`, by object type. */
function partRefusals(
  part: string,
  variant: AbapSystemKind,
): Partial<Record<CompactObjectType, RouteRefusal>> {
  if (part === 'metadata') return METADATA_REFUSALS;
  if (part === 'fields') return FIELDS_REFUSALS;
  if (part === 'layout') return LAYOUT_REFUSALS;
  if (part === 'schema') return SCHEMA_REFUSALS;
  if (part === 'action_log') return ACTION_LOG_REFUSALS;
  if (part === 'main_programs') return mainProgramsRefusals(variant);
  if (part === 'draft') return draftRefusals(variant);
  return URL_REFUSALS;
}

/**
 * What an object part refuses on `variant`, each at its field: the same
 * steps as `readGet` — the member, the part, the function module's address,
 * the route — then the route's target's own schema, each refusal in the
 * words the call answers. Nothing is sent.
 */
export function getIssues(
  variant: AbapSystemKind,
  given: GetGiven,
): FieldIssue[] {
  const issues: FieldIssue[] = [];
  const sink: IssueSink = {
    addIssue: (issue) => {
      issues.push({ path: issue.path, message: issue.message, led: issue.led });
    },
  };
  getRules(variant, given, sink);
  return issues;
}

/** The rules of `getIssues`, into `ctx`. */
function getRules(
  variant: AbapSystemKind,
  given: GetGiven,
  ctx: IssueSink,
): void {
  // `led`: whether the words begin with the field at `path` (§12).
  const refuse = (message: string, path: string, led: boolean) =>
    ctx.addIssue({ code: 'custom', message, path: [path], led });
  let read: GetArgs;
  if (given.object_type) {
    const member = acceptedOf(given.object_type, COMPACT_READ[variant]);
    if (member === undefined) {
      refuse(
        `Unsupported read for object_type: ${given.object_type}. ${supported(COMPACT_READ[variant])}`,
        'object_type',
        false,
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
    refuse(argument.message, argument.path, argument.led);
    return;
  }
  const included = classIncludeRead(read, part);
  if (!included.ok) {
    // Its words begin with include.
    refuse(included.refusal, 'include', true);
    return;
  }
  read = included.args;
  if (part === 'enhancements') {
    const target = enhancementReadOf(read);
    if (!target.ok) refuse(target.refusal, target.path, target.led);
    return;
  }
  if (part === 'object_structure') {
    const address = addressReadOf(read);
    if ('refusal' in address) {
      refuse(address.refusal, 'part', false);
      return;
    }
    targetRule(READ_DEFINITIONS.GetObjectStructure, address.args, variant, ctx);
    return;
  }
  const objectType = read.object_type;
  if (!objectType) {
    refuse('object_type is required', 'object_type', true);
    return;
  }
  const aliased = namedByObjectName({ ...read, object_type: objectType });
  if (!aliased.ok) {
    // Its words begin with object_name.
    refuse(aliased.refusal, 'object_name', true);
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
      refuse(shape.refusal, 'function_module_name', shape.led);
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
        false,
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
        false,
      );
      return;
    }
    const rule = SOURCE_REFUSALS[objectType];
    if (rule === undefined) {
      refuse(
        `Unsupported get for object_type: ${objectType}`,
        'object_type',
        false,
      );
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
      false,
    );
    return;
  }
  rule(routed, variant, ctx);
}

/** `definition`'s schema on the arguments the address part hands it. */
function targetRule(
  definition: ToolDefinition,
  args: ToolArgs,
  variant: AbapSystemKind,
  ctx: IssueSink,
): void {
  const parsed = schemaOnVariant(definition, variant).safeParse(args);
  if (parsed.success) return;
  for (const issue of parsed.error.issues) {
    // Led by the target's name.
    ctx.addIssue({
      code: 'custom',
      message: `${definition.name}: ${issue.message}`,
      path: issue.path,
      led: false,
    });
  }
}
