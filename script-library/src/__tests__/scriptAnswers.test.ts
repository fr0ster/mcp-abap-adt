/**
 * What the workaround scripts that answer `{ summary, data }` answer, whole,
 * core and compact: the data itself, for the run to place, and a summary
 * that says first what was not read. None of them stores a resource: that
 * is the run's (script-library/README.md, "Accepting a script", rule 3).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { JsonObject } from '../../../script-runs/src/runner/wire';
import { shippedLibrary } from '../index';
import { answered, runOf, SETS, StepServer } from './atcFakeServer';

/** A server whose SQL read answers `rows` by the table the statement names. */
function tables(rows: Readonly<Record<string, readonly JsonObject[]>>) {
  return new StepServer((step, args) => {
    if (step !== 'GetSqlQuery') return undefined;
    const words = String(args.sql_query).split(' ');
    const table = words[words.indexOf('FROM') + 1] ?? '';
    const found = rows[table] ?? [];
    return answered({ rows: [...found], total_rows: found.length });
  });
}

/** A row of the version directory: its number and the newest one's facts. */
const version = (VERSNO: string, more: JsonObject = {}): JsonObject => ({
  VERSNO,
  KORRNUM: `K9${VERSNO}`,
  AUTHOR: 'DEV',
  DATUM: '20240405',
  ZEIT: '101010',
  LOEKZ: '',
  LASTVERSNO: '00000',
  ...more,
});

const REWORKED = [
  'read-documentation',
  'read-transport-keys',
  'read-application-logs',
  'read-class-enhancement',
  'read-modifications',
  'read-version-history',
];

for (const set of SETS) {
  describe(`workaround/${set}: the answers`, () => {
    it('none of the six calls the resource store', () => {
      for (const name of REWORKED) {
        const script = shippedLibrary().scripts.find(
          (each) =>
            each.group === 'workaround' &&
            each.set === set &&
            each.name === name,
        );
        assert.ok(script !== undefined, name);
        for (const store of ['WriteResource', 'HandlerResource']) {
          assert.equal(script.code.includes(store), false, `${name}: ${store}`);
        }
      }
    });

    it('read-version-history by SQL: the stored versions as SAP numbers them, row 0 the newest; the active version is said first not to be among them', async () => {
      const answer = await runOf(
        'workaround',
        'read-version-history',
        set,
        { name: 'ZDOM_X', type: 'DOMD' },
        tables({
          vrsd: [
            version('00000', { LASTVERSNO: '00002' }),
            version('00001'),
            version('00002'),
          ],
        }),
      );
      const summary = answer.summary as JsonObject;
      assert.equal(Object.keys(summary)[0], 'unread');
      const [first] = summary.unread as JsonObject[];
      assert.ok(
        String(first?.what).startsWith('the active version (0)'),
        String(first?.what),
      );
      assert.ok(
        String(first?.how).includes(
          set === 'core' ? 'GetObjectVersions' : 'HandlerRead',
        ),
        String(first?.how),
      );
      const listed = (answer.data as JsonObject).versions as JsonObject[];
      assert.deepEqual(
        listed.map((each) => [each.version, each.request]),
        [
          [1, 'K900001'],
          [2, 'K900002'],
          [3, 'K900000'],
        ],
      );
      assert.equal(summary.versions, 3);
    });

    it('read-version-history by SQL: of an imported object the highest stored version is the active one and is left out', async () => {
      const answer = await runOf(
        'workaround',
        'read-version-history',
        set,
        { name: 'ZDOM_X', type: 'DOMD' },
        tables({
          vrsd: [
            version('00000', { LOEKZ: 'I', LASTVERSNO: '00002' }),
            version('00001'),
            version('00002'),
          ],
        }),
      );
      const listed = (answer.data as JsonObject).versions as JsonObject[];
      assert.deepEqual(
        listed.map((each) => each.version),
        [1, 3],
      );
    });

    it('read-documentation: a document SAP holds in another language alone is missing in the language asked, not unknown', async () => {
      const answer = await runOf(
        'workaround',
        'read-documentation',
        set,
        { language: 'E', documents: [{ id: 'NA', object: 'V1001' }] },
        tables({}),
      );
      assert.deepEqual(answer, {
        summary: {
          unread: [
            { what: 'NA V1001, language E', why: 'no document in language E' },
          ],
          routes: ['sql'],
          documents: 1,
        },
        data: [
          {
            id: 'NA',
            object: 'V1001',
            language: 'E',
            missing: 'no document in language E',
          },
        ],
      });
    });

    it('read-modifications: the changed objects are the data, the counts the summary', async () => {
      const answer = await runOf(
        'workaround',
        'read-modifications',
        set,
        { objects: ['ZPROG'] },
        tables({
          smodilog: [
            {
              OBJ_TYPE: 'PROG',
              OBJ_NAME: 'ZPROG',
              SUB_TYPE: 'REPS',
              SUB_NAME: 'ZPROG',
              OPERATION: 'MOD',
              MOD_USER: 'DEV',
              MOD_DATE: '20240405',
              MOD_TIME: '101010',
              TRKORR: 'K900001',
            },
          ],
        }),
      );
      assert.deepEqual(answer.summary, {
        changes: 1,
        note_corrections: 0,
        without_request: 0,
        routes: ['sql'],
        objects: 1,
      });
      assert.equal((answer.data as JsonObject[])[0]?.object, 'ZPROG');
    });
  });
}
