/**
 * Nothing switched off is shown (prompt catalog spec §3.5, §6; owner,
 * 2026-12-15) — the cross product. Every start of `STARTS` × narrowing
 * (none; the data tools off; each tool a row links — its page, its
 * requirements, its scripts' `@calls`, the run and resource tools — denied,
 * and script-only; each compact value a row links denied) × system kind
 * (`onprem`, `cloud`, none, `legacy`) × `nestingDepth` 0 / 1 ×
 * `sessionKeys` 1 / 2: one server instance each (`BaseMcpServer` with the
 * launchers' providers), its view reused across library (served, absent,
 * and one that shows every script whatever the view — the prompts' own
 * requirements alone), `client` (the four values) and transport
 * (`stateHandle` false / true). `PROMPT_MATRIX_FULL=1` (`npm run
 * test:prompt-matrix`, the release gate's run) walks the whole product;
 * by default a deterministic covering subset (`casesOf`): every pair of
 * values of narrowing, kind, nesting and keys meets once, every value of
 * one against everything else on, and the reused modes walked whole.
 * For each:
 *
 * - the server lists lib's operation prompts and then exactly what the
 *   guides offer in its view; `prompts/get` of a catalog prompt it does not
 *   list answers not found;
 * - every tool a text names is served to its caller — the model for a tools
 *   prompt and for a scripts prompt's run, a script for tiny's twin step
 *   ("In a script of your own") —, with the value it names offered;
 * - every `mcp-abap://library/…` URI a text names is visible, every
 *   `mcp-abap://guide/…` URI served by the guides in that view;
 * - a row whose requirement is unserved is not listed: the requirements it
 *   declares, read here by a reader of this test's own, and the rules that
 *   hold whatever a row declares, written out: the on-premise workarounds
 *   on `onprem` alone, the composing scripts with nested runs alone, no
 *   scripts prompt without the library or a run the model launches, none
 *   at all on legacy, no tools prompt on tiny, the workaround scripts only
 *   where their helper-class calls are a script's (`CLASS` on compact);
 * - the library lists no script for something switched off (the same
 *   written-out rules);
 * - tiny's scripts reach the whole core (tiny-ro: core-ro) set, and a denied
 *   tool or value is not a script's;
 * - a use case's prompt is listed exactly where a call its goal needs can be
 *   made, legacy too, and names no tool and no page;
 * - a tools prompt never mentions a script and shows a step to take; the
 *   four client texts of a scripts prompt differ in the launch paragraph
 *   alone.
 *
 * Plus everything on is shown (spec §6.1): full core and full compact,
 * onprem, library and guides on, `nestingDepth` 1 → the whole catalog; tiny
 * all but the tools prompts; and with the guides off no prompt, or the operation prompts alone
 * with `--tool-prompts=on`.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { after, before, describe, it, mock } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import { TOOL_SETS } from '../../../../../guides/src/__tests__/views';
import {
  guidesProvider,
  type Link,
  type Page,
  PROMPT_ROWS,
  type PromptRow,
  promptName,
  WORKAROUNDS,
} from '../../../../../guides/src/index';
import { grantOf } from '../../../../../guides/src/makeProfiles';
import { SCRIPT_PAGES } from '../../../../../guides/src/scriptPages';
import { SHIPPED_USE_CASES } from '../../../../../guides/src/useCases';
import { scriptLibraryProvider } from '../../../../../script-library/src/provider';
import { InMemoryScriptRuns } from '../../../../../script-runs/src/InMemoryScriptRuns';
import { toolFamily } from '../../../../../scripts/lib/toolFamilies';
import { launcherResourceProviders } from '../../../../../server-runtime/src/resourceProviders';
import { MemoryResourceStore } from '../../../../../server-runtime/src/resourceStore';
import {
  parseDeniedEntry,
  parseScriptOnlyEntry,
} from '../../../../lib/access/deniedActions';
import { servesPairOn } from '../../../../lib/access/narrowing';
import { resetProcessLatchForTests } from '../../../../lib/activeTools';
import { renderInstruction } from '../../../../lib/prompts/instruction';
import { promptKitOf } from '../../../../lib/prompts/kit';
import {
  launchParagraph,
  PROMPT_CLIENTS,
  scriptRunParagraph,
} from '../../../../lib/prompts/launch';
import type {
  ProvidedPrompt,
  ResourceProvider,
} from '../../../../lib/resources/providers';
import {
  offersValue,
  type ProviderView,
  runToolOf,
  type ViewTool,
} from '../../../../lib/resources/providerView';
import { ScriptRunOwner } from '../../../../lib/scriptRuns/owner';
import { isScriptRunTool } from '../../../../lib/scriptRuns/tools';
import type { ToolSet } from '../../../../lib/toolSet';
import {
  compactTinyHttpReadOnlyToolSet,
  compactTinyHttpToolSet,
  compactTinyReadOnlyToolSet,
  compactTinyToolSet,
  registryOf,
} from '../../../helpers/tinySets';
import { ProviderServer } from '../../resources/providerStand';
import { fakeRunner } from '../../scriptRuns/runHarness';

/** The tools of both families, as a use case's call is granted. */
const FAMILIES = {
  core: toolFamily('core'),
  compact: toolFamily('compact'),
};

const OPERATIONS = [
  'create',
  'get',
  'update',
  'delete',
  'activate',
  'check',
  'unit_test',
  'where_used',
  'transport',
];

/** The use cases' prompts, every set's: each states its goal and names no tool. */
const GOAL_NAMES = SHIPPED_USE_CASES.map(
  ({ group, name }) => `${group}-${name}`,
);

const TOOLS_NAMES = [
  'workaround-helper-class',
  'workaround-run-sequence',
  'workaround-customizing',
  'workaround-logs',
  'workaround-texts',
  'workaround-field-catalog',
  'workaround-transport-keys',
  'workaround-version-history',
  'workaround-class-enhancement',
];

/** The analysis use cases' scripts prompts: each launches a composing script (decision 7). */
const USE_CASE_SCRIPTS = [
  'analysis-explain-development-script',
  'analysis-examine-change-script',
];

/**
 * The scripts prompt whose scripts are the model's own
 * (support/script-generation, owner 2026-12-16): no library script, the
 * page's steps, lib's script-run paragraph per client.
 */
const OWN_SCRIPTS = ['support-script-generation-script'];

const WORKAROUND_SCRIPTS = [
  'workaround-logs-script',
  'workaround-texts-script',
  'workaround-field-catalog-script',
  'workaround-transport-keys-script',
  'workaround-version-history-script',
  'workaround-class-enhancement-script',
];

const PER_SCRIPT = [
  'analysis-corpus',
  'analysis-impact',
  'analysis-development',
  'analysis-call-graph',
  'analysis-dependency-graph',
  'analysis-code-facts',
  'analysis-excerpt',
  'analysis-classes',
  'analysis-read-sapscript-form',
];

const SCRIPTS_NAMES = [
  ...USE_CASE_SCRIPTS,
  ...OWN_SCRIPTS,
  ...WORKAROUND_SCRIPTS,
  ...PER_SCRIPT,
];

