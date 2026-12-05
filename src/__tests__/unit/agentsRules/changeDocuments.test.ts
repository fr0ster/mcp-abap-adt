/**
 * AGENTS.md, "Change documents": a pull request's final merge-ready run
 * refuses the goal, spec and plan documents it adds under docs/superpowers/.
 * The decision (scripts/ci/change-documents.ts) is tested over lists of names;
 * the merge-ready step feeds it `git diff --diff-filter=A --name-only`.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  changeDocuments,
  checkChangeDocuments,
  DIFF_ARGUMENTS,
} from '../../../../scripts/ci/change-documents';

describe('change documents', () => {
  for (const suffix of ['goal', 'spec', 'plan']) {
    it(`refuses a -${suffix}.md under docs/superpowers`, () => {
      const file = `docs/superpowers/2026-12-05-x-${suffix}.md`;
      assert.deepEqual(changeDocuments(['src/a.ts', file]), [file]);
      assert.equal(checkChangeDocuments([file]).ok, false);
    });
  }

  it('passes -research.md and any other file under docs/superpowers', () => {
    assert.deepEqual(
      changeDocuments([
        'docs/superpowers/2026-12-05-x-research.md',
        'docs/superpowers/notes.md',
        'docs/superpowers/plan.md',
        'docs/superpowers/x-plan.md.bak',
      ]),
      [],
    );
  });

  it('passes a plan-named file outside docs/superpowers', () => {
    assert.deepEqual(
      changeDocuments(['docs/x-plan.md', 'src/superpowers/x-spec.md']),
      [],
    );
  });

  it('passes a nested path: only docs/superpowers/<name> counts', () => {
    assert.deepEqual(changeDocuments(['docs/superpowers/sub/x-plan.md']), []);
  });

  it('names every offender in the message and says to delete them before the final run', () => {
    const verdict = checkChangeDocuments([
      'docs/superpowers/a-goal.md',
      'docs/superpowers/b-spec.md',
      'docs/superpowers/c-research.md',
    ]);
    assert.equal(verdict.ok, false);
    if (verdict.ok) return;
    assert.ok(verdict.message.includes('docs/superpowers/a-goal.md'));
    assert.ok(verdict.message.includes('docs/superpowers/b-spec.md'));
    assert.ok(!verdict.message.includes('c-research'));
    assert.ok(verdict.message.includes('Remove them from this PR'));
    assert.ok(verdict.message.includes('before its final merge-ready run'));
  });

  it('passes an empty list', () => {
    assert.deepEqual(checkChangeDocuments([]), { ok: true });
  });

  it('reads the diff with renames off, additions only, names only, three-dot range', () => {
    const args = DIFF_ARGUMENTS('B', 'H');
    assert.ok(args.includes('--no-renames'));
    assert.ok(args.includes('--diff-filter=A'));
    assert.ok(args.includes('--name-only'));
    assert.ok(args.includes('B...H'));
  });
});
