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
 * - where the release serves no SQL read (its data preview answers 404),
 *   the route sql cases skip, saying so;
 * - on an RFC destination, with the config file the binary's `--init-conf`
 *   writes, its read modules allowed (`rfcConfText`), no
 *   `--enable-data-tools`, the facts read directly with RFC_READ_TABLE (a
 *   server allowing it alone, `startTableReader`), on the job with the most
 *   finished runs with a log on the latest day of the last two weeks
 *   (`SAP_ISLM_SCHEDULER` where it ran that day):
 *   - route rfc-table (RFC_READ_TABLE allowed, no XMI logon): `list` of the
 *     day as TBTCO's, `status` of one run as TBTCO's; `log` of the run —
 *     a log in a job log table read with RFC_READ_TABLE, its step line
 *     asserted; a log in TemSe by BAPI_XBP_JOB_JOBLOG_READ, or, on a system
 *     that asks for the XMI logon (XM/028), unread, said first, naming the
 *     logon and BAPI_XMI_LOGON and BAPI_XMI_LOGOFF;
 *   - route rfc with the XMI logon allowed (BAPI_XMI_LOGON and
 *     BAPI_XMI_LOGOFF, RFC_READ_TABLE not): `list` of the day by
 *     BAPI_XBP_JOB_SELECT as TBTCO's, `log` of the run by
 *     BAPI_XBP_JOB_JOBLOG_READ with its step line, `read` by
 *     BAPI_XBP_JOB_READ (its header's client, its first step's program);
 *     where the system asked for the logon the summary says it logged on
 *     and off;
 *   - route rfc without the XMI logon: on a system that asked for it (the
 *     case before logged on), `list` answers no job and names first that
 *     reading jobs needs the XMI logon and the two modules; elsewhere it
 *     lists the day as TBTCO's;
 *   - routes sql and rfc both served (where the release serves the SQL
 *     read): the log of the run comes from the tables, no route rfc used.
 *   Else these cases skip saying so.
 *
 * Each run logs the UTF-8 bytes of `summary` and `data`, whether `data` was
 * placed, the run's calls and the SAP requests on the child's wire
 * (`DEBUG_HTTP_WIRE=true` in the run's environment; none counted without
 * it). `$TMP`'s `ZCL_TMP_*` classes are listed through TADIR before the
 * first run and after the last.
 *
 * Read only: nothing is created; no module that changes a job is called —
 * the XMI logon and logoff (BAPI_XMI_LOGON, BAPI_XMI_LOGOFF) where allowed
 * are the one exception. On premise only.
 *
 * **What is covered.** No coverage key: every call goes to the launched
 * child directly.
 */

import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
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
  oneRun,
  ROUTE_FLAGS,
  resource,
  rfcDestination,
  runOf,
  type ScriptServer,
  SMALL_ANSWER_BYTES,
  scriptCall,
  scriptRunsHere,
  scriptUri,
  serverFor,
  sorted,
  sqlRows,
  sqlServed,
  startScriptServer,
  startTableReader,
  tableRows,
  temporaryClassesUnchanged,
} from './workaroundScripts';

const SCRIPT = 'background-jobs';
const JOB = 'SAP_ISLM_SCHEDULER';

/** The job, the day and one finished run of it, read once. */
interface Day {
  /** The job's name. */
  readonly job: string;
  /** YYYYMMDD, as TBTCO holds it. */
  readonly date: string;
  /** YYYY-MM-DD, as the script takes it. */
  readonly day: string;
  readonly count: string;
  readonly client: string;
  readonly user: string;
  readonly program: string;
  readonly stepUser: string;
  /** TBTCO-JOBLOG of the run: where its log lies. */
  readonly joblog: string;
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
      `SELECT jobcount, authckman, sdluname, joblog FROM tbtco WHERE jobname = '${JOB}' AND strtdate = '${date}' AND status = 'F' AND joblog <> ' ' ORDER BY jobcount`,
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
      job: JOB,
      date,
      day: dashed(date),
      count,
      client: col(run, 'AUTHCKMAN'),
      user: col(run, 'SDLUNAME'),
      program: col(steps[0], 'PROGNAME'),
      stepUser: col(steps[0], 'AUTHCKNAM'),
      joblog: col(run, 'JOBLOG'),
    };
  })();
  return day;
}

/** YYYYMMDD as YYYY-MM-DD. */
function dashed(date: string): string {
  return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`;
}

/** `name` as a literal of RFC_READ_TABLE's condition. */
function quoted(name: string): string {
  return `'${name.split("'").join("''")}'`;
}

