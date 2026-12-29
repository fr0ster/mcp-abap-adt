/**
 * HandlerRead (spec §7, §12; T16): the compact read group. Its call names
 * the object by `object_type` + `object_name`, the holder by `parent_name`
 * (SC2–SC4), and the part asked: the object, a part of it, its outline or
 * chosen elements, its history.
 *
 * The reads are today's, unchanged: each call is turned into the arguments
 * of the read it was (the whole-object read, GetTransaction), checked by that
 * read's own schema, and answered by its handler. The outline and elements
 * parts and the history parts are HandlerRead's own: their rules are checked
 * here, in HandlerRead's names, and the core reads are called directly
 * (T23b). Nothing is sent before the call is checked.
 */
import {
  asReadType,
  byVariant,
  COMPACT_READ,
  fieldLed,
  fullReadLeft,
  HISTORY_PARTS,
  handlerReadDefinitionFor,
  handlerReadDescriptionParts,
  handlerReadSchemaFor,
  isEnhancementHost,
  MODULE_ALONE_WORDS,
  namesModuleWithGroup,
  notArgumentOf,
  placedAt,
  READ_GET_DEFAULTS,
  READ_PART_DEFAULTS,
  READ_PART_NEEDS,
  READ_PARTS,
  type ReadPart,
  type Refusal,
  readDefaultPart,
  readFieldsFor,
  readPartsOn,
  readVersionOf,
  routedListing,
  servesRead,
  TABLE_CODES,
  TRACE_VIEWS,
  toolDescription,
  versionKindOf,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  compactAnswer,
  defineTool,
  type HandlerContext,
  type HandlerEntry,
  outputSchemaField,
  ruledOnAllGiven,
  type ToolArgs,
  type ToolListing,
  variantOf,
  withInCallSchema,
} from '@mcp-abap-adt/lib/handlers';
import {
  handleGetObjectVersionDiff,
  handleGetObjectVersionSource,
  handleGetObjectVersions,
  handleGetTransaction,
  handleRuntimeAnalyzeProfilerTrace,
  handleRuntimeGetProfilerTraceData,
  handleRuntimeListProfilerTraceFiles,
  READ_DEFINITIONS,
} from '@mcp-abap-adt/lib/handlers/read';
import { return_error } from '@mcp-abap-adt/lib/utils';
import * as z from 'zod';
import {
  type ElementPart,
  type ElementsRead,
  type ElementType,
  elementIssues,
  elementTypeOf,
  type FieldIssue,
  isAbsent,
  readElements,
} from './compactElementReads';
import {
  type EnhancementHostItem,
  type GetGiven,
  type GetNames,
  getIssues,
  getListing,
  getPartOf,
  readGet,
} from './compactGetReads';

/** A view of a profiler trace, a part of a RUNTIME_PROFILE. */
type TraceView = (typeof TRACE_VIEWS)[number];

/** `part` as a trace view, where it is one. */
function traceViewOf(part: ReadPart): TraceView | undefined {
  return TRACE_VIEWS.find((view) => view === part);
}

/** A variant HandlerRead is stated on. */
type Variant = 'onprem' | 'cloud';

/** HandlerRead's fields on `variant`: every one, typed. */
function fieldsOn(variant: Variant) {
  return z.object(readFieldsFor(fullReadLeft(variant, TABLE_CODES[variant])));
}

/** The call's arguments, as HandlerRead's schema parses them. */
export type ReadGiven = z.output<ReturnType<typeof fieldsOn>>;

/** A history part. */
type HistoryPart = (typeof HISTORY_PARTS)[number];

/** GetTransaction's entry: a TRANSACTION's properties. */
const TRANSACTION_READ = defineTool(
  READ_DEFINITIONS.GetTransaction,
  handleGetTransaction,
);

/** RuntimeListProfilerTraceFiles's entry: the traces recorded. */
const TRACE_LIST = defineTool(
  READ_DEFINITIONS.RuntimeListProfilerTraceFiles,
  handleRuntimeListProfilerTraceFiles,
);

