/**
 * `workaround/background-jobs.js`, live, on premise: the stdio binaries of
 * core and compact, started from the build (`workaroundScripts.ts`), run the
 * script on a job the system runs every minute (`SAP_ISLM_SCHEDULER`), on
 * the latest day TBTCO holds runs of it:
 *
 * - route sql (`--enable-data-tools`), `list` of that day, status F: the
 *   jobs answered are TBTCO's finished runs of that day (`GetSqlQuery`,
 *   read right before and right after the run, as the job keeps running: no
 *   job before missing, none after added); the list is one table (in the
 *   answer or one resource), not a resource per job;
 * - route sql, `log` of one finished run: its client and user are TBTCO's,
 *   its log names the program and the user of its first step as TBTCP holds
 *   them, and this small answer carries the job inline;
 * - `read`, which only RFC serves, without an RFC allow list: the run stops
 *   naming BAPI_XBP_JOB_READ, and calls nothing;
 * - route rfc: on an RFC destination, with the config file the binary's
 *   `--init-conf` writes, its read modules allowed (`rfcConfText`); else
 *   the case skips saying so;
 * - compact answers the same log as core.
 *
 * Read only: nothing is created. On premise only.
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
  type Binary,
  bytesOf,
  closeScriptServer,
  col,
  finished,
  indexEntries,
  masked,
  NO_RFC_DESTINATION,
  once,
  ROUTE_FLAGS,
  rfcDestination,
  runOf,
  type ScriptServer,
  scriptRunsHere,
  serverFor,
  sorted,
  sqlRows,
  startScriptServer,
  unitsOf,
} from './workaroundScripts';

const SCRIPT = 'background-jobs';
const JOB = 'SAP_ISLM_SCHEDULER';

/** The day and one finished run of it, read once. */
interface Day {
  /** YYYYMMDD, as TBTCO holds it. */
  readonly date: string;
  /** YYYY-MM-DD, as the script takes it. */
  readonly day: string;
  readonly count: string;
  readonly client: string;
  readonly user: string;
  readonly program: string;
  readonly stepUser: string;
}

let day: Promise<Day> | undefined;

function dayOn(core: ScriptServer): Promise<Day> {
  day ??= (async () => {
    const latest = await sqlRows(
      core,
      `SELECT MAX( strtdate ) AS day FROM tbtco WHERE jobname = '${JOB}' AND status = 'F'`,
    );
    const date = col(latest[0], 'DAY');
    assert.equal(date.length, 8, `TBTCO holds no finished run of ${JOB}`);
    const runs = await sqlRows(
      core,
      `SELECT jobcount, authckman, sdluname FROM tbtco WHERE jobname = '${JOB}' AND strtdate = '${date}' AND status = 'F' AND joblog <> ' ' ORDER BY jobcount`,
      100000,
    );
    const run = runs[0];
    assert.ok(run !== undefined, `no finished run of ${JOB} with a log`);
    const count = col(run, 'JOBCOUNT');
    const steps = await sqlRows(
      core,
      `SELECT stepcount, progname, authcknam FROM tbtcp WHERE jobname = '${JOB}' AND jobcount = '${count}' ORDER BY stepcount`,
    );
    return {
      date,
      day: `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`,
      count,
      client: col(run, 'AUTHCKMAN'),
      user: col(run, 'SDLUNAME'),
      program: col(steps[0], 'PROGNAME'),
      stepUser: col(steps[0], 'AUTHCKNAM'),
    };
  })();
  return day;
}

function readDay(): Promise<Day> {
  if (day === undefined)
    throw new Error('the core group read no day: it did not run');
  return day;
}

/** TBTCO's finished runs of the day, by job count. */
async function finishedRuns(
  core: ScriptServer,
  date: string,
): Promise<string[]> {
  return sorted(
    (
      await sqlRows(
        core,
        `SELECT jobcount FROM tbtco WHERE jobname = '${JOB}' AND strtdate = '${date}' AND status = 'F'`,
        100000,
      )
    ).map((row) => col(row, 'JOBCOUNT')),
  );
}

/** The job counts a list answered: its jobs inline, else its index's units (`job <name> <count>`). */
async function listedCounts(
  started: ScriptServer,
  result: unknown,
): Promise<string[]> {
  const inline = member(result, 'jobs');
  if (Array.isArray(inline)) {
    return sorted(inline.map((job) => String(member(job, 'count'))));
  }
  const entries = await indexEntries(started, result, 'jobs');
  return sorted(
    entries.map(
      (entry) => String(member(entry, 'unit')).split(' ').at(-1) ?? '',
    ),
  );
}

const logs = new Map<Binary, unknown[]>();

