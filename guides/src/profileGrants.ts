/**
 * The grants of a shipped profile: the SAP tools its use cases call, with
 * what every profile holds beside them: the guide and the resource tools,
 * the script run, and the results of a background run.
 */
import type { AdtCodes } from '@mcp-abap-adt/lib/compact-shared';
import {
  offersValue,
  offersValueOrPart,
  type ProviderView,
  toolFields,
} from '@mcp-abap-adt/lib/embeddable';

/** A profile's allow list in the grammar of `allow-actions`. */
export interface ProfileGrants {
  readonly allow: readonly string[];
}

// The launcher builds its set view before the guide provider adds these reads.
const GUIDE_TOOLS: Readonly<Record<'core' | 'compact', readonly string[]>> = {
  core: ['FindGuide', 'ReadGuide', 'FindTool', 'FindScript'],
  // HandlerHelp's guide actions; its use_profile is the switch's, beside
  // every profile (spec §7).
  compact: [
    'HandlerHelp.find_tool',
    'HandlerHelp.find_guide',
    'HandlerHelp.read_guide',
    // FindScript's place: HandlerScript's find (spec §7).
    'HandlerScript.find',
  ],
};
/** The reads of resources a profile may hold alone. */
const RESOURCE_READS: Readonly<Record<'core' | 'compact', readonly string[]>> =
  {
    core: ['ListResources', 'ReadResource'],
    compact: [
      'HandlerResource',
      'HandlerResource.read',
      'HandlerResource.list',
    ],
  };
const HOUSE_TOOLS: Readonly<Record<'core' | 'compact', readonly string[]>> = {
  core: [
    'ListResources',
    'ReadResource',
    'SessionOpen',
    'SessionClose',
    'WriteResource',
    'WriteScript',
    'DiscardResource',
  ],
  compact: [
    // Every action of HandlerResource: the resources are the server's.
    'HandlerResource',
    // The long session alone: the stdio HandlerSession serves the leftover
    // sessions, which no profile holds (spec R6).
    'HandlerSession.open',
    'HandlerSession.close',
  ],
};

const SCRIPT_TOOLS: Readonly<Record<'core' | 'compact', readonly string[]>> = {
  core: ['RunScript', 'GetScriptRun', 'StopScript'],
  compact: [
    'HandlerScript.run',
    'HandlerScript.get',
    'HandlerScript.list',
    'HandlerScript.stop',
  ],
};

const BACKGROUND_RESULT_TOOLS = {
  core: ['GetBackgroundRun', 'ListBackgroundRuns', 'DiscardBackgroundRun'],
  compact: [
    'HandlerScript.run_get',
    'HandlerScript.run_list',
    'HandlerScript.run_discard',
  ],
};

/** What a shipped profile holds beside its SAP tools, by why it holds it. */
export interface HeldBeside {
  /** The guide reads: held on every launch. */
  readonly guides: readonly string[];
  /** The house tools: held where the launch serves them. */
  readonly house: readonly string[];
  /** The run of a script: held where the launch serves it. */
  readonly scripts: readonly string[];
  /** The results of a background run: held where a granted tool takes `background`. */
  readonly results: readonly string[];
}

/**
 * The tools of `family` a shipped profile holds beside its SAP tools,
 * wherever a launch serves them: the one statement `profileGrants` builds
 * from, and the compact matrix reads (T24 N5).
 */
export function heldBeside(family: 'core' | 'compact'): HeldBeside {
  return {
    guides: GUIDE_TOOLS[family],
    house: HOUSE_TOOLS[family],
    scripts: SCRIPT_TOOLS[family],
    results: BACKGROUND_RESULT_TOOLS[family],
  };
}

/** An include of a function group, its main program among them: no `object_type` of HandlerWrite's activate stands for it. */
const GROUP_INCLUDE: AdtCodes<'FUGR/I'> = 'FUGR/I';

/**
 * The ADT codes a profile names beside the values of a tool: no value opens
 * them, and what is written needs them.
 */
