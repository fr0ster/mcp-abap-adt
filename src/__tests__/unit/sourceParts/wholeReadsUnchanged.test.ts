/**
 * Whole reads unchanged (spec §5.8): each of the 17 source reads that gained
 * `part: "size"`, called without `part`, answers byte for byte what it
 * answered before the change and sends the same requests, on both variants,
 * on `recordingConnection` with real adt-clients code.
 *
 * The recordings (`tests/fixtures/source-parts/whole-reads.json`) were taken
 * from the code before the size part was added: this file run with
 * `--env WRITE_WHOLE_READS=1` writes them (refused under CI), and only that.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { type PinnedRequest, recordCase } from '../../helpers/pinCases';
import { repositoryRoot } from '../../helpers/repoRoot';
import { SIZED_READS, SIZED_SOURCE, type SizedRead } from './sizedReads';

const FIXTURE = path.join(
  repositoryRoot(__dirname),
  'tests',
  'fixtures',
  'source-parts',
  'whole-reads.json',
);

interface Recorded {
  readonly isError: boolean;
  readonly text: string;
  readonly requests: readonly PinnedRequest[];
}

const VARIANTS = ['onprem', 'cloud'] as const;

/** One call recorded, as its JSON keeps it (a request with no body has none). */
async function recordOne(
  read: SizedRead,
  variant: (typeof VARIANTS)[number],
): Promise<Recorded> {
  const recorded = await recordCase({
    tool: read.tool,
    variant,
    stand: 'recording',
    args: read.args,
    answers: [...(read.before ?? []), { status: 200, data: SIZED_SOURCE }],
    expected: 'none',
  });
  if (recorded.thrown !== undefined) throw recorded.thrown;
  const answer = recorded.answer;
  if (answer === undefined) throw new Error(`${read.tool} answered nothing`);
  return JSON.parse(
    JSON.stringify({
      isError: answer.isError,
      text: answer.content.map((part) => part.text).join('\n'),
      requests: recorded.requests,
    }),
  );
}

const writing = process.env.WRITE_WHOLE_READS === '1';

describe('whole source reads: unchanged by the size part', () => {
  if (writing) {
    it('writes the recordings', async () => {
      assert.equal(process.env.CI, undefined, 'never rewritten under CI');
      const out: Record<string, Recorded> = {};
      for (const read of SIZED_READS) {
        for (const variant of VARIANTS) {
          out[`${read.tool} ${variant}`] = await recordOne(read, variant);
        }
      }
      fs.mkdirSync(path.dirname(FIXTURE), { recursive: true });
      fs.writeFileSync(FIXTURE, `${JSON.stringify(out, null, 2)}\n`);
    });
    return;
  }
  const recordings: Record<string, Recorded> = JSON.parse(
    fs.readFileSync(FIXTURE, 'utf8'),
  );
  for (const read of SIZED_READS) {
    for (const variant of VARIANTS) {
      it(`${read.tool} on ${variant}: the same answer, the same requests`, async () => {
        const now = await recordOne(read, variant);
        assert.deepStrictEqual(now, recordings[`${read.tool} ${variant}`]);
      });
    }
  }
});
