/**
 * The denied actions applied once, at registration (spec §3.1): a denied
 * tool is not in its group's entries; a tool with a denied value or code is
 * narrowed — its definition rebuilt from what is left (`NARROWINGS`), its
 * call parsing the arguments with that definition before the original call
 * runs; a compact tool every value of which is denied is left out. Nothing
 * denied, nothing changes: the same groups and entries.
 */

import type { ProjectionVariant } from '../adtProjections.js';
import { hintOfActions } from '../compact/actionFacts.js';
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
import { listedTool } from '../listedTool.js';
import { answersThroughPort, throughPort } from '../resources/group';
import { accessBaseOf, isScriptRunTool } from '../scriptRuns/tools.js';
import type { WritableRow } from '../sourceParts/writableIncludes.js';
import { isCompactOutputSchema } from '../structuredAnswers/compact';
import { variantOfEnvironment } from '../variantToolSet.js';
import {
  type DeniedActions,
  type DeniedEntry,
  namesAmong,
  namesText,
  type ToolActionPolicy,
  UNLOCK_TOOL,
} from './deniedActions.js';
import { NarrowedHandlerGroup } from './NarrowedHandlerGroup.js';
import { markNarrowed } from './narrowedEntries.js';
import { NARROWINGS, type Narrowing } from './narrowing.js';
import {
  anyRowOpen,
  closedRows,
  offersRow,
  withClosedRows,
} from './partialUpdateRows.js';
import { toolAccess } from './toolAccess.js';

const VARIANTS: readonly ProjectionVariant[] = ['onprem', 'cloud'];

const UPDATE_SOURCE_PART = 'UpdateSourcePart';

/**
 * `denied` with each entry that names the 23.x unlock tool (`HandlerUnlock`,
 * `HandlerUn*`) read as HandlerWrite's action unlock too: denying the old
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
        tool: 'HandlerWrite',
        toolIsPrefix: false,
        value: 'unlock',
        valueIsPrefix: false,
      }),
    );
  return unlocks.length === 0 ? denied : [...denied, ...unlocks];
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
          entry.second === undefined &&
          namesText(entry.value, entry.valueIsPrefix, value),
      ),
  );
}

/** What is left of a narrowable tool on one variant. */
interface LeftOn {
  readonly values: readonly string[];
  /** The codes left, `undefined` when none was denied. */
  readonly codes: readonly string[] | undefined;
  /** The actions left, where the tool's actions are narrowed (HandlerWrite). */
  readonly actions: readonly string[] | undefined;
  /** Whether a call that names no value is left. */
  readonly unnamed: boolean;
  /** Whether nothing callable is left on the variant. */
  readonly empty: boolean;
  readonly allowsPair?: (type: string, action: string) => boolean;
}

interface Selection {
  readonly fallback: boolean;
  readonly denied: DeniedActions;
  readonly allowed: DeniedActions;
  /** A profile's: its values bring the tool's calls that name none. */
  readonly profile: boolean;
  /**
   * A second selection a value must pass too (a profile's, spec of named
   * tool profiles §5): the intersection, never the union.
   */
  readonly within?: Selection | undefined;
}

/** Whether unnamed values are open: in this selection and in every one it lies within. */
function fallbackOf(selection: Selection): boolean {
  return (
    selection.fallback &&
    (selection.within === undefined || fallbackOf(selection.within))
  );
}

/**
 * Whether `selection` opens the calls of `narrowing` that name no value, on
 * `variant`: where what nothing names is open, and in a profile that holds a
 * value of the tool there. A restriction's allow list opens what it names.
 */
function opensUnnamed(
  narrowing: Narrowing,
  variant: ProjectionVariant,
  selection: Selection,
): boolean {
  return (
    (selection.fallback ||
      (selection.profile &&
        narrowing.unnamed === true &&
        narrowing
          .values(variant)
          .some((value) => selects(selection.allowed, [value])))) &&
    (selection.within === undefined ||
      opensUnnamed(narrowing, variant, selection.within))
  );
}

