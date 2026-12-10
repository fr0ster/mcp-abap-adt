import * as z from 'zod';
import type { OutOfFlowContext } from '../../../lib/debugger/access';
// src/handlers/debugger/debug/handleDebugGetMemorySizes.ts
import { requireDebugger } from '../../../lib/debugger/access';
import { debugAnswer } from '../../../lib/debugger/answer';
import {
  readMemorySizes,
  readXmlDocument,
  terseMemorySizes,
} from '../../../lib/debugger/memoryReadings';
import { STATE_HANDLE_PROPERTY } from '../../../lib/debugger/schemas';
import { purpose, toolDescription } from '../../../lib/description';
import { runParts } from '../../../lib/description/runs';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';

export const TOOL_DEFINITION = {
  name: 'DebugGetMemorySizes',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    runParts({
      tag: 'read-only',
      purpose: purpose('Reads how much memory the stopped ABAP debuggee uses.'),
    }),
  ),
  inputSchema: z.object({ ...STATE_HANDLE_PROPERTY, ...DETAIL_SHAPE }),
} as const;

export async function handleDebugGetMemorySizes(
  context: OutOfFlowContext,
  args: z.output<typeof TOOL_DEFINITION.inputSchema>,
) {
  return debugAnswer(
    args,
    async () => requireDebugger(context, args, 'use').abap.getMemorySizes(),
    (xml) => terseMemorySizes(readMemorySizes(xml)),
    readXmlDocument,
  );
}