let rfcDay: Promise<Day> | undefined;

/**
 * The facts of the RFC cases, read directly with RFC_READ_TABLE on
 * `reader`: the latest day of the last two weeks with finished runs whose
 * log holds lines (a JOBLOG neither blank nor TRIV), the job —
 * SAP_ISLM_SCHEDULER where it ran that day, else the one with the most
 * such runs —, its first such run, and that run's first step (TBTCP).
 */
function rfcDayOn(reader: ScriptServer): Promise<Day> {
  rfcDay ??= (async () => {
    const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10)
      .split('-')
      .join('');
    const read = await tableRows(
      reader,
      'TBTCO',
      ['JOBNAME', 'JOBCOUNT', 'STRTDATE', 'AUTHCKMAN', 'SDLUNAME', 'JOBLOG'],
      [`STATUS = 'F' AND STRTDATE >= '${since}' AND JOBLOG <> ' '`],
    );
    // A run whose log holds lines: TRIV marks one that stores none.
    const finished = read.filter(
      (row) => !col(row, 'JOBLOG').startsWith('TRIV'),
    );
    const date = sorted(finished.map((row) => col(row, 'STRTDATE'))).pop();
    assert.ok(date !== undefined, `TBTCO holds no finished run since ${since}`);
    const ofDay = finished.filter((row) => col(row, 'STRTDATE') === date);
    const runs = new Map<string, number>();
    for (const row of ofDay) {
      const name = col(row, 'JOBNAME');
      runs.set(name, (runs.get(name) ?? 0) + 1);
    }
    const busiest = [...runs.entries()].sort(
      (first, second) => second[1] - first[1],
    )[0]?.[0];
    const job = runs.has(JOB) ? JOB : busiest;
    assert.ok(job !== undefined, `no finished run on ${date}`);
    const run = sorted(
      ofDay
        .filter((row) => col(row, 'JOBNAME') === job)
        .map((row) => col(row, 'JOBCOUNT')),
    )[0];
    const row = ofDay.find(
      (each) => col(each, 'JOBNAME') === job && col(each, 'JOBCOUNT') === run,
    );
    assert.ok(row !== undefined && run !== undefined);
    const steps = await tableRows(
      reader,
      'TBTCP',
      ['STEPCOUNT', 'PROGNAME', 'AUTHCKNAM'],
      [`JOBNAME = ${quoted(job)}`, `AND JOBCOUNT = '${run}'`],
    );
    const first = [...steps].sort(
      (one, other) =>
        Number(col(one, 'STEPCOUNT')) - Number(col(other, 'STEPCOUNT')),
    )[0];
    console.log(
      `[${SCRIPT}] RFC facts: job ${job}, ${runs.get(job)} finished runs with a log on ${date}, run ${run}, its log ${col(row, 'JOBLOG')}`,
    );
    return {
      job,
      date,
      day: dashed(date),
      count: run,
      client: col(row, 'AUTHCKMAN'),
      user: col(row, 'SDLUNAME'),
      program: col(first, 'PROGNAME'),
      stepUser: col(first, 'AUTHCKNAM'),
      joblog: col(row, 'JOBLOG'),
    };
  })();
  return rfcDay;
}

/** Whether the release serves the SQL read, asked once of a core server with the data tools. */
const sqlHere = once(async () => {
  const started = await startScriptServer('core', ROUTE_FLAGS.sql);
  try {
    return await sqlServed(started);
  } finally {
    await closeScriptServer(started);
  }
});

const NO_SQL =
  'the release serves no SQL read (its data preview answers 404): the route sql cases are not run';

function readDay(): Promise<Day> {
  if (day === undefined)
    throw new Error('the core group read no day: it did not run');
  return day;
}

/** How the cases read TBTCO directly: by the SQL read on core, or with RFC_READ_TABLE. */
type Reader = {
  readonly by: 'sql' | 'rfc-table';
  readonly server: ScriptServer;
};

