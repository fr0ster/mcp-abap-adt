import {
  HANDLER_PROFILE,
  type HandlerProfileArgs,
  handlerProfileDefinition,
  PROFILE_READS,
  routedListing,
} from '@mcp-abap-adt/lib/compact-shared';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import {
  handleRuntimeAnalyzeProfilerTrace,
  handleRuntimeGetProfilerTraceData,
  handleRuntimeListProfilerTraceFiles,
  READ_DEFINITIONS,
} from '@mcp-abap-adt/lib/handlers/read';

/**
 * `HandlerProfile`'s reads (spec §7): `list` the traces recorded, `view` one
 * view of a trace. The run half (`@mcp-abap-adt/compact-modify`) states
 * `run` and `schedule`; the compact sets join the two into one tool.
 */
export const TOOL_DEFINITION = {
  name: 'HandlerProfile',
  available_in: ['onprem', 'cloud'] as const,
  ...handlerProfileDefinition(PROFILE_READS),
  // `list` is written as RuntimeListProfilerTraceFiles writes it.
  listing: routedListing('action', {
    list: READ_DEFINITIONS.RuntimeListProfilerTraceFiles.listing,
    view: undefined,
  }),
} as const;

/** `list` as RuntimeListProfilerTraceFiles at the level asked; `view` as RuntimeGetProfilerTraceData, or RuntimeAnalyzeProfilerTrace in mode analyze. */
export async function handleHandlerProfileReads(
  context: HandlerContext,
  args: HandlerProfileArgs,
) {
  if (args.action === 'list') {
    // At the level asked, terse when none is (compact parity).
    return handleRuntimeListProfilerTraceFiles(context, {
      detail: args.detail ?? 'terse',
    });
  }
  if (args.action !== 'view') {
    throw new Error(`${HANDLER_PROFILE}: the reads serve no ${args.action}`);
  }
  if (args.trace_id_or_uri === undefined || args.view === undefined) {
    throw new Error(`${HANDLER_PROFILE}: view needs trace_id_or_uri and view`);
  }
  if (args.mode === 'analyze') {
    return handleRuntimeAnalyzeProfilerTrace(context, {
      trace_id_or_uri: args.trace_id_or_uri,
      view: args.view,
      top: args.top,
      with_system_events: args.with_system_events,
    });
  }
  return handleRuntimeGetProfilerTraceData(context, {
    trace_id_or_uri: args.trace_id_or_uri,
    view: args.view,
    with_system_events: args.with_system_events,
    id: args.id,
    with_details: args.with_details,
    auto_drill_down_threshold: args.auto_drill_down_threshold,
    name: args.name,
    limit: args.limit,
    offset: args.offset,
  });
}
