import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * UpdateDdl Handler - Update existing CDS/Classic view DDL source
 *
 * Uses AdtClient.getDdl().{lock,check,update,unlock,activate} from
 * @mcp-abap-adt/adt-clients 19, through `withLock` — held for the whole
 * write, released on every path out.
 *
 * Workflow: lock -> (check, iff activating) -> update -> unlock ->
 * (activate). The pre-write check gates the write exactly as the
 * pre-migration handler did — only when `activate` is true. The
 * pre-migration handler's *post*-unlock check is gone: its own `catch`
 * never rethrew, so it could never have changed the answer.
 *
 * **The source goes through `options.source` for `update`,
 * `config.source` for `check`.** See `UpdateDdlLow` for `update`.
 */

import { buildObjectUri, ddlDocuments } from '@mcp-abap-adt/adt-clients';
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
import { sequence } from '../../../lib/strategies/sequence';
import { atStep } from '../../../lib/strategies/step';
import { carryCleanup, withLock } from '../../../lib/strategies/withLock';
import { return_error } from '../../../lib/utils';
import type { XmlRead } from '../../../lib/xml/tree';

export const TOOL_DEFINITION = {
  name: 'UpdateDdl',
  available_in: ['onprem', 'cloud'] as const,
  description: updateTool({
    object: 'the DDL source of an existing CDS view or classic DDL view',
    how: ', activating it when asked',
    transported: true,
  }),
  inputSchema: z.object({
    ddl_name: z.string().describe('DDL source name.'),
    ddl_source: z.string().describe('Complete DDL source code.'),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable packages.',
      ),
    activate: z
      .boolean()
      .optional()
      .describe('Activate after update. Default: false.'),
    ...DETAIL_SHAPE,
  }),
} as const;

type UpdateDdlArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleUpdateDdl(
  context: HandlerContext,
  args: UpdateDdlArgs,
) {
  const { connection, logger } = context;

  if (!args.ddl_name || !args.ddl_source) {
    return return_error(
      new Error('Missing required parameters: ddl_name and ddl_source'),
    );
  }

  const ddlName = args.ddl_name.toUpperCase();
  const shouldActivate = args.activate === true;
  const detail = detailOf(args);

  return answer(
    { tool: 'UpdateDdl', detail },
    async (): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> => {
      const obj = createAdtClient(connection, logger).getDdl(
        resultsFor(ddlDocuments),
      );

      const written = await withLock(
        () => obj.lock({ ddlName }, { analyse: analyseLock }),
        (lockHandle): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> => {
          const update = atStep('update', () =>
            withAdtHeaders(context, 'ddl.update', (headers) =>
              obj.update(
                { ddlName, transportRequest: args.transport_request },
                {
                  headers,
                  source: args.ddl_source,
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
                  withAdtHeaders(context, 'ddl.check', (headers) =>
                    obj.check(
                      { ddlName, source: args.ddl_source },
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
          obj.unlock({ ddlName }, lockHandle, { analyse: analyseException }),
        { type: 'DDL', name: ddlName },
      );
      if (!written.ok || !shouldActivate) {
        return written;
      }

      return carryCleanup(
        written,
        atStep('activate', () =>
          withAdtHeaders(context, 'ddl.activate', (headers) =>
            judgedActivation(
              context,
              [buildObjectUri(ddlName, 'DDLS/DF')],
              (analyse) => obj.activate({ ddlName }, { headers, analyse }),
            ),
          ),
        ),
      );
    },
    project(detail, terseWrite),
  );
}
