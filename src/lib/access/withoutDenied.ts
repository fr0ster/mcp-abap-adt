/**
 * The denied actions applied once, at registration (spec §3.1): a denied
 * tool is not in its group's entries; a tool with a denied value or code is
 * narrowed — its definition rebuilt from what is left (`NARROWINGS`), its
 * call parsing the arguments with that definition before the original call
 * runs; a compact tool every value of which is denied is left out. Nothing
 * denied, nothing changes: the same groups and entries.
 */
import type { ProjectionVariant } from '../adtProjections.js';
import { COMPACT_SOURCE_PART_CODES } from '../compact/sourceParts';
import { systemKindOf } from '../connectionFactory.js';
import { withRulesOf } from '../handlers/argumentRules.js';
import { BaseHandlerGroup } from '../handlers/base/BaseHandlerGroup.js';
import {
  type HandlerEntry,
  type IHandlerGroup,
  invalidArgumentsWords,
  type SapEnvironment,
  schemaOn,
  type ToolDefinition,
  type VariantToolDefinition,
} from '../handlers/interfaces.js';
import { isScriptRunTool } from '../scriptRuns/tools.js';
import { isCompactOutputSchema } from '../structuredAnswers/compact';
import {
  type DeniedActions,
  type DeniedEntry,
  namesText,
  type ToolActionPolicy,
  UNLOCK_TOOL,
} from './deniedActions.js';
import { NarrowedHandlerGroup } from './NarrowedHandlerGroup.js';
import { NARROWINGS, type Narrowing } from './narrowing.js';
import { closedRows, withClosedRows } from './partialUpdateRows.js';
import { toolAccess } from './toolAccess.js';

const VARIANTS: readonly ProjectionVariant[] = ['onprem', 'cloud'];

/**
 * `denied` with each entry that names the 23.x unlock tool (`HandlerUnlock`,
 * `HandlerUn*`) read as HandlerLock's action unlock too: denying the old
 * tool closes the action it became, never leaving it open.
 */
function withUnlockAction(denied: DeniedActions): DeniedActions {
  const unlocks = denied
    .filter(
      (entry) =>
        entry.value === undefined &&
        namesText(entry.tool, entry.toolIsPrefix, UNLOCK_TOOL),
    )
    .map(
      (entry): DeniedEntry => ({
        text: entry.text,
        tool: 'HandlerLock',
        toolIsPrefix: false,
        value: 'unlock',
        valueIsPrefix: false,
      }),
    );
  return unlocks.length === 0 ? denied : [...denied, ...unlocks];
}

/**
 * The denials of the whole-source tool `from` carried onto its partial-source
 * route `to`: a `from` entry denies all of `to`; a `from.<value>` entry the
 * source-part types it names, by compact name or ADT code.
 */
function partialDenials(
  denied: DeniedActions,
  from: string,
  to: string,
  /** Further values of `from` that close a type of `to`, by compact name. */
  closing: ReadonlyMap<string, string> = new Map(),
): DeniedActions {
  const inherited: DeniedEntry[] = [];
  for (const entry of denied) {
    if (entry.tool !== from || entry.toolIsPrefix) continue;
    if (entry.value === undefined) {
      inherited.push({ ...entry, tool: to });
      continue;
    }
    const value = entry.value;
    const closed = new Set<string>();
    for (const [name, code] of COMPACT_SOURCE_PART_CODES) {
      if (
        namesText(value, entry.valueIsPrefix, name) ||
        namesText(value, entry.valueIsPrefix, code)
      ) {
        closed.add(name);
      }
    }
    for (const [name, type] of closing) {
      if (namesText(value, entry.valueIsPrefix, name)) closed.add(type);
    }
    for (const name of closed) {
      inherited.push({ ...entry, tool: to, value: name, valueIsPrefix: false });
    }
  }
  return inherited;
}

