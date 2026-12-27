/**
 * The one access decision (spec §5): what the model sees and what a script
 * may call. One decision per tool (`verdictOf`, `withoutDenied.ts`), which
 * both the views (`narrowedEntries`) and `may` (`offers`) read, run once per
 * view with the view's inputs (§5.1):
 * - the model view: deny plus script-only denied, exact allows kept whole;
 *   beside a script-only list a script-run tool is closed only by an exact
 *   deny or a stated `default-action: deny` (§5.4); a model ceiling, when
 *   given, is the model view by name, whatever the lists say (§5.3): no
 *   list reaches a ceiling tool (the profile `tiny`: its list is fixed, and
 *   the lists decide what its scripts may call — owner, 2026-12-19);
 * - the script view: deny denied, exact allows and every script-only entry
 *   opening what they name, beating deny. A named tool profile never
 *   reaches it (owner, 2026-12-16): a profile decides the model's list
 *   alone, at a start with `--profile` and after `UseProfile` alike; a
 *   script's view is the launch's bound — the restrictions and the
 *   set (`--set`; the whole of it behind tiny's ceiling).
 * Nothing configured, nothing changes: the same groups in both views.
 */

import { BACKGROUND_RUN_ACTIONS } from '../compact/scriptRuns/handleHandlerScript.js';
import { BaseHandlerGroup } from '../handlers/base/BaseHandlerGroup.js';
import type { IHandlerGroup, SapEnvironment } from '../handlers/interfaces.js';
import {
  scriptEligible,
  scriptExcludedActionsOf,
} from '../scriptRuns/eligibility.js';
import {
  accessBaseOf,
  isScriptRunTool,
  SCRIPT_RUN_TOOL_NAMES,
} from '../scriptRuns/tools.js';
import {
  type AllowedEntry,
  type DeniedActions,
  namesText,
  parseDeniedEntry,
  type ToolActionPolicy,
} from './deniedActions.js';
import { NarrowedHandlerGroup } from './NarrowedHandlerGroup.js';
import {
  offers,
  type PreparedView,
  prepared,
  servedValuesOf,
  toolNamesOf,
  underRules,
  unmatchedAsNamed,
  unmatchedEntries,
} from './withoutDenied.js';

/** Who calls: the model directly, or a script through `mcp.call`. */
export type Caller = 'model' | 'script';

/**
 * A named tool profile (named tool profiles §1): the list of what it shows,
 * parsed — what the model needs for one use case. It narrows the
 * model's view alone: a tool, a value or a row is the model's where the
 * profile and the restrictions both serve it (§5), and the model ceiling
 * still holds; a script's view is the restrictions' alone (owner,
 * 2026-12-16). What is denied stands in the restrictions.
 */
export interface ToolProfile {
  /** The profile's name, as selected (`--profile`). */
  readonly name: string;
  /** What an own profile is for, in one line; a shipped one's is its guide page's. */
  readonly purpose?: string | undefined;
  /** Exact tools and `Tool.value` actions: what the model may call. */
  readonly allowed: readonly AllowedEntry[];
}

export interface ToolAccessOptions {
  /**
   * The model view by name, whatever the lists say (spec §5.3); a lib
   * option only, read from no configuration.
   */
  readonly modelCeiling?: ReadonlySet<string> | undefined;
  /**
   * A named tool profile: the model's view lies within the profile's (the
   * intersection, never the union); a script's view is untouched by it.
   * Absent: no profile.
   */
  readonly profile?: ToolProfile | undefined;
}

/**
 * tiny's model ceiling: the script-run tools (`SCRIPT_RUN_TOOL_NAMES`, so a
 * script-run tool added there joins it) and the resource tools (spec §5.3,
 * the owner's decision 2). The stdio tiny sets carry it.
 */
export const SCRIPT_MODEL_CEILING: ReadonlySet<string> = new Set([
  ...SCRIPT_RUN_TOOL_NAMES,
  'ListResources',
  'ReadResource',
  'WriteResource',
  'WriteScript',
  'DiscardResource',
  // The guide tools, where guide providers are registered (owner).
  'FindGuide',
  'ReadGuide',
  'FindTool',
  'FindScript',
  // Compact's guide tools and its switch (spec §7), and its resources.
  'HandlerHelp',
  'HandlerResource',
]);

/**
 * tiny's model ceiling on Streamable HTTP: {@link SCRIPT_MODEL_CEILING} and
 * the long session (`SessionOpen`, `SessionClose`; compact's
 * `HandlerSession`), which a script there
 * needs to keep its instance. The Streamable HTTP tiny sets carry it.
 */
