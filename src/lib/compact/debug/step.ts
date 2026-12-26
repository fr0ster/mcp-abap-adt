/**
 * `HandlerDebug`'s steps: at the ABAP stop each step, a step to a line and
 * the stack position; at the AMDP break a step over and continue. Each is
 * recorded where the debugger batch is open.
 */
import type { OutOfFlowContext } from '../../debugger/access';
import { debugBatchRecorder, terseOnceStep } from '../../debugger/index';
import type { STEP_ACTIONS } from './actions';
import type { HandlerDebugArgs } from './handleHandlerDebug';
import { compactLineUriOf } from './line';
import { needed, onceAnswer, refuseAction } from './shared';

type StepAction = (typeof STEP_ACTIONS)[number];

const AMDP_STEPS = ['step_over', 'step_continue'] as const;

const STEPS = {
  step_into: 'stepInto',
  step_over: 'stepOver',
  step_return: 'stepReturn',
  step_continue: 'stepContinue',
} as const;

const TO_LINE = {
  step_run_to_line: 'stepRunToLine',
  step_jump_to_line: 'stepJumpToLine',
} as const;

export async function stepAction(
  context: OutOfFlowContext,
  args: HandlerDebugArgs,
  action: StepAction,
) {
  // Recorded in the debugger batch: each action's own request.
  const recorder = debugBatchRecorder(context);
  if (args.kind === 'amdp') {
    return onceAnswer(context, args, 'amdp', false, async (d) => {
      if (action !== 'step_over' && action !== 'step_continue')
        refuseAction('amdp', action, AMDP_STEPS);
      const debuggee = needed(args.debuggee_id, 'debuggee_id', action);
      const step = action === 'step_over' ? 'over' : 'continue';
      return recorder !== undefined
        ? d.amdp.recordStepOnce(recorder, debuggee, step)
        : d.amdp.stepOnce(debuggee, step);
    });
  }
  switch (action) {
    case 'step_into':
    case 'step_over':
    case 'step_return':
    case 'step_continue':
      return onceAnswer(
        context,
        args,
        'abap',
        false,
        async (d) =>
          recorder !== undefined
            ? d.abap.recordStep(recorder, STEPS[action])
            : d.abap.stepOnce(STEPS[action]),
        terseOnceStep,
      );
    case 'step_run_to_line':
    case 'step_jump_to_line':
      return onceAnswer(
        context,
        args,
        'abap',
        false,
        async (d) => {
          const uri = compactLineUriOf(
            {
              object_type: needed(args.object_type, 'object_type', action),
              object_name: needed(args.object_name, 'object_name', action),
              include: args.include,
              parent_name: args.parent_name,
            },
            needed(args.line, 'line', action),
          );
          const op = TO_LINE[action];
          return recorder !== undefined
            ? d.abap.recordStepToLine(recorder, op, uri)
            : d.abap.stepToLineOnce(op, uri);
        },
        terseOnceStep,
      );
    case 'set_stack_position':
      return onceAnswer(context, args, 'abap', false, async (d) => {
        const position = needed(args.position, 'position', action);
        return recorder !== undefined
          ? d.abap.recordStackPosition(recorder, position)
          : d.abap.setStackPositionOnce(position);
      });
  }
}
