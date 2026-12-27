/**
 * `HandlerTest` as the compact sets serve it: one tool, its two halves
 * joined — the reads of compact-readonly-entries and the unit-test run of
 * compact-modify — under `rw` and under `ro` alike (a unit-test run runs code
 * and changes no development object). The joined definition is the group's
 * contract with every action open, so its refusals hold across the halves,
 * and each action reaches its own half.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compactToolSets } from '../../../../compact/src/launcher';
import { TEST_ACTIONS } from '../../../lib/compact/test/definitions';
import type { HandlerEntry } from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { declareSystemKind } from '../../../lib/systemKind';
import { listedJson } from '../../helpers/listedJson';
import { recordingConnection } from '../../helpers/recordingConnection';

const RUN = 'FA53C505DD7B1FD1ABB8599833A05D44';

/** The `HandlerTest` entries `set` serves over stdio. */
function served(set: 'rw' | 'ro'): HandlerEntry[] {
  return compactToolSets[set]
    .groups(noConnectionContext(), 'stdio', { dataTools: false })
    .flatMap((group) => group.getHandlers())
    .filter((entry) => entry.toolDefinition.name === 'HandlerTest');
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

for (const set of ['rw', 'ro'] as const) {
  describe(`HandlerTest under ${set}`, () => {
    const entries = served(set);

    it('is one tool with every action', () => {
      assert.equal(entries.length, 1);
      for (const variant of ['onprem', 'cloud'] as const) {
        const action = listedJson(
          entries[0]?.toolDefinition.variants?.[variant].inputSchema ??
            entries[0]?.toolDefinition.inputSchema,
        ).properties?.action;
        assert.ok(typeof action === 'object');
        assert.deepStrictEqual(action.enum, [...TEST_ACTIONS]);
      }
    });

    it('is no read as a whole: neither tagged read-only nor hinted', () => {
      const definition = entries[0]?.toolDefinition;
      assert.ok(definition);
      assert.notEqual(definition.readOnlyHint, true);
      assert.ok(!definition.description.startsWith('[read-only]'));
    });

    it('unit_run reaches the modify half: the run is started and answered with its id', async () => {
      const entry = entries[0];
      assert.ok(entry);
      const { answer, urls } = await call(entry, {
        action: 'unit_run',
        target: { kind: 'object', name: 'ZCL_A', type: 'CLAS/OC' },
      });
      assert.deepStrictEqual(urls, ['/sap/bc/adt/abapunit/runs']);
      assert.ok(answer.includes(RUN), answer);
    });

    it('a read reaches the read half', async () => {
      const entry = entries[0];
      assert.ok(entry);
      const { urls } = await call(entry, {
        action: 'unit_status',
        run_id: RUN,
        with_long_polling: false,
      });
      assert.equal(urls.length, 1);
      assert.ok(urls[0]?.startsWith(`/sap/bc/adt/abapunit/runs/${RUN}`));
    });

    it("refuses one action's field on another, across the halves, nothing sent", async () => {
      const entry = entries[0];
      assert.ok(entry);
      const refused = await call(entry, {
        action: 'unit_run',
        target: { kind: 'object', name: 'ZCL_A', type: 'CLAS/OC' },
        run_id: RUN,
      });
      assert.ok(
        refused.answer.includes('run_id is not an argument of action unit_run'),
        refused.answer,
      );
      assert.deepStrictEqual(refused.urls, []);
      const syntax = await call(entry, {
        action: 'syntax',
        object_type: 'CLASS',
        object_name: 'ZCL_A',
        tests: [{ container_class: 'ZCL_A', test_class: 'LTC_A' }],
      });
      assert.ok(
        syntax.answer.includes('tests is not an argument of action syntax'),
        syntax.answer,
      );
      assert.deepStrictEqual(syntax.urls, []);
    });
  });
}
