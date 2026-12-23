/**
 * Whether the system a call reaches serves a form of the ABAP keyword
 * documentation (the goal's "Availability", step 2), read from the system's
 * capability map (`capabilities/capabilityMap.ts`) — built from the
 * discovery its logon read, kept for the system by the owner of the header
 * pairs (`AdtHeaderPairs`). Nothing is sent to decide it, and no tool reads
 * the discovery during a call.
 *
 * - The collection `/sap/bc/adt/docu/abap/langu` served: the query form
 *   when `query` is among its template parameters, the position form when
 *   `uri` is, the topic form always (no template announces it; the
 *   documentation's own links use it). Measured: the S/4HANA 2025 and the
 *   ABAP cloud discoveries list both; the 7.40 one lists the collection with
 *   no `query` (the recorded discoveries,
 *   `src/lib/readings/__tests__/fixtures/corpus/discovery/`).
 * - Not served (its workspace listed without it): no form.
 * - Unknown (no discovery adopted for the system, or one that does not list
 *   the workspace): the read goes on and SAP's answer decides, as for every
 *   unknown capability.
 */

import type { CapabilityMap } from '../capabilities/capabilityMap';
import type { DocuForm } from './eligibility';

/** The collection of the ABAP keyword documentation. */
export const KEYWORD_DOCUMENTATION_COLLECTION = '/sap/bc/adt/docu/abap/langu';

/** Whether the system whose capability map is `map` serves `form`. */
export function docuFormServed(map: CapabilityMap, form: DocuForm): boolean {
  const reading = map['docu/abap/langu'];
  if (reading.state === 'unknown') return true;
  if (reading.state === 'not-served') return false;
  if (form === 'query') return reading.parameters.includes('query');
  if (form === 'position') return reading.parameters.includes('uri');
  return true;
}
