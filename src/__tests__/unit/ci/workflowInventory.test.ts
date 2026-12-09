/**
 * The pipelines check every package of the release, and only those.
 *
 * `ci.yml` names the packages by hand in four places: the
 * `npm pack` lists (what the install and the images take from this checkout
 * instead of the registry), the `ours` list of the install step's nested-copy
 * check, and one `lint:check` / `test:check` step per package. A package left
 * out of a pack list is installed from the registry — the version being
 * released is not there yet, or an older one is — and the run stays green;
 * one left out of the step lists is never linted or type-checked. 19.2.0 added
 * `server-runtime` to each by hand, so this test holds them to the inventory
 * the install tests pack (`RELEASE_DIRS`).
 *
 * Plain line parsing over the workflow text: no YAML parser in the repository.
 */

import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { format } from 'node:util';
import { CELLS, requiredJobs } from '../../../../scripts/ci/release-gate';
import { evaluate } from '../../helpers/actionsExpression';
import { RELEASE_DIRS, ROOT } from '../../helpers/installedRelease';

const WORKFLOWS = ['ci.yml', 'release.yml'] as const;
/** The workflow that tests: release.yml tests nothing again (it finds CI's run). */
const TESTING = ['ci.yml'] as const;

const read = (workflow: string): string[] =>
  readFileSync(join(ROOT, '.github', 'workflows', workflow), 'utf8').split(
    /\r?\n/,
  );

/** Each package directory's npm name, without the scope. */
const nameOf = (dir: string): string =>
  (
    JSON.parse(readFileSync(join(ROOT, dir, 'package.json'), 'utf8')) as {
      name: string;
    }
  ).name.replace('@mcp-abap-adt/', '');

const sorted = (items: Iterable<string>): string[] => [...items].sort();

/** The directories the `npm pack` lines pack; a bare `npm pack` is the root. */
function packed(lines: string[]): string[] {
  const dirs: string[] = [];
  for (const line of lines) {
    const words = line.trim().split(/\s+/);
    if (words[0] !== 'npm' || words[1] !== 'pack') continue;
    const args = words.slice(2);
    if (args.length === 0) dirs.push('.');
    for (const arg of args) dirs.push(arg.replace(/^\.\//, ''));
  }
  return dirs;
}

/** The names in the install step's `const ours=[...]`. */
function ours(lines: string[]): string[] {
  const found = lines.filter((line) => line.includes('const ours=['));
  assert.equal(found.length, 1);
  const list = (found[0] as string).split('const ours=[')[1]?.split(']')[0];
  return (list ?? '')
    .split(',')
    .map((item) => item.trim().replace(/^'|'$/g, ''))
    .filter((item) => item !== '');
}

/** The directories of `run: npm --prefix <dir> run <script>` steps. */
function prefixed(lines: string[], script: string): string[] {
  const dirs: string[] = [];
  for (const line of lines) {
    const words = line.trim().split(/\s+/);
    if (
      words[0] === 'run:' &&
      words[1] === 'npm' &&
      words[2] === '--prefix' &&
      words[4] === 'run' &&
      words[5] === script &&
      words.length === 6
    )
      dirs.push(words[3] as string);
  }
  return dirs;
}

const hasStep = (lines: string[], command: string): boolean =>
  lines.some((line) => line.trim() === `run: ${command}`);

for (const file of TESTING) {
  describe(format('%s names every package of the release', file), () => {
    const lines = read(file);
    const packages = RELEASE_DIRS.filter((dir) => dir !== '.');

    it('packs each of them once, the root included', () => {
      const dirs = packed(lines);
      assert.deepStrictEqual(sorted(dirs), sorted(RELEASE_DIRS));
      assert.equal(new Set(dirs).size, dirs.length);
    });

    it("checks each of them in the install step's nested-copy list", () => {
      const names = ours(lines);
      assert.deepStrictEqual(sorted(names), sorted(RELEASE_DIRS.map(nameOf)));
      assert.equal(new Set(names).size, names.length);
    });

    it('lints each of them: the root its src, every other package its own', () => {
      assert.equal(
        hasStep(lines, 'npm run lint:check -- --diagnostic-level=error'),
        true,
      );
      assert.deepStrictEqual(
        sorted(prefixed(lines, 'lint:check')),
        sorted(packages),
      );
    });

    it('type-checks the tests of each package that has a tsconfig.test.json', () => {
      assert.equal(hasStep(lines, 'npm run test:check'), true);
      const withTests = packages.filter((dir) =>
        existsSync(join(ROOT, dir, 'tsconfig.test.json')),
      );
      assert.ok(withTests.length > 0);
      assert.deepStrictEqual(
        sorted(prefixed(lines, 'test:check')),
        sorted(withTests),
      );
    });
  });
}

/**
 * The install matrix runs in one CI cell: ubuntu-latest + Node 22. It runs
 * in a step of its own, `npm run test:install` (D27, step 15), full run
 * only, which sets `SKIP_INSTALL_MATRIX` to `'true'` in every other cell (on
 * windows-latest the cells hung in the test step with it); the `npm test`
 * step sets none.
 */
/** A GitHub Actions expression, `$` + `{{ inner }}`, built so no literal looks like a JS template. */
const expression = (inner: string): string =>
  ['$', '{{ ', inner, ' }}'].join('');

const INSTALL_MATRIX_GATE = {
  'ci.yml': `SKIP_INSTALL_MATRIX: ${expression("(matrix.os == 'ubuntu-latest' && matrix.node-version == 22) && 'false' || 'true'")}`,
} as const;

/**
 * Each workflow's Run tests runs the cell's npm script (`test`, the whole
 * unit suite, or `test:platform`, its platform part) and passes the
 * node:test runner's concurrency explicitly (D27 step 8): ci.yml per cell
 * from its matrix; the runner has no default.
 */
const TEST_RUN = {
  'ci.yml': `run: npm run ${expression('matrix.test-script')} -- --concurrency ${expression('matrix.test-concurrency')}`,
} as const;

/**
 * The platform part of the unit suite (`npm run test:platform`), selected by
 * directory, so a new test in one is picked up: the script runner's launch,
 * IPC and kill (scriptRuns, script-runs), the runtime directory and its
 * files (leftoverSessions), the portable build's SEA and RFC loader
 * (portable), the test runner's interrupt and file bound (runner), every
 * other unit test that starts a process or depends on the platform's file
 * semantics (platform; the CI's own in ci/platform, beside the CI's tests,
 * so a CI-only run runs them too; `platformPlacement.test.ts` holds a test
 * that starts a process to these roots), and server-runtime's launchers,
 * resource store and stdio transport.
 */
const PLATFORM_ROOTS = [
  'src/__tests__/unit/scriptRuns',
  'src/__tests__/unit/leftoverSessions',
  'src/__tests__/unit/portable',
  'src/__tests__/unit/runner',
  'src/__tests__/unit/platform',
  'src/__tests__/unit/ci/platform',
  'script-runs/src',
  'server-runtime/src/__tests__',
  'server-runtime/src/stdio/__tests__',
];

/** The lines of the step named `name`, up to the next step. */
function step(lines: string[], name: string): string[] {
  const start = lines.findIndex((line) => line.trim() === `- name: ${name}`);
  assert.ok(start >= 0);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.trim().startsWith('- name: '));
  return end === -1 ? rest : rest.slice(0, end);
}

/** The jobs of ci.yml, in order. */
const CI_JOBS = [
  'workflows-from-main',
  'change-kind',
  'build-and-test',
  'static-checks',
  'ci-tests',
  'release-checks',
  'merge-ready',
] as const;

/** The lines of ci.yml's job `id`, up to the next job. */
function jobLines(lines: string[], id: string): string[] {
  const start = lines.indexOf(`  ${id}:`);
  assert.ok(start >= 0, id);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^ {2}[a-z-]+:$/.test(line));
  return [lines[start] ?? '', ...(end === -1 ? rest : rest.slice(0, end))];
}

