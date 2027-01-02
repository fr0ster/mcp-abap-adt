/**
 * The reading profiles by kind of work: what each holds of the core tools,
 * stated here by itself, and a use case's call that is another profile's
 * work (`UseCaseCall.profile`): what the build refuses and what the prompt
 * says of it.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toolFamily } from '../../../scripts/lib/toolFamilies';
import { COMPACT_CLUSTERS } from '../clusters/compact';
import { CORE_CLUSTERS } from '../clusters/core';
import { GUIDE_PIECES } from '../guidePieces';
import { type Family, makeProfiles } from '../makeProfiles';
import type { UseCaseProfile } from '../profileNames';
import { PROFILE_PIECES } from '../profilePieces';
import { SHIPPED_USE_CASES } from '../useCases';
import type { UseCase, UseCaseCall } from '../useCases/types';

/** What the five reading profiles share. */
const BASE = [
  'SearchObject',
  'SearchSource',
  'GetObjectOutline',
  'GetSourcePart',
  'GetProgram',
  'GetInclude',
  'GetClass',
  'GetFunctionModule',
  'GetDdicFields',
  'GetWhereUsed',
  'GetSqlQuery',
  // The cluster of the batch reads, whole.
  'CreateReadEnvelope',
  'ExecuteReadEnvelope',
  'ListReadEnvelopes',
  'DiscardReadEnvelope',
] as const;

/** The syntax check of every kind compact's `HandlerTest` `syntax` takes. */
const CHECKS = [
  'CheckBehaviorDefinition',
  'CheckClass',
  'CheckDataElement',
  'CheckDdl',
  'CheckDomain',
  'CheckFunctionGroup',
  'CheckFunctionModule',
  'CheckInterface',
  'CheckMetadataExtension',
  'CheckPackage',
  'CheckProgram',
  'CheckStructure',
  'CheckTable',
  'CheckTableType',
] as const;

const HOLDS = {
  'read-code': [
    ...BASE,
    'DescribeByList',
    'GetAbapKeywordDocumentation',
    'GetEnhancementImpl',
    'GetEnhancementSpot',
    'GetEnhancements',
    'GetFunctionGroup',
    'GetFunctionInclude',
    'GetInterface',
    'GetLocalDefinitions',
    'GetLocalMacros',
    'GetLocalTestClass',
    'GetLocalTypes',
    'GetLongText',
    'GetMainPrograms',
    'GetMessageClass',
    'GetMessageClassMessage',
    'GetPackageTree',
    'GetTable',
    'GetTextElements',
    'GetTransaction',
    'GetTypeGroup',
  ],
  model: [
    ...BASE,
    'DescribeByList',
    'GetAdobeForm',
    'GetBehaviorDefinition',
    'GetDataElement',
    'GetDdl',
    'GetDomain',
    'GetInterface',
    'GetLocalTypes',
    'GetMetadataExtension',
    'GetPackage',
    'GetPackageTree',
    'GetServiceBinding',
    'GetServiceBindingPreviewUrl',
    'GetServiceDefinition',
    'GetStructure',
    'GetStructuresList',
    'GetTable',
    'GetTableType',
  ],
  changes: [
    ...BASE,
    ...CHECKS,
    'GetInactiveObjects',
    'GetObjectDraft',
    'GetObjectVersionDiff',
    'GetObjectVersionSource',
    'GetObjectVersions',
    'GetPackageTree',
    'GetTransport',
    'ListTransports',
    'ReadTransportActionLog',
    'ReadTransportObjects',
  ],
  quality: [
    ...BASE,
    ...CHECKS,
    'DescribeByList',
    'GetATCChecks',
    'GetATCCustomizing',
    'GetATCResult',
    'GetCheckVariant',
    'GetInactiveObjects',
    'ListATCResults',
    'ListCheckVariants',
  ],
  support: [
    ...BASE,
    'GetApplicationLog',
    'GetBehaviorDefinition',
    'GetDdl',
    'GetLocalTypes',
    'GetLongText',
    'GetMessageClassMessage',
    'GetObjectVersionDiff',
    'GetObjectVersionSource',
    'GetObjectVersions',
    'GetProgramVariant',
    'GetServiceBinding',
    'GetServiceBindingPreviewUrl',
    'GetServiceDefinition',
    'GetTextElements',
    'RuntimeAnalyzeProfilerTrace',
    'RuntimeCreateProfilerTraceParameters',
    'RuntimeGetDumpById',
    'RuntimeGetGatewayErrorLog',
    'RuntimeGetProfilerTraceData',
    'RuntimeListFeeds',
    'RuntimeListProfilerTraceFiles',
    'RuntimeRunClass',
    'RuntimeRunProgram',
  ],
  debug: [
    'DebugBatchAnswers',
    'DebugBatchBegin',
    'DebugBatchEnd',
    'DebugCreateWatchpoint',
    'DebugDeleteBreakpoint',
    'DebugDeleteWatchpoint',
    'DebugGetStack',
    'DebugGetVariables',
    'DebugListBreakpoints',
    'DebugListWatchpoints',
    'DebugSetBreakpoints',
    'DebugSetSettings',
    'DebugSetStackPosition',
    'DebugSetVariable',
    'DebugStartListener',
    'DebugStep',
    'DebugStepToLine',
    'DebugStop',
    'DebugTakeOverListener',
    'DebugTerminate',
    'DebugWait',
    'GetObjectOutline',
    'GetSourcePart',
    'RuntimeRunClass',
    'RuntimeRunProgram',
    'SearchObject',
    'SearchSource',
  ],
} as const satisfies Partial<Record<UseCaseProfile, readonly string[]>>;

