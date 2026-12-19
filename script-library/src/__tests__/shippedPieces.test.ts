/**
 * The shipped library's finished words (`src/shippedPieces.ts`) equal what
 * the scripts' headers and the groups' use texts make (`src/makePieces.ts`),
 * one entry per shipped script in its order. They are generated
 * (`npm run pieces:generate`, run by `npm run build`) and committed, so a
 * script changed without them fails here.
 *
 * Runs in the unit suite; it reads nothing outside the package.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { makeShippedPieces } from '../makePieces';
import { shippedLibrary } from '../shippedLibrary';
import { SHIPPED_PIECES, SHIPPED_USE_PIECES } from '../shippedPieces';

const REGENERATE =
  'script-library/src/shippedPieces.ts differs from the scripts: run `npm run pieces:generate` and commit the result';

/** `value` as the generated file holds it: its JSON, read back. */
function asWritten(value: object): unknown {
  return JSON.parse(JSON.stringify(value));
}

describe('the shipped library’s generated words', () => {
  const made = makeShippedPieces();

  it('are what the headers and the use texts make', () => {
    assert.deepEqual(
      asWritten(SHIPPED_PIECES),
      asWritten(made.scripts),
      REGENERATE,
    );
    assert.deepEqual(
      asWritten(SHIPPED_USE_PIECES),
      asWritten(made.uses),
      REGENERATE,
    );
  });

  it('name each shipped script once, in the library’s order', () => {
    const named = (script: { group: string; set: string; name: string }) =>
      `${script.group}/${script.set}/${script.name}`;
    assert.deepEqual(
      SHIPPED_PIECES.map(named),
      shippedLibrary().scripts.map(named),
      REGENERATE,
    );
  });
});
