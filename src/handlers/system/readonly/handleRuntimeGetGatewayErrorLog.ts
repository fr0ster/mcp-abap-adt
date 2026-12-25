import { AdtRuntimeClient } from '@mcp-abap-adt/adt-clients';
import * as z from 'zod';
import { answer } from '../../../lib/answer';
import { connectedSystemPath } from '../../../lib/connectedSystemPath';
import { purpose, toolDescription } from '../../../lib/description';
import {
  about,
  answered,
  type DetailTable,
  declared,
  formatted,
  headShape,
  type ListAnswerTable,
  listAnswerAt,
  type RowSchemas,
  rawLevel,
  readingAt,
  rows,
  toolListing,
  type Written,
  writeListing,
} from '../../../lib/detail';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import {
  analyseException,
  feedGatewayErrorDetail,
  type IGatewayErrorEntry,
} from '../../../lib/readings';
import {
  DETAIL_SHAPE,
  detailOf,
  levelOf,
} from '../../../lib/strategies/detail';
import { ourFeeds } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';
import {
  gatewayQueryOf,
  gatewayWindowRefusal,
  type RoutedGatewayErrors,
  routeGatewayErrors,
} from './gatewayErrorRoute';

/** Where the details of the Gateway error log's errors are. */
const GATEWAY_ERROR_LOG = '/sap/bc/adt/gw/errorlog/';

/** The lists the listing writes: what the description states. */
export const GATEWAY_ERRORS_LISTS: RowSchemas<{
  errors: readonly IGatewayErrorEntry[];
}> = {
  errors: about(
    'for each error',
    rows('errors', {
      columns: [
        {
          name: 'dateTime',
          means: 'when it happened',
          cell: (error: IGatewayErrorEntry) => error.dateTime ?? '',
        },
        {
          name: 'username',
          means: 'the user it happened to',
          cell: (error: IGatewayErrorEntry) => error.username ?? '',
        },
        {
          name: 'type',
          means: 'its type',
          cell: (error: IGatewayErrorEntry) => error.type ?? '',
        },
        {
          name: 'httpStatus',
          means: 'its HTTP status code as SAP wrote it, empty when absent',
          cell: (error: IGatewayErrorEntry) => error.httpStatus ?? '',
        },
        {
          name: 'messageCode',
          means:
            'its message class and number as SAP wrote them, empty when absent',
          cell: (error: IGatewayErrorEntry) => error.messageCode ?? '',
        },
        {
          name: 'shortText',
          means: 'its short text',
          cell: (error: IGatewayErrorEntry) => error.shortText ?? '',
        },
        {
          name: 'service',
          means:
            'its service name, where it was read from the log table (route sql); empty from ADT',
          cell: (error: IGatewayErrorEntry) => error.serviceName ?? '',
        },
        {
          name: 'program',
          means:
            'the program it was raised in, where it was read from the log table (route sql); empty from ADT',
          cell: (error: IGatewayErrorEntry) => error.sourceProgram ?? '',
        },
        {
          name: 'link',
          means: 'its detailUri: the error_url its detail is read by',
          cell: (error: IGatewayErrorEntry) => error.detailUri ?? '',
        },
      ],
      header: 'always',
    }),
  ),
};

/** The heads the listing opens with. */
export const GATEWAY_ERRORS_HEADS = [
  headShape(
    'partial',
    'said first when the list may not hold every error asked for: what ADT served, and how to read the rest',
  ),
  headShape(
    'route',
    'where the errors were read: adt (the feed) or sql (the log tables /IWFND/SU_ERRLOG and /IWBEP/SU_ERRLOG)',
  ),
  headShape('count', 'how many there are'),
];

/** What the listing writes besides the reading: its heads and its lists. */
export const GATEWAY_ERRORS_DECLARATION = {
  heads: GATEWAY_ERRORS_HEADS,
  lists: GATEWAY_ERRORS_LISTS,
};

