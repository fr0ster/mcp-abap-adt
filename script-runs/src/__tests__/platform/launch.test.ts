/**
 * The child's launch (spec §3.1, §3.2): the configuration the server forks
 * the runner with, and what a child launched with it can and cannot do.
 *
 * Runs wherever the unit suite runs — `ci.yml`'s matrix is Linux, macOS and
 * Windows on Node 22 and 24, measured here on Linux; the clean install from
 * packed tarballs under the same flags is Task 8's CI step (spec §3.6).
 * Every cell of that matrix has `--permission` (Node 22.13 and later); a
 * Node without it is simulated through `process.allowedNodeEnvironmentFlags`.
 */

import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import fsModule, * as fs from 'node:fs';
import * as path from 'node:path';
import seaModule from 'node:sea';
import { describe, it, mock } from 'node:test';
import { repositoryRoot } from '../../../../src/__tests__/helpers/repoRoot';
import * as scriptRuns from '../../index';
import {
  launchConfiguration,
  launchRunner,
  SCRIPT_RUNNER_FILES_MISSING,
} from '../../launch';
import { type ChildToParent, QUICKJS_NOT_STARTED } from '../../runner/wire';
import type { ProbeReport } from '../fixtures/permissionProbe';
import { Inbox } from '../helpers/inbox';

/** The runner package as the test build holds it: `script-runs/`. */
const PACKAGE_DIR = path.join(__dirname, '..', '..', '..');
/** The runner the test build compiled. */
const RUNNER = path.join(PACKAGE_DIR, 'src', 'runner', 'runner.js');
const PROBE = path.join(__dirname, '..', 'fixtures', 'permissionProbe.js');
const REPO = repositoryRoot(__dirname);

/** The directory of the package `name` whose entry is `entry`. */
function packageDirOf(name: string, entry: string): string {
  let dir = path.dirname(entry);
  for (;;) {
    const manifest = path.join(dir, 'package.json');
    if (
      fs.existsSync(manifest) &&
      JSON.parse(fs.readFileSync(manifest, 'utf8')).name === name
    ) {
      return dir;
    }
    const parent = path.dirname(dir);
    assert.notEqual(parent, dir, `no package directory for ${name}`);
    dir = parent;
  }
}

/**
 * The runner package's dependencies and theirs, each found by
 * `require.resolve` from the package that depends on it, walked from the
 * runner's own manifest — independent of the list the launch keeps.
 */
function dependencyClosure(): string[] {
  const found = new Set<string>();
  const manifestOf = (dir: string): Record<string, string> =>
    JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
      .dependencies ?? {};
  const walk = (names: string[], from: string): void => {
    for (const name of names) {
      const dir = packageDirOf(name, require.resolve(name, { paths: [from] }));
      if (found.has(dir)) continue;
      found.add(dir);
      walk(Object.keys(manifestOf(dir)), dir);
    }
  };
  walk(Object.keys(manifestOf(path.join(REPO, 'script-runs'))), PACKAGE_DIR);
  return [...found];
}

/** Whether `file` lies inside `dir`. */
function inside(dir: string, file: string): boolean {
  const relative = path.relative(dir, file);
  return (
    relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
  );
}

type End = Extract<ChildToParent, { type: 'done' | 'failed' }>;

describe('scriptRunsSupported', () => {
  it('is true exactly where the running Node has --permission (22.13 and later)', () => {
    assert.equal(
      scriptRuns.scriptRunsSupported(),
      process.allowedNodeEnvironmentFlags.has('--permission'),
    );
  });

  it('answers by the flag, not by the version string', () => {
    const flags = process.allowedNodeEnvironmentFlags;
    const without = new Set([...flags].filter((f) => f !== '--permission'));
    Object.defineProperty(process, 'allowedNodeEnvironmentFlags', {
      value: without,
      configurable: true,
    });
    try {
      assert.equal(scriptRuns.scriptRunsSupported(), false);
    } finally {
      Object.defineProperty(process, 'allowedNodeEnvironmentFlags', {
        value: flags,
        configurable: true,
      });
    }
    assert.equal(scriptRuns.scriptRunsSupported(), flags.has('--permission'));
  });
});

