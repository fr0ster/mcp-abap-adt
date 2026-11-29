import { typeGroupDocuments } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import * as z from 'zod';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { sourceReader, toolDescription } from '../../../lib/description';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { READ_PART_FIELD, readPartOf } from '../../../lib/handlers/readPart';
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
import { readTypeGroupMetadata } from '../../../lib/strategies/metadataReads';
import type { AdtReading } from '../../../lib/strategies/reading';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'GetTypeGroup',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    sourceReader({
      object: 'an ABAP type group',
      metadata: true,
    }),
  ),
  inputSchema: z.object({
    type_group_name: requiredText('Type group name is required').describe(
      'Type group name, up to 5 characters.',
    ),
    part: READ_PART_FIELD,
    version: READ_VERSION_FIELD_UNDEFAULTED,
    ...SOURCE_RANGE_SHAPE,
  }),
} as const;

type GetTypeGroupArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** How a source read is answered: the read's text, with what was asked. */
type SourceAnswer<R> = (
  typeGroupName: string,
  version: ReadVersion | undefined,
  source: string,
  cut: SourceCut | undefined,
) => R;

/**
 * The one request a call sends: the source or the metadata document, at
 * `version` (active when none is given), answered as `GetProgram` answers it, the source as
 * `sourceAnswer` makes it.
 */
async function readTypeGroup<R>(
  context: HandlerContext,
  args: GetTypeGroupArgs,
  sourceAnswer: SourceAnswer<R>,
) {
  const { connection, logger } = context;
  const { type_group_name, version } = args;
  const part = readPartOf(args.part);
  const range = sourceRangeOf(args, part);
  if (range instanceof Error) return return_error(range);

  const typeGroupName = type_group_name.toUpperCase();
  logger?.info(`Fetching type group: ${typeGroupName}`);
  const client = createAdtClient(connection, logger);

  // One request per call: the part asked for, and only it. SAP's refusal is
  // the method's error as it is, a credential failure the chain's answer, a
  // throw of our own `client_threw`.
  if (part === 'metadata') {
    return answer(
      { tool: 'GetTypeGroup', detail: 'terse' },
      () =>
        readTypeGroupMetadata(client, { typeGroupName }, version ?? 'active'),
      (metadata: AdtReading<string>) => ({
        success: true,
        type_group_name: typeGroupName,
        part,
        metadata: metadata.raw,
      }),
    );
  }
  return answerSourceRead(
    { tool: 'GetTypeGroup', detail: 'terse' },
    range,
    () =>
      client
        .getTypeGroup(resultsFor(typeGroupDocuments))
        .read({ typeGroupName }, version ?? 'active', {
          analyse: analyseException,
        }),
    (source, cut) => sourceAnswer(typeGroupName, version, source, cut),
  );
}

/**
 * `GetTypeGroup`: the source as the text SAP sent, the metadata document as
 * `GetProgram` answers it. Both kinds serve both reads (measured on S/4HANA
 * 2025 and on ABAP cloud: adt-clients' corpus `type-group-reads-*`).
 */
export async function handleGetTypeGroup(
  context: HandlerContext,
  args: GetTypeGroupArgs,
) {
  return readTypeGroup(context, args, (_name, _version, source) => source);
}

/**
 * Both parts as `GetProgram` answers them: the source too, as
 * `{ success, type_group_name, version, part: 'source', source }` (compact
 * `HandlerGet`), `version` present when the call gave one.
 */
export async function handleGetTypeGroupPart(
  context: HandlerContext,
  args: GetTypeGroupArgs,
) {
  return readTypeGroup(
    context,
    args,
    (typeGroupName, version, source, cut) => ({
      success: true,
      type_group_name: typeGroupName,
      ...(version === undefined ? {} : { version }),
      part: 'source',
      source,
      ...rangeFields(cut),
    }),
  );
}
