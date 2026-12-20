/**
 * The operator's RFC allow file: one key, `modules`, a list of exact function
 * module names; anything else stops the start in fixed words naming the
 * parameter and the entry, never the path or a parser's text.
 *
 * Runs in the unit suite; the files are written to a temporary directory.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import {
  RfcAllowFileRefusal,
  readRfcAllowFile,
  rfcAllowListOf,
} from '../../../lib/scriptRuns/rfcAllowFile';

const NAME = '--rfc-allow-file';

describe('the RFC allow file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rfc-allow-'));
  after(() => rmSync(dir, { recursive: true, force: true }));

  it('reads the exact names, once each; an empty list is allowed', () => {
    assert.deepEqual(
      rfcAllowListOf(
        'modules:\n  - RFC_READ_TEXT\n  - /ABC/Z_READ\n  - RFC_READ_TEXT\n',
        NAME,
      ),
      { modules: ['RFC_READ_TEXT', '/ABC/Z_READ'] },
    );
    assert.deepEqual(rfcAllowListOf('modules: []\n', NAME), { modules: [] });
  });

  it('refuses anything but one key modules holding a list of names, naming the entry', () => {
    const cases: Array<[string, string]> = [
      ['functions:\n  - RFC_READ_TEXT\n', 'must hold one key, modules'],
      ['modules: []\ndeny: []\n', 'must hold one key, modules'],
      ['modules: RFC_READ_TEXT\n', 'modules must be a list'],
      [
        'modules:\n  - RFC_READ_TEXT\n  - RFC_*\n',
        'modules[1] is not a function module name',
      ],
      [
        'modules:\n  - rfc_read_text\n',
        'modules[0] is not a function module name',
      ],
      ['modules:\n  - 42\n', 'modules[0] is not a function module name'],
      [
        `modules:\n  - ${'A'.repeat(31)}\n`,
        'modules[0] is not a function module name',
      ],
    ];
    for (const [text, words] of cases) {
      const read = rfcAllowListOf(text, NAME);
      assert.ok('fault' in read, text);
      assert.ok(read.fault.startsWith(`${NAME}: `), read.fault);
      assert.ok(read.fault.includes(words), `${text} → ${read.fault}`);
    }
  });

  it('reads a file; a missing or broken one throws fixed words without its path', () => {
    const good = join(dir, 'good.yaml');
    writeFileSync(good, 'modules:\n  - STFC_CONNECTION\n');
    assert.deepEqual(readRfcAllowFile(good, NAME), ['STFC_CONNECTION']);
    const missing = join(dir, 'secret-name.yaml');
    assert.throws(
      () => readRfcAllowFile(missing, NAME),
      (error: unknown) =>
        error instanceof RfcAllowFileRefusal &&
        error.message === `${NAME}: the file cannot be read` &&
        !error.message.includes('secret-name'),
    );
    const broken = join(dir, 'broken.yaml');
    writeFileSync(broken, 'modules: [unclosed\n');
    assert.throws(
      () => readRfcAllowFile(broken, NAME),
      (error: unknown) =>
        error instanceof RfcAllowFileRefusal &&
        error.message.startsWith(`${NAME}: the file `) &&
        !error.message.includes(dir),
    );
  });
});