/**
 * Whether `selection` keeps the ADT code `code`: where it keeps the code as
 * any value, and in a profile that holds a value the code stands for.
 */
function allowsCode(
  narrowing: Narrowing,
  variant: ProjectionVariant,
  selection: Selection,
  code: string,
): boolean {
  const { within, ...own } = selection;
  const action = narrowing.codeAction;
  const named = (value: string) =>
    action === undefined ? [value] : [value, action];
  const held =
    selection.profile &&
    narrowing
      .values(variant)
      .some(
        (value) =>
          narrowing.codeOf?.(variant, value) === code &&
          selects(selection.allowed, named(value)),
      );
  // A value denied as a whole closes the code that names it too.
  const linkedDenied = narrowing
    .values(variant)
    .some(
      (value) =>
        narrowing.linkedCodeOf?.(variant, value) === code &&
        deniedIn(own, named(value)),
    );
  return (
    !linkedDenied &&
    (held || allows(own, ...named(code))) &&
    (within === undefined || allowsCode(narrowing, variant, within, code))
  );
}

/**
 * Whether an entry names the call whose values are `values`: a one-value
 * entry any of them, a two-value one a pair of them (`namesAmong`).
 */
function selects(entries: DeniedActions, values: readonly string[]): boolean {
  return entries.some((entry) => namesAmong(entry, values));
}

function allows(selection: Selection, ...values: string[]): boolean {
  return (
    (selects(selection.allowed, values) ||
      (selection.fallback && !selects(selection.denied, values))) &&
    (selection.within === undefined || allows(selection.within, ...values))
  );
}

/** Whether a deny entry of `selection`, or of one it lies within, names `values` together. */
function deniedIn(selection: Selection, values: readonly string[]): boolean {
  return (
    selects(selection.denied, values) ||
    (selection.within !== undefined && deniedIn(selection.within, values))
  );
}

function leftOn(
  narrowing: Narrowing,
  variant: ProjectionVariant,
  selection: Selection,
): LeftOn {
  const all = narrowing.values(variant);
  const allActions = narrowing.actions;
  const closesPair = narrowing.closesPair;
  const codeDenied = (code: string | undefined, action: string) =>
    code !== undefined && deniedIn(selection, [code, action]);
  const allowsPair = (type: string, action: string) =>
    (narrowing.servesPair?.(variant, type, action) ?? true) &&
    allows(selection, type, action) &&
    (closesPair === undefined ||
      !closesPair(type, action, (value) => deniedIn(selection, [value]))) &&
    (narrowing.tool !== 'HandlerWrite' ||
      action !== 'lock' ||
      allows(selection, type, 'unlock')) &&
    // A denied code closes the action that takes it for the value it names.
    !(
      action === narrowing.codeAction &&
      codeDenied(narrowing.linkedCodeOf?.(variant, type), action)
    );
  const values = all.filter((value) =>
    allActions === undefined
      ? allows(selection, value)
      : allActions.some((action) => allowsPair(value, action)),
  );
  const allCodes = narrowing.codes?.(variant);
  const codes = allCodes?.filter((code) =>
    allowsCode(narrowing, variant, selection, code),
  );
  // The action that takes codes (HandlerWrite's activate) stays while a
  // code is left, its names all denied: it activates by code alone.
  const actions = allActions?.filter(
    (action) =>
      all.some((value) => allowsPair(value, action)) ||
      (action === narrowing.codeAction && (codes?.length ?? 0) > 0),
  );
  const unnamed = opensUnnamed(narrowing, variant, selection);
  const keepsUnnamed =
    fallbackOf(selection) && narrowing.tool === 'HandlerGetData';
  return {
    values,
    codes: unnamed && codes?.length === allCodes?.length ? undefined : codes,
    actions,
    unnamed,
    empty: !keepsUnnamed && values.length === 0 && (codes?.length ?? 0) === 0,
    ...(allActions === undefined ? {} : { allowsPair }),
  };
}