/** TBTCO's finished runs of `want`'s job on its day: each job count with its client and user. */
async function finishedRuns(
  reader: Reader,
  want: Day,
): Promise<Map<string, { client: string; user: string }>> {
  const rows =
    reader.by === 'sql'
      ? await sqlRows(
          reader.server,
          `SELECT jobcount, authckman, sdluname FROM tbtco WHERE jobname = '${want.job}' AND strtdate = '${want.date}' AND status = 'F'`,
          100000,
        )
      : await tableRows(
          reader.server,
          'TBTCO',
          ['JOBCOUNT', 'AUTHCKMAN', 'SDLUNAME'],
          [
            `JOBNAME = ${quoted(want.job)}`,
            `AND STRTDATE = '${want.date}' AND STATUS = 'F'`,
          ],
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
  const [tool, runArgs] = scriptCall(started.binary, {
    script_uri: scriptUri(SCRIPT),
    args,
  });
  const run = oneRun(
    started.binary,
    answered(`${tool} ${SCRIPT}`, await call(started, tool, runArgs)),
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
  const routes = member(summary, 'by_route');
  assert.ok(Array.isArray(routes), JSON.stringify(summary));
  return routes.map(
    (each) =>
      `${String(member(each, 'route'))}: ${String(member(each, 'gave'))}`,
  );
}

/** The one job a log of one run answers, asserted to be the run asked for. */
function oneJob(answer: Ran, want: Day): unknown {
  assert.equal(answer.data.length, 1, JSON.stringify(answer.data));
  const job = answer.data[0];
  assert.equal(member(job, 'name'), want.job);
  assert.equal(member(job, 'count'), want.count);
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
  reader: Reader,
  want: Day,
  label: string,
): Promise<Ran> {
  const before = await finishedRuns(reader, want);
  const answer = await ran(started, label, {
    action: 'list',
    name: want.job,
    from: want.day,
    to: want.day,
    status: 'F',
  });
  const after = await finishedRuns(reader, want);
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
  /** The server of the route sql cases; undefined (the case skipped, saying why) where none runs or the release serves no SQL read. */
  const served = async (): Promise<ScriptServer | undefined> => {
    const started = server();
    if (started === undefined) return undefined;
    if (!(await sqlHere())) {
      skipRunningTest(NO_SQL);
      return undefined;
    }
    return started;
  };
  const list = once(async () => {
    const started = await served();
    if (started === undefined) return undefined;
    const want = await facts(started);
    const reader =
      binary === 'core'
        ? started
        : await startScriptServer('core', ROUTE_FLAGS.sql);
    try {
      return await assertListOfDay(
        started,
        { by: 'sql', server: reader },
        want,
        'route sql, list of the day',
      );
    } finally {
      if (reader !== started) await closeScriptServer(reader);
    }
  });

  it(`${binary}, route sql: list answers TBTCO's finished runs of the day, each with TBTCO's client and user`, async () => {
    if ((await served()) === undefined) return;
    const answer = await list();
    if (answer === undefined) return;
    assert.deepEqual(routesOf(answer.summary), ['sql: the jobs (TBTCO)']);
  });

  it(`${binary}, route sql: list is one table, not a resource per job`, async () => {
    if ((await served()) === undefined) return;
    const answer = await list();
    if (answer === undefined) return;
    assert.ok(
      answer.placed === undefined || answer.placed <= 1,
      `the list of ${answer.data.length} jobs is placed in ${String(answer.placed)} resources`,
    );
  });

  const log = once(async () => {
    const started = await served();
    if (started === undefined) return undefined;
    const want = await facts(started);
    const answer = await ran(started, 'route sql, log of one run', {
      action: 'log',
      jobs: [{ name: want.job, count: want.count }],
    });
    logs.set(binary, answer.data);
    return { answer, want };
  });

  it(`${binary}, route sql: log of one run names TBTCO's client and user and TBTCP's step, nothing unread`, async () => {
    if ((await served()) === undefined) return;
    const done = await log();
    if (done === undefined) return;
    const { answer, want } = done;
    const job = oneJob(answer, want);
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
    if ((await served()) === undefined) return;
    const done = await log();
    if (done === undefined) return;
    assert.ok(bytesOf(done.answer.data) < SMALL_ANSWER_BYTES);
    assert.equal(done.answer.placed, undefined);
  });

  it(`${binary}, route sql: log of every finished run of the day: each job its lines or empty, none unread`, async () => {
    const started = await served();
    if (started === undefined) return;
    const want = await facts(started);
    const answer = await ran(started, 'route sql, log of the day', {
      action: 'log',
      name: want.job,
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
    const started = await served();
    if (started === undefined) return;
    const want = await facts(started);
    const run = await runOf(started, SCRIPT, {
      action: 'read',
      name: want.job,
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
      if ((await served()) === undefined) return;
      const done = await log();
      if (done === undefined) return;
      const core = logs.get('core');
      assert.ok(core !== undefined, 'core answered no log');
      assert.deepEqual(masked(done.answer.data), masked(core));
    });
  }
}

/** The modules of the XMI logon. */
const LOGONS = ['BAPI_XMI_LOGON', 'BAPI_XMI_LOGOFF'];

/** What a summary says where the run logged on to XBP and off. */
const LOGGED_ON_AND_OFF =
  'logged on to XBP 3.0 (BAPI_XMI_LOGON) and off (BAPI_XMI_LOGOFF)';

/**
 * A server on the RFC destination with the script's read modules allowed,
 * as `choice` widens or narrows them, `flags` beside; undefined (the case
 * skipped, saying why) elsewhere.
 */
async function rfcServer(
  binary: Binary,
  flags: readonly string[],
  choice: { also?: readonly string[]; without?: readonly string[] } = {},
): Promise<ScriptServer | undefined> {
  if (!scriptRunsHere()) return undefined;
  if (!rfcDestination()) {
    skipRunningTest(NO_RFC_DESTINATION);
    return undefined;
  }
  return startScriptServer(binary, flags, SCRIPT, choice);
}

/** The RFC_READ_TABLE reader of the RFC cases, started once and closed after them. */
function tableReader(): () => Promise<Reader> {
  let reader: Promise<ScriptServer> | undefined;
  after(async () => {
    const started = reader;
    reader = undefined;
    if (started !== undefined) await closeScriptServer(await started);
  });
  return async () => {
    reader ??= startTableReader();
    return { by: 'rfc-table', server: await reader };
  };
}

/** Whether TBTCO-JOBLOG names a job log table (DB<n>), not TemSe. */
const inTable = (want: Day) => want.joblog.startsWith('DB');

function rfcCases(binary: Binary): void {
  const reader = tableReader();
  /** Whether the system asked the XMI logon of route rfc: the case with it allowed logged on. */
  let askedLogon: boolean | undefined;

  it(`${binary}, route rfc-table: list of the day, status and log of one run by RFC_READ_TABLE where no SQL read is served, as TBTCO holds them`, async () => {
    const started = await rfcServer(binary, ROUTE_FLAGS.adt);
    if (started === undefined) return;
    try {
      const direct = await reader();
      const want = await rfcDayOn(direct.server);
      const listed = await assertListOfDay(
        started,
        direct,
        want,
        'route rfc-table, list of the day',
      );
      assert.deepEqual(routesOf(listed.summary), [
        'rfc-table: the jobs (TBTCO)',
      ]);
      const status = await ran(started, 'route rfc-table, status of one run', {
        action: 'status',
        jobs: [{ name: want.job, count: want.count }],
      });
      assert.deepEqual(status.data, [
        { name: want.job, count: want.count, status: 'finished' },
      ]);
      assert.deepEqual(routesOf(status.summary), [
        'rfc-table: the status (TBTCO)',
      ]);
      const answer = await ran(started, 'route rfc-table, log of one run', {
        action: 'log',
        jobs: [{ name: want.job, count: want.count }],
      });
      const job = oneJob(answer, want);
      assert.equal(member(job, 'client'), want.client);
      assert.equal(member(job, 'user'), want.user);
      const routes = routesOf(answer.summary);
      assert.equal(routes[0], 'rfc-table: the jobs (TBTCO)');
      if (inTable(want)) {
        assertStepLine(job, want);
        assert.deepEqual(routes, [
          'rfc-table: the jobs (TBTCO)',
          'rfc-table: the logs (TBTCJOBLOG<n>, texts from T100)',
        ]);
        assert.equal(member(answer.summary, 'unread'), undefined);
        return;
      }
      const unread = member(answer.summary, 'unread');
      if (unread === undefined) {
        // A system with the default XBP logon: the TemSe log over RFC.
        assertStepLine(job, want);
        assert.deepEqual(routes, [
          'rfc-table: the jobs (TBTCO)',
          'rfc: the logs (BAPI_XBP_JOB_JOBLOG_READ, texts as SAP built them)',
        ]);
        return;
      }
      assert.ok(Array.isArray(unread), JSON.stringify(answer.summary));
      assert.equal(Object.keys(answer.summary as object)[0], 'unread');
      const [entry] = unread;
      assert.equal(member(entry, 'what'), 'the log');
      assert.ok(String(member(entry, 'why')).includes('(XM/028)'));
      assert.ok(
        String(member(entry, 'how')).startsWith(
          "BAPI_XMI_LOGON and BAPI_XMI_LOGOFF on the RFC destination's allow list",
        ),
        JSON.stringify(entry),
      );
      assert.ok(String(member(job, 'log_unread')).includes('(XM/028)'));
    } finally {
      await closeScriptServer(started);
    }
  });

  it(`${binary}, route rfc with the XMI logon allowed: list of the day by BAPI_XBP_JOB_SELECT as TBTCO's, log of one run by BAPI_XBP_JOB_JOBLOG_READ, read by BAPI_XBP_JOB_READ; logged on and off where the system asks it`, async () => {
    const started = await rfcServer(binary, ROUTE_FLAGS.adt, {
      also: LOGONS,
      without: ['RFC_READ_TABLE'],
    });
    if (started === undefined) return;
    try {
      const direct = await reader();
      const want = await rfcDayOn(direct.server);
      const listed = await assertListOfDay(
        started,
        direct,
        want,
        'route rfc with the XMI logon, list of the day',
      );
      assert.deepEqual(routesOf(listed.summary), [
        'rfc: the jobs (BAPI_XBP_JOB_SELECT)',
      ]);
      const logon = member(listed.summary, 'logon');
      askedLogon = logon !== undefined;
      if (askedLogon) assert.equal(logon, LOGGED_ON_AND_OFF);
      const answer = await ran(
        started,
        'route rfc with the XMI logon, log of one run',
        { action: 'log', jobs: [{ name: want.job, count: want.count }] },
      );
      const job = oneJob(answer, want);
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
      assert.equal(
        member(answer.summary, 'logon'),
        askedLogon ? LOGGED_ON_AND_OFF : undefined,
      );
      const read = await ran(
        started,
        'route rfc with the XMI logon, read of one run',
        { action: 'read', name: want.job, count: want.count },
      );
      assert.equal(read.data.length, 1);
      const definition = read.data[0];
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
      assert.equal(member(read.summary, 'steps'), steps.length);
    } finally {
      await closeScriptServer(started);
    }
  });

  it(`${binary}, route rfc without the XMI logon: where the system asks it, list names first that reading jobs needs it and the two modules; elsewhere the day as TBTCO's`, async () => {
    const started = await rfcServer(binary, ROUTE_FLAGS.adt, {
      without: ['RFC_READ_TABLE'],
    });
    if (started === undefined) return;
    try {
      assert.ok(
        askedLogon !== undefined,
        'the case with the XMI logon allowed did not run',
      );
      const direct = await reader();
      const want = await rfcDayOn(direct.server);
      if (!askedLogon) {
        const listed = await assertListOfDay(
          started,
          direct,
          want,
          'route rfc without the XMI logon, list of the day',
        );
        assert.equal(member(listed.summary, 'logon'), undefined);
        return;
      }
      const answer = await ran(
        started,
        'route rfc without the XMI logon, list of the day',
        {
          action: 'list',
          name: want.job,
          from: want.day,
          to: want.day,
          status: 'F',
        },
      );
      assert.deepEqual(answer.data, []);
      assert.equal(Object.keys(answer.summary as object)[0], 'unread');
      const unread = member(answer.summary, 'unread');
      assert.ok(Array.isArray(unread) && unread.length === 1);
      const [entry] = unread;
      assert.equal(member(entry, 'what'), 'the jobs');
      const why = String(member(entry, 'why'));
      assert.ok(why.includes('(XM/028)'), why);
      assert.ok(
        why.includes(
          'reading jobs over XBP needs the XMI logon, and BAPI_XMI_LOGON and BAPI_XMI_LOGOFF are not both on the allow list',
        ),
        why,
      );
      assert.ok(
        String(member(entry, 'how')).startsWith(
          "BAPI_XMI_LOGON and BAPI_XMI_LOGOFF on the RFC destination's allow list",
        ),
      );
      assert.equal(member(answer.summary, 'logon'), undefined);
    } finally {
      await closeScriptServer(started);
    }
  });

  it(`${binary}, routes sql and rfc both served: the log of one run comes from the tables, no route rfc used`, async () => {
    if (scriptRunsHere() && rfcDestination() && !(await sqlHere())) {
      skipRunningTest(NO_SQL);
      return;
    }
    const started = await rfcServer(binary, ROUTE_FLAGS.sql);
    if (started === undefined) return;
    try {
      const want = await readDay();
      const answer = await ran(started, 'routes sql and rfc, log of one run', {
        action: 'log',
        jobs: [{ name: want.job, count: want.count }],
      });
      const job = oneJob(answer, want);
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
