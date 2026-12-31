/**
 * A name in a freestyle SQL condition (`lib/sqlName.ts`): no run of blanks
 * inside a quoted text of it, which SAP would condense, and in a statement SAP
 * cuts (longer than 255) no blank and no `>` at all.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sqlNameCondition, sqlStatement } from '../../lib/sqlName';

describe('a name in a freestyle SQL condition', () => {
  for (const [name, condition] of [
    ['ZOK_TEST', "N = 'ZOK_TEST'"],
    ["O'NAME", "N = 'O''NAME'"],
    ['', "N = ''"],
    ['TEST 1', "N = concat_with_space( 'TEST', '1', 1 )"],
    ['A   B', "N = concat_with_space( 'A', 'B', 3 )"],
    [
      'A  B C ',
      "N = concat_with_space( concat_with_space( 'A', 'B', 2 ), 'C', 1 )",
    ],
    ['  A', "N = concat_with_space( ' ', 'A', 2 )"],
    ['A  B*', "N LIKE 'A__B%'"],
    ['ICM<>/A B', "N LIKE 'ICM<_/A_B'"],
  ] as const) {
    it(`${JSON.stringify(name)}`, () => {
      assert.equal(sqlNameCondition('N', name, 'spelled'), condition);
    });
  }

  for (const [name, condition] of [
    ['TEST 1', "N = 'TEST 1'"],
    ['ICM<>/A B', "N = 'ICM<>/A B'"],
    ['A   B', "N = concat_with_space( 'A', 'B', 3 )"],
    [' A', "N = concat_with_space( ' ', 'A', 1 )"],
    ['A B*', "N LIKE 'A_B%'"],
  ] as const) {
    it(`${JSON.stringify(name)}, in a statement SAP does not cut`, () => {
      assert.equal(sqlNameCondition('N', name, 'quoted'), condition);
    });
  }

  it('a statement of 255 characters quotes its blanks, one of 256 spells them', () => {
    const statement = (length: number) =>
      sqlStatement((blanks) =>
        `${sqlNameCondition('N', 'A B', blanks)} `.padEnd(length, 'X'),
      );
    assert.ok(statement(255).startsWith("N = 'A B' "));
    assert.ok(statement(256).startsWith('N = concat_with_space('));
  });
});
