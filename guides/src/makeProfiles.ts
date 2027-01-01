/**
 * The shipped profiles' tools: declared for the profiles by kind of work
 * (`coreProfiles.ts`, `compactProfiles.ts`) and checked against the use
 * cases (`useCases/`); core's `development` made from its use cases and the
 * clusters (`clusters/`). What `npm run pieces:generate` writes into
 * `profilePieces.ts`, and `useCaseProfiles.test.ts` compares it with. No
 * server runs this: it picks from the finished lists what its set serves
 * (`profiles.ts`).
 *
 * A call belongs to the profile of its use case, or to the one it is marked
 * with (`UseCaseCall.profile`). That profile must serve it on every launch
 * the call is for (`checkCalls`); a marked call grants the use case's own
 * profile nothing. Every declared grant is read by the allow grammar's
 * parser and names a member of the family (`checkDeclared`).
 *
 * A call of a made profile grants its tool with the cluster of it, whole; a
 * call a script makes grants nothing. The part of a cluster that changes
 * development objects goes to `development` alone, and the set `ro` serves
 * none of it; the tools that interfere with a running program go to
 * `debug` alone. A cluster is whole on every launch: each transport, kind
 * of system and set. Whatever breaks these rules fails the build, with the
 * name of what to correct.
 */
import {
  ACTIVATION_CODES,
  activationCallOf,
  argMember,
  HANDLER_READ,
  HANDLER_WRITE,
  hintOfActions,
  isArgList,
  isWriteAction,
  readDefaultPart,
  readPartsOn,
  writeTypesOf,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  isReadTool,
  type ProviderView,
  toolFields,
} from '@mcp-abap-adt/lib/embeddable';
import {
  parseAllowedEntry,
  profileOffers,
  tinyProfileOptions,
} from '@mcp-abap-adt/lib/tool-set';
import type { FamilyClusters, ToolCluster } from './clusters/types.js';
import { COMPACT_PROFILES } from './compactProfiles.js';
import { CORE_PROFILES } from './coreProfiles.js';
import { grantedCodes, profileGrants, toolName } from './profileGrants.js';
import {
  OWN_WORK,
  USE_CASE_PROFILES,
  type UseCaseGroup,
  type UseCaseProfile,
} from './profileNames.js';
import type { ProfileTools } from './profiles.js';
import type { SystemKind, UseCase, UseCaseCall } from './useCases/types.js';

/** The declared profiles of `family`: every one of compact, all but `development` of core. */
const declaredOf = (family: Family): ProfileTools =>
  family === 'compact' ? COMPACT_PROFILES : CORE_PROFILES;

/** The profile of a use case's group; `undefined` for the user's own work. */
const profileOf = (group: UseCaseGroup): UseCaseProfile | undefined =>
  USE_CASE_PROFILES.find((profile) => profile === group);

/** The profile whose work `call` of `useCase` is; `undefined` for the user's own work. */
const profileOfCall = (
  useCase: UseCase,
  call: UseCaseCall,
): UseCaseProfile | undefined => call.profile ?? profileOf(useCase.group);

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
const BY_OBJECT_TYPE: readonly string[] = [];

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

/**
 * The pairs of `tool` a grant may name in `view`, `<tool>.<type>.<part>`:
 * HandlerRead's parts of each type its schema offers, where the system
 * serves the pair; none for any other tool.
 */
function pairsOf(view: ProviderView, tool: string): readonly string[] {
  const listed = view.modelTools.get(tool);
  if (tool !== HANDLER_READ || listed === undefined) return [];
  const fields = toolFields(listed);
  const parts = fields.values('part');
  const variant = view.systemKind === 'cloud' ? 'cloud' : 'onprem';
  return fields.values('object_type').flatMap((type) =>
    readPartsOn(variant, type)
      .filter((part) => parts.includes(part))
      .map((part) => `${tool}.${type}.${part}`),
  );
}

/**
 * The tools whose grants take a second value, an object type per action
 * (`HandlerWrite.create.CLASS`, spec D7): the types each action takes on
 * the system of `view`, none for an action that names no object.
 */
const PAIRED: ReadonlyMap<
  string,
  (action: string, view: ProviderView) => readonly string[]
