import {
  compactFeedSchema,
  FEED_ACTIONS,
  handlerFeedDefinition,
  routedListing,
  routedModes,
} from '@mcp-abap-adt/lib/compact-shared';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import {
  FEED_LISTINGS,
  handleRuntimeGetDumpById,
  handleRuntimeGetGatewayErrorLog,
  handleRuntimeListFeedPage,
} from '@mcp-abap-adt/lib/handlers/read';
import { return_error } from '@mcp-abap-adt/lib/utils';
import type * as z from 'zod';

export const TOOL_DEFINITION = {
  name: 'HandlerFeed',
  available_in: ['onprem', 'cloud'] as const,
  ...handlerFeedDefinition(FEED_ACTIONS),
  inputSchema: compactFeedSchema,
  // `list`: one page of one feed, written as RuntimeListFeeds writes that
  // feed. `view` answers the reads of its entry's own tool.
  listing: routedListing('action', {
    list: routedModes(
      (['dumps', 'system_messages', 'gateway_errors'] as const).map((feed) => ({
        when: [{ argument: 'feed_type', equals: feed, default: 'dumps' }],
        listing: FEED_LISTINGS[feed],
      })),
    ),
    view: undefined,
  }),
} as const;

type HandlerFeedArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** Where a Gateway error's own document is: its link holds this. */
const GATEWAY_ERROR_LINK = '/gw/errorlog/';

/** How a system message's id opens (adt-strategies: `uuid:<message id>`). */
const SYSTEM_MESSAGE_ID = 'uuid:';

/**
 * The feeds of the runtime: `list` reads one page of a feed, `view` one
 * entry by what its list row gives — a Gateway error by its detailUri or
 * opid and detail_kind, a dump by its dump_id or URI. A system message has
 * no document of its own: its list entry holds its whole text.
 */
export async function handleHandlerFeed(
  context: HandlerContext,
  args: HandlerFeedArgs,
) {
  if (args.action === 'list') {
    return handleRuntimeListFeedPage(
      context,
      {
        feed_type: args.feed_type ?? 'dumps',
        user: args.user,
        runtime_error: args.runtime_error,
        exception: args.exception,
        object_name: args.object_name,
        package: args.package,
        component: args.component,
        service: args.service,
        top: args.top,
        from: args.from,
        to: args.to,
        detail: args.detail,
      },
      'HandlerFeed',
    );
  }
  const link = args.link?.trim() ?? '';
  if (args.opid !== undefined || link.includes(GATEWAY_ERROR_LINK)) {
    return handleRuntimeGetGatewayErrorLog(context, {
      ...(args.opid === undefined
        ? { error_url: link }
        : { opid: args.opid, detail_kind: args.detail_kind }),
      detail: args.detail,
    });
  }
  if (link.startsWith(SYSTEM_MESSAGE_ID)) {
    return return_error(
      new Error(
        "A system message's list entry holds its whole text: read it with action list and feed_type system_messages.",
      ),
    );
  }
  if (args.dump_sections !== undefined && args.dump_view !== 'formatted') {
    return return_error(
      new Error(
        'dump_sections selects the sections of dump_view "formatted": give dump_view "formatted" with it.',
      ),
    );
  }
  // `summary` is the summary of the default view — ADT's own summary view
  // answers a document without the dump's root, so it summarises nothing.
  switch (args.dump_view ?? 'default') {
    case 'summary':
      return handleRuntimeGetDumpById(context, {
        dump_id: link,
        view: 'default',
        response_mode: 'summary',
      });
    case 'formatted':
      return handleRuntimeGetDumpById(context, {
        dump_id: link,
        view: 'formatted',
        response_mode: 'payload',
        ...(args.dump_sections === undefined
          ? {}
          : { sections: args.dump_sections }),
      });
    default:
      return handleRuntimeGetDumpById(context, {
        dump_id: link,
        view: 'default',
        response_mode: 'both',
      });
  }
}
