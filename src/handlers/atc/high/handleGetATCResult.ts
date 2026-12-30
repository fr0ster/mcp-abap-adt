import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import { answer } from '../../../lib/answer';
import {
  atcStoredResult,
  longRunning,
  purpose,
  toolDescription,
} from '../../../lib/description';
import {
  declared,
  headShape,
  type ListAnswerTable,
  listAnswerAt,
  toolListing,
  wireAnswer,
  writeWhole,
} from '../../../lib/detail';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { LONG_BACKGROUND_FIELD } from '../../../lib/longTools';
import {
  atcResultEntry,
  keyOf,
  type ReadBufferScope,
} from '../../../lib/sourceParts/readBuffer';
import {
  type AtcFindingFull,
  findingsText,
  type Parsed,
  PRIORITY_HEAD,
  RESULT_FINDINGS_LISTS,
} from '../../../lib/strategies/atcFindings';
import {
  classStructureRead,
  placeMethodLines,
} from '../../../lib/strategies/atcMethodLines';
import {
  type AtcResultTexts,
  ourAtcOf,
  readResultTexts,
} from '../../../lib/strategies/atcResultTexts';
import {
  ASSEMBLED_DETAIL_SHAPE,
  detailOf,
  levelOf,
} from '../../../lib/strategies/detail';
import { succeeded } from '../../../lib/strategies/stepResponse';
import { return_error } from '../../../lib/utils';

/**
 * One ATC result by its Display ID, with SAP's full message texts where the
 * worklist it is loaded into holds its findings (fr0ster/mcp-abap-adt#497,
 * `atcResultTexts.ts`): the result, a worklist without a check variant, the
 * result loaded into it, the worklist, and its object set of kind `ALL` when
 * the worklist's findings are not the result's. Below `objects` the result
 * has the worklist's shape (measured), and both readings share
 * `readAtcObjects`. The result's own `aggregates` read zero while it holds
 * findings (measured), so the counts are the findings'. A class method
 * finding's line is placed as `GetATCFindings` places it
 * (`atcMethodLines.ts`), after the matching, so raw is the array of the
 * responses.
 */
/** The heads the findings listing opens with. */
export const ATC_RESULT_HEADS = [
  headShape('note', 'why the texts, or some of them, are the short ones'),
  headShape('result', 'the result ID'),
  headShape('title', 'its title'),
  headShape('check_variant', 'its check variant'),
  headShape('created_at', 'when it was created'),
  headShape('objects_with_findings', 'how many objects have findings'),
  headShape('finding_count', 'how many findings there are'),
  headShape('from', 'the first finding answered, from 1'),
  headShape('count', 'how many findings are answered'),
  headShape('worklist', 'the worklist the result was loaded into'),
  headShape(
    'no_longer_reported',
    'an object the worklist left out: its type, name and finding count',
  ),
  PRIORITY_HEAD,
] as const;

/** The findings listing: its heads and a row per finding. */
const ATC_RESULT_DECLARATION = {
  heads: ATC_RESULT_HEADS,
  lists: RESULT_FINDINGS_LISTS,
};

export const TOOL_DEFINITION = {
  name: 'GetATCResult',
  listing: toolListing(ATC_RESULT_DECLARATION),
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      "Reads a stored ATC result by its display ID: its findings with SAP's long texts, and the counts per priority.",
    ),
    notes: [atcStoredResult, longRunning],
  }),
  inputSchema: z.object({
    background: LONG_BACKGROUND_FIELD,
    display_id: requiredText(
      'display_id is required. ListATCResults answers one per result.',
    ).describe('Display ID of a stored ATC result.'),
    from: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe(
        'First finding to answer, from 1. With from or count, only that range, the total first. Without both, every finding.',
      ),
    count: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe(
        'How many findings to answer from from. Without it, to the last.',
      ),
    ...ASSEMBLED_DETAIL_SHAPE,
  }),
} as const;

type GetATCResultArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** The findings a call asks for: from 1, and how many (all when absent). */
interface FindingRange {
  readonly from: number;
  readonly count: number | undefined;
}

/**
 * The tool's answer; at `raw` what ADT sent — the documents the call's
 * reads answered, read with the tool at full (`wireAnswer`). In batch mode
 * and in a read envelope each later step goes in a later envelope, so the
 * call answers as it does directly.
 */
export async function handleGetATCResult(
  context: HandlerContext,
  args: GetATCResultArgs,
) {
  const range: FindingRange | undefined =
    args.from === undefined && args.count === undefined
      ? undefined
      : { from: args.from ?? 1, count: args.count };
  if (levelOf(args) === 'raw') {
    if (range !== undefined) {
      return return_error(
        new Error(
          'from and count cut the findings: give them with detail terse, medium or full; raw answers every response whole.',
        ),
      );
    }
    return wireAnswer(
      {
        connection: context.connection,
        tool: 'GetATCResult',
        shape: 'assembled',
      },
      () =>
        answeredGetATCResult(context, { ...args, detail: 'full' }, undefined),
    );
  }
  return answeredGetATCResult(context, args, range);
}

/**
 * The result read: from the read buffer when a range is asked and the
 * call's scope keeps it (nothing sent), else from SAP — matched against its
 * worklist, its lines placed — and kept in the scope, when there is one.
 */
