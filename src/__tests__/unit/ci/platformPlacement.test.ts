/**
 * The platform part's placement: a unit test that starts a process lies in
 * one of the platform roots (`npm run test:platform`'s `--root` directories,
 * read from package.json), so the cells that run only the platform part
 * (Ubuntu / Node 24, macOS and Windows) run it too.
 *
 * What it detects, by reading each source as plain text (no regular
 * expression, no TypeScript program):
 * - in every test file (`….test.ts` under a `__tests__` directory of the
 *   runner's test roots) the unit run selects — outside the live roots, the
 *   runs of their own (`tools/separate-runs.json`) and the platform roots —
 *   an import statement (a line starting with `import `, up to its `from`)
 *   that takes a value binding — a named one that starts a process, a
 *   default one or a namespace — from a process module (`PROCESS_MODULES`:
 *   `node:child_process`, `child_process`, the MCP SDK's stdio client), or a
 *   process-starting export of a named helper (`PROCESS_HELPERS`, the
 *   relative specifier resolved to its repository path, `./x` and `./x.js`
 *   alike to `x.ts`); and a `require(…)`
 *   or `import(…)` of a process module written with its specifier as a
 *   quoted literal;
 * - in every other TypeScript source under those `__tests__` directories
 *   outside the live roots (a helper of the unit run; fixtures aside), the
 *   same imports: such a helper is named in `PROCESS_HELPERS`, so a new
 *   process-starting helper is found; and every value export of a named
 *   source (a line starting `export function`, `export const`, `export
 *   class`, …; any other non-type `export` line kept whole) is classified
 *   there as starting a process or not, and every classified name is
 *   exported, so a new export of a named helper is classified when it is
 *   added. `script-runs/src/launch.ts` is named beside the helpers: its
 *   `launchRunner` forks the script runner, and the script-run harness's
 *   `realRunner` calls it.
 *
 * What it does not detect: a test that starts a process through production
 * code other than `launchRunner` or a script it calls in its own process, an `export … from`
 * re-export (a package's index re-exporting a starter, such as
 * `@mcp-abap-adt/script-runs`'s), a `require` of a helper, a helper under the live roots that is
 * not named (they serve the live suites; `testers/hardMode.ts` is named), a
 * specifier built at run time, an
 * import whose line does not start with `import `, and anything else that
 * depends on the platform without starting a process — file modes, links,
 * watchers, FIFOs, a branch on `process.platform`. Those are placed by hand
 * (TESTING_GUIDE.md, "The platform part").
 */

