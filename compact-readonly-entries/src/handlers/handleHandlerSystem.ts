/**
 * `HandlerSystem` (D25, DO21): the system-wide reads and the ATC run in one
 * compact tool.
 * Each `action` is the call of exactly one full tool's entry, so that tool's
 * own schema parses the arguments: a missing required argument is refused in
 * its words before anything is sent, and every key it does not declare — an
 * argument of another action among them — is dropped, but where an ATC run or
 * its status read is concerned: there it is refused. The action alone picks
 * the tool.
 *
 * `HandlerSystem`'s own schema checks each action's arguments with its
 * target's schema (`compactSystemSchemaFor`), so a refused call is refused
 * before dispatch, on every path: no connection, no run, nothing sent.
 *
 * `background` is `HandlerSystem`'s own: the server decides it at the
 * dispatch (a listed long tool), and the target's call runs inside that run
 * or that synchronous call, on its connection. An ATC run and its status
 * read take none (`isLongRead`).
 */

import {
  handlerSystemDefinition,
  routedListing,
  SYSTEM_ACTIONS,
  type SystemAction,
  systemTargetArgs,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  compactAnswer,
  defineTool,
  type HandlerContext,
  type HandlerEntry,
  type ToolArgs,
  type ToolResultLike,
} from '@mcp-abap-adt/lib/handlers';
import {
  handleGetAbapKeywordDocumentation,
  handleGetATCFindings,
  handleGetATCResult,
  handleGetATCRunStatus,
  handleGetPackageTree,
  handleGetWhereUsed,
  handleListATCResults,
  handleListTransports,
  handleRunATC,
  handleSearchObject,
  handleSearchSource,
  READ_DEFINITIONS,
} from '@mcp-abap-adt/lib/handlers/read';
import type * as z from 'zod';

/** One action's target: the call of its full tool's entry. */
export type SystemTarget = (
  context: HandlerContext,
  args: ToolArgs,
) => Promise<ToolResultLike>;

const D = READ_DEFINITIONS;

/** Each action's full tool's entry: its schema parses the call. */
const SYSTEM_ENTRIES = {
  search_source: defineTool(D.SearchSource, handleSearchSource),
  search_object: defineTool(D.SearchObject, handleSearchObject),
  where_used: defineTool(D.GetWhereUsed, handleGetWhereUsed),
  package_tree: defineTool(D.GetPackageTree, handleGetPackageTree),
  transports: defineTool(D.ListTransports, handleListTransports),
  atc_run: defineTool(D.RunATC, handleRunATC),
  atc_status: defineTool(D.GetATCRunStatus, handleGetATCRunStatus),
  atc_findings: defineTool(D.GetATCFindings, handleGetATCFindings),
  atc_results: defineTool(D.ListATCResults, handleListATCResults),
  atc_result: defineTool(D.GetATCResult, handleGetATCResult),
  keyword_documentation: defineTool(
    D.GetAbapKeywordDocumentation,
    handleGetAbapKeywordDocumentation,
  ),
} as const satisfies Readonly<Record<SystemAction, HandlerEntry>>;

/** Each action's target: the call of its full tool's entry. */
const SYSTEM_TARGETS = {
  search_source: SYSTEM_ENTRIES.search_source.call,
  search_object: SYSTEM_ENTRIES.search_object.call,
  where_used: SYSTEM_ENTRIES.where_used.call,
  package_tree: SYSTEM_ENTRIES.package_tree.call,
  transports: SYSTEM_ENTRIES.transports.call,
  atc_run: SYSTEM_ENTRIES.atc_run.call,
  atc_status: SYSTEM_ENTRIES.atc_status.call,
  atc_findings: SYSTEM_ENTRIES.atc_findings.call,
  atc_results: SYSTEM_ENTRIES.atc_results.call,
  atc_result: SYSTEM_ENTRIES.atc_result.call,
  keyword_documentation: SYSTEM_ENTRIES.keyword_documentation.call,
} as const satisfies Readonly<Record<SystemAction, SystemTarget>>;

export const TOOL_DEFINITION = {
  name: 'HandlerSystem',
  available_in: ['onprem', 'cloud'] as const,
  ...handlerSystemDefinition(),
  // Each action's listing is its full tool's, selected by `action`.
  listing: routedListing(
    'action',
    Object.fromEntries(
      SYSTEM_ACTIONS.map((action) => [
        action,
        SYSTEM_ENTRIES[action].toolDefinition.listing,
      ]),
    ),
  ),
} as const;

type HandlerSystemArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/**
 * The call of `args.action`'s target among `targets`, with the call's
 * arguments but `action` and `background`.
 */
export async function systemCall(
  targets: Readonly<Record<SystemAction, SystemTarget>>,
  context: HandlerContext,
  args: HandlerSystemArgs,
): Promise<ToolResultLike> {
  return targets[args.action](context, systemTargetArgs(args));
}

export async function handleHandlerSystem(
  context: HandlerContext,
  args: HandlerSystemArgs,
) {
  return compactAnswer(
    await systemCall(SYSTEM_TARGETS, context, args),
    args.action,
    args.action === 'search_object' || args.action === 'where_used',
  );
}