const WORK = [
  'read-code',
  'model',
  'changes',
  'quality',
  'support',
  'debug',
] as const;

const FAMILIES = [
  { family: toolFamily('core'), clusters: CORE_CLUSTERS },
  { family: toolFamily('compact'), clusters: COMPACT_CLUSTERS },
] as const;

/** The shipped use cases, and one of `group` with `call` beside them. */
const withCall = (
  name: Family,
  group: UseCaseProfile,
  call: UseCaseCall,
): readonly UseCase[] => [
  ...SHIPPED_USE_CASES,
  {
    name: 'a-test-goal',
    title: 'A test goal',
    group,
    task: 'Reach the goal.',
    arguments: [],
    core: name === 'core' ? [call] : [],
    compact: name === 'compact' ? [call] : [],
  },
];

describe('the profiles by kind of work', () => {
  for (const profile of WORK) {
    it(`core: ${profile} holds its tools and no other`, () => {
      assert.deepEqual(
        PROFILE_PIECES.core[profile],
        [...HOLDS[profile]].sort(),
      );
    });
  }

  for (const { family } of FAMILIES) {
    it(`${family.name}: each changes no development object, and the set ro serves it whole`, () => {
      for (const profile of WORK) {
        const grants = PROFILE_PIECES[family.name][profile];
        assert.ok(grants !== undefined && grants.length > 0, profile);
        assert.deepEqual(
          grants.filter((grant) => !family.underRo.has(grant)),
          [],
          profile,
        );
      }
    });

    it(`${family.name}: what reads code, data, changes and checks holds reads alone`, () => {
      for (const profile of [
        'read-code',
        'model',
        'changes',
        'quality',
      ] as const) {
        assert.deepEqual(
          PROFILE_PIECES[family.name][profile]?.filter(
            (grant) => !family.reads.has(grant),
          ),
          [],
          profile,
        );
      }
    });
  }
});

describe('what development creates, it deletes', () => {
  /** The types `family` holds a grant of `prefix` for in development, those it has no such grant of left out. */
  const held = (family: Family, prefix: string): readonly string[] =>
    (PROFILE_PIECES[family].development ?? [])
      .filter((grant) => grant.startsWith(prefix))
      .map((grant) => grant.slice(prefix.length));

  for (const [name, create, remove, check] of [
    ['core', 'Create', 'Delete', undefined],
    [
      'compact',
      'HandlerWrite.create.',
      'HandlerWrite.delete.',
      'HandlerWrite.delete_check.',
    ],
  ] as const) {
    it(`${name}: every type, with its deletion check where the server has one`, () => {
      const family = toolFamily(name);
      const created = held(name, create)
        // No object types: a batch of reads, and transports.
        .filter(
          (type) =>
            !['ReadEnvelope', 'Transport', 'TransportTask'].includes(type),
        );
      assert.ok(created.length > 20);
      assert.deepEqual(held(name, remove), created);
      for (const type of created) {
        assert.ok(!family.underRo.has(`${remove}${type}`), type);
        if (check !== undefined) {
          assert.equal(
            held(name, check).includes(type),
            family.members.has(`${check}${type}`),
            type,
          );
        }
      }
    });
  }

  it('no other profile deletes an object', () => {
    for (const { family } of FAMILIES) {
      for (const profile of WORK) {
        assert.deepEqual(
          PROFILE_PIECES[family.name][profile]?.filter(
            (grant) =>
              grant.startsWith('Delete') ||
              grant.startsWith('HandlerWrite.delete'),
          ),
          [],
          `${family.name}: ${profile}`,
        );
      }
    }
  });
});

