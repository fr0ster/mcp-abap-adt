import { enhancementDocuments } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import * as z from 'zod';
import { tableCodeOf } from '../../../lib/adtTypeCode';
import { failureEntry, isCredentialPayload } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { purpose, toolDescription } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { carryingFailure } from '../../../lib/strategies/step';
import { return_error } from '../../../lib/utils';
import {
  isWellFormed,
  orderedCdata,
  orderedElements,
  orderedHoldsMarkup,
  orderedText,
  parseOrdered,
} from '../../../lib/xml/ordered';
import { enhancementTypeOf, notThroughAdt } from './enhancementAvailability';
import { enhancementRootOf } from './enhancementDocument';

/**
 * Collections whose objects have no `/source/main`, so asking for one is
 * answered before any request. A class enhancement is not exposed by ADT at
 * all; a BAdI implementation (`enhoxhb`) and a BAdI spot (`enhsxsb`) have
 * metadata but no source — `enhoxhh`, the source code plugin, is the one
 * subtype with source (adt-clients' `EnhancementType`).
 */
const NO_SOURCE: Record<string, string> = {
  enhoxh:
    'A class enhancement (ENHO/XH) is not available through ADT — Eclipse opens it in SAP GUI. On premise its current code is in its two includes: GetObjectVersions with object_type enhancement lists their versions, GetObjectVersionSource with object_type include reads one. Its older versions: guide workaround/version-history.',
  enhoxhb:
    'A BAdI implementation (ENHO/XHB) has no source: only a source code plugin (enhancement_spot "enhoxhh") does.',
  enhsxsb:
    'A BAdI enhancement spot (ENHS/XSB) has no source: read it with GetEnhancementSpot.',
};

/**
 * What to tell a caller whose read failed, once the name's type is known. A
 * source code plugin already asked under `enhoxhh` gets nothing: the
 * collection was right, so the failure itself is the answer.
 */
function explainByType(
  name: string,
  type: string,
  collection: string | undefined,
): string | undefined {
  const notExposed = notThroughAdt(name, type);
  if (notExposed) return notExposed;
  const code = tableCodeOf(type);
  if (code === 'ENHO/XHB') {
    return collection === undefined
      ? `${name}: A BAdI implementation (ENHO/XHB) has no source. Only a source code plug-in has source.`
      : `${name}: ${NO_SOURCE.enhoxhb}`;
  }
  if (
    code === 'ENHO/XHH' &&
    collection !== undefined &&
    collection !== 'enhoxhh'
  )
    return `${name} is a source code plugin (ENHO/XHH): read it with enhancement_spot "enhoxhh".`;
  return undefined;
}

export const TOOL_DEFINITION = {
  name: 'GetEnhancementImpl',
  // On premise and on ABAP cloud: both tables list the read of a source code
  // plugin (`ENHO/XHH`). ABAP cloud answers it `403` `SADT_RESOURCE 003`
  // (measured on the trial, 2026-11-15 and 2026-11-29); the tool stays
  // served there and that answer goes back as SAP gave it (the owner's
  // decision, 2026-11-29).
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Reads the active source code of an ABAP enhancement implementation, by its name and enhancement spot.',
    ),
  }),
  inputSchema: z.object({
    enhancement_spot: z.string().describe('Name of the enhancement spot'),
    enhancement_name: z
      .string()
      .describe('[read-only] Name of the enhancement implementation'),
  }),
} as const;

/**
 * Interface for enhancement by name response
 */
export type EnhancementByNameResponse = {
  enhancement_spot: string;
  enhancement_name: string;
  source_code: string;
};

/** A leading field symbol followed by an ABAP assignment or selector. */
function startsWithFieldSymbol(source: string): boolean {
  const end = source.indexOf('>');
  if (end < 2) return false;
  const name = source.slice(1, end).toUpperCase();
  if (
    ![...name].every((char) =>
      'ABCDEFGHIJKLMNOPQRSTUVWXYZ_0123456789'.includes(char),
    )
  ) {
    return false;
  }
  const rest = source.slice(end + 1).trimStart();
  return (
    rest.startsWith('=') ||
    (rest.length > 0 &&
      '-[+(&*/'.includes(rest.charAt(0)) &&
      (rest.includes('=') || rest.includes('(')))
  );
}

