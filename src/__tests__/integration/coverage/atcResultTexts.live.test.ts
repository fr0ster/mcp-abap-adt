/**
 * `GetATCResult` and compact `HandlerTest` `atc_result` with SAP's full
 * texts (#497), live: the newest stored result of the configured user that
 * holds findings, read whole outside and inside a read envelope (core) and
 * outside and inside batch mode (compact), the same answer each time, and
 * each from the worklist: no note, nothing taken short.
 *
 * Read-only: nothing of the repository is created or changed. Each read of a
 * result with findings creates one ATC worklist, a session entity of the
 * user that SAP removes after seven days (the owner, 2026-12-29); the four
 * reads here leave four.
 *
 * Run: MCP_TEST_CONFIG=<config> npm run test:integration -- src/__tests__/integration/coverage/atcResultTexts.live.test.ts
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compactToolSet } from '../../../../compact/src/launcher';
import { readSystemInformation } from '../../../lib/systemInformation';
import {
  liveCall,
  liveConnection,
  livePrepare,
  liveSuite,
  throughServer,
} from '../helpers/live';
import { member, succeeded } from './ownObjects';

const payloadOf = (text: string): unknown => JSON.parse(text);

let stored: Promise<string> | undefined;

/** The newest stored result of the configured user holding findings. */
function storedResult(): Promise<string> {
  stored ??= (async () => {
    // The configured user, as the system names the session's.
    const { user } = await readSystemInformation(liveConnection());
    if (user === undefined) throw new Error('the system named no user');
    const listed = succeeded(
      'ListATCResults',
      await livePrepare('ListATCResults', {
        detail: 'medium',
        created_by: user,
        // Without an age SAP listed none of the user's results (E19, 2026-12-29).
        age_min: 0,
        age_max: 30,
        background: false,
      }),
    );
    const results = member(payloadOf(listed.text), 'results');
    if (!Array.isArray(results)) throw new Error('no results list');
    const findingsOf = (result: unknown): number => {
      const counts = member(result, 'by_priority');
      return counts === undefined || counts === null
        ? 0
        : Object.values(counts as Record<string, number>).reduce(
            (sum, count) => sum + count,
            0,
          );
    };
    const newest = results
      .filter((result) => findingsOf(result) > 0)
      .reduce<unknown>(
        (found, each) =>
          found === undefined ||
          String(member(each, 'created_at')) >
            String(member(found, 'created_at'))
            ? each
            : found,
        undefined,
      );
    const id = member(newest, 'display_id');
    if (typeof id !== 'string' || id === '') {
      throw new Error(
        `${user} has no stored ATC result with findings in 30 days (${results.length} listed)`,
      );
    }
    return id;
  })();
  return stored;
}

/**
 * What a full answer says, without the worklist: each read creates its own,
 * so its id — and a note naming it — differs from read to read.
 */
function reading(text: string): unknown {
  const answer = payloadOf(text) as Record<string, unknown>;
  const worklist = answer.worklist_id;
  const note =
    typeof answer.note === 'string' && typeof worklist === 'string'
      ? answer.note.split(worklist).join('<worklist>')
      : answer.note;
  const { worklist_id: _, ...rest } = answer;
  return { ...rest, note };
}

/** A line on stderr: what the read answered, for the report. */
function report(label: string, text: string): void {
  const answer = payloadOf(text) as Record<string, unknown>;
  const findings = answer.findings as Array<Record<string, unknown>>;
  process.stderr.write(
    `atc-result-live\t${label}\tfinding_count=${String(answer.finding_count)}\tfindings=${findings.length}\tworklist=${answer.worklist_id === undefined ? 'none' : 'yes'}\tno_longer_reported=${JSON.stringify(answer.no_longer_reported ?? null)}\tshort_text=${findings.filter((f) => f.short_text === true).length}\tnote=${JSON.stringify(answer.note ?? null)}\n`,
  );
}

/**
 * Fails unless the answer came from the worklist: a worklist id, no note,
 * no finding taken short. Two fallbacks to the result's short texts are
 * equal too, so parity alone proves nothing; a worklist SAP refused fails
 * here, it is not skipped.
 */
