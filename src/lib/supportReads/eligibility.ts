/**
 * Which forms of the ABAP keyword documentation are eligible on which kind
 * of system, decided at development time from measurements (the goal's
 * "Availability", step 1). An eligible row names the live test whose
 * assertions prove the form's condition on that kind.
 *
 * - The query and the topic form: eligible on premise and on ABAP cloud
 *   (measured 2026-11-28 and 2026-11-30, both kinds).
 * - The position form: eligible nowhere yet, since the one position tried
 *   answered the documentation's start page; no schema offers it.
 * - `legacy` is outside this table: the tool is `available_in` on premise
 *   and cloud only, so a legacy system lists it nowhere (no form is
 *   measured there).
 */
import type { AbapSystemKind } from '../systemKind';

/** A form of the keyword documentation (`/sap/bc/adt/docu/abap/langu`). */
export type DocuForm = 'query' | 'topic' | 'position';

/** The live test that proves an eligible form on a kind. */
const LIVE_TEST =
  'src/__tests__/integration/coverage/keywordDocumentation.live.test.ts';

/** Each form per kind: the live test proving it, or `undefined` when not eligible. */
export const DOCU_ELIGIBILITY: Readonly<
  Record<DocuForm, Readonly<Record<AbapSystemKind, string | undefined>>>
> = {
  query: { onprem: LIVE_TEST, cloud: LIVE_TEST },
  topic: { onprem: LIVE_TEST, cloud: LIVE_TEST },
  position: { onprem: undefined, cloud: undefined },
};

/** Whether `form` is eligible on `kind`. */
export function docuFormEligible(
  form: DocuForm,
  kind: AbapSystemKind,
): boolean {
  return DOCU_ELIGIBILITY[form][kind] !== undefined;
}
