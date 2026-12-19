/**
 * The prompt catalog (prompt catalog spec §3, §6): the table is the guides',
 * every row is listed on its sets where its requirements are served and
 * nowhere else, a tools prompt names the model's tools only, a scripts
 * prompt launches one run with lib's launch words, and a tools prompt's
 * arguments are its own words, never a script's.
 *
 * Each view is the one a real server instance builds (`views.ts`); the
 * prompts are the guides provider's, handed lib's kit of that view.
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  type ProvidedPrompt,
  type ProviderView,
  promptKitOf,
  type ResourceProvider,
} from '@mcp-abap-adt/lib/embeddable';
import { fullToolSet } from '@mcp-abap-adt/lib/tool-set';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { tinyToolSet } from '../../../src/__tests__/helpers/tinySets';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import {
  ANALYTICS_CLIENTS,
  EXPLAIN_PARAGRAPH,
  launchParagraph,
  READ_PARAGRAPH,
  READING_SUBAGENT_SESSION,
  scriptRunParagraph,
  subagentRouteParagraph,
} from '../../../src/lib/prompts/analytics';
import { renderInstruction } from '../../../src/lib/prompts/instruction';
import {
  guidesProvider,
  PROMPT_ROWS,
  promptName,
  SCRIPT_PROMPTS,
  USE_CASES,
  WORKAROUNDS,
} from '../index';
import { stepsTakeable } from './sourcePages';
import {
  compactReadOnlySet,
  compactSet,
  type Served,
  TOOL_SETS,
  viewOf,
} from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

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
  'analytics-understand-development',
  'analytics-change-impact',
  'analytics-data-and-customizing',
  'analytics-authorization-analysis',
  'analytics-quality-and-readiness',
  'development-change-activate',
  'development-create-rap',
  'development-run-code',
  'development-prepare-transport',
  'support-debug',
  'support-diagnose-incident',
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

/** The tools prompts with a subagent route: the analytics use cases, which read a corpus. */
const READING_TOOLS = [
  'analytics-understand-development',
  'analytics-change-impact',
];

