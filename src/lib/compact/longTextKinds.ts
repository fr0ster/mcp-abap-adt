/**
 * The kinds of SAPscript text, each with the text object it reads: a form
 * (SE71), a style (SE72) and a standard text (SO10) name their own;
 * `LONG_TEXT`, any other text object, takes the caller's. The one mapping
 * of core `GetLongText`'s `kind` and compact `HandlerGet`'s text types
 * (owner, 2026-12-24).
 */
export const LONG_TEXT_KINDS = {
  FORM: 'FORM',
  STYLE: 'STYLE',
  STANDARD_TEXT: 'TEXT',
  LONG_TEXT: undefined,
} as const;

/** A kind of SAPscript text. */
export type LongTextKind = keyof typeof LONG_TEXT_KINDS;

/** The kinds, in their order. */
export const LONG_TEXT_KIND_NAMES = [
  'FORM',
  'STYLE',
  'STANDARD_TEXT',
  'LONG_TEXT',
] as const satisfies readonly LongTextKind[];

/** The text object `kind` reads, `undefined` where the caller names it (`LONG_TEXT`). */
export function presetObject(kind: LongTextKind): string | undefined {
  return LONG_TEXT_KINDS[kind];
}
