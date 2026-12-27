/**
 * The compact tools a deny list narrows value by value (spec §3.1): the
 * twelve whose `object_type` / `target_type` is projected per variant, the
 * ones with a fixed `action` (`HandlerSearch` among them), and
 * `HandlerGetData` (`sql`).
 * Each states its values per variant, its ADT codes where a code argument
 * takes them (HandlerWrite's activate, HandlerRead), and its definition for the
 * values and codes left — built by the same builders the tool's own
 * definition is, so with nothing removed it is the tool's definition — and
 * the members left, the names its search texts group their words under
 * (`../toolSearch/searchEntry.ts`): a hidden value's words leave.
 */

import type * as z from 'zod';
import {
  ACTIVATION_CODES,
  COMPACT_ACTIVATE,
  COMPACT_ACTIVATE_ROUTES,
  COMPACT_CHECK,
  COMPACT_PROFILE,
  type ProjectionVariant,
  TABLE_CODES,
} from '../adtProjections';
import { acceptedOf } from '../adtTypeCode';
import {
  ABAPGIT_ON,
  handlerAbapGitDefinitionFor,
  isAbapGitRead,
} from '../compact/abapGit/definitions';
import {
  BATCH_ACTIONS,
  handlerBatchDefinition,
} from '../compact/batch/handleHandlerBatch';
import {
  FEED_ACTIONS,
  handlerFeedDefinition,
  handlerGetDataDefinition,
  handlerGetDataSqlOnlyDefinition,
  handlerTransportDefinition,
  TRANSPORT_ACTIONS,
} from '../compact/compactSchemas';
import { DEBUG_ACTIONS } from '../compact/debug/actions';
import { handlerDebugDefinition } from '../compact/debug/handleHandlerDebug';
import {
  HANDLER_HELP,
  HELP_ACTIONS,
  handlerHelpDefinition,
  helpFacetsOf,
} from '../compact/helpGroup';
import {
  handlerReadDefinitionFor,
  READ_TYPE_PARTS,
  READ_TYPES,
  readDefaultPart,
  readPartsOn,
  servesRead,
} from '../compact/readGroup';
import {
  carryResourceOffer,
  HANDLER_RESOURCE,
  handlerResourceDefinition,
  RESOURCE_ACTIONS,
  resourceOfferOf,
} from '../compact/resourceGroup';
import {
  handlerRunDefinitionFor,
  RUN_ACTIONS,
  type RunAction,
  type RunTarget,
  runTargetsOn,
} from '../compact/runGroup';
import {
  handlerScriptDefinition,
  SCRIPT_ACTIONS,
} from '../compact/scriptRuns/handleHandlerScript';
import {
  handlerSearchDefinitionFor,
  SEARCH_ACTIONS,
} from '../compact/searchGroup';
import {
  handlerSessionDefinition,
  SESSION_ACTIONS,
} from '../compact/session/handleHandlerSession';
import { COMPACT_SOURCE_PART_CODES } from '../compact/sourceParts';
import {
  handlerTestDefinitionFor,
  TEST_ACTIONS,
} from '../compact/test/definitions';
import {
  HANDLER_WRITE,
  handlerWriteDefinitionFor,
  isTypedWriteAction,
  isWriteAction,
  isWriteRead,
  keptWriteActions,
  WRITE_ACTIONS,
  writeTypesOf,
  writeTypesOn,
} from '../compact/write/definitions';
import { opensWithTag } from '../description/toolDescription';
import type { VariantToolDefinition } from '../handlers/interfaces';

/**
 * A tool's second axis beside its values (T11a M1, spec §12.4): its
 * `action` values, which a deny entry narrows beside the dispatching
 * argument, and the pair rule over a value and an action. A `TYPE.action`
 * pair (a script's three-token `@calls`) is decided by the pair rule only
 * where the tool has the actions axis; a tool without one offers a pair
 * where it offers each of its two values (`offersOn`). A pair rule without
 * the axis does not compile.
 */
export type ActionsAxis =
  | {
      /**
       * Its `action` values, where a deny entry narrows them beside the
       * dispatching argument (HandlerWrite's actions): with none left
       * the tool is left out.
       */
      readonly actions: readonly string[];
      /**
       * Whether the tool serves the pair of values `first` and `second` (a
       * type and an action, or a type and a part) on `variant`.
       */
      servesPair?(
        variant: ProjectionVariant,
        first: string,
        second: string,
      ): boolean;
    }
  | { readonly actions?: undefined; readonly servesPair?: undefined };

/** How a deny list narrows one compact tool. */
export type Narrowing = NarrowingBase & ActionsAxis;

