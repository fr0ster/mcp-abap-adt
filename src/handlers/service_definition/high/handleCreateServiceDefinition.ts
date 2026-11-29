import * as z from 'zod';
import { createArguments } from '../../../lib/handlers/createArguments';
import { MASTER_LANGUAGE_DESCRIPTION } from '../../../lib/masterLanguage';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * CreateServiceDefinition Handler - ABAP Service Definition Creation via ADT API
 *
 * Uses AdtClient.getServiceDefinition().{create,lock,update,unlock,activate}
 * from @mcp-abap-adt/adt-clients 19.
 *
 * Workflow: create -> (write the body, under a lock, iff source_code is
 * given) -> (activate). `create` posts a metadata document only —
 * `AdtServiceDefinition.js`'s `create()` never reads `source` — so a
 * caller who passed `source_code` and got only the shell back would have an
 * object created and activated empty. This repository has fixed that exact
 * bug once already (`project_create_shell_update_writes_body`: "create()=
 * shell/initial-state only, update() writes body; a CreateX handler taking
 * `source_code` MUST call update() after create()"); the fix round 1 excuse
 * for dropping the write here — that a lock lifecycle was out of this
 * task's scope — is contradicted by this very file's siblings
 * (`UpdateLocalTestClass` and seven others), which take exactly that
 * lifecycle through the same accessor's own `lock`/`unlock`.
 *
 * **The source goes in `options`, not `config`.** The shipped `update()`
 * reads `options?.source` — `config.source` belongs to `check`
 * alone. Verified against `AdtServiceDefinition.js`.
 */

import {
  buildObjectUri,
  serviceDefinitionDocuments,
} from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { createTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { judgedActivation } from '../../../lib/strategies/activationJudged';
import { detailOf } from '../../../lib/strategies/detail';
import { analyseLock } from '../../../lib/strategies/lockAnswer';
import { project, terseWrite } from '../../../lib/strategies/projections';
import type { AdtReading } from '../../../lib/strategies/reading';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { atStep } from '../../../lib/strategies/step';
import { carryCleanup, withLock } from '../../../lib/strategies/withLock';
import { return_error } from '../../../lib/utils';
import type { XmlRead } from '../../../lib/xml/tree.js';
import { validateTransportRequest } from '../../../utils/transportValidation.js';

export const TOOL_DEFINITION = {
  name: 'CreateServiceDefinition',
  available_in: ['onprem', 'cloud'] as const,
  description: createTool({
    object: 'a service definition exposing CDS views as an OData service',
    how: ', with its source code when given, activating it when asked',
  }),
  inputSchema: createArguments('CreateServiceDefinition', {
    service_definition_name: z.string().describe('Service definition name.'),
    description: z
      .string()
      .optional()
      .describe(
        'Service definition description. If not provided, service_definition_name will be used.',
      ),
    package_name: z.string().describe('Package name'),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable packages.',
      ),
    source_code: z
      .string()
      .optional()
      .describe(
        'Service definition source code (optional). If not provided, a minimal template will be created.',
      ),
    activate: z
      .boolean()
      .optional()
      .describe('Activate service definition after creation. Default: true.'),
    master_language: z
      .string()
      .optional()
      .describe(MASTER_LANGUAGE_DESCRIPTION),
    ...DETAIL_SHAPE,
  }),
} as const;

type CreateServiceDefinitionArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleCreateServiceDefinition(
  context: HandlerContext,
  args: CreateServiceDefinitionArgs,
) {
  const { connection, logger } = context;

  if (!args?.service_definition_name) {
    return return_error(new Error('service_definition_name is required'));
  }
  if (!args?.package_name) {
    return return_error(new Error('package_name is required'));
  }

  validateTransportRequest(args.package_name, args.transport_request);

  const serviceDefinitionName = args.service_definition_name.toUpperCase();
  const shouldActivate = args.activate !== false;
  const detail = detailOf(args);

  return answer(
    { tool: 'CreateServiceDefinition', detail },
    async (): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> => {
      const obj = createAdtClient(connection, logger).getServiceDefinition(
        resultsFor(serviceDefinitionDocuments),
      );

      const created = await atStep('create', () =>
        withAdtHeaders(context, 'serviceDefinition.create', (headers) =>
          obj.create(
            {
              serviceDefinitionName,
              description: args.description || serviceDefinitionName,
              packageName: args.package_name.toUpperCase(),
              transportRequest: args.transport_request,
              masterLanguage: args.master_language,
            },
            { headers, analyse: analyseException },
          ),
        ),
      )();

      if (!created.ok) {
        return created;
      }

      // The shell was created empty. Write the body, under a lock this call
      // also releases, before any activation — an activated empty object is
      // the bug this write exists to avoid.
      let written: IAdtResponse<AdtReading<XmlRead>, IAdtError> = created;
      const sourceCode = args.source_code;
      if (sourceCode) {
        written = await withLock(
          () => obj.lock({ serviceDefinitionName }, { analyse: analyseLock }),
          atStep('update', (lockHandle) =>
            withAdtHeaders(context, 'serviceDefinition.update', (headers) =>
              obj.update(
                {
                  serviceDefinitionName,
                  transportRequest: args.transport_request,
                },
                {
                  headers,
                  source: sourceCode,
                  lockHandle,
                  analyse: analyseException,
                },
              ),
            ),
          ),
          (lockHandle) =>
            obj.unlock({ serviceDefinitionName }, lockHandle, {
              analyse: analyseException,
            }),
          { type: 'SERVICE_DEFINITION', name: serviceDefinitionName },
        );
      }

      if (!written.ok || !shouldActivate) {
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
