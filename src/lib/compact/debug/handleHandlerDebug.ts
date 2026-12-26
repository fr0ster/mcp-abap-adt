/**
 * `HandlerDebug` (compact regroup, spec §7, §12): the compact debugger, one
 * tool by `action` — the operations of the session, the steps, the
 * breakpoints and the reads at a stop, each one `AbapDebugger` /
 * `AmdpDebugger` request chosen by its `action` and `kind`, and the
 * debugger batch at the stop (`batch_begin`, `batch_end`,
 * `batch_answers`). The consumer chains the calls.
 *
 * The definition is built by the contract from the actions served
 * (`handlerDebugDefinition`): a field no open action takes is left out,
 * and a field one action needs is refused at run time in SC12's words.
 */
import * as z from 'zod';
import type { OutOfFlowContext } from '../../debugger/access';
import { settingsFields } from '../../debugger/index';
import {
  pairsPurpose,
  stateHandleAnswered,
  toolDescription,
} from '../../description/index';
import { FACTS } from '../actionFacts';
import { contractSchema, groupContract } from '../contract';
import { FIELD_TEXTS } from '../fieldTexts';
import {
  CLASS_INCLUDES,
  sharedEnum,
  sharedStateHandle,
  sharedString,
} from '../sharedFields';
import {
  ACTION_KINDS,
  type ActionKinds,
  BREAKPOINT_ACTIONS,
  DEBUG_ACTIONS,
  DEBUG_BATCH_ACTIONS,
  type DebugAction,
  isDebugAction,
  MAINTAIN_ACTIONS,
  OPENING_ACTIONS,
  SESSION_ABAP_ACTIONS,
  SESSION_AMDP_ACTIONS,
  STEP_ACTIONS,
} from './actions';
import { batchAction } from './batch';
import { breakpointAction } from './breakpoints';
import { LINE_OBJECT_TYPES } from './line';
import { maintainAction } from './maintain';
import { sessionAction } from './session';
import { stepAction } from './step';

export const HANDLER_DEBUG: 'HandlerDebug' = 'HandlerDebug';

const TEXTS = FIELD_TEXTS.HandlerDebug;

/** A line holder's type (SC1): the compact names the debugger maps to its codes. */
const LINE_OBJECT_TYPE = sharedEnum('object_type', LINE_OBJECT_TYPES);
const OBJECT_NAME = sharedString('object_name');
const INCLUDE = sharedEnum('include', CLASS_INCLUDES);
const PARENT_NAME = sharedString('parent_name');

/** One breakpoint of `breakpoints`: a line, an exception class, a statement or a message. */
export const BREAKPOINT_ITEM = z.object({
  object_type: LINE_OBJECT_TYPE.schema
    .optional()
    .describe(LINE_OBJECT_TYPE.textFor([])),
  object_name: OBJECT_NAME.schema.optional().describe(OBJECT_NAME.textFor([])),
  line: z.number().int().optional().describe(TEXTS.line),
  include: INCLUDE.schema.optional().describe(INCLUDE.textFor([])),
  parent_name: PARENT_NAME.schema.optional().describe(PARENT_NAME.textFor([])),
  exception_class: z.string().optional().describe(TEXTS.exception_class),
  statement: z.string().optional().describe(TEXTS.statement),
  message: z
    .object({ id: z.string(), number: z.string(), type: z.string() })
    .optional()
    .describe(TEXTS.message),
  condition: z.string().optional().describe(TEXTS.breakpoint_condition),
});

/** One breakpoint as a call gives it. */
export type DebugBreakpointArg = z.output<typeof BREAKPOINT_ITEM>;

/** The debugger settings, in compact's words. */
const SETTINGS_OBJECT = z.object(settingsFields(TEXTS));

/** The settings as a call gives them. */
export type DebugSettingsArg = z.output<typeof SETTINGS_OBJECT>;

/** Every field `HandlerDebug` declares, its own and the shared. */
type DebugField =
  | 'state_handle'
  | 'kind'
  | 'detail'
  | 'request_user'
  | 'debugging_mode'
  | 'hold_seconds'
  | 'take_over'
  | 'debuggee_id'
  | 'server'
  | 'settings'
  | 'object_type'
  | 'object_name'
  | 'line'
  | 'include'
  | 'parent_name'
  | 'position'
  | 'breakpoints'
  | 'sync_scope'
  | 'sync_objects'
  | 'breakpoint_id'
  | 'variable_name'
  | 'condition'
  | 'watchpoint_id'
  | 'names'
  | 'parents'
  | 'value'
  | 'query'
  | 'row_number'
  | 'number'
  | 'numbers';

