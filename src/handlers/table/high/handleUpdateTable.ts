import * as z from 'zod';
import { updateTool } from '../../../lib/description';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * UpdateTable Handler - Update Existing ABAP Table DDL Source
 *
 * Uses AdtClient.getTable().{lock,check,update,unlock,activate} from
 * @mcp-abap-adt/adt-clients 19, through `withLock` — held for the whole
 * write, released on every path out.
 *
 * Workflow: lock -> (check, iff activating) -> update -> unlock ->
 * (activate). The pre-write check gates the write exactly as the
 * pre-migration handler did — only when `activate` is true. **Unlike
 * `AdtStructure.check()`, the shipped `AdtTable.check()` never forwards
 * `config.source` to the wire call** (`runTableCheckRun(..., undefined,
 * version)` hardcodes no source) — so this check validates the
 * already-saved inactive version, not the unsaved `ddl_code`, the same
 * limitation the pre-migration handler's identical call already had. The
 * pre-migration handler's *post*-unlock check is gone: its own `catch`
 * never rethrew, so it could never have changed the answer.
 *
 * **The source goes through `options.source` for `update`.** See
 * `UpdateTableLow`.
 */

import { buildObjectUri, tableDocuments } from '@mcp-abap-adt/adt-clients';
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
  name: 'UpdateTable',
  available_in: ['onprem', 'cloud'] as const,
  description: updateTool({
    object:
      'the DDL source of an existing ABAP database table, which defines its key, components and delivery class',
    how: ', activating it when asked',
  }),
  inputSchema: z.object({
    table_name: z.string().describe('Table name. Table must already exist.'),
    ddl_code: z
      .string()
      .describe(
        "Complete DDL source code for table. Example: '@EndUserText.label : \\'My Table\\' @AbapCatalog.tableCategory : #TRANSPARENT define table ztst_table { key client : abap.clnt not null; key id : abap.char(10); name : abap.char(255); }'",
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
      .describe('Activate table after source update. Default: true.'),
    ...DETAIL_SHAPE,
  }),
} as const;

type UpdateTableArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleUpdateTable(
  context: HandlerContext,
  args: UpdateTableArgs,
) {
  const { connection, logger } = context;

  if (!args.table_name || !args.ddl_code) {
    return return_error(new Error('table_name and ddl_code are required'));
  }

  const tableName = args.table_name.toUpperCase();
  const shouldActivate = args.activate !== false;
  const detail = detailOf(args);

  return answer(
    { tool: 'UpdateTable', detail },
    async (): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> => {
      const obj = createAdtClient(connection, logger).getTable(
        resultsFor(tableDocuments),
      );

      const written = await withLock(
        () => obj.lock({ tableName }, { analyse: analyseLock }),
        (lockHandle): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> => {
          const update = atStep('update', () =>
            withAdtHeaders(context, 'table.update', (headers) =>
              obj.update(
                { tableName, transportRequest: args.transport_request },
                {
                  headers,
                  source: args.ddl_code,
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
                  withAdtHeaders(context, 'table.check', (headers) =>
                    obj.check(
                      { tableName, source: args.ddl_code },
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
          obj.unlock({ tableName }, lockHandle, { analyse: analyseException }),
        { type: 'TABLE', name: tableName },
      );

      if (!written.ok || !shouldActivate) {
        return written;
      }

      return carryCleanup(
        written,
        atStep('activate', () =>
          withAdtHeaders(context, 'table.activate', (headers) =>
            judgedActivation(
              context,
              [buildObjectUri(tableName, 'TABL/DT')],
              (analyse) => obj.activate({ tableName }, { headers, analyse }),
            ),
          ),
        ),
      );
    },
    project(detail, terseWrite),
  );
}
