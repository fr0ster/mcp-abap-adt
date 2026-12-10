/**
 * Files production code reads beside itself (D27, spec §2), the platform part
 * of the guard's own cases: those whose result can differ by operating system
 * or Node version — targets stated as repository paths from real paths
 * (`path.resolve`, `path.relative`, the separator), the `__tests__` exclusion,
 * a package resolved under `node_modules` (a symbolic link among them), and a
 * module started by location or checked for existence against the files on
 * disk. The rest, the forms the scan refuses by the checker alone, is
 * `unit/runner/placedFiles.test.ts`; the fixture scan both share is
 * `unit/runner/placedScan.ts`.
 *
 * The guard reads the production program through the TypeScript checker
 * (`locationReads.ts` states what it follows and what it refuses) and fails
 * on a read the list (`tools/node-test-placed.json`) does not place, on any
 * way to the module's location whose target it cannot state, and on an entry
 * no read needs. The build's placement itself is `build.test.ts`'s; the guard
 * over the repository itself is a source check of its own:
 * `src/__tests__/static/placedFiles.test.ts`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { placementFindings, WHY } from '../../runner/locationReads';
import { FS, fixtureScanner, PATH } from '../../runner/placedScan';

const scan = fixtureScanner('placed-files-');

describe('files production code reads beside itself', () => {
  it('a read the list places passes; one it does not place, and an entry no read needs, fail', () => {
    const { reads, unstated } = scan({
      'pkg/package.json': ['{}'],
      'tools/table.json': ['[]'],
      'pkg/src/version.ts': [
        FS,
        PATH,
        "export const V = readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8');",
      ],
      'pkg/src/table.ts': [
        "export const T: unknown = require('../../tools/table.json');",
        // Code is compiled, not placed.
        "export const C: unknown = require('./version');",
      ],
      // A test reads its data from the repository: never a production read.
      'pkg/src/__tests__/data.test.ts': [
        "export const D: unknown = require('../../../tools/table.json');",
      ],
    });
    assert.deepEqual(unstated, []);
    assert.deepEqual(reads.targets, [
      { target: 'pkg/package.json', by: 'pkg/src/version.ts' },
      { target: 'tools/table.json', by: 'pkg/src/table.ts' },
    ]);
    assert.deepEqual(
      placementFindings(reads, ['pkg/package.json', 'tools/table.json']),
      [],
    );
    assert.deepEqual(placementFindings(reads, ['pkg/package.json']), [
      'tools/table.json: read by pkg/src/table.ts, not placed',
    ]);
    assert.deepEqual(
      placementFindings(reads, [
        'pkg/package.json',
        'tools/other.json',
        'tools/table.json',
      ]),
      ['tools/other.json: placed, read by no production code'],
    );
    // A listed directory places what is under it.
    assert.deepEqual(placementFindings(reads, ['pkg', 'tools']), []);
  });

  describe('every way to the module location the scan does not resolve is refused', () => {
    const refusedForm = (name: string, lines: readonly string[], why: string) =>
      it(name, () => {
        const { unstated } = scan({ 'pkg/src/form.ts': lines });
        assert.ok(
          unstated.some((finding) => finding.endsWith(`: ${why}`)),
          unstated.join('\n'),
        );
      });
    it('require.resolve of a repository package linked into node_modules', () => {
      const { unstated } = scan(
        {
          'sibling/package.json': [
            '{ "name": "sibling", "types": "src/index.ts" }',
          ],
          'sibling/src/index.ts': ['export const S = 1;'],
          'pkg/src/form.ts': ["export const A = require.resolve('sibling');"],
        },
        'pkg/src',
        { 'node_modules/sibling': '../sibling' },
      );
      assert.ok(
        unstated.some((finding) => finding.endsWith(`: ${WHY.repoResolve}`)),
        unstated.join('\n'),
      );
    });
    refusedForm(
      'require.resolve of a name installed nowhere',
      [
        "export const A = require.resolve('@mcp-abap-adt/script-runs/missing');",
      ],
      WHY.repoResolve,
    );
    it("a child forked from another package's module", () => {
      const { unstated } = scan(
        {
          'other/package.json': ['{}'],
          'other/src/b.ts': ['export {};'],
          'pkg/package.json': ['{}'],
          'pkg/src/form.ts': [
            PATH,
            "import { fork } from 'node:child_process';",
            "fork(path.join(__dirname, '..', '..', 'other', 'src', 'b.js'));",
          ],
        },
        '',
      );
      assert.ok(
        unstated.some((finding) => finding.startsWith('pkg/src/form.ts:3: ')) &&
          unstated.every((finding) => finding.endsWith(`: ${WHY.entry}`)),
        unstated.join('\n'),
      );
    });

    it('clean: an installed package resolved by its literal name, a module of the same package started by location, a cwd', () => {
      const { reads, unstated } = scan({
        'node_modules/some-package/package.json': [
          '{ "name": "some-package", "types": "index.d.ts" }',
        ],
        'node_modules/some-package/index.d.ts': ['export {};'],
        'pkg/src/started.ts': ['export {};'],
        'pkg/src/starter.ts': [
          PATH,
          "import * as childProcess from 'node:child_process';",
          "import { Worker } from 'node:worker_threads';",
          "export const R = require.resolve('some-package', { paths: ['/x'] });",
          "export const W = new Worker(path.join(__dirname, 'started.js'));",
          "const HERE = path.join(__dirname, '..');",
          "childProcess.fork(path.join(__dirname, 'started.js'), [], { cwd: HERE });",
        ],
      });
      assert.deepEqual(unstated, []);
      assert.deepEqual(reads.targets, []);
    });

    it("an existence check of a module of the same package is no target; another package's, and a read of the same module, are", () => {
      const { reads, unstated } = scan(
        {
          'other/package.json': ['{}'],
          'other/src/b.ts': ['export {};'],
          'pkg/package.json': ['{}'],
          'pkg/src/started.ts': ['export {};'],
          'pkg/src/checker.ts': [
            PATH,
            "import * as fs from 'node:fs';",
            "export const OWN = fs.existsSync(path.join(__dirname, 'started.js'));",
            "export const OTHER = fs.existsSync(path.join(__dirname, '..', '..', 'other', 'src', 'b.js'));",
          ],
          'pkg/src/reader.ts': [
            PATH,
            "import * as fs from 'node:fs';",
            "export const TEXT = fs.readFileSync(path.join(__dirname, 'started.js'), 'utf8');",
          ],
        },
        '',
      );
      assert.deepEqual(unstated, []);
      assert.deepEqual(reads.targets.map((read) => read.target).sort(), [
        'other/src/b.js',
        'pkg/src/started.js',
      ]);
    });

    it('clean: what reads no location, and what the scan resolves', () => {
      const { reads, unstated } = scan({
        'pkg/x.json': ['{}'],
        'pkg/src/clean.ts': [
          FS,
          PATH,
          "export const stdio = process.argv.includes('--stdio');",
          'export const rest = process.argv.slice(2);',
          'export const first = process.argv[2];',
          "export const env = process.env['HOME'];",
          "process.on('exit', () => undefined);",
          "export const kind = typeof __filename === 'string';",
          "export const S = readFileSync(path.join(__filename, '..', '..', 'x.json'));",
          "export const T: unknown = require('node:path');",
        ],
      });
      assert.deepEqual(unstated, []);
      assert.deepEqual(reads.targets, [
        { target: 'pkg/x.json', by: 'pkg/src/clean.ts' },
      ]);
    });
  });

  describe('src/lib/instance.ts is read by the general rule', () => {
    const INSTANCE = 'src/lib/instance.ts';

    it('clean: the 24.0.0 registration, a version and a label', () => {
      const { reads, unstated } = scan(
        {
          'package.json': ['{ "name": "x", "version": "1.0.0" }'],
          [INSTANCE]: [
            "import { isSea } from 'node:sea';",
            "const manifest: unknown = require('../../package.json');",
            'const entries: { version: string; label: string }[] = [];',
            'entries.push(',
            "  Object.freeze({ version: String(manifest), label: isSea() ? 'bundled' : 'dist' }),",
            ');',
          ],
        },
        'src',
      );
      assert.deepEqual(unstated, []);
      assert.deepEqual(reads.targets, [
        { target: 'package.json', by: INSTANCE },
      ]);
    });
  });

  describe('a location exported by a module is followed through its namespace', () => {
    const base: Record<string, readonly string[]> = {
      'pkg/secret.json': ['{}'],
      'pkg/fixtures/a.json': ['"a"'],
      'pkg/src/base.ts': [
        PATH,
        "export const BASE = path.join(__dirname, '..', 'fixtures');",
      ],
    };
    it('a member read with a literal key is followed to its target', () => {
      const { reads, unstated } = scan({
        ...base,
        'pkg/src/user.ts': [
          FS,
          PATH,
          "import * as locations from './base.js';",
          "export const S = readFileSync(path.join(locations['BASE'], '..', 'secret.json'));",
        ],
      });
      assert.deepEqual(unstated, []);
      assert.deepEqual(reads.targets, [
        { target: 'pkg/fixtures', by: 'pkg/src/base.ts' },
        { target: 'pkg/secret.json', by: 'pkg/src/user.ts' },
      ]);
    });
    // The module is resolved through the real file system (`moduleNamed`:
    // ts.resolveModuleName over ts.sys) and matched to the program's file, so
    // a path canonicalisation of the platform decides it.
    const refusedWhole = (
      name: string,
      lines: readonly string[],
      line: number,
    ) =>
      it(name, () => {
        const { unstated } = scan({
          ...base,
          'pkg/src/user.ts': [FS, PATH, ...lines],
        });
        assert.deepEqual(unstated, [
          `pkg/src/user.ts:${line}: ${WHY.moduleWhole}`,
        ]);
      });
    refusedWhole(
      'the module required',
      ["export const S: unknown = require('./base');"],
      3,
    );
    refusedWhole(
      'the module imported dynamically',
      ["export const S = import('./base.js');"],
      3,
    );
  });

  describe('a computed part is taken only when it cannot leave its base', () => {
    const files = (read: string): Record<string, readonly string[]> => ({
      'pkg/fixtures/a.json': ['"a"'],
      'pkg/fixtures/b.json': ['"b"'],
      'pkg/src/under.ts': [
        FS,
        PATH,
        "const base = path.join(__dirname, '..', 'fixtures');",
        read,
      ],
    });

    it('a literal part that climbs is stated, and placed only by its own entry', () => {
      const { reads, unstated } = scan(
        files("export const R = readFileSync(path.join(base, '../x.json'));"),
      );
      assert.deepEqual(unstated, []);
      assert.deepEqual(reads.targets, [
        { target: 'pkg/x.json', by: 'pkg/src/under.ts' },
      ]);
      assert.deepEqual(placementFindings(reads, ['pkg/fixtures']), [
        'pkg/x.json: read by pkg/src/under.ts, not placed',
        'pkg/fixtures: placed, read by no production code',
      ]);
    });

    it('clean: a part bounded to literals is followed to each of them', () => {
      const { reads, unstated } = scan(
        files(
          "export const R = (name: 'a.json' | 'b.json') => readFileSync(path.join(base, name));",
        ),
      );
      assert.deepEqual(unstated, []);
      assert.deepEqual(reads.targets, [
        { target: 'pkg/fixtures/a.json', by: 'pkg/src/under.ts' },
        { target: 'pkg/fixtures/b.json', by: 'pkg/src/under.ts' },
      ]);
    });
  });

  describe('a location is followed through every export, by symbol', () => {
    const exporter: Record<string, readonly string[]> = {
      'pkg/fixtures/a.json': ['"a"'],
      'pkg/src/dir.ts': [
        PATH,
        "export const DIR = path.join(__dirname, '..', 'fixtures');",
        'export default DIR;',
      ],
      'pkg/src/reexport.ts': ["export { DIR as HERE } from './dir.js';"],
      'pkg/src/star.ts': ["export * from './reexport';"],
    };

    it('clean: a literal read through the chain is its target', () => {
      const { reads, unstated } = scan({
        ...exporter,
        'pkg/src/user.ts': [
          FS,
          PATH,
          "import { HERE } from './star.js';",
          "export const U = readFileSync(path.join(HERE, 'a.json'));",
        ],
      });
      assert.deepEqual(unstated, []);
      assert.deepEqual(reads.targets, [
        { target: 'pkg/fixtures', by: 'pkg/src/dir.ts' },
        { target: 'pkg/fixtures/a.json', by: 'pkg/src/user.ts' },
      ]);
    });
  });

  describe('callees and references are resolved by symbol, not by name', () => {
    it('clean: a same-named binding in another scope is another symbol', () => {
      const { reads, unstated } = scan({
        'pkg/package.json': ['{}'],
        'pkg/src/scopes.ts': [
          FS,
          PATH,
          "const base = path.join(__dirname, '..');",
          "export const V = readFileSync(path.join(base, 'package.json'));",
          'export function other(name: string): Buffer {',
          "  const base = '/elsewhere';",
          '  return readFileSync(path.join(base, name));',
          '}',
          // A local __dirname is not the module's.
          'export function shadow(__dirname: string, name: string): Buffer {',
          '  return readFileSync(path.join(__dirname, name));',
          '}',
        ],
      });
      assert.deepEqual(unstated, []);
      assert.deepEqual(reads.targets, [
        { target: 'pkg/package.json', by: 'pkg/src/scopes.ts' },
      ]);
    });
  });
});
