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
 * - it is a ci.yml run that concluded success;
 * - its provenance is the tagged commit: a `pull_request` run whose head is
 *   the second parent of the tagged merge commit (the PR that was reviewed
 *   and merged into it, its workflow and code exactly that), or a
 *   `workflow_dispatch` run on the tagged commit itself. Any other event, a
 *   branch's run that was not merged, a squash or rebase merge (no second
 *   parent) are refused: dispatch full CI on the tag instead;
 * - in the attempt read, all six `build-and-test (os, node)` jobs succeeded
 *   with their `Run tests` step successful, and `merge-ready` succeeded;
 * - the run, read again after its jobs, is still that attempt and success.
 *
 * Every GitHub call goes through one function (`get`), which the tests
 * inject. Its answers are network data: read by shape here, never trusted.
 * An unanswered call is told apart from an answer that holds no evidence.
 */

export const CI_WORKFLOW = '.github/workflows/ci.yml';
export const OSES = [
  'ubuntu-latest',
  'macos-latest',
  'windows-latest',
] as const;
export const NODES = [22, 24] as const;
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

/** The six matrix job names the gate requires. */
export const requiredJobs = (): string[] =>
  OSES.flatMap((os) => NODES.map((node) => `build-and-test (${os}, ${node})`));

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

/** Whether a jobs answer shows all six cells passed with their tests, and merge-ready. */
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

/** What the gate needs of the tagged commit. */
interface Tagged {
  sha: string;
  tree: string;
  parents: string[];
}

/** Whether a run's event and head bind it to the tagged commit. */
function producedTag(run: unknown, tagged: Tagged): boolean {
  const head = text(field(run, 'head_sha'));
  if (head === undefined) return false;
  switch (field(run, 'event')) {
    case 'pull_request':
      return tagged.parents.length === 2 && tagged.parents[1] === head;
    case 'workflow_dispatch':
      return head === tagged.sha;
    default:
      return false;
  }
}

type Verdict = 'yes' | 'no' | 'unanswered';

/** One artifact's run: does it qualify, not, or did GitHub not answer. */
async function qualifies(
  repository: string,
  runId: number,
  tagged: Tagged,
  get: GitHubGet,
): Promise<Verdict> {
  const runPath = `repos/${repository}/actions/runs/${runId}`;
  const run = await get(runPath);
  if (run === undefined) return 'unanswered';
  if (field(run, 'path') !== CI_WORKFLOW) return 'no';
  if (field(run, 'conclusion') !== 'success') return 'no';
  if (!producedTag(run, tagged)) return 'no';
  const attempt = integer(field(run, 'run_attempt'));
  if (attempt === undefined) return 'no';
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

export async function releaseGate({
  repository,
  sha,
  refName,
  get,
}: GateOptions): Promise<GateResult> {
  const commit = await get(`repos/${repository}/commits/${sha}`);
  const tree = text(field(field(field(commit, 'commit'), 'tree'), 'sha'));
  if (tree === undefined)
    return {
      ok: false,
      message: `The GitHub API did not answer the tree of tagged commit ${sha}; rerun Release.`,
    };
  const parents = list(field(commit, 'parents')).map(
    (parent) => text(field(parent, 'sha')) ?? '',
  );
  const tagged: Tagged = { sha, tree, parents };
  const name = artifactName(tree);
  let unanswered = 0;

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
      const verdict = await qualifies(repository, runId, tagged, get);
      if (verdict === 'yes') return { ok: true, runId, tree };
      if (verdict === 'unanswered') unanswered++;
    }
    if (artifacts.length < PAGE) break;
  }

  if (unanswered > 0)
    return {
      ok: false,
      message: `The GitHub API did not answer ${unanswered} call(s) while looking for the full CI run of tree ${tree} (tagged commit ${sha}); rerun Release.`,
    };
  return {
    ok: false,
    message: `No successful full CI run of the merged pull request, or of a dispatch on the tag, tested the tree ${tree} of tagged commit ${sha}. Run: gh workflow run ci.yml --ref ${refName} -f full=true — wait for all six cells to pass, then rerun Release.`,
  };
}

/** GitHub's REST API with the job's token. */
export const restGet =
  (token: string): GitHubGet =>
  async (path) => {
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
