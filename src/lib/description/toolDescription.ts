/**
 * A tool's description, assembled (plan step 10): its tag, its purpose —
 * the tool's function, in one sentence — and its usage notes; nothing else
 * (owner: a description is purely functional, its parameters in the schema).
 * No free text but the purpose sentence, no word of the answer's form. The
 * one block beside them is generated, never written: the library section of
 * the tools that run a script by its URI (`librarySection`), on lines of
 * its own after the rest.
 */

import type { LibrarySection } from './librarySection';
import type { Note } from './notes';
import type { Purpose } from './purpose';

/**
 * The tag a description opens with, from the tool's kind: a read tool is
 * `[read-only]`, a low-level tool `[low-level]`, a debugger tool `[debug]` —
 * written by the builder alone, never by the purpose sentence.
 */
export type DescriptionTag = 'read-only' | 'low-level' | 'debug';

/**
 * Whether `description` opens with `tag` (`[read-only]`): the mark the
 * builder writes first, and a description written whole opens with too.
 */
export function opensWithTag(
  description: string,
  tag: DescriptionTag,
): boolean {
  return description.startsWith(`[${tag}]`);
}

/** What a description is assembled from. */
export interface DescriptionParts {
  readonly tag?: DescriptionTag | undefined;
  readonly purpose: Purpose;
  readonly notes?: readonly Note[] | undefined;
  /** The run tools' generated library section, where the server serves one. */
  readonly library?: LibrarySection | undefined;
}

/** Every assembled description's parts, by its text: what the description tests read. */
const assembled = new Map<string, DescriptionParts>();

/** A tool's description: its tag, its purpose, then its notes; its library section on the lines after. */
export function toolDescription(parts: DescriptionParts): string {
  const text = [
    [
      ...(parts.tag === undefined ? [] : [`[${parts.tag}]`]),
      parts.purpose.text,
      ...(parts.notes ?? []).map((note) => note.text),
    ].join(' '),
    ...(parts.library === undefined ? [] : [parts.library.text]),
  ].join('\n');
  assembled.set(text, parts);
  return text;
}

/** The parts a description was assembled from; none for one written whole. */
export function partsOfDescription(
  description: string,
): DescriptionParts | undefined {
  return assembled.get(description);
}
