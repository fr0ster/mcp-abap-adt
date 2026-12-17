/**
 * Nothing switched off is shown (prompt catalog spec §3.5, §6; owner,
 * 2026-12-15) — the cross product. Every set of `TOOL_SETS` × narrowing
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
 * - a tools prompt never mentions a script and shows a step to take; the
 *   four client texts of a scripts prompt differ in the launch paragraph
 *   alone.
 *
 * Plus everything on is shown (spec §6.1): full core and full compact,
 * onprem, library and guides on, `nestingDepth` 1 → their 35 rows; tiny its
 * 17; and with the guides off no prompt, or the operation prompts alone
 * with `--tool-prompts=on`.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it, mock } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import { TOOL_SETS } from '../../../../guides/src/__tests__/views';
import {
  guidesProvider,
  type Link,
  type Page,
  PROMPT_ROWS,
  type PromptRow,
  promptName,
  USE_CASES,
  WORKAROUNDS,
} from '../../../../guides/src/index';
import { scriptLibraryProvider } from '../../../../script-library/src/provider';
import { InMemoryScriptRuns } from '../../../../script-runs/src/InMemoryScriptRuns';
import { launcherResourceProviders } from '../../../../server-runtime/src/resourceProviders';
import { MemoryResourceStore } from '../../../../server-runtime/src/resourceStore';
import {
  parseDeniedEntry,
  parseScriptOnlyEntry,
} from '../../../lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import {
  ANALYTICS_CLIENTS,
  launchParagraph,
  scriptRunParagraph,
  subagentRouteParagraph,
} from '../../../lib/prompts/analytics';
import { renderInstruction } from '../../../lib/prompts/instruction';
import { promptKitOf } from '../../../lib/prompts/kit';
import type {
  ProvidedPrompt,
  ResourceProvider,
} from '../../../lib/resources/providers';
import {
  offersValue,
  type ProviderView,
  runToolOf,
  type ViewTool,
} from '../../../lib/resources/providerView';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import { isScriptRunTool } from '../../../lib/scriptRuns/tools';
import { registryOf, type ToolSet } from '../../../lib/toolSet';
import { ProviderServer } from '../resources/providerStand';
import { fakeRunner } from '../scriptRuns/runHarness';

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

const TOOLS_NAMES = [
  'analytics-explain-report',
  'analytics-change-impact',
  'analytics-find-usages',
  'analytics-document-development',
  'development-change-activate',
  'development-create-rap',
  'development-run-class-or-fm',
  'support-debug',
  'support-dump-analysis',
  'support-trace-profile',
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

/** The analytics use cases' scripts prompts: each launches a composing script (decision 7). */
const USE_CASE_SCRIPTS = [
  'analytics-explain-report-script',
  'analytics-change-impact-script',
  'analytics-find-usages-script',
  'analytics-document-development-script',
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
  'analytics-corpus',
  'analytics-impact',
  'analytics-development',
  'analytics-call-graph',
  'analytics-dependency-graph',
  'analytics-excerpt',
  'analytics-classes',
];

const SCRIPTS_NAMES = [
  ...USE_CASE_SCRIPTS,
  ...OWN_SCRIPTS,
  ...WORKAROUND_SCRIPTS,
  ...PER_SCRIPT,
];

const CATALOG = [...TOOLS_NAMES, ...SCRIPTS_NAMES];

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

/** The composing analytics scripts: each runs scripts by URI (decision 7). */
const COMPOSING = [
  'explain-report',
  'change-impact',
  'find-usages',
  'document-development',
];

/**
 * What a workaround script calls to run its helper class (decision 5): on
 * core the class tools, on compact the class value of each tool.
 */
const HELPER_CALLS: {
  readonly core: readonly string[];
  readonly compact: readonly (readonly [string, string])[];
} = {
  core: [
    'CreateClass',
    'UpdateClass',
    'ActivateClass',
    'RuntimeRunClass',
    'DeleteClass',
  ],
  compact: [
    ['HandlerCreate', 'CLASS'],
    ['HandlerLock', 'CLASS'],
    ['HandlerUpdate', 'CLASS'],
    ['HandlerActivate', 'CLASS'],
    ['HandlerProfileRun', 'CLASS'],
    ['HandlerDelete', 'CLASS'],
  ],
};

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
    { dataTools: narrowing.dataTools ?? true },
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
  const values = memberOf(
    memberOf(memberOf(tool.inputSchema, 'properties'), field),
    'enum',
  );
  return Array.isArray(values) && values.includes(part);
}

/** Whether `view` is tiny's: the core family under a model ceiling. */
const isTiny = (view: ProviderView): boolean =>
  view.setKind === 'core' && view.ceiling;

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
  return (
    tool !== undefined && (value === undefined || offersValue(tool, value))
  );
}

