import * as z from 'zod';
import { createArguments } from '../../../lib/handlers/createArguments';
import { MASTER_LANGUAGE_DESCRIPTION } from '../../../lib/masterLanguage';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * CreateStructure Handler - ABAP Structure Creation via ADT API
 *
 * Uses AdtClient.getStructure().{validate,create,check,activate} from
 * @mcp-abap-adt/adt-clients 19.
 *
 * Workflow: validate -> create -> check -> (activate) — the order the
 * pre-migration handler ran them in, minus the lock/unlock pair it held
 * around nothing.
 *
 * **`fields`/`includes` never reach the object.** They did not before this
 * migration either: the pre-migration handler's own comment said as much
 * ("skip update as structure creation already includes field definitions",
 * which it does not — `create()` posts a metadata document only, see
 * `CreateStructureLow`). The parameters stay on this tool's surface with
 * their pre-migration descriptions; wiring DDL generation from
 * `fields`/`includes` is a separate change, not part of this task.
 *
 * **No lock.** The pre-migration handler locked, wrote nothing, and
 * unlocked — a `withLock` migrating that mechanically would cost two round
 * trips for a body that never writes anything, and would let a refused
 * unlock on that empty window sink an otherwise-good create. Since nothing
 * here needs the object locked (there is no write between `create` and
 * `check`), the lock/unlock pair is dropped rather than faithfully
 * reproduced.
 *
 * **`check` does not gate the answer, and did not before either.** The
 * pre-migration handler caught a genuine (non-"already checked") check
 * failure and only `logger.warn`'d it: the create still answered success and
 * still went on to activate. A migration pass gave this step `analyseCheck`,
 * which turns a `chkrun:checkMessage` of type `E` into a refusal, so a create
 * whose source has a syntax error stopped answering at all — and that change
 * was then written up here as deliberate. It was not: it is a regression,
 * and this step carries `analyseException` again. What genuinely failed —
 * an `exc:exception`, a non-2xx, a broken connection — still stops the
 * chain; findings do not.
 */

import { buildObjectUri, structureDocuments } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { createTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { judgedActivation } from '../../../lib/strategies/activationJudged';
import { detailOf } from '../../../lib/strategies/detail';
import { project, terseWrite } from '../../../lib/strategies/projections';
import type { AdtReading } from '../../../lib/strategies/reading';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { sequence } from '../../../lib/strategies/sequence';
import { atStep } from '../../../lib/strategies/step';
import { return_error } from '../../../lib/utils';
import type { XmlRead } from '../../../lib/xml/tree.js';
import { validateTransportRequest } from '../../../utils/transportValidation.js';

export const TOOL_DEFINITION = {
  name: 'CreateStructure',
  available_in: ['onprem', 'cloud'] as const,
  description: createTool({
    object: 'an ABAP structure',
    how: ', with its description, activating it when asked',
    transported: true,
  }),
  inputSchema: createArguments('CreateStructure', {
    structure_name: z.string().describe('Structure name.'),
    description: z
      .string()
      .optional()
      .describe(
        'Structure description. If not provided, structure_name will be used.',
      ),
    package_name: z.string().describe('Package name'),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable packages.',
      ),
    fields: z
      .array(
        z.object({
          name: z.string().describe('Field name (e.g., CLIENT, MATERIAL_ID)'),
          data_type: z
            .string()
            .optional()
            .describe(
              'Data type: CHAR, NUMC, DATS, TIMS, DEC, INT1, INT2, INT4, INT8, CURR, QUAN, etc.',
            ),
          length: z.number().optional().describe('Field length'),
          decimals: z
            .number()
            .default(0)
            .optional()
            .describe('Decimal places (for DEC, CURR, QUAN types)'),
          domain: z
            .string()
            .optional()
            .describe('Domain name for type reference (optional)'),
          data_element: z
            .string()
            .optional()
            .describe('Data element name for type reference (optional)'),
          structure_ref: z
            .string()
            .optional()
            .describe('Include another structure (optional)'),
          table_ref: z
            .string()
            .optional()
            .describe('Reference to table type (optional)'),
          description: z.string().optional().describe('Field description'),
        }),
      )
      .describe(
        'Does not reach creation — the shipped create endpoint posts a metadata document only. Use UpdateStructure (with ddl_code) after creating to set the fields.',
      ),
    includes: z
      .array(
        z.object({
          name: z.string().describe('Include structure name'),
          suffix: z
            .string()
            .optional()
            .describe('Optional suffix for include fields'),
        }),
      )
      .optional()
      .describe(
        'Does not reach creation — see `fields`. Use UpdateStructure (with ddl_code) after creating to set includes.',
      ),
    activate: z
      .boolean()
      .optional()
      .describe(
        'Activate structure after creation. Default: true. Set to false for batch operations (activate multiple objects later).',
      ),
    master_language: z
      .string()
      .optional()
      .describe(MASTER_LANGUAGE_DESCRIPTION),
    ...DETAIL_SHAPE,
  }),
} as const;

interface StructureField {
  name: string;
  data_type?: string;
  length?: number;
  decimals?: number;
  domain?: string;
  data_element?: string;
  structure_ref?: string;
  table_ref?: string;
  description?: string;
}

interface StructureInclude {
  name: string;
  suffix?: string;
}

type CreateStructureArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleCreateStructure(
  context: HandlerContext,
  args: CreateStructureArgs,
) {
  const { connection, logger } = context;

  if (!args?.structure_name) {
    return return_error('Structure name is required');
  }
  if (!args?.package_name) {
    return return_error('Package name is required');
  }

  validateTransportRequest(args.package_name, args.transport_request);

  if (
    !args?.fields ||
    !Array.isArray(args.fields) ||
    args.fields.length === 0
  ) {
    return return_error('At least one field is required');
  }

  const structureName = args.structure_name.toUpperCase();
  const shouldActivate = args.activate !== false;
  const detail = detailOf(args);

  return answer(
    { tool: 'CreateStructure', detail },
    async (): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>> => {
      const obj = createAdtClient(connection, logger).getStructure(
        resultsFor(structureDocuments),
      );

      const checked = await sequence(
        atStep('validate', () =>
          obj.validate(
            {
              structureName,
              description: args.description || structureName,
              packageName: args.package_name,
            },
            { analyse: analyseException },
          ),
        ),
        atStep('create', () =>
          withAdtHeaders(context, 'structure.create', (headers) =>
            obj.create(
              {
                structureName,
                description: args.description || structureName,
                packageName: args.package_name,
                transportRequest: args.transport_request,
                masterLanguage: args.master_language,
              },
              { headers, analyse: analyseException },
            ),
          ),
        ),
        atStep('check', () =>
          withAdtHeaders(context, 'structure.check', (headers) =>
            obj.check({ structureName }, 'inactive', {
              headers,
              analyse: analyseException,
            }),
          ),
        ),
      );

      if (!checked.ok || !shouldActivate) {
        return checked;
      }

      return withAdtHeaders(context, 'structure.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(structureName, 'TABL/DS')],
          (analyse) => obj.activate({ structureName }, { headers, analyse }),
        ),
      );
    },
    project(detail, terseWrite),
  );
}