const CATALOG = [...GOAL_NAMES, ...TOOLS_NAMES, ...SCRIPTS_NAMES];

/** The workaround pages whose function modules are checked on premise only (decision 4). */
const ON_PREMISE_PAGES = [
  'customizing',
  'logs',
  'texts',
  'field-catalog',
  'transport-keys',
  'version-history',
  'class-enhancement',
];

/** The prompts of an on-premise page: its tools and its scripts prompt. */
const ON_PREMISE_NAMES = ON_PREMISE_PAGES.flatMap((page) => [
  `workaround-${page}`,
  `workaround-${page}-script`,
]);

/** The composing analysis scripts: each runs scripts by URI (decision 7). */
const COMPOSING = ['explain-development', 'examine-change'];

/** The client names a text may carry only in its launch paragraph. */
const CLIENT_NAMES = ['claude', 'codex', 'antigravity'];

const LIBRARY_PREFIX = 'mcp-abap://library/';
const GUIDE_PREFIX = 'mcp-abap://guide/';
const SCRIPT_CALL = 'In a script of your own';

type Kind = 'onprem' | 'cloud' | 'none' | 'legacy';
const KINDS: readonly Kind[] = ['onprem', 'cloud', 'none', 'legacy'];
const NESTING = [0, 1];
const KEYS = [1, 2];
const HANDLES = [false, true];
type LibraryMode = 'served' | 'absent' | 'every';
const LIBRARY_MODES: readonly LibraryMode[] = ['served', 'absent', 'every'];

/** One narrowing of a set's tools, as a start configures it. */
interface Narrowing {
  readonly label: string;
  readonly denied?: readonly string[];
  readonly scriptOnly?: readonly string[];
  readonly dataTools?: boolean;
}

/** One server instance's settings. */
interface Settings {
  readonly set: ToolSet;
  readonly transport: 'stdio' | 'http';
  readonly narrowing: Narrowing;
  readonly kind: Kind;
  readonly nestingDepth: number;
  readonly sessionKeys: number;
  readonly library: boolean;
  readonly guides: boolean;
  /** `--tool-prompts`: the operation prompts listed; absent, not (the default). */
  readonly toolPrompts?: boolean;
  /** `--allow-workaround`; absent, off. The case where everything is shown allows them: every library script's route runs there. */
  readonly temporaryObjects?: boolean;
}

/** A provider stand that hands out the view its instance built. */
class MatrixServer extends ProviderServer {
  view(): ProviderView {
    return this.providerView();
  }
}

