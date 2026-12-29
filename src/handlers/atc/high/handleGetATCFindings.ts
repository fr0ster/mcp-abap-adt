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
  type AtcWorklistReading,
  FINDINGS_LISTS,
  findingsText,
  type Parsed,
  PRIORITY_HEAD,
  parseAtcWorklist,
  parsedOrCarried,
} from '../../../lib/strategies/atcFindings';
import {
  classStructureRead,
  placeMethodLines,
} from '../../../lib/strategies/atcMethodLines';
import {
  ASSEMBLED_DETAIL_SHAPE,
  detailOf,
  levelOf,
} from '../../../lib/strategies/detail';
import { ourAtc } from '../../../lib/strategies/resultSets';
import { succeeded } from '../../../lib/strategies/stepResponse';

/**
 * What an ATC run found, by worklist.
 *
 * The worklist outlives the run and does not care whether it waited, so this
 * is the one call that answers findings in either mode. `getFindings()` hands
 * back the document as ADT sent it — 18 KB for one package, most of it the
 * objects checked and the column labels of a UI nobody here has — so the
 * reading is ours: see `atcFindings.ts`, written against the captured
 * document rather than an imagined one. A finding SAP placed in a class
 * method by its line within the method has its class source line placed
 * from the class's object structure, one read per class
 * (`atcMethodLines.ts`); so the tool assembles reads, and its raw is the
 * array of the responses.
 */
/** The heads the findings listing opens with. */
export const ATC_FINDINGS_HEADS = [
  headShape('worklist', 'the worklist ID'),
  headShape('objects_checked', 'how many objects the run covered'),
  headShape('finding_count', 'how many findings there are'),
  headShape(
    'note',
    'what an empty worklist means, while the run is still filling it',
  ),
  PRIORITY_HEAD,
] as const;

/** The findings listing: its heads and a row per finding. */
const ATC_FINDINGS_DECLARATION = {
  heads: ATC_FINDINGS_HEADS,
  lists: FINDINGS_LISTS,
};

export const TOOL_DEFINITION = {
  name: 'GetATCFindings',
  listing: toolListing(ATC_FINDINGS_DECLARATION),
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Reads the findings of an ATC run by its worklist, whether the run was waited for or goes on in the background.',
    ),
    notes: [longRunning],
  }),
  inputSchema: z.object({
    background: LONG_BACKGROUND_FIELD,
    worklist_id: requiredText(
      'worklist_id is required. RunATC answers one on every run.',
    ).describe('Worklist identifier an ATC run answered.'),
    ...ASSEMBLED_DETAIL_SHAPE,
  }),
} as const;

type GetATCFindingsArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/**
 * The tool's answer; at `raw` what ADT sent — the documents the call's
 * reads answered, read with the tool at full (`wireAnswer`). A call recorded
 * in a read envelope reads the one document and nothing after it (no request
 * built from an answer is sent there): its raw is that document, as it came.
 * In batch mode the class reads follow in later envelopes, as in a direct
 * call.
 */
export async function handleGetATCFindings(
  context: HandlerContext,
  args: GetATCFindingsArgs,
) {
  if (levelOf(args) === 'raw' && inEnvelopeCall()) {
    const { connection, logger } = context;
    const atc = new AdtRuntimeClient(connection, logger).getAtc(ourAtc);
    return answer(
      { tool: 'GetATCFindings', detail: detailOf(args) },
      () =>
        atc.getFindings(args.worklist_id.trim(), { analyse: analyseException }),
      (document) => String(document ?? ''),
    );
  }
  if (levelOf(args) === 'raw') {
    return wireAnswer(
      {
        connection: context.connection,
        tool: 'GetATCFindings',
        shape: 'assembled',
      },
      () => answeredGetATCFindings(context, { ...args, detail: 'full' }),
    );
  }
  return answeredGetATCFindings(context, args);
}

async function answeredGetATCFindings(
  context: HandlerContext,
  args: GetATCFindingsArgs,
) {
  const { connection, logger } = context;
  const worklistId = args.worklist_id.trim();

  const atc = new AdtRuntimeClient(connection, logger).getAtc(ourAtc);
  const detail = detailOf(args);

  return answer(
    { tool: 'GetATCFindings', detail },
    async (): Promise<IAdtResponse<Parsed<AtcWorklistReading>, IAdtError>> => {
      const response = await atc.getFindings(worklistId, {
        analyse: analyseException,
      });
      if (!response.ok) return response;
      const parsed = parsedOrCarried(() =>
        parseAtcWorklist(String(response.getResult().value ?? '')),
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
      return listAnswerAt(
        findingsAnswers(worklistId),
        levelOf(args),
      )(parsed.reading);
    },
  );
}

/**
 * What the worklist answers at each `detail`, selected through a table
 * (`src/lib/detail`): terse the findings to act on (every finding, or
 * a row per finding, written by the listing writer), medium and full the whole parse. Raw is the
 * responses (`wireAnswer`) — which is the whole point of having the level: a
 * caller needing an attribute neither reading keeps (the finding's own uri,
 * its checksum, its processor) has it there.
 */
function findingsAnswers(
  worklistId: string,
): ListAnswerTable<AtcWorklistReading, string | object> {
  const head = (reading: AtcWorklistReading) => ({
    success: true,
    worklist_id: worklistId,
    objects_checked: reading.objects_checked,
    finding_count: reading.findings.length,
    by_priority: reading.by_priority,
  });
  // **Zero objects is not zero findings.** A run writes into the worklist as
  // it goes, so reading one whose run is still going answers a worklist with
  // nothing in it — measured against trial on 2026-09-20, where a read taken
  // right after `wait: false` answered no objects at all while
  // `GetATCRunStatus` still said `running`. Left as counts alone that reads
  // exactly like a clean check, which is the one outcome the client's own
  // notes call dangerous. So when the worklist holds nothing, the answer
  // says what that means.
  const noteOf = (reading: AtcWorklistReading) =>
    reading.objects_checked === 0
      ? {
          note: 'This worklist holds no objects yet. A run fills it as it completes, so this is not a clean result — ask GetATCRunStatus whether the run has finished, then read again.',
        }
      : {};
  const whole = (reading: AtcWorklistReading) => ({
    ...head(reading),
    findings: reading.findings,
    ...noteOf(reading),
  });
  return {
    // A row per finding (TSV), every one, written by the listing writer.
    terse: (reading: AtcWorklistReading) => {
      const note = noteOf(reading).note;
      return findingsText(
        TOOL_DEFINITION.listing[declared],
        [
          { head: 'worklist' as const, value: worklistId },
          {
            head: 'objects_checked' as const,
            value: String(reading.objects_checked),
          },
          {
            head: 'finding_count' as const,
            value: String(reading.findings.length),
          },
          ...(note === undefined
            ? []
            : [{ head: 'note' as const, value: note }]),
        ],
        reading.by_priority,
        reading.findings,
      );
    },
    // The reading whole, as full gives it: complete by construction.
    medium: (reading: AtcWorklistReading) => writeWhole(whole(reading)),
    full: whole,
    // Never reached: the handler answers raw as the responses (`wireAnswer`).
    raw: whole,
  };
}
