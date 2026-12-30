/**
 * The syntax check of an object made of several (#498): a program and a
 * function group are a main program and its includes, each active or inactive
 * on its own. SAP takes `chkrun:version` for the main program alone, and
 * `inactive` of one with no inactive version checks an empty text. A check run
 * that names no version (`checkWorkingArea`) takes each part as the caller has
 * it, and was right in every state measured (on premise, 2026-12-31; `active`
 * misses an error in the main program's own inactive source). So it is what
 * runs unless `active` is asked for.
 */

import type { XmlRead } from '../xml/tree';
import { terseCheck } from './projections';

/** What `version` means for such an object, in the core tools' words. */
export const PARTS_VERSION_TEXT =
  'Omitted or "inactive": each part as you have it, a part without an inactive version checked as active. "active": the active main program, your other inactive parts checked too.';

/** Whether the check of such an object names no version: unless `active` is asked for. */
export const namesNoVersion = (version: string | undefined): boolean =>
  version?.toLowerCase() !== 'active';

/** `terseCheck` of a run that named no version: SAP chose it, and does not say which. */
export const tersePartsCheck = (value: XmlRead, status?: number) => {
  const checked = terseCheck(value, status);
  return checked && { ...checked, version_chosen_by: 'SAP' };
};

/** The terse answer of such an object's check with `version`. */
export const terseCheckOf = (version: string | undefined) =>
  namesNoVersion(version) ? tersePartsCheck : terseCheck;
