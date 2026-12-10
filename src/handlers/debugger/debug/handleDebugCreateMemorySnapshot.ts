import * as z from 'zod';
import type { OutOfFlowContext } from '../../../lib/debugger/access';
// src/handlers/debugger/debug/handleDebugCreateMemorySnapshot.ts
import { requireDebugger } from '../../../lib/debugger/access';
import { debugAnswer } from '../../../lib/debugger/answer';
import { readXmlDocument } from '../../../lib/debugger/memoryReadings';
import { STATE_HANDLE_PROPERTY } from '../../../lib/debugger/schemas';
import { purpose, toolDescription } from '../../../lib/description';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';

export const TOOL_DEFINITION = {
  name: 'DebugCreateMemorySnapshot',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'debug',
    purpose: purpose('Creates a memory snapshot of the stopped ABAP debuggee.'),
  }),
  inputSchema: z.object({ ...STATE_HANDLE_PROPERTY, ...DETAIL_SHAPE }),
} as const;

export async function handleDebugCreateMemorySnapshot(
  context: OutOfFlowContext,
  args: z.output<typeof TOOL_DEFINITION.inputSchema>,
) {
  return debugAnswer(
    args,
    async () =>
      requireDebugger(context, args, 'use').abap.createMemorySnapshot(),
    readXmlDocument,
    readXmlDocument,
  );
}
