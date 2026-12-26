import { typeCodesIn } from '../../../lib/description/purpose';

/**
 * The rules a tool's description is held to (plan step 10.4): its purpose
 * is one sentence of at most `PURPOSE_LIMIT` characters, and it never says a word of the answer's form or of how the tool
 * works (`FORM_MARKERS`) — the `detail` parameter's shared text alone
 * describes form. Adding a marker is a reviewed change of this file.
 */

/** Words of negation, and of replaced or migrated work: none stands in served words. */
export const NEGATIONS: ReadonlySet<string> = new Set([
  'not',
  'no',
  'never',
  'nothing',
  'none',
  'neither',
  'nor',
  'without',
  'cannot',
  "can't",
  "doesn't",
  "don't",
  "isn't",
  "won't",
  'instead',
  'formerly',
  'deprecated',
  'removed',
  'replaces',
  'migrate',
]);

/** A letter of any script, or an apostrophe (straight or typographic). */
function isProseCharacter(character: string): boolean {
  if (character === "'" || character === '’') return true;
  return character.toLowerCase() !== character.toUpperCase();
}

/** The description's word tokens, lower-cased, typographic apostrophes straightened. */
export function wordsOf(text: string): string[] {
  const words: string[] = [];
  let current = '';
  for (const character of text) {
    if (isProseCharacter(character)) {
      current += character === '’' ? "'" : character;
      continue;
    }
    if (current !== '') words.push(current.toLowerCase());
    current = '';
  }
  if (current !== '') words.push(current.toLowerCase());
  return words;
}

/** A listed word, or any contracted negation (a token ending in n't). */
export function isNegation(word: string): boolean {
  return NEGATIONS.has(word) || word.endsWith("n't");
}

/** The negations `text` holds, each once, in order. */
export function negationsIn(text: string): string[] {
  return [...new Set(wordsOf(text).filter(isNegation))];
}

/** The longest purpose sentence, in characters. */
export const PURPOSE_LIMIT = 160;

/** Words and signs of an answer's form or a tool's mechanism, compared case-insensitively. */
export const FORM_MARKERS: readonly string[] = [
  '{',
  '}',
  '[',
  ']',
  '`',
  '#',
  'json',
  'tsv',
  'xml',
  'list of',
  'flat',
  'tree',
  'array',
  'row',
  'rows',
  'column',
  'columns',
  'entry',
  'entries',
  'batch',
  'envelope',
  'request',
  'requests',
  'node structure',
  'nodestructure',
  'endpoint',
  'parse',
  'document',
  'field',
  'fields',
  'returns',
  'answers',
  'line',
  'lines',
  'indented',
  'mark',
  'tab',
  'list-of',
  'parsed',
  'read with',
  'at raw',
  'terse',
  'medium',
  'full',
  'raw',
  'read by',
];

/**
 * The one marker a note may say: the batch note's `batch` (batch mode is
 * what it tells of), named here so nothing else passes unseen.
 */
export const NOTE_EXCEPTIONS: Readonly<Record<string, readonly string[]>> = {
  batch: ['batch'],
};

function isWordCharacter(character: string | undefined): boolean {
  if (character === undefined || character === '') return false;
  const lower = character.toLowerCase();
  return (
    (lower >= 'a' && lower <= 'z') ||
    (character >= '0' && character <= '9') ||
    character === '_'
  );
}

/** Whether `marker` is a word (letters and spaces), matched on word boundaries. */
function isWordMarker(marker: string): boolean {
  for (const character of marker) {
    if (character !== ' ' && !isWordCharacter(character)) return false;
  }
  return true;
}

/** The markers `text` holds: a word marker on word boundaries, a sign anywhere. */
export function markersIn(text: string): string[] {
  const lower = text.toLowerCase();
  return FORM_MARKERS.filter((marker) => {
    if (!isWordMarker(marker)) return lower.includes(marker);
    let from = 0;
    for (;;) {
      const at = lower.indexOf(marker, from);
      if (at < 0) return false;
      const before = lower[at - 1];
      const after = lower[at + marker.length];
      if (!isWordCharacter(before) && !isWordCharacter(after)) return true;
      from = at + 1;
    }
  });
}

