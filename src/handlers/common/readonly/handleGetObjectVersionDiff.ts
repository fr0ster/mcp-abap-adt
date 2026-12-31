import * as z from 'zod';

/**
 * GetObjectVersionDiff Handler - read-only unified diff between two versions.
 *
 * Takes the object as GetObjectVersions does and the numbers of two of its
 * versions: the object's version list is read once, then both contents
 * (`versionContent.ts`), and the answer is a unified diff computed with
 * jsdiff's createTwoFilesPatch. Closes #30.
 */

import { createTwoFilesPatch } from 'diff';
import {
  type ProjectionVariant,
  VERSION_LIST_KINDS,
  VERSION_SOURCE_KINDS,
} from '../../../lib/adtProjections';
import { acceptedOf } from '../../../lib/adtTypeCode';
import { answer } from '../../../lib/answer';
import { variantOf } from '../../../lib/clients';
import {
  type DescriptionParts,
  purpose,
  toolDescription,
} from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { return_error } from '../../../lib/utils';
import { byVariant } from '../../../lib/variantDefinition';
import { versionContentTypeField } from './handleGetObjectVersionSource';
import { VERSIONED_NAME_SHAPE } from './handleGetObjectVersions';
import { versionContentRefused } from './resolveVersionedObject';
import {
  readTwoVersions,
  VERSION_IDS_SHAPE,
  type VersionContent,
  type VersionedName,
} from './versionContent';

export interface VersionDiffResult {
  diff: string;
  identical: boolean;
  /** Non-fatal notes (e.g. a source came back undefined → treated as empty). */
  notes?: string[];
}

/**
 * The pure half: two versions of the object `name` in, one patch out, each
 * side labelled with the name and its version's number. Guards against
 * undefined sources by treating them as empty strings.
 */
function diffSources(
  name: string,
  from: VersionContent,
  to: VersionContent,
): VersionDiffResult {
  const rawFrom: string | undefined = from.source;
  const rawTo: string | undefined = to.source;
  const notes: string[] = [];
  if (rawFrom == null) {
    notes.push(`Source for version_id_from was empty/undefined.`);
  }
  if (rawTo == null) {
    notes.push(`Source for version_id_to was empty/undefined.`);
  }

  const srcFrom = rawFrom ?? '';
  const srcTo = rawTo ?? '';
  const diff = createTwoFilesPatch(
    `${name} ${from.version_id}`,
    `${name} ${to.version_id}`,
    srcFrom,
    srcTo,
    '',
    '',
    { context: 3 },
  );

  return {
    diff,
    identical: srcFrom === srcTo,
    ...(notes.length ? { notes } : {}),
  };
}

/**
 * A version diff tool's description parts: two versions of `object` compared,
 * then the facts of {@link VersionDiffResult} — shared by this tool and
 * every per-type `Get<Type>VersionDiff`.
 */
export function versionDiffParts(object: string): DescriptionParts {
  return {
    tag: 'read-only',
    purpose: purpose(
      `Reads two versions of ${object} from its version history and compares them.`,
    ),
  };
}

export const TOOL_DEFINITION = {
  name: 'GetObjectVersionDiff',
  available_in: ['onprem', 'cloud'] as const,
  ...byVariant((variant) => ({
    description: toolDescription(
      versionDiffParts('a class, program, CDS view or other source object'),
    ),
    inputSchema: objectVersionDiffSchema(variant),
  })),
} as const;

/** GetObjectVersionDiff's input on `variant`. */
function objectVersionDiffSchema(variant: ProjectionVariant) {
  return z.object({
    object_type: versionContentTypeField(variant),
    ...VERSIONED_NAME_SHAPE,
    ...VERSION_IDS_SHAPE,
  });
}

type GetObjectVersionDiffArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** The versions `from` and `to` of `named` compared, answered by `tool`. */
export function answerVersionDiff(
  tool: string,
  context: HandlerContext,
  named: VersionedName,
  from: string,
  to: string,
) {
  return answer(
    { tool, detail: 'terse' },
    () => readTwoVersions(context, named, from, to),
    ([older, newer]: readonly [VersionContent, VersionContent]) => {
      const object_name = named.object_name.toUpperCase();
      const result = diffSources(object_name, older, newer);
      return {
        success: true,
        object_type: named.object_type,
        object_name,
        version_id_from: older.version_id,
        version_id_to: newer.version_id,
        identical: result.identical,
        diff: result.diff,
        ...(result.notes ? { notes: result.notes } : {}),
      };
    },
  );
}

export async function handleGetObjectVersionDiff(
  context: HandlerContext,
  args: GetObjectVersionDiffArgs,
) {
  const { object_name, function_group_name, version_id_from, version_id_to } =
    args;
  if (!args.object_type || !object_name || !version_id_from || !version_id_to) {
    return return_error(
      new Error(
        'object_type, object_name, version_id_from and version_id_to are required',
      ),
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
    return await answerVersionDiff(
      TOOL_DEFINITION.name,
      context,
      { object_type, object_name, function_group_name },
      version_id_from,
      version_id_to,
    );
  } catch (error) {
    return return_error(error);
  }
}