/** What every narrowing states. */
interface NarrowingBase {
  readonly tool: string;
  /** The values of its dispatching argument (or its modes) on `variant`. */
  values(variant: ProjectionVariant): readonly string[];
  /**
   * The values the registration `original` serves, where they depend on its
   * launch rather than the variant (compact's HandlerSession, by transport):
   * the narrowing then works over these. Absent: {@link values}.
   */
  servedBy?(original: {
    readonly members?: readonly string[] | undefined;
  }): readonly string[] | undefined;
  /** The ADT codes its code arguments take on `variant`, where it has any. */
  codes?(variant: ProjectionVariant): readonly string[];
  /**
   * Whether the tool reads a part that names no object (HandlerRead's
   * activation run): a profile that holds a value of the tool serves it.
   */
  readonly unnamed?: true;
  /**
   * The ADT code `value` stands for, where a call may name its objects by
   * code instead (HandlerWrite's activate list): a profile that holds the value
   * serves its code.
   */
  codeOf?(variant: ProjectionVariant, value: string): string | undefined;
  /**
   * The action its codes are taken by, where the tool has the actions axis
   * (HandlerWrite's activate): a grant of a code, or of a value its code
   * stands for, names it with that action.
   */
  readonly codeAction?: string;
  /**
   * The ADT code a denial of `value` as a whole closes too, where a call
   * may name the same object by code (HandlerWrite's activate, HandlerRead's
   * object_structure); with `codeAction`, a denial of that code closes the
   * value's action back.
   */
  linkedCodeOf?(variant: ProjectionVariant, value: string): string | undefined;
  /**
   * The parts of `type` a second value may name (`Tool.TYPE.part`), where
   * the tool has them.
   */
  parts?(variant: ProjectionVariant, type: string): readonly string[];
  /**
   * Its definition on `variant` with `values` left, `codes` left when a
   * code was removed (`undefined`: the code arguments as they are), and
   * `actions` left where it has them (`undefined`: every action);
   * `original`, the definition it narrows.
   */
  definition(
    variant: ProjectionVariant,
    values: readonly string[],
    codes: readonly string[] | undefined,
    actions?: readonly string[] | undefined,
    allowUnnamed?: boolean,
    allowsPair?: (first: string, second: string) => boolean,
    original?: {
      readonly description: string;
      /** Its schema, where the narrowing reads what the start listed (HandlerHelp's facets). */
      readonly inputSchema?: z.ZodObject;
    },
  ): VariantToolDefinition;
  /**
   * Whether the registration `original` serves an action of `actions` (the
   * actions a list leaves, `undefined`: every action), where a registration
   * serves only some of the tool's actions (the read-only half of
   * HandlerWrite, its reads alone): with none it is left out. Absent: it
   * serves each action left.
   */
  servesActionOf?(
    original: { readonly description: string },
    actions: readonly string[] | undefined,
  ): boolean;
  /**
   * Whether a deny entry naming another value closes the pair of `first`
   * and `second` (HandlerRead: the ADT code of a type that has source
   * parts closes its `outline` and `elements`, as a code once closed the
   * partial reads of its type); `denied` tells whether the deny list names
   * a value.
   */
  closesPair?(
    first: string,
    second: string,
    denied: (value: string) => boolean,
  ): boolean;
  /**
   * The words refusing a call that a deny entry naming other values closes
   * (HandlerWrite: a behaviour pool and a CDS test class are written as
   * `CLASS` with `include`, so denying their update closes the class's
   * include and part updates); `undefined` where it stays open. `denied`
   * tells whether the deny list names the values together.
   */
  closedCall?(
    args: Readonly<Record<string, unknown>>,
    denied: (...values: string[]) => boolean,
  ): string | undefined;
  /**
   * The pair a call names, where the narrowed definition does not refuse a
   * closed pair itself (HandlerRead: its type and its part, the default
   * part where none is given); `undefined` where it names none.
   */
  pairOf?(
    args: Readonly<Record<string, unknown>>,
  ): readonly [string, string] | undefined;
  /**
   * Carries what the definition `original` was built over to the narrowed
   * schema `narrowed` (HandlerResource's store offer), so a narrowing of the
   * narrowed tool builds it over the same. Absent: nothing to carry.
   */
  carry?(original: z.ZodObject, narrowed: z.ZodObject): void;
  /**
   * Whether the narrowed tool with `members` left is hinted read-only, where
   * its actions alone do not say it (`hintOfActions`): `original`, the
   * definition it narrows. Absent: by its actions.
   */
  hintOf?(
    original: { readonly description: string },
    members: readonly string[],
  ): boolean;
}

