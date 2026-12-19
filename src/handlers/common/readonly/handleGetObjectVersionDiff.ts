import * as z from 'zod';
/**
 * GetObjectVersionDiff Handler - read-only unified diff between two versions.
 *
 * Takes two opaque content_uris (from GetObjectVersions entries) plus the
 * object_type (needed to obtain the versions atom), fetches both sources via
 * getVersionSource and returns a unified diff computed with jsdiff's
 * createTwoFilesPatch. Closes #30.
 */

import { analyseException } from '@mcp-abap-adt/adt-strategies';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import { createTwoFilesPatch } from 'diff';
import {
  type ProjectionVariant,
  VERSION_LIST_KINDS,
  VERSION_SOURCE_KINDS,
} from '../../../lib/adtProjections';
import { acceptedOf } from '../../../lib/adtTypeCode';
import { answer } from '../../../lib/answer';
import { adtClientOf, variantOf } from '../../../lib/clients';
import { connectedSystemPath } from '../../../lib/connectedSystemPath';
import {
  type DescriptionParts,
  purpose,
  toolDescription,
} from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { both } from '../../../lib/strategies/sequence';
import { atStep, carryingFailure } from '../../../lib/strategies/step';
import { return_error } from '../../../lib/utils';
import { byVariant } from '../../../lib/variantDefinition';
import {
  checkVersionContentKind,
  type ResolvedVersionedObject,
  resolveVersionedObject,
  versionContentRefused,
} from './resolveVersionedObject';

export interface VersionDiffResult {
  diff: string;
  identical: boolean;
  /** Non-fatal notes (e.g. a source came back undefined → treated as empty). */
  notes?: string[];
}

/**
 * The pure half: two sources in, one patch out. Guards against undefined
 * sources by treating them as empty strings — kept separate from the two
 * callers below so neither has to repeat the jsdiff/notes logic.
 */