const GRANTED_CODES: ReadonlyMap<string, readonly string[]> = new Map([
  ['HandlerWrite.activate', [GROUP_INCLUDE]],
]);

/**
 * The grants a profile leaves out on ABAP cloud: the source of an enhancement
 * implementation is refused there with a 403, so every use case reads it on
 * premise alone. The whole set serves the tool there.
 */
const REFUSED_ON_CLOUD: ReadonlySet<string> = new Set([
  'GetEnhancementImpl',
  'HandlerRead.ENHANCEMENT_IMPLEMENTATION.metadata',
  'HandlerRead.ENHANCEMENT_IMPLEMENTATION.source',
]);

/** The codes a grant of `tool` may name beside its values. */
export function grantedCodes(tool: string): readonly string[] {
  return GRANTED_CODES.get(tool) ?? [];
}

/** Whether `view` serves `grant`: the tool, with the value or the code it names. */
export function servesGrant(view: ProviderView, grant: string): boolean {
  const name = toolName(grant);
  const tool = view.modelTools.get(name);
  if (tool === undefined) return false;
  if (grant === name) return true;
  const value = grant.slice(name.length + 1);
  const dot = value.indexOf('.');
  if (dot === -1) {
    return offersValue(tool, value) || grantedCodes(name).includes(value);
  }
  // A pair `<tool>.<value>.<second>` (`HandlerRead.CLASS.source`,
  // `HandlerWrite.activate.CLASS`): the first value offered, the second a
  // value or part the schema lists, or a code granted beside the first.
  const first = value.slice(0, dot);
  const second = value.slice(dot + 1);
  return (
    offersValue(tool, first) &&
    (offersValueOrPart(tool, second) ||
      grantedCodes(`${name}.${first}`).includes(second))
  );
}

/** Whether a profile holds `grant` in `view`: `view` serves it, and the system does not refuse it. */
export function grantsIn(view: ProviderView, grant: string): boolean {
  return (
    servesGrant(view, grant) &&
    !(view.systemKind === 'cloud' && REFUSED_ON_CLOUD.has(grant))
  );
}

/** The tool of a grant: `HandlerRead` of `HandlerRead.CLASS`. */
export function toolName(grant: string): string {
  const dot = grant.indexOf('.');
  return dot === -1 ? grant : grant.slice(0, dot);
}

/**
 * The grants of a profile with the SAP tools `tools` in `view`, with the run
 * of a script; `undefined` where only reads of resources and guides would be
 * left.
 */
export function profileGrants(
  view: ProviderView,
  tools: readonly string[],
): ProfileGrants | undefined {
  const family = view.setKind === 'compact' ? 'compact' : 'core';
  const beside = heldBeside(family);
  const served = (grant: string): boolean =>
    view.modelTools.has(toolName(grant));
  const sapTools = tools.filter(served);
  // Scripts run with the launch's access restrictions.
  const runTools = beside.scripts.filter((grant) => servesGrant(view, grant));
  if (
    sapTools.every(
      (grant) =>
        RESOURCE_READS[family].includes(grant) || beside.guides.includes(grant),
    ) &&
    runTools.length === 0
  ) {
    return undefined;
  }
  const allow = new Set([
    ...beside.guides,
    ...beside.house.filter((grant) => servesGrant(view, grant)),
    ...runTools,
    ...sapTools,
  ]);
  // Both long reads and code runs advertise the parameter that returns a
  // background run_handle. An instance without a store serves no result tools.
  // Compact dispatch values of each tool with `background` all accept it today.
  const resultTools = beside.results.filter((grant) =>
    servesGrant(view, grant),
  );
  if (
    resultTools.length > 0 &&
    [...allow].some((grant) => {
      const tool = view.modelTools.get(toolName(grant));
      return tool !== undefined && toolFields(tool).has('background');
    })
  ) {
    for (const name of resultTools) allow.add(name);
  }
  // A whole tool grant already includes its values.
  return {
    allow: [...allow].filter((grant) => {
      const name = toolName(grant);
      return grant === name || !allow.has(name);
    }),
  };
}
