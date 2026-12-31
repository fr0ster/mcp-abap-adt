/**
 * `workaround/read-class-enhancement.js`, live, on premise: the stdio
 * binaries of core and compact, started from the build with the flags of
 * each route the test system serves (`workaroundScripts.ts`), read the code
 * of the SAP class enhancement `EI_TRM_SW_CHECK_C18S03`:
 *
 * - route temporary-class (`--allow-workaround`, the version source denied,
 *   which closes the ADT way before it): its includes are the ones TRDIR
 *   lists under its name (`GetSqlQuery`), and each include's lines are the
 *   source `GetInclude` reads (ADT reads an include name over 30 characters
 *   through its version history);
 * - route adt: ADT serves every include through its version history, so the
 *   script answers the same includes and creates no class, also where the
 *   server allows one;
 * - route rfc needs the RFC allow list, which the test config does not
 *   name: the case skips saying so;
 * - the answer of this small read (two includes) carries the includes
 *   inline;
 * - compact answers the same includes as core, and the helper class is
 *   deleted by its run.
 *
 * Read only, except the run's own helper class in `$TMP`, created and
 * deleted by the run; `$TMP`'s `ZCL_TMP_*` classes are listed before the
 * first run and after the last and must be the same. On premise only.
 *
 * **What is covered.** No coverage key: every call goes to the launched
 * child directly.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { liveSuite } from '../helpers/live';
import { skipRunningTest } from '../helpers/runningTest';
import { member } from './ownObjects';
import {
  answered,
  assertCarriedInline,
  assertHelperDeleted,
  type Binary,
  call,
  closeScriptServer,
  col,
  factsOf,
  finished,
  masked,
  NO_RFC_DESTINATION,
  once,
  ROUTE_FLAGS,
  rfcDestination,
  type ScriptServer,
  scriptRunsHere,
  serverFor,
  sorted,
  sqlRows,
  startScriptServer,
  temporaryClassesUnchanged,
  unitsOf,
} from './workaroundScripts';

const SCRIPT = 'read-class-enhancement';
const ENHANCEMENT = 'EI_TRM_SW_CHECK_C18S03';

interface Expected {
  /** TRDIR's includes of the enhancement, each with GetInclude's lines. */
  readonly includes: ReadonlyMap<string, readonly string[]>;
}

let expected: Promise<Expected> | undefined;

function expectedOn(core: ScriptServer): Promise<Expected> {
  expected ??= (async () => {
    const rows = await sqlRows(
      core,
      `SELECT name FROM trdir WHERE name LIKE '${ENHANCEMENT}%'`,
    );
    const includes = new Map<string, string[]>();
    for (const row of rows) {
      const name = col(row, 'NAME');
      const read = answered(
        `GetInclude ${name}`,
        await call(core, 'GetInclude', {
          include_name: name,
          detail: 'medium',
        }),
      );
      includes.set(name, String(member(read, 'source')).split('\n'));
    }
    assert.ok(includes.size > 0, `TRDIR lists no include of ${ENHANCEMENT}`);
    return { includes };
  })();
  return expected;
}

function readFacts(): Promise<Expected> {
  if (expected === undefined) {
    throw new Error('the facts were not read: the sql group did not run');
  }
  return expected;
}

/** The includes answered, each with its lines (trailing blanks dropped). */
function includesOf(units: readonly unknown[]): Map<string, string[]> {
  return new Map(
    units.map((unit) => {
      const lines = member(unit, 'lines');
      assert.ok(Array.isArray(lines), JSON.stringify(unit));
      return [
        String(member(unit, 'include')),
        lines.map((line) => String(line).trimEnd()),
      ];
    }),
  );
}

/** Asserts `units` are the expected includes, line for line. */
function assertIncludes(units: readonly unknown[], want: Expected): void {
  const answered_ = includesOf(units);
  assert.deepEqual(sorted(answered_.keys()), sorted(want.includes.keys()));
  for (const [name, lines] of want.includes) {
    assert.deepEqual(
      answered_.get(name),
      lines.map((line) => line.trimEnd()),
      `include ${name}`,
    );
  }
}