/** What one action takes and requires. */
interface Fields {
  readonly takes: readonly DebugField[];
  readonly needs: readonly DebugField[];
}

/** What every debugger action takes: the handle, the kind, the detail. */
const BASE: readonly DebugField[] = ['state_handle', 'kind', 'detail'];
const IDENTITY: readonly DebugField[] = ['request_user', 'debugging_mode'];
const LINE_TARGET: readonly DebugField[] = [
  'object_type',
  'object_name',
  'line',
  'include',
  'parent_name',
];

/** A debugger action on a held state: it needs the handle and the kind. */
function held(
  more: readonly DebugField[] = [],
  needs: readonly DebugField[] = [],
): Fields {
  return {
    takes: [...BASE, ...more],
    needs: ['state_handle', 'kind', ...needs],
  };
}

/** An action that may open the debug state: the handle optional, the kind needed. */
function opening(
  more: readonly DebugField[],
  needs: readonly DebugField[] = [],
): Fields {
  return { takes: [...BASE, ...more], needs: ['kind', ...needs] };
}

/** A batch action: the handle needed. */
function batch(more: readonly DebugField[] = []): Fields {
  return { takes: ['state_handle', ...more], needs: ['state_handle'] };
}

const KIND_ORDER: readonly ActionKinds[] = ['abap', 'amdp', 'either', 'batch'];

/** The `action` enum's text: the actions open, by the kinds each takes. */
function actionWords(open: readonly DebugAction[]): string {
  const groups = KIND_ORDER.map((kinds) => ({
    kinds,
    actions: open.filter((action) => ACTION_KINDS[action] === kinds),
  }))
    .filter(({ actions }) => actions.length > 0)
    .map(({ kinds, actions }) => `${TEXTS.kinds[kinds]} ${actions.join(', ')}`);
  return `${TEXTS.action}: ${groups.join('; ')}.`;
}

/**
 * `HandlerDebug`'s contract (spec §12): its actions, what each takes and
 * requires, and its fields — the line holder, the handle and the detail
 * the shared ones (SC1, SC4, SC10, SC6).
 */