/** The names of the steps in a job's lines. */
const stepNames = (job: string[]): string[] =>
  job
    .filter((line) => line.startsWith('      - name: '))
    .map((line) => line.trim().slice('- name: '.length));

/**
 * What every cell does, unconditionally: install, build and Run tests. The
 * cell's `test:install` is its own step; nothing of the release, and no lint
 * or type-check (static-checks).
 */
const CELL_STEPS = [
  'Checkout code',
  `Setup Node.js ${expression('matrix.node-version')}`,
  'Show the runtime',
  'Install dependencies',
  'Build project',
  'Run tests',
];

/** Lint and the type-checks, once per run, in static-checks. */
const STATIC_STEPS = [
  'Checkout code',
  'Setup Node.js 22',
  'Install dependencies',
  'Run Biome lint',
  'Run Biome lint (server)',
  'Run Biome lint (http)',
  'Run Biome lint (sse)',
  'Run Biome lint (compact)',
  'Run Biome lint (compact-readonly-entries)',
  'Run Biome lint (compact-modify)',
  'Run Biome lint (background-runs-memory)',
  'Run Biome lint (script-runs)',
  'Run Biome lint (responsible-rules)',
  'Run Biome lint (server-runtime)',
  'Run Biome lint (compact-http)',
  'Run Biome lint (compact-sse)',
  'Run Biome lint (core-ro)',
  'Run Biome lint (http-ro)',
  'Run Biome lint (sse-ro)',
  'Run Biome lint (compact-ro)',
  'Run Biome lint (compact-http-ro)',
  'Run Biome lint (compact-sse-ro)',
  'Build project',
  'Type-check tests',
  'Type-check server-runtime tests',
  'Type-check server tests',
  'Type-check http tests',
  'Type-check sse tests',
  'Type-check background-runs-memory tests',
  'Type-check script-runs tests',
  'Type-check responsible-rules tests',
];

/**
 * The job guard: only a pull request from this repository into the default
 * branch runs; a fork's, or one into another base, runs nothing.
 */
const SAME_REPOSITORY =
  'github.event.pull_request.head.repo.full_name == github.repository && github.event.pull_request.base.ref == github.event.repository.default_branch';

/** The jobs of a full run only, and of a CI-only run only (change-kind.ts). */
const FULL_ONLY = ['build-and-test'];
const CI_ONLY = ['ci-tests'];
const whenKind = (kind: string): string =>
  `${SAME_REPOSITORY} && needs.change-kind.outputs.kind == '${kind}'`;

/** The step conditions a matrix cell may carry: only the macOS crash report. */
const MATRIX_STEP_CONDITIONS = ["if: failure() && runner.os == 'macOS'"];

/** The release work, once per full run, in release-checks. */
const ONCE_STEPS = [
  'Security audit (moderate+)',
  'Verify the packages can be created',
  'Test package installation (Unix)',
  'Run a script from a packed install',
  'Build and check the Docker images',
];

