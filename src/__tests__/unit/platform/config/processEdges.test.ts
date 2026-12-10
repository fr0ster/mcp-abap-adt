/**
 * The platform part of `processEdges()` (the rest:
 * `unit/config/processEdges.test.ts`): `processLike` hands the process's own
 * `stdin` and `stdout`, which their first read opens as the platform has
 * them (a TTY, a pipe or a file).
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { processEdges } from '../../../../lib/config/startup';

describe('processEdges, its streams', () => {
  it("processLike's streams are the process's own", () => {
    const { processLike } = processEdges();
    assert.equal(processLike.stdin, process.stdin);
    assert.equal(processLike.stdout, process.stdout);
  });
});