export const DEBUG_CONTRACT = groupContract({
  tool: HANDLER_DEBUG,
  actions: DEBUG_ACTIONS,
  // Each changes the debugger's state, a read of it included.
  facts: {
    check_listener: FACTS.write,
    listen: FACTS.write,
    stop_listener: FACTS.write,
    attach: FACTS.write,
    detach_debugger: FACTS.write,
    terminate_debuggee: FACTS.write,
    terminate_debugger: FACTS.write,
    set_debugger_settings: FACTS.write,
    start: FACTS.write,
    get_events: FACTS.write,
    stop: FACTS.write,
    delete_debuggee: FACTS.write,
    end: FACTS.write,
    step_into: FACTS.write,
    step_over: FACTS.write,
    step_return: FACTS.write,
    step_continue: FACTS.write,
    step_run_to_line: FACTS.write,
    step_jump_to_line: FACTS.write,
    set_stack_position: FACTS.write,
    set_breakpoints: FACTS.write,
    sync_breakpoints: FACTS.write,
    list_breakpoints: FACTS.write,
    delete_breakpoint: FACTS.write,
    create_watchpoint: FACTS.write,
    list_watchpoints: FACTS.write,
    delete_watchpoint: FACTS.write,
    get_stack: FACTS.write,
    get_variables: FACTS.write,
    get_child_variables: FACTS.write,
    get_memory_sizes: FACTS.write,
    create_memory_snapshot: FACTS.write,
    set_variable_value: FACTS.write,
    get_data_preview: FACTS.write,
    batch_begin: FACTS.write,
    batch_end: FACTS.write,
    batch_answers: FACTS.write,
  },
  batch: {
    check_listener: false,
    listen: false,
    stop_listener: false,
    attach: false,
    detach_debugger: false,
    terminate_debuggee: false,
    terminate_debugger: false,
    set_debugger_settings: false,
    start: false,
    get_events: false,
    stop: false,
    delete_debuggee: false,
    end: false,
    step_into: false,
    step_over: false,
    step_return: false,
    step_continue: false,
    step_run_to_line: false,
    step_jump_to_line: false,
    set_stack_position: false,
    set_breakpoints: false,
    sync_breakpoints: false,
    list_breakpoints: false,
    delete_breakpoint: false,
    create_watchpoint: false,
    list_watchpoints: false,
    delete_watchpoint: false,
    get_stack: false,
    get_variables: false,
    get_child_variables: false,
    get_memory_sizes: false,
    create_memory_snapshot: false,
    set_variable_value: false,
    get_data_preview: false,
    batch_begin: false,
    batch_end: false,
    batch_answers: false,
  },
  own: {
    kind: { schema: z.enum(['abap', 'amdp']), text: TEXTS.kind },
    request_user: { schema: z.string(), text: TEXTS.request_user },
    debugging_mode: {
      schema: z.enum(['user', 'terminal']),
      text: TEXTS.debugging_mode,
    },
    hold_seconds: { schema: z.number().int().min(0), text: TEXTS.hold_seconds },
    take_over: { schema: z.boolean(), text: TEXTS.take_over },
    debuggee_id: { schema: z.string(), text: TEXTS.debuggee_id },
    server: { schema: z.string(), text: TEXTS.server },
    settings: { schema: SETTINGS_OBJECT, text: TEXTS.settings },
    line: { schema: z.number().int(), text: TEXTS.line },
    position: { schema: z.number().int(), text: TEXTS.position },
    breakpoints: { schema: z.array(BREAKPOINT_ITEM), text: TEXTS.breakpoints },
    sync_scope: { schema: z.enum(['full', 'partial']), text: TEXTS.sync_scope },
    sync_objects: { schema: z.array(z.string()), text: TEXTS.sync_objects },
    breakpoint_id: { schema: z.string(), text: TEXTS.breakpoint_id },
    variable_name: { schema: z.string(), text: TEXTS.variable_name },
    condition: { schema: z.string(), text: TEXTS.condition },
    watchpoint_id: { schema: z.string(), text: TEXTS.watchpoint_id },
    names: { schema: z.array(z.string()), text: TEXTS.names },
    parents: { schema: z.array(z.string()), text: TEXTS.parents },
    value: { schema: z.string(), text: TEXTS.value },
    query: { schema: z.string(), text: TEXTS.query },
    row_number: { schema: z.number().int().min(1), text: TEXTS.row_number },
    number: { schema: z.number().int().min(1), text: TEXTS.number },
    numbers: {
      schema: z.array(z.number().int().min(1)).min(1),
      text: TEXTS.numbers,
    },
  },
  shared: {
    state_handle: sharedStateHandle(OPENING_ACTIONS),
    detail: sharedEnum('detail'),
    object_type: LINE_OBJECT_TYPE,
    object_name: OBJECT_NAME,
    include: INCLUDE,
    parent_name: PARENT_NAME,
  },
  fields: {
    check_listener: opening(IDENTITY),
    listen: opening(
      [...IDENTITY, 'hold_seconds', 'take_over'],
      ['hold_seconds'],
    ),
    stop_listener: opening(IDENTITY),
    attach: opening([...IDENTITY, 'debuggee_id', 'server'], ['debuggee_id']),
    detach_debugger: held(),
    terminate_debuggee: held(),
    terminate_debugger: held(),
    set_debugger_settings: held(['settings'], ['settings']),
    start: opening(['take_over']),
    get_events: held(),
    stop: held(),
    delete_debuggee: held(['debuggee_id'], ['debuggee_id']),
    // Either kind's end: the kind is not read.
    end: { takes: BASE, needs: ['state_handle'] },
    step_into: held(),
    step_over: held(['debuggee_id']),
    step_return: held(),
    step_continue: held(['debuggee_id']),
    step_run_to_line: held(LINE_TARGET, ['object_type', 'object_name', 'line']),
    step_jump_to_line: held(LINE_TARGET, [
      'object_type',
      'object_name',
      'line',
    ]),
    set_stack_position: held(['position'], ['position']),
    set_breakpoints: opening([...IDENTITY, 'breakpoints'], ['breakpoints']),
    sync_breakpoints: opening(
      [...IDENTITY, 'breakpoints', 'sync_scope', 'sync_objects'],
      ['breakpoints'],
    ),
    list_breakpoints: held(),
    delete_breakpoint: held([...IDENTITY, 'breakpoint_id'], ['breakpoint_id']),
    create_watchpoint: held(['variable_name', 'condition'], ['variable_name']),
    list_watchpoints: held(),
    delete_watchpoint: held(['watchpoint_id'], ['watchpoint_id']),
    get_stack: held(),
    get_variables: held(['names'], ['names']),
    get_child_variables: held(['parents']),
    get_memory_sizes: held(),
    create_memory_snapshot: held(),
    set_variable_value: held(
      ['variable_name', 'value'],
      ['variable_name', 'value'],
    ),
    get_data_preview: held(
      ['debuggee_id', 'variable_name', 'query', 'row_number'],
      ['debuggee_id', 'variable_name', 'row_number'],
    ),
    batch_begin: batch(),
    batch_end: batch(),
    batch_answers: batch(['number', 'numbers']),
  },
  actionText: actionWords,
});