describe('CI runs every job and every cell, whenever it runs', () => {
  const lines = read('ci.yml');
  const matrixJob = jobLines(lines, 'build-and-test');

  it('has exactly its seven jobs', () => {
    assert.deepStrictEqual(
      lines
        .slice(lines.indexOf('jobs:') + 1)
        .filter((line) => /^ {2}[a-z-]+:$/.test(line)),
      CI_JOBS.map((id) => `  ${id}:`),
    );
  });

  it('runs only when a pull request is put to merge (auto_merge_enabled): never on a push, never a dispatch', () => {
    const on = lines.slice(
      lines.indexOf('on:'),
      lines.indexOf('permissions: {}'),
    );
    assert.deepStrictEqual(
      on.filter((line) => /^ {2}[a-z_]+:/.test(line)),
      ['  pull_request:'],
    );
    // Opening, pushing to, reopening or marking a PR ready starts nothing.
    assert.equal(
      on[on.indexOf('  pull_request:') + 1],
      '    types: [auto_merge_enabled]',
    );
  });

  it('never cancels a run: no concurrency block, no cancel-in-progress', () => {
    // A group's queued run replacing a pending one shows as cancelled.
    assert.deepStrictEqual(
      lines.filter(
        (line) =>
          !line.trim().startsWith('#') &&
          (/^\s*concurrency:/.test(line) ||
            line.includes('cancel-in-progress') ||
            line.includes('group:')),
      ),
      [],
    );
  });

  it('has no light run: no mode, no input, no deferred cell', () => {
    for (const word of ['light', 'RUN_CELL', 'FULL_RUN', 'inputs.', 'deferred'])
      assert.ok(!lines.some((line) => line.includes(word)), word);
    assert.ok(!lines.some((line) => line.includes('release/')));
  });

  it('guards every job to this repository and the default branch; merge-ready is never skipped and refuses both itself', () => {
    for (const id of CI_JOBS)
      assert.deepStrictEqual(
        jobLines(lines, id).filter((line) => line.startsWith('    if:')),
        id === 'merge-ready'
          ? ['    if: always()']
          : FULL_ONLY.includes(id)
            ? [`    if: ${whenKind('full')}`]
            : CI_ONLY.includes(id)
              ? [`    if: ${whenKind('ci')}`]
              : [`    if: ${SAME_REPOSITORY}`],
        id,
      );
    const fork = step(
      jobLines(lines, 'merge-ready'),
      'Refuse a pull request from another repository or into another base',
    ).map((line) => line.trim());
    assert.ok(fork.includes('if [ "$HEAD_REPO" != "$REPO" ]; then'));
    assert.ok(fork.includes('if [ "$BASE_REF" != "$DEFAULT_BRANCH" ]; then'));
    assert.ok(
      fork.includes(
        `BASE_REF: ${expression('github.event.pull_request.base.ref')}`,
      ),
    );
    assert.equal(fork.filter((line) => line === 'exit 1').length, 2);
    assert.ok(
      fork.includes(
        `HEAD_REPO: ${expression('github.event.pull_request.head.repo.full_name')}`,
      ),
    );
    assert.ok(fork.includes('exit 1'));
    const at = (repo: string, base = 'main') =>
      evaluate(SAME_REPOSITORY, {
        github: {
          repository: 'owner/repo',
          event: {
            repository: { default_branch: 'main' },
            pull_request: {
              head: { repo: { full_name: repo } },
              base: { ref: base },
            },
          },
        },
      });
    assert.equal(at('owner/repo'), true);
    assert.equal(at('someone/fork'), false);
    assert.equal(at('owner/repo', 'feature'), false);
  });

  it('reads no secret, and gives each job a read-only token', () => {
    assert.ok(!lines.some((line) => line.includes('secrets.')));
    assert.ok(lines.includes('permissions: {}'));
    for (const id of CI_JOBS) {
      const job = jobLines(lines, id);
      const at = job.indexOf('    permissions:');
      assert.ok(at > 0, id);
      assert.deepStrictEqual(
        [job[at + 1], /^ {6}\S/.test(job[at + 2] ?? '')],
        ['      contents: read', false],
        id,
      );
    }
  });

  it('runs the workflow guard first: every other job needs it, merge-ready reads it', () => {
    const job = jobLines(lines, 'workflows-from-main');
    assert.deepStrictEqual(stepNames(job), [
      'Checkout the merge commit and its base',
      'Setup Node.js 24',
      'Take the guard from the base',
      'Refuse a change to the workflows from a branch not ci/*',
    ]);
    assert.ok(
      !job.some(
        (line) => !line.trim().startsWith('#') && line.includes('change-kind'),
      ),
    );
    // The base's copy judges; the PR's own only when the base has none yet.
    const take = step(job, 'Take the guard from the base').map((line) =>
      line.trim(),
    );
    for (const line of [
      "if git cat-file -e 'HEAD^1:scripts/ci/workflow-guard.ts' 2>/dev/null; then",
      `git show 'HEAD^1:scripts/ci/workflow-guard.ts' > "$guard"`,
      'cp scripts/ci/workflow-guard.ts "$guard"',
    ])
      assert.ok(take.includes(line), line);
    assert.ok(
      take.indexOf(
        `git show 'HEAD^1:scripts/ci/workflow-guard.ts' > "$guard"`,
      ) < take.indexOf('cp scripts/ci/workflow-guard.ts "$guard"'),
    );
    // The merge commit and its first parent, the base.
    assert.ok(job.some((line) => line.trim() === 'fetch-depth: 2'));
    const guard = step(
      job,
      'Refuse a change to the workflows from a branch not ci/*',
    )
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'));
    assert.deepStrictEqual(guard, [
      'env:',
      `HEAD_REF: ${expression('github.head_ref')}`,
      `GUARD: ${expression('steps.guard.outputs.path')}`,
      `run: node -e "import(process.env.GUARD).then((guard) => guard.atMergeMain())"`,
    ]);
    for (const id of ['change-kind', 'static-checks', 'release-checks'])
      assert.ok(
        jobLines(lines, id).includes('    needs: workflows-from-main'),
        id,
      );
    // The jobs that read the kind hang from change-kind, which needs the guard.
    for (const id of ['build-and-test', 'ci-tests'])
      assert.ok(jobLines(lines, id).includes('    needs: change-kind'), id);
  });

  it("reads the change kind in a job of its own, the base's copy, and outputs it", () => {
    const job = jobLines(lines, 'change-kind');
    assert.deepStrictEqual(stepNames(job), [
      'Checkout the merge commit and its base',
      'Setup Node.js 24',
      'Take the change kind from the base',
      'Read what the pull request changes',
    ]);
    assert.ok(job.some((line) => line.trim() === 'fetch-depth: 2'));
    assert.ok(job.includes('    outputs:'));
    assert.ok(
      job.includes(`      kind: ${expression('steps.kind.outputs.kind')}`),
    );
    const kind = step(job, 'Take the change kind from the base').map((line) =>
      line.trim(),
    );
    for (const line of [
      "if git cat-file -e 'HEAD^1:scripts/ci/change-kind.ts' 2>/dev/null; then",
      `git show 'HEAD^1:scripts/ci/change-kind.ts' > "$script"`,
      'cp scripts/ci/change-kind.ts "$script"',
    ])
      assert.ok(kind.includes(line), line);
    assert.ok(
      step(job, 'Read what the pull request changes')
        .map((line) => line.trim())
        .includes(
          `run: node -e "import(process.env.KIND).then((kind) => kind.atMergeMain())"`,
        ),
    );
  });

  it("checks out the run's merge commit (github.sha) everywhere, never persisting the token", () => {
    const checkouts = lines
      .map((line, at) => ({ line: line.trim(), at }))
      .filter(({ line }) => line.startsWith('uses: actions/checkout@'));
    assert.equal(checkouts.length, 7);
    for (const { at } of checkouts) {
      assert.equal(lines[at + 1]?.trim(), 'with:', String(at));
      const rest = lines.slice(at + 2);
      const end = rest.findIndex((line) => !line.startsWith('          '));
      const options = rest.slice(0, end).map((line) => line.trim());
      assert.ok(options.includes('persist-credentials: false'), String(at));
      // No ref: a pull_request run's default is github.sha, the merge commit.
      assert.ok(!options.some((line) => line.startsWith('ref:')), String(at));
    }
  });

  it('gates no matrix step but the macOS crash report', () => {
    for (const name of stepNames(matrixJob)) {
      const condition = step(matrixJob, name)
        .find((line) => line.startsWith('        if: '))
        ?.trim();
      assert.ok(
        condition === undefined || MATRIX_STEP_CONDITIONS.includes(condition),
        name,
      );
    }
  });

  it('a cell does install, build, Run tests and test:install: no lint, no type-check, nothing of the release', () => {
    const ungated = stepNames(matrixJob).filter(
      (name) =>
        !step(matrixJob, name).some((line) => line.trim().startsWith('if:')),
    );
    assert.deepStrictEqual(ungated, [...CELL_STEPS, 'Run install tests']);
    // Its commands, not its comments (the next job's opening comment is
    // read here too).
    const text = matrixJob
      .filter((line) => !line.trim().startsWith('#'))
      .join('\n');
    for (const once of [
      'npm audit',
      'npm pack',
      'check-images',
      'install-check',
      ...ONCE_STEPS,
    ])
      assert.ok(!text.includes(once), once);
  });

  it('lints and type-checks once, in static-checks, on ubuntu-latest + Node 22', () => {
    const job = jobLines(lines, 'static-checks');
    assert.deepStrictEqual(stepNames(job), STATIC_STEPS);
    assert.ok(job.includes('    runs-on: ubuntu-latest'));
    assert.ok(job.includes('          node-version: 22'));
    assert.ok(!job.some((line) => line.includes('matrix.')));
    assert.deepStrictEqual(
      job.filter((line) => line.startsWith('        if:')),
      [],
    );
  });

  it("runs the CI's own tests in ci-tests, on ubuntu-latest + Node 22", () => {
    const job = jobLines(lines, 'ci-tests');
    assert.deepStrictEqual(stepNames(job), [
      'Checkout code',
      'Setup Node.js 22',
      'Install dependencies',
      'Build the tests',
      'Run the CI tests',
    ]);
    assert.ok(job.includes('    runs-on: ubuntu-latest'));
    assert.ok(job.includes('          node-version: 22'));
    assert.ok(
      step(job, 'Run the CI tests')
        .map((line) => line.trim())
        .includes(
          'run: node tools/run-tests.mjs --concurrency 2 --root src/__tests__/unit/ci',
        ),
    );
  });

  it('does the release work once, in release-checks: audit, pack, install, images', () => {
    const job = jobLines(lines, 'release-checks');
    assert.deepStrictEqual(stepNames(job), [
      'Checkout code',
      'Setup Node.js 22',
      'Install dependencies',
      'Build project',
      ...ONCE_STEPS,
    ]);
    assert.ok(job.includes('    runs-on: ubuntu-latest'));
    assert.ok(job.includes('          node-version: 22'));
    // No step of its own is gated.
    assert.deepStrictEqual(
      job.filter((line) => line.startsWith('        if:')),
      [],
    );
  });

  it('builds no Glama image: those install core from npm, after the publish', () => {
    assert.deepStrictEqual(
      lines.filter(
        (line) =>
          line.includes('Dockerfile.inspect') ||
          line.includes('inspect-') ||
          line.includes('npm view') ||
          (line.trim().startsWith('- name: ') && /glama/i.test(line)),
      ),
      [],
    );
  });
});

