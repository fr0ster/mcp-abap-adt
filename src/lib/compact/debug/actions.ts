/**
 * `HandlerDebug`'s actions (compact regroup, spec §7): the operations of
 * the four debugger tools it replaces, each as its `action`, and the
 * debugger batch's, each with the `batch_` prefix — every name in
 * snake_case (§12.1). Each action states the kinds it takes: a call of a
 * kind the action does not take is refused before any request.
 */

/** The session's ABAP actions. */
export const SESSION_ABAP_ACTIONS = [
  'check_listener',
  'listen',
  'stop_listener',
  'attach',
  'detach_debugger',
  'terminate_debuggee',
  'terminate_debugger',
  'set_debugger_settings',
] as const;

/** The session's AMDP actions. */
export const SESSION_AMDP_ACTIONS = [
  'start',
  'get_events',
  'stop',
  'delete_debuggee',
] as const;

/** The steps, either kind's. */
export const STEP_ACTIONS = [
  'step_into',
  'step_over',
  'step_return',
  'step_continue',
  'step_run_to_line',
  'step_jump_to_line',
  'set_stack_position',
] as const;

/** The breakpoints and watchpoints, either kind's. */
export const BREAKPOINT_ACTIONS = [
  'set_breakpoints',
  'sync_breakpoints',
  'list_breakpoints',
  'delete_breakpoint',
  'create_watchpoint',
  'list_watchpoints',
  'delete_watchpoint',
] as const;

/** The reads and changes at a stop, either kind's. */
export const MAINTAIN_ACTIONS = [
  'get_stack',
  'get_variables',
  'get_child_variables',
  'get_memory_sizes',
  'create_memory_snapshot',
  'set_variable_value',
  'get_data_preview',
] as const;

/** The debugger batch at the stop. */
export const DEBUG_BATCH_ACTIONS = [
  'batch_begin',
  'batch_end',
  'batch_answers',
] as const;

/** Every action of `HandlerDebug`, in the enum's order. */
export const DEBUG_ACTIONS = [
  ...SESSION_ABAP_ACTIONS,
  ...SESSION_AMDP_ACTIONS,
  'end',
  ...STEP_ACTIONS,
  ...BREAKPOINT_ACTIONS,
  ...MAINTAIN_ACTIONS,
  ...DEBUG_BATCH_ACTIONS,
] as const;

/** One of {@link DEBUG_ACTIONS}. */
export type DebugAction = (typeof DEBUG_ACTIONS)[number];

/** One of {@link DEBUG_BATCH_ACTIONS}. */
export type DebugBatchAction = (typeof DEBUG_BATCH_ACTIONS)[number];

/** Whether `value` is one of {@link DEBUG_ACTIONS}. */
export function isDebugAction(value: string): value is DebugAction {
  return DEBUG_ACTIONS.some((action) => action === value);
}

/** Whether `value` is one of the debugger batch's actions. */
export function isDebugBatchAction(value: unknown): value is DebugBatchAction {
  return DEBUG_BATCH_ACTIONS.some((action) => action === value);
}

/** The kinds a debugger action takes; the batch actions take none. */
export type ActionKinds = 'abap' | 'amdp' | 'either' | 'batch';

/** Each action's kinds. */
export const ACTION_KINDS: { readonly [K in DebugAction]: ActionKinds } = {
  check_listener: 'abap',
  listen: 'abap',
  stop_listener: 'abap',
  attach: 'abap',
  detach_debugger: 'abap',
  terminate_debuggee: 'abap',
  terminate_debugger: 'abap',
  set_debugger_settings: 'abap',
  start: 'amdp',
  get_events: 'amdp',
  stop: 'amdp',
  delete_debuggee: 'amdp',
  end: 'either',
  step_into: 'abap',
  step_over: 'either',
  step_return: 'abap',
  step_continue: 'either',
  step_run_to_line: 'abap',
  step_jump_to_line: 'abap',
  set_stack_position: 'abap',
  set_breakpoints: 'abap',
  sync_breakpoints: 'either',
  list_breakpoints: 'abap',
  delete_breakpoint: 'abap',
  create_watchpoint: 'abap',
  list_watchpoints: 'abap',
  delete_watchpoint: 'abap',
  get_stack: 'abap',
  get_variables: 'abap',
  get_child_variables: 'abap',
  get_memory_sizes: 'abap',
  create_memory_snapshot: 'abap',
  set_variable_value: 'abap',
  get_data_preview: 'amdp',
  batch_begin: 'batch',
  batch_end: 'batch',
  batch_answers: 'batch',
};

/** The actions that open the debug state on kind abap (its state_handle answered when omitted). */
export const ABAP_OPENING_ACTIONS = [
  'check_listener',
  'listen',
  'stop_listener',
  'attach',
  'set_breakpoints',
  'sync_breakpoints',
] as const;

/** The action that opens the debug state on kind amdp. */
export const AMDP_OPENING_ACTIONS = ['start'] as const;

/** Every action that may open the debug state, of either kind. */
export const OPENING_ACTIONS: readonly DebugAction[] = [
  ...ABAP_OPENING_ACTIONS,
  ...AMDP_OPENING_ACTIONS,
];
