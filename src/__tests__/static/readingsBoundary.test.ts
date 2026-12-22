/**
 * The server's readings of ADT answers (`src/lib/readings/`) are the lib's own
 * code, a source check (`npm run check:sources`):
 *
 * - no source of the repository — the lib's `src` and every package's `src`,
 *   tests included — imports `@mcp-abap-adt/adt-strategies`, the package the
 *   readings came from: one copy of each reading and of each type;
 * - no `package.json` of the repository reaches the readings from its
 *   `exports` or `typesVersions`: they are no API;
 * - no package but the lib imports them: every importer is under the lib's
 *   `src`.
 *
 * Module specifiers are read with the TypeScript parser (`import`, `export …
 * from`, `import()`, `require()`), so a name in a comment or in a string that
 * is no specifier is not one; the listing is `repoFiles`' (what is on disk).
 */

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import ts from 'typescript';
import { REPO, repoFiles } from '../unit/sources/helpers/repoFiles';

/** The package the readings came from. */
const STRATEGIES = '@mcp-abap-adt/adt-strategies';
/** The readings, from the repository root. */
const READINGS = 'src/lib/readings';
/** The extensions of a source that can import. */
const EXTENSIONS = ['.ts', '.mts', '.cts', '.js', '.mjs', '.cjs'];

/** Whether `file` (from the root, with `/`) is a source of the lib's or a package's `src`. */
function isSource(file: string): boolean {
  const segments = file.split('/');
  const underSrc = segments[0] === 'src' || segments[1] === 'src';
  return (
    underSrc &&
    !segments.includes('__fixtures__') &&
    EXTENSIONS.some((extension) => file.endsWith(extension)) &&
    !file.endsWith('.d.ts')
  );
}

/** Every source the check reads. */
function sources(): string[] {
  return repoFiles().filter(isSource);
}

/** The module specifiers `file` names, with the line of each. */
function specifiersOf(
  file: string,
): { readonly specifier: string; readonly line: number }[] {
  const text = readFileSync(path.join(REPO, file), 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const found: { specifier: string; line: number }[] = [];
  const add = (literal: ts.Expression): void => {
    if (!ts.isStringLiteralLike(literal)) return;
    found.push({
      specifier: literal.text,
      line: source.getLineAndCharacterOfPosition(literal.getStart()).line + 1,
    });
  };
  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier !== undefined
    ) {
      add(node.moduleSpecifier);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      add(node.moduleReference.expression);
    } else if (ts.isCallExpression(node)) {
      const [first] = node.arguments;
      const isImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
      const isRequire =
        ts.isIdentifier(node.expression) && node.expression.text === 'require';
      if (first !== undefined && (isImport || isRequire)) add(first);
    } else if (ts.isImportTypeNode(node)) {
      const argument = node.argument;
      if (ts.isLiteralTypeNode(argument)) add(argument.literal);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** Whether `specifier`, written in `file`, names the readings or a file in them. */
function reachesReadings(file: string, specifier: string): boolean {
  if (specifier.startsWith('.')) {
    const target = path
      .relative(REPO, path.resolve(REPO, path.dirname(file), specifier))
      .split(path.sep)
      .join('/');
    return target === READINGS || target.startsWith(`${READINGS}/`);
  }
  return (
    specifier.startsWith('@mcp-abap-adt/lib/') && specifier.includes('readings')
  );
}

/** Every string a manifest's `exports` and `typesVersions` hold. */
function manifestTargets(value: unknown, into: string[] = []): string[] {
  if (typeof value === 'string') into.push(value);
  else if (Array.isArray(value))
    for (const item of value) manifestTargets(item, into);
  else if (typeof value === 'object' && value !== null)
    for (const [key, item] of Object.entries(value)) {
      into.push(key);
      manifestTargets(item, into);
    }
  return into;
}

describe('the readings are the lib’s own code', () => {
  const files = sources();

  it('reads the lib, its tests and every package’s src', () => {
    assert.deepEqual(
      [
        'src/lib/answer.ts',
        'src/lib/readings/index.ts',
        'src/lib/readings/__tests__/feedReadings.test.ts',
        'src/__tests__/unit/abapGit/stagingRows.test.ts',
        'server-runtime/src/stdio/launcher.ts',
        'compact-modify/src/index.ts',
      ].filter((file) => !files.includes(file)),
      [],
    );
  });

  it(`imports nothing from ${STRATEGIES}`, () => {
    assert.deepEqual(
      files.flatMap((file) =>
        specifiersOf(file)
          .filter(
            ({ specifier }) =>
              specifier === STRATEGIES ||
              specifier.startsWith(`${STRATEGIES}/`),
          )
          .map(({ line }) => `${file}:${line}`),
      ),
      [],
    );
  });

  it('reaches the readings from no exports or typesVersions entry', () => {
    const manifests = repoFiles().filter(
      (file) =>
        file === 'package.json' ||
        (file.split('/').length === 2 && file.endsWith('/package.json')),
    );
    assert.ok(manifests.includes('package.json'));
    const reached = manifests.flatMap((manifest) => {
      const parsed: unknown = JSON.parse(
        readFileSync(path.join(REPO, manifest), 'utf8'),
      );
      if (typeof parsed !== 'object' || parsed === null) return [];
      return ['exports', 'typesVersions'].flatMap((field) =>
        manifestTargets(Reflect.get(parsed, field))
          .filter((target) => target.includes('readings'))
          .map((target) => `${manifest} ${field}: ${target}`),
      );
    });
    assert.deepEqual(reached, []);
  });

  it('is imported by no package but the lib', () => {
    assert.ok(existsSync(path.join(REPO, READINGS, 'index.ts')));
    assert.deepEqual(
      files
        .filter((file) => !file.startsWith('src/'))
        .flatMap((file) =>
          specifiersOf(file)
            .filter(({ specifier }) => reachesReadings(file, specifier))
            .map(({ specifier, line }) => `${file}:${line} ${specifier}`),
        ),
      [],
    );
  });
});