/** What breaks the purpose rules in `text`, each fault in words; none for a good purpose. */
export function purposeFaults(text: string, types?: string): string[] {
  const faults: string[] = [];
  // The object types a compact purpose names come from its schema enum:
  // counted as one word.
  // The type codes beside the objects are generated too: not counted.
  const length =
    (types === undefined
      ? text.length
      : text.length - types.length + 'types'.length) -
    (types === undefined ? typeCodesIn(text).length : 0);
  if (length > PURPOSE_LIMIT) {
    faults.push(`longer than ${PURPOSE_LIMIT} characters (${length})`);
  }
  const trimmed = text.trim();
  if (!trimmed.endsWith('.')) faults.push('does not end with a full stop');
  const body = trimmed.slice(0, -1);
  if (text.includes('\n') || text.includes('\r')) {
    faults.push('holds a line break');
  }
  if (text.includes('..')) faults.push('holds ".."');
  const characters = [...body];
  const second = characters.some((character, i) => {
    if (character === '?' || character === '!') return true;
    if (character !== '.') return false;
    // A full stop followed by any white space, then more text: a second
    // sentence (a tab or a line break as well as a space).
    const next = characters[i + 1];
    return (
      next !== undefined &&
      next.trim() === '' &&
      body.slice(i + 1).trim() !== ''
    );
  });
  if (second) faults.push('holds more than one sentence');
  for (const marker of markersIn(text)) faults.push(`says "${marker}"`);
  return faults;
}

/** What breaks the rules in a note: a marker of form, but its named exception. */
export function noteFaults(
  text: string,
  kind: keyof typeof NOTE_EXCEPTIONS | 'long',
): string[] {
  const allowed = new Set(NOTE_EXCEPTIONS[kind] ?? []);
  return markersIn(text)
    .filter((marker) => !allowed.has(marker))
    .map((marker) => `says "${marker}"`);
}

/**
 * The level names: words of form everywhere but in the `detail` parameter's
 * shared text, the one place they belong (the owner's option A).
 */
export const LEVEL_NAMES: readonly string[] = [
  'terse',
  'medium',
  'full',
  'raw',
];

/** What breaks the rules in the shared `detail` text: a marker of form, its level names excepted. */
export function detailFaults(text: string): string[] {
  return markersIn(text)
    .filter((marker) => !LEVEL_NAMES.includes(marker))
    .map((marker) => `says "${marker}"`);
}

/** The tags a description may open with, rendered. */
export const TAGS: readonly string[] = [
  '[read-only]',
  '[low-level]',
  '[debug]',
];

/**
 * The words of what comes back a compact description may use (owner,
 * 2026-12-25): in one sentence at most, never a word of how the tool works.
 */
export const WHAT_COMES_BACK: readonly string[] = [
  'list of',
  'field',
  'fields',
  'row',
  'rows',
  'column',
  'columns',
  'entry',
  'entries',
  'json',
  'tree',
  'flat',
  'array',
];

/** The words of the batch rule: HandlerBatch alone states it. */
export const BATCH_RULE_WORDS: readonly string[] = [
  'batch mode',
  'recordable',
  'recorded under',
];

/** The one compact tool that states the batch rule. */
export const BATCH_RULE_TOOL = 'HandlerBatch';

/**
 * The `object_type` values a compact tool's description may say as words
 * (`_` read as a space): each a word with a meaning of its own there, not
 * the type. HandlerUpdatePartial names its own `include` argument.
 */
export const ENUM_WORD_EXEMPTIONS: Readonly<Record<string, readonly string[]>> =
  {
    HandlerUpdatePartial: ['INCLUDE'],
  };