/**
 * The types written as a class's include (a behaviour pool's local
 * implementations, a CDS view's test classes): denying their update closes
 * the include and part updates and the include deletes of every class, and
 * denying their delete the include deletes (coarse, safe).
 */
const CLASS_INCLUDE_WRITERS = ['BEHAVIOR_IMPLEMENTATION', 'CDS_UNIT_TEST'];

/** Of `full`, those `kept` names, typed as `full` is. */
function keptOf<T extends string>(
  full: readonly T[],
  kept: readonly string[],
): T[] {
  return full.filter((value) => kept.includes(value));
}

/**
 * A narrowing whose values do not depend on the variant: its definition
 * names the values left as its members, so its search texts drop the words
 * of a value removed.
 */
function fixed(
  tool: string,
  all: readonly string[],
  build: (values: readonly string[]) => {
    readonly description: string;
    readonly inputSchema: VariantToolDefinition['inputSchema'];
    readonly outputSchema?: NonNullable<VariantToolDefinition['outputSchema']>;
  },
): Narrowing {
  return {
    tool,
    values: () => all,
    definition: (_variant, values) => ({
      ...build(values),
      members: keptOf(all, values),
    }),
  };
}

/** Whether `value` is a target `HandlerRun`'s run runs. */
function isRunTarget(value: string): value is RunTarget {
  return COMPACT_PROFILE.onprem.some((target) => target === value);
}

/** `HandlerRun`'s values with `actions`: each action but the run, and the run's `targets` where it runs. */
function runValuesOf(
  actions: readonly RunAction[],
  targets: readonly RunTarget[],
): readonly string[] {
  return [
    ...actions.filter((action) => action !== 'run'),
    ...(actions.includes('run') ? targets : []),
  ];
}

