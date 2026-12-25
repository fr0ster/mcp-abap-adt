/**
 * `HandlerGet`'s `background` says which reads take it. Every call of the
 * tool runs on the long path (an ABAP session of its own, in the call by
 * default, in the background with `background: true`) but a unit-test run's result (`UNIT_TEST`, `CDS_UNIT_TEST`)
 * and an activation run's parts (`isLongRead`): the sentence lists the
 * members that take it when they are few, else names the object reads, and
 * a background run mode is refused in words naming it.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { COMPACT_READ } from '../../lib/adtProjections';
import { compactGetSchemaFor } from '../../lib/compact/compactSchemas';
import { BACKGROUND_NOT_FOR_RUN_WORDS } from '../../lib/longTools';
import { jsonAt, listedJson } from '../helpers/listedJson';

/** The `background` words of HandlerGet's schema on `members`. */
function backgroundWords(
  members: readonly (typeof COMPACT_READ.onprem)[number][],
) {
  return (
    jsonAt(listedJson(compactGetSchemaFor(members)), 'background')
      .description ?? ''
  );
}

describe("HandlerGet's background names the reads that take it", () => {
  const words = backgroundWords(COMPACT_READ.onprem);

  it('names the object reads as a class where they are many, no type left out by name', () => {
    assert.ok(
      words.includes(
        'Applies to the repository reads: an object read by object_type, and the parts ',
      ),
      words,
    );
    assert.equal(words.includes('UNIT_TEST'), false, words);
    assert.equal(words.includes(' but '), false, words);
  });

  it('the refusal of a background run read names the run modes', () => {
    assert.ok(
      BACKGROUND_NOT_FOR_RUN_WORDS.includes('UNIT_TEST / CDS_UNIT_TEST'),
    );
    assert.ok(
      BACKGROUND_NOT_FOR_RUN_WORDS.includes(
        'activation_status / activation_results',
      ),
    );
  });

  it('lists the reads that take it where they are few', () => {
    const narrowed = backgroundWords(['PACKAGE', 'UNIT_TEST', 'CDS_UNIT_TEST']);
    assert.ok(
      narrowed.includes(
        'Applies to the repository reads: object_type PACKAGE, and the parts ',
      ),
      narrowed,
    );
    assert.equal(narrowed.includes('UNIT_TEST'), false, narrowed);
    const two = backgroundWords(['PACKAGE', 'CLASS']);
    assert.ok(
      two.includes(
        'Applies to the repository reads: object_type PACKAGE, CLASS, and the parts ',
      ),
      two,
    );
  });
});