/** What is left of a narrowable tool on each variant. */
function leftOnBoth(
  narrowing: Narrowing,
  selection: Selection,
): { readonly onprem: LeftOn; readonly cloud: LeftOn } {
  return {
    onprem: leftOn(narrowing, 'onprem', selection),
    cloud: leftOn(narrowing, 'cloud', selection),
  };
}

/**
 * Whether `left` (of `narrowing`, on one variant) offers `value`: a value of
 * its dispatching argument, an ADT code, an action (HandlerWrite's `unlock`),
 * or a `TYPE.action` pair the pair rule leaves.
 */
function offersOn(
  narrowing: Narrowing,
  variant: ProjectionVariant,
  left: LeftOn,
  value: string,
): boolean {
  const dot = value.indexOf('.');
  if (dot !== -1) {
    const type = value.slice(0, dot);
    const action = value.slice(dot + 1);
    // A tool without the actions axis has no pair rule: the pair is offered
    // where each of its values is (T11a M1).
    if (left.allowsPair === undefined) {
      return (
        offersOn(narrowing, variant, left, type) &&
        offersOn(narrowing, variant, left, action)
      );
    }
    return (
      left.values.includes(type) &&
      (left.actions ?? []).includes(action) &&
      left.allowsPair(type, action)
    );
  }
  const codes = left.codes ?? narrowing.codes?.(variant) ?? [];
  return (
    left.values.includes(value) ||
    codes.includes(value) ||
    (left.actions ?? []).includes(value)
  );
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

/** Whether `left` takes no value, code, action or pair from `narrowing` on `variant`. */
function leavesEverything(
  narrowing: Narrowing,
  variant: ProjectionVariant,
  left: LeftOn,
): boolean {
  const values = narrowing.values(variant);
  const actions = narrowing.actions;
  return (
    left.values.length === values.length &&
    left.codes === undefined &&
    (actions === undefined ||
      (left.actions?.length === actions.length &&
        values.every((value) =>
          actions.every(
            (action) =>
              narrowing.servesPair?.(variant, value, action) === false ||
              left.allowsPair?.(value, action) === true,
          ),
        )))
  );
}

/** Of the values a launch serves (`Narrowing.servedBy`), those `variant` has. */
function onVariant(
  narrowing: Narrowing,
  variant: ProjectionVariant,
  served: readonly string[],
): readonly string[] {
  const values = narrowing.values(variant);
  return served.filter((value) => values.includes(value));
}

/** `entry` narrowed by its value entries, or left out (`undefined`). */
function narrowed(
  entry: HandlerEntry,
  given: Narrowing,
  selection: Selection,
): HandlerEntry | undefined {
  // A tool whose served values depend on its launch (compact's
  // HandlerSession, by transport) is narrowed over the values it serves.
  const served = given.servedBy?.(entry.toolDefinition);
  // Those of them the variant has (HandlerRun's PROGRAM run is on
  // premise only).
  const narrowing: Narrowing =
    served === undefined
      ? given
      : { ...given, values: (variant) => onVariant(given, variant, served) };
  const { onprem, cloud } = leftOnBoth(narrowing, selection);
  if (onprem.empty && cloud.empty) return undefined;
  // A registration serving only some actions (HandlerWrite's read-only
  // half) with none of them left is left out.
  const servesAction = narrowing.servesActionOf;
  if (
    servesAction !== undefined &&
    [onprem, cloud].every(
      (left) => !servesAction(entry.toolDefinition, left.actions),
    )
  ) {
    return undefined;
  }
  // A value list that matched nothing narrows nothing: the original entry
  // stays, unmarked, so a registry accepts a wrapper of it as of any tool.
  if (
    fallbackOf(selection) &&
    VARIANTS.every((variant) =>
      leavesEverything(
        narrowing,
        variant,
        variant === 'onprem' ? onprem : cloud,
      ),
    )
  ) {
    return entry;
  }
  // The narrowed listing keeps the tool's own rules on that variant (its
  // routes' checks, `HandlerRead`'s), where its builder states none.
  const stated = (variant: ProjectionVariant, left: LeftOn) => {
    const narrowed = narrowing.definition(
      variant,
      left.values,
      left.codes,
      left.actions,
      left.unnamed,
      left.allowsPair,
      entry.toolDefinition,
    );
    let inputSchema = withRulesOf(
      schemaOn(entry.toolDefinition, variant),
      narrowed.inputSchema,
      entry.toolDefinition.name === 'HandlerRead',
    );
    const allowsPair = left.allowsPair;
    if (
      allowsPair !== undefined &&
      narrowing.servesPair === undefined &&
      selection.allowed.length > 0
    ) {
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
  for (const variant of VARIANTS) {
    narrowing.carry?.(
      entry.toolDefinition.inputSchema,
      variants[variant].inputSchema,
    );
  }
  // A group is hinted by the actions it still serves (M6); a narrowing
  // that states its own rule (compact's HandlerScript) by that alone.
  const { readOnlyHint: originalHint, ...unhinted } = entry.toolDefinition;
  const hinted =
    narrowing.hintOf !== undefined
      ? narrowing.hintOf(unhinted, own.members ?? [])
      : hintOfActions(
          entry.toolDefinition.name,
          VARIANTS.filter((variant) => !emptyOn.has(variant)).map(
            (variant) => variants[variant].members ?? [],
          ),
        );
  const toolDefinition: ToolDefinition = {
    ...unhinted,
    ...(narrowing.hintOf === undefined && originalHint === true
      ? { readOnlyHint: true as const }
      : {}),
    ...(hinted === true ? { readOnlyHint: true as const } : {}),
    description: own.description,
    inputSchema: own.inputSchema,
    ...(own.outputSchema === undefined
      ? {}
      : { outputSchema: own.outputSchema }),
    ...(own.members !== undefined ? { members: own.members } : {}),
    ...(available !== undefined ? { available_in: available } : {}),
    ...(entry.toolDefinition.variants !== undefined ? { variants } : {}),
  };
  // A pair the narrowed definition does not refuse itself (HandlerRead's
  // type and part), and a call a deny of other values closes (HandlerWrite's
  // class include updates), are refused at the call, nothing sent.
  const closedWords = (
    args: Readonly<Record<string, unknown>>,
    variant: ProjectionVariant,
  ): string | undefined => {
    const allowsPair = (variant === 'onprem' ? onprem : cloud).allowsPair;
    const pair = narrowing.pairOf?.(args);
    if (pair !== undefined && allowsPair !== undefined) {
      if (!allowsPair(pair[0], pair[1])) {
        return `part ${pair[1]} of object_type ${pair[0]} is not served here`;
      }
    }
    return narrowing.closedCall?.(args, (...values) =>
      deniedIn(selection, values),
    );
  };
  // A call whose answer follows what else is served (HandlerHelp's
  // find_guide) is the one for the actions left; the narrowed entry is
  // narrowed again over that call.
  const { callServing, ...unserved } = entry;
  const original = callServing?.(own.members ?? []) ?? entry.call;
  const result: HandlerEntry = {
    ...unserved,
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
      if (
        narrowing.pairOf !== undefined ||
        narrowing.closedCall !== undefined
      ) {
        const words = closedWords(
          parsed.data,
          systemKindOf(context.connection) === 'cloud' ? 'cloud' : 'onprem',
        );
        if (words !== undefined) {
          throw new Error(
            `Input validation error: Invalid arguments for tool ${entry.toolDefinition.name}: ${words}`,
          );
        }
      }
      return original(context, parsed.data);
    },
  };
  // It answers through the port its original does (HandlerResource): the
  // native resources follow it.
  return answersThroughPort(entry) ? throughPort(result) : result;
}

/**
 * One view's inputs (spec §5.1): the model's or a script's. Built by
 * `toolAccess`; `prepared` and `narrowedEntries` read nothing else.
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
  /** The tools an exact, value-less deny entry names (the deny list's alone). */
  readonly exactDenied: ReadonlySet<string>;
  /**
   * The deny list's own entries (no script-only entry): what a tool that
   * takes another's verdict reads for an entry naming it alone
   * (`ownVerdict`).
   */
  readonly denyList: DeniedActions;
  /**
   * The model view beside a script-only list (spec §5.4): a script-run tool
   * is closed only by `exactDenied` or a stated `default-action: deny`, one
   * of its actions also by a deny entry that names it.
   * Always `false` in the script view.
   */
  readonly scriptOnlyGiven: boolean;
  /** Whether the rules are a profile's, not the restrictions'. */
  readonly profile: boolean;
}

/** A view's rules with the derived denials and the closed rows computed once. */
export interface PreparedView {
  readonly rules: ViewRules;
  readonly denied: DeniedActions;
  readonly closed: ReadonlyMap<WritableRow, string>;
  /**
   * A second view this one lies within (a profile's, named tool profiles
   * §5): a tool, a value or a row is kept only where both keep it.
   */
  readonly within?: PreparedView | undefined;
}

/** `rules` prepared, lying `within` a second view when given. */
export function prepared(
  rules: ViewRules,
  within?: PreparedView,
): PreparedView {
  return {
    ...(within === undefined ? {} : { within }),
    rules,
    denied: [...withUnlockAction(rules.denied)],
    // The full set's Update<Type> denials close UpdateSourcePart's rows.
    closed: closedRows(rules.denied),
  };
}

/** What a view does with one tool: the one decision both answers read. */
type Verdict =
  | { readonly kind: 'whole' }
  | { readonly kind: 'closed' }
  | { readonly kind: 'rows'; readonly closed: ReadonlyMap<WritableRow, string> }
  | {
      readonly kind: 'narrowed';
      readonly narrowing: Narrowing;
      readonly selection: Selection;
    };

const WHOLE: Verdict = { kind: 'whole' };
const CLOSED: Verdict = { kind: 'closed' };

/**
 * Whether the script-run tool `name` stays open, for the values no entry
 * names, in the model view beside a script-only list (spec §5.4): closed by
 * an exact deny or a stated `default-action: deny`; a pattern and an
 * allowlist's implicit default skip it.
 */
function scriptRunOpen(rules: ViewRules, name: string): boolean {
  return !rules.defaultDenyStated && !rules.exactDenied.has(name);
}

/**
 * A tool that takes another's verdict (`accessBaseOf`: RunScripts,
 * HandlerScript run) named in `rules` by an entry that does not name its
 * base `base`: such an allow opens it, such a deny closes it (an allow
 * beating it, as it beats every denial) — an operator's deny that matches
 * the tool is never ignored. Entries naming both, or none: `undefined`,
 * the base tool decides.
 */
function ownVerdict(
  rules: ViewRules,
  name: string,
  base: string,
): 'open' | 'closed' | undefined {
  const itsOwn = (entry: DeniedEntry) =>
    deniesTool(entry, name) && !deniesTool(entry, base);
  if (rules.whole.some(itsOwn)) return 'open';
  if (rules.denyList.some(itsOwn)) return 'closed';
  return undefined;
}

/**
 * What two views both keep of one tool: closed where either closes it,
 * the narrower where one narrows it, both selections where both do (a
 * value passes both), the rows either closes.
 */
function meet(first: Verdict, second: Verdict): Verdict {
  if (first.kind === 'closed' || second.kind === 'closed') return CLOSED;
  if (first.kind === 'whole') return second;
  if (second.kind === 'whole') return first;
  if (first.kind === 'rows' && second.kind === 'rows') {
    return {
      kind: 'rows',
      closed: new Map([...first.closed, ...second.closed]),
    };
  }
  if (first.kind === 'narrowed' && second.kind === 'narrowed') {
    return {
      kind: 'narrowed',
      narrowing: first.narrowing,
      selection: { ...first.selection, within: second.selection },
    };
  }
  // Rows beside a narrowing: never met, no tool has both
  // (`UpdateSourcePart` has rows and no narrowing).
  return first.kind === 'rows' ? first : second;
}

function verdictOf(view: PreparedView, name: string): Verdict {
  const own = rulesVerdictOf(view, name);
  return view.within === undefined
    ? own
    : meet(own, verdictOf(view.within, name));
}

function rulesVerdictOf(view: PreparedView, name: string): Verdict {
  const rules = view.rules;
  // RunScripts / HandlerScript run: its base tool's verdict, whatever
  // produced it, unless an entry names it and not its base.
  const base = accessBaseOf(name);
  if (base !== undefined) {
    const own = ownVerdict(rules, name, base);
    if (own === 'open') return WHOLE;
    if (own === 'closed') return CLOSED;
    return rulesVerdictOf(view, base);
  }
  if (rules.whole.some((entry) => deniesTool(entry, name))) return WHOLE;
  // An entry that names one of its actions (`HandlerScript.run`) holds as
  // for any tool; no script-only entry reaches it.
  const scriptRun = rules.scriptOnlyGiven && isScriptRunTool(name);
  const fallback = scriptRun
    ? scriptRunOpen(rules, name)
    : rules.defaultAllowed &&
      !view.denied.some((each) => deniesTool(each, name));
  const narrowing = NARROWINGS.get(name);
  const allowed = valueEntries(rules.allowedValues, name);
  if (!fallback && (narrowing === undefined || allowed.length === 0)) {
    return CLOSED;
  }
  if (name === UPDATE_SOURCE_PART && view.closed.size > 0) {
    return { kind: 'rows', closed: view.closed };
  }
  const denied = valueEntries(scriptRun ? rules.denyList : view.denied, name);
  if (narrowing === undefined || (fallback && denied.length === 0)) {
    return WHOLE;
  }
  return {
    kind: 'narrowed',
    narrowing,
    selection: { fallback, denied, allowed, profile: rules.profile },
  };
}

const EVERY_VALUE: Selection = {
  fallback: true,
  denied: [],
  allowed: [],
  profile: false,
};

/**
 * Whether `view` keeps the tool `name` (with `value`, whether its narrowed
 * definition still offers that value), as `narrowedEntries` builds it. A
 * value is a value of the tool's dispatching argument, an ADT code, an
 * action (`unlock`) or a `TYPE.action` pair; `UpdateSourcePart`'s a row
 * (`class_main`) or an object type (`CLAS/OC`). A tool with no values
 * answers a value as it answers its name.
 */
export function offers(
  view: PreparedView,
  name: string,
  value?: string,
): boolean {
  const verdict = verdictOf(view, name);
  if (verdict.kind === 'closed') return false;
  if (verdict.kind === 'rows' || name === UPDATE_SOURCE_PART) {
    const closed: ReadonlyMap<WritableRow, string> =
      verdict.kind === 'rows' ? verdict.closed : new Map();
    return value === undefined ? anyRowOpen(closed) : offersRow(closed, value);
  }
  const narrowing =
    verdict.kind === 'narrowed' ? verdict.narrowing : NARROWINGS.get(name);
  if (narrowing === undefined) return true;
  const { onprem, cloud } = leftOnBoth(
    narrowing,
    verdict.kind === 'narrowed' ? verdict.selection : EVERY_VALUE,
  );
  if (value === undefined) return !(onprem.empty && cloud.empty);
  return (
    offersOn(narrowing, 'onprem', onprem, value) ||
    offersOn(narrowing, 'cloud', cloud, value)
  );
}

/** One group's entries with a view applied; `undefined`: unchanged. */
function narrowedEntries(
  entries: readonly HandlerEntry[],
  view: PreparedView,
): HandlerEntry[] | undefined {
  let changed = false;
  const out: HandlerEntry[] = [];
  for (const entry of entries) {
    const verdict = verdictOf(view, entry.toolDefinition.name);
    if (verdict.kind === 'whole') {
      out.push(entry);
      continue;
    }
    changed = true;
    const kept =
      verdict.kind === 'closed'
        ? undefined
        : verdict.kind === 'rows'
          ? withClosedRows(entry, verdict.closed)
          : narrowed(entry, verdict.narrowing, verdict.selection);
    if (kept !== undefined) {
      if (kept !== entry) markNarrowed(kept);
      out.push(kept);
    }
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
 * `groups` with `view` applied to each `BaseHandlerGroup`; a group that is
 * not one is an embedder's own, its tools its own.
 */
export function underRules(
  groups: readonly IHandlerGroup[],
  view: PreparedView,
): IHandlerGroup[] {
  return groups.map((group) => {
    if (!(group instanceof BaseHandlerGroup)) return group;
    const entries = narrowedEntries(group.getHandlers(), view);
    return entries === undefined
      ? group
      : new NarrowedHandlerGroup(group, entries);
  });
}

/**
 * Whether a two-value `entry` names something of `narrowing` on one of
 * `variants`: its first value one of the tool's names (a value, a code, an
 * action), its second another — a name, or a part of the first.
 */
function namesPairOf(
  entry: DeniedEntry,
  narrowing: Narrowing,
  variants: readonly ProjectionVariant[],
  servedActions: readonly string[] | undefined,
): boolean {
  const value = entry.value;
  const second = entry.second;
  if (value === undefined || second === undefined) return false;
  const seconds = entry.secondIsPrefix === true;
  const actions = servedActions ?? narrowing.actions ?? [];
  return variants.some((variant) => {
    const types = narrowing.values(variant);
    const names = [...types, ...(narrowing.codes?.(variant) ?? []), ...actions];
    // A type and an action name a pair only where the tool serves it
    // (HandlerWrite's create takes no PROGRAM on cloud).
    const served = (first: string, other: string) => {
      const servesPair = narrowing.servesPair;
      if (servesPair === undefined) return true;
      if (types.includes(first) && actions.includes(other)) {
        return servesPair(variant, first, other);
      }
      if (actions.includes(first) && types.includes(other)) {
        return servesPair(variant, other, first);
      }
      return true;
    };
    return names.some(
      (first) =>
        namesText(value, false, first) &&
        (names.some(
          (other) =>
            other !== first &&
            namesText(second, seconds, other) &&
            served(first, other),
        ) ||
          (narrowing.parts?.(variant, first) ?? []).some((part) =>
            namesText(second, seconds, part),
          )),
    );
  });
}

/** Whether `entry` names anything of `tools` (by name) on one of `variants`. */
function matches(
  entry: DeniedEntry,
  tools: readonly string[],
  variants: readonly ProjectionVariant[],
  served?: ServedValues,
): boolean {
  if (entry.value === undefined) {
    return tools.some((tool) => deniesTool(entry, tool));
  }
  const narrowing = NARROWINGS.get(entry.tool);
  if (narrowing === undefined || !tools.includes(entry.tool)) return false;
  const servedActions = served?.actions.get(entry.tool);
  if (entry.second !== undefined)
    return namesPairOf(entry, narrowing, variants, servedActions);
  const actions = servedActions ?? narrowing.actions ?? [];
  if (leftOf(actions, [entry]).length < actions.length) return true;
  const valuesOn = (variant: ProjectionVariant) => {
    const launched = served?.values.get(entry.tool);
    return launched === undefined
      ? narrowing.values(variant)
      : onVariant(narrowing, variant, launched);
  };
  return variants.some(
    (variant) =>
      leftOf(valuesOn(variant), [entry]).length < valuesOn(variant).length ||
      leftOf(narrowing.codes?.(variant) ?? [], [entry]).length <
        (narrowing.codes?.(variant) ?? []).length,
  );
}

/** What the tools of a launch serve where it depends on the launch, by name. */
export interface ServedValues {
  /**
   * The values a tool serves where they depend on its launch
   * (`Narrowing.servedBy`: compact's HandlerSession, by transport).
   */
  readonly values: ReadonlyMap<string, readonly string[]>;
  /**
   * The actions its registrations serve together, where one serves only
   * some (`Narrowing.servesActionOf`: HandlerWrite's read-only half).
   */
  readonly actions: ReadonlyMap<string, readonly string[]>;
}

/** {@link ServedValues} of `groups`. */
export function servedValuesOf(groups: readonly IHandlerGroup[]): ServedValues {
  const values = new Map<string, readonly string[]>();
  const actions = new Map<string, readonly string[]>();
  for (const group of groups) {
    for (const { toolDefinition } of group.getHandlers()) {
      const narrowing = NARROWINGS.get(toolDefinition.name);
      const own = narrowing?.servedBy?.(toolDefinition);
      if (own !== undefined) values.set(toolDefinition.name, own);
      const servesActionOf = narrowing?.servesActionOf;
      if (servesActionOf !== undefined && narrowing?.actions !== undefined) {
        const before = actions.get(toolDefinition.name) ?? [];
        const now = narrowing.actions.filter(
          (action) =>
            before.includes(action) || servesActionOf(toolDefinition, [action]),
        );
        actions.set(toolDefinition.name, now);
      }
    }
  }
  return { values, actions };
}

/** The names of the tools of `groups` listed on `environment`; on none stated, all. */
export function toolNamesOf(
  groups: readonly IHandlerGroup[],
  environment?: SapEnvironment | undefined,
): readonly string[] {
  return groups.flatMap((group) =>
    group
      .getHandlers()
      .map((entry) => entry.toolDefinition)
      .filter((definition) => listedTool(definition, environment).listed)
      .map((definition) => definition.name),
  );
}

/** The variants a start may meet: the one `environment` names; none stated, both. */
function variantsOn(
  environment: SapEnvironment | undefined,
): readonly ProjectionVariant[] {
  return environment === undefined
    ? VARIANTS
    : [variantOfEnvironment(environment)];
}

/**
 * The entries of `list` that name no tool, value or code of `tools` (on
 * `environment`, where one is stated) as written: the 23.x unlock tool is one, whatever action it became.
 */
export function unmatchedAsNamed(
  tools: readonly string[],
  list: DeniedActions,
  environment?: SapEnvironment | undefined,
  served?: ServedValues,
): readonly string[] {
  const variants = variantsOn(environment);
  return list
    .filter((entry) => !matches(entry, tools, variants, served))
    .map((entry) => entry.text);
}

/** The entries of `denied` that name no tool, value or code of `groups` on `environment`; none stated, on either variant. */
export function unmatchedEntries(
  groups: readonly IHandlerGroup[],
  denied: DeniedActions,
  environment?: SapEnvironment | undefined,
): readonly string[] {
  return unmatchedAmong(
    toolNamesOf(groups, environment),
    denied,
    environment,
    servedValuesOf(groups),
  );
}

/** `unmatchedEntries` against the tools `tools` names. */
export function unmatchedAmong(
  tools: readonly string[],
  denied: DeniedActions,
  environment?: SapEnvironment | undefined,
  served?: ServedValues,
): readonly string[] {
  const variants = variantsOn(environment);
  // An entry naming the 23.x unlock tool matches through the action it
  // became.
  const unlocks = withUnlockAction(denied).slice(denied.length);
  return denied
    .filter(
      (entry) =>
        !matches(entry, tools, variants, served) &&
        !unlocks.some(
          (unlock) =>
            unlock.text === entry.text &&
            matches(unlock, tools, variants, served),
        ),
    )
    .map((entry) => entry.text);
}
