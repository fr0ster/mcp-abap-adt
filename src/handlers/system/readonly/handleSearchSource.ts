import * as z from 'zod';
import type { McpResult } from '../../../lib/answer';
import { readsInFlight } from '../../../lib/connectionKind';
import {
  longRunning,
  purpose,
  searchSourceCost,
  toolDescription,
} from '../../../lib/description';
import {
  about,
  type Column,
  declared,
  headShape,
  jsonText,
  type ListAnswerTable,
  listAnswerAt,
  listingModes,
  marks,
  type RowSchemas,
  rows,
  terseListing,
  type Written,
  wireAnswer,
  writeListing,
  writeWhole,
} from '../../../lib/detail';
import { withInCallSchema } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { LONG_BACKGROUND_FIELD } from '../../../lib/longTools';
import {
  ANSWER_LEVELS,
  type AnswerLevel,
} from '../../../lib/search-source/answerLevel';
import { patternRefusal } from '../../../lib/search-source/linePattern';
import { substringLineMatch } from '../../../lib/search-source/lineScanner';
import { lineByLine } from '../../../lib/search-source/linesBeside';
import { SEARCH_SOURCE_OBJECT } from '../../../lib/search-source/objectsField';
import {
  type NotSearched,
  type OrchestratorResult,
  runSearchSourceWithContext,
} from '../../../lib/search-source/orchestrator';
import {
  type IncompleteTarget,
  type NotLoadedNode,
  SCAN_CODES,
  SCAN_MAIN_TYPES_OF_ONE,
  SCAN_OBJECT_TYPES,
} from '../../../lib/search-source/packageEnumerator';
import {
  skipSapAnswers,
  undecided,
} from '../../../lib/search-source/readFailure';
import type { SkippedSource } from '../../../lib/search-source/sourceReader';
import {
  ASSEMBLED_DETAIL_SHAPE,
  levelOf,
} from '../../../lib/strategies/detail';
import { return_error } from '../../../lib/utils';

/** A scan as its listing writes it: a line shown beside a hit is a row of its own. */
export interface ListedScan extends Omit<OrchestratorResult, 'results'> {
  results: Hit[];
}

/** One row of a scan's listing. */
type Hit = OrchestratorResult['results'][number] & { beside?: true };

const includeCell: Column<Hit> = {
  name: 'include',
  means: 'its include',
  cell: includeColumn,
};
const lineCell: Column<Hit> = {
  name: 'line',
  means:
    'its position in the source; with `-` behind it, a line shown beside a match',
  cell: (hit) =>
    'line' in hit ? `${hit.line}${hit.beside === true ? '-' : ''}` : '',
};

/** The lists of one scan, by its answer level: what its description states. */
function searchSourceLists(
  noun: string,
  columns: Column<Hit>[],
): RowSchemas<ListedScan> {
  return {
    // What was not searched is named first, before the counters: the answer
    // is not whole without it. The terse answer writes it as its first heads
    // (`# not searched`, `# not read`), so these lists are the medium one's words.
    not_searched: about(
      'each object, package or mask asked that gave no source to search is named first, with why',
      marks('not_searched', 'not searched', ({ what, why }: NotSearched) => [
        what,
        why,
      ]),
    ),
    unread: about(
      'the sources that could not be read, so were not searched, are named first, each by its object and address',
      marks('unread', 'not read', (source: SkippedSource) => [
        source.object_type,
        source.object_name,
        source.uri,
      ]),
    ),
    not_loaded: about(
      'the package parts SAP left unloaded are named, each by its package and type',
      marks('not_loaded', 'not loaded by SAP', (node: NotLoadedNode) => [
        node.package,
        node.type,
      ]),
    ),
    // A target SAP listed without a name: never scanned, named by what
    // tells it apart.
    incomplete: about(
      'the nameless objects SAP lists, left unsearched, are named by what tells them apart',
      marks('incomplete', 'incomplete', incompleteWords),
    ),
    results: about(
      noun,
      rows('results', {
        columns,
        header: 'always',
        groups: [
          {
            label: 'object',
            means:
              'the package (when packages were searched), type and name of the object its hits are in',
            of: (hit: Hit) =>
              hit.devclass === ''
                ? `${hit.object_type} ${hit.object_name}`
                : `${hit.devclass} ${hit.object_type} ${hit.object_name}`,
            mode: 'gathered',
          },
        ],
      }),
    ),
  };
}

