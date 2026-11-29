import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * UpdateServiceDefinition Handler - Update Existing ABAP Service Definition Source
 *
 * Uses AdtClient.getServiceDefinition().{lock,update,check,unlock,activate}
 * from @mcp-abap-adt/adt-clients 19, through `withLock` — held for the
 * whole write, released on every path out.
 *
 * Workflow: lock -> update -> check -> unlock -> (activate). `check` ran
 * unconditionally between `update` and `unlock` in the pre-migration
 * handler too (a genuine, non-"already checked" refusal there stopped the
 * answer); it is restored here as a step of the `sequence` below.
 *
 * **The source goes in `options`, not `config`.** The shipped
 * `AdtServiceDefinition.update()` reads `options?.source` only and
 * passes `config.transportRequest` straight through — verified against the
 * compiled `AdtServiceDefinition.js`, not the declaration file.
 */

import {
  buildObjectUri,
  serviceDefinitionDocuments,
} from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer, unlessCredentialFailure } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { updateTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { judgedActivation } from '../../../lib/strategies/activationJudged';
import { detailOf } from '../../../lib/strategies/detail';
import { analyseLock } from '../../../lib/strategies/lockAnswer';
import { project, terseWrite } from '../../../lib/strategies/projections';
import type { AdtReading } from '../../../lib/strategies/reading';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { sequence } from '../../../lib/strategies/sequence';
import { atStep } from '../../../lib/strategies/step';
import { carryCleanup, withLock } from '../../../lib/strategies/withLock';
import { return_error } from '../../../lib/utils';
import type { XmlRead } from '../../../lib/xml/tree';

export const TOOL_DEFINITION = {
  name: 'UpdateServiceDefinition',
  available_in: ['onprem', 'cloud'] as const,
  description: updateTool({
    object: 'the source code of an existing service definition',
    how: ', activating it when asked',
    transported: true,
  }),
  inputSchema: z.object({
    service_definition_name: z
      .string()
      .describe('Service definition name. Must exist in the system.'),
    source_code: z
      .string()
      .describe('Complete service definition source code.'),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Optional if object is local or already in transport.',
      ),
    activate: z
      .boolean()
      .optional()
      .describe('Activate service definition after update. Default: true.'),
    ...DETAIL_SHAPE,
  }),
} as const;

type UpdateServiceDefinitionArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleUpdateServiceDefinition(
  context: HandlerContext,
  args: UpdateServiceDefinitionArgs,
) {
  const { connection, logger } = context;

  if (!args.service_definition_name || !args.source_code) {
    return return_error(
      new Error('service_definition_name and source_code are required'),
    );
  }

  const serviceDefinitionName = args.service_definition_name.toUpperCase();
  const shouldActivate = args.activate !== false;
  const detail = detailOf(args);

  return answer(
    { tool: 'UpdateServiceDefinition', detail },
    async (): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> => {
      const obj = createAdtClient(connection, logger).getServiceDefinition(
        resultsFor(serviceDefinitionDocuments),
      );

      const written = await withLock(
        () => obj.lock({ serviceDefinitionName }, { analyse: analyseLock }),
        (lockHandle): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> =>
          sequence(
            atStep('update', () =>
              withAdtHeaders(context, 'serviceDefinition.update', (headers) =>
                obj.update(
                  {
                    serviceDefinitionName,
                    transportRequest: args.transport_request,
                  },
                  {
                    headers,
                    source: args.source_code,
                    lockHandle,
                    analyse: analyseException,
                  },
                ),
              ),
            ),
            atStep('check', () =>
              withAdtHeaders(context, 'serviceDefinition.check', (headers) =>
                obj.check({ serviceDefinitionName }, undefined, {
                  headers,
                  analyse: analyseException,
                }),
              ),
            ),
          ),
        (lockHandle) =>
          obj.unlock({ serviceDefinitionName }, lockHandle, {
            analyse: analyseException,
          }),
        { type: 'SERVICE_DEFINITION', name: serviceDefinitionName },
      );

      if (!written.ok) {
        return written;
      }

      // Best-effort (a credential failure ends the call): wait for the write to be visible before activating.
      await obj
        .read({ serviceDefinitionName }, 'inactive', {
          withLongPolling: true,
          analyse: analyseException,
        })
        .catch(unlessCredentialFailure);

      if (!shouldActivate) {
        return written;
      }

      return carryCleanup(
        written,
        atStep('activate', () =>
          withAdtHeaders(context, 'serviceDefinition.activate', (headers) =>
            judgedActivation(
              context,
              [buildObjectUri(serviceDefinitionName, 'SRVD/SRV')],
              (analyse) =>
                obj.activate({ serviceDefinitionName }, { headers, analyse }),
            ),
          ),
        ),
      );
    },
    project(detail, terseWrite),
  );
}
