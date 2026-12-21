/**
 * A group's catalog (spec §4): the group's use text (`USE.md`) and, for
 * each script the view may see, its section and what its typed header
 * declares — its interface on one line, description, args, what it returns
 * —, its calls and the shallowest run the view allows. The words are
 * finished pieces ({@link ScriptPieces}, {@link UsePieces}), generated from
 * the headers and the use texts at build (`shippedPieces.ts`); a catalog
 * puts those of the visible scripts in order. Plain code, no pattern.
 */
import {
  memberTypeText,
  offersValue,
  type ProviderSetKind,
  type ProviderView,
  type ScriptSchema,
  scriptSignature,
  uriRunnable,
} from '@mcp-abap-adt/lib/embeddable';
import type { LibraryHeader } from './header.js';

/**
 * A group's use text, read from its `USE.md`: an intro, which names no
 * script; single-script sections (`## <name>`, `scripts` that one name);
 * and composition sections (`## composition: <name>, <name>…`), rendered
 * after the single ones. A section is rendered only when every script it
 * names is visible.
 */
export interface UseText {
  readonly intro: string;
  readonly sections: readonly {
    readonly scripts: readonly string[];
    readonly text: string;
  }[];
}

/** One script of the library: where its source sits, its header, its code. */
export interface LibraryScript {
  readonly group: string;
  readonly set: 'core' | 'compact';
  readonly name: string;
  readonly header: LibraryHeader;
  readonly code: string;
}

/** The tool that runs a script in `setKind`, as lib's `uriRunnable` names it. */
export function runToolOf(setKind: ProviderSetKind): string {
  return setKind === 'compact' ? 'HandlerScriptRun' : 'RunScript';
}

/** The heading that starts a composition section. */
const COMPOSITION = 'composition:';

/** A section heading's script names: one, or a composition's list. */
function scriptsOf(heading: string): string[] {
  if (!heading.startsWith(COMPOSITION)) return [heading];
  return heading
    .slice(COMPOSITION.length)
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '');
}

/** An open code fence: its character (`` ` `` or `~`) and its length. */
interface Fence {
  readonly character: string;
  readonly length: number;
}

/** `line` without up to three leading spaces, or `undefined` past that (indented code). */
function unindented(line: string): string | undefined {
  let at = 0;
  while (at < line.length && line.charAt(at) === ' ') at += 1;
  return at > 3 ? undefined : line.slice(at);
}

/** The length of the run of `character` that starts `text`. */
function runOf(text: string, character: string): number {
  let length = 0;
  while (text.charAt(length) === character) length += 1;
  return length;
}

/** The fence `line` opens: three or more `` ` `` or `~` (CommonMark); else `undefined`. */
function opensFence(line: string): Fence | undefined {
  const text = unindented(line);
  if (text === undefined) return undefined;
  for (const character of ['`', '~']) {
    const length = runOf(text, character);
    if (length < 3) continue;
    // A backtick fence's info string holds no backtick.
    if (character === '`' && text.slice(length).includes('`')) return undefined;
    return { character, length };
  }
  return undefined;
}

/** Whether `line` closes `fence`: the same character, at least as many, nothing after but spaces and tabs. */
function closes(line: string, fence: Fence): boolean {
  const text = unindented(line);
  if (text === undefined) return false;
  const length = runOf(text, fence.character);
  if (length < fence.length) return false;
  // Only spaces and tabs may follow the run (CommonMark), not every white space.
  for (const character of text.slice(length)) {
    if (character !== ' ' && character !== '\t') return false;
  }
  return true;
}

/**
 * The use text of a `USE.md`: everything before the first `## ` heading is
 * the intro; each `## ` heading outside a fenced code block (`` ``` `` or
 * `~~~`, closed by a run of the same character at least as long) starts a section,
 * which runs to the next. A composition section is one whose heading
 * starts `composition:`.
 */
