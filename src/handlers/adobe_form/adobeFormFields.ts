/**
 * The fields an Adobe form's writes name: the core tools' (CreateAdobeForm,
 * UpdateAdobeForm) and compact HandlerWrite create's and HandlerWrite update's
 * ADOBE_FORM fields, apart from any handler so a schema can take them
 * without linking a write.
 */

/** The ABAP language versions a form is created in. */
export const ADOBE_FORM_LANGUAGE_VERSIONS = [
  'standard',
  'cloudDevelopment',
] as const;

/** The parts of a form written under the caller's lock. */
export const ADOBE_FORM_LOCKED_PARTS = [
  'source',
  'metadata',
  'layout',
] as const;

/** A part of {@link ADOBE_FORM_LOCKED_PARTS}. */
export type AdobeFormLockedPart = (typeof ADOBE_FORM_LOCKED_PARTS)[number];

/** What `abap_language_version` says on a create. */
export const ADOBE_FORM_LANGUAGE_VERSION_WORDS =
  'The form\'s ABAP language version: "cloudDevelopment" for a form printed through the released form API, "standard" otherwise. Absent, SAP\'s default (standard).';

/** What `data_provider` names. */
export const ADOBE_FORM_DATA_PROVIDER_WORDS =
  'The service definition the form reads its data from (its leading entity supports #OUTPUT_FORM_DATA_PROVIDER).';

/** What `layout` is. */
export const ADOBE_FORM_LAYOUT_WORDS =
  'The layout, a whole XDP document (UTF-8).';
