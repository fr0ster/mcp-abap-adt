import {
  handleRunAbapUnit,
  TOOL_DEFINITION as RunAbapUnit_Tool,
} from '../../../handlers/unit_test/high/handleRunAbapUnit';
import {
  handleRunCdsUnitTest,
  TOOL_DEFINITION as RunCdsUnitTest_Tool,
} from '../../../handlers/unit_test/high/handleRunCdsUnitTest';
import {
  handleRunFunctionGroupUnitTest,
  TOOL_DEFINITION as RunFunctionGroupUnitTest_Tool,
} from '../../../handlers/unit_test/high/handleRunFunctionGroupUnitTest';
import {
  handleRunFunctionModuleUnitTest,
  TOOL_DEFINITION as RunFunctionModuleUnitTest_Tool,
} from '../../../handlers/unit_test/high/handleRunFunctionModuleUnitTest';
import {
  handleRunProgramUnitTest,
  TOOL_DEFINITION as RunProgramUnitTest_Tool,
} from '../../../handlers/unit_test/high/handleRunProgramUnitTest';
import {
  handleRunUnitTest,
  TOOL_DEFINITION as RunUnitTest_Tool,
} from '../../../handlers/unit_test/high/handleRunUnitTest';
import { BaseHandlerGroup } from '../base/BaseHandlerGroup.js';
import { defineTool, type HandlerEntry } from '../interfaces.js';

/**
 * The ABAP Unit runs, for the set `ro`: they run code and write none. The
 * set `rw` serves the same tools in `HighLevelHandlersGroup`, beside the
 * tools that create and change the tests.
 */
export class UnitTestRunHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'UnitTestRunHandlers';

  getHandlers(): HandlerEntry[] {
    return [
      defineTool(RunUnitTest_Tool, handleRunUnitTest),
      defineTool(RunCdsUnitTest_Tool, handleRunCdsUnitTest),
      defineTool(RunProgramUnitTest_Tool, handleRunProgramUnitTest),
      defineTool(RunFunctionGroupUnitTest_Tool, handleRunFunctionGroupUnitTest),
      defineTool(
        RunFunctionModuleUnitTest_Tool,
        handleRunFunctionModuleUnitTest,
      ),
      defineTool(RunAbapUnit_Tool, handleRunAbapUnit),
    ];
  }
}
