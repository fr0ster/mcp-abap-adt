import { tableDocuments, wireItself } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import * as z from 'zod';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { readerParts, toolDescription } from '../../../lib/description';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { type ReadPart, readPartOf } from '../../../lib/handlers/readPart';
import {
  READ_VERSION_FIELD,
  type ReadVersion,
} from '../../../lib/handlers/readVersion';
import {
  answerSourceRead,
  rangeFields,
  SOURCE_RANGE_SHAPE,
  type SourceRangeArgs,
  sourceRangeOf,
} from '../../../lib/handlers/sourceRange';
import {
  answerSizeRead,
  READ_PART_SIZED_FIELD,
  sizeRefusal,
  sourceSegment,
} from '../../../lib/handlers/sourceSize';
import { readTableMetadata } from '../../../lib/strategies/metadataReads';
import type { AdtReading } from '../../../lib/strategies/reading';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'GetTable',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    readerParts({
      object: 'an ABAP database table',
      holding:
        'its source code, or its package, person responsible and description',
    }),
  ),
  inputSchema: z.object({
    table_name: requiredText('table_name is required').describe('Table name.'),
    part: READ_PART_SIZED_FIELD,
    version: READ_VERSION_FIELD,
    ...SOURCE_RANGE_SHAPE,
  }),
} as const;

type GetTableArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetTable(
  context: HandlerContext,
  args: GetTableArgs,
) {
  const { connection, logger } = context;
  const { table_name, version = 'active' } = args;

  const tableName = table_name.toUpperCase();
  const client = createAdtClient(connection, logger);
  const obj = client.getTable(resultsFor(tableDocuments));

  // part "size": the same one GET, answered as its size alone.
  if (args.part === 'size') {
    const sized = client.getTable({
      ...resultsFor(tableDocuments),
      source: wireItself,
    });
    return (
      sizeRefusal(context, args) ??
      answerSizeRead(
        { tool: 'GetTable', detail: 'terse' },
        {
          address: `/sap/bc/adt/ddic/tables/${sourceSegment(tableName)}/source/main`,
          version,
          fields: { table_name: tableName },
        },
        () => sized.read({ tableName }, version, { analyse: analyseException }),
      )
    );
  }
  const part = readPartOf(args.part);
  const range = sourceRangeOf(args, part);
  if (range instanceof Error) return return_error(range);

  // One request per call: the part asked for, and only it.
  if (part === 'metadata') {
    return answer(
      { tool: 'GetTable', detail: 'terse' },
      () => readTableMetadata(client, { tableName }, version),
      (metadata: AdtReading<string>) => ({
        success: true,
        table_name: tableName,
        part,
        metadata: metadata.raw,
      }),
    );
  }
  return answerSourceRead(
    { tool: 'GetTable', detail: 'terse' },
    range,
    () => obj.read({ tableName }, version, { analyse: analyseException }),
    (source, cut) => ({
      success: true,
      table_name: tableName,
      version,
      part,
      source,
      ...rangeFields(cut),
    }),
  );
}
