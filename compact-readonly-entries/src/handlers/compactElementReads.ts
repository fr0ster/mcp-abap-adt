/**
 * HandlerRead's outline and elements parts (T23b): the rules a call of them
 * keeps, in HandlerRead's names, and the core reads that answer it — called
 * directly, the defaults of the group's contract applied
 * (`READ_PART_NEEDS`, `READ_PART_DEFAULTS`). Plain code, nothing sent before
 * the call is checked.
 */
import {
  COMPACT_PARTIAL_TYPES,
  COMPACT_SOURCE_PART_ADT_TYPES,
  notArgumentOf,
  PARTIAL_LISTS,
  PARTIAL_READS,
  partialOutlineViewOf,
  READ_PART_NEEDS,
  type readVersionOf,
  WHOLE_READS,
} from '@mcp-abap-adt/lib/compact-shared';
import { compactAnswer, type HandlerContext } from '@mcp-abap-adt/lib/handlers';
import {
  handleGetClassDefinition,
  handleGetEventBody,
  handleGetFormBody,
  handleGetFunctionModuleBody,
  handleGetFunctionModuleSignature,
  handleGetMethodBody,
  handleGetMethodSignature,
  handleGetObjectOutline,
  handleGetProgramMain,
  handleGetSourcePart,
  handleListClassMethods,
  handleListProgramEvents,
  handleListProgramForms,
} from '@mcp-abap-adt/lib/handlers/read';
import { return_error } from '@mcp-abap-adt/lib/utils';
import type { ReadGiven } from './handleHandlerRead';

/** A type whose outline or elements HandlerRead reads. */
export type ElementType = keyof typeof COMPACT_SOURCE_PART_ADT_TYPES;

/** The parts this module reads. */
export type ElementPart = 'outline' | 'elements';

/** `type` as an element type, where it is one. */
export function elementTypeOf(type: string): ElementType | undefined {
  return COMPACT_PARTIAL_TYPES.find((each) => each === type);
}

/** A refusal of one field, in HandlerRead's names, before §12.3's rewording. */
export interface FieldIssue {
  readonly path: readonly PropertyKey[];
  readonly message: string;
  /**
   * Whether the words begin with the field at `path` (§12), declared where
   * they are built: such a refusal is raised with no path.
   */
  readonly led: boolean;
  /**
   * The words of a rule on how the field combines with the call, kept as
   * they are: a blank or absent field is not reworded as one the type
   * requires (§12.3), since the rule asks for something else.
   */
  readonly kept?: true;
}

/** Whether `read` of `type` names what it reads by unit_name. */
function readNamesUnit(
  read: keyof typeof PARTIAL_READS,
  type: ElementType,
): boolean {
  const row = PARTIAL_READS[read];
  return (
    row.name === 'required' ||
    (row.name === 'group' && type === 'FUNCTION_GROUP')
  );
}

/** An outline or elements read, checked: what the core reads are called with. */
export interface ElementsRead
  extends Pick<
    ReadGiven,
    | 'parent_name'
    | 'start_line'
    | 'end_line'
    | 'targets'
    | 'read'
    | 'unit_name'
    | 'occurrence'
    | 'program_include'
    | 'local_class'
    | 'list'
    | 'outline_view'
    | 'element_types'
    | 'element_name'
    | 'element_parent'
    | 'source_of'
    | 'limit'
    | 'offset'
  > {
  readonly object_type: ElementType;
  readonly object_name: string;
  readonly version: NonNullable<ReturnType<typeof readVersionOf>>;
  readonly detail: 'terse' | 'full';
}

/** Whether `value` is absent: not given, or a blank text. */
export function isAbsent(value: string | undefined): boolean {
  return value === undefined || value.trim() === '';
}

/** The outline's view: the one asked, else the index where filters or a page are given, else kinds. */
function viewOf(
  given: Pick<
    ReadGiven,
    | 'outline_view'
    | 'element_types'
    | 'element_name'
    | 'element_parent'
    | 'limit'
  >,
) {
  return partialOutlineViewOf({
    view: given.outline_view,
    element_types: given.element_types,
    element_name: given.element_name,
    parent: given.element_parent,
    limit: given.limit,
  });
}

/** The fields a list does not take: they address one unit. */
const LIST_FREE = [
  'unit_name',
  'occurrence',
  'program_include',
  'local_class',
  'start_line',
  'end_line',
] as const;

/** The types a read or a list is of, in words. */
function oneOf(types: readonly ElementType[]): string {
  return types
    .map((type) => (type.startsWith('I') ? `an ${type}` : `a ${type}`))
    .join(' or ');
}

/** Whether the call filters the outline's elements. */
function filters(given: ReadGiven): boolean {
  return (
    given.element_types !== undefined ||
    given.element_name !== undefined ||
    given.element_parent !== undefined
  );
}

