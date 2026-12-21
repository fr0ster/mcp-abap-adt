/**
 * The operator's RFC allow list in the config file (`rfc.allow`, owner
 * 2026-12-22): exact function module names, each once; not given or with
 * nothing under it, no module is called; anything else stops the start,
 * every fault named by its key and index, never by a value.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ParameterRefusal } from '../../../lib/config/authParameters';
import { readRfcAllow, readRfcAllowList } from '../../../lib/config/rfcAllow';
import type { YamlConfig } from '../../../lib/config/yamlConfig';
import { readYamlMapping } from '../../../lib/yamlText';

/** The config file of `text`, parsed as the server parses one. */
function config(text: string): YamlConfig {
  const read = readYamlMapping(text);
  assert.ok('mapping' in read, text);
  return read.mapping;
}

describe('rfc.allow', () => {
  it('reads the exact names, once each, in order', () => {
    assert.deepEqual(
      readRfcAllow(
        config(
          'rfc:\n  allow:\n    - RFC_READ_TEXT\n    - /ABC/Z_READ\n    - RFC_READ_TEXT\n',
        ),
      ),
      ['RFC_READ_TEXT', '/ABC/Z_READ'],
    );
    assert.deepEqual(readRfcAllow(config('rfc:\n  allow: []\n')), []);
  });

  it('is not given without rfc, with rfc empty, or with allow empty: no module is called', () => {
    for (const text of ['set: ro\n', 'rfc:\n', 'rfc:\n  allow:\n', '']) {
      assert.equal(readRfcAllow(config(text)), undefined, text);
    }
    assert.equal(readRfcAllow(null), undefined);
  });

  it('refuses every fault, each named by its key and index, no value quoted', () => {
    const cases: ReadonlyArray<readonly [string, readonly string[]]> = [
      [
        'rfc: RFC_READ_TEXT\n',
        [
          'Invalid rfc (config file): a mapping that holds allow, a list of function module names',
        ],
      ],
      [
        'rfc:\n  allow: RFC_READ_TEXT\n',
        ['Invalid rfc.allow (config file): a list of function module names'],
      ],
      [
        'rfc:\n  allow:\n    - RFC_READ_TEXT\n  deny:\n    - X\n',
        [
          'Invalid rfc (config file): "deny" is no key of it, which holds allow',
        ],
      ],
      [
        'rfc:\n  allow:\n    - rfc_read_text\n    - RFC_*\n    - 42\n    - RFC_READ_TEXT\n',
        [0, 1, 2].map(
          (index) =>
            `Invalid rfc.allow[${index}] (config file): a function module name is 1 to 30 characters of A-Z, 0-9, _ and /, no pattern`,
        ),
      ],
    ];
    for (const [text, faults] of cases) {
      assert.deepEqual(readRfcAllowList(config(text)).faults, faults, text);
      assert.throws(
        () => readRfcAllow(config(text)),
        (error: unknown) =>
          error instanceof ParameterRefusal &&
          error.words === faults.join('; '),
        text,
      );
    }
  });
});