export const TOOL_DEFINITION = {
  name: 'RuntimeGetGatewayErrorLog',
  listing: toolListing(GATEWAY_ERRORS_DECLARATION),
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Reads the errors of the SAP Gateway error log, the one /IWFND/ERROR_LOG shows, or the detail of one error.',
    ),
  }),
  inputSchema: z.object({
    opid: z
      .string()
      .optional()
      .describe(
        "An error's opid, from the list at detail full: with detail_kind, answers that error's detail instead of the list.",
      ),
    detail_kind: z
      .string()
      .optional()
      .describe(
        "The error's detail_kind, from the list at detail full: the kind its detail is read under. Required with opid.",
      ),
    error_url: z
      .string()
      .optional()
      .describe(
        "An error's link, from the list (its detailUri at detail full): answers that error's detail instead of the list.",
      ),
    user: z.string().optional().describe('Filter errors by SAP username.'),
    service: z
      .string()
      .optional()
      .describe(
        "Errors of this service (its technical name, e.g. a service binding's service), exact match.",
      ),
    max_results: z
      .number()
      .optional()
      .describe(
        'Most errors ADT is asked for ($top); ADT serves only its newest errors whatever is asked.',
      ),
    from: z
      .string()
      .optional()
      .describe(
        'Start of time range, YYYYMMDDHHMMSS in UTC. ADT ignores it and serves only its newest errors: where they do not reach from, the errors are read from the log tables /IWFND/SU_ERRLOG and /IWBEP/SU_ERRLOG when the table lists allow them (route sql), else the answer says first it is partial. At detail raw the answer is the feed ADT sent: its newest errors alone, from and to not applied and no table read.',
      ),
    to: z
      .string()
      .optional()
      .describe('End of time range, YYYYMMDDHHMMSS in UTC, inclusive.'),
    ...DETAIL_SHAPE,
  }),
} as const;

type RuntimeGetGatewayErrorLogArgs = z.output<
  typeof TOOL_DEFINITION.inputSchema
>;

export async function handleRuntimeGetGatewayErrorLog(
  context: HandlerContext,
  args: RuntimeGetGatewayErrorLogArgs,
) {
  const { connection, logger } = context;
  // Each level's reading is passed to the call, selected before it; the
  // list at every level but raw is read whole and written after its route
  // (`routeGatewayErrors`), at raw it is ADT's document.
  const feeds = new AdtRuntimeClient(connection, logger).getFeeds({
    ...ourFeeds,
    gatewayErrorDetail: readingAt(GATEWAY_DETAIL_READINGS, levelOf(args)),
  });
  const errorUrl = args?.error_url;

  // `gatewayErrorDetail()`/`gatewayErrors()` both answer `IAdtResponse<T>`
  // now — the detail branch used to hand the whole envelope object straight
  // to `error:` with no compile error at all (`IAdtResponse` unwrapped
  // nowhere, `.data`/`.length` never read on it), which would have
  // serialised as `{"ok":true}` (its own methods dropped by
  // `JSON.stringify`) rather than the actual detail document. Fixed here
  // alongside the list branch's genuine `errors.length` compile error,
  // since both come from the same `feeds` accessor this file already reads.
  //
  // Two separate `answer()` calls, not one `call()` with a branch per mode:
  // `IGatewayErrorEntry[]` and `IGatewayErrorDetail` are two different `T`s
  // for the same generic `answer<T>`, and `IGatewayErrorDetail` is not
  // exported by name from `@mcp-abap-adt/adt-clients` to write a union with.
  const detailUri =
    args?.opid !== undefined && args.detail_kind !== undefined
      ? `${GATEWAY_ERROR_LOG}${encodeURIComponent(args.detail_kind)}/${encodeURIComponent(args.opid)}`
      : errorUrl;
  if (args?.opid !== undefined && args.detail_kind === undefined) {
    return return_error(
      new Error('detail_kind is required with opid: the list answers both'),
    );
  }
  try {
    for (const [argument, value] of [
      ['detail_kind', args.detail_kind],
      ['opid', args.opid],
    ] as const) {
      if (value !== undefined) {
        connectedSystemPath(`/${encodeURIComponent(value)}`, argument);
      }
    }
    if (errorUrl !== undefined) {
      const { pathname } = connectedSystemPath(errorUrl, 'error_url');
      if (!pathname.startsWith(GATEWAY_ERROR_LOG)) {
        return return_error(
          new Error(
            "error_url must be an error's detailUri from the Gateway error log.",
          ),
        );
      }
    }
  } catch (error) {
    return return_error(error);
  }
  if (detailUri !== undefined) {
    return answer(
      { tool: 'RuntimeGetGatewayErrorLog', detail: detailOf(args) },
      () => feeds.gatewayErrorDetail(detailUri, { analyse: analyseException }),
      answered,
    );
  }

  const window = {
    from: args?.from,
    to: args?.to,
    user: args?.user,
    service: args?.service,
  };
  const refused = gatewayWindowRefusal(window);
  if (refused !== undefined) return return_error(new Error(refused));
  // `user` and `service` go in ADT's `$query`; `from` and `to` are sent as
  // ever, and ADT ignores them (`gatewayErrorRoute.ts`).
  const asked = {
    analyse: analyseException,
    query: gatewayQueryOf(window),
    maxResults: args?.max_results,
    from: args?.from,
    to: args?.to,
  };
  if (levelOf(args) === 'raw') {
    return answer(
      { tool: 'RuntimeGetGatewayErrorLog', detail: detailOf(args) },
      () =>
        new AdtRuntimeClient(connection, logger)
          .getFeeds({ ...ourFeeds, gatewayErrors: rawLevel })
          .gatewayErrors(asked),
      answered,
    );
  }
  let routed: RoutedGatewayErrors | undefined;
  const atLevel = listAnswerAt(GATEWAY_ERROR_ANSWERS, levelOf(args));
  return answer(
    { tool: 'RuntimeGetGatewayErrorLog', detail: detailOf(args) },
    async () => {
      const read = await feeds.gatewayErrors(asked);
      if (!read.ok) return read;
      routed = await routeGatewayErrors(
        context,
        window,
        read.getResult().value,
      );
      return read;
    },
    (errors) => atLevel(routed ?? { route: 'adt', errors }),
  );
}