describe('scriptRunsSupported in a single executable', () => {
  it('is false where the process is a single executable (a portable build), whatever its Node', () => {
    const isSea = mock.method(seaModule, 'isSea', () => true);
    try {
      assert.equal(scriptRuns.scriptRunsSupported(), false);
      assert.throws(
        () => scriptRuns.launchConfiguration(),
        (error: unknown) =>
          error instanceof Error &&
          error.message === scriptRuns.SCRIPT_RUNS_UNSUPPORTED,
      );
    } finally {
      isSea.mock.restore();
    }
  });
});

describe("the child's launch", () => {
  it('is refused in fixed words where the running Node has no --permission', () => {
    const flags = process.allowedNodeEnvironmentFlags;
    Object.defineProperty(process, 'allowedNodeEnvironmentFlags', {
      value: new Set([...flags].filter((f) => f !== '--permission')),
      configurable: true,
    });
    try {
      assert.throws(() => launchConfiguration(), {
        message: scriptRuns.SCRIPT_RUNS_UNSUPPORTED,
      });
    } finally {
      Object.defineProperty(process, 'allowedNodeEnvironmentFlags', {
        value: flags,
        configurable: true,
      });
    }
  });

  for (const missing of ['runner.js', 'guest.js']) {
    it(`is refused in fixed words where the runner's ${missing} is missing from the install`, () => {
      const exists = fsModule.existsSync;
      const existsSync = mock.method(
        fsModule,
        'existsSync',
        (file: fs.PathLike) =>
          !(
            typeof file === 'string' &&
            path.basename(file) === missing &&
            path.basename(path.dirname(file)) === 'runner'
          ) && exists(file),
      );
      try {
        assert.throws(() => launchConfiguration(), {
          message: SCRIPT_RUNNER_FILES_MISSING,
        });
      } finally {
        existsSync.mock.restore();
      }
      // Present, the same configuration resolves.
      assert.ok(launchConfiguration().execArgv.length > 2);
    });
  }

  it('forks the runner with exactly the configuration of spec §3.2', () => {
    const configuration = launchConfiguration();
    // `.` is the runner package: Node resolves a grant against the child's
    // `cwd` (the probe case below reads inside it and is refused outside).
    const grants = ['.', ...dependencyClosure()];
    assert.deepEqual(configuration.execArgv.slice(0, 2), [
      '--permission',
      '--allow-worker',
    ]);
    const granted = configuration.execArgv.slice(2);
    assert.deepEqual(
      [...granted].sort(),
      grants.map((dir) => `--allow-fs-read=${dir}`).sort(),
    );
    assert.equal(new Set(granted).size, granted.length, 'a grant repeated');

    assert.deepEqual(configuration.options, {
      execArgv: configuration.execArgv,
      env: {},
      cwd: PACKAGE_DIR,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      serialization: 'json',
    });
  });

  it('grants the QuickJS package, its ES module entry and WASM file included, where npm put it', () => {
    const { execArgv } = launchConfiguration();
    const dirs = execArgv
      .filter((flag) => flag.startsWith('--allow-fs-read='))
      .map((flag) => flag.slice('--allow-fs-read='.length))
      .map((dir) => path.resolve(PACKAGE_DIR, dir));
    for (const file of [
      require.resolve('quickjs-wasi', { paths: [PACKAGE_DIR] }),
      require.resolve('quickjs-wasi/quickjs.wasm', { paths: [PACKAGE_DIR] }),
    ]) {
      assert.ok(
        dirs.some((dir) => inside(dir, file)),
        `${file} is outside every grant`,
      );
    }
  });

  it("takes nothing of the parent's execArgv", () => {
    const parentFlags = [
      '--inspect',
      '--require',
      'x',
      '--import',
      'y',
      '--loader',
      'z',
      '--stack-size=4000',
    ];
    const original = [...process.execArgv];
    process.execArgv.push(...parentFlags);
    let configuration: ReturnType<typeof launchConfiguration>;
    try {
      configuration = launchConfiguration();
    } finally {
      process.execArgv.splice(0, process.execArgv.length, ...original);
    }
    for (const flag of [...parentFlags, ...original]) {
      assert.ok(
        !configuration.execArgv.includes(flag),
        `${flag} reached the child`,
      );
    }
    assert.deepEqual(configuration.execArgv, launchConfiguration().execArgv);
    assert.equal(configuration.options.execArgv, configuration.execArgv);
  });

  it('runs a script end to end under the permission flags, the worker started', async () => {
    const inbox = new Inbox(launchRunner(launchConfiguration()));
    assert.deepEqual(await inbox.next(), { type: 'ready' });
    inbox.send({
      type: 'start',
      script: [
        "console.log('before');",
        "const answer = await mcp.call('Echo', { n: 1 });",
        'return {',
        '  text: answer.content[0].text,',
        '  reachable: [typeof require, typeof process, typeof Worker,',
        '    typeof setTimeout, typeof globalThis.os, typeof globalThis.std],',
        '};',
      ].join('\n'),
      parallelCalls: 1,
    });
    const call = await inbox.next();
    assert.deepEqual(call, {
      type: 'call',
      id: 1,
      name: 'Echo',
      args: { n: 1 },
      session: 0,
      log: ['before'],
    });
    inbox.send({
      type: 'answer',
      id: 1,
      result: { content: [{ type: 'text', text: 'echoed' }] },
    });
    const end = (await inbox.next()) as End;
    assert.deepEqual(end, {
      type: 'done',
      result: {
        text: 'echoed',
        reachable: Array(6).fill('undefined'),
      },
      log: [],
    });
    assert.equal(await inbox.exited, 0);
  });

  it('the child cannot write, spawn or read outside its grant; workers are the runner’s', async () => {
    const configuration = launchConfiguration();
    const written = path.join(PACKAGE_DIR, 'permission-probe-written');
    const inbox = new Inbox(fork(PROBE, [], configuration.options));
    inbox.send({
      outside: path.join(REPO, 'package.json'),
      inside: path.join(PACKAGE_DIR, 'src', 'runner', 'runner.js'),
      written,
    });
    const report = (await inbox.next()) as ProbeReport;
    const exists = fs.existsSync(written);
    if (exists) fs.rmSync(written);
    assert.equal(exists, false, 'the child wrote a file');
    assert.deepEqual(report.attempts, {
      write: 'ERR_ACCESS_DENIED',
      spawn: 'ERR_ACCESS_DENIED',
      readOutside: 'ERR_ACCESS_DENIED',
      readInside: 'allowed',
    });
    assert.deepEqual(report.has, {
      'fs.write': false,
      child: false,
      addon: false,
      'fs.read outside': false,
      'fs.read inside': true,
      // Node grants worker threads as a whole: `--allow-worker` lets the
      // runner start its one worker (spec §3.3), and nothing in Node counts
      // them. One worker is the runner's own code; the guest reaches no
      // `Worker` (the end-to-end case above).
      worker: true,
    });
    // Node 25 and later deny the network under the permission model; before
    // 25 it has no network scope (spec §3.1).
    if (report.net !== undefined) assert.equal(report.net, false);
    assert.equal(await inbox.exited, 0);
  });

  it('a refused worker ends the run failed in fixed words, exit 1', async () => {
    const configuration = launchConfiguration();
    const execArgv = configuration.execArgv.filter(
      (flag) => flag !== '--allow-worker',
    );
    assert.equal(execArgv.length, configuration.execArgv.length - 1);
    const inbox = new Inbox(
      fork(RUNNER, [], {
        ...configuration.options,
        execArgv,
      }),
    );
    assert.deepEqual(await inbox.next(), {
      type: 'failed',
      error: { message: QUICKJS_NOT_STARTED },
      log: [],
      fault: { cause: 'worker-error', error_class: 'Error' },
    });
    assert.equal(await inbox.exited, 1);
  });

  it("QuickJS not readable under the grant: failed in the start's words, the cause named", async () => {
    const configuration = launchConfiguration();
    const engineDir = path.dirname(
      require.resolve('quickjs-wasi/package.json', { paths: [PACKAGE_DIR] }),
    );
    const execArgv = configuration.execArgv.filter(
      (flag) =>
        path.resolve(PACKAGE_DIR, flag.slice('--allow-fs-read='.length)) !==
        engineDir,
    );
    assert.equal(execArgv.length, configuration.execArgv.length - 1);
    const inbox = new Inbox(
      fork(RUNNER, [], {
        ...configuration.options,
        execArgv,
      }),
    );
    const end = await inbox.next();
    assert.deepEqual(end, {
      type: 'failed',
      error: { message: QUICKJS_NOT_STARTED },
      log: [],
      fault: { cause: 'guest-host-exception', error_class: 'Error' },
    });
    assert.equal(await inbox.exited, 1);
  });
});
