/**
 * `workaround/read-transport-keys.js`, live, on premise: the stdio binaries
 * of core and compact, started from the build with the flags of each route
 * the test system serves (`workaroundScripts.ts`), run the script on two
 * transport requests of the system, one with tasks and one whose task holds
 * keys of its own, and a request that is not there:
 *
 * - route sql (`--enable-data-tools`) and route temporary-class
 *   (`--allow-workaround` alone): every table key of each request
 *   and its tasks is the request's E071K rows, read directly with
 *   `GetSqlQuery` (E070 for the tasks), key for key, each in the task that
 *   carries it; the request E070 does not hold is answered missing;
 * - the answer of this small request (two requests, some kilobytes) carries
 *   the requests themselves, not only an index URI and counts;
 * - compact answers the same facts as core on each route, and the helper
 *   class is deleted by its run.
 *
 * The requests are named by their number (`K900959`, `K900183`) and found in
 * E070 with the system's own prefix. Read only, except the run's own helper
 * class in `$TMP`, created and deleted by the run; `$TMP`'s `ZCL_TMP_*`
 * classes are listed before the first run and after the last and must be
 * the same. On premise only: the workaround scripts are listed on premise.
 *
 * **What is covered.** No coverage key: every call goes to the launched
 * child directly.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { liveSuite } from '../helpers/live';
import { member } from './ownObjects';
import {
  assertCarriedInline,
  assertHelperDeleted,
  type Binary,
  col,
  factsOf,
  finished,
  masked,
  once,
  ROUTE_FLAGS,
  type ScriptServer,
  serverFor,
  sorted,
  sqlRows,
  temporaryClassesUnchanged,
  unitsOf,
} from './workaroundScripts';

const SCRIPT = 'read-transport-keys';
/** The requests asked for, by number: one with tasks, one whose task holds keys. */
const NUMBERS = ['K900959', 'K900183'];
/** A number no request of the system carries (checked in E070). */
const ABSENT_NUMBER = 'K999998';

/** What the cases learned from the direct reads, once, on the first core server. */
interface Expected {
  /** The requests asked for, with the system's prefix. */
  readonly requests: readonly string[];
  readonly absent: string;
  /** Per request, its keys as `task|object|name|key` (task '' for the request itself). */
  readonly keys: ReadonlyMap<string, readonly string[]>;
}

let expected: Promise<Expected> | undefined;

/** The requests and their E071K keys, read directly on `core`. */
function expectedOn(core: ScriptServer): Promise<Expected> {
  expected ??= (async () => {
    const requests: string[] = [];
    for (const number of NUMBERS) {
      const rows = await sqlRows(
        core,
        `SELECT trkorr FROM e070 WHERE trkorr LIKE '%${number}'`,
      );
      assert.equal(rows.length, 1, `E070 ${number}: ${JSON.stringify(rows)}`);
      requests.push(col(rows[0], 'TRKORR'));
    }
    const prefix = (requests[0] ?? '').slice(0, -NUMBERS[0].length);
    const absent = `${prefix}${ABSENT_NUMBER}`;
    const none = await sqlRows(
      core,
      `SELECT trkorr FROM e070 WHERE trkorr = '${absent}'`,
    );
    assert.equal(none.length, 0, `E070 holds ${absent}, pick another number`);
    const keys = new Map<string, string[]>();
    for (const request of requests) {
      const tasks = await sqlRows(
        core,
        `SELECT trkorr FROM e070 WHERE strkorr = '${request}'`,
      );
      const owners = [request, ...tasks.map((row) => col(row, 'TRKORR'))];
      const rows = await sqlRows(
        core,
        `SELECT trkorr, object, objname, tabkey FROM e071k WHERE trkorr IN ( ${owners.map((owner) => `'${owner}'`).join(', ')} )`,
        5000,
      );
      keys.set(
        request,
        sorted(
          rows.map((row) => {
            const owner = col(row, 'TRKORR');
            return `${owner === request ? '' : owner}|${col(row, 'OBJECT')}|${col(row, 'OBJNAME')}|${col(row, 'TABKEY')}`;
          }),
        ),
      );
    }
    return { requests, absent, keys };
  })();
  return expected;
}

