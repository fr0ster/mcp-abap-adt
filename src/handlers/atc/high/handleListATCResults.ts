import { AdtRuntimeClient } from '@mcp-abap-adt/adt-clients';
import * as z from 'zod';
import { answer } from '../../../lib/answer';
import {
  longRunning,
  purpose,
  toolDescription,
} from '../../../lib/description';
import { runParts } from '../../../lib/description/runs';
import {
  about,
  type Column,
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
import { LONG_BACKGROUND_FIELD } from '../../../lib/longTools';
import { analyseException } from '../../../lib/readings';
import {
  type AtcResultEntry,
  type AtcResultListReading,
  parseAtcResultList,
} from '../../../lib/strategies/atcResults';
import {
  DETAIL_SHAPE,
  detailOf,
  levelOf,
} from '../../../lib/strategies/detail';
import { ourAtc } from '../../../lib/strategies/resultSets';

/** What a result's row is written with: what tells it apart, and its counts. */
const RESULT_COLUMNS: readonly Column<AtcResultEntry>[] = [
  {
    name: 'display_id',
    means: 'its display ID',
    cell: (result) => result.display_id,
  },
  { name: 'title', means: 'its title', cell: (result) => result.title ?? '' },
  {
    name: 'check_variant',
    means: 'its check variant',
    cell: (result) => result.check_variant ?? '',
  },
  {
    name: 'created_at',
    means: 'when it was created',
    cell: (result) => result.created_at ?? '',
  },
  // How many findings of each priority, and how many failures: which
  // result to open.
  ...(['1', '2', '3', '4'] as const).map(
    (priority): Column<AtcResultEntry> => ({
      name: `priority_${priority}`,
      means: `how many findings of priority ${priority}`,
      cell: (result) => countCell(result.by_priority?.[priority]),
    }),
  ),
  {
    name: 'failures',
    means: 'how many failures',
    cell: (result) => countCell(result.failures),
  },
];

/** A count as a cell: empty when SAP sent none. */
function countCell(count: number | undefined): string {
  return count === undefined ? '' : String(count);
}

/** The lists the result listing writes: a row per result. */
export const ATC_RESULTS_LISTS: RowSchemas<AtcResultListReading> = {
  results: about(
    'for each result',
    rows('results', { columns: RESULT_COLUMNS, header: 'always' }),
  ),
};

/** The head the result listing opens with. */
export const ATC_RESULTS_HEADS = [
  headShape('window', 'which results are listed, where no age was given'),
  headShape('count', 'how many there are'),
];

/**
 * What a list asked with neither age says first: SAP then lists today alone
 * (measured on premise, 2026-12-31: 139 results, the same as with `age_max`
 * 0, where 805 stood within a year), so a result not in it may still exist.
 * With `age_min` alone it lists every older one.
 */
const SAP_WINDOW =
  "today's results only, SAP's default; older ones: give age_max, in days";

/**
 * The ATC results the system holds, newest first as SAP sends them.
 *
 * `created_by` is required: SAP refuses a list without it (`400`, measured),
 * and `*` names every user. With no ages SAP applies a window of its own,
 * which moved between two days (measured), so a list to rely on states them.
 * SAP takes no count; the ages bound the list.
 */
/** The refusal of a day count that is not a whole number from 0 up. */
const AGE_MIN_WORDS = 'age_min is a whole number of days from 0 up.';
const AGE_MAX_WORDS = 'age_max is a whole number of days from 0 up.';

/** What the listing writes besides the reading: its heads and its lists. */
export const ATC_RESULTS_DECLARATION = {
  heads: ATC_RESULTS_HEADS,
  lists: ATC_RESULTS_LISTS,
};

export const TOOL_DEFINITION = {
  name: 'ListATCResults',
  listing: toolListing(ATC_RESULTS_DECLARATION),
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    runParts({
      tag: 'read-only',
      purpose: purpose(
        'Lists the ATC results the system holds for a user or for every user, newest first, within an age range in days.',
      ),
      notes: [longRunning],
    }),
  ),
  inputSchema: z.object({
    background: LONG_BACKGROUND_FIELD,
    created_by: requiredText(
      'created_by is required: a user name, or * for every user.',
    ).describe('Whose results: a user name, or * for every user.'),
    central_only: z
      .boolean()
      .optional()
      .describe('true lists central results only; absent lists every kind.'),
    age_min: z
      .number({ error: AGE_MIN_WORDS })
      .int({ error: AGE_MIN_WORDS })
      .min(0, { error: AGE_MIN_WORDS })
      .optional()
      .describe('Youngest age to list, in days.'),
    age_max: z
      .number({ error: AGE_MAX_WORDS })
      .int({ error: AGE_MAX_WORDS })
      .min(0, { error: AGE_MAX_WORDS })
      .optional()
      .describe(
        "Oldest age to list, in days; with neither age SAP lists today's results only.",
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

type ListATCResultsArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleListATCResults(
  context: HandlerContext,
  args: ListATCResultsArgs,
) {
  const { connection, logger } = context;
  // The schema holds the rules: created_by not blank, the ages whole days.
  const createdBy = args.created_by.trim();

  const atc = new AdtRuntimeClient(connection, logger).getAtc(ourAtc);

  return answer(
    { tool: 'ListATCResults', detail: detailOf(args) },
    () =>
      atc.listResults({
        createdBy,
        ...(args.central_only === true && { centralOnly: true }),
        ...(args.age_min !== undefined && { ageMin: args.age_min }),
        ...(args.age_max !== undefined && { ageMax: args.age_max }),
        analyse: analyseException,
      }),
    (document) =>
      listAnswerAt(
        RESULTS_ANSWERS,
        levelOf(args),
      )({
        document: String(document ?? ''),
        window:
          args.age_min === undefined && args.age_max === undefined
            ? SAP_WINDOW
            : undefined,
      }),
  );
}

/** SAP's document, and the window it chose itself; `undefined` where the call gave one. */
interface ListedResults {
  readonly document: string;
  readonly window: string | undefined;
}

/**
 * What the list answers at each `detail` (`src/lib/detail`): terse a row
 * per result, written by the listing writer; medium and full every field
 * read, as JSON; raw the document as SAP sent it.
 */
const RESULTS_ANSWERS: ListAnswerTable<ListedResults, string | object> = {
  terse: ({ document, window }) => {
    const reading = parseAtcResultList(document);
    return writeListing({
      declaration: TOOL_DEFINITION.listing[declared],
      heads: [
        ...(window === undefined
          ? []
          : [{ head: 'window' as const, value: window }]),
        { head: 'count' as const, value: String(reading.results.length) },
      ],
      reading,
    });
  },
  // The reading whole, as full gives it: complete by construction.
  medium: (listed) => writeWhole(atcResultListAnswer(listed)),
  full: atcResultListAnswer,
  raw: ({ document }) => document,
};

/** What the list answers: the window SAP chose, how many results, and each result. */
function atcResultListAnswer({ document, window }: ListedResults) {
  const { results } = parseAtcResultList(document);
  return {
    success: true,
    ...(window === undefined ? {} : { window }),
    result_count: results.length,
    results,
  };
}
