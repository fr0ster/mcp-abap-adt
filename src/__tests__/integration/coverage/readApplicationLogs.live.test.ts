/**
 * `workaround/read-application-logs.js`, live, on premise: the stdio
 * binaries of core and compact, started from the build with the flags of
 * each route the test system serves (`workaroundScripts.ts`), read by its
 * number the newest application log the system writes for `ISLM` /
 * `METADATA_SYNC`, and a log number BALHDR does not hold:
 *
 * - route sql+temporary-class (`--enable-data-tools
 *   --allow-workaround`) and route temporary-class
 *   (`--allow-workaround` alone): the log's object, subobject and
 *   message count are its BALHDR header's (`GetSqlQuery`), and its messages
 *   by type the header's counts of errors and successes; the number BALHDR
 *   does not hold is answered missing;
 * - route sql+rfc needs the RFC allow list, which the test config does not
 *   name: the case skips saying so;
 * - the answer of this small read (one log of a few messages) carries the
 *   log inline;
 * - compact answers the same log as core on each route, and the helper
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
  sqlRows,
  startScriptServer,
  temporaryClassesUnchanged,
  unitsOf,
} from './workaroundScripts';

const SCRIPT = 'read-application-logs';
/** A log number BALHDR holds none of (checked). */
const ABSENT = '00000000000000000001';

interface Expected {
  readonly number: string;
  readonly object: string;
  readonly subobject: string;
  readonly all: number;
  readonly errors: number;
  readonly successes: number;
}

let expected: Promise<Expected> | undefined;

function expectedOn(core: ScriptServer): Promise<Expected> {
  expected ??= (async () => {
    const newest = await sqlRows(
      core,
      "SELECT MAX( lognumber ) AS newest FROM balhdr WHERE object = 'ISLM' AND subobject = 'METADATA_SYNC'",
    );
    const number = col(newest[0], 'NEWEST');
    assert.ok(number !== '', 'BALHDR holds no log of ISLM / METADATA_SYNC');
    const [header] = await sqlRows(
      core,
      `SELECT object, subobject, msg_cnt_al, msg_cnt_e, msg_cnt_s FROM balhdr WHERE lognumber = '${number}'`,
    );
    const none = await sqlRows(
      core,
      `SELECT lognumber FROM balhdr WHERE lognumber = '${ABSENT}'`,
    );
    assert.equal(none.length, 0, `BALHDR holds ${ABSENT}`);
    return {
      number,
      object: col(header, 'OBJECT'),
      subobject: col(header, 'SUBOBJECT'),
      all: Number(col(header, 'MSG_CNT_AL')),
      errors: Number(col(header, 'MSG_CNT_E')),
      successes: Number(col(header, 'MSG_CNT_S')),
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

const answers = new Map<string, unknown[]>();

function routeCases(
  binary: Binary,
  route: 'sql+temporary-class' | 'temporary-class',
  facts: (started: ScriptServer) => Promise<Expected>,
): void {
  const server = serverFor(binary, ROUTE_FLAGS[route]);
  const run = once(async () => {
    const started = server();
    if (started === undefined) return undefined;
    const want = await facts(started);
    const result = await finished(started, SCRIPT, {
      lognumbers: [want.number, ABSENT],
    });
    const units = await unitsOf(started, result, 'logs');
    answers.set(`${binary} ${route}`, units);
    return { result, units, want };
  });

  it(`${binary}, route ${route}: the log is its BALHDR header, message for message`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assert.deepEqual(
      member(factsOf(ran.result), 'routes'),
      route.split('+'),
      JSON.stringify(ran.result),
    );
    assertHelperDeleted(ran.result, 'ZCL_TMP_RAL_');
    const log: unknown = ran.units.find(
      (unit) => member(unit, 'number') === ran.want.number,
    );
    assert.ok(log !== undefined, JSON.stringify(ran.units));
    assert.equal(member(log, 'object'), ran.want.object);
    assert.equal(member(log, 'subobject'), ran.want.subobject);
    assert.equal(member(log, 'message_count'), ran.want.all);
    const messages = member(log, 'messages');
    assert.ok(Array.isArray(messages), JSON.stringify(log));
    const typed = (type: string) =>
      messages.filter((message) => member(message, 'type') === type).length;
    assert.deepEqual(
      { all: messages.length, errors: typed('E'), successes: typed('S') },
      {
        all: ran.want.all,
        errors: ran.want.errors,
        successes: ran.want.successes,
      },
    );
  });

  it(`${binary}, route ${route}: the number BALHDR does not hold is answered missing`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const log: unknown = ran.units.find(
      (unit) => member(unit, 'number') !== ran.want.number,
    );
    assert.ok(log !== undefined, JSON.stringify(ran.units));
    assert.equal(typeof member(log, 'missing'), 'string', JSON.stringify(log));
  });

  it(`${binary}, route ${route}: the small answer carries the log inline`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertCarriedInline(ran.result, 'logs', ran.units);
  });

  if (binary === 'compact') {
    it(`compact, route ${route}: the same logs as core`, async () => {
      const ran = await run();
      if (ran === undefined) return;
      const core = answers.get(`core ${route}`);
      assert.ok(core !== undefined, `core answered nothing on route ${route}`);
      assert.deepEqual(masked(ran.units), masked(core));
    });
  }
}

liveSuite(['onprem'], 'read-application-logs: application logs (SLG1)', () => {
  temporaryClassesUnchanged(SCRIPT);
  describe('core, route sql+temporary-class', () =>
    routeCases('core', 'sql+temporary-class', expectedOn));
  describe('compact, route sql+temporary-class', () =>
    routeCases('compact', 'sql+temporary-class', readFacts));
  describe('core, route temporary-class', () =>
    routeCases('core', 'temporary-class', readFacts));
  describe('compact, route temporary-class', () =>
    routeCases('compact', 'temporary-class', readFacts));
  describe('route sql+rfc', () => {
    for (const binary of ['core', 'compact'] as const) {
      it(`${binary}, route sql+rfc: the log's messages over RFC`, async () => {
        if (!scriptRunsHere()) return;
        if (!rfcDestination()) {
          skipRunningTest(NO_RFC_DESTINATION);
          return;
        }
        const started = await startScriptServer(
          binary,
          ROUTE_FLAGS.sql,
          SCRIPT,
        );
        try {
          const want = await readFacts();
          const result = await finished(started, SCRIPT, {
            lognumbers: [want.number],
          });
          assert.deepEqual(
            member(factsOf(result), 'routes'),
            ['sql', 'rfc'],
            JSON.stringify(result),
          );
          const [log] = await unitsOf(started, result, 'logs');
          assert.equal(member(log, 'message_count'), want.all);
        } finally {
          await closeScriptServer(started);
        }
      });
    }
  });
});
