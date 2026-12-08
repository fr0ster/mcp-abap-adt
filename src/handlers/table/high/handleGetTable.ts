import { tableDocuments, wireItself } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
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
import {
  answerWithStructure,
  GetTableSchema,
  sourceReadProjection,
  withStructuredFailure,
} from '../../../lib/structuredAnswers';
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
  outputSchema: GetTableSchema,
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
  const target = { object_type: 'TABL/DT', object_name: tableName } satisfies {
    object_type: AdtTypeCode;
    object_name: string;
  };
  const address =
    '/sap/bc/adt/ddic/tables/' + sourceSegment(tableName) + '/source/main';
  const projection = sourceReadProjection(
    'TABL/DT',
    tableName,
    version,
    address,
  );
  const client = createAdtClient(connection, logger);
  const obj = client.getTable(resultsFor(tableDocuments));

  // part "size": the same one GET, answered as its size alone.
  if (args.part === 'size') {
    const sized = client.getTable({
      ...resultsFor(tableDocuments),
      source: wireItself,
    });
    return withStructuredFailure(
      await (sizeRefusal(context, args) ??
        answerSizeRead(
          { tool: 'GetTable', detail: 'terse' },
          {
            address,
            version,
            fields: { table_name: tableName },
          },
          () =>
            sized.read({ tableName }, version, { analyse: analyseException }),
          projection.size,
        )),
      target,
    );
  }
  const part = readPartOf(args.part);
  const range = sourceRangeOf(args, part);
  if (range instanceof Error)
    return withStructuredFailure(return_error(range), target);

  // One request per call: the part asked for, and only it.
  if (part === 'metadata') {
    return answerWithStructure(
      { tool: 'GetTable', detail: 'terse' },
      () => readTableMetadata(client, { tableName }, version),
      (metadata: AdtReading<string>) => ({
        success: true,
        table_name: tableName,
        part,
        metadata: metadata.raw,
      }),
      (metadata) => projection.metadata(metadata.raw),
      target,
    );
  }
  return withStructuredFailure(
    await answerSourceRead(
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
      projection.source,
    ),
    target,
  );
}
