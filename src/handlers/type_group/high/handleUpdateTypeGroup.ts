import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * UpdateTypeGroup Handler - Write the Source of an Existing ABAP Type Group
 *
 * As `UpdateInclude`, through `withLock` — held for the whole write, released
 * on every path out: lock -> write -> unlock -> (activate). The type group
 * lists no check, so there is none (measured on S/4HANA 2025, 2026-11-09:
 * lock, the `PUT` of the source and unlock each `200`). On premise only. The
 * client is the on-premise one, so a connection declared otherwise is refused
 * `variant_not_served` before anything is sent.
 */

import { buildObjectUri, typeGroupDocuments } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createOnPremAdtClient } from '../../../lib/clients';
import { updateTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { judgedActivation } from '../../../lib/strategies/activationJudged';
import { detailOf } from '../../../lib/strategies/detail';
import { analyseLock } from '../../../lib/strategies/lockAnswer';
import { project, terseWrite } from '../../../lib/strategies/projections';
import type { AdtReading } from '../../../lib/strategies/reading';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { atStep } from '../../../lib/strategies/step';
import type { StepResponse } from '../../../lib/strategies/stepResponse';
import { carryCleanup, withLock } from '../../../lib/strategies/withLock';
import { return_error } from '../../../lib/utils';
import type { XmlRead } from '../../../lib/xml/tree';

export const TOOL_DEFINITION = {
  name: 'UpdateTypeGroup',
  available_in: ['onprem'] as const,
  description: updateTool({
    object: 'the source code of an existing ABAP type group',
    how: ', activating it when asked',
    transported: true,
  }),
  inputSchema: z.object({
    type_group_name: z
      .string()
      .describe('Type group name. The type group must already exist.'),
    source_code: z.string().describe('Complete ABAP source of the type group.'),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable packages.',
      ),
    activate: z
      .boolean()
      .optional()
      .describe('Activate the type group after the write. Default: false.'),
    ...DETAIL_SHAPE,
  }),
} as const;

/** What the caller sent: arguments from outside the type system, so a
 * required one may be absent and is refused below. */
type UpdateTypeGroupArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleUpdateTypeGroup(
  context: HandlerContext,
  args: UpdateTypeGroupArgs,
) {
  const { connection, logger } = context;

  if (!args.type_group_name) {
    return return_error(new Error('type_group_name is required'));
  }
  if (!args.source_code) {
    return return_error(new Error('source_code is required'));
  }

  const typeGroupName = args.type_group_name.toUpperCase();
  const source = args.source_code;
  const shouldActivate = args.activate === true;
  const detail = detailOf(args);

  return answer(
    { tool: 'UpdateTypeGroup', detail },
    async (): Promise<StepResponse<AdtReading<XmlRead>>> => {
      const obj = createOnPremAdtClient(connection, logger).getTypeGroup(
        resultsFor(typeGroupDocuments),
      );

      const written = await withLock(
        () => obj.lock({ typeGroupName }, { analyse: analyseLock }),
        (lockHandle) =>
          atStep('update', () =>
            withAdtHeaders(context, 'typeGroup.update', (headers) =>
              obj.update(
                { typeGroupName, transportRequest: args.transport_request },
                {
                  headers,
                  source,
                  lockHandle,
                  analyse: analyseException,
                },
              ),
            ),
          )(),
        (lockHandle) =>
          obj.unlock({ typeGroupName }, lockHandle, {
            analyse: analyseException,
          }),
        { type: 'TYPE_GROUP', name: typeGroupName },
      );

      if (!written.ok || !shouldActivate) return written;

      return carryCleanup(
        written,
        atStep('activate', () =>
          withAdtHeaders(context, 'typeGroup.activate', (headers) =>
            judgedActivation(
              context,
              [buildObjectUri(typeGroupName, 'TYPE/DG')],
              (analyse) =>
                obj.activate({ typeGroupName }, { headers, analyse }),
            ),
          ),
        ),
      );
    },
    project(detail, terseWrite),
  );
}
