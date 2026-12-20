import { analyseException, utilSearchHits } from '@mcp-abap-adt/adt-strategies';
import { ADT_TYPES_ONPREM } from '@mcp-abap-adt/interfaces-adt';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { AdtCodes } from '../../../lib/adtProjections';
import { isCredentialFailure } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { ourUtils } from '../../../lib/strategies/resultSets';
import { carryingFailure } from '../../../lib/strategies/step';

/**
 * Enhancement types ADT does not expose. Eclipse ADT opens each in SAP GUI, and
 * the collections answer an error rather than the object: a plain enhancement
 * spot `500 I::000`, a class enhancement `500` (measured on premise, BASIS 816,
 * 2026-10-02). A reader names the type and stops instead of passing that on.
 */
const NOT_THROUGH_ADT: Record<string, string> = {
  'ENHS/XS': 'enhancement spot',
  'ENHO/XH': 'class enhancement',
};

/** Why an enhancement of this type cannot be read through ADT, or `undefined`. */
export function notThroughAdt(name: string, type: string): string | undefined {
  const label = NOT_THROUGH_ADT[type];
  return label
    ? `${name} (${type}, ${label}) is not available through ADT — Eclipse opens it in SAP GUI.`
    : undefined;
}

/** Whether `type`, as the repository search answers it, is a class enhancement's. */
export function isClassEnhancement(type: string): boolean {
  return type === 'ENHO/XH';
}

/**
 * The subtype of an enhancement object (`ENHO/XHH`, `ENHS/XS`, …), read off
 * the repository search; `undefined` when the search names no such object,
 * a throw carrying SAP's failure when the search itself fails.
 *
 * The search is filtered by the search name of `code`'s main type, read from
 * its entry in the tables (`ENHO`, `ENHS`; spec 3.6): a code is no filter
 * value, and the subtype is in each hit's `adtcore:type`, which the search
 * answers for every subtype of the main type (measured on premise,
 * 2026-10-02). No bound of the server's on the search (#391): SAP's own
 * applies.
 */
export async function searchedEnhancementType(
  connection: IAbapConnection,
  name: string,
  code: AdtCodes<'ENHO/XHH' | 'ENHS/XSB'>,
): Promise<string | undefined> {
  const objectType = ADT_TYPES_ONPREM.enhancement.codes[code].main;
  const searched = await createAdtClient(connection)
    .getUtils({ ...ourUtils, search: utilSearchHits })
    .search({ query: name, objectType }, { analyse: analyseException });
  if (!searched.ok) {
    const error = searched.getError();
    throw carryingFailure(
      new Error(error.message),
      error,
      'find the type of the enhancement',
    );
  }
  // The hits as adt-strategies reads a search answer (`utilSearchHits`,
  // the reading passed to the search); the subtype is the code as SAP
  // sent it, known or not.
  const wanted = name.toUpperCase();
  const hit = searched
    .getResult()
    .value.find((each) => each.name.toUpperCase() === wanted);
  return hit?.type ?? hit?.unknownType;
}

/**
 * {@link searchedEnhancementType} asked only after a read failed, so the read
 * that works stays one request. A credential failure ends the call as it
 * came; any other search that fails says nothing about the type
 * (`undefined`): the caller keeps the failure it already has.
 */
export async function enhancementTypeOf(
  connection: IAbapConnection,
  name: string,
  code: AdtCodes<'ENHO/XHH' | 'ENHS/XSB'>,
): Promise<string | undefined> {
  try {
    return await searchedEnhancementType(connection, name, code);
  } catch (error) {
    if (isCredentialFailure(error)) throw error;
    return undefined;
  }
}
