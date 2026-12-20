/**
 * The shipped profiles' tools, made from the use cases (`useCases/`) and the
 * clusters (`clusters/`): what `npm run pieces:generate` writes into
 * `profilePieces.ts`, and `useCaseProfiles.test.ts` compares it with. No
 * server runs this: it picks from the finished lists what its set serves
 * (`profiles.ts`).
 *
 * A use case's call grants its tool with the cluster of it, whole; a call a
 * script makes grants nothing. The part of a cluster that changes
 * development objects goes to `development` alone, and the set `ro` serves
 * none of it; the tools that interfere with a running program go to
 * `support` alone. A cluster is whole on every launch: each transport, kind
 * of system and set. Whatever breaks these rules fails the build, with the
 * name of what to correct.
 */
import {
  ACTIVATION_CODES,
  activationCallOf,
  argMember,
  isArgList,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  isReadTool,
  type ProviderView,
  toolFields,
} from '@mcp-abap-adt/lib/embeddable';
import { profileOffers, tinyProfileOptions } from '@mcp-abap-adt/lib/tool-set';
import type { FamilyClusters, ToolCluster } from './clusters/types.js';
import { grantedCodes, profileGrants, toolName } from './profileGrants.js';
import {
  OWN_WORK,
  USE_CASE_PROFILES,
  type UseCaseProfile,
} from './profileNames.js';
import type { ProfileTools } from './profiles.js';
import type { SystemKind, UseCase, UseCaseCall } from './useCases/types.js';

/** The two families a use case states its calls for. */
export type Family = 'core' | 'compact';

/** One tool of a family: the argument a grant splits it by, with its values; none, it is granted whole. */
export interface FamilyTool {
  readonly field?: string;
  readonly values: readonly string[];
}

/** One way a server of the family starts, with what it serves there. */
export interface Launch {
  readonly set: 'rw' | 'ro';
  readonly transport: 'stdio' | 'http';
  /** A use case is written for the two kinds; a legacy system serves fewer tools, and a profile there drops the rest. */
  readonly systemType: SystemKind | 'legacy';
  /** The members served, as a grant names them. */
  readonly members: ReadonlySet<string>;
  /** What its server offers the model. */
  readonly view: ProviderView;
}

/** Every tool of a family, whatever the transport and the kind of system. */
export interface ToolFamily {
  readonly name: Family;
  readonly tools: ReadonlyMap<string, FamilyTool>;
  /** Each of them as a grant names it: the tool, or each `Tool.value`. */
  readonly members: ReadonlySet<string>;
  /** The members the set `ro` serves. */
  readonly underRo: ReadonlySet<string>;
  /** The members that read and change nothing. */
  readonly reads: ReadonlySet<string>;
  /** Every launch of the family, each with its own members. */
  readonly launches: readonly Launch[];
}

/** The compact tools split by the object type, although they have an action. */
const BY_OBJECT_TYPE: readonly string[] = [
  'HandlerLock',
  'HandlerVersionHistory',
];

/** The arguments a compact tool is split by, the first it offers values of. */
const SPLIT_FIELDS = ['action', 'operation', 'object_type'] as const;

/** The argument a grant splits `name` by in `view`, with its values there. */
function splitOf(
  view: ProviderView,
  name: string,
): { readonly field: string; readonly values: readonly string[] } | undefined {
  const tool = view.modelTools.get(name);
  if (tool === undefined || view.setKind !== 'compact') return undefined;
  const fields = toolFields(tool);
  const order = BY_OBJECT_TYPE.includes(name)
    ? (['object_type'] as const)
    : SPLIT_FIELDS;
  for (const field of order) {
    const values = fields.values(field);
    if (values.length > 0) return { field, values };
  }
  return undefined;
}

/** A tool of `view` as grants name it: whole, or one name per value it is split by and per code it is granted by beside them. */
function membersOf(view: ProviderView, tool: string): readonly string[] {
  return (
    splitOf(view, tool)
      ?.values.concat(grantedCodes(tool))
      .map((value) => `${tool}.${value}`) ?? [tool]
  );
}

/** A launch before its members are read. */
export type LaunchView = Omit<Launch, 'members'>;

