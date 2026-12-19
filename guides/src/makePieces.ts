/**
 * The guides' pieces, made from their sources: the pages (`formerPages.ts`,
 * `workarounds.ts`), the hints (`groups.ts`, `coreGroups.ts`,
 * `compactGroups.ts`), the advice, the examples, the prompt rows and the
 * client hints. What `npm run pieces:generate` writes into
 * `guidePieces.ts`, and `guidePieces.test.ts` compares it with. No server
 * runs this, and no piece is made from a tool's schema: what a schema
 * decides is a need, looked up in the view.
 */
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
import { USE_CASE_GROUPS, USE_CASE_INDEXES, USE_CASES } from './formerPages.js';
import { TOOL_GROUPS, TOOL_HINTS, type ToolGroup } from './groups.js';
import {
  GUIDE_PREFIX,
  libraryUri,
  needOf,
  needsOf,
  scriptNeed,
  toolNeed,
} from './needs.js';
import type { Link, Page, SetText, Step } from './pages.js';
import type {
  AdvicePiece,
  ArgumentPiece,
  ClientPiece,
  ExamplePiece,
  GroupPiece,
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
} from './pieces.js';
import {
  CODE_RUNS,
  PROMPT_ROWS,
  type PromptRow,
  promptName,
  READS_STORED,
  SCRIPT_PROMPTS,
} from './promptRows.js';
import { SCRIPT_EXAMPLES } from './scriptExamples.js';
import {
  actionsOf,
  OBJECT_TYPES,
  objectsOf,
  SYSTEM_ACTIONS,
} from './toolFacets.js';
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

/** Every tool `links` name on `set`, with the caller a link checks it for. */
function toolsOf(
  links: readonly Link[],
  set: ProviderSetKind,
  caller?: 'model' | 'script',
): PagePiece['tools'] {
  return links.flatMap((link): PagePiece['tools'] => {
    if ('anyOf' in link) return toolsOf(link.anyOf, set, caller);
    if ('on' in link) return toolsOf([link.link], set, caller);
    if ('caller' in link) return toolsOf([link.link], set, link.caller);
    const need = 'tool' in link ? toolNeed(link.tool, set) : undefined;
    return need === undefined
      ? []
      : [{ need, ...(caller === undefined ? {} : { caller }) }];
  });
}

/** `page` on `set`; `undefined` where the set can never serve it. */
export function pagePiece(
  page: Page,
  set: ProviderSetKind,
): PagePiece | undefined {
  const requires = needsOf(page.requires, set);
  if (requires === undefined) return undefined;
  const tools = new Map(
    toolsOf(
      [
        ...page.requires,
        ...page.steps.flatMap((step) => [
          ...(step.needs ?? []),
          ...(step.unless ?? []),
          ...(step.see ?? []),
        ]),
      ],
      set,
    ).map((each) => [JSON.stringify(each), each]),
  );
  return {
    title: page.title,
    requires,
    steps: page.steps.flatMap((step) => stepPiece(step, set) ?? []),
    ...(page.answer === undefined ? {} : { answer: setText(page.answer, set) }),
    tools: [...tools.values()],
  };
}

/** The use cases, then the workarounds, on `set`. */
function pagesOf(set: ProviderSetKind): ListedPage[] {
  const listed = (
    page: Page,
    about: Pick<ListedPage, 'name' | 'description' | 'group'>,
  ): ListedPage[] => {
    const piece = pagePiece(page, set);
    return piece === undefined ? [] : [{ ...about, ...piece }];
  };
  return [
    ...USE_CASE_GROUPS.flatMap((group) =>
      USE_CASES.filter((each) => each.group === group).flatMap((each) =>
        listed(each, {
          name: `usecase/${group}/${each.name}`,
          group,
          description: `Use case (${group}): ${each.summary}`,
        }),
      ),
    ),
    ...WORKAROUNDS.flatMap((each) =>
      listed(each, {
        name: `workaround/${each.name}`,
        description: `Workaround: ${each.summary}`,
      }),
    ),
  ];
}

/** The index page of each group of use cases: a line for each page `set` can serve. */
function groupPieces(set: ProviderSetKind): GroupPiece[] {
  return USE_CASE_GROUPS.map((group) => {
    const { title, summary } = USE_CASE_INDEXES[group];
    return {
      name: `usecase/${group}`,
      title,
      description: `Index of the use cases (${group}): one line each.`,
      group,
      head: [
        `# ${title}`,
        '',
        summary,
        '',
        'Read the page nearest your task and follow its steps: they name the tools each one takes.',
        '',
      ].join('\n'),
      lines: USE_CASES.filter(
        (page) => page.group === group && pagePiece(page, set) !== undefined,
      ).map((page) => {
        const name = `usecase/${group}/${page.name}`;
        return {
          page: name,
          text: `- \`${GUIDE_PREFIX}${name}\` — ${page.title}: ${page.summary}`,
        };
      }),
    };
  });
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
    ...(name === 'HandlerSystem' ? { actionsByValue: SYSTEM_ACTIONS } : {}),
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

/** The page `row` points at, and its name under the guides' prefix. */
function pageOf(
  row: PromptRow,
): { readonly page: Page; readonly name: string } | undefined {
  const page =
    row.group === 'workaround'
      ? WORKAROUNDS.find((each) => each.name === row.page)
      : USE_CASES.find(
          (each) => each.group === row.group && each.name === row.page,
        );
  return page === undefined
    ? undefined
    : {
        page,
        name:
          row.group === 'workaround'
            ? `workaround/${row.page}`
            : `usecase/${row.group}/${row.page}`,
      };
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
    const pointed = pageOf(row);
    const requires = needsOf(row.requires ?? [], set);
    if (pointed === undefined || requires === undefined) return [];
    const { page, name } = pointed;
    const after = (row.after ?? []).flatMap(
      (step) => stepPiece(step, set) ?? [],
    );
    return [
      {
        name: promptName(row),
        description: `${page.summary} ${routeLine(row)}`,
        lead: `The use case "${page.title}", for `,
        subgroup: row.subgroup,
        sets: row.sets.filter(
          (each) => (each === 'compact') === (set === 'compact'),
        ),
        page: name,
        requires,
        ...(row.script === undefined ? {} : { script: libraryUri(row.script) }),
        arguments: row.arguments.flatMap((argument): ArgumentPiece[] => {
          const { needs: links, ...words } = argument;
          const needs = needsOf(links ?? [], set);
          return needs === undefined
            ? []
            : [{ ...words, ...(needs.length === 0 ? {} : { needs }) }];
        }),
        ...(row.oneOf === undefined ? {} : { oneOf: row.oneOf }),
        ...(row.readingClient === undefined
          ? {}
          : { readingClient: row.readingClient }),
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
        name: `analytics-${script}`,
        lead: `The analytics script ${script}, for `,
        script: libraryUri(`analytics/${script}`),
        requires,
      }));
}

/** Every piece of `set`. */
export function makeGuidePieces(set: ProviderSetKind): GuidePieces {
  const names = new Set(
    TOOL_GROUPS.flatMap((group) =>
      entriesOf(group, set).map((entry) => entry.tool),
    ),
  );
  return {
    hints: TOOL_GROUPS.map((group) => hintPiece(group, set)),
    pages: pagesOf(set),
    groups: groupPieces(set),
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