/** A server instance of `settings` with the launchers' providers, and a client of it. */
async function serverOf(settings: Settings): Promise<{
  readonly view: ProviderView;
  readonly client: Client;
  close(): Promise<void>;
}> {
  resetProcessLatchForTests();
  const { narrowing } = settings;
  const registry = registryOf(
    settings.set,
    settings.transport,
    {
      dataTools: narrowing.dataTools ?? true,
      workaround: settings.temporaryObjects === true,
      temporaryObjects: settings.temporaryObjects === true,
    },
    (narrowing.denied ?? []).map((entry) => parseDeniedEntry(entry, 'test')),
    narrowing.scriptOnly === undefined
      ? undefined
      : {
          scriptOnlyActions: narrowing.scriptOnly.map((entry) =>
            parseScriptOnlyEntry(entry, 'test'),
          ),
        },
  );
  const owner = new ScriptRunOwner({
    store: new InMemoryScriptRuns(),
    runner: fakeRunner([]),
    resources: new MemoryResourceStore(),
    parallelCalls: settings.sessionKeys,
    scriptNestingDepth: settings.nestingDepth,
  });
  const server = new MatrixServer({
    registry,
    owner,
    providers: launcherResourceProviders({
      scriptLibrary: settings.library,
      guides: settings.guides,
    }),
    systemType: settings.kind,
    toolPrompts: settings.toolPrompts === true,
    allowWorkaround: settings.temporaryObjects === true,
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'prompt-matrix', version: '1' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return {
    view: server.view(),
    client,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}

/** The prompt names `client`'s server lists; none where it declares no prompts. */
async function listedNames(client: Client): Promise<string[]> {
  if (client.getServerCapabilities()?.prompts === undefined) return [];
  return (await client.listPrompts()).prompts.map(({ name }) => name);
}

/**
 * `read`, its answer kept by its argument: for a reading of a text, or of one
 * view's page, which is the same each time. The cases repeat the same lines
 * and the same links by the thousand.
 */
function kept<T>(read: (key: string) => T): (key: string) => T {
  const answers = new Map<string, { readonly answer: T }>();
  return (key) => {
    const known = answers.get(key);
    if (known !== undefined) return known.answer;
    const answer = read(key);
    answers.set(key, { answer });
    return answer;
  };
}

/** Asserts `request` is answered: no such prompt. */
async function assertNotFound(
  request: Promise<unknown>,
  name: string,
): Promise<void> {
  await assert.rejects(request, (error: Error) => {
    assert.ok(error instanceof McpError, name);
    assert.ok(
      error.code === ErrorCode.InvalidParams ||
        error.code === ErrorCode.MethodNotFound,
      `${name}: ${error.message}`,
    );
    assert.ok(error.message.includes('not found'), error.message);
    return true;
  });
}

/** `value`'s member `key`, when `value` is an object. */
function memberOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

/** Whether `tool`'s schema has the argument `property`. */
function hasArgument(tool: ViewTool, property: string): boolean {
  return (
    memberOf(memberOf(tool.inputSchema, 'properties'), property) !== undefined
  );
}

/** Whether `tool`'s schema lists `part` in the enum of `field` (`part`, or a link's `compactField`). */
function offersPart(tool: ViewTool, part: string, field = 'part'): boolean {
  const property = memberOf(memberOf(tool.inputSchema, 'properties'), field);
  const values = memberOf(property, 'enum');
  // A field left one value is written `const` (cloud's run target).
  return (
    (Array.isArray(values) && values.includes(part)) ||
    memberOf(property, 'const') === part
  );
}

/** Whether `view` is tiny's: either family under its model ceiling. */
const isTiny = (view: ProviderView): boolean => view.ceiling;

/** The tools `caller` may call in `view`. */
const toolsOf = (
  view: ProviderView,
  caller: 'model' | 'script',
): ReadonlyMap<string, ViewTool> =>
  caller === 'model' ? view.modelTools : view.scriptTools;

/** Whether `name` is `caller`'s, with `value` offered where one is named. */
function callable(
  view: ProviderView,
  caller: 'model' | 'script',
  name: string,
  value?: string,
): boolean {
  const tool = toolsOf(view, caller).get(name);
  if (tool === undefined) return false;
  if (value === undefined || offersValue(tool, value)) return true;
  // A pair's grant (`HandlerWrite.update.CLASS`): the action and the type
  // each offered, the pair served on the system and allowed to the caller.
  const dot = value.indexOf('.');
  if (dot === -1) return false;
  const action = value.slice(0, dot);
  const type = value.slice(dot + 1);
  const kinds =
    view.systemKind === undefined
      ? (['onprem', 'cloud'] as const)
      : ([view.systemKind === 'cloud' ? 'cloud' : 'onprem'] as const);
  return (
    offersValue(tool, action) &&
    offersValue(tool, type) &&
    kinds.some((kind) => servesPairOn(name, kind, type, action)) &&
    view.may(caller, name, `${type}.${action}`)
  );
}

/** Whether `tools` reads a resource: core's ReadResource, compact's HandlerResource read. */
function readsResources(
  view: ProviderView,
  tools: ReadonlyMap<string, ViewTool>,
): boolean {
  if (view.setKind !== 'compact') return tools.has('ReadResource');
  const tool = tools.get('HandlerResource');
  return tool !== undefined && offersValue(tool, 'read');
}

/** Whether a script may run a script by URI below itself. */
function nestedRuns(view: ProviderView): boolean {
  const run = runToolOf(view.setKind);
  return (
    view.scriptTools.has(run) &&
    readsResources(view, view.scriptTools) &&
    view.nestingDepth !== undefined &&
    view.nestingDepth >= 1
  );
}

/** Where this test looks a link up. */
interface Reader {
  readonly view: ProviderView;
  readonly library: ResourceProvider | undefined;
  readonly guides: ResourceProvider;
  /** The prompts the guides offer, on Streamable HTTP (`stateHandle`) or stdio. */
  readonly offered: (stateHandle: boolean) => readonly ProvidedPrompt[];
  /** Whether the library, and the guides, serve a URI in this view. */
  readonly inLibrary: (uri: string) => boolean;
  readonly inGuides: (uri: string) => boolean;
}

/** The reader of `view` with `library` (none: the guides alone). */
function readerOf(
  view: ProviderView,
  library: ResourceProvider | undefined,
): Reader {
  const guides = guidesWith(library);
  const offeredOn = (stateHandle: boolean): readonly ProvidedPrompt[] =>
    guides.prompts?.(promptKitOf(view, stateHandle)) ?? [];
  const onStdio = offeredOn(false);
  const onHttp = offeredOn(true);
  return {
    view,
    library,
    guides,
    offered: (stateHandle) => (stateHandle ? onHttp : onStdio),
    inLibrary: kept((uri) => library?.read(uri, view) !== undefined),
    inGuides: kept((uri) => guides.read(uri, view) !== undefined),
  };
}

/**
 * Whether `link` is served for `caller`, read by this test from the view
 * alone: `true`, `false`, or `undefined` where this reader does not decide
 * (a workaround, the scripts guide: the guides' own reading).
 */
function served(
  reader: Reader,
  link: Link,
  caller: 'model' | 'script',
): boolean | undefined {
  const { view } = reader;
  if ('tool' in link) {
    const compact = view.setKind === 'compact';
    const name = compact ? link.tool.compact : link.tool.core;
    if (name === undefined) return false;
    const tool = toolsOf(view, caller).get(name);
    if (tool === undefined) return false;
    if (!compact) return true;
    const { compactValue, compactProperty, compactPart, compactField } =
      link.tool;
    return (
      (compactValue === undefined || offersValue(tool, compactValue)) &&
      (compactProperty === undefined || hasArgument(tool, compactProperty)) &&
      (compactPart === undefined || offersPart(tool, compactPart, compactField))
    );
  }
  if ('kind' in link) return view.systemKind === link.kind;
  if ('codeRuns' in link) return view.codeRuns;
  if ('nestedRuns' in link) return nestedRuns(view);
  if ('sessionKeys' in link) {
    return (
      view.sessionKeys !== undefined && view.sessionKeys >= link.sessionKeys
    );
  }
  if ('on' in link) {
    return link.on !== view.setKind ? true : served(reader, link.link, caller);
  }
  if ('caller' in link) return served(reader, link.link, link.caller);
  if ('anyOf' in link) {
    const each = link.anyOf.map((one) => served(reader, one, caller));
    if (each.includes(true)) return true;
    return each.every((one) => one === false) ? false : undefined;
  }
  if ('script' in link) {
    // A tools prompt names no library script: the model takes each step.
    if (caller === 'model') return false;
    return reader.inLibrary(`${LIBRARY_PREFIX}${link.script}.js`);
  }
  if ('hint' in link) {
    return reader.inGuides(`${GUIDE_PREFIX}tools/${link.hint}`);
  }
  return undefined;
}

/** The page `row` points at. */
function pageOf(row: PromptRow): Page {
  const page =
    row.group === 'workaround'
      ? WORKAROUNDS.find((each) => each.name === row.page)
      : SCRIPT_PAGES.find((each) => each.name === row.page);
  assert.ok(page, promptName(row));
  return page;
}

/** Whether a requirement `row` declares is unserved for its subgroup's caller. */
function declaredUnserved(reader: Reader, row: PromptRow): boolean {
  // The model's own scripts: the model launches them with its run tool.
  const caller =
    row.subgroup === 'tools' || row.ownScripts === true ? 'model' : 'script';
  const links: Link[] = [
    ...pageOf(row).requires,
    ...(row.requires ?? []),
    ...(row.script === undefined ? [] : [{ script: row.script }]),
  ];
  return links.some((link) => served(reader, link, caller) === false);
}

/** Whether `c` is a letter, a digit or `_`. */
function identifierCharacter(c: string): boolean {
  return (
    (c >= 'a' && c <= 'z') ||
    (c >= 'A' && c <= 'Z') ||
    (c >= '0' && c <= '9') ||
    c === '_'
  );
}

/** The identifiers of `text`: its runs of letters, digits and `_`. */
function identifiersOf(text: string): string[] {
  const words: string[] = [];
  let word = '';
  for (const c of `${text} `) {
    if (identifierCharacter(c)) word += c;
    else if (word !== '') {
      words.push(word);
      word = '';
    }
  }
  return words;
}

/** The words of `text` in letters alone, lower-cased. */
function lettersOf(text: string): string[] {
  const words: string[] = [];
  let word = '';
  for (const c of `${text} `) {
    if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')) word += c;
    else if (word !== '') {
      words.push(word.toLowerCase());
      word = '';
    }
  }
  return words;
}

/** Whether `c` may stand in a URI as the texts write one. */
function uriCharacter(c: string): boolean {
  return identifierCharacter(c) || c === '-' || c === '/' || c === '.';
}

/** The URIs under `prefix` that `text` names. */
function urisOf(text: string, prefix: string): string[] {
  const uris: string[] = [];
  let at = text.indexOf(prefix);
  while (at >= 0) {
    let end = at + prefix.length;
    while (end < text.length && uriCharacter(text.charAt(end))) end += 1;
    let uri = text.slice(at, end);
    while (uri.endsWith('.')) uri = uri.slice(0, -1);
    uris.push(uri);
    at = text.indexOf(prefix, end);
  }
  return uris;
}

/**
 * The tools `line` names among `known`, each with the value written right
 * after it (`` `HandlerGet` `PACKAGE` ``) where there is one; a tool named
 * without backticks too, with no value.
 */
function toolsIn(
  line: string,
  known: ReadonlySet<string>,
): { readonly name: string; readonly value: string | undefined }[] {
  const found: { name: string; value: string | undefined }[] = [];
  let at = line.indexOf('`');
  while (at >= 0) {
    const close = line.indexOf('`', at + 1);
    if (close < 0) break;
    const name = line.slice(at + 1, close);
    let next = line.indexOf('`', close + 1);
    if (known.has(name)) {
      let value: string | undefined;
      if (line.startsWith(' `', close + 1)) {
        const end = line.indexOf('`', close + 3);
        if (end > 0) {
          value = line.slice(close + 3, end);
          next = line.indexOf('`', end + 1);
        }
      }
      found.push({ name, value });
    }
    at = next;
  }
  for (const word of identifiersOf(line)) {
    if (known.has(word) && !found.some((each) => each.name === word)) {
      found.push({ name: word, value: undefined });
    }
  }
  return found;
}

/** The value a member written as JSON is given; any other a word. */
const JSON_VALUES: Readonly<Record<string, string>> = {
  root: '{"type":"PROG","name":"ZREPORT"}',
  targets: '[{"type":"CLAS","name":"ZCL_A"}]',
  packages: '["ZPACKAGE"]',
  take: '[{"pattern":"SELECT"}]',
  classes: '["ZCL_A"]',
  objects: '["ZTABLE"]',
  requests: '["K900001"]',
};

/**
 * Valid arguments of `prompt`: a use case's and a tools prompt every
 * argument, a scripts prompt `client` and its required members.
 */
function argumentsFor(
  prompt: ProvidedPrompt,
  client: string | undefined,
): Record<string, string> {
  const args: Record<string, string> = {};
  for (const [name, schema] of Object.entries(prompt.argsSchema)) {
    if (name === 'client') {
      if (client !== undefined) args[name] = client;
      continue;
    }
    if (client !== undefined && schema.safeParse(undefined).success) {
      continue;
    }
    args[name] = JSON_VALUES[name] ?? `SOME_${name}`;
  }
  return args;
}

/** `text` without the one occurrence of `paragraph`. */
function without(text: string, paragraph: string, name: string): string {
  const at = text.indexOf(paragraph);
  assert.ok(at >= 0, `${name}: the launch paragraph is in the text`);
  assert.equal(text.indexOf(paragraph, at + 1), -1, `${name}: once`);
  return text.slice(0, at) + text.slice(at + paragraph.length);
}

/** A library that shows every script `full` shows, whatever the view: the prompts' own requirements alone decide. */
function everyScript(full: ProviderView): ResourceProvider {
  const library = scriptLibraryProvider();
  return {
    ...library,
    list: () => library.list(full),
    read: (uri) => library.read(uri, full),
    scriptInterfaces: () => library.scriptInterfaces?.(full) ?? [],
  };
}

/** The tools and values the rows of the catalog link in `full` (one set's view with everything on). */
function linkedOf(full: ProviderView): {
  readonly tools: string[];
  readonly values: string[];
} {
  const compact = full.setKind === 'compact';
  const tools = new Set<string>(
    compact
      ? [runToolOf(full.setKind), 'HandlerResource']
      : [runToolOf(full.setKind), 'ReadResource', 'ListResources'],
  );
  const values = new Set<string>();
  const visit = (link: Link): void => {
    if ('tool' in link) {
      const name = compact ? link.tool.compact : link.tool.core;
      if (name === undefined) return;
      tools.add(name);
      if (compact && link.tool.compactValue !== undefined) {
        values.add(`${name}.${link.tool.compactValue}`);
      }
    } else if ('anyOf' in link) {
      for (const each of link.anyOf) visit(each);
    } else if ('on' in link || 'caller' in link) {
      visit(link.link);
    }
  };
  for (const row of PROMPT_ROWS) {
    const page = pageOf(row);
    for (const link of [...page.requires, ...(row.requires ?? [])]) {
      visit(link);
    }
    for (const step of [...page.steps, ...(row.after ?? [])]) {
      for (const link of [
        ...(step.needs ?? []),
        ...(step.unless ?? []),
        ...(step.see ?? []),
      ]) {
        visit(link);
      }
    }
  }
  // What the library's scripts call (`@calls`), each tool and value.
  for (const { header } of scriptLibraryProvider().scriptInterfaces?.(full) ??
    []) {
    for (const tag of header.tags) {
      if (tag.name !== 'calls') continue;
      let text = tag.text.trim();
      if (text.startsWith('[') && text.endsWith(']')) {
        text = text.slice(1, -1).trim();
      }
      const space = text.indexOf(' ');
      const name = space < 0 ? text : text.slice(0, space);
      tools.add(name);
      if (space < 0) continue;
      const rest = text.slice(space + 1).trim();
      // A part on a type (`HandlerRead outline CLASS`) is granted type first
      // (`HandlerRead.CLASS.outline`).
      const second = rest.indexOf(' ');
      values.add(
        second < 0
          ? `${name}.${rest}`
          : `${name}.${rest.slice(second + 1).trim()}.${rest.slice(0, second)}`,
      );
    }
  }
  return {
    tools: [...tools]
      .filter((name) => full.modelTools.has(name) || full.scriptTools.has(name))
      .sort(),
    values: [...values].sort(),
  };
}

/**
 * The starts walked: the guides' sets, and compact's two under `tiny` on each
 * transport (`--set ro --profile tiny` is what its commands start with).
 */
const STARTS: Readonly<Record<string, ToolSet>> = {
  ...TOOL_SETS,
  'compact-tiny': compactTinyToolSet,
  'compact-tiny-ro': compactTinyReadOnlyToolSet,
  'compact-tiny-http': compactTinyHttpToolSet,
  'compact-tiny-http-ro': compactTinyHttpReadOnlyToolSet,
};

/** The narrowings of a set whose view with everything on is `full`. */
function narrowingsOf(full: ProviderView): Narrowing[] {
  const { tools, values } = linkedOf(full);
  return [
    { label: 'none' },
    { label: 'data tools off', dataTools: false },
    ...tools.map((tool) => ({ label: `deny ${tool}`, denied: [tool] })),
    ...values.map((value) => ({ label: `deny ${value}`, denied: [value] })),
    // A script-run tool is hidden by a deny entry alone: a start refuses it script-only.
    ...tools
      .filter((tool) => !isScriptRunTool(tool))
      .map((tool) => ({ label: `script-only ${tool}`, scriptOnly: [tool] })),
  ];
}

/** What the walk counted. */
const tally = {
  servers: 0,
  listings: 0,
  listed: 0,
  texts: 0,
  notFound: 0,
};

/** Every tool name of every set on any kind: what a text may name. */
const KNOWN = new Set<string>();

/** What a line names: the known tools (read once every one is known), the library's URIs, the guides'. */
const toolsNamed = kept((line) => toolsIn(line, KNOWN));
const libraryUrisIn = kept((line) => urisOf(line, LIBRARY_PREFIX));
const guideUrisIn = kept((line) => urisOf(line, GUIDE_PREFIX));

/** The guides given `library` (none: the guides alone), as a launcher builds them. */
const guidesWith = (library: ResourceProvider | undefined): ResourceProvider =>
  guidesProvider(library === undefined ? {} : { library });

/** Whether a call the goal of the use case's prompt `name` needs can be made: any of its calls, where it names none. A script's takes the script run. */
function goalServed(view: ProviderView, name: string): boolean {
  const set = view.setKind === 'compact' ? 'compact' : 'core';
  const useCase = SHIPPED_USE_CASES.find(
    (each) => `${each.group}-${each.name}` === name,
  );
  assert.ok(useCase, name);
  const needed = useCase.onlyWith?.[set];
  const family = FAMILIES[set];
  const runs = callable(view, 'model', runToolOf(view.setKind));
  return useCase[set].some((call) => {
    // A batch alone reaches no goal.
    if (call.beside === true) return false;
    const grant = grantOf(family, useCase, call);
    // A needed entry names the tool, the grant, or a grant's first value
    // (`HandlerWrite.update` for `HandlerWrite.update.CLASS`).
    if (
      needed !== undefined &&
      !needed.some(
        (each) =>
          each === call.tool || each === grant || grant.startsWith(`${each}.`),
      )
    ) {
      return false;
    }
    const value =
      grant === call.tool ? undefined : grant.slice(call.tool.length + 1);
    return (
      (call.inScript !== true && callable(view, 'model', call.tool, value)) ||
      (runs &&
        useCase.group !== 'tiny' &&
        callable(view, 'script', call.tool, value))
    );
  });
}

/** What the examples call of the tools that dispatch on a value, beside the word that tells it. */
const EXAMPLE_VALUES: Readonly<
  Record<string, readonly { readonly value: string; readonly word: string }[]>
> = {
  HandlerRead: [{ value: 'CLASS', word: 'class' }],
  // Compact's store (2026-12-27): its action, as a script's call, a
  // profile's list or a prompt's words name it.
  HandlerResource: (['read', 'write', 'list', 'discard'] as const).flatMap(
    (value) => [
      { value, word: `action: '${value}'` },
      { value, word: `HandlerResource.${value}` },
      { value, word: `HandlerResource ${value}` },
    ],
  ),
  // Compact's run of a script: `HandlerScript.run` in a profile's list.
  HandlerScript: [{ value: 'run', word: 'HandlerScript.run' }],
  HandlerSearch: [
    { value: 'where_used', word: 'where_used' },
    { value: 'search_object', word: 'search_object' },
  ],
};

/** The calls the example `text` makes, read in its words: each tool, with the values it names. */
const callsIn = kept(
  (text): readonly { readonly tool: string; readonly value?: string }[] => {
    const tools = new Set(
      text
        .split('\n')
        .flatMap((line) => toolsNamed(line).map(({ name }) => name)),
    );
    assert.ok(tools.size > 0, text);
    return [...tools].flatMap((tool) => {
      const values = EXAMPLE_VALUES[tool];
      if (values === undefined) return [{ tool }];
      const named = values.filter(({ word }) => text.includes(word));
      assert.ok(named.length > 0, `${tool}\n${text}`);
      return named.map(({ value }) => ({ tool, value }));
    });
  },
);

/**
 * Checks a use case's prompt: its goal in its section, no tool and no page
 * named. One of the user's own work names the tools that write it, each the
 * model's here, and the scripts guide where it is served; its example is
 * the first whose calls, read in its text, a script is served all of.
 */
function checkGoal(name: string, reader: Reader, prompt: ProvidedPrompt): void {
  const instruction = prompt.instruction(argumentsFor(prompt, undefined));
  assert.deepEqual(instruction.steps, [], name);
  const text = renderInstruction(instruction);
  tally.listed += 1;
  tally.texts += 1;
  assert.ok(text.includes('\n<goal>\n'), `${name}\n${text}`);
  const own = prompt.name.startsWith('tiny-');
  const from = text.indexOf('<example>');
  const to = text.indexOf('</example>');
  const examples = SHIPPED_USE_CASES.find(
    (each) => `${each.group}-${each.name}` === prompt.name,
  )?.own?.examples[reader.view.setKind === 'compact' ? 'compact' : 'core'];
  const served = examples?.find((each) =>
    callsIn(each.text).every(({ tool, value }) =>
      callable(reader.view, 'script', tool, value),
    ),
  );
  // As it is written, but for the profile in use a prompt is given.
  const shown = text
    .slice(from, to)
    .split('\n')
    .slice(1, -1)
    .filter((line) => !line.startsWith('profile: '));
  assert.deepEqual(
    from < 0 ? undefined : shown,
    served?.text.trimEnd().split('\n'),
    name,
  );
  // The guides a goal names stand in <guides>, each served in this view.
  const guides = text.indexOf('\n<guides>\n');
  for (const uri of guides < 0
    ? []
    : urisOf(text.slice(guides), 'mcp-abap://')) {
    assert.ok(reader.inGuides(uri), `${name}: ${uri}`);
  }
  const before = guides < 0 || own ? text : text.slice(0, guides);
  const said = from < 0 ? before : before.slice(0, from) + before.slice(to);
  for (const line of [prompt.description, ...said.split('\n')]) {
    for (const { name: tool } of toolsNamed(line)) {
      assert.ok(
        own && callable(reader.view, 'model', tool),
        `${name}: ${tool}\n${line}`,
      );
    }
    for (const uri of urisOf(line, 'mcp-abap://')) {
      assert.ok(own && reader.inGuides(uri), `${name}: ${uri}\n${line}`);
    }
  }
}

/** Checks one listed prompt: its texts for every client it takes. */
function checkPrompt(
  where: string,
  reader: Reader,
  prompt: ProvidedPrompt,
  stateHandle: boolean,
): void {
  const { view } = reader;
  const name = `${where} ${prompt.name}`;
  const tools = TOOLS_NAMES.includes(prompt.name);
  const own = OWN_SCRIPTS.includes(prompt.name);
  tally.listed += 1;
  const clients = tools ? [undefined] : [...PROMPT_CLIENTS];
  const remainders: string[] = [];
  for (const client of clients) {
    const instruction = prompt.instruction(argumentsFor(prompt, client));
    const text = renderInstruction(instruction);
    tally.texts += 1;
    if (tools || own) {
      assert.deepEqual(instruction.steps, [], name);
    } else {
      // The run: the model's run tool, a visible script.
      assert.equal(instruction.steps.length, 1, name);
      const [step] = instruction.steps;
      assert.ok(step && callable(view, 'model', step.tool), `${name}: run`);
      // Compact's run takes the script as the one item of its `runs`.
      const given = step.arguments.find(([key]) => key === 'script_uri')?.[1];
      const runs = step.arguments.find(([key]) => key === 'runs')?.[1];
      const item =
        runs?.from === 'user' && Array.isArray(runs.value)
          ? runs.value[0]
          : undefined;
      const uri =
        given?.from === 'user'
          ? given.value
          : item !== null && typeof item === 'object' && !Array.isArray(item)
            ? item.script_uri
            : undefined;
      assert.ok(typeof uri === 'string', `${name}: the script's URI`);
      assert.ok(reader.inLibrary(uri), `${name}: ${uri} is visible`);
    }
    for (const line of [prompt.description, ...text.split('\n')]) {
      const caller = line.startsWith(SCRIPT_CALL) ? 'script' : 'model';
      if (caller === 'script') {
        assert.ok(!tools && isTiny(view), `${name}: a twin step on tiny only`);
      }
      for (const { name: tool, value } of toolsNamed(line)) {
        assert.ok(
          callable(view, caller, tool, value),
          `${name}: ${tool}${value === undefined ? '' : ` ${value}`} is the ${caller}'s\n${line}`,
        );
      }
      for (const uri of libraryUrisIn(line)) {
        assert.ok(
          !tools && reader.inLibrary(uri),
          `${name}: ${uri} is visible\n${line}`,
        );
      }
      for (const uri of guideUrisIn(line)) {
        assert.ok(reader.inGuides(uri), `${name}: ${uri} is served\n${line}`);
      }
    }
    if (tools) {
      const words = lettersOf(
        [
          prompt.description,
          text,
          ...Object.values(prompt.argsSchema).map(
            (schema) => schema.description ?? '',
          ),
        ].join('\n'),
      );
      // No word holding "script" (RunScripts, GetScriptRun, HandlerScriptGet
      // included) but "description(s)" and SAPscript (a text kind), which
      // merely contain it.
      assert.deepEqual(
        words.filter(
          (word) =>
            word.includes('script') &&
            !word.startsWith('descript') &&
            word !== 'sapscript',
        ),
        [],
        name,
      );
      // A step to take: a tool of the model's, a tool hint or a workaround.
      assert.ok(
        toolsNamed(text).length > 0 ||
          urisOf(text, `${GUIDE_PREFIX}tools/`).length > 0 ||
          urisOf(text, `${GUIDE_PREFIX}workaround/`).length > 0,
        `${name}: a step to take`,
      );
    } else if (client !== undefined) {
      // The model's own scripts carry lib's script-run paragraph instead.
      const rest = without(
        text,
        own ? scriptRunParagraph(client) : launchParagraph(client, stateHandle),
        name,
      );
      for (const each of CLIENT_NAMES) {
        assert.ok(!rest.toLowerCase().includes(each), `${name}: ${each}`);
      }
      remainders.push(rest);
    }
  }
  for (const remainder of remainders) {
    assert.equal(remainder, remainders[0], `${name}: the clients differ`);
  }
  for (const each of CLIENT_NAMES) {
    assert.ok(!prompt.description.toLowerCase().includes(each), name);
  }
}

/** The reader of `view` with the library `mode`; `every` shows what `full` shows. */
function readerIn(
  mode: LibraryMode,
  view: ProviderView,
  full: ProviderView,
): Reader {
  if (mode === 'absent') return readerOf(view, undefined);
  return readerOf(
    view,
    mode === 'served' ? scriptLibraryProvider() : everyScript(full),
  );
}

/**
 * Checks what the guides offer through `reader`, the library in `mode`, on
 * both transports: what is listed, and every text.
 */
function checkListing(
  label: string,
  reader: Reader,
  kind: Kind,
  mode: LibraryMode,
): void {
  const { view } = reader;
  for (const stateHandle of HANDLES) {
    const prompts = reader.offered(stateHandle);
    tally.listings += 1;
    const names = prompts.map(({ name }) => name);
    const where = `${label} library ${mode} handle ${stateHandle}`;
    const forbid = (list: readonly string[], why: string): void => {
      assert.deepEqual(
        names.filter((name) => list.includes(name)),
        [],
        `${where}: ${why}`,
      );
    };
    assert.deepEqual(
      names.filter((name) => !CATALOG.includes(name)),
      [],
      `${where}: catalog names only`,
    );
    if (kind === 'legacy') {
      forbid([...TOOLS_NAMES, ...SCRIPTS_NAMES], 'no code runs on legacy');
    }
    assert.deepEqual(
      names.filter((name) => GOAL_NAMES.includes(name)),
      GOAL_NAMES.filter((name) => goalServed(view, name)),
      `${where}: the use cases whose tools are served`,
    );
    if (mode === 'absent') {
      forbid(
        SCRIPTS_NAMES.filter((name) => !OWN_SCRIPTS.includes(name)),
        'no library, no scripts prompt but the model’s own scripts',
      );
    }
    if (kind !== 'onprem') {
      forbid(ON_PREMISE_NAMES, 'the on-premise workarounds on onprem alone');
    }
    if (view.nestingDepth === undefined || view.nestingDepth < 1) {
      forbid(USE_CASE_SCRIPTS, 'a composing script needs nested runs');
    }
    if (isTiny(view)) forbid(TOOLS_NAMES, 'tiny has no tools prompt');
    if (!callable(view, 'model', runToolOf(view.setKind))) {
      forbid(SCRIPTS_NAMES, 'the model cannot launch a run');
    }
    for (const row of PROMPT_ROWS) {
      if (declaredUnserved(reader, row)) {
        forbid([promptName(row)], 'a requirement it declares is unserved');
      }
    }
    for (const prompt of prompts) {
      if (GOAL_NAMES.includes(prompt.name)) {
        checkGoal(`${where} ${prompt.name}`, reader, prompt);
      } else {
        checkPrompt(where, reader, prompt, stateHandle);
      }
    }
  }
}

/** Checks the library's listing in `view`: no script for something switched off. */
function checkLibrary(label: string, view: ProviderView, kind: Kind): void {
  const scripts = scriptLibraryProvider()
    .list(view)
    .filter((entry) => entry.kind === 'script')
    .map((entry) => entry.uri);
  const shown = (group: string, names?: readonly string[]): string[] =>
    scripts.filter(
      (uri) =>
        uri.startsWith(`${LIBRARY_PREFIX}${group}/`) &&
        (names === undefined ||
          names.some((name) => uri === `${LIBRARY_PREFIX}${group}/${name}.js`)),
    );
  if (kind === 'legacy') {
    assert.deepEqual(scripts, [], `${label}: no code runs on legacy`);
  }
  if (kind !== 'onprem') {
    assert.deepEqual(shown('workaround'), [], `${label}: @kind onprem`);
  }
  if (!nestedRuns(view)) {
    assert.deepEqual(
      shown('analysis', COMPOSING),
      [],
      `${label}: a composing script needs nested runs`,
    );
  }
}

/** The view of `set` with everything on, on `kind`. */
async function readFullView(
  set: ToolSet,
  transport: 'stdio' | 'http',
  kind: Kind,
): Promise<ProviderView> {
  const server = await serverOf({
    set,
    transport,
    narrowing: { label: 'none' },
    kind,
    nestingDepth: 1,
    sessionKeys: 2,
    library: true,
    guides: true,
  });
  await server.close();
  return server.view;
}

/** The full views read, by set, transport and kind: a view is data, asked for twice by every file. */
const FULL_VIEWS = new Map<ToolSet, Map<string, Promise<ProviderView>>>();

/** {@link readFullView}, read once. */
function fullView(
  set: ToolSet,
  transport: 'stdio' | 'http',
  kind: Kind,
): Promise<ProviderView> {
  const ofSet = FULL_VIEWS.get(set) ?? new Map<string, Promise<ProviderView>>();
  FULL_VIEWS.set(set, ofSet);
  const key = `${transport} ${kind}`;
  const known = ofSet.get(key) ?? readFullView(set, transport, kind);
  ofSet.set(key, known);
  return known;
}

/**
 * Whether the full product is walked (`PROMPT_MATRIX_FULL=1`, the release
 * gate's run); else the default covering subset.
 */
const FULL_PRODUCT = process.env.PROMPT_MATRIX_FULL === '1';

/** One server instance's place in the product: a narrowing, a kind, a nesting depth, session keys. */
interface Case {
  readonly narrowing: Narrowing;
  readonly kind: Kind;
  readonly nestingDepth: number;
  readonly sessionKeys: number;
}

/**
 * The cases of a set whose narrowings are `narrowings` (the first is none).
 * Full: every narrowing × kind × nesting × keys. Default, a deterministic
 * covering subset: narrowing none with every kind × nesting × keys (each
 * single-dimension extreme against everything on), and each other narrowing
 * `i` with every kind `j`, its nesting `(i + j) mod 2` and its keys
 * `(⌊i/2⌋ + ⌊j/2⌋) mod 2` — so every pair of values of any two of narrowing,
 * kind, nesting and keys meets at least once (kind × keys from four
 * narrowings on). The library, client and transport modes are walked whole
 * on every instance: they reuse its view.
 */
function casesOf(narrowings: readonly Narrowing[]): Case[] {
  const cases: Case[] = [];
  narrowings.forEach((narrowing, i) => {
    KINDS.forEach((kind, j) => {
      if (FULL_PRODUCT || i === 0) {
        for (const nestingDepth of NESTING) {
          for (const sessionKeys of KEYS) {
            cases.push({ narrowing, kind, nestingDepth, sessionKeys });
          }
        }
        return;
      }
      const nesting = NESTING[(i + j) % 2];
      const keys = KEYS[(Math.floor(i / 2) + Math.floor(j / 2)) % 2];
      assert.ok(nesting !== undefined && keys !== undefined);
      cases.push({ narrowing, kind, nestingDepth: nesting, sessionKeys: keys });
    });
  });
  return cases;
}

/** The whole set a tiny start's scripts reach: core's or compact's, `ro` or `rw`. */
function reachedBy(setName: string): string | undefined {
  if (!setName.includes('tiny')) return undefined;
  const family = setName.startsWith('compact') ? 'compact' : 'core';
  return setName.endsWith('-ro') ? `${family}-ro` : family;
}

/**
 * Tiny's scripts reach the whole core (tiny-ro: core-ro) set unless the
 * access lists narrow it (owner, 2026-12-15): with no narrowing a script's
 * tools are the core set's, and a denied tool or value is not a script's.
 */
function checkTinyReach(
  label: string,
  view: ProviderView,
  narrowing: Narrowing,
  reached: ProviderView | undefined,
): void {
  if (reached === undefined) return;
  if (narrowing.label === 'none') {
    assert.deepEqual(
      [...view.scriptTools.keys()].sort(),
      [...reached.scriptTools.keys()].sort(),
      `${label}: tiny's scripts reach the whole set of its family`,
    );
  }
  for (const entry of narrowing.denied ?? []) {
    const dot = entry.indexOf('.');
    const tool = dot < 0 ? entry : entry.slice(0, dot);
    const value = dot < 0 ? undefined : entry.slice(dot + 1);
    const served = view.scriptTools.get(tool);
    assert.ok(
      served === undefined ||
        (value !== undefined && !offersValue(served, value)),
      `${label}: ${entry} denied is not a script's`,
    );
  }
}

/** Walks the cases of the start `setName` on `kinds`. */
async function walk(setName: string, kinds: readonly Kind[]): Promise<void> {
  const set = STARTS[setName];
  assert.ok(set);
  const transport = setName.includes('-http') ? 'http' : 'stdio';
  const fulls = new Map<Kind, ProviderView>();
  const reaches = new Map<Kind, ProviderView>();
  const reachedName = reachedBy(setName);
  const reachedSet =
    reachedName === undefined ? undefined : STARTS[reachedName];
  // The narrowings are the same whatever the file walks: `onprem`'s full view gives them.
  for (const kind of KINDS) {
    fulls.set(kind, await fullView(set, transport, kind));
    if (reachedSet !== undefined) {
      reaches.set(kind, await fullView(reachedSet, transport, kind));
    }
  }
  const onprem = fulls.get('onprem');
  assert.ok(onprem);
  const cases = casesOf(narrowingsOf(onprem)).filter((each) =>
    kinds.includes(each.kind),
  );
  for (const { narrowing, kind, nestingDepth, sessionKeys } of cases) {
    const full = fulls.get(kind);
    assert.ok(full);
    const label = `${setName} ${narrowing.label} ${kind} nesting ${nestingDepth} keys ${sessionKeys}`;
    const server = await serverOf({
      set,
      transport,
      narrowing,
      kind,
      nestingDepth,
      sessionKeys,
      library: true,
      guides: true,
    });
    tally.servers += 1;
    try {
      const { view, client } = server;
      checkTinyReach(label, view, narrowing, reaches.get(kind));
      // The server lists the operations, then what the guides offer.
      const listed = await listedNames(client);
      const served = readerIn('served', view, full);
      const offered = served.offered(false).map(({ name }) => name);
      assert.deepEqual(
        listed.filter((name) => !OPERATIONS.includes(name)),
        offered,
        `${label}: the server lists what the guides offer`,
      );
      if (kind === 'legacy') {
        assert.deepEqual(
          listed.filter((name) => !GOAL_NAMES.includes(name)),
          [],
          label,
        );
      }
      for (const name of CATALOG) {
        if (listed.includes(name)) continue;
        tally.notFound += 1;
        await assertNotFound(
          client.getPrompt({ name, arguments: {} }),
          `${label} ${name}`,
        );
      }
      for (const mode of LIBRARY_MODES) {
        const reader = mode === 'served' ? served : readerIn(mode, view, full);
        checkListing(label, reader, kind, mode);
      }
      checkLibrary(label, view, kind);
    } finally {
      await server.close();
    }
  }
}

/** What every matrix file does first and last: the names a text may hold, and the count. */
function matrixHooks(): void {
  before(async () => {
    mock.method(console, 'error', () => {});
    // Every tool any set lists on any kind: what a text may name.
    for (const [setName, set] of Object.entries(STARTS)) {
      const transport = setName.includes('-http') ? 'http' : 'stdio';
      for (const kind of KINDS) {
        const view = await fullView(set, transport, kind);
        for (const name of [
          ...view.modelTools.keys(),
          ...view.scriptTools.keys(),
        ]) {
          KNOWN.add(name);
        }
      }
    }
  });

  after(() => {
    resetProcessLatchForTests();
    mock.restoreAll();
    process.stderr.write(`prompt matrix: ${JSON.stringify(tally)}\n`);
  });
}

/**
 * The files of the walk, each a start and the system kinds it walks, so they
 * fit the limit of one file and run side by side. The starts with the most
 * cases are cut by kind, which a case has one of, so no server starts twice:
 * `onprem`, where the most is listed, goes with `legacy`, where nothing is.
 * `together.test.ts` checks that every start and kind is walked by exactly
 * one file.
 */
const WALKS = {
  'core.onprem-legacy': { start: 'core', kinds: ['onprem', 'legacy'] },
  'core.cloud-none': { start: 'core', kinds: ['cloud', 'none'] },
  'core-ro': { start: 'core-ro', kinds: KINDS },
  compact: { start: 'compact', kinds: KINDS },
  'compact-ro': { start: 'compact-ro', kinds: KINDS },
  'tiny.onprem-legacy': { start: 'tiny', kinds: ['onprem', 'legacy'] },
  'tiny.cloud': { start: 'tiny', kinds: ['cloud'] },
  'tiny.none': { start: 'tiny', kinds: ['none'] },
  'tiny-ro': { start: 'tiny-ro', kinds: KINDS },
  'tiny-http.onprem-legacy': {
    start: 'tiny-http',
    kinds: ['onprem', 'legacy'],
  },
  'tiny-http.cloud': { start: 'tiny-http', kinds: ['cloud'] },
  'tiny-http.none': { start: 'tiny-http', kinds: ['none'] },
  'tiny-http-ro': { start: 'tiny-http-ro', kinds: KINDS },
  'compact-tiny.onprem-legacy': {
    start: 'compact-tiny',
    kinds: ['onprem', 'legacy'],
  },
  'compact-tiny.cloud-none': {
    start: 'compact-tiny',
    kinds: ['cloud', 'none'],
  },
  'compact-tiny-ro': { start: 'compact-tiny-ro', kinds: KINDS },
  'compact-tiny-http.onprem-legacy': {
    start: 'compact-tiny-http',
    kinds: ['onprem', 'legacy'],
  },
  'compact-tiny-http.cloud-none': {
    start: 'compact-tiny-http',
    kinds: ['cloud', 'none'],
  },
  'compact-tiny-http-ro': { start: 'compact-tiny-http-ro', kinds: KINDS },
} as const satisfies Readonly<
  Record<string, { readonly start: string; readonly kinds: readonly Kind[] }>
>;

/** The walk `name` of `WALKS`: the file `<name>.test.ts`. */
export function describeMatrixOf(name: keyof typeof WALKS): void {
  const { start, kinds } = WALKS[name];
  describe(`nothing switched off is shown, over every switch of ${start} on ${kinds.join(', ')}`, () => {
    matrixHooks();

    it(`${start}: every narrowing, library, nesting, keys, client and transport`, async () => {
      await walk(start, kinds);
    });
  });
}

/** What is checked over all the starts at once. */
export function describeMatrixTogether(): void {
  describe('nothing switched off is shown, over every start together', () => {
    matrixHooks();

    it('every start and system kind is walked by exactly one file', () => {
      const walked = Object.values(WALKS).flatMap(({ start, kinds }) =>
        kinds.map((kind) => `${start} ${kind}`),
      );
      const every = Object.keys(STARTS).flatMap((start) =>
        KINDS.map((kind) => `${start} ${kind}`),
      );
      assert.deepEqual(walked.sort(), every.sort());
      const files = readdirSync(__dirname)
        .filter((file) => file.endsWith('.test.js'))
        .map((file) => file.slice(0, -'.test.js'.length));
      assert.deepEqual(
        files.sort(),
        [...Object.keys(WALKS), 'together'].sort(),
      );
    });

    it('everything on is shown: full core and full compact the whole catalog, tiny of both all but the tools prompts, each answered by prompts/get', async () => {
      for (const [setName, rows] of [
        ['core', CATALOG],
        ['compact', CATALOG],
        ['tiny', [...GOAL_NAMES, ...SCRIPTS_NAMES]],
        ['compact-tiny', [...GOAL_NAMES, ...SCRIPTS_NAMES]],
      ] as const) {
        const set = STARTS[setName];
        assert.ok(set);
        for (const sessionKeys of KEYS) {
          const server = await serverOf({
            set,
            transport: 'stdio',
            narrowing: { label: 'none' },
            kind: 'onprem',
            nestingDepth: 1,
            sessionKeys,
            library: true,
            guides: true,
            temporaryObjects: true,
          });
          try {
            const listed = await listedNames(server.client);
            assert.deepEqual(
              listed.filter((name) => !OPERATIONS.includes(name)),
              rows,
              setName,
            );
            // Each listed row, asked with valid arguments, answers the text the guides render.
            const prompts =
              guidesWith(scriptLibraryProvider()).prompts?.(
                promptKitOf(server.view, false),
              ) ?? [];
            // Tiny words a tool step as a call inside a script of the model's own.
            let scriptCalls = 0;
            for (const prompt of prompts) {
              const client =
                'client' in prompt.argsSchema ? 'other' : undefined;
              const args = argumentsFor(prompt, client);
              const { messages } = await server.client.getPrompt({
                name: prompt.name,
                arguments: args,
              });
              const content = messages[0]?.content;
              assert.ok(content && 'text' in content, prompt.name);
              assert.equal(
                content.text,
                renderInstruction(prompt.instruction(args)),
                `${setName} ${prompt.name}`,
              );
              scriptCalls += content.text
                .split('\n')
                .filter((line) => line.startsWith(SCRIPT_CALL)).length;
            }
            assert.equal(
              scriptCalls > 0,
              isTiny(server.view),
              `${setName}: ${scriptCalls} script-call lines`,
            );
          } finally {
            await server.close();
          }
        }
      }
    });

    it('with the guides off, no prompt — the operation prompts alone with --tool-prompts=on — on every set, kind and library', async () => {
      for (const [setName, set] of Object.entries(STARTS)) {
        const transport = setName.includes('-http') ? 'http' : 'stdio';
        for (const kind of KINDS) {
          for (const library of [true, false]) {
            for (const toolPrompts of [false, true]) {
              const server = await serverOf({
                set,
                transport,
                narrowing: { label: 'none' },
                kind,
                nestingDepth: 1,
                sessionKeys: 2,
                library,
                guides: false,
                toolPrompts,
              });
              try {
                const label = `${setName} ${kind} library ${library} tool prompts ${toolPrompts}`;
                const listed = await listedNames(server.client);
                if (!toolPrompts) {
                  // Nothing to list: no prompts capability, as any server with no prompt.
                  assert.equal(
                    server.client.getServerCapabilities()?.prompts,
                    undefined,
                    label,
                  );
                  for (const name of OPERATIONS) {
                    await assertNotFound(
                      server.client.getPrompt({ name, arguments: {} }),
                      `${label} ${name}`,
                    );
                  }
                }
                assert.deepEqual(
                  listed.filter((name) => !OPERATIONS.includes(name)),
                  [],
                  label,
                );
                if (kind === 'legacy' || !toolPrompts) {
                  assert.deepEqual(listed, [], label);
                }
                if (setName === 'core' && kind === 'onprem' && toolPrompts) {
                  assert.deepEqual([...listed].sort(), [...OPERATIONS].sort());
                }
                for (const name of CATALOG) {
                  await assertNotFound(
                    server.client.getPrompt({ name, arguments: {} }),
                    `${label} ${name}`,
                  );
                }
              } finally {
                await server.close();
              }
            }
          }
        }
      }
    });
  });
}
