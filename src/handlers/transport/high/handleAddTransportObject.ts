import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * AddTransportObject — attach an existing object to a request or task.
 *
 * The other direction from `RemoveTransportObject`, and the way back from it:
 * an object whose entry was detached sits in no request at all, so nothing
 * transports it until one is attached again.
 *
 * **A refusal here is the server's verdict, not a state to check for first.**
 * Measured on an on-premise system, 2026-09-21: an object held by an unrelated
 * task is refused with `SCTS_ADT_MSG 009` and a longtext naming the holder —
 * *"There are no links to this request/task."* That is a third lock flavour,
 * distinct from the edit lock and from the request-versus-task one, and it is
 * read from the answer rather than guessed at beforehand.
 *
 * No `position`: an entry that does not exist yet has none. That asymmetry
 * with the removal is the wire's, not this tool's.
 */

import { transportDocuments } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { purpose, toolDescription } from '../../../lib/description';
import { runParts } from '../../../lib/description/runs';
import { blankOptional, stated } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { detailOf } from '../../../lib/strategies/detail';
import { project } from '../../../lib/strategies/projections';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'AddTransportObject',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    runParts({
      purpose: purpose(
        "Adds an existing ABAP object to a transport task, so it travels with the task's transport.",
      ),
    }),
  ),
  inputSchema: z.object({
    transport_number: z
      .string()
      .describe('Number of the transport task the object is added to.'),
    object_name: z.string().describe('Object name.'),
    object_type: z
      .string()
      .describe(
        'Object-directory type — CLAS, FUGR, TABL, DOMA — not an ADT type code like CLAS/OC.',
      ),
    pgmid: z
      .string()
      .default('R3TR')
      .optional()
      .describe("Program id. Defaults to R3TR, a workbench object's."),
    ...DETAIL_SHAPE,
  }),
} as const;

type AddTransportObjectArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleAddTransportObject(
  context: HandlerContext,
  args: AddTransportObjectArgs,
) {
  const { connection, logger } = context;

  for (const name of [
    'transport_number',
    'object_name',
    'object_type',
  ] as const) {
    if (!stated(args?.[name])) {
      return return_error(new Error(`${name} is required`));
    }
  }

  const blank = blankOptional(args, ['pgmid']);
  if (blank !== undefined) return return_error(new Error(blank));

  const detail = detailOf(args);

  // No `success`, for the reason `RemoveTransportObject` gives at length: the
  // answer is an echo of the request, not a report of what happened, and a
  // reader who stops at `success` would skip the re-read that establishes it.
  const terseAddition = () => transportAddition(args);

  return answer(
    { tool: 'AddTransportObject', detail },
    () =>
      withAdtHeaders(context, 'request.addObject', (headers) =>
        createAdtClient(connection, logger)
          .getRequest(resultsFor(transportDocuments))
          .addObject(
            args.transport_number,
            {
              name: args.object_name,
              type: args.object_type,
              ...(args.pgmid ? { pgmid: args.pgmid } : {}),
            },
            { headers, analyse: analyseException },
          ),
      ),
    project(detail, terseAddition),
  );
}

/** What an addition answers: SAP took it, the task and the object, and where to confirm it. */
export function transportAddition(args: {
  readonly transport_number: string;
  readonly object_name: string;
  readonly object_type: string;
  readonly pgmid?: string | undefined;
}) {
  return {
    accepted: true,
    added: 'unknown',
    transport_number: args.transport_number,
    object: `${args.pgmid ?? 'R3TR'} ${args.object_type} ${args.object_name}`,
    confirm_with:
      'ReadTransportObjects on the same task — this answer only says the request was understood, never that the object was attached.',
  };
}
