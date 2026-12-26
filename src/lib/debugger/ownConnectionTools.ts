/**
 * The debugger tools whose SAP work runs on the debugger's own connections
 * (`openStateful`: the listener, the debuggee, the AMDP events and commands),
 * never on the instance's: they take no place in the instance's main flow,
 * as a background run does not. Each was audited:
 * its handler reads no `context.connection` — it reaches the debugger through
 * `requireDebugger` / the compact `branchByKind` — and the debugger touches
 * the instance's connection only to open its own (`openFreshConnection`,
 * which sends nothing on it); the request user is the call's stated context
 * (`requestUserOf`, which sends nothing).
 * The debugger batch tools (`DebugBatchBegin`, `DebugBatchEnd`,
 * `HandlerDebug`'s `batch_*`) work on the stop's connection.
 * Each listed tool is registered with `defineOutOfFlowTool`: its handler is
 * handed an `OutOfFlowContext`, which has no `connection` — reading it does
 * not compile —, and `defineTool` refuses a listed name. The memory-snapshot tools (`MemorySnapshotList`, `…Get`,
 * `…Delta`) read the instance's connection and stay in the flow.
 */

import type { ToolArgs } from '../handlers/interfaces.js';

const OWN_CONNECTION_TOOLS = [
  'AmdpDebugCancel',
  'AmdpDebugGetTable',
  'AmdpDebugSetBreakpoints',
  'AmdpDebugStart',
  'AmdpDebugStep',
  'AmdpDebugStop',
  'AmdpDebugWait',
  'DebugBatchBegin',
  'DebugBatchEnd',
  'DebugCreateMemorySnapshot',
  'DebugCreateWatchpoint',
  'DebugDeleteBreakpoint',
  'DebugDeleteWatchpoint',
  'DebugGetMemorySizes',
  'DebugGetStack',
  'DebugGetVariables',
  'DebugListBreakpoints',
  'DebugListWatchpoints',
  'DebugSetBreakpoints',
  'DebugSetSettings',
  'DebugSetStackPosition',
  'DebugSetVariable',
  'DebugStartListener',
  'DebugStep',
  'DebugStepToLine',
  'DebugStop',
  'DebugTakeOverListener',
  'DebugTerminate',
  'DebugWait',
  'HandlerDebug',
] as const;

/**
 * The name of a debugger tool outside the main flow: such a tool is
 * registered with `defineOutOfFlowTool`, whose handler is handed a context
 * without the call's `connection`; `defineTool` refuses the name.
 */
export type OwnConnectionToolName = (typeof OWN_CONNECTION_TOOLS)[number];

export const DEBUGGER_OWN_CONNECTION_TOOLS: readonly string[] =
  OWN_CONNECTION_TOOLS;

const LISTED = new Set(DEBUGGER_OWN_CONNECTION_TOOLS);

/** Whether `name` is a debugger tool that works on the debugger's own connections. */
export function isDebuggerOwnConnectionTool(name: string): boolean {
  return LISTED.has(name);
}

/** The ABAP step actions of `DebugStep` (its `detach` and `release_debugger` excepted). */
const FULL_STEPS = new Set(['into', 'over', 'return', 'continue']);
/** `HandlerDebug`'s ABAP actions recorded at the ABAP stop. */
const COMPACT_ABAP_RECORDED = new Set([
  'step_into',
  'step_over',
  'step_return',
  'step_continue',
  'step_run_to_line',
  'step_jump_to_line',
  'set_stack_position',
  'get_stack',
  'get_variables',
  'get_child_variables',
  'set_variable_value',
]);

/**
 * Whether a call of `tool` with `args` is recorded in the debugger batch
 * opened at `debuggee` (spec §7's table). At the ABAP stop: step, step to
 * line, stack, variables, child variables, stack position and setting a
 * variable — in the full set `DebugStep` (into, over, return, continue),
 * `DebugStepToLine`, `DebugGetStack`, `DebugGetVariables`,
 * `DebugSetStackPosition`, `DebugSetVariable`; in the compact set
 * `HandlerDebug` of kind abap with those actions. At the AMDP break: step
 * over, continue and the data preview — in the full set `AmdpDebugStep` and
 * `AmdpDebugGetTable`; in the compact set `HandlerDebug` (step_over,
 * step_continue, get_data_preview) of kind amdp. Every other call is refused while the
 * debugger batch is open. With args absent, this queries whether the tool
 * has a recordable operation on that debuggee, for output schema composition.
 */
export function recordableInDebugBatch(
  tool: string,
  args: ToolArgs | undefined,
  debuggee: 'abap' | 'amdp',
): boolean {
  if (debuggee === 'amdp') return recordableAtAmdpBreak(tool, args);
  switch (tool) {
    case 'DebugStep':
      return args === undefined || FULL_STEPS.has(String(args.action));
    case 'DebugStepToLine':
    case 'DebugGetStack':
    case 'DebugGetVariables':
    case 'DebugSetStackPosition':
    case 'DebugSetVariable':
      return true;
    case 'HandlerDebug':
      return (
        args === undefined ||
        (args.kind === 'abap' && COMPACT_ABAP_RECORDED.has(String(args.action)))
      );
    default:
      return false;
  }
}

/** `HandlerDebug`'s AMDP actions recorded at the AMDP break. */
const COMPACT_AMDP_RECORDED = new Set([
  'step_over',
  'step_continue',
  'get_data_preview',
]);

/** The AMDP half of `recordableInDebugBatch`. */
function recordableAtAmdpBreak(
  tool: string,
  args: ToolArgs | undefined,
): boolean {
  switch (tool) {
    case 'AmdpDebugStep':
    case 'AmdpDebugGetTable':
      return true;
    case 'HandlerDebug':
      return (
        args === undefined ||
        (args.kind === 'amdp' && COMPACT_AMDP_RECORDED.has(String(args.action)))
      );
    default:
      return false;
  }
}
