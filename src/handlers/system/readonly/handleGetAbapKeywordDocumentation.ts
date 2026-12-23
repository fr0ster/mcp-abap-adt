/**
 * `GetAbapKeywordDocumentation`: the ABAP keyword documentation of the
 * system reached (`/sap/bc/adt/docu/abap/langu`), through adt-clients'
 * `getKeywordDocumentation()`, one `GET` per call:
 *
 * - `query`: the system's page for a word or phrase — a hit list, the topic
 *   itself, or a "Not found" page, which is a success (measured on ABAP cloud
 *   and on premise, 2026-11-28);
 * - `topic`: one topic by the name a documentation link carries, with the
 *   `version` and the language that link carries (`topic_version`,
 *   `language`), sent as given, `''` included. A link is followed only by
 *   sending its `version`: the page without it differed from the pages with
 *   `5` and `X` on both kinds (measured).
 *
 * The position form (`uri=`) is offered by no schema: the one position tried
 * answered the documentation's start page (`supportReads/eligibility.ts`).
 * The read is refused `support_read_not_served`, nothing sent, where the
 * system's capability map (the discovery its logon read) says its form is
 * not served (`supportReads/served.ts`); where the map knows nothing, SAP's
 * answer decides. A long read: a first read of a page took up to about
 * 100 s on SAP's side on the cloud (measured, `sap-perf-fesrec`).
 */

import {
  AdtRuntimeClient,
  keywordDocumentationDocuments,
} from '@mcp-abap-adt/adt-clients';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import * as z from 'zod';
import { answer } from '../../../lib/answer';
import { ServerRefusal } from '../../../lib/auth/serverRefusal';
import { UNKNOWN_CAPABILITIES } from '../../../lib/capabilities/capabilityMap';
import {
  longRunning,
  purpose,
  toolDescription,
} from '../../../lib/description';
import {
  about,
  answered,
  type DetailTable,
  declared,
  headShape,
  type LevelReading,
  type RowSchemas,
  rawLevel,
  readingAt,
  rows,
  toolListing,
  whole,
  writeListing,
  written,
} from '../../../lib/detail';
import { withInCallSchema } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { LONG_BACKGROUND_FIELD } from '../../../lib/longTools';
import {
  analyseException,
  type DocuLink,
  docuPage,
  type IDocuPage,
} from '../../../lib/readings';
import {
  DETAIL_SHAPE,
  detailOf,
  levelOf,
} from '../../../lib/strategies/detail';
import { rawOf } from '../../../lib/strategies/reading';
import { docuFormServed } from '../../../lib/supportReads/served';

/** The arguments but `background`. */
const FIELDS = {
  query: z
    .string()
    .min(1)
    .optional()
    .describe(
      'A word or phrase to search the documentation for. Give query or topic, not both.',
    ),
  topic: z
    .string()
    .optional()
    .describe(
      'A topic name, as a documentation link of an earlier answer carries it (its object). Give query or topic, not both.',
    ),
  topic_version: z
    .string()
    .optional()
    .describe(
      'The version that documentation link carries, sent as given; taken only with topic.',
    ),
  language: z
    .string()
    .optional()
    .describe(
      "The documentation's language, as a link carries it or as asked; without it, the system's default answers.",
    ),
  ...DETAIL_SHAPE,
};

/** Exactly one of `query` and `topic`, by presence; `topic_version` only with `topic`. */
function oneForm(
  args: {
    query?: string | undefined;
    topic?: string | undefined;
    topic_version?: string | undefined;
  },
  ctx: z.RefinementCtx,
): void {
  const query = args.query !== undefined;
  const topic = args.topic !== undefined;
  if (query === topic) {
    ctx.addIssue({
      code: 'custom',
      message: 'give exactly one of query and topic',
      path: [query ? 'topic' : 'query'],
    });
  }
  if (args.topic_version !== undefined && !topic) {
    ctx.addIssue({
      code: 'custom',
      message: 'topic_version is taken only with topic',
      path: ['topic_version'],
    });
  }
}

type GetAbapKeywordDocumentationArgs = z.output<
  typeof TOOL_DEFINITION.inputSchema
>;

/** `null` as the listing writes an absent value. */
const shown = (value: string | null): string => value ?? '-';

