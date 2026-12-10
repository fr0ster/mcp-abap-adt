/**
 * Files production code reads beside itself (D27, spec §2), over the
 * repository: the production program (`locationReads.ts`, the sources from
 * the source scans' shared listing) reads by its own location exactly the
 * files `tools/node-test-placed.json` places in the test build. The guard's
 * own cases, on fixture trees: `unit/runner/placedFiles.test.ts` and, those
 * that can differ by platform, `unit/platform/runner/placedFiles.test.ts`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  locationReads,
  PLACED_LIST,
  placementFindings,
  productionProgram,
  readPlaced,
} from '../unit/runner/locationReads';
import { REPO } from '../unit/sources/helpers/repoFiles';

describe('files production code reads beside itself', () => {
  it('the list places exactly the files production code reads by its location', () => {
    const { program, sources } = productionProgram(REPO);
    const reads = locationReads(REPO, program, sources);
    assert.deepEqual(reads.unstated, []);
    assert.ok(reads.targets.length > 0, 'no read found');
    assert.deepEqual(
      placementFindings(reads, readPlaced(REPO)),
      [],
      `${PLACED_LIST} disagrees with the reads`,
    );
  });
});
