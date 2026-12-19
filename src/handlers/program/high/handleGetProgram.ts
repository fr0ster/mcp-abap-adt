import { programDocuments, wireItself } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import * as z from 'zod';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import {
  programIncludes,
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
import { readProgramMetadata } from '../../../lib/strategies/metadataReads';
import type { AdtReading } from '../../../lib/strategies/reading';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'GetProgram',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    sourceReader({
      object: 'an ABAP program or report',
      purpose: purpose(
        "Reads the current source code of an ABAP program or report, on ABAP Cloud one of SAP's standard programs, or its metadata.",
      ),
      metadata: true,
      notes: [programIncludes],
    }),
  ),
  inputSchema: z.object({
    program_name: requiredText('program_name is required').describe(
      'Program name.',
    ),
    part: READ_PART_SIZED_FIELD,
    version: READ_VERSION_FIELD,
    ...SOURCE_RANGE_SHAPE,
  }),
} as const;

type GetProgramArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetProgram(
  context: HandlerContext,
  args: GetProgramArgs,
) {
  const { connection, logger } = context;
  const { program_name, version = 'active' } = args;

  const programName = program_name.toUpperCase();
  const client = createAdtClient(connection, logger);
  const obj = client.getProgram(resultsFor(programDocuments));

  // part "size": the same one GET, answered as its size alone.
  if (args.part === 'size') {
    const sized = client.getProgram({
      ...resultsFor(programDocuments),
      source: wireItself,
    });
    return (
      sizeRefusal(context, args) ??
      answerSizeRead(
        { tool: 'GetProgram', detail: 'terse' },
        {
          address: `/sap/bc/adt/programs/programs/${sourceSegment(programName)}/source/main`,
          version,
          fields: { program_name: programName },
        },
        () =>
          sized.read({ programName }, version, { analyse: analyseException }),
      )
    );
  }
  const part = readPartOf(args.part);
  const range = sourceRangeOf(args, part);
  if (range instanceof Error) return return_error(range);

  // One request per call: the part asked for, and only it.
  if (part === 'metadata') {
    return answer(
      { tool: 'GetProgram', detail: 'terse' },
      () => readProgramMetadata(client, { programName }, version),
      (metadata: AdtReading<string>) => ({
        success: true,
        program_name: programName,
        part,
        metadata: metadata.raw,
      }),
    );
  }
  return answerSourceRead(
    { tool: 'GetProgram', detail: 'terse' },
    range,
    () => obj.read({ programName }, version, { analyse: analyseException }),
    (source, cut) => ({
      success: true,
      program_name: programName,
      version,
      part,
      source,
      ...rangeFields(cut),
    }),
  );
}
