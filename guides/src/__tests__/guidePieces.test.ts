/**
 * The guides' finished words (`src/guidePieces.ts`) equal what their sources
 * make (`src/makePieces.ts`: the pages, hints, advice, examples and prompt
 * rows), for the core names and for the compact ones. They are generated
 * (`npm run pieces:generate`, run by `npm run build`) and committed, so a
 * source changed without them fails here.
 *
 * Runs in the unit suite; it reads nothing outside the package.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toolFamily } from '../../../scripts/lib/toolFamilies';
import { CLIENT_PIECES, GUIDE_PIECES } from '../guidePieces';
import { makeClientPieces, makeGuidePieces } from '../makePieces';

const REGENERATE =
  'guides/src/guidePieces.ts differs from its sources: run `npm run pieces:generate` and commit the result';

/** `value` as the generated file holds it: its JSON, read back. */
function asWritten(value: object): unknown {
  return JSON.parse(JSON.stringify(value));
}

describe('the guides’ generated pieces', () => {
  for (const set of ['core', 'compact'] as const) {
    it(`are what the sources make with the ${set} names`, () => {
      assert.deepEqual(
        asWritten(GUIDE_PIECES[set]),
        asWritten(makeGuidePieces(toolFamily(set))),
        REGENERATE,
      );
    });
  }

  it('hold every client’s lines', () => {
    assert.deepEqual(
      asWritten(CLIENT_PIECES),
      asWritten(makeClientPieces()),
      REGENERATE,
    );
  });
});
