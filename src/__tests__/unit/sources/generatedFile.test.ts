/**
 * A generated file that is committed (`scripts/lib/generatedFile.ts`, used
 * by `npm run pieces:generate`): written where it is not current, and under
 * CI refused by its name with nothing written.
 *
 * Runs in the unit suite: it writes into a directory of its own.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { writeGenerated } from '../../../../scripts/lib/generatedFile';

const FILE = 'pieces.ts';
let root = '';

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'generated-file-'));
  writeFileSync(path.join(root, FILE), 'old');
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

const content = () => readFileSync(path.join(root, FILE), 'utf8');

describe('a generated file', () => {
  it('is written where it is not current, outside CI', () => {
    for (const ci of [undefined, '']) {
      assert.equal(writeGenerated(root, FILE, `new ${ci}`, ci), 'written');
      assert.equal(content(), `new ${ci}`);
      assert.equal(writeGenerated(root, FILE, `new ${ci}`, ci), 'is current');
    }
  });

  it('under CI is refused by its name, and nothing is written', () => {
    const refusal = {
      message: `${FILE} differs from its sources: run \`npm run pieces:generate\` and commit the result`,
    };
    assert.throws(() => writeGenerated(root, FILE, 'new', 'true'), refusal);
    assert.equal(content(), 'old');
    assert.equal(writeGenerated(root, FILE, 'old', 'true'), 'is current');
    assert.throws(
      () => writeGenerated(root, 'absent.ts', 'new', 'true'),
      (error: unknown) =>
        error instanceof Error && error.message.startsWith('absent.ts '),
    );
  });
});
