/**
 * An own guide: one `SKILL.md` by the Agent Skills specification. Its
 * frontmatter is checked when it is written, by that specification's rules
 * for `name` and `description`; its other fields pass unread, and so does
 * the text below.
 */
import type { JsonValue } from '../json.js';
import { readFrontmatter } from './frontmatter.js';

const NAME_MAX = 64;
const DESCRIPTION_MAX = 1024;

/** What a guide is, in one line: what a refused one is corrected from. */
export const GUIDE_FORMAT_WORDS = `A guide is one SKILL.md: a line ---, then in YAML name (1 to ${NAME_MAX} characters: a to z, 0 to 9 and single hyphens, none at either end) and description (1 to ${DESCRIPTION_MAX} characters), a line ---, then the text.`;

function isNameCharacter(character: string): boolean {
  return (
    (character >= 'a' && character <= 'z') ||
    (character >= '0' && character <= '9') ||
    character === '-'
  );
}

function nameFaults(name: JsonValue | undefined): readonly string[] {
  if (name === undefined || name === null) return ['name is missing'];
  if (typeof name !== 'string') return ['name is not text: put it in quotes'];
  const characters = [...name];
  return [
    ...(characters.length >= 1 && characters.length <= NAME_MAX
      ? []
      : [`name has ${characters.length} characters, not 1 to ${NAME_MAX}`]),
    ...(characters.every(isNameCharacter)
      ? []
      : ['name holds a character other than a to z, 0 to 9 and the hyphen']),
    ...(name.startsWith('-') || name.endsWith('-') || name.includes('--')
      ? ['name begins or ends with a hyphen, or has two in a row']
      : []),
  ];
}

function descriptionFaults(
  description: JsonValue | undefined,
): readonly string[] {
  if (description === undefined || description === null) {
    return ['description is missing'];
  }
  if (typeof description !== 'string') {
    return ['description is not text: put it in quotes'];
  }
  if (description.trim() === '') return ['description is empty'];
  const { length } = [...description];
  return length <= DESCRIPTION_MAX
    ? []
    : [`description has ${length} characters, not 1 to ${DESCRIPTION_MAX}`];
}

/** Every fault of the frontmatter of the guide `text`; empty: it can be kept. */
export function guideFaults(text: string): readonly string[] {
  const read = readFrontmatter(text);
  if (read === undefined) {
    return ['it has no frontmatter: its first line is not ---'];
  }
  if ('faults' in read) return read.faults;
  return [
    ...nameFaults(read.keys.name),
    ...descriptionFaults(read.keys.description),
  ];
}
