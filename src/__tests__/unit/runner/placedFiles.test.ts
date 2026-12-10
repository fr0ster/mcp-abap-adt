/**
 * Files production code reads beside itself (D27, spec §2): the guard's own
 * cases whose result the TypeScript checker alone decides — each form of a
 * way to the module's location the scan refuses, by symbol, and the clean
 * counter-examples that state no target. The cases whose result can differ
 * by operating system or Node version (targets stated from real paths, the
 * `__tests__` exclusion, `node_modules` resolution and a symbolic link, a
 * module started by location or checked for existence against the files on
 * disk) are the platform part: `unit/platform/runner/placedFiles.test.ts`.
 * The fixture scan both share is `placedScan.ts`.
 *
 * The guard reads the production program through the checker
 * (`locationReads.ts` states what it follows and what it refuses). Each
 * fixture is a small production tree under a temporary repository, read as
 * the repository's own sources are: one refused form per case. The guard
 * over the repository itself is a source check of its own:
 * `src/__tests__/static/placedFiles.test.ts`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { WHY } from './locationReads';
import { FS, fixtureScanner, PATH } from './placedScan';

const scan = fixtureScanner('placed-forms-');

describe('files production code reads beside itself', () => {
  describe('every way to the module location the scan does not resolve is refused', () => {
    const refusedForm = (name: string, lines: readonly string[], why: string) =>
      it(name, () => {
        const { unstated } = scan({ 'pkg/src/form.ts': lines });
        assert.ok(
          unstated.some((finding) => finding.endsWith(`: ${why}`)),
          unstated.join('\n'),
        );
      });
    refusedForm(
      'module.filename',
      ['export const F = module.filename;'],
      WHY.module,
    );
    refusedForm(
      "module['require']",
      ["export const R: unknown = module['require']('./x.json');"],
      WHY.module,
    );
    refusedForm(
      'a destructured module',
      ['const { filename } = module;', 'export const F = filename;'],
      WHY.module,
    );
    refusedForm(
      'process.argv[1]',
      ['export const P = process.argv[1];'],
      WHY.argv,
    );
    refusedForm(
      'process.argv as a value',
      ['const args = process.argv;', 'export const P = args[1];'],
      WHY.argv,
    );
    refusedForm(
      'a destructured process',
      ['const { argv } = process;', 'export const P = argv[1];'],
      WHY.process,
    );
    refusedForm(
      'process.mainModule',
      ['export const M = process.mainModule;'],
      WHY.mainModule,
    );
    refusedForm(
      'process held under a type with no argv, then read',
      [
        FS,
        'const hidden: object = process;',
        "export const S = readFileSync(String(Reflect.get(hidden, 'argv')));",
      ],
      WHY.process,
    );
    refusedForm(
      'process given to Reflect',
      ["export const P: unknown = Reflect.get(process, 'argv');"],
      WHY.process,
    );
    refusedForm(
      'process spread',
      ['export const P = { ...process };'],
      WHY.process,
    );
    refusedForm(
      'process returned',
      ['export function current(): object { return process; }'],
      WHY.process,
    );
    refusedForm(
      'process handed to a type with no argv',
      [
        'function listen(on: { exitCode?: number | string | undefined }): void { void on; }',
        'listen(process);',
      ],
      WHY.process,
    );
    refusedForm(
      'process read with a computed key',
      ["const key = 'argv';", 'export const P: unknown = process[key];'],
      WHY.process,
    );
    refusedForm(
      'process handed to a type that has argv',
      [
        'function inspect(p: NodeJS.Process): string | undefined { return p.argv[1]; }',
        'export const I = inspect(process);',
      ],
      WHY.process,
    );
    refusedForm(
      'require.resolve',
      ["export const A = require.resolve('./x.json');"],
      WHY.require,
    );
    refusedForm(
      'require.resolve of a computed name',
      [
        "const name = 'some-package';",
        'export const A = require.resolve(name);',
      ],
      WHY.require,
    );
    refusedForm(
      'a cwd handed to another function',
      [
        PATH,
        'declare function glob(pattern: string, options: { cwd: string }): string[];',
        "export const G = glob('*.json', { cwd: path.join(__dirname, 'data') });",
      ],
      WHY.unfollowed,
    );
    refusedForm(
      'a cwd in an untyped object',
      [PATH, "export const O = { cwd: path.join(__dirname, 'data') };"],
      WHY.unfollowed,
    );
    refusedForm(
      'a worker started from a file that is not a production module',
      [
        PATH,
        "import { Worker } from 'node:worker_threads';",
        "export const W = new Worker(path.join(__dirname, 'data.json'));",
      ],
      WHY.entry,
    );
    refusedForm(
      'a child forked from a module no production source builds',
      [
        PATH,
        "import { fork } from 'node:child_process';",
        "fork(path.join(__dirname, 'missing.js'));",
      ],
      WHY.entry,
    );
    refusedForm(
      'a location passed to another constructor',
      [PATH, "export const U = new URL(path.join(__dirname, 'b.js'));"],
      WHY.unfollowed,
    );
    refusedForm(
      'require of a computed name',
      ["const name = './x.json';", 'export const F: unknown = require(name);'],
      WHY.require,
    );
    refusedForm(
      'require held as a value',
      ['const r = require;', "export const H: unknown = r('./x.json');"],
      WHY.require,
    );
    refusedForm(
      'import() of a computed name',
      ["const name = './x.json';", 'export const G = import(name);'],
      WHY.importCall,
    );
    refusedForm(
      'new URL(…, import.meta.url)',
      [
        FS,
        "export const B = readFileSync(new URL('./x.json', import.meta.url));",
      ],
      WHY.importMeta,
    );
    refusedForm(
      'createRequire',
      [
        "import { createRequire } from 'node:module';",
        "export const E: unknown = createRequire('/x')('./x.json');",
      ],
      WHY.createRequire,
    );
    refusedForm(
      'createRequire renamed',
      [
        "import { createRequire as make } from 'node:module';",
        "export const E: unknown = make('/x')('./x.json');",
      ],
      WHY.createRequire,
    );
    refusedForm(
      'Module.createRequire',
      [
        "import Module from 'node:module';",
        "export const E: unknown = Module.createRequire('/x')('./x.json');",
      ],
      WHY.createRequire,
    );
    refusedForm(
      '__filename read whole',
      [FS, 'export const S = readFileSync(__filename);'],
      WHY.ownFile,
    );
    refusedForm(
      '__dirname read whole',
      [FS, 'export const S = readdirSync(__dirname);'],
      WHY.ownFile,
    );
    refusedForm(
      '__filename kept in an object (as src/lib/instance.ts did before 24.0.0)',
      [
        "export const I = { file: typeof __filename === 'string' ? __filename : 'bundled' };",
      ],
      WHY.unfollowed,
    );
  });

  describe('src/lib/instance.ts is read by the general rule', () => {
    const INSTANCE = 'src/lib/instance.ts';
    /** The registry and its registration as 23.x had them: `__filename` at line 14. */
    const earlier = (inside: readonly string[] = []): string[] => [
      "const REGISTRY = Symbol.for('@mcp-abap-adt/lib/instances');",
      'function isRegistry(value: unknown): value is { file: string }[] {',
      '  return Array.isArray(value);',
      '}',
      'function registry(): { file: string }[] {',
      '  const found: unknown = Reflect.get(globalThis, REGISTRY);',
      ...inside,
      '  const created: { file: string }[] = [];',
      '  Reflect.set(globalThis, REGISTRY, created);',
      '  return created;',
      '}',
      'registry().push(',
      '  Object.freeze({',
      "    file: typeof __filename === 'string' ? __filename : 'bundled',",
      '  }),',
      ');',
    ];

    it("Codex's example: the entries read inside registry() — refused", () => {
      const lines = [
        FS,
        ...earlier([
          '  if (isRegistry(found)) {',
          '    for (const entry of found) readFileSync(entry.file);',
          '    return found;',
          '  }',
        ]),
      ];
      const { unstated } = scan({ [INSTANCE]: lines }, 'src');
      const at = lines.findIndex((line) => line.includes('? __filename :')) + 1;
      assert.deepEqual(unstated, [`${INSTANCE}:${at}: ${WHY.unfollowed}`]);
    });

    it('the earlier registration of __filename — refused', () => {
      const { unstated } = scan(
        { [INSTANCE]: earlier(['  if (isRegistry(found)) return found;']) },
        'src',
      );
      assert.deepEqual(unstated, [`${INSTANCE}:14: ${WHY.unfollowed}`]);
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
      'a member read with a computed key',
      [
        "import * as locations from './base.js';",
        "export const S = (key: 'BASE') => readFileSync(path.join(locations[key], 'a.json'));",
      ],
      4,
    );
    refusedWhole(
      'the namespace passed whole',
      [
        "import * as locations from './base.js';",
        'export const all = Object.values(locations);',
      ],
      4,
    );
    refusedWhole(
      'the namespace destructured',
      [
        "import * as locations from './base.js';",
        'const { BASE } = locations;',
        "export const S = readFileSync(path.join(BASE, '..', 'secret.json'));",
      ],
      4,
    );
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

  describe('the members of process that name the program are resolved by symbol', () => {
    const refusedArgv = (
      name: string,
      files: Record<string, readonly string[]>,
      why: string,
    ) =>
      it(name, () => {
        const { unstated } = scan(files);
        assert.ok(
          unstated.some((finding) => finding.endsWith(`: ${why}`)),
          unstated.join('\n'),
        );
      });
    refusedArgv(
      'argv imported from node:process',
      {
        'pkg/src/a.ts': [
          "import { argv } from 'node:process';",
          'export const P = argv[1];',
        ],
      },
      WHY.argv,
    );
    refusedArgv(
      'argv imported under another name',
      {
        'pkg/src/a.ts': [
          "import { argv as args } from 'process';",
          'export const P = args[1];',
        ],
      },
      WHY.argv,
    );
    refusedArgv(
      'argv re-exported',
      {
        'pkg/src/again.ts': ["export { argv } from 'node:process';"],
        'pkg/src/a.ts': [
          "import { argv } from './again.js';",
          'export const P = argv[1];',
        ],
      },
      WHY.argv,
    );
    refusedArgv(
      'the default import of node:process',
      {
        'pkg/src/a.ts': [
          "import proc from 'node:process';",
          'export const P = proc.argv[1];',
        ],
      },
      WHY.argv,
    );
    refusedArgv(
      'a namespace import of node:process',
      {
        'pkg/src/a.ts': [
          "import * as proc from 'node:process';",
          'export const P = proc.argv[1];',
        ],
      },
      WHY.argv,
    );
    refusedArgv(
      'argv read with a literal key',
      { 'pkg/src/a.ts': ["export const P = process['argv'][1];"] },
      WHY.argv,
    );
    refusedArgv(
      'mainModule imported from node:process',
      {
        'pkg/src/a.ts': [
          "import { mainModule } from 'node:process';",
          'export const M = mainModule;',
        ],
      },
      WHY.mainModule,
    );
    refusedArgv(
      'node:process required',
      {
        'pkg/src/a.ts': [
          "export const P: unknown = require('node:process').argv[1];",
        ],
      },
      WHY.builtinRequire,
    );

    it('clean: argv from node:process read past the program', () => {
      const { unstated } = scan({
        'pkg/src/a.ts': [
          "import { argv } from 'node:process';",
          "import proc from 'node:process';",
          'export const rest = argv.slice(2);',
          "export const stdio = proc.argv.includes('--stdio');",
          'export const path = proc.execPath;',
        ],
      });
      assert.deepEqual(unstated, []);
    });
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
    const refusedPart = (name: string, read: string, why: string) =>
      it(name, () => {
        const { unstated } = scan(files(read));
        assert.deepEqual(unstated, [`pkg/src/under.ts:4: ${why}`]);
      });
    refusedPart(
      'a string part',
      'export const R = (name: string) => readFileSync(path.join(base, name));',
      WHY.computedUnbounded('pkg/fixtures'),
    );
    refusedPart(
      'a template part',
      'export const R = (name: string) => readFileSync(path.join(base, `${name}.json`));',
      WHY.computedUnbounded('pkg/fixtures'),
    );
    refusedPart(
      'a literal-typed part that climbs',
      "export const R = (up: '../a.json') => readFileSync(path.join(base, up));",
      WHY.computedUnbounded('pkg/fixtures'),
    );
    refusedPart(
      'a literal-typed absolute part',
      "export const R = (at: '/etc/a.json') => readFileSync(path.join(base, at));",
      WHY.computedUnbounded('pkg/fixtures'),
    );
    refusedPart(
      'any computed part under resolve',
      "export const R = (name: 'a.json') => readFileSync(path.resolve(base, name));",
      WHY.computedResolve,
    );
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
    const refusedThrough = (name: string, lines: readonly string[]) =>
      it(name, () => {
        const { unstated } = scan({ ...exporter, 'pkg/src/user.ts': lines });
        assert.deepEqual(unstated, [
          `pkg/src/user.ts:4: ${WHY.computedUnbounded('pkg/fixtures')}`,
        ]);
      });
    refusedThrough('a re-export chain with .js specifiers', [
      FS,
      PATH,
      "import { HERE } from './star.js';",
      'export const U = (name: string) => readFileSync(path.join(HERE, name));',
    ]);
    refusedThrough('a default export', [
      FS,
      PATH,
      "import Dir from './dir';",
      'export const U = (name: string) => readFileSync(path.join(Dir, name));',
    ]);
    refusedThrough('a namespace import', [
      FS,
      PATH,
      "import * as dir from './dir';",
      'export const U = (name: string) => readFileSync(path.join(dir.DIR, name));',
    ]);
  });

  describe('callees and references are resolved by symbol, not by name', () => {
    it('a join of its own is not the one of node:path', () => {
      const { unstated } = scan({
        'pkg/src/own.ts': [
          'function join(a: string, b: string): string { return a + b; }',
          "export const J = join(__dirname, 'x.json');",
        ],
      });
      assert.deepEqual(unstated, [`pkg/src/own.ts:2: ${WHY.call}`]);
    });

    it('a destructured join is not followed', () => {
      const { unstated } = scan({
        'pkg/src/own.ts': [
          PATH,
          'const { join } = path;',
          "export const J = join(__dirname, 'x.json');",
        ],
      });
      assert.deepEqual(unstated, [`pkg/src/own.ts:3: ${WHY.call}`]);
    });
  });

  describe('a location bound where the scan cannot follow it is refused', () => {
    const refusedBinding = (
      name: string,
      lines: readonly string[],
      why: string,
      line: number,
    ) =>
      it(name, () => {
        const { unstated } = scan({
          'pkg/package.json': ['{}'],
          'pkg/src/lost.ts': [FS, PATH, ...lines],
        });
        assert.deepEqual(unstated, [`pkg/src/lost.ts:${line}: ${why}`]);
      });
    refusedBinding(
      'a let',
      [
        "let moving = path.join(__dirname, '..');",
        "moving = '/x';",
        'export const M = moving;',
      ],
      WHY.binding,
      3,
    );
    refusedBinding(
      'a concatenation',
      [
        "const dir = path.join(__dirname, '..');",
        "export const B = readFileSync(dir + '/package.json');",
      ],
      WHY.unfollowed,
      4,
    );
    refusedBinding(
      'an object',
      ["const dir = path.join(__dirname, '..');", 'export const C = { dir };'],
      WHY.unfollowed,
      4,
    );
    refusedBinding(
      'a computed part on a file',
      [
        "const manifest = path.join(__dirname, '..', 'package.json');",
        "export const A = (name: string) => readFileSync(path.join(manifest, '..', name));",
      ],
      WHY.computedUnbounded('pkg/package.json'),
      4,
    );
  });
});
