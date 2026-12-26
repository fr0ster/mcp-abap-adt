import * as z from 'zod';
import type { OutOfFlowContext } from '../../debugger/access';
import {
  debugBatchRecorder,
  lineProperties,
  lineUriOf,
  terseOnceStep,
} from '../../debugger/index';
import {
  type DescriptionParts,
  pairsPurpose,
  toolDescription,
} from '../../description/index';
import { listedValues } from '../../handlers/listedValues';
import { FIELD_TEXTS } from '../fieldTexts';
import { either } from '../memberTexts';
import { COMPACT_DETAIL_SHAPE } from '../ownFields';
import { KIND_PROPERTY, needed, onceAnswer, refuseOperation } from './shared';

/** The handle of the debug state, in compact's words. */
const STATE_HANDLE_PROPERTY = {
  state_handle: z.string().describe(FIELD_TEXTS.HandlerDebugStep.state_handle),
};

/** A step's target line, in compact's words. */
const LINE_TARGET_PROPERTIES = lineProperties(FIELD_TEXTS.HandlerDebugStep);

const ABAP_OPERATIONS = [
  'stepInto',
  'stepOver',
  'stepReturn',
  'stepContinue',
  'stepRunToLine',
  'stepJumpToLine',
  'setStackPosition',
] as const;
const AMDP_OPERATIONS = ['stepOver', 'stepContinue'] as const;

/** Every operation `operation` takes, either kind's. */
export const STEP_OPERATIONS = [...ABAP_OPERATIONS] as const;
type StepOperation = (typeof STEP_OPERATIONS)[number];

/** Each operation as an action and object pair (owner). */
const PAIRS: { readonly [K in StepOperation]: string } =
  FIELD_TEXTS.HandlerDebugStep.pairs;

/** `HandlerDebugStep`'s parts with `operations`: each by its function. */
export function handlerDebugStepParts(
  operations: readonly StepOperation[],
): DescriptionParts {
  return {
    tag: 'debug',
    purpose: pairsPurpose(operations.map((op) => PAIRS[op])),
  };
}

/**
 * `HandlerDebugStep`'s description and schema with `operations`: each text
 * names only the operations given, a property only one of them takes.
 */
export function handlerDebugStepDefinition(
  operations: readonly StepOperation[],
) {
  const amdp = AMDP_OPERATIONS.filter((op) => operations.includes(op));
  const abap = ABAP_OPERATIONS.filter((op) => operations.includes(op));
  const lines =
    operations.includes('stepRunToLine') ||
    operations.includes('stepJumpToLine');
  const request = [
    ...(abap.length > 0 ? [`abap ${either(abap)}`] : []),
    ...(amdp.length > 0 ? [`amdp ${either(amdp)}`] : []),
  ];
  return {
    description: toolDescription(handlerDebugStepParts(operations)),
    inputSchema: z.object({
      ...STATE_HANDLE_PROPERTY,
      ...KIND_PROPERTY,
      operation: listedValues(operations).describe(
        `The one request: ${request.join('; ')}.`,
      ),
      ...(lines ? LINE_TARGET_PROPERTIES : {}),
      ...(operations.includes('setStackPosition')
        ? {
            position: z
              .number()
              .int()
              .optional()
              .describe(FIELD_TEXTS.HandlerDebugStep.position),
          }
        : {}),
      ...(amdp.length > 0
        ? {
            debuggee_id: z
              .string()
              .optional()
              .describe(FIELD_TEXTS.HandlerDebugStep.debuggee_id),
          }
        : {}),
      ...COMPACT_DETAIL_SHAPE,
    }),
  };
}

export const TOOL_DEFINITION = {
  name: 'HandlerDebugStep',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(handlerDebugStepParts(STEP_OPERATIONS)),
  inputSchema: z.object({
    ...STATE_HANDLE_PROPERTY,
    ...KIND_PROPERTY,
    operation: listedValues(STEP_OPERATIONS).describe(
      FIELD_TEXTS.HandlerDebugStep.operation,
    ),
    ...LINE_TARGET_PROPERTIES,
    position: z
      .number()
      .int()
      .optional()
      .describe(FIELD_TEXTS.HandlerDebugStep.position),
    debuggee_id: z
      .string()
      .optional()
      .describe(FIELD_TEXTS.HandlerDebugStep.debuggee_id),
    ...COMPACT_DETAIL_SHAPE,
  }),
} as const;

type Args = z.output<typeof TOOL_DEFINITION.inputSchema>;

const STEPS = {
  stepInto: 'stepInto',
  stepOver: 'stepOver',
  stepReturn: 'stepReturn',
  stepContinue: 'stepContinue',
} as const;

export async function handleHandlerDebugStep(
  context: OutOfFlowContext,
  args: Args,
) {
  const op = args.operation;
  // Recorded in the debugger batch: each operation's own request.
  const recorder = debugBatchRecorder(context);
  if (args.kind === 'amdp') {
    return onceAnswer(context, args, 'amdp', false, async (d) => {
      if (op !== 'stepOver' && op !== 'stepContinue')
        refuseOperation('amdp', op, AMDP_OPERATIONS);
      const debuggee = needed(
        args.debuggee_id,
        `debuggee_id: needed for ${op}`,
      );
      const step = op === 'stepOver' ? 'over' : 'continue';
      return recorder !== undefined
        ? d.amdp.recordStepOnce(recorder, debuggee, step)
        : d.amdp.stepOnce(debuggee, step);
    });
  }
  switch (op) {
    case 'stepInto':
    case 'stepOver':
    case 'stepReturn':
    case 'stepContinue':
      return onceAnswer(
        context,
        args,
        'abap',
        false,
        async (d) =>
          recorder !== undefined
            ? d.abap.recordStep(recorder, STEPS[op])
            : d.abap.stepOnce(STEPS[op]),
        terseOnceStep,
      );
    case 'stepRunToLine':
    case 'stepJumpToLine':
      return onceAnswer(
        context,
        args,
        'abap',
        false,
        async (d) => {
          // The line's address is the caller's: the schema cannot tie it to these two.
          const what = `object_type, object_name and line: needed for ${op}`;
          const uri = lineUriOf(
            {
              object_type: needed(args.object_type, what),
              object_name: needed(args.object_name, what),
              include: args.include,
              parent_name: args.parent_name,
            },
            needed(args.line, what),
          );
          return recorder !== undefined
            ? d.abap.recordStepToLine(recorder, op, uri)
            : d.abap.stepToLineOnce(op, uri);
        },
        terseOnceStep,
      );
    case 'setStackPosition':
      return onceAnswer(context, args, 'abap', false, async (d) => {
        const position = needed(
          args.position,
          'position: needed for setStackPosition',
        );
        return recorder !== undefined
          ? d.abap.recordStackPosition(recorder, position)
          : d.abap.setStackPositionOnce(position);
      });
    default:
      return onceAnswer(context, args, 'abap', false, async () =>
        refuseOperation('abap', op, ABAP_OPERATIONS),
      );
  }
}
