/**
 * AGENTS.md, "Change documents": pr:merge refuses a pull request that adds
 * goal, spec or plan documents under docs/superpowers/.
 * The decision (scripts/ci/change-documents.ts) is tested over lists of names;
 * pr:merge feeds it the names of the files the PR adds.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  changeDocuments,
  checkChangeDocuments,
  namesFrom,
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

  it('names every offender in the message and says to delete them before merging', () => {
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
    assert.ok(verdict.message.includes('before merging; nothing was changed.'));
  });

  it('passes an empty list', () => {
    assert.deepEqual(checkChangeDocuments([]), { ok: true });
  });

  it('reads newline-separated names from the input, ignoring blank lines', () => {
    assert.deepEqual(namesFrom('a.ts\n\ndocs/superpowers/x-plan.md\n'), [
      'a.ts',
      'docs/superpowers/x-plan.md',
    ]);
    assert.deepEqual(namesFrom(''), []);
  });
});