/**
 * What an outline or elements call of `type` must not combine, each at its
 * field; nothing when it combines nothing it must not. A call naming no
 * object is refused for that alone, with any blank name beside it.
 */
export function elementIssues(
  given: ReadGiven,
  type: ElementType,
  part: ElementPart,
): FieldIssue[] {
  const issues: FieldIssue[] = [];
  // `led`: whether the words begin with the field (§12).
  const refuse = (field: string, message: string, led: boolean) =>
    issues.push({ path: [field], message, led });
  const keep = (field: string, message: string, led: boolean) =>
    issues.push({ path: [field], message, led, kept: true });
  for (const field of READ_PART_NEEDS[part]) {
    if (isAbsent(given[field])) refuse(field, `${field} is required`, true);
  }
  if (given.parent_name !== undefined && isAbsent(given.parent_name))
    refuse('parent_name', 'parent_name must not be blank', true);
  // A blank unit_name is refused as blank only where the read names its
  // unit by it: elsewhere the rule refusing unit_name at all says why.
  if (
    given.unit_name !== undefined &&
    isAbsent(given.unit_name) &&
    given.read !== undefined &&
    readNamesUnit(given.read, type)
  )
    refuse('unit_name', 'unit_name must not be blank', true);
  const name = given.object_name;
  if (name === undefined) return issues;
  const { read, list, unit_name: unit } = given;
  if (read !== undefined && list !== undefined)
    refuse('read', 'read and list cannot be used together', true);
  // A field the chosen read or list does not take is refused in §12.3's
  // form, `<field> is not an argument of <read or list>`, kept as worded.
  const notTaken = (field: string, subject: string) =>
    keep(field, notArgumentOf(field, subject).message, true);
  if (list !== undefined) {
    const types: readonly ElementType[] = PARTIAL_LISTS[list];
    if (!types.includes(type))
      refuse('object_type', `list ${list} is of ${oneOf(types)}`, false);
    for (const field of LIST_FREE) {
      if (given[field] !== undefined) notTaken(field, `list ${list}`);
    }
  }
  if (read !== undefined) {
    const row = PARTIAL_READS[read];
    const types: readonly ElementType[] = row.types;
    if (!types.includes(type))
      refuse('object_type', `read ${read} is of ${oneOf(types)}`, false);
    const named = readNamesUnit(read, type);
    // A function module read by itself is named by object_name; the same
    // name given again as unit_name is the natural call (measured: models
    // send it), so it is taken — another name is refused.
    const moduleNamedTwice =
      row.name === 'group' &&
      type === 'FUNCTION_MODULE' &&
      unit !== undefined &&
      unit.trim().toUpperCase() === name.trim().toUpperCase();
    if (named && unit === undefined)
      refuse('unit_name', `read ${read} needs unit_name`, false);
    if (!named && unit !== undefined && !moduleNamedTwice) {
      if (row.name === 'group' && type === 'FUNCTION_MODULE')
        keep(
          'unit_name',
          `read ${read} of a FUNCTION_MODULE reads object_name; unit_name, when given, must be the same module`,
          false,
        );
      else notTaken('unit_name', `read ${read}`);
    }
    if (given.occurrence !== undefined && read !== 'EVENT_BODY')
      notTaken('occurrence', `read ${read}`);
    if (given.program_include !== undefined && read !== 'EVENT_BODY')
      notTaken('program_include', `read ${read}`);
    if (
      given.local_class !== undefined &&
      read !== 'METHOD_DEFINITION' &&
      read !== 'METHOD_BODY'
    )
      notTaken('local_class', `read ${read}`);
    if (WHOLE_READS.includes(read)) {
      if (given.start_line !== undefined)
        notTaken('start_line', `read ${read}`);
      if (given.end_line !== undefined) notTaken('end_line', `read ${read}`);
    }
  }
  // A list refuses each of these itself (above), in its own words.
  if (
    read === undefined &&
    list === undefined &&
    (unit !== undefined ||
      given.occurrence !== undefined ||
      given.program_include !== undefined ||
      given.local_class !== undefined)
  )
    keep(
      'unit_name',
      'unit_name, occurrence, program_include and local_class apply to read',
      false,
    );
  // Part elements takes no outline field and part outline no read, list,
  // targets or line range: what is left of each is checked here.
  if (read !== undefined || list !== undefined) {
    if (given.targets !== undefined)
      notTaken('targets', read === undefined ? `list ${list}` : `read ${read}`);
    return issues;
  }
  if (given.targets !== undefined) {
    if (
      (given.start_line !== undefined || given.end_line !== undefined) &&
      given.targets.length !== 1
    )
      refuse('targets', 'a line range requires exactly one target', false);
    return issues;
  }
  const view = viewOf(given);
  if (view === 'kinds' && filters(given))
    refuse('outline_view', 'filters apply to the index or parts view', false);
  if (given.source_of !== undefined && view !== 'parts')
    keep('outline_view', 'source_of applies to the parts view', false);
  if (
    (given.limit !== undefined || given.offset !== undefined) &&
    view !== 'index'
  )
    refuse('outline_view', 'pagination applies to the index view', false);
  if (given.offset !== undefined && given.limit === undefined)
    refuse('limit', 'offset requires limit', false);
  return issues;
}