function assertFromWorklist(label: string, text: string): void {
  const answer = payloadOf(text) as Record<string, unknown>;
  assert.equal(typeof answer.worklist_id, 'string', `${label}: ${text}`);
  assert.equal(answer.note, undefined, `${label}: ${String(answer.note)}`);
  const findings = answer.findings as Array<Record<string, unknown>>;
  assert.equal(
    findings.filter((f) => f.short_text === true).length,
    0,
    `${label}: findings taken short`,
  );
}

liveSuite(['onprem', 'cloud'], 'GetATCResult with SAP full texts', () => {
  describe('core: in and out of a read envelope', () => {
    throughServer();

    it('answers the same inside an envelope as called directly', async () => {
      const displayId = await storedResult();
      // GetATCResult has no ledger row (coverage debt): the direct read is
      // the reference, the envelope's execution the call under test.
      const outside = succeeded(
        'GetATCResult',
        await livePrepare('GetATCResult', {
          display_id: displayId,
          detail: 'full',
        }),
      );
      report('core direct', outside.text);
      assertFromWorklist('core direct', outside.text);
      const outsideAnswer = payloadOf(outside.text) as Record<string, unknown>;
      assert.equal(
        outsideAnswer.finding_count,
        (outsideAnswer.findings as unknown[]).length,
      );
      const created = succeeded(
        'CreateReadEnvelope',
        await livePrepare('CreateReadEnvelope', {}),
      );
      const handle = member(payloadOf(created.text), 'envelope_handle');
      assert.equal(typeof handle, 'string');
      await livePrepare('GetATCResult', {
        display_id: displayId,
        detail: 'full',
        envelope_handle: handle,
      });
      const execution = await liveCall('ExecuteReadEnvelope', {
        envelope_handle: handle,
      });
      const executed = succeeded('ExecuteReadEnvelope', execution);
      const answers = payloadOf(executed.text);
      assert.ok(Array.isArray(answers), executed.text);
      assert.equal(member(answers[0], 'isError'), undefined, executed.text);
      const content = member(answers[0], 'content');
      const text = Array.isArray(content) ? member(content[0], 'text') : '';
      assert.equal(typeof text, 'string');
      report('core envelope', text as string);
      assertFromWorklist('core envelope', text as string);
      assert.deepStrictEqual(reading(text as string), reading(outside.text));
    });
  });

  describe('compact: in and out of batch mode', () => {
    throughServer({ toolSets: [compactToolSet], toolSetKind: 'compact' });

    it('answers the same at the batch end as called directly', async () => {
      const displayId = await storedResult();
      const direct = await liveCall('HandlerTest', {
        action: 'atc_result',
        display_id: displayId,
        detail: 'full',
      });
      const outside = succeeded('HandlerTest atc_result', direct);
      report('compact direct', outside.text);
      assertFromWorklist('compact direct', outside.text);
      succeeded(
        'HandlerBatch begin',
        await livePrepare('HandlerBatch', { action: 'begin' }),
      );
      // HandlerBatch has no ledger row (coverage debt): its steps prepare.
      const recorded = await livePrepare('HandlerTest', {
        action: 'atc_result',
        display_id: displayId,
        detail: 'full',
      });
      const ended = await livePrepare('HandlerBatch', { action: 'end' });
      assert.notEqual(recorded.isError, true, recorded.text);
      succeeded('HandlerBatch end', ended);
      const answered = succeeded(
        'HandlerBatch answers',
        await livePrepare('HandlerBatch', { action: 'answers', numbers: [1] }),
      );
      const entries = payloadOf(answered.text);
      assert.ok(Array.isArray(entries), answered.text);
      assert.notEqual(member(entries[0], 'isError'), true, answered.text);
      const content = member(entries[0], 'content');
      const text = Array.isArray(content) ? member(content[0], 'text') : '';
      assert.equal(typeof text, 'string');
      report('compact batch', text as string);
      assertFromWorklist('compact batch', text as string);
      assert.deepStrictEqual(reading(text as string), reading(outside.text));
    });
  });
});
