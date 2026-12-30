import { AdtRuntimeClient } from '@mcp-abap-adt/adt-clients';
import * as z from 'zod';
import { answer } from '../../../lib/answer';
import { purpose, toolDescription } from '../../../lib/description';
import { runParts } from '../../../lib/description/runs';
import {
  about,
  declared,
  headShape,
  type ListAnswerTable,
  listAnswerAt,
  type RowSchemas,
  rows,
  toolListing,
  writeListing,
  writeWhole,
} from '../../../lib/detail';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseException } from '../../../lib/readings';
import {
  type CheckVariantList,
  parseCheckVariantList,
} from '../../../lib/strategies/atcCheckVariantList';
import { atcConfigurationDocuments } from '../../../lib/strategies/atcConfigurationDocuments';
import {
  DETAIL_SHAPE,
  detailOf,
  levelOf,
} from '../../../lib/strategies/detail';

/** The lists the variant listing writes: a row per variant. */
const CHECK_VARIANTS_LISTS: RowSchemas<CheckVariantList> = {
  variants: about(
    'for each check variant',
    rows('variants', {
      columns: [
        { name: 'name', means: 'its name', cell: (variant) => variant.name },
        {
          name: 'description',
          means: 'its description',
          cell: (variant) => variant.description,
        },
      ],
      header: 'always',
    }),
  ),
};

/** What the listing writes besides the reading: its heads and its lists. */
const CHECK_VARIANTS_DECLARATION = {
  heads: [
    headShape('partial', 'why there may be more than the ones answered'),
    headShape('count', 'how many there are'),
  ],
  lists: CHECK_VARIANTS_LISTS,
};

/**
 * The check variants whose name matches a pattern, repository and classic
 * ones alike: SAP's list does not tell them apart (`GetCheckVariant` does).
 */
export const TOOL_DEFINITION = {
  name: 'ListCheckVariants',
  listing: toolListing(CHECK_VARIANTS_DECLARATION),
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    runParts({
      tag: 'read-only',
      purpose: purpose(
        'Lists the ATC check variants whose name matches a pattern, repository and classic (Code Inspector) ones alike.',
      ),
    }),
  ),
  inputSchema: z.object({
    name: requiredText(
      'name is required: a check variant name or a pattern with *; * alone lists every variant.',
    ).describe('Name, or a pattern with *; * alone names every variant.'),
    max_results: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe('How many variants SAP answers at most; absent: every one.'),
    ...DETAIL_SHAPE,
  }),
} as const;

type ListCheckVariantsArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** A list as answered: its document and the limit it was asked with. */
interface AnsweredList {
  readonly document: string;
  readonly limit: number | undefined;
}

/**
 * The least SAP is asked for: a limit of 1 is answered by an empty list when
 * several variants match (measured on premise, 2026-12-30), so for one
 * variant two are asked, and one is answered.
 */
const LEAST_ASKED = 2;

export async function handleListCheckVariants(
  context: HandlerContext,
  args: ListCheckVariantsArgs,
) {
  const { connection, logger } = context;
  const limit = args.max_results;
  const atc = new AdtRuntimeClient(connection, logger).getAtc(
    atcConfigurationDocuments,
  );
  return answer(
    { tool: 'ListCheckVariants', detail: detailOf(args) },
    () =>
      atc.listCheckVariants(args.name.trim(), {
        ...(limit === undefined
          ? {}
          : { maxItemCount: Math.max(limit, LEAST_ASKED) }),
        analyse: analyseException,
      }),
    (document) =>
      listAnswerAt(VARIANTS_ANSWERS, levelOf(args))({ document, limit }),
  );
}

/** Why the list may not be whole: SAP's own count is of what came back, so a list as long as the limit may have been cut. */
function partialWords(
  answered: number,
  limit: number | undefined,
): string | undefined {
  return limit !== undefined && answered >= limit
    ? `max_results ${limit} was reached: there may be more variants`
    : undefined;
}

/** The variants SAP answered, no more than were asked for. */
function listed({ document, limit }: AnsweredList): CheckVariantList {
  return { variants: parseCheckVariantList(document).variants.slice(0, limit) };
}

/** The whole reading, what may be missing said first. */
function wholeList(list: AnsweredList) {
  const { variants } = listed(list);
  const partial = partialWords(variants.length, list.limit);
  return {
    success: true,
    ...(partial === undefined ? {} : { partial }),
    count: variants.length,
    variants,
  };
}

/** What the list answers at each `detail`: terse a row per variant, medium and full the reading, raw the document. */
const VARIANTS_ANSWERS: ListAnswerTable<AnsweredList, string | object> = {
  terse: (list) => {
    const reading = listed(list);
    const partial = partialWords(reading.variants.length, list.limit);
    return writeListing({
      declaration: TOOL_DEFINITION.listing[declared],
      heads: [
        ...(partial === undefined
          ? []
          : [{ head: 'partial' as const, value: partial }]),
        { head: 'count' as const, value: String(reading.variants.length) },
      ],
      reading,
    });
  },
  medium: (list) => writeWhole(wholeList(list)),
  full: wholeList,
  raw: ({ document }) => document,
};
