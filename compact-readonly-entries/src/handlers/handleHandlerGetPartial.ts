import {
  COMPACT_SOURCE_PART_ADT_TYPES,
  handlerGetPartialDefinitionFor,
  partialOutlineViewOf,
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
import type * as z from 'zod';

export const TOOL_DEFINITION = {
  name: 'HandlerGetPartial',
  available_in: ['onprem', 'cloud'] as const,
  ...handlerGetPartialDefinitionFor(),
} as const;

type PartialRead = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** The name a read takes: given, or the schema refused the call. */
function nameOf(args: PartialRead): string {
  return args.name ?? '';
}

/**
 * `read`: the granular read of one unit by name — the core tool's handler,
 * the server building the address; its answer is that tool's.
 */
function readUnit(
  context: HandlerContext,
  args: PartialRead,
  read: NonNullable<PartialRead['read']>,
) {
  const { version, start_line, end_line, detail } = args;
  const range = { version, start_line, end_line, detail };
  const module =
    args.object_type === 'FUNCTION_GROUP'
      ? {
          function_module_name: nameOf(args),
          function_group_name: args.object_name,
        }
      : {
          function_module_name: args.object_name,
          function_group_name: args.function_group_name,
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
        method_name: nameOf(args),
        local_class: args.local_class,
        version,
        detail,
      });
    case 'METHOD_BODY':
      return handleGetMethodBody(context, {
        class_name: args.object_name,
        method_name: nameOf(args),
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
        event_name: nameOf(args),
        occurrence: args.occurrence,
        include: args.include,
        ...range,
      });
    case 'FORM_BODY':
      return handleGetFormBody(context, {
        program_name: args.object_name,
        form_name: nameOf(args),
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
  args: PartialRead,
  list: NonNullable<PartialRead['list']>,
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

export async function handleHandlerGetPartial(
  context: HandlerContext,
  args: PartialRead,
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
        function_group: args.function_group_name,
        targets: args.targets,
        start_line: args.start_line,
        end_line: args.end_line,
        detail: args.detail,
      }),
      'targets',
      true,
    );
  }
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
    parent: args.parent,
  };
  const view = partialOutlineViewOf(args);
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