describe('merge-ready passes only a full run in which every job passed', () => {
  const lines = read('ci.yml');
  const job = lines.slice(lines.indexOf('  merge-ready:'));
  const text = job.join('\n');

  it('needs the cells, the static checks and the release work, and is never skipped', () => {
    assert.ok(
      lines.indexOf('  merge-ready:') > lines.indexOf('  release-checks:'),
    );
    assert.deepStrictEqual(job.slice(2, 4), [
      '    needs: [workflows-from-main, change-kind, build-and-test, static-checks, ci-tests, release-checks]',
      // A skipped required check counts as passing.
      '    if: always()',
    ]);
  });

  it('reads every result', () => {
    for (const line of [
      `WORKFLOWS: ${expression('needs.workflows-from-main.result')}`,
      `KINDJOB: ${expression('needs.change-kind.result')}`,
      `KIND: ${expression('needs.change-kind.outputs.kind')}`,
      `CI_TESTS: ${expression('needs.ci-tests.result')}`,
      `MATRIX: ${expression('needs.build-and-test.result')}`,
      `STATIC: ${expression('needs.static-checks.result')}`,
      `RELEASE: ${expression('needs.release-checks.result')}`,
    ])
      assert.ok(
        job.some((l) => l.trim() === line),
        line,
      );
  });

  it('fails a full run on any job not successful, a CI-only run unless its checks passed and the rest was skipped, and a run with no kind', () => {
    const results = step(job, 'Require the full matrix, every job successful')
      .map((line) => line.trim())
      .filter((line) => !line.startsWith('#'));
    for (const line of [
      'if [ "$KINDJOB" != success ]; then',
      'elif [ "$KIND" = full ]; then',
      'if [ "$WORKFLOWS" != success ] || [ "$MATRIX" != success ] || [ "$STATIC" != success ] || [ "$RELEASE" != success ] || [ "$CI_TESTS" != skipped ]; then',
      'elif [ "$KIND" = ci ]; then',
      'if [ "$WORKFLOWS" != success ] || [ "$STATIC" != success ] || [ "$CI_TESTS" != success ] || [ "$RELEASE" != success ] || [ "$MATRIX" != skipped ]; then',
      'else',
    ])
      assert.ok(results.includes(line), line);
    // Four exits for the results (no kind job, full, ci, no kind), two for a
    // fork's or another base's PR.
    assert.equal(text.split('exit 1').length - 1, 6);
    assert.equal(results.filter((line) => line === 'exit 1').length, 4);
  });
});

