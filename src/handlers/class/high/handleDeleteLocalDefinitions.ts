import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * DeleteLocalDefinitions Handler - Empty a class's local definitions include
 *
 * Uses AdtClient.getLocalDefinitions().{lock,update,unlock,activate} from
 * @mcp-abap-adt/adt-clients 19, through `withLock`.
 *
 * **Calls `update()` with empty source, not `delete()`.** Two findings,
 * both confirmed against the shipped `.js`, not the `.d.ts`:
 *
 * 1. `ILocalDefinitionsContract` (what `getLocalDefinitions()` is declared to
 *    return) is not `IAdtDeletable` at all, and its own file's doc comment
 *    says why: "there is no resource to DELETE and none to ask about" — a
 *    class include has no deletion-service endpoint. `AdtLocalDefinitions`
 *    implements a `delete()` method regardless, but its body is exactly
 *    `return this.update({ ...config, definitionsCode: '' }, options)` — a
 *    convenience name for the empty write, not a different call. Calling
 *    `update()` with `source: ''` directly is the identical wire
 *    request, made through a method the declared type actually has.
 * 2. `update()` never locks itself. The same accessor composes
 *    `IAdtLockable`, delegating to the class's own lock, so this handler
 *    acquires it exactly as `UpdateLocalDefinitions` does, through
 *    `withLock`.
 *
 * `analyseException`, not `analyseDeletion`: the answer is a PUT result
 * (`updated` slot), not a `del:deletionResult`/`del:checkResponse` document,
 * so the deletion strategy has nothing to read here.
 */

import { buildObjectUri, classDocuments } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { deleteTool, purpose } from '../../../lib/description';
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
  name: 'DeleteLocalDefinitions',
  available_in: ['onprem', 'cloud'] as const,
  description: deleteTool({
    purpose: purpose(
      'Deletes the local definitions of an ABAP class, activating the class when asked.',
    ),
  }),
  inputSchema: z.object({
    class_name: z.string().describe('Parent class name.'),
    transport_request: z
      .string()
      .optional()
      .describe('Transport request number, not a task.'),
    activate_on_delete: z
      .boolean()
      .default(false)
      .optional()
      .describe('Activate parent class after deleting. Default: false'),
    ...DETAIL_SHAPE,
  }),
} as const;

type DeleteLocalDefinitionsArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleDeleteLocalDefinitions(
  context: HandlerContext,
  args: DeleteLocalDefinitionsArgs,
) {
  const { connection, logger } = context;

  if (!args?.class_name) {
    return return_error(new Error('class_name is required'));
  }

  const className = args.class_name.toUpperCase();
  const shouldActivate = args.activate_on_delete === true;
  const detail = detailOf(args);

  return answer(
    { tool: 'DeleteLocalDefinitions', detail },
    async (): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> => {
      const obj = createAdtClient(connection, logger).getLocalDefinitions(
        resultsFor(classDocuments),
      );

      const deleted = await withLock(
        () => obj.lock({ className }, { analyse: analyseLock }),
        atStep('update', (lockHandle) =>
          withAdtHeaders(context, 'localDefinitions.update', (headers) =>
            obj.update(
              { className, transportRequest: args.transport_request },
              { headers, source: '', lockHandle, analyse: analyseException },
            ),
          ),
        ),
        (lockHandle) =>
          obj.unlock({ className }, lockHandle, { analyse: analyseException }),
        { type: 'CLASS', name: className },
      );

      if (!deleted.ok || !shouldActivate) {
        return deleted;
      }

      return carryCleanup(
        deleted,
        atStep('activate', () =>
          withAdtHeaders(context, 'localDefinitions.activate', (headers) =>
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
