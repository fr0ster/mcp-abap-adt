/**
 * scripts/ci/release-gate.ts: the release gate finds the ci.yml run that
 * tested the tagged commit's tree — by the artifact merge-ready names after
 * the tree its cells checked out — and accepts it only when the run is the
 * merged pull request's own (its head the tagged merge's second parent) or a
 * dispatch on the tag, all four cells passed with their tests and merge-ready
 * passed, in an attempt that did not change while it was read. A mocked
 * GitHub answers; nothing reaches the network.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type GitHubGet,
  MERGE_READY,
  PAGE,
  releaseGate,
  requiredJobs,
  restGet,
} from '../../../../scripts/ci/release-gate';

const REPO = 'owner/repo';
const TAG_SHA = 'merge-commit';
const BASE = 'main-before';
const PR_HEAD = 'pr-head';
const TAG_TREE = 'tree-of-the-tag';
const OTHER_TREE = 'tree-of-something-else';
const CI_ID = 209013419;
const PR = 425;

interface Job {
  name: string;
  conclusion: string;
  steps: { name: string; conclusion: string }[];
}

const cell = (name: string, conclusion = 'success'): Job => ({
  name,
  conclusion,
  steps: [
    { name: 'Checkout code', conclusion: 'success' },
    { name: 'Run tests', conclusion: 'success' },
  ],
});

const mergeReady = (conclusion = 'success'): Job => ({
  name: MERGE_READY,
  conclusion,
  steps: [
    { name: 'Require the full matrix, every job successful', conclusion },
  ],
});

const allPassed = (): Job[] => [
  ...requiredJobs().map((name) => cell(name)),
  cell('meaning-vectors'),
  mergeReady(),
];

interface Run {
  id: number;
  event: string;
  headSha: string;
  /** As measured on this repository: ci.yml's id, and its path with no @ref. */
  workflowId: number;
  path: string;
  conclusion: string;
  /** The run's own pull_requests: empty once the PR is merged (measured). */
  pullRequests?: { number: number; base: string }[];
  attempt: number;
  /** The run_attempt a later read answers: a rerun began meanwhile. */
  attemptLater?: number;
  jobs: Job[];
}

const prRun = (id: number, over: Partial<Run> = {}): Run => ({
  id,
  event: 'pull_request',
  headSha: PR_HEAD,
  workflowId: CI_ID,
  path: '.github/workflows/ci.yml',
  conclusion: 'success',
  attempt: 1,
  jobs: allPassed(),
  ...over,
});

interface Artifact {
  name: string;
  run: number;
  expired?: boolean;
}

const named = (run: number, tree = TAG_TREE): Artifact => ({
  name: `tested-tree-${tree}`,
  run,
});

interface PullRequest {
  number: number;
  base: string;
  merged: boolean;
  mergeCommit: string | null;
  head: string;
}

/** The PR merged into the tag: into main, its merge commit the tag, its head the run's. */
const merged = (over: Partial<PullRequest> = {}): PullRequest => ({
  number: PR,
  base: 'main',
  merged: true,
  mergeCommit: TAG_SHA,
  head: PR_HEAD,
  ...over,
});

interface World {
  parents?: string[];
  /** The PRs GitHub knows; `associated` the ones it lists for the tagged commit. */
  pulls?: PullRequest[];
  associated?: number[];
  /** Pages of artifacts; GitHub filters them by the name asked unless `unfiltered`. */
  pages: Artifact[][];
  unfiltered?: boolean;
  runs: Run[];
  /** Paths GitHub does not answer. */
  failing?: (path: string) => boolean;
}