/** `phrase` (words split by spaces) as a run of `words`, or not. */
function holdsPhrase(words: readonly string[], phrase: string): boolean {
  const wanted = phrase.split(' ').filter((word) => word !== '');
  if (wanted.length === 0) return false;
  for (let at = 0; at + wanted.length <= words.length; at += 1) {
    if (wanted.every((word, i) => words[at + i] === word)) return true;
  }
  return false;
}

/** The sentences of `text`: split after a full stop followed by white space. */
export function sentencesOf(text: string): string[] {
  const sentences: string[] = [];
  let current = '';
  const characters = [...text];
  characters.forEach((character, i) => {
    current += character;
    const next = characters[i + 1];
    if (character === '.' && (next === undefined || next.trim() === '')) {
      if (current.trim() !== '') sentences.push(current.trim());
      current = '';
    }
  });
  if (current.trim() !== '') sentences.push(current.trim());
  return sentences;
}

/**
 * What breaks the compact rules in `tool`'s whole `description`: an
 * `object_type` value said as words (`objectTypes`, its exemptions
 * excepted), an "every … but" or "any … but" phrasing, the batch rule
 * outside HandlerBatch, and the words of what comes back in more than one
 * sentence.
 */
export function compactFaults(
  tool: string,
  description: string,
  objectTypes: readonly string[],
): string[] {
  const faults: string[] = [];
  const words = wordsOf(description);
  const exempt = ENUM_WORD_EXEMPTIONS[tool] ?? [];
  for (const value of objectTypes) {
    if (exempt.includes(value)) continue;
    const phrase = value.toLowerCase().split('_').join(' ');
    if (holdsPhrase(words, phrase)) {
      faults.push(`names the type ${value} as a word`);
    }
  }
  words.forEach((word, at) => {
    if (word !== 'every' && word !== 'any') return;
    const but = words.slice(at + 1, at + 6).indexOf('but');
    if (but >= 0) {
      faults.push(
        `says "${words.slice(at, at + but + 2).join(' ')}": "every X but Y"`,
      );
    }
  });
  const lower = description.toLowerCase();
  if (tool !== BATCH_RULE_TOOL) {
    for (const marker of BATCH_RULE_WORDS) {
      if (lower.includes(marker))
        faults.push(`states the batch rule ("${marker}")`);
    }
  }
  const comesBack = sentencesOf(description).filter((sentence) =>
    markersIn(sentence).some((marker) => WHAT_COMES_BACK.includes(marker)),
  );
  if (comesBack.length > 1) {
    faults.push(`says what comes back in ${comesBack.length} sentences`);
  }
  return faults;
}

/** The words of `text` a type may be: letters, digits, `_` and `/` runs, a closing `/` dropped. */
function typeWordsOf(text: string): string[] {
  const words: string[] = [];
  let current = '';
  const flush = () => {
    const word = current.endsWith('/') ? current.slice(0, -1) : current;
    if (word !== '') words.push(word);
    current = '';
  };
  for (const character of text) {
    const kept =
      (character >= 'A' && character <= 'Z') ||
      (character >= 'a' && character <= 'z') ||
      (character >= '0' && character <= '9') ||
      character === '_' ||
      character === '/';
    if (kept) current += character;
    else flush();
  }
  flush();
  return words;
}

/** Whether `word` is an ADT type code: four capitals or digits, a slash, one or two capitals. */
export function isTypeCode(word: string): boolean {
  const capital = (character: string) => character >= 'A' && character <= 'Z';
  const [main, sub, ...rest] = word.split('/');
  return (
    rest.length === 0 &&
    main !== undefined &&
    sub !== undefined &&
    main.length === 4 &&
    [...main].every(
      (character) =>
        capital(character) || (character >= '0' && character <= '9'),
    ) &&
    sub.length >= 1 &&
    sub.length <= 2 &&
    [...sub].every(capital)
  );
}

