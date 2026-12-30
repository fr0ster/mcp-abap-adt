/**
 * The compact read types with a metadata document and no source: their read
 * answers that document, so `part: 'source'` has nothing to answer.
 *
 * One list, read by `HandlerRead`'s part routes (which refuse `source` for these)
 * and by the prompts (which ask these for `part: 'metadata'`).
 */
import type { CompactObjectType } from './compactObjectTypes.js';

export const SOURCELESS: ReadonlySet<CompactObjectType> =
  new Set<CompactObjectType>([
    'PACKAGE',
    'DOMAIN',
    'DATA_ELEMENT',
    'TABLE_TYPE',
    'ENHANCEMENT_SPOT',
    'MESSAGE_CLASS',
    'MESSAGE_CLASS_MESSAGE',
    'CHECK_VARIANT',
    // A transaction code's properties (HandlerRead, from HandlerRepository).
    'TRANSACTION',
  ]);

/** Whether the type is read as its metadata document, having no source. */
export function isSourceless(type: CompactObjectType): boolean {
  return SOURCELESS.has(type);
}

/**
 * The part `HandlerRead` reads when the call names none: the type's own
 * document — its source, or, for a type read as its metadata document, that
 * document (`metadata`), the read its source route would make. Without a
 * type, `source`: the router then refuses the read for the missing type.
 */
export function defaultReadPart(
  type: CompactObjectType | undefined,
): 'source' | 'metadata' {
  return type !== undefined && isSourceless(type) ? 'metadata' : 'source';
}

/** Whether `name`, an object type as a call states it, names a type with no source. */
export function isSourcelessName(name: string): boolean {
  const upper = name.toUpperCase();
  return [...SOURCELESS].some((type) => type === upper);
}
