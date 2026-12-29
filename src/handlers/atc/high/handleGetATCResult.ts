import { AdtRuntimeClient } from '@mcp-abap-adt/adt-clients';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import { inEnvelopeCall } from '../../../lib/adtHeaders/scope';
import { answer } from '../../../lib/answer';
import {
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
import { analyseException } from '../../../lib/readings';
import {
  FINDINGS_LISTS,
  findingsText,
  type Parsed,
  PRIORITY_HEAD,
  parsedOrCarried,
} from '../../../lib/strategies/atcFindings';
import {
  classStructureRead,
  placeMethodLines,
} from '../../../lib/strategies/atcMethodLines';
import {
  type AtcResultReading,
  parseAtcResult,
} from '../../../lib/strategies/atcResults';
import {
  ASSEMBLED_DETAIL_SHAPE,
  detailOf,
  levelOf,
} from '../../../lib/strategies/detail';
import { ourAtc } from '../../../lib/strategies/resultSets';
import { succeeded } from '../../../lib/strategies/stepResponse';

/**
 * One ATC result by its Display ID, its findings as `GetATCFindings` reads a
 * worklist's: below `objects` the result has the worklist's shape (measured),
 * and both readings share `readAtcObjects`. The result's own `aggregates`
 * read zero while it holds findings (measured), so the counts are the
 * findings'. A class method finding's line is placed as `GetATCFindings`
 * places it (`atcMethodLines.ts`), so raw is the array of the responses.
 */
/** The heads the findings listing opens with. */
export const ATC_RESULT_HEADS = [
  headShape('result', 'the result ID'),
  headShape('title', 'its title'),
  headShape('check_variant', 'its check variant'),
  headShape('created_at', 'when it was created'),
  headShape('objects_checked', 'how many objects it covered'),
  headShape('finding_count', 'how many findings there are'),
  PRIORITY_HEAD,
] as const;

/** The findings listing: its heads and a row per finding. */
const ATC_RESULT_DECLARATION = {
  heads: ATC_RESULT_HEADS,
  lists: FINDINGS_LISTS,
};

export const TOOL_DEFINITION = {
  name: 'GetATCResult',
  listing: toolListing(ATC_RESULT_DECLARATION),
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Reads a stored ATC result by its display ID: its findings and the counts per priority.',
    ),
    notes: [longRunning],
  }),
  inputSchema: z.object({
    background: LONG_BACKGROUND_FIELD,
    display_id: requiredText(
      'display_id is required. ListATCResults answers one per result.',
    ).describe('Display ID of a stored ATC result.'),
    ...ASSEMBLED_DETAIL_SHAPE,
  }),
} as const;

type GetATCResultArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/**
 * The tool's answer; at `raw` what ADT sent — the documents the call's
 * reads answered, read with the tool at full (`wireAnswer`). A call recorded
 * in a read envelope reads the one document and nothing after it (no request
 * built from an answer is sent there): its raw is that document, as it came.
 * In batch mode the class reads follow in later envelopes, as in a direct
 * call.
 */
export async function handleGetATCResult(
  context: HandlerContext,
  args: GetATCResultArgs,
) {
  if (levelOf(args) === 'raw' && inEnvelopeCall()) {
    const { connection, logger } = context;
    const atc = new AdtRuntimeClient(connection, logger).getAtc(ourAtc);
    return answer(
      { tool: 'GetATCResult', detail: detailOf(args) },
      () =>
        atc.getResult(args.display_id.trim(), { analyse: analyseException }),
      (document) => String(document ?? ''),
    );
  }
  if (levelOf(args) === 'raw') {
    return wireAnswer(
      {
        connection: context.connection,
        tool: 'GetATCResult',
        shape: 'assembled',
      },
      () => answeredGetATCResult(context, { ...args, detail: 'full' }),
    );
  }
  return answeredGetATCResult(context, args);
}

async function answeredGetATCResult(
  context: HandlerContext,
  args: GetATCResultArgs,
) {
  const { connection, logger } = context;
  const displayId = args.display_id.trim();

  const atc = new AdtRuntimeClient(connection, logger).getAtc(ourAtc);
  const detail = detailOf(args);

  return answer(
    { tool: 'GetATCResult', detail },
    async (): Promise<IAdtResponse<Parsed<AtcResultReading>, IAdtError>> => {
      const response = await atc.getResult(displayId, {
        analyse: analyseException,
      });
      if (!response.ok) return response;
      const parsed = parsedOrCarried(() =>
        parseAtcResult(String(response.getResult().value ?? '')),
      );
      if (!('reading' in parsed)) return succeeded(parsed);
      const { reading } = parsed;
      const placed = await placeMethodLines(
        reading.findings,
        // Recorded in a read envelope, no request follows an answer; in
        // batch mode the class reads go in a later envelope.
        inEnvelopeCall() ? undefined : classStructureRead(context),
      );
      if (!placed.ok) return placed;
      return succeeded({
        reading: { ...reading, findings: placed.getResult().value },
      });
    },
    (parsed) => {
      if ('unreadable' in parsed) throw parsed.unreadable.thrown;
      return listAnswerAt(RESULT_ANSWERS, levelOf(args))(parsed.reading);
    },
  );
}

/** The result's header: what it is and what it counted. */
function resultHead(reading: AtcResultReading) {
  return {
    success: true,
    display_id: reading.display_id,
    title: reading.title,
    check_variant: reading.check_variant,
    created_at: reading.created_at,
    objects_checked: reading.objects_checked,
    finding_count: reading.findings.length,
    by_priority: reading.by_priority,
  };
}

/**
 * What the stored result answers at each `detail`, selected through a table
 * (`src/lib/detail`): terse the findings to act on (every finding, or
 * a row per finding, written by the listing writer), medium and full the whole parse. Raw is the
 * responses (`wireAnswer`).
 */
const RESULT_ANSWERS: ListAnswerTable<AtcResultReading, string | object> =
  (() => {
    const whole = (reading: AtcResultReading) => ({
      ...resultHead(reading),
      findings: reading.findings,
    });
    return {
      // A row per finding (TSV), every one, written by the listing writer.
      terse: (reading: AtcResultReading) => {
        return findingsText(
          TOOL_DEFINITION.listing[declared],
          [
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
              head: 'objects_checked' as const,
              value: String(reading.objects_checked),
            },
            {
              head: 'finding_count' as const,
              value: String(reading.findings.length),
            },
          ],
          reading.by_priority,
          reading.findings,
        );
      },
      // The reading whole, as full gives it: complete by construction.
      medium: (reading: AtcResultReading) => writeWhole(whole(reading)),
      full: whole,
      // Never reached: the handler answers raw as the responses (`wireAnswer`).
      raw: whole,
    };
  })();
