/**
 * The release gate (release.yml, job `full-ci`): a tag is released only when
 * ci.yml ran the full matrix on the tagged commit's git tree, every cell and
 * merge-ready passed, and the run is the reviewed, merged producer of the
 * tagged commit. The release runs no tests; this finds that run.
 *
 * Run by Node itself (type stripping, Node 24), with the job's environment:
 *
 *   GITHUB_REPOSITORY=<owner/repo> GITHUB_SHA=<tagged commit> \
 *   GITHUB_REF_NAME=v<version> GH_TOKEN=<token> \
 *   node -e "import('./scripts/ci/release-gate.ts').then((gate) => gate.main())"
 *
 * Type-checked by `npm run test:check`; `src/__tests__/unit/ci/releaseGate.test.ts`
 * runs it against answers of a mocked GitHub.
 *
 * The evidence is the tree the cells TESTED: ci.yml's `merge-ready`, when it
 * succeeds, uploads an artifact named `tested-tree-<tree of the checked-out
 * commit>` (for a pull request, GitHub's merge commit, not the PR head). The
 * gate looks that name up directly — every page, expired artifacts skipped —
 * and accepts a hit's run only when all of these hold:
 * - it is a run of ci.yml (by workflow id) that concluded success;
 * - its provenance is the tagged commit: a `pull_request` run of the PR
 *   merged into the tag — its head the tagged merge's second parent, and a
 *   PR into the default branch merged with the tag as its merge commit and
 *   that head as its head (the PR that was reviewed and merged, its workflow
 *   and code exactly that) — or a `workflow_dispatch` run on the tagged
 *   commit itself. Any other event, a branch's run that was not merged, a
 *   stacked PR into another base, a squash or rebase merge (no second
 *   parent) are refused: dispatch full CI on the tag instead;
 * - in the attempt read, all four `build-and-test (os, node)` cells (CELLS)
 *   succeeded with their `Run tests` step successful, and `merge-ready`
 *   succeeded (which ci.yml lets succeed only when release-checks and
 *   meaning-vectors did too);
 * - the run, read again after its jobs, is still that attempt and success.
 *
 * Every GitHub call goes through one function (`get`), which the tests
 * inject. Its answers are network data: read by shape here, never trusted.
 * An unanswered call is told apart from an answer that holds no evidence.
 */

/**
 * ci.yml's full-run cells: every OS on the lowest supported Node (what
 * differs between operating systems), and Linux on each supported Node
 * (what differs between Node versions).
 */
export const CELLS = [
  { os: 'ubuntu-latest', node: 22 },
  { os: 'ubuntu-latest', node: 24 },
  { os: 'macos-latest', node: 22 },
  { os: 'windows-latest', node: 22 },
] as const;
export const MERGE_READY = 'merge-ready';
export const PAGE = 100;

/** A GitHub REST GET: the parsed JSON answer, or undefined when it failed. */
export type GitHubGet = (path: string) => Promise<unknown>;

export type GateResult =
  | { ok: true; runId: number; tree: string }
  | { ok: false; message: string };

