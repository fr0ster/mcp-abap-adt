/**
 * The tables a free SQL query reads (#443), as the table lists see them:
 * every `DatabaseTable` of the one `SELECT` / `WITH` the data preview sends
 * (FROM, joins, subqueries, CTE bodies, UNION branches), upper-cased, a CTE's
 * own name left out; anything else unreadable. Runs in the unit suite;
 * nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sqlTablesOf } from '../../../lib/access/sqlTables';

const readable = (...tables: string[]) => ({ readable: true, tables });
const UNREADABLE = { readable: false };

describe('sqlTablesOf', () => {
  const READ: ReadonlyArray<readonly [string, string, readonly string[]]> = [
    ['one table', 'SELECT * FROM mara', ['MARA']],
    [
      'a join with aliases',
      'SELECT m~matnr, t~maktx FROM mara AS m INNER JOIN makt AS t ON m~matnr = t~matnr',
      ['MARA', 'MAKT'],
    ],
    [
      'a subquery',
      'SELECT * FROM mara WHERE matnr IN ( SELECT matnr FROM marc )',
      ['MARA', 'MARC'],
    ],
    [
      'a CTE: its body, not its name',
      'WITH +x AS ( SELECT matnr FROM marc ) SELECT * FROM +x',
      ['MARC'],
    ],
    [
      'a UNION',
      'SELECT matnr FROM mara UNION SELECT matnr FROM marc',
      ['MARA', 'MARC'],
    ],
    ['mixed case', 'select * from MaRa', ['MARA']],
    [
      'a CDS view with parameters',
      "SELECT * FROM I_Country( p_x = 'A' )",
      ['I_COUNTRY'],
    ],
    ['a namespaced table', 'SELECT * FROM /abc/ztab', ['/ABC/ZTAB']],
    ['lines broken by a lone CR', 'SELECT matnr\rFROM mara', ['MARA']],
    ['lines broken by CR LF', 'SELECT matnr\r\nFROM mara', ['MARA']],
    ['a trailing comment', 'SELECT * FROM mara " comment', ['MARA']],
    [
      'a trailing comment ended by a line break',
      'SELECT * FROM mara " comment\n',
      ['MARA'],
    ],
    [
      'the obsolete CLIENT SPECIFIED',
      'SELECT * FROM mara CLIENT SPECIFIED',
      ['MARA'],
    ],
    [
      'a comment ended by a line break',
      'SELECT matnr FROM mara " material\n WHERE matnr IS NOT NULL',
      ['MARA'],
    ],
    [
      'a string holding a period',
      "SELECT * FROM mara WHERE matnr = 'A.B'",
      ['MARA'],
    ],
  ];
  for (const [what, query, tables] of READ) {
    it(`reads ${what}`, async () => {
      assert.deepEqual(await sqlTablesOf(query), readable(...tables));
    });
  }

  const REFUSED: ReadonlyArray<readonly [string, string]> = [
    ['a syntax error', 'SELEC * FROM mara'],
    ['a query ending with a period', 'SELECT * FROM mara.'],
    ['a query with its own INTO', 'SELECT * FROM mara INTO TABLE @DATA(x)'],
    ['two statements', 'SELECT * FROM mara; SELECT * FROM marc'],
    [
      'a second statement after its own INTO and period',
      'SELECT * FROM mara INTO TABLE @DATA(x). SELECT * FROM marc',
    ],
    [
      'a statement other than SELECT',
      'OPEN CURSOR @DATA(c) FOR SELECT * FROM mara',
    ],
    [
      'its own INTO and period, a comment after them',
      'SELECT matnr FROM mara INTO TABLE @DATA(x). " material',
    ],
    ['a dynamic source', 'SELECT * FROM (lv_tab)'],
    [
      'client handling through T000',
      'SELECT * FROM mara USING CLIENTS IN t000',
    ],
    ['another client', "SELECT * FROM mara USING CLIENT '001'"],
    ['an association path', 'SELECT * FROM I_Product\\_Text AS t'],
    ['no table at all', 'SELECT * FROM @itab AS i'],
    ['not SQL', 'WRITE 1'],
  ];
  for (const [what, query] of REFUSED) {
    it(`refuses ${what}`, async () => {
      assert.deepEqual(await sqlTablesOf(query), UNREADABLE);
    });
  }
});
