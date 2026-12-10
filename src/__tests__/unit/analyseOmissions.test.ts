import assert from 'node:assert/strict';
import { basename, join } from 'node:path';
import { describe, it } from 'node:test';
import { analyseOmissions } from '../../../scripts/lib/analyseOmissions';
import { globSync } from '../helpers/platform';
import { repositoryRoot } from '../helpers/repoRoot';
import { assertEquals } from '../integration/helpers/liveAssert';

/**
 * `analyseOmissions` lives under `scripts/`, not `src/` — it is dev tooling,
 * not shipped code, and moving it out of `src/` keeps it (and its
 * `typescript` dependency, a devDependency) out of `dist/` and the published
 * tarball. The test stays under `src/__tests__`, where the test build
 * finds it; the module it imports does not. The script run in a process of
 * its own is the platform part: `unit/platform/analyseOmissions.test.ts`.
 */
const fixture = (name: string) =>
  join(
    repositoryRoot(__dirname),
    'scripts/lib/__fixtures__/analyseOmissions',
    `${name}.fixture.ts`,
  );

describe('analyseOmissions', () => {
  it('reports a call that omits options entirely as an offender', () => {
    const { offenders, inspected } = analyseOmissions([
      fixture('omitsOptions'),
    ]);
    assert.equal(inspected, 1);
    assert.equal(offenders.length, 1);
    assert.ok(offenders[0].includes('no analyse passed'));
  });

  it('inspects a call passing { analyse: undefined } and answers no', () => {
    const { offenders, inspected } = analyseOmissions([
      fixture('passesUndefined'),
    ]);
    assert.equal(inspected, 1);
    assert.equal(offenders.length, 1);
    assert.ok(offenders[0].includes('no analyse passed'));
  });

  it('answers unknown, not no, when options come from a function return', () => {
    const { offenders, inspected } = analyseOmissions([
      fixture('fromFunctionReturn'),
    ]);
    assert.equal(inspected, 1);
    assert.equal(offenders.length, 1);
    assert.ok(offenders[0].includes('not provable from the source; inline it'));
  });

  it('does not flag a call that actually carries analyse', () => {
    const { offenders, inspected } = analyseOmissions([
      fixture('carriesAnalyse'),
    ]);
    assert.equal(inspected, 1);
    assert.equal(offenders.length, 0);
  });
});

/**
 * The controls, as files rather than a ritual.
 *
 * Every verdict `carriesAnalyse` reaches has been wrong at least once — it
 * read only inline literals, then only types, then left to right, then
 * ignored `undefined`, then followed a `let`. Each fix was checked by hand
 * with a `sed` and a revert; none of them was protected until now. One tiny
 * module per case, under `src/__tests__/fixtures/analyse/`, named for the
 * verdict it must produce — the name is itself part of the assertion below.
 * They import the real `@mcp-abap-adt/adt-clients` type so the checker
 * resolves real signatures, not a hand-rolled stand-in.
 */
describe('analyseOmissions — the twelve verdict fixtures', () => {
  const fixtures = globSync('src/__tests__/fixtures/analyse/*.ts');

  it('has a fixture for every verdict, and finds them all', () => {
    // A glob that matched nothing would make every assertion below vacuous.
    assert.equal(fixtures.length, 12);
  });

  for (const file of fixtures) {
    it(`${file} produces the verdict its name claims`, () => {
      const expected = basename(file).split('-')[0]; // yes | no | unknown
      const { offenders, inspected } = analyseOmissions([file]);
      assert.equal(inspected, 1);
      if (expected === 'yes') {
        assertEquals(offenders, []);
        return;
      }
      assert.equal(offenders.length, 1);
      // The two failures are reported differently on purpose: one says a
      // strategy is missing, the other says it cannot be proved from the
      // source. A change that collapses them loses the instruction to the
      // author.
      assert.ok(
        offenders[0].includes(
          expected === 'no'
            ? 'no analyse passed'
            : 'not provable from the source',
        ),
      );
    });
  }
});
