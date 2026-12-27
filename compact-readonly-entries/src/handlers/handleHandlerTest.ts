/**
 * `HandlerTest`'s read half (spec §7, §12): the syntax check, the status and
 * result reads of the ABAP Unit and CDS unit test runs, and the ATC run with
 * its status, findings and stored results — each the call of today's read.
 * The unit-test run is the other half's (`@mcp-abap-adt/compact-modify`);
 * the server joins the two into one tool (`assembledFromHalves`).
 *
 * Its schema is the group's contract (`contractSchema`): a field the action
 * does not take is refused, one it needs is required in SC12's words, before
 * anything is sent. An ATC action is the call of its full tool's entry, so
 * that tool's own schema parses what it is handed; its items are given in
 * the compact vocabulary and handed on in ATC's (`atcRunObjects`).
 */

import {
  acceptedOf,
  atcRunObjects,
  COMPACT_CHECK_KINDS,
  HANDLER_TEST,
  type HandlerTestArgs,
  handlerTestToolDefinition,
  routedListing,
  SOURCE_CODE_TYPES,
  supported,
  syntaxTypesOn,
  TEST_READS,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  compactAnswer,
  defineTool,
  type HandlerContext,
  type HandlerEntry,
  type ToolResultLike,
  variantOf,
} from '@mcp-abap-adt/lib/handlers';
import {
  checkObject,
  handleGetATCFindings,
  handleGetATCResult,
  handleGetATCRunStatus,
  handleGetCdsUnitTestResultOnce,
  handleGetCdsUnitTestStatus,
  handleGetUnitTestResultOnce,
  handleGetUnitTestStatus,
  handleListATCResults,
  handleRunATC,
  READ_DEFINITIONS,
} from '@mcp-abap-adt/lib/handlers/read';

const D = READ_DEFINITIONS;

/** The ATC actions, each its full tool's entry: its schema parses the call. */
const ATC_ENTRIES = {
  atc_run: defineTool(D.RunATC, handleRunATC),
  atc_status: defineTool(D.GetATCRunStatus, handleGetATCRunStatus),
  atc_findings: defineTool(D.GetATCFindings, handleGetATCFindings),
  atc_results: defineTool(D.ListATCResults, handleListATCResults),
  atc_result: defineTool(D.GetATCResult, handleGetATCResult),
} as const satisfies Readonly<Record<string, HandlerEntry>>;

export const TOOL_DEFINITION = {
  ...handlerTestToolDefinition(TEST_READS),
  name: 'HandlerTest',
  // Each ATC action's listing is its full tool's, selected by `action`.
  listing: routedListing(
    'action',
    Object.fromEntries(
      Object.entries(ATC_ENTRIES).map(([action, entry]) => [
        action,
        entry.toolDefinition.listing,
      ]),
    ),
  ),
};

/** The syntax check of one object (SC2, SC3: a function module's group in `parent_name`). */
async function syntaxCheck(context: HandlerContext, args: HandlerTestArgs) {
  // Required for syntax (SC12): the contract refuses a call without them.
  const { object_type: type = '', object_name: name = '' } = args;
  const variant = variantOf(context.connection);
  const member = acceptedOf(type, syntaxTypesOn(variant));
  if (member === undefined) {
    throw new Error(
      `syntax is not supported for object_type: ${type}. ${supported(syntaxTypesOn(variant))}`,
    );
  }
  if (args.parent_name !== undefined && member !== 'FUNCTION_MODULE') {
    throw new Error(
      `parent_name is read for object_type FUNCTION_MODULE alone, not ${member}`,
    );
  }
  if (
    args.source_code !== undefined &&
    !SOURCE_CODE_TYPES.some((each) => each === member)
  ) {
    throw new Error(
      `source_code is read for object_type ${SOURCE_CODE_TYPES.join(', ')} alone, not ${member}`,
    );
  }
  return checkObject(context, {
    // A function module under its group, as the check names it.
    object_name:
      args.parent_name === undefined ? name : `${args.parent_name}|${name}`,
    object_type: COMPACT_CHECK_KINDS[member],
    version: args.version ?? 'active',
    source_code: args.source_code,
  });
}

/** The ATC action's call: its full tool's entry, with what that tool reads. */
async function atcCall(
  context: HandlerContext,
  args: HandlerTestArgs,
): Promise<ToolResultLike> {
  const { action, background: _background, atc_objects, ...given } = args;
  switch (action) {
    case 'atc_run': {
      const objects = atcRunObjects(atc_objects ?? []);
      if (objects instanceof Error) throw objects;
      return ATC_ENTRIES.atc_run.call(context, { ...given, objects });
    }
    case 'atc_status':
      return ATC_ENTRIES.atc_status.call(context, given);
    case 'atc_findings':
      return ATC_ENTRIES.atc_findings.call(context, given);
    case 'atc_results':
      return ATC_ENTRIES.atc_results.call(context, given);
    case 'atc_result':
      return ATC_ENTRIES.atc_result.call(context, given);
    default:
      throw new Error(`${HANDLER_TEST}: no ATC action ${action}`);
  }
}

export async function handleHandlerTest(
  context: HandlerContext,
  args: HandlerTestArgs,
) {
  const runId = args.run_id;
  switch (args.action) {
    case 'syntax':
      return syntaxCheck(context, args);
    case 'unit_status':
      return handleGetUnitTestStatus(context, {
        run_id: runId ?? '',
        with_long_polling: args.with_long_polling,
      });
    case 'unit_result':
      return handleGetUnitTestResultOnce(
        context,
        {
          run_id: runId,
          // The former tool's default: no navigation URIs unless asked.
          with_navigation_uris: args.with_navigation_uris ?? false,
          format: args.format,
          detail: args.detail,
        },
        HANDLER_TEST,
      );
    case 'cds_status':
      return handleGetCdsUnitTestStatus(context, {
        run_id: runId ?? '',
        with_long_polling: args.with_long_polling,
      });
    case 'cds_result':
      return handleGetCdsUnitTestResultOnce(
        context,
        {
          run_id: runId,
          // The former tool's default: no navigation URIs unless asked.
          with_navigation_uris: args.with_navigation_uris ?? false,
          format: args.format,
          detail: args.detail,
        },
        HANDLER_TEST,
      );
    case 'atc_run':
    case 'atc_status':
    case 'atc_findings':
    case 'atc_results':
    case 'atc_result':
      return compactAnswer(await atcCall(context, args), args.action, false);
    default:
      throw new Error(
        `${HANDLER_TEST}: the read half has no action ${args.action}`,
      );
  }
}
