/**
 * scripts/ci/workflow-guard.ts: the workflows come only from main. A branch
 * that changes `.github/workflows/` is refused — at push by the pre-push
 * hook, at merge by ci.yml's first job — unless it is a `ci/*` branch.
 * `decide` runs on given facts; `prePush` and `atMerge` against a scripted
 * git — nothing reaches a real program.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  atMerge,
  decide,
  prePush,
  type Run,
  WORKFLOWS,
} from '../../../../scripts/ci/workflow-guard';
import { repositoryRoot } from '../../helpers/repoRoot';

const CHANGED = ['.github/workflows/ci.yml', '.github/workflows/new.yml'];

describe('decide: only a ci/* branch changes the workflows', () => {
  it('allows any branch that changes no workflow', () => {
    for (const branch of ['feat/x', 'main', 'ci/x', ''])
      assert.deepStrictEqual(decide(branch, []), { ok: true }, branch);
  });

  it('allows a ci/* branch to change them', () => {
    assert.deepStrictEqual(decide('ci/explicit-only', CHANGED), { ok: true });
  });

  it('refuses every other branch, naming the files', () => {
    for (const branch of [
      'feat/ci',
      'ci',
      'ci/',
      'xci/a',
      'CI/a',
      'docs/ci/a',
      '',
    ]) {
      const verdict = decide(branch, CHANGED);
      assert.equal(verdict.ok, false, branch);
      if (!verdict.ok) {
        assert.ok(
          verdict.message.includes(
            '.github/workflows/ci.yml, .github/workflows/new.yml',
          ),
          branch,
        );
        assert.ok(verdict.message.includes('come only from main'), branch);
      }
    }
  });
});

/** A scripted git: each answer by its command line; the calls recorded. */
function scripted(answers: Record<string, string | undefined>) {
  const calls: string[] = [];
  const run: Run = (program, args) => {
    const line = [program, ...args].join(' ');
    calls.push(line);
    return answers[line];
  };
  return { run, calls };
}

const FETCH = 'git fetch --quiet origin main';
const diffOf = (sha: string) =>
  `git diff --name-only refs/remotes/origin/main ${sha} -- ${WORKFLOWS}`;
/** One line of git's pre-push stdin: the destination ref, the sha, the local ref. */
const push = (destination: string, sha: string, local = destination) =>
  `${local} ${sha} ${destination} ${'0'.repeat(40)}\n`;

describe('prePush: each pushed branch against origin/main', () => {
  it('fetches, then compares each pushed branch; refuses one that changes a workflow', () => {
    const { run, calls } = scripted({
      [FETCH]: '',
      [diffOf('aaa')]: '',
      [diffOf('bbb')]: `${CHANGED[0]}\n`,
    });
    const verdict = prePush(
      push('refs/heads/feat/a', 'aaa') + push('refs/heads/feat/b', 'bbb'),
      run,
    );
    assert.equal(verdict.ok, false);
    if (!verdict.ok) assert.match(verdict.message, /^Branch feat\/b changes/);
    assert.deepStrictEqual(calls, [FETCH, diffOf('aaa'), diffOf('bbb')]);
  });

  it('lets a ci/* branch and an unchanged branch through', () => {
    const { run } = scripted({
      [FETCH]: '',
      [diffOf('aaa')]: `${CHANGED[0]}\n`,
      [diffOf('bbb')]: '',
    });
    assert.deepStrictEqual(
      prePush(
        push('refs/heads/ci/a', 'aaa') + push('refs/heads/feat/b', 'bbb'),
        run,
      ),
      { ok: true },
    );
  });

  it('judges the destination branch, not the local one', () => {
    const answers = { [FETCH]: '', [diffOf('aaa')]: `${CHANGED[0]}\n` };
    // A local ci/* branch pushed to a non-ci/* branch is refused …
    const refused = prePush(
      push('refs/heads/feat/y', 'aaa', 'refs/heads/ci/x'),
      scripted(answers).run,
    );
    assert.equal(refused.ok, false);
    if (!refused.ok) assert.match(refused.message, /^Branch feat\/y changes/);
    // … and a local branch pushed to a ci/* branch is let through.
    assert.deepStrictEqual(
      prePush(
        push('refs/heads/ci/x', 'aaa', 'refs/heads/feat/y'),
        scripted(answers).run,
      ),
      { ok: true },
    );
  });

  it('checks no deletion and no tag, and fetches nothing for them', () => {
    const { run, calls } = scripted({});
    assert.deepStrictEqual(
      prePush(
        push('refs/heads/feat/a', '0'.repeat(40)) +
          push('refs/tags/v1.0.0', 'ccc'),
        run,
      ),
      { ok: true },
    );
    assert.deepStrictEqual(calls, []);
  });

  it('refuses when the fetch or the comparison fails', () => {
    const fetchFails = scripted({});
    assert.equal(
      prePush(push('refs/heads/feat/a', 'aaa'), fetchFails.run).ok,
      false,
    );
    const diffFails = scripted({ [FETCH]: '' });
    assert.equal(
      prePush(push('refs/heads/feat/a', 'aaa'), diffFails.run).ok,
      false,
    );
  });
});

const MERGE_DIFF = `git diff --name-only HEAD^1 HEAD -- ${WORKFLOWS}`;

describe('atMerge: the merge commit against its base', () => {
  it('refuses a PR from a branch not ci/* that changes a workflow', () => {
    const { run, calls } = scripted({ [MERGE_DIFF]: `${CHANGED[1]}\n` });
    assert.equal(atMerge('feat/a', run).ok, false);
    assert.deepStrictEqual(calls, [MERGE_DIFF]);
  });

  it('passes a ci/* branch, and any branch that changes none', () => {
    assert.deepStrictEqual(
      atMerge('ci/a', scripted({ [MERGE_DIFF]: `${CHANGED[1]}\n` }).run),
      { ok: true },
    );
    assert.deepStrictEqual(
      atMerge('feat/a', scripted({ [MERGE_DIFF]: '' }).run),
      {
        ok: true,
      },
    );
  });

  it('refuses when git cannot compare', () => {
    assert.equal(atMerge('feat/a', scripted({}).run).ok, false);
  });
});

it('the pre-push hook runs the guard, and nothing else', () => {
  const hook = readFileSync(
    join(repositoryRoot(__dirname), '.husky', 'pre-push'),
    'utf8',
  )
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
  assert.deepStrictEqual(hook, [
    `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON -e "import('./scripts/ci/workflow-guard.ts').then((guard) => guard.prePushMain())"`,
  ]);
});