/** A unit's keys as `task|object|name|key`. */
function keysOf(unit: unknown): string[] {
  const keys = member(unit, 'keys');
  assert.ok(Array.isArray(keys), JSON.stringify(unit));
  return sorted(
    keys.map(
      (key) =>
        `${String(member(key, 'task') ?? '')}|${String(member(key, 'object'))}|${String(member(key, 'name'))}|${String(member(key, 'key')).trim()}`,
    ),
  );
}

/** What each binary answered on each route, for the comparisons. */
const answers = new Map<string, unknown[]>();

/** The cases of one route on one binary: one server, one run. */
function routeCases(
  binary: Binary,
  route: 'sql' | 'temporary-class',
  facts: (started: ScriptServer) => Promise<Expected>,
): void {
  const server = serverFor(binary, ROUTE_FLAGS[route]);
  const run = once(async () => {
    const started = server();
    if (started === undefined) return undefined;
    const want = await facts(started);
    const result = await finished(started, SCRIPT, {
      requests: [...want.requests, want.absent],
    });
    const units = await unitsOf(started, result, 'requests');
    answers.set(`${binary} ${route}`, units);
    return { result, units, want };
  });

  it(`${binary}, route ${route}: every key of each request and its tasks is its E071K rows`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assert.deepEqual(
      member(factsOf(ran.result), 'routes'),
      route.split('+'),
      JSON.stringify(ran.result),
    );
    for (const request of ran.want.requests) {
      const unit: unknown = ran.units.find(
        (item) => member(item, 'request') === request,
      );
      assert.ok(unit !== undefined, `${request} is not answered`);
      assert.deepEqual(keysOf(unit), ran.want.keys.get(request));
    }
  });

  it(`${binary}, route ${route}: the request E070 does not hold is answered missing`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const unit: unknown = ran.units.find(
      (item) => member(item, 'request') === ran.want.absent,
    );
    assert.ok(unit !== undefined, `${ran.want.absent} is not answered`);
    assert.equal(member(unit, 'keys'), undefined, JSON.stringify(unit));
    assert.equal(
      typeof member(unit, 'missing'),
      'string',
      JSON.stringify(unit),
    );
  });

  it(`${binary}, route ${route}: the small answer carries the requests inline`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertCarriedInline(ran.result, 'requests', ran.units);
  });

  if (route === 'temporary-class') {
    it(`${binary}, route temporary-class: the run deleted its helper class`, async () => {
      const ran = await run();
      if (ran === undefined) return;
      assertHelperDeleted(ran.result, 'ZCL_TMP_RTK_');
    });
  }

  if (binary === 'compact') {
    it(`compact, route ${route}: the same requests and keys as core`, async () => {
      const ran = await run();
      if (ran === undefined) return;
      const core = answers.get(`core ${route}`);
      assert.ok(core !== undefined, `core answered nothing on route ${route}`);
      assert.deepEqual(masked(ran.units), masked(core));
    });
  }
}

/** The facts the core sql group read; the other groups run after it. */
function readFacts(): Promise<Expected> {
  if (expected === undefined) {
    throw new Error('the core sql group read no facts: it did not run');
  }
  return expected;
}

liveSuite(
  ['onprem'],
  'read-transport-keys: the table keys of transport requests',
  () => {
    temporaryClassesUnchanged(SCRIPT);
    describe('core, route sql', () => {
      routeCases('core', 'sql', expectedOn);
    });
    describe('compact, route sql', () => {
      routeCases('compact', 'sql', readFacts);
    });
    describe('core, route temporary-class', () => {
      routeCases('core', 'temporary-class', readFacts);
    });
    describe('compact, route temporary-class', () => {
      routeCases('compact', 'temporary-class', readFacts);
    });
  },
);
