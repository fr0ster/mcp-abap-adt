/**
 * The profiles made from use cases and clusters (`src/makeProfiles.ts`):
 * the committed lists are what the sources make, every tool of both families
 * has its place in the clusters, every example call fits its tool's
 * registered schema, and each rule of the making refuses what breaks it.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { toolFamily } from '../../../scripts/lib/toolFamilies';
import { registryOf } from '../../../src/__tests__/helpers/tinySets';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import {
  argumentsRefusalOf,
  type ToolDefinition,
} from '../../../src/lib/handlers/interfaces';
import { COMPACT_CLUSTERS } from '../clusters/compact';
import { CORE_CLUSTERS } from '../clusters/core';
import type { FamilyClusters } from '../clusters/types';
import {
  checkClusters,
  checkWhole,
  type Family,
  makeProfile,
  makeProfiles,
  uncalledMembers,
} from '../makeProfiles';
import { PROFILE_PIECES } from '../profilePieces';
import { servedTools } from '../profiles';
import { SHIPPED_USE_CASES } from '../useCases';
import type { UseCase, UseCaseCall, UseCaseProfile } from '../useCases/types';
import { TOOL_SETS, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const REGENERATE =
  'guides/src/profilePieces.ts differs from its sources: run `npm run pieces:generate` and commit the result';

const FAMILIES = [
  { name: 'core', family: toolFamily('core'), clusters: CORE_CLUSTERS },
  {
    name: 'compact',
    family: toolFamily('compact'),
    clusters: COMPACT_CLUSTERS,
  },
] as const;
const [CORE, COMPACT] = FAMILIES;

/** A use case of `group` with `calls` in the family `name` and none in the other. */
function useCaseOf(
  group: UseCaseProfile,
  name: Family,
  calls: readonly UseCaseCall[],
): UseCase {
  return {
    name: 'a-test-goal',
    title: 'A test goal',
    group,
    task: 'Reach the goal.',
    core: name === 'core' ? calls : [],
    compact: name === 'compact' ? calls : [],
  };
}

/** The profile of `group` made from one use case with `calls`. */
function madeOf(
  of: (typeof FAMILIES)[number],
  group: UseCaseProfile,
  calls: readonly UseCaseCall[],
): readonly string[] {
  const made = makeProfile(
    of.family,
    of.clusters,
    [useCaseOf(group, of.name, calls)],
    group,
  );
  assert.ok(made);
  return made;
}

/** What `run` fails with. */
function failureOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof Error);
    return error.message;
  }
  assert.fail('nothing was refused');
}

describe('the committed profiles', () => {
  for (const { name, family, clusters } of FAMILIES) {
    it(`${name}: are what the use cases and clusters make`, () => {
      assert.deepEqual(
        PROFILE_PIECES[name],
        makeProfiles(family, clusters, SHIPPED_USE_CASES),
        REGENERATE,
      );
    });

    it(`${name}: analysis holds reads alone`, () => {
      const analysis = PROFILE_PIECES[name].analysis;
      assert.ok(analysis);
      assert.deepEqual(
        analysis.filter((member) => !family.reads.has(member)),
        [],
      );
    });
  }
});

describe('the shipped use cases', () => {
  it('are the 14 of analysis, each with a name of its own and calls on both families', () => {
    assert.equal(
      SHIPPED_USE_CASES.filter(({ group }) => group === 'analysis').length,
      14,
    );
    assert.equal(
      new Set(SHIPPED_USE_CASES.map(({ name }) => name)).size,
      SHIPPED_USE_CASES.length,
    );
    for (const { name, core, compact } of SHIPPED_USE_CASES) {
      assert.ok(core.length > 0 && compact.length > 0, name);
    }
  });

  for (const { name } of FAMILIES) {
    it(`${name}: every call's arguments pass its tool's registered schema`, () => {
      const set = TOOL_SETS[name];
      assert.ok(set);
      const definitions = new Map<string, ToolDefinition>();
      for (const group of registryOf(set, 'stdio', {
        dataTools: true,
      }).getHandlerGroups()) {
        for (const { toolDefinition } of group.getHandlers()) {
          definitions.set(toolDefinition.name, toolDefinition);
        }
      }
      const refused: string[] = [];
      for (const useCase of SHIPPED_USE_CASES) {
        for (const { tool, args } of useCase[name]) {
          const definition = definitions.get(tool);
          assert.ok(definition, `${useCase.name}: ${tool}`);
          const refusals = (['onprem', 'cloud'] as const).map((variant) =>
            argumentsRefusalOf(definition, { ...args }, variant),
          );
          if (refusals.every((refusal) => refusal !== undefined)) {
            refused.push(
              `${useCase.name}: ${tool} ${JSON.stringify(args)}: ${JSON.stringify(refusals[0])}`,
            );
          }
        }
      }
      assert.deepEqual(refused, []);
    });
  }
});

