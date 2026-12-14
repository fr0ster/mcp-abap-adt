import { includeDocuments, wireItself } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import * as z from 'zod';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { sourceReader, toolDescription } from '../../../lib/description';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { readPartOf } from '../../../lib/handlers/readPart';
import {
  READ_VERSION_FIELD_UNDEFAULTED,
  type ReadVersion,
} from '../../../lib/handlers/readVersion';
import {
  answerSourceRead,
  rangeFields,
  SOURCE_RANGE_SHAPE,
  type SourceCut,
  sourceRangeOf,
} from '../../../lib/handlers/sourceRange';
import {
  answerSizeRead,
  READ_PART_SIZED_FIELD,
  sizeRefusal,
  sourceSegment,
} from '../../../lib/handlers/sourceSize';
import { readIncludeMetadata } from '../../../lib/strategies/metadataReads';
import type { AdtReading } from '../../../lib/strategies/reading';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'GetInclude',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    sourceReader({
      object: 'an ABAP include',
      metadata: true,
    }),
  ),
  inputSchema: z.object({
    include_name: requiredText('Include name is required').describe(
      'Include name.',
    ),
    part: READ_PART_SIZED_FIELD,
    version: READ_VERSION_FIELD_UNDEFAULTED,
    ...SOURCE_RANGE_SHAPE,
  }),
} as const;

type GetIncludeArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** How a source read is answered: the read's text, with what was asked. */
type SourceAnswer<R> = (
  includeName: string,
  version: ReadVersion | undefined,
  source: string,
  cut: SourceCut | undefined,
) => R;

/**
 * The one request a call sends: the source or the metadata document, at
 * `version` (active when none is given), answered as `GetProgram` answers it, the source as
 * `sourceAnswer` makes it.
 */
async function readInclude<R>(
  context: HandlerContext,
  args: GetIncludeArgs,
  sourceAnswer: SourceAnswer<R>,
) {
  const { connection, logger } = context;
  const { include_name, version } = args;
  const includeName = include_name.toUpperCase();

  // part "size": the same one GET, answered as its size alone.
  if (args.part === 'size') {
    const refused = sizeRefusal(context, args);
    if (refused !== undefined) return refused;
    logger?.info(`Fetching include: ${includeName}`);
    return answerSizeRead(
      { tool: 'GetInclude', detail: 'terse' },
      {
        address: `/sap/bc/adt/programs/includes/${sourceSegment(includeName)}/source/main`,
        version: version ?? 'active',
        fields: { include_name: includeName },
      },
      () =>
        createAdtClient(connection, logger)
          .getInclude({ ...resultsFor(includeDocuments), source: wireItself })
          .read({ includeName }, version ?? 'active', {
            analyse: analyseException,
          }),
    );
  }
  const part = readPartOf(args.part);
  const range = sourceRangeOf(args, part);
  if (range instanceof Error) return return_error(range);

  logger?.info(`Fetching include: ${includeName}`);
  const client = createAdtClient(connection, logger);

  // One request per call: the part asked for, and only it. SAP's refusal is
  // the method's error as it is, a credential failure the chain's answer, a
  // throw of our own `client_threw`.
  if (part === 'metadata') {
    return answer(
      { tool: 'GetInclude', detail: 'terse' },
      () => readIncludeMetadata(client, { includeName }, version ?? 'active'),
      (metadata: AdtReading<string>) => ({
        success: true,
        include_name: includeName,
        part,
        metadata: metadata.raw,
      }),
    );
  }
  return answerSourceRead(
    { tool: 'GetInclude', detail: 'terse' },
    range,
    () =>
      client
        .getInclude(resultsFor(includeDocuments))
        .read({ includeName }, version ?? 'active', {
          analyse: analyseException,
        }),
    (source, cut) => sourceAnswer(includeName, version, source, cut),
  );
}

/**
 * `GetInclude`: both parts as `GetProgram` answers them — the source as
 * `{ success, include_name, version, part: 'source', source }`, the
 * metadata document as GetProgram's — so a script reads every source read
 * the same way.
 */
export async function handleGetInclude(
  context: HandlerContext,
  args: GetIncludeArgs,
) {
  return handleGetIncludePart(context, args);
}

/**
 * Both parts as `GetProgram` answers them: the source too, as
 * `{ success, include_name, version, part: 'source', source }` (compact
 * `HandlerGet`), `version` present when the call gave one.
 */
export async function handleGetIncludePart(
  context: HandlerContext,
  args: GetIncludeArgs,
) {
  return readInclude(context, args, (includeName, version, source, cut) => ({
    success: true,
    include_name: includeName,
    ...(version === undefined ? {} : { version }),
    part: 'source',
    source,
    ...rangeFields(cut),
  }));
}