export function parseUse(markdown: string): UseText {
  const intro: string[] = [];
  const sections: { scripts: string[]; lines: string[] }[] = [];
  let fence: Fence | undefined;
  for (const line of markdown.split('\n')) {
    if (fence !== undefined) {
      if (closes(line, fence)) fence = undefined;
    } else {
      fence = opensFence(line);
    }
    if (fence === undefined && line.startsWith('## ')) {
      sections.push({ scripts: scriptsOf(line.slice(3).trim()), lines: [] });
      continue;
    }
    const open = sections.at(-1);
    (open === undefined ? intro : open.lines).push(line);
  }
  return {
    intro: intro.join('\n').trim(),
    sections: sections.map((section) => ({
      scripts: section.scripts,
      text: section.lines.join('\n').trim(),
    })),
  };
}

/** Every URI of the library starts with it. */
export const LIBRARY_PREFIX = 'mcp-abap://library/';

/** The URI of a group's catalog. */
export function catalogUri(group: string): string {
  return `${LIBRARY_PREFIX}${group}`;
}

/** The URI of a script: one per script, whatever its set. */
export function scriptUri(script: LibraryScript): string {
  return `${LIBRARY_PREFIX}${script.group}/${script.name}.js`;
}

/**
 * Whether `view` may see `script`, one of `scripts` (the library): where
 * code runs on the system (`view.codeRuns`; a script run is a code run,
 * and none runs on a legacy system — owner, 2026-12-15); of the view's
 * set and of its system kind (`@kind`; a script carrying one is
 * hidden where the server states another or none); every tool it calls
 * (not a `[tool]` it calls only where served) a script's tool, its
 * registered schema offering the value the script sends (`@calls
 * HandlerCreate CLASS`; owner, 2026-12-15 — the catalog no longer checks
 * tools only); every script it runs (`@runs`) a visible one of `scripts`,
 * of the same set, and a script able to run a script by its URI; and
 * runnable by its URI by the model or by a script; and the levels its runs
 * go below it (`@runs`, and theirs) within the nesting depth, one more
 * where only a script can run it (a script running one that runs others
 * reaches two levels down). A value the script does not name, denied, is
 * refused at the call.
 */
export function visible(
  script: LibraryScript,
  view: ProviderView,
  scripts: readonly LibraryScript[],
): boolean {
  return (
    visibleUnder(script, view, scripts, new Set()) &&
    levelsBelow(script, scripts) + (uriRunnable(view, 'model') ? 0 : 1) <=
      (view.nestingDepth ?? 0)
  );
}

/**
 * How many levels of runs `script` makes below itself: none without
 * `@runs`, else one more than the deepest of the scripts it runs, of its
 * set. A script met again (a cycle, never visible) adds none.
 */
function levelsBelow(
  script: LibraryScript,
  scripts: readonly LibraryScript[],
  open: ReadonlySet<LibraryScript> = new Set(),
): number {
  const inner = new Set([...open, script]);
  const below = script.header.runs.flatMap((path) => {
    const run = scripts.find(
      (each) =>
        each.set === script.set && `${each.group}/${each.name}` === path,
    );
    return run === undefined || inner.has(run)
      ? []
      : [levelsBelow(run, scripts, inner)];
  });
  return script.header.runs.length === 0 ? 0 : 1 + Math.max(0, ...below);
}

/** {@link visible}, `open` the scripts whose visibility is being decided: one met again is not visible (a cycle runs nothing). */
function visibleUnder(
  script: LibraryScript,
  view: ProviderView,
  scripts: readonly LibraryScript[],
  open: ReadonlySet<LibraryScript>,
): boolean {
  if (open.has(script)) return false;
  const { header } = script;
  const inner = new Set([...open, script]);
  return (
    view.codeRuns &&
    script.set === view.setKind &&
    (header.kind === undefined || header.kind === view.systemKind) &&
    header.calls.every((call) => {
      const tool = view.scriptTools.get(call.tool);
      return (
        tool !== undefined &&
        (call.value === undefined || offersValue(tool, call.value))
      );
    }) &&
    rfcReady(header.rfc, view) &&
    (header.runs.length === 0 || uriRunnable(view, 'script')) &&
    header.runs.every((path) => {
      const run = scripts.find(
        (each) =>
          each.set === script.set && `${each.group}/${each.name}` === path,
      );
      return run !== undefined && visibleUnder(run, view, scripts, inner);
    }) &&
    (uriRunnable(view, 'model') || uriRunnable(view, 'script'))
  );
}