/** Each match's object, as the group above its matches names it. */
const MATCH_NOUN =
  'for each match, under its object named by package (when packages were searched), type and name';

/**
 * The lists of a scan at each answer level: `include\tline`,
 * `include\tline\tsnippet`, or `include\thits`.
 */
export const SEARCH_SOURCE_LISTS: Readonly<
  Record<AnswerLevel, RowSchemas<ListedScan>>
> = {
  lines: searchSourceLists(MATCH_NOUN, [includeCell, lineCell]),
  snippets: searchSourceLists(MATCH_NOUN, [
    includeCell,
    lineCell,
    {
      name: 'snippet',
      means: 'the source code that matched, when snippets are asked',
      cell: (hit) => ('snippet' in hit ? hit.snippet : ''),
    },
  ]),
  objects: searchSourceLists(
    'with objects asked, for each object it matched in, named by package (when packages were searched), type and name',
    [
      includeCell,
      {
        name: 'hits',
        means: 'how many matches it has',
        cell: (hit) => ('hits' in hit ? String(hit.hits) : ''),
      },
    ],
  ),
};

/** The heads every scan's listing opens with. */
export const SEARCH_SOURCE_HEADS = [
  headShape(
    'nothing searched',
    'first, when no source was read: the empty answer does not say whether the text is there',
  ),
  headShape(
    'not searched',
    'each object, package or mask asked that gave no source to search, with why',
  ),
  headShape(
    'not read',
    "each source that could not be read, so was not searched: its object type, name and address, with SAP's words",
  ),
  headShape(
    'matches',
    'how many lines match, in how many of the sources and objects searched, and the text searched for',
  ),
  headShape(
    'truncated',
    'which limit stopped the search, when one did, or by_unread when a source could not be read',
  ),
];

/** A scan's listing at each answer level: its heads and that level's lists. */
const SEARCH_SOURCE_DECLARATIONS = {
  lines: { heads: SEARCH_SOURCE_HEADS, lists: SEARCH_SOURCE_LISTS.lines },
  snippets: { heads: SEARCH_SOURCE_HEADS, lists: SEARCH_SOURCE_LISTS.snippets },
  objects: { heads: SEARCH_SOURCE_HEADS, lists: SEARCH_SOURCE_LISTS.objects },
} as const satisfies Readonly<Record<AnswerLevel, object>>;

