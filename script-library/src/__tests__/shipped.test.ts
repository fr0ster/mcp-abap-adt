/**
 * The shipped library (`src/shipped.ts`) mirrors its sources: every
 * `script-library/scripts/<group>/<set>/<name>.js` and every
 * `scripts/<group>/USE.md`, read from the repository (not from the test
 * build), equal to a shipped constant, and nothing shipped without its
 * source. `shipped.ts` is generated (`npm run library:generate`, which
 * `npm run build` runs before it compiles) and committed.
 *
 * Runs in the unit suite: it reads files of the repository.
 */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { repositoryRoot } from '../../../src/__tests__/helpers/repoRoot';
import { scriptLibraryProvider, shippedLibrary } from '../index';
import { SHIPPED_SCRIPTS, SHIPPED_USE_TEXTS } from '../shipped';

const SOURCES = join(repositoryRoot(__dirname), 'script-library', 'scripts');

const REGENERATE =
  'src/shipped.ts differs from script-library/scripts/: run `npm run library:generate` and commit the result';

/** Every directory directly under `dir`, by name. */
function directories(dir: string): string[] {
  return readdirSync(dir).filter((name) =>
    statSync(join(dir, name)).isDirectory(),
  );
}

/** What the sources say should be shipped, each list in a fixed order. */
function fromSources(): {
  scripts: string[];
  useTexts: string[];
} {
  const scripts: string[] = [];
  const useTexts: string[] = [];
  if (!existsSync(SOURCES)) return { scripts, useTexts };
  for (const group of directories(SOURCES)) {
    const use = join(SOURCES, group, 'USE.md');
    if (existsSync(use)) {
      useTexts.push(JSON.stringify([group, readFileSync(use, 'utf8')]));
    }
    for (const set of directories(join(SOURCES, group))) {
      for (const file of readdirSync(join(SOURCES, group, set))) {
        if (!file.endsWith('.js')) continue;
        const code = readFileSync(join(SOURCES, group, set, file), 'utf8');
        scripts.push(
          JSON.stringify([group, set, file.slice(0, -'.js'.length), code]),
        );
      }
    }
  }
  return { scripts: scripts.sort(), useTexts: useTexts.sort() };
}

describe('the shipped library', () => {
  it('mirrors script-library/scripts/', () => {
    const expected = fromSources();
    const shipped = {
      scripts: SHIPPED_SCRIPTS.map((script) =>
        JSON.stringify([script.group, script.set, script.name, script.code]),
      ).sort(),
      useTexts: SHIPPED_USE_TEXTS.map((use) =>
        JSON.stringify([use.group, use.text]),
      ).sort(),
    };
    assert.deepEqual(shipped, expected, REGENERATE);
  });

  it('is the default of the provider, every script parsed', () => {
    const library = shippedLibrary();
    assert.equal(library.scripts.length, SHIPPED_SCRIPTS.length);
    assert.deepEqual(
      Object.keys(library.useTexts).sort(),
      SHIPPED_USE_TEXTS.map((use) => use.group).sort(),
    );
    assert.equal(scriptLibraryProvider().prefix, 'mcp-abap://library/');
  });
});
