/**
 * scripts/ci/release-gate.ts: the release gate finds the ci.yml run that
 * tested the tagged commit's tree — by the artifact merge-ready names after
 * the tree its cells checked out — and accepts it only when all six cells
 * passed with their tests. A mocked GitHub answers; nothing reaches the
 * network.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type GitHubGet,
  releaseGate,
  requiredJobs,
} from '../../../../scripts/ci/release-gate';

const REPO = 'owner/repo';
const TAG_SHA = 'c0ffee';
const TAG_TREE = 'tree-of-the-tag';
const HEAD_TREE = 'tree-of-the-pr-head';

interface Job {
  name: string;
  conclusion: string;
  steps: { name: string; conclusion: string }[];
}

const passed = (name: string): Job => ({
  name,
  conclusion: 'success',
  steps: [
    { name: 'Checkout code', conclusion: 'success' },
    { name: 'Run tests', conclusion: 'success' },
  ],
});

const sixPassed = (): Job[] => requiredJobs().map(passed);

interface Run {
  id: number;
  path?: string;
  conclusion?: string;
  headRepository?: string;
  jobs: Job[];
}

const run = (id: number, jobs: Job[], over: Partial<Run> = {}): Run => ({
  id,
  path: '.github/workflows/ci.yml',
  conclusion: 'success',
  headRepository: REPO,
  jobs,
  ...over,
});

/** A GitHub that holds artifacts per tree and the runs they name. */
function github(artifacts: Record<string, number[]>, runs: Run[]) {
  const asked: string[] = [];
  const get: GitHubGet = async (path) => {
    asked.push(path);
    if (path === `repos/${REPO}/commits/${TAG_SHA}`)
      return { sha: TAG_SHA, commit: { tree: { sha: TAG_TREE } } };
    const prefix = `repos/${REPO}/actions/artifacts?name=tested-tree-`;
    if (path.startsWith(prefix)) {
      const tree = path.slice(prefix.length).split('&')[0] ?? '';
      return {
        artifacts: (artifacts[tree] ?? []).map((id) => ({
          name: `tested-tree-${tree}`,
          workflow_run: { id },
        })),
      };
    }
    for (const r of runs) {
      if (path === `repos/${REPO}/actions/runs/${r.id}`)
        return {
          id: r.id,
          path: r.path,
          conclusion: r.conclusion,
          head_repository: { full_name: r.headRepository },
        };
      if (
        path ===
        `repos/${REPO}/actions/runs/${r.id}/jobs?filter=latest&per_page=100`
      )
        return { total_count: r.jobs.length, jobs: r.jobs };
    }
    return undefined;
  };
  return { get, asked };
}

const gate = (get: GitHubGet) =>
  releaseGate({ repository: REPO, sha: TAG_SHA, refName: 'v1.2.3', get });

const HINT =
  'Run: gh workflow run ci.yml --ref v1.2.3 -f full=true — wait for all six cells to pass, then rerun Release.';

/** Six passed cells with one replaced. */
const withCell = (index: number, job: Job): Job[] =>
  sixPassed().map((cell, at) => (at === index ? job : cell));

describe('the release gate', () => {
  it('passes when the tested tree matches the tag, all six cells tested', async () => {
    const { get, asked } = github({ [TAG_TREE]: [7] }, [run(7, sixPassed())]);
    assert.deepStrictEqual(await gate(get), {
      ok: true,
      runId: 7,
      tree: TAG_TREE,
    });
    assert.ok(
      asked.includes(
        `repos/${REPO}/actions/artifacts?name=tested-tree-${TAG_TREE}&per_page=100`,
      ),
    );
  });

  it('fails when only the head tree matched: the tested tree is another', async () => {
    // A run whose PR head has the tag's tree but which tested a merge commit
    // of another tree names its artifact after that other tree.
    const { get } = github({ [HEAD_TREE]: [7] }, [run(7, sixPassed())]);
    const result = await gate(get);
    assert.equal(result.ok, false);
  });

  for (const [label, job] of [
    ['missing', undefined],
    ['skipped', { ...passed(requiredJobs()[3] ?? ''), conclusion: 'skipped' }],
    ['failed', { ...passed(requiredJobs()[3] ?? ''), conclusion: 'failure' }],
    [
      'cancelled',
      { ...passed(requiredJobs()[3] ?? ''), conclusion: 'cancelled' },
    ],
  ] as const) {
    it(`fails when a cell is ${label}`, async () => {
      const jobs =
        job === undefined
          ? sixPassed().filter((_, at) => at !== 3)
          : withCell(3, job);
      const { get } = github({ [TAG_TREE]: [7] }, [run(7, jobs)]);
      assert.deepStrictEqual(await gate(get), {
        ok: false,
        message: `No successful full CI run tested the tree ${TAG_TREE} of tagged commit ${TAG_SHA}. ${HINT}`,
      });
    });
  }

  it('fails when a cell succeeded without a successful Run tests step', async () => {
    const name = requiredJobs()[5] ?? '';
    for (const steps of [
      [{ name: 'Full matrix deferred', conclusion: 'success' }],
      [{ name: 'Run tests', conclusion: 'skipped' }],
    ]) {
      const { get } = github({ [TAG_TREE]: [7] }, [
        run(7, withCell(5, { name, conclusion: 'success', steps })),
      ]);
      assert.equal((await gate(get)).ok, false);
    }
  });

  it('passes on a rerun whose latest attempt passed all six', async () => {
    // filter=latest answers the rerun attempt's jobs only.
    const { get, asked } = github({ [TAG_TREE]: [8] }, [run(8, sixPassed())]);
    assert.equal((await gate(get)).ok, true);
    assert.ok(
      asked.includes(
        `repos/${REPO}/actions/runs/8/jobs?filter=latest&per_page=100`,
      ),
    );
  });

  it('fails with the dispatch hint when no artifact names the tree', async () => {
    const { get } = github({}, []);
    assert.deepStrictEqual(await gate(get), {
      ok: false,
      message: `No successful full CI run tested the tree ${TAG_TREE} of tagged commit ${TAG_SHA}. ${HINT}`,
    });
  });

  it('skips a run of another workflow, an unsuccessful run and a fork run, then takes a good one', async () => {
    const { get } = github({ [TAG_TREE]: [1, 2, 3, 4] }, [
      run(1, sixPassed(), { path: '.github/workflows/other.yml' }),
      run(2, sixPassed(), { conclusion: 'failure' }),
      run(3, sixPassed(), { headRepository: 'fork/repo' }),
      run(4, sixPassed()),
    ]);
    assert.deepStrictEqual(await gate(get), {
      ok: true,
      runId: 4,
      tree: TAG_TREE,
    });
    for (const bad of [1, 2, 3]) {
      const only = github({ [TAG_TREE]: [bad] }, [
        run(1, sixPassed(), { path: '.github/workflows/other.yml' }),
        run(2, sixPassed(), { conclusion: 'failure' }),
        run(3, sixPassed(), { headRepository: 'fork/repo' }),
      ]);
      assert.equal((await gate(only.get)).ok, false, String(bad));
    }
  });

  it('fails when the tagged commit cannot be resolved', async () => {
    const get: GitHubGet = async () => undefined;
    assert.deepStrictEqual(await gate(get), {
      ok: false,
      message: `Could not resolve the tree of tagged commit ${TAG_SHA}.`,
    });
  });
});