function sqlCases(
  binary: Binary,
  facts: (started: ScriptServer) => Promise<Day>,
): void {
  const server = serverFor(binary, ROUTE_FLAGS.sql);
  const list = once(async () => {
    const started = server();
    if (started === undefined) return undefined;
    const want = await facts(started);
    const reader =
      binary === 'core'
        ? started
        : await startScriptServer('core', ROUTE_FLAGS.sql);
    try {
      const before = await finishedRuns(reader, want.date);
      const result = await finished(started, SCRIPT, {
        action: 'list',
        name: JOB,
        from: want.day,
        to: want.day,
        status: 'F',
      });
      const after = await finishedRuns(reader, want.date);
      return {
        result,
        before,
        after,
        listed: await listedCounts(started, result),
      };
    } finally {
      if (reader !== started) await closeScriptServer(reader);
    }
  });

  it(`${binary}, route sql: list answers TBTCO's finished runs of the day`, async () => {
    const ran = await list();
    if (ran === undefined) return;
    assert.equal(
      member(ran.result, 'route'),
      'sql',
      JSON.stringify(ran.result),
    );
    const absent = ran.before.filter((count) => !ran.listed.includes(count));
    const added = ran.listed.filter((count) => !ran.after.includes(count));
    assert.deepEqual(
      { absent, added },
      { absent: [], added: [] },
      `${ran.listed.length} listed, TBTCO ${ran.before.length} before and ${ran.after.length} after the run`,
    );
  });

  it(`${binary}, route sql: list is one table, not a resource per job`, async () => {
    const ran = await list();
    if (ran === undefined) return;
    const stored = member(ran.result, 'stored');
    assert.ok(
      typeof stored !== 'number' || stored <= 1,
      `the list of ${String(member(member(ran.result, 'counts'), 'jobs'))} jobs is stored in ${String(stored)} resources: ${String(member(ran.result, 'stored_in'))}`,
    );
  });

  const log = once(async () => {
    const started = server();
    if (started === undefined) return undefined;
    const want = await facts(started);
    const result = await finished(started, SCRIPT, {
      action: 'log',
      jobs: [{ name: JOB, count: want.count }],
    });
    const units = await unitsOf(started, result, 'jobs');
    logs.set(binary, units);
    return { result, units, want };
  });

  it(`${binary}, route sql: log of one run names TBTCO's client and user and TBTCP's step`, async () => {
    const ran = await log();
    if (ran === undefined) return;
    assert.equal(
      member(ran.result, 'route'),
      'sql',
      JSON.stringify(ran.result),
    );
    assert.equal(ran.units.length, 1, JSON.stringify(ran.units));
    const job = ran.units[0];
    assert.equal(member(job, 'count'), ran.want.count);
    assert.equal(member(job, 'client'), ran.want.client);
    assert.equal(member(job, 'user'), ran.want.user);
    const lines = member(job, 'log');
    assert.ok(Array.isArray(lines) && lines.length > 0, JSON.stringify(job));
    const texts = lines.map((line) => String(member(line, 'text')));
    assert.ok(
      texts.some(
        (text) =>
          text.includes(`program ${ran.want.program}`) &&
          text.includes(`user ID ${ran.want.stepUser}`),
      ),
      `no line names ${ran.want.program} and ${ran.want.stepUser}: ${JSON.stringify(texts)}`,
    );
  });

  it(`${binary}, route sql: the small log answer carries the job inline`, async () => {
    const ran = await log();
    if (ran === undefined) return;
    assertCarriedInline(ran.result, 'jobs', ran.units);
  });

  it(`${binary}: read, which only RFC serves, stops naming BAPI_XBP_JOB_READ and calls nothing`, async () => {
    const started = server();
    if (started === undefined) return;
    const want = await facts(started);
    const run = await runOf(started, SCRIPT, {
      action: 'read',
      name: JOB,
      count: want.count,
    });
    assert.equal(member(run, 'state'), 'failed', JSON.stringify(run));
    assert.ok(
      String(member(member(run, 'error'), 'message')).includes(
        'BAPI_XBP_JOB_READ',
      ),
      JSON.stringify(run),
    );
    assert.equal(member(run, 'calls'), 0, JSON.stringify(run));
  });

  if (binary === 'compact') {
    it('compact, route sql: the same log as core', async () => {
      const ran = await log();
      if (ran === undefined) return;
      const core = logs.get('core');
      assert.ok(core !== undefined, 'core answered no log');
      assert.deepEqual(masked(ran.units), masked(core));
    });
  }
}

liveSuite(['onprem'], 'background-jobs: the jobs and logs of SM37', () => {
  describe('core, route sql', () => sqlCases('core', dayOn));
  describe('compact, route sql', () => sqlCases('compact', readDay));
  describe('route rfc', () => {
    for (const binary of ['core', 'compact'] as const) {
      it(`${binary}, route rfc: list and log over the XBP interface`, async () => {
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
          const want = await readDay();
          const result = await finished(started, SCRIPT, {
            action: 'log',
            jobs: [{ name: JOB, count: want.count }],
          });
          assert.equal(member(result, 'route'), 'rfc', JSON.stringify(result));
          const [job] = await unitsOf(started, result, 'jobs');
          assert.equal(member(job, 'client'), want.client);
          assert.ok(bytesOf(job) > 0);
        } finally {
          await closeScriptServer(started);
        }
      });
    }
  });
});
