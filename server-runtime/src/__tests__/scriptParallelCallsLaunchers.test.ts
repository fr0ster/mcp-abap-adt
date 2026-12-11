/**
 * The launchers' script-run bound, as each reader reads it:
 * `--script-parallel-calls` / `MCP_SCRIPT_PARALLEL_CALLS` / YAML
 * `script-runs.parallel-calls` is how many tool calls one run has in
 * flight at once — a whole number of at least 1, 16 when not given, any
 * other value refused at the read of the configuration in the words of
 * `parallelCallsRefusal`, without repeating it. That the bound reaches the
 * owner is the platform part: `platform/resourceLaunchers.test.ts`.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parallelCallsRefusal } from '@mcp-abap-adt/lib/embeddable';
import { readHttpConfig } from '../http/config/httpParameters';
import { readSseConfig } from '../sse/config/sseParameters';
import { readCoreConfig } from '../stdio/config/coreParameters';

const READERS = [
  ['core', readCoreConfig],
  ['http', readHttpConfig],
  ['sse', readSseConfig],
] as const;

for (const [name, read] of READERS) {
  describe(`${name}: --script-parallel-calls is read`, () => {
    it('from the CLI, the environment and YAML; 16 when not given', () => {
      assert.equal(read([], {}, null).scriptParallelCalls, 16);
      assert.equal(
        read(['--script-parallel-calls=5'], {}, null).scriptParallelCalls,
        5,
      );
      assert.equal(
        read([], { MCP_SCRIPT_PARALLEL_CALLS: '3' }, null).scriptParallelCalls,
        3,
      );
      assert.equal(
        read([], {}, { 'script-runs': { 'parallel-calls': 40 } })
          .scriptParallelCalls,
        40,
      );
      assert.equal(
        read(['--script-parallel-calls=1'], {}, null).scriptParallelCalls,
        1,
      );
    });

    it('0, -1, 1.5 and x are refused in fixed words, never repeated', () => {
      for (const value of ['0', '-1', '1.5', 'x']) {
        assert.throws(
          () => read([`--script-parallel-calls=${value}`], {}, null),
          (error: unknown) =>
            error instanceof Error &&
            error.message === parallelCallsRefusal('--script-parallel-calls'),
        );
      }
      assert.throws(
        () => read([], { MCP_SCRIPT_PARALLEL_CALLS: '0' }, null),
        /Invalid MCP_SCRIPT_PARALLEL_CALLS/,
      );
      assert.throws(
        () => read([], {}, { 'script-runs': { 'parallel-calls': 1.5 } }),
        /Invalid script-runs\.parallel-calls/,
      );
    });
  });
}