> = new Map([
  [
    HANDLER_WRITE,
    (action, view) =>
      isWriteAction(action)
        ? writeTypesOf(action, view.systemKind === 'cloud' ? 'cloud' : 'onprem')
        : [],
  ],
]);

/** The second values of `value` of `tool` in `view`: the object types the action takes there, its granted codes beside them. */
function secondsOf(
  view: ProviderView,
  tool: string,
  value: string,
): readonly string[] {
  const takes = PAIRED.get(tool);
  const listed = view.modelTools.get(tool);
  if (takes === undefined || listed === undefined) return [];
  const offered = toolFields(listed).values('object_type');
  const types = takes(value, view).filter((type) => offered.includes(type));
  return types.length === 0
    ? []
    : [...types, ...grantedCodes(`${tool}.${value}`)];
}

/** A tool of `view` as grants name it: whole, or one name per value it is split by (and per second value where it takes one) and per code it is granted by beside them, and its pairs. */
function membersOf(view: ProviderView, tool: string): readonly string[] {
  return (
    splitOf(view, tool)
      ?.values.concat(grantedCodes(tool))
      .flatMap((value) => {
        const seconds = secondsOf(view, tool, value);
        return seconds.length === 0
          ? [`${tool}.${value}`]
          : seconds.map((second) => `${tool}.${value}.${second}`);
      })
      .concat(pairsOf(view, tool)) ?? [tool]
  );
}

/**
 * Whether `member` of a tool split by its action reads alone, by the
 * action's facts (`hintOfActions`), where the tool as a whole is no read:
 * `HandlerTest`'s checks and reads beside its unit-test run.
 */
function readsAlone(
  tool: string,
  split: ReturnType<typeof splitOf>,
  member: string,
): boolean {
  if (split?.field !== 'action') return false;
  const action = member.slice(tool.length + 1);
  return hintOfActions(tool, [[action]]) === true;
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
      const split = splitOf(view, tool);
      for (const member of membersOf(view, tool)) {
        served.add(member);
        if (set === 'ro') underRo.add(member);
        else if (isReadTool(listed) || readsAlone(tool, split, member)) {
          reads.add(member);
        }
      }
      if (set === 'ro') continue;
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
  for (const member of clusters.debugOnly) {
    if (!family.members.has(member)) {
      faults.push(
        `the tools of debug alone name ${member}, which ${family.name} has not`,
      );
    }
  }
  for (const member of clusters.alone) place(member, 'the tools alone');
  for (const member of family.members) {
    // A pair is placed itself (`HandlerWrite.lock.CLASS`), or with its type:
    // `HandlerRead.CLASS.outline` where `HandlerRead.CLASS` is.
    const placed =
      places.has(member) ||
      (member.split('.').length === 3 &&
        places.has(member.slice(0, member.lastIndexOf('.'))));
    if (!placed) {
      faults.push(
        `${member} of ${family.name} is in no cluster and not among the tools alone`,
      );
    }
  }
  refuseFaults(faults);
}

/** The compact tool that activates: by a list, a code or the name of a kind. */
const ACTIVATE = 'HandlerWrite';

/** How an activation names its objects, as the tool itself reads the call. */
function activationOf({ args }: UseCaseCall) {
  if (args.action !== 'activate') return { by: 'nothing' } as const;
  return activationCallOf({
    objects: isArgList(args.objects) ? args.objects : [],
    object_adt_type: args.object_adt_type,
    object_type: args.object_type,
  });
}

/**
 * The tools a call may name no value of: a profile that holds a value of the
 * tool serves the call. HandlerWrite's activation of a list or by a code
 * names its action alone (`HandlerWrite.activate`).
 */
const SERVED_UNNAMED: readonly string[] = ['HandlerRead', ACTIVATE];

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
  const value = call.args[tool.field];
  if (value === undefined && SERVED_UNNAMED.includes(call.tool)) {
    return call.tool;
  }
  if (typeof value !== 'string' || !tool.values.includes(value)) {
    throw new Error(
      `the use case ${useCase.name} calls ${call.tool} with ${tool.field} ${JSON.stringify(value) ?? 'missing'}, which ${family.name} has not`,
    );
  }
  const second = PAIRED.has(call.tool) ? call.args.object_type : undefined;
  // An activation by a list or a code names no object type.
  const unnamed =
    call.tool === ACTIVATE &&
    value === 'activate' &&
    activationOf(call).by !== 'name';
  if (typeof second !== 'string' || unnamed) {
    return `${call.tool}.${value}`;
  }
  return `${call.tool}.${value}.${second}`;
}

