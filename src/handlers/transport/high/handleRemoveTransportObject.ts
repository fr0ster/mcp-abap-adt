import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * RemoveTransportObject — detach one object's entry from a request or task.
 *
 * **Why this exists.** Deleting an ABAP object does not free its name: the CTS
 * object-directory entry stays on the request that carried it, deliberately,
 * so that transporting the request deletes the object in the target system
 * too. Until the entry is detached, creating the same name again is refused
 * with `CTS_WBO_API 019` — **even passing that same request as the transport**
 * — and the ways out were releasing the whole request, shipping everything
 * else in it, or SE09 by hand. That is fr0ster/mcp-abap-adt#221.
 *
 * **Two things this tool cannot soften, both measured on an on-premise system
 * on 2026-09-21.**
 *
 * `position` is required and is what makes the call do anything: twenty-two
 * objects asked for by `pgmid`/`type`/`name` alone each answered `200` with
 * the usual echo document, and a re-read found all twenty-two still on the
 * task. `ReadTransportObjects` is where the number comes from. An object named
 * at the position of another answers `200` too and removes neither; an entry
 * keeps its position when one before it goes (both measured on premise,
 * 2026-12-19).
 *
 * And a `200` here is not evidence. The endpoint echoes whatever it was asked
 * about — for an entry that exists and for one that never did — so the answer
 * says the document was understood, not that anything went away.
 * `ReadTransportActionLog`, or a re-read of the objects, is what settles it,
 * and the answer below says so rather than reporting a success nobody
 * measured.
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
  name: 'RemoveTransportObject',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    runParts({
      purpose: purpose(
        "Removes a named object from a transport task, at its position among the task's objects.",
      ),
    }),
  ),
  inputSchema: z.object({
    transport_number: z
      .string()
      .describe('Number of the transport task that holds the entry.'),
    object_name: z.string().describe('Object name.'),
    object_type: z
      .string()
      .describe(
        'Object-directory type — CLAS, FUGR, TABL, DOMA — not an ADT type code like CLAS/OC.',
      ),
    position: z
      .string()
      .describe(
        "Position of the object's entry in the task's object list. SAP accepts a removal whose object and position match no entry and removes nothing: the task's objects read afterwards show the result.",
      ),
    pgmid: z
      .string()
      .default('R3TR')
      .optional()
      .describe("Program id. Defaults to R3TR, a workbench object's."),
    ...DETAIL_SHAPE,
  }),
} as const;

type RemoveTransportObjectArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleRemoveTransportObject(
  context: HandlerContext,
  args: RemoveTransportObjectArgs,
) {
  const { connection, logger } = context;

  for (const name of [
    'transport_number',
    'object_name',
    'object_type',
    'position',
  ] as const) {
    if (!stated(args?.[name])) {
      return return_error(new Error(`${name} is required`));
    }
  }

  const blank = blankOptional(args, ['pgmid']);
  if (blank !== undefined) return return_error(new Error(blank));

  const detail = detailOf(args);

  // **No `success` here, and that is the point of the tool.**
  //
  // Every other write in this repository says `success: true` because its
  // answer means the write happened. This one's does not: the endpoint echoes
  // the object it was asked about whether or not an entry went away — for an
  // entry that exists and for one that never did — so `success` beside
  // `accepted` would contradict itself, and a reader who stops at the first
  // field would skip the re-read that is the only thing establishing the
  // outcome. The field a caller finds instead is `accepted`, and next to it
  // the reading that settles the question.
  const terseRemoval = () => transportRemoval(args);

  return answer(
    { tool: 'RemoveTransportObject', detail },
    () =>
      withAdtHeaders(context, 'request.removeObject', (headers) =>
        createAdtClient(connection, logger)
          .getRequest(resultsFor(transportDocuments))
          .removeObject(
            args.transport_number,
            {
              name: args.object_name,
              type: args.object_type,
              position: args.position,
              ...(args.pgmid ? { pgmid: args.pgmid } : {}),
            },
            { headers, analyse: analyseException },
          ),
      ),
    project(detail, terseRemoval),
  );
}

/** What a removal answers: SAP took it, the task, the object and its position, and where to confirm it. */
export function transportRemoval(args: {
  readonly transport_number: string;
  readonly object_name: string;
  readonly object_type: string;
  readonly position: string;
  readonly pgmid?: string | undefined;
}) {
  return {
    accepted: true,
    removed: 'unknown',
    transport_number: args.transport_number,
    object: `${args.pgmid ?? 'R3TR'} ${args.object_type} ${args.object_name}`,
    position: args.position,
    confirm_with:
      'ReadTransportActionLog, or ReadTransportObjects on the same task — accepted says only that SAP understood the request, never that an entry went away: when the object and the position match no entry, SAP accepts it and removes nothing.',
  };
}
