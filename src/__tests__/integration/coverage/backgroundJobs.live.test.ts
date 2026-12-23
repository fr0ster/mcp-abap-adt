/**
 * `workaround/background-jobs.js`, live, on premise: the stdio binaries of
 * core and compact, started from the build (`workaroundScripts.ts`), run the
 * script on a job the system runs every minute (`SAP_ISLM_SCHEDULER`), on
 * the latest day TBTCO holds runs of it. The answer is `{ summary, data }`;
 * where the run's handler placed `data` in session resources it is read
 * back from them.
 *
 * - route sql (`--enable-data-tools`), `list` of that day, status F (the
 *   large case: hundreds of runs): the jobs answered are TBTCO's finished
 *   runs of that day (`GetSqlQuery`, read right before and right after the
 *   run, as the job keeps running: no job before missing, none after
 *   added); each one's client and user TBTCO's; the summary counts them
 *   and names the route; the list is one table, not a resource per job;
 * - route sql, `log` of one finished run (the typical case): its client and
 *   user are TBTCO's, its log names the program and the user of its first
 *   step as TBTCP holds them, nothing is unread, and this small answer
 *   carries its data inline;
 * - route sql, `log` of every finished run of the day (the large log): each
 *   job has its lines or is empty, none unread;
 * - `read`, which only RFC serves, without an RFC allow list: the run stops
 *   naming BAPI_XBP_JOB_READ, and calls nothing;
 * - compact answers the same log as core;
 * - on an RFC destination, with the config file the binary's `--init-conf`
 *   writes, its read modules allowed (`rfcConfText`): route rfc (no
 *   `--enable-data-tools`): `log` of the run by BAPI_XBP_JOB_SELECT and
 *   BAPI_XBP_JOB_JOBLOG_READ — its client, user and status the TBTCO
 *   values, its log naming the step's program and user — and `list` of the
 *   day as TBTCO's; `read` by BAPI_XBP_JOB_READ: its header's client
 *   (AUTHCKMAN) and its first step's program; route sql before rfc (both
 *   served): the log of the run comes from the tables, no route rfc used.
 *   Else these cases skip saying so.
 *
 * Each run logs the UTF-8 bytes of `summary` and `data`, whether `data` was
 * placed, the run's calls and the SAP requests on the child's wire
 * (`DEBUG_HTTP_WIRE=true` in the run's environment; none counted without
 * it). `$TMP`'s `ZCL_TMP_*` classes are listed through TADIR before the
 * first run and after the last.
 *
 * Read only: nothing is created; no module that changes a job is called.
 * On premise only.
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
  type Binary,
  bytesOf,
  call,
  closeScriptServer,
  col,
  masked,
  NO_RFC_DESTINATION,
  once,
  ROUTE_FLAGS,
  resource,
  rfcDestination,
  runOf,
  type ScriptServer,
  SMALL_ANSWER_BYTES,
  scriptRunsHere,
  scriptUri,
  serverFor,
  sorted,
  sqlRows,
  startScriptServer,
  temporaryClassesUnchanged,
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

/** TBTCO's finished runs of the day: each job count with its client and user. */
async function finishedRuns(
  core: ScriptServer,
  date: string,
): Promise<Map<string, { client: string; user: string }>> {
  const rows = await sqlRows(
    core,
    `SELECT jobcount, authckman, sdluname FROM tbtco WHERE jobname = '${JOB}' AND strtdate = '${date}' AND status = 'F'`,
    100000,
  );
  return new Map(
    rows.map((row) => [
      col(row, 'JOBCOUNT'),
      { client: col(row, 'AUTHCKMAN'), user: col(row, 'SDLUNAME') },
    ]),
  );
}

/** The SAP requests the child logged on its wire so far. */
function wireLines(started: ScriptServer): number {
  const written = started.server.child?.stderr() ?? '';
  return written.split('\n').filter((line) => line.startsWith('[WIRE ')).length;
}

/** What one run answered: its summary, its data read back where the run placed it, and how many resources held it. */
interface Ran {
  readonly summary: unknown;
  readonly data: unknown[];
  readonly placed: number | undefined;
}

