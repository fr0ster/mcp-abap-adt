/**
 * Why an enhancement's version history failed, when the enhancement is not a
 * source code plugin.
 *
 * The version tools read an enhancement as a source code plugin (`ENHO/XHH`):
 * the one subtype whose feed and content SAP serves (measured on premise,
 * 2026-12-14). Any other subtype's read fails; only then is the name's type
 * asked of the repository search, so the read that works stays one request.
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
 * What to tell a caller whose enhancement version read failed, once the
 * name's type is known; `undefined` when the search does not name it or names
 * a source code plugin — then the failure itself is the answer.
 */
export async function whyNoEnhancementVersions(
  connection: IAbapConnection,
  name: string,
): Promise<string | undefined> {
  const upper = name.toUpperCase();
  const type = await enhancementTypeOf(connection, upper, 'ENHO/XHH');
  if (type === undefined || tableCodeOf(type) === 'ENHO/XHH') return undefined;
  if (isClassEnhancement(type)) {
    const { declarations, implementations } = classEnhancementIncludes(upper);
    return `${upper} is a class enhancement (${type}): ADT serves no version history for it. Its code is in the program includes ${declarations} (declarations and hooks) and ${implementations} (method bodies). Read the version list with the function module SVRS_GET_VERSION_DIRECTORY_46 (object type ENHO for the enhancement, REPS for an include) and an include's version with SVRS_GET_REPS_FROM_OBJECT or SVRS_GET_VERSION_REPS_40, from a helper class (${GUIDE}).`;
  }
  return `${upper} (${type}) has no version history through ADT: only a source code plugin (ENHO/XHH) has one. Read its version list with the function module SVRS_GET_VERSION_DIRECTORY_46 (object type ENHO or ENHS) from a helper class (${GUIDE}).`;
}
