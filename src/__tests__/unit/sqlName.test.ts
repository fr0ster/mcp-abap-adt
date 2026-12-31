/**
 * A name in a freestyle SQL condition (`lib/sqlName.ts`): no blank inside a
 * quoted text of it, so SAP neither condenses it nor cuts the statement there.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sqlNameCondition } from '../../lib/sqlName';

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
      assert.equal(sqlNameCondition('N', name), condition);
    });
  }
});