/** `HandlerDebug`'s definition with `actions` served: built by the contract. */
export function handlerDebugDefinition(actions: readonly DebugAction[]) {
  return {
    name: HANDLER_DEBUG,
    description: toolDescription({
      tag: 'debug',
      purpose: pairsPurpose(actions.map((action) => TEXTS.pairs[action])),
      // An opening action answers the debug state's handle (SC10): every
      // later call of the state carries it.
      ...(actions.some((action) => OPENING_ACTIONS.includes(action))
        ? { notes: [stateHandleAnswered] }
        : {}),
    }),
    inputSchema: contractSchema(DEBUG_CONTRACT, actions),
    members: actions,
  };
}

export const TOOL_DEFINITION = {
  ...handlerDebugDefinition(DEBUG_ACTIONS),
  available_in: ['onprem', 'cloud'] as const,
};

/** `HandlerDebug`'s arguments, each field given or absent. */
export interface HandlerDebugArgs {
  readonly action: string;
  readonly state_handle?: string | undefined;
  readonly kind?: 'abap' | 'amdp' | undefined;
  readonly detail?: 'terse' | 'medium' | 'full' | 'raw' | undefined;
  readonly request_user?: string | undefined;
  readonly debugging_mode?: 'user' | 'terminal' | undefined;
  readonly hold_seconds?: number | undefined;
  readonly take_over?: boolean | undefined;
  readonly debuggee_id?: string | undefined;
  readonly server?: string | undefined;
  readonly settings?: DebugSettingsArg | undefined;
  readonly object_type?: string | undefined;
  readonly object_name?: string | undefined;
  readonly line?: number | undefined;
  readonly include?: string | undefined;
  readonly parent_name?: string | undefined;
  readonly position?: number | undefined;
  readonly breakpoints?: readonly DebugBreakpointArg[] | undefined;
  readonly sync_scope?: 'full' | 'partial' | undefined;
  readonly sync_objects?: readonly string[] | undefined;
  readonly breakpoint_id?: string | undefined;
  readonly variable_name?: string | undefined;
  readonly condition?: string | undefined;
  readonly watchpoint_id?: string | undefined;
  readonly names?: readonly string[] | undefined;
  readonly parents?: readonly string[] | undefined;
  readonly value?: string | undefined;
  readonly query?: string | undefined;
  readonly row_number?: number | undefined;
  readonly number?: number | undefined;
  readonly numbers?: readonly number[] | undefined;
}

/** Whether `action` is one of `family`. */
function ofFamily<T extends DebugAction>(
  family: readonly T[],
  action: DebugAction,
): action is T {
  return family.some((each) => each === action);
}

const SESSION_ACTIONS = [
  ...SESSION_ABAP_ACTIONS,
  ...SESSION_AMDP_ACTIONS,
  'end',
] as const;

/** One call: the family of its action decides the request. */
export async function handleHandlerDebug(
  context: OutOfFlowContext,
  args: HandlerDebugArgs,
) {
  const action = args.action;
  if (!isDebugAction(action)) {
    throw new Error(`${HANDLER_DEBUG} does not serve ${action}`);
  }
  if (ofFamily(SESSION_ACTIONS, action))
    return sessionAction(context, args, action);
  if (ofFamily(STEP_ACTIONS, action)) return stepAction(context, args, action);
  if (ofFamily(BREAKPOINT_ACTIONS, action))
    return breakpointAction(context, args, action);
  if (ofFamily(MAINTAIN_ACTIONS, action))
    return maintainAction(context, args, action);
  if (ofFamily(DEBUG_BATCH_ACTIONS, action))
    return batchAction(context, args, action);
  throw new Error(`${HANDLER_DEBUG} does not serve ${action}`);
}
