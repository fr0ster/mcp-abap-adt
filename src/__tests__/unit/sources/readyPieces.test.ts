/**
 * A server picks finished words; it makes none. What composes them from
 * their sources (`makePieces.ts` of the guides and of the script library)
 * belongs to the generator (`scripts/generate-pieces.ts`), and so do the
 * guides' sources of wording. This walks the value imports, read from the
 * syntax tree, of what a running server loads:
 *
 * - no module a package serves from reaches a `makePieces.ts`, nor the
 *   maker of the profiles or the use cases they are made from;
 * - the guides' provider, which answers a request, reaches no source of
 *   wording either (the package's index exports some for embedders, and
 *   the launcher's profiles read the use cases at the start).
 *
 * Runs in the unit suite: it reads source files of the repository.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import * as ts from 'typescript';
import { REPO } from './helpers/repoFiles';

/** The relative modules `file` loads at run time: its imports and re-exports, `type` ones left out. */
function loaded(file: string): string[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(path.join(REPO, file), 'utf8'),
    ts.ScriptTarget.Latest,
  );
  const found: string[] = [];
  for (const statement of source.statements) {
    let named:
      | ts.NodeArray<ts.ImportSpecifier | ts.ExportSpecifier>
      | undefined;
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause;
      if (clause?.isTypeOnly === true) continue;
      const bindings = clause?.namedBindings;
      if (
        clause?.name === undefined &&
        bindings !== undefined &&
        ts.isNamedImports(bindings)
      ) {
        named = bindings.elements;
      }
    } else if (ts.isExportDeclaration(statement)) {
      if (statement.isTypeOnly) continue;
      const clause = statement.exportClause;
      if (clause !== undefined && ts.isNamedExports(clause)) {
        named = clause.elements;
      }
    } else {
      continue;
    }
    if (named !== undefined && named.every((each) => each.isTypeOnly)) continue;
    const from = statement.moduleSpecifier;
    if (from === undefined || !ts.isStringLiteral(from)) continue;
    if (!from.text.startsWith('.')) continue;
    assert.ok(from.text.endsWith('.js'), `${file}: ${from.text}`);
    found.push(
      path.posix.join(
        path.posix.dirname(file),
        `${from.text.slice(0, -'.js'.length)}.ts`,
      ),
    );
  }
  return found;
}

/** Every module `entry` loads, itself included, within its package. */
function reached(entry: string): Set<string> {
  const seen = new Set<string>();
  const open = [entry];
  for (let file = open.pop(); file !== undefined; file = open.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    open.push(...loaded(file));
  }
  return seen;
}

/** The guides' sources of wording: what `makePieces.ts` reads. */
const WORDING = [
  'advice',
  'clientHints',
  'compactExamples',
  'compactGroups',
  'coreGroups',
  'groups',
  'promptRows',
  'scriptExamples',
  'scriptPages',
  'workarounds',
].map((name) => `guides/src/${name}.ts`);

/** What the profiles are made from: every file of the use cases and of the clusters. */
const BUILD_ONLY = ['useCases', 'clusters'].flatMap((directory) =>
  readdirSync(path.join(REPO, 'guides/src', directory)).map(
    (name) => `guides/src/${directory}/${name}`,
  ),
);

describe('what a server loads to answer', () => {
  it('the use cases and the clusters are found', () => {
    for (const file of [
      'guides/src/useCases/code.ts',
      'guides/src/useCases/debug.ts',
      'guides/src/useCases/types.ts',
      'guides/src/clusters/core.ts',
      'guides/src/clusters/types.ts',
    ]) {
      assert.ok(BUILD_ONLY.includes(file), file);
    }
  });

  it('never reaches the code that composes the pieces', () => {
    for (const entry of [
      'guides/src/index.ts',
      'script-library/src/index.ts',
    ]) {
      const modules = reached(entry);
      assert.ok(modules.size > 3, entry);
      assert.deepEqual(
        [...modules].filter(
          (file) =>
            file.endsWith('/makePieces.ts') ||
            file === 'guides/src/makeProfiles.ts' ||
            BUILD_ONLY.includes(file),
        ),
        [],
        `${entry}: only scripts/generate-pieces.ts composes the pieces`,
      );
    }
  });

  it('in the guides’ provider, reaches the pieces and no source of wording', () => {
    const modules = reached('guides/src/provider.ts');
    assert.ok(modules.has('guides/src/guidePieces.ts'));
    assert.deepEqual(
      WORDING.filter((file) => modules.has(file)),
      [],
    );
    // Each of them is one: the maker reads it.
    const maker = reached('guides/src/makePieces.ts');
    assert.deepEqual(
      WORDING.filter((file) => !maker.has(file)),
      [],
    );
  });
});