/** The heads of a routed list: partial first where it is, its route, its count. */
export function routedHeads(routed: RoutedGatewayErrors) {
  return [
    ...(routed.partial === undefined
      ? []
      : [{ head: 'partial' as const, value: routed.partial }]),
    { head: 'route' as const, value: routed.route },
    { head: 'count' as const, value: String(routed.errors.length) },
  ];
}

/** The list at terse and medium: a TSV row per error, under its heads. */
function terseErrors(routed: RoutedGatewayErrors): Written<string> {
  return writeListing({
    declaration: TOOL_DEFINITION.listing[declared],
    heads: routedHeads(routed),
    reading: { errors: routed.errors },
  });
}

/**
 * What the list answers at each `detail`, over the errors its route read
 * (`routeGatewayErrors`: the feed, read by `feedGatewayErrors`, or the log
 * tables): terse and medium a TSV row per error — dateTime, username, type,
 * httpStatus, messageCode, shortText, service, program and link (its
 * detailUri, what its detail is read by) — under the `partial` note where
 * there is one, the route and the count; full every field read. Raw is the
 * Atom document as ADT sent it, answered before any route.
 */
const GATEWAY_ERROR_ANSWERS: ListAnswerTable<
  RoutedGatewayErrors,
  string | object
> = {
  terse: terseErrors,
  // One line per error at medium too; full holds every field read.
  medium: terseErrors,
  full: fullErrors,
  // Raw is ADT's document, answered before any route (the handler).
  raw: fullErrors,
};

/** The list at full: every field read, its partial note first where it is. */
function fullErrors(routed: RoutedGatewayErrors): object {
  return {
    success: true,
    mode: 'list',
    ...(routed.partial === undefined ? {} : { partial: routed.partial }),
    route: routed.route,
    count: routed.errors.length,
    errors: routed.errors,
  };
}

/**
 * What an error's detail answers at each `detail`: adt-strategies' reading of
 * SAP's HTML (`feedGatewayErrorDetail`) — every field it read, at terse,
 * medium and full — or, raw, the HTML as ADT sent it.
 */
const GATEWAY_DETAIL_READINGS: DetailTable<string | object> = (() => {
  const read = formatted(feedGatewayErrorDetail, (error) => ({
    success: true,
    mode: 'detail',
    error,
  }));
  return { terse: read, medium: read, full: read, raw: rawLevel };
})();