async function answeredGetATCResult(
  context: HandlerContext,
  args: GetATCResultArgs,
  range: FindingRange | undefined,
) {
  const displayId = args.display_id.trim();
  const detail = detailOf(args);
  const buffer = context.readBuffer;
  const key = keyOf('atcResult', [displayId], undefined);
  const kept = range === undefined ? undefined : buffer?.atcResult(key);

  let outside: Error | undefined;
  const answered = await answer(
    { tool: 'GetATCResult', detail },
    async (): Promise<IAdtResponse<Parsed<AtcResultTexts>, IAdtError>> =>
      kept === undefined
        ? readFromSap(context, displayId, buffer, key)
        : succeeded({ reading: kept.texts }),
    (parsed) => {
      if ('unreadable' in parsed) throw parsed.unreadable.thrown;
      const cut = cutOf(parsed.reading, range);
      if (cut instanceof Error) {
        outside = cut;
        return cut.message;
      }
      return listAnswerAt(RESULT_ANSWERS, levelOf(args))(cut);
    },
  );
  return outside === undefined ? answered : return_error(outside);
}

/** The result from SAP, its lines placed; kept under `key` in `buffer`, else its key emptied. */
async function readFromSap(
  context: HandlerContext,
  displayId: string,
  buffer: ReadBufferScope | undefined,
  key: string,
): Promise<IAdtResponse<Parsed<AtcResultTexts>, IAdtError>> {
  const read = await readResultTexts(ourAtcOf(context), displayId);
  if (!read.ok) {
    buffer?.drop(key);
    return read;
  }
  const parsed = read.getResult().value;
  if (!('reading' in parsed)) {
    buffer?.drop(key);
    return read;
  }
  const texts = parsed.reading;
  // Matched first, then placed (#496): the method and its line within it
  // were what the matching compared.
  const placed = await placeMethodLines(
    texts.reading.findings,
    classStructureRead(context),
  );
  if (!placed.ok) {
    buffer?.drop(key);
    return placed;
  }
  const whole: AtcResultTexts = {
    ...texts,
    reading: { ...texts.reading, findings: placed.getResult().value },
  };
  buffer?.keep(key, atcResultEntry(whole));
  return succeeded({ reading: whole });
}

/** What one answer holds: the read, and the range of its findings answered. */
interface ResultCut {
  readonly texts: AtcResultTexts;
  readonly findings: readonly AtcFindingFull[];
  readonly range: { readonly from: number; readonly count: number } | undefined;
}

/**
 * The findings `range` names, or the refusal when it starts past the last;
 * from 1 of a result with no finding is an empty page.
 */
function cutOf(
  texts: AtcResultTexts,
  range: FindingRange | undefined,
): ResultCut | Error {
  const all = texts.reading.findings;
  if (range === undefined) return { texts, findings: all, range: undefined };
  if (range.from > Math.max(all.length, 1)) {
    return new Error(
      `from ${range.from} lies past the findings: the result has ${all.length} finding(s).`,
    );
  }
  const findings = all.slice(
    range.from - 1,
    range.count === undefined ? undefined : range.from - 1 + range.count,
  );
  return {
    texts,
    findings,
    range: { from: range.from, count: findings.length },
  };
}

/** The result's header: why its texts are short, what it is and what it counted. */
function resultHead({ texts, range }: ResultCut) {
  const { reading } = texts;
  return {
    success: true,
    ...(texts.note === undefined ? {} : { note: texts.note }),
    display_id: reading.display_id,
    title: reading.title,
    check_variant: reading.check_variant,
    created_at: reading.created_at,
    objects_with_findings: reading.objects_with_findings,
    finding_count: reading.findings.length,
    by_priority: reading.by_priority,
    ...(range === undefined ? {} : range),
    ...(texts.worklist_id === undefined
      ? {}
      : { worklist_id: texts.worklist_id }),
    ...(texts.no_longer_reported.length === 0
      ? {}
      : { no_longer_reported: texts.no_longer_reported }),
  };
}

/**
 * What the stored result answers at each `detail`, selected through a table
 * (`src/lib/detail`): terse the findings to act on (every finding, or
 * a row per finding, written by the listing writer), medium and full the whole parse. Raw is the
 * responses (`wireAnswer`).
 */
const RESULT_ANSWERS: ListAnswerTable<ResultCut, string | object> = (() => {
  const whole = (cut: ResultCut) => ({
    ...resultHead(cut),
    findings: cut.findings,
  });
  return {
    // A row per finding (TSV), every one answered, written by the listing writer.
    terse: (cut: ResultCut) => {
      const { texts, range } = cut;
      const { reading } = texts;
      return findingsText(
        TOOL_DEFINITION.listing[declared],
        [
          ...(texts.note === undefined
            ? []
            : [{ head: 'note' as const, value: texts.note }]),
          { head: 'result' as const, value: reading.display_id },
          ...(reading.title
            ? [{ head: 'title' as const, value: reading.title }]
            : []),
          ...(reading.check_variant
            ? [
                {
                  head: 'check_variant' as const,
                  value: reading.check_variant,
                },
              ]
            : []),
          ...(reading.created_at
            ? [{ head: 'created_at' as const, value: reading.created_at }]
            : []),
          {
            head: 'objects_with_findings' as const,
            value: String(reading.objects_with_findings),
          },
          {
            head: 'finding_count' as const,
            value: String(reading.findings.length),
          },
          ...(range === undefined
            ? []
            : [
                { head: 'from' as const, value: String(range.from) },
                { head: 'count' as const, value: String(range.count) },
              ]),
          ...(texts.worklist_id === undefined
            ? []
            : [{ head: 'worklist' as const, value: texts.worklist_id }]),
          ...texts.no_longer_reported.map((object) => ({
            head: 'no_longer_reported' as const,
            value: `${object.object_type} ${object.object} ${object.finding_count}`,
          })),
        ],
        reading.by_priority,
        cut.findings,
      );
    },
    // The reading whole, as full gives it: complete by construction.
    medium: (cut: ResultCut) => writeWhole(whole(cut)),
    full: whole,
    // Never reached: the handler answers raw as the responses (`wireAnswer`).
    raw: whole,
  };
})();
