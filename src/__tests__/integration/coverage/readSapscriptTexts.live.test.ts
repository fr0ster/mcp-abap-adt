/**
 * `workaround/read-sapscript-texts.js`, live, on premise: the stdio binaries
 * of core and compact, started from the build (`workaroundScripts.ts`), read
 * standard texts (`TEXT`, id `ST`, English) by their whole key (the typical
 * case: one text) and, in the large case, by that key and a pattern in one
 * run. The texts are the first pair of `CANDIDATES` whose key `STXH` holds
 * on the system. The answer is `{ summary, data }`; where the run's handler
 * placed `data` in session resources it is read back from them.
 *
 * The facts are read directly, right before the first run: `STXH`'s rows of
 * the key and the pattern (by the SQL read on core where the release serves
 * it, else with `RFC_READ_TABLE` on the RFC destination), and whether the
 * system has `IF_OO_ADT_CLASSRUN` (`SEOCLASS`), which a temporary class
 * needs to run.
 *
 * - route sql+temporary-class (`--enable-data-tools
 *   --allow-workaround`) and route temporary-class
 *   (`--allow-workaround` alone): every text answered is one of
 *   `STXH`'s rows of the key and the pattern, and every row is answered;
 *   each text's title, creation and last change are `STXH`'s, its lines as
 *   many as `STXH` counts (`TDTXTLINES`); nothing unread; the summary's
 *   routes name the SQL read for the headers and the class for the lines
 *   (the class for both on route temporary-class); the class is deleted.
 *   Where the release serves no SQL read the route sql cases skip; where the
 *   system has no `IF_OO_ADT_CLASSRUN` the class cases skip, saying so;
 * - on an RFC destination, with the config file the binary's `--init-conf`
 *   writes, the script's modules allowed (`rfcConfText`):
 *   - route sql+rfc (`--enable-data-tools`, where the release serves the
 *     SQL read): the headers by the SQL read, the lines by `RFC_READ_TEXT`;
 *   - route rfc-table+rfc (no `--enable-data-tools`): the headers by
 *     `RFC_READ_TABLE`, the lines by `RFC_READ_TEXT`;
 *   - both with the same facts asserted as the class routes;
 *   - route rfc (`RFC_READ_TABLE` left commented, no `--allow-workaround`;
 *     the script's text run as a script of one's own): the text of the key with
 *     its lines as `STXH` counts them and no header; the summary names first
 *     what stayed unread — the pattern's texts and the key's title, creation
 *     and change —, each with why and how;
 *   - the lines of the key are the same on every route that read them.
 *   Elsewhere these cases skip, saying so;
 * - routes opened together: all three (SQL, RFC, class): the headers by
 *   SQL, the lines by RFC_READ_TEXT, no class; RFC and the class: the
 *   headers by RFC_READ_TABLE, no class; RFC_READ_TEXT and the class, no
 *   table read: the key's lines by RFC_READ_TEXT first, then one class for
 *   the headers and the pattern's lines;
 * - the SQL read alone (`--enable-data-tools`; the script's text run as a
 *   script of one's own, `scriptText`): every text with its header, the
 *   lines said unread first, with why and how;
 * - where the system has no IF_OO_ADT_CLASSRUN (SEOCLASS read), the
 *   temporary-class route is said not served first; where SEOCLASS is not
 *   read and the class creation is refused for its content type, the
 *   server's class tools are named at fault first, their fix as how;
 * - every route that served an object whole answered the same data, field
 *   for field (the order of the routes changes nothing of the result);
 * - compact answers the same data as core on each route; the small answer
 *   carries its data inline.
 *
 * Each run logs the UTF-8 bytes of `summary` and `data`, whether `data` was
 * placed, the run's calls and the SAP requests on the child's wire
 * (`DEBUG_HTTP_WIRE=true` in the run's environment; none counted without
 * it). `$TMP`'s `ZCL_TMP_*` classes are listed through TADIR before the
 * first run and after the last and must be the same.
 *
 * Read only, except the run's own temporary class in `$TMP`, created and
 * deleted by the run. On premise only.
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
  type RfcChoice,
  ROUTE_FLAGS,
  type Row,
  resource,
  rfcDestination,
  type ScriptServer,
  SMALL_ANSWER_BYTES,
  SQL_ALONE_FLAGS,
  scriptCall,
  scriptRunsHere,
  scriptText,
  scriptUri,
  sorted,
  sqlRows,
  sqlServed,
  startScriptServer,
  startTableReader,
  tableRows,
  temporaryClassesUnchanged,
} from './workaroundScripts';

const SCRIPT = 'read-sapscript-texts';

/** Standard texts SAP ships, a whole key and a pattern beside it: the first pair whose key the system holds is read. */
const CANDIDATES = [
  { name: 'FMCA_HEADER', pattern: 'FMCA_IN*' },
  { name: 'SCM372_01', pattern: 'SCM372_*' },
] as const;

