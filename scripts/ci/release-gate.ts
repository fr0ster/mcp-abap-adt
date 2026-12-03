/**
 * The release gate (release.yml, job `full-ci`): a tag is released only when
 * ci.yml ran the full matrix on the tagged commit's git tree and every cell
 * passed. The release tests nothing again; this finds that run.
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
 * The evidence is the tree the cells TESTED, not a run's head commit: a pull
 * request's run checks out GitHub's merge commit, whose tree is not the PR
 * head's. ci.yml's `merge-ready`, when it succeeds, uploads an artifact named
 * `tested-tree-<tree of the checked-out commit>`. The gate looks that name up
 * directly (no scan of runs) and, for each hit, checks the run: a ci.yml run
 * whose head is in this repository (a fork's pull request runs its own copy
 * of the workflow, so its artifacts are no evidence), concluded success, and
 * in its latest attempt all six `build-and-test (os, node)` jobs successful
 * with their `Run tests` step successful.
 *
 * Every GitHub call goes through one function (`get`), which the tests
 * inject. Its answers are network data: read by shape here, never trusted.
 */

export const CI_WORKFLOW = '.github/workflows/ci.yml';
export const OSES = [
  'ubuntu-latest',
  'macos-latest',
  'windows-latest',
] as const;
export const NODES = [22, 24] as const;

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

/** Whether a jobs answer shows all six cells passed, each with its tests. */
export function sixCellsTested(jobsAnswer: unknown): boolean {
  const tested = new Set<string>();
  for (const job of list(field(jobsAnswer, 'jobs'))) {
    if (field(job, 'conclusion') !== 'success') continue;
    const ranTests = list(field(job, 'steps')).some(
      (step) =>
        field(step, 'name') === 'Run tests' &&
        field(step, 'conclusion') === 'success',
    );
    const name = text(field(job, 'name'));
    if (ranTests && name !== undefined) tested.add(name);
  }
  return requiredJobs().every((name) => tested.has(name));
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
      message: `Could not resolve the tree of tagged commit ${sha}.`,
    };
  const artifacts = list(
    field(
      await get(
        `repos/${repository}/actions/artifacts?name=${artifactName(tree)}&per_page=100`,
      ),
      'artifacts',
    ),
  );
  for (const artifact of artifacts) {
    const runId = field(field(artifact, 'workflow_run'), 'id');
    if (typeof runId !== 'number' || !Number.isInteger(runId)) continue;
    const run = await get(`repos/${repository}/actions/runs/${runId}`);
    if (field(run, 'path') !== CI_WORKFLOW) continue;
    if (field(run, 'conclusion') !== 'success') continue;
    if (field(field(run, 'head_repository'), 'full_name') !== repository)
      continue;
    const jobs = await get(
      `repos/${repository}/actions/runs/${runId}/jobs?filter=latest&per_page=100`,
    );
    if (sixCellsTested(jobs)) return { ok: true, runId, tree };
  }
  return {
    ok: false,
    message: `No successful full CI run tested the tree ${tree} of tagged commit ${sha}. Run: gh workflow run ci.yml --ref ${refName} -f full=true — wait for all six cells to pass, then rerun Release.`,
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
  const missing = [
    'GITHUB_REPOSITORY',
    'GITHUB_SHA',
    'GITHUB_REF_NAME',
    'GH_TOKEN',
  ].filter((name) => !env[name]);
  const repository = env.GITHUB_REPOSITORY;
  const sha = env.GITHUB_SHA;
  const refName = env.GITHUB_REF_NAME;
  const token = env.GH_TOKEN;
  if (!repository || !sha || !refName || !token) {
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
      `Full CI passed for tree ${result.tree} in run ${result.runId}, matching tagged commit ${sha}.\n`,
    );
    return;
  }
  process.stdout.write(`::error::${result.message}\n`);
  process.exitCode = 1;
}
