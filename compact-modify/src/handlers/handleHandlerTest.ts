/**
 * `HandlerTest`'s run half (spec §7, §12): the ABAP Unit test run, the
 * call of today's run. The checks and the reads are the read-only half's
 * (`@mcp-abap-adt/compact-readonly-entries`); the server joins the two
 * into one tool (`assembledFromHalves`). The set `ro` serves this half too:
 * a run changes no development object (SC14).
 */

import {
  HANDLER_TEST,
  type HandlerTestArgs,
  handlerTestToolDefinition,
  TEST_RUNS,
} from '@mcp-abap-adt/lib/compact-shared';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import { handleStartUnitTestRun } from '@mcp-abap-adt/lib/handlers/write';

export const TOOL_DEFINITION = handlerTestToolDefinition(TEST_RUNS);

export async function handleHandlerTest(
  context: HandlerContext,
  args: HandlerTestArgs,
) {
  if (args.action !== 'unit_run') {
    throw new Error(
      `${HANDLER_TEST}: the run half has no action ${args.action}`,
    );
  }
  const { tests, target, runner, title, context: label, scope } = args;
  return handleStartUnitTestRun(context, {
    tests,
    target,
    runner,
    title,
    context: label,
    scope,
    risk_level: args.risk_level,
    duration: args.duration,
  });
}
