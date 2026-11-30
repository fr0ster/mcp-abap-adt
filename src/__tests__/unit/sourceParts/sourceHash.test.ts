/**
 * `sourceHash` (spec §5.1): SHA-256, lowercase hex, over the UTF-8 bytes of
 * the text as received — nothing normalised. Known vectors, and a CRLF and a
 * non-ASCII character kept as they came.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sourceHash } from '../../../lib/sourceParts/sourceHash';

describe('sourceHash', () => {
  it('the empty text', () => {
    assert.equal(
      sourceHash(''),
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });

  it('abc', () => {
    assert.equal(
      sourceHash('abc'),
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('a CRLF and a non-ASCII character: the UTF-8 bytes as received', () => {
    assert.equal(
      sourceHash('REPORT z.\r\nWRITE ä.\n'),
      'fa560da03f6e494a2b6d615b102a86e347704288e769a72f10be6a3bdce68f84',
    );
    assert.notEqual(
      sourceHash('REPORT z.\r\nWRITE ä.\n'),
      sourceHash('REPORT z.\nWRITE ä.\n'),
    );
  });
});
