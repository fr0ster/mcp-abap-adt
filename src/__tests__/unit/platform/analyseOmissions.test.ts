/**
 * The platform part of `analyseOmissions` (the rest:
 * `unit/analyseOmissions.test.ts`): the module reports the fact, and the
 * script (`scripts/check-analyse.ts`, run through tsx in a process of its
 * own) turns inspecting nothing into a failure. Both halves are asserted,
 * because the module answering `inspected: 0` is correct and the script
 * exiting 0 on it would not be.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';
import { analyseOmissions } from '../../../../scripts/lib/analyseOmissions';
import { tsxCommand } from '../../helpers/platform';
import { assertEquals } from '../../integration/helpers/liveAssert';

describe('analyseOmissions — the twelve verdict fixtures', () => {
  it('inspects nothing when given nothing, and the script turns that into a failure', () => {
    // The module reports the fact; the script decides it is a failure. Both
    // halves are asserted, because the module answering `inspected: 0` is
    // correct and the script exiting 0 on it would not be.
    assertEquals(analyseOmissions([]), { offenders: [], inspected: 0 });

    const run = (pattern: string) =>
      spawnSync(...tsxCommand(['scripts/check-analyse.ts', pattern]), {
        encoding: 'utf8',
      });

    const noMatch = run('src/handlers/**/handleNoSuchThing*.ts');
    assert.equal(noMatch.status, 2);
    assert.ok(noMatch.stderr.includes('no files matched'));

    const noCalls = run('src/__tests__/fixtures/analyse/../../helpers/*.ts');
    assert.equal(noCalls.status, 2);
    assert.ok(noCalls.stderr.includes('no call accepted an analyse'));
  });
});
