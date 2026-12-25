import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * ActivateAdobeFormLow Handler - Activate an Adobe form (`SFPF/5F`), on
 * premise
 *
 * One stateless activation POST, judged as every activation is
 * (`judgedActivation`): SAP's checklist messages are the answer — a form
 * whose data provider does not exist answers `activationExecuted="false"`
 * with `SWB_TOOL(004)` "Data Provider does not exist" (measured on premise,
 * 2026-12-25), one with no layout "Please upload layout and click
 * Save/Check". The client is the on-premise one, so a connection declared
 * otherwise is refused `variant_not_served` before anything is sent.
 * Registered as `ActivateAdobeForm`.
 */

import { adobeFormDocuments, buildObjectUri } from '@mcp-abap-adt/adt-clients';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createOnPremAdtClient } from '../../../lib/clients';
import { activateTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { judgedActivation } from '../../../lib/strategies/activationJudged';
import { detailOf } from '../../../lib/strategies/detail';
import { projectActivation } from '../../../lib/strategies/projections';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'ActivateAdobeFormLow',
  available_in: ['onprem'] as const,
  description: activateTool({
    tag: 'low-level',
    object: 'an Adobe form (SFPF/5F)',
    how: ', so its inactive version is in force',
  }),
  inputSchema: z.object({
    adobe_form_name: z.string().describe('Adobe form name.'),
    ...DETAIL_SHAPE,
  }),
} as const;

/** What the caller sent: arguments from outside the type system, so a
 * required one may be absent and is refused below. */
type ActivateAdobeFormArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleActivateAdobeForm(
  context: HandlerContext,
  args: ActivateAdobeFormArgs,
) {
  const { connection, logger } = context;

  if (!args.adobe_form_name) {
    return return_error(new Error('adobe_form_name is required'));
  }

  const adobeFormName = args.adobe_form_name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'ActivateAdobeFormLow', detail },
    () =>
      withAdtHeaders(context, 'adobeForm.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(adobeFormName, 'SFPF/5F')],
          (analyse) =>
            createOnPremAdtClient(connection, logger)
              .getAdobeForm(resultsFor(adobeFormDocuments))
              .activate({ adobeFormName }, { headers, analyse }),
        ),
      ),
    projectActivation(detail),
  );
}
