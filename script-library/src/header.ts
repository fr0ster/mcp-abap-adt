/**
 * The header of a library script (spec §4): the `@` lines of the script's
 * leading `/** … *\/` block. Plain code, no pattern.
 *
 * ```js
 * /**
 *  * @summary What the script answers, on one line.
 *  * @arg <name> <type> <description>   (one per arg; none is fine;
 *                                       `[name]` marks an optional one)
 *  * @returns What the script returns.
 *  * @calls <tool>                      (one per tool it calls; `[tool]`
 *                                       marks one it calls only where served)
 *  * @set core|compact
 *  * @group <group>
 *  *\/
 * ```
 *
 * A line that is not a tag continues the prose tag before it (`@summary`,
 * `@returns`, `@arg`); an empty line ends it.
 */

/** One argument a script takes. */
export interface ScriptArg {
  readonly name: string;
  readonly type: string;
  readonly description: string;
  /** Written `[name]`: the script runs without it, and the example omits it. */
  readonly optional?: true;
}

/** What a script's header declares. */
export interface ScriptHeader {
  readonly summary: string;
  readonly args: readonly ScriptArg[];
  readonly returns: string;
  /** The tools the script calls: tool names only, never a value. */
  readonly calls: readonly string[];
  /**
   * Written `[tool]`: a tool the script calls only where it is served, and
   * does without elsewhere; the catalog does not hide the script for it.
   */
  readonly callsWhenServed: readonly string[];
  readonly set: 'core' | 'compact';
  readonly group: string;
}

/** The tags every header must carry, in the order a refusal names them. */
const REQUIRED = ['summary', 'returns', 'calls', 'set', 'group'] as const;

/** The tags whose text may continue on the lines after them: the prose ones. */
const CONTINUED: readonly string[] = ['summary', 'returns', 'arg'];

/** One tag of the block: its name and its text, continuation lines joined. */
interface Tag {
  readonly name: string;
  text: string;
}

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

/** The tags of a block's lines, in order. */
function tagsOf(lines: readonly string[]): Tag[] {
  const tags: Tag[] = [];
  let open: Tag | undefined;
  for (const line of lines) {
    if (line.startsWith('@')) {
      const { word, rest } = firstWord(line.slice(1));
      const tag = { name: word, text: rest };
      tags.push(tag);
      open = CONTINUED.includes(word) ? tag : undefined;
    } else if (line === '') {
      open = undefined;
    } else if (open !== undefined) {
      open.text = open.text === '' ? line : `${open.text} ${line}`;
    }
  }
  return tags;
}

/**
 * An `@arg` tag's text as an arg, or `undefined` when a part is missing.
 * A name in brackets (`[name]`) is an optional arg.
 */
function argOf(text: string): ScriptArg | undefined {
  const name = firstWord(text);
  const type = firstWord(name.rest);
  const bracketed = name.word.startsWith('[') && name.word.endsWith(']');
  const bare = bracketed ? name.word.slice(1, -1) : name.word;
  if (bare === '' || type.word === '' || type.rest === '') {
    return undefined;
  }
  return {
    name: bare,
    type: type.word,
    description: type.rest,
    ...(bracketed ? { optional: true as const } : {}),
  };
}

/**
 * The header of `code`, or the tags it is missing: a required tag absent
 * or empty, no `@calls` but `[tool]` ones or a `[]` (named `calls`), a
 * `@set` other than `core` or `compact`, an `@arg` without a name, a type
 * or a description (named `arg`). A file without a leading
 * block misses every required tag. A single tag given twice keeps its
 * first.
 */
export function parseHeader(
  code: string,
): ScriptHeader | { readonly missing: readonly string[] } {
  const tags = tagsOf(blockLines(code) ?? []);
  const first = (name: string): string =>
    tags.find((tag) => tag.name === name && tag.text !== '')?.text ?? '';
  const summary = first('summary');
  const returns = first('returns');
  const group = first('group');
  const setText = first('set');
  const set = setText === 'core' || setText === 'compact' ? setText : undefined;
  const calls: string[] = [];
  const callsWhenServed: string[] = [];
  let badCall = false;
  for (const tag of tags) {
    if (tag.name !== 'calls' || tag.text === '') continue;
    if (tag.text.startsWith('[') && tag.text.endsWith(']')) {
      const tool = tag.text.slice(1, -1);
      if (tool === '') badCall = true;
      else callsWhenServed.push(tool);
    } else {
      calls.push(tag.text);
    }
  }
  const args: ScriptArg[] = [];
  let badArg = false;
  for (const tag of tags) {
    if (tag.name !== 'arg') continue;
    const arg = argOf(tag.text);
    if (arg === undefined) badArg = true;
    else args.push(arg);
  }
  const present: Readonly<Record<(typeof REQUIRED)[number], boolean>> = {
    summary: summary !== '',
    returns: returns !== '',
    calls: calls.length > 0 && !badCall,
    set: set !== undefined,
    group: group !== '',
  };
  const missing: string[] = REQUIRED.filter((tag) => !present[tag]);
  if (badArg) missing.push('arg');
  if (missing.length > 0 || set === undefined) return { missing };
  return { summary, args, returns, calls, callsWhenServed, set, group };
}