/**
 * What `call`, granted as `grant`, asks of a profile: a HandlerRead call
 * its pair, the part it names or the one it reads by default, of its type;
 * any other call its grant.
 */
function askedOf(call: UseCaseCall, grant: string): string {
  if (call.tool !== HANDLER_READ || grant === call.tool) return grant;
  const part = call.args.part;
  const type = grant.slice(call.tool.length + 1);
  return `${grant}.${typeof part === 'string' ? part : readDefaultPart(type)}`;
}

/** The ADT codes `call` names its objects by, alone or in a list. */
function codesOf(call: UseCaseCall): readonly string[] {
  if (call.tool !== ACTIVATE) return [];
  const named = activationOf(call);
  const codes =
    named.by === 'list'
      ? named.objects.map((each) => argMember(each, 'object_adt_type'))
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
    [...members].some(
      (member) =>
        toolName(member) === grant ||
        // A one-value grant is held by any pair of its value.
        member.startsWith(`${grant}.`),
    ) ||
    // A pair `<tool>.<type>.<part>` is held by its one-value grant too.
    (grant.split('.').length === 3 &&
      members.has(grant.slice(0, grant.lastIndexOf('.'))))
  );
}

/**
 * Checks that every server serves what the use cases call: a call without
 * `system` on both kinds of system, one with it on that kind. The whole set
 * is asked, and for a profile that changes no development object the set
 * `ro` too. With the finished `profiles`, a call that is not a script's is
 * asked of the profile it belongs to: the grants of it the launch serves; one
 * that names no value of its tool also for the ADT codes it names.
 */
