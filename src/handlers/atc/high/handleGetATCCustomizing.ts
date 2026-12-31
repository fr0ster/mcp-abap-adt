import { AdtRuntimeClient } from '@mcp-abap-adt/adt-clients';
import * as z from 'zod';
import { answer } from '../../../lib/answer';
import { purpose, toolDescription } from '../../../lib/description';
import { runParts } from '../../../lib/description/runs';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseException } from '../../../lib/readings';
import { atcConfigurationDocuments } from '../../../lib/strategies/atcConfigurationDocuments';
import { parseAtcCustomizing } from '../../../lib/strategies/atcCustomizing';

/**
 * The system's ATC customizing: the check variant a run uses when none is
 * named, and what an exemption may name. No `detail`: the answer is the
 * whole reading, a few lines at every level.
 */
export const TOOL_DEFINITION = {
  name: 'GetATCCustomizing',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    runParts({
      tag: 'read-only',
      purpose: purpose(
        "Reads the system's ATC customizing: the check variant a run uses by default, and the reasons and validities an exemption may name.",
      ),
    }),
  ),
  inputSchema: z.object({}),
} as const;

export async function handleGetATCCustomizing(context: HandlerContext) {
  const { connection, logger } = context;
  const atc = new AdtRuntimeClient(connection, logger).getAtc(
    atcConfigurationDocuments,
  );
  return answer(
    { tool: 'GetATCCustomizing', detail: 'terse' },
    () => atc.resolveCheckVariant({ analyse: analyseException }),
    (document) => ({ success: true, ...parseAtcCustomizing(document) }),
  );
}