/** The version reads, one per history part: called directly with the call's links (T23b). */
const VERSION_READS = {
  versions: defineTool(
    READ_DEFINITIONS.GetObjectVersions,
    handleGetObjectVersions,
  ),
  version_source: defineTool(
    READ_DEFINITIONS.GetObjectVersionSource,
    handleGetObjectVersionSource,
  ),
  version_diff: defineTool(
    READ_DEFINITIONS.GetObjectVersionDiff,
    handleGetObjectVersionDiff,
  ),
} as const satisfies Readonly<Record<HistoryPart, HandlerEntry>>;

/** What a call reads, past the boundary: the read it was, with that read's arguments. */
type Plan =
  | {
      readonly kind: 'get';
      readonly given: GetGiven;
      readonly issues: readonly FieldIssue[];
    }
  | {
      readonly kind: 'partial';
      readonly given: ReadGiven;
      readonly type: ElementType;
      readonly part: ElementPart;
      readonly detail: 'terse' | 'full';
      readonly version: ElementsRead['version'];
    }
  | {
      readonly kind: 'versions';
      readonly part: HistoryPart;
      readonly args: ToolArgs;
    }
  | { readonly kind: 'transaction'; readonly args: ToolArgs }
  | { readonly kind: 'traces'; readonly args: ToolArgs }
  | {
      readonly kind: 'trace';
      readonly given: ReadGiven;
      readonly trace: string;
      readonly view: TraceView;
    }
  | {
      readonly kind: 'refused';
      readonly refusal: Refusal;
    };

/** The fields HandlerRead declares beside those every call may state. */
const SCOPED_FIELDS: readonly (keyof ReadGiven)[] = [
  'parent_name',
  'include',
  'version',
  'object_adt_type',
  'objects',
  'include_nested',
  'max_includes',
  'detailed',
  'parts',
  'text_object',
  'text_id',
  'text_language',
  'log_object',
  'log_subobject',
  'log_external_id',
  'log_program',
  'log_transaction',
  'log_user',
  'log_date_from',
  'log_date_to',
  'log_language',
  'log_messages',
  'variant_language',
  'variant_values',
  'response_format',
  'start_line',
  'end_line',
  'outline_view',
  'element_types',
  'element_name',
  'element_parent',
  'source_of',
  'limit',
  'offset',
  'targets',
  'read',
  'unit_name',
  'occurrence',
  'program_include',
  'local_class',
  'list',
  'content_uri',
  'content_uri_from',
  'content_uri_to',
  'mode',
  'top',
  'with_system_events',
  'entry_id',
  'with_details',
  'auto_drill_down_threshold',
  'entry_name',
];

/** The one-pair view of what a call names: whether `field` is a field of its type and part. */
function takes(variant: Variant, type: string | undefined, part: ReadPart) {
  // A read named by `objects` names its hosts in the items alone.
  if (type === undefined && part === 'enhancements') {
    const hosts: readonly string[] = [
      'objects',
      'include_nested',
      'max_includes',
      'detailed',
    ];
    return (field: string): boolean => hosts.includes(field);
  }
  const named = type === undefined ? undefined : asReadType(type);
  const shape = handlerReadSchemaFor({
    variant,
    types: named === undefined ? [] : [named],
    parts: [part],
    codes: part === 'object_structure' ? TABLE_CODES[variant] : [],
    allows: () => true,
  }).shape;
  return (field: string): boolean => Object.hasOwn(shape, field);
}

/** The refusal of a type HandlerRead does not read: led by no field. */
function unsupportedRead(type: string): Refusal {
  return placedAt(['object_type'], `Unsupported read for object_type: ${type}`);
}

/** The words of a holder given where the type takes none: led by parent_name. */
const PARENT_WORDS =
  'parent_name names the holder of a FUNCTION_MODULE (its function group), a MESSAGE_CLASS_MESSAGE (its message class), a PROGRAM_VARIANT (its program) and, with part enhancements, an INCLUDE (its main program)';