/**
 * The types written as a class's include have no partial type of their own:
 * a class's local includes, a behaviour pool (BEHAVIOR_IMPLEMENTATION, a
 * CLAS/OC), a class's ABAP Unit tests (UNIT_TEST) and a CDS view's global
 * test class (CDS_UNIT_TEST), both its test classes include, are written as
 * CLASS, so a denial of any of them closes
 * CLASS (coarse, safe).
 */
const LOCAL_INCLUDES_CLOSE_CLASS: ReadonlyMap<string, string> = new Map([
  ['LOCAL_TYPES', 'CLASS'],
  ['LOCAL_DEFINITIONS', 'CLASS'],
  ['LOCAL_MACROS', 'CLASS'],
  ['LOCAL_TEST_CLASS', 'CLASS'],
  ['UNIT_TEST', 'CLASS'],
  ['BEHAVIOR_IMPLEMENTATION', 'CLASS'],
  ['CDS_UNIT_TEST', 'CLASS'],
]);

/** Keep existing Compact read denials on the new partial-source route. */
function partialReadDenials(denied: DeniedActions): DeniedActions {
  return partialDenials(denied, 'HandlerGet', 'HandlerGetPartial');
}

/** A Compact write denial closes the partial write of the same types too. */
function partialUpdateDenials(denied: DeniedActions): DeniedActions {
  return partialDenials(
    denied,
    'HandlerUpdate',
    'HandlerUpdatePartial',
    LOCAL_INCLUDES_CLOSE_CLASS,
  );
}

/** Whether a `Tool` / `Prefix*` entry names the tool `name`. */
function deniesTool(entry: DeniedEntry, name: string): boolean {
  return (
    entry.value === undefined && namesText(entry.tool, entry.toolIsPrefix, name)
  );
}

/** The value entries for the tool `name`. */
function valueEntries(
  denied: DeniedActions,
  name: string,
): readonly DeniedEntry[] {
  return denied.filter(
    (entry) => entry.value !== undefined && entry.tool === name,
  );
}

/** Of `values`, those no value entry names. */
function leftOf(
  values: readonly string[],
  entries: readonly DeniedEntry[],
): string[] {
  return values.filter(
    (value) =>
      !entries.some(
        (entry) =>
          entry.value !== undefined &&
          namesText(entry.value, entry.valueIsPrefix, value),
      ),
  );
}

/** What is left of a narrowable tool on one variant. */
interface LeftOn {
  readonly values: readonly string[];
  /** The codes left, `undefined` when none was denied. */
  readonly codes: readonly string[] | undefined;
  /** The actions left, where the tool's actions are narrowed (HandlerLock). */
  readonly actions: readonly string[] | undefined;
  /** Whether nothing callable is left on the variant. */
  readonly empty: boolean;
  readonly allowsPair?: (type: string, action: string) => boolean;
}

interface Selection {
  readonly fallback: boolean;
  readonly denied: DeniedActions;
  readonly allowed: DeniedActions;
}

function selects(entries: DeniedActions, values: readonly string[]): boolean {
  return entries.some((entry) => {
    const value = entry.value;
    return (
      value !== undefined &&
      values.some((name) => namesText(value, entry.valueIsPrefix, name))
    );
  });
}

function allows(selection: Selection, ...values: string[]): boolean {
  return (
    selects(selection.allowed, values) ||
    (selection.fallback && !selects(selection.denied, values))
  );
}

function leftOn(
  narrowing: Narrowing,
  variant: ProjectionVariant,
  selection: Selection,
): LeftOn {
  const all = narrowing.values(variant);
  const allActions = narrowing.actions;
  const allowsPair = (type: string, action: string) =>
    allows(selection, type, action) &&
    (narrowing.tool !== 'HandlerLock' ||
      action !== 'lock' ||
      allows(selection, type, 'unlock'));
  const values = all.filter((value) =>
    allActions === undefined
      ? allows(selection, value)
      : allActions.some((action) => allowsPair(value, action)),
  );
  const actions = allActions?.filter((action) =>
    all.some((value) => allowsPair(value, action)),
  );
  const allCodes = narrowing.codes?.(variant);
  const codes = allCodes?.filter((code) => allows(selection, code));
  const keepsUnnamed =
    selection.fallback &&
    (narrowing.tool === 'HandlerGet' || narrowing.tool === 'HandlerGetData');
  return {
    values,
    codes:
      selection.fallback && codes?.length === allCodes?.length
        ? undefined
        : codes,
    actions,
    empty: !keepsUnnamed && values.length === 0 && (codes?.length ?? 0) === 0,
    ...(allActions === undefined ? {} : { allowsPair }),
  };
}

