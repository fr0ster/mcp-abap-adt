/**
 * Batch mode in the compact sets (`compactToolSetOf`,
 * `compactReadOnlyToolSetOf`, every transport): `HandlerBatch` alone, its
 * `action` begins, ends or answers. Connectionless for `begin` and
 * `answers` (`batchActionIsConnectionless`); `end` takes the instance's
 * connection.
 */
import {
  BaseHandlerGroup,
  defineTool,
  type HandlerContext,
  type HandlerEntry,
  stateCreatingCalls,
} from '../../handlers/index';
import { excludedFromScripts } from '../../scriptRuns/eligibility';
import {
  batchActionIsConnectionless,
  TOOL_DEFINITION as HandlerBatch_Tool,
  handleHandlerBatch,
} from './handleHandlerBatch';

export function compactBatchEntries(): HandlerEntry[] {
  return excludedFromScripts('batch', [
    {
      ...defineTool(HandlerBatch_Tool, handleHandlerBatch),
      connectionless: batchActionIsConnectionless,
      communicationBatch: true as const,
      // begin starts the instance's batch recording: state of the long
      // session, its recorded batch and kept answers too.
      createsState: stateCreatingCalls(HandlerBatch_Tool, 'action', ['begin']),
    },
  ]);
}

export class CompactBatchHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'CompactBatchHandlers';

  constructor(context: HandlerContext) {
    super(context);
  }

  getHandlers(): HandlerEntry[] {
    return compactBatchEntries();
  }
}
