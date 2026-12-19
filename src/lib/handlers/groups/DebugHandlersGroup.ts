import {
  TOOL_DEFINITION as AmdpDebugCancel_Tool,
  handleAmdpDebugCancel,
} from '../../../handlers/debugger/debug/handleAmdpDebugCancel';
import {
  TOOL_DEFINITION as AmdpDebugGetTable_Tool,
  handleAmdpDebugGetTable,
} from '../../../handlers/debugger/debug/handleAmdpDebugGetTable';
import {
  TOOL_DEFINITION as AmdpDebugSetBreakpoints_Tool,
  handleAmdpDebugSetBreakpoints,
} from '../../../handlers/debugger/debug/handleAmdpDebugSetBreakpoints';
import {
  TOOL_DEFINITION as AmdpDebugStart_Tool,
  handleAmdpDebugStart,
} from '../../../handlers/debugger/debug/handleAmdpDebugStart';
import {
  TOOL_DEFINITION as AmdpDebugStep_Tool,
  handleAmdpDebugStep,
} from '../../../handlers/debugger/debug/handleAmdpDebugStep';
import {
  TOOL_DEFINITION as AmdpDebugStop_Tool,
  handleAmdpDebugStop,
} from '../../../handlers/debugger/debug/handleAmdpDebugStop';
import {
  TOOL_DEFINITION as AmdpDebugWait_Tool,
  handleAmdpDebugWait,
} from '../../../handlers/debugger/debug/handleAmdpDebugWait';
import {
  TOOL_DEFINITION as DebugCreateMemorySnapshot_Tool,
  handleDebugCreateMemorySnapshot,
} from '../../../handlers/debugger/debug/handleDebugCreateMemorySnapshot';
import {
  TOOL_DEFINITION as DebugCreateWatchpoint_Tool,
  handleDebugCreateWatchpoint,
} from '../../../handlers/debugger/debug/handleDebugCreateWatchpoint';
import {
  TOOL_DEFINITION as DebugDeleteBreakpoint_Tool,
  handleDebugDeleteBreakpoint,
} from '../../../handlers/debugger/debug/handleDebugDeleteBreakpoint';
import {
  TOOL_DEFINITION as DebugDeleteWatchpoint_Tool,
  handleDebugDeleteWatchpoint,
} from '../../../handlers/debugger/debug/handleDebugDeleteWatchpoint';
import {
  TOOL_DEFINITION as DebugGetMemorySizes_Tool,
  handleDebugGetMemorySizes,
} from '../../../handlers/debugger/debug/handleDebugGetMemorySizes';
import {
  TOOL_DEFINITION as DebugGetStack_Tool,
  handleDebugGetStack,
} from '../../../handlers/debugger/debug/handleDebugGetStack';
import {
  TOOL_DEFINITION as DebugGetVariables_Tool,
  handleDebugGetVariables,
} from '../../../handlers/debugger/debug/handleDebugGetVariables';
import {
  TOOL_DEFINITION as DebugListBreakpoints_Tool,
  handleDebugListBreakpoints,
} from '../../../handlers/debugger/debug/handleDebugListBreakpoints';
import {
  TOOL_DEFINITION as DebugListWatchpoints_Tool,
  handleDebugListWatchpoints,
} from '../../../handlers/debugger/debug/handleDebugListWatchpoints';
import {
  TOOL_DEFINITION as DebugSetBreakpoints_Tool,
  handleDebugSetBreakpoints,
} from '../../../handlers/debugger/debug/handleDebugSetBreakpoints';
import {
  TOOL_DEFINITION as DebugSetSettings_Tool,
  handleDebugSetSettings,
} from '../../../handlers/debugger/debug/handleDebugSetSettings';
import {
  TOOL_DEFINITION as DebugSetStackPosition_Tool,
  handleDebugSetStackPosition,
} from '../../../handlers/debugger/debug/handleDebugSetStackPosition';
import {
  TOOL_DEFINITION as DebugSetVariable_Tool,
  handleDebugSetVariable,
} from '../../../handlers/debugger/debug/handleDebugSetVariable';
import {
  TOOL_DEFINITION as DebugStartListener_Tool,
  handleDebugStartListener,
} from '../../../handlers/debugger/debug/handleDebugStartListener';
import {
  TOOL_DEFINITION as DebugStep_Tool,
  handleDebugStep,
} from '../../../handlers/debugger/debug/handleDebugStep';
import {
  TOOL_DEFINITION as DebugStepToLine_Tool,
  handleDebugStepToLine,
} from '../../../handlers/debugger/debug/handleDebugStepToLine';
import {
  TOOL_DEFINITION as DebugStop_Tool,
  handleDebugStop,
} from '../../../handlers/debugger/debug/handleDebugStop';
import {
  TOOL_DEFINITION as DebugTakeOverListener_Tool,
  handleDebugTakeOverListener,
} from '../../../handlers/debugger/debug/handleDebugTakeOverListener';
import {
  TOOL_DEFINITION as DebugTerminate_Tool,
  handleDebugTerminate,
} from '../../../handlers/debugger/debug/handleDebugTerminate';
import {
  TOOL_DEFINITION as DebugWait_Tool,
  handleDebugWait,
} from '../../../handlers/debugger/debug/handleDebugWait';
import {
  handleMemorySnapshotDelta,
  TOOL_DEFINITION as MemorySnapshotDelta_Tool,
} from '../../../handlers/debugger/debug/handleMemorySnapshotDelta';
import {
  handleMemorySnapshotGet,
  TOOL_DEFINITION as MemorySnapshotGet_Tool,
} from '../../../handlers/debugger/debug/handleMemorySnapshotGet';
import {
  handleMemorySnapshotList,
  TOOL_DEFINITION as MemorySnapshotList_Tool,
} from '../../../handlers/debugger/debug/handleMemorySnapshotList';
import { ofRunDebugger } from '../../scriptRuns/eligibility.js';
import { BaseHandlerGroup } from '../base/BaseHandlerGroup.js';
import {
  defineOutOfFlowTool,
  defineTool,
  type HandlerEntry,
} from '../interfaces.js';