/**
 * The check names are the workflow's to decide, read from its own text: fixed
 * words and the cell, never an expression of the event.
 */
describe('every run reports the real check names, merge-ready among them', () => {
  const lines = read('ci.yml');
  const cells = CELLS.map(({ os, node }) => ({ os, node: Number(node) }));
  /** The one-expression value of `key:` within the job `jobId` (or the top level). */
  const rawOf = (jobId: string | undefined, key: string): string => {
    // Within the job's own lines: a key the job lacks is not another job's.
    const scope = jobId === undefined ? lines : jobLines(lines, jobId).slice(1);
    const line = scope.find((l) => l.trimStart().startsWith(`${key}: `));
    assert.ok(line !== undefined, `${jobId} ${key}`);
    return line.trimStart().slice(`${key}: `.length);
  };

  it('names are fixed words and the cell, never an expression of the event', () => {
    assert.equal(
      rawOf('build-and-test', 'name'),
      `build-and-test (${expression('matrix.os')}, ${expression('matrix.node-version')})`,
    );
    assert.deepStrictEqual(
      [
        'change-kind',
        'static-checks',
        'ci-tests',
        'release-checks',
        'merge-ready',
      ].map((id) => rawOf(id, 'name')),
      [
        'change-kind',
        'static-checks',
        'ci-tests',
        'release-checks',
        'merge-ready',
      ],
    );
    assert.deepStrictEqual(
      [...requiredJobs(), 'release-checks', 'merge-ready'],
      [
        ...cells.map(({ os, node }) => `build-and-test (${os}, ${node})`),
        'release-checks',
        'merge-ready',
      ],
    );
  });
});