/** A call each family's `support` does not hold and `debug` does. */
const LISTEN: Readonly<Record<Family, UseCaseCall>> = {
  core: { tool: 'DebugStartListener', args: {} },
  compact: { tool: 'HandlerDebug', args: { action: 'listen' } },
};
const LISTENED = {
  core: 'DebugStartListener',
  compact: 'HandlerDebug.listen',
} as const;

/**
 * Whether a call may be marked `development`: a read has a reading profile,
 * so the type of a mark has no such value, and `tsc` refuses one that names
 * it. This line fails the type check where the value comes back.
 */
const MARKS_DEVELOPMENT: 'development' extends NonNullable<
  UseCaseCall['profile']
>
  ? true
  : false = false;

describe('a call that is another profile’s work', () => {
  it('is never marked development', () => {
    assert.equal(MARKS_DEVELOPMENT, false);
    // The committed pieces, read as data: no reading use case names it.
    for (const { family } of FAMILIES) {
      const { useCases } = GUIDE_PIECES[family.name];
      const marked = useCases.flatMap(({ name, calls }) =>
        calls.map((call) => ({ name, profile: call.profile })),
      );
      assert.ok(marked.some(({ profile }) => profile !== undefined));
      assert.deepEqual(
        marked.filter(({ profile }) => profile === 'development'),
        [],
        family.name,
      );
    }
  });

  for (const { family, clusters } of FAMILIES) {
    const { name } = family;
    const make = (call: UseCaseCall) =>
      makeProfiles(family, clusters, withCall(name, 'support', call));
    const refused = (profile: UseCaseProfile): RegExp =>
      new RegExp(
        `^Error: the use case a-test-goal calls ${LISTENED[name]}, which the profile ${profile} does not serve on `,
      );

    it(`${name}: is accepted with the profile that holds it, and grants its own nothing`, () => {
      const made = make({ ...LISTEN[name], profile: 'debug' });
      assert.deepEqual(made, PROFILE_PIECES[name]);
      assert.equal(made.support?.includes(LISTENED[name]), false);
    });

    it(`${name}: is refused unmarked`, () => {
      assert.throws(() => make(LISTEN[name]), refused('support'));
    });

    it(`${name}: is refused with a profile that does not hold it`, () => {
      assert.throws(
        () => make({ ...LISTEN[name], profile: 'model' }),
        refused('model'),
      );
    });

    it(`${name}: a made profile is granted nothing by it either`, () => {
      const made = makeProfiles(
        family,
        clusters,
        withCall(name, 'development', {
          ...(name === 'core'
            ? { tool: 'GetProgramVariant', args: { program_name: 'ZDEMO' } }
            : {
                tool: 'HandlerRead',
                args: { object_type: 'PROGRAM_VARIANT', object_name: 'ZDEMO' },
              }),
          profile: 'support',
        }),
      );
      assert.deepEqual(made.development, PROFILE_PIECES[name].development);
    });

    it(`${name}: no shipped one names its use case’s own profile`, () => {
      assert.deepEqual(
        SHIPPED_USE_CASES.flatMap((useCase) =>
          useCase[name]
            .filter(({ profile }) => profile === useCase.group)
            .map(({ tool }) => `${useCase.name}: ${tool}`),
        ),
        [],
      );
    });
  }

  it('core: no shipped one names a tool the use case’s own profile holds', () => {
    assert.deepEqual(
      SHIPPED_USE_CASES.flatMap((useCase) =>
        useCase.core
          .filter(
            ({ profile, tool }) =>
              profile !== undefined &&
              useCase.group !== 'tiny' &&
              PROFILE_PIECES.core[useCase.group]?.includes(tool),
          )
          .map(({ tool }) => `${useCase.name}: ${tool}`),
      ),
      [],
    );
  });
});