/** SearchSource's arguments but `background`. */
const SEARCH_SOURCE_FIELDS = {
  query: z
    .string()
    .min(1)
    .describe('Primary substring to match (case-insensitive, ABAP CS).'),
  regex: z
    .boolean()
    .optional()
    .describe(
      "Read query as a regular expression, matched within one line in either case: A|B finds either, a part of a name every name that holds it (CALL FUNCTION '[^']*A). Lookaround, back references and repeats of a group that varies are refused.",
    ),
  query2: z
    .string()
    .optional()
    .describe(
      'Optional second substring. When set, a matching line must hold query2 too.',
    ),
  exclude: z
    .array(z.string())
    .optional()
    .describe(
      'Substrings; a line containing any of them is dropped. Absent, no line is dropped.',
    ),
  packages: z
    .array(z.string().min(1))
    .min(1)
    .optional()
    .describe(
      'Packages to scan (give this or objects). Each entry is an exact package name or a mask: `*` stands for zero or more characters, `?` for one character, and a namespace prefix may lead it; `+`, `_`, `%` and `#` are characters of the name. A mask walks every package it matches, each with its subpackages unless include_subpackages is false: the more packages it matches, the longer the search runs. Every package is listed before the first source is read, so max_hits does not shorten that part: narrow a wide mask, or run the search in the background.',
    ),
  objects: z
    .array(SEARCH_SOURCE_OBJECT)
    .min(1)
    .optional()
    .describe(
      'The objects to search, when you know where the text is (give this or packages): a program or an include with every include its source names, down to the last; a function group with its function modules and includes; a class with its local includes; any other with its source. Each hit names the include or part it is in. Not with include_subpackages, object_filter or object_types, which choose among the objects of packages.',
    ),
  include_subpackages: z
    .boolean()
    .optional()
    .describe('Recurse into subpackages (default true).'),
  object_filter: z
    .string()
    .optional()
    .describe('Glob applied to object names within each package (e.g. "Z*").'),
  object_types: z
    .array(z.enum(SCAN_OBJECT_TYPES))
    .optional()
    .describe(
      'Object types to scan, by main type: PROG (programs and program includes), FUGR, CLAS, INTF, DDLS, BDEF, DDLX, SRVD. Default: all of them.',
    ),
  exclude_comments: z
    .boolean()
    .optional()
    .describe(
      "Skip col-1 '*' and full-line '\"' comment lines. Default false (comments are scanned).",
    ),
  lines_before: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      'How many source lines to show before each match (default 3). Not counted as hits.',
    ),
  lines_after: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      'How many source lines to show after each match (default 3); 0: none, the matching statement joined to its end. Not counted as hits.',
    ),
  max_hits_per_object: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      'The most hits answered per object, across its sources; absent, no limit. When an object has more, truncated.by_object_cap is true.',
    ),
  max_hits: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      'The most hits of the whole answer in scan order, after max_hits_per_object. At the limit no new targets start. With single requests, in-flight targets finish. truncated.by_max_hits marks omitted hits or unread sources. Absent, every object is read and every hit answered.',
    ),
  answer: z
    .enum(ANSWER_LEVELS)
    .optional()
    .describe(
      'What each hit is answered as: snippets (line and snippet; the default), lines (line, no snippet) or objects (one entry per object and include with its number of hits).',
    ),
  version: z
    .enum(['active', 'inactive', 'workingArea'])
    .optional()
    .describe('The version every source is read at. Default active.'),
  ...ASSEMBLED_DETAIL_SHAPE,
};

/**
 * Packages or objects, exactly one; with objects, none of the options that
 * choose among a package's objects. Lines beside a match are source text:
 * they are shown with snippets alone.
 */
function oneScope(
  args: {
    lines_before?: number | undefined;
    lines_after?: number | undefined;
    answer?: AnswerLevel | undefined;
    packages?: readonly string[] | undefined;
    objects?: readonly object[] | undefined;
    include_subpackages?: boolean | undefined;
    object_filter?: string | undefined;
    object_types?: readonly string[] | undefined;
  },
  ctx: z.RefinementCtx,
): void {
  if (args.answer === 'lines' || args.answer === 'objects') {
    for (const name of ['lines_before', 'lines_after'] as const) {
      if (args[name] !== undefined) {
        ctx.addIssue({
          code: 'custom',
          message: `${name} shows source lines: only with answer snippets, the default.`,
          path: [name],
        });
      }
    }
  }
  if ((args.packages === undefined) === (args.objects === undefined)) {
    ctx.addIssue({
      code: 'custom',
      message:
        'Give exactly one of packages and objects: packages when it is not known where the text is, objects when it is.',
      path: ['objects'],
    });
    return;
  }
  if (args.objects === undefined) return;
  for (const name of [
    'include_subpackages',
    'object_filter',
    'object_types',
  ] as const) {
    if (args[name] !== undefined) {
      ctx.addIssue({
        code: 'custom',
        message: `${name} chooses among the objects of packages: not with objects.`,
        path: [name],
      });
    }
  }
}