/**
 * The refusal of a holder given where `type` takes none, led by
 * parent_name: a message class and an include name the read that takes
 * their holder (§12.7: a refusal names what it takes); every other type the
 * types that take one.
 */
function parentRefused(type: string | undefined, part: ReadPart): Refusal {
  if (type === 'MESSAGE_CLASS') {
    return notArgumentOf(
      'parent_name',
      'object_type MESSAGE_CLASS, which reads the whole class named by object_name: one message is object_type MESSAGE_CLASS_MESSAGE, object_name its number, parent_name its message class',
    );
  }
  if (type === 'INCLUDE') {
    return notArgumentOf(
      'parent_name',
      `part ${part} of an INCLUDE, which is read by object_name alone: leave parent_name out; its main program is parent_name with part enhancements only`,
    );
  }
  return fieldLed(PARENT_WORDS);
}

/** The hosts `objects` names (its schema's enum). */
const HOST_WORDS = 'a PROGRAM, INCLUDE, CLASS or FUNCTION_GROUP by its name';

/** The words of a blank host name in `objects`. */
const blankHostWords = (index: number) =>
  `objects[${index}].object_name is required for enhancements`;

/**
 * The hosts `objects` names, each name trimmed, as the enhancement read takes
 * them, and a blank name's refusal at its place. HandlerRead's schema has
 * checked each item's fields, typed `unknown` by the shared field.
 */
function hostsOf(objects: ReadGiven['objects']):
  | {
      readonly ok: true;
      readonly items: EnhancementHostItem[] | undefined;
      readonly issues: readonly FieldIssue[];
    }
  | { readonly ok: false } {
  if (objects === undefined) return { ok: true, items: undefined, issues: [] };
  const items: EnhancementHostItem[] = [];
  const issues: FieldIssue[] = [];
  for (const [index, item] of objects.entries()) {
    const type = item.object_type;
    const name = item.object_name;
    if (typeof type !== 'string' || !isEnhancementHost(type))
      return { ok: false };
    if (typeof name !== 'string') return { ok: false };
    const trimmed = name.trim();
    if (trimmed === '') {
      // Led by the item's place.
      issues.push({
        path: ['objects', index, 'object_name'],
        message: blankHostWords(index),
        led: true,
      });
    }
    items.push({ object_type: type, object_name: trimmed });
  }
  return { ok: true, items, issues };
}

/** The object part's read of a call that names an object by its type's own words. */
function getArgs(given: ReadGiven, type: string, read: ReadPart): Plan {
  const {
    object_name: name,
    parent_name: parent,
    object_type: _type,
    part: _part,
    objects,
    ...rest
  } = given;
  const part = given.part === undefined ? undefined : getPartOf(given.part);
  // Every part but the object parts names its type: the call names none.
  if (given.part !== undefined && part === undefined) {
    return refused(fieldLed('object_type is required'));
  }
  const hosts = hostsOf(objects);
  if (!hosts.ok) {
    return refused(fieldLed(`objects names ${HOST_WORDS}`));
  }
  const base: GetGiven = {
    ...rest,
    version: rest.version ?? READ_GET_DEFAULTS.version,
    // A read by address (object_structure) or by `objects` names no type.
    ...(type === '' ? {} : { object_type: type }),
    ...(part === undefined ? {} : { part }),
    ...(hosts.items === undefined ? {} : { objects: hosts.items }),
  };
  const get = (names: GetNames, issues: readonly FieldIssue[] = []): Plan => ({
    kind: 'get',
    given: { ...base, ...names },
    issues: [...issues, ...hosts.issues],
  });
  switch (type) {
    case 'FUNCTION_MODULE':
      return get({
        function_module_name: name,
        ...(parent === undefined ? {} : { function_group_name: parent }),
      });
    case 'INCLUDE': {
      if (parent !== undefined && read !== 'enhancements') {
        return refused(parentRefused(type, read));
      }
      // The main program of an include's enhancements, trimmed.
      const program = parent?.trim();
      return get(
        {
          object_name: name,
          ...(program === undefined ? {} : { program }),
        },
        program === ''
          ? [{ path: ['program'], message: 'program is required', led: true }]
          : [],
      );
    }
    case 'MESSAGE_CLASS_MESSAGE':
      return get({ message_class_name: parent, msgno: name });
    case 'PROGRAM_VARIANT':
      return get({
        program_name: parent,
        ...(name === undefined ? {} : { variant_name: name }),
      });
    case 'TRANSPORT':
      return get({ transport_number: name });
    case 'FORM':
    case 'STYLE':
    case 'STANDARD_TEXT':
    case 'LONG_TEXT':
      return get({ text_name: name });
    case 'APPLICATION_LOG':
      return get(name === undefined ? {} : { log_number: name });
    case 'ENHANCEMENT_IMPLEMENTATION':
      return get({ object_name: name, enhancement_name: name });
    case 'ENHANCEMENT_SPOT':
      return get({ object_name: name, enhancement_spot: name });
    default:
      return get({ object_name: name });
  }
}

