/**
 * The compact debugger: four tools, served by the compact write binaries
 * (`compactToolSetOf`), never by a `-ro` one. Each covers ABAP and AMDP, and
 * each call sends one `AbapDebugger` / `AmdpDebugger` request, chosen by its
 * `operation`; the consumer chains the calls.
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
  stateCreatingCalls,
} from '../../handlers/index';
import {
  excludedFromScripts,
  ofRunDebugger,
} from '../../scriptRuns/eligibility';
import {
  TOOL_DEFINITION as HandlerDebugBatch_Tool,
  handleHandlerDebugBatch,
} from './handleHandlerDebugBatch';
import {
  TOOL_DEFINITION as HandlerDebugBreakpoints_Tool,
  handleHandlerDebugBreakpoints,
} from './handleHandlerDebugBreakpoints';
import {
  TOOL_DEFINITION as HandlerDebugMaintain_Tool,
  handleHandlerDebugMaintain,
} from './handleHandlerDebugMaintain';
import {
  TOOL_DEFINITION as HandlerDebugSession_Tool,
  handleHandlerDebugSession,
} from './handleHandlerDebugSession';
import {
  TOOL_DEFINITION as HandlerDebugStep_Tool,
  handleHandlerDebugStep,
} from './handleHandlerDebugStep';

/**
 * The four tools, each paired with its handler by `defineTool`: the compiler
 * checks that a handler takes what its schema declares. Every registration path
 * hands a `(context, args)` handler the call's context.
 */
export function compactDebugEntries(): HandlerEntry[] {
  // Callable from a script: there the debug state is its run's own.
  return ofRunDebugger([
    {
      ...defineOutOfFlowTool(
        HandlerDebugBreakpoints_Tool,
        handleHandlerDebugBreakpoints,
      ),
      // The operations that open the debug state (its state_handle answered).
      // On abap only: an amdp syncBreakpoints works on a started session.
      createsState: stateCreatingCalls(
        HandlerDebugBreakpoints_Tool,
        'operation',
        ['setBreakpoints', 'syncBreakpoints'],
        undefined,
        { argument: 'kind', values: ['abap'] },
      ),
    },
    {
      ...defineOutOfFlowTool(
        HandlerDebugSession_Tool,
        handleHandlerDebugSession,
      ),
      // The operations that open the debug state (its state_handle answered).
      // Each kind's own: abap checkListener, listen, stopListener and attach
      // fix the debugger identity and open its control connection; amdp
      // start opens the AMDP session.
      createsState: [
        stateCreatingCalls(
          HandlerDebugSession_Tool,
          'operation',
          ['checkListener', 'listen', 'stopListener', 'attach'],
          undefined,
          { argument: 'kind', values: ['abap'] },
        ),
        stateCreatingCalls(
          HandlerDebugSession_Tool,
          'operation',
          ['start'],
          undefined,
          { argument: 'kind', values: ['amdp'] },
        ),
      ],
    },
    defineOutOfFlowTool(HandlerDebugStep_Tool, handleHandlerDebugStep),
    defineOutOfFlowTool(HandlerDebugMaintain_Tool, handleHandlerDebugMaintain),
  ]);
}

export class CompactDebugHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'CompactDebugHandlers';

  getHandlers(): HandlerEntry[] {
    return compactDebugEntries();
  }
}

/**
 * The debugger batch in the compact set (`compactToolSetOf` only):
 * `HandlerDebugBatch`, beside the four debugger tools. It works on the ABAP
 * stop's connection and is listed in `DEBUGGER_OWN_CONNECTION_TOOLS`. Not
 * callable from a script: a script has no batch owner and calls the steps
 * directly.
 */
export function compactDebugBatchEntries(): HandlerEntry[] {
  return excludedFromScripts('debugger', [
    {
      ...defineOutOfFlowTool(HandlerDebugBatch_Tool, handleHandlerDebugBatch),
      // begin starts the instance's debugger batch recording.
      createsState: stateCreatingCalls(HandlerDebugBatch_Tool, 'action', [
        'begin',
      ]),
    },
  ]);
}

export class CompactDebugBatchHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'CompactDebugBatchHandlers';

  getHandlers(): HandlerEntry[] {
    return compactDebugBatchEntries();
  }
}