function github(world: World) {
  const asked: string[] = [];
  const runReads = new Map<number, number>();
  const get: GitHubGet = async (path) => {
    asked.push(path);
    if (world.failing?.(path)) return undefined;
    if (path === `repos/${REPO}/commits/${TAG_SHA}`)
      return {
        sha: TAG_SHA,
        commit: { tree: { sha: TAG_TREE } },
        parents: (world.parents ?? [BASE, PR_HEAD]).map((sha) => ({ sha })),
      };
    if (path === `repos/${REPO}`)
      return { full_name: REPO, default_branch: 'main' };
    if (path === `repos/${REPO}/actions/workflows/ci.yml`)
      return { id: CI_ID, path: '.github/workflows/ci.yml' };
    const pulls = world.pulls ?? [merged()];
    if (path === `repos/${REPO}/commits/${TAG_SHA}/pulls`)
      return pulls
        .filter((pr) => (world.associated ?? [PR]).includes(pr.number))
        .map((pr) => ({ number: pr.number, base: { ref: pr.base } }));
    for (const pr of pulls)
      if (path === `repos/${REPO}/pulls/${pr.number}`)
        return {
          number: pr.number,
          merged: pr.merged,
          merge_commit_sha: pr.mergeCommit,
          head: { sha: pr.head },
          base: { ref: pr.base },
        };
    const prefix = `repos/${REPO}/actions/artifacts?name=`;
    if (path.startsWith(prefix)) {
      const query = new URLSearchParams(path.slice(path.indexOf('?') + 1));
      const page = Number(query.get('page'));
      const asks = query.get('name');
      return {
        artifacts: (world.pages[page - 1] ?? [])
          .filter((artifact) => world.unfiltered || artifact.name === asks)
          .map((artifact) => ({
            name: artifact.name,
            expired: artifact.expired ?? false,
            workflow_run: { id: artifact.run },
          })),
      };
    }
    for (const run of world.runs) {
      const runPath = `repos/${REPO}/actions/runs/${run.id}`;
      if (path === runPath) {
        const reads = (runReads.get(run.id) ?? 0) + 1;
        runReads.set(run.id, reads);
        return {
          id: run.id,
          event: run.event,
          head_sha: run.headSha,
          workflow_id: run.workflowId,
          path: run.path,
          conclusion: run.conclusion,
          pull_requests: (run.pullRequests ?? []).map((pr) => ({
            number: pr.number,
            base: { ref: pr.base },
          })),
          run_attempt:
            reads > 1 && run.attemptLater !== undefined
              ? run.attemptLater
              : run.attempt,
        };
      }
      if (path === `${runPath}/jobs?filter=latest&per_page=${PAGE}`)
        return { total_count: run.jobs.length, jobs: run.jobs };
    }
    return undefined;
  };
  return { get, asked };
}

const gate = (get: GitHubGet) =>
  releaseGate({ repository: REPO, sha: TAG_SHA, refName: 'v1.2.3', get });

const refused = {
  ok: false,
  message: `No successful full CI run of the pull request merged into the tag, or of a dispatch on the tag, tested the tree ${TAG_TREE} of tagged commit ${TAG_SHA}. Run: gh workflow run ci.yml --ref v1.2.3 -f full=true — wait for all four cells to pass, then rerun Release.`,
} as const;

const accepted = (runId: number) =>
  ({ ok: true, runId, tree: TAG_TREE }) as const;

/** All jobs passed, but the one at `index` replaced (or removed). */
const replaced = (index: number, job: Job | undefined): Job[] => {
  const jobs = allPassed();
  return job === undefined
    ? jobs.filter((_, at) => at !== index)
    : jobs.map((each, at) => (at === index ? job : each));
};