export const TOOL_DEFINITION = {
  name: 'SearchSource',
  listing: listingModes({
    objects: {
      when: [{ argument: 'answer', equals: 'objects', default: 'snippets' }],
      declaration: SEARCH_SOURCE_DECLARATIONS.objects,
    },
    lines: {
      when: [{ argument: 'answer', equals: 'lines', default: 'snippets' }],
      declaration: SEARCH_SOURCE_DECLARATIONS.lines,
    },
    snippets: {
      when: [{ argument: 'answer', equals: 'snippets', default: 'snippets' }],
      declaration: SEARCH_SOURCE_DECLARATIONS.snippets,
    },
  }),
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Searches ABAP source for a text: in the objects you name (a program with its includes, a function group, a class), or in packages when the object is unknown.',
    ),
    notes: [longRunning, searchSourceCost],
  }),
  inputSchema: withInCallSchema(
    z
      .object({ background: LONG_BACKGROUND_FIELD, ...SEARCH_SOURCE_FIELDS })
      .superRefine(oneScope),
    z.object(SEARCH_SOURCE_FIELDS).superRefine(oneScope),
  ),
} as const;

/** The lines shown on each side of a match where the call names no number. */
const DEFAULT_LINES_BESIDE = 3;

type SearchSourceArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

// A destination with no communication batch keeps as many fetches in flight
// as the consumer set (`--requests-in-flight`; absent, one — no number of the
// server's, #391), and one over RFC (`readsInFlight`, where the measurement is told).

/** The include column of a hit: the class include, or a module's or include's group. */
function includeColumn(hit: OrchestratorResult['results'][number]): string {
  return 'include' in hit ? hit.include : hit.function_group_name;
}

/**
 * The scan as TSV (terse): a `# matches` line — what was searched for, and how
 * much of what was searched holds it — and `# truncated` lines, a
 * `# not loaded by SAP<TAB>PACKAGE<TAB>TYPE` line per node the walk could not read,
 * then the hits under `# object PACKAGE TYPE NAME` group lines — at lines
 * `include\tline`, at snippets `include\tline\tsnippet`, at objects
 * `include\thits`, by the level the scan was asked at (`answer`) — with no
 * hit as with any. Every hit is answered.
 */
export function searchSourceRows(
  result: OrchestratorResult,
  answer: AnswerLevel,
  query: string,
): Written<string> {
  return writeListing({
    declaration: TOOL_DEFINITION.listing[declared][answer],
    heads: [
      // What makes the answer partial comes first.
      ...(result.nothing_searched === undefined
        ? []
        : [
            {
              head: 'nothing searched' as const,
              value: result.nothing_searched,
            },
          ]),
      ...(result.not_searched ?? []).map(({ what, why }) => ({
        head: 'not searched' as const,
        value: `${what}: ${why}`,
      })),
      ...(result.unread ?? []).map((source) => ({
        head: 'not read' as const,
        value: `${source.object_type} ${source.object_name} ${source.uri}${source.why === undefined ? '' : `: ${source.why}`}`,
      })),
      {
        head: 'matches',
        value: matchesWords(result, query),
      },
      ...(result.truncated.by_object_cap
        ? [{ head: 'truncated' as const, value: 'by_object_cap' }]
        : []),
      ...(result.truncated.by_max_hits === true
        ? [{ head: 'truncated' as const, value: 'by_max_hits' }]
        : []),
      ...(result.truncated.by_unread === true
        ? [{ head: 'truncated' as const, value: 'by_unread' }]
        : []),
    ],
    // What was not searched is the heads above, written once.
    reading: listedRows(result),
  });
}

/** What the scan found, and for which text: the matching lines answered, and the sources and objects that hold them. */
function matchesWords(result: OrchestratorResult, query: string): string {
  const { scanned } = result;
  const sources = new Set<string>();
  let lines = 0;
  for (const hit of result.results) {
    sources.add(`${hit.object_type} ${hit.object_name} ${includeColumn(hit)}`);
    lines += 'hits' in hit ? hit.hits : 1;
  }
  return `${lines} lines in ${sources.size} of ${scanned.sources} sources, ${scanned.objects_with_hits} of ${scanned.objects} objects, for ${query}`;
}