/** A refusal, raised as declared. */
function refused(refusal: Refusal): Plan {
  return { kind: 'refused', refusal };
}

/** The outline or elements read of a call: its detail, the contract's default where none is given. */
function partialArgs(given: ReadGiven, type: string, part: ElementPart): Plan {
  const detail =
    given.detail === undefined
      ? READ_PART_DEFAULTS[part].detail
      : given.detail === 'terse' || given.detail === 'full'
        ? given.detail
        : undefined;
  if (detail === undefined) {
    return refused(
      placedAt(['detail'], `part ${part} takes detail terse or full`),
    );
  }
  if (part === 'elements') {
    if (
      given.targets === undefined &&
      given.read === undefined &&
      given.list === undefined
    ) {
      return refused(
        fieldLed(
          'part elements needs targets, read or list; part outline browses the outline',
        ),
      );
    }
  }
  // HandlerRead's enum has admitted the version: typed here as one.
  const version =
    given.version === undefined
      ? READ_PART_DEFAULTS[part].version
      : readVersionOf(given.version);
  if (version === undefined) {
    return refused(
      placedAt(
        ['version'],
        `part ${part} takes version active, inactive or workingArea`,
      ),
    );
  }
  // servesRead has admitted the type: an outline or elements type.
  const element = elementTypeOf(type);
  if (element === undefined) {
    return refused(unsupportedRead(type));
  }
  return { kind: 'partial', given, type: element, part, detail, version };
}

/**
 * The version read of a call's history part: the arguments its core read
 * takes. A version list names a holder only for a function module (its
 * group); an include's main program is no holder of its versions.
 */
function versionArgs(given: ReadGiven, type: string, part: HistoryPart): Plan {
  if (
    part === 'versions' &&
    type !== 'FUNCTION_MODULE' &&
    given.parent_name !== undefined
  ) {
    return refused(parentRefused(type, part));
  }
  return {
    kind: 'versions',
    part,
    args: {
      object_type: versionKindOf(type),
      ...(part === 'versions'
        ? {
            object_name: given.object_name,
            ...(given.parent_name === undefined
              ? {}
              : { function_group_name: given.parent_name }),
          }
        : {}),
      ...(part === 'version_source' ? { content_uri: given.content_uri } : {}),
      ...(part === 'version_diff'
        ? {
            content_uri_from: given.content_uri_from,
            content_uri_to: given.content_uri_to,
          }
        : {}),
      ...(given.detail === undefined ? {} : { detail: given.detail }),
    },
  };
}