describe('the release gate: evidence and provenance', () => {
  it("passes on the merged pull request's own run that tested the tag's tree", async () => {
    const { get, asked } = github({ pages: [[named(7)]], runs: [prRun(7)] });
    assert.deepStrictEqual(await gate(get), accepted(7));
    assert.ok(
      asked.includes(
        `repos/${REPO}/actions/artifacts?name=tested-tree-${TAG_TREE}&per_page=${PAGE}&page=1`,
      ),
    );
  });

  it('passes on a dispatch on the tagged commit', async () => {
    const { get } = github({
      pages: [[named(9)]],
      runs: [prRun(9, { event: 'workflow_dispatch', headSha: TAG_SHA })],
    });
    assert.deepStrictEqual(await gate(get), accepted(9));
  });

  it("fails when the merged PR's run tested another tree, though its head had the tag's", async () => {
    // The run's artifact names the tree it tested, so the tag's tree has none.
    const { get } = github({
      pages: [[named(7, OTHER_TREE)]],
      runs: [prRun(7)],
    });
    assert.deepStrictEqual(await gate(get), refused);
  });

  it("fails on a pull request run whose head is not the merge's second parent", async () => {
    for (const headSha of ['a-branch-never-merged', BASE]) {
      const { get } = github({
        pages: [[named(7)]],
        runs: [prRun(7, { headSha })],
      });
      assert.deepStrictEqual(await gate(get), refused, headSha);
    }
  });

  it("fails when the run's head is in a PR to another base (stacked), not the one merged into main", async () => {
    for (const world of [
      { pulls: [merged({ base: 'feature' })] },
      {
        pulls: [merged({ number: 500, base: 'feature' })],
        associated: [],
        pullRequests: [{ number: 500, base: 'feature' }],
      },
    ]) {
      const { get } = github({
        ...world,
        pages: [[named(7)]],
        runs: [prRun(7, { pullRequests: world.pullRequests ?? [] })],
      });
      assert.deepStrictEqual(await gate(get), refused);
    }
  });

  it('fails when the PR is not merged, or its merge commit or head is another', async () => {
    for (const pr of [
      merged({ merged: false, mergeCommit: null }),
      // An open PR's merge_commit_sha is GitHub's test merge: not merged.
      merged({ merged: false }),
      merged({ mergeCommit: 'another-merge' }),
      merged({ head: 'a-later-head' }),
    ]) {
      const { get } = github({
        pulls: [pr],
        pages: [[named(7)]],
        runs: [prRun(7)],
      });
      assert.deepStrictEqual(await gate(get), refused);
    }
  });

  it('fails when no PR is associated with the tag nor named by the run', async () => {
    const { get } = github({
      associated: [],
      pages: [[named(7)]],
      runs: [prRun(7)],
    });
    assert.deepStrictEqual(await gate(get), refused);
  });

  it("passes on the PR merged into main named by the run's own pull_requests", async () => {
    const { get } = github({
      associated: [],
      pages: [[named(7)]],
      runs: [prRun(7, { pullRequests: [{ number: PR, base: 'main' }] })],
    });
    assert.deepStrictEqual(await gate(get), accepted(7));
  });

  it('fails on a pull request run when the tagged commit is no two-parent merge (squash, rebase)', async () => {
    for (const parents of [[PR_HEAD], [BASE, 'third', PR_HEAD]]) {
      const { get } = github({
        parents,
        pages: [[named(7)]],
        runs: [prRun(7)],
      });
      assert.deepStrictEqual(await gate(get), refused, parents.join());
    }
  });

  it('fails on a dispatch on another commit', async () => {
    const { get } = github({
      pages: [[named(9)]],
      runs: [prRun(9, { event: 'workflow_dispatch', headSha: PR_HEAD })],
    });
    assert.deepStrictEqual(await gate(get), refused);
  });

  it('fails on any other event', async () => {
    for (const [event, headSha] of [
      ['push', TAG_SHA],
      ['pull_request_target', PR_HEAD],
      ['schedule', TAG_SHA],
    ] as const) {
      const { get } = github({
        pages: [[named(7)]],
        runs: [prRun(7, { event, headSha })],
      });
      assert.deepStrictEqual(await gate(get), refused, event);
    }
  });

  it('fails on a run of another workflow, or one not successful', async () => {
    for (const over of [{ workflowId: 1234 }, { conclusion: 'failure' }]) {
      const { get } = github({ pages: [[named(7)]], runs: [prRun(7, over)] });
      assert.deepStrictEqual(await gate(get), refused);
    }
  });
});

describe('the release gate: the jobs of the attempt', () => {
  it('requires the four cells: every OS on Node 22, Linux on 22 and 24', () => {
    assert.deepStrictEqual(requiredJobs(), [
      'build-and-test (ubuntu-latest, 22)',
      'build-and-test (ubuntu-latest, 24)',
      'build-and-test (macos-latest, 22)',
      'build-and-test (windows-latest, 22)',
    ]);
  });

  it('fails when any one of the four cells is missing', async () => {
    for (let index = 0; index < requiredJobs().length; index++) {
      const { get } = github({
        pages: [[named(7)]],
        runs: [prRun(7, { jobs: replaced(index, undefined) })],
      });
      assert.deepStrictEqual(await gate(get), refused, String(index));
    }
  });

  const cellIndex = 3;
  const cellName = requiredJobs()[cellIndex] ?? '';
  for (const [label, job] of [
    ['missing', undefined],
    ['skipped', cell(cellName, 'skipped')],
    ['failed', cell(cellName, 'failure')],
    ['cancelled', cell(cellName, 'cancelled')],
  ] as const) {
    it(`fails when a cell is ${label}`, async () => {
      const { get } = github({
        pages: [[named(7)]],
        runs: [prRun(7, { jobs: replaced(cellIndex, job) })],
      });
      assert.deepStrictEqual(await gate(get), refused);
    });
  }

  it('fails when a cell succeeded without a successful Run tests step', async () => {
    for (const steps of [
      [{ name: 'Full matrix deferred', conclusion: 'success' }],
      [{ name: 'Run tests', conclusion: 'skipped' }],
    ]) {
      const { get } = github({
        pages: [[named(7)]],
        runs: [
          prRun(7, {
            jobs: replaced(cellIndex, {
              name: cellName,
              conclusion: 'success',
              steps,
            }),
          }),
        ],
      });
      assert.deepStrictEqual(await gate(get), refused);
    }
  });

  it('fails when merge-ready did not succeed, or is missing', async () => {
    const last = allPassed().length - 1;
    for (const job of [mergeReady('failure'), undefined]) {
      const { get } = github({
        pages: [[named(7)]],
        runs: [prRun(7, { jobs: replaced(last, job) })],
      });
      assert.deepStrictEqual(await gate(get), refused);
    }
  });

  it('passes on a partial rerun whose latest attempt has all four successful', async () => {
    // filter=latest answers the rerun attempt's jobs; the attempt is stable.
    const { get, asked } = github({
      pages: [[named(8)]],
      runs: [prRun(8, { attempt: 2 })],
    });
    assert.deepStrictEqual(await gate(get), accepted(8));
    assert.ok(
      asked.includes(
        `repos/${REPO}/actions/runs/8/jobs?filter=latest&per_page=${PAGE}`,
      ),
    );
    assert.equal(
      asked.filter((path) => path === `repos/${REPO}/actions/runs/8`).length,
      2,
    );
  });

  it('fails when the attempt changed while it was verified', async () => {
    const { get } = github({
      pages: [[named(8)]],
      runs: [prRun(8, { attempt: 2, attemptLater: 3 })],
    });
    assert.deepStrictEqual(await gate(get), refused);
  });
});