describe('the clusters', () => {
  for (const { name, family, clusters } of FAMILIES) {
    it(`${name}: every tool is in one cluster or stands alone`, () => {
      checkClusters(family, clusters);
    });

    it(`${name}: a new tool in neither is refused by its name`, () => {
      const withNew = {
        ...family,
        members: new Set([...family.members, 'ReadSomethingNew']),
      };
      assert.equal(
        failureOf(() => checkClusters(withNew, clusters)),
        `ReadSomethingNew of ${name} is in no cluster and not among the tools alone`,
      );
    });

    it(`${name}: a tool in two places is refused with both`, () => {
      const [first] = clusters.clusters;
      const [member] = first?.members ?? [];
      assert.ok(first && member);
      const twice: FamilyClusters = {
        ...clusters,
        clusters: [
          ...clusters.clusters,
          {
            name: 'twice',
            members: [member],
            writes: family.underRo.has(member) ? [] : [member],
          },
        ],
      };
      assert.equal(
        failureOf(() => checkClusters(family, twice)),
        `${member} is in two places: the cluster ${first.name} and the cluster twice`,
      );
      assert.equal(
        failureOf(() =>
          checkClusters(family, {
            ...clusters,
            alone: [...clusters.alone, member],
          }),
        ),
        `${member} is in two places: the cluster ${first.name} and the tools alone`,
      );
    });

    it(`${name}: a name the family has not is refused`, () => {
      assert.equal(
        failureOf(() =>
          checkClusters(family, {
            ...clusters,
            alone: [...clusters.alone, 'NoSuchTool'],
          }),
        ),
        `the tools alone names NoSuchTool, which ${name} has not`,
      );
    });

    it(`${name}: the writes of a cluster are what the set ro leaves out`, () => {
      const [first, ...others] = clusters.clusters;
      const [write] = first?.writes ?? [];
      const read = first?.members.find(
        (member) => first.writes?.includes(member) === false,
      );
      assert.ok(first && write && read);
      const faults = failureOf(() =>
        checkClusters(family, {
          ...clusters,
          clusters: [
            {
              ...first,
              writes: [
                ...(first.writes ?? []).filter((each) => each !== write),
                read,
              ],
            },
            ...others,
          ],
        }),
      );
      assert.ok(
        faults.includes(
          `the cluster ${first.name} has not ${write} among its writes, and the set ro does not serve it`,
        ),
        faults,
      );
      assert.ok(
        faults.includes(
          `the cluster ${first.name} has ${read} among its writes, and the set ro serves it`,
        ),
        faults,
      );
    });
  }
});

