import {
  analyseException,
  type ISearchResult,
  readSearchHits,
  utilSearchHits,
} from '@mcp-abap-adt/adt-strategies';
import type { IAdtSearchObjectsParamsOf } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import type { McpResult } from '../../../lib/answer';
import { adtClientOf, type ServerAdtClient } from '../../../lib/clients';
import {
  longRunning,
  purpose,
  toolDescription,
} from '../../../lib/description';
import {
  about,
  answered,
  type Column,
  declared,
  fullLevel,
  type ListDetailTable,
  OBJECT_COUNT_HEADS,
  objectCountHeads,
  type RowSchemas,
  rawLevel,
  readingAt,
  rows,
  toolListing,
  type Written,
  whole,
  writeListing,
  written,
} from '../../../lib/detail';
import {
  onEveryVariant,
  type RuleVariant,
  requiredText,
  withInCallSchema,
} from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import type { JsonObject } from '../../../lib/json';
import { LONG_BACKGROUND_FIELD } from '../../../lib/longTools';
import {
  notASearchType,
  SEARCH_TYPE_DESCRIPTION,
  searchNameOf,
} from '../../../lib/searchTypes';
import {
  DETAIL_SHAPE,
  detailOf,
  levelOf,
} from '../../../lib/strategies/detail';
import { ourUtils } from '../../../lib/strategies/resultSets';
import {
  answerWithStructure,
  itemError,
  structureAt,
  withStructuredFailure,
} from '../../../lib/structuredAnswers';
import {
  identity,
  listingStructure,
  recordTotals,
  SearchObjectSchema,
} from '../../../lib/structuredAnswers/listings';
import { return_error } from '../../../lib/utils';
import type { XmlNode } from '../../../lib/xml/node';
import { child, listOf, entries as xmlEntries } from '../../../lib/xml/tree';

/** SearchObject's arguments but `background`. */
const FIELDS = {
  object_name: requiredText('object_name is required').describe(
    "[read-only] Object name or mask (e.g. 'MARA*')",
  ),
  object_type: z
    .string()
    .optional()
    .describe(`[read-only] ${SEARCH_TYPE_DESCRIPTION}`),
  // No bound of the server's (#391): absent, SAP's own applies — the quick
  // search answered 200 hits of 8886, and `maxResults=0` 200 as well (BTP
  // ABAP environment, 2026-11-27).
  maxResults: z
    .number()
    .optional()
    .describe(
      '[read-only] Most results to read. Absent: SAP gives at most 200.',
    ),
  ...DETAIL_SHAPE,
};

/** On a stated variant, `object_type` (when given, not empty) is a search name of its list. */
function searchTypeRule(variant: RuleVariant) {
  return (
    args: { object_type?: string | undefined },
    ctx: z.RefinementCtx,
  ): void => {
    const type = args.object_type;
    if (
      variant !== undefined &&
      type !== undefined &&
      type !== '' &&
      (variant === 'onprem'
        ? searchNameOf('onprem', type)
        : searchNameOf('cloud', type)) === undefined
    ) {
      ctx.addIssue({
        code: 'custom',
        message: notASearchType('object_type', type),
        path: ['object_type'],
      });
    }
  };
}

/** The schema on `variant`, `background` listed; its in-the-call twin beside it. */
function schemaOn(variant: RuleVariant) {
  const rule = searchTypeRule(variant);
  return withInCallSchema(
    z
      .object({ background: LONG_BACKGROUND_FIELD, ...FIELDS })
      .superRefine(rule),
    z.object(FIELDS).superRefine(rule),
  );
}

/** What each object a search found is written with: what its description states. */
export const SEARCH_HIT_COLUMNS: readonly Column<ISearchResult>[] = [
  { name: 'name', means: 'its name', cell: (h) => h.name },
  { name: 'type', means: 'its type', cell: (h) => h.type ?? h.unknownType },
  { name: 'description', means: 'its description', cell: (h) => h.description },
  { name: 'package', means: 'its package', cell: (h) => h.packageName ?? '' },
];

/** The lists a search's listing writes: what its description states. */
export const SEARCH_HITS_LISTS: RowSchemas<{
  hits: readonly ISearchResult[];
}> = {
  hits: about(
    'for each object found',
    rows('hits', { columns: [...SEARCH_HIT_COLUMNS], header: 'when-rows' }),
  ),
};

