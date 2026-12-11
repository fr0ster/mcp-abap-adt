/**
 * The one access decision (spec §5): what the model sees and what a script
 * may call. One rule (`narrowedEntries`) run once per view, with the view's
 * inputs (§5.1):
 * - the model view: deny plus script-only denied, exact allows kept whole;
 *   beside a script-only list a script-run tool is closed only by an exact
 *   deny or a stated `default-action: deny` (§5.4); a model ceiling, when
 *   given, is the model view by name, whatever the lists say (§5.3);
 * - the script view: deny denied, exact allows and every script-only entry
 *   opening what they name, beating deny.
 * Nothing configured, nothing changes: the same groups in both views.
 */
import { BaseHandlerGroup } from '../handlers/base/BaseHandlerGroup.js';
import type { IHandlerGroup } from '../handlers/interfaces.js';
import { scriptEligible } from '../scriptRuns/eligibility.js';
import { isScriptRunTool } from '../scriptRuns/tools.js';
import {
  type DeniedActions,
  namesText,
  type ToolActionPolicy,
} from './deniedActions.js';
import { NarrowedHandlerGroup } from './NarrowedHandlerGroup.js';
import {
  opens,
  underRules,
  unmatchedEntries,
  type ViewRules,
} from './withoutDenied.js';

/** Who calls: the model directly, or a script through `mcp.call`. */
export type Caller = 'model' | 'script';

export interface ToolAccessOptions {
  /**
   * The model view by name, whatever the lists say (spec §5.3); a lib
   * option only, read from no configuration.
   */
  readonly modelCeiling?: ReadonlySet<string> | undefined;
}

/**
 * tiny's model ceiling: the six script-run tools and the resource tools
 * (spec §5.3, the owner's decision 2).
 */
export const SCRIPT_MODEL_CEILING: ReadonlySet<string> = new Set([
  'RunScript',
  'StopScript',
  'GetScriptRun',
  'HandlerScriptRun',
  'HandlerScriptStop',
  'HandlerScriptGet',
  'ListResources',
  'ReadResource',
  'WriteResource',
  'WriteScript',
  'DiscardResource',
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
  /** The policy for `tool` (with `value`, that value of it) in `caller`'s view. */
  may(caller: Caller, tool: string, value?: string): boolean;
  /** Whether a script-only list or a model ceiling is given. */
  hasScriptView(): boolean;
  /** The deny and the script-only entries that name nothing of `groups`. */
  unmatched(groups: readonly IHandlerGroup[]): {
    readonly denied: readonly string[];
    readonly scriptOnly: readonly string[];
  };
  /**
   * How many tools of `groups` a script-only entry closed for everyone: out
   * of the model view, and no script may call them (spec §5.2 row 20).
   */
  closedForEveryone(groups: readonly IHandlerGroup[]): number;
}

/** `groups` with each `BaseHandlerGroup` cut to the ceiling's names. */
function underCeiling(
  groups: readonly IHandlerGroup[],
  ceiling: ReadonlySet<string>,
): IHandlerGroup[] {
  return groups.map((group) => {
    if (!(group instanceof BaseHandlerGroup)) return group;
    const entries = group.getHandlers();
    const kept = entries.filter((entry) =>
      ceiling.has(entry.toolDefinition.name),
    );
    return kept.length === entries.length
      ? group
      : new NarrowedHandlerGroup(group, kept);
  });
}

export function toolAccess(
  denied: DeniedActions,
  policy: ToolActionPolicy = {},
  options: ToolAccessOptions = {},
): ToolAccess {
  const ceiling = options.modelCeiling;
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
  const restricts =
    denied.length > 0 ||
    policy.allowedActions !== undefined ||
    policy.defaultAction === 'deny';
  const model: ViewRules = {
    // A script-only entry never hides a script-run tool (§5.4): an exact
    // one is refused by the grammar, and left out here for a list built
    // without it.
    denied: [
      ...denied,
      ...scriptOnly.filter(
        (entry) => entry.toolIsPrefix || !isScriptRunTool(entry.tool),
      ),
    ],
    whole: allowedWhole,
    allowedValues,
    defaultAllowed,
    defaultDenyStated,
    scriptOnlyGiven,
  };
  const script: ViewRules = {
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
    scriptOnlyGiven: false,
  };

  function forModel(groups: readonly BaseHandlerGroup[]): BaseHandlerGroup[];
  function forModel(groups: readonly IHandlerGroup[]): IHandlerGroup[];
  function forModel(groups: readonly IHandlerGroup[]): IHandlerGroup[] {
    if (ceiling !== undefined) return underCeiling(groups, ceiling);
    if (!restricts && !scriptOnlyGiven) return [...groups];
    return underRules(groups, model);
  }

  function forScripts(groups: readonly BaseHandlerGroup[]): BaseHandlerGroup[];
  function forScripts(groups: readonly IHandlerGroup[]): IHandlerGroup[];
  function forScripts(groups: readonly IHandlerGroup[]): IHandlerGroup[] {
    // Script-only only opens: without a restriction, nothing to open.
    if (!restricts) return [...groups];
    return underRules(groups, script);
  }

  return {
    forModel,
    forScripts,
    may(caller, tool, value) {
      if (caller === 'model') {
        return ceiling === undefined
          ? opens(model, tool, value)
          : ceiling.has(tool);
      }
      return opens(script, tool, value);
    },
    hasScriptView() {
      return scriptOnlyGiven || ceiling !== undefined;
    },
    unmatched(groups) {
      return {
        denied: unmatchedEntries(groups, denied),
        scriptOnly: unmatchedEntries(groups, scriptOnly),
      };
    },
    closedForEveryone(groups) {
      if (!scriptOnlyGiven) return 0;
      const seen = new Set(
        forModel(groups).flatMap((group) =>
          group.getHandlers().map((entry) => entry.toolDefinition.name),
        ),
      );
      return groups
        .flatMap((group) => group.getHandlers())
        .filter(
          (entry) =>
            !scriptEligible(entry) &&
            !seen.has(entry.toolDefinition.name) &&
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
  };
}
