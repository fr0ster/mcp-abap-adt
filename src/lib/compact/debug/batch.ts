/**
 * `HandlerDebug`'s debugger batch at the stop: `batch_begin`, `batch_end`,
 * `batch_answers`, each as the full set's tool of the same meaning
 * (`DebugBatchBegin`, `DebugBatchEnd`, `DebugBatchAnswers`). Each checks
 * the handle of the debug state first (SC10); `number` / `numbers` go with
 * `batch_answers` alone, refused on the others by the contract.
 */
import { answersOf, beginDebugBatch, endDebugBatch } from '../../batch/tools';
import type { OutOfFlowContext } from '../../debugger/access';
import type { DebugBatchAction } from './actions';
import type { HandlerDebugArgs } from './handleHandlerDebug';

export async function batchAction(
  context: OutOfFlowContext,
  args: HandlerDebugArgs,
  action: DebugBatchAction,
) {
  // The handle names this server's state (SC10): while the state holds a
  // stop a wrong one is refused here; with nothing held the batch's own
  // refusal answers (begin: no debuggee is stopped).
  if (context.state?.holdsState() === true) {
    context.state.check(args.state_handle);
  }
  switch (action) {
    case 'batch_begin':
      return beginDebugBatch(context);
    case 'batch_end':
      return endDebugBatch(context);
    case 'batch_answers':
      return answersOf(context, {
        ...(args.number !== undefined ? { number: args.number } : {}),
        ...(args.numbers !== undefined ? { numbers: [...args.numbers] } : {}),
      });
  }
}