/** What the listing writes besides the reading: its heads and its lists. */
export const SEARCH_HITS_DECLARATION = {
  heads: OBJECT_COUNT_HEADS,
  lists: SEARCH_HITS_LISTS,
};

export const TOOL_DEFINITION = {
  name: 'SearchObject',
  listing: toolListing(SEARCH_HITS_DECLARATION),
  outputSchema: SearchObjectSchema,
  available_in: ['onprem', 'cloud'] as const,
  ...onEveryVariant(
    toolDescription({
      tag: 'read-only',
      purpose: purpose(
        'Finds ABAP repository objects by name or name pattern, of any type or of one: classes, programs, tables, interfaces and every other kind.',
      ),
      notes: [longRunning],
    }),
    schemaOn,
  ),
} as const;

/**
 * The hits as tab-separated lines: the object count heads (`# objects`,
 * `# unidentified`, `# by_type`, `# untyped`), then a header and one line
 * per hit, the code as SAP sent it, known or not; no hit answers the count
 * heads alone.
 */
function hitLines(hits: readonly ISearchResult[]): Written<string> {
  return writeListing({
    declaration: TOOL_DEFINITION.listing[declared],
    // The count heads from the structured totals' own value.
    heads: objectCountHeads(searchRecords(hits).totals),
    reading: { hits },
  });
}

/**
 * The hits as structured records, and their totals with the distinct
 * objects counted (identity by `uri`): what the structured answer and the
 * terse count heads both answer from.
 */
function searchRecords(hits: readonly ISearchResult[]) {
  const items = hits.map((h) => ({
    ...identity(h.type ?? h.unknownType, h.name, h.packageName),
    parent: null,
    role: 'result' as const,
    uri: h.uri,
    description: h.description,
  }));
  return { items, totals: recordTotals(items, { objects: true }) };
}

/** The utilities' result set a search is given: its `search` reading selected per level. */
type SearchResults = typeof ourUtils & {
  search: ReturnType<typeof readingAt<XmlNode | string>>;
};

/**
 * The search `served`'s variant sends for `query`: its filter the search name
 * `objectType` is or stands for on that variant (`searchNameOf`), read once
 * here; the refusal in fixed words when it names none, and nothing is sent.
 */
function searchOn(
  served: ServerAdtClient,
  query: string,
  maxResults: number | undefined,
  objectType: string | undefined,
  results: SearchResults,
) {
  if (served.variant === 'onprem') {
    const name =
      objectType === undefined ? undefined : searchNameOf('onprem', objectType);
    if (objectType !== undefined && name === undefined) {
      return notASearchType('object_type', objectType);
    }
    const params: IAdtSearchObjectsParamsOf<'onprem'> = {
      query,
      ...(maxResults === undefined ? {} : { maxResults }),
      ...(name === undefined ? {} : { objectType: name }),
    };
    const utils = served.client.getUtils(results);
    const ldb = name === 'PROG' ? searchNameOf('onprem', 'LDBA') : undefined;
    if (ldb === undefined)
      return () => utils.search(params, { analyse: analyseException });
    // A logical database's program (SAPDB<ldb>) is filed under its logical
    // database (TADIR LDBA), so SAP's PROG filter answers nothing for it,
    // while the LDBA filter answers it as PROG/P (measured on premise,
    // 2026-12-17: SAPDBSDF, package FREP). A PROG search SAP answers empty is
    // asked once more as LDBA — one more request, and only then; that answer
    // may also list a logical database itself (LDBA/L).
    return async () => {
      const typed = await utils.search(params, { analyse: analyseException });
      if (!typed.ok || !answersNothing(typed.getResult().value.raw))
        return typed;
      return utils.search(
        { ...params, objectType: ldb },
        { analyse: analyseException },
      );
    };
  }
  const name =
    objectType === undefined ? undefined : searchNameOf('cloud', objectType);
  if (objectType !== undefined && name === undefined) {
    return notASearchType('object_type', objectType);
  }
  const params: IAdtSearchObjectsParamsOf<'cloud'> = {
    query,
    ...(maxResults === undefined ? {} : { maxResults }),
    ...(name === undefined ? {} : { objectType: name }),
  };
  return () =>
    served.client
      .getUtils(results)
      .search(params, { analyse: analyseException });
}

/** Whether a search document reads as one with no hit (a document that cannot be read is answered as it is). */
function answersNothing(document: string): boolean {
  try {
    return readSearchHits(document).length === 0;
  } catch {
    return false;
  }
}

