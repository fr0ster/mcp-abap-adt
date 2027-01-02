/**
 * The prompt of each use case, made at build: its goal, the values given and
 * the profile whose tools reach it, in XML sections; listed only where its
 * profile is in use or the model can switch to it, and only where a tool its
 * goal needs is served.
 *
 * Each view is the one a real server instance builds (`views.ts`); the
 * prompts are the guides provider's, handed lib's kit of that view.
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  NO_PROFILES,
  type ProvidedPrompt,
  promptKitOf,
  type ServedProfiles,
} from '@mcp-abap-adt/lib/embeddable';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { InMemoryScriptRuns } from '../../../script-runs/src/InMemoryScriptRuns';
import { MemoryResourceStore } from '../../../server-runtime/src/resourceStore';
import {
  compactTinyToolSet,
  registryOf,
  tinyToolSet,
} from '../../../src/__tests__/helpers/tinySets';
import { ProviderServer } from '../../../src/__tests__/unit/resources/providerStand';
import { fakeRunner } from '../../../src/__tests__/unit/scriptRuns/runHarness';
import { toolProfileOf } from '../../../src/lib/access/toolProfile';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { renderInstruction } from '../../../src/lib/prompts/instruction';
import { ScriptRunOwner } from '../../../src/lib/scriptRuns/owner';
import { GUIDE_PIECES } from '../guidePieces';
import { guidesProvider, shippedProfiles } from '../index';
import { USE_CASE_PROFILES } from '../profileNames';
import { toolServed } from '../select';
import { SHIPPED_USE_CASES } from '../useCases';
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

const CORE = TOOL_SETS.core ?? assert.fail('core');
const CORE_RO = TOOL_SETS['core-ro'] ?? assert.fail('core-ro');
const FAMILIES = [
  ['core', CORE],
  ['compact', compactSet],
] as const;

/** The use cases the profiles are made of; those of the user's own work are in `ownWork.test.ts`. */
const USE_CASES = SHIPPED_USE_CASES.filter(({ group }) => group !== 'tiny');

/** Each one's prompt name, in their order. */
const NAMES = USE_CASES.map(({ group, name }) => `${group}-${name}`);

/** Those whose task reads many objects or much code. */
const READS_MUCH = [
  'read-code-explain-development',
  'changes-examine-change',
  'read-code-write-specification',
  'read-code-find-business-rule',
  'read-code-find-enhancements',
  'model-trace-field',
  'model-find-reusable-api',
  'model-package-overview',
  'read-code-find-authorization-checks',
  'quality-check-quality',
  'development-write-code',
  'development-build-alv-report',
  'development-implement-badi',
  'development-modify-standard',
  'development-build-pdf-form',
  'development-change-sapscript-form',
  'development-user-exit',
  'development-fix-findings',
  'development-prepare-transport',
  'development-delete-objects',
  'support-analyze-failing-request',
  'support-find-message-origin',
  'support-find-missing-authorization',
];

/** Those of the user's own work, listed under every profile. */
const OWN_WORK = SHIPPED_USE_CASES.filter(({ group }) => group === 'tiny').map(
  ({ name }) => `tiny-${name}`,
);

/** A start with the profile `inUse` whose model may switch; `serves`: what a switch leaves it. */
const switching = (
  inUse: string,
  serves: ServedProfiles['serves'] = () => true,
): ServedProfiles => ({ inUse, switchable: [...USE_CASE_PROFILES], serves });

async function promptsOf(
  set: Parameters<typeof viewOf>[0],
  profiles?: ServedProfiles,
  served: Served = {},
): Promise<ProvidedPrompt[]> {
  const guides = guidesProvider({ library: scriptLibraryProvider() });
  const kit = promptKitOf(await viewOf(set, served), false, profiles);
  return (guides.prompts?.(kit) ?? []).filter(({ name }) =>
    NAMES.includes(name),
  );
}

const namesOf = async (
  ...args: Parameters<typeof promptsOf>
): Promise<string[]> => (await promptsOf(...args)).map(({ name }) => name);

async function promptNamed(
  name: string,
  ...args: Parameters<typeof promptsOf>
): Promise<ProvidedPrompt> {
  const prompt = (await promptsOf(...args)).find((each) => each.name === name);
  assert.ok(prompt, `${name} is listed`);
  return prompt;
}

