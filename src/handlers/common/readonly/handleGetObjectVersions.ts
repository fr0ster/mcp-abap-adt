import * as z from 'zod';
import { answerFailure } from '../../../lib/answer';
import { purpose, toolDescription } from '../../../lib/description';
import { groupedModuleName } from '../../../lib/strategies/functionModuleGroup';

/**
 * GetObjectVersions Handler - read-only version history of an ABAP object.
 *
 * Dispatches on object_type to the matching adt-clients IAdtObject and calls
 * getVersions(config). Returns the IObjectVersion[] (each entry carries its
 * opaque contentUri, to be passed to GetObjectVersionSource). Closes #30.
 */

import type { IObjectVersion } from '@mcp-abap-adt/adt-strategies';
import {
  type ProjectionVariant,
  VERSIONED_KINDS,
} from '../../../lib/adtProjections';
import { acceptedOf } from '../../../lib/adtTypeCode';
import {
  adtClientOf,
  type ServerAdtClient,
  variantOf,
} from '../../../lib/clients';
import {
  about,
  type DetailLevel,
  declared,
  entries,
  headShape,
  jsonText,
  type ListAnswerTable,
  listAnswerAt,
  type RowSchemas,
  rows,
  toolListing,
  writeJson,
  writeListing,
} from '../../../lib/detail';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { DETAIL_SHAPE, levelOf } from '../../../lib/strategies/detail';
import { asError } from '../../../lib/thrownValue';
import { return_error, return_response } from '../../../lib/utils';
import { byVariant } from '../../../lib/variantDefinition';
import { isClassEnhancement } from '../../enhancement/readonly/enhancementAvailability';
import {
  classEnhancementIncludes,
  failedEnhancementType,
  whyNoEnhancementVersions,
} from './enhancementVersions';
import { readVersions, resolveVersionedObject } from './resolveVersionedObject';

/** The lists the version listing writes: what its description states. */
export const VERSIONS_LISTS: RowSchemas<{ versions: IObjectVersion[] }> = {
  versions: about(
    'for each version',
    rows('versions', {
      columns: [
        {
          name: 'versionId',
          means: 'its ID',
          cell: (version: IObjectVersion) => version.versionId,
        },
        {
          name: 'author',
          means: 'its author',
          cell: (version: IObjectVersion) => version.author ?? '',
        },
        {
          name: 'updatedAt',
          means: 'when it was saved',
          cell: (version: IObjectVersion) => version.updatedAt ?? '',
        },
        {
          name: 'transport',
          means: 'the transport that produced it',
          cell: (version: IObjectVersion) => version.transportRequest ?? '',
        },
        {
          name: 'content_uri',
          means: 'the URI of its source',
          cell: (version: IObjectVersion) => version.contentUri,
        },
      ],
      header: 'always',
    }),
  ),
};

/** The heads the version listing opens with. */
export const VERSIONS_HEADS = [
  headShape('object', "the object's type and name"),
  headShape(
    'part',
    'for a class enhancement, which of its two includes the list is of',
  ),
];

/** What the listing writes besides the reading: its heads and its lists. */
export const VERSIONS_DECLARATION = {
  heads: VERSIONS_HEADS,
  lists: VERSIONS_LISTS,
};

export const TOOL_DEFINITION = {
  name: 'GetObjectVersions',
  listing: toolListing(VERSIONS_DECLARATION),
  available_in: ['onprem', 'cloud'] as const,
  ...byVariant((variant) => ({
    description: toolDescription({
      tag: 'read-only',
      purpose: purpose(
        'Reads the version history of an ABAP class, program, function module, table, CDS view, enhancement or other versioned object.',
      ),
    }),
    inputSchema: objectVersionsSchema(variant),
  })),
} as const;

/** GetObjectVersions's input on `variant`. */
function objectVersionsSchema(variant: ProjectionVariant) {
  return z.object({
    object_type: z
      .enum(VERSIONED_KINDS[variant])
      .describe(
        variant === 'onprem'
          ? "Object type. An enhancement is read as a source code plugin; for a class enhancement the version lists of its two includes are answered, each version's source read as an include."
          : 'Object type. An enhancement is read as a source code plugin.',
      ),
    object_name: z.string().describe('Object name.'),
    function_group_name: z
      .string()
      .optional()
      .describe(
        'Owning function group name. Required when object_type is function_module.',
      ),
    ...DETAIL_SHAPE,
  });
}

/** A version list as read, with the object it is of. */
interface VersionsRead {
  object_type: string;
  object_name: string;
  /** A class enhancement's include: what of the enhancement it holds. */
  part?: string;
  versions: IObjectVersion[];
  /** The feed as ADT sent it (`detail: 'raw'`). */
  document: string;
}

