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
  type ListDetailTable,
  type RowSchemas,
  rawLevel,
  readingAt,
  rows,
  toolListing,
  type Written,
  writeListing,
  written,
} from '../../../lib/detail';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import {
  analyseException,
  feedGatewayErrorDetail,
  feedGatewayErrors,
  type IGatewayErrorEntry,
} from '../../../lib/readings';
import {
  DETAIL_SHAPE,
  detailOf,
  levelOf,
} from '../../../lib/strategies/detail';
import { ourFeeds } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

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
export const GATEWAY_ERRORS_HEADS = [headShape('count', 'how many there are')];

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
    max_results: z
      .number()
      .optional()
      .describe('Maximum number of errors to return.'),
    from: z
      .string()
      .optional()
      .describe('Start of time range in YYYYMMDDHHMMSS format.'),
    to: z
      .string()
      .optional()
      .describe('End of time range in YYYYMMDDHHMMSS format.'),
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
  // Each level's reading is passed to the call, selected before it.
  const feeds = new AdtRuntimeClient(connection, logger).getFeeds({
    ...ourFeeds,
    gatewayErrors: readingAt(GATEWAY_ERROR_READINGS, levelOf(args)),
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

  return answer(
    { tool: 'RuntimeGetGatewayErrorLog', detail: detailOf(args) },
    () =>
      feeds.gatewayErrors({
        analyse: analyseException,
        user: args?.user,
        maxResults: args?.max_results,
        from: args?.from,
        to: args?.to,
      }),
    answered,
  );
}

/** The list at terse and medium: a TSV row per error. */
function terseErrors(errors: readonly IGatewayErrorEntry[]): Written<string> {
  return writeListing({
    declaration: TOOL_DEFINITION.listing[declared],
    heads: [{ head: 'count', value: String(errors.length) }],
    reading: { errors },
  });
}

/**
 * What the list answers at each `detail`: the reading passed to the call
 * (`src/lib/detail`) — over the lib's reading of the feed
 * (`feedGatewayErrors`): terse and medium a TSV row per error — dateTime,
 * username, type, httpStatus, messageCode, shortText and link (its detailUri, what its detail is
 * read by); full every field the reading read; raw the Atom document as ADT
 * sent it.
 */
const GATEWAY_ERROR_READINGS: ListDetailTable<string | object> = {
  terse: written(feedGatewayErrors, terseErrors),
  // One line per error at medium too; full holds every field read.
  medium: written(feedGatewayErrors, terseErrors),
  full: formatted(feedGatewayErrors, (errors) => ({
    success: true,
    mode: 'list',
    count: errors.length,
    errors,
  })),
  raw: rawLevel,
};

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