/** The words that open an example. */
const EXAMPLE_WORDS: readonly (readonly string[])[] = [
  ['e', 'g'],
  ['such', 'as'],
  ['like'],
];

/** The clauses of a parameter text: split after `.`, `;` or `:` before white space, never inside "e.g.". */
function clausesOf(text: string): string[] {
  const clauses: string[] = [];
  let current = '';
  const characters = [...text];
  characters.forEach((character, at) => {
    current += character;
    const next = characters[at + 1];
    const ends =
      (character === '.' || character === ';' || character === ':') &&
      (next === undefined || next.trim() === '') &&
      !current.endsWith('e.g.');
    if (ends) {
      if (current.trim() !== '') clauses.push(current.trim());
      current = '';
    }
  });
  if (current.trim() !== '') clauses.push(current.trim());
  return clauses;
}

/** Every set of capitalised `enum` values in a JSON schema: each enum one set. */
export function typeEnumsOf(schema: unknown): ReadonlySet<string>[] {
  const sets: ReadonlySet<string>[] = [];
  const walk = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return;
    const values: unknown = Reflect.get(value, 'enum');
    if (Array.isArray(values)) {
      const typed = values.filter(
        (each): each is string =>
          typeof each === 'string' &&
          each.length >= 2 &&
          each === each.toUpperCase() &&
          each !== each.toLowerCase(),
      );
      if (typed.length > 0) sets.push(new Set(typed));
    }
    for (const key of Object.keys(value)) walk(Reflect.get(value, key));
  };
  walk(schema);
  return sets;
}

/**
 * What breaks the types-in-schema rule (owner, 2026-12-25) in one compact
 * parameter text: a clause naming two values of one of the tool's enums
 * (`enums`), two ADT type codes, or an example of a type ("e.g.", "such as",
 * "like" before a value or a code). One value per clause stays: a fact of
 * that value.
 */
export function parameterTypeFaults(
  text: string,
  enums: readonly ReadonlySet<string>[],
): string[] {
  const faults: string[] = [];
  for (const clause of clausesOf(text)) {
    const words = typeWordsOf(clause);
    for (const values of enums) {
      const named = [...new Set(words.filter((word) => values.has(word)))];
      if (named.length >= 2) {
        faults.push(`lists the types ${named.join(', ')}: "${clause}"`);
      }
    }
    const codes = [...new Set(words.filter(isTypeCode))];
    if (codes.length >= 2) {
      faults.push(`lists the type codes ${codes.join(', ')}: "${clause}"`);
    }
    const lower = words.map((word) => word.toLowerCase());
    lower.forEach((_word, at) => {
      for (const opener of EXAMPLE_WORDS) {
        if (!opener.every((part, i) => lower[at + i] === part)) continue;
        const after = words.slice(at + opener.length, at + opener.length + 3);
        if (
          after.some(
            (word) =>
              isTypeCode(word) || enums.some((values) => values.has(word)),
          )
        ) {
          faults.push(`gives an example of a type: "${clause}"`);
        }
      }
    });
  }
  return faults;
}

/** A member of a listed schema (outside the type system), or none. */
function memberOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

/** The `object_type` values a listed schema offers at its top level. */
export function objectTypesOf(inputSchema: unknown): string[] {
  const field = memberOf(memberOf(inputSchema, 'properties'), 'object_type');
  const values = memberOf(field, 'enum');
  return Array.isArray(values)
    ? values.filter((value): value is string => typeof value === 'string')
    : [];
}

/** Every parameter text of a listed schema, with where it sits. */
export function parameterTextsOf(
  value: unknown,
  at: string,
  into: Array<readonly [string, string]>,
): void {
  if (typeof value !== 'object' || value === null) return;
  for (const key of Object.keys(value)) {
    const member: unknown = Reflect.get(value, key);
    if (key === 'description' && typeof member === 'string') {
      into.push([at, member]);
    } else parameterTextsOf(member, `${at}.${key}`, into);
  }
}
