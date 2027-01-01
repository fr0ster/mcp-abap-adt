/**
 * The four use cases of the user's own work (`src/useCases/own.ts`): a
 * script, a prompt, a guide and a tool profile written and stored. Each
 * prompt states the format in the words a refused write is answered with,
 * the call that writes, the scopes there are, how a stored one is changed and
 * an example in the family's tools; every profile lists it, and the switch
 * to `tiny` is asked for only where the one in use lacks a tool it calls.
 *
 * Runs in the unit suite: nothing leaves the process. That each example is
 * taken by a server is asserted in `unit/launchers/ownProfiles.test.ts`.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  GUIDE_FORMAT_WORDS,
  NO_PROFILES,
  PROFILE_FORMAT_WORDS,
  PROMPT_FORMAT_WORDS,
  type ProvidedPrompt,
  promptKitOf,
  type ServedProfiles,
} from '@mcp-abap-adt/lib/embeddable';
import { toolFamily } from '../../../scripts/lib/toolFamilies';
import {
  compactTinyToolSet,
  tinyToolSet,
} from '../../../src/__tests__/helpers/tinySets';
import { toolProfileOf } from '../../../src/lib/access/toolProfile';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { renderInstruction } from '../../../src/lib/prompts/instruction';
import { GUIDE_PIECES } from '../guidePieces';
import { guidesProvider } from '../index';
import { useCasePiece } from '../makePieces';
import { checkOwnWork } from '../makeProfiles';
import { PROFILE_PIECES } from '../profilePieces';
import { descriptionOf } from '../render';
import { SHIPPED_USE_CASES } from '../useCases';
import { compactSet, type Served, TOOL_SETS, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const CORE = TOOL_SETS.core ?? assert.fail('core');
const FAMILIES = [
  ['core', CORE, tinyToolSet],
  ['compact', compactSet, compactTinyToolSet],
] as const;

const NAMES = [
  'tiny-write-script',
  'tiny-write-prompt',
  'tiny-write-guide',
  'tiny-write-profile',
];

/**
 * The store's tools in each family, as an access entry names them: core's
 * five, compact's `HandlerResource` actions (a script is a `write` with
 * `kind` `script`, so one entry writes all four).
 */
const STORE = {
  core: {
    script: 'WriteScript',
    write: 'WriteResource',
    read: 'ReadResource',
    list: 'ListResources',
    discard: 'DiscardResource',
  },
  compact: {
    script: 'HandlerResource.write',
    write: 'HandlerResource.write',
    read: 'HandlerResource.read',
    list: 'HandlerResource.list',
    discard: 'HandlerResource.discard',
  },
} as const;

/** Whether an example lists the store, in each family: in its words or its script's call. */
const LISTS = {
  core: (text: string | undefined) => text?.includes('ListResources'),
  compact: (text: string | undefined) =>
    text === undefined
      ? undefined
      : text.includes('HandlerResource list') ||
        text.includes('`HandlerResource` `list`') ||
        text.includes('HandlerResource.list') ||
        text.includes("mcp.call('HandlerResource', { action: 'list'"),
} as const;

/** The profile `inUse` with a switch that takes `tiny`; `serves`: what it leaves there. */
const switching = (
  inUse: string,
  serves: ServedProfiles['serves'] = () => true,
): ServedProfiles => ({
  inUse,
  switchable: ['tiny', 'read-code', 'support'],
  serves,
});

async function promptsOf(
  set: Parameters<typeof viewOf>[0],
  profiles?: ServedProfiles,
  served: Served = {},
): Promise<ReadonlyMap<string, ProvidedPrompt>> {
  const kit = promptKitOf(await viewOf(set, served), false, profiles);
  return new Map(
    (guidesProvider({}).prompts?.(kit) ?? [])
      .filter(({ name }) => name.startsWith('tiny-'))
      .map((prompt) => [prompt.name, prompt]),
  );
}

