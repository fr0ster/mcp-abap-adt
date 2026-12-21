/**
 * RunScripts' library values on the public entry (`@mcp-abap-adt/lib/embeddable`,
 * mapped by the package to `dist/embeddable/index.js`, and the root entry
 * that re-exports it): `callScriptRuns`, `DEFAULT_SCRIPT_RUNS_PARALLEL` and
 * `DEFAULT_SCRIPT_NESTING_DEPTH` are the ones the owner uses. The types are
 * the compiler's (`src/__typechecks__/scriptRunsEntry.ts`, `test:check`).
 *
 * Runs in the unit suite; nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import * as embeddable from '../../../embeddable';
import * as root from '../../../index';
import { callScriptRuns } from '../../../lib/scriptRuns/callRuns';
import {
  DEFAULT_SCRIPT_NESTING_DEPTH,
  DEFAULT_SCRIPT_RUNS_PARALLEL,
} from '../../../lib/scriptRuns/parallelCalls';
import { repositoryRoot } from '../../helpers/repoRoot';

describe("RunScripts' library values on the public entry", () => {
  it('the embeddable entry exports callScriptRuns and DEFAULT_SCRIPT_RUNS_PARALLEL (16)', () => {
    assert.equal(embeddable.callScriptRuns, callScriptRuns);
    assert.equal(embeddable.DEFAULT_SCRIPT_RUNS_PARALLEL, 16);
    assert.equal(
      embeddable.DEFAULT_SCRIPT_RUNS_PARALLEL,
      DEFAULT_SCRIPT_RUNS_PARALLEL,
    );
  });

  it('the root entry re-exports them', () => {
    assert.equal(root.callScriptRuns, callScriptRuns);
    assert.equal(
      root.DEFAULT_SCRIPT_RUNS_PARALLEL,
      DEFAULT_SCRIPT_RUNS_PARALLEL,
    );
  });

  it("both entries export DEFAULT_SCRIPT_NESTING_DEPTH (3), the owner's", () => {
    assert.equal(embeddable.DEFAULT_SCRIPT_NESTING_DEPTH, 3);
    assert.equal(
      embeddable.DEFAULT_SCRIPT_NESTING_DEPTH,
      DEFAULT_SCRIPT_NESTING_DEPTH,
    );
    assert.equal(
      root.DEFAULT_SCRIPT_NESTING_DEPTH,
      DEFAULT_SCRIPT_NESTING_DEPTH,
    );
  });

  it('the package maps ./embeddable and . to the entries these are', () => {
    const manifest: { exports: Record<string, { import: string }> } =
      JSON.parse(
        readFileSync(join(repositoryRoot(__dirname), 'package.json'), 'utf8'),
      );
    assert.equal(
      manifest.exports['./embeddable']?.import,
      './dist/embeddable/index.js',
    );
    assert.equal(manifest.exports['.']?.import, './dist/index.js');
  });
});
