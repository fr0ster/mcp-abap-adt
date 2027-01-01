/**
 * The shipped profiles as the server serves them, and the recorded grants for
 * each tool set. What a profile holds is made from its use cases
 * (`useCaseProfiles.test.ts`).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { isReadTool, type ProviderView } from '@mcp-abap-adt/lib/embeddable';
import {
  fullReadOnlyToolSet,
  fullToolSet,
  setProviderView,
  type ToolSet,
  toolProfileOf,
} from '@mcp-abap-adt/lib/tool-set';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { repositoryRoot } from '../../../src/__tests__/helpers/repoRoot';
import { parseAllowedEntry } from '../../../src/lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { TEST_READS } from '../../../src/lib/compact/test/definitions';
import {
  guidesProvider,
  PROMPT_ROWS,
  profilePromptNames,
  profilePurpose,
  SHIPPED_PROFILE_NAMES,
  shippedProfiles,
  WORKAROUNDS,
} from '../index';
import { servesGrant, toolName } from '../profileGrants';
import { SHIPPED_USE_CASES } from '../useCases';
import { SHIPPED_PROFILES } from './fixtures/shippedProfiles';
import { hasProperty } from './sourcePages';
import { compactReadOnlySet, compactSet, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const library = scriptLibraryProvider();

const SETS: ReadonlyArray<readonly [string, ToolSet]> = [
  ['core', fullToolSet],
  ['compact', compactSet],
];

/** The guide tools: the server registers them beside the set where guide providers are. */
// Compact's are HandlerHelp's actions (spec §7).
const GUIDE_TOOLS = [
  'ReadGuide',
  'FindGuide',
  'FindTool',
  'FindScript',
  'HandlerHelp',
];

const DIRECT_SETS = [
  {
    set: fullToolSet,
    run: 'RunScript',
    results: ['GetBackgroundRun', 'ListBackgroundRuns', 'DiscardBackgroundRun'],
  },
  {
    set: compactSet,
    run: 'HandlerScript.run',
    results: [
      'HandlerScript.run_get',
      'HandlerScript.run_list',
      'HandlerScript.run_discard',
    ],
  },
];

describe('use-case routes under their shipped profiles', () => {
  it('every workaround step has a link or is marked as facts', () => {
    for (const page of WORKAROUNDS) {
      for (const step of page.steps) {
        if (step.facts === true) continue;
        assert.ok(
          (step.needs?.length ?? 0) + (step.see?.length ?? 0) > 0,
          `${page.name}: ${JSON.stringify(step.text)}`,
        );
      }
    }
  });

  it('every profile that can start a background run exposes its result tools', async () => {
    for (const { set, results } of DIRECT_SETS) {
      const view = setProviderView(
        set,
        'stdio',
        { dataTools: true },
        {
          resourceTools: true,
          scriptRuns: true,
          sessionKeys: 16,
          nestingDepth: 1,
          systemType: 'onprem',
        },
      );
      // The views without a store below check the result without this predicate.
      const startsRun = (grant: string): boolean => {
        const [name] = grant.split('.');
        const tool = name === undefined ? undefined : view.modelTools.get(name);
        return (
          tool !== undefined && hasProperty(tool.inputSchema, 'background')
        );
      };
      for (const [name, profile] of shippedProfiles(view)) {
        const expected = profile.allow.some(startsRun) ? results : [];
        assert.deepEqual(
          results.filter((tool) => profile.allow.includes(tool)),
          expected,
          name,
        );
      }
      for (const [name, profile] of shippedProfiles(await viewOf(set))) {
        assert.deepEqual(
          results.filter((tool) => profile.allow.includes(tool)),
          [],
          name,
        );
      }
    }
  });

  it('development can create and check the object types it covers', async () => {
    const name = 'development';
    for (const { set } of DIRECT_SETS) {
      const view = await viewOf(set);
      const profile = shippedProfiles(view).get(name);
      assert.ok(profile);
      const compact = view.setKind === 'compact';
      for (const [coreType, compactType] of [
        ['Class', 'CLASS'],
        ['Interface', 'INTERFACE'],
        ['Program', 'PROGRAM'],
        ['FunctionModule', 'FUNCTION_MODULE'],
        ['Table', 'TABLE'],
        ['Structure', 'STRUCTURE'],
        ['DataElement', 'DATA_ELEMENT'],
        ['Domain', 'DOMAIN'],
        ['Ddl', 'DDL'],
        ['BehaviorDefinition', 'BEHAVIOR_DEFINITION'],
      ]) {
        const create = compact
          ? `HandlerWrite.create.${compactType}`
          : `Create${coreType}`;
        // Compact grants HandlerTest's syntax check by its action: every
        // type the check takes.
        const check = compact ? 'HandlerTest.syntax' : `Check${coreType}`;
        assert.ok(profile.allow.includes(create), create);
        assert.ok(profile.allow.includes(check), check);
      }
      for (const grant of compact
        ? [
            'HandlerWrite.create.INCLUDE',
            'HandlerTest.syntax',
            'HandlerWrite.update.CLASS',
          ]
        : ['CreateInclude', 'CheckFunctionGroup', 'UpdateLocalTestClass']) {
        assert.ok(profile.allow.includes(grant), grant);
      }
      for (const grant of ['HandlerWrite', 'HandlerTest']) {
        assert.equal(profile.allow.includes(grant), false, grant);
      }
    }
  });
});

