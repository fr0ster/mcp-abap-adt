import {
  functionIncludeDocuments,
  wireItself,
} from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import * as z from 'zod';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { sourceReader, toolDescription } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { readPartOf } from '../../../lib/handlers/readPart';
import { READ_VERSION_FIELD } from '../../../lib/handlers/readVersion';
import {
  answerSourceRead,
  rangeFields,
  SOURCE_RANGE_SHAPE,
  sourceRangeOf,
} from '../../../lib/handlers/sourceRange';
import {
  answerSizeRead,
  READ_PART_SIZED_FIELD,
  sizeRefusal,
  sourceSegment,
} from '../../../lib/handlers/sourceSize';
import { readFunctionIncludeMetadata } from '../../../lib/strategies/metadataReads';
import type { AdtReading } from '../../../lib/strategies/reading';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'GetFunctionInclude',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    sourceReader({
      object: 'an include of an ABAP function group',
      metadata: true,
    }),
  ),
  inputSchema: z.object({
    function_group_name: z
      .string()
      .describe('Function group containing the include.'),
    include_name: z.string().describe('Include name.'),
    part: READ_PART_SIZED_FIELD,
    version: READ_VERSION_FIELD,
    ...SOURCE_RANGE_SHAPE,
  }),
} as const;

type GetFunctionIncludeArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetFunctionInclude(
  context: HandlerContext,
  args: GetFunctionIncludeArgs,
) {
  const { connection, logger } = context;
  const { function_group_name, include_name, version = 'active' } = args;
  if (!function_group_name || !include_name)
    return return_error(
      new Error('function_group_name and include_name are required'),
    );

  const functionGroupName = function_group_name.toUpperCase();
  const includeName = include_name.toUpperCase();
  const client = createAdtClient(connection, logger);
  const obj = client.getFunctionInclude(resultsFor(functionIncludeDocuments));

  // part "size": the same one GET, answered as its size alone.
  if (args.part === 'size') {
    const sized = client.getFunctionInclude({
      ...resultsFor(functionIncludeDocuments),
      source: wireItself,
    });
    return (
      sizeRefusal(context, args) ??
      answerSizeRead(
        { tool: 'GetFunctionInclude', detail: 'terse' },
        {
          address: `/sap/bc/adt/functions/groups/${sourceSegment(functionGroupName)}/includes/${sourceSegment(includeName)}/source/main`,
          version,
          fields: {
            function_group_name: functionGroupName,
            include_name: includeName,
          },
        },
        () =>
          sized.read({ functionGroupName, includeName }, version, {
            analyse: analyseException,
          }),
      )
    );
  }
  const part = readPartOf(args.part);
  const range = sourceRangeOf(args, part);
  if (range instanceof Error) return return_error(range);

  // One request per call: the part asked for, and only it.
  if (part === 'metadata') {
    return answer(
      { tool: 'GetFunctionInclude', detail: 'terse' },
      () =>
        readFunctionIncludeMetadata(
          client,
          { functionGroupName, includeName },
          version,
        ),
      (metadata: AdtReading<string>) => ({
        success: true,
        function_group_name: functionGroupName,
        include_name: includeName,
        part,
        metadata: metadata.raw,
      }),
    );
  }
  return answerSourceRead(
    { tool: 'GetFunctionInclude', detail: 'terse' },
    range,
    () =>
      obj.read({ functionGroupName, includeName }, version, {
        analyse: analyseException,
      }),
    (source, cut) => ({
      success: true,
      function_group_name: functionGroupName,
      include_name: includeName,
      version,
      part,
      source,
      ...rangeFields(cut),
    }),
  );
}