/** The text response, or the source element of the supported XML form. */
function enhancementSourceOf(body: string): string | undefined {
  const start = body.trimStart();
  if (start.startsWith('{') || start.startsWith('[')) return undefined;
  if (!start.startsWith('<')) return body;
  if (startsWithFieldSymbol(start) && !isWellFormed(body)) return body;
  if (enhancementRootOf(body, 'enh:enhancement') === undefined)
    return undefined;
  const sources = orderedElements(parseOrdered(body));
  const sourceElements = sources.filter(
    ({ name }) => name === 'source' || name === 'enh:source',
  );

  // A source written as base64 text: the first that holds text alone.
  const base64 = sourceElements.find(
    ({ content }) =>
      !orderedHoldsMarkup(content) && orderedText(content) !== '',
  );
  if (base64) {
    return Buffer.from(orderedText(base64.content), 'base64').toString('utf-8');
  }

  // A source written as plain text in CDATA: the first that holds some.
  const cdata = sourceElements.find(
    ({ content }) => orderedCdata(content) !== '',
  );
  if (cdata) return orderedCdata(cdata.content);
}

/**
 * Handler to retrieve a specific enhancement implementation by name in an ABAP system.
 * This function is intended for retrieving the source code of a specific enhancement implementation (requires both spot and implementation name).
 * The source of a source code plugin (ENHO/XHH) is read through adt-clients'
 * `getEnhancement().read`.
 *
 * @param args - Tool arguments containing:
 *   - enhancement_spot: The enhancement collection — 'enhoxhh' for a source code plugin. This is a required parameter.
 *   - enhancement_name: Name of the specific enhancement implementation (e.g., 'zpartner_update_pai'). This is a required parameter.
 * @returns Response object containing:
 *   - If successful: enhancement_spot, enhancement_name, source_code.
 *   - In case of error: an error object with details about the failure.
 */
export async function handleGetEnhancementImpl(
  context: HandlerContext,
  args: z.output<typeof TOOL_DEFINITION.inputSchema>,
) {
  if (!args?.enhancement_spot)
    return return_error('Enhancement spot is required');
  if (!args?.enhancement_name)
    return return_error('Enhancement name is required');
  const { enhancement_spot: spot, enhancement_name: name } = args;

  const collection = spot.toLowerCase();
  const noSource = NO_SOURCE[collection];
  if (noSource) return return_error(noSource);
  if (collection === 'enhoxhh')
    return handleGetEnhancementSource(context, args, spot);

  try {
    const type = await enhancementTypeOf(context.connection, name, 'ENHO/XHH');
    const why = type ? explainByType(name, type, collection) : undefined;
    return return_error(
      why ??
        `"${spot}" is not an enhancement collection with source: a source code plugin (ENHO/XHH) is read with enhancement_spot "enhoxhh".`,
    );
  } catch (error) {
    return return_error(error);
  }
}

/** Read the active plug-in by name. The Core response also carries its collection. */
export async function handleGetEnhancementSource(
  { connection, logger }: HandlerContext,
  { enhancement_name: name }: { enhancement_name: string },
  coreSpot?: string,
) {
  if (!name) return return_error('Enhancement name is required');
  try {
    // adt-clients' source code plugin read, with the strategy every other
    // read uses.
    const step = 'read enhancement source';
    const answer = await createAdtClient(connection, logger)
      .getEnhancement(enhancementDocuments)
      .read({ enhancementName: name, enhancementType: 'enhoxhh' }, 'active', {
        analyse: analyseException,
      });

    if (answer.ok) {
      const body = String(answer.getResult().value ?? '');
      if (body.trim() === '') {
        return return_error(
          `SAP returned no source for ${name}; the name may not exist.`,
        );
      }
      const sourceCode = enhancementSourceOf(body);
      if (sourceCode === undefined) {
        return return_error('Expected ADT enhancement source');
      }

      const enhancementResponse = {
        ...(coreSpot === undefined ? {} : { enhancement_spot: coreSpot }),
        enhancement_name: name,
        source_code: sourceCode,
      };

      return {
        isError: false,
        content: [
          {
            type: 'json',
            json: enhancementResponse,
          },
        ],
      };
    }

    // The read failed: if the name says what it is, say why — a type ADT does
    // not expose, a BAdI implementation with no source. A credential failure
    // and SAP's `403` (no authorization: ABAP cloud's answer to every plugin
    // read) end the call as they came, with no search; anything else is the
    // method's error as it is, with the step.
    const error = answer.getError();
    if (
      error.response?.status !== 403 &&
      !isCredentialPayload(failureEntry(error, step))
    ) {
      const type = await enhancementTypeOf(connection, name, 'ENHO/XHH');
      const why = type
        ? explainByType(name, type, coreSpot?.toLowerCase())
        : undefined;
      if (why) return return_error(why);
    }
    return return_error(carryingFailure(new Error(error.message), error, step));
  } catch (error) {
    // A throw — no answer of the method's to read: as it came.
    return return_error(error);
  }
}