/** The family the views of its launches hold together. */
export function familyOf(
  name: Family,
  views: readonly LaunchView[],
): ToolFamily {
  const tools = new Map<string, FamilyTool>();
  const members = new Set<string>();
  const underRo = new Set<string>();
  const reads = new Set<string>();
  const launches = views.map(({ view, set, transport, systemType }): Launch => {
    const served = new Set<string>();
    for (const [tool, listed] of view.modelTools) {
      for (const member of membersOf(view, tool)) {
        served.add(member);
        if (set === 'ro') underRo.add(member);
        else if (isReadTool(listed)) reads.add(member);
      }
      if (set === 'ro') continue;
      const split = splitOf(view, tool);
      const known = tools.get(tool)?.values ?? [];
      tools.set(
        tool,
        split === undefined
          ? { values: [] }
          : {
              field: split.field,
              values: [...new Set([...known, ...split.values])],
            },
      );
    }
    if (set === 'rw') for (const member of served) members.add(member);
    return { set, transport, systemType, members: served, view };
  });
  return { name, tools, members, underRo, reads, launches };
}

/** The launches a fault holds on, in words: all of them, or each. */
function launchWords(
  family: ToolFamily,
  launches: readonly Pick<Launch, 'set' | 'transport' | 'systemType'>[],
): string {
  return launches.length === family.launches.length
    ? 'every launch'
    : launches
        .map(
          ({ set, transport, systemType }) =>
            `${systemType} ${transport} ${set}`,
        )
        .join(', ');
}

/**
 * The members of `cluster` a server started so serves none of by design:
 * the writing part under `ro`, the on-premise part on cloud.
 */
function absentOn(
  cluster: ToolCluster,
  { set, systemType }: Launch,
): readonly string[] {
  return [
    ...(set === 'ro' ? (cluster.writes ?? []) : []),
    ...(systemType === 'cloud' ? (cluster.onprem ?? []) : []),
  ];
}

/**
 * The parts of `cluster` missing beside the members `held` on each launch,
 * one fault per set of missing members, with the launches it holds on.
 */
function missingParts(
  family: ToolFamily,
  cluster: ToolCluster,
  held: (launch: Launch) => ReadonlySet<string>,
  leftOut: readonly string[],
): readonly { readonly missing: string; readonly launches: string }[] {
  const found = new Map<string, Launch[]>();
  for (const launch of family.launches) {
    const there = held(launch);
    if (!cluster.members.some((member) => there.has(member))) continue;
    const absent = [...leftOut, ...absentOn(cluster, launch)];
    const missing = cluster.members
      .filter((member) => !there.has(member) && !absent.includes(member))
      .join(', ');
    if (missing === '') continue;
    const launches = found.get(missing) ?? [];
    launches.push(launch);
    found.set(missing, launches);
  }
  return [...found].map(([missing, launches]) => ({
    missing,
    launches: launchWords(family, launches),
  }));
}

/** Fails the build with every fault found, one per line. */
function refuseFaults(faults: readonly string[]): void {
  if (faults.length > 0) throw new Error(faults.join('\n'));
}

/**
 * Checks the clusters of a family: every tool of it is in one cluster or
 * stands alone, none in two places, every name is a tool of the family, a
 * cluster's `writes` are exactly its members the set `ro` does not serve,
 * its `onprem` ones are served on no cloud system, and the others are
 * served together on every launch that serves one of them.
 */
export function checkClusters(
  family: ToolFamily,
  clusters: FamilyClusters,
): void {
  const faults: string[] = [];
  const places = new Map<string, string>();
  const place = (member: string, where: string): void => {
    const other = places.get(member);
    if (other !== undefined) {
      faults.push(`${member} is in two places: ${other} and ${where}`);
    }
    places.set(member, where);
    if (!family.members.has(member)) {
      faults.push(`${where} names ${member}, which ${family.name} has not`);
    }
  };
  for (const cluster of clusters.clusters) {
    const where = `the cluster ${cluster.name}`;
    for (const member of cluster.members) {
      place(member, where);
      const writes = cluster.writes?.includes(member) === true;
      if (family.members.has(member) && writes === family.underRo.has(member)) {
        faults.push(
          writes
            ? `${where} has ${member} among its writes, and the set ro serves it`
            : `${where} has not ${member} among its writes, and the set ro does not serve it`,
        );
      }
    }
    for (const part of ['writes', 'onprem'] as const) {
      for (const member of cluster[part] ?? []) {
        if (!cluster.members.includes(member)) {
          faults.push(`${where} has not the member ${member} of its ${part}`);
        }
      }
    }
    for (const member of cluster.onprem ?? []) {
      const cloud = family.launches.some(
        ({ systemType, members }) =>
          systemType === 'cloud' && members.has(member),
      );
      if (cloud) {
        faults.push(
          `${where} has ${member} among its onprem, and cloud serves it`,
        );
      }
    }
    for (const { missing, launches } of missingParts(
      family,
      cluster,
      ({ members }) => members,
      [],
    )) {
      faults.push(
        `${where} is served in part on ${launches}; missing: ${missing}`,
      );
    }
  }
  for (const member of clusters.supportOnly) {
    if (!family.members.has(member)) {
      faults.push(
        `the tools of support alone name ${member}, which ${family.name} has not`,
      );
    }
  }
  for (const member of clusters.alone) place(member, 'the tools alone');
  for (const member of family.members) {
    if (!places.has(member)) {
      faults.push(
        `${member} of ${family.name} is in no cluster and not among the tools alone`,
      );
    }
  }
  refuseFaults(faults);
}

