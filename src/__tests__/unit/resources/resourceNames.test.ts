/**
 * Names and descriptions in the resource contract (design §5, §6): the
 * printable rule (`isPrintableResourceText`), the domain every store checks
 * (`resourceInputProblem`) with the bound summed over text, name and
 * description (`resourceContentBytes`), the largest record a file store
 * reads (`recordMaxBytes`) with both fields present, and the words of a
 * too-large write.
 *
 * Runs in `npm test`: pure functions, small data; nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resourceTooLargeWords } from '../../../lib/auth/serverRefusal';
import {
  isPrintableResourceText,
  RESOURCE_INPUT_OUTSIDE_DOMAIN_WORDS,
  RESOURCE_KINDS,
  RESOURCE_URI_LENGTH,
  type ResourceInput,
  recordMaxBytes,
  resourceContentBytes,
  resourceInputProblem,
} from '../../../lib/resources/index';

describe('isPrintableResourceText', () => {
  it('a printable text: letters of any script, spaces inside, slashes and punctuation', () => {
    for (const value of [
      'OBJECT_A / PART_B',
      'ОБ_ЄКТ / ЧАСТИНА',
      '対象 / 部分',
      `OBJECT_A ${'x'.repeat(300)}`,
      ' leading and  two spaces',
    ]) {
      assert.equal(isPrintableResourceText(value), true, value);
    }
  });

  it('refused: blank, a C0 or C1 control, DEL, a lone surrogate', () => {
    for (const value of [
      '',
      '   ',
      'A\nB',
      'A\u0000',
      'A\u007f',
      'A\u0085',
      'A\ud800',
      'A\udc00B',
    ]) {
      assert.equal(
        isPrintableResourceText(value),
        false,
        JSON.stringify(value),
      );
    }
    assert.equal(isPrintableResourceText('A \u{1F600} B'), true);
  });
});

describe('resourceInputProblem with names and descriptions', () => {
  const base: ResourceInput = { kind: 'transfer', text: 'abcd' };

  it('a non-printable name or description is outside the domain', () => {
    for (const field of ['name', 'description']) {
      for (const value of ['', '  ', 'A\nB', 'A\u0085', 'A\ud800', 5]) {
        // An embedder's value, outside the types on purpose.
        const outside: ResourceInput = JSON.parse(
          JSON.stringify({ ...base, [field]: value }),
        );
        if (value === 'A\ud800') {
          // JSON round-trips a lone surrogate as itself.
          assert.equal(Reflect.get(outside, field), 'A\ud800');
        }
        assert.equal(
          resourceInputProblem(outside, 1024),
          'outside-domain',
          `${field} ${JSON.stringify(value)}`,
        );
      }
    }
    assert.equal(
      resourceInputProblem(
        { ...base, name: 'OBJECT_A / PART_B', description: 'a part' },
        1024,
      ),
      undefined,
    );
  });

  it('the words name the rule for name and description', () => {
    assert.match(
      RESOURCE_INPUT_OUTSIDE_DOMAIN_WORDS,
      /name and description absent or printable text/,
    );
  });

  it('the bound covers text, name and description together', () => {
    const input: ResourceInput = {
      kind: 'transfer',
      text: 'abcd',
      name: 'efgh',
      description: 'ijkl',
    };
    assert.equal(resourceContentBytes(input), 12);
    assert.equal(resourceInputProblem(input, 12), undefined);
    for (const larger of [
      { ...input, text: 'abcde' },
      { ...input, name: 'efghi' },
      { ...input, description: 'ijklm' },
    ]) {
      assert.equal(resourceInputProblem(larger, 12), 'too-large');
    }
    // 'é' is two UTF-8 bytes: 4 + 5 + 4 = 13.
    const multiByte: ResourceInput = { ...input, name: 'efgé' };
    assert.equal(resourceContentBytes(multiByte), 13);
    assert.equal(resourceInputProblem(multiByte, 12), 'too-large');
    assert.equal(resourceContentBytes({ text: 'abcd' }), 4);
  });
});

describe('recordMaxBytes with names and descriptions', () => {
  it('recordMaxBytes holds the largest record of a small bound', () => {
    const maxBytes = 6;
    const worst = JSON.stringify({
      owner: '0'.repeat(64),
      record: {
        uri: 'x'.repeat(RESOURCE_URI_LENGTH),
        kind: RESOURCE_KINDS.reduce<string>(
          (longest, kind) => (kind.length > longest.length ? kind : longest),
          '',
        ),
        mime_type: '\u0000'.repeat(127),
        bytes: maxBytes,
        text: '\u0001'.repeat(maxBytes),
        name: '',
        description: '',
      },
    });
    assert.ok(
      Buffer.byteLength(worst) <= recordMaxBytes(maxBytes),
      `${Buffer.byteLength(worst)} > ${recordMaxBytes(maxBytes)}`,
    );
  });
});

describe('resourceTooLargeWords', () => {
  it('the too-large words name the bound, the setting and all three fields', () => {
    const words = resourceTooLargeWords(5);
    assert.match(
      words,
      /^the resource's text, name and description are larger than 5 MiB together, the bound of one resource; /,
    );
    assert.match(words, /--resource-max-mb/);
    assert.match(words, /MCP_RESOURCE_MAX_MB/);
    assert.match(words, /resources\.max-mb/);
    assert.match(words, /nothing was stored/);
  });
});