export const SCRIPT_MODEL_CEILING_HTTP: ReadonlySet<string> = new Set([
  ...SCRIPT_MODEL_CEILING,
  'SessionOpen',
  'SessionClose',
  'HandlerSession',
]);

export interface ToolAccess {
  /** The groups the model sees, each group keeping its class. */
  forModel(groups: readonly BaseHandlerGroup[]): BaseHandlerGroup[];
  forModel(groups: readonly IHandlerGroup[]): IHandlerGroup[];
  /**
   * The groups a script's policy allows; whether a script may call a tool
   * at all (`scriptEligible`) is decided where it is today.
   */
  forScripts(groups: readonly BaseHandlerGroup[]): BaseHandlerGroup[];
  forScripts(groups: readonly IHandlerGroup[]): IHandlerGroup[];
  /**
   * Whether `caller`'s view keeps `tool`, exactly as `forModel` /
   * `forScripts` build it (the pair rule, the closed rows, a tool every
   * value of which is denied); with `value`, whether its narrowed
   * definition still offers that value — a value of its dispatching
   * argument, an ADT code, an action (`unlock`) or a `TYPE.action` pair,
   * and for `UpdateSourcePart` a row (`class_main`) or an object type
   * (`CLAS/OC`). Whether a script may call the tool at all is
   * `scriptEligible`'s.
   *
   * The views, and so this answer, hold for the tools of
   * `BaseHandlerGroup`s (every group lib ships). An embedder's own
   * `IHandlerGroup` that is not one passes through `forModel` and
   * `forScripts` untouched, ceiling included, while `may` answers for its
   * tools as the lists say: restricting such a group is the embedder's.
   */
  may(caller: Caller, tool: string, value?: string): boolean;
  /** Whether a script-only list or a model ceiling is given. */
  hasScriptView(): boolean;
  /** The entries of each list that name nothing of `groups` on `environment` (not stated: on any). */
  unmatched(
    groups: readonly IHandlerGroup[],
    environment?: SapEnvironment | undefined,
  ): {
    readonly allowed: readonly string[];
    readonly denied: readonly string[];
    readonly scriptOnly: readonly string[];
  };
  /**
   * How many tools of `groups` a script-only entry closed for everyone: out
   * of the model view, and no script may call them (spec §5.2 row 20). The
   * script-run tools are not counted: script-only never closes them. Nor is
   * a tool deny, allow or the default close anyway; under a ceiling, only
   * the tools the script-only list names; nor, where `environment` is
   * stated, a tool that system does not serve.
   */
  closedForEveryone(
    groups: readonly IHandlerGroup[],
    environment?: SapEnvironment | undefined,
  ): number;
  /**
   * The actions, as `Tool.action`, a script-only entry closed for everyone
   * in a tool scripts may call: out of the model's view of the tool, and an
   * action no script may call (`scriptExcludedActionsOf`: the debugger's
   * batch, HandlerScript's but `run`). Counted as {@link closedForEveryone}
   * counts tools: not where deny, allow or the default close the action
   * anyway; under a ceiling, where the script-only list names it.
   */
  closedActionsForEveryone(
    groups: readonly IHandlerGroup[],
    environment?: SapEnvironment | undefined,
  ): readonly string[];
}

/** `groups` with each `BaseHandlerGroup` cut to the tools the ceiling keeps. */
function underCeiling(
  groups: readonly IHandlerGroup[],
  keeps: (name: string) => boolean,
): IHandlerGroup[] {
  return groups.map((group) => {
    if (!(group instanceof BaseHandlerGroup)) return group;
    const entries = group.getHandlers();
    const kept = entries.filter((entry) => keeps(entry.toolDefinition.name));
    return kept.length === entries.length
      ? group
      : new NarrowedHandlerGroup(group, kept);
  });
}

/**
 * What a ceiling cuts of the tools it keeps: compact's `HandlerScript` keeps
 * its script-run actions alone, as core's tiny serves the script-run tools
 * and no background-run tool. Built on call, as {@link wholeView} is.
 */
function ceilingCut(): PreparedView {
  const denied = BACKGROUND_RUN_ACTIONS.map((action) =>
    parseDeniedEntry(`HandlerScript.${action}`, 'the model ceiling'),
  );
  return prepared({
    denied,
    whole: [],
    allowedValues: [],
    defaultAllowed: true,
    defaultDenyStated: false,
    exactDenied: new Set(),
    denyList: denied,
    scriptOnlyGiven: false,
    profile: false,
  });
}

/**
 * A view that keeps every tool whole: what a ceiling tool offers. Built on
 * call, never at load (`withoutDenied.js` and this module import each
 * other).
 */
