/**
 * The compact tools a deny list narrows value by value (spec §3.1): the
 * twelve whose `object_type` / `target_type` is projected per variant, the
 * nine with a fixed `action` / `operation` (`HandlerSystem` among them), and
 * `HandlerGetData` (`sql`).
 * Each states its values per variant, its ADT codes where a code argument
 * takes them (HandlerActivate, HandlerGet), and its definition for the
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
  COMPACT_CREATE,
  COMPACT_DELETE,
  COMPACT_DELETION_CHECK,
  COMPACT_LOCK,
  COMPACT_PROFILE,
  COMPACT_READ,
  COMPACT_UPDATE,
  COMPACT_VALIDATE,
  type ProjectionVariant,
  TABLE_CODES,
  VERSIONED_KINDS,
} from '../adtProjections';
import { acceptedOf } from '../adtTypeCode';
import {
  ABAPGIT_GET_ON,
  ABAPGIT_WRITE_ON,
  handlerAbapGitDefinitionFor,
  handlerAbapGitGetDefinitionFor,
} from '../compact/abapGit/definitions';
import {
  BATCH_ACTIONS,
  handlerBatchDefinition,
} from '../compact/batch/handleHandlerBatch';
import {
  compactActivateDescription,
  compactCheckRunDescription,
  compactCreateDescription,
  compactDeleteDescription,
  compactDeletionCheckDescription,
  compactGetDescription,
  compactLockDescription,
  compactProfileRunDescription,
  compactUpdateDescription,
  compactValidateDescription,
} from '../compact/compactDescriptions';
import {
  COMPACT_MAIN_PROGRAMS,
  compactActivateSchemaFor,
  compactCheckRunSchemaFor,
  compactCreateSchemaFor,
  compactDeleteSchemaFor,
  compactDeletionCheckSchemaFor,
  compactGetSchemaFor,
  compactLockSchemaOf,
  compactProfileRunSchemaFor,
  compactUpdateSchemaFor,
  compactValidateSchemaFor,
  FEED_ACTIONS,
  handlerFeedDefinition,
  handlerGetDataDefinition,
  handlerGetDataSqlOnlyDefinition,
  handlerSystemDefinitionFor,
  handlerTransportDefinition,
  LOCK_ACTIONS,
  SYSTEM_ACTIONS,
  TRANSPORT_ACTIONS,
} from '../compact/compactSchemas';
import {
  DEBUG_BATCH_ACTIONS,
  handlerDebugBatchDefinition,
} from '../compact/debug/handleHandlerDebugBatch';
import {
  BREAKPOINT_OPERATIONS,
  handlerDebugBreakpointsDefinition,
} from '../compact/debug/handleHandlerDebugBreakpoints';
import {
  handlerDebugMaintainDefinition,
  MAINTAIN_OPERATIONS,
} from '../compact/debug/handleHandlerDebugMaintain';
import {
  handlerDebugSessionDefinition,
  SESSION_OPERATIONS,
} from '../compact/debug/handleHandlerDebugSession';
import {
  handlerDebugStepDefinition,
  STEP_OPERATIONS,
} from '../compact/debug/handleHandlerDebugStep';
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
  COMPACT_UPDATE_PARTIAL,
  handlerGetPartialDefinitionFor,
  handlerUpdatePartialDefinitionFor,
} from '../compact/sourceParts';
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
       * dispatching argument (HandlerLock's lock and unlock): with none left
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
   * code instead (HandlerActivate's list): a profile that holds the value
   * serves its code.
   */
  codeOf?(variant: ProjectionVariant, value: string): string | undefined;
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
    tool: 'HandlerActivate',
    values: (variant) => COMPACT_ACTIVATE[variant],
    codes: (variant) => ACTIVATION_CODES[variant],
    codeOf(variant, value) {
      const member = acceptedOf(value, COMPACT_ACTIVATE[variant]);
      return member === undefined ? undefined : COMPACT_ACTIVATE_ROUTES[member];
    },
    definition(variant, values, codes) {
      const members = keptOf(COMPACT_ACTIVATE[variant], values);
      return {
        description: compactActivateDescription(variant, members),
        inputSchema: compactActivateSchemaFor(members, variant, codes),
        members,
      };
    },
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
    tool: 'HandlerCreate',
    values: (variant) => COMPACT_CREATE[variant],
    definition(variant, values) {
      const members = keptOf(COMPACT_CREATE[variant], values);
      return {
        description: compactCreateDescription(variant, members),
        inputSchema: compactCreateSchemaFor(members, COMPACT_CREATE[variant]),
        members,
      };
    },
  },
  {
    tool: 'HandlerDelete',
    values: (variant) => COMPACT_DELETE[variant],
    definition(variant, values) {
      const members = keptOf(COMPACT_DELETE[variant], values);
      return {
        description: compactDeleteDescription(variant, members),
        inputSchema: compactDeleteSchemaFor(members, COMPACT_DELETE[variant]),
        members,
      };
    },
  },
  {
    tool: 'HandlerDeletionCheck',
    values: (variant) => COMPACT_DELETION_CHECK[variant],
    definition(variant, values) {
      const members = keptOf(COMPACT_DELETION_CHECK[variant], values);
      return {
        description: compactDeletionCheckDescription(variant, members),
        inputSchema: compactDeletionCheckSchemaFor(members),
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
  {
    tool: 'HandlerLock',
    values: (variant) => COMPACT_LOCK[variant],
    actions: LOCK_ACTIONS,
    definition(variant, values, _codes, actions) {
      const members = keptOf(COMPACT_LOCK[variant], values);
      const left = keptOf(LOCK_ACTIONS, actions ?? LOCK_ACTIONS);
      return {
        description: compactLockDescription(variant, members, left),
        inputSchema: compactLockSchemaOf(members, left),
        // Its actions are members too: the search texts group lock and
        // unlock words under them.
        members: [...members, ...left],
      };
    },
  },
  // Its types per variant: no program or include on the cloud.
  {
    tool: 'HandlerUpdatePartial',
    values: (variant) => COMPACT_UPDATE_PARTIAL[variant],
    definition: (variant, values) =>
      handlerUpdatePartialDefinitionFor(
        keptOf(COMPACT_UPDATE_PARTIAL[variant], values),
      ),
  },
  {
    tool: 'HandlerUpdate',
    values: (variant) => COMPACT_UPDATE[variant],
    definition(variant, values) {
      const members = keptOf(COMPACT_UPDATE[variant], values);
      return {
        description: compactUpdateDescription(variant, members),
        inputSchema: compactUpdateSchemaFor(members, COMPACT_UPDATE[variant]),
        members,
      };
    },
  },
  {
    tool: 'HandlerValidate',
    values: (variant) => COMPACT_VALIDATE[variant],
    definition(variant, values) {
      const members = keptOf(COMPACT_VALIDATE[variant], values);
      return {
        description: compactValidateDescription(variant, members),
        inputSchema: compactValidateSchemaFor(
          members,
          COMPACT_VALIDATE[variant],
        ),
        members,
      };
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
  fixed('HandlerDebugBatch', DEBUG_BATCH_ACTIONS, (values) =>
    handlerDebugBatchDefinition(keptOf(DEBUG_BATCH_ACTIONS, values)),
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
  fixed('HandlerDebugSession', SESSION_OPERATIONS, (values) =>
    handlerDebugSessionDefinition(keptOf(SESSION_OPERATIONS, values)),
  ),
  fixed('HandlerDebugStep', STEP_OPERATIONS, (values) =>
    handlerDebugStepDefinition(keptOf(STEP_OPERATIONS, values)),
  ),
  fixed('HandlerDebugBreakpoints', BREAKPOINT_OPERATIONS, (values) =>
    handlerDebugBreakpointsDefinition(keptOf(BREAKPOINT_OPERATIONS, values)),
  ),
  fixed('HandlerDebugMaintain', MAINTAIN_OPERATIONS, (values) =>
    handlerDebugMaintainDefinition(keptOf(MAINTAIN_OPERATIONS, values)),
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
  // system serves.
  {
    tool: 'HandlerAbapGitGet',
    values: (variant) => ABAPGIT_GET_ON[variant],
    definition: (variant, values) =>
      handlerAbapGitGetDefinitionFor(keptOf(ABAPGIT_GET_ON[variant], values)),
  },
  {
    tool: 'HandlerAbapGit',
    values: (variant) => ABAPGIT_WRITE_ON[variant],
    definition: (variant, values) =>
      handlerAbapGitDefinitionFor(
        variant,
        keptOf(ABAPGIT_WRITE_ON[variant], values),
      ),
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
