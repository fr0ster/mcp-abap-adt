/**
 * The nesting depth of script runs (script-calls design, "Nesting depth,
 * configurable"): how many levels of scripts a script may start below
 * itself — a whole number of at least 0, 1 when not given, 0 meaning no
 * script runs a script.
 *
 * - `ScriptRunOwner` checks `scriptNestingDepth` when it is built and
 *   keeps it; any other value makes the constructor throw in the words of
 *   `nestingDepthRefusal`.
 * - Every launcher's reader reads `--script-nesting-depth` /
 *   `MCP_SCRIPT_NESTING_DEPTH` / YAML `script-runs.nesting-depth`; a blank
 *   value or YAML null is not given; any other value stops the read in the
 *   same fixed words, never repeated.
 *
 * Runs in the unit suite; nothing leaves the process. That the value
 * reaches the owner each launcher builds:
 * `server-runtime/src/__tests__/platform/scriptNestingDepthLaunchers.test.ts`.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { InMemoryScriptRuns } from '../../../../script-runs/src/InMemoryScriptRuns';
import { readHttpConfig } from '../../../../server-runtime/src/http/config/httpParameters';
import { readSseConfig } from '../../../../server-runtime/src/sse/config/sseParameters';
import { readCoreConfig } from '../../../../server-runtime/src/stdio/config/coreParameters';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import {
  DEFAULT_SCRIPT_NESTING_DEPTH,
  isNestingDepth,
  nestingDepthRefusal,
} from '../../../lib/scriptRuns/parallelCalls';

const runner = {
  launch: () => {
    throw new Error('no script run starts here');
  },
  readMessage: () => undefined,
};
const ownerOf = (scriptNestingDepth?: number): ScriptRunOwner =>
  new ScriptRunOwner({
    store: new InMemoryScriptRuns(),
    runner,
    scriptNestingDepth,
  });

describe('the nesting depth rule', () => {
  it('a whole number of at least 0', () => {
    for (const value of [0, 1, 3, 40]) {
      assert.equal(isNestingDepth(value), true, String(value));
    }
    for (const value of [-1, 1.5, Number.NaN, Infinity, 2 ** 53]) {
      assert.equal(isNestingDepth(value), false, String(value));
    }
  });

  it('the refusal names the setting in fixed words', () => {
    assert.equal(
      nestingDepthRefusal('--script-nesting-depth'),
      'Invalid --script-nesting-depth: must be a whole number of at least 0',
    );
  });
});

describe('ScriptRunOwner scriptNestingDepth', () => {
  it('absent: 1', () => {
    assert.equal(DEFAULT_SCRIPT_NESTING_DEPTH, 1);
    assert.equal(ownerOf().scriptNestingDepth, 1);
  });

  it('0 and 3 are accepted', () => {
    assert.equal(ownerOf(0).scriptNestingDepth, 0);
    assert.equal(ownerOf(3).scriptNestingDepth, 3);
  });

  for (const value of [-1, 1.5, Number.NaN, Infinity]) {
    it(`${value} makes the constructor throw, naming scriptNestingDepth`, () => {
      assert.throws(
        () => ownerOf(value),
        (error: unknown) =>
          error instanceof RangeError &&
          error.message === nestingDepthRefusal('scriptNestingDepth'),
      );
    });
  }

  it('leaves the two bounds at their own values, and they leave it', () => {
    const deep = ownerOf(3);
    assert.equal(deep.parallelCalls, 16);
    assert.equal(deep.scriptRunsParallel, 16);
    const bounded = new ScriptRunOwner({
      store: new InMemoryScriptRuns(),
      runner,
      parallelCalls: 4,
      scriptRunsParallel: 5,
    });
    assert.equal(bounded.scriptNestingDepth, 1);
  });
});

const READERS = [
  ['core', readCoreConfig],
  ['http', readHttpConfig],
  ['sse', readSseConfig],
] as const;

for (const [name, read] of READERS) {
  describe(`${name}: --script-nesting-depth is read`, () => {
    it('1 when not given', () => {
      assert.equal(read([], {}, null).scriptNestingDepth, 1);
    });

    it('CLI, environment and YAML: 0 and 3', () => {
      assert.equal(
        read(['--script-nesting-depth=3'], {}, null).scriptNestingDepth,
        3,
      );
      assert.equal(
        read(['--script-nesting-depth=0'], {}, null).scriptNestingDepth,
        0,
      );
      assert.equal(
        read([], { MCP_SCRIPT_NESTING_DEPTH: '3' }, null).scriptNestingDepth,
        3,
      );
      assert.equal(
        read([], { MCP_SCRIPT_NESTING_DEPTH: '0' }, null).scriptNestingDepth,
        0,
      );
      assert.equal(
        read([], {}, { 'script-runs': { 'nesting-depth': 3 } })
          .scriptNestingDepth,
        3,
      );
      assert.equal(
        read([], {}, { 'script-runs': { 'nesting-depth': 0 } })
          .scriptNestingDepth,
        0,
      );
    });

    it('a blank value and YAML null are not given', () => {
      assert.equal(
        read([], { MCP_SCRIPT_NESTING_DEPTH: '' }, null).scriptNestingDepth,
        1,
      );
      assert.equal(
        read([], {}, { 'script-runs': { 'nesting-depth': null } })
          .scriptNestingDepth,
        1,
      );
    });

    it('apart from the two bounds, each way', () => {
      const depth = read(['--script-nesting-depth=3'], {}, null);
      assert.equal(depth.scriptParallelCalls, 16);
      assert.equal(depth.scriptRunsParallel, 16);
      const bounds = read(
        ['--script-parallel-calls=4', '--script-runs-parallel=5'],
        {},
        null,
      );
      assert.equal(bounds.scriptNestingDepth, 1);
    });

    it('-1, 1.5 and x are refused in fixed words, in each form', () => {
      for (const value of ['-1', '1.5', 'x']) {
        assert.throws(
          () => read([`--script-nesting-depth=${value}`], {}, null),
          (error: unknown) =>
            error instanceof Error &&
            error.message === nestingDepthRefusal('--script-nesting-depth'),
        );
        assert.throws(
          () => read([], { MCP_SCRIPT_NESTING_DEPTH: value }, null),
          (error: unknown) =>
            error instanceof Error &&
            error.message === nestingDepthRefusal('MCP_SCRIPT_NESTING_DEPTH'),
        );
      }
      for (const value of [-1, 1.5, 'x', true]) {
        assert.throws(
          () => read([], {}, { 'script-runs': { 'nesting-depth': value } }),
          (error: unknown) =>
            error instanceof Error &&
            error.message ===
              nestingDepthRefusal('script-runs.nesting-depth (config file)'),
        );
      }
    });
  });
}
