/**
 * scripts/ci/release-gate.ts: the release tests nothing; the gate checks the
 * tag's provenance. It accepts a tag only when the tagged commit is on main's
 * first-parent history, is the two-parent merge commit of a merged PR from
 * this repository into main whose head is the tag's second parent, and that
 * head has a successful ci.yml pull_request run — four cells with their tests
 * (the whole unit suite on Ubuntu / Node 22, its platform part on the other
 * three; a successful Run tests in each) and merge-ready, an attempt that did not change while it was read — whose
 * artifact names the tag's tree. A mocked GitHub answers; nothing reaches
 * the network.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CELLS,
  type FirstParent,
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
  mergeReady(),
];

interface Run {
  id: number;
  event: string;
  headSha: string;
  workflowId: number;
  conclusion: string;
  attempt: number;
  /** The run_attempt a later read answers: a rerun began meanwhile. */
  attemptLater?: number;
  jobs: Job[];
  /** The trees its tested-tree artifacts name; expired ones marked. */
  trees: { tree: string; expired?: boolean }[];
}

const prRun = (id: number, over: Partial<Run> = {}): Run => ({
  id,
  event: 'pull_request',
  headSha: PR_HEAD,
  workflowId: CI_ID,
  conclusion: 'success',
  attempt: 1,
  jobs: allPassed(),
  trees: [{ tree: TAG_TREE }],
  ...over,
});

interface PullRequest {
  number: number;
  base: string;
  merged: boolean;
  mergeCommit: string | null;
  head: string;
  headRepo: string;
}

/** The PR merged into the tag: from this repository into main, its merge commit the tag. */
const merged = (over: Partial<PullRequest> = {}): PullRequest => ({
  number: PR,
  base: 'main',
  merged: true,
  mergeCommit: TAG_SHA,
  head: PR_HEAD,
  headRepo: REPO,
  ...over,
});

interface World {
  parents?: string[];
  /** The PRs GitHub lists for the tagged commit. */
  pulls?: PullRequest[];
  /** Pages of ci.yml runs GitHub answers for the head asked. */
  pages?: Run[][];
  /** Whether the tag is on main's first-parent history. */
  onMain?: boolean | undefined;
  /** Paths GitHub does not answer. */
  failing?: (path: string) => boolean;
}

function github(world: World) {
  const asked: string[] = [];
  const runReads = new Map<number, number>();
  const pages = world.pages ?? [[prRun(7)]];
  const runs = pages.flat();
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
      return pulls.map((pr) => ({ number: pr.number }));
    for (const pr of pulls)
      if (path === `repos/${REPO}/pulls/${pr.number}`)
        return {
          number: pr.number,
          merged: pr.merged,
          merge_commit_sha: pr.mergeCommit,
          head: { sha: pr.head, repo: { full_name: pr.headRepo } },
          base: { ref: pr.base },
        };
    const listing = `repos/${REPO}/actions/workflows/${CI_ID}/runs?`;
    if (path.startsWith(listing)) {
      const query = new URLSearchParams(path.slice(listing.length));
      const page = Number(query.get('page'));
      return {
        workflow_runs: (pages[page - 1] ?? []).map((run) => ({
          id: run.id,
          event: run.event,
          head_sha: run.headSha,
          workflow_id: run.workflowId,
          conclusion: run.conclusion,
          run_attempt: run.attempt,
        })),
      };
    }
    for (const run of runs) {
      const runPath = `repos/${REPO}/actions/runs/${run.id}`;
      if (path === runPath) {
        const reads = (runReads.get(run.id) ?? 0) + 1;
        runReads.set(run.id, reads);
        return {
          id: run.id,
          event: run.event,
          head_sha: run.headSha,
          workflow_id: run.workflowId,
          conclusion: run.conclusion,
          run_attempt: run.attemptLater ?? run.attempt,
        };
      }
      if (path.startsWith(`${runPath}/artifacts?`)) {
        const asks = new URLSearchParams(path.slice(path.indexOf('?') + 1)).get(
          'name',
        );
        return {
          artifacts: run.trees
            .map(({ tree, expired }) => ({
              name: `tested-tree-${tree}`,
              expired: expired ?? false,
            }))
            .filter((artifact) => artifact.name === asks),
        };
      }
      if (path === `${runPath}/jobs?filter=latest&per_page=${PAGE}`)
        return { total_count: run.jobs.length, jobs: run.jobs };
    }
    return undefined;
  };
  const branches: string[] = [];
  const firstParent: FirstParent = async (branch, sha) => {
    branches.push(`${branch} ${sha}`);
    return 'onMain' in world ? world.onMain : true;
  };
  return { get, firstParent, asked, branches };
}

const gate = (world: World) => {
  const { get, firstParent } = github(world);
  return releaseGate({ repository: REPO, sha: TAG_SHA, get, firstParent });
};

const HINT =
  ' Tag only the merge commit GitHub made when it merged a pull request after `npm run pr:merge -- <n>` (docs/deployment/RELEASE.md).';

