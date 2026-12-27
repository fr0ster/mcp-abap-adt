/**
 * What each action of a compact group is, for the `readOnlyHint` of the
 * registration that serves it (M6). `read`: the action changes nothing in
 * SAP and nothing in the server state the model owns. `ordered`: it is part
 * of the update chain from lock to unlock (the owner's rule: every other
 * compact action may run in parallel) — `lock`, `unlock` and the action that
 * takes their handle, `update`. Each `read` is taken from the tool the
 * action came from today (its `[read-only]` tag); where that tool has no
 * hint, from what the action does. `run` of `HandlerScript` is no read here:
 * a run is a read only where its programs reach only reads, which core's
 * existing mark on the run definition (`readOnlyHint`) states, not this table.
 *
 * A group is hinted only when every action it serves is a read and none is
 * ordered (`hintOfActions`). `HandlerRead` and `HandlerGetData` have no
 * actions — each is a read — and are not here: their definitions carry their
 * own `[read-only]` tag. `readOnlyHintOf` is not touched.
 */

/** One action's two facts. */
export interface ActionFacts {
  readonly read: boolean;
  readonly ordered: boolean;
}

const READ: ActionFacts = { read: true, ordered: false };
const WRITE: ActionFacts = { read: false, ordered: false };
/** In the update chain from lock to unlock. */
const ORDERED: ActionFacts = { read: false, ordered: true };
/**
 * Changes nothing in SAP, but its calls run one after another: HandlerBatch
 * (spec SC15, M6) — tagged `[read-only]`, in `ORDERED_TOOLS`; no hint.
 */
const READ_ORDERED: ActionFacts = { read: true, ordered: true };

/** The facts a group's contract states per action (`contract.ts`), the same values as this table's. */
export const FACTS = {
  read: READ,
  write: WRITE,
  ordered: ORDERED,
  readOrdered: READ_ORDERED,
} as const;

/** `names`, each with `facts`. */
function all(
  names: readonly string[],
  facts: ActionFacts,
): readonly (readonly [string, ActionFacts])[] {
  return names.map((name) => [name, facts]);
}

function group(
  ...rows: readonly (readonly (readonly [string, ActionFacts])[])[]
): ReadonlyMap<string, ActionFacts> {
  return new Map(rows.flat());
}

/** The groups of the compact set that carry actions, each with its actions' facts. */
export const ACTION_FACTS: ReadonlyMap<
  string,
  ReadonlyMap<string, ActionFacts>
> = new Map([
  [
    'HandlerWrite',
    group(
      all(['create', 'delete', 'activate'], WRITE),
      // The chain from lock to unlock: `update` takes the lock's handle.
      all(['lock', 'unlock', 'update'], ORDERED),
      all(
        [
          'delete_check',
          'validate',
          'binding_types',
          'activation_status',
          'activation_results',
        ],
        READ,
      ),
    ),
  ],
  [
    'HandlerSearch',
    group(
      all(
        [
          'search_source',
          'search_object',
          'where_used',
          'package_tree',
          'transports',
          'keyword_documentation',
          'inactive_objects',
          'adt_types',
          'describe',
          'structures',
          'type_info',
          'object_list',
          'browse',
        ],
        READ,
      ),
    ),
  ],
  [
    'HandlerTest',
    group(
      all(
        [
          'syntax',
          'unit_status',
          'unit_result',
          'cds_status',
          'cds_result',
          'atc_status',
          'atc_findings',
          'atc_results',
          'atc_result',
        ],
        READ,
      ),
    ),
  ],
  [
    // Every run (the run split, 2026-12-27): a run is no read, even where
    // the set is `ro`, so the tool carries no read-only hint.
    'HandlerRun',
    group(all(['run', 'schedule', 'unit_run', 'atc_run'], WRITE)),
  ],
  ['HandlerFeed', group(all(['list', 'view'], READ))],
  [
    'HandlerTransport',
    group(
      all(
        [
          'create_request',
          'create_task',
          'add_object',
          'remove_object',
          'move_objects',
          'sort_and_compress',
        ],
        WRITE,
      ),
    ),
  ],
  [
    'HandlerAbapGit',
    group(
      all(
        [
          'repos',
          'external_repo',
          'modified_objects',
          'staging',
          'checks',
          'file',
          'error_log',
          // Counted as a read (spec §7).
          'branch_info',
        ],
        READ,
      ),
      all(['link', 'unlink', 'pull', 'push', 'switch_branch'], WRITE),
    ),
  ],
  [
    'HandlerScript',
    group(
      // find: compact's FindScript, joined by the launcher (2026-12-27).
      all(['get', 'list', 'find', 'run_get', 'run_list'], READ),
      all(['run', 'stop', 'run_discard'], WRITE),
    ),
  ],
  [
    'HandlerResource',
    group(
      all(['read', 'list'], READ),
      // Keep or drop what the server keeps for the caller.
      all(['write', 'discard'], WRITE),
    ),
  ],
  [
    'HandlerSession',
    group(
      all(['leftover_list'], READ),
      all(['leftover_logoff'], WRITE),
      all(['open', 'close'], WRITE),
    ),
  ],
  [
    'HandlerHelp',
    group(
      all(['find_tool', 'find_guide', 'read_guide'], READ),
      // Changes what the server serves next (§12.5: a write, not ordered).
      all(['use_profile'], WRITE),
    ),
  ],
  ['HandlerBatch', group(all(['begin', 'end', 'answers'], READ_ORDERED))],
  [
    'HandlerDebug',
    group(
      // Each changes the debugger's state, a read of it included.
      all(
        [
          'check_listener',
          'listen',
          'stop_listener',
          'attach',
          'detach_debugger',
          'terminate_debuggee',
          'terminate_debugger',
          'set_debugger_settings',
          'start',
          'get_events',
          'stop',
          'delete_debuggee',
          'end',
          'step_into',
          'step_over',
          'step_return',
          'step_continue',
          'step_run_to_line',
          'step_jump_to_line',
          'set_stack_position',
          'set_breakpoints',
          'sync_breakpoints',
          'list_breakpoints',
          'delete_breakpoint',
          'create_watchpoint',
          'list_watchpoints',
          'delete_watchpoint',
          'get_stack',
          'get_variables',
          'get_child_variables',
          'get_memory_sizes',
          'create_memory_snapshot',
          'set_variable_value',
          'get_data_preview',
          'batch_begin',
          'batch_end',
          'batch_answers',
        ],
        WRITE,
      ),
    ),
  ],
]);

/**
 * Whether the registration of `tool` serving `served` — its actions on each
 * system kind it is served on — is hinted: every action a read, none
 * ordered. `undefined` where `tool` has no actions of its own (its own mark
 * stands). An action the table does not know is no read.
 */
export function hintOfActions(
  tool: string,
  served: readonly (readonly string[])[],
): boolean | undefined {
  const facts = ACTION_FACTS.get(tool);
  if (facts === undefined) return undefined;
  const actions = served.flat();
  return (
    actions.length > 0 &&
    actions.every((action) => {
      const of = facts.get(action);
      return of?.read === true && !of.ordered;
    })
  );
}