describe('Release tests nothing again', () => {
  const lines = read('release.yml');
  const jobOf = (name: string): string[] => {
    const start = lines.indexOf(`  ${name}:`);
    const rest = lines.slice(start + 1);
    const end = rest.findIndex((line) => /^ {2}[a-z-]+:$/.test(line));
    return [lines[start] ?? '', ...(end === -1 ? rest : rest.slice(0, end))];
  };

  it('has the gate, the audit and the release, which needs both; no test job', () => {
    const jobs = lines
      .slice(lines.indexOf('jobs:') + 1)
      .filter((line) => /^ {2}[a-z-]+:$/.test(line));
    assert.deepStrictEqual(jobs, ['  provenance:', '  audit:', '  release:']);
    assert.equal(
      lines[lines.indexOf('  release:') + 1],
      '    needs: [provenance, audit]',
    );
    assert.ok(!lines.some((line) => line.includes('release/')));
  });

  it('the gate runs scripts/ci/release-gate.ts with the job token and the full history, reading only', () => {
    const gate = jobOf('provenance').map((line) => line.trim());
    // The first-parent check reads main's history.
    assert.ok(gate.includes('fetch-depth: 0'));
    assert.ok(gate.includes('persist-credentials: false'));
    assert.ok(!gate.some((line) => line.endsWith(': write')));
    assert.ok(gate.includes('actions: read'));
    assert.ok(gate.includes('contents: read'));
    assert.ok(gate.includes('node-version: 24'));
    assert.ok(gate.includes(`GH_TOKEN: ${expression('github.token')}`));
    assert.deepStrictEqual(
      gate.filter((line) => line.startsWith('run: ')),
      [
        `run: node -e "import('./scripts/ci/release-gate.ts').then((gate) => gate.main())"`,
      ],
    );
  });

  it('audits the lockfile at release time and runs nothing else of npm', () => {
    const audit = jobOf('audit').map((line) => line.trim());
    assert.deepStrictEqual(
      audit.filter((line) => line.startsWith('run: ')),
      ['run: npm audit --package-lock-only --audit-level=moderate'],
    );
    assert.deepStrictEqual(
      lines
        .map((line) => line.trim())
        .filter((line) => line.startsWith('run: npm')),
      ['run: npm audit --package-lock-only --audit-level=moderate'],
    );
  });
});

describe('merge-ready records the tested tree, only on success', () => {
  const lines = read('ci.yml');
  const job = lines.slice(lines.indexOf('  merge-ready:'));
  const steps = job
    .filter((line) => line.startsWith('      - name: '))
    .map((line) => line.trim().slice('- name: '.length));

  it('checks first, then reads the tree of the checked-out commit and uploads it', () => {
    assert.deepStrictEqual(steps, [
      'Refuse a pull request from another repository or into another base',
      'Require the full matrix, every job successful',
      'Checkout the tested commit',
      'Read the tested tree',
      'Record the tested tree',
    ]);
    // An `if:` without a status function implies success(): each runs only
    // when every step before it succeeded; the pull request's history is
    // read only where there is a pull request.
    for (const name of steps)
      assert.deepStrictEqual(
        step(job, name)
          .map((line) => line.trim())
          .filter((line) => line.startsWith('if:')),
        [],
        name,
      );
    assert.ok(
      step(job, 'Read the tested tree').some(
        (line) => line.trim() === 'tree=$(git rev-parse "$GITHUB_SHA^{tree}")',
      ),
    );
  });

  it('names the artifact after the tree, kept 90 days', () => {
    const upload = step(job, 'Record the tested tree').map((line) =>
      line.trim(),
    );
    assert.ok(upload.includes('uses: actions/upload-artifact@v4'));
    assert.ok(
      upload.includes(
        `name: tested-tree-${expression('steps.tested.outputs.tree')}`,
      ),
    );
    assert.ok(upload.includes('retention-days: 90'));
    assert.ok(upload.includes('overwrite: true'));
  });
});

for (const file of TESTING) {
  describe(format('%s runs the install matrix in one cell', file), () => {
    const lines = read(file);

    it("the install step's SKIP_INSTALL_MATRIX: 'false' only on ubuntu-latest + Node 22; the npm test step sets none", () => {
      const run = step(lines, 'Run tests').map((line) => line.trim());
      assert.ok(run.includes(TEST_RUN[file]));
      assert.deepStrictEqual(
        run.filter((line) => line.startsWith('SKIP_INSTALL_MATRIX:')),
        [],
      );
      const install = step(lines, 'Run install tests').map((line) =>
        line.trim(),
      );
      assert.ok(install.includes('run: npm run test:install'));
      assert.ok(install.includes('env:'));
      assert.deepStrictEqual(
        install.filter((line) => line.startsWith('SKIP_INSTALL_MATRIX:')),
        [INSTALL_MATRIX_GATE[file]],
      );
    });

    it("the matrix is exactly the gate's four cells, each with its concurrency and its test script", () => {
      const job = jobLines(lines, 'build-and-test');
      assert.ok(job.includes(`    runs-on: ${expression('matrix.os')}`));
      // One matrix, and the whole of it: every line under `matrix:` up to
      // the first line indented as its sibling or less (blank lines aside)
      // is the four entries, each os, node-version, test-concurrency and
      // test-script in that order — no other axis, no exclude, no fifth
      // entry, no other key in an entry, no comment inside.
      assert.equal(
        job.filter((line) => line.trim() === 'matrix:').length,
        1,
        'one matrix',
      );
      const after = job.slice(job.indexOf('      matrix:') + 1);
      const end = after.findIndex(
        (line) => line.trim() !== '' && !line.startsWith('       '),
      );
      const matrix = (end < 0 ? after : after.slice(0, end)).filter(
        (line) => line.trim() !== '',
      );
      assert.deepStrictEqual(matrix, [
        '        include:',
        ...CELLS.flatMap(({ os, node, testScript }) => [
          `          - os: ${os}`,
          `            node-version: ${node}`,
          '            test-concurrency: 2',
          `            test-script: ${testScript}`,
        ]),
      ]);
      const entries = CELLS.map(({ os, node, testScript }) => ({
        os,
        node: Number(node),
        testScript,
      }));
      assert.equal(entries.length, 4);
      // The whole unit suite once; nothing else runs it twice.
      assert.deepStrictEqual(
        entries
          .filter(({ testScript }) => testScript === 'test')
          .map(({ os, node }) => `${os} ${node}`),
        ['ubuntu-latest 22'],
      );
    });

    it('test:platform runs the platform directories through the runner, selected by --root alone', () => {
      const manifest: unknown = JSON.parse(
        readFileSync(join(ROOT, 'package.json'), 'utf8'),
      );
      const scripts: unknown =
        typeof manifest === 'object' && manifest !== null
          ? Reflect.get(manifest, 'scripts')
          : undefined;
      const command =
        typeof scripts === 'object' && scripts !== null
          ? Reflect.get(scripts, 'test:platform')
          : undefined;
      const full =
        typeof scripts === 'object' && scripts !== null
          ? Reflect.get(scripts, 'test')
          : undefined;
      assert.equal(typeof full, 'string');
      // The same build and runner options as `npm test`, plus the roots.
      assert.equal(
        command,
        [full, ...PLATFORM_ROOTS.map((root) => `--root ${root}`)].join(' '),
      );
      for (const root of PLATFORM_ROOTS)
        assert.ok(existsSync(join(ROOT, root)), root);
    });
  });
}

