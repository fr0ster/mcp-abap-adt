/**
 * The guides' pieces, made from their sources: the pages (`workarounds.ts`,
 * `scriptPages.ts`), the use cases (`useCases/`), the hints (`groups.ts`, `coreGroups.ts`,
 * `compactGroups.ts`), the advice, the examples, the prompt rows and the
 * client hints. What `npm run pieces:generate` writes into
 * `guidePieces.ts`, and `guidePieces.test.ts` compares it with. No server
 * runs this, and no piece is made from a tool's schema: what a schema
 * decides is a need, looked up in the view.
 */
import { HANDLER_READ } from '@mcp-abap-adt/lib/compact-shared';
import type { ProviderSetKind } from '@mcp-abap-adt/lib/embeddable';
import { type Advice, TOOL_ADVICE } from './advice.js';
import { CLIENT_HINTS } from './clientHints.js';
import {
  COMPACT_EXAMPLES,
  COMPACT_UNIT_EXAMPLES,
  type Example,
  type ExampleValue,
} from './compactExamples.js';
import { COMPACT_GROUP_TOOLS } from './compactGroups.js';
import { CORE_GROUP_TOOLS } from './coreGroups.js';
import { TOOL_GROUPS, TOOL_HINTS, type ToolGroup } from './groups.js';
import { grantOf, type ToolFamily } from './makeProfiles.js';
import { libraryUri, needOf, needsOf, scriptNeed, toolNeed } from './needs.js';
import type { Link, Page, SetText, Step } from './pages.js';
import type {
  AdvicePiece,
  CallPiece,
  ClientPiece,
  ExamplePiece,
  GuidePieces,
  HintEntry,
  HintPiece,
  ListedPage,
  Need,
  PagePiece,
  PromptPiece,
  ScriptPromptPiece,
  StepPiece,
  ToolPiece,
  UseCasePiece,
} from './pieces.js';
import {
  CODE_RUNS,
  PROMPT_ROWS,
  type PromptRow,
  promptName,
  READS_STORED,
  SCRIPT_PROMPTS,
} from './promptRows.js';
import { READING_PAGES } from './readingPages.js';
import { SCRIPT_EXAMPLES } from './scriptExamples.js';
import { SCRIPT_PAGES } from './scriptPages.js';
import {
  actionsOf,
  OBJECT_TYPES,
  objectsOf,
  SEARCH_ACTIONS,
  TEST_ACTIONS,
  WRITE_ACTIONS,
} from './toolFacets.js';
import { SHIPPED_USE_CASES } from './useCases/index.js';
import type { UseCase } from './useCases/types.js';
import { WORKAROUNDS } from './workarounds.js';

/** The words of `text` on `set`. */
export function setText(text: SetText, set: ProviderSetKind): string {
  return typeof text === 'string' ? text : text[set];
}

/** Whether `link` stands for a tool (an `anyOf`'s, an `on`'s, a `caller`'s included). */
function namesTool(link: Link): boolean {
  if ('tool' in link) return true;
  if ('anyOf' in link) return link.anyOf.some(namesTool);
  if ('on' in link || 'caller' in link) return namesTool(link.link);
  return false;
}

/** Whether `link` stands for tools alone. */
function onlyTools(link: Link): boolean {
  if ('tool' in link) return true;
  if ('anyOf' in link) return link.anyOf.every(onlyTools);
  if ('on' in link || 'caller' in link) return onlyTools(link.link);
  return false;
}

/** Whether `link` is a library script's or a script run's: what the run itself takes. */
function runsScript(link: Link): boolean {
  return 'script' in link || 'nestedRuns' in link || 'scriptsGuide' in link;
}

