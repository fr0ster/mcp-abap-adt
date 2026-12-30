import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * UpdateAdobeForm Handler - an existing Adobe form's data provider and/or
 * layout (`SFPF/5F`), on premise
 *
 * First the repository search tells the form's kind (`adobeFormKind.ts`): a
 * classic form (transaction SFP) is refused before the lock, as a write
 * through ADT would damage it. Then, through `withLock`, one lock window held
 * for every write and released on every path out, in the one order SAP keeps
 * them (measured on premise, 2026-12-25; `adobeFormWindow.ts`): the metadata
 * written back as read when the form has no inactive version (it opens one),
 * the layout upload, the source naming the data provider — then unlock, then
 * activate when asked. A data provider alone uploads the layout the form
 * holds (a source write alone leaves the form unactivatable, measured). Each
 * write is checked against what SAP kept: the data provider SAP echoes, the
 * layout read back byte for byte; what SAP did not keep is the call's
 * failure, naming it. The form's description is not changed. The client is
 * the on-premise one, so a connection declared otherwise is refused
 * `variant_not_served` before anything is sent.
 */

import { buildObjectUri } from '@mcp-abap-adt/adt-clients';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { updateTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseException } from '../../../lib/readings';
import { judgedActivation } from '../../../lib/strategies/activationJudged';
import { detailOf } from '../../../lib/strategies/detail';
import { analyseLock } from '../../../lib/strategies/lockAnswer';
import { project, terseWrite } from '../../../lib/strategies/projections';
import type { AdtReading } from '../../../lib/strategies/reading';
import { atStep } from '../../../lib/strategies/step';
import type { StepResponse } from '../../../lib/strategies/stepResponse';
import { carryCleanup, withLock } from '../../../lib/strategies/withLock';
import { return_error } from '../../../lib/utils';
import type { XmlNode } from '../../../lib/xml/node';
import { adtWritableForm } from '../adobeFormKind';
import {
  type AdobeFormWindowReading,
  adobeFormWriter,
  writeAdobeFormUnderLock,
} from '../adobeFormWindow';

export const TOOL_DEFINITION = {
  name: 'UpdateAdobeForm',
  available_in: ['onprem'] as const,
  description: updateTool({
    object: 'the data provider or layout of an existing Adobe form (SFPF/5F)',
    how: ', checking SAP kept each, activating it when asked',
    transported: true,
  }),
  inputSchema: z.object({
    adobe_form_name: z
      .string()
      .describe(
        'Adobe form name. The form must already exist; a classic form (transaction SFP) is refused.',
      ),
    data_provider: z
      .string()
      .optional()
      .describe(
        'The service definition the form reads its data from (its leading entity supports #OUTPUT_FORM_DATA_PROVIDER). At least one of data_provider and layout.',
      ),
    layout: z
      .string()
      .optional()
      .describe(
        "The layout, a whole XDP document (UTF-8), replacing the form's. At least one of data_provider and layout.",
      ),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable packages.',
      ),
    activate: z
      .boolean()
      .optional()
      .describe('Activate the form after the writes. Default: false.'),
    ...DETAIL_SHAPE,
  }),
} as const;

/** What the caller sent: arguments from outside the type system, so a
 * required one may be absent and is refused below. */
type UpdateAdobeFormArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleUpdateAdobeForm(
  context: HandlerContext,
  args: UpdateAdobeFormArgs,
) {
  const { connection, logger } = context;

  if (!args.adobe_form_name) {
    return return_error(new Error('adobe_form_name is required'));
  }
  const dataProvider = args.data_provider
    ? args.data_provider.toUpperCase()
    : undefined;
  const layout = args.layout ? args.layout : undefined;
  if (dataProvider === undefined && layout === undefined) {
    return return_error(
      new Error('data_provider or layout is required: give at least one'),
    );
  }

  const adobeFormName = args.adobe_form_name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'UpdateAdobeForm', detail },
    async (): Promise<
      StepResponse<AdobeFormWindowReading | AdtReading<XmlNode | null>>
    > => {
      const kind = await adtWritableForm(context, adobeFormName);
      if (!kind.ok) return kind;
      const form = adobeFormWriter(connection, logger);
      const written = await withLock(
        () => form.lock({ adobeFormName }, { analyse: analyseLock }),
        (lockHandle) =>
          writeAdobeFormUnderLock(
            context,
            form,
            { adobeFormName, transportRequest: args.transport_request },
            { dataProvider, layout },
            lockHandle,
          ),
        (lockHandle) =>
          form.unlock({ adobeFormName }, lockHandle, {
            analyse: analyseException,
          }),
        { type: 'ADOBE_FORM', name: adobeFormName },
      );
      if (!written.ok || args.activate !== true) return written;

      return carryCleanup(
        written,
        atStep('activate', () =>
          withAdtHeaders(context, 'adobeForm.activate', (headers) =>
            judgedActivation(
              context,
              [buildObjectUri(adobeFormName, 'SFPF/5F')],
              (analyse) =>
                form.activate({ adobeFormName }, { headers, analyse }),
            ),
          ),
        ),
      );
    },
    // The union of what the call ends on: the window's readings, the
    // activation's checklist.
    project<string | undefined | XmlNode | null, 'SUCCESS' | undefined>(
      detail,
      terseWrite,
    ),
  );
}
