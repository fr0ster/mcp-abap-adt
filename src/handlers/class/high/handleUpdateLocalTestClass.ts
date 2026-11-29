import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * UpdateLocalTestClass Handler - Write a class's testclasses include
 *
 * Uses AdtClient.getLocalTestClass().{lock,update,unlock,activate} from
 * @mcp-abap-adt/adt-clients 19, through `withLock` — the lock is held for
 * the write and released on every path out.
 *
 * **This handler acquires its own lock.** `AdtLocalTestClass.update()`
 * itself "never takes a lock and never releases one" (its own doc comment)
 * — but the SAME accessor (`getLocalTestClass()`) also composes
 * `IAdtLockable`, delegating to the class's own lock
 * (`AdtClassMemberBase.lock()`: "This is the lock an include is written
 * under too: ADT locks `/oo/classes/{name}`... and the PUT that writes the
 * include carries the class's handle"). So this handler locks the class
 * itself, writes under that handle, and unlocks — the same shape every
 * already-migrated high-tier locked write in this repository uses — rather
 * than asking the caller for a lock handle it has no other way to obtain.
 * Fix round 1: a caller-supplied `lock_handle` param was tried here first
 * and reverted; adt-clients 19 moving a lock out of a member does not move
 * it onto the caller, it moves it onto this handler.
 *
 * **The source goes in `options`, not `config`.** The shipped `update()`
 * reads `options?.source ?? config.source`. Verified against
 * `AdtLocalTestClass.js`.
 *
 * Activation is restored: `activate()` is on the same accessor (delegating
 * to the class's own activate — "An include has no activation of its own —
 * activating the class publishes whatever its includes now contain"), run
 * after the lock is released, exactly as the pre-migration handler's
 * `activate_on_update` did.
 */

import { buildObjectUri, classDocuments } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { updateTool } from '../../../lib/description';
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
  name: 'UpdateLocalTestClass',
  available_in: ['onprem', 'cloud'] as const,
  description: updateTool({
    object: 'the local test classes of an existing ABAP class',
    how: ', activating the class when asked',
    transported: true,
  }),
  inputSchema: z.object({
    class_name: z.string().describe('Parent class name.'),
    test_class_code: z
      .string()
      .describe('Updated source code for the local test class.'),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number (required for transportable objects), not a task.',
      ),
    activate_on_update: z
      .boolean()
      .default(false)
      .optional()
      .describe(
        'Activate parent class after updating test class. Default: false',
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

type UpdateLocalTestClassArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleUpdateLocalTestClass(
  context: HandlerContext,
  args: UpdateLocalTestClassArgs,
) {
  const { connection, logger } = context;

  if (!args?.class_name) {
    return return_error(new Error('class_name is required'));
  }
  if (!args?.test_class_code) {
    return return_error(new Error('test_class_code is required'));
  }

  const className = args.class_name.toUpperCase();
  const shouldActivate = args.activate_on_update === true;
  const detail = detailOf(args);

  return answer(
    { tool: 'UpdateLocalTestClass', detail },
    async (): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> => {
      const obj = createAdtClient(connection, logger).getLocalTestClass(
        resultsFor(classDocuments),
      );

      const written = await withLock(
        () => obj.lock({ className }, { analyse: analyseLock }),
        atStep('update', (lockHandle) =>
          withAdtHeaders(context, 'localTestClass.update', (headers) =>
            obj.update(
              { className, transportRequest: args.transport_request },
              {
                headers,
                source: args.test_class_code,
                lockHandle,
                analyse: analyseException,
              },
            ),
          ),
        ),
        (lockHandle) =>
          obj.unlock({ className }, lockHandle, { analyse: analyseException }),
        { type: 'CLASS', name: className },
      );

      if (!written.ok || !shouldActivate) {
        return written;
      }

      return carryCleanup(
        written,
        atStep('activate', () =>
          withAdtHeaders(context, 'localTestClass.activate', (headers) =>
            judgedActivation(
              context,
              [buildObjectUri(className, 'CLAS/OC')],
              (analyse) => obj.activate({ className }, { headers, analyse }),
            ),
          ),
        ),
      );
    },
    project(detail, terseWrite),
  );
}
