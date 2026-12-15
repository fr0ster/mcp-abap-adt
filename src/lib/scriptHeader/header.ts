/**
 * A script's typed header: the one source of its interface, a leading
 * `/** … *\/` block at the top of the script. Plain code, no pattern.
 *
 * ```js
 * /**
 *  * @script word-stats
 *  * @description Counts the words of a text; returns the count and the
 *  * most frequent words; stores nothing.
 *  * @input {"type": "object",
 *  *   "properties": {"text": {"type": "string", "description": "The text."}},
 *  *   "required": ["text"]}
 *  * @output {"type": "object",
 *  *   "properties": {"words": {"type": "integer"}}, "required": ["words"]}
 *  *\/
 * ```
 *
 * - `@script <name>`: the script's name, letters, digits, `-` and `_`.
 * - `@description <text>`: in words, what the script returns and whether
 *   it stores resources — or that it returns nothing. Lines that are not a
 *   tag continue it; it is read as one line.
 * - `@input <JSON Schema>`: what `args` must be, an object schema. Its JSON
 *   may run over several lines, up to the next tag, an empty line or the
 *   end of the block.
 * - `@output <JSON Schema>`: what the script returns; absent, it returns
 *   nothing.
 *
 * A block is a typed header when it carries `@script`; one without it, or
 * a script without a leading block, has none and runs unchecked. Every other
 * tag (`@calls`, `@set`, `@group`, …) is kept, in order, for whoever reads
 * it. Each line's leading `*` and white space are dropped; the block ends
 * at the first `*\/`, so the header's text never holds one.
 */
import {
  isJsonObject,
  type JsonObject,
  type JsonValue,
  parseJson,
} from '../json';
import {
  membersText,
  outputText,
  readSchema,
  type ScriptSchema,
  schemaJsonText,
  schemaProblems,
} from './schema';

/** A tag of the block other than the header's own: its name and its text. */
export interface ScriptHeaderTag {
  readonly name: string;
  readonly text: string;
}

/** A script's interface, as its header declares it. */
export interface ScriptHeader {
  readonly name: string;
  readonly description: string;
  readonly input: ScriptSchema;
  /** `@input` as written, quoted by a refusal. */
  readonly inputSource: JsonObject;
  /** Absent: the script returns nothing. */
  readonly output?: ScriptSchema | undefined;
  readonly outputSource?: JsonObject | undefined;
  /** Every other tag, in order. */
  readonly tags: readonly ScriptHeaderTag[];
}

/** A header that could not be read: what is wrong with it, each in words. */
export interface ScriptHeaderProblems {
  readonly problems: readonly string[];
}

/** The tags whose text is JSON, its lines joined by line breaks. */
const JSON_TAGS: readonly string[] = ['input', 'output'];

/** Whether `character` is white space (`String.prototype.trim`'s set). */
function isSpace(character: string): boolean {
  return character.trim() === '';
}

/** `text` split at its first run of white space: the word, then the rest trimmed. */
function firstWord(text: string): { word: string; rest: string } {
  let end = 0;
  while (end < text.length && !isSpace(text.charAt(end))) end += 1;
  return { word: text.slice(0, end), rest: text.slice(end).trim() };
}

/** Whether `name` is a plain name: ASCII letters, digits, `-` and `_`. */
export function isPlainScriptName(name: string): boolean {
  if (name.length === 0) return false;
  for (let i = 0; i < name.length; i += 1) {
    const code = name.charCodeAt(i);
    const letterOrDigit =
      (code >= 48 && code <= 57) ||
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122);
    if (!letterOrDigit && code !== 45 && code !== 95) return false;
  }
  return true;
}

/** The lines inside the leading `/** … *\/` block, or `undefined` for none. */
function blockLines(code: string): string[] | undefined {
  const start = code.trimStart();
  if (!start.startsWith('/**')) return undefined;
  const end = start.indexOf('*/', 3);
  if (end === -1) return undefined;
  return start
    .slice(3, end)
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      return (trimmed.startsWith('*') ? trimmed.slice(1) : trimmed).trim();
    });
}

interface OpenTag {
  readonly name: string;
  readonly lines: string[];
}

/** The tags of a block's lines, in order, each with the lines it runs over. */
function tagsOf(lines: readonly string[]): OpenTag[] {
  const tags: OpenTag[] = [];
  let open: OpenTag | undefined;
  for (const line of lines) {
    if (line.startsWith('@')) {
      const { word, rest } = firstWord(line.slice(1));
      open = { name: word, lines: rest === '' ? [] : [rest] };
      tags.push(open);
    } else if (line === '') {
      open = undefined;
    } else if (open !== undefined) {
      open.lines.push(line);
    }
  }
  return tags;
}