/** `environments` without those whose variant has nothing left. */
function availableOn(
  definition: ToolDefinition,
  emptyOn: ReadonlySet<ProjectionVariant>,
): readonly SapEnvironment[] | undefined {
  if (emptyOn.size === 0) return definition.available_in;
  const stated: readonly SapEnvironment[] = definition.available_in ?? [
    'onprem',
    'cloud',
    'legacy',
  ];
  return stated.filter((environment) =>
    environment === 'cloud' ? !emptyOn.has('cloud') : !emptyOn.has('onprem'),
  );
}

/** `entry` narrowed by its value entries, or left out (`undefined`). */
function narrowed(
  entry: HandlerEntry,
  narrowing: Narrowing,
  selection: Selection,
): HandlerEntry | undefined {
  const onprem = leftOn(narrowing, 'onprem', selection);
  const cloud = leftOn(narrowing, 'cloud', selection);
  if (onprem.empty && cloud.empty) return undefined;
  // The narrowed listing keeps the tool's own rules on that variant (its
  // routes' checks, `HandlerGet`'s), where its builder states none.
  const stated = (variant: ProjectionVariant, left: LeftOn) => {
    const narrowed = narrowing.definition(
      variant,
      left.values,
      left.codes,
      left.actions,
      selection.fallback,
    );
    let inputSchema = withRulesOf(
      schemaOn(entry.toolDefinition, variant),
      narrowed.inputSchema,
    );
    const allowsPair = left.allowsPair;
    if (allowsPair !== undefined && selection.allowed.length > 0) {
      inputSchema = inputSchema.superRefine((value, ctx) => {
        if (
          typeof value.object_type === 'string' &&
          !allowsPair(
            value.object_type,
            typeof value.action === 'string' ? value.action : 'lock',
          )
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['action'],
            message: 'The action is not allowed for this object type',
          });
        }
      });
    }
    const { outputSchema: narrowedOutput, ...definition } = narrowed;
    const originalOutput =
      entry.toolDefinition.variants?.[variant].outputSchema ??
      entry.toolDefinition.outputSchema;
    // Rebuild the built-in route contracts, never a host's output override.
    const outputSchema =
      originalOutput !== undefined && isCompactOutputSchema(originalOutput)
        ? (narrowedOutput ?? originalOutput)
        : originalOutput;
    return {
      ...definition,
      ...(outputSchema === undefined ? {} : { outputSchema }),
      inputSchema,
      ...(allowsPair === undefined ? {} : { allowsMemberAction: allowsPair }),
    };
  };
  const variants: { readonly [V in ProjectionVariant]: VariantToolDefinition } =
    { onprem: stated('onprem', onprem), cloud: stated('cloud', cloud) };
  const emptyOn = new Set(
    VARIANTS.filter((variant) =>
      variant === 'onprem' ? onprem.empty : cloud.empty,
    ),
  );
  const available = availableOn(entry.toolDefinition, emptyOn);
  const own = variants.onprem;
  const toolDefinition: ToolDefinition = {
    ...entry.toolDefinition,
    description: own.description,
    inputSchema: own.inputSchema,
    ...(own.outputSchema === undefined
      ? {}
      : { outputSchema: own.outputSchema }),
    ...(own.members !== undefined ? { members: own.members } : {}),
    ...(available !== undefined ? { available_in: available } : {}),
    ...(entry.toolDefinition.variants !== undefined ? { variants } : {}),
  };
  const original = entry.call;
  return {
    ...entry,
    toolDefinition,
    // The narrowed schema is the one check of the call's arguments: a
    // property it dropped (`sql_query`) never reaches the original call.
    call: async (context, args) => {
      // The narrowed schema of the connection's variant: the rules of its
      // type lists too.
      const parsed = schemaOn(
        toolDefinition,
        toolDefinition.variants === undefined
          ? undefined
          : systemKindOf(context.connection),
      ).safeParse(args);
      if (!parsed.success) {
        throw new Error(
          invalidArgumentsWords(entry.toolDefinition.name, parsed.error.issues),
        );
      }
      return original(context, parsed.data);
    },
  };
}

