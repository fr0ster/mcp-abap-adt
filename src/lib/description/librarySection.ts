/**
 * The library section of the tools that run a script by its URI
 * (`RunScript`, `RunScripts`, compact `HandlerScript`
 * `run`): where the server serves library scripts, the
 * pointer to `FindScript`, which finds them (owner, 2026-12-20); and
 * a script's interface in words, from its typed header — what it does
 * (`@description`), its args (`@input`) with their types, enums, `?` after
 * an optional one and the mode each belongs to, and the fields it answers
 * (`@output`). Only {@link librarySection} makes a section. Plain code, no
 * pattern.
 */

import type { ScriptHeader } from '../scriptHeader/header';
import {
  fullTypeText,
  outputText,
  requiredAlternatives,
  type ScriptSchema,
} from '../scriptHeader/schema';
import { partsOfDescription, toolDescription } from './toolDescription';

/** One script a provider serves to be run by its URI: its group, its URI, its typed header. */
export interface LibraryScriptInterface {
  readonly group: string;
  readonly uri: string;
  readonly header: ScriptHeader;
  /** What it does in one sentence (its `@purpose`); absent where the provider gives none. */
  readonly purpose?: string | undefined;
  /**
   * What a run does on this server, in words: the ways its header declares
   * that the server gives here, and whether a run creates anything; absent
   * where the provider says nothing of it.
   */
  readonly here?: string | undefined;
}

/** Only this module mints a section. */
const minted: unique symbol = Symbol('librarySection');

/** The generated library section; only {@link librarySection} makes one. */
export interface LibrarySection {
  readonly [minted]: true;
  readonly text: string;
}

/** What the section says: where the ready scripts are found (core's FindScript). */
export const LIBRARY_SECTION_TEXT =
  'Ready scripts are found by FindScript, where served, from the words of the task, each with its args: look there first, before you write a program of your own.';

/** What compact's section says: its finder is `HandlerScript` `find`. */
export const COMPACT_LIBRARY_SECTION_TEXT =
  'Ready scripts are found by HandlerScript find, where served, from the words of the task, each with its args: look there first, before you write a program of your own.';

/** One script in words: what `FindScript` and a catalog say of it. */
export interface ScriptWords {
  readonly does: string;
  /** Its args with their types; `?` marks an optional one, `(with …)` the mode it belongs to. */
  readonly args: string;
  /** The fields its answer holds; none when it declares no output. */
  readonly returns?: string | undefined;
}

/**
 * The mode an arg belongs to, as its description names it: the words
 * before the first colon of a description that opens `With ` or
 * `Without ` (`With root and no development: …` → `with root and no
 * development`); none for any other.
 */
export function modeOf(description: string | undefined): string | undefined {
  if (description === undefined) return undefined;
  if (!description.startsWith('With ') && !description.startsWith('Without ')) {
    return undefined;
  }
  const colon = description.indexOf(':');
  if (colon < 0) return undefined;
  return `${description.charAt(0).toLowerCase()}${description.slice(1, colon)}`;
}

/** One script's args: each member in full with its mode, then the alternatives to give. */
function argsText(input: ScriptSchema): string {
  const members = (input.properties ?? []).map((property) => {
    const mark = (input.required ?? []).includes(property.name) ? '' : '?';
    const mode = modeOf(property.schema.description);
    return `${property.name}${mark}: ${fullTypeText(property.schema)}${mode === undefined ? '' : ` (${mode})`}`;
  });
  const give = requiredAlternatives(input);
  const parts = [
    members.length === 0 ? 'none' : members.join(', '),
    ...(give === undefined ? [] : [`give ${give.join(', or ')}`]),
  ];
  return parts.join('; ');
}

/**
 * The words of each arg `input` declares, by name: its description as the
 * header writes it; an arg with none is left out.
 */
export function argDescriptions(
  input: ScriptSchema,
): Readonly<Record<string, string>> {
  const words: Record<string, string> = {};
  for (const property of input.properties ?? []) {
    const description = property.schema.description;
    if (description !== undefined) words[property.name] = description;
  }
  return words;
}

/** A script's interface in words, from its typed header. */
export function scriptWords(header: ScriptHeader): ScriptWords {
  return {
    does: header.description,
    args: argsText(header.input),
    ...(header.output === undefined
      ? {}
      : { returns: outputText(header.output) }),
  };
}

/**
 * The section where the server serves `scripts`; `undefined` for none (no
 * library served, or none of its scripts in this view). It names the tool
 * that lists them, never the list: a client cuts a long description, and
 * the scripts after the cut are then unknown to the model.
 */
export function librarySection(
  scripts: readonly LibraryScriptInterface[],
  compact = false,
): LibrarySection | undefined {
  return scripts.length === 0
    ? undefined
    : {
        [minted]: true,
        text: compact ? COMPACT_LIBRARY_SECTION_TEXT : LIBRARY_SECTION_TEXT,
      };
}

/**
 * `description` with `section` as its library section, assembled again
 * from its parts — a section it carried replaced, removed where `section`
 * is `undefined`; a description not assembled is returned unchanged.
 */
export function withLibrarySection(
  description: string,
  section: LibrarySection | undefined,
): string {
  const parts = partsOfDescription(description);
  if (parts === undefined || parts.library === section) return description;
  const { library: _carried, ...rest } = parts;
  return toolDescription(
    section === undefined ? rest : { ...rest, library: section },
  );
}