/** A standard text's key as the script takes it. */
function textKey(name: string): Record<string, string> {
  return { object: 'TEXT', name, id: 'ST', language: 'E' };
}

/** What `STXH` says of one text: its header as the answer carries it, and how many lines it counts. */
interface Header {
  readonly head: string;
  readonly lines: number;
}

/** The facts the cases are checked against, read once. */
interface Facts {
  /** The whole key read. */
  readonly name: string;
  /** The pattern read beside it in the large case. */
  readonly pattern: string;
  /** `STXH`'s rows of the key and the pattern, by text name. */
  readonly headers: ReadonlyMap<string, Header>;
  /** Whether the release serves the SQL read. */
  readonly sql: boolean;
  /** Whether a temporary class can run: the system has IF_OO_ADT_CLASSRUN. */
  readonly classRuns: boolean;
  /** The first customer form (Z or Y) whose definition (FORM, DEF, English) STXH holds, by name, with its header; undefined where none. */
  readonly form: (Header & { readonly name: string }) | undefined;
}

const NO_FORM =
  'STXH holds the definition of no customer form (Z or Y, in English) in this client: the form case is not run';

/** YYYYMMDD as YYYY-MM-DD; '' for an initial date. */
function dashed(date: string): string {
  if (date === '' || date === '00000000') return '';
  return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`;
}

/** A row of `STXH` as the answer's header: title, style, form, creation and change, '' where empty. */
function headOfRow(row: Row): string {
  return [
    col(row, 'TDTITLE'),
    col(row, 'TDSTYLE'),
    col(row, 'TDFORM'),
    dashed(col(row, 'TDFDATE')),
    col(row, 'TDFUSER'),
    dashed(col(row, 'TDLDATE')),
    col(row, 'TDLUSER'),
  ].join('|');
}

/** An answered text's header, as `headOfRow` writes it. */
function headOf(text: unknown): string {
  return [
    'title',
    'style',
    'form',
    'created_on',
    'created_by',
    'changed_on',
    'changed_by',
  ]
    .map((key) => String(member(text, key) ?? ''))
    .join('|');
}

const COLUMNS = [
  'TDNAME',
  'TDTITLE',
  'TDSTYLE',
  'TDFORM',
  'TDFDATE',
  'TDFUSER',
  'TDLDATE',
  'TDLUSER',
  'TDTXTLINES',
];

/** `STXH`'s standard texts in English named `name` or starting with `prefix`, read on `reader`. */
async function stxhRows(
  reader: ScriptServer,
  sql: boolean,
  name: string,
  prefix: string,
): Promise<Row[]> {
  if (sql) {
    return sqlRows(
      reader,
      `SELECT ${COLUMNS.join(', ')} FROM stxh WHERE tdobject = 'TEXT' AND tdid = 'ST' AND tdspras = 'E' AND ( tdname = '${name}' OR tdname LIKE '${prefix}%' )`,
    );
  }
  return tableRows(reader, 'STXH', COLUMNS, [
    "TDOBJECT = 'TEXT' AND TDID = 'ST' AND TDSPRAS = 'E'",
    `AND ( TDNAME = '${name}' OR TDNAME LIKE '${prefix}%' )`,
  ]);
}

const facts = once(async (): Promise<Facts> => {
  const core = await startScriptServer('core', ROUTE_FLAGS.sql);
  let reader = core;
  try {
    const sql = await sqlServed(core);
    if (!sql) {
      assert.ok(
        rfcDestination(),
        'the release serves no SQL read, and the destination is no RFC one to read STXH with RFC_READ_TABLE',
      );
      reader = await startTableReader();
    }
    for (const candidate of CANDIDATES) {
      const prefix = candidate.pattern.slice(0, -1);
      const rows = await stxhRows(reader, sql, candidate.name, prefix);
      if (!rows.some((row) => col(row, 'TDNAME') === candidate.name)) continue;
      assert.ok(
        rows.some((row) => col(row, 'TDNAME') !== candidate.name),
        `STXH holds no text of ${candidate.pattern} beside ${candidate.name}`,
      );
      const classRuns = sql
        ? (
            await sqlRows(
              reader,
              "SELECT clsname FROM seoclass WHERE clsname = 'IF_OO_ADT_CLASSRUN'",
            )
          ).length > 0
        : (
            await tableRows(
              reader,
              'SEOCLASS',
              ['CLSNAME'],
              ["CLSNAME = 'IF_OO_ADT_CLASSRUN'"],
            )
          ).length > 0;
      const forms = sql
        ? await sqlRows(
            reader,
            `SELECT ${COLUMNS.join(', ')} FROM stxh WHERE tdobject = 'FORM' AND tdid = 'DEF' AND tdspras = 'E' AND ( tdname LIKE 'Z%' OR tdname LIKE 'Y%' )`,
          )
        : await tableRows(reader, 'STXH', COLUMNS, [
            "TDOBJECT = 'FORM' AND TDID = 'DEF' AND TDSPRAS = 'E'",
            "AND ( TDNAME LIKE 'Z%' OR TDNAME LIKE 'Y%' )",
          ]);
      const formRow = [...forms].sort((first, second) =>
        col(first, 'TDNAME') < col(second, 'TDNAME') ? -1 : 1,
      )[0];
      const form =
        formRow === undefined
          ? undefined
          : {
              name: col(formRow, 'TDNAME'),
              head: headOfRow(formRow),
              lines: Number(col(formRow, 'TDTXTLINES')),
            };
      const headers = new Map(
        rows.map((row) => [
          col(row, 'TDNAME'),
          { head: headOfRow(row), lines: Number(col(row, 'TDTXTLINES')) },
        ]),
      );
      console.log(
        `[${SCRIPT}] facts: ${candidate.name} and ${candidate.pattern}, ${headers.size} texts in STXH, the form ${form?.name ?? '(none)'}, SQL read ${sql ? 'served' : 'not served'}, a temporary class ${classRuns ? 'runs' : 'cannot run (no IF_OO_ADT_CLASSRUN)'}`,
      );
      return {
        name: candidate.name,
        pattern: candidate.pattern,
        headers,
        sql,
        classRuns,
        form,
      };
    }
    throw new Error(
      `STXH holds none of the candidate texts: ${CANDIDATES.map((each) => each.name).join(', ')}`,
    );
  } finally {
    if (reader !== core) await closeScriptServer(reader);
    await closeScriptServer(core);
  }
});

const NO_CLASS_RUN =
  'the system has no IF_OO_ADT_CLASSRUN: no temporary class can run; the route not served is its own case';
const NO_SQL =
  'the release serves no SQL read (its data preview answers 404): the route sql cases are not run';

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
  code: Record<string, string> = { script_uri: scriptUri(SCRIPT) },
): Promise<Ran> {
  const wireBefore = wireLines(started);
  const [tool, runArgs] = scriptCall(started.binary, {
    ...code,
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

/** The args of the typical case (the key alone) and of the large one (the key and the pattern). */
function argsOf(want: Facts, large: boolean): Record<string, unknown> {
  const texts = [textKey(want.name)];
  if (large) texts.push({ ...textKey(want.pattern) });
  return { texts };
}

/** The names `STXH` holds for the typical or the large case. */
function namesOf(want: Facts, large: boolean): string[] {
  return large ? sorted(want.headers.keys()) : [want.name];
}

/**
 * The answer holds exactly `STXH`'s texts of the case, each with `STXH`'s
 * header (unless `headers` is false: then none) and as many lines as `STXH`
 * counts; the summary counts them and says nothing absent.
 */
function assertTexts(
  answer: Ran,
  want: Facts,
  large: boolean,
  headers = true,
): void {
  const names = answer.data.map((text) => String(member(text, 'name')));
  assert.deepEqual(sorted(names), namesOf(want, large));
  let lines = 0;
  for (const text of answer.data) {
    const name = String(member(text, 'name'));
    const header = want.headers.get(name);
    assert.ok(header !== undefined, name);
    assert.deepEqual(
      [member(text, 'object'), member(text, 'id'), member(text, 'language')],
      ['TEXT', 'ST', 'E'],
    );
    assert.equal(
      headOf(text),
      headers ? header.head : '||||||',
      `${name}: ${JSON.stringify(text)}`,
    );
    const got = member(text, 'lines');
    assert.ok(Array.isArray(got), JSON.stringify(text));
    assert.equal(got.length, header.lines, `${name}: ${JSON.stringify(text)}`);
    lines += got.length;
  }
  assert.equal(member(answer.summary, 'texts'), answer.data.length);
  assert.equal(member(answer.summary, 'lines'), lines);
  assert.equal(member(answer.summary, 'absent'), undefined);
}

/** The lines of the key each route answered, by route: the same on every route. */
const keyLines = new Map<string, unknown>();

/** Records the key's lines `answer` gave on `route`, and asserts they are those every other route gave. */
function sameKeyLines(answer: Ran, want: Facts, route: string): void {
  const text = answer.data.find((each) => member(each, 'name') === want.name);
  const lines = member(text, 'lines');
  for (const [other, given] of keyLines) {
    assert.deepEqual(
      lines,
      given,
      `the lines of ${want.name}: ${route} and ${other}`,
    );
  }
  keyLines.set(route, lines);
}

/** The whole data each route answered, by object (typical, large): every route's must be the same. */
const byRoute = new Map<string, { route: string; data: unknown[] }[]>();

/** Records the whole data `answer` gave for the typical or the large object on `route` (of `binary`). */
function recordFull(
  binary: Binary,
  route: string,
  large: boolean,
  answer: Ran,
): void {
  const object = large ? 'large' : 'typical';
  byRoute.set(object, [
    ...(byRoute.get(object) ?? []),
    { route: `${binary} ${route}`, data: answer.data },
  ]);
}

/** The data each binary answered on each route: compact's is core's. */
const answers = new Map<string, unknown[]>();

/** Records `answer`'s data for `binary` on `route`; for compact, asserts it is core's. */
function sameAsCore(binary: Binary, route: string, answer: Ran): void {
  answers.set(`${binary} ${route}`, answer.data);
  if (binary !== 'compact') return;
  const core = answers.get(`core ${route}`);
  assert.ok(core !== undefined, `core answered nothing on route ${route}`);
  assert.deepEqual(masked(answer.data), masked(core));
}

/**
 * A server of `binary` with `flags` (and, with `rfc`, the script's RFC
 * config as `rfc` narrows it), started on the first case that asks for it
 * and closed after the describe's cases.
 */
function lazyServer(
  binary: Binary,
  flags: readonly string[],
  rfc?: RfcChoice,
): () => Promise<ScriptServer> {
  let started: Promise<ScriptServer> | undefined;
  after(async () => {
    const ending = started;
    started = undefined;
    if (ending !== undefined) await closeScriptServer(await ending);
  });
  return () => {
    started ??= startScriptServer(
      binary,
      flags,
      rfc === undefined ? undefined : SCRIPT,
      rfc,
    );
    return started;
  };
}

function classCases(
  binary: Binary,
  route: 'sql+temporary-class' | 'temporary-class',
): void {
  const server = lazyServer(binary, ROUTE_FLAGS[route]);
  /** The facts where this route runs here; undefined (the case skipped, saying why) elsewhere. */
  const here = async (): Promise<Facts | undefined> => {
    if (!scriptRunsHere()) return undefined;
    const want = await facts();
    if (!want.classRuns) {
      skipRunningTest(NO_CLASS_RUN);
      return undefined;
    }
    if (route === 'sql+temporary-class' && !want.sql) {
      skipRunningTest(NO_SQL);
      return undefined;
    }
    return want;
  };
  const routes =
    route === 'sql+temporary-class'
      ? ['sql: the headers (STXH)', 'temporary-class: the lines (READ_TEXT)']
      : [
          'temporary-class: the headers (STXH)',
          'temporary-class: the lines (READ_TEXT)',
        ];

  for (const large of [false, true]) {
    const label = `route ${route}, ${large ? 'the key and the pattern (large)' : 'the key (typical)'}`;
    it(`${binary}, ${label}: STXH's texts, each with STXH's header and as many lines as STXH counts; the class deleted`, async () => {
      const want = await here();
      if (want === undefined) return;
      const answer = await ran(await server(), label, argsOf(want, large));
      assertTexts(answer, want, large);
      assert.equal(member(answer.summary, 'unread'), undefined);
      assert.deepEqual(routesOf(answer.summary), routes);
      const name = member(answer.summary, 'class_name');
      assert.ok(
        typeof name === 'string' && name.startsWith('ZCL_TMP_RST_'),
        JSON.stringify(answer.summary),
      );
      assert.equal(member(answer.summary, 'deleted'), true);
      if (!large) {
        assert.ok(bytesOf(answer.data) < SMALL_ANSWER_BYTES);
        assert.equal(answer.placed, undefined, 'the small answer is inline');
      }
      sameKeyLines(answer, want, route);
      sameAsCore(binary, label, answer);
      recordFull(binary, route, large, answer);
    });
  }
  formCase(
    binary,
    route,
    server,
    (want) => want.classRuns && (route !== 'sql+temporary-class' || want.sql),
  );

  if (route !== 'temporary-class') return;
  it(`${binary}, route temporary-class where the system has no IF_OO_ADT_CLASSRUN: the route said not served first, with why; no class left`, async () => {
    if (!scriptRunsHere()) return;
    const want = await facts();
    if (want.classRuns) {
      skipRunningTest(
        'the system has IF_OO_ADT_CLASSRUN: a temporary class runs here, the cases above read by it',
      );
      return;
    }
    const answer = await ran(
      await server(),
      'route temporary-class, not served',
      argsOf(want, false),
    );
    assertNotServed(answer);
  });
}

/**
 * The answer of a run where no class can run, said first: the route not
 * served (the system has no IF_OO_ADT_CLASSRUN), or, where SEOCLASS was not
 * read, the class creation refused for its content type, named as the
 * server's class tools' defect; any class it tried deleted.
 */
function assertNotServed(answer: Ran): void {
  const unread = member(answer.summary, 'unread');
  assert.ok(Array.isArray(unread), JSON.stringify(answer.summary));
  assert.equal(Object.keys(answer.summary as object)[0], 'unread');
  assert.equal(member(unread[0], 'what'), 'the temporary-class route');
  const why = String(member(unread[0], 'why'));
  const how = member(unread[0], 'how');
  const notServed =
    why.includes('the temporary-class route is not served here') &&
    how ===
      'none on this system: the headers by the SQL read or RFC_READ_TABLE, the lines by RFC_READ_TEXT';
  const toolDefect =
    why.startsWith(
      "the server's class creation sent a content type this system's ADT does not accept (ExceptionContentHandlerNotFound): a defect of the server's class tools on this release",
    ) &&
    how ===
      "only a fix of the server's class tools for this release opens this route here (no option opens it)";
  assert.ok(notServed || toolDefect, JSON.stringify(unread[0]));
  // Every entry says how, the first included.
  for (const entry of unread) {
    assert.equal(typeof member(entry, 'how'), 'string', JSON.stringify(entry));
  }
  if (member(answer.summary, 'class_name') !== undefined) {
    assert.equal(member(answer.summary, 'deleted'), true);
  }
}

/**
 * The SQL read alone (no RFC, no class), the script run as one's own: the
 * headers are STXH's, and the lines, which no table read gives, are said
 * unread first — for every text STXH counts lines of —, with why and how.
 */
function sqlOnlyCases(binary: Binary): void {
  const server = lazyServer(binary, SQL_ALONE_FLAGS);
  it(`${binary}, the SQL read alone: STXH's texts with their headers, their lines said unread first, with why and how`, async () => {
    if (!scriptRunsHere()) return;
    const want = await facts();
    if (!want.sql) {
      skipRunningTest(NO_SQL);
      return;
    }
    const label = 'the SQL read alone';
    const answer = await ran(await server(), label, argsOf(want, true), {
      script: scriptText(binary, SCRIPT),
    });
    assert.deepEqual(
      sorted(answer.data.map((text) => String(member(text, 'name')))),
      namesOf(want, true),
    );
    const lined: string[] = [];
    for (const text of answer.data) {
      const name = String(member(text, 'name'));
      const header = want.headers.get(name);
      assert.ok(header !== undefined, name);
      assert.equal(headOf(text), header.head, JSON.stringify(text));
      if (header.lines === 0) continue;
      lined.push(`TEXT ${name} ST E`);
      assert.equal(member(text, 'lines'), undefined, JSON.stringify(text));
      assert.equal(typeof member(text, 'lines_unread'), 'string');
    }
    assert.equal(Object.keys(answer.summary as object)[0], 'unread');
    const unread = member(answer.summary, 'unread');
    assert.ok(Array.isArray(unread), JSON.stringify(answer.summary));
    assert.equal(member(unread[0], 'what'), 'the lines');
    assert.deepEqual(
      sorted(member(unread[0], 'texts') as string[]),
      sorted(lined),
    );
    assert.ok(
      String(member(unread[0], 'why')).includes('no temporary objects'),
      JSON.stringify(unread[0]),
    );
    assert.ok(
      String(member(unread[0], 'how')).includes('--allow-workaround'),
      JSON.stringify(unread[0]),
    );
    assert.deepEqual(member(answer.summary, 'routes'), ['sql']);
    sameAsCore(binary, label, answer);
  });
}

