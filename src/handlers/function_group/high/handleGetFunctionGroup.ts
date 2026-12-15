import { functionGroupDocuments, wireItself } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import * as z from 'zod';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import {
  purpose,
  sourceReader,
  toolDescription,
} from '../../../lib/description';
import { requiredText } from '../../../lib/handlers/argumentRules';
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
import { readFunctionGroupMetadata } from '../../../lib/strategies/metadataReads';
import type { AdtReading } from '../../../lib/strategies/reading';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'GetFunctionGroup',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    sourceReader({
      object: 'an ABAP function group',
      purpose: purpose(
        "Reads the source of an ABAP function group — its main program, the function pool that includes the group's TOP and function-module includes — or its metadata.",
      ),
      metadata: true,
    }),
  ),
  inputSchema: z.object({
    function_group_name: requiredText(
      'function_group_name is required',
    ).describe('FunctionGroup name.'),
    part: READ_PART_SIZED_FIELD,
    version: READ_VERSION_FIELD,
    ...SOURCE_RANGE_SHAPE,
  }),
} as const;

type GetFunctionGroupArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetFunctionGroup(
  context: HandlerContext,
  args: GetFunctionGroupArgs,
) {
  const { connection, logger } = context;
  const { function_group_name, version = 'active' } = args;
  const functionGroupName = function_group_name.toUpperCase();
  const client = createAdtClient(connection, logger);
  const obj = client.getFunctionGroup(resultsFor(functionGroupDocuments));

  // part "size": the same one GET, answered as its size alone.
  if (args.part === 'size') {
    const sized = client.getFunctionGroup({
      ...resultsFor(functionGroupDocuments),
      source: wireItself,
    });
    return (
      sizeRefusal(context, args) ??
      answerSizeRead(
        { tool: 'GetFunctionGroup', detail: 'terse' },
        {
          address: `/sap/bc/adt/functions/groups/${sourceSegment(functionGroupName)}/source/main`,
          version,
          fields: { function_group_name: functionGroupName },
        },
        () =>
          sized.read({ functionGroupName }, version, {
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
      { tool: 'GetFunctionGroup', detail: 'terse' },
      () => readFunctionGroupMetadata(client, { functionGroupName }, version),
      (metadata: AdtReading<string>) => ({
        success: true,
        function_group_name: functionGroupName,
        part,
        metadata: metadata.raw,
      }),
    );
  }
  return answerSourceRead(
    { tool: 'GetFunctionGroup', detail: 'terse' },
    range,
    () =>
      obj.read({ functionGroupName }, version, { analyse: analyseException }),
    (source, cut) => ({
      success: true,
      function_group_name: functionGroupName,
      version,
      part,
      source,
      ...rangeFields(cut),
    }),
  );
}
