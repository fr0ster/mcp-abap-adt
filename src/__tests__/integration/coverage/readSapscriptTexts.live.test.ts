/**
 * `workaround/read-sapscript-texts.js`, live, on premise: the stdio
 * binaries of core and compact, started from the build with the flags of
 * each route the test system serves (`workaroundScripts.ts`), read standard
 * texts (`TEXT`, id `ST`, English) by their whole key (`FMCA_HEADER`) and
 * by a pattern (`FMCA_IN*`) in one run:
 *
 * - route sql+helper-class (`--enable-data-tools
 *   --allow-temporary-objects`) and route helper-class
 *   (`--allow-temporary-objects` alone): the texts answered are STXH's
 *   headers of the key and of the pattern (`GetSqlQuery`), text for text,
 *   each with STXH's last change (date and user) and at least one line;
 * - route rfc (the whole key) and sql+rfc need the RFC allow list, which the
 *   test config does not name: the case skips saying so;
 * - the answer of this small read (texts of a few lines each) carries the
 *   texts inline;
 * - compact answers the same texts as core on each route, and the helper
 *   class is deleted by its run.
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
  assertCarriedInline,
  assertHelperDeleted,
  type Binary,
  closeScriptServer,
  col,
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

const SCRIPT = 'read-sapscript-texts';
const TEXTS = [
  { object: 'TEXT', name: 'FMCA_HEADER', id: 'ST', language: 'E' },
  { object: 'TEXT', name: 'FMCA_IN*', id: 'ST', language: 'E' },
];

interface Expected {
  /** STXH's headers as `object|name|id|language|changed_on|changed_by`. */
  readonly headers: readonly string[];
}

let expected: Promise<Expected> | undefined;

function expectedOn(core: ScriptServer): Promise<Expected> {
  expected ??= (async () => {
    const rows = await sqlRows(
      core,
      "SELECT tdobject, tdname, tdid, tdspras, tdldate, tdluser FROM stxh WHERE tdobject = 'TEXT' AND tdid = 'ST' AND tdspras = 'E' AND ( tdname = 'FMCA_HEADER' OR tdname LIKE 'FMCA_IN%' )",
    );
    assert.ok(rows.length > 1, JSON.stringify(rows));
    return {
      headers: sorted(
        rows.map((row) => {
          const date = col(row, 'TDLDATE');
          return `${col(row, 'TDOBJECT')}|${col(row, 'TDNAME')}|${col(row, 'TDID')}|${col(row, 'TDSPRAS')}|${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}|${col(row, 'TDLUSER')}`;
        }),
      ),
    };
  })();
  return expected;
}

function readFacts(): Promise<Expected> {
  if (expected === undefined) {
    throw new Error('the core group read no facts: it did not run');
  }
  return expected;
}

/** An answered text as `object|name|id|language|changed_on|changed_by`. */
function headerOf(unit: unknown): string {
  return ['object', 'name', 'id', 'language', 'changed_on', 'changed_by']
    .map((key) => String(member(unit, key)))
    .join('|');
}

const answers = new Map<string, unknown[]>();

function routeCases(
  binary: Binary,
  route: 'sql+helper-class' | 'helper-class',
  facts: (started: ScriptServer) => Promise<Expected>,
): void {
  const server = serverFor(binary, ROUTE_FLAGS[route]);
  const run = once(async () => {
    const started = server();
    if (started === undefined) return undefined;
    const want = await facts(started);
    const result = await finished(started, SCRIPT, { texts: TEXTS });
    const units = await unitsOf(started, result, 'texts');
    answers.set(`${binary} ${route}`, units);
    return { result, units, want };
  });

  it(`${binary}, route ${route}: the texts are STXH's headers of the key and the pattern`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assert.equal(
      member(ran.result, 'route'),
      route,
      JSON.stringify(ran.result),
    );
    assertHelperDeleted(ran.result, 'ZCL_TMP_RST_');
    assert.deepEqual(sorted(ran.units.map(headerOf)), ran.want.headers);
    for (const unit of ran.units) {
      const lines = member(unit, 'lines');
      assert.ok(Array.isArray(lines) && lines.length > 0, JSON.stringify(unit));
    }
  });

  it(`${binary}, route ${route}: the small answer carries the texts inline`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertCarriedInline(ran.result, 'texts', ran.units);
  });

  if (binary === 'compact') {
    it(`compact, route ${route}: the same texts as core`, async () => {
      const ran = await run();
      if (ran === undefined) return;
      const core = answers.get(`core ${route}`);
      assert.ok(core !== undefined, `core answered nothing on route ${route}`);
      assert.deepEqual(masked(ran.units), masked(core));
    });
  }
}

liveSuite(['onprem'], 'read-sapscript-texts: SAPscript texts (SO10)', () => {
  temporaryClassesUnchanged(SCRIPT);
  describe('core, route sql+helper-class', () =>
    routeCases('core', 'sql+helper-class', expectedOn));
  describe('compact, route sql+helper-class', () =>
    routeCases('compact', 'sql+helper-class', readFacts));
  describe('core, route helper-class', () =>
    routeCases('core', 'helper-class', readFacts));
  describe('compact, route helper-class', () =>
    routeCases('compact', 'helper-class', readFacts));
  describe('routes rfc and sql+rfc', () => {
    for (const binary of ['core', 'compact'] as const) {
      for (const route of ['rfc', 'sql+rfc'] as const) {
        it(`${binary}, route ${route}: the texts over RFC_READ_TEXT`, async () => {
          if (!scriptRunsHere()) return;
          if (!rfcDestination()) {
            skipRunningTest(NO_RFC_DESTINATION);
            return;
          }
          const started = await startScriptServer(
            binary,
            route === 'rfc' ? ROUTE_FLAGS.adt : ROUTE_FLAGS.sql,
            SCRIPT,
          );
          try {
            const want = await readFacts();
            const asked = route === 'rfc' ? [TEXTS[0]] : TEXTS;
            const result = await finished(started, SCRIPT, { texts: asked });
            assert.equal(
              member(result, 'route'),
              route,
              JSON.stringify(result),
            );
            const units = await unitsOf(started, result, 'texts');
            for (const unit of units) {
              assert.ok(want.headers.includes(headerOf(unit)), headerOf(unit));
            }
          } finally {
            await closeScriptServer(started);
          }
        });
      }
    }
  });
});
