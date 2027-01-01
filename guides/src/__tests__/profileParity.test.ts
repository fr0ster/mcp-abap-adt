/**
 * A profile name means the same in core and compact (the owner's rule of
 * 2026-12-26): each serves the same operations on the same object types in
 * both families; only the tools that carry them differ. This compares them
 * through what each core tool is in compact's members (`coreToCompact.ts`).
 *
 * The differences found when the compact profiles were first declared are
 * listed (`KNOWN_DIFFERENCES`), kept for the owner to decide: any other one
 * fails, and so does a listed one that is gone.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toolFamily } from '../../../scripts/lib/toolFamilies';
import {
  SCRIPT_MODEL_CEILING,
  toolAccess,
} from '../../../src/lib/access/toolAccess';
import { syntaxTypesOn } from '../../../src/lib/compact';
import { RESOURCE_ACTIONS } from '../../../src/lib/compact/resourceGroup';
import { SCRIPT_ACTIONS } from '../../../src/lib/compact/scriptRuns/handleHandlerScript';
import { COMPACT_PROFILES } from '../compactProfiles';
import { toolName } from '../profileGrants';
import { USE_CASE_PROFILES } from '../profileNames';
import { PROFILE_PIECES } from '../profilePieces';
import {
  CORE_TO_COMPACT,
  CORE_TOOLS,
  type CompactRoute,
  type CoreTool,
  KNOWN_DIFFERENCES,
  type ProfileDifference,
} from './coreToCompact';

const core = toolFamily('core');
const compact = toolFamily('compact');

/** `name` as a key of the mapping; `undefined` for a tool core does not have. */
const coreTool = (name: string): CoreTool | undefined =>
  CORE_TOOLS.find((each) => each === name);

/** The syntax check, which compact grants whole and core by a tool per object type. */
const SYNTAX = 'HandlerTest.syntax';
const SYNTAX_BY_TYPE: readonly string[] = [
  ...new Set([...syntaxTypesOn('onprem'), ...syntaxTypesOn('cloud')]),
].map((type) => `${SYNTAX}.${type}`);

/** `grants` with the syntax check as one grant per object type it takes, so that a type core lacks is a difference. */
const byType = (grants: readonly string[]): readonly string[] =>
  grants.flatMap((grant) => (grant === SYNTAX ? SYNTAX_BY_TYPE : [grant]));

/** Whether compact has `member`: one of its members, a tool it splits, or a type of its syntax check. */
const compactHas = (member: string): boolean =>
  compact.members.has(member) ||
  compact.tools.get(member)?.field !== undefined ||
  SYNTAX_BY_TYPE.includes(member);

/** The members a route names: the one, or each alternative. */
const membersOf = (route: CompactRoute): readonly string[] =>
  typeof route === 'string' ? [route] : route.anyOf;

/** The route as a difference names it: the member, or its alternatives. */
const nameOf = (route: CompactRoute): string =>
  typeof route === 'string' ? route : `any of ${route.anyOf.join(', ')}`;

/** A difference as the comparison sees it, its note left out. */
const keyOf = ({ profile, member, servedBy }: ProfileDifference): string =>
  `${profile} ${servedBy} ${member}`;

/**
 * The differences between the two profiles of one name, sorted: what a core
 * tool of the profile does that the compact profile does not serve (a core
 * tool with no compact twin, by its own name), and every compact grant no
 * core tool of the profile reaches.
 */
function differencesOf(
  profile: ProfileDifference['profile'],
  coreTools: readonly string[],
  grants: readonly string[],
  routesOf: (tool: CoreTool) => readonly CompactRoute[] = (tool) =>
    CORE_TO_COMPACT[tool],
): ProfileDifference[] {
  const compactGrants = byType(grants);
  const granted = new Set(compactGrants);
  // A bare tool is served by any value of it the profile holds.
  const tools = new Set(compactGrants.map(toolName));
  // A value is served by any part of it the profile holds
  // (`HandlerRead.INCLUDE` by `HandlerRead.INCLUDE.source`).
  const grantValue = (grant: string): string =>
    grant.split('.').length === 3
      ? grant.slice(0, grant.lastIndexOf('.'))
      : grant;
  const values = new Set(compactGrants.map(grantValue));
  const served = (member: string): boolean =>
    granted.has(member) ||
    // A part is served by its whole type (`HandlerRead.CLASS`) too.
    (member.split('.').length === 3 && granted.has(grantValue(member))) ||
    values.has(member) ||
    (compact.tools.get(member)?.field !== undefined && tools.has(member));
  const missing = new Set<string>();
  const reached = new Set<string>();
  for (const name of coreTools) {
    const tool = coreTool(name);
    assert.ok(tool !== undefined, `${profile} grants ${name}, no core tool`);
    const routes = routesOf(tool);
    if (routes.length === 0) missing.add(tool);
    for (const route of routes) {
      const members = membersOf(route);
      for (const member of members) reached.add(member);
      if (!members.some(served)) missing.add(nameOf(route));
    }
  }
  return [
    ...[...missing].map(
      (member): ProfileDifference => ({ profile, member, servedBy: 'core' }),
    ),
    ...compactGrants
      .filter(
        (member) =>
          !reached.has(member) &&
          !reached.has(grantValue(member)) &&
          // A whole type is reached by a part of it.
          ![...reached].some((each) => each.startsWith(`${member}.`)),
      )
      .map(
        (member): ProfileDifference => ({
          profile,
          member,
          servedBy: 'compact',
        }),
      ),
  ].sort((a, b) => keyOf(a).localeCompare(keyOf(b)));
}