import assert from 'node:assert/strict';
import { type Dirent, readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { before, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';
import { repositoryRoot } from '../../helpers/repoRoot';

const REPO = repositoryRoot(__dirname);

/** The modules whose value bindings start a process. */
const PROCESS_MODULES: Readonly<Record<string, readonly string[]>> = {
  'node:child_process': [
    'spawn',
    'spawnSync',
    'exec',
    'execSync',
    'execFile',
    'execFileSync',
    'fork',
  ],
  child_process: [
    'spawn',
    'spawnSync',
    'exec',
    'execSync',
    'execFile',
    'execFileSync',
    'fork',
  ],
  '@modelcontextprotocol/sdk/client/stdio.js': ['StdioClientTransport'],
};

/**
 * A registered helper's value exports, every one classified: those that
 * start a process (`starts`) and those that do not (`startsNone`).
 */
interface ProcessHelper {
  readonly starts: readonly string[];
  readonly startsNone: readonly string[];
}

/**
 * The sources that start a process, by repository path — the test helpers,
 * and `script-runs/src/launch.ts`, whose `launchRunner` a helper calls —
 * with every value export classified, so a new export is classified when
 * it is added.
 */
const PROCESS_HELPERS: Readonly<Record<string, ProcessHelper>> = {
  'src/__tests__/helpers/installedRelease.ts': {
    starts: ['packRelease', 'installPackedRelease'],
    startsNone: ['ROOT', 'RELEASE_DIRS', 'installedFile'],
  },
  'src/__tests__/helpers/plainNode.ts': {
    starts: ['runPlainNode'],
    startsNone: ['killPlainNodeChildren'],
  },
  'src/__tests__/helpers/platform.ts': {
    starts: ['spawnOptionsForNpm', 'tsxCommand'],
    startsNone: ['globSync'],
  },
  'src/__tests__/helpers/scenarioOutput.ts': {
    starts: ['runScenarioOutput'],
    startsNone: ['killScenarioChildren'],
  },
  'src/__tests__/integration/helpers/testers/hardMode.ts': {
    starts: [
      'startChild',
      'launchStdio',
      'launchHttp',
      'launchStdioScript',
      'launchHttpScript',
      'createHardModeClient',
      'initConfText',
    ],
    startsNone: [
      'getHardModeConfig',
      'binaryPath',
      'siblingModules',
      'childEnvironment',
      'McpSession',
      'childOf',
      'stdioReady',
      'LISTENING_LINE',
      'httpReady',
      'destinationArgs',
      'sessionHeaders',
      'isHardModeEnabled',
      'resolveEntityFromHandlerName',
      'testConnectionLogOn',
      'toolCandidates',
      'callTool',
      'parseToolText',
    ],
  },
  'src/__tests__/unit/platform/httpTransport/helpers/selfSignedCert.ts': {
    starts: ['createSelfSignedCert'],
    startsNone: [],
  },
  'src/__tests__/unit/runner/toolRuns.ts': {
    starts: ['runNode', 'runTool'],
    startsNone: [
      'REPO',
      'environment',
      'FIXTURES',
      'temporaryDir',
      'writeAt',
      'recorded',
      'filesUnder',
      'fixtureRepo',
      'nodeTestSource',
    ],
  },
  'src/__tests__/unit/scriptRuns/runHarness.ts': {
    starts: ['realRunner'],
    startsNone: [
      'CALLER',
      'deferred',
      'settledWithin',
      'until',
      'turns',
      'FakeChild',
      'fakeRunner',
      'fakeConnection',
      'RecordingStore',
      'siteTool',
      'testTools',
      'TestGroup',
      'sapConnection',
      'testEntries',
      'stand',
      'boundRuns',
      'answerInRun',
      'untilOrSettled',
      'READ_ONLY_TEST_TOOLS',
      'memoryResources',
    ],
  },
  'script-runs/src/launch.ts': {
    starts: ['launchRunner'],
    startsNone: [
      'scriptRunsSupported',
      'SCRIPT_RUNS_UNSUPPORTED',
      'SCRIPT_RUNNER_FILES_MISSING',
      'launchConfiguration',
    ],
  },
  'server-runtime/src/stdio/__tests__/helpers/launcherStdout.ts': {
    starts: ['childStart'],
    startsNone: [],
  },
};

/** The declarations a value export starts with; a type or interface is none. */
const VALUE_EXPORTS = [
  'export async function ',
  'export function ',
  'export const ',
  'export let ',
  'export class ',
  'export abstract class ',
  'export enum ',
];

/**
 * The value exports of `text`, by name: a line that starts with one of
 * `VALUE_EXPORTS` names the identifier after it; any other `export` line
 * that is not a type's (`export default`, `export {`, `export *`) is kept
 * whole, so it is never classified by accident.
 */
function valueExports(text: string): string[] {
  const names: string[] = [];
  for (const line of text.split('\n')) {
    if (!line.startsWith('export ')) continue;
    if (
      line.startsWith('export interface ') ||
      line.startsWith('export type ') ||
      line.startsWith('export declare ')
    )
      continue;
    const head = VALUE_EXPORTS.find((each) => line.startsWith(each));
    if (head === undefined) {
      names.push(line.trim());
      continue;
    }
    let end = head.length;
    while (end < line.length && IDENTIFIER.includes(line.charAt(end))) end += 1;
    names.push(line.slice(head.length, end));
  }
  return names;
}

/** The characters of an identifier. */
const IDENTIFIER =
  'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_$';

/** The directories a helper scan never enters: fixtures are no helpers. */
const FIXTURE_DIRECTORIES = ['__fixtures__', 'fixtures'];

/** One import of a source: its specifier and the bindings it takes. */
interface Import {
  readonly specifier: string;
  /** The imported names; `all` for a default or namespace binding. */
  readonly bindings: readonly string[] | 'all';
}

/** The specifier after the last ` from ` of a statement, or undefined. */
function specifierOf(statement: string): string | undefined {
  const at = statement.lastIndexOf('from ');
  if (at < 0) return undefined;
  const quote = statement.charAt(at + 'from '.length);
  if (quote !== "'" && quote !== '"') return undefined;
  const start = at + 'from '.length + 1;
  const end = statement.indexOf(quote, start);
  return end < 0 ? undefined : statement.slice(start, end);
}

/** The value bindings of an import clause (between `import` and `from`). */
function bindingsOf(clause: string): readonly string[] | 'all' {
  const open = clause.indexOf('{');
  const outside = open < 0 ? clause : clause.slice(0, open);
  if (outside.includes('*') || outside.replaceAll(',', '').trim() !== '')
    return 'all';
  if (open < 0) return [];
  const close = clause.indexOf('}', open);
  return clause
    .slice(open + 1, close < 0 ? undefined : close)
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '' && !part.startsWith('type '))
    .map((part) => part.split(' as ')[0]?.trim() ?? part);
}

/** Every import statement and quoted process-module load of `text`. */
function importsOf(text: string): Import[] {
  const found: Import[] = [];
  const lines = text.split('\n');
  for (let at = 0; at < lines.length; at += 1) {
    const first = lines[at]?.trimStart() ?? '';
    if (!first.startsWith('import ')) continue;
    let statement = first;
    while (specifierOf(statement) === undefined && at + 1 < lines.length) {
      if (statement.trimEnd().endsWith(';')) break;
      at += 1;
      statement = `${statement} ${lines[at]?.trim() ?? ''}`;
    }
    const specifier = specifierOf(statement);
    if (specifier === undefined || statement.startsWith('import type ')) {
      continue;
    }
    const clause = statement.slice(
      'import '.length,
      statement.lastIndexOf('from '),
    );
    found.push({ specifier, bindings: bindingsOf(clause) });
  }
  for (const module of Object.keys(PROCESS_MODULES)) {
    for (const quote of ["'", '"']) {
      for (const call of ['require(', 'import(']) {
        if (text.includes(`${call}${quote}${module}${quote})`))
          found.push({ specifier: module, bindings: 'all' });
      }
    }
  }
  return found;
}

/**
 * The repository path a relative specifier of `file` names, else the
 * specifier: its TypeScript source, whether the specifier names it bare
 * (`./launch`) or by its compiled name (`./launch.js`).
 */
function resolved(file: string, specifier: string): string {
  if (!specifier.startsWith('.')) return specifier;
  const joined = path.posix.join(path.posix.dirname(file), specifier);
  return joined.endsWith('.js')
    ? `${joined.slice(0, -'.js'.length)}.ts`
    : `${joined}.ts`;
}

/** What of `file`'s imports starts a process: `module: binding` lines. */
function processStarts(file: string, text: string): string[] {
  const starts: string[] = [];
  for (const { specifier, bindings } of importsOf(text)) {
    const target = resolved(file, specifier);
    const starting = PROCESS_MODULES[target] ?? PROCESS_HELPERS[target]?.starts;
    if (starting === undefined) continue;
    const taken =
      bindings === 'all'
        ? ['*']
        : bindings.filter((name) => starting.includes(name));
    for (const name of taken) starts.push(`${target}: ${name}`);
  }
  return starts;
}

/** Every TypeScript source under a `__tests__` directory of `roots`, with `/`. */
function testTreeSources(
  roots: readonly string[],
  skipped: readonly string[],
): string[] {
  const found: string[] = [];
  const walk = (dir: string, at: string, inTests: boolean): void => {
    let entries: Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true, encoding: 'utf8' });
    } catch {
      return;
    }
    for (const entry of entries) {
      const entryAt = `${at}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!skipped.includes(entry.name))
          walk(
            path.join(dir, entry.name),
            entryAt,
            inTests || entry.name === '__tests__',
          );
      } else if (inTests && entry.name.endsWith('.ts')) {
        found.push(entryAt);
      }
    }
  };
  for (const root of roots)
    walk(path.join(REPO, ...root.split('/')), root, false);
  return found.sort();
}

const under = (file: string, dirs: readonly string[]): boolean =>
  dirs.some((dir) => file.startsWith(`${dir}/`));

/** The `--root` directories of package.json's `test:platform`. */
function platformRoots(): string[] {
  const manifest: unknown = JSON.parse(
    readFileSync(path.join(REPO, 'package.json'), 'utf8'),
  );
  const scripts: unknown =
    typeof manifest === 'object' && manifest !== null
      ? Reflect.get(manifest, 'scripts')
      : undefined;
  const command: unknown =
    typeof scripts === 'object' && scripts !== null
      ? Reflect.get(scripts, 'test:platform')
      : undefined;
  assert.equal(typeof command, 'string', 'package.json has no test:platform');
  const words = String(command).split(' ');
  return words.flatMap((word, at) =>
    at > 0 && words[at - 1] === '--root' ? [word] : [],
  );
}

/** A list of strings `tools/node-test-list.mjs` exports: data from outside the type system. */
function exportedList(module: unknown, name: string): string[] {
  const list: unknown =
    typeof module === 'object' && module !== null
      ? Reflect.get(module, name)
      : undefined;
  assert.ok(
    Array.isArray(list) &&
      list.every((item): item is string => typeof item === 'string'),
    `tools/node-test-list.mjs exports no ${name}`,
  );
  return list;
}

/** The files of the runs of their own (`tools/separate-runs.json`). */
function separateRuns(): string[] {
  const runs: unknown = JSON.parse(
    readFileSync(path.join(REPO, 'tools', 'separate-runs.json'), 'utf8'),
  );
  assert.ok(typeof runs === 'object' && runs !== null);
  return Object.values(runs).flatMap((files: unknown) =>
    Array.isArray(files)
      ? files.filter((file): file is string => typeof file === 'string')
      : [],
  );
}

describe('the platform part holds every test that starts a process', () => {
  let tests: string[] = [];
  let helpers: string[] = [];
  let platform: string[] = [];

  before(async () => {
    const module: unknown = await import(
      pathToFileURL(path.join(REPO, 'tools', 'node-test-list.mjs')).href
    );
    const live = exportedList(module, 'LIVE_ROOTS');
    const sources = testTreeSources(
      exportedList(module, 'TEST_ROOTS'),
      exportedList(module, 'SKIPPED_DIRECTORIES'),
    );
    platform = platformRoots();
    const separate = separateRuns();
    tests = sources.filter(
      (file) =>
        file.endsWith('.test.ts') &&
        !under(file, live) &&
        !under(file, platform) &&
        !separate.includes(file),
    );
    helpers = sources.filter(
      (file) =>
        !file.endsWith('.test.ts') &&
        !under(file, live) &&
        !file
          .split('/')
          .some((segment) => FIXTURE_DIRECTORIES.includes(segment)),
    );
  });

  it('reads the unit tests outside the platform roots, and the platform roots exist', () => {
    assert.ok(platform.length > 0);
    assert.ok(tests.length > 100, String(tests.length));
    assert.ok(
      tests.includes('src/__tests__/unit/ci/platformPlacement.test.ts'),
    );
  });

  it('no test outside the platform roots starts a process', () => {
    assert.deepStrictEqual(
      tests.flatMap((file) =>
        processStarts(file, readFileSync(path.join(REPO, file), 'utf8')).map(
          (start) => `${file} -> ${start}`,
        ),
      ),
      [],
    );
  });

  it('every helper that starts a process is named', () => {
    assert.deepStrictEqual(
      helpers.filter(
        (file) =>
          PROCESS_HELPERS[file] === undefined &&
          processStarts(file, readFileSync(path.join(REPO, file), 'utf8'))
            .length > 0,
      ),
      [],
    );
  });

  it('every value export of a named helper is classified, and every one classified is exported', () => {
    for (const [file, helper] of Object.entries(PROCESS_HELPERS)) {
      assert.deepStrictEqual(
        valueExports(readFileSync(path.join(REPO, file), 'utf8')).sort(),
        [...helper.starts, ...helper.startsNone].sort(),
        `${file}: its value exports against its classification`,
      );
    }
  });
});

describe('the placement check reads imports as stated', () => {
  const file = 'src/__tests__/unit/some/example.test.ts';
  const cases: [string, string, string[]][] = [
    [
      'a named spawn',
      "import { spawnSync } from 'node:child_process';",
      ['node:child_process: spawnSync'],
    ],
    [
      'over several lines, beside a type',
      "import {\n  type ChildProcess,\n  execFile,\n} from 'child_process';",
      ['child_process: execFile'],
    ],
    [
      'a namespace',
      "import * as cp from 'node:child_process';",
      ['node:child_process: *'],
    ],
    [
      'a load by require',
      ['const cp = require(', "'node:child_process');"].join(''),
      ['node:child_process: *'],
    ],
    [
      'the SDK stdio client',
      "import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';",
      ['@modelcontextprotocol/sdk/client/stdio.js: StdioClientTransport'],
    ],
    [
      'a helper that starts one',
      "import { runTool, temporaryDir } from '../runner/toolRuns';",
      ['src/__tests__/unit/runner/toolRuns.ts: runTool'],
    ],
    [
      'the runner launch a helper calls',
      "import { launchConfiguration, launchRunner } from '../../../../script-runs/src/launch';",
      ['script-runs/src/launch.ts: launchRunner'],
    ],
    [
      'a helper named by its compiled name',
      "import { realRunner } from '../scriptRuns/runHarness.js';",
      ['src/__tests__/unit/scriptRuns/runHarness.ts: realRunner'],
    ],
    [
      'a helper export that starts none',
      "import { temporaryDir } from '../runner/toolRuns';",
      [],
    ],
    ['a class alone', "import { ChildProcess } from 'node:child_process';", []],
    [
      'a type-only import',
      "import type { ChildProcess } from 'node:child_process';",
      [],
    ],
    [
      'words in a string',
      "  'x.ts': \"import { spawn } from 'node:child_process';\",",
      [],
    ],
  ];
  for (const [name, text, expected] of cases) {
    it(name, () => {
      assert.deepStrictEqual(processStarts(file, text), expected);
    });
  }
});

describe('the placement check reads value exports as stated', () => {
  const cases: [string, string, string[]][] = [
    [
      'functions, constants and classes by name',
      [
        'export function runIt(a: string): void {}',
        'export async function waitIt(): Promise<void> {}',
        'export const VALUE = 1;',
        'export class Fake extends Base {}',
      ].join('\n'),
      ['runIt', 'waitIt', 'VALUE', 'Fake'],
    ],
    [
      'types and interfaces are no value exports',
      'export interface Shape {}\nexport type Alias = string;',
      [],
    ],
    [
      'a re-export is kept whole, never classified by a name',
      "export { runIt } from './other';\nexport * from './all';",
      ["export { runIt } from './other';", "export * from './all';"],
    ],
    ['an indented line is no export', '  export const inner = 1;', []],
  ];
  for (const [name, text, expected] of cases) {
    it(name, () => {
      assert.deepStrictEqual(valueExports(text), expected);
    });
  }
});