const NARROWING_LIST: readonly Narrowing[] = [
  // HandlerTest's second axis is its action: a type names the syntax check's
  // object type, and every other action takes none, so a type alone opens
  // every action (ruling T19).
  {
    tool: 'HandlerTest',
    values: (variant) => COMPACT_CHECK[variant],
    actions: TEST_ACTIONS,
    servesPair: (variant, type, action) =>
      action !== 'syntax' ||
      COMPACT_CHECK[variant].some((each) => each === type),
    definition(variant, values, _codes, actions, _unnamed, allowsPair) {
      const types = keptOf(COMPACT_CHECK[variant], values).filter(
        (type) => allowsPair?.(type, 'syntax') ?? true,
      );
      const left = keptOf(TEST_ACTIONS, actions ?? TEST_ACTIONS).filter(
        (action) => action !== 'syntax' || types.length > 0,
      );
      return handlerTestDefinitionFor(variant, left, types);
    },
  },
  // HandlerRead (T16): its types and, as the second axis, the parts each
  // answers (`HandlerRead.TYPE.part`); object_structure names its object by
  // ADT code, a code argument of its own.
  {
    tool: 'HandlerRead',
    values: (variant) => READ_TYPES[variant],
    codes: (variant) => TABLE_CODES[variant],
    actions: READ_TYPE_PARTS,
    servesPair: servesRead,
    parts: readPartsOn,
    linkedCodeOf: (_variant, type) =>
      [...COMPACT_SOURCE_PART_CODES].find(([name]) => name === type)?.[1],
    closesPair: (type, part, denied) => {
      if (part !== 'outline' && part !== 'elements') return false;
      return [...COMPACT_SOURCE_PART_CODES].some(
        ([name, code]) => name === type && denied(code),
      );
    },
    pairOf: (args) => {
      const type = args.object_type;
      const part = args.part;
      if (typeof type !== 'string' || part === 'object_structure') {
        return undefined;
      }
      return [type, typeof part === 'string' ? part : readDefaultPart(type)];
    },
    definition(variant, values, codes, actions, _allowUnnamed, allowsPair) {
      return handlerReadDefinitionFor({
        variant,
        types: keptOf(READ_TYPES[variant], values),
        parts: [
          ...keptOf(READ_TYPE_PARTS, actions ?? READ_TYPE_PARTS),
          'object_structure',
        ],
        codes: codes ?? TABLE_CODES[variant],
        allows: allowsPair ?? (() => true),
      });
    },
  },
  // Its types per action and variant (spec §12): a type is served by the
  // actions that take it; the actions that name no object (binding_types,
  // the activation run's reads) by any type. The read-only set's definition
  // (tagged, its reads alone) stays reads alone: a narrowing never gives it
  // a write back.
  {
    tool: HANDLER_WRITE,
    values: (variant) => writeTypesOn(variant),
    actions: WRITE_ACTIONS,
    servesPair: (variant, type, action) =>
      !isWriteAction(action) ||
      !isTypedWriteAction(action) ||
      writeTypesOf(action, variant).some((each) => each === type),
    codes: (variant) => ACTIVATION_CODES[variant],
    codeAction: 'activate',
    // A class include is written, and emptied by a delete, as a CLASS
    // include: a denied update of a type written so closes both.
    closedCall: (args, denied) => {
      const action = args.action;
      if (
        (action !== 'update' && action !== 'delete') ||
        args.object_type !== 'CLASS'
      ) {
        return undefined;
      }
      if (
        args.include === undefined &&
        (action === 'delete' || args.part !== 'edits')
      ) {
        return undefined;
      }
      // Its update, or for a delete (which empties the include) its delete
      // too: the same call on the class's include (review 3, Minor 8).
      const closing: readonly ('update' | 'delete')[] =
        action === 'delete' ? ['update', 'delete'] : ['update'];
      for (const type of CLASS_INCLUDE_WRITERS) {
        const by = closing.find((each) => denied(type, each));
        if (by !== undefined) {
          return `${action} of a CLASS include or part is closed here: ${type}'s ${by} is denied, and it is written as a CLASS include`;
        }
      }
      return undefined;
    },
    servesActionOf: (original, actions) =>
      !opensWithTag(original.description, 'read-only') ||
      keptWriteActions(actions ?? WRITE_ACTIONS).some(isWriteRead),
    codeOf(variant, value) {
      const member = acceptedOf(value, COMPACT_ACTIVATE[variant]);
      return member === undefined ? undefined : COMPACT_ACTIVATE_ROUTES[member];
    },
    linkedCodeOf(variant, value) {
      const member = acceptedOf(value, COMPACT_ACTIVATE[variant]);
      return member === undefined ? undefined : COMPACT_ACTIVATE_ROUTES[member];
    },
    definition: (
      variant,
      _values,
      codes,
      actions,
      _unnamed,
      allowsPair,
      original,
    ) => {
      const kept = keptWriteActions(actions ?? WRITE_ACTIONS);
      return handlerWriteDefinitionFor(
        variant,
        original !== undefined &&
          opensWithTag(original.description, 'read-only')
          ? kept.filter(isWriteRead)
          : kept,
        allowsPair,
        codes,
      );
    },
  },
  // Every run (the run split, 2026-12-27). The cloud runs a class only.
  {
    // Its values are its run targets and its other actions, each the
    // value of itself: `HandlerRun.run.CLASS` is a pair of the run and a
    // target (spec §7), `HandlerRun.unit_run` the unit-test run alone.
    tool: 'HandlerRun',
    values: (variant) => runValuesOf(RUN_ACTIONS, runTargetsOn(variant)),
    actions: RUN_ACTIONS,
    servesPair: (_variant, value, action) =>
      action === 'run' ? isRunTarget(value) : value === action,
    definition: (variant, values, _codes, actions, _unnamed, allowsPair) => {
      const targets = runTargetsOn(variant).filter(
        (target) =>
          values.includes(target) && (allowsPair?.(target, 'run') ?? true),
      );
      const left = keptOf(RUN_ACTIONS, actions ?? RUN_ACTIONS).filter(
        (action) =>
          action === 'run' ? targets.length > 0 : values.includes(action),
      );
      return handlerRunDefinitionFor(variant, left, targets);
    },
  },
  fixed('HandlerBatch', BATCH_ACTIONS, (values) =>
    handlerBatchDefinition(keptOf(BATCH_ACTIONS, values)),
  ),
  // Its actions are its transport's (spec R6): a profile's grant of the
  // long session leaves out the stdio tool, which serves the leftover ones.
  {
    ...fixed('HandlerSession', SESSION_ACTIONS, (values) =>
      handlerSessionDefinition(keptOf(SESSION_ACTIONS, values)),
    ),
    servedBy: (original) =>
      original.members === undefined
        ? undefined
        : keptOf(SESSION_ACTIONS, original.members),
  },
  fixed('HandlerDebug', DEBUG_ACTIONS, (values) =>
    handlerDebugDefinition(keptOf(DEBUG_ACTIONS, values)),
  ),
  fixed('HandlerTransport', TRANSPORT_ACTIONS, (values) =>
    handlerTransportDefinition(keptOf(TRANSPORT_ACTIONS, values)),
  ),
  // The read-only set's tag (its runs reach only reads) is carried: the
  // narrowed run keeps core's mark rule.
  {
    tool: 'HandlerScript',
    values: () => SCRIPT_ACTIONS,
    definition: (
      _variant,
      values,
      _codes,
      _actions,
      _unnamed,
      _pair,
      original,
    ) =>
      handlerScriptDefinition(
        keptOf(SCRIPT_ACTIONS, values),
        original !== undefined &&
          opensWithTag(original.description, 'read-only'),
      ),
    hintOf: (original, members) =>
      handlerScriptDefinition(
        keptOf(SCRIPT_ACTIONS, members),
        opensWithTag(original.description, 'read-only'),
      ).readOnlyHint === true,
  },
  // Its actions are what the store offers at the start (a write where it
  // keeps a kind, providers alone: read and list): a narrowing never gives
  // one back, and keeps the store's offer.
  {
    tool: HANDLER_RESOURCE,
    values: () => RESOURCE_ACTIONS,
    servedBy: (original) =>
      original.members === undefined
        ? undefined
        : keptOf(RESOURCE_ACTIONS, original.members),
    carry: (original, narrowed) => carryResourceOffer(original, narrowed),
    definition: (
      _variant,
      values,
      _codes,
      _actions,
      _unnamed,
      _pair,
      original,
    ) => {
      const { name: _name, ...definition } = handlerResourceDefinition(
        keptOf(RESOURCE_ACTIONS, values),
        original?.inputSchema === undefined
          ? { scopes: [], providersOnly: false }
          : resourceOfferOf(original.inputSchema),
      );
      return definition;
    },
  },
  // Its guide actions are what the providers offer at the start: a
  // narrowing never gives one back, and keeps the facets of find_tool.
  // use_profile is added after the filter, beside every profile
  // (`withHelpSwitch`).
  {
    tool: HANDLER_HELP,
    values: () => HELP_ACTIONS,
    servedBy: (original) =>
      original.members === undefined
        ? undefined
        : keptOf(HELP_ACTIONS, original.members),
    definition: (
      _variant,
      values,
      _codes,
      _actions,
      _unnamed,
      _pair,
      original,
    ) => {
      const { name: _name, ...definition } = handlerHelpDefinition(
        keptOf(HELP_ACTIONS, values),
        original?.inputSchema === undefined
          ? undefined
          : helpFacetsOf(original.inputSchema),
      );
      return definition;
    },
  },
  fixed('HandlerFeed', FEED_ACTIONS, (values) =>
    handlerFeedDefinition(keptOf(FEED_ACTIONS, values)),
  ),
  // HandlerSearch's actions are the same on both variants; its full tools'
  // rules are the variant's, so its definition takes it.
  {
    tool: 'HandlerSearch',
    values: () => SEARCH_ACTIONS,
    definition: (variant, values) =>
      handlerSearchDefinitionFor(variant, keptOf(SEARCH_ACTIONS, values)),
  },
  // The abapGit actions differ by kind: each variant's enum holds what that
  // system serves. The read-only set's definition (tagged, its reads alone)
  // stays reads alone: a narrowing never gives it a write back.
  {
    tool: 'HandlerAbapGit',
    values: (variant) => ABAPGIT_ON[variant],
    definition: (
      variant,
      values,
      _codes,
      _actions,
      _unnamed,
      _pair,
      original,
    ) => {
      const kept = keptOf(ABAPGIT_ON[variant], values);
      return handlerAbapGitDefinitionFor(
        variant,
        original !== undefined &&
          opensWithTag(original.description, 'read-only')
          ? kept.filter(isAbapGitRead)
          : kept,
      );
    },
  },
  {
    tool: 'HandlerGetData',
    values: () => ['sql'],
    // Its members are its modes: `sql`, and `table` (the unnamed table
    // read), a name only its search texts use.
    definition: (_variant, values, _codes, _actions, allowUnnamed) => {
      const sql = values.includes('sql');
      return allowUnnamed === false
        ? { ...handlerGetDataSqlOnlyDefinition(), members: ['sql'] }
        : {
            ...handlerGetDataDefinition(sql),
            members: sql ? ['sql', 'table'] : ['table'],
          };
    },
  },
];

/** The narrowings, by tool name. */
export const NARROWINGS: ReadonlyMap<string, Narrowing> = new Map(
  NARROWING_LIST.map((narrowing) => [narrowing.tool, narrowing]),
);

/**
 * Whether compact `tool` serves the pair `first`.`second` (a type and an
 * action) on `variant`, by its pair rule; a tool without one serves every
 * pair of the values it offers. The guides ask it of a `<action>.<type>`
 * call: the tool's schema lists the types of all its actions together.
 */
export function servesPairOn(
  tool: string,
  variant: ProjectionVariant,
  first: string,
  second: string,
): boolean {
  return NARROWINGS.get(tool)?.servesPair?.(variant, first, second) ?? true;
}
