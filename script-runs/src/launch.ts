/**
 * The child's launch (spec §3.1, §3.2): the server forks the runner under
 * Node's permission model with an explicit configuration, nothing inherited.
 *
 * - `execArgv` is the permission flag, `--allow-worker` (the runner's one
 *   worker, spec §3.3) and the read grant — never the parent's flags;
 * - the read grant is the runner package — `.`, which Node resolves against
 *   the child's `cwd`, the runner package — and each QuickJS package with
 *   its dependencies where Node's module lookup finds them: the two this
 *   package depends on by `require.resolve`, theirs by the `node_modules`
 *   lookup from the package that depends on them, so a hoisted or a nested
 *   npm layout is granted where it is;
 * - `env: {}`, `cwd` the runner package, no stdio but the IPC channel
 *   (a stdio MCP server owns stdout), JSON serialisation.
 *
 * The runner package is the one this module belongs to: the runner and the
 * package directory are found by this module's own location, never by a
 * name.
 *
 * The permission model is supplementary (spec §3.1): the guest has no host
 * API for files, processes, workers or the network either way. Node before
 * 25 has no network scope, so such a child is not denied the network.
 *
 * Measured (2026-12-03, Docker `node:<version>`): 22.13.0, 22.23.4, 24.20.0
 * and 26.13.1 run a script under this configuration. 22.12.0, the last with
 * only `--experimental-permission`, does not resolve a package under a
 * per-package read grant, so the launch needs `--permission`
 * (`scriptRunsSupported`) and refuses in fixed words without it.
 */

import { type ChildProcess, type ForkOptions, fork } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { isSea } from 'node:sea';

/** The runner module, beside this one in the package's build. */
const RUNNER_MODULE = path.join(__dirname, 'runner', 'runner.js');
/** The guest module the runner's worker loads, beside the runner. */
const GUEST_MODULE = path.join(__dirname, 'runner', 'guest.js');
/** The runner package: the parent of the build directory. */
const RUNNER_PACKAGE = path.join(__dirname, '..');

/**
 * What the server forks each run's child with, resolved once at its start
 * (`launchConfiguration`).
 */
export interface LaunchConfiguration {
  /** The child's Node flags; `options.execArgv` is this array. */
  readonly execArgv: string[];
  readonly options: ForkOptions;
}

/**
 * Whether this process can launch the runner: it is no single executable
 * and its Node has `--permission` (22.13 and later). A single executable
 * (Node's SEA, as the portable builds are) carries no runner file and no
 * QuickJS module on disk, and its `require` loads built-in modules only.
 * Node 22.0–22.12, with only `--experimental-permission`, cannot resolve the
 * QuickJS packages under the read grant (measured on 22.12.0). A host
 * registers no script tools where this is false.
 */
export function scriptRunsSupported(): boolean {
  return !isSea() && process.allowedNodeEnvironmentFlags.has('--permission');
}

/** What `launchConfiguration` throws on a Node without `--permission`. */
export const SCRIPT_RUNS_UNSUPPORTED =
  'script runs need Node 22.13 or later (--permission) and an installed server, not a single executable';

/** What `launchConfiguration` throws where the runner's own files are missing. */
export const SCRIPT_RUNNER_FILES_MISSING =
  "script runs: the runner's files are missing from the installed package";

/** A package's manifest: its `name` and the names it depends on. */
interface Manifest {
  readonly name: string | undefined;
  readonly dependencies: string[];
}

/** The manifest in `dir`, if it has one — a file outside the type system. */
function manifestIn(dir: string): Manifest | undefined {
  const file = path.join(dir, 'package.json');
  if (!fs.existsSync(file)) return undefined;
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null) return undefined;
  const name =
    'name' in parsed && typeof parsed.name === 'string'
      ? parsed.name
      : undefined;
  const dependencies =
    'dependencies' in parsed &&
    typeof parsed.dependencies === 'object' &&
    parsed.dependencies !== null
      ? Object.keys(parsed.dependencies)
      : [];
  return { name, dependencies };
}

/**
 * The directory of the package `name` holding `resolved`, a file
 * `require.resolve` found for it: the nearest directory above whose
 * manifest has that name.
 */
function packageHolding(name: string, resolved: string): string {
  let dir = path.dirname(resolved);
  while (manifestIn(dir)?.name !== name) {
    const parent = path.dirname(dir);
    if (parent === dir) {
      throw new Error(`script runs: no package directory for ${name}`);
    }
    dir = parent;
  }
  return fs.realpathSync(dir);
}

/**
 * The directory of the package `name` as Node's `node_modules` lookup finds
 * it from the package in `from`: `node_modules/<name>` in `from`, then in
 * each directory above that is not itself a `node_modules`.
 */
function packageFrom(name: string, from: string): string {
  let dir = from;
  for (;;) {
    if (path.basename(dir) !== 'node_modules') {
      const candidate = path.join(dir, 'node_modules', ...name.split('/'));
      if (manifestIn(candidate)?.name === name) {
        return fs.realpathSync(candidate);
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      throw new Error(`script runs: ${name} is not installed`);
    }
    dir = parent;
  }
}

/**
 * The QuickJS packages and every package they depend on, each where Node
 * finds it. The two this package depends on are named here, as in its
 * manifest (`launch.test.ts` holds the two lists equal); below them the
 * installed manifests are walked.
 */
function quickJsPackages(): string[] {
  const found = new Set<string>();
  const walk = (dir: string): void => {
    if (found.has(dir)) return;
    found.add(dir);
    for (const name of manifestIn(dir)?.dependencies ?? []) {
      walk(packageFrom(name, dir));
    }
  };
  walk(
    packageHolding(
      'quickjs-emscripten-core',
      require.resolve('quickjs-emscripten-core'),
    ),
  );
  walk(
    packageHolding(
      '@jitl/quickjs-ng-wasmfile-release-sync',
      require.resolve('@jitl/quickjs-ng-wasmfile-release-sync'),
    ),
  );
  return [...found];
}

/**
 * The launch's configuration, resolved now: the server resolves it once at
 * start and forks each run's child with it (`launchRunner`).
 */
export function launchConfiguration(): LaunchConfiguration {
  // A host checks `scriptRunsSupported()` first; one that does not gets
  // these fixed words, never a child that cannot start QuickJS.
  if (!scriptRunsSupported()) throw new Error(SCRIPT_RUNS_UNSUPPORTED);
  // The files the launch forks and the runner's worker loads: an install
  // without them would list script tools no run could start.
  if (!fs.existsSync(RUNNER_MODULE) || !fs.existsSync(GUEST_MODULE)) {
    throw new Error(SCRIPT_RUNNER_FILES_MISSING);
  }
  const execArgv = [
    '--permission',
    '--allow-worker',
    '--allow-fs-read=.',
    ...quickJsPackages().map((dir) => `--allow-fs-read=${dir}`),
  ];
  return {
    execArgv,
    options: {
      execArgv,
      env: {},
      cwd: RUNNER_PACKAGE,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      serialization: 'json',
    },
  };
}

/** Forks one run's child with the configuration resolved at start. */
export function launchRunner(configuration: LaunchConfiguration): ChildProcess {
  return fork(RUNNER_MODULE, [], configuration.options);
}
