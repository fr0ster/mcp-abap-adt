import * as z from 'zod';
import type { OutOfFlowContext } from '../../../lib/debugger/access';
// src/handlers/debugger/debug/handleDebugDeleteBreakpoint.ts
import { requireDebugger } from '../../../lib/debugger/access';
import { debugAnswer } from '../../../lib/debugger/answer';
import { STATE_HANDLE_PROPERTY } from '../../../lib/debugger/schemas';
import { purpose, toolDescription } from '../../../lib/description';
import { runParts } from '../../../lib/description/runs';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';

export const TOOL_DEFINITION = {
  name: 'DebugDeleteBreakpoint',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    runParts({
      tag: 'debug',
      purpose: purpose(
        'Deletes one breakpoint of an ABAP debug session by its id, the rest staying armed.',
      ),
    }),
  ),
  inputSchema: z.object({
    ...STATE_HANDLE_PROPERTY,
    breakpoint_id: z.string().describe('Breakpoint id.'),
    ...DETAIL_SHAPE,
  }),
} as const;

export async function handleDebugDeleteBreakpoint(
  context: OutOfFlowContext,
  args: z.output<typeof TOOL_DEFINITION.inputSchema>,
) {
  return debugAnswer(
    args,
    async () => {
      await requireDebugger(context, args, 'use').abap.deleteBreakpoint(
        args.breakpoint_id,
      );
      return { value: { deleted: args.breakpoint_id }, raw: '' };
    },
    (v) => v,
  );
}