/** The read a call of HandlerRead on `variant` is, or its refusal: plain code, nothing sent. */
function planOf(variant: Variant, given: ReadGiven): Plan {
  // The shared enum's values are the read types: strings.
  const named =
    given.object_type === undefined ? undefined : String(given.object_type);
  const type = named === undefined ? undefined : asReadType(named);
  if (
    named !== undefined &&
    (type === undefined || !servesAnything(variant, named))
  ) {
    return refused(unsupportedRead(named));
  }
  const part: ReadPart =
    given.part ?? (type === undefined ? 'source' : readDefaultPart(type));
  if (
    type !== undefined &&
    part !== 'object_structure' &&
    !servesRead(variant, type, part)
  ) {
    const offered = readPartsOn(variant, type);
    return refused(
      placedAt(
        ['part'],
        `part=${part} is not available for object_type=${type}. It offers: ${offered.length === 0 ? 'nothing' : offered.join(', ')}.`,
      ),
    );
  }
  // One name: the function module alone, every part (its group is parent_name).
  // A version read by its link names no object; every other read names it.
  if (
    type === 'FUNCTION_MODULE' &&
    given.objects === undefined &&
    given.content_uri === undefined &&
    given.content_uri_from === undefined &&
    (given.object_name === undefined || given.object_name.trim() === '')
  ) {
    return refused(fieldLed('object_name is required for FUNCTION_MODULE'));
  }
  if (namesModuleWithGroup(type, given.object_name)) {
    // Its words begin with object_name.
    return refused(fieldLed(MODULE_ALONE_WORDS));
  }
  const scoped = takes(variant, type, part);
  for (const field of SCOPED_FIELDS) {
    if (given[field] === undefined) continue;
    if (!scoped(field)) {
      return refused(
        field === 'parent_name'
          ? parentRefused(type, part)
          : notArgumentOf(
              field,
              `part ${part}${type === undefined ? '' : ` of a ${type}`}`,
            ),
      );
    }
  }
  // A structure read by ADT code takes the type of an object part alone.
  if (
    part === 'object_structure' &&
    type !== undefined &&
    !COMPACT_READ[variant].some((member) => member === type)
  ) {
    return refused(unsupportedRead(type));
  }
  if (part === 'object_structure' || type === undefined) {
    return getArgs(given, type ?? '', part);
  }
  if (part === 'outline' || part === 'elements') {
    return partialArgs(given, type, part);
  }
  const history = HISTORY_PARTS.find((each) => each === part);
  if (history !== undefined) return versionArgs(given, type, history);
  if (type === 'RUNTIME_PROFILE') return traceOf(given, part);
  if (type === 'TRANSACTION') {
    return {
      kind: 'transaction',
      args: {
        transaction_name: given.object_name,
        ...(given.detail === undefined ? {} : { detail: given.detail }),
      },
    };
  }
  return getArgs(given, type, part);
}

/**
 * A trace read (T20b): `traces` lists the traces recorded and names none; a
 * view reads one trace, named by its id or URI in `object_name`.
 */
function traceOf(given: ReadGiven, part: ReadPart): Plan {
  const name = given.object_name?.trim() ?? '';
  const view = traceViewOf(part);
  if (view === undefined) {
    if (name !== '') {
      return refused(
        notArgumentOf('object_name', 'part traces: it lists every trace'),
      );
    }
    // At the level asked, terse when none is (compact parity).
    return { kind: 'traces', args: { detail: given.detail ?? 'terse' } };
  }
  if (name === '') {
    return refused(fieldLed(`object_name is required for ${part}`));
  }
  return { kind: 'trace', given, trace: name, view };
}

/** Whether `type` answers any part on `variant`. */
function servesAnything(variant: Variant, type: string): boolean {
  return readPartsOn(variant, type).length > 0;
}

/** The legacy names a read's own refusal may name, each as HandlerRead names it. */
const RENAMED: ReadonlyMap<string, string> = new Map([
  ['function_module_name', 'object_name'],
  ['function_group_name', 'parent_name'],
  ['message_class_name', 'parent_name'],
  ['msgno', 'object_name'],
  ['program', 'parent_name'],
  ['variant_name', 'object_name'],
  ['transport_number', 'object_name'],
  ['text_name', 'object_name'],
  ['log_number', 'object_name'],
  ['enhancement_name', 'object_name'],
  ['enhancement_spot', 'object_name'],
  ['name', 'unit_name'],
  ['view', 'outline_view'],
  ['parent', 'element_parent'],
  ['include_name', 'object_name'],
  ['action', 'part'],
]);

/** A read's refusal, in HandlerRead's names; `led` where its words begin with the field at `path` (§12). */
interface Issue {
  readonly path: PropertyKey[];
  readonly message: string;
  readonly led: boolean;
}

