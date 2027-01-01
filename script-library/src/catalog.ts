/**
 * A group's catalog (spec §4): the group's use text (`USE.md`) and, for
 * each script the view may see, its purpose, the first paragraph of its
 * section, its args in brief, the kinds it stores, what a run does on this
 * server ({@link hereWords}, from its `@route`s), the shallowest run the view
 * allows and where its header is read whole. Every catalog fits one answer
 * (`catalogPerServer.test.ts`). The words are
 * finished pieces ({@link ScriptPieces}, {@link UsePieces}), generated from
 * the headers and the use texts at build (`shippedPieces.ts`); a catalog
 * puts those of the visible scripts in order. Plain code, no pattern.
 */
import {
  canRunScripts,
  runToolOf as libRunToolOf,
  offersValueOrPart,
  type ProviderSetKind,
  type ProviderView,
  runCallText,
  runScriptCallText,
  scriptSignature,
  scriptWords,
  uriRunnable,
} from '@mcp-abap-adt/lib/embeddable';
import type { LibraryHeader, LibraryRoute, RouteMeans } from './header.js';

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
  return libRunToolOf(setKind);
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
 * HandlerWrite create CLASS`; owner, 2026-12-15 — the catalog no longer checks
 * tools only); every script it runs (`@runs`) a visible one of `scripts`,
 * of the same set, and a script able to run a script by its URI; and
 * runnable by its URI by the model or by a script; and the levels its runs
 * go below it (`@runs`, and theirs) within the nesting depth, one more
 * where only a script can run it (a script running one that runs others
 * reaches two levels down); and, where it declares routes, one of them
 * given whole ({@link noRouteRuns}). A value the
 * script does not name, denied, is refused at the call.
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
    workaroundServed(script, view) &&
    script.set === view.setKind &&
    (header.kind === undefined || header.kind === view.systemKind) &&
    header.calls.every((call) => {
      const tool = view.scriptTools.get(call.tool);
      // An action with its type: the pair as the view offers it, not each
      // alone (another action may offer the type).
      return (
        tool !== undefined &&
        (call.value === undefined || offersValueOrPart(tool, call.value)) &&
        (call.type === undefined ||
          (offersValueOrPart(tool, call.type) &&
            view.may('script', call.tool, `${call.type}.${call.value}`)))
      );
    }) &&
    rfcReady(header.rfc, view) &&
    !noRouteRuns(header, view) &&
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

/** The group of the workaround scripts: served only under `--allow-workaround`. */
export const WORKAROUND_GROUP = 'workaround';

/**
 * Whether `view` serves `script` as far as the workaround permission goes:
 * a script of the group `workaround` only under `--allow-workaround`
 * (`view.workaround`, on top of any set and profile; owner, 2026-12-28),
 * whatever its routes do — SQL or RFC reads, temporary objects, temporary
 * links; any other script always. The one gate: what is not visible is not
 * listed, found, run or offered as a prompt.
 */
function workaroundServed(script: LibraryScript, view: ProviderView): boolean {
  return script.group !== WORKAROUND_GROUP || view.workaround;
}

/**
 * Whether a script declares routes (`@route`) and this start gives none of
 * them whole: the tools of the set, the SQL read (`--enable-data-tools`),
 * the function modules over the RFC destination (`rfc.allow`) and the
 * temporary class (`--allow-workaround`) are what a route needs.
 * Such a script is not listed, nor its prompt offered (owner, 2026-12-23:
 * "ховай" — a script none of whose routes runs here is hidden). The set
 * (`ro`/`rw`) is not a condition of its own: it counts only through the
 * tools it serves. A script that declares no route is not judged here.
 */
function noRouteRuns(
  header: LibraryScript['header'],
  view: ProviderView,
): boolean {
  return (
    header.routes.length > 0 &&
    !header.routes.some((route) =>
      route.needs.every((means) => gives(means, view)),
    )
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
  const input = `{ script_uri: '${scriptUri(script)}', args: ${exampleArgs(script)} }`;
  return {
    model: `- Run: \`${runCallText(script.set, input)}\``,
    script: `- Run from a script: \`${runScriptCallText(script.set, input)}\``,
  };
}

