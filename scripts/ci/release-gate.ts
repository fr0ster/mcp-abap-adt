/**
 * The release gate (release.yml, job `provenance`): the release retests no
 * code — main changes only through checked merges — so this checks the
 * tag's provenance (release.yml's other job is a fresh dependency advisory
 * audit; no code is retested). A tag is released when all of these hold:
 *
 * - the tagged commit is on the default branch's first-parent history (it
 *   is a commit main itself made, not one merely reachable from it);
 * - it is a two-parent merge, the merge commit of a merged pull request from
 *   this repository into the default branch (`merge_commit_sha` the tag), and
 *   that PR's head is the tag's second parent;
 * - that head has a successful ci.yml `pull_request` run (by workflow id;
 *   run.head_sha is the PR head) in whose latest attempt all four
 *   `build-and-test (os, node)` cells (CELLS) succeeded with their
 *   `Run tests` step successful (the whole unit suite on Ubuntu / Node 22,
 *   its platform part, `npm run test:platform`, on the other three) and
 *   `merge-ready` succeeded, which carries
 *   the artifact `tested-tree-<tree of the tag>` — merge-ready names it
 *   after the tree of the merge commit the cells tested, so the run tested
 *   exactly what the tag holds — and which, read again after its jobs, is
 *   still that attempt and success.
 *
 * A squash or rebase merge (no second parent), a tag on a branch, a PR from
 * a fork or into another base, a run of another event or another head, or a
 * run that tested another tree is refused.
 *
 * Run by Node itself (type stripping, Node 24), with the job's environment
 * and a full clone (fetch-depth 0, for the first-parent history):
 *
 *   GITHUB_REPOSITORY=<owner/repo> GITHUB_SHA=<tagged commit> GH_TOKEN=<token> \
 *   node -e "import('./scripts/ci/release-gate.ts').then((gate) => gate.main())"
 *
 * Type-checked by `npm run test:check`; `src/__tests__/unit/ci/releaseGate.test.ts`
 * runs it against answers of a mocked GitHub and a given first-parent fact.
 *
 * Every GitHub call goes through one function (`get`), which the tests
 * inject. Its answers are network data: read by shape here, never trusted.
 * An unanswered call is told apart from an answer that holds no evidence.
 */

import { execFileSync } from 'node:child_process';

/**
 * ci.yml's cells: every OS on the lowest supported Node (what differs
 * between operating systems), and Linux on each supported Node (what
 * differs between Node versions). `testScript` is the npm script the cell's
 * `Run tests` step runs (ci.yml's matrix `test-script`): the whole unit
 * suite (`test`) once, on Ubuntu / Node 22; its platform part
 * (`test:platform`) on the other three. The gate requires a successful
 * `Run tests` of every cell, whichever script it ran.
 */
export const CELLS = [
  { os: 'ubuntu-latest', node: 22, testScript: 'test' },
  { os: 'ubuntu-latest', node: 24, testScript: 'test:platform' },
  { os: 'macos-latest', node: 22, testScript: 'test:platform' },
  { os: 'windows-latest', node: 22, testScript: 'test:platform' },
] as const;
export const MERGE_READY = 'merge-ready';
export const PAGE = 100;

/** A GitHub REST GET: the parsed JSON answer, or undefined when it failed. */
export type GitHubGet = (path: string) => Promise<unknown>;

/**
 * Whether `sha` is on `branch`'s first-parent history; undefined when it
 * cannot be told (git failed).
 */
export type FirstParent = (
  branch: string,
  sha: string,
) => Promise<boolean | undefined>;

export type GateResult =
  | { ok: true; pr: number; runId: number; tree: string }
  | { ok: false; message: string };

export interface GateOptions {
  repository: string;
  sha: string;
  get: GitHubGet;
  firstParent: FirstParent;
}

export const artifactName = (tree: string): string => `tested-tree-${tree}`;

/** The four cell job names the gate requires. */
export const requiredJobs = (): string[] =>
  CELLS.map(({ os, node }) => `build-and-test (${os}, ${node})`);

/** A property of a value from the network, or undefined. */
function field(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  return Object.getOwnPropertyDescriptor(value, key)?.value;
}

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

const integer = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) ? value : undefined;