const textOf = (prompt: ProvidedPrompt | undefined): string => {
  assert.ok(prompt);
  return renderInstruction(prompt.instruction({ request: 'R', uri: 'U' }));
};

/** What stands between `<tag>` and `</tag>`. */
function sectionOf(text: string, tag: string): string | undefined {
  const from = text.indexOf(`<${tag}>\n`);
  if (from < 0) return undefined;
  const start = from + tag.length + 3;
  return text.slice(start, text.indexOf(`\n</${tag}>`, start));
}

/** A user's own profile of `allow`. */
const own = (allow: readonly string[]): Served => ({
  profile: toolProfileOf('mine', { allow }, 'test'),
});

describe('the prompts of the user’s own work', () => {
  it('both families have the four, under every profile and under none', async () => {
    for (const [family, set, tiny] of FAMILIES) {
      for (const [served, profiles] of [
        [set, undefined],
        [set, switching('read-code')],
        [set, switching('support')],
        [set, { ...NO_PROFILES, inUse: 'support' }],
        [set, { ...NO_PROFILES, inUse: 'mine' }],
        [tiny, switching('tiny')],
        [tiny, { ...NO_PROFILES, inUse: 'tiny' }],
      ] as const) {
        assert.deepEqual(
          [...(await promptsOf(served, profiles)).keys()],
          NAMES,
          `${family} ${profiles?.inUse}`,
        );
      }
    }
  });

  it('each takes what it is for, required, and the URI of a stored one to change', async () => {
    for (const prompt of (await promptsOf(CORE)).values()) {
      assert.deepEqual(
        Object.entries(prompt.argsSchema).map(([name, schema]) => [
          name,
          schema.safeParse(undefined).success,
        ]),
        [
          ['request', false],
          ['uri', true],
        ],
      );
      const text = textOf(prompt);
      assert.ok(sectionOf(text, 'goal')?.endsWith('\n\nR'), text);
      assert.equal(
        sectionOf(text, 'arguments'),
        '<argument name="uri">U</argument>',
      );
    }
  });

  it('each names its writing call and states the format in the words of the refusals', async () => {
    const saidOf = (script: readonly string[], write: string) =>
      [
        ['tiny-write-script', script, 'JavaScript'],
        ['tiny-write-prompt', [write, '`kind` `prompt`'], PROMPT_FORMAT_WORDS],
        ['tiny-write-guide', [write, '`kind` `guide`'], GUIDE_FORMAT_WORDS],
        [
          'tiny-write-profile',
          [write, '`kind` `profile`'],
          PROFILE_FORMAT_WORDS,
        ],
      ] as const;
    for (const [family, set] of FAMILIES) {
      const said =
        family === 'core'
          ? saidOf(['`WriteScript`', '`script`'], '`WriteResource`')
          : saidOf(
              [
                '`HandlerResource` `write`',
                '`kind` `script`',
                'program in `text`',
              ],
              '`HandlerResource` `write`',
            );
      const prompts = await promptsOf(set);
      for (const [name, calls, format] of said) {
        const goal = sectionOf(textOf(prompts.get(name)), 'goal') ?? '';
        const [beside = ''] = goal.split('<example>');
        for (const words of [...calls, format]) {
          assert.ok(beside.includes(words), `${family} ${name}: ${words}`);
        }
      }
    }
  });

  it('each says how a stored one is changed: a new copy, the old one discarded, and what a prompt that names it asks for', async () => {
    const prompts = await promptsOf(CORE);
    for (const [name, prompt] of prompts) {
      const text = textOf(prompt);
      for (const words of [
        'write the changed text as a new copy',
        'with `DiscardResource`',
      ]) {
        assert.ok(text.includes(words), `${name}: ${words}`);
      }
      // A name is free again only when the old one is gone.
      assert.equal(
        text.includes('to keep the name, keep its text, discard it'),
        name !== 'tiny-write-guide',
        name,
      );
      assert.equal(
        text.includes('the discard is refused'),
        name === 'tiny-write-guide' || name === 'tiny-write-profile',
        name,
      );
    }
  });

  it('nothing this server cannot write again is discarded: what the other family’s `tools` names stays, and the user is told', async () => {
    for (const [family, set] of FAMILIES) {
      const other = family === 'core' ? 'compact' : 'core';
      for (const [name, prompt] of await promptsOf(set)) {
        const text = textOf(prompt);
        const at = text.indexOf(`\`tools\` is \`${other}\``);
        assert.equal(at >= 0, name !== 'tiny-write-script', name);
        assert.equal(text.includes(`\`tools\` is \`${family}\``), false, name);
        if (at < 0) continue;
        const left = text.slice(at, text.indexOf('\n', at));
        assert.ok(left.includes('tell the user'), name);
        // Said before the discard it is the condition of, and the text is taken first.
        const keeps = left.indexOf('keep its text');
        assert.ok(keeps >= 0, name);
        assert.ok(left.indexOf('discard it') > keeps, left);
      }
    }
  });

  it('a script is tried by its URI, and the scripts guide is read first', async () => {
    for (const [family, set, run, tool] of [
      ['core', CORE, 'RunScript', 'RunScript'],
      ['compact', compactSet, 'HandlerScript run', 'HandlerScript'],
    ] as const) {
      const prompts = await promptsOf(set);
      const text = textOf(prompts.get('tiny-write-script'));
      assert.ok(text.includes(`run it with \`${run}\` by its URI`), family);
      assert.equal(
        sectionOf(text, 'guides'),
        '<guide>mcp-abap://guide/scripts</guide>',
      );
      const guide = textOf(prompts.get('tiny-write-guide'));
      assert.equal(guide.includes('run it with'), false);
      assert.equal(sectionOf(guide, 'guides'), undefined);
      // No run: nothing is tried, and no guide on runs is served.
      const without = textOf(
        (await promptsOf(set, undefined, { denied: [tool] })).get(
          'tiny-write-script',
        ),
      );
      assert.equal(without.includes(run), false, without);
    }
  });

  it('the example names tools of its family alone and, for a prompt, its tools and the profile in use', async () => {
    for (const [family, set, tiny] of FAMILIES) {
      const own = toolFamily(family).tools;
      const other = toolFamily(family === 'core' ? 'compact' : 'core').tools;
      const foreign = [...other.keys()].filter((tool) => !own.has(tool));
      for (const [served, inUse] of [
        [set, 'support'],
        [tiny, 'tiny'],
        [set, undefined],
      ] as const) {
        const prompts = await promptsOf(
          served,
          inUse === undefined ? undefined : switching(inUse),
        );
        for (const [name, prompt] of prompts) {
          const example = sectionOf(textOf(prompt), 'example') ?? '';
          const words = example.split(/[^A-Za-z]/);
          assert.deepEqual(
            foreign.filter((tool) => words.includes(tool)),
            [],
            `${family} ${name}`,
          );
          assert.ok(
            [...own.keys()].some((tool) => words.includes(tool)),
            `${family} ${name}`,
          );
          const lines = example.split('\n');
          const states =
            name !== 'tiny-write-script' && name !== 'tiny-write-guide';
          assert.equal(lines.includes(`tools: ${family}`), states, name);
          assert.deepEqual(
            lines.filter((line) => line.startsWith('profile: ')),
            name === 'tiny-write-prompt' && inUse !== undefined
              ? [`profile: "${inUse}"`]
              : [],
            name,
          );
        }
      }
      // One only a session keeps is none a stored prompt may name.
      const mine = await promptsOf(set, switching('mine'));
      const example = sectionOf(
        textOf(mine.get('tiny-write-prompt')),
        'example',
      );
      assert.equal(example?.includes('profile:'), false);
    }
  });

  it('where no example’s calls are served, none is shown', async () => {
    for (const [family, set] of FAMILIES) {
      const calls = family === 'core' ? 'GetWhereUsed' : 'HandlerSearch';
      for (const [denied, shown] of [
        [[calls], true],
        [[calls, STORE[family].list], false],
      ] as const) {
        for (const [name, prompt] of await promptsOf(set, undefined, {
          denied,
        })) {
          const text = textOf(prompt);
          const example = sectionOf(text, 'example');
          assert.equal(
            LISTS[family](example),
            shown || undefined,
            `${family} ${name}`,
          );
          assert.equal(text.includes('One as it is written'), shown, name);
        }
      }
    }
  });

  it('a denied call leads to the second example of each prompt whose first one makes it, and of no other', async () => {
    const [, ...others] = NAMES;
    for (const [family, set] of FAMILIES) {
      for (const [denied, second] of family === 'core'
        ? ([
            ['GetWhereUsed', NAMES],
            ['GetClass', others],
            ['SearchObject', ['tiny-write-profile']],
            ['GetTable', []],
          ] as const)
        : ([
            ['HandlerSearch.where_used', NAMES],
            ['HandlerRead.CLASS', others],
            ['HandlerSearch.search_object', ['tiny-write-profile']],
            ['HandlerRead.TABLE', []],
          ] as const)) {
        const prompts = await promptsOf(set, undefined, { denied: [denied] });
        assert.deepEqual(
          [...prompts]
            .filter(([, prompt]) =>
              LISTS[family](sectionOf(textOf(prompt), 'example')),
            )
            .map(([name]) => name),
          second,
          denied,
        );
      }
    }
  });

  it('the switch to tiny is asked for only where the profile in use lacks a tool they call', async () => {
    for (const [family, set] of FAMILIES) {
      const run = family === 'core' ? 'RunScript' : 'HandlerScript.run';
      const store = STORE[family];
      const kept = [
        ...new Set([store.write, store.script, store.read, store.discard]),
        run,
      ];
      const asks = async (allow: readonly string[]): Promise<string[]> =>
        [...(await promptsOf(set, switching('mine'), own(allow)))].flatMap(
          ([name, prompt]) => {
            const text = textOf(prompt);
            const profile = sectionOf(text, 'profile');
            // Compact's switch is HandlerHelp's use_profile (spec §7).
            const asked = text.startsWith(
              family === 'core'
                ? 'First call UseProfile'
                : 'First call HandlerHelp use_profile',
            );
            assert.equal(profile, asked ? 'tiny' : 'mine', name);
            return asked ? [name] : [];
          },
        );
      assert.deepEqual(await asks(kept), [], family);
      assert.deepEqual(await asks([store.read]), NAMES, family);
      assert.deepEqual(
        await asks(kept.filter((tool) => tool !== run)),
        ['tiny-write-script'],
        family,
      );
      // Core writes a script with a tool of its own; compact's one write
      // writes the four.
      assert.deepEqual(
        await asks(kept.filter((tool) => tool !== store.script)),
        family === 'core' ? ['tiny-write-script'] : NAMES,
        family,
      );
      assert.deepEqual(
        await asks(kept.filter((tool) => tool !== store.write)),
        family === 'core' ? NAMES.slice(1) : NAMES,
        family,
      );
      assert.deepEqual(
        await asks(kept.filter((tool) => tool !== store.discard)),
        NAMES,
        family,
      );
    }
  });

  it('none is asked for a tool no switch brings, nor where there is no switch', async () => {
    const allow = ['WriteResource', 'WriteScript', 'ReadResource'];
    for (const profiles of [
      switching('mine', () => false),
      { ...NO_PROFILES, inUse: 'mine' },
    ]) {
      const prompts = await promptsOf(CORE, profiles, own(allow));
      assert.deepEqual([...prompts.keys()], NAMES);
      for (const [name, prompt] of prompts) {
        const text = textOf(prompt);
        assert.equal(text.includes('UseProfile'), false, name);
        assert.equal(sectionOf(text, 'profile'), 'mine', name);
        // Nothing switched off is named: no discard, so no change.
        assert.equal(text.includes('DiscardResource'), false, name);
        assert.deepEqual(Object.keys(prompt.argsSchema), ['request'], name);
      }
    }
  });

  it('one whose writing tool is not served here is not listed, whatever else it calls is', async () => {
    for (const [family, set] of FAMILIES) {
      for (const [denied, left] of family === 'core'
        ? ([
            ['WriteScript', NAMES.slice(1)],
            ['WriteResource', NAMES.slice(0, 1)],
          ] as const)
        : // Compact's one write writes the four: none is left without it.
          ([['HandlerResource.write', []]] as const)) {
        assert.deepEqual(
          [...(await promptsOf(set, undefined, { denied: [denied] })).keys()],
          left,
        );
        // A script's alone is not the model's.
        assert.deepEqual(
          [
            ...(
              await promptsOf(set, undefined, { scriptOnly: [denied] })
            ).keys(),
          ],
          left,
        );
      }
    }
  });

  it('a kind the store does not take is not asked for', async () => {
    const view = await viewOf(CORE);
    const tool = view.modelTools.get('WriteResource');
    assert.ok(tool);
    const modelTools = new Map(view.modelTools).set('WriteResource', {
      ...tool,
      inputSchema: {
        type: 'object',
        properties: { kind: { enum: ['transfer', 'script', 'guide'] } },
      },
    });
    const listed =
      guidesProvider({}).prompts?.(
        promptKitOf({ ...view, modelTools }, false),
      ) ?? [];
    assert.deepEqual(
      listed.map(({ name }) => name).filter((name) => NAMES.includes(name)),
      ['tiny-write-script', 'tiny-write-guide'],
    );
  });

  it('a changed text goes where the old one is kept, said where the store has more than one scope for it', async () => {
    const view = await viewOf(CORE);
    const told = (scopes: readonly string[], on: readonly string[]) => {
      const modelTools = new Map(
        [...view.modelTools].map(([name, tool]) => [
          name,
          on.includes(name)
            ? {
                ...tool,
                inputSchema: {
                  type: 'object',
                  properties: {
                    kind: { enum: ['script', 'guide', 'profile', 'prompt'] },
                    scope: { enum: scopes, description: 'HERE' },
                  },
                },
              }
            : tool,
        ]),
      );
      return (
        guidesProvider({}).prompts?.(
          promptKitOf({ ...view, modelTools }, false),
        ) ?? []
      )
        .filter(({ name }) => NAMES.includes(name))
        .filter((prompt) => {
          const text = textOf(prompt);
          const place = text.indexOf('in the `scope` of the one it replaces');
          const check = text.indexOf('discard nothing and tell the user');
          assert.equal(check >= 0, place >= 0, prompt.name);
          // Said before any discard is, and in the schema that tells it.
          if (place >= 0) {
            assert.ok(check < text.indexOf('`DiscardResource`'), text);
            const tool =
              prompt.name === 'tiny-write-script'
                ? 'WriteScript'
                : 'WriteResource';
            assert.ok(text.includes(`in the \`scope\` of \`${tool}\` that`));
          }
          return place >= 0;
        })
        .map(({ name }) => name);
    };
    const both = ['WriteResource', 'WriteScript'];
    assert.deepEqual(told(['session', 'global'], both), NAMES);
    // A script the store takes in one scope alone has nowhere else to go.
    assert.deepEqual(
      told(['session', 'global'], ['WriteResource']),
      NAMES.slice(1),
    );
    assert.deepEqual(told(['session'], both), []);
  });

  it('the scopes of the store are stated in the words of its tools', async () => {
    const view = await viewOf(CORE);
    const withScope = (names: readonly string[]) =>
      new Map(
        [...view.modelTools].map(([name, tool]) => [
          name,
          names.includes(name)
            ? {
                ...tool,
                inputSchema: {
                  type: 'object',
                  properties: {
                    kind: { enum: ['script', 'guide', 'profile', 'prompt'] },
                    scope: { description: 'HERE: kept here' },
                  },
                },
              }
            : tool,
        ]),
      );
    const goals = (modelTools: typeof view.modelTools) =>
      (
        guidesProvider({}).prompts?.(
          promptKitOf({ ...view, modelTools }, false),
        ) ?? []
      )
        .filter(({ name }) => NAMES.includes(name))
        .map(textOf);
    for (const goal of goals(withScope(['WriteResource', 'WriteScript']))) {
      assert.ok(goal.includes('`scope`: HERE: kept here.'), goal);
    }
    // One scope is no argument of WriteScript, whose `script` says it: never the scopes of other kinds.
    const [script = '', ...others] = goals(withScope(['WriteResource']));
    assert.equal(script.includes('HERE'), false, script);
    const kept = descriptionOf(
      view.modelTools.get('WriteScript')?.inputSchema,
      'script',
    );
    assert.ok(kept?.includes('kept'), kept);
    assert.ok(script.includes(`\`script\`: ${kept}`), script);
    for (const goal of others) assert.ok(goal.includes('`scope`: HERE'), goal);
    for (const goal of goals(view.modelTools)) {
      assert.equal(goal.includes('scope`'), false, goal);
    }
  });
});