/** The words of one script, each finished: what the library shows of it, whatever the view. */
export interface ScriptPieces {
  readonly uri: string;
  /** Its interface on one line: its description in the listing. */
  readonly signature: string;
  /** The size of its code in UTF-8 bytes. */
  readonly bytes: number;
  /** Its block of the catalog: its heading, purpose, its group's words on it, and its args. */
  readonly block: string;
  /** Its run by the model, or from a script. */
  readonly run: { readonly model: string; readonly script: string };
  /** Where its header is read whole: by the model's FindScript (compact: HandlerScript find), or as its code. */
  readonly full: { readonly model: string; readonly script: string };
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

/** The block of `script`, `section` its group's words on it: heading, purpose, words, args, the kinds of data it stores. */
function scriptBlock(script: LibraryScript, section: string): string {
  const { header } = script;
  return [
    `## ${script.name}`,
    '',
    ...(header.purpose === undefined ? [] : [header.purpose, '']),
    ...(section === '' ? [] : [section, '']),
    `- Args: ${scriptWords(header.script).args}`,
    ...(header.stores.length === 0
      ? []
      : [`- Stores: ${header.stores.map((kind) => `\`${kind}\``).join(', ')}`]),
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
    full: {
      model:
        script.set === 'compact'
          ? `- In full: \`HandlerScript({ action: 'find', query: '${script.name}' })\``
          : `- In full: \`FindScript({ query: '${script.name}' })\``,
      script:
        script.set === 'compact'
          ? `- In full: \`HandlerResource({ action: 'read', uri: '${uri}' })\`, its header at the top of its code`
          : `- In full: \`ReadResource({ uri: '${uri}' })\`, its header at the top of its code`,
    },
  };
}

/** Whether `view` gives `means`. */
function gives(means: RouteMeans, view: ProviderView): boolean {
  if (means.kind === 'tool') return view.scriptTools.has(means.tool);
  if (means.kind === 'temporary-class') return view.temporaryObjects.allowed;
  const rfc = view.rfc;
  return rfc !== undefined && rfc.connected && rfc.modules.has(means.module);
}

/** A means the server gives, as the words of a read: with a tool, over RFC. */
function readWords(means: RouteMeans): string {
  if (means.kind === 'tool') return `with ${means.tool}`;
  if (means.kind === 'rfc') return `over RFC with ${means.module}`;
  return 'through a temporary class';
}

/** A means the server would have to give, in words: what to start it with. */
function neededWords(means: RouteMeans): string {
  if (means.kind === 'tool') return `${means.tool} served to scripts`;
  if (means.kind === 'rfc') {
    return `${means.module} allowed over the RFC destination`;
  }
  return 'temporary objects (--allow-workaround)';
}

/** Whether `means` is a function module its script declares writing (`@rfc <MODULE> writes`). */
function writesOver(means: RouteMeans): boolean {
  return means.kind === 'rfc' && means.writes;
}

/**
 * What one route does under `view`, which gives all it needs: a read alone,
 * a change over RFC (w) where a module it calls writes, or the temporary
 * class it creates — a change through it (w) where the route declares
 * `temporary-class writes`.
 */
