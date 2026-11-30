import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * DeleteTypeGroup Handler - Delete an ABAP Type Group
 *
 * Through `withLock`: lock -> `DELETE` under the handle -> unlock (measured on
 * S/4HANA 2025, 2026-11-09: each `200`, the type group then read `404`).
 * SAP lists no deletion check for a type group, so there is none. On premise
 * only. The client is the on-premise one, so a connection declared otherwise
 * is refused `variant_not_served` before anything is sent.
 */

import { typeGroupDocuments } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createOnPremAdtClient } from '../../../lib/clients';
import { deleteTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { detailOf } from '../../../lib/strategies/detail';
import { analyseLock } from '../../../lib/strategies/lockAnswer';
import { project, terseWrite } from '../../../lib/strategies/projections';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { atStep } from '../../../lib/strategies/step';
import { withLock } from '../../../lib/strategies/withLock';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'DeleteTypeGroup',
  available_in: ['onprem'] as const,
  description: deleteTool({
    object: 'an ABAP type group',
    transported: true,
  }),
  inputSchema: z.object({
    type_group_name: z.string().describe('Type group name.'),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable objects. Optional for local objects.',
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

/** What the caller sent: arguments from outside the type system, so a
 * required one may be absent and is refused below. */
type DeleteTypeGroupArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleDeleteTypeGroup(
  context: HandlerContext,
  args: DeleteTypeGroupArgs,
) {
  const { connection, logger } = context;

  if (!args.type_group_name) {
    return return_error(new Error('type_group_name is required'));
  }

  const typeGroupName = args.type_group_name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'DeleteTypeGroup', detail },
    () => {
      const obj = createOnPremAdtClient(connection, logger).getTypeGroup(
        resultsFor(typeGroupDocuments),
      );
      return withLock(
        () => obj.lock({ typeGroupName }, { analyse: analyseLock }),
        (lockHandle) =>
          atStep('delete', () =>
            withAdtHeaders(context, 'typeGroup.delete', (headers) =>
              obj.delete(
                { typeGroupName, transportRequest: args.transport_request },
                { headers, lockHandle, analyse: analyseException },
              ),
            ),
          )(),
        (lockHandle) =>
          obj.unlock({ typeGroupName }, lockHandle, {
            analyse: analyseException,
          }),
        { type: 'TYPE_GROUP', name: typeGroupName },
      );
    },
    // SAP answers the DELETE with an empty `200` (measured): its status is
    // the answer.
    project(detail, terseWrite),
  );
}
