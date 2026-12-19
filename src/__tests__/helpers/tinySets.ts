/**
 * The pairs of a set and the profile `tiny` as one value, for the suites that
 * walk tool sets: each is a family's set, told apart by identity, and
 * {@link registryOf} and {@link profileOf} add the profile the launcher adds
 * (`tinyProfileOptions`). Every other set is served whole.
 */
import { compactToolSets } from '../../../compact/src/launcher';
import {
  coreToolSets,
  fullReadOnlyToolSet,
  fullToolSet,
  registryOf as registryOfSet,
  restrictedStart as restrictedStartOfSet,
  type ServedTransport,
  type ToolAccessOptions,
  type ToolSet,
  type ToolSets,
  tinyProfileOptions,
  toolSetNameOf,
} from '../../lib/toolSet';

/** `--set rw --profile tiny` over stdio. */
export const tinyToolSet: ToolSet = { ...fullToolSet };
/** `--set ro --profile tiny` over stdio. */
export const tinyReadOnlyToolSet: ToolSet = { ...fullReadOnlyToolSet };
/** `--set rw --profile tiny` over Streamable HTTP. */
export const tinyHttpToolSet: ToolSet = { ...fullToolSet };
/** `--set ro --profile tiny` over Streamable HTTP. */
export const tinyHttpReadOnlyToolSet: ToolSet = { ...fullReadOnlyToolSet };

/** The same four of compact: `ro` is what its commands start with. */
export const compactTinyToolSet: ToolSet = { ...compactToolSets.rw };
export const compactTinyReadOnlyToolSet: ToolSet = { ...compactToolSets.ro };
export const compactTinyHttpToolSet: ToolSet = { ...compactToolSets.rw };
export const compactTinyHttpReadOnlyToolSet: ToolSet = {
  ...compactToolSets.ro,
};

const TINY: ReadonlyMap<ToolSet, ServedTransport> = new Map([
  [tinyToolSet, 'stdio'],
  [tinyReadOnlyToolSet, 'stdio'],
  [tinyHttpToolSet, 'http'],
  [tinyHttpReadOnlyToolSet, 'http'],
  [compactTinyToolSet, 'stdio'],
  [compactTinyReadOnlyToolSet, 'stdio'],
  [compactTinyHttpToolSet, 'http'],
  [compactTinyHttpReadOnlyToolSet, 'http'],
]);

/** The profile options `set` is served under: `tiny`'s, or `options` alone. */
export function profileOf(
  set: ToolSet,
  options?: ToolAccessOptions,
): ToolAccessOptions | undefined {
  const transport = TINY.get(set);
  return transport === undefined
    ? options
    : { ...tinyProfileOptions(transport), ...options };
}

/** Lib's `registryOf`, a tiny pair's profile added. */
export const registryOf: typeof registryOfSet = (
  set,
  transport,
  served,
  denied,
  policy,
  options,
) =>
  registryOfSet(
    set,
    transport,
    served,
    denied,
    policy,
    profileOf(set, options),
  );

/** Lib's `restrictedStart`, a tiny pair's profile added. */
export const restrictedStart: typeof restrictedStartOfSet = (
  set,
  transport,
  served,
  restrictions,
  resourceTools,
  options,
  guideTools,
) =>
  restrictedStartOfSet(
    set,
    transport,
    served,
    restrictions,
    resourceTools,
    profileOf(set, options),
    guideTools,
  );

/** What starts a launcher that serves exactly `set`: whole, or under `tiny` for a tiny pair. */
export interface SetStart {
  /** `set` as either set of the family the launcher is handed. */
  readonly toolSet: ToolSets;
  /** The parameters that choose it. */
  readonly argv: readonly string[];
}

/** {@link SetStart} of `set`, whatever set it is, a test's own included. */
export function startOfSet(set: ToolSet): SetStart {
  return {
    toolSet: { ...coreToolSets, ro: set, rw: set },
    argv: [
      `--set=${toolSetNameOf(set)}`,
      `--profile=${TINY.has(set) ? 'tiny' : 'full'}`,
    ],
  };
}