function wholeView(): PreparedView {
  return prepared({
    denied: [],
    whole: [],
    allowedValues: [],
    defaultAllowed: true,
    defaultDenyStated: false,
    exactDenied: new Set(),
    denyList: [],
    scriptOnlyGiven: false,
    profile: false,
  });
}

/**
 * The model's view of `profile`: an allow list with `default-action: deny`
 * stated — the restriction lists' own decision (§5.1), so a profile reads
 * as `restrictions` do, but that a value of a tool brings the parts that
 * name no object (`Narrowing.unnamed`) and the value's own ADT code
 * (`Narrowing.codeOf`). A script's view has
 * none: a profile decides the model's list alone (owner, 2026-12-16).
 */
function profileView(
  profile: ToolProfile | undefined,
): PreparedView | undefined {
  if (profile === undefined) return undefined;
  const whole = profile.allowed.filter((entry) => entry.value === undefined);
  const values = profile.allowed.filter((entry) => entry.value !== undefined);
  return prepared({
    defaultAllowed: false,
    defaultDenyStated: true,
    exactDenied: new Set(),
    denyList: [],
    denied: [],
    whole,
    allowedValues: values,
    scriptOnlyGiven: false,
    profile: true,
  });
}

export function toolAccess(
  denied: DeniedActions,
  policy: ToolActionPolicy = {},
  options: ToolAccessOptions = {},
): ToolAccess {
  const ceiling = options.modelCeiling;
  const profile = profileView(options.profile);
  const scriptOnly = policy.scriptOnlyActions ?? [];
  const scriptOnlyGiven = scriptOnly.length > 0;
  // Only exact allow entries count.
  const allowed = (policy.allowedActions ?? []).filter(
    (entry) => !entry.toolIsPrefix && !entry.valueIsPrefix,
  );
  const allowedWhole = allowed.filter((entry) => entry.value === undefined);
  const allowedValues = allowed.filter((entry) => entry.value !== undefined);
  const defaultAllowed =
    (policy.defaultAction ??
      (policy.allowedActions === undefined ? 'allow' : 'deny')) === 'allow';
  const defaultDenyStated = policy.defaultAction === 'deny';
  // What the restrictions restrict: a script's view; the model's also
  // under a profile.
  const restrictsScripts =
    denied.length > 0 ||
    policy.allowedActions !== undefined ||
    policy.defaultAction === 'deny';
  const restricts = restrictsScripts || profile !== undefined;
  const exactDenied = new Set(
    denied
      .filter((entry) => !entry.toolIsPrefix && entry.value === undefined)
      .map((entry) => entry.tool),
  );
  const model = prepared(
    {
      denied: [...denied, ...scriptOnly],
      whole: allowedWhole,
      allowedValues,
      defaultAllowed,
      defaultDenyStated,
      exactDenied,
      denyList: denied,
      // Beside a script-only list the script-run tools follow §5.4 alone, so
      // no script-only entry reaches them.
      scriptOnlyGiven,
      profile: false,
    },
    profile,
  );
  // The model view as it would be with no script-only list: what deny,
  // allow and the default close anyway.
  const withoutScriptOnly = prepared(
    {
      denied,
      whole: allowedWhole,
      allowedValues,
      defaultAllowed,
      defaultDenyStated,
      exactDenied,
      denyList: denied,
      scriptOnlyGiven: false,
      profile: false,
    },
    profile,
  );
  const script = prepared(
    {
      denied,
      whole: [
        ...allowedWhole,
        ...scriptOnly.filter((entry) => entry.value === undefined),
      ],
      allowedValues: [
        ...allowedValues,
        ...scriptOnly.filter((entry) => entry.value !== undefined),
      ],
      defaultAllowed,
      defaultDenyStated,
      exactDenied,
      denyList: denied,
      scriptOnlyGiven: false,
      profile: false,
    },
    // No profile: a script's view is the launch's bound.
  );

  /**
   * Whether the ceiling keeps `name`: by name alone, whatever the lists say
   * (no list reaches a ceiling tool); a tool that takes another's verdict
   * (RunScripts, HandlerScript run) is kept where the ceiling names its
   * base tool.
   */
  function ceilingKeeps(names: ReadonlySet<string>, name: string): boolean {
    if (names.has(name)) return true;
    const base = accessBaseOf(name);
    return base !== undefined && names.has(base);
  }

  function forModel(groups: readonly BaseHandlerGroup[]): BaseHandlerGroup[];
  function forModel(groups: readonly IHandlerGroup[]): IHandlerGroup[];
  function forModel(groups: readonly IHandlerGroup[]): IHandlerGroup[] {
    if (ceiling !== undefined) {
      const kept = underRules(
        underCeiling(groups, (name) => ceilingKeeps(ceiling, name)),
        ceilingCut(),
      );
      // The ceiling's tools whole, within the profile's model view.
      return profile === undefined ? kept : underRules(kept, profile);
    }
    if (!restricts && !scriptOnlyGiven) return [...groups];
    return underRules(groups, model);
  }

  function forScripts(groups: readonly BaseHandlerGroup[]): BaseHandlerGroup[];
  function forScripts(groups: readonly IHandlerGroup[]): IHandlerGroup[];
  function forScripts(groups: readonly IHandlerGroup[]): IHandlerGroup[] {
    // Script-only only opens: without a restriction, nothing to open; a
    // profile is the model's alone.
    if (!restrictsScripts) return [...groups];
    return underRules(groups, script);
  }

  const access: ToolAccess = {
    forModel,
    forScripts,
    may(caller, tool, value) {
      if (caller === 'script') return offers(script, tool, value);
      if (ceiling === undefined) return offers(model, tool, value);
      // The ceiling's tools whole but for what it cuts (compact's
      // HandlerScript background actions) — within the profile, where one
      // is given.
      return (
        ceilingKeeps(ceiling, tool) &&
        offers(ceilingCut(), tool, value) &&
        offers(profile ?? wholeView(), tool, value)
      );
    },
    hasScriptView() {
      // A profile narrows the model's view alone, so scripts keep a view
      // of their own beside it.
      return scriptOnlyGiven || ceiling !== undefined || profile !== undefined;
    },
    unmatched(groups, environment) {
      return {
        allowed: unmatchedAsNamed(
          toolNamesOf(groups, environment),
          policy.allowedActions ?? [],
          environment,
          servedValuesOf(groups),
        ),
        denied: unmatchedEntries(groups, denied, environment),
        scriptOnly: unmatchedEntries(groups, scriptOnly, environment),
      };
    },
    closedForEveryone(groups, environment) {
      if (!scriptOnlyGiven) return 0;
      const served = new Set(toolNamesOf(groups, environment));
      const namesIn = (view: readonly IHandlerGroup[]) =>
        new Set(
          view.flatMap((group) =>
            group.getHandlers().map((entry) => entry.toolDefinition.name),
          ),
        );
      const seen = namesIn(forModel(groups));
      // Without a ceiling, a tool deny, allow or the default close anyway is
      // not the list's doing, so it is not counted. Under a ceiling the
      // lists do not reach the model: what script-only names is counted.
      const openWithout =
        ceiling !== undefined
          ? undefined
          : namesIn(restricts ? underRules(groups, withoutScriptOnly) : groups);
      // A blind spot, left as it is: where the server has no owner of script
      // runs, no script calls anything, so every script-only tool is closed
      // for everyone; the count does not know the owner and counts only the
      // tools no script may call (row 20).
      return groups
        .flatMap((group) => group.getHandlers())
        .filter(
          (entry) =>
            served.has(entry.toolDefinition.name) &&
            !scriptEligible(entry) &&
            !isScriptRunTool(entry.toolDefinition.name) &&
            !seen.has(entry.toolDefinition.name) &&
            (openWithout === undefined ||
              openWithout.has(entry.toolDefinition.name)) &&
            scriptOnly.some(
              (each) =>
                each.value === undefined &&
                namesText(
                  each.tool,
                  each.toolIsPrefix,
                  entry.toolDefinition.name,
                ),
            ),
        ).length;
    },
    closedActionsForEveryone(groups, environment) {
      if (!scriptOnlyGiven) return [];
      const served = new Set(toolNamesOf(groups, environment));
      const closed: string[] = [];
      for (const entry of groups.flatMap((group) => group.getHandlers())) {
        const name = entry.toolDefinition.name;
        // A tool no script may call at all is closedForEveryone's.
        if (!served.has(name) || !scriptEligible(entry)) continue;
        const members = entry.toolDefinition.members;
        for (const action of scriptExcludedActionsOf(name)) {
          if (members !== undefined && !members.includes(action)) continue;
          const named = scriptOnly.some(
            (each) =>
              namesText(each.tool, each.toolIsPrefix, name) &&
              (each.value === undefined ||
                namesText(each.value, each.valueIsPrefix, action)),
          );
          if (!named || access.may('model', name, action)) continue;
          // Without a ceiling, an action deny, allow or the default close
          // anyway is not the list's doing.
          if (
            ceiling === undefined &&
            !offers(withoutScriptOnly, name, action)
          ) {
            continue;
          }
          closed.push(`${name}.${action}`);
        }
      }
      return closed;
    },
  };
  return access;
}
