/**
 * A read-only compact surface may not be able to write — enforced by imports,
 * across package boundaries now.
 *
 * **Why the module graph and not the tool list.** `@mcp-abap-adt/compact-readonly-entries`
 * lists thirteen tools and no write tool, which is easy to assert and proves little:
 * every compact tool once imported one shared router whose map held `create`,
 * `update` and `delete` beside `get`, so a consumer importing the read-only half
 * linked every write handler anyway. The point of the split is that capability
 * follows what is IMPORTED, so this walks the imports.
 *
 * **What changed when the halves became packages.** The line to watch is no longer
 * only a relative file: a write route can now arrive as a BARE specifier —
 * `@mcp-abap-adt/lib/handlers/write`, or the sibling package itself. So the walker
 * collects both kinds, follows the relative ones, and asserts on the bare ones by
 * name. That makes the guarantee stronger than the pre-package version: it is the
 * package's dependency surface that is checked, not one directory's.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { repositoryRoot } from '../../../src/__tests__/helpers/repoRoot';

// From the repository root, so the compiled node:test file reads the sources.
const REPO = repositoryRoot(__dirname);

interface Graph {
  files: Set<string>;
  bare: Set<string>;
}

/** Every local file reachable from an entry, and every package it names. */
function graphFrom(entry: string): Graph {
  const files = new Set<string>();
  const bare = new Set<string>();
  const stack = [entry];
  while (stack.length > 0) {
    const file = stack.pop() as string;
    if (files.has(file)) continue;
    files.add(file);
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(/from\s+'([^']+)'/g)) {
      const specifier = match[1];
      if (!specifier.startsWith('.')) {
        bare.add(specifier);
        continue;
      }
      const candidate = join(dirname(file), specifier.replace(/\.js$/, ''));
      for (const suffix of ['.ts', '/index.ts']) {
        try {
          statSync(candidate + suffix);
          stack.push(candidate + suffix);
          break;
        } catch {
          // not this shape
        }
      }
    }
  }
  return { files, bare };
}

const packageEntry = (pkg: string) => join(REPO, pkg, 'src', 'index.ts');

describe('the compact capability split holds across the packages', () => {
  const readOnly = graphFrom(packageEntry('compact-readonly-entries'));
  const modify = graphFrom(packageEntry('compact-modify'));
  const whole = graphFrom(packageEntry('compact'));

  const localFiles = (graph: Graph, pattern: RegExp) =>
    [...graph.files]
      .filter((file) => pattern.test(file))
      .map((file) => file.slice(REPO.length + 1))
      .sort();

  it('reads a graph at all — the walker is not silently empty', () => {
    // A resolver that finds nothing would make every assertion below pass.
    assert.ok(readOnly.files.size > 10);
    assert.ok([...readOnly.bare].includes('@mcp-abap-adt/lib/handlers/read'));
  });

  it('the read-only package never names the write barrel', () => {
    assert.ok(![...readOnly.bare].includes('@mcp-abap-adt/lib/handlers/write'));
  });

  it('the read-only package never names the modifying package', () => {
    assert.deepStrictEqual(
      [...readOnly.bare].filter((name) => name.includes('compact-modify')),
      [],
    );
  });

  it('the read-only package links no write target file', () => {
    assert.deepStrictEqual(localFiles(readOnly, /writeTargets\.ts$/), []);
  });

  it('the modifying package does name the write barrel', () => {
    // The other direction, so a split that simply lost the routes fails too.
    assert.ok([...modify.bare].includes('@mcp-abap-adt/lib/handlers/write'));
    assert.equal(localFiles(modify, /writeTargets\.ts$/).length, 1);
  });

  it('the command serves both halves', () => {
    assert.ok(
      [...whole.bare].includes('@mcp-abap-adt/compact-readonly-entries'),
    );
    assert.ok([...whole.bare].includes('@mcp-abap-adt/compact-modify'));
  });

  it('the read-only package declares no dependency on the modifying one', () => {
    // The manifest is the other half of the same promise: a package that cannot
    // import a write route must not be able to install one either.
    const manifest = JSON.parse(
      readFileSync(
        join(REPO, 'compact-readonly-entries', 'package.json'),
        'utf8',
      ),
    ) as {
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
    };
    // Of ours every field an install reads names lib alone — a peer, since
    // the binary package owns lib (one copy per install tree); zod is what
    // its sources import.
    assert.deepStrictEqual(
      {
        dependencies: Object.keys(manifest.dependencies ?? {}),
        peerDependencies: Object.keys(manifest.peerDependencies ?? {}),
        optionalDependencies: Object.keys(manifest.optionalDependencies ?? {}),
      },
      {
        dependencies: ['zod'],
        peerDependencies: ['@mcp-abap-adt/lib'],
        optionalDependencies: [],
      },
    );
  });

  it('every compact tool file belongs to exactly one half', () => {
    const handlersOf = (pkg: string) =>
      readdirSync(join(REPO, pkg, 'src', 'handlers')).filter((name) =>
        name.startsWith('handleHandler'),
      );
    const read = handlersOf('compact-readonly-entries');
    const write = handlersOf('compact-modify');
    // HandlerRun (2026-12-27): the profiler's reads and runs and the test
    // runs, three files, one in the modifying half. The binding-types route
    // went (T23b, 2026-12-28): HandlerWrite calls its read directly. The
    // version-history and partial-read routes went (T23b step 1): HandlerRead
    // calls the version and element reads directly. The deletion-check and
    // validate routes went (T23b step 2): HandlerWrite calls their targets
    // directly. The object-part route went (T23b step 3): HandlerRead calls
    // the object parts' reads directly. The create, update and delete
    // routes went (T23b step 4): HandlerWrite calls their targets directly.
    // The lock, activation and part-edit routes went (T23b step 5): the
    // modifying half keeps HandlerRun, HandlerTransport and HandlerWrite.
    assert.equal(read.length, 6);
    assert.equal(write.length, 3);
    assert.deepStrictEqual(
      read.filter((name) => write.includes(name)),
      [],
    );
  });
});
