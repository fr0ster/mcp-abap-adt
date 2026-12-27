/**
 * `HandlerRead`'s `background` says how its reads take it. Every call of the
 * tool is a read on the long path (an ABAP session of its own, in the call by
 * default, in the background with `background: true`); the unit-test and
 * activation run reads are not HandlerRead's (T16), and a background run
 * mode is refused in words naming them.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  fullReadLeft,
  handlerReadSchemaFor,
} from '../../lib/compact/readGroup';
import { backgroundNotForRunWords } from '../../lib/longTools';
import { jsonAt, listedJson } from '../helpers/listedJson';

/** The `background` words of HandlerRead's whole schema on `variant`. */
function backgroundWords(variant: 'onprem' | 'cloud') {
  return (
    jsonAt(
      listedJson(handlerReadSchemaFor(fullReadLeft(variant, []))),
      'background',
    ).description ?? ''
  );
}

describe("HandlerRead's background names how its reads take it", () => {
  for (const variant of ['onprem', 'cloud'] as const) {
    it(`${variant}: the words name no run read`, () => {
      const words = backgroundWords(variant);
      assert.ok(words.length > 0, 'no background words');
      assert.equal(words.includes('UNIT_TEST'), false, words);
      assert.equal(words.includes('activation_'), false, words);
    });
  }

  it('the refusal of a background run read names the argument and its mode (§12.3)', () => {
    assert.equal(
      backgroundNotForRunWords('HandlerRead', { part: 'draft' }),
      'background is not an argument of part draft',
    );
    assert.equal(
      backgroundNotForRunWords('HandlerSearch', { action: 'type_info' }),
      'background is not an argument of action type_info',
    );
  });
});
