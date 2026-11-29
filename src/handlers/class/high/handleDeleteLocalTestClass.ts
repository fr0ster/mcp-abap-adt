import * as z from 'zod';
import { deleteTool, purpose } from '../../../lib/description';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * DeleteLocalTestClass Handler - Empty a class's testclasses include
 *
 * Uses AdtClient.getLocalTestClass().{lock,update,unlock,activate} from
 * @mcp-abap-adt/adt-clients 19, through `withLock`. Same shape as
 * `DeleteLocalDefinitions` — see its own doc comment for the full reasoning:
 * `AdtLocalTestClass.delete()` is `update({...config, testClassCode: ''})`
 * under a different name, and the declared `ILocalTestClassContract` type
 * does not carry `delete` at all, so this calls `update()` with empty
 * source directly, under the class's own lock via `withLock`.
 */

import { buildObjectUri, classDocuments } from '@mcp-abap-adt/adt-clients';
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
  name: 'DeleteLocalTestClass',
  available_in: ['onprem', 'cloud'] as const,
  description: deleteTool({
    purpose: purpose(
      'Deletes the local test classes of an ABAP class, activating the class when asked.',
    ),
  }),
  inputSchema: z.object({
    class_name: z.string().describe('Parent class name.'),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number (required for transportable objects), not a task.',
      ),
    activate_on_delete: z
      .boolean()
      .default(false)
      .optional()
      .describe(
        'Activate parent class after deleting test class. Default: false',
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

type DeleteLocalTestClassArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleDeleteLocalTestClass(
  context: HandlerContext,
  args: DeleteLocalTestClassArgs,
) {
  const { connection, logger } = context;

  if (!args?.class_name) {
    return return_error(new Error('class_name is required'));
  }

  const className = args.class_name.toUpperCase();
  const shouldActivate = args.activate_on_delete === true;
  const detail = detailOf(args);

  return answer(
    { tool: 'DeleteLocalTestClass', detail },
    async (): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> => {
      const obj = createAdtClient(connection, logger).getLocalTestClass(
        resultsFor(classDocuments),
      );

      const deleted = await withLock(
        () => obj.lock({ className }, { analyse: analyseLock }),
        atStep('update', (lockHandle) =>
          withAdtHeaders(context, 'localTestClass.update', (headers) =>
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
