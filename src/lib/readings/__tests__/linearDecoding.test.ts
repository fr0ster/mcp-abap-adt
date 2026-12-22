import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeXmlText } from '../parsed';
import { decodeHtml } from '../results/gatewayHtml';
import { assertCompare } from './helpers/assertions';
import { each } from './helpers/eachTitle';

/**
 * Both reference decoders read a text once (0.28.0): a megabyte of `& `
 * with one `;` at the end, which a decoder looking for the next `;` from
 * every `&` reads once per `&`, is decoded well inside a generous bound.
 */
const HOSTILE = `${'& '.repeat(512 * 1024)};`;
const BOUND_MS = 2000;

each(describe, [
  ['decodeXmlText', decodeXmlText],
  ['decodeHtml', decodeHtml],
])('%s', (_name, decode) => {
  it('decodes a megabyte of "& " and one ";" in one pass', () => {
    const started = Date.now();
    const decoded = decode(HOSTILE);
    assertCompare(Date.now() - started, '<', BOUND_MS);
    assert.equal(decoded, HOSTILE);
  });

  it('still decodes what it names', () => {
    assert.equal(decode('a &amp; b &#x26; c &#38;&lt;'), 'a & b & c &<');
    assert.equal(decode('&amp;#x26;'), '&#x26;');
  });
});
