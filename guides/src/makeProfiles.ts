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
 * none of it. Whatever breaks these rules fails the build, with the name of
 * what to correct.
 */
import {
  isReadTool,
  type ProviderView,
  toolFields,
} from '@mcp-abap-adt/lib/embeddable';
import type { FamilyClusters, ToolCluster } from './clusters/types.js';
import type { ProfileTools } from './profiles.js';
import {
  USE_CASE_PROFILES,
  type UseCase,
  type UseCaseCall,
  type UseCaseProfile,
} from './useCases/types.js';

/** The two families a use case states its calls for. */
export type Family = 'core' | 'compact';

/** One tool of a family: the argument a grant splits it by, with its values; none, it is granted whole. */
export interface FamilyTool {
  readonly field?: string;
  readonly values: readonly string[];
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

/** A tool of `view` as grants name it: whole, or one name per value it is split by. */
function membersOf(view: ProviderView, tool: string): readonly string[] {
  return (
    splitOf(view, tool)?.values.map((value) => `${tool}.${value}`) ?? [tool]
  );
}

/**
 * The family the views of its sets hold together: `rw` of the whole set,
 * `ro` of the set `ro`, each over every transport and kind of system.
 */
export function familyOf(
  name: Family,
  rw: readonly ProviderView[],
  ro: readonly ProviderView[],
): ToolFamily {
  const tools = new Map<string, FamilyTool>();
  const members = new Set<string>();
  const underRo = new Set<string>();
  const reads = new Set<string>();
  for (const view of rw) {
    for (const [tool, listed] of view.modelTools) {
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
      for (const member of membersOf(view, tool)) {
        members.add(member);
        if (isReadTool(listed)) reads.add(member);
      }
    }
  }
  for (const view of ro) {
    for (const tool of view.modelTools.keys()) {
      for (const member of membersOf(view, tool)) underRo.add(member);
    }
  }
  return { name, tools, members, underRo, reads };
}

/** Fails the build with every fault found, one per line. */
function refuseFaults(faults: readonly string[]): void {
  if (faults.length > 0) throw new Error(faults.join('\n'));
}

/**
 * Checks the clusters of a family: every tool of it is in one cluster or
 * stands alone, none in two places, every name is a tool of the family, and
 * a cluster's `writes` are exactly its members the set `ro` does not serve.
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
    for (const member of cluster.writes ?? []) {
      if (!cluster.members.includes(member)) {
        faults.push(`${where} has not the member ${member} of its writes`);
      }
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

/** What `call` is granted as; fails for a tool or a value the family has not. */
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
  if (typeof value !== 'string' || !tool.values.includes(value)) {
    throw new Error(
      `the use case ${useCase.name} calls ${call.tool} with ${tool.field} ${JSON.stringify(value) ?? 'missing'}, which ${family.name} has not`,
    );
  }
  return `${call.tool}.${value}`;
}

/** What a profile that changes no development object leaves out of `cluster`. */
function leftOut(
  profile: UseCaseProfile,
  cluster: ToolCluster,
): readonly string[] {
  return profile === 'development' ? [] : (cluster.writes ?? []);
}

/**
 * Checks that `grants` holds every cluster it has a member of whole, under
 * the whole set and under `ro`, but for the writing part left out.
 */
export function checkWhole(
  family: ToolFamily,
  clusters: FamilyClusters,
  profile: UseCaseProfile,
  grants: readonly string[],
): void {
  const faults: string[] = [];
  for (const set of ['rw', 'ro'] as const) {
    const held = new Set(
      set === 'rw' ? grants : grants.filter((each) => family.underRo.has(each)),
    );
    for (const cluster of clusters.clusters) {
      if (!cluster.members.some((member) => held.has(member))) continue;
      const out =
        set === 'rw' ? leftOut(profile, cluster) : (cluster.writes ?? []);
      const missing = cluster.members.filter(
        (member) => !held.has(member) && !out.includes(member),
      );
      if (missing.length > 0) {
        faults.push(
          `the profile ${profile} holds a part of the cluster ${cluster.name} (${family.name}, ${set}); missing: ${missing.join(', ')}`,
        );
      }
    }
  }
  refuseFaults(faults);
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
  for (const useCase of own) {
    for (const call of useCase[family.name]) {
      const called = grantOf(family, useCase, call);
      if (call.inScript === true) continue;
      const cluster = clusters.clusters.find(({ members }) =>
        members.includes(called),
      );
      const out = cluster === undefined ? [] : leftOut(profile, cluster);
      const refused =
        profile === 'analysis'
          ? !family.reads.has(called)
          : profile === 'support' && !family.underRo.has(called);
      if (refused) {
        throw new Error(
          `the use case ${useCase.name} calls ${called}, which ${profile} does not grant: ${
            profile === 'analysis'
              ? 'it only reads'
              : 'it changes no development object'
          }`,
        );
      }
      for (const member of cluster?.members ?? [called]) {
        if (out.includes(member)) continue;
        if (profile === 'analysis' && !family.reads.has(member)) {
          throw new Error(
            `the use case ${useCase.name} calls ${called}, whose cluster ${cluster?.name} brings ${member}, which ${profile} does not grant: it only reads`,
          );
        }
        grants.add(member);
      }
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
  const made: { [profile in UseCaseProfile]?: readonly string[] } = {};
  for (const profile of USE_CASE_PROFILES) {
    const grants = makeProfile(family, clusters, useCases, profile);
    if (grants !== undefined) made[profile] = grants;
  }
  return made;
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
