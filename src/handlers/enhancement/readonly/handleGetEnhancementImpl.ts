import { enhancementDocuments } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import * as z from 'zod';
import { tableCodeOf } from '../../../lib/adtTypeCode';
import { failureEntry, isCredentialPayload } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import {
  enhancementMetadata,
  purpose,
  toolDescription,
} from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { readEnhancementImplementationMetadata } from '../../../lib/strategies/metadataReads';
import {
  attributeOf,
  firstAttributeOn,
  membersNamed,
} from '../../../lib/strategies/reading';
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
import type { XmlNode, XmlRead } from '../../../lib/xml/tree';
import {
  enhancementTypeOf,
  notThroughAdt,
  searchedEnhancementType,
} from './enhancementAvailability';
import { enhancementRootOf } from './enhancementDocument';

/** The collections whose objects ADT answers a document for: each type's. */
type Collection = 'enhoxhb' | 'enhoxhh';

/** What a caller is told who asks for the source of a BAdI implementation. */
const BADI_HAS_NO_SOURCE =
  'A BAdI implementation (ENHO/XHB) has no source: read it with part metadata. Only a source code plug-in has source.';

/**
 * Collections this tool reads nothing from, answered before any request. A
 * class enhancement is not exposed by ADT at all; a BAdI spot (`enhsxsb`) is
 * read with another tool.
 */
const NOT_READ_HERE: Record<string, string> = {
  enhoxh:
    'A class enhancement (ENHO/XH) is not available through ADT — Eclipse opens it in SAP GUI. On premise its current code is in its two includes: GetObjectVersions with object_type enhancement lists their versions, GetObjectVersionSource with object_type include reads one. Its older versions: guide workaround/version-history.',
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
  if (code === 'ENHO/XHB') return `${name}: ${BADI_HAS_NO_SOURCE}`;
  if (
    code === 'ENHO/XHH' &&
    collection !== undefined &&
    collection !== 'enhoxhh'
  )
    return `${name} is a source code plugin (ENHO/XHH): read it with enhancement_spot "enhoxhh".`;
  return undefined;
}