describe('the release gate: the artifact listing', () => {
  it('skips an expired artifact', async () => {
    const { get } = github({
      pages: [[{ ...named(7), expired: true }]],
      runs: [prRun(7)],
    });
    assert.deepStrictEqual(await gate(get), refused);
  });

  it('skips an artifact whose name is not the one asked for', async () => {
    const { get } = github({
      pages: [[named(7, OTHER_TREE)]],
      unfiltered: true,
      runs: [prRun(7)],
    });
    assert.deepStrictEqual(await gate(get), refused);
  });

  it('reads every page: the run is found on page 2', async () => {
    const full = Array.from({ length: PAGE }, (_, at) => named(1000 + at));
    const { get, asked } = github({
      pages: [full, [named(7)]],
      runs: [prRun(7)],
    });
    assert.deepStrictEqual(await gate(get), accepted(7));
    assert.ok(
      asked.includes(
        `repos/${REPO}/actions/artifacts?name=tested-tree-${TAG_TREE}&per_page=${PAGE}&page=2`,
      ),
    );
  });

  it('fails with the dispatch hint when no artifact names the tree', async () => {
    const { get } = github({ pages: [], runs: [] });
    assert.deepStrictEqual(await gate(get), refused);
  });

  it('tells an API failure apart from no evidence', async () => {
    for (const failing of [
      (path: string) => path.includes('/actions/artifacts'),
      (path: string) => path === `repos/${REPO}/actions/runs/7`,
      (path: string) => path.endsWith(`/jobs?filter=latest&per_page=${PAGE}`),
      (path: string) => path === `repos/${REPO}/pulls/${PR}`,
    ]) {
      const { get } = github({
        pages: [[named(7)]],
        runs: [prRun(7)],
        failing,
      });
      assert.deepStrictEqual(await gate(get), {
        ok: false,
        message: `The GitHub API did not answer 1 call(s) while looking for the full CI run of tree ${TAG_TREE} (tagged commit ${TAG_SHA}); rerun Release.`,
      });
    }
  });

  it('fails with its own message when the workflow id or the default branch is unanswered', async () => {
    for (const [failing, what] of [
      [`repos/${REPO}/actions/workflows/ci.yml`, 'the id of ci.yml'],
      [`repos/${REPO}`, 'the default branch'],
    ] as const) {
      const { get } = github({
        pages: [[named(7)]],
        runs: [prRun(7)],
        failing: (path) => path === failing,
      });
      assert.deepStrictEqual(await gate(get), {
        ok: false,
        message: `The GitHub API did not answer ${what}; rerun Release.`,
      });
    }
  });

  it('fails when the tagged commit cannot be read', async () => {
    const get: GitHubGet = async () => undefined;
    assert.deepStrictEqual(await gate(get), {
      ok: false,
      message: `The GitHub API did not answer the tree of tagged commit ${TAG_SHA}; rerun Release.`,
    });
  });
});

describe('restGet: every failure to answer is no answer', () => {
  for (const [label, answer] of [
    ['an HTTP error', async () => new Response('{}', { status: 502 })],
    [
      'a rejected fetch',
      async (): Promise<Response> => {
        throw new TypeError('fetch failed');
      },
    ],
    [
      'an answer that is no JSON',
      async () => new Response('<html>', { status: 200 }),
    ],
  ] as const) {
    it(label, async (t) => {
      t.mock.method(globalThis, 'fetch', answer);
      assert.equal(await restGet('token')('repos/owner/repo'), undefined);
    });
  }

  it('a JSON answer is returned as parsed', async (t) => {
    t.mock.method(
      globalThis,
      'fetch',
      async () => new Response('{"id":1}', { status: 200 }),
    );
    assert.deepStrictEqual(await restGet('token')('repos/owner/repo'), {
      id: 1,
    });
  });
});