export interface GateOptions {
  repository: string;
  sha: string;
  refName: string;
  get: GitHubGet;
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

/** What the gate knows of the tagged commit and the repository. */
interface Context {
  repository: string;
  sha: string;
  tree: string;
  parents: string[];
  /** ci.yml's workflow id, from GET actions/workflows/ci.yml. */
  workflowId: number;
  defaultBranch: string;
  /** Numbers of the PRs GitHub associates with the tagged commit (each read in full later). */
  associated: number[];
}

type Verdict = 'yes' | 'no' | 'unanswered';

/**
 * Whether a pull_request run is the run of the PR merged into the tagged
 * commit. Its head must be the merge's second parent, and a PR into the
 * default branch must be merged with the tagged commit as its merge commit
 * and the run's head as its head. A run's own `pull_requests` is empty once
 * the PR is merged (measured on this repository, 2026-12-03), so the
 * candidates are those and the PRs GitHub associates with the tagged commit
 * (GET commits/{sha}/pulls); each is read and checked in full.
 */
async function mergedPullRequest(
  run: unknown,
  head: string,
  context: Context,
  get: GitHubGet,
): Promise<Verdict> {
  if (context.parents.length !== 2 || context.parents[1] !== head) return 'no';
  const candidates = new Set(context.associated);
  for (const pr of list(field(run, 'pull_requests'))) {
    const number = integer(field(pr, 'number'));
    if (number !== undefined) candidates.add(number);
  }
  let unanswered = false;
  for (const number of candidates) {
    const pr = await get(`repos/${context.repository}/pulls/${number}`);
    if (pr === undefined) {
      unanswered = true;
      continue;
    }
    if (
      field(pr, 'merged') === true &&
      field(pr, 'merge_commit_sha') === context.sha &&
      field(field(pr, 'head'), 'sha') === head &&
      field(field(pr, 'base'), 'ref') === context.defaultBranch
    )
      return 'yes';
  }
  return unanswered ? 'unanswered' : 'no';
}

/** Whether a run's event and head bind it to the tagged commit. */
async function producedTag(
  run: unknown,
  context: Context,
  get: GitHubGet,
): Promise<Verdict> {
  const head = text(field(run, 'head_sha'));
  if (head === undefined) return 'no';
  switch (field(run, 'event')) {
    case 'pull_request':
      return mergedPullRequest(run, head, context, get);
    case 'workflow_dispatch':
      return head === context.sha ? 'yes' : 'no';
    default:
      return 'no';
  }
}

/** One artifact's run: does it qualify, not, or did GitHub not answer. */
async function qualifies(
  runId: number,
  context: Context,
  get: GitHubGet,
): Promise<Verdict> {
  const runPath = `repos/${context.repository}/actions/runs/${runId}`;
  const run = await get(runPath);
  if (run === undefined) return 'unanswered';
  if (integer(field(run, 'workflow_id')) !== context.workflowId) return 'no';
  if (field(run, 'conclusion') !== 'success') return 'no';
  const attempt = integer(field(run, 'run_attempt'));
  if (attempt === undefined) return 'no';
  const produced = await producedTag(run, context, get);
  if (produced !== 'yes') return produced;
  // filter=latest: the jobs of the latest attempt. Should GitHub leave out a
  // job a partial rerun inherited, a cell is missing and the gate fails
  // closed (dispatch full CI on the tag).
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

export async function releaseGate({
  repository,
  sha,
  refName,
  get,
}: GateOptions): Promise<GateResult> {
  const commit = await get(`repos/${repository}/commits/${sha}`);
  const tree = text(field(field(field(commit, 'commit'), 'tree'), 'sha'));
  if (tree === undefined)
    return unansweredMessage(`the tree of tagged commit ${sha}`);
  const parents = list(field(commit, 'parents')).map(
    (parent) => text(field(parent, 'sha')) ?? '',
  );
  const workflowId = integer(
    field(await get(`repos/${repository}/actions/workflows/ci.yml`), 'id'),
  );
  if (workflowId === undefined) return unansweredMessage('the id of ci.yml');
  const defaultBranch = text(
    field(await get(`repos/${repository}`), 'default_branch'),
  );
  if (defaultBranch === undefined)
    return unansweredMessage('the default branch');
  let unanswered = 0;
  const pulls = await get(`repos/${repository}/commits/${sha}/pulls`);
  if (pulls === undefined) unanswered++;
  const associated = list(pulls).flatMap((pr) => {
    const number = integer(field(pr, 'number'));
    return number === undefined ? [] : [number];
  });
  const context: Context = {
    repository,
    sha,
    tree,
    parents,
    workflowId,
    defaultBranch,
    associated,
  };
  const name = artifactName(tree);

  for (let page = 1; ; page++) {
    const answer = await get(
      `repos/${repository}/actions/artifacts?name=${name}&per_page=${PAGE}&page=${page}`,
    );
    if (answer === undefined) {
      unanswered++;
      break;
    }
    const artifacts = list(field(answer, 'artifacts'));
    for (const artifact of artifacts) {
      if (field(artifact, 'expired') === true) continue;
      if (field(artifact, 'name') !== name) continue;
      const runId = integer(field(field(artifact, 'workflow_run'), 'id'));
      if (runId === undefined) continue;
      const verdict = await qualifies(runId, context, get);
      if (verdict === 'yes') return { ok: true, runId, tree };
      if (verdict === 'unanswered') unanswered++;
    }
    if (artifacts.length < PAGE) break;
  }

  if (unanswered > 0)
    return unansweredMessage(
      `${unanswered} call(s) while looking for the full CI run of tree ${tree} (tagged commit ${sha})`,
    );
  return {
    ok: false,
    message: `No successful full CI run of the pull request merged into the tag, or of a dispatch on the tag, tested the tree ${tree} of tagged commit ${sha}. Run: gh workflow run ci.yml --ref ${refName} -f full=true — wait for all four cells to pass, then rerun Release.`,
  };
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

/** The job's entry: reads its environment, prints the verdict, sets the exit code. */
export async function main(): Promise<void> {
  const env = process.env;
  const repository = env.GITHUB_REPOSITORY;
  const sha = env.GITHUB_SHA;
  const refName = env.GITHUB_REF_NAME;
  const token = env.GH_TOKEN;
  if (!repository || !sha || !refName || !token) {
    const missing = [
      'GITHUB_REPOSITORY',
      'GITHUB_SHA',
      'GITHUB_REF_NAME',
      'GH_TOKEN',
    ].filter((name) => !env[name]);
    process.stdout.write(`::error::Not set: ${missing.join(', ')}.\n`);
    process.exitCode = 1;
    return;
  }
  const result = await releaseGate({
    repository,
    sha,
    refName,
    get: restGet(token),
  });
  if (result.ok) {
    process.stdout.write(
      `Full CI passed for tree ${result.tree} in run ${result.runId}, the producer of tagged commit ${sha}.\n`,
    );
    return;
  }
  process.stdout.write(`::error::${result.message}\n`);
  process.exitCode = 1;
}