/** Whether a jobs answer shows all four cells passed with their tests, and merge-ready. */
export function jobsPassed(jobsAnswer: unknown): boolean {
  const tested = new Set<string>();
  let mergeReady = false;
  for (const job of list(field(jobsAnswer, 'jobs'))) {
    if (field(job, 'conclusion') !== 'success') continue;
    const name = text(field(job, 'name'));
    if (name === MERGE_READY) mergeReady = true;
    const ranTests = list(field(job, 'steps')).some(
      (step) =>
        field(step, 'name') === 'Run tests' &&
        field(step, 'conclusion') === 'success',
    );
    if (ranTests && name !== undefined) tested.add(name);
  }
  return mergeReady && requiredJobs().every((name) => tested.has(name));
}

type Verdict = 'yes' | 'no' | 'unanswered';

/** What the gate knows of the tagged commit and the repository. */
interface Context {
  repository: string;
  tree: string;
  workflowId: number;
}

/** One ci.yml run of the PR head: does it carry merge-ready on the tag's tree. */
async function runQualifies(
  run: unknown,
  head: string,
  context: Context,
  get: GitHubGet,
): Promise<Verdict> {
  const runId = integer(field(run, 'id'));
  if (runId === undefined) return 'no';
  if (integer(field(run, 'workflow_id')) !== context.workflowId) return 'no';
  if (field(run, 'event') !== 'pull_request') return 'no';
  if (field(run, 'head_sha') !== head) return 'no';
  if (field(run, 'conclusion') !== 'success') return 'no';
  const attempt = integer(field(run, 'run_attempt'));
  if (attempt === undefined) return 'no';
  const runPath = `repos/${context.repository}/actions/runs/${runId}`;
  const name = artifactName(context.tree);
  const artifacts = await get(
    `${runPath}/artifacts?name=${name}&per_page=${PAGE}`,
  );
  if (artifacts === undefined) return 'unanswered';
  const tested = list(field(artifacts, 'artifacts')).some(
    (artifact) =>
      field(artifact, 'name') === name && field(artifact, 'expired') !== true,
  );
  if (!tested) return 'no';
  // filter=latest: the jobs of the latest attempt. Should GitHub leave out a
  // job a partial rerun inherited, a cell is missing and the gate fails
  // closed.
  const jobs = await get(`${runPath}/jobs?filter=latest&per_page=${PAGE}`);
  if (jobs === undefined) return 'unanswered';
  if (!jobsPassed(jobs)) return 'no';
  // The jobs read belong to the attempt read only if no rerun began since.
  const again = await get(runPath);
  if (again === undefined) return 'unanswered';
  if (integer(field(again, 'run_attempt')) !== attempt) return 'no';
  if (field(again, 'conclusion') !== 'success') return 'no';
  return 'yes';
}

const unansweredMessage = (what: string): GateResult => ({
  ok: false,
  message: `The GitHub API did not answer ${what}; rerun Release.`,
});

const refusedMessage = (message: string): GateResult => ({
  ok: false,
  message: `${message} Tag only the merge commit GitHub made when it merged a pull request after \`npm run pr:merge -- <n>\` (docs/deployment/RELEASE.md).`,
});

