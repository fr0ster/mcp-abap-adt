import { functionModuleDocuments, wireItself } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import * as z from 'zod';
import { answer, answerFailure } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import {
  purpose,
  sourceReader,
  toolDescription,
} from '../../../lib/description';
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
import {
  inCheckedGroupOn,
  inGroupStated,
  moduleGroupOf,
} from '../../../lib/strategies/functionModuleGroup';
import { readFunctionModuleMetadata } from '../../../lib/strategies/metadataReads';
import type { AdtReading } from '../../../lib/strategies/reading';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'GetFunctionModule',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    sourceReader({
      object: 'an ABAP function module',
      purpose: purpose(
        'Reads the current source code of an ABAP function module, BAPI and RFC-enabled ones too, with its parameter signature, or its metadata.',
      ),
      metadata: true,
    }),
  ),
  inputSchema: z.object({
    function_module_name: z.string().describe('Function module name.'),
    function_group_name: z
      .string()
      .optional()
      .describe(
        'Function group containing the function module. Optional: without it, the group the repository search names is read.',
      ),
    part: READ_PART_SIZED_FIELD,
    version: READ_VERSION_FIELD,
    ...SOURCE_RANGE_SHAPE,
  }),
} as const;

type GetFunctionModuleArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetFunctionModule(
  context: HandlerContext,
  args: GetFunctionModuleArgs,
) {
  const { connection, logger } = context;
  const {
    function_module_name,
    function_group_name,
    version = 'active',
  } = args;
  if (!function_module_name)
    return return_error(new Error('function_module_name is required'));
  // Without a group, the one SAP's repository search names (one search).
  const group = await moduleGroupOf(
    context,
    function_module_name,
    function_group_name,
  );
  if (!group.ok) return answerFailure(group.getError());
  const functionModuleName = function_module_name.toUpperCase();
  const functionGroupName = group.getResult().value;
  const client = createAdtClient(connection, logger);
  const obj = client.getFunctionModule(resultsFor(functionModuleDocuments));

  // part "size": the whole read's requests (the metadata naming the group,
  // then the source), answered as the source's size alone.
  if (args.part === 'size') {
    const refused = sizeRefusal(context, args);
    if (refused !== undefined) return refused;
    const sized = client.getFunctionModule({
      ...resultsFor(functionModuleDocuments),
      source: wireItself,
    });
    return answerSizeRead(
      { tool: 'GetFunctionModule', detail: 'terse' },
      {
        address: `/sap/bc/adt/functions/groups/${sourceSegment(functionGroupName)}/fmodules/${sourceSegment(functionModuleName)}/source/main`,
        version,
        fields: {
          function_module_name: functionModuleName,
          function_group_name: functionGroupName,
        },
      },
      () =>
        inCheckedGroupOn(
          client,
          functionGroupName,
          functionModuleName,
          () =>
            sized.read({ functionModuleName, functionGroupName }, version, {
              analyse: analyseException,
            }),
          version,
        ),
    );
  }
  const part = readPartOf(args.part);
  const range = sourceRangeOf(args, part);
  if (range instanceof Error) return return_error(range);

  // The metadata names the group holding the module, and SAP ignores the
  // group of the address (#2): the metadata read is the answer to part
  // "metadata", checked against the group given; part "source" reads it
  // first and the source only when the group holds the module.
  if (part === 'metadata') {
    return answer(
      { tool: 'GetFunctionModule', detail: 'terse' },
      async () =>
        inGroupStated(
          await readFunctionModuleMetadata(
            client,
            { functionModuleName, functionGroupName },
            version,
          ),
          functionGroupName,
          functionModuleName,
        ),
      (metadata: AdtReading<string>) => ({
        success: true,
        function_module_name: functionModuleName,
        function_group_name: functionGroupName,
        part,
        metadata: metadata.raw,
      }),
    );
  }
  return answerSourceRead(
    { tool: 'GetFunctionModule', detail: 'terse' },
    range,
    () =>
      inCheckedGroupOn(
        client,
        functionGroupName,
        functionModuleName,
        () =>
          obj.read({ functionModuleName, functionGroupName }, version, {
            analyse: analyseException,
          }),
        version,
      ),
    (source, cut) => ({
      success: true,
      function_module_name: functionModuleName,
      function_group_name: functionGroupName,
      version,
      part,
      source,
      ...rangeFields(cut),
    }),
  );
}
