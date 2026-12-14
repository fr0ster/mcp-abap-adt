/**
 * Production code is checked by the compiler, not by the author's word: no
 * type assertion but `as const`, no `any`, no non-null or definite-assignment
 * `!`, no `ts-ignore`, `ts-expect-error` or `ts-nocheck` directive, no
 * `biome-ignore`.
 * The scan (`helpers/typeEscapeScan.ts`) reads the syntax tree of every production
 * source the regex scan reads (`regexScan.ts` `productionSources()`): every
 * `.ts`, `.mts`, `.cts`, `.js`, `.mjs` and `.cjs` on disk of the root and
 * of each package — `src`, `scripts`, `tools`, `bin` — outside tests,
 * fixtures, typechecks and docs (`repoFiles.ts`): that scan, of the test
 * infrastructure too, and the fixture tree laid out as a repository that
 * proves the discovery are a source check of its own (`npm run
 * check:sources`, `src/__tests__/static/staticTypes.test.ts`). It is what makes
 * `as unknown as`
 * fail the build, since `tsc` accepts it; Biome's three rules
 * (`noExplicitAny`, `noImplicitAnyLet`, `noUnsafeTypeAssertion`) and
 * `noImplicitAny` stand beside it.
 *
 * Each fixture under `__fixtures__/typeEscapes/refused` is one escape and must
 * be reported under its rule alone; the one under `clean` must not be.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { REPO } from './helpers/failureScan';
import { productionSources } from './helpers/regexScan';
import {
  type EscapeRule,
  productionDirectories,
  scanFile,
} from './helpers/typeEscapeScan';

/** A JSON value's member at `keys`, read by shape; absent when any step is not an object. */
function member(value: unknown, keys: readonly string[]): unknown {
  let current = value;
  for (const key of keys) {
    if (typeof current !== 'object' || current === null || !(key in current)) {
      return undefined;
    }
    current = Reflect.get(current, key);
  }
  return current;
}

function readJson(file: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(REPO, file), 'utf8'));
}

/** The files `biome.json` exempts from `noUnsafeTypeAssertion`. */
function biomeAssertionExemptions(): string[] {
  const overrides = member(readJson('biome.json'), ['overrides']);
  const exempt: string[] = [];
  for (const override of Array.isArray(overrides) ? overrides : []) {
    const rule = member(override, [
      'linter',
      'rules',
      'nursery',
      'noUnsafeTypeAssertion',
    ]);
    const includes = member(override, ['includes']);
    if (rule !== 'off' || !Array.isArray(includes)) continue;
    for (const include of includes) {
      if (typeof include === 'string') exempt.push(include);
    }
  }
  return exempt;
}

/** The paths a script's first `biome check` names (its words that are not flags). */
function biomeCheckPaths(script: string): string[] {
  const command = member(readJson('package.json'), ['scripts', script]);
  if (typeof command !== 'string') return [];
  const words = command.split(' && ')[0]?.split(' ') ?? [];
  if (words[0] !== 'biome' || words[1] !== 'check') return [];
  return words.slice(2).filter((word) => !word.startsWith('--'));
}

/** The `noExplicitAny` / `noImplicitAnyLet` levels the last override naming `glob` sets. */
function biomeAnyRulesFor(glob: string): unknown[] {
  const overrides = member(readJson('biome.json'), ['overrides']);
  let levels: unknown[] = [];
  for (const override of Array.isArray(overrides) ? overrides : []) {
    const includes = member(override, ['includes']);
    if (!Array.isArray(includes) || !includes.includes(glob)) continue;
    levels = ['noExplicitAny', 'noImplicitAnyLet'].map((rule) =>
      member(override, ['linter', 'rules', 'suspicious', rule]),
    );
  }
  return levels;
}

describe("test infrastructure's Biome rules", () => {
  it("turns Biome's any rules on for it, as errors", () => {
    for (const glob of INFRASTRUCTURE_GLOBS) {
      assert.deepEqual(biomeAnyRulesFor(glob), ['error', 'error'], glob);
    }
  });
});

/** The globs `biome.json` names for the test infrastructure. */
/**
 * The script library's scripts are left out of Biome (`biome.json`, the
 * owner's decision 2026-12-13): each is the body of an async function a
 * script run evaluates in QuickJS — top-level await and return, untyped —
 * which Biome cannot parse as a module. Their condition is the regex source
 * check (`static/libraryScriptRegex.test.ts`) and their own suite.
 */
const LIBRARY_SCRIPTS = 'script-library/scripts';

const INFRASTRUCTURE_GLOBS = [
  '**/__tests__/helpers/**',
  '**/__tests__/**/helpers/**',
  '**/__tests__/**/testers/**',
];

