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
import {
  type Context,
  evaluate,
  innerOf,
} from '../../helpers/actionsExpression';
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
 * Each workflow's `npm test` passes the node:test runner's concurrency
 * explicitly (D27 step 8): ci.yml per cell from its matrix; the runner has
 * no default.
 */
const TEST_RUN = {
  'ci.yml': `run: npm test -- --concurrency ${expression('matrix.test-concurrency')}`,
} as const;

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
  'build-and-test',
  'release-checks',
  'meaning-vectors',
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
 * What a light run does: the ubuntu-latest + Node 22 cell's steps under the
 * plain gate — install, lint, build, the type-checks and `npm test`, nothing
 * of the release.
 */
const LIGHT_STEPS = [
  'Checkout code',
  `Setup Node.js ${expression('matrix.node-version')}`,
  'Show the runtime',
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
  'Run tests',
  'Type-check server-runtime tests',
  'Type-check server tests',
  'Type-check http tests',
  'Type-check sse tests',
  'Type-check background-runs-memory tests',
  'Type-check script-runs tests',
  'Type-check responsible-rules tests',
];

/** The release work, once per full run, in release-checks. */
const ONCE_STEPS = [
  'Security audit (moderate+)',
  'Verify the packages can be created',
  'Test package installation (Unix)',
  'Run a script from a packed install',
  'Build and check the Docker images',
];

describe('CI keeps all required checks but defers non-primary cells', () => {
  const lines = read('ci.yml');
  const matrixJob = jobLines(lines, 'build-and-test');

  it('has exactly its four jobs', () => {
    assert.deepStrictEqual(
      lines
        .slice(lines.indexOf('jobs:') + 1)
        .filter((line) => /^ {2}[a-z-]+:$/.test(line)),
      CI_JOBS.map((id) => `  ${id}:`),
    );
  });

  it('runs on pull requests and dispatch only, never on a push', () => {
    // A PR's run tests the PR merged into its base; a push of that merge would
    // test the same tree again.
    const on = lines.slice(lines.indexOf('on:'), lines.indexOf('concurrency:'));
    assert.ok(on.includes('  pull_request:'));
    assert.ok(on.includes('  workflow_dispatch:'));
    assert.equal(on.includes('  push:'), false);
    // ready_for_review starts the full matrix; marking a PR draft starts no
    // run at all (pr:matrix marks a ready PR draft first).
    assert.equal(
      on[on.indexOf('  pull_request:') + 1],
      '    types: [opened, synchronize, reopened, ready_for_review]',
    );
  });

  it('cancels a pull request run superseded by a newer one, never a dispatch', () => {
    // The group per pull request is evaluated below ("the full matrix runs only
    // when asked").
    assert.ok(
      lines.includes(
        `  cancel-in-progress: ${expression("github.event_name == 'pull_request'")}`,
      ),
    );
  });

  it('selects the primary cell, ready_for_review and full manual dispatches', () => {
    assert.ok(lines.includes('  workflow_dispatch:'));
    assert.ok(lines.includes('        type: boolean'));
    assert.ok(lines.includes('        default: true'));
    // RUN_CELL is evaluated per mode below.
    assert.ok(matrixJob.some((line) => line.startsWith('      RUN_CELL: ')));
    assert.ok(!matrixJob.some((line) => line.startsWith('    if:')));
    assert.ok(!lines.some((line) => line.includes('release/')));
  });

  it('gates every matrix step except the successful deferred-cell no-op', () => {
    const steps = stepNames(matrixJob);
    assert.ok(steps.includes('Full matrix deferred'));
    for (const name of steps) {
      const condition = step(matrixJob, name)
        .find((line) => line.startsWith('        if: '))
        ?.trim();
      if (name === 'Full matrix deferred') {
        assert.equal(condition, "if: env.RUN_CELL != 'true'");
        assert.ok(
          step(matrixJob, name).some((line) =>
            line.startsWith('        run: echo '),
          ),
        );
      } else {
        // Exactly one of the three gated forms: the plain gate, the full
        // run's gate, the macOS crash steps — nothing that could loosen the
        // gate after its prefix.
        assert.ok(
          condition !== undefined &&
            [
              "if: env.RUN_CELL == 'true'",
              "if: env.RUN_CELL == 'true' && env.FULL_RUN == 'true'",
              "if: env.RUN_CELL == 'true' && failure() && runner.os == 'macOS'",
            ].includes(condition),
          name,
        );
      }
    }
    const meaning = jobLines(lines, 'meaning-vectors');
    assert.ok(!meaning.some((line) => line.includes('RUN_CELL')));
  });

  it('a light run does only install, lint, build, the type-checks and npm test', () => {
    const gatedBy = (condition: string): string[] =>
      stepNames(matrixJob).filter((name) =>
        step(matrixJob, name).some((line) => line.trim() === condition),
      );
    assert.deepStrictEqual(gatedBy("if: env.RUN_CELL == 'true'"), LIGHT_STEPS);
    // The full run adds test:install to every active cell, and nothing else.
    assert.deepStrictEqual(
      gatedBy("if: env.RUN_CELL == 'true' && env.FULL_RUN == 'true'"),
      ['Run install tests'],
    );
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
      'MEANING',
      ...ONCE_STEPS,
    ])
      assert.ok(!text.includes(once), once);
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
    // No step of its own is gated: the job-level if decides (evaluated below).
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

  it('needs the cells, the release work and the meaning checks, and is never skipped', () => {
    assert.ok(
      lines.indexOf('  merge-ready:') > lines.indexOf('  meaning-vectors:'),
    );
    assert.deepStrictEqual(job.slice(6, 8), [
      '    needs: [build-and-test, release-checks, meaning-vectors]',
      // A skipped required check counts as passing.
      '    if: always()',
    ]);
  });

  it('reads every result', () => {
    for (const line of [
      `MATRIX: ${expression('needs.build-and-test.result')}`,
      `RELEASE: ${expression('needs.release-checks.result')}`,
      `MEANING: ${expression('needs.meaning-vectors.result')}`,
    ])
      assert.ok(
        job.some((l) => l.trim() === line),
        line,
      );
  });

  it('a light run (named light · not mergeable) succeeds saying so; a full run fails on any job not successful', () => {
    assert.ok(
      text.includes(
        'if [ "$FULL_RUN" != true ]; then\n' +
          '            echo "::notice::light run: the full matrix has not run — run npm run pr:matrix -- <PR number> (or dispatch CI with full=true) to run it"\n' +
          '            exit 0',
      ),
    );
    assert.ok(
      text.includes(
        'if [ "$MATRIX" != success ] || [ "$RELEASE" != success ] || [ "$MEANING" != success ]; then',
      ),
    );
    assert.equal(text.split('exit 1').length - 1, 1);
  });
});