/**
 * Script runs (spec §3.6, §9): the runner's suites (`script-runs/src`) run
 * in the Run tests of every cell — `npm test` on Linux / Node 22,
 * `npm run test:platform` (PLATFORM_ROOTS) on Linux / Node 24, macOS and
 * Windows on Node 22 — and the run runs a script from a clean install of packed tarballs
 * (`scripts/ci/script-runs-install.mjs`) once, in release-checks.
 */
describe('ci.yml runs the script runner in every cell and from a packed install', () => {
  const lines = read('ci.yml');

  it('Run tests runs ungated, so in every cell, and test:platform holds script-runs', () => {
    assert.ok(PLATFORM_ROOTS.includes('script-runs/src'));
    const body = step(jobLines(lines, 'build-and-test'), 'Run tests').map(
      (line) => line.trim(),
    );
    assert.deepStrictEqual(
      body.filter((line) => line.startsWith('if:')),
      [],
    );
  });

  it('the packed-install step runs in release-checks, ungated, and only there', () => {
    const body = step(
      jobLines(lines, 'release-checks'),
      'Run a script from a packed install',
    ).map((line) => line.trim());
    assert.deepStrictEqual(
      body.filter((line) => line.startsWith('if:')),
      [],
    );
    assert.ok(body.includes('run: node scripts/ci/script-runs-install.mjs'));
    assert.equal(
      lines.filter((line) => line.includes('script-runs-install.mjs')).length,
      1,
    );
  });
});

it("the runner's suites are a test root of npm test", () => {
  const list = readFileSync(join(ROOT, 'tools', 'node-test-list.mjs'), 'utf8');
  assert.ok(list.includes("  'script-runs/src',\n"));
});

it('the install matrix suite skips only on SKIP_INSTALL_MATRIX=true', () => {
  const source = readFileSync(
    join(ROOT, 'src', '__tests__', 'unit', 'installMatrix.test.ts'),
    'utf8',
  );
  assert.ok(
    source.includes(
      "const SKIPPED = process.env.SKIP_INSTALL_MATRIX === 'true';",
    ),
  );
});

/**
 * Supply-chain hardening (20.0.0). `package.json` `allowScripts` with `.npmrc`
 * `strict-allow-scripts` keeps dependency install scripts from running, but
 * only npm 11.19.0 and later read them: the Node 22 runner's npm 10 reads
 * neither, so the workflows install with `--ignore-scripts`. Nothing calls
 * `npx`, which fetches from the registry whatever it does not find installed.
 */
for (const file of TESTING) {
  describe(format('%s installs and runs nothing unreviewed', file), () => {
    const lines = read(file);

    it('installs with npm ci --ignore-scripts, and only so', () => {
      const installs = lines
        .map((line) => line.trim())
        .filter((line) => line.startsWith('run: npm ci'));
      assert.ok(installs.length > 0);
      for (const line of installs)
        assert.equal(line, 'run: npm ci --ignore-scripts');
    });

    it('runs no install script in any install, a run block line included', () => {
      // The tarball install in /tmp/install-check is outside the checkout and
      // its .npmrc, so only the flag keeps a dependency's script from running.
      // A release's notes (`body: |`) are text for its readers, not commands.
      const commands: string[] = [];
      let body = -1;
      for (const line of lines) {
        const indent = line.length - line.trimStart().length;
        if (body >= 0 && (line.trim() === '' || indent > body)) continue;
        body = line.trim() === 'body: |' ? indent : -1;
        commands.push(line);
      }
      const installs = commands
        .map((line) => line.trim().replace(/^run:\s*/, ''))
        .filter((line) => /^npm (ci|install|i)(\s|$)/.test(line));
      assert.equal(
        installs.some((line) => line.startsWith('npm install')),
        true,
      );
      assert.deepStrictEqual(
        installs.filter((line) => !line.includes('--ignore-scripts')),
        [],
      );
    });

    it('gates on every known advisory of moderate severity or above in the whole tree', () => {
      const audit = step(lines, 'Security audit (moderate+)').map((line) =>
        line.trim(),
      );
      assert.ok(audit.includes('run: npm audit --audit-level=moderate'));
      assert.deepStrictEqual(
        lines.filter((line) => line.trim().startsWith('continue-on-error')),
        [],
      );
    });
  });
}

