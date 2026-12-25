import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * DeleteAdobeForm Handler - Delete an Adobe form (`SFPF/5F`), on premise
 *
 * Through `withLock`: lock -> `DELETE` under the handle -> unlock (measured on
 * premise, 2026-12-25: the `DELETE` `200`, the form then read `404`). SAP
 * lists no deletion check for the form, so there is none. The client is the
 * on-premise one, so a connection declared otherwise is refused
 * `variant_not_served` before anything is sent.
 */

import { adobeFormDocuments } from '@mcp-abap-adt/adt-clients';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createOnPremAdtClient } from '../../../lib/clients';
import { deleteTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseException } from '../../../lib/readings';
import { detailOf } from '../../../lib/strategies/detail';
import { analyseLock } from '../../../lib/strategies/lockAnswer';
import { project, terseWrite } from '../../../lib/strategies/projections';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { atStep } from '../../../lib/strategies/step';
import { withLock } from '../../../lib/strategies/withLock';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'DeleteAdobeForm',
  available_in: ['onprem'] as const,
  description: deleteTool({
    object: 'an Adobe form (SFPF/5F)',
    transported: true,
  }),
  inputSchema: z.object({
    adobe_form_name: z.string().describe('Adobe form name.'),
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
type DeleteAdobeFormArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleDeleteAdobeForm(
  context: HandlerContext,
  args: DeleteAdobeFormArgs,
) {
  const { connection, logger } = context;

  if (!args.adobe_form_name) {
    return return_error(new Error('adobe_form_name is required'));
  }

  const adobeFormName = args.adobe_form_name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'DeleteAdobeForm', detail },
    () => {
      const form = createOnPremAdtClient(connection, logger).getAdobeForm(
        resultsFor(adobeFormDocuments),
      );
      return withLock(
        () => form.lock({ adobeFormName }, { analyse: analyseLock }),
        (lockHandle) =>
          atStep('delete', () =>
            withAdtHeaders(context, 'adobeForm.delete', (headers) =>
              form.delete(
                { adobeFormName, transportRequest: args.transport_request },
                { headers, lockHandle, analyse: analyseException },
              ),
            ),
          )(),
        (lockHandle) =>
          form.unlock({ adobeFormName }, lockHandle, {
            analyse: analyseException,
          }),
        { type: 'ADOBE_FORM', name: adobeFormName },
      );
    },
    project(detail, terseWrite),
  );
}