/** The compact tool that activates: by a list, a code or the name of a kind. */
const ACTIVATE = 'HandlerActivate';

/** How an activation names its objects, as the tool itself reads the call. */
function activationOf({ args }: UseCaseCall) {
  return activationCallOf({
    objects: isArgList(args.objects) ? args.objects : [],
    object_adt_type: args.object_adt_type,
    object_type: args.object_type,
  });
}

/**
 * The tools a call may name no value of: an activation's result is read by
 * its run id, a list is activated by the ADT codes of its objects. A profile
 * that holds a value of the tool serves the call.
 */
const SERVED_UNNAMED: readonly string[] = ['HandlerGet', ACTIVATE];

/**
 * What `call` is granted as, the bare tool where it names no value and the
 * tool serves that; fails for a tool or a value the family has not.
 */
export function grantOf(
  family: ToolFamily,
  useCase: UseCase,
  call: UseCaseCall,
): string {
  const tool = family.tools.get(call.tool);
  if (tool === undefined) {
    throw new Error(
      `the use case ${useCase.name} calls ${call.tool}, which ${family.name} has not`,
    );
  }
  if (tool.field === undefined) return call.tool;
  const value =
    call.tool === ACTIVATE && activationOf(call).by !== 'name'
      ? undefined
      : call.args[tool.field];
  if (value === undefined && SERVED_UNNAMED.includes(call.tool)) {
    return call.tool;
  }
  if (typeof value !== 'string' || !tool.values.includes(value)) {
    throw new Error(
      `the use case ${useCase.name} calls ${call.tool} with ${tool.field} ${JSON.stringify(value) ?? 'missing'}, which ${family.name} has not`,
    );
  }
  return `${call.tool}.${value}`;
}

/** The ADT codes `call` names its objects by, alone or in a list. */
function codesOf(call: UseCaseCall): readonly string[] {
  if (call.tool !== ACTIVATE) return [];
  const named = activationOf(call);
  const codes =
    named.by === 'list'
      ? named.objects.map((each) => argMember(each, 'type'))
      : named.by === 'code'
        ? [named.code]
        : [];
  return codes.filter((code) => typeof code === 'string');
}

/** Whether `code` is an ADT code an activation takes, on premise at least: the name of a kind is none. */
const isActivationCode = (code: string): boolean =>
  ACTIVATION_CODES.onprem.some((each) => each === code);

/**
 * What is wrong with a call that names no value of its tool under a profile
 * of `grants`: the profile holds no value of the tool, or a system the call
 * is for does not open an ADT code it names. The access rule itself is
 * asked (`profileOffers`), with the grants served there.
 */
function unnamedFaults(
  family: ToolFamily,
  profile: UseCaseProfile,
  grants: ReadonlySet<string>,
  call: UseCaseCall,
  says: string,
): readonly string[] {
  if (!holds(grants, call.tool)) {
    return [`${says} with no value, and ${profile} holds no value of it`];
  }
  const launches = family.launches.filter(
    ({ set, systemType }) =>
      set === 'rw' &&
      systemType !== 'legacy' &&
      (call.system === undefined || call.system === systemType),
  );
  return codesOf(call).flatMap((code) => {
    if (!isActivationCode(code)) {
      return [`${says} for ${code}, which is no ADT code it activates`];
    }
    const without = launches.filter(({ members }) => {
      const allow = [...grants].filter((grant) => members.has(grant));
      return !profileOffers({ allow }, call.tool, code);
    });
    return without.length === 0
      ? []
      : [
          `${says} for ${code}, which ${profile} does not open on ${launchWords(family, without)}`,
        ];
  });
}