/**
 * Whether the function modules a script needs (`@rfc`) can be called on the
 * view: none needed, or an RFC destination stated with every one on the
 * operator's allow list.
 */
function rfcReady(modules: readonly string[], view: ProviderView): boolean {
  if (modules.length === 0) return true;
  const rfc = view.rfc;
  return (
    rfc !== undefined &&
    rfc.connected &&
    modules.every((module) => rfc.modules.has(module))
  );
}

/**
 * The args of an example run: each required arg by name — where none is
 * required, those of the first alternative the input names (`anyOf`). No
 * value is filled in: a script reads the run's bound of calls in flight
 * from `mcp.parallelCalls`.
 */
function exampleArgs(script: LibraryScript): string {
  const input = script.header.script.input;
  const parts =
    (input.required ?? []).length > 0
      ? (input.required ?? [])
      : (input.anyOf?.[0]?.required ?? []);
  return parts.length === 0 ? '{}' : `{ ${parts.join(', ')} }`;
}

/**
 * The run lines of `script`: the model's own run by its URI, and the run
 * one level deep, a script running it with `mcp.call`. Never deeper.
 */
function runLines(script: LibraryScript): ScriptPieces['run'] {
  const run = runToolOf(script.set);
  const input = `{ script_uri: '${scriptUri(script)}', args: ${exampleArgs(script)} }`;
  return {
    model: `- Run: \`${run}(${input})\``,
    script: `- Run from a script: \`mcp.call('${run}', ${input})\``,
  };
}

/** An object schema's members, one line each: name, type, optional, description. */
function memberLines(schema: ScriptSchema, indent: string): string[] {
  return (schema.properties ?? []).map((property) => {
    const optional = (schema.required ?? []).includes(property.name)
      ? ''
      : ', optional';
    const words = property.schema.description;
    return `${indent}- \`${property.name}\` (${memberTypeText(property.schema)}${optional})${words === undefined ? '' : `: ${words}`}`;
  });
}

/** What a script returns, from its `@output`: its words and its members; absent, nothing. */
function returnsLines(output: ScriptSchema | undefined): string[] {
  if (output === undefined) return ['- Returns: nothing'];
  const members = memberLines(output, '  ');
  return [
    `- Returns: ${output.description ?? memberTypeText(output)}`,
    ...members,
  ];
}

/** The words of one script, each finished: what the library shows of it, whatever the view. */
export interface ScriptPieces {
  readonly uri: string;
  /** Its interface on one line: its description in the listing. */
  readonly signature: string;
  /** The size of its code in UTF-8 bytes. */
  readonly bytes: number;
  /** Its block of the catalog: its heading, section and facts, up to the tools it calls. */
  readonly block: string;
  /** The last line of its block: its run by the model, or from a script. */
  readonly run: { readonly model: string; readonly script: string };
}

/** The words of a group's use text, each finished. */
export interface UsePieces {
  readonly intro: string;
  /** Each composition's block, shown where every script it names is. */
  readonly compositions: readonly {
    readonly scripts: readonly string[];
    readonly text: string;
  }[];
}

/** {@link UsePieces} of `use`. */
export function usePieces(use: UseText): UsePieces {
  return {
    intro: use.intro,
    compositions: use.sections
      .filter((section) => section.scripts.length > 1)
      .map((section) => ({
        scripts: section.scripts,
        text: [
          `## ${COMPOSITION} ${section.scripts.join(', ')}`,
          '',
          ...(section.text === '' ? [] : [section.text, '']),
        ].join('\n'),
      })),
  };
}

