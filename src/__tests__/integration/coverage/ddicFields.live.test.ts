/**
 * The resolved field list of a table and of a structure, live, on both
 * systems, read only (GetDdicFields, compact HandlerRead part `fields`):
 *
 * - a configured table with an append structure (`ddic_fields`, case
 *   `table_with_append`: `table_name`, `expected_append`) answers its
 *   fields, one row each, the append listed as an append and its fields
 *   among the table's with the append as their include — what the DDL
 *   source of GetTable does not hold;
 * - compact HandlerRead part `fields` of that table answers what GetDdicFields
 *   answers;
 * - compact HandlerRead part `fields` of a configured structure with an
 *   include and an append (`structure_name`, `expected_include`,
 *   `expected_append`) answers both, each with its fields;
 * - a name that is no object is refused as not found.
 *
 * A name left empty in the configuration skips its case, naming the reason.
 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { getTestCase } from '../helpers/configHelpers';
import { type LiveAnswer, liveCall, liveSuite } from '../helpers/live';
import { skipRunningTest } from '../helpers/runningTest';
import { member, payloadOf, succeeded } from './ownObjects';

/** A configured name of the case, upper case; empty when not given. */
function configured(key: string): string {
  const value = member(
    getTestCase('ddic_fields', 'table_with_append')?.params,
    key,
  );
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

/** An answer's rows of `list`, each read by shape. */
function rowsOf(answer: LiveAnswer, list: 'fields' | 'includes'): unknown[] {
  const rows = member(payloadOf(answer), list);
  assert.ok(Array.isArray(rows), answer.text.slice(0, 500));
  return rows;
}

/** That `answer` lists `structure` as a `kind` and at least one field inside it. */
function assertResolved(
  answer: LiveAnswer,
  structure: string,
  kind: 'include' | 'append',
): void {
  const listed = rowsOf(answer, 'includes').find(
    (row) => member(row, 'name') === structure,
  );
  assert.equal(member(listed, 'kind'), kind, answer.text.slice(0, 2000));
  const inside = rowsOf(answer, 'fields').filter(
    (row) => member(row, 'include') === structure,
  );
  assert.ok(inside.length > 0, answer.text.slice(0, 2000));
}

liveSuite(
  ['onprem', 'cloud'],
  'The resolved field list of DDIC objects',
  () => {
    it('GetDdicFields answers a table with its append structure resolved', async () => {
      const table = configured('table_name');
      const append = configured('expected_append');
      if (table === '' || append === '') {
        skipRunningTest(
          'ddic_fields table_with_append names no table_name and expected_append',
        );
        return;
      }
      const read = await liveCall('GetDdicFields', { object_name: table });
      const answer = succeeded('GetDdicFields table', read);
      const payload = payloadOf(answer);
      assert.equal(member(payload, 'name'), table);
      assert.equal(member(payload, 'object_type'), 'TABL/DT');
      const fields = rowsOf(answer, 'fields');
      assert.equal(member(payload, 'field_count'), fields.length);
      assert.ok(
        fields.some((row) => member(row, 'key') === true),
        answer.text.slice(0, 2000),
      );
      assertResolved(answer, append, 'append');
      assert.equal(answer.text.includes('\n'), false);
    });

    it('compact HandlerRead part fields answers the same field list of the table', async () => {
      const table = configured('table_name');
      if (table === '') {
        skipRunningTest('ddic_fields table_with_append names no table_name');
        return;
      }
      const core = await liveCall('GetDdicFields', { object_name: table });
      const read = await liveCall('HandlerRead', {
        object_type: 'TABLE',
        part: 'fields',
        object_name: table,
      });
      const answer = succeeded('HandlerRead TABLE fields', read);
      assert.deepEqual(
        payloadOf(answer),
        payloadOf(succeeded('GetDdicFields table', core)),
      );
    });

    it('compact HandlerRead part fields answers a structure with its include and append', async () => {
      const structure = configured('structure_name');
      const include = configured('expected_include');
      const append = configured('expected_structure_append');
      if (structure === '' || include === '' || append === '') {
        skipRunningTest(
          'ddic_fields table_with_append names no structure_name, expected_include and expected_structure_append',
        );
        return;
      }
      const read = await liveCall('HandlerRead', {
        object_type: 'STRUCTURE',
        part: 'fields',
        object_name: structure,
      });
      const answer = succeeded('HandlerRead STRUCTURE fields', read);
      assert.equal(member(payloadOf(answer), 'object_type'), 'TABL/DS');
      assertResolved(answer, include, 'include');
      assertResolved(answer, append, 'append');
    });

    it('refuses a name that is no object as not found', async () => {
      const answer = await liveCall('GetDdicFields', {
        object_name: 'ZZ_MCP_NO_SUCH_TABLE_X',
      });
      assert.equal(answer.isError, true, answer.text);
      assert.match(answer.text, /was not found/);
    });
  },
);