describe('making a profile', () => {
  it('a call brings its cluster whole, on compact by tool and value', () => {
    assert.deepEqual(
      madeOf(CORE, 'development', [
        { tool: 'UpdateClass', args: { class_name: 'ZCL_DEMO' } },
        { tool: 'GetProgram', args: { program_name: 'ZDEMO' } },
      ]),
      ['CheckClass', 'GetProgram', 'UpdateClass'],
    );
    assert.deepEqual(
      madeOf(COMPACT, 'development', [
        {
          tool: 'HandlerUpdate',
          args: { object_type: 'DDL', ddl_name: 'ZI_DEMO' },
        },
        {
          tool: 'HandlerSystem',
          args: { action: 'search_object', object_name: 'Z*' },
        },
      ]),
      [
        'HandlerActivate.DDL',
        'HandlerCheckRun.DDL',
        'HandlerLock.DDL',
        'HandlerSystem.search_object',
        'HandlerUpdate.DDL',
      ],
    );
  });

  it('analysis and support leave the writing part of a cluster out', () => {
    for (const group of ['analysis', 'support'] as const) {
      assert.deepEqual(
        madeOf(COMPACT, group, [
          {
            tool: 'HandlerCheckRun',
            args: { object_type: 'CLASS', object_name: 'ZCL_DEMO' },
          },
        ]),
        ['HandlerCheckRun.CLASS'],
        group,
      );
    }
  });

  it('a call its profile must not grant is refused', () => {
    assert.equal(
      failureOf(() =>
        madeOf(CORE, 'support', [
          { tool: 'DeleteClass', args: { class_name: 'ZCL_DEMO' } },
        ]),
      ),
      'the use case a-test-goal calls DeleteClass, which support does not grant: it changes no development object',
    );
    // A run changes no object, and is no read.
    const run: UseCaseCall = {
      tool: 'RunAbapUnit',
      args: { class_name: 'ZCL_DEMO' },
    };
    assert.ok(madeOf(CORE, 'support', [run]).includes('RunAbapUnit'));
    assert.equal(
      failureOf(() => madeOf(CORE, 'analysis', [run])),
      'the use case a-test-goal calls RunAbapUnit, which analysis does not grant: it only reads',
    );
  });

  it('a read whose cluster brings a tool that is no read is refused for analysis', () => {
    const reading = [...CORE.family.reads].find((member) =>
      CORE.clusters.clusters.some(
        ({ members, writes }) =>
          members.includes(member) &&
          members.some(
            (other) =>
              !CORE.family.reads.has(other) && writes?.includes(other) !== true,
          ),
      ),
    );
    assert.ok(reading);
    const refused = failureOf(() =>
      madeOf(CORE, 'analysis', [{ tool: reading, args: {} }]),
    );
    assert.ok(
      refused.startsWith(
        `the use case a-test-goal calls ${reading}, whose cluster `,
      ),
      refused,
    );
  });

  it('a part of a cluster is refused with the profile, the cluster and the missing members', () => {
    assert.equal(
      failureOf(() =>
        checkWhole(COMPACT.family, COMPACT.clusters, 'development', [
          'HandlerLock.DDL',
          'HandlerCheckRun.DDL',
          'HandlerGet.DDL',
        ]),
      ),
      'the profile development holds a part of the cluster change-ddl (compact, rw); missing: HandlerUpdate.DDL, HandlerActivate.DDL',
    );
    // What `ro` leaves out is the writing part: the rest has to be whole there too.
    assert.equal(
      failureOf(() =>
        checkWhole(CORE.family, CORE.clusters, 'analysis', ['RunATC']),
      ),
      [
        'the profile analysis holds a part of the cluster run-atc (core, rw); missing: GetATCRunStatus, GetATCFindings',
        'the profile analysis holds a part of the cluster run-atc (core, ro); missing: GetATCRunStatus, GetATCFindings',
      ].join('\n'),
    );
    // A lock without its write is no writing part of analysis to leave out.
    checkWhole(COMPACT.family, COMPACT.clusters, 'analysis', [
      'HandlerCheckRun.DDL',
    ]);
  });

  it('a member no use case calls is listed for review, a script’s call counted', () => {
    const atc: UseCaseCall = { tool: 'RunATC', args: {} };
    const useCase = (calls: readonly UseCaseCall[]): UseCase =>
      useCaseOf('analysis', 'core', calls);
    assert.deepEqual(
      uncalledMembers(CORE.family, CORE.clusters, [useCase([atc])]),
      [{ cluster: 'run-atc', members: ['GetATCRunStatus', 'GetATCFindings'] }],
    );
    assert.deepEqual(
      uncalledMembers(CORE.family, CORE.clusters, [
        useCase([atc, { tool: 'GetATCRunStatus', args: {}, inScript: true }]),
      ]),
      [{ cluster: 'run-atc', members: ['GetATCFindings'] }],
    );
  });

  it('a script’s call grants nothing, and has to exist', () => {
    assert.deepEqual(
      madeOf(CORE, 'development', [
        { tool: 'GetClass', args: { class_name: 'ZCL_DEMO' } },
        {
          tool: 'DeleteClass',
          args: { class_name: 'ZCL_DEMO' },
          inScript: true,
        },
      ]),
      ['GetClass'],
    );
    assert.equal(
      failureOf(() =>
        madeOf(CORE, 'development', [
          { tool: 'NoSuchTool', args: {}, inScript: true },
        ]),
      ),
      'the use case a-test-goal calls NoSuchTool, which core has not',
    );
  });

  it('a call to a tool or a value the family has not is refused with the use case', () => {
    for (const { name, family, clusters } of FAMILIES) {
      assert.equal(
        failureOf(() =>
          makeProfiles(family, clusters, [
            useCaseOf('development', name, [{ tool: 'NoSuchTool', args: {} }]),
          ]),
        ),
        `the use case a-test-goal calls NoSuchTool, which ${name} has not`,
      );
    }
    for (const [args, words] of [
      [{ object_type: 'NOTHING' }, '"NOTHING"'],
      [{}, 'missing'],
    ] as const) {
      assert.equal(
        failureOf(() =>
          madeOf(COMPACT, 'analysis', [{ tool: 'HandlerGet', args }]),
        ),
        `the use case a-test-goal calls HandlerGet with object_type ${words}, which compact has not`,
      );
    }
  });

  it('a profile with no use case is not made', () => {
    assert.deepEqual(makeProfiles(CORE.family, CORE.clusters, []), {});
  });
});

