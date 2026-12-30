/**
 * Which kind an Adobe form is, told before a write (`SFPF/5F`, on premise).
 *
 * A form is new (made through ADT, `FPLAYOUT-FORMTECH` `N`) or classic
 * (transaction SFP, blank or `M`). ADT reads and locks both under one
 * address and refuses no write to a classic one, though each damages it
 * (measured on premise, 2026-12-30, BASIS 816, own `$TMP` form):
 *
 * - the metadata write (`CL_SFPF_OBJECT_PERSIST`) opened an inactive version
 *   of the other kind, without the form's interface and with one of its two
 *   language layouts; the source write saves through the same method;
 * - the layout upload replaced one language's layout, the others left old.
 *
 * No document of the form tells the kind: metadata and source of both kinds
 * have the same members. The repository search does: SAP answers a classic
 * form with its SAP GUI address and a new one with its ADT address
 * (`CL_SFPF_ADT_URI_MAPPER_FORM`, which reads `FORMTECH`), the active and
 * the inactive one alike. So a write asks it first, one request; what the
 * search does not tell is refused too, never guessed. A create needs none
 * (SAP refuses a name that exists), nor do lock, activation, deletion and
 * the reads, which leave the kind as it is.
 */

import { ADT_TYPES_ONPREM } from '@mcp-abap-adt/interfaces-adt';
import { createOnPremAdtClient } from '../../lib/clients';
import type { HandlerContext } from '../../lib/handlers/interfaces';
import { analyseException, utilSearchHits } from '../../lib/readings';
import { libraryScriptServed } from '../../lib/resources/libraryScript';
import { ourUtils } from '../../lib/strategies/resultSets';
import { atStep, withStep } from '../../lib/strategies/step';
import {
  failed,
  type StepResponse,
  succeeded,
} from '../../lib/strategies/stepResponse';

const STEP = 'find the form kind';

/** The form's code, and the type the search filters by with it. */
const FORM_CODES = ADT_TYPES_ONPREM.adobeForm.codes;
const FORM_CODE: keyof typeof FORM_CODES = 'SFPF/5F';

/** The code of the refusal of a write to a classic form. */
export const CLASSIC_ADOBE_FORM = 'CLASSIC_ADOBE_FORM';

/** The code of the refusal of a write to a form whose kind is not known. */
export const ADOBE_FORM_KIND_UNKNOWN = 'ADOBE_FORM_KIND_UNKNOWN';

/** The library script that writes a classic form, by the routes ADT leaves. */
export const ADOBE_FORM_SCRIPT_URI =
  'mcp-abap://library/workaround/adobe-form.js';

/** Where a classic form is changed: the script where the caller can run it, else SFP. */
function changedBy(context: HandlerContext, adobeFormName: string): string {
  return libraryScriptServed(context, ADOBE_FORM_SCRIPT_URI)
    ? `Change it with the script ${ADOBE_FORM_SCRIPT_URI}, args { action: 'update', name: '${adobeFormName}', layouts: [{ language, layout }] }, which needs its package to be local; else in transaction SFP.`
    : 'Change it in transaction SFP.';
}

/** Where the search says a form opens: the ADT form editor, or SAP GUI. */
const ADT_FORMS = '/sap/bc/adt/formobjects/';
const SAP_GUI_OBJECTS = '/sap/bc/adt/vit/';

function refusal(code: string, message: string): StepResponse<never> {
  return failed(
    withStep({ origin: 'refusal', code, message }, STEP),
    'adobeFormKind',
  );
}

/**
 * Succeeds when `adobeFormName` (upper case) is a form ADT writes; else the
 * refusal of the write, or SAP's failure of the search as it came. One
 * request, no write.
 */
export async function adtWritableForm(
  context: HandlerContext,
  adobeFormName: string,
): Promise<StepResponse<'new'>> {
  const searched = await atStep(STEP, () =>
    createOnPremAdtClient(context.connection, context.logger)
      .getUtils({ ...ourUtils, search: utilSearchHits })
      .search(
        {
          query: adobeFormName,
          objectType: FORM_CODES[FORM_CODE].main,
        },
        { analyse: analyseException },
      ),
  )();
  if (!searched.ok) return searched;
  const hit = searched
    .getResult()
    .value.find((each) => each.name.toUpperCase() === adobeFormName);
  if (hit === undefined) {
    return refusal(
      ADOBE_FORM_KIND_UNKNOWN,
      `Nothing was written: SAP's repository search names no Adobe form ${adobeFormName}, so it is not known whether it exists and whether it is a classic form (transaction SFP), which a write through ADT would damage. Check the name.`,
    );
  }
  if (hit.uri?.startsWith(ADT_FORMS)) {
    return succeeded('new', 'adobeFormKind');
  }
  if (hit.uri?.startsWith(SAP_GUI_OBJECTS)) {
    return refusal(
      CLASSIC_ADOBE_FORM,
      `Nothing was written: ${adobeFormName} is a classic Adobe form (transaction SFP). A write through ADT would turn it into a form of the new kind without its interface, or replace its layout in one language only. ${changedBy(context, adobeFormName)}`,
    );
  }
  return refusal(
    ADOBE_FORM_KIND_UNKNOWN,
    `Nothing was written: SAP's repository search does not tell whether ${adobeFormName} is a classic Adobe form (transaction SFP), which a write through ADT would damage, or one of the new kind. See in transaction SFP which it is.`,
  );
}