/**
 * The restriction that closes the script's first way, ADT, as an operator
 * may: the version source is not served, so the later ways read.
 */
const NO_VERSION_SOURCE: Readonly<Record<Binary, string>> = {
  core: '--deny-actions=GetObjectVersionSource',
  compact: '--deny-actions=HandlerRead.version_source',
};

const answers = new Map<string, unknown[]>();

function cases(
  binary: Binary,
  route: 'adt' | 'temporary-class',
  facts: (started: ScriptServer) => Promise<Expected>,
): void {
  const server = serverFor(
    binary,
    route === 'adt'
      ? ROUTE_FLAGS.sql
      : [...ROUTE_FLAGS['temporary-class'], NO_VERSION_SOURCE[binary]],
  );
  const run = once(async () => {
    const started = server();
    if (started === undefined) return undefined;
    const want = await facts(started);
    const result = await finished(started, SCRIPT, {
      enhancement: ENHANCEMENT,
    });
    const units = await unitsOf(started, result, 'includes');
    answers.set(`${binary} ${route}`, units);
    return { result, units, want };
  });

  if (route === 'temporary-class') {
    it(`${binary}, route temporary-class: the includes are TRDIR's, each GetInclude's lines`, async () => {
      const ran = await run();
      if (ran === undefined) return;
      assert.deepEqual(
        member(factsOf(ran.result), 'routes'),
        ['temporary-class'],
        JSON.stringify(ran.result),
      );
      assertHelperDeleted(ran.result, 'ZCL_TMP_RCE_');
      assertIncludes(ran.units, ran.want);
    });
  } else {
    it(`${binary}, route adt: the includes read through ADT, no class created`, async () => {
      const ran = await run();
      if (ran === undefined) return;
      assert.deepEqual(member(factsOf(ran.result), 'routes'), ['adt']);
      assert.equal(
        member(factsOf(ran.result), 'class_name'),
        undefined,
        JSON.stringify(ran.result),
      );
      assertIncludes(ran.units, ran.want);
    });
  }

  it(`${binary}, route ${route}: the small answer carries the includes inline`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertCarriedInline(ran.result, 'includes', ran.units);
  });

  if (binary === 'compact') {
    it(`compact, route ${route}: the same includes as core`, async () => {
      const ran = await run();
      if (ran === undefined) return;
      const core = answers.get(`core ${route}`);
      assert.ok(core !== undefined, 'core answered nothing');
      assert.deepEqual(masked(ran.units), masked(core));
    });
  }
}

liveSuite(
  ['onprem'],
  'read-class-enhancement: the code of class enhancements',
  () => {
    temporaryClassesUnchanged(SCRIPT);
    describe('core, route adt', () => cases('core', 'adt', expectedOn));
    describe('compact, route adt', () => cases('compact', 'adt', readFacts));
    describe('core, route temporary-class', () =>
      cases('core', 'temporary-class', readFacts));
    describe('compact, route temporary-class', () =>
      cases('compact', 'temporary-class', readFacts));
    describe('route rfc', () => {
      for (const binary of ['core', 'compact'] as const) {
        it(`${binary}, route rfc: the includes over RFC`, async () => {
          if (!scriptRunsHere()) return;
          if (!rfcDestination()) {
            skipRunningTest(NO_RFC_DESTINATION);
            return;
          }
          const started = await startScriptServer(
            binary,
            [...ROUTE_FLAGS.adt, NO_VERSION_SOURCE[binary]],
            SCRIPT,
          );
          try {
            const result = await finished(started, SCRIPT, {
              enhancement: ENHANCEMENT,
            });
            assert.deepEqual(
              member(factsOf(result), 'routes'),
              ['rfc'],
              JSON.stringify(result),
            );
            assertIncludes(
              await unitsOf(started, result, 'includes'),
              await readFacts(),
            );
          } finally {
            await closeScriptServer(started);
          }
        });
      }
    });
  },
);