/** The script run to its end with `args`, its sizes and requests logged under `label`; a failed run fails the case with its error. */
async function ran(
  started: ScriptServer,
  label: string,
  args: Record<string, unknown>,
): Promise<Ran> {
  const wireBefore = wireLines(started);
  const tool = started.binary === 'compact' ? 'HandlerScriptRun' : 'RunScript';
  const run = answered(
    `${tool} ${SCRIPT}`,
    await call(started, tool, { script_uri: scriptUri(SCRIPT), args }),
  );
  if (member(run, 'state') !== 'finished') {
    throw new Error(
      `${label}: the run did not finish: ${JSON.stringify(member(run, 'error') ?? run).slice(0, 2000)}`,
    );
  }
  const result = member(run, 'result');
  const summary = member(result, 'summary');
  const stored = member(result, 'data_stored');
  let data = member(result, 'data');
  let placed: number | undefined;
  if (stored !== undefined) {
    const parts = member(stored, 'resources');
    assert.ok(Array.isArray(parts), JSON.stringify(stored));
    placed = parts.length;
    const items: unknown[] = [];
    for (const part of parts) {
      const read = await resource(started, member(part, 'uri'));
      if (Array.isArray(read)) items.push(...read);
      else items.push(read);
    }
    data = items;
  }
  assert.ok(
    Array.isArray(data),
    `${label}: no data: ${JSON.stringify(result)}`,
  );
  console.log(
    `[${SCRIPT}] ${started.binary} ${label}: summary ${bytesOf(summary)} bytes, data ${bytesOf(data)} bytes, placed ${placed === undefined ? 'no' : `yes, ${placed} ReadResource call(s) to read it back`}, calls ${String(member(run, 'calls'))}, SAP requests on the wire ${wireLines(started) - wireBefore}`,
  );
  console.log(
    `[${SCRIPT}] ${started.binary} ${label} summary: ${JSON.stringify(summary).slice(0, 3000)}`,
  );
  return { summary, data, placed };
}

/** The routes a summary names, each `route: gave`. */
function routesOf(summary: unknown): string[] {
  const routes = member(summary, 'routes');
  assert.ok(Array.isArray(routes), JSON.stringify(summary));
  return routes.map(
    (each) =>
      `${String(member(each, 'route'))}: ${String(member(each, 'gave'))}`,
  );
}

/** The one job a log of one run answers, asserted to be the run asked for. */
function oneJob(answer: Ran, count: string): unknown {
  assert.equal(answer.data.length, 1, JSON.stringify(answer.data));
  const job = answer.data[0];
  assert.equal(member(job, 'name'), JOB);
  assert.equal(member(job, 'count'), count);
  return job;
}

/** A line of the job's log names the step's program and user, as BP_JOBLOG_READ builds it. */
function assertStepLine(job: unknown, want: Day): void {
  const lines = member(job, 'log');
  assert.ok(Array.isArray(lines) && lines.length > 0, JSON.stringify(job));
  const texts = lines.map((line) => String(member(line, 'text')));
  assert.ok(
    texts.some(
      (text) =>
        text.includes(`program ${want.program}`) &&
        text.includes(`user ID ${want.stepUser}`),
    ),
    `no line names ${want.program} and ${want.stepUser}: ${JSON.stringify(texts)}`,
  );
}

