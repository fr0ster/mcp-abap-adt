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
import { requiredJobs } from '../../../../scripts/ci/release-gate';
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
 * in a step of its own, `npm run test:install` (D27, step 15), which sets
 * `SKIP_INSTALL_MATRIX` to `'true'` in every other cell (on windows-latest
 * both cells hung in the test step with it); the `npm test` step sets none.
 */
/** A GitHub Actions expression, `$` + `{{ inner }}`, built so no literal looks like a JS template. */
const expression = (inner: string): string =>
  ['$', '{{ ', inner, ' }}'].join('');

/** The full-run mode: a pull request ready for review, or a dispatch with full=true. */
const FULL =
  "(github.event_name == 'pull_request' && !github.event.pull_request.draft) || (github.event_name == 'workflow_dispatch' && inputs.full)";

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

describe('CI keeps all required checks but defers non-primary cells', () => {
  const lines = read('ci.yml');
  const matrixJob = lines.slice(
    lines.indexOf('  build-and-test:'),
    lines.indexOf('  meaning-vectors:'),
  );

  it('runs on pull requests and dispatch only, never on a push', () => {
    // A PR's run tests the PR merged into its base; a push of that merge would
    // test the same tree again.
    const on = lines.slice(lines.indexOf('on:'), lines.indexOf('concurrency:'));
    assert.ok(on.includes('  pull_request:'));
    assert.ok(on.includes('  workflow_dispatch:'));
    assert.equal(on.includes('  push:'), false);
    // The draft transitions too: ready_for_review starts the full matrix,
    // converted_to_draft the one cell again.
    assert.equal(
      on[on.indexOf('  pull_request:') + 1],
      '    types: [opened, synchronize, reopened, ready_for_review, converted_to_draft]',
    );
  });

  it('cancels a pull request run superseded by a newer one of the same mode, never a dispatch', () => {
    // Draft runs supersede draft runs, ready runs ready runs: a late draft
    // run never cancels a ready full run.
    assert.ok(
      lines.includes(
        `  group: ci-${expression('github.workflow')}-${expression("github.event_name == 'pull_request' && format('pr-{0}-{1}', github.event.pull_request.number, github.event.pull_request.draft && 'draft' || 'ready') || github.run_id")}`,
      ),
    );
    assert.ok(
      lines.includes(
        `  cancel-in-progress: ${expression("github.event_name == 'pull_request'")}`,
      ),
    );
  });

  it('selects the primary cell, a pull request ready for review and full manual dispatches', () => {
    assert.ok(lines.includes('  workflow_dispatch:'));
    assert.ok(lines.includes('        type: boolean'));
    assert.ok(lines.includes('        default: true'));
    const condition = `(matrix.os == 'ubuntu-latest' && matrix.node-version == 22) || ${FULL}`;
    assert.ok(matrixJob.includes(`      RUN_CELL: ${expression(condition)}`));
    assert.ok(!matrixJob.some((line) => line.startsWith('    if:')));
    assert.ok(!lines.some((line) => line.includes('release/')));
  });

  it('gates every matrix step except the successful deferred-cell no-op', () => {
    const steps = matrixJob
      .filter((line) => line.startsWith('      - name: '))
      .map((line) => line.trim().slice('- name: '.length));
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
        // Exactly one of the three gated forms: the plain gate, the primary
        // cell's extra gates, the macOS crash steps — nothing that could
        // loosen the gate after its prefix.
        assert.ok(
          condition !== undefined &&
            [
              "if: env.RUN_CELL == 'true'",
              "if: env.RUN_CELL == 'true' && matrix.os == 'ubuntu-latest' && matrix.node-version == 22",
              "if: env.RUN_CELL == 'true' && failure() && runner.os == 'macOS'",
            ].includes(condition),
          name,
        );
      }
    }
    const meaning = lines.slice(lines.indexOf('  meaning-vectors:'));
    assert.ok(!meaning.some((line) => line.includes('RUN_CELL')));
  });

  it('keeps the audit, packaging and image gates on the always-active primary cell', () => {
    for (const name of [
      'Security audit (moderate+)',
      'Verify the packages can be created',
      'Test package installation (Unix)',
      'Build and check the Docker images',
      'Build the Glama reference images',
    ]) {
      assert.equal(
        step(matrixJob, name)
          .find((line) => line.startsWith('        if: '))
          ?.trim(),
        "if: env.RUN_CELL == 'true' && matrix.os == 'ubuntu-latest' && matrix.node-version == 22",
        name,
      );
    }
  });
});