/** A refusal's path, in HandlerRead's names. */
function pathOf(path: readonly PropertyKey[], plan: Plan): PropertyKey[] {
  const [first, ...rest] = path;
  if (typeof first !== 'string') return [...path];
  if (plan.kind === 'get' && first === 'program_name') {
    return [
      plan.given.object_type === 'PROGRAM_VARIANT'
        ? 'parent_name'
        : 'object_name',
      ...rest,
    ];
  }
  // A whole-object read's `name` is the object's (a text's name): unit_name
  // is the partial read's alone.
  if (plan.kind === 'get' && first === 'name') return ['object_name', ...rest];
  if (
    plan.kind === 'get' &&
    first.endsWith('_name') &&
    first !== 'object_name' &&
    first !== 'parent_name' &&
    !RENAMED.has(first)
  ) {
    return ['object_name', ...rest];
  }
  return [RENAMED.get(first) ?? first, ...rest];
}

/** A read's own words, with the legacy argument names it gives in HandlerRead's. */
function renamedWords(message: string): string {
  let words = message;
  for (const [legacy, now] of [
    ['function_module_name', 'object_name'],
    ['function_group_name', 'parent_name'],
    ['message_class_name', 'parent_name'],
  ] as const) {
    words = words.split(legacy).join(now);
  }
  return words;
}

/** A core read's own refusals: its words are led by none of HandlerRead's fields. */
function coreIssues(
  issues: readonly { readonly path: PropertyKey[]; readonly message: string }[],
): FieldIssue[] {
  return issues.map(({ path, message }) => ({ path, message, led: false }));
}

/**
 * `issues`, in HandlerRead's names. An issue on a field the call left out is
 * the read requiring it: refused in §12.3's form, `<field> is required for
 * <type>` — the read's own words name a tool and a field HandlerRead has not.
 */
function issuesOf(
  issues: readonly FieldIssue[],
  plan: Plan,
  given: ReadGiven,
): Issue[] {
  const type =
    given.object_type === undefined ? undefined : String(given.object_type);
  // A history part's own fields (its links) are the part's, not the type's.
  const subject = plan.kind === 'versions' ? given.part : type;
  return issues.map((issue) => {
    const path = pathOf(issue.path, plan);
    const [field] = path;
    const absent =
      issue.kept !== true &&
      path.length === 1 &&
      typeof field === 'string' &&
      Object.entries(given).every(
        ([key, value]) =>
          key !== field ||
          value === undefined ||
          (typeof value === 'string' && value.trim() === ''),
      );
    if (absent && subject !== undefined) {
      return {
        path,
        message: `${field} is required for ${subject}`,
        led: true,
      };
    }
    // The words name their field as renamedWords renames it, the path as
    // pathOf does: they still lead only where both rename it alike.
    const [named] = issue.path;
    return {
      path,
      message: renamedWords(issue.message),
      led:
        issue.led &&
        (typeof named !== 'string' || renamedWords(named) === field),
    };
  });
}

/** The read `plan` is, its arguments parsed by that read's own schema: typed, or its refusals. */
function parsedOf(
  plan: Exclude<Plan, { kind: 'refused' }>,
  variant: Variant,
  given: ReadGiven,
) {
  switch (plan.kind) {
    case 'get': {
      const issues = [...plan.issues, ...getIssues(variant, plan.given)];
      return issues.length > 0
        ? ({ kind: 'refused', issues: issuesOf(issues, plan, given) } as const)
        : ({ kind: 'get', given: plan.given } as const);
    }
    case 'partial': {
      const issues = elementIssues(plan.given, plan.type, plan.part);
      const name = plan.given.object_name;
      if (issues.length > 0 || name === undefined) {
        return {
          kind: 'refused',
          issues: issuesOf(issues, plan, given),
        } as const;
      }
      return {
        kind: 'partial',
        read: elementsRead(plan, name),
      } as const;
    }
    case 'versions': {
      const issues = versionIssues(plan.part, given);
      return issues.length > 0
        ? ({ kind: 'refused', issues } as const)
        : ({ kind: 'versions', part: plan.part, args: plan.args } as const);
    }
    case 'traces': {
      const parsed = TRACE_LIST.toolDefinition.inputSchema.safeParse(plan.args);
      return parsed.success
        ? ({ kind: 'traces', data: parsed.data } as const)
        : ({
            kind: 'refused',
            issues: issuesOf(coreIssues(parsed.error.issues), plan, given),
          } as const);
    }
    case 'trace':
      return plan;
    case 'transaction': {
      const parsed = TRANSACTION_READ.toolDefinition.inputSchema.safeParse(
        plan.args,
      );
      return parsed.success
        ? ({ kind: 'transaction', data: parsed.data } as const)
        : ({
            kind: 'refused',
            issues: issuesOf(coreIssues(parsed.error.issues), plan, given),
          } as const);
    }
  }
}