/** Whether `members` hold `grant`, any value of a bare tool. */
function holds(members: ReadonlySet<string>, grant: string): boolean {
  return (
    members.has(grant) ||
    [...members].some((member) => toolName(member) === grant)
  );
}

/**
 * Checks that every server serves what the use cases call: a call without
 * `system` on both kinds of system, one with it on that kind. The whole set
 * is asked, and for `analysis`, which only reads, the set `ro` too.
 */
export function checkCalls(
  family: ToolFamily,
  useCases: readonly UseCase[],
): void {
  const faults: string[] = [];
  for (const useCase of useCases) {
    for (const call of useCase[family.name]) {
      const member = grantOf(family, useCase, call);
      const without = family.launches.filter(
        ({ set, systemType, members }) =>
          (set === 'rw' || useCase.group === 'analysis') &&
          systemType !== 'legacy' &&
          (call.system === undefined || call.system === systemType) &&
          !holds(members, member),
      );
      if (without.length > 0) {
        faults.push(
          `the use case ${useCase.name} calls ${member}, which is not served on ${launchWords(family, without)}`,
        );
      }
    }
  }
  refuseFaults(faults);
}

/** What a profile that changes no development object leaves out of `cluster`. */
function leftOut(
  profile: UseCaseProfile,
  cluster: ToolCluster,
): readonly string[] {
  return profile === 'development' ? [] : (cluster.writes ?? []);
}

/** Why a tool of `supportOnly` is no other profile's. */
const INTERFERES = 'to interfere with a running program belongs to support';

/** Why `profile` does not grant `member`; `undefined` where it may. */
function refusalOf(
  family: ToolFamily,
  clusters: FamilyClusters,
  profile: UseCaseProfile,
  member: string,
): string | undefined {
  switch (profile) {
    case 'analysis':
      return family.reads.has(member) ? undefined : 'it only reads';
    case 'support':
      return family.underRo.has(member)
        ? undefined
        : 'it changes no development object';
    case 'development':
      return clusters.supportOnly.includes(member) ? INTERFERES : undefined;
  }
}

/**
 * Checks that `grants` holds every cluster it has a member of whole, on
 * every launch, but for what the profile and that launch leave out.
 */
export function checkWhole(
  family: ToolFamily,
  clusters: FamilyClusters,
  profile: UseCaseProfile,
  grants: readonly string[],
): void {
  refuseFaults(
    clusters.clusters.flatMap((cluster) =>
      missingParts(
        family,
        cluster,
        ({ members }) => new Set(grants.filter((each) => members.has(each))),
        leftOut(profile, cluster),
      ).map(
        ({ missing, launches }) =>
          `the profile ${profile} holds a part of the cluster ${cluster.name} of ${family.name} on ${launches}; missing: ${missing}`,
      ),
    ),
  );
}

/**
 * The tools of `profile` in one family, sorted: the calls of its use cases
 * with their clusters. `undefined` where the profile has no use case.
 */
export function makeProfile(
  family: ToolFamily,
  clusters: FamilyClusters,
  useCases: readonly UseCase[],
  profile: UseCaseProfile,
): readonly string[] | undefined {
  const own = useCases.filter((useCase) => useCase.group === profile);
  if (own.length === 0) return undefined;
  const grants = new Set<string>();
  const unnamed: { readonly call: UseCaseCall; readonly says: string }[] = [];
  for (const useCase of own) {
    for (const call of useCase[family.name]) {
      const called = grantOf(family, useCase, call);
      const says = `the use case ${useCase.name} calls ${called}`;
      if (call.inScript === true) {
        if (profile !== 'support' && clusters.supportOnly.includes(called)) {
          throw new Error(
            `${says} in a script, which ${profile} does not do: ${INTERFERES}`,
          );
        }
        continue;
      }
      if (family.tools.get(called)?.field !== undefined) {
        unnamed.push({ call, says });
        continue;
      }
      const refused = refusalOf(family, clusters, profile, called);
      if (refused !== undefined) {
        throw new Error(`${says}, which ${profile} does not grant: ${refused}`);
      }
      const cluster = clusters.clusters.find(({ members }) =>
        members.includes(called),
      );
      const out = cluster === undefined ? [] : leftOut(profile, cluster);
      for (const member of cluster?.members ?? [called]) {
        if (out.includes(member)) continue;
        const brought = refusalOf(family, clusters, profile, member);
        if (brought !== undefined) {
          throw new Error(
            `${says}, whose cluster ${cluster?.name} brings ${member}, which ${profile} does not grant: ${brought}`,
          );
        }
        grants.add(member);
      }
    }
  }
  refuseFaults(
    unnamed.flatMap(({ call, says }) =>
      unnamedFaults(family, profile, grants, call, says),
    ),
  );
  for (const { starts, readBy } of clusters.runs) {
    if (holds(grants, starts) && !holds(grants, readBy)) {
      throw new Error(
        `the profile ${profile} holds ${starts} and no value of ${readBy}, which reads its result`,
      );
    }
  }
  const sorted = [...grants].sort();
  checkWhole(family, clusters, profile, sorted);
  return sorted;
}

