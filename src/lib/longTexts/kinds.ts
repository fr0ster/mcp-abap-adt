/**
 * The kinds of SAPscript text, each with the text object it reads: a form
 * (SE71), a style (SE72) and a standard text (SO10) name their own;
 * `LONG_TEXT`, any other text object, takes the caller's. The one mapping
 * and the one rule of core `GetLongText`'s `kind` and compact
 * `HandlerRead`'s text types (owner, 2026-12-24); each set renders the
 * rule's words in its own argument names.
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

/** Every kind is listed: a fifth kind of the mapping fails here until it is. */
type Unlisted = Exclude<LongTextKind, (typeof LONG_TEXT_KIND_NAMES)[number]>;
const everyKindListed: [Unlisted] extends [never] ? true : never = true;
void everyKindListed;

/** The text object `kind` reads, `undefined` where the caller names it (`LONG_TEXT`). */
export function presetObject(kind: LongTextKind): string | undefined {
  return LONG_TEXT_KINDS[kind];
}

/** The kind that reads `object` (whole, any case) as its own text object, if one does. */
export function kindReading(object: string): LongTextKind | undefined {
  const upper = object.trim().toUpperCase();
  return LONG_TEXT_KIND_NAMES.find((kind) => presetObject(kind) === upper);
}

/** What is wrong with a kind and an object given together. */
export type KindObjectProblem =
  /** An object (blank too) beside a kind that reads its own. */
  | {
      readonly problem: 'beside-preset';
      readonly kind: LongTextKind;
      readonly reads: string;
    }
  /** No object, or a blank one, where the caller names it. */
  | { readonly problem: 'required' }
  /** LONG_TEXT given the object a kind of its own reads. */
  | {
      readonly problem: 'read-by-kind';
      readonly object: string;
      readonly own: LongTextKind;
    };

/**
 * The rule: a kind that reads its own object takes none; without one (or
 * with LONG_TEXT) the object is required and not blank; LONG_TEXT is not
 * given an object a kind of its own reads. Without a kind, any object is
 * read, as before `kind` existed.
 */
export function kindObjectProblem(
  kind: LongTextKind | undefined,
  object: string | undefined,
): KindObjectProblem | undefined {
  const reads = kind === undefined ? undefined : presetObject(kind);
  if (kind !== undefined && reads !== undefined) {
    return object === undefined
      ? undefined
      : { problem: 'beside-preset', kind, reads };
  }
  if (object === undefined || object.trim() === '')
    return { problem: 'required' };
  const own = kind === 'LONG_TEXT' ? kindReading(object) : undefined;
  return own === undefined
    ? undefined
    : { problem: 'read-by-kind', object: object.trim().toUpperCase(), own };
}

/** The argument names a set gives the kind and the object. */
export interface KindObjectNames {
  readonly kind: string;
  readonly object: string;
}

/** The problem's words, in the set's argument names: each begins with `names.object`. */
export function kindObjectWords(
  found: KindObjectProblem,
  names: KindObjectNames,
): string {
  switch (found.problem) {
    case 'beside-preset':
      return `${names.object} is not given with ${names.kind} ${found.kind}, which reads ${found.reads}`;
    case 'required':
      return `${names.object} is required`;
    case 'read-by-kind':
      return `${names.object} ${found.object} is read as ${names.kind} ${found.own}`;
  }
}
