/**
 * An enhancement's version history, when the enhancement is not a source
 * code plugin.
 *
 * The version tools read an enhancement as a source code plugin (`ENHO/XHH`):
 * the one subtype whose feed and content SAP serves (measured on premise,
 * 2026-12-14). Any other subtype's read fails; only then is the name's type
 * asked of the repository search, so the read that works stays one request.
 * A class enhancement is then read through its two program includes, on
 * premise; another subtype is named, with where its history is.
 */
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { tableCodeOf } from '../../../lib/adtTypeCode';
import {
  enhancementTypeOf,
  isClassEnhancement,
} from '../../enhancement/readonly/enhancementAvailability';

/** The length of a program name a class enhancement's includes pad to. */
const INCLUDE_BASE_LENGTH = 30;

/**
 * The two program includes that hold a class enhancement's code: `…E` the
 * declarations and the hooks, `…EIMP` the method bodies — the enhancement's
 * name padded with `=` to 30 characters, then the suffix (measured on
 * premise, 2026-12-14).
 */
export function classEnhancementIncludes(name: string): {
  declarations: string;
  implementations: string;
} {
  const base = name.toUpperCase().padEnd(INCLUDE_BASE_LENGTH, '=');
  return { declarations: `${base}E`, implementations: `${base}EIMP` };
}

/** The guide that reads a version history ADT does not serve. */
const GUIDE = 'guide workaround/version-history';

/**
 * The subtype of an enhancement whose version read failed, as the
 * repository search names it; `undefined` when the search does not name it
 * or names a source code plugin — then the failure itself is the answer.
 */
export async function failedEnhancementType(
  connection: IAbapConnection,
  name: string,
): Promise<string | undefined> {
  const type = await enhancementTypeOf(
    connection,
    name.toUpperCase(),
    'ENHO/XHH',
  );
  if (type === undefined || tableCodeOf(type) === 'ENHO/XHH') return undefined;
  return type;
}

/**
 * What to tell a caller whose enhancement version read failed, the subtype
 * known and not read here: a subtype with no version history through ADT,
 * or a class enhancement where its includes' versions are not served (ABAP
 * cloud lists no version history for an include).
 */
export function whyNoEnhancementVersions(name: string, type: string): string {
  const upper = name.toUpperCase();
  if (isClassEnhancement(type)) {
    const { declarations, implementations } = classEnhancementIncludes(upper);
    return `${upper} is a class enhancement (${type}): its code is in the program includes ${declarations} (declarations and hooks) and ${implementations} (method bodies), and this system serves no version history for an include. Read the version list with the function module SVRS_GET_VERSION_DIRECTORY_46 (object type ENHO for the enhancement, REPS for an include) and an include's version with SVRS_GET_REPS_FROM_OBJECT or SVRS_GET_VERSION_REPS_40, from a helper class (${GUIDE}).`;
  }
  return `${upper} (${type}) has no version history through ADT: only a source code plugin (ENHO/XHH) has one. Read its version list with the function module SVRS_GET_VERSION_DIRECTORY_46 (object type ENHO or ENHS) from a helper class (${GUIDE}).`;
}

/**
 * What to tell a caller who asked for a version's content of an enhancement
 * that is no source code plugin: on premise a class enhancement's versions
 * are those of its two includes; else as `whyNoEnhancementVersions`.
 */
export function whyNoPluginVersion(
  name: string,
  type: string,
  variant: 'onprem' | 'cloud',
): string {
  if (!isClassEnhancement(type) || variant === 'cloud') {
    return whyNoEnhancementVersions(name, type);
  }
  const { declarations, implementations } = classEnhancementIncludes(name);
  return `${name.toUpperCase()} is a class enhancement (${type}): its versions are those of its program includes ${declarations} (declarations and hooks) and ${implementations} (method bodies), each read as an include by its name.`;
}