/**
 * One view's inputs (spec §5.1): the model's or a script's. Built by
 * `toolAccess`; `narrowedEntries` and `opens` read nothing else.
 */
export interface ViewRules {
  /** The view's denials; the derived ones (unlock, partial routes, rows) come from it. */
  readonly denied: DeniedActions;
  /** `Tool` / `Prefix*` / `*` entries that keep a tool whole, beating every denial. */
  readonly whole: DeniedActions;
  /** `Tool.value` / `Tool.prefix*` entries that open a value. */
  readonly allowedValues: DeniedActions;
  /** What nothing names: `default-action`, else `deny` with an allowlist, else `allow`. */
  readonly defaultAllowed: boolean;
  /** Whether `default-action: deny` is stated, not implied by an allowlist. */
  readonly defaultDenyStated: boolean;
  /**
   * The model view beside a script-only list (spec §5.4): a script-run tool
   * is closed only by an exact, value-less deny entry or a stated
   * `default-action: deny`. Always `false` in the script view.
   */
  readonly scriptOnlyGiven: boolean;
}

/** `denied` with the denials it carries onto the derived routes. */
function withDerived(denied: DeniedActions): DeniedActions {
  return [
    ...withUnlockAction(denied),
    ...partialReadDenials(denied),
    ...partialUpdateDenials(denied),
  ];
}

/** Whether a `whole` entry keeps the tool `name` whole. */
function keptWhole(rules: ViewRules, name: string): boolean {
  return rules.whole.some((entry) => deniesTool(entry, name));
}

/**
 * Whether the script-run tool `name` is closed in the model view beside a
 * script-only list: by an exact, value-less deny entry or a stated
 * `default-action: deny`; a pattern and an allowlist's implicit default
 * skip it (spec §5.4).
 */
function scriptRunClosed(rules: ViewRules, name: string): boolean {
  return (
    rules.defaultDenyStated ||
    rules.denied.some(
      (entry) =>
        !entry.toolIsPrefix && entry.value === undefined && entry.tool === name,
    )
  );
}

/** Whether the special rule of the script-run tools decides `name`. */
function byScriptRunRule(rules: ViewRules, name: string): boolean {
  return rules.scriptOnlyGiven && isScriptRunTool(name);
}

/**
 * Whether `rules` open the tool `name` (with `value`, that value of it), by
 * the rule `narrowedEntries` applies.
 */
export function opens(rules: ViewRules, name: string, value?: string): boolean {
  if (keptWhole(rules, name)) return true;
  if (byScriptRunRule(rules, name)) return !scriptRunClosed(rules, name);
  const denied = withDerived(rules.denied);
  const selection: Selection = {
    fallback:
      rules.defaultAllowed && !denied.some((each) => deniesTool(each, name)),
    denied: valueEntries(denied, name),
    allowed: valueEntries(rules.allowedValues, name),
  };
  if (value !== undefined) return allows(selection, value);
  return (
    selection.fallback || (NARROWINGS.has(name) && selection.allowed.length > 0)
  );
}