/** The lists a page's listing writes: what the description states. */
export const DOCU_LISTS: RowSchemas<{ links: readonly DocuLink[] }> = {
  links: about(
    'for each link of the page, in its order',
    rows('links', {
      columns: [
        {
          name: 'kind',
          means: 'topic for a link to another topic, else other',
          cell: (link: DocuLink) => link.kind,
        },
        {
          name: 'object',
          means: 'the topic it names (- for another link)',
          cell: (link: DocuLink) => (link.kind === 'topic' ? link.object : '-'),
        },
        {
          name: 'version',
          means: 'the version it carries (- when absent)',
          cell: (link: DocuLink) =>
            link.kind === 'topic' ? shown(link.version) : '-',
        },
        {
          name: 'language',
          means: 'the language it carries (- when absent)',
          cell: (link: DocuLink) =>
            link.kind === 'topic' ? shown(link.language) : '-',
        },
        {
          name: 'label',
          means: 'its text',
          cell: (link: DocuLink) => link.label,
        },
        {
          name: 'href',
          means: 'its address as the page writes it',
          cell: (link: DocuLink) => link.href,
        },
      ],
      header: 'always',
    }),
  ),
};

/** The heads a page's listing opens with. */
export const DOCU_HEADS = [
  headShape('title', "the page's title"),
  headShape('text', "the page's text, as one line"),
  headShape('links', 'how many links it carries'),
];
/** What the listing writes besides the reading: its heads and its lists. */
export const DOCU_DECLARATION = { heads: DOCU_HEADS, lists: DOCU_LISTS };

export const TOOL_DEFINITION = {
  name: 'GetAbapKeywordDocumentation',
  listing: toolListing(DOCU_DECLARATION),
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      "Reads the ABAP keyword documentation of the system: its page for a word or phrase, or a topic a documentation link names, with the page's text and links.",
    ),
    notes: [longRunning],
  }),
  inputSchema: withInCallSchema(
    z
      .strictObject({ background: LONG_BACKGROUND_FIELD, ...FIELDS })
      .superRefine(oneForm),
    z.strictObject(FIELDS).superRefine(oneForm),
  ),
} as const;

/** The page an answer carries, or `undefined` when it is no page. */
const pageOf = (answer: IAdtWireResponse): IDocuPage | undefined =>
  docuPage(answer);

/**
 * What the read answers at each `detail`, selected before the call
 * (`src/lib/detail`): terse the title, the text and a row per link; medium
 * and full the whole page read (title, text, links, versions); raw the HTML
 * as sent. A body that is no page is answered as sent at every level.
 */
const DOCU_READINGS: DetailTable<string | IDocuPage> = (() => {
  const asRead: LevelReading<string | IDocuPage> = (answer) => {
    const page = pageOf(answer);
    const raw = rawOf(answer);
    return { value: page ?? raw, raw, status: answer.status };
  };
  const listed = written(pageOf, (page: IDocuPage | undefined) =>
    writeListing({
      declaration: TOOL_DEFINITION.listing[declared],
      heads:
        page === undefined
          ? []
          : [
              { head: 'title', value: page.title },
              { head: 'text', value: page.text },
              { head: 'links', value: String(page.links.length) },
            ],
      reading: { links: page?.links ?? [] },
    }),
  );
  return {
    // The page's listing; a body that is no page as sent.
    terse: (answer) =>
      pageOf(answer) === undefined ? rawLevel(answer) : listed(answer),
    medium: whole(asRead),
    full: asRead,
    raw: rawLevel,
  };
})();

export async function handleGetAbapKeywordDocumentation(
  context: HandlerContext,
  args: GetAbapKeywordDocumentationArgs,
) {
  const { connection, logger } = context;
  const form = args.query !== undefined ? 'query' : 'topic';
  const reading = readingAt(DOCU_READINGS, levelOf(args));
  const docu = new AdtRuntimeClient(connection, logger).getKeywordDocumentation(
    {
      ...keywordDocumentationDocuments,
      query: reading,
      topic: reading,
    },
  );
  return answer(
    { tool: 'GetAbapKeywordDocumentation', detail: detailOf(args) },
    async () => {
      if (!docuFormServed(context.capabilities ?? UNKNOWN_CAPABILITIES, form)) {
        throw new ServerRefusal('support_read_not_served');
      }
      return args.query !== undefined
        ? docu.query(
            {
              query: args.query,
              ...(args.language === undefined
                ? {}
                : { language: args.language }),
            },
            { analyse: analyseException },
          )
        : docu.topic(
            {
              object: args.topic ?? '',
              ...(args.language === undefined
                ? {}
                : { language: args.language }),
              ...(args.topic_version === undefined
                ? {}
                : { version: args.topic_version }),
            },
            { analyse: analyseException },
          );
    },
    answered,
  );
}