/** The tools of every profile that has use cases, in one family. */
export function makeProfiles(
  family: ToolFamily,
  clusters: FamilyClusters,
  useCases: readonly UseCase[],
): ProfileTools {
  checkClusters(family, clusters);
  checkCalls(family, useCases);
  const made: { [profile in UseCaseProfile]?: readonly string[] } = {};
  for (const profile of USE_CASE_PROFILES) {
    const grants = makeProfile(family, clusters, useCases, profile);
    if (grants !== undefined) made[profile] = grants;
  }
  checkOwnWork(family, useCases, made);
  return made;
}

/** What `profile` shows the model on the launch of `view`; `undefined` where it is not served there. */
type Shown = (
  launch: Pick<Launch, 'transport' | 'view'>,
  profile: string,
) => ((tool: string) => boolean) | undefined;

/** What a server shows under `tiny`, and under the profiles `made`. */
const shownUnder =
  (made: ProfileTools): Shown =>
  ({ transport, view }, profile) => {
    if (profile === OWN_WORK) {
      const { modelCeiling } = tinyProfileOptions(transport);
      return (tool) => modelCeiling?.has(tool) === true;
    }
    const tools = Object.entries(made).find(([name]) => name === profile)?.[1];
    const grants = tools === undefined ? undefined : profileGrants(view, tools);
    return grants === undefined
      ? undefined
      : (tool) => holds(new Set(grants.allow), tool);
  };

/**
 * Checks that `tiny` and each profile of `made` show every tool the use cases
 * of the user's own work call, on every launch whose set serves it: they are
 * offered under each of them, and ask for no switch there.
 */
export function checkOwnWork(
  family: ToolFamily,
  useCases: readonly UseCase[],
  made: ProfileTools,
  shown: Shown = shownUnder(made),
): void {
  const faults: string[] = [];
  const own = useCases.filter(({ group }) => group === OWN_WORK);
  for (const profile of [OWN_WORK, ...Object.keys(made)]) {
    for (const useCase of own) {
      for (const { tool } of useCase[family.name]) {
        const without = family.launches.filter(
          (launch) =>
            holds(launch.members, tool) &&
            shown(launch, profile)?.(tool) === false,
        );
        if (without.length > 0) {
          faults.push(
            `the use case ${useCase.name} calls ${tool}, which the profile ${profile} does not show on ${launchWords(family, without)}`,
          );
        }
      }
    }
  }
  refuseFaults(faults);
}

/**
 * For review: the members a profile holds for their cluster alone, which no
 * use case calls, a script's call counted. Either a use case is missing or
 * the cluster is too wide.
 */
export function uncalledMembers(
  family: ToolFamily,
  clusters: FamilyClusters,
  useCases: readonly UseCase[],
): readonly {
  readonly cluster: string;
  readonly members: readonly string[];
}[] {
  const called = new Set(
    useCases.flatMap((useCase) =>
      useCase[family.name].map((call) => grantOf(family, useCase, call)),
    ),
  );
  const granted = new Set(
    USE_CASE_PROFILES.flatMap(
      (profile) => makeProfile(family, clusters, useCases, profile) ?? [],
    ),
  );
  return clusters.clusters
    .map(({ name, members }) => ({
      cluster: name,
      members: members.filter(
        (member) => granted.has(member) && !called.has(member),
      ),
    }))
    .filter(({ members }) => members.length > 0);
}