/** An outline or elements read of `given`, checked: the contract's defaults where none is given. */
function elementsRead(
  plan: Extract<Plan, { kind: 'partial' }>,
  name: string,
): ElementsRead {
  const { given, type, detail, version } = plan;
  return {
    object_type: type,
    object_name: name,
    parent_name: given.parent_name,
    version,
    detail,
    start_line: given.start_line,
    end_line: given.end_line,
    targets: given.targets,
    read: given.read,
    unit_name: given.unit_name,
    occurrence: given.occurrence,
    program_include: given.program_include,
    local_class: given.local_class,
    list: given.list,
    outline_view: given.outline_view,
    element_types: given.element_types,
    element_name: given.element_name,
    element_parent: given.element_parent,
    source_of: given.source_of,
    limit: given.limit,
    offset: given.offset,
  };
}

/**
 * What a history part refuses before its read: a detail it does not take
 * (the content and the diff answer at terse alone), and each link or name it
 * needs (`READ_PART_NEEDS`), absent or blank.
 */
function versionIssues(part: HistoryPart, given: ReadGiven): Issue[] {
  const issues: Issue[] = [];
  if (
    part !== 'versions' &&
    given.detail !== undefined &&
    given.detail !== 'terse'
  ) {
    issues.push({
      path: ['detail'],
      message: `part ${part} takes detail terse`,
      led: false,
    });
  }
  for (const field of READ_PART_NEEDS[part]) {
    if (isAbsent(given[field])) {
      issues.push({
        path: [field],
        message: `${field} is required for ${part}`,
        led: true,
      });
    }
  }
  return issues;
}

/** The arguments a call wrapper adds to HandlerRead's schema and routes itself. */
const ROUTED_HANDLES: ReadonlySet<string> = new Set([
  'state_handle',
  'envelope_handle',
]);

/** HandlerRead's rules on `variant`: the plan, then the read's own schema. */
function readRules(variant: Variant) {
  const declared = new Set(Object.keys(fieldsOn(variant).shape));
  return (given: ReadGiven, ctx: z.RefinementCtx): void => {
    // The schema keeps what it does not declare (`ruledOnAllGiven`): an
    // argument HandlerRead has not is refused, never read by the engine
    // behind it (a per-type name such as package_name is gone, T16).
    // The handles the call's wrappers add to every schema (the long
    // session's, the read envelope's) are theirs to route, not a read's.
    const unknown = Object.keys(given).filter(
      (key) => !declared.has(key) && !ROUTED_HANDLES.has(key),
    );
    if (unknown.length > 0) {
      for (const key of unknown) {
        const refusal = notArgumentOf(
          key,
          'HandlerRead: name the object by object_name.',
        );
        ctx.addIssue({ code: 'custom', ...refusal });
      }
      return;
    }
    const plan = planOf(variant, given);
    if (plan.kind === 'refused') {
      ctx.addIssue({ code: 'custom', ...plan.refusal });
      return;
    }
    const parsed = parsedOf(plan, variant, given);
    if (parsed.kind !== 'refused') return;
    for (const issue of parsed.issues) {
      const refusal = issue.led
        ? fieldLed(issue.message)
        : placedAt(issue.path, issue.message);
      ctx.addIssue({ code: 'custom', ...refusal });
    }
  };
}

