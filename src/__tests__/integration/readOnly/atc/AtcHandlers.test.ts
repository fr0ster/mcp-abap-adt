/**
 * Integration tests for the ATC handlers: RunATC → GetATCRunStatus →
 * GetATCFindings, and the stored result of that run through ListATCResults →
 * GetATCResult.
 *
 * Runs the ABAP Test Cockpit over a shared object with the system's DEFAULT
 * check variant. ATC reads the object and changes nothing in it, so a shared
 * object is safe to check. What a variant finds is the system's, so the count
 * comes from the test case (`min_findings`); the answers are held to their
 * shape and consistency, and every finding to its fields.
 *
 * Run: npm run test:integration -- src/__tests__/integration/readOnly/atc
 */

import assert from 'node:assert/strict';
import { after, before, it } from 'node:test';
import { handleGetATCFindings } from '../../../../handlers/atc/high/handleGetATCFindings';
import { handleGetATCResult } from '../../../../handlers/atc/high/handleGetATCResult';
import { handleGetATCRunStatus } from '../../../../handlers/atc/high/handleGetATCRunStatus';
import { handleListATCResults } from '../../../../handlers/atc/high/handleListATCResults';
import { handleRunATC } from '../../../../handlers/atc/high/handleRunATC';
import { pollUntilFinished } from '../../helpers/atcRun';
import { assertEquals } from '../../helpers/liveAssert';
import { createTestLogger } from '../../helpers/loggerHelpers';
import { servedSuite } from '../../helpers/servedHere';
import { headOf, terseOf, terseText } from '../../helpers/terseAnswer';
import { LambdaTester } from '../../helpers/testers/LambdaTester';
import type { LambdaTesterContext } from '../../helpers/testers/types';
import {
  createHandlerContext,
  extractErrorMessage,
} from '../../helpers/testHelpers';

function payload(result: any): any {
  const text = result.content.find((c: any) => c.type === 'text')?.text;
  if (!text) throw new Error('No response payload found');
  return JSON.parse(text);
}

/**
 * This file's `describe`: the suite runs where the configured system serves
 * every tool it calls, and skips naming the first it does not serve.
 */
const describe = servedSuite([
  'GetATCFindings',
  'GetATCResult',
  'GetATCRunStatus',
  'ListATCResults',
  'RunATC',
]);

