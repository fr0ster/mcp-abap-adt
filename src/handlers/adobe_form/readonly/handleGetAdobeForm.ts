import { adobeFormDocuments } from '@mcp-abap-adt/adt-clients';
import * as z from 'zod';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createOnPremAdtClient } from '../../../lib/clients';
import { purpose, toolDescription } from '../../../lib/description';
import { wireAnswer } from '../../../lib/detail';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseException } from '../../../lib/readings';
import {
  type AdobeFormFile,
  adobeFormFileOf,
  UnreadableAdobeFormFile,
} from '../../../lib/strategies/adobeFormFile';
import {
  ASSEMBLED_DETAIL_SHAPE,
  detailOf,
  levelOf,
} from '../../../lib/strategies/detail';
import { readAdobeFormMetadata } from '../../../lib/strategies/metadataReads';
import type { AdtReading } from '../../../lib/strategies/reading';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { failedWith, sequence } from '../../../lib/strategies/sequence';
import { atStep } from '../../../lib/strategies/step';
import type { StepResponse } from '../../../lib/strategies/stepResponse';

/** The parts of a form the tool reads, one per call. */
export const ADOBE_FORM_PARTS = [
  'source',
  'metadata',
  'layout',
  'schema',
] as const;

/** A part of {@link ADOBE_FORM_PARTS}. */
export type AdobeFormPart = (typeof ADOBE_FORM_PARTS)[number];

/** The versions an Adobe form read takes: the actions take no working area. */
export const ADOBE_FORM_VERSIONS = ['active', 'inactive'] as const;

/** A version of {@link ADOBE_FORM_VERSIONS}. */
export type AdobeFormVersion = (typeof ADOBE_FORM_VERSIONS)[number];

export const TOOL_DEFINITION = {
  name: 'GetAdobeForm',
  available_in: ['onprem'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Reads an Adobe form (SFPF/5F, on premise): its source, which names its data provider, its metadata, its layout (the XDP) or its data schema (the XSD).',
    ),
  }),
  inputSchema: z.object({
    adobe_form_name: requiredText('Adobe form name is required').describe(
      'Adobe form name, up to 30 characters.',
    ),
    part: z
      .enum(ADOBE_FORM_PARTS)
      .default('source')
      .optional()
      .describe(
        'The part to read: "source" (default) the form\'s JSON document, "metadata" the ADT object document, "layout" the XDP (null when the form has none), "schema" the XSD of its data provider.',
      ),
    version: z
      .enum(ADOBE_FORM_VERSIONS)
      .default('active')
      .optional()
      .describe(
        '"active" (default) activated, "inactive" saved, not activated. A form with no inactive version answers SAP\'s refusal to "inactive".',
      ),
    ...ASSEMBLED_DETAIL_SHAPE,
  }),
} as const;

type GetAdobeFormArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/**
 * An action's answer, or SAP's refusal of it: a `200` whose document says
 * `status="ERROR"` ({@link adobeFormFileOf}) is SAP's refusal, answered with
 * SAP's words first, never a file of `null`.
 */
function refusedAction(
  action: 'download' | 'downloadxsd',
  response: StepResponse<AdtReading<string>>,
): StepResponse<AdtReading<string>> {
  if (!response.ok) return response;
  const read = adobeFormFileOf(response.getResult().value.raw);
  if (read.kind !== 'refused') return response;
  const said = read.words.length === 0 ? 'no words' : read.words.join('; ');
  return failedWith({
    origin: 'refusal',
    message: `SAP refused the ${action} action (status ERROR): ${said}`,
  });
}

/** What a layout or schema read answers: the file, or `null` for none. */
function fileAnswer(
  adobeFormName: string,
  part: 'layout' | 'schema',
  version: AdobeFormVersion,
  read: AdobeFormFile,
) {
  if (read.kind === 'unreadable' || read.kind === 'refused') {
    throw new UnreadableAdobeFormFile(
      part === 'layout' ? 'download' : 'downloadxsd',
    );
  }
  return {
    success: true,
    adobe_form_name: adobeFormName,
    part,
    version,
    [part]: read.kind === 'file' ? read.file : null,
  };
}

