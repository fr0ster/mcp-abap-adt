import * as z from 'zod';
import type { OutOfFlowContext } from '../../../lib/debugger/access';
// src/handlers/debugger/debug/handleDebugSetVariable.ts
import {
  debugBatchRecorder,
  requireDebugger,
} from '../../../lib/debugger/access';
import { debugAnswer } from '../../../lib/debugger/answer';
import { terseVariables } from '../../../lib/debugger/readings';
import { STATE_HANDLE_PROPERTY } from '../../../lib/debugger/schemas';
import { purpose, toolDescription } from '../../../lib/description';
import { runParts } from '../../../lib/description/runs';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';

export const TOOL_DEFINITION = {
  name: 'DebugSetVariable',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    runParts({
      tag: 'debug',
      purpose: purpose(
        'Sets the value of a variable of the stopped ABAP debuggee.',
      ),
    }),
  ),
  inputSchema: z.object({
    ...STATE_HANDLE_PROPERTY,
    name: z.string().describe('Variable to set; a path reaches a component.'),
    value: z
      .string()
      .describe('New value; converted to the type by the system.'),
    ...DETAIL_SHAPE,
  }),
} as const;

export async function handleDebugSetVariable(
  context: OutOfFlowContext,
  args: z.output<typeof TOOL_DEFINITION.inputSchema>,
) {
  return debugAnswer(
    args,
    async () => {
      const abap = requireDebugger(context, args, 'use').abap;
      const recorder = debugBatchRecorder(context);
      return recorder !== undefined
        ? abap.recordSetVariable(recorder, args.name, args.value)
        : abap.setVariable(args.name, args.value);
    },
    terseVariables,
  );
}