function routeEffect(route: LibraryRoute, view: ProviderView): string {
  const writes = route.needs.filter(writesOver).map(readWords);
  const reads = route.needs
    .filter((means) => means.kind !== 'temporary-class' && !writesOver(means))
    .map(readWords);
  const changes =
    writes.length === 0
      ? undefined
      : `changes the system ${writes.join(' and ')} (w)`;
  if (!route.needs.some((means) => means.kind === 'temporary-class')) {
    if (changes === undefined) return `reads only, ${reads.join(' and ')}`;
    return reads.length === 0
      ? changes
      : `${changes}; it also reads ${reads.join(' and ')}`;
  }
  const { package: inPackage, prefix } = view.temporaryObjects;
  // `temporary-class writes`: the class changes the system, it does not only read.
  const writing = route.needs.some(
    (means) => means.kind === 'temporary-class' && means.writes,
  );
  const created = writing
    ? `changes the system through a temporary class (w): creates it in ${inPackage} under the prefix ${prefix}, runs it, and deletes it at the end`
    : `reads through a temporary class of its own, which this server's settings allow, and leaves every existing object as it is: creates it in ${inPackage} under the prefix ${prefix}, runs it, and deletes it at the end`;
  const also = [
    ...(changes === undefined ? [] : [changes]),
    ...(reads.length === 0 ? [] : [`it also reads ${reads.join(' and ')}`]),
  ];
  return [created, ...also].join('; ');
}

/** The words of routes none of which `view` gives: each with all it needs. */
function neededRoutes(routes: readonly LibraryRoute[]): string {
  const ways = [
    ...new Set(
      routes.map((route) => route.needs.map(neededWords).join(' and ')),
    ),
  ];
  return ways.join('; or ');
}

/**
 * What a run of a script with `routes` does under `view`, in one line:
 * the routes `view` gives, in the script's order, up to the first that
 * serves every case — a later one never runs —, each saying whether it
 * reads only or creates a temporary class; with none given, what the
 * server would have to give. `undefined` for a script that declares no
 * route, or none that needs more than the tools it calls.
 */
export function hereWords(
  routes: readonly LibraryRoute[],
  view: ProviderView,
): string | undefined {
  // A route that needs nothing but the tools @calls names says nothing of this server.
  if (routes.every((route) => route.needs.length === 0)) return undefined;
  const given = routes.filter((route) =>
    route.needs.every((means) => gives(means, view)),
  );
  const whole = given.findIndex((route) => route.when === undefined);
  const shown = whole === -1 ? given : given.slice(0, whole + 1);
  if (shown.length === 0) {
    return `Runs here once the server gives one of these: ${neededRoutes(routes)}.`;
  }
  const clauses = shown.map((route, at) => {
    const effect = routeEffect(route, view);
    if (route.when !== undefined) return `for ${route.when}, it ${effect}`;
    return at === 0 ? `it ${effect}` : `else it ${effect}`;
  });
  const rest = routes.filter(
    (route) => route.when === undefined && !given.includes(route),
  );
  const others =
    whole === -1 && rest.length > 0
      ? [`other cases need one of these: ${neededRoutes(rest)}`]
      : [];
  const text = [...clauses, ...others].join('; ');
  return `Here ${text}.`;
}

/** A script of the library with its words. */
export interface WordedScript extends LibraryScript {
  readonly pieces: ScriptPieces;
}

/**
 * The catalog of `group` under `view`: its title and intro, the block of
 * each of `scripts` (visible ones of that group, in order) with what a run
 * does here, its run and where its header is read whole, then each
 * composition whose every script is among them.
 */
export function renderCatalog(
  group: string,
  scripts: readonly WordedScript[],
  use: UsePieces | undefined,
  view: ProviderView,
): string {
  const names = new Set(scripts.map((script) => script.name));
  const caller = uriRunnable(view, 'model') ? 'model' : 'script';
  const finder = canRunScripts(view.modelTools) ? 'model' : 'script';
  return [
    `# Script library: ${group}`,
    '',
    ...(use === undefined || use.intro === '' ? [] : [use.intro, '']),
    ...scripts.flatMap(({ header, pieces }) => {
      const here = hereWords(header.routes, view);
      return [
        pieces.block,
        ...(here === undefined ? [] : [`- ${here}`]),
        pieces.run[caller],
        pieces.full[finder],
        '',
      ];
    }),
    ...(use?.compositions ?? [])
      .filter((section) => section.scripts.every((name) => names.has(name)))
      .map((section) => section.text),
  ].join('\n');
}
