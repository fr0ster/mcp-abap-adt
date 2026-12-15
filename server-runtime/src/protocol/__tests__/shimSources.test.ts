/**
 * No timer in the 2026-07-28 shim (spec §6, the owner's rule: no timers,
 * no TTLs of our own): no source of `server-runtime/src/protocol/` (its
 * tests aside), nor the Streamable HTTP modern route, names `setTimeout`,
 * `setInterval` or `setImmediate`. The route is listed before it exists:
 * a listed file that does not exist yet is skipped.
 *
 * The regex and `as` rules are checked repo-wide elsewhere
 * (`noRegexOverInput.test.ts`, Biome, `staticTypes.test.ts`).
 *
 * Runs in the unit suite: it reads the sources as text.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { repositoryRoot } from '../../../../src/__tests__/helpers/repoRoot';

const ROOT = repositoryRoot(__dirname);
const PROTOCOL_DIR = 'server-runtime/src/protocol';
/** The HTTP binding's modern route: absent until it is written. */
const MODERN_ROUTE = 'server-runtime/src/http/modernRoute.ts';
const TIMERS = ['setTimeout', 'setInterval', 'setImmediate'];

/** Every `.ts` under `dir` (repository-relative), its `__tests__` left out. */
function sourcesUnder(dir: string): string[] {
  const found: string[] = [];
  for (const entry of fs.readdirSync(path.join(ROOT, dir), {
    withFileTypes: true,
  })) {
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__') found.push(...sourcesUnder(relative));
    } else if (entry.name.endsWith('.ts')) {
      found.push(relative);
    }
  }
  return found;
}

describe("the shim's sources", () => {
  const listed = [...sourcesUnder(PROTOCOL_DIR), MODERN_ROUTE];

  it('are found', () => {
    assert.ok(listed.includes(`${PROTOCOL_DIR}/ModernEraShim.ts`));
    assert.ok(listed.includes(`${PROTOCOL_DIR}/wire.ts`));
  });

  for (const file of listed) {
    it(`${file} names no timer`, (t) => {
      const full = path.join(ROOT, file);
      if (!fs.existsSync(full)) {
        t.skip('not written yet');
        return;
      }
      const text = fs.readFileSync(full, 'utf8');
      for (const timer of TIMERS) {
        assert.ok(!text.includes(timer), `${file} names ${timer}`);
      }
    });
  }
});