for (const file of WORKFLOWS) {
  describe(format('%s caps its jobs and calls no npx', file), () => {
    const lines = read(file);

    it('caps every job', () => {
      const body = lines.slice(lines.indexOf('jobs:') + 1);
      const jobs = body.filter((line) => /^ {2}[a-z-]+:$/.test(line)).length;
      const caps = body.filter((line) =>
        /^ {4}timeout-minutes: \d+$/.test(line),
      ).length;
      assert.ok(jobs > 0);
      assert.equal(caps, jobs);
    });

    it('calls no npx', () => {
      assert.deepStrictEqual(
        lines.filter((line) => /\bnpx\b/.test(line)),
        [],
      );
    });
  });
}

it('no package script and no git hook calls npx', () => {
  const offenders: string[] = [];
  for (const dir of RELEASE_DIRS) {
    const { scripts = {} } = JSON.parse(
      readFileSync(join(ROOT, dir, 'package.json'), 'utf8'),
    ) as { scripts?: Record<string, string> };
    for (const [name, command] of Object.entries(scripts))
      if (/\bnpx\b/.test(command)) offenders.push(`${dir}: ${name}`);
  }
  const hook = readFileSync(join(ROOT, '.husky', 'pre-commit'), 'utf8');
  if (/\bnpx\b/.test(hook)) offenders.push('.husky/pre-commit');
  assert.deepStrictEqual(offenders, []);
});

it('the pre-commit hook checks the staged files then builds', () => {
  const hook = readFileSync(join(ROOT, '.husky', 'pre-commit'), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
  assert.deepStrictEqual(hook, [
    'biome check --staged --diagnostic-level=error --no-errors-on-unmatched',
    'npm run build',
  ]);
});

it('every dependency install script is decided, and the policy is strict', () => {
  const lock = JSON.parse(
    readFileSync(join(ROOT, 'package-lock.json'), 'utf8'),
  ) as { packages: Record<string, { hasInstallScript?: boolean }> };
  const withScripts = new Set(
    Object.entries(lock.packages)
      .filter(([path, entry]) => path !== '' && entry.hasInstallScript)
      .map(([path]) => path.split('node_modules/').pop() as string),
  );
  const { allowScripts = {} } = JSON.parse(
    readFileSync(join(ROOT, 'package.json'), 'utf8'),
  ) as { allowScripts?: Record<string, boolean> };
  assert.deepStrictEqual(
    sorted(Object.keys(allowScripts)),
    sorted(withScripts),
  );
  assert.equal(
    Object.values(allowScripts).every((allowed) => allowed === false),
    true,
  );
  const npmrc = readFileSync(join(ROOT, '.npmrc'), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim());
  assert.ok(npmrc.includes('strict-allow-scripts=true'));
  // The 7-day release age was dropped: it conflicted with the gating audit.
  assert.equal(
    npmrc.some((line) => line.includes('min-release-age')),
    false,
  );
});

it('every Dockerfile installs with --ignore-scripts', () => {
  // Inside an image neither the checkout's .npmrc nor its allowScripts
  // applies, and the install runs as root.
  const dir = join(ROOT, 'docker');
  const files = readdirSync(dir).filter((name) =>
    name.startsWith('Dockerfile'),
  );
  assert.deepStrictEqual(sorted(files), [
    'Dockerfile',
    'Dockerfile.inspect.cloud',
    'Dockerfile.inspect.onprem',
  ]);
  const installs = files.flatMap((name) =>
    readFileSync(join(dir, name), 'utf8')
      .split(/\r?\n/)
      .filter((line) => !line.trim().startsWith('#'))
      .filter((line) => /\bnpm (ci|install|i)\b/.test(line))
      .map((line) => `${name}: ${line.trim()}`),
  );
  assert.equal(installs.length, 4);
  assert.deepStrictEqual(
    installs.filter((line) => !line.includes('--ignore-scripts')),
    [],
  );
});

/**
 * `npm run pr:merge -- <n>` (scripts/ci/pr-merge.sh) is the merge command and
 * the one way CI starts. Read as text here; prMerge.test.ts runs it.
 */
describe('pr:merge puts a PR to merge in one fixed order and never pushes', () => {
  const script = readFileSync(
    join(ROOT, 'scripts', 'ci', 'pr-merge.sh'),
    'utf8',
  )
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
  it('is the npm script pr:merge; pr:matrix is gone', () => {
    const { scripts = {} } = JSON.parse(
      readFileSync(join(ROOT, 'package.json'), 'utf8'),
    ) as { scripts?: Record<string, string> };
    assert.equal(scripts['pr:merge'], 'bash scripts/ci/pr-merge.sh');
    assert.equal(scripts['pr:matrix'], undefined);
    assert.equal(
      existsSync(join(ROOT, 'scripts', 'ci', 'pr-matrix.sh')),
      false,
    );
  });

  // Its behaviour — the refusals, the order, --match-head-commit — is run
  // for real against a scripted gh in prMerge.test.ts.
  it('enables auto-merge only with a merge commit, for the verified head', () => {
    assert.deepStrictEqual(
      script.filter((line) => /\bgh pr merge\b/.test(line)),
      [
        'gh pr merge "$pr" --disable-auto ||',
        'gh pr merge "$pr" --auto --merge --match-head-commit "$head" ||',
      ],
    );
  });

  it('pushes nothing and runs no git', () => {
    assert.deepStrictEqual(
      script.filter((line) => line.includes('push') || /\bgit\b/.test(line)),
      [],
    );
  });
});
