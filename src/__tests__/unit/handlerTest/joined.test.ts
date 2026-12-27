/**
 * `HandlerTest` and `HandlerRun` as the compact sets serve them, under `rw`
 * and under `ro` alike: `HandlerTest` holds the checks and the results, every
 * action a read, and is hinted read-only; `HandlerRun` holds the runs (a
 * unit-test run runs code and changes no development object), is served by
 * `ro` too and is not hinted. Each refuses the other's actions before
 * anything is sent, and each action reaches its handler.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compactToolSets } from '../../../../compact/src/launcher';
import { RUN_ACTIONS } from '../../../lib/compact/runGroup';
import { TEST_ACTIONS } from '../../../lib/compact/test/definitions';
import type { HandlerEntry } from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { declareSystemKind } from '../../../lib/systemKind';
import { listedJson } from '../../helpers/listedJson';
import { recordingConnection } from '../../helpers/recordingConnection';

const RUN = 'FA53C505DD7B1FD1ABB8599833A05D44';

/** The `name` entries `set` serves over stdio. */
function served(set: 'rw' | 'ro', name: string): HandlerEntry[] {
  return compactToolSets[set]
    .groups(noConnectionContext(), 'stdio', { dataTools: false })
    .flatMap((group) => group.getHandlers())
    .filter((entry) => entry.toolDefinition.name === name);
}

/** What `entry` answers `args` with on premise, and what it sent. */
async function call(entry: HandlerEntry, args: Record<string, unknown>) {
  process.env.SAP_SYSTEM_TYPE = 'onprem';
  const connection = recordingConnection([
    { status: 201, headers: { location: `/sap/bc/adt/abapunit/runs/${RUN}` } },
  ]);
  declareSystemKind(connection, 'onprem');
  const answer = await entry.call({ connection, logger: undefined }, args).then(
    (result) => JSON.stringify(result),
    (error: unknown) =>
      error instanceof Error ? error.message : String(error),
  );
  return { answer, urls: connection.requests.map((r) => r.url) };
}

/** The `action` enum `entry` lists on each variant. */
function actionsOf(entry: HandlerEntry | undefined): unknown[] {
  assert.ok(entry);
  const definition = entry.toolDefinition;
  return (['onprem', 'cloud'] as const).map((variant) => {
    const action = listedJson(
      definition.variants?.[variant].inputSchema ?? definition.inputSchema,
    ).properties?.action;
    assert.ok(typeof action === 'object');
    return action.enum;
  });
}

for (const set of ['rw', 'ro'] as const) {
  describe(`HandlerTest and HandlerRun under ${set}`, () => {
    const tests = served(set, 'HandlerTest');
    const runs = served(set, 'HandlerRun');

    it('HandlerTest is one tool with every read, hinted read-only', () => {
      assert.equal(tests.length, 1);
      for (const actions of actionsOf(tests[0])) {
        assert.deepStrictEqual(actions, [...TEST_ACTIONS]);
      }
      assert.equal(tests[0]?.toolDefinition.readOnlyHint, true);
    });

    it('HandlerRun is one tool with every run, not hinted read-only', () => {
      assert.equal(runs.length, 1);
      for (const actions of actionsOf(runs[0])) {
        assert.deepStrictEqual(actions, [...RUN_ACTIONS]);
      }
      const definition = runs[0]?.toolDefinition;
      assert.ok(definition);
      assert.notEqual(definition.readOnlyHint, true);
      assert.ok(!definition.description.startsWith('[read-only]'));
    });

    it('unit_run is HandlerRun’s: the run is started and answered with its id', async () => {
      const entry = runs[0];
      assert.ok(entry);
      const { answer, urls } = await call(entry, {
        action: 'unit_run',
        target: { kind: 'object', name: 'ZCL_A', type: 'CLAS/OC' },
      });
      assert.deepStrictEqual(urls, ['/sap/bc/adt/abapunit/runs']);
      assert.ok(answer.includes(RUN), answer);
    });

    it('a read is HandlerTest’s', async () => {
      const entry = tests[0];
      assert.ok(entry);
      const { urls } = await call(entry, {
        action: 'unit_status',
        run_id: RUN,
        with_long_polling: false,
      });
      assert.equal(urls.length, 1);
      assert.ok(urls[0]?.startsWith(`/sap/bc/adt/abapunit/runs/${RUN}`));
    });

    it('HandlerTest takes no run, HandlerRun no read, nothing sent', async () => {
      const test = tests[0];
      const run = runs[0];
      assert.ok(test && run);
      const unitRun = await call(test, {
        action: 'unit_run',
        target: { kind: 'object', name: 'ZCL_A', type: 'CLAS/OC' },
      });
      assert.ok(
        unitRun.answer.includes('Input validation error'),
        unitRun.answer,
      );
      assert.deepStrictEqual(unitRun.urls, []);
      const status = await call(run, { action: 'unit_status', run_id: RUN });
      assert.ok(
        status.answer.includes('Input validation error'),
        status.answer,
      );
      assert.deepStrictEqual(status.urls, []);
    });

    it("refuses one action's field on another, nothing sent", async () => {
      const run = runs[0];
      assert.ok(run);
      const refused = await call(run, {
        action: 'unit_run',
        target: { kind: 'object', name: 'ZCL_A', type: 'CLAS/OC' },
        profiler_id: 'P',
      });
      assert.ok(
        refused.answer.includes(
          'profiler_id is not an argument of action unit_run',
        ),
        refused.answer,
      );
      assert.deepStrictEqual(refused.urls, []);
    });
  });
}