/** Whether `view`'s set serves `grant` (`Tool` or `Tool.value`), the guide tools as the server adds them. */
function servedGrant(view: ProviderView, grant: string): boolean {
  return (
    GUIDE_TOOLS.includes(toolName(grant)) ||
    // Compact's FindScript: the launcher joins find into HandlerScript once
    // its view is built (2026-12-27).
    (grant === SCRIPT_FIND_GRANT && view.modelTools.has('HandlerScript')) ||
    servesGrant(view, grant)
  );
}

/** Compact's script search, granted beside the guide tools. */
const SCRIPT_FIND_GRANT = 'HandlerScript.find';

/** The prompts of the user's own work, listed under every profile. */
const OWN_WORK_PROMPTS = [
  'tiny-write-script',
  'tiny-write-prompt',
  'tiny-write-guide',
  'tiny-write-profile',
];

describe('the shipped tool profiles', () => {
  it('ships one profile per group of use cases, none of a page or a workaround', async () => {
    assert.deepEqual(
      [...SHIPPED_PROFILE_NAMES],
      [
        'read-code',
        'model',
        'changes',
        'quality',
        'support',
        'debug',
        'development',
      ],
    );
    for (const [, set] of SETS) {
      assert.deepEqual(
        [...shippedProfiles(await viewOf(set)).keys()],
        [...SHIPPED_PROFILE_NAMES],
      );
    }
    const profiles = shippedProfiles(await viewOf(fullToolSet));
    for (const page of WORKAROUNDS) {
      const name = `workaround/${page.name}`;
      assert.equal(profiles.has(name), false, name);
      assert.equal(profilePurpose(name), undefined, name);
      assert.deepEqual(profilePromptNames(name), OWN_WORK_PROMPTS, name);
    }
  });

  for (const [kind, set] of SETS) {
    describe(`on ${kind}`, () => {
      it('every name a profile holds is served by the set, in the grammar of its list', async () => {
        const view = await viewOf(set);
        const profiles = shippedProfiles(view);
        assert.ok(profiles.size > 0);
        for (const [name, profile] of profiles) {
          for (const grant of profile.allow) {
            assert.ok(servedGrant(view, grant), `${name}: ${grant}`);
            parseAllowedEntry(grant, name);
          }
        }
      });

      it('every profile grants the guide and resource reads', async () => {
        const view = await viewOf(set);
        for (const [name, profile] of shippedProfiles(view)) {
          for (const tool of view.setKind === 'compact'
            ? [
                'HandlerHelp.read_guide',
                'HandlerResource.list',
                'HandlerResource.read',
              ]
            : ['ReadGuide', 'ListResources', 'ReadResource']) {
            // Compact grants HandlerResource whole (2026-12-27): each of its
            // actions with it.
            const [whole] = tool.split('.');
            assert.ok(
              profile.allow.includes(tool) ||
                (whole === 'HandlerResource' && profile.allow.includes(whole)),
              `${name}: ${tool}`,
            );
          }
        }
      });
    });
  }

  it('code, model, changes and quality grant read-only model tools and the script runner alone', async () => {
    for (const [set, runTools] of [
      [fullToolSet, ['RunScript', 'GetScriptRun', 'StopScript']],
      [
        compactSet,
        [
          'HandlerScript.run',
          'HandlerScript.get',
          'HandlerScript.list',
          'HandlerScript.stop',
        ],
      ],
    ] as const) {
      const view = await viewOf(set);
      const profiles = shippedProfiles(view);
      const others = new Set<string>([
        ...runTools.map((grant) => grant.split('.')[0] ?? grant),
        ...GUIDE_TOOLS,
      ]);
      for (const name of ['read-code', 'model', 'changes', 'quality']) {
        const reading = profiles.get(name);
        assert.ok(reading, name);
        for (const run of runTools) assert.ok(reading.allow.includes(run), run);
        assert.deepEqual(
          reading.allow.filter((grant) => {
            const [tool = '', action = ''] = grant.split('.');
            // HandlerTest is no read as a whole (unit_run runs code): a grant
            // of it is a read by its action.
            if (tool === 'HandlerTest') {
              return !TEST_READS.some((read) => read === action);
            }
            const served = view.modelTools.get(tool);
            return !others.has(tool) && (!served || !isReadTool(served));
          }),
          [],
          name,
        );
      }
    }
  });

  it('a page of the set ro names no helper class: creating one is rw', async () => {
    for (const ro of [fullReadOnlyToolSet, compactReadOnlySet]) {
      const provider = guidesProvider({ library });
      const view = await viewOf(ro);
      for (const { uri } of provider.list(view)) {
        const text = provider.read(uri, view)?.text ?? '';
        // Not ABAP's own local helper classes, which a read names.
        assert.equal(text.includes('a helper class'), false, uri);
        assert.equal(text.includes('the helper class'), false, uri);
        assert.equal(text.includes('helper-class'), false, uri);
      }
    }
  });

  it('the set ro derives all three with no tool of rw alone; development still runs code', async () => {
    for (const [writing, reading, runs, write] of [
      [
        fullToolSet,
        fullReadOnlyToolSet,
        ['RuntimeRunClass', 'RuntimeRunProgram'],
        'CreateClass',
      ],
      [
        compactSet,
        compactReadOnlySet,
        ['HandlerRun.run'],
        'HandlerWrite.create.CLASS',
      ],
    ] as const) {
      const ro = await viewOf(reading, { backgroundRuns: true });
      const profiles = shippedProfiles(ro);
      assert.deepEqual([...profiles.keys()], [...SHIPPED_PROFILE_NAMES]);
      for (const [name, profile] of profiles) {
        for (const grant of profile.allow) {
          const [tool = ''] = grant.split('.');
          assert.ok(
            GUIDE_TOOLS.includes(tool) || ro.modelTools.has(tool),
            `${writing.kind} ${name}: ${grant}`,
          );
        }
      }
      const development = profiles.get('development');
      assert.ok(development);
      for (const tool of runs) {
        assert.ok(development.allow.includes(tool), tool);
      }
      assert.equal(development.allow.includes(write), false);
      const rw = shippedProfiles(await viewOf(writing));
      assert.ok(rw.get('development')?.allow.includes(write));
    }
  });

  it('every profile keeps the set’s session and store tools on Streamable HTTP', async () => {
    for (const set of [fullToolSet, fullReadOnlyToolSet]) {
      const view = await viewOf(set, { transport: 'http' });
      for (const [name, profile] of shippedProfiles(view)) {
        for (const tool of [
          'SessionOpen',
          'SessionClose',
          'WriteResource',
          'WriteScript',
          'DiscardResource',
        ]) {
          assert.ok(profile.allow.includes(tool), `${name}: ${tool}`);
        }
      }
    }
  });

  it('each profile grants exactly the recorded tools for its set', async () => {
    for (const [kind, set, transport] of [
      ['core', fullToolSet, 'stdio'],
      ['compact', compactSet, 'stdio'],
    ] as const) {
      const derived = shippedProfiles(
        await viewOf(set, { transport, backgroundRuns: true }),
      );
      assert.deepEqual(
        Object.fromEntries(
          [...derived].map(([name, profile]) => [
            name,
            { allow: [...profile.allow] },
          ]),
        ),
        SHIPPED_PROFILES[kind],
        kind,
      );
    }
  });

  it('script-generation’s prompt stays outside the profiles', () => {
    assert.ok(
      PROMPT_ROWS.some((row) => row.page === 'script-generation'),
      'the prompt exists',
    );
    assert.equal(
      profilePromptNames('support').some((name) =>
        name.includes('script-generation'),
      ),
      false,
    );
  });

  it('a set that serves none of a profile’s tools has no profile', async () => {
    const view = await viewOf(fullToolSet, { allowed: ['ReadResource'] });
    assert.equal(shippedProfiles(view).size, 0);
  });

  it("a launcher's set view derives what a server's view of the whole set derives", async () => {
    for (const [kind, set] of SETS) {
      const view = await viewOf(set, { backgroundRuns: true });
      const server = shippedProfiles(view);
      const launcher = shippedProfiles(
        setProviderView(
          set,
          'stdio',
          { dataTools: true },
          {
            resourceTools: true,
            scriptRuns: true,
            sessionKeys: 16,
            nestingDepth: 1,
            systemType: 'onprem',
          },
        ),
      );
      // The same profiles; the launcher's may grant a tool the server
      // registers only where admitted (abapGit), which serves nothing more.
      assert.deepEqual([...launcher.keys()], [...server.keys()], kind);
      for (const [name, profile] of launcher) {
        const theirs = server.get(name);
        assert.ok(theirs !== undefined, name);
        assert.deepEqual(
          profile.allow.filter((grant) => servedGrant(view, grant)),
          [...theirs.allow],
          `${kind} ${name}`,
        );
      }
    }
  });

  it('a profile’s prompts are those of its own use cases and of the user’s own work; with the switch, of every one; and those of its scripts', () => {
    const named = (group: string) =>
      SHIPPED_USE_CASES.filter((each) => each.group === group).map(
        (each) => `${each.group}-${each.name}`,
      );
    assert.deepEqual(named('tiny'), OWN_WORK_PROMPTS);
    const all = [...SHIPPED_PROFILE_NAMES, 'tiny'].flatMap(named);
    const scripts = [
      'analysis-explain-development-script',
      'analysis-examine-change-script',
      'analysis-write-specification-script',
    ];
    for (const name of SHIPPED_PROFILE_NAMES) {
      const own = name === 'read-code' ? scripts : [];
      assert.deepEqual(
        [...profilePromptNames(name)],
        [...named(name), ...OWN_WORK_PROMPTS, ...own],
      );
      assert.deepEqual([...profilePromptNames(name, true)], [...all, ...own]);
    }
    assert.deepEqual([...profilePromptNames('mine')], OWN_WORK_PROMPTS);
    assert.deepEqual([...profilePromptNames('mine', true)], all);
  });

  it('each has one line that says what it is for', () => {
    const purposes = SHIPPED_PROFILE_NAMES.map(profilePurpose);
    assert.equal(new Set(purposes).size, SHIPPED_PROFILE_NAMES.length);
    for (const purpose of purposes) {
      assert.ok(purpose?.endsWith('.'), purpose);
      assert.ok(!purpose?.includes('\n'), purpose);
    }
  });
});

