/**
 * The profiles, declared or made from use cases and clusters (`src/makeProfiles.ts`):
 * the committed lists are what the sources make, every tool of both families
 * has its place in the clusters, every example call fits its tool's
 * registered schema, and each rule of the making refuses what breaks it.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  COMPACT_ACTIVATE_ROUTES,
  VERSIONED_KINDS,
} from '@mcp-abap-adt/lib/compact-shared';
import { toolFields } from '@mcp-abap-adt/lib/embeddable';
import { toolFamily } from '../../../scripts/lib/toolFamilies';
import { silentLogger } from '../../../src/__tests__/helpers/lowToCompact';
import { setSystemContext } from '../../../src/__tests__/helpers/processSystemContext';
import { recordingConnection } from '../../../src/__tests__/helpers/recordingConnection';
import { registryOf } from '../../../src/__tests__/helpers/tinySets';
import { toolAccess } from '../../../src/lib/access/toolAccess';
import {
  profileOffers,
  toolProfileOf,
} from '../../../src/lib/access/toolProfile';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { resourceHandlersGroupOf } from '../../../src/lib/compact/resourceTools';
import {
  argumentsRefusalOf,
  type ToolDefinition,
} from '../../../src/lib/handlers/interfaces';
import { noConnectionContext } from '../../../src/lib/handlers/registry/expositionRegistry';
import { declareSystemKind } from '../../../src/lib/systemKind';
import { familyOf } from '../../../src/lib/toolSet';
import { COMPACT_CLUSTERS } from '../clusters/compact';
import { CORE_CLUSTERS } from '../clusters/core';
import type { FamilyClusters } from '../clusters/types';
import { COMPACT_PROFILES, type CompactGrant } from '../compactProfiles';
import {
  checkCalls,
  checkClusters,
  checkWhole,
  type Family,
  grantOf,
  makeProfile,
  makeProfiles,
  uncalledMembers,
} from '../makeProfiles';
import { USE_CASE_PROFILES, type UseCaseProfile } from '../profileNames';
import { PROFILE_PIECES } from '../profilePieces';
import { type ProfileTools, servedTools, shippedProfiles } from '../profiles';
import { descriptionOf } from '../render';
import { SHIPPED_USE_CASES } from '../useCases';
import type { UseCase, UseCaseCall } from '../useCases/types';
import { isPlaceholder, VALUES, withTexts } from './placeholders';
import { compactSet, TOOL_SETS, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
  setSystemContext({ responsible: undefined });
});

const SYSTEM_KINDS = ['onprem', 'cloud'] as const;

const DEVELOPMENT = SHIPPED_USE_CASES.filter(
  ({ group }) => group === 'development',
);

const SUPPORT = SHIPPED_USE_CASES.filter(({ group }) => group === 'support');

const DEBUG = SHIPPED_USE_CASES.filter(({ group }) => group === 'debug');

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
    arguments: [],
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

/** What `definition` refuses of `call`, on each kind of system the call is for. */
function argumentFaults(
  useCase: UseCase,
  { tool, args, system }: UseCaseCall,
  definition: ToolDefinition | undefined,
): readonly string[] {
  assert.ok(definition, `${useCase.name}: ${tool}`);
  const systems = system === undefined ? SYSTEM_KINDS : [system];
  return systems.flatMap((variant) => {
    const refusal = argumentsRefusalOf(definition, { ...args }, variant);
    return refusal === undefined
      ? []
      : [
          `${useCase.name}: ${tool} on ${variant} ${JSON.stringify(args)}: ${JSON.stringify(refusal)}`,
        ];
  });
}

/** The HandlerRead type of a version kind (`enhancement` reads as an implementation). */
const readTypeOf = (kind: string): string =>
  kind === 'enhancement' ? 'ENHANCEMENT_IMPLEMENTATION' : kind.toUpperCase();

/** A read of a table: what a compact profile that activates needs to read the run's result. */
const READ_TABLE: UseCaseCall = {
  tool: 'HandlerRead',
  args: { object_type: 'TABLE', object_name: 'ZDEMO_TAB' },
};

/** What reads an activation run's result: a profile that activates holds it. */
const RESULTS: UseCaseCall = {
  tool: 'HandlerWrite',
  args: { action: 'activation_results', run_id: 'RUN1' },
};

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
    it(`${name}: are what the tables, the use cases and the clusters make`, () => {
      assert.deepEqual(
        PROFILE_PIECES[name],
        makeProfiles(family, clusters, SHIPPED_USE_CASES),
        REGENERATE,
      );
    });
  }
});