export async function releaseGate({
  repository,
  sha,
  get,
  firstParent,
}: GateOptions): Promise<GateResult> {
  const commit = await get(`repos/${repository}/commits/${sha}`);
  const tree = text(field(field(field(commit, 'commit'), 'tree'), 'sha'));
  if (tree === undefined)
    return unansweredMessage(`the tree of tagged commit ${sha}`);
  const parents = list(field(commit, 'parents')).map(
    (parent) => text(field(parent, 'sha')) ?? '',
  );
  const defaultBranch = text(
    field(await get(`repos/${repository}`), 'default_branch'),
  );
  if (defaultBranch === undefined)
    return unansweredMessage('the default branch');
  const onMain = await firstParent(defaultBranch, sha);
  if (onMain === undefined)
    return {
      ok: false,
      message: `git could not read the first-parent history of ${defaultBranch}; rerun Release.`,
    };
  if (!onMain)
    return refusedMessage(
      `Tagged commit ${sha} is not on ${defaultBranch}'s first-parent history.`,
    );
  const head = parents[1];
  if (parents.length !== 2 || head === undefined)
    return refusedMessage(
      `Tagged commit ${sha} is no two-parent merge (${parents.length} parent(s)): a squash or rebase merge is not a checked merge.`,
    );
  const workflowId = integer(
    field(await get(`repos/${repository}/actions/workflows/ci.yml`), 'id'),
  );
  if (workflowId === undefined) return unansweredMessage('the id of ci.yml');
  const context: Context = { repository, tree, workflowId };

  const pulls = await get(`repos/${repository}/commits/${sha}/pulls`);
  if (pulls === undefined)
    return unansweredMessage(`the pull requests of tagged commit ${sha}`);
  let unanswered = 0;
  let merged: number | undefined;
  for (const candidate of list(pulls)) {
    const number = integer(field(candidate, 'number'));
    if (number === undefined) continue;
    const pr = await get(`repos/${repository}/pulls/${number}`);
    if (pr === undefined) {
      unanswered++;
      continue;
    }
    if (
      field(pr, 'merged') === true &&
      field(pr, 'merge_commit_sha') === sha &&
      field(field(pr, 'head'), 'sha') === head &&
      field(field(field(pr, 'head'), 'repo'), 'full_name') === repository &&
      field(field(pr, 'base'), 'ref') === defaultBranch
    ) {
      merged = number;
      break;
    }
  }
  if (merged === undefined)
    return unanswered > 0
      ? unansweredMessage(
          `${unanswered} pull request(s) of tagged commit ${sha}`,
        )
      : refusedMessage(
          `Tagged commit ${sha} is not the merge commit of a pull request from ${repository} into ${defaultBranch} merged with head ${head}.`,
        );

  for (let page = 1; ; page++) {
    const answer = await get(
      `repos/${repository}/actions/workflows/${workflowId}/runs?event=pull_request&head_sha=${head}&per_page=${PAGE}&page=${page}`,
    );
    if (answer === undefined) {
      unanswered++;
      break;
    }
    const runs = list(field(answer, 'workflow_runs'));
    for (const run of runs) {
      const verdict = await runQualifies(run, head, context, get);
      if (verdict === 'yes') {
        const runId = integer(field(run, 'id')) ?? 0;
        return { ok: true, pr: merged, runId, tree };
      }
      if (verdict === 'unanswered') unanswered++;
    }
    if (runs.length < PAGE) break;
  }
  if (unanswered > 0)
    return unansweredMessage(
      `${unanswered} call(s) while looking for the merge-ready run of PR #${merged} at ${head} (tree ${tree})`,
    );
  return refusedMessage(
    `PR #${merged}'s head ${head} has no successful ci.yml pull_request run whose four cells and merge-ready passed on the tag's tree ${tree}.`,
  );
}

/**
 * GitHub's REST API with the job's token. An HTTP error, a rejected fetch
 * and an answer that is no JSON are alike: no answer.
 */
export const restGet =
  (token: string): GitHubGet =>
  async (path) => {
    try {
      const response = await fetch(`https://api.github.com/${path}`, {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
        },
      });
      if (!response.ok) return undefined;
      const answer: unknown = await response.json();
      return answer;
    } catch {
      return undefined;
    }
  };

/** The checkout's git: is `sha` on origin/<branch>'s first-parent history. */
export const gitFirstParent: FirstParent = async (branch, sha) => {
  try {
    const history = execFileSync(
      'git',
      ['rev-list', '--first-parent', `refs/remotes/origin/${branch}`],
      { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
    );
    return history.split('\n').includes(sha);
  } catch {
    return undefined;
  }
};

/** The job's entry: reads its environment, prints the verdict, sets the exit code. */
export async function main(): Promise<void> {
  const env = process.env;
  const repository = env.GITHUB_REPOSITORY;
  const sha = env.GITHUB_SHA;
  const token = env.GH_TOKEN;
  if (!repository || !sha || !token) {
    const missing = ['GITHUB_REPOSITORY', 'GITHUB_SHA', 'GH_TOKEN'].filter(
      (name) => !env[name],
    );
    process.stdout.write(`::error::Not set: ${missing.join(', ')}.\n`);
    process.exitCode = 1;
    return;
  }
  const result = await releaseGate({
    repository,
    sha,
    get: restGet(token),
    firstParent: gitFirstParent,
  });
  if (result.ok) {
    process.stdout.write(
      `Tagged commit ${sha} is the merge of PR #${result.pr}, whose head passed merge-ready on tree ${result.tree} in run ${result.runId}.\n`,
    );
    return;
  }
  process.stdout.write(`::error::${result.message}\n`);
  process.exitCode = 1;
}