export function checkCalls(
  family: ToolFamily,
  useCases: readonly UseCase[],
  profiles?: ProfileTools,
): void {
  const faults: string[] = [];
  for (const useCase of useCases) {
    for (const call of useCase[family.name]) {
      const member = askedOf(call, grantOf(family, useCase, call));
      const belongsTo = profileOfCall(useCase, call);
      const underRo = belongsTo !== undefined && belongsTo !== 'development';
      const profile =
        profiles === undefined || call.inScript === true
          ? undefined
          : belongsTo;
      const grants =
        profiles === undefined || profile === undefined
          ? undefined
          : (profiles[profile] ?? []);
      const without = family.launches.filter(
        ({ set, systemType, members }) =>
          (set === 'rw' || underRo) &&
          systemType !== 'legacy' &&
          (call.system === undefined || call.system === systemType) &&
          !holds(
            grants === undefined
              ? members
              : new Set(grants.filter((grant) => members.has(grant))),
            member,
          ),
      );
      if (without.length > 0) {
        faults.push(
          profile === undefined
            ? `the use case ${useCase.name} calls ${member}, which is not served on ${launchWords(family, without)}`
            : `the use case ${useCase.name} calls ${member}, which the profile ${profile} does not serve on ${launchWords(family, without)}`,
        );
      }
      if (
        profile !== undefined &&
        grants !== undefined &&
        without.length === 0 &&
        (family.tools.get(member)?.field !== undefined ||
          codesOf(call).length > 0)
      ) {
        faults.push(
          ...unnamedFaults(
            family,
            profile,
            new Set(grants),
            call,
            `the use case ${useCase.name} calls ${member}`,
          ),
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

/** Why a tool of `debugOnly` is no other profile's. */
const INTERFERES = 'to interfere with a running program belongs to debug';

/** Why `profile` does not grant `member`; `undefined` where it may. */
function refusalOf(
  family: ToolFamily,
  clusters: FamilyClusters,
  profile: UseCaseProfile,
  member: string,
): string | undefined {
  if (profile !== 'debug' && clusters.debugOnly.includes(member)) {
    return INTERFERES;
  }
  switch (profile) {
    case 'read-code':
    case 'model':
    case 'changes':
    case 'quality':
      return family.reads.has(member) ? undefined : 'it only reads';
    case 'support':
    case 'debug':
      return family.underRo.has(member)
        ? undefined
        : 'it changes no development object';
    case 'development':
      return undefined;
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
      // Another profile's work grants this one nothing.
      if (call.profile !== undefined && call.profile !== profile) continue;
      const called = grantOf(family, useCase, call);
      // An activation by a list or a code is asked by its codes, as a call
      // naming no value of its tool: granted nothing of its own.
      const byCodes = codesOf(call).length > 0;
      const says = `the use case ${useCase.name} calls ${byCodes ? call.tool : called}`;
      if (call.inScript === true) {
        if (profile !== 'debug' && clusters.debugOnly.includes(called)) {
          throw new Error(
            `${says} in a script, which ${profile} does not do: ${INTERFERES}`,
          );
        }
        continue;
      }
      if (family.tools.get(called)?.field !== undefined || byCodes) {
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

/**
 * Checks a family's declared profiles: each is sorted, holds a grant once,
 * every grant is read by the allow grammar's parser, names a member of the
 * family and is one its profile may grant; a profile that starts a run
 * holds what reads its result; and no call of a profile but debug
 * interferes with a running program, in a script either.
 */
export function checkDeclared(
  family: ToolFamily,
  clusters: FamilyClusters,
  useCases: readonly UseCase[],
  declared: ProfileTools,
): void {
  const faults: string[] = [];
  for (const profile of USE_CASE_PROFILES) {
    const grants = declared[profile];
    if (grants === undefined) continue;
    const where = `the declared profile ${profile} of ${family.name}`;
    grants.forEach((grant, at) => {
      const before = grants[at - 1];
      if (before !== undefined && before >= grant) {
        faults.push(
          `${where} lists ${grant} after ${before}: its grants are sorted, each once`,
        );
      }
      // A grant the grammar refuses ends the build with the parser's own words.
      parseAllowedEntry(grant, where);
      if (!family.members.has(grant)) {
        faults.push(`${where} grants ${grant}, which ${family.name} has not`);
        return;
      }
      const refusal = refusalOf(family, clusters, profile, grant);
      if (refusal !== undefined) {
        faults.push(`${where} grants ${grant}, which it may not: ${refusal}`);
      }
    });
    const held = new Set(grants);
    for (const { starts, readBy } of clusters.runs) {
      if (holds(held, starts) && !holds(held, readBy)) {
        faults.push(
          `${where} holds ${starts} and no value of ${readBy}, which reads its result`,
        );
      }
    }
  }
  for (const useCase of useCases) {
    for (const call of useCase[family.name]) {
      const profile = profileOfCall(useCase, call);
      if (profile === undefined || profile === 'debug') continue;
      const called = grantOf(family, useCase, call);
      if (clusters.debugOnly.includes(called)) {
        faults.push(
          `the use case ${useCase.name} calls ${called}${call.inScript === true ? ' in a script' : ''}, which ${profile} does not do: ${INTERFERES}`,
        );
      }
    }
  }
  refuseFaults(faults);
}

/**
 * The tools of every profile in one family: the declared ones (`declared`,
 * the family's table by default), checked and whole; any other made from its
 * use cases and the clusters, left out where it has no use case.
 */
export function makeProfiles(
  family: ToolFamily,
  clusters: FamilyClusters,
  useCases: readonly UseCase[],
  declared: ProfileTools = declaredOf(family.name),
): ProfileTools {
  checkClusters(family, clusters);
  checkDeclared(family, clusters, useCases, declared);
  checkCalls(family, useCases);
  const made: { [profile in UseCaseProfile]?: readonly string[] } = {};
  for (const profile of USE_CASE_PROFILES) {
    const table = declared[profile];
    // Compact's development states what its use cases write, by kind: a kind
    // may be activated there and not written (a type group).
    if (table !== undefined && profile !== 'development') {
      checkWhole(family, clusters, profile, table);
    }
    const grants =
      table === undefined
        ? makeProfile(family, clusters, useCases, profile)
        : [...table];
    if (grants !== undefined) made[profile] = grants;
  }
  // Kept beside the compact matrix's item 6 (T24 M9): the matrix starts
  // each launch and asks for the calls' tools and values; this asks, at
  // build time, for what the matrix does not see: a call naming no value
  // of a tool the profile holds values of, an ADT code its activation does
  // not open (`unnamedFaults`).
  checkCalls(family, useCases, made);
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
  declared: ProfileTools = declaredOf(family.name),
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
      (profile) =>
        declared[profile] ??
        makeProfile(family, clusters, useCases, profile) ??
        [],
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