/** The collection of a type ADT answers a document for; `undefined` for any other. */
function collectionOf(type: string): Collection | undefined {
  const code = tableCodeOf(type);
  if (code === 'ENHO/XHB') return 'enhoxhb';
  return code === 'ENHO/XHH' ? 'enhoxhh' : undefined;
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
      'Reads the active source code of an ABAP source code plug-in, or the metadata of it or of a BAdI implementation, by the enhancement implementation name.',
    ),
    notes: [enhancementMetadata],
  }),
  inputSchema: z.object({
    enhancement_name: z
      .string()
      .describe('[read-only] Name of the enhancement implementation'),
    enhancement_spot: z
      .string()
      .optional()
      .describe(
        'Collection of the implementation: "enhoxhh" for a source code plug-in, "enhoxhb" for a BAdI implementation. When absent, the type is found by the name.',
      ),
    // No default: an absent part is the document the type has.
    part: z
      .enum(['source', 'metadata'])
      .optional()
      .describe(
        'The document to read: "source" the code of a source code plug-in, "metadata" the metadata of either. Absent: the code of a plug-in, the metadata of a BAdI implementation.',
      ),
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

/** An object an enhancement implementation names. */
type NamedObject = { name: string; type?: string };

/** One implementation a BAdI implementation's object holds. */
export type BadiImplementation = {
  name?: string;
  short_text?: string;
  active?: boolean;
  default?: boolean;
  example?: boolean;
  enhancement_spot?: string;
  badi_definition?: string;
  implementing_class?: string;
};

/** What an implementation's document says: each member only when it has it. */
export type EnhancementImplementationMetadata = {
  name?: string;
  type?: string;
  description?: string;
  package?: string;
  /** SAP's word for the tool: `BADI_IMPL`, `HOOK_IMPL`. */
  tool_type?: string;
  /** The objects the implementation names; `usage` is SAP's own code. */
  objects: Array<
    NamedObject & {
      usage?: string;
      /** The main object, where it is another than the object named. */
      main_object?: NamedObject;
    }
  >;
  /** Only of a BAdI implementation. */
  badi_implementations?: BadiImplementation[];
};

/** The object the first `element` in `holder` names; `undefined` when none does. */
function referenceOf(
  holder: XmlRead,
  element: string,
): NamedObject | undefined {
  const node = membersNamed(holder, element)[0]?.node;
  const name = attributeOf(node, 'adtcore:name');
  const type = attributeOf(node, 'adtcore:type');
  return name ? { name, ...(type ? { type } : {}) } : undefined;
}

/** A flag as the document writes it; `undefined` for any other value. */
function flagOf(node: XmlRead, name: string): boolean | undefined {
  const value = attributeOf(node, name);
  if (value === 'true') return true;
  return value === 'false' ? false : undefined;
}

/** One `enho:badiImplementation`, its own members. */
function badiImplementationOf(node: XmlRead): BadiImplementation {
  const name = attributeOf(node, 'enho:name');
  const shortText = attributeOf(node, 'enho:shortText');
  const active = flagOf(node, 'enho:active');
  const isDefault = flagOf(node, 'enho:default');
  const example = flagOf(node, 'enho:example');
  const spot = referenceOf(node, 'enho:enhancementSpot');
  const definition = referenceOf(node, 'enho:badiDefinition');
  const implementing = referenceOf(node, 'enho:implementingClass');
  return {
    ...(name ? { name } : {}),
    ...(shortText ? { short_text: shortText } : {}),
    ...(active === undefined ? {} : { active }),
    ...(isDefault === undefined ? {} : { default: isDefault }),
    ...(example === undefined ? {} : { example }),
    ...(spot ? { enhancement_spot: spot.name } : {}),
    ...(definition ? { badi_definition: definition.name } : {}),
    ...(implementing ? { implementing_class: implementing.name } : {}),
  };
}

/** The metadata of an enhancement implementation's document. */
function implementationMetadataOf(
  root: XmlNode,
): EnhancementImplementationMetadata {
  const name = attributeOf(root, 'adtcore:name');
  const type = attributeOf(root, 'adtcore:type');
  const description = attributeOf(root, 'adtcore:description');
  const pkg = firstAttributeOn(root, 'adtcore:packageRef', 'adtcore:name');
  const tool = firstAttributeOn(root, 'enho:contentCommon', 'enho:toolType');
  const badis = membersNamed(root, 'enho:badiImplementation').map(({ node }) =>
    badiImplementationOf(node),
  );
  return {
    ...(name ? { name } : {}),
    ...(type ? { type } : {}),
    ...(description ? { description } : {}),
    ...(pkg ? { package: pkg } : {}),
    ...(tool ? { tool_type: tool } : {}),
    objects: membersNamed(root, 'enhcore:referencedObject').flatMap(
      ({ node }) => {
        const object = referenceOf(node, 'enhcore:objectReference');
        if (object === undefined) return [];
        const usage = attributeOf(node, 'enhcore:element_usage');
        const main = referenceOf(node, 'enhcore:mainObjectReference');
        const another =
          main !== undefined &&
          (main.name !== object.name || main.type !== object.type);
        return [
          {
            ...object,
            ...(usage ? { usage } : {}),
            ...(another ? { main_object: main } : {}),
          },
        ];
      },
    ),
    ...(badis.length > 0 ? { badi_implementations: badis } : {}),
  };
}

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
 * Reads an enhancement implementation by name: the source of a source code
 * plug-in (ENHO/XHH) or, with part `metadata`, the metadata of a plug-in or
 * of a BAdI implementation (ENHO/XHB), which has no source.
 *
 * `enhancement_spot` is the collection: with one of the two the call is one
 * request. Without it the repository search names the type first — except for
 * part `source`, which only a plug-in has.
 */
export async function handleGetEnhancementImpl(
  context: HandlerContext,
  args: z.output<typeof TOOL_DEFINITION.inputSchema>,
) {
  const { enhancement_spot: spot, enhancement_name: name, part } = args;
  if (!name) return return_error('Enhancement name is required');

  const collection = spot?.toLowerCase();
  const refused =
    collection === undefined ? undefined : NOT_READ_HERE[collection];
  if (refused) return return_error(refused);
  if (collection === 'enhoxhb') {
    return part === 'source'
      ? return_error(BADI_HAS_NO_SOURCE)
      : handleGetEnhancementMetadata(context, args, collection);
  }
  if (collection === 'enhoxhh') {
    return part === 'metadata'
      ? handleGetEnhancementMetadata(context, args, collection)
      : handleGetEnhancementSource(context, args, spot);
  }
  if (!spot) {
    if (part === 'source') return handleGetEnhancementSource(context, args);
    if (part === 'metadata') return handleGetEnhancementMetadata(context, args);
    try {
      const found = await foundCollection(context, name);
      return found === 'enhoxhh'
        ? handleGetEnhancementSource(context, args)
        : handleGetEnhancementMetadata(context, args, found);
    } catch (error) {
      return return_error(error);
    }
  }

  // A name that is no collection, a spot's above all: the type decides.
  try {
    const type = await enhancementTypeOf(context.connection, name, 'ENHO/XHH');
    const found = type === undefined ? undefined : collectionOf(type);
    if (
      found !== undefined &&
      (part === 'metadata' || (found === 'enhoxhb' && part === undefined))
    )
      return handleGetEnhancementMetadata(context, args, found);
    const why = type ? explainByType(name, type, collection) : undefined;
    return return_error(
      why ??
        `"${spot}" is not a collection of enhancement implementations: a source code plugin (ENHO/XHH) is read with enhancement_spot "enhoxhh", a BAdI implementation (ENHO/XHB) with "enhoxhb".`,
    );
  } catch (error) {
    return return_error(error);
  }
}

/**
 * The collection of the implementation `name`, by the type the repository
 * search names; a throw saying why when ADT answers no document for it.
 */
async function foundCollection(
  { connection }: HandlerContext,
  name: string,
): Promise<Collection> {
  const type = await searchedEnhancementType(connection, name, 'ENHO/XHH');
  if (type === undefined)
    throw new Error(
      `${name}: enhancement implementation not found by the repository search.`,
    );
  const collection = collectionOf(type);
  if (collection !== undefined) return collection;
  throw new Error(
    notThroughAdt(name, type) ??
      `${name} (${type}) is neither a source code plug-in (ENHO/XHH) nor a BAdI implementation (ENHO/XHB): ADT has no document of it to read.`,
  );
}

/**
 * Read an implementation's metadata: at `collection` in one request, or at
 * the one its type names, found by a search first.
 */
export async function handleGetEnhancementMetadata(
  context: HandlerContext,
  { enhancement_name: name }: { enhancement_name: string },
  collection?: Collection,
) {
  if (!name) return return_error('Enhancement name is required');
  const { connection, logger } = context;
  try {
    const step = 'read enhancement metadata';
    const enhancementType =
      collection ?? (await foundCollection(context, name));
    const answer = await readEnhancementImplementationMetadata(
      createAdtClient(connection, logger),
      { enhancementName: name, enhancementType },
      'active',
    );
    if (answer.ok) {
      const root = enhancementRootOf(
        String(answer.getResult().value ?? ''),
        'enho:objectData',
        'enho:enhancement',
      );
      if (root === undefined) {
        return return_error(
          'Expected an ADT enhancement implementation document',
        );
      }
      return {
        isError: false,
        content: [
          {
            type: 'json',
            json: {
              enhancement_name: name,
              part: 'metadata',
              metadata: implementationMetadataOf(root),
            },
          },
        ],
      };
    }

    // As the source read does: the type says why, unless SAP refused the
    // access. A collection the search named is the right one already.
    const error = answer.getError();
    if (
      collection !== undefined &&
      error.response?.status !== 403 &&
      !isCredentialPayload(failureEntry(error, step))
    ) {
      const type = await enhancementTypeOf(connection, name, 'ENHO/XHH');
      const own = type === undefined ? undefined : collectionOf(type);
      const why =
        type === undefined
          ? undefined
          : own !== undefined && own !== collection
            ? `${name} is of the type ${type}: read it with enhancement_spot "${own}".`
            : notThroughAdt(name, type);
      if (why) return return_error(why);
    }
    return return_error(carryingFailure(new Error(error.message), error, step));
  } catch (error) {
    // A throw — no answer of the method's to read: as it came.
    return return_error(error);
  }
}

/** Read the active plug-in by name. The answer carries the collection a Core call gave. */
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