describe('the shipped use cases', () => {
  it('are those of each profile, each with a name of its own and calls on both families', () => {
    for (const [profile, names] of [
      [
        'read-code',
        [
          'explain-development',
          'write-specification',
          'find-business-rule',
          'find-enhancements',
          'find-authorization-checks',
        ],
      ],
      [
        'model',
        ['trace-field', 'find-reusable-api', 'package-overview', 'check-data'],
      ],
      ['changes', ['examine-change']],
      ['quality', ['check-quality']],
      ['debug', ['debug-program']],
    ] as const) {
      assert.deepEqual(
        SHIPPED_USE_CASES.filter(({ group }) => group === profile).map(
          ({ name }) => name,
        ),
        names,
        profile,
      );
    }
    assert.deepEqual(
      DEVELOPMENT.map(({ name }) => name),
      [
        'write-code',
        'build-alv-report',
        'implement-badi',
        'modify-standard',
        'build-pdf-form',
        'change-sapscript-form',
        'user-exit',
        'build-data-model',
        'build-service',
        'test-code',
        'fix-findings',
        'prepare-transport',
        'restore-version',
        'delete-objects',
        'use-abapgit',
      ],
    );
    assert.deepEqual(
      SUPPORT.map(({ name }) => name),
      [
        'analyze-dump',
        'analyze-execution',
        'analyze-failing-request',
        'find-message-origin',
        'find-missing-authorization',
      ],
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
    for (const [served, transport] of [name, `${name}-ro`].flatMap((set) =>
      (['stdio', 'http'] as const).map((each) => [set, each] as const),
    )) {
      it(`${served}, ${transport}: every call's arguments pass its tool's registered schema on each kind of system it is for`, () => {
        const set = TOOL_SETS[served];
        assert.ok(set);
        const definitions = new Map<string, ToolDefinition>();
        for (const group of [
          ...registryOf(set, transport, { dataTools: true }).getHandlerGroups(),
          // The server adds them beside its set.
          resourceHandlersGroupOf(familyOf(set), noConnectionContext()),
        ]) {
          for (const { toolDefinition } of group.getHandlers()) {
            definitions.set(toolDefinition.name, toolDefinition);
          }
        }
        assert.deepEqual(
          SHIPPED_USE_CASES.filter(
            // The set ro serves every profile but development whole; the
            // user's own work changes nothing in the system.
            ({ group }) => served === name || group !== 'development',
          ).flatMap((useCase) =>
            useCase[name].flatMap((call) =>
              argumentFaults(useCase, call, definitions.get(call.tool)),
            ),
          ),
          [],
        );
        // A call only one kind of system takes is refused where it does not say so.
        const history: UseCaseCall =
          name === 'core'
            ? {
                tool: 'GetObjectVersions',
                args: { object_type: 'include', object_name: 'ZDEMO_F01' },
              }
            : {
                tool: 'HandlerRead',
                args: {
                  part: 'versions',
                  object_type: 'INCLUDE',
                  object_name: 'ZDEMO_F01',
                },
              };
        const definition = definitions.get(history.tool);
        const useCase = useCaseOf('changes', name, [history]);
        const [fault, ...more] = argumentFaults(useCase, history, definition);
        assert.deepEqual(more, []);
        assert.ok(
          fault?.startsWith(`a-test-goal: ${history.tool} on cloud`),
          fault,
        );
        assert.deepEqual(
          argumentFaults(useCase, { ...history, system: 'onprem' }, definition),
          [],
        );
      });
    }
  }

  /** What its server gives a call beside the connection: the debugger, the held locks, the batches, abapGit's admission, the resource store and the script runs. */
  const beside = (tool: string, args: UseCaseCall['args']): boolean =>
    tool.endsWith('Resource') ||
    tool === 'WriteScript' ||
    tool === 'RunScript' ||
    tool === 'HandlerScript' ||
    tool.includes('Debug') ||
    tool.includes('ReadEnvelope') ||
    tool === 'HandlerBatch' ||
    tool.includes('AbapGit') ||
    (tool === 'HandlerWrite' &&
      (args.action === 'lock' || args.action === 'unlock'));

  /** `args` with each placeholder filled, a lock handle and a stored URI with one of its form. */
  const filled = (args: UseCaseCall['args']) =>
    withTexts(args, (text) => {
      if (!isPlaceholder(text)) return text;
      if (text.startsWith('<lock_handle')) return 'A'.repeat(40);
      if (text.startsWith('<uri ')) return 'mcp-abap://script/s/a.js';
      const value = VALUES.get(text);
      assert.ok(value !== undefined, `no value for ${text}`);
      return value;
    });

  /**
   * What only an answer of this server or of SAP gives: a lock it holds, a
   * part's place and hash. A call that needs one may be refused before a request is sent.
   */
  const answeredOnly = (args: UseCaseCall['args']): boolean => {
    let found = false;
    withTexts(args, (text) => {
      found ||=
        text.startsWith('<lock_handle') ||
        text.startsWith('<ref ') ||
        text.startsWith('<source_hash ');
      return text;
    });
    return found;
  };

  /** The tools of those calls, per family: no other call goes unsent, and these say why in `answeredOnly`. */
  const UNSENT = {
    core: ['GetSourcePart', 'UpdateSourcePart'],
    compact: ['HandlerWrite'],
  } as const;

  for (const { name } of FAMILIES) {
    it(`${name}: every call is sent to the system, each object by its own name`, async () => {
      setSystemContext({ responsible: 'DEVELOPER' });
      const set = TOOL_SETS[name];
      assert.ok(set);
      const entries = new Map(
        registryOf(set, 'http', { dataTools: true })
          .getHandlerGroups()
          .flatMap((group) => group.getHandlers())
          .map((entry) => [entry.toolDefinition.name, entry] as const),
      );
      const faults: string[] = [];
      const unsent = new Set<string>();
      let sent = 0;
      for (const useCase of SHIPPED_USE_CASES) {
        for (const { tool, args, system } of useCase[name]) {
          if (beside(tool, args)) continue;
          const connection = recordingConnection();
          declareSystemKind(connection, system ?? 'onprem');
          const entry = entries.get(tool);
          assert.ok(entry, tool);
          await entry
            .call({ connection, logger: silentLogger }, filled(args))
            .catch(() => undefined);
          const asked = connection.requests.map((request) =>
            decodeURIComponent(
              `${request.url} ${JSON.stringify(request.params ?? null)}`,
            ),
          );
          if (asked.length === 0 && answeredOnly(args)) {
            unsent.add(tool);
          } else if (
            asked.length === 0 ||
            asked.some((each) => each.includes('|'))
          ) {
            faults.push(
              `${useCase.name}: ${tool} ${JSON.stringify(args)}: ${asked.join('; ')}`,
            );
          }
          sent += asked.length;
        }
      }
      assert.deepEqual(faults, []);
      assert.deepEqual([...unsent].sort(), UNSENT[name]);
      assert.ok(sent > 100, `${sent} requests`);
    });
  }

  it('state what their prompts take: each argument once, one at least, none of `oneOf` required', () => {
    for (const { name, arguments: taken, oneOf } of SHIPPED_USE_CASES) {
      const names = taken.map((argument) => argument.name);
      assert.ok(names.length > 0, name);
      assert.equal(new Set(names).size, names.length, name);
      for (const { description } of taken) assert.ok(description.length > 0);
      const required = taken.filter((argument) => argument.required);
      // A prompt with nothing given would have no goal.
      assert.ok(required.length > 0 || (oneOf?.length ?? 0) > 1, name);
      for (const each of oneOf ?? []) {
        assert.ok(names.includes(each), `${name}: ${each}`);
        assert.ok(
          required.every((argument) => argument.name !== each),
          `${name}: ${each}`,
        );
      }
    }
  });

  it('call a tool once, and again on compact only with a value of its own', () => {
    for (const { name: family, family: tools } of FAMILIES) {
      for (const useCase of SHIPPED_USE_CASES) {
        // HandlerTest grants its syntax check whole; a check of another
        // type is a call of its own, as the per-type grant once made it.
        // HandlerWrite's update names what it writes beside its type: the
        // part edits (`part`) and a class's local include (`include`), once
        // tools and types of their own.
        const grants = useCase[family].map((call) => {
          const grant = grantOf(tools, useCase, call);
          return [
            grant === 'HandlerTest.syntax'
              ? `${grant}.${String(call.args.object_type)}`
              : grant,
            ...(call.tool === 'HandlerWrite'
              ? [call.args.part, call.args.include]
              : []),
            // HandlerRead grants a type: its parts, a class's include and an
            // outline's list, once tools of their own (HandlerGetPartial,
            // the LOCAL_* types), name the call beside it.
            ...(call.tool === 'HandlerRead'
              ? [call.args.part, call.args.include, call.args.list]
              : []),
          ].join(' ');
        });
        assert.equal(
          new Set(grants).size,
          grants.length,
          `${family}: ${useCase.name}`,
        );
      }
    }
  });
});

describe('what an example and a narrowed schema say to the model', () => {
  it('every example that reads a dump asks for the formatted view', () => {
    // Compact reads a dump with HandlerFeed's view of its dump_id; a Gateway
    // error's view, by its detailUri, has no dump view.
    const readers = {
      core: (tool: string) => tool === 'RuntimeGetDumpById',
      compact: (tool: string, args: Readonly<Record<string, unknown>>) =>
        tool === 'HandlerFeed' &&
        args.action === 'view' &&
        typeof args.link === 'string' &&
        args.link.includes('dump_id'),
    };
    const viewOf = {
      core: (args: Readonly<Record<string, unknown>>) => args.view,
      compact: (args: Readonly<Record<string, unknown>>) => args.dump_view,
    };
    for (const { name } of FAMILIES) {
      const read = SHIPPED_USE_CASES.flatMap((useCase) =>
        useCase[name].filter(({ tool, args }) => readers[name](tool, args)),
      );
      assert.ok(read.length > 0, name);
      for (const { args } of read) {
        assert.equal(viewOf[name](args), 'formatted', name);
      }
    }
  });

  it('under a profile HandlerDebug still says that the code to catch is started apart', async () => {
    const full = await viewOf(compactSet);
    for (const profile of ['development', 'debug']) {
      const grants = shippedProfiles(full).get(profile);
      assert.ok(grants);
      const { modelTools } = await viewOf(compactSet, {
        profile: toolProfileOf(profile, grants, 'test'),
      });
      const tool = modelTools.get('HandlerDebug');
      assert.ok(tool, profile);
      assert.ok(
        !toolFields(tool).values('action').includes('start'),
        'the schema is narrowed',
      );
      const hold = descriptionOf(tool.inputSchema, 'hold_seconds');
      assert.ok(
        hold?.includes(
          'Start the code to catch by a call of its own while the listen holds.',
        ),
        `${profile}: ${hold}`,
      );
    }
  });
});

describe('what a profile holds on one family it holds on the other', () => {
  const grantsOf = (
    family: Family,
    group: UseCaseProfile,
  ): readonly string[] => {
    const made = PROFILE_PIECES[family][group];
    assert.ok(made, group);
    return made;
  };

  it('a profile with the version history on core has it on compact for every kind', () => {
    for (const group of ['changes', 'development'] as const) {
      assert.ok(grantsOf('core', group).includes('GetObjectVersions'), group);
      assert.deepEqual(
        VERSIONED_KINDS.onprem.filter(
          (kind) =>
            !grantsOf('compact', group).some((grant) =>
              [
                `HandlerRead.${readTypeOf(kind)}`,
                `HandlerRead.${readTypeOf(kind)}.versions`,
              ].includes(grant),
            ),
        ),
        [],
        group,
      );
    }
  });

  it('the main programs of an include, the objects of a package, the keyword documentation and type groups are read', () => {
    for (const [group, core, compact] of [
      [
        'read-code',
        [
          'GetMainPrograms',
          'GetPackageTree',
          'GetAbapKeywordDocumentation',
          'GetTypeGroup',
        ],
        [
          // The declared code profile grants an include's parts.
          'HandlerRead.INCLUDE.main_programs',
          'HandlerSearch.package_tree',
          'HandlerSearch.keyword_documentation',
          'HandlerRead.TYPE_GROUP.source',
        ],
      ],
      [
        'development',
        [
          'GetMainPrograms',
          'GetPackageTree',
          'GetAbapKeywordDocumentation',
          'GetTypeGroup',
        ],
        [
          'HandlerRead.INCLUDE',
          'HandlerRead.PACKAGE',
          'HandlerSearch.keyword_documentation',
          'HandlerRead.TYPE_GROUP',
          'HandlerSearch.package_tree',
          'HandlerWrite.update.CDS_UNIT_TEST',
        ],
      ],
    ] as const) {
      for (const [family, expected] of [
        ['core', core],
        ['compact', compact],
      ] as const) {
        const made = grantsOf(family, group);
        assert.deepEqual(
          expected.filter((grant) => !made.includes(grant)),
          [],
          `${family}: ${group}`,
        );
      }
    }
  });

  it('a listener is taken over wherever one is started', () => {
    assert.deepEqual(
      USE_CASE_PROFILES.filter((group) =>
        grantsOf('core', group).includes('DebugTakeOverListener'),
      ),
      ['debug', 'development'],
    );
  });

  it('a package is created, changed and deleted in development alone; what reads the checks checks it', () => {
    const CHANGES = {
      core: ['CreatePackage', 'DeletePackage', 'UpdatePackage'],
      compact: [
        'HandlerWrite.activate.PACKAGE',
        'HandlerWrite.create.PACKAGE',
        'HandlerWrite.delete.PACKAGE',
        'HandlerWrite.delete_check.PACKAGE',
        'HandlerWrite.lock.PACKAGE',
        'HandlerWrite.unlock.PACKAGE',
        'HandlerWrite.update.PACKAGE',
      ],
    } as const;
    for (const family of ['core', 'compact'] as const) {
      const read = family === 'core' ? 'GetPackage' : 'HandlerRead.PACKAGE';
      assert.ok(grantsOf(family, 'development').includes(read), family);
      for (const group of USE_CASE_PROFILES) {
        assert.deepEqual(
          grantsOf(family, group)
            .filter(
              (grant) =>
                grant !== read &&
                (grant.endsWith('.PACKAGE') ||
                  /^(Create|Update|Activate|Delete)Package$/.test(grant)),
            )
            .sort(),
          group === 'development' ? CHANGES[family] : [],
          `${family}: ${group}`,
        );
        // Compact's syntax check takes a package, so core's does there too.
        assert.equal(
          grantsOf(family, group).includes(
            family === 'core' ? 'CheckPackage' : 'HandlerTest.syntax',
          ),
          ['changes', 'quality', 'development'].includes(group),
          `${family}: ${group}`,
        );
      }
    }
  });

  it('a failure is followed where it leads, a text to its element, a structure to its appends, a run to a line', () => {
    const DEBUG = {
      core: ['DebugListBreakpoints', 'DebugStepToLine', 'DebugSetSettings'],
      compact: [
        'HandlerDebug.list_breakpoints',
        'HandlerDebug.step_run_to_line',
        'HandlerDebug.set_debugger_settings',
        'HandlerDebug.terminate_debugger',
      ],
    };
    const EXPECTED = {
      'read-code': {
        core: [
          'GetLocalDefinitions',
          'GetLocalMacros',
          'GetInterface',
          'GetFunctionGroup',
          'GetMainPrograms',
          'GetTypeGroup',
          'GetAbapKeywordDocumentation',
          'GetPackageTree',
          'GetTextElements',
          'GetLocalTestClass',
          'GetMessageClass',
        ],
        compact: [
          'HandlerRead.CLASS.source',
          'HandlerRead.INTERFACE.source',
          'HandlerRead.FUNCTION_GROUP.source',
          'HandlerRead.TYPE_GROUP.source',
          'HandlerSearch.keyword_documentation',
          'HandlerSearch.package_tree',
          'HandlerRead.PROGRAM_TEXT_ELEMENTS',
          'HandlerRead.CLASS_TEXT_ELEMENTS',
          'HandlerRead.FUNCTION_GROUP_TEXT_ELEMENTS',
          'HandlerRead.MESSAGE_CLASS',
        ],
      },
      model: {
        core: [
          'GetTable',
          'GetStructure',
          'GetTableType',
          'GetDataElement',
          'GetDomain',
          'GetPackage',
          'GetStructuresList',
        ],
        compact: [
          'HandlerRead.TABLE.source',
          'HandlerRead.STRUCTURE.source',
          'HandlerRead.TABLE_TYPE.metadata',
          'HandlerRead.DATA_ELEMENT.metadata',
          'HandlerRead.DOMAIN.metadata',
          'HandlerRead.PACKAGE',
          'HandlerSearch.structures',
        ],
      },
      changes: {
        core: ['GetInactiveObjects'],
        compact: ['HandlerSearch.inactive_objects'],
      },
      support: {
        core: ['GetLocalTypes', 'GetTextElements'],
        compact: [
          'HandlerRead.CLASS.source',
          'HandlerRead.PROGRAM_TEXT_ELEMENTS',
          'HandlerRead.CLASS_TEXT_ELEMENTS',
          'HandlerRead.FUNCTION_GROUP_TEXT_ELEMENTS',
        ],
      },
      debug: DEBUG,
      development: {
        core: [
          'RuntimeGetGatewayErrorLog',
          'UpdateFunctionGroup',
          'UpdateMessageClass',
          'UpdateIncludeMetadata',
          'SortAndCompressTransportTask',
          'GetStructuresList',
          'GetLocalTestClass',
          'GetMessageClass',
          ...DEBUG.core,
        ],
        compact: [
          'HandlerWrite.lock.FUNCTION_GROUP',
          'HandlerWrite.unlock.FUNCTION_GROUP',
          'HandlerWrite.update.FUNCTION_GROUP',
          'HandlerWrite.update.MESSAGE_CLASS',
          'HandlerTransport.sort_and_compress',
          'HandlerSearch.structures',
          'HandlerRead.MESSAGE_CLASS',
          ...DEBUG.compact,
        ],
      },
    } as const;
    for (const group of [
      'read-code',
      'model',
      'changes',
      'support',
      'debug',
      'development',
    ] as const) {
      for (const family of ['core', 'compact'] as const) {
        const made = grantsOf(family, group);
        assert.deepEqual(
          EXPECTED[group][family].filter((grant) => !made.includes(grant)),
          [],
          `${family}: ${group}`,
        );
      }
    }
  });

  it('a run of the tests of a CDS view executes the ones assigned to it', () => {
    const useCase = SHIPPED_USE_CASES.find(({ name }) => name === 'test-code');
    assert.ok(useCase);
    for (const [family, tool, action] of [
      ['core', 'RunAbapUnit', undefined],
      ['compact', 'HandlerRun', 'unit_run'],
    ] as const) {
      const run: UseCaseCall | undefined = useCase[family].find(
        (call) => call.tool === tool && call.args.action === action,
      );
      assert.deepEqual(
        run?.args,
        {
          ...(action === undefined ? {} : { action }),
          target: { kind: 'object', name: 'ZI_DEMO', type: 'DDLS' },
          scope: { foreign_tests: true },
        },
        family,
      );
    }
  });

  it('the test class of a CDS view is one class from its creation to its activation', () => {
    const useCase = SHIPPED_USE_CASES.find(({ name }) => name === 'test-code');
    assert.ok(useCase);
    /** The args of the use case's HandlerWrite `action` call, of `type` where one is named. */
    const of = (action: string, type?: string) =>
      useCase.compact.find(
        (call) =>
          call.tool === 'HandlerWrite' &&
          call.args.action === action &&
          (type === undefined || call.args.object_type === type),
      )?.args;
    const name = of('create', 'CDS_UNIT_TEST')?.object_name;
    assert.equal(name, 'ZCL_DEMO_TEST');
    assert.equal(of('lock', 'CLASS')?.object_name, name);
    const written = of('update', 'CDS_UNIT_TEST');
    assert.equal(written?.object_name, name);
    assert.equal(written?.lock_handle, '<lock_handle>');
    assert.deepEqual(of('activate')?.objects, [
      { object_name: name, object_adt_type: 'CLAS/OC' },
      { object_name: 'ZCL_DEMO', object_adt_type: 'CLAS/OC' },
    ]);
  });

  it('the source of an enhancement is read on premise alone: cloud leaves it out of every profile', async () => {
    for (const [name, grant] of [
      ['core', 'GetEnhancementImpl'],
      ['compact', 'HandlerRead.ENHANCEMENT_IMPLEMENTATION.source'],
    ] as const) {
      const set = TOOL_SETS[name];
      assert.ok(set);
      for (const group of ['read-code', 'development'] as const) {
        assert.ok(grantsOf(name, group).includes(grant), group);
        for (const systemType of SYSTEM_KINDS) {
          const allow = shippedProfiles(await viewOf(set, { systemType })).get(
            group,
          )?.allow;
          assert.equal(
            allow?.includes(grant),
            systemType === 'onprem',
            `${name}: ${group} on ${systemType}`,
          );
        }
      }
    }
  });

  it('leftover sessions stay out', () => {
    for (const family of ['core', 'compact'] as const) {
      for (const group of USE_CASE_PROFILES) {
        assert.deepEqual(
          grantsOf(family, group).filter((grant) => grant.includes('Leftover')),
          [],
          `${family}: ${group}`,
        );
      }
    }
  });
});

describe('the use cases of development', () => {
  /** The grants its use cases call in the family, a script's calls apart. */
  const called = (
    { name, family }: (typeof FAMILIES)[number],
    useCase: UseCase,
  ): ReadonlySet<string> =>
    new Set(
      useCase[name]
        .filter(({ inScript }) => inScript !== true)
        .map((call) => grantOf(family, useCase, call)),
    );
  const profileOf = (name: Family): readonly string[] => {
    const made = PROFILE_PIECES[name].development;
    assert.ok(made);
    return made;
  };

  it('writing code, building a data model and a service are asked for in words, the object and the package as wished', () => {
    for (const { name, arguments: taken } of DEVELOPMENT.filter(({ name }) =>
      ['write-code', 'build-data-model', 'build-service'].includes(name),
    )) {
      assert.deepEqual(
        taken.map((argument) => [argument.name, argument.required]),
        [
          ['request', true],
          ['object', false],
          ['package', false],
        ],
        name,
      );
    }
  });

  it('abapGit goes by script, and no other use case grants its writes', () => {
    for (const useCase of DEVELOPMENT) {
      const byScript = useCase.name === 'use-abapgit';
      for (const { name } of FAMILIES) {
        if (byScript) {
          assert.ok(
            useCase[name].every(({ inScript }) => inScript === true),
            `${name}: ${useCase.name}`,
          );
        }
      }
    }
    for (const { name } of FAMILIES) {
      assert.deepEqual(
        profileOf(name).filter((grant) => grant.includes('AbapGit')),
        [],
        name,
      );
    }
  });

  for (const of of FAMILIES) {
    const core = of.name === 'core';

    it(`${of.name}: what runs the code written has the debugger beside it`, () => {
      const [runs, debug] = core
        ? [
            ['RuntimeRunClass', 'RunAbapUnit'],
            ['DebugStartListener', 'DebugGetVariables', 'DebugStep'],
          ]
        : [
            ['HandlerRun.run', 'HandlerRun.unit_run'],
            [
              'HandlerDebug.listen',
              'HandlerDebug.get_variables',
              'HandlerDebug.step_over',
            ],
          ];
      const running = DEVELOPMENT.filter((useCase) => {
        const grants = called(of, useCase);
        return runs.some((run) => grants.has(run));
      });
      assert.ok(running.length > 0);
      for (const useCase of running) {
        const grants = called(of, useCase);
        for (const tool of debug) {
          assert.ok(grants.has(tool), `${useCase.name}: ${tool}`);
        }
      }
    });

    it(`${of.name}: what it changes it reads, by the same kind`, () => {
      const made = profileOf(of.name);
      const reads = made.flatMap((grant) => {
        // The test class of a CDS view is read as a class's local test class is.
        if (grant === 'HandlerWrite.update.CDS_UNIT_TEST') {
          return ['HandlerRead.CLASS'];
        }
        // The metadata of an include is a part of its read.
        if (grant === 'UpdateIncludeMetadata') return ['GetInclude'];
        if (grant.startsWith('HandlerWrite.update.')) {
          return [grant.replace('HandlerWrite.update', 'HandlerRead')];
        }
        return grant.startsWith('Update')
          ? [grant.replace('Update', 'Get')]
          : [];
      });
      assert.ok(reads.length > 20);
      assert.deepEqual(
        reads.filter((read) => !made.includes(read)),
        [],
      );
    });

    it(`${of.name}: holds what its clusters missed`, () => {
      const made = profileOf(of.name);
      assert.deepEqual(
        (core
          ? [
              'CheckMetadataExtension',
              'CheckTableType',
              'CheckDataElement',
              'CheckDomain',
              'DebugDeleteBreakpoint',
            ]
          : [
              'HandlerWrite.update.CLASS',
              'HandlerWrite.update.INTERFACE',
              'HandlerWrite.update.FUNCTION_MODULE',
              'HandlerTest.syntax',
              'HandlerWrite.activate.BEHAVIOR_IMPLEMENTATION',
            ]
        ).filter((grant) => !made.includes(grant)),
        [],
      );
    });

    it(`${of.name}: under ro it reads, runs, tests, checks and debugs, and locks nothing`, async () => {
      const ro = TOOL_SETS[`${of.name}-ro`];
      assert.ok(ro);
      for (const transport of ['stdio', 'http'] as const) {
        const under = servedTools(
          await viewOf(ro, { transport }),
          profileOf(of.name),
        );
        assert.deepEqual(
          under.filter((grant) => !of.family.underRo.has(grant)),
          [],
        );
        assert.deepEqual(
          under.filter(
            (grant) =>
              grant.startsWith('HandlerWrite.lock.') ||
              grant.startsWith('HandlerWrite.unlock.'),
          ),
          [],
        );
        for (const kept of core
          ? [
              'GetClass',
              'RuntimeRunClass',
              'RunAbapUnit',
              'GetUnitTestResult',
              'RunATC',
              'GetATCFindings',
              'DebugStartListener',
              'DebugStop',
            ]
          : [
              'HandlerRead.CLASS',
              'HandlerRun.run',
              'HandlerRun.unit_run',
              'HandlerTest.unit_result',
              'HandlerRun.atc_run',
              'HandlerTest.atc_findings',
              'HandlerDebug.listen',
              'HandlerDebug.end',
            ]) {
          assert.ok(under.includes(kept), `${transport}: ${kept}`);
        }
      }
    });
  }

  it('compact: a use case that activates, by its own call or by what its write brings, reads the result of the run', () => {
    let activating = 0;
    for (const useCase of DEVELOPMENT) {
      const { name, compact } = useCase;
      const called = compact
        .filter(({ inScript }) => inScript !== true)
        .map((call) => grantOf(COMPACT.family, useCase, call));
      const held = COMPACT.clusters.clusters
        .filter(({ members }) => members.some((each) => called.includes(each)))
        .flatMap(({ members }) => members);
      if (
        ![...called, ...held].some((each) =>
          each.startsWith('HandlerWrite.activate'),
        )
      ) {
        continue;
      }
      activating += 1;
      assert.ok(
        compact.some(
          ({ tool, args }) =>
            tool === 'HandlerWrite' && args.action === 'activation_results',
        ),
        name,
      );
    }
    assert.ok(activating >= 4);
  });
});

describe('the use cases of support', () => {
  it('take what the fault is known by, and the purpose where the task alone is no goal', () => {
    assert.deepEqual(
      SUPPORT.map(({ name, arguments: taken }) => [
        name,
        taken.filter(({ required }) => required).map((each) => each.name),
        taken.some((each) => each.name === 'purpose'),
      ]),
      [
        ['analyze-dump', ['dump'], true],
        ['analyze-execution', ['purpose'], true],
        ['analyze-failing-request', ['service'], true],
        ['find-message-origin', ['message'], true],
        ['find-missing-authorization', ['object'], false],
      ],
    );
  });

  for (const { name, clusters, family } of FAMILIES) {
    const core = name === 'core';
    const grants = new Set(PROFILE_PIECES[name].support);
    const debugs = new Set(PROFILE_PIECES[name].debug);

    it(`${name}: every one leads to the debugger, whose profile alone interferes with a run`, () => {
      const stop = core ? 'DebugStartListener' : 'HandlerDebug.listen';
      for (const useCase of SUPPORT) {
        assert.ok(
          useCase[name].some(
            (call) =>
              grantOf(family, useCase, call) === stop &&
              call.profile === 'debug',
          ),
          useCase.name,
        );
      }
      for (const member of clusters.debugOnly) {
        assert.deepEqual(
          USE_CASE_PROFILES.filter((profile) =>
            PROFILE_PIECES[name][profile]?.includes(member),
          ),
          ['debug'],
          member,
        );
      }
    });

    it(`${name}: memory and AMDP go by script, named and not granted`, () => {
      const scripted = [...SUPPORT, ...DEBUG].flatMap((useCase) =>
        useCase[name]
          .filter(({ inScript }) => inScript === true)
          .map((call) => grantOf(family, useCase, call)),
      );
      for (const member of core
        ? ['MemorySnapshotDelta', 'AmdpDebugGetTable']
        : [
            'HandlerDebug.create_memory_snapshot',
            'HandlerDebug.get_data_preview',
          ]) {
        assert.ok(scripted.includes(member), member);
      }
      assert.deepEqual(
        scripted.filter((member) => grants.has(member) || debugs.has(member)),
        [],
      );
    });

    it(`${name}: it runs and traces what it examines, and holds no write`, () => {
      for (const member of core
        ? [
            'RuntimeRunClass',
            'RuntimeRunProgram',
            'RuntimeAnalyzeProfilerTrace',
            'RuntimeGetGatewayErrorLog',
          ]
        : [
            'HandlerRun.schedule',
            'HandlerRun.run',
            'HandlerRead.RUNTIME_PROFILE',
            'HandlerFeed.view',
          ]) {
        assert.ok(grants.has(member), member);
      }
      assert.deepEqual(
        [...grants].filter((member) => !family.underRo.has(member)),
        [],
      );
    });
  }
});

describe('what compact development writes it activates', () => {
  /** The code each kind is activated by beside the ones its name stands for. */
  const BESIDE: Readonly<Record<string, readonly string[]>> = {
    // SAP regenerates the main program when an include of the group changes.
    FUNCTION_INCLUDE: ['FUGR/I', 'FUGR/F'],
    // Written under the lock of the class, the settings under the table's.
    TABLE_SETTINGS: ['TABL/DT'],
  };
  const madeCompactDevelopment = (): readonly string[] => {
    const made = PROFILE_PIECES.compact.development;
    assert.ok(made);
    return made;
  };
  const codes = new Map<string, string>(
    Object.entries(COMPACT_ACTIVATE_ROUTES),
  );

  for (const variant of SYSTEM_KINDS) {
    it(`${variant}: the list with the codes of every kind it locks is taken`, () => {
      const launch = COMPACT.family.launches.find(
        ({ set, systemType }) => set === 'rw' && systemType === variant,
      );
      assert.ok(launch);
      const allow = madeCompactDevelopment().filter((each) =>
        launch.members.has(each),
      );
      const locked = allow
        .filter((each) => each.startsWith('HandlerWrite.lock.'))
        .map((each) => each.slice('HandlerWrite.lock.'.length));
      assert.ok(locked.includes('FUNCTION_INCLUDE'));
      for (const kind of locked) {
        const opened = BESIDE[kind] ?? [codes.get(kind) ?? kind];
        for (const code of opened) {
          assert.ok(
            profileOffers({ allow }, 'HandlerWrite', code),
            `${kind}: ${code}`,
          );
        }
      }
    });

    it(`${variant}: an include of a function group goes out with the main program and the group`, async () => {
      const profile = toolProfileOf(
        'development',
        { allow: madeCompactDevelopment() },
        'a test',
      );
      const entry = toolAccess([], {}, { profile })
        .forModel(
          compactSet.groups(noConnectionContext(), 'stdio', {
            dataTools: true,
          }),
        )
        .flatMap((group) => group.getHandlers())
        .find(({ toolDefinition }) => toolDefinition.name === 'HandlerWrite');
      assert.ok(entry);
      const connection = recordingConnection([
        {
          status: 202,
          headers: { location: '/sap/bc/adt/activation/runs/RUN0001' },
        },
      ]);
      declareSystemKind(connection, variant);
      await entry.call(
        { connection, logger: silentLogger },
        {
          action: 'activate',
          objects: [
            {
              object_name: 'LZDEMOT99',
              object_adt_type: 'FUGR/I',
              parent_name: 'ZDEMO',
            },
            { object_name: 'ZDEMO', object_adt_type: 'FUGR/F' },
            {
              object_name: 'SAPLZDEMO',
              object_adt_type: 'FUGR/I',
              parent_name: 'ZDEMO',
            },
          ],
        },
      );
      const sent = connection.requests.find(({ method }) => method === 'POST');
      const body = String(sent?.data).toLowerCase();
      for (const address of [
        '/functions/groups/zdemo/includes/lzdemot99"',
        '/functions/groups/zdemo/includes/saplzdemo"',
        '/functions/groups/zdemo"',
      ]) {
        assert.ok(body.includes(address), `${address} in ${body}`);
      }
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
      // The first cluster that writes and reads: its read is a member
      // that is none of its writes.
      const at = clusters.clusters.findIndex(
        ({ members, writes }) =>
          (writes?.length ?? 0) > 0 &&
          members.some((member) => writes?.includes(member) === false),
      );
      const first = clusters.clusters[at];
      const others = clusters.clusters.filter((_, index) => index !== at);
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

describe('a cluster on each launch', () => {
  // A cluster cloud serves a part of: a program's deletion, its check alone.
  const program = COMPACT.clusters.clusters.find(
    ({ name }) => name === 'delete-program',
  );
  const withProgram = (
    changed: Partial<(typeof COMPACT_CLUSTERS.clusters)[number]>,
  ): FamilyClusters => ({
    ...COMPACT.clusters,
    clusters: COMPACT.clusters.clusters.map((cluster) =>
      cluster === program ? { ...cluster, ...changed } : cluster,
    ),
  });

  it('is refused where one kind of system serves a part of it and the cluster does not say so', () => {
    assert.ok(program?.onprem);
    const silent = withProgram({ onprem: [] });
    assert.equal(
      failureOf(() => checkClusters(COMPACT.family, silent)),
      `the cluster delete-program is served in part on cloud stdio rw, cloud http rw; missing: ${program.onprem.join(', ')}`,
    );
    // A profile would be left the same part there.
    assert.equal(
      failureOf(() =>
        checkWhole(COMPACT.family, silent, 'development', program.members),
      ),
      `the profile development holds a part of the cluster delete-program of compact on cloud stdio rw, cloud http rw; missing: ${program.onprem.join(', ')}`,
    );
    checkWhole(
      COMPACT.family,
      COMPACT.clusters,
      'development',
      program.members,
    );
  });

  it('is refused where it calls a member on-premise that cloud serves', () => {
    // A program's deletion: cloud serves its deletion check alone.
    const deletion = COMPACT.clusters.clusters.find(
      ({ name }) => name === 'delete-program',
    );
    assert.ok(deletion?.onprem);
    const allOnprem: FamilyClusters = {
      ...COMPACT.clusters,
      clusters: COMPACT.clusters.clusters.map((cluster) =>
        cluster === deletion
          ? { ...cluster, onprem: deletion.members }
          : cluster,
      ),
    };
    assert.equal(
      failureOf(() => checkClusters(COMPACT.family, allOnprem)),
      'the cluster delete-program has HandlerWrite.delete_check.PROGRAM among its onprem, and cloud serves it',
    );
  });

  it('the settings of a table come with its activation', () => {
    assert.deepEqual(
      madeOf(COMPACT, 'development', [
        {
          tool: 'HandlerWrite',
          args: {
            action: 'update',
            object_type: 'TABLE_SETTINGS',
            object_name: 'ZDEMO_TAB',
          },
        },
        READ_TABLE,
        RESULTS,
      ]),
      [
        'HandlerRead.TABLE',
        'HandlerWrite.activate.TABLE',
        'HandlerWrite.activation_results',
        'HandlerWrite.lock.TABLE',
        'HandlerWrite.lock.TABLE_SETTINGS',
        'HandlerWrite.unlock.TABLE',
        'HandlerWrite.unlock.TABLE_SETTINGS',
        'HandlerWrite.update.TABLE',
        'HandlerWrite.update.TABLE_SETTINGS',
      ],
    );
  });
});

describe('a legacy system', () => {
  for (const { name, family } of FAMILIES) {
    it(`${name}: is a launch, serving fewer tools, and a call missing there is no fault`, () => {
      const legacy = family.launches.filter(
        ({ systemType }) => systemType === 'legacy',
      );
      assert.equal(legacy.length, 4);
      const read = name === 'core' ? 'GetClass' : 'HandlerRead.CLASS';
      assert.ok(legacy.every(({ members }) => !members.has(read)));
      checkCalls(family, SHIPPED_USE_CASES);
    });

    it(`${name}: a cluster served in part there is refused`, () => {
      // A resource read, served on every launch: core's tool, compact's action.
      const resource =
        name === 'core' ? 'ReadResource' : 'HandlerResource.read';
      const cluster = { name: 'half', members: [resource] };
      const read = name === 'core' ? 'GetClass' : 'HandlerRead.CLASS';
      assert.equal(
        failureOf(() =>
          checkWhole(
            family,
            {
              clusters: [{ ...cluster, members: [resource, read] }],
              alone: [],
              debugOnly: [],
              runs: [],
            },
            'quality',
            [resource, read],
          ),
        ),
        `the profile quality holds a part of the cluster half of ${name} on legacy stdio rw, legacy http rw, legacy stdio ro, legacy http ro; missing: ${read}`,
      );
    });
  }
});

describe('a call on each launch', () => {
  it('of a reading profile is asked under the set ro too', () => {
    const activate: UseCaseCall = { tool: 'ActivateClass', args: {} };
    assert.equal(
      failureOf(() =>
        checkCalls(CORE.family, [useCaseOf('quality', 'core', [activate])]),
      ),
      'the use case a-test-goal calls ActivateClass, which is not served on onprem stdio ro, cloud stdio ro, onprem http ro, cloud http ro',
    );
    checkCalls(CORE.family, [useCaseOf('development', 'core', [activate])]);
  });

  it('is refused where a kind of system does not serve it and it does not say so', () => {
    const lock: UseCaseCall = {
      tool: 'HandlerWrite',
      args: { action: 'lock', object_type: 'PROGRAM', object_name: 'ZDEMO' },
    };
    const made = (call: UseCaseCall) => () =>
      makeProfiles(COMPACT.family, COMPACT.clusters, [
        useCaseOf('development', 'compact', [call, READ_TABLE]),
      ]);
    assert.equal(
      failureOf(made(lock)),
      'the use case a-test-goal calls HandlerWrite.lock.PROGRAM, which is not served on cloud stdio rw, cloud http rw',
    );
    assert.ok(made({ ...lock, system: 'onprem' })());
  });
});

describe('the declared compact profiles', () => {
  /** A grant of the form compact names, of a tool compact has not. */
  const NOTHING: CompactGrant = 'HandlerNothing';
  const declared = (changed: ProfileTools): ProfileTools => ({
    ...COMPACT_PROFILES,
    ...changed,
  });
  const make = (profiles: ProfileTools, useCases = SHIPPED_USE_CASES) =>
    makeProfiles(COMPACT.family, COMPACT.clusters, useCases, profiles);

  it('are what compact makes', () => {
    assert.deepEqual(make(COMPACT_PROFILES), PROFILE_PIECES.compact);
  });

  it('a use case call its profile does not serve is refused, with the launches', () => {
    const call: UseCaseCall = {
      tool: 'HandlerRead',
      args: { object_type: 'STYLE', object_name: 'ZSTYLE' },
    };
    const without = COMPACT_PROFILES.support.filter(
      (grant) => grant !== 'HandlerRead.STYLE',
    );
    assert.equal(
      failureOf(() =>
        make(declared({ support: without }), [
          useCaseOf('support', 'compact', [call]),
        ]),
      ),
      'the use case a-test-goal calls HandlerRead.STYLE.source, which the profile support does not serve on onprem stdio rw, cloud stdio rw, onprem http rw, cloud http rw, onprem stdio ro, cloud stdio ro, onprem http ro, cloud http ro',
    );
  });

  it('a script call is asked of the family, not of the profile', () => {
    const call: UseCaseCall = {
      tool: 'HandlerRead',
      args: { object_type: 'STYLE', object_name: 'ZSTYLE' },
      inScript: true,
    };
    const without = COMPACT_PROFILES.support.filter(
      (grant) => grant !== 'HandlerRead.STYLE',
    );
    assert.ok(
      make(declared({ support: without }), [
        useCaseOf('support', 'compact', [call]),
      ]),
    );
  });

  it('a grant compact has not is refused', () => {
    assert.equal(
      failureOf(() =>
        make(
          declared({
            quality: [...COMPACT_PROFILES.quality, NOTHING].sort(),
          }),
        ),
      ),
      'the declared profile quality of compact grants HandlerNothing, which compact has not',
    );
  });

  it('a grant the allow grammar refuses ends the build with its words', () => {
    const refused = failureOf(() =>
      make(
        declared({
          quality: [...COMPACT_PROFILES.quality, 'HandlerZ.CLASS*'],
        }),
      ),
    );
    assert.ok(
      refused.startsWith(
        'Invalid the declared profile quality of compact entry "HandlerZ.CLASS*": ',
      ),
      refused,
    );
  });

  it('grants out of order or twice are refused', () => {
    const [first = 'Handler', second = 'Handler'] = COMPACT_PROFILES.support;
    assert.equal(
      failureOf(() =>
        make(
          declared({
            support: [second, first, ...COMPACT_PROFILES.support.slice(2)],
          }),
        ),
      ),
      `the declared profile support of compact lists ${first} after ${second}: its grants are sorted, each once`,
    );
  });

  it('a grant its profile may not hold is refused', () => {
    const write = COMPACT_PROFILES.development.find(
      (grant) => !COMPACT.family.reads.has(grant),
    );
    assert.ok(write !== undefined);
    assert.equal(
      failureOf(() =>
        make(
          declared({
            quality: [...COMPACT_PROFILES.quality, write].sort(),
          }),
        ),
      ),
      `the declared profile quality of compact grants ${write}, which it may not: it only reads`,
    );
  });
});

describe('a compact call that names no value of its tool', () => {
  const RESULT: UseCaseCall = {
    tool: 'HandlerWrite',
    args: { action: 'activation_results', run_id: 'RUN1' },
  };
  /** A HandlerRead call that names no object type. */
  const UNTYPED: UseCaseCall = {
    tool: 'HandlerRead',
    args: { object_name: 'ZDEMO_TAB' },
  };
  const LIST: UseCaseCall = {
    tool: 'HandlerWrite',
    args: {
      action: 'activate',
      objects: [{ object_name: 'ZDEMO_TAB', object_adt_type: 'TABL/DT' }],
    },
  };
  const UPDATE: UseCaseCall = {
    tool: 'HandlerWrite',
    args: { action: 'update', object_type: 'TABLE', object_name: 'ZDEMO_TAB' },
  };

  it('is accepted, and grants nothing beside the values the profile holds', () => {
    assert.deepEqual(
      madeOf(COMPACT, 'development', [UPDATE, READ_TABLE, LIST, RESULT]),
      madeOf(COMPACT, 'development', [UPDATE, READ_TABLE, RESULT]),
    );
    checkCalls(COMPACT.family, [
      useCaseOf('development', 'compact', [LIST, RESULT]),
    ]);
  });

  it('is refused where the profile holds no value of the tool', () => {
    assert.equal(
      failureOf(() => madeOf(COMPACT, 'development', [UNTYPED])),
      'the use case a-test-goal calls HandlerRead with no value, and development holds no value of it',
    );
  });

  it('is refused where it names an ADT code the profile does not open, with the code', () => {
    const list = (type: string, system?: 'onprem'): UseCaseCall => ({
      tool: 'HandlerWrite',
      args: {
        action: 'activate',
        objects: [
          { object_name: 'ZDEMO_TAB', object_adt_type: 'TABL/DT' },
          { object_name: 'ZDEMO', object_adt_type: type },
        ],
      },
      ...(system === undefined ? {} : { system }),
    });
    const single: UseCaseCall = {
      tool: 'HandlerWrite',
      args: {
        action: 'activate',
        object_name: 'ZCL_DEMO',
        object_adt_type: 'CLAS/OC',
      },
    };
    const everywhere =
      'onprem stdio rw, cloud stdio rw, onprem http rw, cloud http rw';
    for (const call of [list('CLAS/OC'), single]) {
      assert.equal(
        failureOf(() =>
          madeOf(COMPACT, 'development', [UPDATE, READ_TABLE, RESULT, call]),
        ),
        `the use case a-test-goal calls HandlerWrite for CLAS/OC, which development does not open on ${everywhere}`,
      );
    }
    // A program is activated on premise only, and the call has to say so.
    const program: UseCaseCall = {
      tool: 'HandlerWrite',
      args: { action: 'update', object_type: 'PROGRAM', object_name: 'ZDEMO' },
      system: 'onprem',
    };
    const calls = [UPDATE, READ_TABLE, RESULT, program];
    assert.equal(
      failureOf(() =>
        madeOf(COMPACT, 'development', [...calls, list('PROG/P')]),
      ),
      'the use case a-test-goal calls HandlerWrite for PROG/P, which development does not open on cloud stdio rw, cloud http rw',
    );
    assert.ok(
      madeOf(COMPACT, 'development', [...calls, list('PROG/P', 'onprem')]),
    );
  });

  it('is read as the handler reads it: the list, then the code, then the name', () => {
    const classes: UseCaseCall = {
      tool: 'HandlerWrite',
      args: { action: 'update', object_type: 'CLASS', object_name: 'ZCL_DEMO' },
    };
    const single = {
      action: 'activate',
      object_name: 'ZCL_DEMO',
      object_type: 'CLASS',
    };
    for (const args of [
      {
        ...single,
        objects: [{ object_name: 'ZDEMO_DOM', object_adt_type: 'DOMA/DD' }],
      },
      { ...single, object_adt_type: 'DOMA/DD' },
    ]) {
      assert.match(
        failureOf(() =>
          madeOf(COMPACT, 'development', [
            UPDATE,
            READ_TABLE,
            RESULT,
            classes,
            { tool: 'HandlerWrite', args },
          ]),
        ),
        /HandlerWrite for DOMA\/DD, which development does not open/,
      );
      // The name beside them decides nothing, so it grants nothing.
      assert.match(
        failureOf(() =>
          madeOf(COMPACT, 'development', [
            UPDATE,
            READ_TABLE,
            RESULT,
            { tool: 'HandlerWrite', args },
          ]),
        ),
        /DOMA\/DD/,
      );
    }
    assert.ok(
      madeOf(COMPACT, 'development', [
        UPDATE,
        READ_TABLE,
        RESULT,
        classes,
        { tool: 'HandlerWrite', args: { ...single, objects: [] } },
      ]),
    );
  });

  it('is refused where the name of a kind stands in the place of a code', () => {
    for (const args of [
      {
        action: 'activate',
        objects: [{ object_name: 'ZDEMO_TAB', object_adt_type: 'TABLE' }],
      },
      {
        action: 'activate',
        object_name: 'ZDEMO_TAB',
        object_adt_type: 'TABLE',
      },
    ]) {
      assert.equal(
        failureOf(() =>
          madeOf(COMPACT, 'development', [
            UPDATE,
            READ_TABLE,
            RESULT,
            { tool: 'HandlerWrite', args },
          ]),
        ),
        'the use case a-test-goal calls HandlerWrite for TABLE, which is no ADT code it activates',
      );
    }
  });

  it('an activation without the tool that reads its result is refused', () => {
    assert.equal(
      failureOf(() => madeOf(COMPACT, 'development', [UPDATE])),
      'the profile development holds HandlerWrite.activate and no value of HandlerWrite.activation_results, which reads its result',
    );
  });

  it('a server serves both under a profile that holds a value of the tool', async () => {
    const compact = TOOL_SETS.compact;
    assert.ok(compact);
    const view = await viewOf(compact, {
      profile: toolProfileOf(
        'mine',
        { allow: ['HandlerRead.TABLE', 'HandlerWrite.activate.TABLE'] },
        'a test',
      ),
    });
    for (const [tool, field] of [
      ['HandlerRead', 'part'],
      ['HandlerWrite', 'objects'],
    ] as const) {
      const listed = view.modelTools.get(tool);
      assert.ok(listed && toolFields(listed).has(field), tool);
    }
  });
});

describe('interfering with a running program', () => {
  const CALLS: Readonly<Record<Family, readonly UseCaseCall[]>> = {
    core: [
      { tool: 'DebugSetVariable', args: {} },
      { tool: 'DebugTerminate', args: {} },
    ],
    compact: [
      { tool: 'HandlerDebug', args: { action: 'set_variable_value' } },
      { tool: 'HandlerDebug', args: { action: 'terminate_debuggee' } },
    ],
  };
  for (const of of FAMILIES) {
    it(`${of.name}: debug calls it, development is refused`, () => {
      const { debugOnly } = of.clusters;
      assert.deepEqual(madeOf(of, 'debug', CALLS[of.name]), [...debugOnly]);
      for (const [index, call] of CALLS[of.name].entries()) {
        assert.equal(
          failureOf(() => madeOf(of, 'development', [call])),
          `the use case a-test-goal calls ${debugOnly[index]}, which development does not grant: to interfere with a running program belongs to debug`,
        );
      }
    });

    it(`${of.name}: a script of development or quality does not do it either`, () => {
      const [call] = CALLS[of.name];
      const [member] = of.clusters.debugOnly;
      assert.ok(call && member);
      for (const group of ['development', 'quality'] as const) {
        assert.equal(
          failureOf(() => madeOf(of, group, [{ ...call, inScript: true }])),
          `the use case a-test-goal calls ${member} in a script, which ${group} does not do: to interfere with a running program belongs to debug`,
        );
      }
      assert.deepEqual(madeOf(of, 'debug', [{ ...call, inScript: true }]), []);
    });

    it(`${of.name}: no cluster brings it to development`, () => {
      const [member] = of.clusters.debugOnly;
      assert.ok(member);
      const read = of.name === 'core' ? 'GetClass' : 'HandlerRead.CLASS';
      const wide: FamilyClusters = {
        ...of.clusters,
        clusters: [{ name: 'too-wide', members: [read, member] }],
      };
      assert.equal(
        failureOf(() =>
          makeProfile(
            of.family,
            wide,
            [
              useCaseOf('development', of.name, [
                of.name === 'core'
                  ? { tool: 'GetClass', args: {} }
                  : { tool: 'HandlerRead', args: { object_type: 'CLASS' } },
              ]),
            ],
            'development',
          ),
        ),
        `the use case a-test-goal calls ${read}, whose cluster too-wide brings ${member}, which development does not grant: to interfere with a running program belongs to debug`,
      );
      const grants = new Set(
        of.clusters.clusters.flatMap(({ members }) => members),
      );
      assert.deepEqual(
        of.clusters.debugOnly.filter((each) => grants.has(each)),
        [],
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
          tool: 'HandlerWrite',
          args: {
            action: 'update',
            object_type: 'DDL',
            object_name: 'ZI_DEMO',
          },
        },
        READ_TABLE,
        RESULTS,
        {
          tool: 'HandlerSearch',
          args: { action: 'search_object', object_name: 'Z*' },
        },
      ]),
      [
        'HandlerRead.TABLE',
        'HandlerSearch.search_object',
        'HandlerWrite.activate.DDL',
        'HandlerWrite.activation_results',
        'HandlerWrite.lock.DDL',
        'HandlerWrite.unlock.DDL',
        'HandlerWrite.update.DDL',
      ],
    );
  });

  it('quality and support leave the writing part of a cluster out', () => {
    for (const group of ['quality', 'support'] as const) {
      assert.deepEqual(
        madeOf(COMPACT, group, [
          {
            tool: 'HandlerTest',
            args: {
              action: 'syntax',
              object_type: 'CLASS',
              object_name: 'ZCL_DEMO',
            },
          },
        ]),
        ['HandlerTest.syntax'],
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
      failureOf(() => madeOf(CORE, 'quality', [run])),
      'the use case a-test-goal calls RunAbapUnit, which quality does not grant: it only reads',
    );
  });

  it('a read whose cluster brings a tool that is no read is refused for a reading profile', () => {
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
      madeOf(CORE, 'quality', [{ tool: reading, args: {} }]),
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
          'HandlerWrite.lock.DDL',
          'HandlerWrite.unlock.DDL',
          'HandlerRead.DDL',
        ]),
      ),
      'the profile development holds a part of the cluster change-ddl of compact on onprem stdio rw, cloud stdio rw, onprem http rw, cloud http rw; missing: HandlerWrite.update.DDL, HandlerWrite.activate.DDL',
    );
    // What `ro` leaves out is the writing part: the rest has to be whole there too.
    assert.equal(
      failureOf(() =>
        checkWhole(CORE.family, CORE.clusters, 'quality', ['RunATC']),
      ),
      'the profile quality holds a part of the cluster run-atc of core on onprem stdio rw, cloud stdio rw, onprem http rw, cloud http rw, onprem stdio ro, cloud stdio ro, onprem http ro, cloud http ro; missing: GetATCRunStatus, GetATCFindings',
    );
    // A lock without its write is no writing part of quality to leave out.
    checkWhole(COMPACT.family, COMPACT.clusters, 'quality', [
      'HandlerTest.syntax',
    ]);
  });

  it('a member no use case calls is listed for review, a script’s call counted', () => {
    const atc: UseCaseCall = { tool: 'RunATC', args: {} };
    const useCase = (calls: readonly UseCaseCall[]): UseCase =>
      useCaseOf('quality', 'core', calls);
    assert.deepEqual(
      uncalledMembers(CORE.family, CORE.clusters, [useCase([atc])], {}),
      [{ cluster: 'run-atc', members: ['GetATCRunStatus', 'GetATCFindings'] }],
    );
    assert.deepEqual(
      uncalledMembers(
        CORE.family,
        CORE.clusters,
        [useCase([atc, { tool: 'GetATCRunStatus', args: {}, inScript: true }])],
        {},
      ),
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
      [{ action: 'nothing' }, '"nothing"'],
      [{}, 'missing'],
    ] as const) {
      assert.equal(
        failureOf(() =>
          madeOf(COMPACT, 'quality', [{ tool: 'HandlerSearch', args }]),
        ),
        `the use case a-test-goal calls HandlerSearch with action ${words}, which compact has not`,
      );
    }
  });

  it('a profile that is neither declared nor has a use case is not made', () => {
    assert.deepEqual(makeProfiles(CORE.family, CORE.clusters, [], {}), {});
  });
});

describe('what a server picks from the finished lists', () => {
  it('a value its tool does not offer there is left out, the others stay', async () => {
    const set = TOOL_SETS.compact;
    assert.ok(set);
    assert.deepEqual(
      servedTools(await viewOf(set, { denied: ['HandlerRead.CLASS'] }), [
        'HandlerRead.CLASS',
        'HandlerRead.DDL',
        'HandlerGetData',
      ]),
      ['HandlerRead.DDL', 'HandlerGetData'],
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
      { tool: 'HandlerRead', args: { object_type: 'CLASS' } },
      {
        tool: 'HandlerWrite',
        args: { action: 'create', object_type: 'CLASS' },
      },
      {
        tool: 'HandlerWrite',
        args: { action: 'update', object_type: 'CLASS' },
      },
      RESULTS,
      // The check is its own grant on compact, no member of the class's
      // change cluster: a profile that checks calls it.
      { tool: 'HandlerTest', args: { action: 'syntax' } },
      { tool: 'HandlerRun', args: { action: 'unit_run' } },
      { tool: 'HandlerRun', args: { action: 'atc_run' } },
      {
        tool: 'HandlerDebug',
        args: { action: 'set_breakpoints' },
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
        of.name === 'core' ? 'CreateClass' : 'HandlerWrite.create.CLASS';
      assert.ok(tools.includes(creates));
      assert.deepEqual(
        tools.filter((tool) => !under.includes(tool)),
        tools.filter(
          (tool) =>
            writes.includes(tool) ||
            tool === creates ||
            tool === 'ActivateObjects',
        ),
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
            'HandlerRead.CLASS',
            'HandlerTest.syntax',
            'HandlerRun.unit_run',
            'HandlerTest.unit_result',
            'HandlerRun.atc_run',
            'HandlerTest.atc_findings',
            'HandlerDebug.listen',
            'HandlerDebug.get_variables',
            'HandlerDebug.step_into',
          ]) {
        assert.ok(under.includes(kept), kept);
      }
    });
  }
});