/** `step` on `set`; `undefined` where it is another set's or can never be shown. */
export function stepPiece(
  step: Step,
  set: ProviderSetKind,
): StepPiece | undefined {
  if (step.only !== undefined && step.only !== set) return undefined;
  const links = step.needs ?? [];
  const needs = needsOf(links, set);
  if (needs === undefined) return undefined;
  const see = (step.see ?? []).flatMap((link): Need[] => {
    const need = needOf(link, set);
    return typeof need === 'string' ? [] : [need];
  });
  const unless = needsOf(step.unless ?? [], set);
  if (
    unless !== undefined &&
    unless.length === 0 &&
    (step.unless ?? []).length > 0
  ) {
    return undefined;
  }
  // A tool link the other set alone decides is the model's here: the step
  // is no script's.
  const modelsOwn = [...links, ...(step.see ?? [])].some(
    (link) => onlyTools(link) && needOf(link, set) === 'always',
  );
  const scripts = links.some(runsScript);
  return {
    text: setText(step.text, set),
    ...(needs.length === 0 ? {} : { needs }),
    ...(see.length === 0 ? {} : { see }),
    ...(unless === undefined || unless.length === 0 ? {} : { unless }),
    ...(step.inScript === true ? { inScript: true } : {}),
    ...(step.inScript !== true && !scripts && !modelsOwn
      ? { callable: true }
      : {}),
    // A step worded as a script of its own is not one call of a script.
    ...(step.inScript !== true && !scripts && links.some(namesTool)
      ? { ownCall: true }
      : {}),
  };
}

/** `page` on `set`; `undefined` where the set can never serve it. */
export function pagePiece(
  page: Page,
  set: ProviderSetKind,
): PagePiece | undefined {
  const requires = needsOf(page.requires, set);
  if (requires === undefined) return undefined;
  return {
    title: page.title,
    requires,
    steps: page.steps.flatMap((step) => stepPiece(step, set) ?? []),
    ...(page.answer === undefined ? {} : { answer: setText(page.answer, set) }),
  };
}

/** `pages` on `set`, each listed by what `listed` makes of it. */
function listedPages(
  pages: readonly Page[],
  set: ProviderSetKind,
  listed: (page: Page) => Pick<ListedPage, 'name' | 'description'>,
): ListedPage[] {
  return pages.flatMap((each): ListedPage[] => {
    const piece = pagePiece(each, set);
    return piece === undefined ? [] : [{ ...listed(each), ...piece }];
  });
}

/** The guides of steps on `set`: on reading much, then the workarounds. */
function pagesOf(set: ProviderSetKind): ListedPage[] {
  return [
    ...listedPages(READING_PAGES, set, ({ name, summary }) => ({
      name,
      description: `Guide: ${summary}`,
    })),
    ...listedPages(WORKAROUNDS, set, ({ name, summary }) => ({
      name: `workaround/${name}`,
      description: `Workaround: ${summary}`,
    })),
  ];
}

/** The calls of `useCase`, each once by what it is granted as and whose work it is; a script's only where the model never makes it. */
function callPieces(
  family: ToolFamily,
  useCase: UseCase,
): readonly CallPiece[] {
  const pieces = new Map<string, CallPiece>();
  for (const call of useCase[family.name]) {
    const grant = grantOf(family, useCase, call);
    const { tool } = call;
    const value = grant === tool ? {} : { value: grant.slice(tool.length + 1) };
    const beside = call.beside === true ? { beside: call.beside } : {};
    const { part } = call.args;
    // Another profile's work, named to the model: its part says which read.
    const other: Pick<CallPiece, 'profile' | 'part'> =
      call.profile === undefined
        ? {}
        : {
            profile: call.profile,
            ...(tool === HANDLER_READ && typeof part === 'string'
              ? { part: { field: 'part', value: part } }
              : {}),
          };
    const key = [grant, other.profile, other.part?.value].join(' ');
    const piece = { tool, ...value, ...other, ...beside };
    if (call.inScript !== true) pieces.set(key, piece);
    else if (!pieces.has(key)) pieces.set(key, { ...piece, inScript: true });
  }
  return [...pieces.values()];
}

/** Those of `calls` that `onlyWith` names, as a tool, as `Tool.value` or as the first value of a pair (`HandlerWrite.update`); fails for one that is no call of `useCase`. */
function neededCalls(
  useCase: UseCase,
  calls: readonly CallPiece[],
  onlyWith: readonly string[],
): CallPiece[] {
  return onlyWith.flatMap((needed) => {
    const named = calls.filter(({ tool, value }) => {
      const grant = value === undefined ? tool : `${tool}.${value}`;
      return (
        grant === needed || tool === needed || grant.startsWith(`${needed}.`)
      );
    });
    if (named.length === 0) {
      throw new Error(
        `the use case ${useCase.name} names ${needed}, which is none of its calls`,
      );
    }
    return named;
  });
}

