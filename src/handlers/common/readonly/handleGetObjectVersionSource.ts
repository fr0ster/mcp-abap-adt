import * as z from 'zod';
/**
 * GetObjectVersionSource Handler - read-only fetch of one version's source.
 *
 * Takes the object as GetObjectVersions does and the version's number: the
 * object's version list is read, then the content of the entry of that
 * number (`versionContent.ts`). Closes #30.
 */

import {
  type ProjectionVariant,
  VERSION_LIST_KINDS,
  VERSION_SOURCE_KINDS,
} from '../../../lib/adtProjections';
import { acceptedOf } from '../../../lib/adtTypeCode';
import { answer } from '../../../lib/answer';
import { variantOf } from '../../../lib/clients';
import { toolDescription, versionSourceReader } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { withLfLineEnds } from '../../../lib/handlers/sourceRange';
import { return_error } from '../../../lib/utils';
import { byVariant } from '../../../lib/variantDefinition';
import { VERSIONED_NAME_SHAPE } from './handleGetObjectVersions';
import { versionContentRefused } from './resolveVersionedObject';
import {
  readVersion,
  VERSION_ID_FIELD,
  type VersionContent,
  type VersionedName,
} from './versionContent';

export const TOOL_DEFINITION = {
  name: 'GetObjectVersionSource',
  available_in: ['onprem', 'cloud'] as const,
  ...byVariant((variant) => ({
    description: toolDescription(
      versionSourceReader(
        'an ABAP class, program, function module, CDS view, enhancement or other versioned object',
      ),
    ),
    inputSchema: objectVersionSourceSchema(variant),
  })),
} as const;

/** The `object_type` of the tools that read a version's content, on `variant`. */
export function versionContentTypeField(variant: ProjectionVariant) {
  return z
    .enum([...VERSION_SOURCE_KINDS[variant], ...VERSION_LIST_KINDS[variant]])
    .describe(
      variant === 'onprem'
        ? "Object type (the same value the version history was read with). A domain or a data element: SAP refuses its versions' content, and the answer says where to read more."
        : 'Object type (the same value the version history was read with).',
    );
}

/** GetObjectVersionSource's input on `variant`. */
function objectVersionSourceSchema(variant: ProjectionVariant) {
  return z.object({
    object_type: versionContentTypeField(variant),
    ...VERSIONED_NAME_SHAPE,
    version_id: VERSION_ID_FIELD,
  });
}

type GetObjectVersionSourceArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** The version `version_id` of `named`, answered by `tool`. */
export function answerVersionSource(
  tool: string,
  context: HandlerContext,
  named: VersionedName,
  version_id: string,
) {
  return answer(
    { tool, detail: 'terse' },
    () => readVersion(context, named, version_id),
    (version: VersionContent) => ({
      success: true,
      object_type: named.object_type,
      object_name: named.object_name.toUpperCase(),
      version_id: version.version_id,
      source: withLfLineEnds(version.source),
    }),
  );
}

export async function handleGetObjectVersionSource(
  context: HandlerContext,
  args: GetObjectVersionSourceArgs,
) {
  const { object_name, function_group_name, version_id } = args;
  if (!args.object_type || !object_name || !version_id) {
    return return_error(
      new Error('object_type, object_name and version_id are required'),
    );
  }
  try {
    const variant = variantOf(context.connection);
    const listOnly = acceptedOf(args.object_type, VERSION_LIST_KINDS[variant]);
    if (listOnly !== undefined) {
      return return_error(
        new Error(versionContentRefused(context, listOnly, object_name)),
      );
    }
    const object_type = acceptedOf(
      args.object_type,
      VERSION_SOURCE_KINDS[variant],
    );
    if (object_type === undefined) {
      return return_error(
        new Error(
          `Invalid object_type. Must be one of: ${VERSION_SOURCE_KINDS[variant].join(', ')}`,
        ),
      );
    }
    return await answerVersionSource(
      TOOL_DEFINITION.name,
      context,
      { object_type, object_name, function_group_name },
      version_id,
    );
  } catch (error) {
    return return_error(error);
  }
}
