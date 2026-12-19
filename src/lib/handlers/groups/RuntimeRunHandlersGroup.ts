import {
  handleRuntimeCreateProfilerTraceParameters,
  TOOL_DEFINITION as RuntimeCreateProfilerTraceParameters_Tool,
} from '../../../handlers/system/high/handleRuntimeCreateProfilerTraceParameters';
import {
  handleRuntimeRunClass,
  TOOL_DEFINITION as RuntimeRunClass_Tool,
} from '../../../handlers/system/high/handleRuntimeRunClass';
import {
  handleRuntimeRunProgram,
  TOOL_DEFINITION as RuntimeRunProgram_Tool,
} from '../../../handlers/system/high/handleRuntimeRunProgram';
import { BaseHandlerGroup } from '../base/BaseHandlerGroup.js';
import {
  defineTool,
  type HandlerContext,
  type HandlerEntry,
} from '../interfaces.js';

/**
 * The runtime tools that run code: the runs of a class and of a program and
 * the profiler trace parameters they schedule. Served by both sets, beside
 * the background-run tools (the owner, 2026-12-19: writing code is `rw`,
 * running it is `ro`); none is a read — what the code changes is the
 * code's, under the SAP user's authorizations.
 */
export class RuntimeRunHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'RuntimeRunHandlers';

  constructor(context: HandlerContext) {
    super(context);
  }

  getHandlers(): HandlerEntry[] {
    return [
      defineTool(
        RuntimeCreateProfilerTraceParameters_Tool,
        handleRuntimeCreateProfilerTraceParameters,
      ),
      defineTool(RuntimeRunClass_Tool, handleRuntimeRunClass),
      defineTool(RuntimeRunProgram_Tool, handleRuntimeRunProgram),
    ];
  }
}