/**
 * The mode is the workflow's to decide, read from its own text and
 * evaluated (`helpers/actionsExpression.ts`) for every event ci.yml takes:
 * the full matrix only on `ready_for_review` and on a dispatch with
 * full=true; every other pull request event, draft or not, is light.
 */
describe('the full matrix runs only when asked: ready_for_review or a full dispatch', () => {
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
  const exprOf = (jobId: string, key: string): string =>
    innerOf(rawOf(jobId, key));

  type Scenario = { label: string; full: boolean; context: Context };
  const pr = (action: string, draft: boolean): Scenario => ({
    label: `pull_request ${action}${draft ? ' (draft)' : ''}`,
    full: action === 'ready_for_review',
    context: {
      github: {
        event_name: 'pull_request',
        workflow: 'CI',
        run_id: '99',
        event: { action, pull_request: { draft, number: 7 } },
      },
      inputs: {},
    },
  });
  const dispatch = (full: boolean): Scenario => ({
    label: `workflow_dispatch full=${full}`,
    full,
    context: {
      github: {
        event_name: 'workflow_dispatch',
        workflow: 'CI',
        run_id: '99',
        event: {},
      },
      inputs: { full },
    },
  });
  const scenarios: Scenario[] = [
    ...['opened', 'synchronize', 'reopened'].flatMap((action) => [
      pr(action, true),
      pr(action, false),
    ]),
    pr('ready_for_review', false),
    dispatch(true),
    dispatch(false),
  ];
  const withCell = (
    context: Context,
    cell: { os: string; node: number },
  ): Context => ({
    ...context,
    matrix: { os: cell.os, 'node-version': cell.node },
  });

  const names = (context: Context) => [
    ...cells.map((cell) =>
      evaluate(exprOf('build-and-test', 'name'), withCell(context, cell)),
    ),
    evaluate(exprOf('release-checks', 'name'), context),
    evaluate(exprOf('meaning-vectors', 'name'), context),
    evaluate(exprOf('merge-ready', 'name'), context),
  ];
  const FULL_NAMES = [
    ...requiredJobs(),
    'release-checks',
    'meaning-vectors',
    'merge-ready',
  ];

  for (const scenario of scenarios) {
    describe(scenario.label, () => {
      it(
        scenario.full
          ? 'full: the real names, merge-ready among them'
          : 'light: every name `light · `, no merge-ready, no cell name',
        () => {
          const got = names(scenario.context);
          if (scenario.full) {
            assert.deepStrictEqual(got, FULL_NAMES);
            return;
          }
          assert.deepStrictEqual(got, [
            ...requiredJobs().map((name) => `light · ${name}`),
            'light · release-checks',
            'light · meaning-vectors',
            'light · not mergeable',
          ]);
          for (const name of got) {
            assert.ok(!FULL_NAMES.includes(String(name)), String(name));
            assert.ok(!String(name).includes('merge-ready'), String(name));
          }
        },
      );

      it(
        scenario.full
          ? 'every cell works'
          : 'only ubuntu-latest + Node 22 works',
        () => {
          for (const cell of cells)
            assert.equal(
              evaluate(
                exprOf('build-and-test', 'RUN_CELL'),
                withCell(scenario.context, cell),
              ),
              scenario.full ||
                (cell.os === 'ubuntu-latest' && cell.node === 22),
              `${cell.os} ${cell.node}`,
            );
        },
      );

      it(`merge-ready's and the cells' FULL_RUN is ${scenario.full}`, () => {
        assert.equal(
          evaluate(exprOf('merge-ready', 'FULL_RUN'), scenario.context),
          scenario.full,
        );
        for (const cell of cells)
          assert.equal(
            evaluate(
              exprOf('build-and-test', 'FULL_RUN'),
              withCell(scenario.context, cell),
            ),
            scenario.full,
            `${cell.os} ${cell.node}`,
          );
      });

      it(
        scenario.full
          ? 'release-checks and meaning-vectors run'
          : 'release-checks and meaning-vectors are skipped',
        () => {
          for (const id of ['release-checks', 'meaning-vectors'])
            assert.equal(
              evaluate(exprOf(id, 'if'), scenario.context),
              scenario.full,
              id,
            );
        },
      );

      it('its concurrency group is one per pull request; a dispatch its own', () => {
        const raw = rawOf(undefined, 'group');
        const prefix = `ci-${expression('github.workflow')}-`;
        assert.ok(raw.startsWith(prefix), raw);
        const group = evaluate(
          innerOf(raw.slice(prefix.length)),
          scenario.context,
        );
        const isPr = scenario.label.startsWith('pull_request');
        assert.equal(group, isPr ? 'pr-7' : '99');
      });
    });
  }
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
    assert.deepStrictEqual(jobs, ['  full-ci:', '  audit:', '  release:']);
    assert.equal(
      lines[lines.indexOf('  release:') + 1],
      '    needs: [full-ci, audit]',
    );
    assert.ok(!lines.some((line) => line.includes('release/')));
  });

  it('the gate runs scripts/ci/release-gate.ts with the job token, reading only actions and contents', () => {
    const gate = jobOf('full-ci').map((line) => line.trim());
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

  it('checks first, then — in a full run only — reads the tree of the checked-out commit and uploads it', () => {
    assert.deepStrictEqual(steps, [
      'Require the full matrix, every job successful',
      'Checkout the tested commit',
      'Read the tested tree',
      'Record the tested tree',
    ]);
    // An `if:` without a status function implies success(): each runs only
    // when every step before it succeeded, and only in a full run.
    for (const name of steps)
      assert.deepStrictEqual(
        step(job, name)
          .map((line) => line.trim())
          .filter((line) => line.startsWith('if:')),
        name === 'Require the full matrix, every job successful'
          ? []
          : ["if: env.FULL_RUN == 'true'"],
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

    it("the matrix is exactly the gate's four cells, each with its concurrency", () => {
      const job = jobLines(lines, 'build-and-test');
      assert.ok(job.includes(`    runs-on: ${expression('matrix.os')}`));
      const matrix = job.slice(job.indexOf('      matrix:') + 1);
      assert.equal(matrix[0], '        include:');
      // Each entry: os, node-version, test-concurrency — and nothing else
      // under the matrix (no os or node-version list to cross).
      const entries: { os: string; node: number }[] = [];
      for (let at = 1; matrix[at]?.startsWith('          '); at += 3) {
        const os = matrix[at]?.trim() ?? '';
        assert.ok(os.startsWith('- os: '), os);
        const node = matrix[at + 1]?.trim() ?? '';
        assert.ok(node.startsWith('node-version: '), node);
        assert.equal(matrix[at + 2]?.trim(), 'test-concurrency: 2');
        entries.push({
          os: os.slice('- os: '.length),
          node: Number(node.slice('node-version: '.length)),
        });
      }
      assert.deepStrictEqual(
        entries,
        CELLS.map(({ os, node }) => ({ os, node: Number(node) })),
      );
      assert.equal(entries.length, 4);
    });
  });
}

/**
 * Script runs (spec §3.6, §9): the runner's suites (`script-runs/src`) run
 * in the `npm test` of every active cell — the light run's ubuntu/22, and in
 * a full run Linux on Node 22 and 24, macOS and Windows on Node 22 — and a
 * full run runs a script from a clean install of packed tarballs
 * (`scripts/ci/script-runs-install.mjs`) once, in release-checks.
 */
describe('ci.yml runs the script runner in every cell and from a packed install', () => {
  const lines = read('ci.yml');

  it('npm test runs under the plain cell gate, so in every active cell', () => {
    const body = step(jobLines(lines, 'build-and-test'), 'Run tests').map(
      (line) => line.trim(),
    );
    assert.deepStrictEqual(
      body.filter((line) => line.startsWith('if:')),
      ["if: env.RUN_CELL == 'true'"],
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
 * `npm run pr:matrix -- <n>` (scripts/ci/pr-matrix.sh) is the explicit action
 * that runs the full matrix: it checks its argument and that the PR is open,
 * marks a non-draft PR draft, marks it ready (`ready_for_review`), then looks
 * for the run — in that order — and never pushes. Read as text: the script
 * calls GitHub, so no test runs it.
 */
describe('pr:matrix asks for the full matrix in one fixed order and never pushes', () => {
  const script = readFileSync(
    join(ROOT, 'scripts', 'ci', 'pr-matrix.sh'),
    'utf8',
  )
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
  const at = (line: string): number => {
    const index = script.indexOf(line);
    assert.ok(index >= 0, line);
    return index;
  };

  it('is the npm script pr:matrix', () => {
    const { scripts = {} } = JSON.parse(
      readFileSync(join(ROOT, 'package.json'), 'utf8'),
    ) as { scripts?: Record<string, string> };
    assert.equal(scripts['pr:matrix'], 'bash scripts/ci/pr-matrix.sh');
  });

  it('refuses a missing or non-numeric argument, then a PR not open, then undoes ready, marks ready, finds the run', () => {
    const order = [
      "'' | *[!0-9]*)",
      'exit 2',
      'state=$(gh pr view "$pr" --json state --jq .state)',
      'if [ "$state" != OPEN ]; then',
      'if [ "$draft" = false ]; then',
      'gh pr ready "$pr" --undo',
      'gh pr ready "$pr"',
      'ids=$(gh run list --workflow ci.yml --event pull_request --commit "$head" \\',
    ].map(at);
    assert.deepStrictEqual(
      order,
      [...order].sort((a, b) => a - b),
    );
    assert.equal(script[at('gh pr ready "$pr" --undo') + 1], 'fi');
  });

  it("deletes only the cancelled ci.yml runs of the PR's branch, never the full run, after it is found", () => {
    const list = at(
      'cancelled=$(gh run list --workflow ci.yml --branch "$branch" \\',
    );
    assert.ok(list > at('gh run view "$id" --json url --jq .url'));
    assert.equal(
      script[list + 1],
      "--status cancelled --limit 1000 --json databaseId --jq '.[].databaseId')",
    );
    assert.ok(at('[ "$run" = "$id" ] && continue') > list);
    assert.ok(
      at('[ "$run" = "$id" ] && continue') <
        at('if gh run delete "$run" >/dev/null; then'),
    );
    assert.deepStrictEqual(
      script.filter((line) => line.includes('gh run delete')),
      ['if gh run delete "$run" >/dev/null; then'],
    );
  });

  it('pushes nothing and runs no git', () => {
    assert.deepStrictEqual(
      script.filter((line) => line.includes('push') || /\bgit\b/.test(line)),
      [],
    );
  });
});
