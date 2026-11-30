/**
 * The source hash (spec §5.1, design §7.2): SHA-256, lowercase hex, over the
 * UTF-8 bytes of the text exactly as received — nothing normalised. Part of
 * lib's contract, not of an analyzer: a replaced analyzer changes no hash.
 */

import { createHash } from 'node:crypto';

/** The hash of `text` as received. */
export function sourceHash(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}