/** The document of the user's own `useCase` has written, in the words of `set`. */
function ownPiece(useCase: UseCase, set: ProviderSetKind): UseCasePiece['own'] {
  const { name, own } = useCase;
  if (own === undefined) return undefined;
  const { script, text = script } = useCase[set][0]?.args ?? {};
  const examples = own.examples[set];
  if (text === undefined || text !== examples[0]?.text) {
    throw new Error(
      `the first call of the use case ${name} does not write its first example`,
    );
  }
  return {
    kind: own.kind,
    format: own.format,
    change: own.change[set],
    examples: examples.map((example) => ({
      lines: example.text.trimEnd().split('\n'),
      uses: example.uses,
    })),
  };
}

/** `useCase` in the words of `family`, with its calls. */
export function useCasePiece(
  family: ToolFamily,
  useCase: UseCase,
): UseCasePiece {
  const set = family.name;
  const { group, name, title, task, also, oneOf, onlyWith, unchanged, guides } =
    useCase;
  for (const guide of guides ?? []) {
    if (!READING_PAGES.some((page) => page.name === guide)) {
      throw new Error(
        `the use case ${name} names the guide ${guide}, which is none`,
      );
    }
  }
  const own = ownPiece(useCase, set);
  const more = also?.[set];
  const calls = callPieces(family, useCase);
  return {
    name: `${group}-${name}`,
    profile: group,
    title,
    task: more === undefined ? task : `${task} ${more}`,
    arguments: useCase.arguments.map((each) => ({ ...each })),
    ...(oneOf === undefined ? {} : { oneOf }),
    calls,
    ...(onlyWith === undefined
      ? {}
      : { onlyWith: neededCalls(useCase, calls, onlyWith[set]) }),
    ...(unchanged === undefined
      ? {}
      : {
          unchanged: {
            without: neededCalls(useCase, calls, unchanged.without[set]),
            title: unchanged.title,
            task: unchanged.task,
            arguments: unchanged.arguments.map((each) => ({ ...each })),
          },
        }),
    ...(guides === undefined ? {} : { guides }),
    ...(own === undefined ? {} : { own }),
  };
}

/** The tools `group`'s hint lists on `set`. */
function entriesOf(group: ToolGroup, set: ProviderSetKind): HintEntry[] {
  return set === 'compact'
    ? COMPACT_GROUP_TOOLS[group].map((entry) => ({ ...entry }))
    : CORE_GROUP_TOOLS[group].map((tool) => ({ tool }));
}

/** The tool hint of `group` on `set`. */
function hintPiece(group: ToolGroup, set: ProviderSetKind): HintPiece {
  const { title, summary, extras, ...texts } = TOOL_HINTS[group];
  return {
    name: `tools/${group}`,
    title,
    description: `Tool hint: ${summary}`,
    group,
    head: [`# ${title}`, '', texts[set]].join('\n'),
    extras: (extras ?? []).flatMap((extra) => {
      const needs = needsOf(
        extra.needs.map((tool) => ({ tool })),
        set,
      );
      return needs === undefined
        ? []
        : [
            {
              text: setText(extra.text, set),
              needs: [...needs, ...(extra.scripts ?? []).map(scriptNeed)],
            },
          ];
    }),
    entries: entriesOf(group, set),
  };
}

/** `advice` and the lines shown where it is not, in order. */
function advicePieces(advice: Advice | undefined): AdvicePiece[] {
  if (advice === undefined) return [];
  const { otherwise, scripts, ...piece } = advice;
  return [
    {
      ...piece,
      ...(scripts === undefined ? {} : { scripts: scripts.map(libraryUri) }),
    },
    ...advicePieces(otherwise),
  ];
}

/** Whether an example value is a list. */
function isExampleList(value: ExampleValue): value is readonly ExampleValue[] {
  return Array.isArray(value);
}

/** An example value as a call writes it. */
function written(value: ExampleValue): string {
  if (typeof value === 'string') return `'${value}'`;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (isExampleList(value)) return `[${value.map(written).join(', ')}]`;
  const members = Object.entries(value).map(
    ([key, item]) => `${key}: ${written(item)}`,
  );
  return members.length === 0 ? '{}' : `{ ${members.join(', ')} }`;
}