describe('what a server picks from the finished lists', () => {
  it('a value its tool does not offer there is left out, the others stay', async () => {
    const set = TOOL_SETS.compact;
    assert.ok(set);
    assert.deepEqual(
      servedTools(await viewOf(set, { denied: ['HandlerGet.CLASS'] }), [
        'HandlerGet.CLASS',
        'HandlerGet.DDL',
        'HandlerGetData',
      ]),
      ['HandlerGet.DDL', 'HandlerGetData'],
    );
  });
});

describe('a development profile under ro', () => {
  const CALLS: Readonly<Record<Family, readonly UseCaseCall[]>> = {
    core: [
      { tool: 'GetClass', args: {} },
      { tool: 'CreateClass', args: {} },
      { tool: 'UpdateClass', args: {} },
      { tool: 'ActivateObjects', args: {} },
      { tool: 'RunAbapUnit', args: {} },
      { tool: 'RunATC', args: {} },
      { tool: 'DebugSetBreakpoints', args: {} },
    ],
    compact: [
      { tool: 'HandlerGet', args: { object_type: 'CLASS' } },
      { tool: 'HandlerCreate', args: { object_type: 'CLASS' } },
      { tool: 'HandlerUpdate', args: { object_type: 'CLASS' } },
      { tool: 'HandlerUnitTestRun', args: {} },
      { tool: 'HandlerSystem', args: { action: 'atc_run' } },
      {
        tool: 'HandlerDebugBreakpoints',
        args: { operation: 'setBreakpoints' },
      },
    ],
  };

  for (const of of FAMILIES) {
    it(`${of.name}: keeps unit tests, ATC, the debugger and the reads, and no write`, async () => {
      const tools = madeOf(of, 'development', CALLS[of.name]);
      const rw = TOOL_SETS[of.name];
      const ro = TOOL_SETS[`${of.name}-ro`];
      assert.ok(rw && ro);
      assert.deepEqual(servedTools(await viewOf(rw), tools), tools);
      const under = servedTools(await viewOf(ro), tools);
      const writes = of.clusters.clusters.flatMap(
        (cluster) => cluster.writes ?? [],
      );
      const creates =
        of.name === 'core' ? 'CreateClass' : 'HandlerCreate.CLASS';
      assert.ok(tools.includes(creates));
      assert.deepEqual(
        tools.filter((tool) => !under.includes(tool)),
        tools.filter((tool) => writes.includes(tool) || tool === creates),
      );
      for (const kept of of.name === 'core'
        ? [
            'GetClass',
            'CheckClass',
            'RunAbapUnit',
            'GetUnitTestResult',
            'RunATC',
            'GetATCFindings',
            'DebugStartListener',
            'DebugGetVariables',
            'DebugStep',
          ]
        : [
            'HandlerGet.CLASS',
            'HandlerCheckRun.CLASS',
            'HandlerUnitTestRun',
            'HandlerUnitTestResult',
            'HandlerSystem.atc_run',
            'HandlerSystem.atc_findings',
            'HandlerDebugSession.listen',
            'HandlerDebugMaintain.getVariables',
            'HandlerDebugStep.stepInto',
          ]) {
        assert.ok(under.includes(kept), kept);
      }
    });
  }
});