/** Whether a script may run a script by URI below itself. */
function nestedRuns(view: ProviderView): boolean {
  const run = runToolOf(view.setKind);
  return (
    view.scriptTools.has(run) &&
    view.scriptTools.has('ReadResource') &&
    view.nestingDepth !== undefined &&
    view.nestingDepth >= 1
  );
}

/** Where this test looks a link up. */
interface Reader {
  readonly view: ProviderView;
  readonly library: ResourceProvider | undefined;
  readonly guides: ResourceProvider;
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
    return (
      reader.library?.read(`${LIBRARY_PREFIX}${link.script}.js`, view) !==
      undefined
    );
  }
  if ('hint' in link) {
    return (
      reader.guides.read(`${GUIDE_PREFIX}tools/${link.hint}`, view) !==
      undefined
    );
  }
  return undefined;
}

/** The page `row` points at. */
function pageOf(row: PromptRow): Page {
  const page =
    row.group === 'workaround'
      ? WORKAROUNDS.find((each) => each.name === row.page)
      : USE_CASES.find(
          (each) => each.name === row.page && each.group === row.group,
        );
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

/** Whether a workaround script's helper-class calls are a script's in `view` (decision 5). */
function helperCallsServed(view: ProviderView): boolean {
  return view.setKind === 'compact'
    ? HELPER_CALLS.compact.every(([name, value]) =>
        callable(view, 'script', name, value),
      )
    : HELPER_CALLS.core.every((name) => view.scriptTools.has(name));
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
 * Valid arguments of `prompt`: a tools prompt every argument (and `client`
 * where it takes one), a scripts prompt `client` and its required members.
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
    if (
      client !== undefined &&
      !TOOLS_NAMES.includes(prompt.name) &&
      schema.safeParse(undefined).success
    ) {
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
  const tools = new Set<string>([
    runToolOf(full.setKind),
    'ReadResource',
    'ListResources',
  ]);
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
      if (space >= 0) values.add(`${name}.${text.slice(space + 1).trim()}`);
    }
  }
  return {
    tools: [...tools]
      .filter((name) => full.modelTools.has(name) || full.scriptTools.has(name))
      .sort(),
    values: [...values].sort(),
  };
}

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

