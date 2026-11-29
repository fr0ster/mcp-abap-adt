import * as z from 'zod';
import { updateTool } from '../../../lib/description';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * UpdateInterface Handler - Update existing ABAP Interface source code
 *
 * Uses AdtClient.getInterface().{lock,check,update,unlock,activate} from
 * @mcp-abap-adt/adt-clients 19, through `withLock` — held for the whole
 * write, released on every path out.
 *
 * Workflow: lock -> (check, iff activating) -> update -> unlock ->
 * (activate). The pre-write check gates the write exactly as the
 * pre-migration handler did — only when `activate` is true. The
 * pre-migration handler's *post*-unlock check is gone: its own `catch`
 * never rethrew, so it could never have changed the answer.
 *
 * **The source goes in `options` for `update`, `config` for `check`.** See
 * `UpdateInterfaceLow` for `update` — the shipped `AdtInterface.update()`
 * reads `options?.source` only; `AdtInterface.check()` reads
 * `config.source`.
 */

import { buildObjectUri, interfaceDocuments } from '@mcp-abap-adt/adt-clients';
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
import { sequence } from '../../../lib/strategies/sequence';
import { atStep } from '../../../lib/strategies/step';
import { carryCleanup, withLock } from '../../../lib/strategies/withLock';
import { return_error } from '../../../lib/utils';
import type { XmlRead } from '../../../lib/xml/tree';

export const TOOL_DEFINITION = {
  name: 'UpdateInterface',
  available_in: ['onprem', 'cloud'] as const,
  description: updateTool({
    object: 'the source code of an existing ABAP interface',
    how: ', activating it when asked',
    transported: true,
  }),
  inputSchema: z.object({
    interface_name: z
      .string()
      .describe('Interface name. Must exist in the system.'),
    source_code: z
      .string()
      .describe(
        'Complete ABAP interface source code with INTERFACE...ENDINTERFACE section.',
      ),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Optional if object is local or already in transport.',
      ),
    activate: z
      .boolean()
      .optional()
      .describe('Activate interface after update. Default: true.'),
    ...DETAIL_SHAPE,
  }),
} as const;

type UpdateInterfaceArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleUpdateInterface(
  context: HandlerContext,
  args: UpdateInterfaceArgs,
) {
  const { connection, logger } = context;

  if (!args.interface_name || !args.source_code) {
    return return_error(
      new Error('interface_name and source_code are required'),
    );
  }

  const interfaceName = args.interface_name.toUpperCase();
  const shouldActivate = args.activate !== false;
  const detail = detailOf(args);

  return answer(
    { tool: 'UpdateInterface', detail },
    async (): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> => {
      const obj = createAdtClient(connection, logger).getInterface(
        resultsFor(interfaceDocuments),
      );

      const written = await withLock(
        () => obj.lock({ interfaceName }, { analyse: analyseLock }),
        (lockHandle): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> => {
          const update = atStep('update', () =>
            withAdtHeaders(context, 'interface.update', (headers) =>
              obj.update(
                { interfaceName, transportRequest: args.transport_request },
                {
                  headers,
                  source: args.source_code,
                  lockHandle,
                  analyse: analyseException,
                },
              ),
            ),
          );
          // A conditional phase of the sequence, not a hand-rolled
          // short-circuit: see UpdateClass for the reasoning.
          return shouldActivate
            ? sequence(
                atStep('check', () =>
                  withAdtHeaders(context, 'interface.check', (headers) =>
                    obj.check(
                      { interfaceName, source: args.source_code },
                      'inactive',
                      { headers, analyse: analyseException },
                    ),
                  ),
                ),
                update,
              )
            : update();
        },
        (lockHandle) =>
          obj.unlock({ interfaceName }, lockHandle, {
            analyse: analyseException,
          }),
        { type: 'INTERFACE', name: interfaceName },
      );

      if (!written.ok || !shouldActivate) {
        return written;
      }

      return carryCleanup(
        written,
        atStep('activate', () =>
          withAdtHeaders(context, 'interface.activate', (headers) =>
            judgedActivation(
              context,
              [buildObjectUri(interfaceName, 'INTF/OI')],
              (analyse) =>
                obj.activate({ interfaceName }, { headers, analyse }),
            ),
          ),
        ),
      );
    },
    project(detail, terseWrite),
  );
}
