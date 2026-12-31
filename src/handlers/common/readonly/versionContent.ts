/**
 * The content of an object's versions, each named by its number.
 *
 * The object's version list is read first, once; the entry of each number
 * asked gives the address its content is read by, an address no caller sends
 * or sees. A number the list does not hold ends the read there: nothing more
 * is sent, and the refusal names the numbers the list holds.
 *
 * A number is unique within one object's list (measured), so it names one
 * version; it is compared without its leading zeros. `00000` is the active
 * version.
 */

import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import type { VersionSourceKind } from '../../../lib/adtProjections';
import { adtClientOf } from '../../../lib/clients';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import type { IObjectVersion } from '../../../lib/readings';
import { withModuleGroup } from '../../../lib/strategies/functionModuleGroup';
import {
  both,
  failedWith,
  succeededWith,
} from '../../../lib/strategies/sequence';
import { atStep } from '../../../lib/strategies/step';
import type { StepResponse } from '../../../lib/strategies/stepResponse';
import {
  failedEnhancementType,
  whyNoPluginVersion,
} from './enhancementVersions';
import {
  listVersions,
  type ResolvedVersionedObject,
  resolveVersionedObject,
} from './resolveVersionedObject';
import { analyseVersionStatus } from './versionRefusal';

/** The code of the refusal: the object's version list holds no such number. */
export const VERSION_NOT_LISTED = 'VERSION_NOT_LISTED';

/** The argument naming the version to read. */
export const VERSION_ID_FIELD = z
  .string()
  .describe(
    "Version number from the object's version history, leading zeros optional.",
  );

/** The arguments naming the two versions to compare. */
export const VERSION_IDS_SHAPE = {
  version_id_from: z
    .string()
    .describe(
      "Number of the old version from the object's version history, leading zeros optional.",
    ),
  version_id_to: z
    .string()
    .describe(
      "Number of the new version from the object's version history, leading zeros optional.",
    ),
};

/** The object whose versions are read, as the call names it. */
export interface VersionedName {
  readonly object_type: VersionSourceKind;
  readonly object_name: string;
  readonly function_group_name?: string | undefined;
}

/** A version as read: its number as the list answers it, and its content. */
export interface VersionContent {
  readonly version_id: string;
  readonly source: string;
}

/** `id` without its leading zeros; the last character stays, so `00000` is `0`. */
function withoutLeadingZeros(id: string): string {
  let at = 0;
  while (at < id.length - 1 && id[at] === '0') at += 1;
  return id.slice(at);
}

/** The entry of the number `id` in `versions`. */
function entryOf(
  versions: readonly IObjectVersion[],
  id: string,
): IObjectVersion | undefined {
  const asked = withoutLeadingZeros(id);
  return versions.find(
    ({ versionId }) => withoutLeadingZeros(versionId) === asked,
  );
}

/** The refusal of the numbers `ids`, absent from the list of `named`. */
function notListed(
  named: VersionedName,
  ids: readonly string[],
  versions: readonly IObjectVersion[],
): StepResponse<never> {
  const held =
    versions.length === 0
      ? 'it holds none'
      : `it holds ${versions.map(({ versionId }) => versionId).join(', ')}`;
  return failedWith({
    origin: 'refusal',
    code: VERSION_NOT_LISTED,
    message: `The version list of ${named.object_type} ${named.object_name.toUpperCase()} holds no version ${ids.join(' and no version ')}; ${held}. No version's content was read.`,
  });
}

/** The versions of `named`: how they are read, and their list. */
interface Listed {
  readonly resolved: ResolvedVersionedObject;
  readonly versions: readonly IObjectVersion[];
}

/**
 * The version list of `named`; a function module without its group at the
 * one the repository search names. An enhancement that is no source code
 * plugin is answered with where its versions are.
 */
async function listed(
  context: HandlerContext,
  named: VersionedName,
): Promise<StepResponse<Listed>> {
  const { object_type, function_group_name } = named;
  const grouped = await withModuleGroup(
    context,
    { object_name: named.object_name },
    object_type === 'function_module' && !function_group_name?.trim(),
  );
  if (!grouped.ok) return grouped;
  const resolved = resolveVersionedObject(
    adtClientOf(context.connection, context.logger),
    object_type,
    grouped.getResult().value.object_name,
    function_group_name,
  );
  const answered = await listVersions(resolved);
  if (answered.ok) {
    return succeededWith({
      resolved,
      versions: answered.getResult().value.versions,
    });
  }
  if (object_type === 'enhancement') {
    const type = await failedEnhancementType(
      context.connection,
      named.object_name,
    );
    if (type !== undefined) {
      return failedWith({
        origin: 'refusal',
        message: whyNoPluginVersion(
          named.object_name,
          type,
          adtClientOf(context.connection, context.logger).variant,
        ),
      });
    }
  }
  return answered;
}

/** The content of `entry`, its failure read by its cause (`versionRefusal.ts`). */
function contentOf(
  resolved: ResolvedVersionedObject,
  entry: IObjectVersion,
  step: string,
): () => Promise<IAdtResponse<string, IAdtError>> {
  return atStep(step, () =>
    resolved.getVersionSource(entry.contentUri, {
      analyse: analyseVersionStatus('version source'),
    }),
  );
}

/** The version `id` of `named`: its list, then its content. */
export async function readVersion(
  context: HandlerContext,
  named: VersionedName,
  id: string,
): Promise<StepResponse<VersionContent>> {
  const list = await listed(context, named);
  if (!list.ok) return list;
  const { resolved, versions } = list.getResult().value;
  const entry = entryOf(versions, id);
  if (entry === undefined) return notListed(named, [id], versions);
  const answered = await contentOf(resolved, entry, 'read version source')();
  if (!answered.ok) return answered;
  return succeededWith({
    version_id: entry.versionId,
    source: answered.getResult().value,
  });
}

/**
 * The versions `from` and `to` of `named`: their one list, then both
 * contents sent together, neither needing the other's answer.
 */
export async function readTwoVersions(
  context: HandlerContext,
  named: VersionedName,
  from: string,
  to: string,
): Promise<StepResponse<readonly [VersionContent, VersionContent]>> {
  const list = await listed(context, named);
  if (!list.ok) return list;
  const { resolved, versions } = list.getResult().value;
  const older = entryOf(versions, from);
  const newer = entryOf(versions, to);
  if (older === undefined || newer === undefined) {
    return notListed(
      named,
      [
        ...(older === undefined ? [from] : []),
        ...(newer === undefined ? [to] : []),
      ],
      versions,
    );
  }
  const answered = await both(
    contentOf(resolved, older, 'read version source (from)'),
    contentOf(resolved, newer, 'read version source (to)'),
  );
  if (!answered.ok) return answered;
  const [oldSource, newSource] = answered.getResult().value;
  return succeededWith([
    { version_id: older.versionId, source: oldSource },
    { version_id: newer.versionId, source: newSource },
  ]);
}