/** The guides given `library` (none: the guides alone), as a launcher builds them. */
const guidesWith = (library: ResourceProvider | undefined): ResourceProvider =>
  guidesProvider(library === undefined ? {} : { library });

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
  // A tools prompt with a subagent route (the analytics use cases) takes
  // `client` too.
  const clients =
    tools && !('client' in prompt.argsSchema)
      ? [undefined]
      : [...ANALYTICS_CLIENTS];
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
      const uri = step.arguments.find(([key]) => key === 'script_uri')?.[1];
      assert.ok(
        uri?.from === 'user' && typeof uri.value === 'string',
        `${name}: the script's URI`,
      );
      assert.ok(
        reader.library?.read(uri.value, view) !== undefined,
        `${name}: ${uri.value} is visible`,
      );
    }
    for (const line of [prompt.description, ...text.split('\n')]) {
      const caller = line.startsWith(SCRIPT_CALL) ? 'script' : 'model';
      if (caller === 'script') {
        assert.ok(!tools && isTiny(view), `${name}: a twin step on tiny only`);
      }
      for (const { name: tool, value } of toolsIn(line, KNOWN)) {
        assert.ok(
          callable(view, caller, tool, value),
          `${name}: ${tool}${value === undefined ? '' : ` ${value}`} is the ${caller}'s\n${line}`,
        );
      }
      for (const uri of urisOf(line, LIBRARY_PREFIX)) {
        assert.ok(
          !tools && reader.library?.read(uri, view) !== undefined,
          `${name}: ${uri} is visible\n${line}`,
        );
      }
      for (const uri of urisOf(line, GUIDE_PREFIX)) {
        assert.ok(
          reader.guides.read(uri, view) !== undefined,
          `${name}: ${uri} is served\n${line}`,
        );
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
        toolsIn(text, KNOWN).length > 0 ||
          urisOf(text, `${GUIDE_PREFIX}tools/`).length > 0 ||
          urisOf(text, `${GUIDE_PREFIX}workaround/`).length > 0,
        `${name}: a step to take`,
      );
      if (client !== undefined) {
        // The texts differ in the subagent route alone: codex and
        // antigravity carry lib's, claude and other none.
        const route = subagentRouteParagraph(client, stateHandle);
        assert.equal(
          route !== undefined,
          client === 'codex' || client === 'antigravity',
          name,
        );
        // A note of its own, followed by the explain paragraph's line:
        // taken out with its line end.
        const rest =
          route === undefined ? text : without(text, `${route}\n`, name);
        for (const each of CLIENT_NAMES) {
          assert.ok(!rest.toLowerCase().includes(each), `${name}: ${each}`);
        }
        remainders.push(rest);
      }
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

/**
 * Checks what the guides offer in `view` with the library `mode`, on both
 * transports: what is listed, and every text.
 */
function checkListing(
  label: string,
  view: ProviderView,
  kind: Kind,
  mode: LibraryMode,
  full: ProviderView,
): void {
  const library =
    mode === 'absent'
      ? undefined
      : mode === 'served'
        ? scriptLibraryProvider()
        : everyScript(full);
  const guides = guidesWith(library);
  const reader: Reader = { view, library, guides };
  for (const stateHandle of HANDLES) {
    const prompts = guides.prompts?.(promptKitOf(view, stateHandle)) ?? [];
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
    if (kind === 'legacy') forbid(names, 'legacy lists none');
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
    if (mode === 'served' && !helperCallsServed(view)) {
      forbid(WORKAROUND_SCRIPTS, 'the helper-class calls are not a script’s');
    }
    if (!callable(view, 'model', runToolOf(view.setKind))) {
      forbid(SCRIPTS_NAMES, 'the model cannot launch a run');
    }
    for (const row of PROMPT_ROWS) {
      if (declaredUnserved(reader, row)) {
        forbid([promptName(row)], 'a requirement it declares is unserved');
      }
    }
    for (const prompt of prompts) {
      checkPrompt(where, reader, prompt, stateHandle);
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
  if (!helperCallsServed(view)) {
    assert.deepEqual(shown('workaround'), [], `${label}: the helper calls`);
  }
  if (!nestedRuns(view)) {
    assert.deepEqual(
      shown('analytics', COMPOSING),
      [],
      `${label}: a composing script needs nested runs`,
    );
  }
}

/** The view of `set` with everything on, on `kind`. */
async function fullView(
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

/** The set whose tools tiny's scripts reach: core for tiny, core-ro for tiny-ro. */
function reachedBy(setName: string): string | undefined {
  if (!setName.startsWith('tiny')) return undefined;
  return setName.endsWith('-ro') ? 'core-ro' : 'core';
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
      `${label}: tiny's scripts reach the whole core set`,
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

/** Walks the cases of the set `setName`. */
async function walk(setName: string): Promise<void> {
  const set = TOOL_SETS[setName];
  assert.ok(set);
  const transport = setName.includes('-http') ? 'http' : 'stdio';
  const fulls = new Map<Kind, ProviderView>();
  const reaches = new Map<Kind, ProviderView>();
  const reachedName = reachedBy(setName);
  const reachedSet =
    reachedName === undefined ? undefined : TOOL_SETS[reachedName];
  for (const kind of KINDS) {
    fulls.set(kind, await fullView(set, transport, kind));
    if (reachedSet !== undefined) {
      reaches.set(kind, await fullView(reachedSet, transport, kind));
    }
  }
  const onprem = fulls.get('onprem');
  assert.ok(onprem);
  for (const { narrowing, kind, nestingDepth, sessionKeys } of casesOf(
    narrowingsOf(onprem),
  )) {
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
      const offered = (
        guidesWith(scriptLibraryProvider()).prompts?.(
          promptKitOf(view, false),
        ) ?? []
      ).map(({ name }) => name);
      assert.deepEqual(
        listed.filter((name) => !OPERATIONS.includes(name)),
        offered,
        `${label}: the server lists what the guides offer`,
      );
      if (kind === 'legacy') assert.deepEqual(listed, [], label);
      for (const name of CATALOG) {
        if (listed.includes(name)) continue;
        tally.notFound += 1;
        await assertNotFound(
          client.getPrompt({ name, arguments: {} }),
          `${label} ${name}`,
        );
      }
      for (const mode of LIBRARY_MODES) {
        checkListing(label, view, kind, mode, full);
      }
      checkLibrary(label, view, kind);
    } finally {
      await server.close();
    }
  }
}

describe('nothing switched off is shown, over every set and switch', () => {
  before(async () => {
    mock.method(console, 'error', () => {});
    // Every tool any set lists on any kind: what a text may name.
    for (const [setName, set] of Object.entries(TOOL_SETS)) {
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

  for (const setName of Object.keys(TOOL_SETS)) {
    it(`${setName}: every narrowing, kind, library, nesting, keys, client and transport`, async () => {
      await walk(setName);
    });
  }

  it('everything on is shown: full core and full compact their 35 rows, tiny its 17, each answered by prompts/get', async () => {
    for (const [setName, rows] of [
      ['core', CATALOG],
      ['compact', CATALOG],
      ['tiny', SCRIPTS_NAMES],
    ] as const) {
      const set = TOOL_SETS[setName];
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
              TOOLS_NAMES.includes(prompt.name) &&
              !('client' in prompt.argsSchema)
                ? undefined
                : 'other';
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
            setName === 'tiny',
            `${setName}: ${scriptCalls} script-call lines`,
          );
        } finally {
          await server.close();
        }
      }
    }
  });

  it('with the guides off, no prompt — the operation prompts alone with --tool-prompts=on — on every set, kind and library', async () => {
    for (const [setName, set] of Object.entries(TOOL_SETS)) {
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
