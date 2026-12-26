/**
 * The compact debugger: `HandlerDebug`, served by both compact sets: none
 * of its actions starts code, and what they change is a program's runtime.
 * It covers ABAP and AMDP, and each call sends one `AbapDebugger` /
 * `AmdpDebugger` request, chosen by its `action`; the consumer chains the
 * calls. Its `batch_*` actions are the debugger batch at the stop.
 *
 * One debug state per instance holds either ABAP or AMDP: a call of one kind
 * is refused while the instance holds the other.
 *
 * It is a stateful group: the launcher hands the same instance state to it as to
 * the object-oriented debug set, so a handle belongs to the server instance.
 */

import {
  BaseHandlerGroup,
  defineOutOfFlowTool,
  type HandlerEntry,
} from '../../handlers/index';
import { ofRunDebugger } from '../../scriptRuns/eligibility';
import { ABAP_OPENING_ACTIONS, AMDP_OPENING_ACTIONS } from './actions';
import {
  TOOL_DEFINITION as HandlerDebug_Tool,
  handleHandlerDebug,
} from './handleHandlerDebug';

/**
 * `HandlerDebug`'s entry, its handler paired by `defineOutOfFlowTool`.
 * Callable from a script: there the debug state is its run's own; its
 * `batch_*` actions are not (`scriptExcludedAction`: a script has no batch
 * owner and calls the steps directly).
 */
export function compactDebugEntries(): HandlerEntry[] {
  return ofRunDebugger([
    {
      ...defineOutOfFlowTool(HandlerDebug_Tool, handleHandlerDebug),
      // The actions that open the debug state (its state_handle answered),
      // each kind's own: abap check_listener, listen, stop_listener and
      // attach fix the debugger identity and open its control connection,
      // set_breakpoints and sync_breakpoints too; amdp start opens the AMDP
      // session (an amdp sync_breakpoints works on a started one). The
      // batch_* actions work on the held state, its handle given (SC10).
      // Stated as data: `stateCreatingCalls` types its `when` argument by
      // the action argument of a schema that names no other enum.
      createsState: [
        {
          argument: 'action',
          values: ABAP_OPENING_ACTIONS,
          when: { argument: 'kind', values: ['abap'] },
        },
        {
          argument: 'action',
          values: AMDP_OPENING_ACTIONS,
          when: { argument: 'kind', values: ['amdp'] },
        },
      ],
    },
  ]);
}

export class CompactDebugHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'CompactDebugHandlers';

  getHandlers(): HandlerEntry[] {
    return compactDebugEntries();
  }
}