/** The lines between `<tag>` and `</tag>` of `text`; `undefined`: no such section. */
function sectionOf(text: string, tag: string): string | undefined {
  const from = text.indexOf(`<${tag}>\n`);
  if (from < 0) return undefined;
  const start = from + tag.length + 3;
  return text.slice(start, text.indexOf(`\n</${tag}>`, start));
}

/** A value for every argument `prompt` takes. */
const everyValue = (prompt: ProvidedPrompt): Record<string, string> =>
  Object.fromEntries(
    Object.keys(prompt.argsSchema).map((name) => [name, `VALUE_${name}`]),
  );

describe('a use case’s prompt', () => {
  it('every use case has one, in both families, with its arguments and their words', async () => {
    for (const [family, set] of FAMILIES) {
      const prompts = await promptsOf(set);
      assert.deepEqual(
        prompts.map(({ name }) => name),
        NAMES,
        family,
      );
      for (const useCase of USE_CASES) {
        const label = `${family} ${useCase.group}-${useCase.name}`;
        const prompt = prompts.find(
          ({ name }) => name === `${useCase.group}-${useCase.name}`,
        );
        assert.ok(prompt, label);
        assert.equal(prompt.description, `${useCase.title}.`, label);
        assert.deepEqual(
          Object.entries(prompt.argsSchema).map(([name, schema]) => ({
            name,
            description: schema.description,
            required: !schema.safeParse(undefined).success,
          })),
          useCase.arguments.map(({ name, description, required }) => ({
            name,
            description,
            required,
          })),
          label,
        );
      }
    }
  });

  it('its goal, then what the user said of it; the other values as given; its profile; the guide on reading much where it is named', async () => {
    for (const [family, set] of FAMILIES) {
      for (const prompt of await promptsOf(set, switching('read-code'))) {
        const useCase = USE_CASES.find(
          ({ group, name }) => `${group}-${name}` === prompt.name,
        );
        assert.ok(useCase);
        const label = `${family} ${prompt.name}`;
        const text = renderInstruction(prompt.instruction(everyValue(prompt)));
        const goal = sectionOf(text, 'goal') ?? '';
        assert.ok(goal.startsWith(useCase.task), `${label}\n${text}`);
        const own = useCase.also?.[family];
        assert.equal(own === undefined || goal.includes(own), true, label);
        const other =
          useCase.also?.[family === 'core' ? 'compact' : 'core'] ?? undefined;
        assert.equal(other !== undefined && goal.includes(other), false, label);
        const given = sectionOf(text, 'arguments') ?? '';
        for (const name of Object.keys(prompt.argsSchema)) {
          if (name === 'purpose' || name === 'request') {
            assert.ok(goal.endsWith(`\n\nVALUE_${name}`), label);
            assert.ok(!given.includes(name), label);
          } else {
            assert.ok(
              given
                .split('\n')
                .includes(`<argument name="${name}">VALUE_${name}</argument>`),
              `${label} ${name}\n${text}`,
            );
          }
        }
        assert.equal(sectionOf(text, 'profile'), useCase.group, label);
        assert.equal(
          sectionOf(text, 'guides'),
          READS_MUCH.includes(prompt.name)
            ? '<guide>mcp-abap://guide/reading-much</guide>'
            : undefined,
          label,
        );
        // The goal says what, never which way.
        assert.ok(!goal.includes('mcp-abap://'), label);
      }
    }
  });

  it('names no guide this server does not serve', async () => {
    const prompt = await promptNamed(
      'read-code-explain-development',
      CORE,
      undefined,
      {
        denied: ['GetObjectOutline', 'GetWhereUsed', 'GetClass'],
      },
    );
    const text = renderInstruction(prompt.instruction(everyValue(prompt)));
    assert.equal(sectionOf(text, 'guides'), undefined, text);
  });

  it('a value is passed as it was given; an argument not given is in no section', async () => {
    const prompt = await promptNamed('read-code-explain-development', CORE);
    const purpose = '  a < b & "c"\n  second line  ';
    const text = renderInstruction(
      prompt.instruction({ object: ' zfoo ', purpose }),
    );
    assert.ok(sectionOf(text, 'goal')?.endsWith(`\n\n${purpose}`), text);
    assert.equal(
      sectionOf(text, 'arguments'),
      '<argument name="object"> zfoo </argument>',
    );
  });

  it('UseProfile comes first where another profile is in use, not where its own is or none is named', async () => {
    const textWith = async (profiles?: ServedProfiles) =>
      renderInstruction(
        (await promptNamed('support-analyze-dump', CORE, profiles)).instruction(
          { dump: 'D', purpose: 'P' },
        ),
      );
    assert.ok(
      (await textWith(switching('read-code'))).startsWith(
        'First call UseProfile with the profile in <profile>',
      ),
    );
    const own = await textWith(switching('support'));
    assert.ok(!own.includes('First call UseProfile'), own);
    assert.equal(sectionOf(own, 'profile'), 'support');
    const none = await textWith();
    assert.ok(!none.includes('UseProfile'), none);
    assert.equal(sectionOf(none, 'profile'), undefined);
  });

  it('a step of another profile’s work is named with that profile and its tools, where a switch takes it and serves them', async () => {
    const othersOf = async (
      set: Parameters<typeof viewOf>[0],
      profiles?: ServedProfiles,
    ) =>
      sectionOf(
        renderInstruction(
          (
            await promptNamed('support-analyze-dump', set, profiles)
          ).instruction({ dump: 'D' }),
        ),
        'other_profiles',
      );
    const named = (others: string | undefined): readonly string[] =>
      (others ?? '')
        .split('\n')
        .flatMap((line) => line.split('"')[1] ?? [])
        .sort();
    const core = await othersOf(CORE, switching('support'));
    assert.deepEqual(named(core), ['changes', 'debug', 'model', 'read-code']);
    assert.ok(core?.includes('DebugStartListener'), core);
    // The use case's own tools and those that only help are not in it.
    assert.ok(!core?.includes('RuntimeGetDumpById'), core);
    assert.ok(!core?.includes('DescribeByList'), core);
    const compact = await othersOf(compactSet, switching('support'));
    assert.ok(compact?.includes('HandlerDebug listen'), compact);
    assert.ok(compact?.includes('HandlerRead TRANSPORT'), compact);
    // The versions of the failing code are the profile's own.
    assert.ok(!compact?.includes('versions'), compact);
    // Only what the switch leaves; none without the switch, none under full.
    assert.equal(
      await othersOf(
        CORE,
        switching('support', (_profile, tool) => tool === 'DebugWait'),
      ),
      '<profile name="debug">DebugWait</profile>',
    );
    assert.equal(
      await othersOf(CORE, { ...NO_PROFILES, inUse: 'support' }),
      undefined,
    );
    assert.equal(await othersOf(CORE), undefined);
  });

  it('without UseProfile only the prompts of the profile in use; none of a profile of the user’s own', async () => {
    const group = (name: string) =>
      NAMES.filter((each) => each.startsWith(`${name}-`));
    for (const [, set] of FAMILIES) {
      for (const profile of USE_CASE_PROFILES) {
        assert.deepEqual(
          await namesOf(set, { ...NO_PROFILES, inUse: profile }),
          group(profile),
        );
      }
      assert.deepEqual(
        await namesOf(set, { ...NO_PROFILES, inUse: 'own' }),
        [],
      );
      assert.deepEqual(
        await namesOf(set, { ...switching('own'), switchable: ['support'] }),
        group('support'),
      );
    }
  });

  it('refuses by name a required argument not given or blank, and none of the ones of which it needs one', async () => {
    let required = 0;
    let oneOf = 0;
    for (const prompt of await promptsOf(CORE)) {
      const useCase = GUIDE_PIECES.core.useCases.find(
        ({ name }) => name === prompt.name,
      );
      assert.ok(useCase);
      const every = everyValue(prompt);
      for (const argument of useCase.arguments) {
        if (!argument.required) continue;
        required += 1;
        const { [argument.name]: _, ...rest } = every;
        for (const args of [rest, { ...rest, [argument.name]: ' \n' }]) {
          assert.throws(
            () => prompt.instruction(args),
            (error: Error) =>
              error.message.includes(
                `${prompt.name}: ${argument.name} is required.`,
              ),
          );
        }
      }
      if (useCase.oneOf === undefined) continue;
      oneOf += 1;
      const choice = useCase.oneOf;
      const without = Object.fromEntries(
        Object.entries(every).filter(([name]) => !choice.includes(name)),
      );
      assert.throws(
        () => prompt.instruction(without),
        (error: Error) =>
          error.message.includes(
            `${prompt.name}: give ${choice.join(' or ')}.`,
          ),
      );
      for (const name of choice) {
        prompt.instruction({ ...without, [name]: 'X' });
      }
    }
    assert.ok(required > 20, `${required} required arguments`);
    assert.ok(oneOf > 0, `${oneOf} choices`);
  });

  it('is offered only where a tool its goal needs is served', async () => {
    const changes = [
      'development-write-code',
      'development-build-alv-report',
      'development-implement-badi',
      'development-modify-standard',
      'development-build-pdf-form',
      'development-change-sapscript-form',
      'development-user-exit',
      'development-build-data-model',
      'development-build-service',
      'development-fix-findings',
      'development-prepare-transport',
      'development-restore-version',
      'development-delete-objects',
      'development-use-abapgit',
    ];
    for (const set of [CORE_RO, compactReadOnlySet]) {
      assert.deepEqual(
        await namesOf(set),
        NAMES.filter((name) => !changes.includes(name)),
      );
    }
    for (const [, set] of FAMILIES) {
      const names = await namesOf(set, undefined, { dataTools: false });
      assert.deepEqual(
        names,
        NAMES.filter((name) => name !== 'model-check-data'),
      );
    }
    // A legacy system serves none of their tools but abapGit's.
    for (const [, set] of FAMILIES) {
      assert.deepEqual(
        await namesOf(set, undefined, { systemType: 'legacy' }),
        ['development-use-abapgit'],
      );
    }
    for (const set of [CORE_RO, compactReadOnlySet]) {
      assert.deepEqual(
        await namesOf(set, undefined, { systemType: 'legacy' }),
        [],
      );
    }
  });

  it('where none of its changes can be made, writing tests is offered as running them', async () => {
    const name = 'development-test-code';
    const useCase = USE_CASES.find((each) => each.name === 'test-code');
    assert.ok(useCase?.unchanged);
    const { title, task } = useCase.unchanged;
    for (const [ro, rw, changes] of [
      [
        CORE_RO,
        CORE,
        ['UpdateLocalTestClass', 'UpdateInclude', 'UpdateFunctionInclude'],
      ],
      // Compact: HandlerWrite's update, every part of it; nothing left
      // to deny after it.
      [compactReadOnlySet, compactSet, ['HandlerWrite.update']],
    ] as const) {
      const said = async (...args: Parameters<typeof promptsOf>) => {
        const prompt = await promptNamed(name, ...args);
        const text = renderInstruction(
          prompt.instruction({ object: 'ZCL_DEMO' }),
        );
        return [prompt.description, sectionOf(text, 'goal')];
      };
      const left = [`${title}.`, task];
      assert.deepEqual(await said(ro), left);
      assert.deepEqual(await said(rw, undefined, { denied: changes }), left);
      // What the switch to its profile leaves decides, not the view in use.
      assert.deepEqual(
        await said(
          rw,
          switching(
            'read-code',
            (_profile, tool, value) =>
              !changes.some(
                (change) =>
                  change === tool ||
                  (value !== undefined &&
                    `${tool}.${value}.`.startsWith(`${change}.`)),
              ),
          ),
          { scriptOnly: [], denied: changes },
        ),
        left,
      );
      const whole = await said(rw, undefined, { denied: changes.slice(1) });
      assert.equal(whole[0], `${useCase.title}.`);
      assert.ok(whole[1]?.startsWith(useCase.task));
    }
  });

  it('under ro every call of every other listed use case is served, so its task promises no more than that', async () => {
    // The calls of those listed that `ro` serves neither caller.
    for (const [set, family] of [
      [CORE_RO, 'core'],
      [compactReadOnlySet, 'compact'],
    ] as const) {
      const view = await viewOf(set);
      const missing = new Set(
        (await promptsOf(set)).flatMap(({ name }) =>
          (
            GUIDE_PIECES[family].useCases.find((each) => each.name === name)
              ?.calls ?? []
          )
            .filter((call) => !toolServed(view, call, 'script'))
            .filter((call) => !toolServed(view, call, 'model'))
            .map(({ tool }) => `${name}: ${tool}`),
        ),
      );
      assert.deepEqual(
        [...missing].filter(
          (each) => !each.startsWith('development-test-code'),
        ),
        [],
      );
    }
  });

  it('the tools a goal is out of reach without: one alone lists its use case, the others of it do not', async () => {
    /** Per use case, a call it needs and one that reaches nothing without it. */
    const cases = [
      ['model-check-data', 'GetSqlQuery', 'GetDdicFields'],
      ['model-check-data', 'HandlerGetData', 'HandlerRead.TABLE'],
      ['read-code-find-business-rule', 'SearchSource', 'GetInclude'],
      [
        'read-code-find-business-rule',
        'HandlerSearch.search_source',
        'HandlerRead.INCLUDE',
      ],
      ['read-code-find-enhancements', 'GetEnhancements', 'GetClass'],
      [
        'read-code-find-enhancements',
        'HandlerRead.ENHANCEMENT_SPOT',
        'HandlerRead.CLASS',
      ],
      ['model-find-reusable-api', 'SearchObject', 'GetClass'],
      [
        'model-find-reusable-api',
        'HandlerSearch.search_object',
        'HandlerRead.INTERFACE',
      ],
      ['model-package-overview', 'GetPackageTree', 'GetProgram'],
      [
        'model-package-overview',
        'HandlerSearch.package_tree',
        'HandlerSearch.where_used',
      ],
      // A batch alone reaches no goal.
      ['read-code-explain-development', 'GetClass', 'CreateReadEnvelope'],
      [
        'read-code-explain-development',
        'HandlerRead.CLASS',
        'HandlerBatch.begin',
      ],
      ['development-build-data-model', 'UpdateTable', 'ExecuteReadEnvelope'],
      ['development-test-code', 'RunAbapUnit', 'GetClass'],
      ['development-test-code', 'HandlerRun.unit_run', 'HandlerRead.CLASS'],
      ['development-write-code', 'UpdateClass', 'GetClass'],
      [
        'development-write-code',
        'HandlerWrite.update.CLASS',
        'HandlerWrite.update.DDL',
      ],
      ['support-analyze-dump', 'RuntimeGetDumpById', 'RuntimeListFeeds'],
      ['support-analyze-dump', 'HandlerFeed.view', 'HandlerFeed.list'],
      ['support-analyze-execution', 'DebugStartListener', 'RuntimeRunClass'],
      [
        'support-analyze-execution',
        'HandlerRead.RUNTIME_PROFILE',
        'HandlerRun.run.CLASS',
      ],
      ['support-find-message-origin', 'GetWhereUsed', 'GetMessageClassMessage'],
      [
        'support-find-message-origin',
        'HandlerSearch.where_used',
        'HandlerRead.MESSAGE_CLASS_MESSAGE',
      ],
    ] as const;
    for (const [name, needed, other] of cases) {
      const set = needed.startsWith('Handler') ? compactSet : CORE;
      assert.ok(
        (await namesOf(set, undefined, { allowed: [needed] })).includes(name),
        `${name} with ${needed}`,
      );
      assert.ok(
        !(await namesOf(set, undefined, { allowed: [other] })).includes(name),
        `${name} without ${needed}`,
      );
    }
  });

  it('a step of another profile alone reaches no goal while a profile is in use', async () => {
    const DEBUG_ALONE = { allowed: ['DebugStartListener'] };
    const NAME = 'support-analyze-execution';
    assert.ok((await namesOf(CORE, undefined, DEBUG_ALONE)).includes(NAME));
    const debugging = await namesOf(
      CORE,
      switching('debug', (_profile, tool) => tool === 'DebugStartListener'),
      DEBUG_ALONE,
    );
    assert.ok(debugging.includes('debug-debug-program'), debugging.join());
    assert.ok(!debugging.includes(NAME), debugging.join());
  });

  it('a goal a script alone reaches needs the script run and the call it makes', async () => {
    for (const [set, run, remove, git] of [
      [CORE, 'RunScript', 'DeleteClass', 'PullAbapGitRepo'],
      [
        compactSet,
        'HandlerScript.run',
        'HandlerWrite.delete.CLASS',
        'HandlerAbapGit.pull',
      ],
    ] as const) {
      for (const [name, call] of [
        ['development-delete-objects', remove],
        ['development-use-abapgit', git],
      ] as const) {
        for (const [allowed, listed] of [
          // A deletion is the model's own call too: it needs no script.
          [[call], call === remove],
          [[run], false],
          [[run, call], true],
        ] as const) {
          assert.equal(
            (await namesOf(set, undefined, { allowed })).includes(name),
            listed,
            `${name} with ${allowed.join(', ')}`,
          );
        }
      }
    }
  });

  it('is offered by what its own profile serves after the switch, not by the view in use', async () => {
    for (const [set, reader, value, name] of [
      [CORE, 'RuntimeGetDumpById', undefined, 'support-analyze-dump'],
      [compactSet, 'HandlerFeed', 'view', 'support-analyze-dump'],
      [
        compactSet,
        'HandlerSearch',
        'search_source',
        'support-find-message-origin',
      ],
    ] as const) {
      // The view in use serves every tool; the switch leaves one, or none.
      const asked: string[] = [];
      assert.ok(
        (
          await namesOf(
            set,
            switching('quality', (profile, tool, given) => {
              asked.push(profile);
              return tool === reader && given === value;
            }),
          )
        ).includes(name),
        name,
      );
      assert.ok(asked.includes('support'));
      // The profile in use is the view: with a switch that leaves nothing, its own prompts stay.
      assert.deepEqual(
        await namesOf(
          set,
          switching('quality', () => false),
        ),
        NAMES.filter((each) => each.startsWith('quality-')),
      );
    }
  });

  it('without UseProfile the prompts of the workarounds and of the library’s scripts follow the same rule', async () => {
    for (const [, set] of FAMILIES) {
      // Temporary objects allowed: read-application-logs' routes need the class or RFC, so its prompt is offered.
      const view = await viewOf(set, { temporaryObjects: true });
      const listedWith = (profiles?: ServedProfiles): string[] =>
        (
          guidesProvider({ library: scriptLibraryProvider() }).prompts?.(
            promptKitOf(view, false, profiles),
          ) ?? []
        ).map(({ name }) => name);
      const all = listedWith();
      assert.ok(all.includes('analysis-corpus'));
      assert.ok(all.includes('workaround-logs'));
      assert.ok(all.includes('workaround-logs-script'));
      for (const inUse of [...USE_CASE_PROFILES, 'own']) {
        assert.deepEqual(
          listedWith({ ...NO_PROFILES, inUse }),
          all.filter(
            (name) =>
              name.startsWith(`${inUse}-`) ||
              // The library group `analysis` reads code.
              (inUse === 'read-code' && name.startsWith('analysis-')) ||
              OWN_WORK.includes(name),
          ),
          inUse,
        );
      }
    }
    // Under tiny a script is how the model works: every one stays.
    for (const set of [tinyToolSet, compactTinyToolSet]) {
      const kit = promptKitOf(
        await viewOf(set, { temporaryObjects: true }),
        false,
        { ...NO_PROFILES, inUse: 'tiny' },
      );
      const names = (
        guidesProvider({ library: scriptLibraryProvider() }).prompts?.(kit) ??
        []
      ).map(({ name }) => name);
      for (const name of [
        'analysis-corpus',
        'workaround-logs-script',
        'support-script-generation-script',
      ]) {
        assert.ok(names.includes(name), `${kit.view.setKind} ${name}`);
      }
    }
  });

  it('a server of one named profile and no switch lists that profile’s prompts alone, in use, and names no UseProfile', async () => {
    const library = scriptLibraryProvider();
    for (const [, set] of FAMILIES) {
      const grants = shippedProfiles(await viewOf(set)).get('support');
      assert.ok(grants);
      const server = new ProviderServer({
        registry: registryOf(set, 'stdio', { dataTools: true }, [], undefined, {
          profile: toolProfileOf('support', grants, 'test'),
        }),
        owner: new ScriptRunOwner({
          store: new InMemoryScriptRuns(),
          runner: fakeRunner([]),
          resources: new MemoryResourceStore(),
        }),
        providers: [guidesProvider({ library }), library],
        profile: { name: 'support', purpose: 'Find a fault.' },
      });
      const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: 'embedded', version: '1.0.0' });
      await Promise.all([
        server.connect(serverSide),
        client.connect(clientSide),
      ]);
      try {
        const instructions = client.getInstructions() ?? '';
        assert.ok(
          instructions.includes('the tool profile "support". Find a fault.'),
          instructions,
        );
        assert.ok(!instructions.includes('UseProfile'), instructions);
        // The whole list: no workaround, no library script's prompt.
        assert.deepEqual(
          (await client.listPrompts()).prompts.map(({ name }) => name),
          [
            ...NAMES.filter((name) => name.startsWith('support-')),
            ...OWN_WORK,
            'support-script-generation-script',
          ],
        );
        const { messages } = await client.getPrompt({
          name: 'support-analyze-dump',
          arguments: { dump: 'DUMPID' },
        });
        const content = messages[0]?.content;
        assert.ok(content?.type === 'text');
        assert.equal(sectionOf(content.text, 'profile'), 'support');
        assert.ok(!content.text.includes('UseProfile'), content.text);
      } finally {
        await client.close();
        await server.close();
      }
    }
  });
});