describe("production sources' Biome rules", () => {
  const directories = productionDirectories();

  it("exempts from Biome's assertion rule exactly the tests", () => {
    const tests = ['**/__tests__/**', '**/*.test.ts', '**/*.spec.ts'];
    assert.deepEqual(biomeAssertionExemptions().sort(), [...tests].sort());
  });

  /**
   * The directories of code beside them, found on disk: the root's `tools`,
   * and each package's `bin`, `scripts` and `tools` — production code too
   * (CODE_GATES.md); the `.js` of `tools` and `bin` is linted for the
   * production rules (`biome.json`'s hand-run override: no formatter, no
   * recommended set).
   */
  const handRun = [
    'tools',
    ...fs
      .readdirSync(REPO, { withFileTypes: true })
      .filter(
        (entry) =>
          entry.isDirectory() &&
          entry.name !== 'node_modules' &&
          fs.existsSync(path.join(REPO, entry.name, 'package.json')),
      )
      .flatMap((entry) =>
        ['bin', 'scripts', 'tools']
          .map((dir) => `${entry.name}/${dir}`)
          .filter(
            (dir) =>
              dir !== LIBRARY_SCRIPTS && fs.existsSync(path.join(REPO, dir)),
          ),
      ),
  ];

  for (const script of ['lint', 'lint:check', 'build']) {
    it(`the root ${script} runs Biome over every production directory`, () => {
      // Its directories are exactly the production directories and those of
      // hand-run code; every other entry names a file that exists.
      const paths = biomeCheckPaths(script);
      const isDirectory = (entry: string): boolean => {
        const at = path.join(REPO, entry);
        return fs.existsSync(at) && fs.statSync(at).isDirectory();
      };
      assert.deepEqual(
        paths.filter(isDirectory).sort(),
        [...directories, ...handRun].sort(),
      );
      // Every production source on disk the old scans discovered
      // (`productionSources()`) lies under one of them, so a new directory
      // of production code cannot be left out of the lint.
      assert.deepEqual(
        productionSources().filter(
          (file) =>
            !file.startsWith(`${LIBRARY_SCRIPTS}/`) &&
            !paths.some(
              (entry) => file === entry || file.startsWith(`${entry}/`),
            ),
        ),
        [],
      );
      const files = paths.filter((entry) => !isDirectory(entry));
      assert.deepEqual(
        files.filter((entry) => {
          const at = path.join(REPO, entry);
          return !fs.existsSync(at) || !fs.statSync(at).isFile();
        }),
        [],
      );
    });
  }
});

describe('the scan refuses each escape, and only those', () => {
  const root = path.join(
    REPO,
    'src',
    '__tests__',
    'unit',
    'sources',
    '__fixtures__',
    'typeEscapes',
  );
  // A fixture is `<name>.ts`, or `<name>.mjs` for a JavaScript-only form.
  const fixture = (kind: 'refused' | 'clean', name: string) => {
    const ts = path.join(root, kind, `${name}.ts`);
    return fs.existsSync(ts) ? ts : path.join(root, kind, `${name}.mjs`);
  };
  const REFUSED: ReadonlyArray<readonly [string, EscapeRule]> = [
    ['assertion', 'assertion'],
    ['angleBracketAssertion', 'assertion'],
    ['asUnknownAs', 'assertion'],
    ['jsdocAssertion', 'assertion'],
    ['any', 'any'],
    ['jsdocAny', 'any'],
    ['nonNull', '!'],
    ['definiteAssignment', '!'],
    ['tsIgnore', '@ts-ignore'],
    ['tsExpectError', '@ts-expect-error'],
    ['tsNocheck', '@ts-nocheck'],
    ['biomeIgnore', 'biome-ignore'],
  ];

  it('has one fixture per way past it, every rule among them', () => {
    const onDisk = fs
      .readdirSync(path.join(root, 'refused'))
      .map((name) => path.basename(path.basename(name, '.ts'), '.mjs'))
      .sort();
    assert.deepEqual(onDisk, REFUSED.map(([name]) => name).sort());
    const rules: EscapeRule[] = [
      'assertion',
      'any',
      '!',
      '@ts-ignore',
      '@ts-expect-error',
      '@ts-nocheck',
      'biome-ignore',
    ];
    assert.deepEqual(new Set(REFUSED.map(([, rule]) => rule)), new Set(rules));
  });

  for (const [name, rule] of REFUSED) {
    it(`refuses ${name} under ${rule} alone`, () => {
      const found = scanFile(fixture('refused', name));
      assert.ok(found.length > 0, `${name}: nothing found`);
      assert.deepEqual(new Set(found.map((one) => one.rule)), new Set([rule]));
    });
  }

  it('accepts as const, <const>, satisfies, the logical ! and the words in a string', () => {
    assert.deepEqual(scanFile(fixture('clean', 'allowed')), []);
  });

  it('accepts JSDoc that types a declaration, and a JSDoc const assertion', () => {
    assert.deepEqual(scanFile(fixture('clean', 'allowedJs')), []);
  });
});
