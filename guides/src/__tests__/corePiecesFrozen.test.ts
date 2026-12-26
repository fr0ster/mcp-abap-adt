/**
 * Core's profile tools do not move (compact regroup, M2): compact gets its own
 * declared profile table (`compactProfiles.ts`), and `PROFILE_PIECES.core`
 * stays byte for byte what it was before, recorded in
 * `tests/fixtures/guides/profile-pieces-core.json`.
 *
 * `WRITE_PROFILE_PIECES_CORE=1` records it; refused under CI. Runs in the
 * unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { repositoryRoot } from '../../../src/__tests__/helpers/repoRoot';
import { PROFILE_PIECES } from '../profilePieces';

const FILE = path.join(
  repositoryRoot(__dirname),
  'tests',
  'fixtures',
  'guides',
  'profile-pieces-core.json',
);

describe("core's profile pieces are frozen", () => {
  it('PROFILE_PIECES.core is byte-identical to its record', () => {
    const now = `${JSON.stringify(PROFILE_PIECES.core, undefined, 1)}\n`;
    if (process.env.WRITE_PROFILE_PIECES_CORE === '1') {
      assert.equal(process.env.CI, undefined, 'refused under CI');
      fs.writeFileSync(FILE, now);
      return;
    }
    const was = fs.readFileSync(FILE, 'utf8');
    assert.ok(was.length > 3, 'the record holds no profile');
    assert.equal(now, was, "core's profile pieces moved");
  });
});
