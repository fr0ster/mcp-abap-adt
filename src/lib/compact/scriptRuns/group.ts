/**
 * Compact's `HandlerScript` (spec §7): a model's JavaScript programs run,
 * stopped and read by their handles, and the session's background runs
 * read, listed and discarded — one tool by `action`. It works on no
 * connection of the instance (`connectionless`). A script calls `run` for
 * its sub-runs (`scriptRunStart`), up to the owner's nesting depth, and no
 * other action (`scriptExcludedAction`): a sub-run has no handle, and the
 * background runs are the model's. The launcher serves the script-run
 * actions where the host gave an owner of script runs and the background-run
 * actions where it keeps background runs (`servedScriptActions`).
 */

import { opensWithTag } from '../../description/toolDescription';
import type { ScriptRunScope } from '../../handlers/groups/ScriptRunHandlersGroup';
import {
  BaseHandlerGroup,
  defineTool,
  type HandlerContext,
  type HandlerEntry,
  invalidArgumentsWords,
  stateCreatingCalls,
} from '../../handlers/index';
import { schemaFields } from '../../schemaFields';
import {
  BACKGROUND_RUN_ACTIONS,
  BUILT_SCRIPT_ACTIONS,
  HANDLER_SCRIPT,
  handleHandlerScript,
  handlerScriptDefinition,
  isScriptAction,
  SCRIPT_ACTIONS,
  SCRIPT_FIND_ACTION,
  SCRIPT_RUN_ACTIONS,
  type ScriptAction,
} from './handleHandlerScript';

/** `HandlerScript`'s entry with `actions`; `reads`: the read-only set's runs. */
function scriptEntry(
  actions: readonly ScriptAction[],
  scope: ScriptRunScope,
): HandlerEntry {
  const definition = handlerScriptDefinition(actions, scope === 'reads');
  return {
    // The bound's note is the server's, put on at registration.
    ...defineTool(definition, handleHandlerScript),
    // The runs it starts are state of the long session.
    createsState: stateCreatingCalls(definition, 'action', ['run']),
    // A script starts its sub-runs with `run`.
    scriptRunStart: true as const,
    connectionless: true as const,
  };
}

/** `reads`: the read-only compact set's — its runs reach only reads. */
export function compactScriptEntries(
  scope: ScriptRunScope,
  actions: readonly ScriptAction[] = BUILT_SCRIPT_ACTIONS,
): HandlerEntry[] {
  return [scriptEntry(actions, scope)];
}

/** The actions of the enum of `entry`'s input schema. */
function actionsOf(entry: HandlerEntry): readonly ScriptAction[] {
  return schemaFields(entry.toolDefinition.inputSchema)
    .values('action')
    .filter(isScriptAction);
}

/**
 * `entry` as the launcher serves it: `HandlerScript` keeps its script-run
 * actions only with `scriptRuns` (an owner of script runs), its
 * background-run actions only with `backgroundRuns` (a keeper of them) and
 * `find` only with `finds` (the entry the launcher joined it into,
 * `withScriptFind`: a narrowing that names `find` gives it back to an entry
 * that has no scripts to find), rebuilt from what is left, `undefined`
 * where nothing is; any other tool as it is.
 */
export function servedScriptActions(
  entry: HandlerEntry,
  owners: {
    readonly scriptRuns: boolean;
    readonly backgroundRuns: boolean;
    readonly finds?: boolean | undefined;
  },
): HandlerEntry | undefined {
  if (entry.toolDefinition.name !== HANDLER_SCRIPT) return entry;
  const served = actionsOf(entry);
  const kept = served.filter(
    (action) =>
      (owners.scriptRuns ||
        !SCRIPT_RUN_ACTIONS.some((each) => each === action)) &&
      (owners.backgroundRuns ||
        !BACKGROUND_RUN_ACTIONS.some((each) => each === action)) &&
      (owners.finds === true || action !== SCRIPT_FIND_ACTION),
  );
  if (kept.length === 0) return undefined;
  if (kept.length === served.length) return entry;
  const { readOnlyHint: _hint, ...rest } = entry.toolDefinition;
  // Tagged read-only: its runs reach only reads (the read-only set), which
  // the narrowed entry keeps, with the mark the kept actions give.
  const definition = handlerScriptDefinition(
    kept,
    opensWithTag(rest.description, 'read-only'),
  );
  const original = entry.call;
  return {
    ...entry,
    // The narrowed schema is the check of the call's arguments: an action
    // left out never reaches the handler.
    call: async (context, args) => {
      const parsed = definition.inputSchema.safeParse(args);
      if (!parsed.success) {
        throw new Error(
          invalidArgumentsWords(HANDLER_SCRIPT, parsed.error.issues),
        );
      }
      return original(context, parsed.data);
    },
    toolDefinition: {
      ...rest,
      description: definition.description,
      inputSchema: definition.inputSchema,
      members: definition.members,
      ...(definition.readOnlyHint === true
        ? { readOnlyHint: true as const }
        : {}),
    },
  };
}

/**
 * `entry` (`HandlerScript` as the launcher registered it) with `find`
 * joined in, answered by `finder` (FindScript's entry, built over the
 * launcher's view): its other actions answered as before. The schema is
 * the contract's over the actions it serves and `find`; the access filter
 * then narrows it as it narrows any action.
 */
export function withScriptFind(
  entry: HandlerEntry,
  finder: HandlerEntry,
): HandlerEntry {
  const served = actionsOf(entry).filter(
    (action) => action !== SCRIPT_FIND_ACTION,
  );
  const actions = SCRIPT_ACTIONS.filter(
    (action) => action === SCRIPT_FIND_ACTION || served.includes(action),
  );
  const { readOnlyHint: _hint, ...rest } = entry.toolDefinition;
  const definition = handlerScriptDefinition(
    actions,
    opensWithTag(rest.description, 'read-only'),
  );
  const original = entry.call;
  return {
    ...entry,
    call: async (context, args) => {
      const parsed = definition.inputSchema.safeParse(args);
      if (!parsed.success) {
        throw new Error(
          invalidArgumentsWords(HANDLER_SCRIPT, parsed.error.issues),
        );
      }
      if (parsed.data.action !== SCRIPT_FIND_ACTION) {
        return original(context, args);
      }
      const { query, max_results } = parsed.data;
      return finder.call(context, {
        ...(query === undefined ? {} : { query }),
        ...(max_results === undefined ? {} : { limit: max_results }),
      });
    },
    toolDefinition: {
      ...rest,
      description: definition.description,
      inputSchema: definition.inputSchema,
      members: definition.members,
      ...(definition.readOnlyHint === true
        ? { readOnlyHint: true as const }
        : {}),
    },
  };
}

export class CompactScriptHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'CompactScriptHandlers';

  /** `actions`: those it serves, every one where none is given. */
  constructor(
    context: HandlerContext,
    private readonly scope: ScriptRunScope = 'all',
    private readonly actions: readonly ScriptAction[] = BUILT_SCRIPT_ACTIONS,
  ) {
    super(context);
  }

  getHandlers(): HandlerEntry[] {
    return compactScriptEntries(this.scope, this.actions);
  }
}

/** `HandlerScript` with `find` joined in (`withScriptFind`), as a group the access filter narrows. */
export class JoinedScriptGroup extends BaseHandlerGroup {
  protected groupName = 'CompactScriptHandlers';

  constructor(
    context: HandlerContext,
    private readonly entry: HandlerEntry,
  ) {
    super(context);
  }

  getHandlers(): HandlerEntry[] {
    return [this.entry];
  }
}