/** Whether the RFC route cases run here: on an RFC destination; elsewhere the case skips, saying so. */
function rfcHere(): boolean {
  if (!scriptRunsHere()) return false;
  if (rfcDestination()) return true;
  skipRunningTest(NO_RFC_DESTINATION);
  return false;
}

/** The names a form's control commands give after `prefix` (`WINDOW `, `PAGE <page> WINDOW `): the word that follows. */
function namesAfter(lines: readonly unknown[], prefix: string): string[] {
  const names: string[] = [];
  for (const line of lines) {
    const command = String(line);
    if (!command.startsWith(`/: ${prefix}`)) continue;
    const rest = command.slice(`/: ${prefix}`.length).trimStart();
    const end = [' ', ';']
      .map((stop) => rest.indexOf(stop))
      .filter((at) => at !== -1);
    names.push(end.length === 0 ? rest : rest.slice(0, Math.min(...end)));
  }
  return names;
}

/**
 * The form case on `route`: the definition of the form STXH holds, with
 * STXH's header and as many lines as it counts, its windows and pages those
 * its control commands define, the lines as they are; recorded for the
 * same-data comparison.
 */
function formCase(
  binary: Binary,
  route: string,
  server: () => Promise<ScriptServer>,
  runs: (want: Facts) => boolean,
): void {
  it(`${binary}, route ${route}, a form's definition: STXH's header, its pages and windows from its control commands, its lines as they are`, async () => {
    if (!scriptRunsHere()) return;
    const want = await facts();
    if (!runs(want)) return;
    const form = want.form;
    if (form === undefined) {
      skipRunningTest(NO_FORM);
      return;
    }
    const label = `route ${route}, the form ${form.name}`;
    const answer = await ran(await server(), label, {
      texts: [{ object: 'FORM', name: form.name, id: 'DEF', language: 'E' }],
    });
    assert.equal(answer.data.length, 1, JSON.stringify(answer.summary));
    const [text] = answer.data;
    assert.equal(headOf(text), form.head, JSON.stringify(text));
    const lines = member(text, 'lines');
    assert.ok(Array.isArray(lines), JSON.stringify(text));
    assert.equal(lines.length, form.lines);
    const windows = member(text, 'windows');
    assert.ok(Array.isArray(windows), JSON.stringify(text));
    assert.deepEqual(
      sorted(windows.map((each) => String(member(each, 'name')))),
      sorted(new Set(namesAfter(lines, 'WINDOW '))),
    );
    const pages = member(text, 'pages');
    assert.ok(Array.isArray(pages), JSON.stringify(text));
    for (const page of pages) {
      const name = String(member(page, 'name'));
      const placed = member(page, 'windows');
      assert.ok(Array.isArray(placed), JSON.stringify(page));
      assert.deepEqual(
        placed
          .map((each) => String(member(each, 'window')))
          .filter((each) => each !== 'MAIN'),
        namesAfter(lines, `PAGE ${name} WINDOW `),
      );
    }
    sameAsCore(binary, label, answer);
    byRoute.set('form', [
      ...(byRoute.get('form') ?? []),
      { route: `${binary} ${route}`, data: answer.data },
    ]);
  });
}

