import * as z from 'zod';
import { createArguments } from '../../../lib/handlers/createArguments';
import { MASTER_LANGUAGE_DESCRIPTION } from '../../../lib/masterLanguage';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * CreateTypeGroup Handler - ABAP type group (`TYPE/DG`) creation via ADT
 *
 * One request, the create alone, as `CreateInclude`: `POST` to the type
 * groups collection with an `atypgr:abapTypeGroup` document. SAP creates it
 * inactive, with the source `TYPE-POOL <name>.` (measured on S/4HANA 2025,
 * 2026-11-09); its source is written by a later call. On premise only: ABAP
 * cloud refuses the create `403` EU/519 (`S_DEVELOP`, measured on the trial
 * 2026-11-28 and 2026-11-30). The client is the on-premise one, so a
 * connection declared otherwise is refused `variant_not_served` before
 * anything is sent.
 */

import { typeGroupDocuments } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createOnPremAdtClient } from '../../../lib/clients';
import { createTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { detailOf } from '../../../lib/strategies/detail';
import { project, terseWrite } from '../../../lib/strategies/projections';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';
import { validateTransportRequest } from '../../../utils/transportValidation.js';

export const TOOL_DEFINITION = {
  name: 'CreateTypeGroup',
  available_in: ['onprem'] as const,
  description: createTool({
    object: 'an ABAP type group',
    how: ', with its description; SAP writes its first statement into it',
    transported: true,
  }),
  inputSchema: createArguments('CreateTypeGroup', {
    type_group_name: z
      .string()
      .describe('Type group name, up to 5 characters.'),
    package_name: z.string().describe('Package name.'),
    description: z
      .string()
      .optional()
      .describe(
        'Type group description. If not provided, type_group_name is used.',
      ),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable packages.',
      ),
    master_language: z
      .string()
      .optional()
      .describe(MASTER_LANGUAGE_DESCRIPTION),
    ...DETAIL_SHAPE,
  }),
} as const;

/** What the caller sent: arguments from outside the type system, so a
 * required one may be absent and is refused below. */
type CreateTypeGroupArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleCreateTypeGroup(
  context: HandlerContext,
  args: CreateTypeGroupArgs,
) {
  const { connection, logger } = context;

  if (!args.type_group_name) {
    return return_error(new Error('type_group_name is required'));
  }
  if (!args.package_name) {
    return return_error(new Error('package_name is required'));
  }

  validateTransportRequest(args.package_name, args.transport_request);

  const typeGroupName = args.type_group_name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'CreateTypeGroup', detail },
    () =>
      withAdtHeaders(context, 'typeGroup.create', (headers) =>
        createOnPremAdtClient(connection, logger)
          .getTypeGroup(resultsFor(typeGroupDocuments))
          .create(
            {
              typeGroupName,
              description: args.description || typeGroupName,
              packageName: args.package_name,
              transportRequest: args.transport_request,
              masterLanguage: args.master_language,
            },
            { headers, analyse: analyseException },
          ),
      ),
    project(detail, terseWrite),
  );
}