/** Whether an example runs a script by its URI, at any depth (`runs[…].script_uri`). */
function runsByUri(value: ExampleValue): boolean {
  if (typeof value !== 'object') return false;
  if (isExampleList(value)) return value.some(runsByUri);
  return Object.entries(value).some(
    ([key, item]) => key === 'script_uri' || runsByUri(item),
  );
}

function examplePiece(example: Example): ExamplePiece {
  return {
    text: written(example),
    arguments: Object.entries(example).map(([name, value]) => ({
      name,
      ...(typeof value === 'string' ? { value } : {}),
    })),
    ...(runsByUri(example) ? { byUri: true } : {}),
  };
}

/** What the guides know of `name` on `set`. */
export function toolPiece(name: string, set: ProviderSetKind): ToolPiece {
  const groups = TOOL_GROUPS.filter((group) =>
    entriesOf(group, set).some((entry) => entry.tool === name),
  );
  const entries = groups
    .flatMap((group) => entriesOf(group, set))
    .filter((entry) => entry.tool === name);
  // An entry that restricts no `object_type` takes the tool as a whole.
  const restricted = entries.every((entry) => entry.field === 'object_type')
    ? entries.flatMap((entry) => entry.values ?? [])
    : [];
  const objectsByType: Record<string, string> = {};
  for (const value of restricted) {
    const object = OBJECT_TYPES[value];
    if (object !== undefined) objectsByType[value] = object;
  }
  const groupAdvice: Record<string, AdvicePiece[]> = {};
  for (const group of TOOL_GROUPS) {
    const stated = advicePieces(TOOL_ADVICE[`${group}:${name}`]);
    if (stated.length > 0) groupAdvice[group] = stated;
  }
  const advice = advicePieces(TOOL_ADVICE[name]);
  const examples = COMPACT_EXAMPLES[name] ?? [];
  const units = COMPACT_UNIT_EXAMPLES[name] ?? [];
  const call = SCRIPT_EXAMPLES[name] ?? examples[0];
  return {
    groups,
    actions: actionsOf(name),
    ...(name === 'HandlerSearch' ? { actionsByValue: SEARCH_ACTIONS } : {}),
    ...(name === 'HandlerTest' ? { actionsByValue: TEST_ACTIONS } : {}),
    ...(name === 'HandlerWrite' ? { actionsByValue: WRITE_ACTIONS } : {}),
    objects: objectsOf(name, set, groups),
    ...(restricted.length === 0 ? {} : { objectsByType }),
    ...(advice.length === 0 ? {} : { advice }),
    ...(Object.keys(groupAdvice).length === 0 ? {} : { groupAdvice }),
    ...(call === undefined
      ? {}
      : { call: `mcp.call('${name}', ${written(call)})` }),
    ...(examples.length === 0 ? {} : { examples: examples.map(examplePiece) }),
    ...(units.length === 0 ? {} : { units: units.map(examplePiece) }),
  };
}

/** What `row` says of its task. */
function pageOf(row: PromptRow): Page | undefined {
  const pages = row.group === 'workaround' ? WORKAROUNDS : SCRIPT_PAGES;
  return pages.find((each) => each.name === row.page);
}

/** The line that says how `row`'s prompt takes its page. */
function routeLine(row: PromptRow): string {
  if (row.subgroup === 'tools')
    return "Step by step, with this server's tools.";
  if (row.ownScripts === true) {
    return "Scripts of your own, run with this server's run tool.";
  }
  const script = row.script ?? '';
  return `One run of the library script ${script.slice(script.indexOf('/') + 1)}.js.`;
}

/** The catalog's rows on `set`'s names. */
function promptPieces(set: ProviderSetKind): PromptPiece[] {
  return PROMPT_ROWS.flatMap((row): PromptPiece[] => {
    const page = pageOf(row);
    const piece = page === undefined ? undefined : pagePiece(page, set);
    const requires = needsOf(row.requires ?? [], set);
    if (page === undefined || piece === undefined || requires === undefined) {
      return [];
    }
    const after = (row.after ?? []).flatMap(
      (step) => stepPiece(step, set) ?? [],
    );
    return [
      {
        name: promptName(row),
        description: `${page.summary} ${routeLine(row)}`,
        lead: `The use case "${page.title}", for `,
        group: row.group,
        subgroup: row.subgroup,
        sets: row.sets.filter(
          (each) => (each === 'compact') === (set === 'compact'),
        ),
        page: piece,
        requires,
        ...(row.script === undefined ? {} : { script: libraryUri(row.script) }),
        arguments: row.arguments,
        ...(row.ownScripts === undefined ? {} : { ownScripts: row.ownScripts }),
        ...(after.length === 0 ? {} : { after }),
      },
    ];
  }).filter((piece) => piece.sets.length > 0);
}

