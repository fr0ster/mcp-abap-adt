import {
  COMPACT_SOURCE_PART_ADT_TYPES,
  handlerGetPartialDefinitionFor,
  partialOutlineViewOf,
} from '@mcp-abap-adt/lib/compact-shared';
import { compactAnswer, type HandlerContext } from '@mcp-abap-adt/lib/handlers';
import {
  handleGetObjectOutline,
  handleGetSourcePart,
} from '@mcp-abap-adt/lib/handlers/read';
import { return_error } from '@mcp-abap-adt/lib/utils';
import type * as z from 'zod';

export const TOOL_DEFINITION = {
  name: 'HandlerGetPartial',
  available_in: ['onprem', 'cloud'] as const,
  ...handlerGetPartialDefinitionFor(),
} as const;

type PartialRead = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleHandlerGetPartial(
  context: HandlerContext,
  args: PartialRead,
) {
  const objectType = COMPACT_SOURCE_PART_ADT_TYPES[args.object_type];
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
    : handleGetObjectOutline(context, { ...outline, view, detail: 'terse' }));
  return compactAnswer(result, view, true);
}
