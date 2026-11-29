import * as z from 'zod';
import { purpose, toolDescription } from '../../../lib/description';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * UpdateFunctionInclude Handler - Write a function group include's source
 *
 * Uses AdtClient.getFunctionInclude().{lock,update,unlock,activate} from
 * @mcp-abap-adt/adt-clients 19, through `withLock`.
 *
 * **This handler acquires its own lock.** `IFunctionIncludeContract`
 * composes `IAdtLockable`, so `lock({functionGroupName, includeName})` and
 * `unlock(config, lockHandle)` are on the same accessor `update()` is
 * called through — verified against `AdtFunctionInclude.js`
 * (`lock()`/`unlock()` call `lockFunctionInclude`/`unlockFunctionInclude`
 * directly). Fix round 1: a caller-supplied `lock_handle` param was tried
 * here first and reverted — adt-clients 19 moving a lock out of a member
 * does not move it onto the caller, it moves it onto this handler.
 *
 * **The source goes in `options`, not `config`.** The shipped `update()`
 * reads `options?.source` — `config.source` belongs to `check`
 * alone.
 *
 * Activation is restored: `activate()` is on the same accessor and
 * activates the include itself (a resource of its own, unlike the class
 * Local* writes), run after the lock is released, exactly as the
 * pre-migration handler's `activate` did.
 */

import {
  buildObjectUri,
  functionIncludeDocuments,
} from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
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
import type { XmlRead } from '../../../lib/xml/tree';

export const TOOL_DEFINITION = {
  name: 'UpdateFunctionInclude',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    purpose: purpose(
      'Updates the source code of an existing include of an ABAP function group, activating it when asked.',
    ),
  }),
  inputSchema: z.object({
    function_group_name: z
      .string()
      .describe('Function group name containing the include.'),
    include_name: z
      .string()
      .describe('Include name. Include must already exist.'),
    source_code: z.string().describe('Complete ABAP include source code.'),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable includes.',
      ),
    activate: z
      .boolean()
      .default(false)
      .optional()
      .describe(
        'Activate the include after the source update. Default: false. Set true to make the updated source the active version immediately.',
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

type UpdateFunctionIncludeArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleUpdateFunctionInclude(
  context: HandlerContext,
  args: UpdateFunctionIncludeArgs,
) {
  const { connection, logger } = context;

  if (!args.function_group_name || args.function_group_name.length > 30) {
    return return_error(
      new Error(
        'Function group name is required and must not exceed 30 characters',
      ),
    );
  }
  if (!args.include_name) {
    return return_error(new Error('include_name is required'));
  }
  if (!args.source_code) {
    return return_error(new Error('source_code is required'));
  }

  const functionGroupName = args.function_group_name.toUpperCase();
  const includeName = args.include_name.toUpperCase();
  const shouldActivate = args.activate === true;
  const detail = detailOf(args);

  return answer(
    { tool: 'UpdateFunctionInclude', detail },
    async (): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> => {
      const obj = createAdtClient(connection, logger).getFunctionInclude(
        resultsFor(functionIncludeDocuments),
      );

      const written = await withLock(
        () =>
          obj.lock(
            { functionGroupName, includeName },
            { analyse: analyseLock },
          ),
        atStep('update', (lockHandle) =>
          withAdtHeaders(context, 'functionInclude.update', (headers) =>
            obj.update(
              {
                functionGroupName,
                includeName,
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
        (lockHandle) =>
          obj.unlock({ functionGroupName, includeName }, lockHandle, {
            analyse: analyseException,
          }),
        { type: 'FUNCTION_INCLUDE', name: includeName },
      );

      if (!written.ok || !shouldActivate) {
        return written;
      }

      return carryCleanup(
        written,
        atStep('activate', () =>
          withAdtHeaders(context, 'functionInclude.activate', (headers) =>
            judgedActivation(
              context,
              [buildObjectUri(includeName, 'FUGR/I', functionGroupName)],
              (analyse) =>
                obj.activate(
                  { functionGroupName, includeName },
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