/**
 * The debugger tools — served by both sets: they change the runtime of a
 * program, no development object, and a start's `run` runs code. A breakpoint catches every request of the request
 * user. Their state lives in the server
 * instance (`HandlerContext.debugger`) — for a script's call, in its run. The memory snapshot reads
 * (`MemorySnapshotList`, `…Get`, `…Delta`) work outside any debug session,
 * so the readonly group serves them too.
 */
export class DebugHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'DebugHandlers';

  getHandlers(): HandlerEntry[] {
    return [
      ...this.debuggerEntries(),
      // The memory snapshot reads work outside any debug session, on the
      // instance's connection: callable from a script.
      defineTool(MemorySnapshotList_Tool, handleMemorySnapshotList),
      defineTool(MemorySnapshotGet_Tool, handleMemorySnapshotGet),
      defineTool(MemorySnapshotDelta_Tool, handleMemorySnapshotDelta),
    ];
  }

  /**
   * The debugger's own tools. A model's call works on the instance's debug
   * state; a script's on its run's own (`scriptDebugger`), with the same
   * tools and parameters — a script is the user automated.
   */
  private debuggerEntries(): HandlerEntry[] {
    return ofRunDebugger([
      // Begins a debug session.
      {
        ...defineOutOfFlowTool(
          DebugStartListener_Tool,
          handleDebugStartListener,
        ),
        createsState: true,
      },
      // Begins a debug session.
      {
        ...defineOutOfFlowTool(
          DebugTakeOverListener_Tool,
          handleDebugTakeOverListener,
        ),
        createsState: true,
      },
      defineOutOfFlowTool(DebugWait_Tool, handleDebugWait),
      defineOutOfFlowTool(DebugSetBreakpoints_Tool, handleDebugSetBreakpoints),
      defineOutOfFlowTool(
        DebugDeleteBreakpoint_Tool,
        handleDebugDeleteBreakpoint,
      ),
      defineOutOfFlowTool(
        DebugListBreakpoints_Tool,
        handleDebugListBreakpoints,
      ),
      defineOutOfFlowTool(DebugGetStack_Tool, handleDebugGetStack),
      defineOutOfFlowTool(
        DebugSetStackPosition_Tool,
        handleDebugSetStackPosition,
      ),
      defineOutOfFlowTool(DebugGetVariables_Tool, handleDebugGetVariables),
      defineOutOfFlowTool(DebugSetVariable_Tool, handleDebugSetVariable),
      defineOutOfFlowTool(DebugStep_Tool, handleDebugStep),
      defineOutOfFlowTool(DebugStepToLine_Tool, handleDebugStepToLine),
      defineOutOfFlowTool(DebugTerminate_Tool, handleDebugTerminate),
      defineOutOfFlowTool(DebugSetSettings_Tool, handleDebugSetSettings),
      defineOutOfFlowTool(
        DebugCreateWatchpoint_Tool,
        handleDebugCreateWatchpoint,
      ),
      defineOutOfFlowTool(
        DebugListWatchpoints_Tool,
        handleDebugListWatchpoints,
      ),
      defineOutOfFlowTool(
        DebugDeleteWatchpoint_Tool,
        handleDebugDeleteWatchpoint,
      ),
      defineOutOfFlowTool(DebugGetMemorySizes_Tool, handleDebugGetMemorySizes),
      defineOutOfFlowTool(
        DebugCreateMemorySnapshot_Tool,
        handleDebugCreateMemorySnapshot,
      ),
      defineOutOfFlowTool(DebugStop_Tool, handleDebugStop),
      // Begins a debug session.
      {
        ...defineOutOfFlowTool(AmdpDebugStart_Tool, handleAmdpDebugStart),
        createsState: true,
      },
      defineOutOfFlowTool(
        AmdpDebugSetBreakpoints_Tool,
        handleAmdpDebugSetBreakpoints,
      ),
      defineOutOfFlowTool(AmdpDebugWait_Tool, handleAmdpDebugWait),
      defineOutOfFlowTool(AmdpDebugStep_Tool, handleAmdpDebugStep),
      defineOutOfFlowTool(AmdpDebugGetTable_Tool, handleAmdpDebugGetTable),
      defineOutOfFlowTool(AmdpDebugCancel_Tool, handleAmdpDebugCancel),
      defineOutOfFlowTool(AmdpDebugStop_Tool, handleAmdpDebugStop),
    ]);
  }
}
