import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * UpdateFunctionModule Handler - Update Existing ABAP Function Module Source Code
 *
 * Uses AdtClient.getFunctionModule().{lock,update,check,unlock,activate}
 * from @mcp-abap-adt/adt-clients 19, through `withLock` — held for the
 * whole write, released on every path out.
 *
 * Workflow: lock -> update -> check -> unlock -> (wait for the write to be
 * visible) -> (activate). The pre-migration handler ran `check`
 * unconditionally between `update` and `unlock` (outside any
 * `safeCheckOperation` swallow — a refusal there stopped the answer); it is
 * restored here as a step of the `sequence` below rather than a bare
 * uncaught call. The wait between `unlock` and `activate` is the
 * pre-migration handler's long-polling `read({withLongPolling: true})`,
 * discarded for its result but not for what it does — see
 * `handleUpdateDomain.ts` (high) for the live incident this guards against.
 *
 * **The source goes through `options.source`.** See
 * `UpdateFunctionModuleLow`.
 */

import {
  buildObjectUri,
  functionModuleDocuments,
} from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import {
  answer,
  answerFailure,
  unlessCredentialFailure,
} from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { updateTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { judgedActivation } from '../../../lib/strategies/activationJudged';
import { detailOf } from '../../../lib/strategies/detail';
import {
  checkFunctionModuleGroup,
  withFunctionGroupName,
} from '../../../lib/strategies/functionModuleGroup';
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
  name: 'UpdateFunctionModule',
  available_in: ['onprem', 'cloud'] as const,
  description: updateTool({
    object:
      'the source code of an existing ABAP function module in its function group',
    how: ', activating it when asked',
    transported: true,
  }),
  inputSchema: z.object({
    function_group_name: z
      .string()
      .optional()
      .describe(
        'Function group name containing the function module. Optional: without it, the group the repository search names.',
      ),
    function_module_name: z
      .string()
      .describe('Function module name. Function module must already exist.'),
    source_code: z
      .string()
      .describe(
        'Complete ABAP function module source code, from FUNCTION to ENDFUNCTION.',
      ),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable function modules.',
      ),
    activate: z
      .boolean()
      .optional()
      .describe(
        'Activate function module after source update. Default: false. Set to true to activate immediately.',
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

type UpdateFunctionModuleArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleUpdateFunctionModule(
  context: HandlerContext,
  given: UpdateFunctionModuleArgs,
) {
  // Without a group, the one SAP's repository search names (one search).
  const grouped = await withFunctionGroupName(
    context,
    given,
    given.function_module_name,
  );
  if (!grouped.ok) return answerFailure(grouped.getError());
  const args = grouped.getResult().value;
  const { connection, logger } = context;

  if (!args.function_module_name || args.function_module_name.length > 30) {
    return return_error(
      new Error(
        'Function module name is required and must not exceed 30 characters',
      ),
    );
  }
  if (!args.function_group_name || args.function_group_name.length > 30) {
    return return_error(
      new Error(
        'Function group name is required and must not exceed 30 characters',
      ),
    );
  }
  if (!args.source_code) {
    return return_error(new Error('Source code is required'));
  }

  const functionGroupName = args.function_group_name.toUpperCase();
  const functionModuleName = args.function_module_name.toUpperCase();
  const shouldActivate = args.activate === true;
  const detail = detailOf(args);

  return answer(
    { tool: 'UpdateFunctionModule', detail },
    async (): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> => {
      const obj = createAdtClient(connection, logger).getFunctionModule(
        resultsFor(functionModuleDocuments),
      );

      // SAP ignores the group of the address (#2): the module's metadata
      // names the group holding it, read before the lock.
      const checked = await checkFunctionModuleGroup(
        context,
        functionGroupName,
        functionModuleName,
      );
      if (!checked.ok) return checked;

      const written = await withLock(
        () =>
          obj.lock(
            { functionModuleName, functionGroupName },
            { analyse: analyseLock },
          ),
        (lockHandle): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> =>
          sequence(
            atStep('update', () =>
              withAdtHeaders(context, 'functionModule.update', (headers) =>
                obj.update(
                  {
                    functionModuleName,
                    functionGroupName,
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
              withAdtHeaders(context, 'functionModule.check', (headers) =>
                obj.check(
                  { functionModuleName, functionGroupName },
                  undefined,
                  { headers, analyse: analyseException },
                ),
              ),
            ),
          ),
        (lockHandle) =>
          obj.unlock({ functionModuleName, functionGroupName }, lockHandle, {
            analyse: analyseException,
          }),
        { type: 'FUNCTION_MODULE', name: functionModuleName },
      );

      if (!written.ok) {
        return written;
      }

      // Best-effort (a credential failure ends the call): wait for the write to be visible before activating.
      await obj
        .read({ functionModuleName, functionGroupName }, 'inactive', {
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
          withAdtHeaders(context, 'functionModule.activate', (headers) =>
            judgedActivation(
              context,
              [
                buildObjectUri(
                  functionModuleName,
                  'FUGR/FF',
                  functionGroupName,
                ),
              ],
              (analyse) =>
                obj.activate(
                  { functionModuleName, functionGroupName },
                  { headers, analyse },
                ),
            ),
          ),
        ),
      );
    },
    project(detail, terseWrite),
  );
}