const noRun = {
  ok: false,
  message: `PR #${PR}'s head ${PR_HEAD} has no successful ci.yml pull_request run whose four cells and merge-ready passed on the tag's tree ${TAG_TREE}.${HINT}`,
} as const;

const noPr = {
  ok: false,
  message: `Tagged commit ${TAG_SHA} is not the merge commit of a pull request from ${REPO} into main merged with head ${PR_HEAD}.${HINT}`,
} as const;

const accepted = (runId: number) =>
  ({ ok: true, pr: PR, runId, tree: TAG_TREE }) as const;

/** All jobs passed, but the one at `index` replaced (or removed). */
const replaced = (index: number, job: Job | undefined): Job[] => {
  const jobs = allPassed();
  return job === undefined
    ? jobs.filter((_, at) => at !== index)
    : jobs.map((each, at) => (at === index ? job : each));
};

describe('the release gate: the tag is a checked merge on main', () => {
  it("passes the merged PR's merge commit whose head passed merge-ready on the tag's tree", async () => {
    const { get, firstParent, asked, branches } = github({});
    assert.deepStrictEqual(
      await releaseGate({ repository: REPO, sha: TAG_SHA, get, firstParent }),
      accepted(7),
    );
    assert.deepStrictEqual(branches, [`main ${TAG_SHA}`]);
    assert.ok(
      asked.includes(
        `repos/${REPO}/actions/workflows/${CI_ID}/runs?event=pull_request&head_sha=${PR_HEAD}&per_page=${PAGE}&page=1`,
      ),
    );
    assert.ok(
      asked.includes(
        `repos/${REPO}/actions/runs/7/artifacts?name=tested-tree-${TAG_TREE}&per_page=${PAGE}`,
      ),
    );
  });

  it("fails when the tag is not on main's first-parent history, or git cannot tell", async () => {
    assert.deepStrictEqual(await gate({ onMain: false }), {
      ok: false,
      message: `Tagged commit ${TAG_SHA} is not on main's first-parent history.${HINT}`,
    });
    assert.deepStrictEqual(await gate({ onMain: undefined }), {
      ok: false,
      message:
        'git could not read the first-parent history of main; rerun Release.',
    });
  });

  it('fails when the tagged commit is no two-parent merge (squash, rebase, octopus)', async () => {
    for (const parents of [[PR_HEAD], [BASE, 'third', PR_HEAD]])
      assert.deepStrictEqual(
        await gate({ parents }),
        {
          ok: false,
          message: `Tagged commit ${TAG_SHA} is no two-parent merge (${parents.length} parent(s)): a squash or rebase merge is not a checked merge.${HINT}`,
        },
        parents.join(),
      );
  });

  it('fails when the PR is not merged, or its merge commit or head is another', async () => {
    for (const pr of [
      merged({ merged: false, mergeCommit: null }),
      // An open PR's merge_commit_sha is GitHub's test merge: not merged.
      merged({ merged: false }),
      merged({ mergeCommit: 'another-merge' }),
      merged({ head: 'a-later-head' }),
    ])
      assert.deepStrictEqual(await gate({ pulls: [pr] }), noPr);
  });

  it('fails when the PR is into another base (stacked) or from another repository (a fork)', async () => {
    for (const pr of [
      merged({ base: 'feature' }),
      merged({ headRepo: 'someone/fork' }),
    ])
      assert.deepStrictEqual(await gate({ pulls: [pr] }), noPr);
  });

  it('fails when GitHub lists no PR for the tag', async () => {
    assert.deepStrictEqual(await gate({ pulls: [] }), noPr);
  });

  it('passes on the merged PR among others listed for the tag', async () => {
    assert.deepStrictEqual(
      await gate({
        pulls: [merged({ number: 500, base: 'feature' }), merged()],
      }),
      accepted(7),
    );
  });
});