/** HandlerRead's schema on `variant`, its in-the-call twin beside it. */
function schemaOn(variant: Variant) {
  const fields = fieldsOn(variant);
  const rules = readRules(variant);
  return withInCallSchema(
    ruledOnAllGiven(fields, rules),
    ruledOnAllGiven(fields.omit({ background: true }), rules),
  );
}

export const TOOL_DEFINITION = {
  name: 'HandlerRead',
  available_in: ['onprem', 'cloud'] as const,
  ...byVariant((variant) => {
    const left = fullReadLeft(variant, TABLE_CODES[variant]);
    const definition = handlerReadDefinitionFor(left);
    return {
      description: toolDescription(handlerReadDescriptionParts(left)),
      inputSchema: schemaOn(variant),
      ...outputSchemaField(definition.outputSchema),
      members: definition.members,
    };
  }),
  // No variant stated: the fields alone, the rules unread.
  inputSchema: fieldsOn('onprem'),
  listing: readListing(),
} as const;

/**
 * HandlerRead's listing: the listing of each part it routes to a tool whose
 * terse answer is one, under that part (and, where the route reads it, the
 * object type) — the source, metadata and other object parts as the legacy
 * read routes them, and `versions` as GetObjectVersions writes it.
 */
function readListing(): ToolListing {
  const parts: readonly string[] = READ_PARTS;
  const routed = getListing().modes.filter((mode) => {
    const [first] = mode.when;
    return (
      first !== undefined &&
      'equals' in first &&
      first.argument === 'part' &&
      parts.includes(String(first.equals))
    );
  });
  const versions = routedListing(
    'part',
    {
      versions: READ_DEFINITIONS.GetObjectVersions.listing,
      traces: READ_DEFINITIONS.RuntimeListProfilerTraceFiles.listing,
    },
    'source',
  );
  return { modes: [...versions.modes, ...routed] };
}

export async function handleHandlerRead(
  context: HandlerContext,
  given: ReadGiven,
) {
  const variant: Variant =
    variantOf(context.connection) === 'cloud' ? 'cloud' : 'onprem';
  const plan = planOf(variant, given);
  if (plan.kind === 'refused')
    return return_error(new Error(plan.refusal.message));
  const parsed = parsedOf(plan, variant, given);
  switch (parsed.kind) {
    case 'refused':
      return return_error(
        new Error(parsed.issues.map((issue) => issue.message).join('; ')),
      );
    case 'get':
      return readGet(context, parsed.given);
    case 'partial':
      return readElements(context, parsed.read);
    case 'versions':
      return compactAnswer(
        await VERSION_READS[parsed.part].call(context, parsed.args),
        'versions',
        false,
      );
    case 'transaction':
      return compactAnswer(
        await TRANSACTION_READ.call(context, parsed.data),
        'TRANSACTION.metadata',
        false,
      );
    case 'traces':
      return TRACE_LIST.call(context, parsed.data);
    case 'trace':
      return traceView(context, parsed.given, parsed.trace, parsed.view);
  }
}

/** One view of a trace: RuntimeGetProfilerTraceData, or RuntimeAnalyzeProfilerTrace in mode analyze. */
function traceView(
  context: HandlerContext,
  given: ReadGiven,
  trace: string,
  view: TraceView,
) {
  if (given.mode === 'analyze') {
    return handleRuntimeAnalyzeProfilerTrace(context, {
      trace_id_or_uri: trace,
      view,
      top: given.top,
      with_system_events: given.with_system_events,
    });
  }
  return handleRuntimeGetProfilerTraceData(context, {
    trace_id_or_uri: trace,
    view,
    with_system_events: given.with_system_events,
    id: given.entry_id,
    with_details: given.with_details,
    auto_drill_down_threshold: given.auto_drill_down_threshold,
    name: given.entry_name,
    limit: given.limit,
    offset: given.offset,
  });
}