/** A tag's text: a JSON tag's lines joined by line breaks, any other's by spaces. */
function textOf(tag: OpenTag): string {
  return tag.lines.join(JSON_TAGS.includes(tag.name) ? '\n' : ' ').trim();
}

/** The JSON of a tag's text as a JSON object, or a problem in words. */
function jsonTag(
  name: string,
  text: string,
): { readonly json: JsonObject } | { readonly problem: string } {
  const json = parseJson(text);
  if (json === undefined) return { problem: `@${name} is not JSON` };
  if (!isJsonObject(json)) {
    return { problem: `@${name} is not a JSON object` };
  }
  return { json };
}

/**
 * The typed header of `code`: its interface; its problems, each in words
 * (a tag missing, given twice or empty, a name that is not plain, JSON that
 * does not parse, a schema keyword a script does not declare, an `@input`
 * that is not an object schema); or `undefined` when `code` has none (no
 * leading block, or a block without `@script`).
 */
export function parseScriptHeader(
  code: string,
): ScriptHeader | ScriptHeaderProblems | undefined {
  const lines = blockLines(code);
  if (lines === undefined) return undefined;
  const tags = tagsOf(lines);
  if (!tags.some((tag) => tag.name === 'script')) return undefined;
  const problems: string[] = [];
  const single = (name: string): string | undefined => {
    const found = tags.filter((tag) => tag.name === name);
    if (found.length > 1) problems.push(`@${name} is given more than once`);
    const first = found[0];
    if (first === undefined) return undefined;
    const text = textOf(first);
    if (text === '') problems.push(`@${name} is empty`);
    return text === '' ? undefined : text;
  };
  const name = single('script');
  if (name !== undefined && !isPlainScriptName(name)) {
    problems.push(
      '@script must be a plain name: letters, digits, - and _, nothing else',
    );
  }
  const description = single('description');
  const inputText = single('input');
  for (const required of ['description', 'input']) {
    if (!tags.some((tag) => tag.name === required)) {
      problems.push(`@${required} is missing`);
    }
  }
  const outputText = single('output');
  const schemaOf = (
    tag: string,
    text: string | undefined,
  ): { schema: ScriptSchema; source: JsonObject } | undefined => {
    if (text === undefined) return undefined;
    const read = jsonTag(tag, text);
    if ('problem' in read) {
      problems.push(read.problem);
      return undefined;
    }
    const schema = readSchema(read.json, `@${tag}`);
    if ('problems' in schema) {
      problems.push(...schema.problems);
      return undefined;
    }
    return { schema, source: read.json };
  };
  const input = schemaOf('input', inputText);
  if (
    input !== undefined &&
    (input.schema.types === undefined ||
      input.schema.types.length !== 1 ||
      input.schema.types[0] !== 'object')
  ) {
    problems.push('@input must be an object schema: "type": "object"');
  }
  const output = schemaOf('output', outputText);
  if (
    problems.length > 0 ||
    name === undefined ||
    description === undefined ||
    input === undefined
  ) {
    return { problems: problems.length > 0 ? problems : ['unreadable'] };
  }
  return {
    name,
    description,
    input: input.schema,
    inputSource: input.source,
    output: output?.schema,
    outputSource: output?.source,
    tags: tags
      .filter(
        (tag) =>
          tag.name !== 'script' &&
          tag.name !== 'description' &&
          !JSON_TAGS.includes(tag.name),
      )
      .map((tag) => ({ name: tag.name, text: textOf(tag) })),
  };
}

/**
 * A header's interface on one line, what a script's resource description
 * shows: `name(args: types) → { fields } — description`, each arg with its
 * type, an enum's values, `?` after an optional one; the answer's fields
 * from `@output` (`outputText`), left out when the script declares none.
 */
export function scriptSignature(header: ScriptHeader): string {
  const answer =
    header.output === undefined ? '' : `${outputText(header.output)} — `;
  return `${header.name}(${membersText(header.input)}) → ${answer}${header.description}`;
}

/** What in `args` breaks the header's `@input`, each with its place under `at`. */
export function scriptArgsProblems(
  header: ScriptHeader,
  args: JsonValue,
  at = 'args',
): string[] {
  return schemaProblems(header.input, args, at);
}

/**
 * The words of a refusal of `args`: the problems, then the input the
 * script takes, quoted as its header declares it.
 */
export function scriptArgsRefusalWords(
  header: ScriptHeader,
  problems: readonly string[],
): string {
  return `args do not match the input of script ${header.name}: ${problems.join('; ')}. It takes: ${schemaJsonText(header.inputSource)}; nothing was started`;
}

/** The words of a refusal of a script whose header cannot be read. */
export function scriptHeaderRefusalWords(
  problems: readonly string[],
  at?: string,
  outcome = 'nothing was started',
): string {
  return `${at === undefined ? '' : `${at}: `}the script's header (@script) cannot be read: ${problems.join('; ')}; ${outcome}`;
}
