import * as z from 'zod';
/**
 * GetObjectVersionSource Handler - read-only fetch of one version's source.
 *
 * Takes an opaque content_uri from a GetObjectVersions entry plus the
 * object_type (needed to obtain an IAdtObject instance) and calls
 * getVersionSource(content_uri). Closes #30.
 */

import {
  type ProjectionVariant,
  VERSION_LIST_KINDS,
  VERSION_SOURCE_KINDS,
} from '../../../lib/adtProjections';
import { acceptedOf } from '../../../lib/adtTypeCode';
import { adtClientOf, variantOf } from '../../../lib/clients';
import { connectedSystemPath } from '../../../lib/connectedSystemPath';
import { toolDescription, versionSourceReader } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { asError } from '../../../lib/thrownValue';
import {
  type AxiosResponse,
  return_error,
  return_response,
} from '../../../lib/utils';
import { byVariant } from '../../../lib/variantDefinition';
import {
  checkVersionContentKind,
  readVersionSource,
  resolveVersionedObject,
  versionContentRefused,
} from './resolveVersionedObject';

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

/** GetObjectVersionSource's input on `variant`. */
function objectVersionSourceSchema(variant: ProjectionVariant) {
  return z.object({
    object_type: z
      .enum([...VERSION_SOURCE_KINDS[variant], ...VERSION_LIST_KINDS[variant]])
      .describe(
        variant === 'onprem'
          ? "Object type (the same value the version history was read with). A domain or a data element: SAP refuses its versions' content, and the answer says where to read more."
          : 'Object type (the same value the version history was read with).',
      ),
    content_uri: z
      .string()
      .describe(
        "Content address from the object's version history on the connected system.",
      ),
  });
}

type GetObjectVersionSourceArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetObjectVersionSource(
  context: HandlerContext,
  args: GetObjectVersionSourceArgs,
) {
  const { connection, logger } = context;
  try {
    const { content_uri } = args;
    if (!args.object_type || !content_uri) {
      return return_error(
        new Error('object_type and content_uri are required'),
      );
    }
    const address = connectedSystemPath(content_uri, 'content_uri');
    const variant = variantOf(connection);
    const listOnly = acceptedOf(args.object_type, VERSION_LIST_KINDS[variant]);
    if (listOnly !== undefined) {
      return return_error(new Error(versionContentRefused(listOnly)));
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

    checkVersionContentKind(address, variant, object_type, 'content_uri');
    const client = adtClientOf(connection, logger);
    // content_uri carries the full object identity; a placeholder name is only
    // needed to obtain the right IAdtObject instance.
    const resolved = resolveVersionedObject(client, object_type, 'X', 'X');

    try {
      const source = await readVersionSource(resolved, content_uri);
      return return_response({
        data: JSON.stringify({ success: true, content_uri, source }),
      });
    } catch (error) {
      return return_error(asError(error));
    }
  } catch (error) {
    return return_error(error);
  }
}