/** SearchObject's arguments, as its schema parses them. */
type SearchArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/**
 * A search's answer, and the hits its typed reading read at terse
 * (`utilSearchHits`): what a tool describing objects by their search reads,
 * never the answer's text. No hits at another level or on a failure.
 */
export interface SearchedObjects {
  readonly result: McpResult;
  readonly hits: readonly ISearchResult[];
}

/** The search of `args`, its typed hits beside its answer. */
export async function searchObjects(
  context: HandlerContext,
  args: SearchArgs,
): Promise<SearchedObjects> {
  let hits: readonly ISearchResult[] = [];
  const result = await searchWith(context, args, (value) => {
    hits = value;
  });
  return { result, hits: result.isError ? [] : hits };
}

export async function handleSearchObject(
  context: HandlerContext,
  args: SearchArgs,
): Promise<McpResult> {
  return searchWith(context, args);
}

/** The search's paired projections share the original response. */
async function searchWith(
  context: HandlerContext,
  args: SearchArgs,
  keepHits: (hits: readonly ISearchResult[]) => void = () => {},
): Promise<McpResult> {
  const { connection, logger } = context;
  // The schema holds the rules: a name, not blank; the type of the list.
  const { object_name, object_type, maxResults } = args;

  const served = adtClientOf(connection, logger);
  const detail = detailOf(args);
  // The reading the search is given, selected by the level asked for.
  const level = levelOf(args);
  let structuredContent: JsonObject | undefined;
  const query = { object_name, object_type, maxResults };
  const project = (
    hits: readonly ISearchResult[],
    document?: XmlNode | string,
    unclassified = false,
  ) => {
    const { items, totals } = searchRecords(hits);
    const root =
      document === undefined
        ? undefined
        : xmlEntries(document).find(
            ([key]) =>
              key === 'adtcore:objectReferences' || key === 'objectReferences',
          )?.[1];
    const expected = listOf(
      child(root, 'adtcore:objectReference') ?? child(root, 'objectReference'),
    ).length;
    const errors =
      document !== undefined &&
      (unclassified || root === undefined || hits.length !== expected)
        ? [
            itemError({
              code: 'search_document_unclassified',
              message:
                'The document or some entries could not be classified as search hits.',
            }),
          ]
        : [];
    return listingStructure({
      answer: {
        kind: 'answer',
        detail: level,
        data: {
          query,
          items,
          totals,
          errors,
        },
      },
    });
  };
  const wholeRead: typeof fullLevel = (wire) => {
    const read = fullLevel(wire);
    // A whole document remains a successful legacy reading even if the
    // selective strategy cannot classify it.
    let hits: ISearchResult[];
    try {
      hits = utilSearchHits(wire);
    } catch {
      structuredContent = project([], read.value, true);
      return read;
    }
    structuredContent = project(hits, read.value);
    return read;
  };
  const readings: ListDetailTable<XmlNode | string> = {
    // Its structured answer is the terse text (`structureAt`).
    terse: written((wire) => {
      const hits = utilSearchHits(wire);
      keepHits(hits);
      return hits;
    }, hitLines),
    medium: whole(wholeRead),
    full: wholeRead,
    raw: (wire) => {
      const read = rawLevel(wire);
      structuredContent = {
        answer: { kind: 'raw', detail: 'raw', data: { document: read.value } },
      };
      return read;
    },
  };
  const results: SearchResults = {
    ...ourUtils,
    search: readingAt(readings, levelOf(args)),
  };
  const search = searchOn(
    served,
    object_name,
    maxResults,
    object_type || undefined,
    results,
  );
  if (typeof search === 'string')
    return withStructuredFailure(
      return_error(search),
      identity(undefined, object_name),
    );

  logger?.info(
    `Searching objects: query=${object_name}${object_type ? ` type=${object_type}` : ''}`,
  );

  return answerWithStructure(
    { tool: 'SearchObject', detail },
    search,
    answered,
    structureAt(level, (reading, typed) => {
      if (structuredContent !== undefined) return structuredContent;
      // A supplied utility reading can already carry its wire document.
      // Always project that document rather than the formatted value.
      if (typed === 'raw')
        return {
          answer: {
            kind: 'raw',
            detail: 'raw',
            data: { document: reading.raw },
          },
        };
      let hits: ISearchResult[];
      try {
        hits = readSearchHits(reading.raw);
      } catch {
        return project([], reading.value, true);
      }
      return project(hits, reading.value);
    }),
    identity(undefined, object_name),
  );
}