describe('ATC Handlers Integration', () => {
  let tester: LambdaTester;
  const logger = createTestLogger('atc-test');

  before(async () => {
    tester = new LambdaTester('run_atc', 'default_variant', 'atc-test');
    await tester.beforeAll(
      async () => {
        logger?.info('Setup complete');
      },
      async () => {
        // Read-only: ATC changes nothing in the checked object.
      },
    );
  });

  after(async () => {
    await tester.afterAll(async () => {});
  });

  /** RunATC's own arguments, from the test case. */
  function runArgs(params: any, wait: boolean) {
    return {
      objects: [
        {
          name: params.object_name as string,
          type: params.object_type as string,
        },
      ],
      check_variant: params.check_variant as string,
      max_findings: params.max_findings ?? 100,
      wait,
    };
  }

  /** GetATCFindings, and the checks every findings answer must pass. */
  async function readFindings(
    connection: any,
    worklistId: string,
    params: any,
  ) {
    // The fields read below: the JSON of detail medium, on both paths.
    const findingsArgs = { worklist_id: worklistId, detail: 'medium' };
    const result = await tester.invokeToolOrHandler(
      'GetATCFindings',
      findingsArgs,
      async () =>
        handleGetATCFindings(
          createHandlerContext({ connection, logger }),
          findingsArgs as any,
        ),
    );
    if (result.isError) {
      throw new Error(`GetATCFindings failed: ${extractErrorMessage(result)}`);
    }
    const data = payload(result);
    assert.equal(data.worklist_id, worklistId);
    assert.ok(data.objects_checked >= 1);
    assert.equal(Array.isArray(data.findings), true);
    assert.equal(data.finding_count, data.findings.length);
    assert.ok(data.finding_count >= (params.min_findings ?? 0));
    const byPriority = Object.values(data.by_priority ?? {}).reduce(
      (sum: number, n: any) => sum + Number(n),
      0,
    );
    assert.ok(byPriority <= data.finding_count);
    for (const finding of data.findings) {
      assert.equal(typeof finding.object, 'string');
      assert.ok(finding.object.length > 0);
      assert.equal(typeof finding.object_type, 'string');
      if (finding.priority !== undefined) {
        assert.ok([1, 2, 3].includes(Number(finding.priority)));
      }
      if (finding.line !== undefined) {
        assert.ok(finding.line > 0);
      }
      assert.equal(typeof finding.check, 'string');
      assert.equal(typeof finding.message, 'string');
    }
    logger?.info(
      `ATC ${params.check_variant} on ${params.object_name}: ${data.objects_checked} object(s), ${data.finding_count} finding(s) ${JSON.stringify(data.by_priority ?? {})}`,
    );
    return data;
  }

  it('runs without waiting, polls the run to its end, and reads the findings', async () => {
    await tester.run(async (context: LambdaTesterContext) => {
      const { connection, params } = context;
      const args = runArgs(params, false);

      const started = await tester.invokeToolOrHandler(
        'RunATC',
        args,
        async () =>
          handleRunATC(
            createHandlerContext({ connection, logger }),
            args as any,
          ),
      );
      if (started.isError) {
        throw new Error(`RunATC failed: ${extractErrorMessage(started)}`);
      }
      const run = payload(started);
      assert.equal(run.success, true);
      assert.equal(run.check_variant, params.check_variant);
      assert.equal(run.waited, false);
      assert.equal(typeof run.worklist_id, 'string');
      assert.equal(typeof run.run_id, 'string');

      // Polled until the run's status says finished: no pause, no limit.
      await pollUntilFinished(async () => {
        const polled = await tester.invokeToolOrHandler(
          'GetATCRunStatus',
          { run_id: run.run_id },
          async () =>
            handleGetATCRunStatus(
              createHandlerContext({ connection, logger }),
              { run_id: run.run_id } as any,
            ),
        );
        if (polled.isError) {
          throw new Error(
            `GetATCRunStatus failed: ${extractErrorMessage(polled)}`,
          );
        }
        const status = payload(polled);
        assert.equal(typeof status.is_finished, 'boolean');
        return status.is_finished;
      });

      await readFindings(connection, run.worklist_id, params);
    });
  });

  it('runs and waits, then reads the same kind of findings', async () => {
    await tester.run(async (context: LambdaTesterContext) => {
      const { connection, params } = context;
      const args = runArgs(params, true);

      const done = await tester.invokeToolOrHandler('RunATC', args, async () =>
        handleRunATC(createHandlerContext({ connection, logger }), args as any),
      );
      if (done.isError) {
        throw new Error(`RunATC failed: ${extractErrorMessage(done)}`);
      }
      const run = payload(done);
      assert.equal(run.waited, true);
      assert.equal(run.run_id, undefined);
      assert.equal(typeof run.finding_stats, 'string');

      await readFindings(connection, run.worklist_id, params);
    });
  });

  /**
   * The run's stored result, found in the list of every user's results of the
   * last day (a list to rely on states its ages: SAP's own window moved,
   * measured), holds the findings its worklist holds.
   */
  it('lists the stored result of a run and reads the findings its worklist holds', async () => {
    await tester.run(async (context: LambdaTesterContext) => {
      const { connection, params } = context;
      const args = runArgs(params, true);
      const done = await tester.invokeToolOrHandler('RunATC', args, async () =>
        handleRunATC(createHandlerContext({ connection, logger }), args as any),
      );
      if (done.isError) {
        throw new Error(`RunATC failed: ${extractErrorMessage(done)}`);
      }
      const run = payload(done);
      const fromWorklist = await readFindings(
        connection,
        run.worklist_id,
        params,
      );

      const listArgs = { created_by: '*', age_min: 0, age_max: 1 };
      const listed = await tester.invokeToolOrHandler(
        'ListATCResults',
        listArgs,
        async () =>
          handleListATCResults(
            createHandlerContext({ connection, logger }),
            listArgs,
          ),
      );
      if (listed.isError) {
        throw new Error(
          `ListATCResults failed: ${extractErrorMessage(listed)}`,
        );
      }
      // The terse list: its count, a row per result.
      const list = terseOf(terseText(listed));
      assert.equal(Number(headOf(list, 'count')), list.rows.length, list.text);
      const ours = list.rows.filter((r) => r.title === params.object_name);
      assert.ok(ours.length >= 1, list.text);
      const newest = ours.reduce((a, b) =>
        String(b.created_at) > String(a.created_at) ? b : a,
      );

      // The fields read below: the JSON of detail medium, on both paths.
      const readArgs = {
        display_id: newest.display_id ?? '',
        detail: 'medium' as const,
      };
      const read = await tester.invokeToolOrHandler(
        'GetATCResult',
        readArgs,
        async () =>
          handleGetATCResult(
            createHandlerContext({ connection, logger }),
            readArgs,
          ),
      );
      if (read.isError) {
        throw new Error(`GetATCResult failed: ${extractErrorMessage(read)}`);
      }
      const result = payload(read);
      assert.equal(result.display_id, newest.display_id);
      assert.equal(result.title, params.object_name);
      assert.equal(
        result.objects_with_findings,
        new Set(
          fromWorklist.findings.map((f: any) => `${f.object_type} ${f.object}`),
        ).size,
      );
      const checks = (findings: any[]) =>
        findings.map((f) => `${f.object}|${f.line}|${f.check}`).sort();
      assertEquals(checks(result.findings), checks(fromWorklist.findings));
      logger?.info(
        `ATC result ${newest.display_id} of ${list.rows.length} listed: ${result.finding_count} finding(s)`,
      );
    });
  });

  it('refuses a run with no objects', async () => {
    await tester.run(async (context: LambdaTesterContext) => {
      const { connection } = context;
      const result = await tester.invokeToolOrHandler(
        'RunATC',
        { objects: [] },
        async () =>
          handleRunATC(createHandlerContext({ connection, logger }), {
            objects: [],
          } as any),
      );
      assert.equal(result.isError, true);
    });
  });
});