describe("the release gate: the head's ci.yml run", () => {
  it('fails on a run of another event, another head, another workflow, or one not successful', async () => {
    for (const over of [
      { event: 'pull_request_target' },
      { event: 'workflow_dispatch' },
      { event: 'push' },
      { headSha: 'another-head' },
      { workflowId: 1234 },
      { conclusion: 'failure' },
    ])
      assert.deepStrictEqual(
        await gate({ pages: [[prRun(7, over)]] }),
        noRun,
        JSON.stringify(over),
      );
  });

  it('fails when the run tested another tree, or its artifact expired', async () => {
    for (const trees of [
      [{ tree: OTHER_TREE }],
      [],
      [{ tree: TAG_TREE, expired: true }],
    ])
      assert.deepStrictEqual(
        await gate({ pages: [[prRun(7, { trees })]] }),
        noRun,
        JSON.stringify(trees),
      );
  });

  it('fails when the head has no run', async () => {
    assert.deepStrictEqual(await gate({ pages: [] }), noRun);
  });

  it('passes on a later run of the same head when an earlier one does not qualify', async () => {
    assert.deepStrictEqual(
      await gate({
        pages: [[prRun(6, { conclusion: 'failure' }), prRun(7)]],
      }),
      accepted(7),
    );
  });

  it('reads every page of runs: the run is found on page 2', async () => {
    const full = Array.from({ length: PAGE }, (_, at) =>
      prRun(1000 + at, { conclusion: 'failure' }),
    );
    assert.deepStrictEqual(
      await gate({ pages: [full, [prRun(7)]] }),
      accepted(7),
    );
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
    for (let index = 0; index < requiredJobs().length; index++)
      assert.deepStrictEqual(
        await gate({
          pages: [[prRun(7, { jobs: replaced(index, undefined) })]],
        }),
        noRun,
        String(index),
      );
  });

  it('the whole unit suite runs once, on Ubuntu / Node 22; the platform part on the other three', () => {
    assert.deepStrictEqual(
      CELLS.map(({ os, node, testScript }) => [os, node, testScript]),
      [
        ['ubuntu-latest', 22, 'test'],
        ['ubuntu-latest', 24, 'test:platform'],
        ['macos-latest', 22, 'test:platform'],
        ['windows-latest', 22, 'test:platform'],
      ],
    );
  });

  /** A successful cell whose Run tests step ended `conclusion`, or has none. */
  const withRunTests = (name: string, conclusion: string | undefined): Job => ({
    name,
    conclusion: 'success',
    steps: [
      { name: 'Checkout code', conclusion: 'success' },
      ...(conclusion === undefined ? [] : [{ name: 'Run tests', conclusion }]),
      { name: 'Run install tests', conclusion: 'success' },
    ],
  });

  // Every cell, the platform-part cells too: each one's Run tests gates.
  for (const [cellIndex, cellName] of requiredJobs().entries()) {
    const cases: [string, Job][] = [
      ['skipped', cell(cellName, 'skipped')],
      ['failed', cell(cellName, 'failure')],
      ['cancelled', cell(cellName, 'cancelled')],
      ['successful with Run tests skipped', withRunTests(cellName, 'skipped')],
      ['successful with Run tests failed', withRunTests(cellName, 'failure')],
      [
        'successful without a Run tests step',
        withRunTests(cellName, undefined),
      ],
    ];
    for (const [label, job] of cases) {
      it(`fails when ${cellName} is ${label}`, async () => {
        assert.deepStrictEqual(
          await gate({
            pages: [[prRun(7, { jobs: replaced(cellIndex, job) })]],
          }),
          noRun,
        );
      });
    }
  }

  it('fails when merge-ready did not succeed, or is missing', async () => {
    const last = allPassed().length - 1;
    for (const job of [mergeReady('failure'), undefined])
      assert.deepStrictEqual(
        await gate({ pages: [[prRun(7, { jobs: replaced(last, job) })]] }),
        noRun,
      );
  });

  it('passes on a partial rerun whose latest attempt has all four successful', async () => {
    const { get, firstParent, asked } = github({
      pages: [[prRun(8, { attempt: 2 })]],
    });
    assert.deepStrictEqual(
      await releaseGate({ repository: REPO, sha: TAG_SHA, get, firstParent }),
      accepted(8),
    );
    assert.ok(
      asked.includes(
        `repos/${REPO}/actions/runs/8/jobs?filter=latest&per_page=${PAGE}`,
      ),
    );
    assert.ok(asked.includes(`repos/${REPO}/actions/runs/8`));
  });

  it('fails when the attempt changed while it was verified', async () => {
    assert.deepStrictEqual(
      await gate({ pages: [[prRun(8, { attempt: 2, attemptLater: 3 })]] }),
      noRun,
    );
  });
});

describe('the release gate: an unanswered call is not a refusal', () => {
  it('tells an API failure apart from no evidence', async () => {
    for (const failing of [
      (path: string) => path.includes('/runs?event=pull_request'),
      (path: string) => path.includes('/artifacts?'),
      (path: string) => path === `repos/${REPO}/actions/runs/7`,
      (path: string) => path.endsWith(`/jobs?filter=latest&per_page=${PAGE}`),
    ])
      assert.deepStrictEqual(await gate({ failing }), {
        ok: false,
        message: `The GitHub API did not answer 1 call(s) while looking for the merge-ready run of PR #${PR} at ${PR_HEAD} (tree ${TAG_TREE}); rerun Release.`,
      });
  });

  it('fails with its own message for each unanswered fact', async () => {
    for (const [failing, what] of [
      [
        `repos/${REPO}/commits/${TAG_SHA}`,
        `the tree of tagged commit ${TAG_SHA}`,
      ],
      [`repos/${REPO}`, 'the default branch'],
      [`repos/${REPO}/actions/workflows/ci.yml`, 'the id of ci.yml'],
      [
        `repos/${REPO}/commits/${TAG_SHA}/pulls`,
        `the pull requests of tagged commit ${TAG_SHA}`,
      ],
      [
        `repos/${REPO}/pulls/${PR}`,
        `1 pull request(s) of tagged commit ${TAG_SHA}`,
      ],
    ] as const)
      assert.deepStrictEqual(
        await gate({ failing: (path) => path === failing }),
        {
          ok: false,
          message: `The GitHub API did not answer ${what}; rerun Release.`,
        },
        failing,
      );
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
