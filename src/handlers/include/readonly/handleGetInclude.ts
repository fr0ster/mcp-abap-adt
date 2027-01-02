import { includeDocuments, wireItself } from '@mcp-abap-adt/adt-clients';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import * as z from 'zod';
import { answer } from '../../../lib/answer';
import { adtClientOf, createAdtClient } from '../../../lib/clients';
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
import type { AnswerObject } from '../../../lib/json';
import { analyseException } from '../../../lib/readings';
import { readIncludeMetadata } from '../../../lib/strategies/metadataReads';
import type { AdtReading } from '../../../lib/strategies/reading';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';
import { resolveVersionedObject } from '../../common/readonly/resolveVersionedObject';
import { analyseVersionStatus } from '../../common/readonly/versionRefusal';
import { readThroughClass } from './classPoolInclude';
import {
  COMPACT_VERSION_TOOLS,
  CORE_VERSION_TOOLS,
  includeReadOrRefusal,
  type VersionTools,
} from './longIncludeName';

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
  tools: VersionTools,
) {
  const { connection, logger } = context;
  const { include_name, version } = args;
  const includeName = include_name.toUpperCase();
  // ADT refuses a name longer than 30 characters (`longIncludeName.ts`):
  // the include's version list then stands in, read through one resolver, or
  // its class where it is a class pool's (`classPoolInclude.ts`).
  const history = () =>
    resolveVersionedObject(
      adtClientOf(connection, logger),
      'include',
      includeName,
    );
  const mark: { beside: AnswerObject | undefined } = { beside: undefined };
  const orRefusal = <T>(
    read: () => Promise<IAdtResponse<T, IAdtError>>,
    readVersion: ReadVersion | undefined,
    as: (text: string) => T,
  ) =>
    includeReadOrRefusal(
      read,
      includeName,
      {
        listVersions: () =>
          history().getVersions({ analyse: (verdict) => verdict }),
        readContent: (contentUri) =>
          history().getVersionSource(contentUri, {
            analyse: analyseVersionStatus('version source'),
          }),
        readThroughClass: (pool, asked) =>
          readThroughClass(context, includeName, pool, asked),
        version: readVersion,
        as,
        mark,
      },
      tools,
    );
  const beside = () => mark.beside;

  // part "size": the same one GET, answered as its size alone.
  if (args.part === 'size') {
    const refused = sizeRefusal(context, args);
    if (refused !== undefined) return refused;
    logger?.info(`Fetching include: ${includeName}`);
    return answerSizeRead(
      { tool: 'GetInclude', detail: 'terse', beside },
      {
        address: `/sap/bc/adt/programs/includes/${sourceSegment(includeName)}/source/main`,
        version: version ?? 'active',
        fields: { include_name: includeName },
      },
      () =>
        orRefusal(
          () =>
            createAdtClient(connection, logger)
              .getInclude({
                ...resultsFor(includeDocuments),
                source: wireItself,
              })
              .read({ includeName }, version ?? 'active', {
                analyse: analyseException,
              }),
          version ?? 'active',
          versionWire,
        ),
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
      () =>
        orRefusal(
          () =>
            readIncludeMetadata(client, { includeName }, version ?? 'active'),
          undefined,
          versionReading,
        ),
      (metadata: AdtReading<string>) => ({
        success: true,
        include_name: includeName,
        part,
        metadata: metadata.raw,
      }),
    );
  }
  return answerSourceRead(
    { tool: 'GetInclude', detail: 'terse', beside },
    range,
    () =>
      orRefusal(
        () =>
          client
            .getInclude(resultsFor(includeDocuments))
            .read({ includeName }, version ?? 'active', {
              analyse: analyseException,
            }),
        version ?? 'active',
        versionReading,
      ),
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
  return readInclude(context, args, includePart, CORE_VERSION_TOOLS);
}

/**
 * Both parts as `GetProgram` answers them: the source too, as
 * `{ success, include_name, version, part: 'source', source }` (compact
 * `HandlerRead`), `version` present when the call gave one.
 */
export async function handleGetIncludePart(
  context: HandlerContext,
  args: GetIncludeArgs,
) {
  return readInclude(context, args, includePart, COMPACT_VERSION_TOOLS);
}

/** A version's content as a source read's reading. */
function versionReading(text: string): AdtReading<string> {
  return { value: text, raw: text, status: 200 };
}

/** A version's content as the source wire a size read measures (no ETag). */
function versionWire(text: string): IAdtWireResponse {
  return { data: text, status: 200, statusText: 'OK', headers: {} };
}

/** The source part as both families answer it. */
function includePart(
  includeName: string,
  version: ReadVersion | undefined,
  source: string,
  cut: SourceCut | undefined,
) {
  return {
    success: true,
    include_name: includeName,
    ...(version === undefined ? {} : { version }),
    part: 'source',
    source,
    ...rangeFields(cut),
  };
}