describe('a profile serves the same operations and types in core and compact', () => {
  it('the mapping is keyed by every core tool, and no other', () => {
    assert.deepEqual([...CORE_TOOLS].sort(), [...core.tools.keys()].sort());
  });

  it('every mapped value is a member of compact', () => {
    const unknown = CORE_TOOLS.flatMap((tool) =>
      CORE_TO_COMPACT[tool]
        .flatMap(membersOf)
        .filter((member) => !compactHas(member))
        .map((member) => `${tool} → ${member}`),
    );
    assert.deepEqual(unknown, []);
  });

  for (const profile of USE_CASE_PROFILES) {
    it(`${profile}: differs only where the known differences say`, () => {
      const found = differencesOf(
        profile,
        PROFILE_PIECES.core[profile] ?? [],
        PROFILE_PIECES.compact[profile] ?? [],
      );
      const known = KNOWN_DIFFERENCES.filter((row) => row.profile === profile);
      assert.deepEqual(
        found.map(keyOf),
        known.map(keyOf).sort((a, b) => a.localeCompare(b)),
      );
    });
  }

  // tiny is the model ceiling, not a list of grants: the core ceiling's
  // tools against what compact's serves of each, by action.
  it('tiny: differs only where the known differences say', () => {
    const ceiling = toolAccess([], {}, { modelCeiling: SCRIPT_MODEL_CEILING });
    const coreTools = [...SCRIPT_MODEL_CEILING].filter(
      (name) => coreTool(name) !== undefined,
    );
    const compactGrants = [...SCRIPT_MODEL_CEILING].flatMap((name) => {
      if (!compact.tools.has(name)) return [];
      // A tool by action: compact's script and resource tools.
      // find is compact's FindScript, a guide tool the launcher joins as
      // core's is added beside the set: neither side counts it (2026-12-27).
      const byAction: Readonly<Record<string, readonly string[]>> = {
        HandlerScript: SCRIPT_ACTIONS.filter((action) => action !== 'find'),
        HandlerResource: RESOURCE_ACTIONS,
      };
      const of = byAction[name];
      return of === undefined
        ? [name]
        : of
            .filter((action) => ceiling.may('model', name, action))
            .map((action) => `${name}.${action}`);
    });
    const found = differencesOf('tiny', coreTools, compactGrants);
    const known = KNOWN_DIFFERENCES.filter((row) => row.profile === 'tiny');
    assert.deepEqual(
      found.map(keyOf),
      known.map(keyOf).sort((a, b) => a.localeCompare(b)),
    );
  });

  it('a type of the syntax check core does not check is found', () => {
    const quality = PROFILE_PIECES.core.quality ?? [];
    assert.ok(quality.includes('CheckDomain'));
    const found = differencesOf(
      'quality',
      quality.filter((name) => name !== 'CheckDomain'),
      PROFILE_PIECES.compact.quality ?? [],
    );
    assert.ok(
      found.some(
        ({ member, servedBy }) =>
          member === `${SYNTAX}.DOMAIN` && servedBy === 'compact',
      ),
      JSON.stringify(found),
    );
  });

  it('a difference no row lists is found', () => {
    // The rule is load-bearing: a compact grant beside today's, which core's
    // development reaches by no tool, is reported.
    const reached = new Set(
      (PROFILE_PIECES.core.development ?? []).flatMap((name) =>
        CORE_TO_COMPACT[coreTool(name) ?? 'GetClass'].flatMap(membersOf),
      ),
    );
    const extra = [...compact.members].find(
      (member) =>
        !new Set<string>(COMPACT_PROFILES.development).has(member) &&
        !reached.has(member) &&
        ![...reached].some((each) => each.startsWith(`${member}.`)),
    );
    assert.ok(extra !== undefined, 'compact has a member to add');
    assert.deepEqual(
      differencesOf('development', PROFILE_PIECES.core.development ?? [], [
        ...COMPACT_PROFILES.development,
        extra,
      ]).filter(
        (row) =>
          !KNOWN_DIFFERENCES.some((known) => keyOf(known) === keyOf(row)),
      ),
      [{ profile: 'development', member: extra, servedBy: 'compact' }],
    );
  });

  it('a core tool with no compact twin is a difference by its own name', () => {
    const tool = CORE_TOOLS.find((each) => CORE_TO_COMPACT[each].length === 0);
    assert.ok(tool !== undefined, 'a core tool has no compact twin');
    assert.deepEqual(differencesOf('quality', [tool], []), [
      { profile: 'quality', member: tool, servedBy: 'core' },
    ]);
  });

  it('alternative routes are served by any one of them', () => {
    const routes = CORE_TOOLS.flatMap((each) =>
      CORE_TO_COMPACT[each].flatMap((route) =>
        typeof route === 'string' ? [] : [{ tool: each, route }],
      ),
    );
    // No row has alternatives since HandlerRead took the unit test read
    // (T16): the rule is held on a row of its own.
    const first = routes[0] ?? {
      tool: 'GetUnitTestResult' as const,
      route: { anyOf: ['HandlerUnitTestResult', 'HandlerTest'] },
    };
    const routesOf = (tool: CoreTool): readonly CompactRoute[] =>
      tool === first.tool ? [first.route] : CORE_TO_COMPACT[tool];
    for (const member of first.route.anyOf) {
      assert.deepEqual(
        differencesOf('quality', [first.tool], [member], routesOf),
        [],
      );
    }
    assert.deepEqual(differencesOf('quality', [first.tool], [], routesOf), [
      { profile: 'quality', member: nameOf(first.route), servedBy: 'core' },
    ]);
  });
});
