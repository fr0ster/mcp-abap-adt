/**
 * A group's catalog (spec §4): the group's use text (`USE.md`) and, for
 * each script the view may see, its section, URI, summary, args, result,
 * calls and the shallowest run the view allows. Plain code, no pattern.
 */
import {
  type ProviderSetKind,
  type ProviderView,
  uriRunnable,
} from '@mcp-abap-adt/lib/embeddable';
import type { ScriptHeader } from './header.js';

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
  readonly header: ScriptHeader;
  readonly code: string;
}

/** The tool that runs a script in `setKind`, as lib's `uriRunnable` names it. */
function runToolOf(setKind: ProviderSetKind): string {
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

/**
 * The use text of a `USE.md`: everything before the first `## ` heading is
 * the intro; each `## ` heading outside a fenced block starts a section,
 * which runs to the next. A composition section is one whose heading
 * starts `composition:`.
 */
export function parseUse(markdown: string): UseText {
  const intro: string[] = [];
  const sections: { scripts: string[]; lines: string[] }[] = [];
  let fenced = false;
  for (const line of markdown.split('\n')) {
    if (line.trimStart().startsWith('```')) fenced = !fenced;
    if (!fenced && line.startsWith('## ')) {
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
 * Whether `view` may see `script`: of the view's set, every tool it calls
 * a script's tool, and runnable by its URI by the model or by a script. A
 * value the access decision denies (a type, an action) is refused at the
 * call, and the script ends with that error: the catalog checks tools
 * only (owner, 2026-12-13).
 */
export function visible(script: LibraryScript, view: ProviderView): boolean {
  return (
    script.set === view.setKind &&
    script.header.calls.every((tool) => view.scriptTools.has(tool)) &&
    (uriRunnable(view, 'model') || uriRunnable(view, 'script'))
  );
}

/** The args of an example run: each arg by name, `parallel` the view's session keys. */
function exampleArgs(script: LibraryScript, view: ProviderView): string {
  const parts = script.header.args
    .filter((arg) => arg.name !== 'parallel')
    .map((arg) => arg.name);
  if (view.sessionKeys !== undefined) {
    parts.push(`parallel: ${view.sessionKeys}`);
  } else if (script.header.args.some((arg) => arg.name === 'parallel')) {
    parts.push('parallel');
  }
  return parts.length === 0 ? '{}' : `{ ${parts.join(', ')} }`;
}

/**
 * The shallowest run of `script` the view allows: the model's own run
 * where it can run it by its URI; else one level deep, a script running
 * it with `mcp.call`. Never deeper.
 */
function exampleLine(script: LibraryScript, view: ProviderView): string {
  const run = runToolOf(view.setKind);
  const input = `{ script_uri: '${scriptUri(script)}', args: ${exampleArgs(script, view)} }`;
  if (uriRunnable(view, 'model')) return `- Run: \`${run}(${input})\``;
  return `- Run from a script: \`mcp.call('${run}', ${input})\``;
}

/** The block of one visible script: its heading, section and facts. */
function scriptBlock(
  script: LibraryScript,
  view: ProviderView,
  section: string | undefined,
): string {
  const { header } = script;
  const args =
    header.args.length === 0
      ? ['- Args: none']
      : [
          '- Args:',
          ...header.args.map(
            (arg) => `  - \`${arg.name}\` (${arg.type}): ${arg.description}`,
          ),
        ];
  return [
    `## ${script.name}`,
    '',
    ...(section === undefined || section === '' ? [] : [section, '']),
    `- URI: \`${scriptUri(script)}\``,
    `- Summary: ${header.summary}`,
    ...args,
    `- Returns: ${header.returns}`,
    `- Calls: ${header.calls.map((tool) => `\`${tool}\``).join(', ')}`,
    exampleLine(script, view),
  ].join('\n');
}

/**
 * The catalog of `group` under `view`: its title and intro, each of
 * `scripts` (visible ones of that group, in order) with its single
 * section, then each composition whose every script is among them.
 */
export function renderCatalog(
  group: string,
  scripts: readonly LibraryScript[],
  use: UseText | undefined,
  view: ProviderView,
): string {
  const names = new Set(scripts.map((script) => script.name));
  const sections = use?.sections ?? [];
  const single = (name: string): string | undefined =>
    sections.find(
      (section) => section.scripts.length === 1 && section.scripts[0] === name,
    )?.text;
  const compositions = sections.filter(
    (section) =>
      section.scripts.length > 1 &&
      section.scripts.every((name) => names.has(name)),
  );
  return [
    `# Script library: ${group}`,
    '',
    ...(use === undefined || use.intro === '' ? [] : [use.intro, '']),
    ...scripts.flatMap((script) => [
      scriptBlock(script, view, single(script.name)),
      '',
    ]),
    ...compositions.flatMap((section) => [
      `## ${COMPOSITION} ${section.scripts.join(', ')}`,
      '',
      ...(section.text === '' ? [] : [section.text, '']),
    ]),
  ].join('\n');
}