describe('what the build holds of the user’s own work', () => {
  it('tiny and every shipped profile show the tools the four call; one that does not fails the build', () => {
    for (const family of ['core', 'compact'] as const) {
      const tools = toolFamily(family);
      const made = PROFILE_PIECES[family];
      checkOwnWork(tools, SHIPPED_USE_CASES, made);
      // Core's discard is a tool of its own; compact's is HandlerResource,
      // which every one of the four calls more than once.
      const discard = family === 'core' ? 'DiscardResource' : 'HandlerResource';
      for (const profile of ['tiny', 'read-code', 'support']) {
        assert.throws(
          () =>
            checkOwnWork(
              tools,
              SHIPPED_USE_CASES,
              made,
              (_, name) => (tool) => name !== profile || tool !== discard,
            ),
          (error: Error) => {
            assert.deepEqual(
              [...new Set(error.message.split('\n'))],
              [
                'write-script',
                'write-prompt',
                'write-guide',
                'write-profile',
              ].map(
                (name) =>
                  `the use case ${name} calls ${discard}, which the profile ${profile} does not show on every launch`,
              ),
            );
            return true;
          },
        );
      }
      // What the profiles hold is read, not taken for granted.
      assert.throws(
        () =>
          checkOwnWork(
            tools,
            [
              {
                name: 'a-goal',
                title: 'A goal',
                group: 'tiny',
                task: 'Do it.',
                arguments: [],
                core: [{ tool: 'GetClass', args: {} }],
                compact: [{ tool: 'HandlerRead', args: {} }],
              },
            ],
            made,
          ),
        (error: Error) =>
          error.message.includes('which the profile tiny does not show'),
      );
    }
  });

  it('no profile is made of the group, and its pieces hold the document its first call writes', () => {
    for (const family of ['core', 'compact'] as const) {
      assert.deepEqual(Object.keys(PROFILE_PIECES[family]), [
        'read-code',
        'model',
        'changes',
        'quality',
        'support',
        'debug',
        'development',
      ]);
      const pieces = GUIDE_PIECES[family].useCases.filter(
        ({ profile }) => profile === 'tiny',
      );
      assert.deepEqual(
        pieces.map(({ name }) => name),
        NAMES,
      );
      for (const piece of pieces) {
        assert.equal(piece.own?.examples.length, 2, piece.name);
        for (const { uses } of piece.own?.examples ?? []) {
          assert.ok(uses.length > 0, piece.name);
        }
      }
    }
    const [useCase] = SHIPPED_USE_CASES.filter(({ group }) => group === 'tiny');
    assert.ok(useCase);
    assert.throws(
      () =>
        useCasePiece(toolFamily('core'), {
          ...useCase,
          onlyWith: { core: ['ReadResource'], compact: [] },
          core: [{ tool: 'ReadResource', args: { uri: 'x' } }],
        }),
      {
        message:
          'the first call of the use case write-script does not write its first example',
      },
    );
  });
});