/** The block of `script`, `section` its group's words on it, up to the tools it calls. */
function scriptBlock(script: LibraryScript, section: string): string {
  const { header } = script;
  const input = header.script.input;
  const args =
    (input.properties ?? []).length === 0
      ? ['- Args: none']
      : ['- Args:', ...memberLines(input, '  ')];
  const alternatives = (input.anyOf ?? []).flatMap((alternative) =>
    (alternative.required ?? []).length === 0
      ? []
      : [(alternative.required ?? []).join(' and ')],
  );
  return [
    `## ${script.name}`,
    '',
    ...(section === '' ? [] : [section, '']),
    `- URI: \`${scriptUri(script)}\``,
    `- Interface: \`${scriptSignature(header.script)}\``,
    ...(input.description === undefined
      ? []
      : [`- What it does: ${input.description}`]),
    ...args,
    ...(alternatives.length === 0
      ? []
      : [`- Give: ${alternatives.join(', or ')}`]),
    ...returnsLines(header.script.output),
    `- Calls: ${header.calls.map((call) => (call.value === undefined ? `\`${call.tool}\`` : `\`${call.tool}\` \`${call.value}\``)).join(', ')}`,
    ...(header.rfc.length === 0
      ? []
      : [
          `- Calls over RFC (mcp.rfcCall): ${header.rfc.map((module) => `\`${module}\``).join(', ')}`,
        ]),
  ].join('\n');
}

/** {@link ScriptPieces} of `script`, `use` its group's use text. */
export function scriptPieces(
  script: LibraryScript,
  use: UseText | undefined,
): ScriptPieces {
  const uri = scriptUri(script);
  const section = use?.sections.find(
    (each) => each.scripts.length === 1 && each.scripts[0] === script.name,
  );
  return {
    uri,
    signature: scriptSignature(script.header.script),
    bytes: Buffer.byteLength(script.code, 'utf8'),
    block: scriptBlock(script, section?.text ?? ''),
    run: runLines(script),
  };
}

/**
 * The tools a script calls only where served, those the view serves: the
 * script does without the others, and the catalog names none of them.
 */
function whenServed(
  tools: readonly string[],
  view: ProviderView,
): readonly string[] {
  const served = tools.filter((tool) => view.scriptTools.has(tool));
  return served.length === 0
    ? []
    : [
        `- Also calls, where served: ${served.map((tool) => `\`${tool}\``).join(', ')}`,
      ];
}

/**
 * The function modules a script calls only where allowed, those the view
 * allows on an RFC destination: the script does without the others.
 */
function rfcWhenAllowed(
  modules: readonly string[],
  view: ProviderView,
): readonly string[] {
  const rfc = view.rfc;
  const allowed =
    rfc === undefined || !rfc.connected
      ? []
      : modules.filter((module) => rfc.modules.has(module));
  return allowed.length === 0
    ? []
    : [
        `- Also calls over RFC, where allowed: ${allowed.map((module) => `\`${module}\``).join(', ')}`,
      ];
}

/** A script of the library with its words. */
export interface WordedScript extends LibraryScript {
  readonly pieces: ScriptPieces;
}

/**
 * The catalog of `group` under `view`: its title, `together` (what the
 * library says of running these scripts together, where it says anything),
 * its intro, the block of each of `scripts` (visible ones of that group, in
 * order), then each composition whose every script is among them.
 */
export function renderCatalog(
  group: string,
  scripts: readonly WordedScript[],
  use: UsePieces | undefined,
  view: ProviderView,
  together?: string,
): string {
  const names = new Set(scripts.map((script) => script.name));
  const caller = uriRunnable(view, 'model') ? 'model' : 'script';
  return [
    `# Script library: ${group}`,
    '',
    ...(together === undefined ? [] : [together, '']),
    ...(use === undefined || use.intro === '' ? [] : [use.intro, '']),
    ...scripts.flatMap(({ header, pieces }) => [
      pieces.block,
      ...whenServed(header.callsWhenServed, view),
      ...rfcWhenAllowed(header.rfcWhenAllowed, view),
      pieces.run[caller],
      '',
    ]),
    ...(use?.compositions ?? [])
      .filter((section) => section.scripts.every((name) => names.has(name)))
      .map((section) => section.text),
  ].join('\n');
}
