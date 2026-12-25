import * as z from 'zod';
import { createArguments } from '../../../lib/handlers/createArguments';
import { MASTER_LANGUAGE_DESCRIPTION } from '../../../lib/masterLanguage';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * CreateAdobeForm Handler - Adobe form (`SFPF/5F`) creation via ADT, on
 * premise
 *
 * The create (`POST` of a `blue:blueSource`; SAP creates the form inactive,
 * with no data provider and no layout), then — when `data_provider` or
 * `layout` is given — one lock window that writes them in the order SAP
 * keeps (`adobeFormWindow.ts`: the layout upload, then the source naming the
 * data provider; a fresh form has its inactive version, so no metadata
 * write), each checked against what SAP kept; then the activation when
 * asked. A form activates only with a layout ("Please upload layout and
 * click Save/Check", measured), so `activate: true` without `layout` is
 * refused before anything is sent. The client is the on-premise one, so a
 * connection declared otherwise is refused `variant_not_served` before
 * anything is sent.
 */

import { buildObjectUri } from '@mcp-abap-adt/adt-clients';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createTool } from '../../../lib/description';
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
import { validateTransportRequest } from '../../../utils/transportValidation.js';
import {
  type AdobeFormWindowReading,
  adobeFormWriter,
  writeAdobeFormUnderLock,
} from '../adobeFormWindow';

/** The ABAP language versions a form is created in. */
export const ADOBE_FORM_LANGUAGE_VERSIONS = [
  'standard',
  'cloudDevelopment',
] as const;

export const TOOL_DEFINITION = {
  name: 'CreateAdobeForm',
  available_in: ['onprem'] as const,
  description: createTool({
    object: 'an Adobe form (SFPF/5F)',
    how: ', with its data provider and its layout when given, activating it when asked',
    transported: true,
  }),
  inputSchema: createArguments('CreateAdobeForm', {
    adobe_form_name: z
      .string()
      .describe('Adobe form name, up to 30 characters.'),
    package_name: z.string().describe('Package name.'),
    description: z.string().describe('Adobe form description.'),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable packages.',
      ),
    master_language: z
      .string()
      .optional()
      .describe(MASTER_LANGUAGE_DESCRIPTION),
    abap_language_version: z
      .enum(ADOBE_FORM_LANGUAGE_VERSIONS)
      .optional()
      .describe(
        'The form\'s ABAP language version: "cloudDevelopment" for a form printed through the released form API, "standard" otherwise. Absent, SAP\'s default (standard).',
      ),
    data_provider: z
      .string()
      .optional()
      .describe(
        'The service definition the form reads its data from (its leading entity supports #OUTPUT_FORM_DATA_PROVIDER).',
      ),
    layout: z
      .string()
      .optional()
      .describe(
        'The layout, a whole XDP document (UTF-8). Required when activate is true: a form activates only with a layout.',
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
type CreateAdobeFormArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleCreateAdobeForm(
  context: HandlerContext,
  args: CreateAdobeFormArgs,
) {
  const { connection, logger } = context;

  if (!args.adobe_form_name) {
    return return_error(new Error('adobe_form_name is required'));
  }
  if (!args.package_name) {
    return return_error(new Error('package_name is required'));
  }
  if (!args.description) {
    return return_error(new Error('description is required'));
  }
  if (args.activate === true && !args.layout) {
    return return_error(
      new Error(
        'layout is required when activate is true: SAP activates a form only with a layout ("Please upload layout and click Save/Check")',
      ),
    );
  }

  validateTransportRequest(args.package_name, args.transport_request);

  const adobeFormName = args.adobe_form_name.toUpperCase();
  const dataProvider = args.data_provider
    ? args.data_provider.toUpperCase()
    : undefined;
  const layout = args.layout ? args.layout : undefined;
  const description = args.description;
  const packageName = args.package_name;
  const detail = detailOf(args);

  return answer(
    { tool: 'CreateAdobeForm', detail },
    async (): Promise<
      StepResponse<AdobeFormWindowReading | AdtReading<XmlNode | null>>
    > => {
      const form = adobeFormWriter(connection, logger);
      const created = await atStep('create', () =>
        withAdtHeaders(context, 'adobeForm.create', (headers) =>
          form.create(
            {
              adobeFormName,
              description,
              packageName,
              transportRequest: args.transport_request,
              masterLanguage: args.master_language,
              abapLanguageVersion: args.abap_language_version,
            },
            { headers, analyse: analyseException },
          ),
        ),
      )();
      if (!created.ok) return created;
      if (dataProvider === undefined && layout === undefined) return created;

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
