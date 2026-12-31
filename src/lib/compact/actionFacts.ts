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

/**
 * The groups of the compact set that carry actions, each with its actions'
 * facts: the one source (T12a M1). A group's contract takes its actions
 * from here by type (`CompactGroupContract`), and `ACTION_FACTS` is this
 * record as maps.
 */
export const GROUP_FACTS = {
  HandlerWrite: {
    create: WRITE,
    delete: WRITE,
    activate: WRITE,
    // The chain from lock to unlock: `update` takes the lock's handle.
    lock: ORDERED,
    unlock: ORDERED,
    update: ORDERED,
    delete_check: READ,
    validate: READ,
    binding_types: READ,
    activation_status: READ,
    activation_results: READ,
  },
  HandlerSearch: {
    search_source: READ,
    search_object: READ,
    where_used: READ,
    package_tree: READ,
    transports: READ,
    keyword_documentation: READ,
    inactive_objects: READ,
    adt_types: READ,
    describe: READ,
    structures: READ,
    type_info: READ,
    object_list: READ,
    browse: READ,
  },
  HandlerTest: {
    syntax: READ,
    unit_status: READ,
    unit_result: READ,
    cds_status: READ,
    cds_result: READ,
    atc_status: READ,
    atc_findings: READ,
    atc_results: READ,
    atc_result: READ,
    atc_customizing: READ,
    atc_variants: READ,
    atc_checks: READ,
  },
  // Every run (the run split, 2026-12-27): a run is no read, even where
  // the set is `ro`, so the tool carries no read-only hint.
  HandlerRun: {
    run: WRITE,
    schedule: WRITE,
    unit_run: WRITE,
    atc_run: WRITE,
  },
  HandlerFeed: {
    list: READ,
    view: READ,
  },
  HandlerTransport: {
    create_request: WRITE,
    create_task: WRITE,
    add_object: WRITE,
    remove_object: WRITE,
    move_objects: WRITE,
    sort_and_compress: WRITE,
  },
  HandlerAbapGit: {
    repos: READ,
    external_repo: READ,
    modified_objects: READ,
    staging: READ,
    checks: READ,
    file: READ,
    error_log: READ,
    link: WRITE,
    unlink: WRITE,
    pull: WRITE,
    push: WRITE,
    switch_branch: WRITE,
  },
  HandlerScript: {
    // find: compact's FindScript, joined by the launcher (2026-12-27).
    get: READ,
    list: READ,
    find: READ,
    run_get: READ,
    run_list: READ,
    run: WRITE,
    stop: WRITE,
    run_discard: WRITE,
  },
  HandlerResource: {
    read: READ,
    list: READ,
    // Keep or drop what the server keeps for the caller.
    write: WRITE,
    discard: WRITE,
  },
  HandlerSession: {
    leftover_list: READ,
    leftover_logoff: WRITE,
    open: WRITE,
    close: WRITE,
  },
  HandlerHelp: {
    find_tool: READ,
    find_guide: READ,
    read_guide: READ,
    // Changes what the server serves next (§12.5: a write, not ordered).
    use_profile: WRITE,
  },
  HandlerBatch: {
    begin: READ_ORDERED,
    end: READ_ORDERED,
    answers: READ_ORDERED,
  },
  // Each changes the debugger's state, a read of it included.
  HandlerDebug: {
    check_listener: WRITE,
    listen: WRITE,
    stop_listener: WRITE,
    attach: WRITE,
    detach_debugger: WRITE,
    terminate_debuggee: WRITE,
    terminate_debugger: WRITE,
    set_debugger_settings: WRITE,
    start: WRITE,
    get_events: WRITE,
    stop: WRITE,
    delete_debuggee: WRITE,
    end: WRITE,
    step_into: WRITE,
    step_over: WRITE,
    step_return: WRITE,
    step_continue: WRITE,
    step_run_to_line: WRITE,
    step_jump_to_line: WRITE,
    set_stack_position: WRITE,
    set_breakpoints: WRITE,
    sync_breakpoints: WRITE,
    list_breakpoints: WRITE,
    delete_breakpoint: WRITE,
    create_watchpoint: WRITE,
    list_watchpoints: WRITE,
    delete_watchpoint: WRITE,
    get_stack: WRITE,
    get_variables: WRITE,
    get_child_variables: WRITE,
    get_memory_sizes: WRITE,
    create_memory_snapshot: WRITE,
    set_variable_value: WRITE,
    get_data_preview: WRITE,
    batch_begin: WRITE,
    batch_end: WRITE,
    batch_answers: WRITE,
  },
} as const satisfies Readonly<
  Record<`Handler${string}`, Readonly<Record<string, ActionFacts>>>
>;

/** A compact group that carries actions: a key of {@link GROUP_FACTS}. */
export type FactsGroup = keyof typeof GROUP_FACTS;

/** The actions of `G`, as its facts name them. */
export type FactsActionOf<G extends FactsGroup> =
  keyof (typeof GROUP_FACTS)[G] & string;

/** The groups of the compact set that carry actions, each with its actions' facts ({@link GROUP_FACTS} as maps). */
export const ACTION_FACTS: ReadonlyMap<
  string,
  ReadonlyMap<string, ActionFacts>
> = new Map(
  Object.entries(GROUP_FACTS).map(([name, actions]) => [
    name,
    new Map(Object.entries(actions)),
  ]),
);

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