function rfcCases(binary: Binary): void {
  const bySql = lazyServer(binary, ROUTE_FLAGS.sql, {});
  const byTable = lazyServer(binary, ROUTE_FLAGS.adt, {});
  // The library's script always has the class too (`--allow-workaround`):
  // RFC alone is its text run as a script of one's own.
  const alone = lazyServer(binary, [], {
    without: ['RFC_READ_TABLE'],
  });

  for (const large of [false, true]) {
    const label = `route sql+rfc, ${large ? 'the key and the pattern (large)' : 'the key (typical)'}`;
    it(`${binary}, ${label}: the headers by the SQL read, the lines by RFC_READ_TEXT, as STXH holds them`, async () => {
      if (!rfcHere()) return;
      const want = await facts();
      if (!want.sql) {
        skipRunningTest(NO_SQL);
        return;
      }
      const answer = await ran(await bySql(), label, argsOf(want, large));
      assertTexts(answer, want, large);
      assert.equal(member(answer.summary, 'unread'), undefined);
      assert.deepEqual(routesOf(answer.summary), [
        'sql: the headers (STXH)',
        'rfc: the lines (RFC_READ_TEXT)',
      ]);
      assert.equal(member(answer.summary, 'class_name'), undefined);
      sameKeyLines(answer, want, 'sql+rfc');
      sameAsCore(binary, label, answer);
      recordFull(binary, 'sql+rfc', large, answer);
    });
  }

  for (const large of [false, true]) {
    const label = `route rfc-table+rfc, ${large ? 'the key and the pattern (large)' : 'the key (typical)'}`;
    it(`${binary}, ${label}: where no SQL read is served, the headers by RFC_READ_TABLE, the lines by RFC_READ_TEXT, as STXH holds them`, async () => {
      if (!rfcHere()) return;
      const want = await facts();
      const answer = await ran(await byTable(), label, argsOf(want, large));
      assertTexts(answer, want, large);
      assert.equal(member(answer.summary, 'unread'), undefined);
      assert.deepEqual(routesOf(answer.summary), [
        'rfc-table: the headers (STXH)',
        'rfc: the lines (RFC_READ_TEXT)',
      ]);
      if (!large) assert.equal(answer.placed, undefined);
      sameKeyLines(answer, want, 'rfc-table+rfc');
      sameAsCore(binary, label, answer);
      recordFull(binary, 'rfc-table+rfc', large, answer);
    });
  }

  formCase(binary, 'sql+rfc', bySql, (want) => rfcHere() && want.sql);
  formCase(binary, 'rfc-table+rfc', byTable, () => rfcHere());

  const everything = lazyServer(binary, ROUTE_FLAGS['sql+temporary-class'], {});
  const tableAndClass = lazyServer(binary, ROUTE_FLAGS['temporary-class'], {});
  const classAndReader = lazyServer(binary, ROUTE_FLAGS['temporary-class'], {
    without: ['RFC_READ_TABLE'],
  });

  it(`${binary}, all three routes open (SQL, RFC, class), the key and the pattern: the headers by the SQL read, the lines by RFC_READ_TEXT, no class created`, async () => {
    if (!rfcHere()) return;
    const want = await facts();
    if (!want.sql) {
      skipRunningTest(NO_SQL);
      return;
    }
    const answer = await ran(
      await everything(),
      'all three routes open',
      argsOf(want, true),
    );
    assertTexts(answer, want, true);
    assert.equal(member(answer.summary, 'unread'), undefined);
    assert.deepEqual(routesOf(answer.summary), [
      'sql: the headers (STXH)',
      'rfc: the lines (RFC_READ_TEXT)',
    ]);
    assert.equal(member(answer.summary, 'class_name'), undefined);
    sameKeyLines(answer, want, 'all three');
    recordFull(binary, 'all three open', true, answer);
  });

  it(`${binary}, RFC and the class open, no SQL read, the key and the pattern: the headers by RFC_READ_TABLE, the lines by RFC_READ_TEXT, no class created`, async () => {
    if (!rfcHere()) return;
    const want = await facts();
    const answer = await ran(
      await tableAndClass(),
      'RFC and the class open',
      argsOf(want, true),
    );
    assertTexts(answer, want, true);
    assert.equal(member(answer.summary, 'unread'), undefined);
    assert.deepEqual(routesOf(answer.summary), [
      'rfc-table: the headers (STXH)',
      'rfc: the lines (RFC_READ_TEXT)',
    ]);
    assert.equal(member(answer.summary, 'class_name'), undefined);
    sameKeyLines(answer, want, 'rfc-table+rfc, class open');
    recordFull(binary, 'RFC and the class open', true, answer);
  });

  it(`${binary}, RFC_READ_TEXT and the class open, no table read, the key and the pattern: the key's lines by RFC_READ_TEXT first, then one class: the headers by its read of STXH, the pattern's lines by READ_TEXT; the class deleted`, async () => {
    if (!rfcHere()) return;
    const want = await facts();
    const answer = await ran(
      await classAndReader(),
      'RFC_READ_TEXT and the class open',
      argsOf(want, true),
    );
    if (!want.classRuns) {
      assertNotServed(answer);
      return;
    }
    assertTexts(answer, want, true);
    assert.equal(member(answer.summary, 'unread'), undefined);
    assert.deepEqual(routesOf(answer.summary), [
      'rfc: the lines (RFC_READ_TEXT)',
      'temporary-class: the headers (STXH)',
      'temporary-class: the lines (READ_TEXT)',
    ]);
    const routes = member(answer.summary, 'by_route');
    assert.ok(Array.isArray(routes));
    // RFC_READ_TEXT read the key alone; the class read the pattern's lines and every header.
    assert.deepEqual(
      routes.map((each) => member(each, 'texts')),
      [1, want.headers.size, want.headers.size - 1],
    );
    const name = member(answer.summary, 'class_name');
    assert.ok(
      typeof name === 'string' && name.startsWith('ZCL_TMP_RST_'),
      JSON.stringify(answer.summary),
    );
    assert.equal(
      name.includes(','),
      false,
      'one class: RFC_READ_TEXT left nothing to it',
    );
    assert.equal(member(answer.summary, 'deleted'), true);
    sameKeyLines(answer, want, 'class headers + rfc');
    recordFull(binary, 'RFC_READ_TEXT and the class open', true, answer);
  });

  const label = 'route rfc, the key and the pattern';
  it(`${binary}, ${label}: no table read: the key by its lines alone, what stayed unread said first with why and how`, async () => {
    if (!rfcHere()) return;
    const want = await facts();
    const answer = await ran(await alone(), label, argsOf(want, true), {
      script: scriptText(binary, SCRIPT),
    });
    assertTexts(answer, want, false, false);
    assert.equal(Object.keys(answer.summary as object)[0], 'unread');
    const unread = member(answer.summary, 'unread');
    assert.ok(Array.isArray(unread), JSON.stringify(answer.summary));
    assert.deepEqual(
      unread.map((entry) => [member(entry, 'what'), member(entry, 'texts')]),
      [
        [
          'the texts a pattern or a missing language names',
          [`TEXT ${want.pattern} ST E`],
        ],
        ['the title, creation and last change', [`TEXT ${want.name} ST E`]],
      ],
    );
    for (const entry of unread) {
      assert.ok(
        String(member(entry, 'why')).startsWith('the text headers (STXH): '),
        JSON.stringify(entry),
      );
      assert.ok(
        String(member(entry, 'how')).includes('--allow-workaround'),
        JSON.stringify(entry),
      );
    }
    assert.deepEqual(routesOf(answer.summary), [
      'rfc: the lines (RFC_READ_TEXT)',
    ]);
    sameKeyLines(answer, want, 'rfc');
    sameAsCore(binary, label, answer);
  });
}