describe('merge-ready passes only a full run in which every job passed', () => {
  const lines = read('ci.yml');
  const job = lines.slice(lines.indexOf('  merge-ready:'));
  const text = job.join('\n');

  it('needs the matrix and the meaning checks, and is never skipped', () => {
    assert.ok(
      lines.indexOf('  merge-ready:') > lines.indexOf('  meaning-vectors:'),
    );
    assert.deepStrictEqual(job.slice(6, 8), [
      '    needs: [build-and-test, meaning-vectors]',
      // A skipped required check counts as passing.
      '    if: always()',
    ]);
    assert.ok(job.includes(`      FULL_RUN: ${expression(FULL)}`));
  });

  it('reads both results', () => {
    for (const line of [
      `MATRIX: ${expression('needs.build-and-test.result')}`,
      `MEANING: ${expression('needs.meaning-vectors.result')}`,
    ])
      assert.ok(
        job.some((l) => l.trim() === line),
        line,
      );
  });

  it('a draft run (named draft · not mergeable) succeeds saying so; a full run fails on any job not successful', () => {
    assert.ok(
      text.includes(
        'if [ "$FULL_RUN" != true ]; then\n' +
          '            echo "::notice::draft run: the full matrix has not run — mark the pull request ready for review (or dispatch CI with full=true) to run it"\n' +
          '            exit 0',
      ),
    );
    assert.ok(
      text.includes(
        'if [ "$MATRIX" != success ] || [ "$MEANING" != success ]; then',
      ),
    );
    assert.equal(text.split('exit 1').length - 1, 1);
  });
});

/**
 * A job's `name:` per mode. Each mode-dependent name is written
 * `$` + `{{ (FULL) && <full name> || <draft name> }}`, each side a quoted
 * literal or a `format(...)` of the matrix: both non-empty, so the
 * `&& ||` choice is sound. Read by plain code, evaluated for one mode and
 * one matrix cell.
 */
function nameIn(
  lines: string[],
  jobId: string,
  mode: 'full' | 'draft',
  cell: { os: string; node: number } = { os: '', node: 0 },
): string {
  const at = lines.indexOf(`  ${jobId}:`);
  const line = lines.slice(at + 1).find((l) => l.startsWith('    name: '));
  assert.ok(line !== undefined, jobId);
  const value = line.slice('    name: '.length);
  const head = `${['$', '{{ '].join('')}(${FULL}) && `;
  assert.ok(value.startsWith(head), jobId);
  assert.ok(value.endsWith(' }}'), jobId);
  const sides = value.slice(head.length, -' }}'.length).split(' || ');
  assert.equal(sides.length, 2, jobId);
  const side = (mode === 'full' ? sides[0] : sides[1]) ?? '';
  const formatHead = 'format(';
  if (side.startsWith(formatHead)) {
    const inner = side.slice(formatHead.length, -1);
    const close = inner.indexOf("'", 1);
    assert.ok(inner.startsWith("'") && close > 0, side);
    assert.deepStrictEqual(inner.slice(close + 1).split(', '), [
      '',
      'matrix.os',
      'matrix.node-version',
    ]);
    return inner
      .slice(1, close)
      .replace('{0}', cell.os)
      .replace('{1}', String(cell.node));
  }
  assert.ok(side.startsWith("'") && side.endsWith("'"), side);
  return side.slice(1, -1);
}

describe("check names carry the mode: a draft run never reports a full run's check", () => {
  const lines = read('ci.yml');
  const cells = ['ubuntu-latest', 'macos-latest', 'windows-latest'].flatMap(
    (os) => [22, 24].map((node) => ({ os, node })),
  );
  const names = (mode: 'full' | 'draft') => [
    ...cells.map((cell) => nameIn(lines, 'build-and-test', mode, cell)),
    nameIn(lines, 'meaning-vectors', mode),
    nameIn(lines, 'merge-ready', mode),
  ];

  it('a full run: the six cells, meaning-vectors and merge-ready, exactly', () => {
    assert.deepStrictEqual(names('full'), [
      ...requiredJobs(),
      'meaning-vectors',
      'merge-ready',
    ]);
  });

  it("a draft run: every name carries `draft · `, none is merge-ready or a cell's", () => {
    const draft = names('draft');
    assert.deepStrictEqual(draft, [
      ...requiredJobs().map((name) => `draft · ${name}`),
      'draft · meaning-vectors',
      'draft · not mergeable',
    ]);
    const full = new Set(names('full'));
    for (const name of draft) {
      assert.ok(!full.has(name), name);
      assert.ok(!name.includes('merge-ready'), name);
      assert.ok(!name.startsWith('build-and-test'), name);
    }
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

    it('the job runs where the gate assumes', () => {
      const text = lines.join('\n');
      assert.ok(text.includes(`runs-on: ${expression('matrix.os')}`));
      assert.ok(
        text.includes('os: [ubuntu-latest, macos-latest, windows-latest]'),
      );
      // Every runner kind sets the concurrency its npm test passes.
      for (const os of ['ubuntu-latest', 'macos-latest', 'windows-latest']) {
        const at = lines.findIndex((line) => line.trim() === `- os: ${os}`);
        assert.ok(at >= 0);
        assert.equal(lines[at + 1]?.trim(), 'test-concurrency: 2');
      }
      assert.ok(text.includes('node-version: [22, 24]'));
    });
  });
}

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
