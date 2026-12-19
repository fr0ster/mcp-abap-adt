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
  type ProvidedPrompt,
  promptKitOf,
  type ServedProfiles,
} from '@mcp-abap-adt/lib/embeddable';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { renderInstruction } from '../../../src/lib/prompts/instruction';
import { GUIDE_PIECES } from '../guidePieces';
import { guidesProvider } from '../index';
import { USE_CASE_PROFILES } from '../profileNames';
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

/** Every use case's prompt name, in their order. */
const NAMES = SHIPPED_USE_CASES.map(({ group, name }) => `${group}-${name}`);

/** A start with the profile `inUse` whose model may switch. */
const switching = (inUse: string): ServedProfiles => ({
  inUse,
  switchable: [...USE_CASE_PROFILES],
});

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
      for (const useCase of SHIPPED_USE_CASES) {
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

  it('its goal, then what the user said of it; the other values as given; its profile; no guide', async () => {
    for (const [family, set] of FAMILIES) {
      for (const prompt of await promptsOf(set, switching('analysis'))) {
        const useCase = SHIPPED_USE_CASES.find(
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
        assert.ok(!text.includes('<guides>'), label);
        assert.ok(!text.includes('mcp-abap://'), label);
      }
    }
  });

  it('a value is passed as it was given; an argument not given is in no section', async () => {
    const prompt = await promptNamed('analysis-explain-development', CORE);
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
      (await textWith(switching('analysis'))).startsWith(
        'First call UseProfile with the profile in <profile>',
      ),
    );
    const own = await textWith(switching('support'));
    assert.ok(!own.includes('UseProfile'), own);
    assert.equal(sectionOf(own, 'profile'), 'support');
    const none = await textWith();
    assert.ok(!none.includes('UseProfile'), none);
    assert.equal(sectionOf(none, 'profile'), undefined);
  });

  it('without UseProfile only the prompts of the profile in use; none of a profile of the user’s own', async () => {
    const group = (name: string) =>
      NAMES.filter((each) => each.startsWith(`${name}-`));
    for (const [, set] of FAMILIES) {
      for (const profile of USE_CASE_PROFILES) {
        assert.deepEqual(
          await namesOf(set, { inUse: profile, switchable: [] }),
          group(profile),
        );
      }
      assert.deepEqual(
        await namesOf(set, { inUse: 'own', switchable: [] }),
        [],
      );
      assert.deepEqual(
        await namesOf(set, { inUse: 'own', switchable: ['support'] }),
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
        NAMES.filter((name) => name !== 'analysis-check-data'),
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
    // The tools it needs are ones its own calls take.
    for (const { core, compact, onlyWith, name } of SHIPPED_USE_CASES) {
      for (const [calls, needed] of [
        [core, onlyWith?.core],
        [compact, onlyWith?.compact],
      ] as const) {
        for (const tool of needed ?? []) {
          assert.ok(
            calls.some((call) => call.tool === tool),
            `${name}: ${tool}`,
          );
        }
      }
    }
  });
});