/** A list of the day, asserted against TBTCO's finished runs read right before and right after it. */
async function assertListOfDay(
  started: ScriptServer,
  reader: ScriptServer,
  want: Day,
  label: string,
): Promise<Ran> {
  const before = await finishedRuns(reader, want.date);
  const answer = await ran(started, label, {
    action: 'list',
    name: JOB,
    from: want.day,
    to: want.day,
    status: 'F',
  });
  const after = await finishedRuns(reader, want.date);
  const listed = sorted(answer.data.map((job) => String(member(job, 'count'))));
  const absent = [...before.keys()].filter((count) => !listed.includes(count));
  const added = listed.filter((count) => !after.has(count));
  assert.deepEqual(
    { absent, added },
    { absent: [], added: [] },
    `${listed.length} listed, TBTCO ${before.size} before and ${after.size} after the run`,
  );
  for (const job of answer.data) {
    assert.deepEqual(
      { client: member(job, 'client'), user: member(job, 'user') },
      after.get(String(member(job, 'count'))),
      JSON.stringify(job),
    );
    assert.equal(member(job, 'status'), 'finished');
  }
  assert.equal(member(answer.summary, 'jobs'), answer.data.length);
  assert.equal(
    member(member(answer.summary, 'statuses'), 'finished'),
    answer.data.length,
  );
  assert.equal(
    member(answer.summary, 'unread'),
    undefined,
    JSON.stringify(answer.summary),
  );
  return answer;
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
      return await assertListOfDay(
        started,
        reader,
        want,
        'route sql, list of the day',
      );
    } finally {
      if (reader !== started) await closeScriptServer(reader);
    }
  });

  it(`${binary}, route sql: list answers TBTCO's finished runs of the day, each with TBTCO's client and user`, async () => {
    const answer = await list();
    if (answer === undefined) return;
    assert.deepEqual(routesOf(answer.summary), ['sql: the jobs (TBTCO)']);
  });

  it(`${binary}, route sql: list is one table, not a resource per job`, async () => {
    const answer = await list();
    if (answer === undefined) return;
    assert.ok(
      answer.placed === undefined || answer.placed <= 1,
      `the list of ${answer.data.length} jobs is placed in ${String(answer.placed)} resources`,
    );
  });

  const log = once(async () => {
    const started = server();
    if (started === undefined) return undefined;
    const want = await facts(started);
    const answer = await ran(started, 'route sql, log of one run', {
      action: 'log',
      jobs: [{ name: JOB, count: want.count }],
    });
    logs.set(binary, answer.data);
    return { answer, want };
  });

  it(`${binary}, route sql: log of one run names TBTCO's client and user and TBTCP's step, nothing unread`, async () => {
    const done = await log();
    if (done === undefined) return;
    const { answer, want } = done;
    const job = oneJob(answer, want.count);
    assert.equal(member(job, 'client'), want.client);
    assert.equal(member(job, 'user'), want.user);
    assert.equal(member(job, 'status'), 'finished');
    assertStepLine(job, want);
    assert.equal(
      member(answer.summary, 'unread'),
      undefined,
      JSON.stringify(answer.summary),
    );
    assert.deepEqual(routesOf(answer.summary), [
      'sql: the jobs (TBTCO)',
      'sql: the logs (TBTCJOBLOG<n>, texts from T100)',
    ]);
    assert.equal(member(answer.summary, 'language'), 'E');
  });

  it(`${binary}, route sql: the small log answer carries its data inline`, async () => {
    const done = await log();
    if (done === undefined) return;
    assert.ok(bytesOf(done.answer.data) < SMALL_ANSWER_BYTES);
    assert.equal(done.answer.placed, undefined);
  });

  it(`${binary}, route sql: log of every finished run of the day: each job its lines or empty, none unread`, async () => {
    const started = server();
    if (started === undefined) return;
    const want = await facts(started);
    const answer = await ran(started, 'route sql, log of the day', {
      action: 'log',
      name: JOB,
      from: want.day,
      to: want.day,
      status: 'F',
    });
    assert.ok(answer.data.length > 1, JSON.stringify(answer.summary));
    for (const job of answer.data) {
      const lines = member(job, 'log');
      assert.ok(Array.isArray(lines), JSON.stringify(job));
      assert.ok(
        lines.length > 0 || member(job, 'empty') !== undefined,
        JSON.stringify(job),
      );
      assert.equal(member(job, 'log_unread'), undefined, JSON.stringify(job));
    }
    assert.equal(
      member(answer.summary, 'unread'),
      undefined,
      JSON.stringify(answer.summary),
    );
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
      const done = await log();
      if (done === undefined) return;
      const core = logs.get('core');
      assert.ok(core !== undefined, 'core answered no log');
      assert.deepEqual(masked(done.answer.data), masked(core));
    });
  }
}

/** A server on the RFC destination with the script's read modules allowed, `flags` beside; undefined (the case skipped, saying why) elsewhere. */
async function rfcServer(
  binary: Binary,
  flags: readonly string[],
): Promise<ScriptServer | undefined> {
  if (!scriptRunsHere()) return undefined;
  if (!rfcDestination()) {
    skipRunningTest(NO_RFC_DESTINATION);
    return undefined;
  }
  return startScriptServer(binary, flags, SCRIPT);
}

