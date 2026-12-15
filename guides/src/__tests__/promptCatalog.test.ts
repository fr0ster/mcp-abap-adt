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
} from '@mcp-abap-adt/lib/embeddable';
import { fullToolSet, tinyToolSet } from '@mcp-abap-adt/lib/tool-set';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import {
  ANALYTICS_CLIENTS,
  EXPLAIN_PARAGRAPH,
  launchParagraph,
  READ_PARAGRAPH,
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
];

const USE_CASE_SCRIPTS = [
  'analytics-explain-report-script',
  'analytics-change-impact-script',
  'analytics-find-usages-script',
  'analytics-document-development-script',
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
  'workaround-logs-script',
  'workaround-texts-script',
  'workaround-field-catalog-script',
  'workaround-transport-keys-script',
  'workaround-version-history-script',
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
];

/** The members a script answers: never an argument of a tools prompt. */
const SCRIPT_ANSWERED = ['index', 'development', 'name', 'take', 'format'];

/** The client names a text may carry only in its launch paragraph. */
const CLIENT_NAMES = ['claude', 'codex', 'antigravity'];

/** The prompts the guides offer in `view`, beside the script library unless `library` is false. */
function promptsOf(
  view: ProviderView,
  library = true,
): readonly ProvidedPrompt[] {
  const guides = guidesProvider(
    library ? { library: scriptLibraryProvider() } : {},
  );
  return guides.prompts?.(promptKitOf(view, false)) ?? [];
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
        row.subgroup === 'scripts',
        `${promptName(row)}: a scripts row names its script`,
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

  it('full core onprem with the library lists the 18 tools and 16 scripts prompts; full compact the same; tiny the scripts ones alone', async () => {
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
        ).instruction({ object: 'ZCL_A', object_type: 'class' }),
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
        'analytics-explain-report-script',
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
              value: 'mcp-abap://library/analytics/explain-report.js',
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
        assert.deepEqual(instruction.notes, [
          launchParagraph(client, false),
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
          const rest = without(text, launchParagraph(client, false));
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
          names.filter((name) => SCRIPTS_NAMES.includes(name)),
          [],
        );
        assert.ok(names.includes('analytics-explain-report'));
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
      assert.ok(!('client' in prompt.argsSchema), prompt.name);
    }
  });

  it('a tools prompt refuses what it needs: a required argument, one of package or transport', async () => {
    const prompts = promptsOf(await viewOf(fullToolSet));
    assert.throws(
      () => promptNamed(prompts, 'analytics-explain-report').instruction({}),
      /analytics-explain-report: program is required\./,
    );
    assert.throws(
      () =>
        promptNamed(prompts, 'analytics-document-development').instruction({}),
      /analytics-document-development: give package or transport\./,
    );
    const text = renderInstruction(
      promptNamed(prompts, 'analytics-document-development').instruction({
        package: 'ZPACKAGE',
      }),
    );
    assert.ok(
      text.startsWith(
        'The use case "Document a development", for {"package":"ZPACKAGE"}.\n# Document a development',
      ),
      text,
    );
    assert.ok(text.endsWith(EXPLAIN_PARAGRAPH));
  });
});
