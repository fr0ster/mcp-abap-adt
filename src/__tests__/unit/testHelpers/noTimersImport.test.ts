/**
 * No production source imports `timers` or `node:timers` (or their
 * `/promises` forms): `mock.timers` fakes what such an import returns, but
 * the fake-time helper counts only the globals it wraps
 * (`helpers/fakeTime.ts`, `getTimerCount`), so a production timer made
 * through an import would be faked and not counted. Measured: none today.
 *
 * A source is read with the TypeScript parser (`timersImports.ts`), so a
 * comment or a string naming the module does not count, and an `import`,
 * `export … from`, `import … = require`, `require(…)` and `import(…)` all
 * do. The scan of every production source of every root (the regex scan's
 * discovery, `git ls-files`, a process of its own) is the platform part:
 * `unit/platform/testHelpers/noTimersImport.test.ts`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { timersImports } from './timersImports';

describe('no production import of node:timers', () => {
  it('each import form of each timers module is refused', () => {
    const forms = (name: string) => [
      `import { setTimeout } from '${name}';`,
      `import * as t from '${name}';`,
      `export { setTimeout } from '${name}';`,
      `import t = require('${name}');`,
      `const t = require('${name}');`,
      `const t = await import('${name}');`,
    ];
    // Named here, not read from TIMERS: a name dropped from the set fails.
    for (const name of [
      'timers',
      'node:timers',
      'timers/promises',
      'node:timers/promises',
    ]) {
      forms(name).forEach((text, i) => {
        assert.deepEqual(
          timersImports('fixture.ts', text),
          [`fixture.ts:1 ${name}`],
          `form ${i}: ${text}`,
        );
      });
    }
  });

  it('a comment or a string naming the module is not an import', () => {
    const text = [
      "import * as fs from 'node:fs';",
      "// import { setTimeout } from 'node:timers';",
      'const words = "require(\'timers\')";',
      "require('node:timers-like');",
    ].join('\n');
    assert.deepEqual(timersImports('fixture.ts', text), []);
  });
});
