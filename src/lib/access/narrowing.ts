/**
 * The compact tools a deny list narrows value by value (spec §3.1): the
 * twelve whose `object_type` / `target_type` is projected per variant, the
 * ones with a fixed `action` (`HandlerSystem` among them), and
 * `HandlerGetData` (`sql`).
 * Each states its values per variant, its ADT codes where a code argument
 * takes them (HandlerWrite's activate, HandlerGet), and its definition for the
 * values and codes left — built by the same builders the tool's own
 * definition is, so with nothing removed it is the tool's definition — and
 * the members left, the names its search texts group their words under
 * (`../toolSearch/searchEntry.ts`): a hidden value's words leave.
 */

import {
  ACTIVATION_CODES,
  COMPACT_ACTIVATE,
  COMPACT_ACTIVATE_ROUTES,
  COMPACT_CHECK,
  COMPACT_PROFILE,
  COMPACT_READ,
  type ProjectionVariant,
  TABLE_CODES,
  VERSIONED_KINDS,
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
  compactCheckRunDescription,
  compactGetDescription,
  compactProfileRunDescription,
} from '../compact/compactDescriptions';
import {
  COMPACT_MAIN_PROGRAMS,
  compactCheckRunSchemaFor,
  compactGetSchemaFor,
  compactProfileRunSchemaFor,
  FEED_ACTIONS,
  handlerFeedDefinition,
  handlerGetDataDefinition,
  handlerGetDataSqlOnlyDefinition,
  handlerSystemDefinitionFor,
  handlerTransportDefinition,
  SYSTEM_ACTIONS,
  TRANSPORT_ACTIONS,
} from '../compact/compactSchemas';
import { DEBUG_ACTIONS } from '../compact/debug/actions';
import { handlerDebugDefinition } from '../compact/debug/handleHandlerDebug';
import {
  repositoryActionsOn,
  repositoryDefinitionFor,
  VERSION_HISTORY_ACTIONS,
  versionHistoryDefinitionFor,
  versionHistoryKindOn,
} from '../compact/repositoryReads';
import {
  handlerScriptDefinition,
  SCRIPT_ACTIONS,
} from '../compact/scriptRuns/handleHandlerScript';
import {
  handlerSessionDefinition,
  SESSION_ACTIONS,
} from '../compact/session/handleHandlerSession';
import {
  COMPACT_PARTIAL_TYPES,
  handlerGetPartialDefinitionFor,
} from '../compact/sourceParts';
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
import { HANDLER_GET_DRAFT_TYPES } from '../draft/draftTypes';
import type { VariantToolDefinition } from '../handlers/interfaces';
import {
  compactGetOutputSchema,
  outputSchemaField,
} from '../structuredAnswers/compact';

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
   * Whether the tool reads a part that names no object (HandlerGet's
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
    original?: { readonly description: string },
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
   * Whether the narrowed tool with `members` left is hinted read-only, where
   * its actions alone do not say it (`hintOfActions`): `original`, the
   * definition it narrows. Absent: by its actions.
   */
  hintOf?(
    original: { readonly description: string },
    members: readonly string[],
  ): boolean;
}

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

const NARROWING_LIST: readonly Narrowing[] = [
  {
    tool: 'HandlerRepository',
    values: repositoryActionsOn,
    definition: repositoryDefinitionFor,
  },
  {
    tool: 'HandlerVersionHistory',
    values: (variant) => VERSIONED_KINDS[variant],
    actions: VERSION_HISTORY_ACTIONS,
    servesPair: versionHistoryKindOn,
    definition: (variant, values, _codes, actions, _allowUnnamed, allowsPair) =>
      versionHistoryDefinitionFor(
        variant,
        values,
        actions ?? VERSION_HISTORY_ACTIONS,
        allowsPair,
      ),
  },
  {
    tool: 'HandlerCheckRun',
    values: (variant) => COMPACT_CHECK[variant],
    definition(variant, values) {
      const members = keptOf(COMPACT_CHECK[variant], values);
      return {
        description: compactCheckRunDescription(variant, members),
        inputSchema: compactCheckRunSchemaFor(members, COMPACT_CHECK[variant]),
        members,
      };
    },
  },
  {
    tool: 'HandlerGet',
    unnamed: true,
    values: (variant) => COMPACT_READ[variant],
    codes: (variant) => TABLE_CODES[variant],
    definition(variant, values, codes, _actions, allowUnnamed) {
      const members = keptOf(COMPACT_READ[variant], values);
      return {
        description: compactGetDescription(variant, members, {
          coded: codes?.length !== 0,
          unnamed: allowUnnamed !== false,
        }),
        ...outputSchemaField(
          compactGetOutputSchema(
            members,
            keptOf(COMPACT_MAIN_PROGRAMS[variant], values),
            keptOf(HANDLER_GET_DRAFT_TYPES[variant], values),
            codes ?? TABLE_CODES[variant],
            allowUnnamed !== false,
          ),
        ),
        inputSchema: compactGetSchemaFor(
          members,
          keptOf(COMPACT_MAIN_PROGRAMS[variant], values),
          codes,
          COMPACT_READ[variant],
          keptOf(HANDLER_GET_DRAFT_TYPES[variant], values),
          allowUnnamed,
        ),
        members,
      };
    },
  },
  fixed(
    'HandlerGetPartial',
    COMPACT_PARTIAL_TYPES,
    handlerGetPartialDefinitionFor,
  ),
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
    servesActionOf: (original, actions) =>
      !opensWithTag(original.description, 'read-only') ||
      keptWriteActions(actions ?? WRITE_ACTIONS).some(isWriteRead),
    codeOf(variant, value) {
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
  {
    tool: 'HandlerProfileRun',
    values: (variant) => COMPACT_PROFILE[variant],
    definition(variant, values) {
      const members = keptOf(COMPACT_PROFILE[variant], values);
      return {
        description: compactProfileRunDescription(variant, members),
        inputSchema: compactProfileRunSchemaFor(members),
        members,
      };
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
  fixed('HandlerFeed', FEED_ACTIONS, (values) =>
    handlerFeedDefinition(keptOf(FEED_ACTIONS, values)),
  ),
  // HandlerSystem's actions are the same on both variants; its words of
  // where_used's object_type are the variant's, so its definition takes it.
  {
    tool: 'HandlerSystem',
    values: () => SYSTEM_ACTIONS,
    definition: (variant, values) =>
      handlerSystemDefinitionFor(variant, keptOf(SYSTEM_ACTIONS, values)),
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
