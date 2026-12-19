/**
 * The library section of the tools that run a script by its URI
 * (`RunScript`, `RunScripts`, compact `HandlerScriptRun`,
 * `HandlerScriptRuns`): every library script the server serves, generated
 * from its typed header — its URI, what it does and returns (`@description`),
 * its args (`@input`) with their types, enums, `?` after an optional
 * one and the mode each belongs to, and the fields it answers (`@output`). The tool list is what a model always
 * reads; a script listed there is called right without a catalog read.
 *
 * Generated, never written: only {@link librarySection} makes one, from the
 * headers a resource provider serves in the server's view. The description
 * rules hold the hand-written parts (purpose, notes); this block is the
 * headers' own text and is checked against them instead
 * (`src/__tests__/unit/descriptions/librarySection.test.ts`). Plain code,
 * no pattern.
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
  /** Its lines of the section ({@link libraryScriptLines}), where the provider has them ready; absent, they are written from the header. */
  readonly lines?: readonly string[] | undefined;
}

/** Only this module mints a section. */
const minted: unique symbol = Symbol('librarySection');

/** The generated library section; only {@link librarySection} makes one. */
export interface LibrarySection {
  readonly [minted]: true;
  readonly text: string;
}

/** The line the section opens with: how to read the entries below it. */
export const LIBRARY_SECTION_HEADING =
  'Library scripts, run by script_uri with args (? marks an optional arg; (with …) the mode it belongs to); returns: the fields the answer holds:';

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
 * One script's lines: its URI and what it does, its args, then the fields
 * it answers (`returns`, from `@output`; none when it declares no output).
 */
export function libraryScriptLines(
  script: Pick<LibraryScriptInterface, 'uri' | 'header'>,
): readonly string[] {
  const output = script.header.output;
  return [
    `- ${script.uri}: ${script.header.description}`,
    `  args: ${argsText(script.header.input)}`,
    ...(output === undefined ? [] : [`  returns: ${outputText(output)}`]),
  ];
}

/**
 * The section of `scripts`, grouped by their group in the order each group
 * first appears, each group's scripts in their order; `undefined` for none
 * (no library served, or none of its scripts in this view).
 */
export function librarySection(
  scripts: readonly LibraryScriptInterface[],
): LibrarySection | undefined {
  if (scripts.length === 0) return undefined;
  const groups: string[] = [];
  for (const script of scripts) {
    if (!groups.includes(script.group)) groups.push(script.group);
  }
  const text = [
    LIBRARY_SECTION_HEADING,
    ...groups.flatMap((group) => [
      `${group}:`,
      ...scripts
        .filter((script) => script.group === group)
        .flatMap((script) => script.lines ?? libraryScriptLines(script)),
    ]),
  ].join('\n');
  return { [minted]: true, text };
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
