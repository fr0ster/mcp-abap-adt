/**
 * Names with blanks in the SQL reads of `read-documentation`,
 * `read-sapscript-texts` and `background-jobs`. SAP's freestyle read makes a
 * run of blanks in a quoted text one, so a name with two is never found, and
 * cuts a statement longer than 255 at a blank inside a quoted text, so it is
 * refused (both measured on premise, 2026-12-31). The scripts therefore send
 * no blank inside a quoted text, and drop what the LIKE finds besides. SAP
 * cuts at a `>` as well, so none is sent either.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { JsonObject } from '../../../script-runs/src/runner/wire';
import { answered, runOf, SETS, StepServer } from './atcFakeServer';

/** A server answering every SQL read with what `rowsOf` gives for it; the statements it was asked. */
function sqlServer(rowsOf: (sql: string) => JsonObject[]) {
  const statements: string[] = [];
  const server = new StepServer((step, args) => {
    if (step !== 'GetSqlQuery') return undefined;
    const sql = String(args.sql_query);
    statements.push(sql);
    const rows = rowsOf(sql);
    return answered({ total_rows: rows.length, rows });
  });
  return { server, statements };
}

/** No statement holds a blank or a `>` inside a quoted text; with `exact`, none is a LIKE. */
function assertNoBlankSent(
  statements: readonly string[],
  exact: boolean,
): void {
  assert.ok(statements.length > 0);
  if (exact) assert.ok(!statements.some((sql) => sql.includes(' LIKE ')));
  for (const sql of statements) {
    const texts = sql.split("'").filter((_, at) => at % 2 === 1);
    assert.deepEqual(
      texts.filter((text) => text.includes(' ') || text.includes('>')),
      [],
      sql,
    );
  }
}

/** What a LIKE with _ for each blank and `>` finds besides. */
const besides = (name: string): string =>
  name.replaceAll(' ', '_').replaceAll('>', '_');

/** Names with blanks alone, asked for as they are; and with a `>`, which only a LIKE can leave out. */
const CASES = [
  {
    what: 'blanks',
    exact: true,
    METHOD: 'ZIF_DEMO                      CHECK_IT',
    TEXT: 'ZMAT                                    000101',
    JOB: 'Z DAILY_LOAD 100',
    LOG: 'Error  :STATUS SYNC',
  },
  {
    what: 'blanks and a >',
    exact: false,
    METHOD: 'ZIF_DEMO                      CHECK_<IT>',
    TEXT: 'ZMAT <A>                                000101',
    JOB: 'Z DAILY_LOAD>100',
    LOG: 'Error  >STATUS SYNC',
  },
] as const;

for (const set of SETS) {
  for (const { what, exact, METHOD, TEXT, JOB, LOG } of CASES) {
    describe(`workaround/${set}: a name with ${what} over SQL`, () => {
      it('read-documentation finds the document, and takes no other for it', async () => {
        const row = (object: string, version: string, text: string) => ({
          ID: 'IO',
          OBJECT: object,
          LANGU: 'E',
          TYP: 'E',
          DOKVERSION: version,
          DOKSTATE: 'A',
          LINE: '1',
          DOKFORMAT: '*',
          DOKTEXT: text,
        });
        const { server, statements } = sqlServer(() => [
          row(METHOD, '0001', 'mine'),
          row(besides(METHOD), '0009', 'another'),
        ]);
        const { data } = await runOf(
          'workaround',
          'read-documentation',
          set,
          { language: 'E', documents: [{ id: 'IO', object: METHOD }] },
          server,
        );
        assert.deepEqual(data, [
          {
            id: 'IO',
            object: METHOD,
            language: 'E',
            type: 'E',
            version: 1,
            state: 'A',
            lines: ['*  mine'],
          },
        ]);
        assertNoBlankSent(statements, exact);
      });

      for (const name of [TEXT, `${TEXT.slice(0, -1)}*`]) {
        it(`read-sapscript-texts finds the text ${name}, and no other`, async () => {
          const { server, statements } = sqlServer(() =>
            [TEXT, besides(TEXT)].map((each) => ({
              TDOBJECT: 'MVKE',
              TDNAME: each,
              TDID: '0001',
              TDSPRAS: 'E',
            })),
          );
          const { summary } = await runOf(
            'workaround',
            'read-sapscript-texts',
            set,
            { texts: [{ object: 'MVKE', name, id: '0001', language: 'E' }] },
            server,
          );
          const said = JSON.stringify(summary);
          assert.ok(said.includes(TEXT), said);
          assert.ok(!said.includes('no such text'), said);
          assert.ok(!said.includes(besides(TEXT)), said);
          assertNoBlankSent(statements, exact && !name.includes('*'));
        });
      }

      for (const asked of [
        { jobs: [{ name: JOB, count: '00000001' }] },
        { name: JOB },
        { name: 'Z DAILY*' },
      ]) {
        it(`background-jobs finds the job of ${JSON.stringify(asked)}, and no other`, async () => {
          const { server, statements } = sqlServer(() =>
            [JOB, besides(JOB)].map((each) => ({
              JOBNAME: each,
              JOBCOUNT: '00000001',
              STATUS: 'F',
            })),
          );
          const { data, summary } = await runOf(
            'workaround',
            'background-jobs',
            set,
            { action: 'list', ...asked },
            server,
          );
          const jobs = Array.isArray(data) ? data : [];
          assert.equal(jobs.length, 1, JSON.stringify(data));
          assert.ok(JSON.stringify(jobs).includes(`"${JOB}"`));
          assert.ok(!JSON.stringify(summary).includes('no such job'));
          assertNoBlankSent(
            statements,
            exact && !JSON.stringify(asked).includes('*'),
          );
        });
      }

      for (const externalId of [LOG, `${LOG.slice(0, -1)}*`]) {
        it(`read-application-logs takes no other log for ${externalId}`, async () => {
          const { server, statements } = sqlServer((sql) =>
            sql.includes('FROM balhdr')
              ? [besides(LOG)].map((each) => ({
                  LOGNUMBER: '00000000000000000001',
                  OBJECT: 'ZLOG',
                  EXTNUMBER: each,
                  ALDATE: '20261231',
                  ALTIME: '101500',
                  MSG_CNT_AL: '0',
                }))
              : [],
          );
          const { data, summary } = await runOf(
            'workaround',
            'read-application-logs',
            set,
            { object: 'ZLOG', external_id: externalId },
            server,
          );
          const said = JSON.stringify({ data, summary });
          assert.deepEqual(data, [], said);
          assert.ok(!said.includes(besides(LOG)), said);
          assertNoBlankSent(
            statements.slice(0, 1),
            exact && !externalId.includes('*'),
          );
        });
      }

      it('background-jobs status sends no blank inside a text either', async () => {
        const { server, statements } = sqlServer(() => [
          { JOBNAME: JOB, JOBCOUNT: '00000001', STATUS: 'F' },
        ]);
        const { data } = await runOf(
          'workaround',
          'background-jobs',
          set,
          { action: 'status', jobs: [{ name: JOB, count: '00000001' }] },
          server,
        );
        assert.deepEqual(data, [
          { name: JOB, count: '00000001', status: 'finished' },
        ]);
        assertNoBlankSent(statements, exact);
      });
    });
  }
}