liveSuite(['onprem'], 'read-sapscript-texts: SAPscript texts (SO10)', () => {
  temporaryClassesUnchanged(SCRIPT);
  describe('core, route sql+temporary-class', () =>
    classCases('core', 'sql+temporary-class'));
  describe('compact, route sql+temporary-class', () =>
    classCases('compact', 'sql+temporary-class'));
  describe('core, route temporary-class', () =>
    classCases('core', 'temporary-class'));
  describe('compact, route temporary-class', () =>
    classCases('compact', 'temporary-class'));
  describe('core, route sql alone', () => sqlOnlyCases('core'));
  describe('compact, route sql alone', () => sqlOnlyCases('compact'));
  describe('core, RFC routes', () => rfcCases('core'));
  describe('compact, RFC routes', () => rfcCases('compact'));
  describe('the same data on every route', () => {
    for (const object of ['typical', 'large', 'form']) {
      it(`${object} object: every route that served it whole answered the same data, field for field`, () => {
        if (!scriptRunsHere()) return;
        const answers = byRoute.get(object) ?? [];
        console.log(
          `[${SCRIPT}] the same data, ${object} object: ${answers.length} route runs compared (${answers.map((each) => each.route).join(', ')})`,
        );
        if (answers.length < 2) {
          skipRunningTest(
            `fewer than two routes served the ${object} object whole here: nothing to compare`,
          );
          return;
        }
        const [first, ...rest] = answers;
        for (const other of rest) {
          assert.deepEqual(
            other.data,
            first?.data,
            `${other.route} differs from ${first?.route}`,
          );
        }
      });
    }
  });
});
