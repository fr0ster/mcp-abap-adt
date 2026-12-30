/**
 * The system's ATC customizing (`/atc/customizing`): the check variant a run
 * uses when none is named, and the reasons and validities an exemption may
 * name. Measured on premise (2026-12-29).
 */
import { attr, child, childAt, type XmlRead } from '../xml/tree';
import { atcRoot } from './atcDocumentRoot';
import { atcElements } from './atcFindings';

/** A reason an exemption may name. */
export interface AtcExemptionReason {
  readonly id: string;
  readonly title: string;
  readonly justification_mandatory: boolean;
}

/** A validity an exemption may name. */
export interface AtcExemptionValidity {
  readonly id: string;
  readonly title: string;
}

/** The customizing as read. */
export interface AtcCustomizing {
  /** Absent when the system names none. */
  readonly system_variant?: string | undefined;
  readonly reasons: readonly AtcExemptionReason[];
  readonly validities: readonly AtcExemptionValidity[];
}

const SYSTEM_VARIANT = 'systemCheckVariant';

/** An element's attribute; empty when it is missing. */
const attribute = (element: XmlRead, name: string): string =>
  attr(child(element, '@'), name) ?? '';

export function parseAtcCustomizing(document: string): AtcCustomizing {
  const customizing = atcRoot(document, 'customizing');
  const named = atcElements(
    childAt(customizing, 'properties', 'property'),
  ).find((property) => attribute(property, 'name') === SYSTEM_VARIANT);
  const variant = attribute(named, 'value');
  const exemption = child(customizing, 'exemption');
  return {
    ...(variant ? { system_variant: variant } : {}),
    reasons: atcElements(childAt(exemption, 'reasons', 'reason')).map(
      (reason) => ({
        id: attribute(reason, 'id'),
        title: attribute(reason, 'title'),
        justification_mandatory:
          attribute(reason, 'justificationMandatory') === 'true',
      }),
    ),
    validities: atcElements(childAt(exemption, 'validities', 'validity')).map(
      (validity) => ({
        id: attribute(validity, 'id'),
        title: attribute(validity, 'value'),
      }),
    ),
  };
}
