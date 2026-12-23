import { classDocuments, wireItself } from '@mcp-abap-adt/adt-clients';
import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import { createAdtClient } from '../../../lib/clients';
import {
  classLocalIncludes,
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
import { analyseException } from '../../../lib/readings';
import { readClassMetadata } from '../../../lib/strategies/metadataReads';
import type { AdtReading } from '../../../lib/strategies/reading';
import { resultsFor } from '../../../lib/strategies/resultSets';
import {
  answerWithStructure,
  GetClassSchema,
  sourceReadProjection,
  withStructuredFailure,
} from '../../../lib/structuredAnswers';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'GetClass',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    sourceReader({
      object: 'an ABAP class',
      metadata: true,
      notes: [classLocalIncludes],
    }),
  ),
  outputSchema: GetClassSchema,
  inputSchema: z.object({
    class_name: requiredText('class_name is required').describe('Class name.'),
    part: READ_PART_SIZED_FIELD,
    version: READ_VERSION_FIELD,
    ...SOURCE_RANGE_SHAPE,
  }),
} as const;

type GetClassArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetClass(
  context: HandlerContext,
  args: GetClassArgs,
) {
  const { connection, logger } = context;
  const { class_name, version = 'active' } = args;

  const className = class_name.toUpperCase();
  const target = { object_type: 'CLAS/OC', object_name: className } satisfies {
    object_type: AdtTypeCode;
    object_name: string;
  };
  const address =
    '/sap/bc/adt/oo/classes/' + sourceSegment(className) + '/source/main';
  const projection = sourceReadProjection(
    'CLAS/OC',
    className,
    version,
    address,
  );
  const client = createAdtClient(connection, logger);
  const obj = client.getClass(resultsFor(classDocuments));

  // part "size": the same one GET, answered as its size alone.
  if (args.part === 'size') {
    const sized = client.getClass({
      ...resultsFor(classDocuments),
      source: wireItself,
    });
    return withStructuredFailure(
      await (sizeRefusal(context, args) ??
        answerSizeRead(
          { tool: 'GetClass', detail: 'terse' },
          {
            address,
            version,
            fields: { class_name: className },
          },
          () =>
            sized.read({ className }, version, { analyse: analyseException }),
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
      { tool: 'GetClass', detail: 'terse' },
      () =>
        readClassMetadata(
          client,
          { className },
          version,
          context.adtHeaders?.classType(),
        ),
      (metadata: AdtReading<string>) => ({
        success: true,
        class_name: className,
        part,
        metadata: metadata.raw,
      }),
      (metadata) => projection.metadata(metadata.raw),
      target,
    );
  }
  return withStructuredFailure(
    await answerSourceRead(
      { tool: 'GetClass', detail: 'terse' },
      range,
      () => obj.read({ className }, version, { analyse: analyseException }),
      (source, cut) => ({
        success: true,
        class_name: className,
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
