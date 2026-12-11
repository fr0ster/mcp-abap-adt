#!/usr/bin/env node
// The script runner from a clean install (spec §3.6): run with `node
// scripts/ci/script-runs-install.mjs` after `npm run build`; CI runs it once
// per full run, in its release-checks job (ubuntu-latest, Node 22). The
// runner's platform launch tests run in the Run tests step of every cell
// (`npm test` or `npm run test:platform`).
//
// 1. Packs, from this checkout's builds, lib, script-runs and one launcher
//    (@mcp-abap-adt/core) with the packages of this repository it depends on
//    or takes as peers (server-runtime, background-runs-memory,
//    responsible-rules), so nothing of the release comes from the registry.
// 2. Installs the tarballs together into a fresh directory outside the
//    repository (`npm install --ignore-scripts`), as a consumer's tree looks.
// 3. Checks the install: every package of ours at the top level (none nested:
//    a nested copy is one the registry supplied instead), no `"link": true`
//    in the lockfile, every package of ours resolved from its tarball and
//    every other one from https://registry.npmjs.org/.
// 4. From that directory, resolves the launch configuration
//    (`launchConfiguration()`: the read grant where npm put QuickJS) — every
//    grant inside the install — forks the runner under the permission flags
//    and runs a script that makes two calls at once on sessions 0 and 1
//    (`parallelCalls` 2), answered out of order, and returns a value: the
//    runner starts, loads its WASM in its worker, sends both calls with their
//    sessions, and ends `done` with each answer where it belongs. The
//    launcher's own binary answers `--version`.
//
// No timer: every wait ends by the child's message or exit; CI's job cap
// bounds a hang. Exit 0 with one summary line, 1 naming what failed. The
// directory is removed at the end.
import { execFile, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..');
const require_ = createRequire(import.meta.url);
const { npmCommand } = require_('../portable/tools.cjs');
const { withoutNpmSettings } = require_('../portable/readings.cjs');
const npm = npmCommand();
const env = withoutNpmSettings(process.env);
const run = promisify(execFile);

const REGISTRY = 'https://registry.npmjs.org/';
const SCOPE = '@mcp-abap-adt/';
/** What is packed: lib, script-runs, one launcher and what it takes of ours. */
const PACKED = [
  '.',
  'background-runs-memory',
  'script-runs',
  'responsible-rules',
  'server-runtime',
  'server',
];

function fail(lines) {
  for (const line of lines) console.error(`script-runs install: ${line}`);
  process.exitCode = 1;
}

async function npmIn(work, args) {
  const { stdout } = await run(npm.cmd, [...npm.args, ...args], {
    cwd: work,
    env,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout;
}

const manifestAt = (dir) =>
  JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));

/** The install's own problems: nested copies of ours, links, foreign sources. */
function installProblems(work, ours) {
  const problems = [];
  const modules = path.join(work, 'node_modules');
  for (const name of ours) {
    const dir = path.join(modules, ...name.split('/'));
    if (!fs.existsSync(dir)) {
      problems.push(`${name} is not installed`);
      continue;
    }
    const nested = path.join(dir, 'node_modules', '@mcp-abap-adt');
    if (fs.existsSync(nested)) {
      for (const entry of fs.readdirSync(nested)) {
        if (ours.includes(`${SCOPE}${entry}`)) {
          problems.push(`${name} holds a nested ${SCOPE}${entry}`);
        }
      }
    }
  }
  const lock = JSON.parse(
    fs.readFileSync(path.join(work, 'package-lock.json'), 'utf8'),
  );
  for (const [where, entry] of Object.entries(lock.packages ?? {})) {
    if (where === '') continue;
    if (entry.link === true) problems.push(`${where} is a link`);
    const name = where.slice(where.lastIndexOf('node_modules/') + 13);
    const resolved = typeof entry.resolved === 'string' ? entry.resolved : '';
    if (ours.includes(name)) {
      if (!resolved.startsWith('file:') || !resolved.endsWith('.tgz')) {
        problems.push(
          `${name} came from ${resolved || 'nowhere'}, not its tarball`,
        );
      }
    } else if (!resolved.startsWith(REGISTRY)) {
      problems.push(
        `${where} came from ${resolved || 'nowhere'}, not the registry`,
      );
    }
  }
  return problems;
}

/** The probe run from the install: its report on stdout as one JSON line. */
const PROBE = `
const path = require('node:path');
const scriptRuns = require('@mcp-abap-adt/script-runs');
const report = { node: process.version, supported: scriptRuns.scriptRunsSupported() };
if (!report.supported) { console.log(JSON.stringify(report)); process.exit(0); }
const configuration = scriptRuns.launchConfiguration();
report.execArgv = configuration.execArgv;
const runner = scriptRuns.scriptRunner(configuration);
const child = runner.launch();
const messages = [];
report.calls = [];
const pending = [];
child.on('message', (raw) => {
  const message = runner.readMessage(raw);
  messages.push(message === undefined ? 'malformed' : message.type);
  if (message === undefined) return child.kill('SIGKILL');
  if (message.type === 'ready') {
    child.send({ type: 'start', parallelCalls: 2, script: [
      'const [first, second] = await Promise.all([',
      '  mcp.call("Echo", { text: "hello" }),',
      '  mcp.call("Echo", { text: "world" }, { session: 1 }),',
      ']);',
      'console.log("from the guest");',
      'return { sum: 1 + 2, echoed: [first.content[0].text, second.content[0].text] };',
    ].join('\\n') }, () => {});
  } else if (message.type === 'call') {
    report.calls.push({ name: message.name, args: message.args, session: message.session });
    pending.push(message);
    // Both calls in flight at once, answered out of order: the second first.
    if (pending.length === 2) {
      for (const call of pending.reverse()) {
        child.send({ type: 'answer', id: call.id, result: { content: [{ type: 'text', text: call.args.text }] } }, () => {});
      }
    }
  } else {
    report.end = message;
  }
});
child.on('exit', (code, signal) => {
  report.exit = { code, signal };
  report.messages = messages;
  console.log(JSON.stringify(report));
});
`;

async function main() {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'script-runs-install-'));
  try {
    const tarballs = [];
    for (const dir of PACKED) {
      const out = await npmIn(work, [
        'pack',
        '--ignore-scripts',
        path.join(repo, dir),
        '--pack-destination',
        work,
      ]);
      tarballs.push(path.join(work, out.trim().split('\n').at(-1)));
    }
    const ours = PACKED.map((dir) => manifestAt(path.join(repo, dir)).name);
    await npmIn(work, ['init', '-y']);
    await npmIn(work, [
      'install',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      ...tarballs,
    ]);
    const problems = installProblems(work, ours);
    if (problems.length > 0) return fail(problems);

    fs.writeFileSync(path.join(work, 'probe.cjs'), PROBE);
    const probe = spawnSync(process.execPath, ['probe.cjs'], {
      cwd: work,
      env,
      encoding: 'utf8',
    });
    const line = probe.stdout.trim().split('\n').at(-1) ?? '';
    let report;
    try {
      report = JSON.parse(line);
    } catch {
      return fail([
        `the probe answered no report (exit ${probe.status})`,
        probe.stderr,
      ]);
    }
    if (!report.supported) {
      return fail([`${report.node} cannot launch the runner (--permission)`]);
    }
    const modules = fs.realpathSync(path.join(work, 'node_modules'));
    const grants = report.execArgv.filter((flag) =>
      flag.startsWith('--allow-fs-read='),
    );
    const outside = grants
      .map((flag) => flag.slice('--allow-fs-read='.length))
      .filter(
        (dir) =>
          dir !== '.' && dir !== modules && !dir.startsWith(modules + path.sep),
      );
    const expected = {
      flags: ['--permission', '--allow-worker'],
      calls: [
        { name: 'Echo', args: { text: 'hello' }, session: 0 },
        { name: 'Echo', args: { text: 'world' }, session: 1 },
      ],
      end: {
        type: 'done',
        result: { sum: 3, echoed: ['hello', 'world'] },
        log: ['from the guest'],
      },
      exit: { code: 0, signal: null },
    };
    const got = {
      flags: report.execArgv.filter(
        (flag) => !flag.startsWith('--allow-fs-read='),
      ),
      calls: report.calls,
      end: report.end,
      exit: report.exit,
    };
    const differs = JSON.stringify(got) !== JSON.stringify(expected);
    if (
      differs ||
      outside.length > 0 ||
      !grants.includes('--allow-fs-read=.')
    ) {
      return fail([
        `expected ${JSON.stringify(expected)}`,
        `got ${JSON.stringify(got)}`,
        ...outside.map((dir) => `a grant outside the install: ${dir}`),
      ]);
    }
    const bin = path.join(
      modules,
      '@mcp-abap-adt',
      'core',
      'bin',
      'mcp-abap-adt.js',
    );
    const version = spawnSync(process.execPath, [bin, '--version'], {
      cwd: work,
      env,
      encoding: 'utf8',
    });
    const coreVersion = manifestAt(path.join(repo, 'server')).version;
    if (version.status !== 0 || !version.stdout.includes(coreVersion)) {
      return fail([
        `mcp-abap-adt --version answered ${version.status}: ${version.stdout}${version.stderr}`,
      ]);
    }
    console.log(
      `OK: ${report.node} ${process.platform}-${process.arch}: ${ours.length} packed packages installed clean; the runner ran a script of two parallel calls under ${report.execArgv.length} flags (${grants.length} read grants) and ended done; mcp-abap-adt ${coreVersion} answers`,
    );
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

main().catch((error) => {
  fail([error instanceof Error ? error.message : String(error)]);
});