const USE_CASE_SCRIPTS = [
  'analytics-understand-development-script',
  'analytics-change-impact-script',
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

/** The scripts prompt whose scripts are the model's own (support/script-generation): no library script. */
const OWN_SCRIPTS = 'support-script-generation-script';

const SCRIPTS_NAMES = [
  ...USE_CASE_SCRIPTS,
  'support-script-generation-script',
  'workaround-logs-script',
  'workaround-texts-script',
  'workaround-field-catalog-script',
  'workaround-transport-keys-script',
  'workaround-version-history-script',
  'workaround-class-enhancement-script',
  ...PER_SCRIPT,
];

/** The workarounds whose function modules are checked on premise only. */
const ON_PREMISE_ONLY = [
  'customizing',
  'logs',
  'texts',
  'field-catalog',
  'transport-keys',
  'version-history',
  'class-enhancement',
];

/** The members a script answers: never an argument of a tools prompt. */
const SCRIPT_ANSWERED = ['index', 'development', 'name', 'take', 'format'];

/** The client names a text may carry only in its launch paragraph. */
const CLIENT_NAMES = ['claude', 'codex', 'antigravity'];

/**
 * The prompts the guides offer in `view`, beside the script library unless
 * `library` is false — or beside the library given.
 */
function promptsOf(
  view: ProviderView,
  library: boolean | ResourceProvider = true,
  stateHandle = false,
): readonly ProvidedPrompt[] {
  const guides = guidesProvider(
    library === false
      ? {}
      : { library: library === true ? scriptLibraryProvider() : library },
  );
  return guides.prompts?.(promptKitOf(view, stateHandle)) ?? [];
}

/** The names the guides offer in the view of `set` under `served`. */
async function namesOf(
  set: Parameters<typeof viewOf>[0],
  served: Served = {},
  library = true,
): Promise<string[]> {
  return promptsOf(await viewOf(set, served), library).map(({ name }) => name);
}

/** The prompt `name` among `prompts`. */
function promptNamed(
  prompts: readonly ProvidedPrompt[],
  name: string,
): ProvidedPrompt {
  const prompt = prompts.find((each) => each.name === name);
  assert.ok(prompt, `${name} is listed`);
  return prompt;
}

/** One listed argument: its name, whether required, its words. */
function argumentsOf(prompt: ProvidedPrompt) {
  return Object.entries(prompt.argsSchema).map(([name, schema]) => ({
    name,
    required: !schema.safeParse(undefined).success,
    description: schema.description,
  }));
}

/** The `@input` members of the library script at `uri` in `view`, required before optional. */
function headerMembers(view: ProviderView, uri: string) {
  const header = scriptLibraryProvider()
    .scriptInterfaces?.(view)
    .find((each) => each.uri === uri)?.header;
  assert.ok(header, `${uri} is served`);
  const required = header.input.required ?? [];
  const members = (header.input.properties ?? []).map(({ name, schema }) => ({
    name,
    required: required.includes(name),
    description: schema.description,
  }));
  return [
    ...members.filter((each) => each.required),
    ...members.filter((each) => !each.required),
  ];
}

/** A value for each required member of a scripts prompt. */
function requiredArgs(prompt: ProvidedPrompt): Record<string, string> {
  const args: Record<string, string> = {};
  for (const { name, required } of argumentsOf(prompt)) {
    if (!required || name === 'client') continue;
    args[name] =
      {
        root: '{"type":"PROG","name":"ZREPORT"}',
        targets: '[{"type":"CLAS","name":"ZCL_A"}]',
        packages: '["ZPACKAGE"]',
        take: '[{"pattern":"SELECT"}]',
        classes: '["ZCL_A"]',
        objects: '["ZTABLE"]',
        requests: '["K900001"]',
      }[name] ?? `SOME_${name}`;
  }
  return args;
}

/** `text` without the one occurrence of `paragraph`. */
function without(text: string, paragraph: string): string {
  const at = text.indexOf(paragraph);
  assert.ok(at >= 0, 'the launch paragraph is in the text');
  assert.equal(text.indexOf(paragraph, at + 1), -1, 'it is there once');
  return text.slice(0, at) + text.slice(at + paragraph.length);
}

describe('the prompt catalog', () => {
  it('the table is the guides’', async () => {
    const library = scriptLibraryProvider();
    const views = {
      core: await viewOf(fullToolSet),
      compact: await viewOf(compactSet),
      tiny: await viewOf(tinyToolSet),
    };
    const names = PROMPT_ROWS.map(promptName);
    assert.equal(new Set(names).size, names.length, 'names are unique');
    for (const name of [...names, ...SCRIPT_PROMPTS]) {
      assert.ok(!name.includes('where-used'), name);
    }
    for (const operation of OPERATIONS) {
      assert.ok(!names.includes(operation), operation);
    }
    for (const row of PROMPT_ROWS) {
      const page =
        row.group === 'workaround'
          ? WORKAROUNDS.find((each) => each.name === row.page)
          : USE_CASES.find(
              (each) => each.name === row.page && each.group === row.group,
            );
      assert.ok(page, `${promptName(row)}: its page is the guides'`);
      const scripts = [
        ...(row.script === undefined ? [] : [row.script]),
        ...(row.requires ?? []).flatMap((link) =>
          'script' in link ? [link.script] : [],
        ),
      ];
      assert.equal(
        scripts.length > 0,
        row.subgroup === 'scripts' && row.ownScripts !== true,
        `${promptName(row)}: a scripts row names its script, but one of the model's own scripts`,
      );
      for (const set of row.sets) {
        for (const script of scripts) {
          assert.ok(
            library.read(`mcp-abap://library/${script}.js`, views[set]) !==
              undefined,
            `${promptName(row)}: ${script} on ${set}`,
          );
        }
      }
    }
    for (const script of SCRIPT_PROMPTS) {
      assert.ok(
        library.read(`mcp-abap://library/analytics/${script}.js`, views.core),
      );
    }
  });

  it('full core onprem with the library lists the 21 tools and 16 scripts prompts; full compact the same; tiny the scripts ones alone', async () => {
    assert.deepEqual(await namesOf(fullToolSet), [
      ...TOOLS_NAMES,
      ...SCRIPTS_NAMES,
    ]);
    assert.deepEqual(await namesOf(compactSet), [
      ...TOOLS_NAMES,
      ...SCRIPTS_NAMES,
    ]);
    assert.deepEqual(await namesOf(tinyToolSet), SCRIPTS_NAMES);
  });

  it('the read-only sets list no workaround; cloud none needing an on-premise function module', async () => {
    for (const set of [TOOL_SETS['core-ro'], compactReadOnlySet]) {
      const names = await namesOf(set);
      assert.ok(names.length > 0);
      assert.deepEqual(
        names.filter((name) => name.startsWith('workaround-')),
        [],
      );
    }
    for (const set of [fullToolSet, compactSet, tinyToolSet]) {
      const names = await namesOf(set, { systemType: 'cloud' });
      assert.ok(names.length > 0);
      assert.deepEqual(
        names.filter((name) =>
          ON_PREMISE_ONLY.some((page) => name.startsWith(`workaround-${page}`)),
        ),
        [],
      );
      // With no kind stated, the same: an on-premise link is served nowhere else.
      const none = await namesOf(set, { systemType: 'none' });
      assert.ok(!none.includes('workaround-logs'));
    }
    assert.ok(
      (await namesOf(fullToolSet, { systemType: 'cloud' })).includes(
        'workaround-helper-class',
      ),
    );
  });

  it('nestingDepth 0: no analytics use-case scripts prompt, still the seven per-script prompts', async () => {
    for (const set of [fullToolSet, compactSet, tinyToolSet]) {
      const names = await namesOf(set, { nestingDepth: 0 });
      assert.deepEqual(
        names.filter((name) => USE_CASE_SCRIPTS.includes(name)),
        [],
      );
      assert.deepEqual(
        names.filter((name) => PER_SCRIPT.includes(name)),
        PER_SCRIPT,
      );
    }
  });

  it('a tools prompt names model tools only', async () => {
    const text = async (served: Served) =>
      renderInstruction(
        promptNamed(
          promptsOf(await viewOf(fullToolSet, served)),
          'analytics-change-impact',
        ).instruction({
          client: 'claude',
          object: 'ZCL_A',
          object_type: 'class',
        }),
      );
    assert.ok((await text({})).includes('`ListTransports`'));
    const scriptOnly = await text({ scriptOnly: ['ListTransports'] });
    assert.ok(!scriptOnly.includes('ListTransports'), scriptOnly);
    // No library script either: the model takes each step itself.
    assert.ok(!scriptOnly.includes('mcp-abap://library/'), scriptOnly);
  });

  it('a scripts prompt launches one run: the run tool, its script, lib’s paragraphs', async () => {
    for (const [set, run] of [
      [fullToolSet, 'RunScript'],
      [compactSet, 'HandlerScriptRun'],
    ] as const) {
      const prompt = promptNamed(
        promptsOf(await viewOf(set)),
        'analytics-understand-development-script',
      );
      for (const client of ANALYTICS_CLIENTS) {
        const instruction = prompt.instruction({
          client,
          root: '{"type":"PROG","name":"ZREPORT"}',
        });
        assert.equal(instruction.steps.length, 1);
        const [step] = instruction.steps;
        assert.equal(step?.tool, run);
        assert.deepEqual(step?.arguments, [
          [
            'script_uri',
            {
              from: 'user',
              value: 'mcp-abap://library/analytics/understand-development.js',
            },
          ],
          [
            'args',
            {
              from: 'user',
              value: { root: { type: 'PROG', name: 'ZREPORT' } },
            },
          ],
        ]);
        // lib's launch paragraph, the excerpt after the run (decision
        // 7), then lib's read and explain paragraphs.
        assert.deepEqual(instruction.notes, [
          launchParagraph(client, false),
          'When the run returns a corpus index, take the lines that prove each claim with the excerpt script. The result’s next steps supply the index. — `mcp-abap://library/analytics/excerpt.js`',
          READ_PARAGRAPH,
          EXPLAIN_PARAGRAPH,
        ]);
      }
    }
  });

  it('the four client texts differ only in the launch paragraph, for every scripts prompt', async () => {
    for (const set of [fullToolSet, compactSet, tinyToolSet]) {
      const prompts = promptsOf(await viewOf(set)).filter((prompt) =>
        SCRIPTS_NAMES.includes(prompt.name),
      );
      assert.equal(prompts.length, SCRIPTS_NAMES.length);
      for (const prompt of prompts) {
        const remainders = ANALYTICS_CLIENTS.map((client) => {
          const text = renderInstruction(
            prompt.instruction({ ...requiredArgs(prompt), client }),
          );
          // The own-scripts prompt's client paragraph is lib's script-run one.
          const rest = without(
            text,
            prompt.name === OWN_SCRIPTS
              ? scriptRunParagraph(client)
              : launchParagraph(client, false),
          );
          for (const name of CLIENT_NAMES) {
            assert.ok(!rest.toLowerCase().includes(name), `${prompt.name}`);
          }
          return rest;
        });
        for (const remainder of remainders) {
          assert.equal(remainder, remainders[0], prompt.name);
        }
        for (const name of CLIENT_NAMES) {
          assert.ok(!prompt.description.toLowerCase().includes(name));
        }
      }
    }
  });

  it('per-script prompts: the seven, client first, then their @input', async () => {
    for (const set of [fullToolSet, compactSet]) {
      const view = await viewOf(set);
      const prompts = promptsOf(view);
      for (const script of SCRIPT_PROMPTS) {
        const prompt = promptNamed(prompts, `analytics-${script}`);
        const [client, ...members] = argumentsOf(prompt);
        assert.equal(client?.name, 'client');
        assert.equal(client?.required, true);
        assert.deepEqual(
          members,
          headerMembers(view, `mcp-abap://library/analytics/${script}.js`),
          script,
        );
      }
      // Library off, or the run tool denied: none of the scripts prompts.
      const run = set === fullToolSet ? 'RunScript' : 'HandlerScriptRun';
      for (const names of [
        await namesOf(set, {}, false),
        await namesOf(set, { denied: [run] }),
      ]) {
        assert.deepEqual(
          names.filter(
            (name) => SCRIPTS_NAMES.includes(name) && name !== OWN_SCRIPTS,
          ),
          [],
        );
        assert.ok(names.includes('analytics-understand-development'));
      }
    }
  });

  it('plain words for plain arguments: a tools prompt takes none of a script’s words', async () => {
    const view = await viewOf(fullToolSet);
    const scriptWords = new Set(
      (scriptLibraryProvider().scriptInterfaces?.(view) ?? [])
        .filter((each) => each.group === 'analytics')
        .flatMap(({ header }) =>
          (header.input.properties ?? []).flatMap(
            ({ schema }) => schema.description ?? [],
          ),
        ),
    );
    assert.ok(scriptWords.size > 0);
    const tools = promptsOf(view).filter((prompt) =>
      TOOLS_NAMES.includes(prompt.name),
    );
    assert.equal(tools.length, TOOLS_NAMES.length);
    for (const prompt of tools) {
      for (const { name, description } of argumentsOf(prompt)) {
        assert.ok(!SCRIPT_ANSWERED.includes(name), `${prompt.name} ${name}`);
        assert.ok(
          description !== undefined && !scriptWords.has(description),
          `${prompt.name} ${name}`,
        );
      }
      // `client` only where the prompt has a subagent route: first,
      // required, in words of its own — never the launch's.
      const [first] = argumentsOf(prompt);
      if (READING_TOOLS.includes(prompt.name)) {
        assert.equal(first?.name, 'client', prompt.name);
        assert.equal(first?.required, true, prompt.name);
        assert.equal(
          first?.description,
          'The MCP client that runs the prompt, which decides whether the reading is handed to subagents: claude, codex, antigravity, other.',
        );
      } else {
        assert.ok(!('client' in prompt.argsSchema), prompt.name);
      }
    }
  });

  it('a tools prompt refuses what it needs: a required client or missing scope', async () => {
    const prompts = promptsOf(await viewOf(fullToolSet));
    assert.throws(
      () =>
        promptNamed(prompts, 'analytics-understand-development').instruction(
          {},
        ),
      /analytics-understand-development: client is required\./,
    );
    assert.throws(
      () =>
        promptNamed(prompts, 'analytics-understand-development').instruction({
          client: 'gemini',
          object: 'PROG ZREPORT',
        }),
      /analytics-understand-development: client is one of claude, codex, antigravity, other\./,
    );
    assert.throws(
      () =>
        promptNamed(prompts, 'analytics-understand-development').instruction({
          client: 'claude',
        }),
      /analytics-understand-development: give object or package or transport\./,
    );
    const text = renderInstruction(
      promptNamed(prompts, 'analytics-understand-development').instruction({
        client: 'claude',
        package: 'ZPACKAGE',
      }),
    );
    assert.ok(
      text.startsWith(
        'The use case "Understand a development", for {"package":"ZPACKAGE"}.\n# Understand a development',
      ),
      text,
    );
    assert.ok(text.endsWith(EXPLAIN_PARAGRAPH));
  });

  it('a scripts prompt renders the script route alone: one numbered step, no page step, only the run and read tools', async () => {
    const known = new Set<string>();
    for (const set of [fullToolSet, compactSet]) {
      const view = await viewOf(set);
      for (const name of [
        ...view.modelTools.keys(),
        ...view.scriptTools.keys(),
      ]) {
        known.add(name);
      }
    }
    for (const [set, run] of [
      [fullToolSet, 'RunScript'],
      [compactSet, 'HandlerScriptRun'],
      [tinyToolSet, 'RunScript'],
    ] as const) {
      const prompts = promptsOf(await viewOf(set)).filter((prompt) =>
        SCRIPTS_NAMES.includes(prompt.name),
      );
      assert.equal(prompts.length, SCRIPTS_NAMES.length);
      for (const prompt of prompts) {
        // The model's own scripts have no library run: their own test below.
        if (prompt.name === OWN_SCRIPTS) continue;
        const text = renderInstruction(
          prompt.instruction({ ...requiredArgs(prompt), client: 'other' }),
        );
        const numbered = text
          .split('\n')
          .filter(
            (line) =>
              line.length > 2 &&
              line[0] !== undefined &&
              line[0] >= '0' &&
              line[0] <= '9' &&
              line.includes('. '),
          );
        assert.equal(
          numbered.length,
          1,
          `${prompt.name}: ${numbered.join(' | ')}`,
        );
        assert.ok(
          numbered[0]?.startsWith(`1. Script: call ${run} with`),
          prompt.name,
        );
        assert.ok(!text.includes('\n# '), `${prompt.name}: no page heading`);
        // A tool step on tiny is a call inside a script of the model's own;
        // the chain is never the model's.
        const scriptCalls = text
          .split('\n')
          .filter((line) => line.startsWith('In a script of your own'));
        if (set !== tinyToolSet) assert.deepEqual(scriptCalls, [], prompt.name);
        const rest = text
          .split('\n')
          .filter((line) => !line.startsWith('In a script of your own'))
          .join('\n');
        assert.ok(!rest.includes('of your own'), prompt.name);
        if (prompt.name !== 'analytics-corpus') {
          assert.ok(!text.includes('corpus.js'), `${prompt.name}: no chain`);
        }
        assert.deepEqual(
          [...known]
            .filter((tool) => {
              let at = rest.indexOf(tool);
              while (at >= 0) {
                const before = rest[at - 1] ?? ' ';
                const after = rest[at + tool.length] ?? ' ';
                const word = (c: string) =>
                  (c >= 'a' && c <= 'z') ||
                  (c >= 'A' && c <= 'Z') ||
                  (c >= '0' && c <= '9') ||
                  c === '_';
                if (!word(before) && !word(after)) return true;
                at = rest.indexOf(tool, at + 1);
              }
              return false;
            })
            .filter(
              (tool) => ![run, 'ListResources', 'ReadResource'].includes(tool),
            ),
          [],
          prompt.name,
        );
      }
    }
  });

  it('legacy: no code runs, so no scripts or per-script prompt; and no tools prompt without a tool to take', async () => {
    for (const set of [fullToolSet, compactSet, tinyToolSet]) {
      assert.deepEqual(
        await namesOf(set, { systemType: 'legacy' }),
        [],
        'legacy',
      );
    }
    // The library shows no script where no code runs.
    const legacy = await viewOf(fullToolSet, { systemType: 'legacy' });
    assert.deepEqual(
      scriptLibraryProvider()
        .list(legacy)
        .filter((entry) => entry.kind === 'script'),
      [],
    );
    // The prompts' own requirement, not the library's alone: a library
    // that serves its scripts whatever the system still offers none.
    const library = scriptLibraryProvider();
    const running = (view: ProviderView): ProviderView => ({
      ...view,
      codeRuns: true,
    });
    const regardless: ResourceProvider = {
      ...library,
      list: (view) => library.list(running(view)),
      read: (uri, view) => library.read(uri, running(view)),
      scriptInterfaces: (view) =>
        library.scriptInterfaces?.(running(view)) ?? [],
    };
    for (const set of [fullToolSet, compactSet, tinyToolSet]) {
      const names = promptsOf(
        await viewOf(set, { systemType: 'legacy' }),
        regardless,
      ).map(({ name }) => name);
      assert.deepEqual(
        names.filter((name) => SCRIPTS_NAMES.includes(name)),
        [],
      );
    }
  });

  it('an @input member without a description generates no prompt, never an empty argument description', async () => {
    const library = scriptLibraryProvider();
    const corpus = 'mcp-abap://library/analytics/corpus.js';
    const undescribed: ResourceProvider = {
      ...library,
      scriptInterfaces: (view) =>
        (library.scriptInterfaces?.(view) ?? []).map((each) =>
          each.uri !== corpus
            ? each
            : {
                ...each,
                header: {
                  ...each.header,
                  input: {
                    ...each.header.input,
                    properties: (each.header.input.properties ?? []).map(
                      ({ name, schema }, at) => ({
                        name,
                        schema:
                          at === 0
                            ? { ...schema, description: undefined }
                            : schema,
                      }),
                    ),
                  },
                },
              },
        ),
    };
    const prompts = promptsOf(await viewOf(fullToolSet), undescribed);
    assert.ok(!prompts.some(({ name }) => name === 'analytics-corpus'));
    for (const prompt of prompts) {
      for (const { name, description } of argumentsOf(prompt)) {
        assert.ok(
          description !== undefined && description !== '',
          `${prompt.name} ${name}`,
        );
      }
    }
  });

  it('tiny words a tool step as a call inside a script, where a script may call that tool', async () => {
    const view = await viewOf(tinyToolSet);
    // tiny's scripts reach the core set by default: the where-used and the
    // source search among them.
    assert.ok(view.scriptTools.has('GetWhereUsed'));
    assert.ok(view.scriptTools.has('SearchSource'));
    assert.ok(!view.modelTools.has('GetWhereUsed'));
    const lines = async (served: Served, set = tinyToolSet) =>
      renderInstruction(
        promptNamed(
          promptsOf(await viewOf(set, served)),
          'analytics-change-impact-script',
        ).instruction({
          client: 'other',
          targets: '[{"type":"CLAS","name":"ZCL_A"}]',
        }),
      )
        .split('\n')
        .filter((line) => line.startsWith('In a script of your own'));
    const tiny = await lines({});
    assert.ok(
      tiny.some((line) => line.includes('`GetWhereUsed`')),
      tiny.join('\n'),
    );
    assert.ok(
      tiny.some((line) => line.includes('`SearchSource`')),
      tiny.join('\n'),
    );
    const denied = await lines({ denied: ['SearchSource'] });
    assert.ok(
      !denied.some((line) => line.includes('SearchSource')),
      denied.join('\n'),
    );
    assert.ok(denied.some((line) => line.includes('`GetWhereUsed`')));
    assert.deepEqual(await lines({}, fullToolSet), []);
    // change-impact: its transports follow-up is a script's call here too,
    // worded once (the twin on the page is not repeated).
    const impact = renderInstruction(
      promptNamed(
        promptsOf(await viewOf(tinyToolSet)),
        'analytics-change-impact-script',
      ).instruction({
        client: 'other',
        root: '{"type":"CLAS","name":"ZCL_A"}',
        depth: '2',
      }),
    )
      .split('\n')
      .filter((line) => line.includes('ListTransports'));
    assert.equal(impact.length, 1, impact.join('\n'));
    assert.ok(
      impact[0]?.startsWith('In a script of your own, with mcp.call: '),
      impact.join('\n'),
    );
    // No step worded as a script of its own: no script inside a script.
    for (const line of tiny) {
      assert.ok(!line.includes('one script'), line);
    }
  });

  it('a page is takeable where a step it shows names a served tool, tool hint or workaround; words alone are not', async () => {
    const view = await viewOf(fullToolSet);
    const links = {
      view,
      guidePrefix: 'mcp-abap://guide/',
      hint: () => true,
      workaround: () => false,
      scriptsGuide: () => false,
      library: undefined,
      caller: 'model' as const,
    };
    const page = (steps: Parameters<typeof stepsTakeable>[1]['steps']) => ({
      name: 'probe',
      title: 'Probe',
      summary: 'A probe.',
      requires: [],
      steps,
    });
    assert.equal(stepsTakeable(links, page([{ text: 'Words.' }])), false);
    assert.equal(
      stepsTakeable(
        links,
        page([{ text: 'A hint.', see: [{ hint: 'package' }] }]),
      ),
      true,
    );
    assert.equal(
      stepsTakeable(
        links,
        page([
          { text: 'A tool.', needs: [{ tool: { core: 'GetWhereUsed' } }] },
        ]),
      ),
      true,
    );
    assert.equal(
      stepsTakeable(
        { ...links, hint: () => false },
        page([{ text: 'An unserved hint.', see: [{ hint: 'package' }] }]),
      ),
      false,
    );
  });

  it('a tools prompt never mentions a script, on any set and kind (owner, 2026-12-15)', async () => {
    /** The words of `text`: its runs of letters, lower-cased. */
    const wordsOf = (text: string): string[] => {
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
    };
    const tools = new Set(TOOLS_NAMES);
    let read = 0;
    for (const set of Object.values(TOOL_SETS)) {
      for (const systemType of ['onprem', 'cloud'] as const) {
        for (const prompt of promptsOf(await viewOf(set, { systemType }))) {
          if (!tools.has(prompt.name)) continue;
          // Every client's text: the subagent route never names a script.
          const clients =
            'client' in prompt.argsSchema ? [...ANALYTICS_CLIENTS] : ['X'];
          for (const client of clients) {
            const args: Record<string, string> = {};
            for (const { name } of argumentsOf(prompt)) args[name] = 'X';
            if ('client' in prompt.argsSchema) args.client = client;
            const text = [
              prompt.description,
              renderInstruction(prompt.instruction(args)),
              ...argumentsOf(prompt).map(
                ({ description }) => description ?? '',
              ),
            ].join('\n');
            read += 1;
            const words = wordsOf(text);
            for (const word of [
              'script',
              'scripts',
              'runscript',
              'handlerscriptrun',
            ]) {
              assert.ok(
                !words.includes(word),
                `${prompt.name}: ${word}\n${text}`,
              );
            }
          }
        }
      }
    }
    assert.ok(read > 50, `${read} tools prompts read`);
  });

  it('debug and change-activate tools prompts reach their answer call by call: write and activate, listen, attach and the stack', async () => {
    const textOf = async (set: Parameters<typeof viewOf>[0], name: string) =>
      renderInstruction(
        promptNamed(promptsOf(await viewOf(set)), name).instruction({
          object: 'ZCL_A',
        }),
      );
    const core = {
      debug: await textOf(fullToolSet, 'support-debug'),
      change: await textOf(fullToolSet, 'development-change-activate'),
    };
    for (const tool of [
      '`DebugStartListener`',
      '`DebugWait`',
      '`DebugGetStack`',
      '`DebugGetVariables`',
      '`DebugStep`',
      '`DebugStop`',
    ]) {
      assert.ok(core.debug.includes(tool), `${tool}\n${core.debug}`);
    }
    assert.ok(core.change.includes('`ActivateObjects`'), core.change);
    assert.ok(core.change.includes('Call by call:'), core.change);
    for (const tool of ['`CreateClass`', '`UpdateClass`', '`CheckClass`']) {
      assert.ok(core.change.includes(tool), `${tool}\n${core.change}`);
    }
    const compact = {
      debug: await textOf(compactSet, 'support-debug'),
      change: await textOf(compactSet, 'development-change-activate'),
    };
    for (const tool of [
      '`HandlerDebugSession` `listen`',
      '`HandlerDebugSession` `attach`',
      '`HandlerDebugMaintain` `getStack`',
      '`HandlerDebugStep`',
      '`HandlerDebugSession` `end`',
    ]) {
      assert.ok(compact.debug.includes(tool), `${tool}\n${compact.debug}`);
    }
    for (const tool of [
      '`HandlerCreate` `CLASS`',
      '`HandlerLock` `CLASS`',
      '`HandlerUpdate` `CLASS`',
      '`HandlerCheckRun` `CLASS`',
      '`HandlerActivate`',
    ]) {
      assert.ok(compact.change.includes(tool), `${tool}\n${compact.change}`);
    }
  });
  it('the analytics tools prompts: codex and antigravity get lib’s subagent route, claude and other none; the texts differ in it alone', async () => {
    for (const set of [fullToolSet, compactSet]) {
      for (const stateHandle of [false, true]) {
        const prompts = promptsOf(await viewOf(set), true, stateHandle).filter(
          (prompt) => READING_TOOLS.includes(prompt.name),
        );
        assert.equal(prompts.length, READING_TOOLS.length);
        for (const prompt of prompts) {
          const args: Record<string, string> = {};
          for (const { name } of argumentsOf(prompt)) args[name] = 'X';
          const remainders = ANALYTICS_CLIENTS.map((client) => {
            const instruction = prompt.instruction({ ...args, client });
            const route = subagentRouteParagraph(client, stateHandle);
            if (client === 'codex' || client === 'antigravity') {
              assert.ok(route !== undefined);
              // A note of its own, before the explain paragraph.
              assert.deepEqual(instruction.notes, [route, EXPLAIN_PARAGRAPH]);
            } else {
              assert.equal(route, undefined);
              assert.deepEqual(instruction.notes, [EXPLAIN_PARAGRAPH]);
            }
            const text = renderInstruction(instruction);
            // The route is a note of its own, followed by the explain
            // paragraph's: taken out with its line end.
            const rest =
              route === undefined ? text : without(text, `${route}\n`);
            for (const name of CLIENT_NAMES) {
              assert.ok(!rest.toLowerCase().includes(name), prompt.name);
            }
            return rest;
          });
          for (const remainder of remainders) {
            assert.equal(remainder, remainders[0], prompt.name);
          }
        }
      }
    }
  });

  it('the subagent route as rendered: the corpus first, groups to the client’s subagents in the same session, evidence lines back, the report composed', () => {
    const codex = subagentRouteParagraph('codex', false);
    const agy = subagentRouteParagraph('antigravity', true);
    assert.equal(
      codex,
      `Subagents: first determine the corpus yourself — which objects the work reads. Then hand the reading of those objects, a group of objects to each, to subagents (Codex needs subagents enabled: \`[agents] enabled = true\` in config.toml). ${READING_SUBAGENT_SESSION.connection} Each subagent returns its findings with the exact evidence for each — the object, the line and a short excerpt of that line —, never a retelling of the code. Compose the report from what they returned, and read more yourself only where a gap is left.`,
    );
    assert.equal(
      agy,
      `Subagents: first determine the corpus yourself — which objects the work reads. Then hand the reading of those objects, a group of objects to each, to subagents (\`invoke_subagent\`). ${READING_SUBAGENT_SESSION.longSession} Each subagent returns its findings with the exact evidence for each — the object, the line and a short excerpt of that line —, never a retelling of the code. Compose the report from what they returned, and read more yourself only where a gap is left.`,
    );
    assert.ok(READING_SUBAGENT_SESSION.longSession.includes('state_handle'));
    assert.equal(subagentRouteParagraph('claude', true), undefined);
    assert.equal(subagentRouteParagraph('other', false), undefined);
  });

  it('no scripts prompt carries the subagent route, for any client', async () => {
    for (const set of [fullToolSet, compactSet, tinyToolSet]) {
      for (const stateHandle of [false, true]) {
        const prompts = promptsOf(await viewOf(set), true, stateHandle).filter(
          (prompt) => SCRIPTS_NAMES.includes(prompt.name),
        );
        assert.equal(prompts.length, SCRIPTS_NAMES.length);
        for (const prompt of prompts) {
          for (const client of ANALYTICS_CLIENTS) {
            const text = renderInstruction(
              prompt.instruction({ ...requiredArgs(prompt), client }),
            );
            for (const each of ['codex', 'antigravity'] as const) {
              const route = subagentRouteParagraph(each, stateHandle);
              assert.ok(route !== undefined);
              assert.ok(!text.includes(route), `${prompt.name} ${client}`);
            }
            assert.ok(!text.includes('Subagents: first determine the corpus'));
          }
        }
      }
    }
    // Nor any tools prompt but the analytics ones.
    for (const prompt of promptsOf(await viewOf(fullToolSet))) {
      if (!TOOLS_NAMES.includes(prompt.name)) continue;
      if (READING_TOOLS.includes(prompt.name)) continue;
      const args: Record<string, string> = {};
      for (const { name } of argumentsOf(prompt)) args[name] = 'X';
      assert.ok(
        !renderInstruction(prompt.instruction(args)).includes('Subagents:'),
        prompt.name,
      );
    }
  });
});

describe('the scripts prompt of the model’s own scripts (support/script-generation, owner 2026-12-16)', () => {
  it('shows the page’s steps with the run, store and resource tools, client first, and lib’s script-run paragraph for that client', async () => {
    for (const [set, run, get] of [
      [fullToolSet, 'RunScript', 'GetScriptRun'],
      [compactSet, 'HandlerScriptRun', 'HandlerScriptGet'],
      [tinyToolSet, 'RunScript', 'GetScriptRun'],
    ] as const) {
      const prompt = promptNamed(promptsOf(await viewOf(set)), OWN_SCRIPTS);
      const [client, task] = argumentsOf(prompt);
      assert.equal(client?.name, 'client');
      assert.equal(client?.required, true);
      assert.equal(task?.name, 'task');
      for (const each of ANALYTICS_CLIENTS) {
        const instruction = prompt.instruction({ client: each, task: 'X' });
        assert.deepEqual(instruction.notes, [
          scriptRunParagraph(each),
          READ_PARAGRAPH,
          EXPLAIN_PARAGRAPH,
        ]);
        const text = renderInstruction(instruction);
        for (const words of [
          'Look for a library script that does the work first',
          'mcp.parallelCalls',
          'Try the script on a small input first',
          'decides which scripts to keep',
          'run it again',
        ]) {
          assert.ok(text.includes(words), `${words}\n${text}`);
        }
        assert.ok(text.includes(`\`${run}\``), text);
        assert.ok(text.includes(`\`${get}\``), text);
        assert.ok(text.includes('`WriteResource`'), text);
        assert.ok(text.includes('`WriteScript`'), text);
      }
      // The run paragraph: one long run as a task for claude, stages for the others.
      assert.ok(scriptRunParagraph('claude').includes('MCP task'));
      for (const each of ['codex', 'antigravity', 'other'] as const) {
        assert.ok(scriptRunParagraph(each).includes('stages'), each);
      }
    }
  });

  it('is gone where no script runs: the run tool denied', async () => {
    for (const [set, run] of [
      [fullToolSet, 'RunScript'],
      [compactSet, 'HandlerScriptRun'],
    ] as const) {
      assert.ok(!(await namesOf(set, { denied: [run] })).includes(OWN_SCRIPTS));
      assert.ok((await namesOf(set)).includes(OWN_SCRIPTS));
    }
  });
});