/** One group's entries with a view's rules applied; `undefined`: unchanged. */
function narrowedEntries(
  entries: readonly HandlerEntry[],
  rules: ViewRules,
): HandlerEntry[] | undefined {
  const denied = withDerived(rules.denied);
  // The full set's Update<Type> denials close UpdateSourcePart's rows.
  const closed = closedRows(rules.denied);
  let changed = false;
  const out: HandlerEntry[] = [];
  for (const entry of entries) {
    const name = entry.toolDefinition.name;
    if (keptWhole(rules, name)) {
      out.push(entry);
      continue;
    }
    if (byScriptRunRule(rules, name)) {
      if (scriptRunClosed(rules, name)) changed = true;
      else out.push(entry);
      continue;
    }
    const fallback =
      rules.defaultAllowed && !denied.some((each) => deniesTool(each, name));
    const narrowing = NARROWINGS.get(name);
    const allowedValues = valueEntries(rules.allowedValues, name);
    if (!fallback && (narrowing === undefined || allowedValues.length === 0)) {
      changed = true;
      continue;
    }
    if (name === 'UpdateSourcePart' && closed.size > 0) {
      changed = true;
      const kept = withClosedRows(entry, closed);
      if (kept !== undefined) out.push(kept);
      continue;
    }
    const deniedValues = valueEntries(denied, name);
    if (narrowing === undefined || (fallback && deniedValues.length === 0)) {
      out.push(entry);
      continue;
    }
    const kept = narrowed(entry, narrowing, {
      fallback,
      denied: deniedValues,
      allowed: allowedValues,
    });
    changed = true;
    if (kept !== undefined) out.push(kept);
  }
  return changed ? out : undefined;
}

/**
 * The deny list applied to `groups`, each group keeping its class: the
 * model's view (`toolAccess(denied, policy).forModel(groups)`).
 */
export function withoutDenied(
  groups: readonly BaseHandlerGroup[],
  denied: DeniedActions,
  policy?: ToolActionPolicy,
): BaseHandlerGroup[];
export function withoutDenied(
  groups: readonly IHandlerGroup[],
  denied: DeniedActions,
  policy?: ToolActionPolicy,
): IHandlerGroup[];
export function withoutDenied(
  groups: readonly IHandlerGroup[],
  denied: DeniedActions,
  policy: ToolActionPolicy = {},
): IHandlerGroup[] {
  return toolAccess(denied, policy).forModel(groups);
}

/**
 * `groups` with `rules` applied to each `BaseHandlerGroup`; a group that is
 * not one is an embedder's own, its tools its own.
 */
export function underRules(
  groups: readonly IHandlerGroup[],
  rules: ViewRules,
): IHandlerGroup[] {
  return groups.map((group) => {
    if (!(group instanceof BaseHandlerGroup)) return group;
    const entries = narrowedEntries(group.getHandlers(), rules);
    return entries === undefined
      ? group
      : new NarrowedHandlerGroup(group, entries);
  });
}

/** Whether `entry` names anything of `entries` (tools by name) on either variant. */
function matches(entry: DeniedEntry, tools: readonly HandlerEntry[]): boolean {
  if (entry.value === undefined) {
    return tools.some((tool) => deniesTool(entry, tool.toolDefinition.name));
  }
  const narrowing = NARROWINGS.get(entry.tool);
  if (
    narrowing === undefined ||
    !tools.some((tool) => tool.toolDefinition.name === entry.tool)
  ) {
    return false;
  }
  const actions = narrowing.actions ?? [];
  if (leftOf(actions, [entry]).length < actions.length) return true;
  return VARIANTS.some(
    (variant) =>
      leftOf(narrowing.values(variant), [entry]).length <
        narrowing.values(variant).length ||
      leftOf(narrowing.codes?.(variant) ?? [], [entry]).length <
        (narrowing.codes?.(variant) ?? []).length,
  );
}

/** The entries of `denied` that name no tool, value or code of `groups`. */
export function unmatchedEntries(
  groups: readonly IHandlerGroup[],
  denied: DeniedActions,
): readonly string[] {
  const tools = groups.flatMap((group) => group.getHandlers());
  // An entry naming the 23.x unlock tool matches through the action it
  // became.
  const unlocks = withUnlockAction(denied).slice(denied.length);
  return denied
    .filter(
      (entry) =>
        !matches(entry, tools) &&
        !unlocks.some(
          (unlock) => unlock.text === entry.text && matches(unlock, tools),
        ),
    )
    .map((entry) => entry.text);
}
