import { classDocuments, wireItself } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import * as z from 'zod';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { sourceReader, toolDescription } from '../../../lib/description';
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
import type { AdtReading } from '../../../lib/strategies/reading';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'GetBehaviorImplementation',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    sourceReader({
      object: 'a RAP behavior implementation class',
      metadata: true,
    }),
  ),
  inputSchema: z.object({
    behavior_implementation_name: requiredText(
      'behavior_implementation_name is required',
    ).describe('BehaviorImplementation name.'),
    part: READ_PART_SIZED_FIELD,
    version: READ_VERSION_FIELD,
    ...SOURCE_RANGE_SHAPE,
  }),
} as const;

type GetBehaviorImplementationArgs = z.output<
  typeof TOOL_DEFINITION.inputSchema
>;

export async function handleGetBehaviorImplementation(
  context: HandlerContext,
  args: GetBehaviorImplementationArgs,
) {
  const { connection, logger } = context;
  const { behavior_implementation_name, version = 'active' } = args;

  // A behavior implementation is a class (`getBehaviorImplementation` is
  // typed against `classDocuments`, the same shipped set `handleGetClass`
  // uses), and its config field is `className`.
  const behaviorImplementationName = behavior_implementation_name.toUpperCase();
  const obj = createAdtClient(connection, logger).getBehaviorImplementation(
    resultsFor(classDocuments),
  );

  // part "size": the same one GET, answered as its size alone.
  if (args.part === 'size') {
    const sized = createAdtClient(connection, logger).getBehaviorImplementation(
      { ...resultsFor(classDocuments), source: wireItself },
    );
    return (
      sizeRefusal(context, args) ??
      answerSizeRead(
        { tool: 'GetBehaviorImplementation', detail: 'terse' },
        {
          address: `/sap/bc/adt/oo/classes/${sourceSegment(behaviorImplementationName)}/source/main`,
          version,
          fields: { behavior_implementation_name: behaviorImplementationName },
        },
        () =>
          sized.read({ className: behaviorImplementationName }, version, {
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
      { tool: 'GetBehaviorImplementation', detail: 'terse' },
      () =>
        obj.readMetadata(
          { className: behaviorImplementationName },
          { version, analyse: analyseException },
        ),
      (metadata: AdtReading<string>) => ({
        success: true,
        behavior_implementation_name: behaviorImplementationName,
        part,
        metadata: metadata.raw,
      }),
    );
  }
  return answerSourceRead(
    { tool: 'GetBehaviorImplementation', detail: 'terse' },
    range,
    () =>
      obj.read({ className: behaviorImplementationName }, version, {
        analyse: analyseException,
      }),
    (source, cut) => ({
      success: true,
      behavior_implementation_name: behaviorImplementationName,
      version,
      part,
      source,
      ...rangeFields(cut),
    }),
  );
}