/** `result` as rows, without what was not searched: the terse answer names it in its heads. */
function listedRows(result: OrchestratorResult): ListedScan {
  const {
    nothing_searched: _nothing,
    not_searched: _notSearched,
    unread: _unread,
    results,
    ...rest
  } = result;
  return {
    ...rest,
    results: results.flatMap((hit): Hit[] =>
      'snippet' in hit ? lineByLine(hit) : [hit],
    ),
  };
}

/** A target SAP listed without a name: the words of its line. */
function incompleteWords(target: IncompleteTarget): string[] {
  return [
    target.package,
    target.type,
    ...(target.tech_name !== undefined
      ? [`tech_name=${target.tech_name}`]
      : []),
    ...(target.uri !== undefined ? [`uri=${target.uri}`] : []),
  ];
}

/**
 * What SearchSource answers at each `detail`, selected before the scan
 * (`src/lib/detail`): terse {@link searchSourceRows}; medium and full the
 * answer before `detail`. A scan reads many documents, so
 * raw never reaches this table: the handler answers it as the wire documents (`wireAnswer`).
 */
const searchSourceAnswers = (
  answer: AnswerLevel,
  query: string,
): ListAnswerTable<OrchestratorResult, string> => ({
  terse: (result) => searchSourceRows(result, answer, query),
  // The scan whole, as it is — typed as the reading itself, so no
  // projection of it passes for it.
  medium: (result) => jsonText(writeWhole<OrchestratorResult>(result)),
  full: (result) => JSON.stringify(result),
  raw: (result) => JSON.stringify(result),
});

/**
 * The tool's answer; at `raw` what ADT sent — the documents the call's
 * reads answered, read with the tool at full (`wireAnswer`).
 */
export async function handleSearchSource(
  context: HandlerContext,
  args: SearchSourceArgs,
) {
  if (levelOf(args) === 'raw') {
    return wireAnswer(
      {
        connection: context.connection,
        tool: 'SearchSource',
        shape: 'assembled',
      },
      () => answeredSearchSource(context, { ...args, detail: 'full' }),
    );
  }
  return answeredSearchSource(context, args);
}

async function answeredSearchSource(
  context: HandlerContext,
  args: SearchSourceArgs,
): Promise<McpResult> {
  const { logger } = context;
  if (args.regex === true) {
    const refused = patternRefusal(args.query);
    if (refused !== undefined) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: `${args.query} is not searched as a regular expression: ${refused}.`,
          },
        ],
      };
    }
  }
  // The matched line's text comes by default, at every level: a bare line
  // number is asked for (`answer: lines`).
  const answer = args.answer ?? 'snippets';
  const asked = {
    ...args,
    answer,
    // Lines beside a match are source text: shown where the match's is.
    ...(answer === 'snippets'
      ? {
          lines_before: args.lines_before ?? DEFAULT_LINES_BESIDE,
          lines_after: args.lines_after ?? DEFAULT_LINES_BESIDE,
        }
      : {}),
  };
  const shown = listAnswerAt(
    searchSourceAnswers(asked.answer, args.query),
    levelOf(args),
  );
  try {
    const result = await runSearchSourceWithContext(
      context,
      {
        ...asked,
        concurrency: readsInFlight(
          context.connection,
          context.requestsInFlight ?? 1,
        ),
      },
      // The server's strategies, set from its options; absent, the shipped
      // ones — the one place their default lives (DO24).
      {
        lineMatch: context.lineMatchStrategy ?? substringLineMatch,
        sapAnswers: context.sapAnswerStrategy ?? skipSapAnswers,
      },
    );
    return {
      isError: false,
      content: [
        {
          type: 'text',
          text: shown(result),
        },
      ],
    };
  } catch (thrown) {
    // A decided primitive comes out of its carrier as it was thrown.
    const error = undecided(thrown);
    logger?.error(
      `SearchSource failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    // The value as it was thrown: `return_error` reads any value.
    return return_error(error);
  }
}
