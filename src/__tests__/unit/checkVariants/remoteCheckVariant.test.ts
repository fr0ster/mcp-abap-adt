/**
 * A classic variant that stands for one of a remote check system: its checks
 * are kept there, so the answer names that variant as a remote one and says
 * so, and never reads as a variant without checks.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classicVariantAnswer } from '../../../handlers/atc/high/classicVariantAnswer';

const VARIANT = { name: 'ZSTAND_IN', description: 'For the check system' };
const CHECK = { class: 'CL_CHECK_X', parameters: [] };

describe('GetCheckVariant: a classic variant of a remote check system', () => {
  for (const namesOnly of [true, false]) {
    it(`${namesOnly ? 'terse' : 'medium'}: the remote variant and what it is; no count and no list of checks it does not hold`, () => {
      const answer = classicVariantAnswer(
        { ...VARIANT, checks: [], unread: [], remoteVariant: 'ZREMOTE' },
        namesOnly,
      );
      assert.equal(answer.remote_variant, 'ZREMOTE');
      assert.ok(answer.note?.includes('are kept there'), answer.note);
      for (const absent of ['referenced_variant', 'check_count', 'checks']) {
        assert.equal(absent in answer, false, absent);
      }
    });
  }

  it('checks the variant holds itself are answered beside it', () => {
    const answer = classicVariantAnswer(
      { ...VARIANT, checks: [CHECK], unread: [], remoteVariant: 'ZREMOTE' },
      true,
    );
    assert.equal(answer.remote_variant, 'ZREMOTE');
    assert.deepEqual(answer.checks, ['CL_CHECK_X']);
    assert.ok(answer.note?.includes('those held here'), answer.note);
  });

  it('a variant of this system names no remote one, and none of its checks is said as such', () => {
    const answer = classicVariantAnswer(
      { ...VARIANT, checks: [], unread: [] },
      true,
    );
    assert.equal(answer.check_count, 0);
    assert.equal('remote_variant' in answer, false);
    assert.equal('note' in answer, false);
  });
});
