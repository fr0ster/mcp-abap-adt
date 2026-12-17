/**
 * The outline's short `ref` (granular reads, Task 4): an element's place in
 * the outline the server read and a check of what stands there —
 * `<index>.<check>`, the check the first 8 hex digits of the SHA-256 of the
 * element's identity (type, name, scope, include, side, occurrence). The ref
 * repeats neither the element's address, which the answer states beside
 * it, nor the object's event or handler list, which the analyzer's own ref
 * carries (measured 2026-12-17: 55 % of a large report's parts view).
 *
 * `GetSourcePart` reads such a ref against the outline it reads at the
 * call's version (the read buffer keeps it): an index past the outline, or
 * an element whose identity no longer matches, is `not_found` — read the
 * outline again. A ref that is not of this form is the analyzer's and goes
 * to the analyzer as given, as before.
 */

import { createHash } from 'node:crypto';
import type { OutlineElement, SourceOutline, Target } from './types';

const CHECK_DIGITS = 8;

/** What an element is, as the check covers it. */
function identityOf(element: OutlineElement): string {
  const address = element.address ?? element.provisional;
  return JSON.stringify([
    element.type.toUpperCase(),
    element.name.toUpperCase(),
    element.scope.map((name) => name.toUpperCase()),
    element.include,
    address?.side ?? '',
    address?.occurrence ?? 0,
  ]);
}

function checkOf(element: OutlineElement): string {
  return createHash('sha256')
    .update(identityOf(element), 'utf8')
    .digest('hex')
    .slice(0, CHECK_DIGITS);
}

/** Whether an element can be read by a ref: a part, or a local method before its resolution. */
function readableByRef(element: OutlineElement): boolean {
  return (
    element.readable &&
    (element.address !== undefined || element.provisional !== undefined)
  );
}

/**
 * The short ref of each readable element of `outline`, by the element; an
 * element that cannot be read has none.
 */
export function shortRefsOf(
  outline: SourceOutline,
): (element: OutlineElement) => string | undefined {
  const refs = new Map<OutlineElement, string>();
  for (const [index, element] of outline.elements.entries())
    if (readableByRef(element))
      refs.set(element, `${index}.${checkOf(element)}`);
  return (element) => refs.get(element);
}

function isDigit(character: string): boolean {
  return character >= '0' && character <= '9';
}

function isHexDigit(character: string): boolean {
  return isDigit(character) || (character >= 'a' && character <= 'f');
}

/** A ref's index and check when it is a short ref, else `undefined`. Plain code. */
export function parseShortRef(
  ref: string,
): { index: number; check: string } | undefined {
  const dot = ref.indexOf('.');
  if (dot <= 0 || dot !== ref.lastIndexOf('.')) return undefined;
  const digits = ref.slice(0, dot);
  const check = ref.slice(dot + 1);
  if (![...digits].every(isDigit) || (digits.length > 1 && digits[0] === '0'))
    return undefined;
  if (check.length !== CHECK_DIGITS || ![...check].every(isHexDigit))
    return undefined;
  const index = Number(digits);
  return Number.isSafeInteger(index) ? { index, check } : undefined;
}

/** Whether a ref is of the short form. */
export function isShortRef(ref: string): boolean {
  return parseShortRef(ref) !== undefined;
}

/**
 * The target a short ref names in `outline`: the element's full address, or
 * for a local method before its resolution its type, name, scope and side
 * (the analyzer navigates it). `undefined` when the ref names no element of
 * this outline.
 */
export function shortRefTarget(
  outline: SourceOutline,
  ref: string,
): Target | undefined {
  const parsed = parseShortRef(ref);
  if (parsed === undefined) return undefined;
  const element = outline.elements[parsed.index];
  if (
    element === undefined ||
    !readableByRef(element) ||
    checkOf(element) !== parsed.check
  )
    return undefined;
  if (element.address !== undefined)
    return {
      address: { ...element.address, scope: [...element.address.scope] },
    };
  const provisional = element.provisional;
  if (provisional === undefined) return undefined;
  return {
    address: {
      type: provisional.type,
      name: provisional.name,
      scope: [...provisional.scope],
      side: provisional.side,
    },
  };
}
