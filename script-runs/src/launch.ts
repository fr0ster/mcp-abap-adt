/**
 * The child's launch (spec §3.1, §3.2): the server forks the runner under
 * Node's permission model with an explicit configuration, nothing inherited.
 *
 * - `execArgv` is the permission flag, `--allow-worker` (the runner's one
 *   worker, spec §3.3) and the read grant — never the parent's flags;
 * - the read grant is the directory of the runner package and of each
 *   QuickJS package it loads, as `require.resolve` finds them from the
 *   package that depends on them, so a hoisted or a nested npm layout is
 *   granted where it is;
 * - `env: {}`, `cwd` the runner package, no stdio but the IPC channel
 *   (a stdio MCP server owns stdout), JSON serialisation.
 *
 * The permission model is supplementary (spec §3.1): the guest has no host
 * API for files, processes, workers or the network either way. Node before
 * 25 has no network scope, so such a child is not denied the network.
 *
 * Measured (2026-12-03, Docker `node:<version>`): 22.13.0, 22.23.4, 24.20.0
 * and 26.13.1 run a script under this configuration. 22.12.0, the last with
 * only `--experimental-permission`, does not resolve a package under a
 * per-package read grant: its runner answers `failed` ("could not start
 * QuickJS") and no script runs there.
 */

import { type ChildProcess, type ForkOptions, fork } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

/** What the server forks the runner with. */
export interface LaunchConfiguration {
  /** The runner module, `@mcp-abap-adt/script-runs/runner`. */
  readonly modulePath: string;
  /** The child's Node flags; `options.execArgv` is this array. */
  readonly execArgv: string[];
  readonly options: ForkOptions;
}

/**
 * Whether the running Node can launch the runner: it has `--permission`
 * (22.13 and later). Node 22.0–22.12, with only `--experimental-permission`,
 * cannot resolve the QuickJS packages under the read grant (measured on
 * 22.12.0), so a host registers no script tools there.
 */
export function scriptRunsSupported(): boolean {
  return process.allowedNodeEnvironmentFlags.has('--permission');
}

/**
 * `--permission` where the running Node has it (22.13 and later, 23.5 and
 * later), else its earlier name.
 */
function permissionFlag(): string {
  return process.allowedNodeEnvironmentFlags.has('--permission')
    ? '--permission'
    : '--experimental-permission';
}

/** The `name` of the manifest in `dir`, if it has one. */
function manifestName(dir: string): string | undefined {
  const manifest = path.join(dir, 'package.json');
  if (!fs.existsSync(manifest)) return undefined;
  // A file outside the type system: only a string `name` is read.
  const parsed: unknown = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  return typeof parsed === 'object' &&
    parsed !== null &&
    'name' in parsed &&
    typeof parsed.name === 'string'
    ? parsed.name
    : undefined;
}

/**
 * The directory of the package `name`, from a file `require.resolve` found
 * for it: the nearest directory above holding the manifest of that name.
 */
function packageDir(name: string, resolved: string): string {
  let dir = path.dirname(resolved);
  while (manifestName(dir) !== name) {
    const parent = path.dirname(dir);
    if (parent === dir) {
      throw new Error(`script runs: no package directory for ${name}`);
    }
    dir = parent;
  }
  return dir;
}

/**
 * The read grant: the runner package, then each QuickJS package and its
 * dependency, resolved from the package that depends on it. The versions
 * are pinned exactly (spec §3.6), so this is their whole dependency closure;
 * `launch.test.ts` walks the installed manifests and holds the two equal.
 */
function readGrant(runnerDir: string): string[] {
  const core = packageDir(
    'quickjs-emscripten-core',
    require.resolve('quickjs-emscripten-core', { paths: [runnerDir] }),
  );
  const variant = packageDir(
    '@jitl/quickjs-wasmfile-release-sync',
    require.resolve('@jitl/quickjs-wasmfile-release-sync', {
      paths: [runnerDir],
    }),
  );
  const coreFfi = packageDir(
    '@jitl/quickjs-ffi-types',
    require.resolve('@jitl/quickjs-ffi-types', { paths: [core] }),
  );
  const variantFfi = packageDir(
    '@jitl/quickjs-ffi-types',
    require.resolve('@jitl/quickjs-ffi-types', { paths: [variant] }),
  );
  return [...new Set([runnerDir, core, variant, coreFfi, variantFfi])];
}

/**
 * The launch's configuration, resolved now: the server resolves it once at
 * start and forks each run's child with it. `modulePath` is the runner
 * module as `require.resolve` finds `@mcp-abap-adt/script-runs/runner`; the
 * test build, which holds the runner where no manifest names it, passes its
 * compiled one.
 */
export function launchConfiguration(
  modulePath: string = require.resolve('@mcp-abap-adt/script-runs/runner'),
): LaunchConfiguration {
  // The runner module is `<package>/<build>/runner/runner.js`.
  const runnerDir = path.dirname(path.dirname(path.dirname(modulePath)));
  const execArgv = [
    permissionFlag(),
    '--allow-worker',
    ...readGrant(runnerDir).map((dir) => `--allow-fs-read=${dir}`),
  ];
  return {
    modulePath,
    execArgv,
    options: {
      execArgv,
      env: {},
      cwd: runnerDir,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      serialization: 'json',
    },
  };
}

/** Forks one run's child with `configuration`. */
export function launchRunner(
  configuration: LaunchConfiguration = launchConfiguration(),
): ChildProcess {
  return fork(configuration.modulePath, [], configuration.options);
}