/**
 * The part asked for, at the version asked for (`active` when none is
 * given), each read naming its version — the library's defaults never
 * decide. The source and the metadata are one request each; the layout and
 * the schema two: the form's source at that version, then the action
 * (`download`, `downloadxsd`) carrying it as its model. SAP's refusal is the
 * call's answer as it came (an `inactive` read of a form with no inactive
 * version answers `422`, measured on premise): no other version is tried.
 */
async function readAdobeForm(context: HandlerContext, args: GetAdobeFormArgs) {
  const { connection, logger } = context;
  const part: AdobeFormPart = args.part ?? 'source';
  const version: AdobeFormVersion = args.version ?? 'active';
  const adobeFormName = args.adobe_form_name.toUpperCase();
  logger?.info(`Fetching Adobe form: ${adobeFormName} (${part}, ${version})`);
  // The client inside each call: a connection declared `cloud` is refused
  // (`variant_not_served`) as the call's answer, before anything is sent.
  const client = () => createOnPremAdtClient(connection, logger);
  const form = () => client().getAdobeForm(resultsFor(adobeFormDocuments));
  const config = { adobeFormName };
  const readSource = () =>
    form().read(config, version, { analyse: analyseException });

  if (part === 'source') {
    return answer(
      { tool: 'GetAdobeForm', detail: detailOf(args) },
      readSource,
      (source: AdtReading<string>) => ({
        success: true,
        adobe_form_name: adobeFormName,
        part,
        version,
        source: source.raw,
      }),
    );
  }
  if (part === 'metadata') {
    return answer(
      { tool: 'GetAdobeForm', detail: detailOf(args) },
      () => readAdobeFormMetadata(client(), config, version),
      (metadata: AdtReading<string>) => ({
        success: true,
        adobe_form_name: adobeFormName,
        part,
        version,
        metadata: metadata.raw,
      }),
    );
  }
  return answer(
    { tool: 'GetAdobeForm', detail: detailOf(args) },
    () => {
      const adobeForm = form();
      return sequence(
        atStep('read source', () =>
          adobeForm.read(config, version, { analyse: analyseException }),
        ),
        atStep(`read ${part}`, async (source: AdtReading<string>) =>
          refusedAction(
            part === 'layout' ? 'download' : 'downloadxsd',
            await (part === 'layout'
              ? withAdtHeaders(context, 'adobeForm.readLayout', (headers) =>
                  adobeForm.readLayout(config, {
                    headers,
                    modelSource: source.raw,
                    version,
                    analyse: analyseException,
                  }),
                )
              : withAdtHeaders(context, 'adobeForm.readSchema', (headers) =>
                  adobeForm.readSchema(config, {
                    headers,
                    modelSource: source.raw,
                    version,
                    analyse: analyseException,
                  }),
                )),
          ),
        ),
      );
    },
    (actionResult: AdtReading<string>) =>
      fileAnswer(
        adobeFormName,
        part,
        version,
        adobeFormFileOf(actionResult.raw),
      ),
  );
}

/**
 * `GetAdobeForm`: an Adobe form's part. At `raw` what ADT sent — the
 * documents the call's reads answered (`wireAnswer`, the tool at full).
 */
export async function handleGetAdobeForm(
  context: HandlerContext,
  args: GetAdobeFormArgs,
) {
  if (levelOf(args) === 'raw') {
    return wireAnswer(
      {
        connection: context.connection,
        tool: 'GetAdobeForm',
        shape: 'assembled',
      },
      () => readAdobeForm(context, { ...args, detail: 'full' }),
    );
  }
  return readAdobeForm(context, args);
}