/**
 * What GetObjectVersions answers at each `detail`, selected before the read
 * (`src/lib/detail`), over adt-strategies' typed reading of the version feed
 * (`objectVersions`): terse a TSV row per version — versionId, author,
 * updatedAt, transport, content_uri (what GetObjectVersionSource reads) —
 * under the object; medium every field of each version; full the answer
 * before `detail`; raw the feed as ADT sent it. A class enhancement's two
 * includes are answered in order, each labelled with its part: the terse
 * listings one after the other, the JSON answers as an array, the raw feeds
 * separated by a blank line.
 */
// Every version the feed held, written by the listing writer.
const VERSION_ANSWERS: ListAnswerTable<VersionsRead, string> = {
  terse: (read) =>
    writeListing({
      declaration: TOOL_DEFINITION.listing[declared],
      heads: [
        { head: 'object', value: `${read.object_type} ${read.object_name}` },
        ...(read.part === undefined
          ? []
          : [{ head: 'part' as const, value: read.part }]),
      ],
      reading: read,
    }),
  medium: (read) =>
    jsonText(
      writeJson(
        {
          object_type: read.object_type,
          object_name: read.object_name,
          ...(read.part === undefined ? {} : { part: read.part }),
        },
        read,
        { versions: entries('versions', (version: IObjectVersion) => version) },
      ),
    ),
  full: ({ document: _document, ...read }) =>
    JSON.stringify({ success: true, ...read }),
  raw: (read) => read.document,
};

type GetObjectVersionsArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/**
 * A class enhancement's version history: the history of each include that
 * holds its code (`…E` the declarations and the hooks, `…EIMP` the method
 * bodies), read as an include on premise, each labelled with its part. A
 * version's source is read with object_type `include`.
 */
async function classEnhancementVersions(
  served: ServerAdtClient,
  name: string,
  type: string,
): Promise<VersionsRead[]> {
  const upper = name.toUpperCase();
  const { declarations, implementations } = classEnhancementIncludes(upper);
  const parts = [
    { include: declarations, holds: 'declarations and hooks' },
    { include: implementations, holds: 'method bodies' },
  ];
  const reads: VersionsRead[] = [];
  for (const { include, holds } of parts) {
    const { versions, document } = await readVersions(
      resolveVersionedObject(served, 'include', include),
    );
    reads.push({
      object_type: 'include',
      object_name: include,
      part: `${holds} of the class enhancement ${upper} (${type})`,
      versions,
      document,
    });
  }
  return reads;
}

/** Several version lists answered at `level`, in order, each as one alone is. */
function joined(
  level: DetailLevel,
  reads: readonly VersionsRead[],
  shown: (read: VersionsRead) => string,
): string {
  const each = reads.map(shown);
  if (level === 'terse') return each.join('\n');
  if (level === 'raw') return each.join('\n\n');
  return `[${each.join(',')}]`;
}

export async function handleGetObjectVersions(
  context: HandlerContext,
  args: GetObjectVersionsArgs,
) {
  const { connection, logger } = context;
  const shown = listAnswerAt(VERSION_ANSWERS, levelOf(args));
  try {
    const { object_name, function_group_name } = args;
    if (!args.object_type || !object_name) {
      return return_error(
        new Error('object_type and object_name are required'),
      );
    }
    const variant = variantOf(connection);
    const object_type = acceptedOf(args.object_type, VERSIONED_KINDS[variant]);
    if (object_type === undefined) {
      return return_error(
        new Error(
          `Invalid object_type. Must be one of: ${VERSIONED_KINDS[variant].join(', ')}`,
        ),
      );
    }

    const client = adtClientOf(connection, logger);
    // A function module named alone: at the group SAP's repository search
    // names (one search), as GROUP|MODULE.
    let named = object_name;
    if (
      object_type === 'function_module' &&
      !function_group_name?.trim() &&
      !object_name.includes('|')
    ) {
      const grouped = await groupedModuleName(context, object_name);
      if (!grouped.ok) return answerFailure(grouped.getError());
      named = grouped.getResult().value;
    }
    let resolved: ReturnType<typeof resolveVersionedObject>;
    try {
      resolved = resolveVersionedObject(
        client,
        object_type,
        named,
        function_group_name,
      );
    } catch (e) {
      return return_error(asError(e));
    }

    try {
      const { versions, document } = await readVersions(resolved);
      return return_response({
        data: shown({
          object_type,
          object_name: object_name.toUpperCase(),
          versions,
          document,
        }),
      });
    } catch (error) {
      // An enhancement is read as a source code plugin; another subtype's
      // read fails. A class enhancement is then read through its two
      // includes on premise; another subtype is named, with where its
      // history is.
      if (object_type === 'enhancement') {
        const type = await failedEnhancementType(connection, object_name);
        if (type !== undefined) {
          if (isClassEnhancement(type) && client.variant === 'onprem') {
            return return_response({
              data: joined(
                levelOf(args),
                await classEnhancementVersions(client, object_name, type),
                shown,
              ),
            });
          }
          return return_error(
            new Error(whyNoEnhancementVersions(object_name, type)),
          );
        }
      }
      return return_error(asError(error));
    }
  } catch (error) {
    return return_error(error);
  }
}
