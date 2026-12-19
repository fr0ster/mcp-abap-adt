import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * MoveTransportObjects — the transport organizer's *Move Objects*: entries
 * from one task to another (adt-clients 30.0.0, `moveObjects`).
 *
 * Addressed at the **source** task, with the **target** named in the
 * document; each entry is sent with its `position` in the source, read from
 * `ReadTransportObjects`, as for `RemoveTransportObject`. An entry named at
 * the position of another moves by its name (measured on premise,
 * 2026-12-19).
 *
 * **What the answer is worth.** Measured on premise (BASIS 816, 2026-10-12):
 * one and two entries per call answered `200` echoing them, and both tasks
 * read back with them moved. An echo is what `removeobject` answers too, for
 * an entry that went away and for one that never existed, so it is not
 * evidence: a re-read of both tasks is, and the answer below says so.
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

/**
 * One entry of `objects`, as a constant of its own: the tool docs are read
 * from this file as text, and a nested `default` inside the `objects`
 * property would be reported as the default of `objects` itself.
 */
export const MOVED_ENTRY = z.object({
  object_name: z.string().describe('Object name.'),
  object_type: z
    .string()
    .describe(
      'Object-directory type — CLAS, FUGR, TABL, DOMA — not an ADT type code like CLAS/OC.',
    ),
  position: z
    .string()
    .describe(
      "Position of the object's entry in the source task's object list.",
    ),
  pgmid: z
    .string()
    .default('R3TR')
    .optional()
    .describe("Program id. Defaults to R3TR, a workbench object's."),
});

export const TOOL_DEFINITION = {
  name: 'MoveTransportObjects',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    runParts({
      purpose: purpose(
        'Moves objects from one transport task to another, each at its position in the task it leaves.',
      ),
    }),
  ),
  inputSchema: z.object({
    transport_number: z
      .string()
      .describe('Number of the transport task that holds the entries.'),
    target_number: z
      .string()
      .describe('Number of the transport task the entries move to.'),
    objects: z
      .array(MOVED_ENTRY)
      .min(1)
      .describe(
        'The entries to move, at least one — each with object_name, object_type, position (in the source task) and an optional pgmid.',
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

type MoveTransportObjectsArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

const ENTRY_FIELDS = ['object_name', 'object_type', 'position'] as const;

/** The first missing or blank argument, in fixed words naming it; `undefined` when there is none. */
function missingArgument(args: MoveTransportObjectsArgs): string | undefined {
  for (const name of ['transport_number', 'target_number'] as const) {
    if (!stated(args?.[name])) return `${name} is required`;
  }
  if (!Array.isArray(args.objects)) return 'objects is required';
  if (args.objects.length === 0) return 'objects must hold at least one entry';
  for (const [index, entry] of args.objects.entries()) {
    for (const field of ENTRY_FIELDS) {
      const value = entry?.[field];
      if (!stated(value)) {
        return `objects[${index}].${field} is required`;
      }
    }
    const blank = blankOptional(entry, ['pgmid'], `objects[${index}].`);
    if (blank !== undefined) return blank;
  }
  return undefined;
}

export async function handleMoveTransportObjects(
  context: HandlerContext,
  args: MoveTransportObjectsArgs,
) {
  const { connection, logger } = context;

  const missing = missingArgument(args);
  if (missing) return return_error(missing);

  const detail = detailOf(args);

  // No `success`, for the reason `RemoveTransportObject` gives: the endpoint
  // echoes what it was sent, so the answer says the document was understood,
  // not that any entry changed task. `accepted`, and the re-read of both tasks
  // that settles it.
  const terseMove = () => transportMove(args);

  return answer(
    { tool: 'MoveTransportObjects', detail },
    () =>
      withAdtHeaders(context, 'request.moveObjects', (headers) =>
        createAdtClient(connection, logger)
          .getRequest(resultsFor(transportDocuments))
          .moveObjects(
            args.transport_number,
            args.target_number,
            args.objects.map((entry) => ({
              name: entry.object_name,
              type: entry.object_type,
              position: entry.position,
              ...(entry.pgmid ? { pgmid: entry.pgmid } : {}),
            })),
            { headers, analyse: analyseException },
          ),
      ),
    project(detail, terseMove),
  );
}

/** What a move answers: SAP took it, both tasks, each entry sent, and where to confirm it. */
export function transportMove(args: {
  readonly transport_number: string;
  readonly target_number: string;
  readonly objects: readonly {
    readonly object_name: string;
    readonly object_type: string;
    readonly position: string;
    readonly pgmid?: string | undefined;
  }[];
}) {
  return {
    accepted: true,
    transport_number: args.transport_number,
    target_number: args.target_number,
    objects: args.objects.map((entry) => ({
      object: `${entry.pgmid || 'R3TR'} ${entry.object_type} ${entry.object_name}`,
      position: entry.position,
    })),
    confirm_with: `ReadTransportObjects on ${args.transport_number} and on ${args.target_number} — this answer only echoes the entries it was sent, never that they moved.`,
  };
}
