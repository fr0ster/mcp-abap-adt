import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * UpdateClass Handler - Update existing ABAP class source code (optional activation)
 *
 * Uses AdtClient.getClass().{lock,check,update,unlock,activate} from
 * @mcp-abap-adt/adt-clients 19, through `withLock` — the lock is held for the
 * whole write, and released on every path out (a refused check, a refused
 * update, a thrown projection, a refused unlock all still unlock).
 *
 * Workflow: lock -> (check, iff activating) -> update -> unlock -> (activate).
 * The pre-write check gates the write exactly as the pre-migration handler
 * did — only when `activate` is true, the new source is checked against the
 * inactive version before it is written, and a refusal stops the write; on
 * the default path (`activate` false) no check runs, matching the
 * pre-migration handler on that path too. The pre-migration handler's
 * *post*-unlock check is gone: its own `catch` never rethrew, so it could
 * never have changed the answer — dead code, not a materially observable
 * behaviour, unlike the pre-write one restored here.
 *
 * **The source goes in `options` for `update`, `config` for `check`.** See
 * `UpdateClassLow` for `update` — the shipped `AdtClass.update()` reads
 * `options?.source` only. `AdtClass.check()`'s shipped body reads
 * `config.source` — the one channel `check` alone still uses, for a
 * source that is not on the server yet.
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
import { sequence } from '../../../lib/strategies/sequence';
import { atStep } from '../../../lib/strategies/step';
import { carryCleanup, withLock } from '../../../lib/strategies/withLock';
import { return_error } from '../../../lib/utils';
import type { XmlRead } from '../../../lib/xml/tree';

export const TOOL_DEFINITION = {
  name: 'UpdateClass',
  available_in: ['onprem', 'cloud'] as const,
  description: updateTool({
    object: 'the source code of an existing ABAP class',
    how: ', activating it when asked',
    transported: true,
  }),
  inputSchema: z.object({
    class_name: z.string().describe('Class name.'),
    source_code: z.string().describe('Complete ABAP class source code.'),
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

type UpdateClassArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleUpdateClass(
  context: HandlerContext,
  args: UpdateClassArgs,
) {
  const { connection, logger } = context;

  if (!args.class_name || !args.source_code) {
    return return_error(
      new Error('Missing required parameters: class_name and source_code'),
    );
  }

  const className = args.class_name.toUpperCase();
  const shouldActivate = args.activate === true;
  const detail = detailOf(args);

  return answer(
    { tool: 'UpdateClass', detail },
    async (): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> => {
      const obj = createAdtClient(connection, logger).getClass(
        resultsFor(classDocuments),
      );

      const written = await withLock(
        () => obj.lock({ className }, { analyse: analyseLock }),
        (lockHandle): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> => {
          const update = atStep('update', () =>
            withAdtHeaders(context, 'class.update', (headers) =>
              obj.update(
                { className, transportRequest: args.transport_request },
                {
                  headers,
                  source: args.source_code,
                  lockHandle,
                  analyse: analyseException,
                },
              ),
            ),
          );
          // **A finding does not stop the write; a check that could not run
          // does.** Which is where the line sat before the migration, and the
          // only thing wrong with this step was the reading on it.
          //
          // With the shipped `analyseCheck` a `chkrun:checkMessage` of type
          // `E` was a refusal, so `sequence` stopped the update on a syntax
          // error and a caller could not save work in progress. `analyseException`
          // refuses on an `exc:exception`, a non-2xx or a broken connection
          // and nothing else, so findings now travel as data through a step
          // that still gates.
          //
          // I removed the gate entirely for a while, on the strength of the
          // pre-19 handler's `logger.warn` — but that warn belonged to the
          // *post-unlock* informational check ("Inactive version check had
          // issues: …"). The pre-write one went through `safeCheckOperation`
          // and threw ("New code check failed: …"), which aborted the update
          // before the lock was released. A check that cannot run leaves the
          // caller no answer about the code being written, and that was
          // always a reason not to write.
          return shouldActivate
            ? sequence(
                atStep('check', () =>
                  withAdtHeaders(context, 'class.check', (headers) =>
                    obj.check(
                      { className, source: args.source_code },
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
          obj.unlock({ className }, lockHandle, { analyse: analyseException }),
        { type: 'CLASS', name: className },
      );
      if (!written.ok || !shouldActivate) {
        return written;
      }

      return carryCleanup(
        written,
        atStep('activate', () =>
          withAdtHeaders(context, 'class.activate', (headers) =>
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