/** The per-script prompts on `set`'s names. */
function scriptPromptPieces(set: ProviderSetKind): ScriptPromptPiece[] {
  const requires = needsOf([CODE_RUNS, ...READS_STORED], set);
  return requires === undefined
    ? []
    : SCRIPT_PROMPTS.map((script) => ({
        name: `analysis-${script}`,
        lead: `The analysis script ${script}, for `,
        group: 'analysis',
        script: libraryUri(`analysis/${script}`),
        requires,
      }));
}

/**
 * The tools `link` names on `set`, at any depth. The link is read as the page
 * states it: a need made of it drops what stands beside a link that is always
 * served.
 */
function toolsNamed(link: Link, set: ProviderSetKind): readonly string[] {
  if ('tool' in link) {
    const need = toolNeed(link.tool, set);
    return need === undefined ? [] : [need.tool];
  }
  if ('anyOf' in link) return link.anyOf.flatMap((one) => toolsNamed(one, set));
  if ('on' in link) return link.on === set ? toolsNamed(link.link, set) : [];
  return 'caller' in link ? toolsNamed(link.link, set) : [];
}

/**
 * Fails where a page names a tool `family` does not have, naming each page
 * with the step and the tool: such a step would be left out everywhere,
 * and nobody would hear of it. A step of the other family is not read.
 */
export function checkPages(family: ToolFamily, pages: readonly Page[]): void {
  const { name: set, tools } = family;
  const faults = pages.flatMap((page) => {
    const missing = (links: readonly Link[], where: string): string[] =>
      links
        .flatMap((link) => toolsNamed(link, set))
        .filter((tool) => !tools.has(tool))
        .map(
          (tool) =>
            `the guide ${page.name}, ${where}, names ${tool}, which ${set} has not`,
        );
    return [
      ...missing(page.requires, 'its requirements'),
      ...page.steps.flatMap((step, at) =>
        step.only !== undefined && step.only !== set
          ? []
          : missing(
              [
                ...(step.needs ?? []),
                ...(step.see ?? []),
                ...(step.unless ?? []),
              ],
              `step ${at + 1}`,
            ),
      ),
    ];
  });
  if (faults.length > 0) throw new Error(faults.join('\n'));
}

/** Every piece of `family`; fails where a guide names a tool it does not have. */
export function makeGuidePieces(family: ToolFamily): GuidePieces {
  const set = family.name;
  checkPages(family, [...READING_PAGES, ...WORKAROUNDS, ...SCRIPT_PAGES]);
  const names = new Set(
    TOOL_GROUPS.flatMap((group) =>
      entriesOf(group, set).map((entry) => entry.tool),
    ),
  );
  return {
    hints: TOOL_GROUPS.map((group) => hintPiece(group, set)),
    pages: pagesOf(set),
    useCases: SHIPPED_USE_CASES.map((useCase) => useCasePiece(family, useCase)),
    tools: Object.fromEntries(
      [...names].map((name) => [name, toolPiece(name, set)]),
    ),
    prompts: promptPieces(set),
    scriptPrompts: scriptPromptPieces(set),
  };
}

/** The client hints: one text each, whatever the set. */
export function makeClientPieces(): ClientPiece[] {
  return CLIENT_HINTS.map(({ name, title, description, paragraphs }) => {
    const text = [`# ${title}`, ...paragraphs, ''].join('\n\n');
    return {
      name: `clients/${name}`,
      title,
      description: `Client hint for ${title}. ${description}`,
      text,
      bytes: Buffer.byteLength(text, 'utf8'),
    };
  });
}

/** The name of every prompt `pieces` hold, of any family, whatever a server lists. */
export function promptNamesOf(
  pieces: readonly GuidePieces[],
): readonly string[] {
  return [
    ...new Set(
      pieces.flatMap(({ useCases, prompts, scriptPrompts }) =>
        [...useCases, ...prompts, ...scriptPrompts].map(({ name }) => name),
      ),
    ),
  ];
}