function rfcCases(binary: Binary): void {
  it(`${binary}, route rfc: log of one run by BAPI_XBP_JOB_SELECT and BAPI_XBP_JOB_JOBLOG_READ, TBTCO's client, user and status, TBTCP's step; list of the day as TBTCO's`, async () => {
    const started = await rfcServer(binary, ROUTE_FLAGS.adt);
    if (started === undefined) return;
    const reader = await startScriptServer('core', ROUTE_FLAGS.sql);
    try {
      const want = await dayOn(reader);
      const answer = await ran(started, 'route rfc, log of one run', {
        action: 'log',
        jobs: [{ name: JOB, count: want.count }],
      });
      const job = oneJob(answer, want.count);
      assert.equal(member(job, 'client'), want.client);
      assert.equal(member(job, 'user'), want.user);
      assert.equal(member(job, 'status'), 'finished');
      assertStepLine(job, want);
      assert.equal(
        member(answer.summary, 'unread'),
        undefined,
        JSON.stringify(answer.summary),
      );
      assert.deepEqual(routesOf(answer.summary), [
        'rfc: the jobs (BAPI_XBP_JOB_SELECT)',
        'rfc: the logs (BAPI_XBP_JOB_JOBLOG_READ, texts as SAP built them)',
      ]);
      const listed = await assertListOfDay(
        started,
        reader,
        want,
        'route rfc, list of the day',
      );
      assert.deepEqual(routesOf(listed.summary), [
        'rfc: the jobs (BAPI_XBP_JOB_SELECT)',
      ]);
    } finally {
      await closeScriptServer(reader);
      await closeScriptServer(started);
    }
  });

  it(`${binary}, route rfc: read by BAPI_XBP_JOB_READ answers the header's client and the first step's program`, async () => {
    const started = await rfcServer(binary, ROUTE_FLAGS.adt);
    if (started === undefined) return;
    const reader = await startScriptServer('core', ROUTE_FLAGS.sql);
    try {
      const want = await dayOn(reader);
      const answer = await ran(started, 'route rfc, read of one run', {
        action: 'read',
        name: JOB,
        count: want.count,
      });
      assert.equal(answer.data.length, 1);
      const definition = answer.data[0];
      const header = member(definition, 'header');
      assert.equal(
        member(header, 'AUTHCKMAN'),
        want.client,
        JSON.stringify(header),
      );
      assert.equal(member(header, 'JOBCOUNT'), want.count);
      const steps = member(definition, 'steps');
      assert.ok(
        Array.isArray(steps) && steps.length > 0,
        JSON.stringify(definition),
      );
      assert.equal(
        member(steps[0], 'PROGRAM'),
        want.program,
        JSON.stringify(steps[0]),
      );
      assert.equal(member(answer.summary, 'steps'), steps.length);
    } finally {
      await closeScriptServer(reader);
      await closeScriptServer(started);
    }
  });

  it(`${binary}, routes sql and rfc both served: the log of one run comes from the tables, no route rfc used`, async () => {
    const started = await rfcServer(binary, ROUTE_FLAGS.sql);
    if (started === undefined) return;
    try {
      const want = await readDay();
      const answer = await ran(started, 'routes sql and rfc, log of one run', {
        action: 'log',
        jobs: [{ name: JOB, count: want.count }],
      });
      const job = oneJob(answer, want.count);
      assert.equal(member(job, 'client'), want.client);
      assertStepLine(job, want);
      assert.deepEqual(routesOf(answer.summary), [
        'sql: the jobs (TBTCO)',
        'sql: the logs (TBTCJOBLOG<n>, texts from T100)',
      ]);
    } finally {
      await closeScriptServer(started);
    }
  });
}

liveSuite(['onprem'], 'background-jobs: the jobs and logs of SM37', () => {
  temporaryClassesUnchanged(SCRIPT);
  describe('core, route sql', () => sqlCases('core', dayOn));
  describe('compact, route sql', () => sqlCases('compact', readDay));
  describe('core, route rfc', () => rfcCases('core'));
  describe('compact, route rfc', () => rfcCases('compact'));
});