/**
 * `read`: the granular read of one unit by name — the core tool's handler,
 * the server building the address; its answer is that tool's.
 */
function readUnit(
  context: HandlerContext,
  args: ElementsRead,
  read: NonNullable<ElementsRead['read']>,
) {
  const { version, start_line, end_line, detail } = args;
  const range = { version, start_line, end_line, detail };
  // A unit read by name names it (a read that names none takes none).
  const unit = args.unit_name ?? '';
  const module =
    args.object_type === 'FUNCTION_GROUP'
      ? {
          function_module_name: unit,
          function_group_name: args.object_name,
        }
      : {
          function_module_name: args.object_name,
          function_group_name: args.parent_name,
        };
  switch (read) {
    case 'CLASS_DEFINITION':
      return handleGetClassDefinition(context, {
        class_name: args.object_name,
        ...range,
      });
    case 'METHOD_DEFINITION':
      return handleGetMethodSignature(context, {
        class_name: args.object_name,
        method_name: unit,
        local_class: args.local_class,
        version,
        detail,
      });
    case 'METHOD_BODY':
      return handleGetMethodBody(context, {
        class_name: args.object_name,
        method_name: unit,
        local_class: args.local_class,
        ...range,
      });
    case 'MAIN_PROGRAM':
      return handleGetProgramMain(context, {
        program_name: args.object_name,
        ...range,
      });
    case 'EVENT_BODY':
      return handleGetEventBody(context, {
        program_name: args.object_name,
        event_name: unit,
        occurrence: args.occurrence,
        include: args.program_include,
        ...range,
      });
    case 'FORM_BODY':
      return handleGetFormBody(context, {
        program_name: args.object_name,
        form_name: unit,
        ...range,
      });
    case 'FUNCTION_MODULE_SIGNATURE':
      return handleGetFunctionModuleSignature(context, {
        ...module,
        version,
        detail,
      });
    case 'FUNCTION_MODULE_BODY':
      return handleGetFunctionModuleBody(context, { ...module, ...range });
  }
}

/** `list`: the unit names of an object, as its List tool answers them. */
function listUnits(
  context: HandlerContext,
  args: ElementsRead,
  list: NonNullable<ElementsRead['list']>,
) {
  const { version } = args;
  switch (list) {
    case 'METHODS':
      return handleListClassMethods(context, {
        class_name: args.object_name,
        version,
      });
    case 'EVENTS':
      return handleListProgramEvents(context, {
        program_name: args.object_name,
        version,
      });
    case 'FORMS':
      return handleListProgramForms(context, {
        program_name: args.object_name,
        version,
      });
  }
}

/** An outline or elements read: its unit, its list, its targets, or a view of its outline. */
export async function readElements(
  context: HandlerContext,
  args: ElementsRead,
) {
  const objectType = COMPACT_SOURCE_PART_ADT_TYPES[args.object_type];
  if (args.read !== undefined)
    return compactAnswer(
      await readUnit(context, args, args.read),
      'read',
      true,
    );
  if (args.list !== undefined)
    return compactAnswer(
      await listUnits(context, args, args.list),
      'list',
      true,
    );
  const identity = { object_name: args.object_name, version: args.version };
  if (args.targets !== undefined) {
    return compactAnswer(
      await handleGetSourcePart(context, {
        ...identity,
        object_type: objectType,
        function_group: args.parent_name,
        targets: args.targets,
        start_line: args.start_line,
        end_line: args.end_line,
        detail: args.detail,
      }),
      'targets',
      true,
    );
  }
  // A function module has no outline of its own (part outline does not
  // serve it, and its elements name targets, a read or a list).
  if (objectType === 'FUGR/FF') {
    return return_error(
      new Error('for a function module outline, browse its function group'),
    );
  }
  const outline = {
    ...identity,
    object_type: objectType,
    element_types: args.element_types,
    element_name: args.element_name,
    parent: args.element_parent,
  };
  const view = viewOf(args);
  const result = await (view === 'index'
    ? handleGetObjectOutline(
        context,
        { ...outline, detail: 'terse' },
        {
          limit: args.limit,
          offset: args.offset,
        },
      )
    : handleGetObjectOutline(context, {
        ...outline,
        source_of: args.source_of,
        view,
        detail: 'terse',
      }));
  return compactAnswer(result, view, true);
}