describe('ACCESS_RESTRICTIONS.md lists the shipped profiles', () => {
  it('a row per profile, with the sets each is shipped on', async () => {
    const doc = readFileSync(
      join(repositoryRoot(__dirname), 'docs/user-guide/ACCESS_RESTRICTIONS.md'),
      'utf8',
    );
    const rows = new Map<string, readonly string[]>();
    for (const line of doc.split('\n')) {
      if (!line.startsWith('| `')) continue;
      const cells = line.split('|').map((cell) => cell.trim());
      const name = cells[1]?.slice(1, -1);
      if (name === undefined || !SHIPPED_PROFILE_NAMES.includes(name)) continue;
      rows.set(name, cells.slice(3, 6));
    }
    assert.deepEqual([...rows.keys()], [...SHIPPED_PROFILE_NAMES]);
    const derived = await Promise.all(
      SETS.map(async ([, set]) => shippedProfiles(await viewOf(set))),
    );
    const shippedOn = [
      ...derived,
      shippedProfiles(await viewOf(fullReadOnlyToolSet)),
    ];
    for (const name of SHIPPED_PROFILE_NAMES) {
      assert.deepEqual(
        rows.get(name),
        shippedOn.map((profiles) => (profiles.has(name) ? 'yes' : '—')),
        name,
      );
    }
  });
});