function diffSources(
  contentUriFrom: string,
  contentUriTo: string,
  rawFrom: string | undefined,
  rawTo: string | undefined,
): VersionDiffResult {
  const notes: string[] = [];
  if (rawFrom == null) {
    notes.push(`Source for content_uri_from was empty/undefined.`);
  }
  if (rawTo == null) {
    notes.push(`Source for content_uri_to was empty/undefined.`);
  }

  const srcFrom = rawFrom ?? '';
  const srcTo = rawTo ?? '';
  const diff = createTwoFilesPatch(
    contentUriFrom,
    contentUriTo,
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
 * Unwrap one `getVersionSource` answer, or throw.
 *
 * adt-clients 19 turned this member's failures — including "this type has no
 * version resource", `AdtObjectErrorCodes.UNSUPPORTED_OPERATION` — into the
 * answer (`ok: false`) rather than a throw (see `IAdtVersionable` in
 * `@mcp-abap-adt/interfaces`). Used only by `buildVersionDiff` below, which
 * exists for `objectVersionTools.ts` (out of this task's fifteen), whose own
 * `catch` still reads `.code` off a thrown error — so the throwing contract
 * is kept there. `handleGetObjectVersionDiff` itself, below, does NOT use
 * this: it reads the two `IAdtResponse`s directly, so a refusal reaches
 * `answer()` as the answer it already is (code, origin, adtType, namespace,
 * messages, request, raw body — everything `failurePayload` carries), rather
 * than being collapsed into a throw and losing all of that but the message.
 */
function unwrapVersionSource(
  response: IAdtResponse<string, IAdtError>,
  step: string,
): string | undefined {
  if (response.ok) return response.getResult().value;
  const error = response.getError();
  const failure = Object.assign(
    new Error(error.message),
    error.code !== undefined ? { code: error.code } : {},
  );
  // The method's error rides on the throw, as it is, with the step.
  throw carryingFailure(failure, error, step);
}

/**
 * Shared "fetch two sources + unified patch" logic reused by every per-object
 * Get<X>VersionDiff factory tool in `objectVersionTools.ts`. NOT used by
 * `handleGetObjectVersionDiff` below any more — see `unwrapVersionSource`'s
 * own comment for why.
 */
export async function buildVersionDiff(
  obj: ResolvedVersionedObject,
  contentUriFrom: string,
  contentUriTo: string,
): Promise<VersionDiffResult> {
  const [respFrom, respTo] = await Promise.all([
    obj.getVersionSource(contentUriFrom, { analyse: analyseException }),
    obj.getVersionSource(contentUriTo, { analyse: analyseException }),
  ]);

  const rawFrom = unwrapVersionSource(respFrom, 'read version source (from)');
  const rawTo = unwrapVersionSource(respTo, 'read version source (to)');

  return diffSources(contentUriFrom, contentUriTo, rawFrom, rawTo);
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
    object_type: z
      .enum([...VERSION_SOURCE_KINDS[variant], ...VERSION_LIST_KINDS[variant]])
      .describe(
        variant === 'onprem'
          ? "Object type (the same value the version history was read with). A domain or a data element: SAP refuses its versions' content, and the answer says where to read more."
          : 'Object type (the same value the version history was read with).',
      ),
    content_uri_from: z
      .string()
      .describe(
        "Content address of the OLD/base version from the object's version history on the connected system.",
      ),
    content_uri_to: z
      .string()
      .describe(
        "Content address of the NEW/compare version from the object's version history on the connected system.",
      ),
  });
}

type GetObjectVersionDiffArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetObjectVersionDiff(
  context: HandlerContext,
  args: GetObjectVersionDiffArgs,
) {
  const { connection, logger } = context;
  try {
    const { content_uri_from, content_uri_to } = args;
    if (!args.object_type || !content_uri_from || !content_uri_to) {
      return return_error(
        new Error(
          'object_type, content_uri_from and content_uri_to are required',
        ),
      );
    }
    const from = connectedSystemPath(content_uri_from, 'content_uri_from');
    const to = connectedSystemPath(content_uri_to, 'content_uri_to');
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

    checkVersionContentKind(from, variant, object_type, 'content_uri_from');
    checkVersionContentKind(to, variant, object_type, 'content_uri_to');
    const client = adtClientOf(connection, logger);
    // object_type only selects the client; each content_uri carries the full
    // object identity (same placeholder pattern as GetObjectVersionSource).
    const resolved = resolveVersionedObject(client, object_type, 'X', 'X');

    // Two calls of the same member (one per content_uri), neither needing the
    // other's answer, so `both()` sends them together (a batch records both):
    // it answers `IAdtResponse<[A,B]>`, the FIRST refusal handed back
    // untouched, as `pair()` did, and
    // `getVersionSource` answers `IAdtResponse<string>` already, with no
    // reading to inject (`VersionsCapability` hardcodes `TSource = string`
    // regardless of what a factory was given — see `resolveVersionedObject.ts`).
    // A refusal here therefore reaches `answer()` as the real answer, not a
    // thrown message — see `unwrapVersionSource`'s comment for what that
    // otherwise throws away.
    return answer(
      { tool: 'GetObjectVersionDiff', detail: 'terse' },
      () =>
        both(
          atStep('read version source (from)', () =>
            resolved.getVersionSource(content_uri_from, {
              analyse: analyseException,
            }),
          ),
          atStep('read version source (to)', () =>
            resolved.getVersionSource(content_uri_to, {
              analyse: analyseException,
            }),
          ),
        ),
      ([srcFrom, srcTo]: [string, string]) => {
        const result = diffSources(
          content_uri_from,
          content_uri_to,
          srcFrom,
          srcTo,
        );
        return {
          success: true,
          object_type,
          content_uri_from,
          content_uri_to,
          identical: result.identical,
          diff: result.diff,
          ...(result.notes ? { notes: result.notes } : {}),
        };
      },
    );
  } catch (error) {
    return return_error(error);
  }
}
