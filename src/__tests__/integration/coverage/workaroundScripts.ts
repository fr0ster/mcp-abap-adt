/**
 * What the live suites of the workaround library scripts share
 * (`script-library/scripts/workaround/{core,compact}/`): the stdio binary of
 * either set started from the build with the flags a route needs, a script
 * run by its library URI to its end, the units of its result read back from
 * its resources, the direct reads the suites check the result against, and
 * the `$TMP` helper classes listed before and after a file's runs.
 *
 * A server is started with exactly the flags its route group names, so a
 * route the flags do not serve is not served: `--enable-data-tools` for the
 * SQL read, and `--allow-workaround` on every one — without it no
 * workaround script is served (the owner, 2026-12-28), and with it the
 * helper class is allowed too (the harness's `launchStdio` always adds the
 * data tools, so these servers are launched through `launchStdioScript`).
 * The child's stderr, banner and all, is never printed: a failure names the
 * step and the answer.
 */

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before } from 'node:test';
import {
  SCRIPT_RUNS_UNSUPPORTED,
  scriptRunsSupported,
} from '../../../../script-runs/src/launch';
import { repositoryRoot } from '../../helpers/repoRoot';
import { loadTestConfig } from '../helpers/configHelpers';
import type { LaunchedServer } from '../helpers/launchedServers';
import { type LiveAnswer, liveAnswerOf } from '../helpers/live';
import { skipRunningTest } from '../helpers/runningTest';
import {
  binaryPath,
  childEnvironment,
  destinationArgs,
  getHardModeConfig,
  initConfText,
  launchStdioScript,
  testConnectionLogOn,
} from '../helpers/testers/hardMode';
import { member } from './ownObjects';

/** Which binary runs the script: the core one (`server/`) or its compact twin (`compact/`). */
export type Binary = 'core' | 'compact';

/** The flags of each route the test system can serve. */
export const ROUTE_FLAGS = {
  sql: ['--enable-data-tools', '--allow-workaround'],
  'temporary-class': ['--allow-workaround'],
  'sql+temporary-class': ['--enable-data-tools', '--allow-workaround'],
  adt: ['--allow-workaround'],
} as const satisfies Record<string, readonly string[]>;

/** A launched binary and which one it is. */
export interface ScriptServer {
  readonly binary: Binary;
  readonly server: LaunchedServer;
  /** The RFC config file written for it, removed when it is closed. */
  readonly confDir?: string;
}

/** The tools of each binary the suites call. */
const TOOLS: Readonly<Record<Binary, { run: string; sql: string }>> = {
  core: { run: 'RunScript', sql: 'GetSqlQuery' },
  compact: { run: 'HandlerScript', sql: 'HandlerGetData' },
};

/** Whether script runs can run here; else the case skips with the reason. */
export function scriptRunsHere(): boolean {
  if (scriptRunsSupported()) return true;
  skipRunningTest(SCRIPT_RUNS_UNSUPPORTED);
  return false;
}

/** Whether the test config's destination is an RFC one (`environment.connection_type: rfc`). */
export function rfcDestination(): boolean {
  return (
    member(member(loadTestConfig(), 'environment'), 'connection_type') === 'rfc'
  );
}

/** The reason an RFC route is not run here. */
export const NO_RFC_DESTINATION =
  "the test config's destination is no RFC one (environment.connection_type is not rfc): the rfc route is not run";

/** The `--init-conf` text each binary wrote, once per process. */
const writtenConf = new Map<Binary, string>();

/** The `--init-conf` text of `binary`, written once per process (`initConfText`). */
export function initConfOf(binary: Binary): string {
  const known = writtenConf.get(binary);
  if (known !== undefined) return known;
  const text = initConfText(binary === 'core' ? 'full' : 'compact');
  writtenConf.set(binary, text);
  return text;
}

/** A function module a script's header names (`@rfc [NAME]`), and whether it writes. */
interface HeaderModule {
  readonly name: string;
  readonly writes: boolean;
}

/** The function modules the header of the workaround script `script` names. */
export function headerModules(script: string): HeaderModule[] {
  const source = readFileSync(
    path.join(
      repositoryRoot(__dirname),
      'script-library',
      'scripts',
      'workaround',
      'core',
      `${script}.js`,
    ),
    'utf8',
  );
  const modules: HeaderModule[] = [];
  for (const line of source.split('\n')) {
    const at = line.indexOf('* @rfc [');
    if (at < 0) continue;
    const rest = line.slice(at + '* @rfc ['.length);
    const close = rest.indexOf(']');
    assert.ok(close > 0, `${script}: an @rfc line without its ]: ${line}`);
    modules.push({
      name: rest.slice(0, close),
      writes: rest.slice(close + 1).trim() === 'writes',
    });
  }
  return modules;
}

/** `line` with the one comment mark `# ` before its text removed. */
function uncommented(line: string): string {
  const at = line.indexOf('# ');
  assert.ok(at >= 0, `not a commented line: ${line}`);
  return `${line.slice(0, at)}${line.slice(at + 2)}`;
}

/**
 * Which modules of a script's block a start allows beyond its default (every
 * module its header names that does not write): `also` the `(w)` ones named
 * (an XMI logon, say), `without` the read ones left commented.
 */
export interface RfcChoice {
  readonly also?: readonly string[];
  readonly without?: readonly string[];
}

/**
 * The `--init-conf` text of `binary` edited for the RFC route of `script`:
 * `rfc.allow` and, in the script's own block, exactly the modules its
 * header names that do not write uncommented (a `(w)` one stays commented),
 * as `choice` widens or narrows it; `connection-type: rfc` stated. A
 * module the header names that the file does not list in the script's
 * block, or whose `(w)` mark differs from the header's, fails the start.
 */
export function rfcConfText(
  binary: Binary,
  script: string,
  choice: RfcChoice = {},
): string {
  const lines = initConfOf(binary).split('\n');
  const rfcAt = lines.indexOf('# rfc:');
  assert.ok(rfcAt >= 0, `${binary} --init-conf wrote no rfc section`);
  const allowAt = lines.indexOf('#   allow:', rfcAt);
  assert.ok(allowAt > rfcAt, `${binary} --init-conf wrote no rfc.allow`);
  const blockAt = lines.findIndex(
    (line, index) =>
      index > allowAt && line.startsWith(`#     # workaround/${script}:`),
  );
  assert.ok(
    blockAt > allowAt,
    `${binary} --init-conf lists no block for workaround/${script} under rfc.allow`,
  );
  const listed = new Map<string, number>();
  let entriesAt = blockAt + 1;
  while ((lines[entriesAt] ?? '').startsWith('#     # ')) entriesAt += 1;
  for (let index = entriesAt; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (!line.startsWith('#     - ')) break;
    const entry = line.slice('#     - '.length);
    const space = entry.indexOf(' ');
    listed.set(space < 0 ? entry : entry.slice(0, space), index);
  }
  const edited = [...lines];
  edited[rfcAt] = uncommented(lines[rfcAt] ?? '');
  edited[allowAt] = uncommented(lines[allowAt] ?? '');
  for (const module of headerModules(script)) {
    const index = listed.get(module.name);
    assert.ok(
      index !== undefined,
      `finding: the header of ${script} names ${module.name}, which ${binary} --init-conf does not list for it`,
    );
    const line = lines[index] ?? '';
    assert.equal(
      line.includes('# (w) '),
      module.writes,
      `finding: ${binary} --init-conf marks ${module.name} ${module.writes ? 'not ' : ''}(w), the header of ${script} ${module.writes ? 'writes' : 'reads'}: ${line}`,
    );
    const allowed = module.writes
      ? (choice.also ?? []).includes(module.name)
      : !(choice.without ?? []).includes(module.name);
    if (allowed) edited[index] = uncommented(line);
  }
  const typeAt = lines.indexOf('# connection-type:');
  assert.ok(typeAt >= 0, `${binary} --init-conf wrote no connection-type`);
  edited[typeAt] = 'connection-type: rfc';
  return edited.join('\n');
}

/**
 * The destination's arguments of a start: the test config's, but on an RFC
 * destination the one `environment.env` names — `integration_hard_mode`'s
 * destination is the HTTP one of hard mode — and, for an RFC route, without
 * `--connection-type`, which its config file states.
 */
export function scriptDestinationArgs(rfcRoute: boolean): string[] {
  const config = loadTestConfig();
  const hard = getHardModeConfig(config);
  const args = rfcDestination()
    ? destinationArgs(
        {
          enabled: hard.enabled,
          transport: hard.transport,
          http_url: hard.http_url,
          launch_http: hard.launch_http,
        },
        config,
      )
    : destinationArgs(hard, config);
  return rfcRoute
    ? args.filter((arg) => !arg.startsWith('--connection-type='))
    : args;
}

/**
 * The stdio binary of `binary` on the configured destination, `--set=rw
 * --profile=full`, with `flags` alone beside the destination's arguments;
 * with `rfcScript`, the config file its `--init-conf` writes, edited for
 * that script's RFC route (`rfcConfText`, as `choice` widens or narrows
 * it), named by `--conf`.
 */
export async function startScriptServer(
  binary: Binary,
  flags: readonly string[],
  rfcScript?: string,
  choice?: RfcChoice,
): Promise<ScriptServer> {
  let confDir: string | undefined;
  const conf: string[] = [];
  if (rfcScript !== undefined) {
    const text = rfcConfText(binary, rfcScript, choice);
    confDir = mkdtempSync(path.join(tmpdir(), 'workaround-rfc-'));
    const file = path.join(confDir, 'rfc.yaml');
    writeFileSync(file, text);
    conf.push(`--conf=${file}`);
  }
  const server = await launchStdioScript({
    argv: [
      binaryPath('stdio', binary === 'core' ? 'full' : 'compact'),
      '--system-type=onprem',
      '--set=rw',
      '--profile=full',
      ...conf,
      ...scriptDestinationArgs(rfcScript !== undefined),
      ...flags,
    ],
    env: childEnvironment(),
    logOn: testConnectionLogOn,
  });
  return confDir === undefined
    ? { binary, server }
    : { binary, server, confDir };
}

/** Closes a started server (its sessions logged off) and removes its config file. */
export async function closeScriptServer(
  started: ScriptServer | undefined,
): Promise<void> {
  if (started === undefined) return;
  try {
    await started.server.close();
  } finally {
    if (started.confDir !== undefined) {
      rmSync(started.confDir, { recursive: true, force: true });
    }
  }
}

/** What `tool` answered with `args`, as a live answer. */
export async function call(
  started: ScriptServer,
  tool: string,
  args: Record<string, unknown>,
): Promise<LiveAnswer> {
  return liveAnswerOf(await started.server.call(tool, args));
}

/** The answer's JSON, or the step fails naming the tool and what was answered. */
export function answered(step: string, answer: LiveAnswer): unknown {
  if (answer.isError) throw new Error(`${step}: ${answer.text.slice(0, 2000)}`);
  return JSON.parse(answer.text);
}

/**
 * The code of a workaround script as it lies in the library, run as a script
 * of one's own (`script`, not `script_uri`). Its SQL route alone can only
 * run so: the server serves the library's workaround scripts under
 * `--allow-workaround`, and that flag allows the temporary class too, so
 * `--enable-data-tools` alone is where a run has the SQL read and no class.
 */
export function scriptText(binary: Binary, name: string): string {
  return readFileSync(
    path.join(
      repositoryRoot(__dirname),
      `script-library/scripts/workaround/${binary}/${name}.js`,
    ),
    'utf8',
  );
}

/** The flags under which a run has the SQL read and no temporary class (`scriptText`). */
export const SQL_ALONE_FLAGS = ['--enable-data-tools'] as const;

/** The library URI of a workaround script. */
export function scriptUri(name: string): string {
  return `mcp-abap://library/workaround/${name}.js`;
}

/**
 * The call that runs one script on `binary`: `RunScript` with the item, or
 * compact's `HandlerScript` `run` with a list of one.
 */
export function scriptCall(
  binary: Binary,
  item: Readonly<Record<string, unknown>>,
): readonly [string, Record<string, unknown>] {
  return binary === 'compact'
    ? [TOOLS.compact.run, { action: 'run', runs: [item] }]
    : [TOOLS.core.run, { ...item }];
}

/** The run document of one script's answer: compact's list of one, unwrapped. */
export function oneRun(binary: Binary, answer: unknown): unknown {
  if (binary !== 'compact') return answer;
  const runs = member(answer, 'runs');
  return Array.isArray(runs) ? runs[0] : answer;
}

/** A library script's run document, whatever its state. */
export async function runOf(
  started: ScriptServer,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const [tool, runArgs] = scriptCall(started.binary, {
    script_uri: scriptUri(name),
    args,
  });
  return oneRun(
    started.binary,
    answered(`${tool} ${name}`, await call(started, tool, runArgs)),
  );
}

/** A library script run to its end: its result, or the case fails with the run. */
export async function finished(
  started: ScriptServer,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const run = await runOf(started, name, args);
  if (member(run, 'state') !== 'finished') {
    throw new Error(
      `${name} did not finish (${started.binary}): ${JSON.stringify(member(run, 'error') ?? run).slice(0, 2000)}`,
    );
  }
  return member(run, 'result');
}

/** The call that reads the session resource `uri` on `binary`. */
export function resourceRead(
  binary: Binary,
  uri: unknown,
): readonly [tool: string, args: Record<string, unknown>] {
  return binary === 'compact'
    ? ['HandlerResource', { action: 'read', uri }]
    : ['ReadResource', { uri }];
}

/** A session resource the run wrote, as JSON. */
export async function resource(
  started: ScriptServer,
  uri: unknown,
): Promise<unknown> {
  const [tool, args] = resourceRead(started.binary, uri);
  const read = answered(
    `${tool} ${String(uri)}`,
    await call(started, tool, args),
  );
  return JSON.parse(String(member(read, 'text')));
}

/** The facts of an answer: its `summary`, or, where a script stores its result itself, the answer. */
export function factsOf(result: unknown): unknown {
  return member(result, 'summary') ?? result;
}

/**
 * The `data` of a `{ summary, data }` answer, read back from the resources
 * the run placed it in where it was above the server's bound
 * (`data_stored`): a list's parts one after the other, an object's members
 * together. An item the store refused fails the case.
 */
async function dataOf(
  started: ScriptServer,
  result: unknown,
): Promise<unknown> {
  const stored = member(result, 'data_stored');
  if (stored === undefined) return member(result, 'data');
  assert.equal(member(stored, 'refused'), undefined, JSON.stringify(stored));
  const parts = member(stored, 'resources');
  assert.ok(Array.isArray(parts), JSON.stringify(stored));
  const read: unknown[] = [];
  for (const part of parts) {
    read.push(await resource(started, member(part, 'uri')));
  }
  return read.every(Array.isArray) ? read.flat() : Object.assign({}, ...read);
}

/** `field` of an answer's data: the data itself where it is the list, else its member of that name. */
function fieldOf(data: unknown, field: string): unknown {
  return Array.isArray(data) ? data : member(data, field);
}

/**
 * The units of `field` the result holds: those of its `data`; where a
 * script stores its result itself, every unit of that field its index
 * resources list, each read from its resource.
 */
export async function unitsOf(
  started: ScriptServer,
  result: unknown,
  field: string,
): Promise<unknown[]> {
  if (member(result, 'summary') !== undefined) {
    const held = fieldOf(await dataOf(started, result), field);
    if (Array.isArray(held)) return held;
    return held === undefined ? [] : [held];
  }
  const parts = member(result, 'resources');
  if (!Array.isArray(parts)) return [];
  const read: unknown[] = [];
  for (const part of parts) {
    const index = await resource(started, member(part, 'uri'));
    const listed = member(index, 'units');
    assert.ok(Array.isArray(listed), JSON.stringify(index));
    for (const unit of listed) {
      if (member(unit, 'of') !== field) continue;
      const refused = member(unit, 'refused');
      if (refused !== undefined) {
        throw new Error(
          `the store refused ${String(member(unit, 'unit'))}: ${String(refused)}`,
        );
      }
      read.push(await resource(started, member(unit, 'uri')));
    }
  }
  return read;
}

/** The UTF-8 bytes of `value`'s JSON text. */
export function bytesOf(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), 'utf8');
}

/** The server's default bound of a script's answer (`--script-answer-max-kb`, 64 KiB): below it an answer is small. */
export const SMALL_ANSWER_BYTES = 64 * 1024;

/**
 * The owner's rule for a small answer: it carries its units themselves, not
 * only an index URI and counts. `units` are the units read back; when they
 * come to less than the server's default answer bound the case fails naming
 * how small they are and where they were put instead.
 */
export function assertCarriedInline(
  result: unknown,
  field: string,
  units: readonly unknown[],
): void {
  const bytes = bytesOf(units);
  if (bytes >= SMALL_ANSWER_BYTES) return;
  const inline = fieldOf(member(result, 'data'), field);
  assert.ok(
    Array.isArray(inline) ||
      (inline !== undefined && typeof inline === 'object'),
    `a small answer carries its ${field} inline: ${units.length} unit(s) of ${bytes} bytes in all, answered only as ${JSON.stringify(result)}`,
  );
}

/** `value` without what differs between two runs of the same read: resource URIs, helper class names, the run's handle and times. */
export function masked(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(masked);
  if (value === null || typeof value !== 'object') return value;
  const kept: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (
      key === 'uri' ||
      key === 'class_name' ||
      key === 'stored_in' ||
      key === 'resources' ||
      key === 'next' ||
      key === 'handle'
    ) {
      continue;
    }
    kept[key] = masked(item);
  }
  return kept;
}

/** One row of a direct SQL read, by its upper-case column names. */
export type Row = Readonly<Record<string, string | null>>;

/** The rows of `query` read on a core server with the data tools. */
export async function sqlRows(
  started: ScriptServer,
  query: string,
  rows = 1000,
): Promise<Row[]> {
  assert.equal(started.binary, 'core', 'direct SQL reads run on core');
  const read = answered(
    `GetSqlQuery ${query}`,
    await call(started, 'GetSqlQuery', {
      sql_query: query,
      row_number: rows,
      detail: 'medium',
    }),
  );
  const listed = member(read, 'rows');
  assert.ok(Array.isArray(listed), JSON.stringify(read).slice(0, 2000));
  assert.ok(
    listed.length < rows,
    `${query}: ${listed.length} rows listed at the bound ${rows}: raise the bound`,
  );
  return listed as Row[];
}

/** One column of a direct read's row, trimmed; '' for a null. */
export function col(row: Row | undefined, name: string): string {
  return (row?.[name] ?? '').trim();
}

/**
 * Whether `answer` of an SQL read says the release serves none: its data
 * preview answers 404 (`/sap/bc/adt/datapreview/…`), as a release without
 * one does.
 */
export function noDataPreview(answer: LiveAnswer): boolean {
  if (!answer.isError || !answer.text.startsWith('{')) return false;
  const error: unknown = JSON.parse(answer.text);
  return (
    member(error, 'status') === 404 &&
    String(member(member(error, 'request'), 'url')).includes('/datapreview/')
  );
}

/** Whether the destination serves the SQL read: a one-row read on `started` (core, with the data tools) answers rows, not a 404 of the data preview. */
export async function sqlServed(started: ScriptServer): Promise<boolean> {
  const answer = await call(started, 'GetSqlQuery', {
    sql_query: "SELECT mandt FROM t000 WHERE mandt <> ' '",
    row_number: 1,
    detail: 'medium',
  });
  return !noDataPreview(answer);
}

/**
 * The script read modules of background-jobs left commented when a server
 * is started only to read tables with RFC_READ_TABLE: what it calls is that
 * module alone.
 */
const XBP_READS = [
  'BAPI_XBP_JOB_SELECT',
  'BAPI_XBP_JOB_JOBLOG_READ',
  'BAPI_XBP_JOB_READ',
  'BAPI_XBP_JOB_STATUS_GET',
  'BAPI_XBP_JOB_SPOOLLIST_READ_20',
];

/** A core server on the RFC destination with RFC_READ_TABLE alone allowed: the direct reader where the release serves no SQL read. */
export function startTableReader(): Promise<ScriptServer> {
  return startScriptServer('core', [], 'background-jobs', {
    without: XBP_READS,
  });
}

/** The code of a run that reads one table with RFC_READ_TABLE, its rows cut by FIELDS. */
const READ_TABLE_CODE = `
const outputs = await mcp.rfcCall('RFC_READ_TABLE', {
  QUERY_TABLE: args.table,
  FIELDS: args.fields.map((name) => ({ FIELDNAME: name })),
  OPTIONS: args.options.map((line) => ({ TEXT: line })),
});
return (outputs.DATA ?? []).map((row) => {
  const record = {};
  for (const field of outputs.FIELDS ?? []) {
    const offset = Number(field.OFFSET);
    record[String(field.FIELDNAME).trim()] = String(row.WA ?? '').slice(offset, offset + Number(field.LENGTH)).trim();
  }
  return record;
});
`;

/**
 * The rows of `table` that meet `options` (RFC_READ_TABLE's condition
 * lines, each at most 72 characters), its `fields`, read directly with
 * RFC_READ_TABLE on `reader` (`startTableReader`); the values trimmed.
 */
export async function tableRows(
  reader: ScriptServer,
  table: string,
  fields: readonly string[],
  options: readonly string[],
): Promise<Row[]> {
  for (const line of options) {
    assert.ok(line.length <= 72, `an RFC_READ_TABLE line over 72: ${line}`);
  }
  const run = answered(
    `RunScript RFC_READ_TABLE ${table}`,
    await call(reader, 'RunScript', {
      script: READ_TABLE_CODE,
      args: { table, fields: [...fields], options: [...options] },
    }),
  );
  assert.equal(member(run, 'state'), 'finished', JSON.stringify(run));
  const result = member(run, 'result');
  const stored = member(result, 'data_stored');
  if (stored === undefined) {
    assert.ok(Array.isArray(result), JSON.stringify(run).slice(0, 2000));
    return result as Row[];
  }
  // A large result the run's handler placed in session resources: read back.
  const parts = member(stored, 'resources');
  assert.ok(Array.isArray(parts), JSON.stringify(stored));
  const rows: unknown[] = [];
  for (const part of parts) {
    const read = await resource(reader, member(part, 'uri'));
    assert.ok(Array.isArray(read), JSON.stringify(part));
    rows.push(...read);
  }
  return rows as Row[];
}

/** The `$TMP` classes named `ZCL_TMP_*`, any author, read from TADIR on a core server with the data tools; where the release serves no SQL read, with RFC_READ_TABLE on the RFC destination. */
export async function temporaryClasses(
  started: ScriptServer,
): Promise<string[]> {
  const listed = (rows: Row[]) =>
    rows.map((row) => `${col(row, 'OBJ_NAME')} (${col(row, 'AUTHOR')})`).sort();
  if (!(await sqlServed(started))) {
    assert.ok(
      rfcDestination(),
      'the release serves no SQL read, and the destination is no RFC one to read TADIR with RFC_READ_TABLE',
    );
    const reader = await startTableReader();
    try {
      return listed(
        await tableRows(
          reader,
          'TADIR',
          ['OBJ_NAME', 'AUTHOR'],
          ["DEVCLASS = '$TMP' AND OBJ_NAME LIKE 'ZCL_TMP_%'"],
        ),
      );
    } finally {
      await closeScriptServer(reader);
    }
  }
  const rows = await sqlRows(
    started,
    "SELECT obj_name, author FROM tadir WHERE devclass = '$TMP' AND obj_name LIKE 'ZCL_TMP_%'",
    100,
  );
  return listed(rows);
}

/** The prefix of another agent's helper classes, which may come and go while it runs. */
const OTHERS_PREFIX = 'ZCL_TMP_RFD_';

/**
 * Lists `$TMP`'s `ZCL_TMP_*` classes, logs them under `label` and `when`,
 * and answers them without another agent's (`ZCL_TMP_RFD_*`).
 */
export async function logTemporaryClasses(
  label: string,
  when: string,
): Promise<string[]> {
  const started = await startScriptServer('core', ROUTE_FLAGS.sql);
  try {
    const names = await temporaryClasses(started);
    console.log(
      `[${label}] $TMP ZCL_TMP_* in TADIR ${when}: ${names.join(', ') || '(none)'}`,
    );
    return names.filter((name) => !name.startsWith(OTHERS_PREFIX));
  } finally {
    await closeScriptServer(started);
  }
}

/** The helper class a run names, and that it says it was deleted. */
export function assertHelperDeleted(result: unknown, prefix: string): void {
  const facts = factsOf(result);
  const name = member(facts, 'class_name');
  assert.ok(
    typeof name === 'string' && name.startsWith(prefix),
    JSON.stringify(result),
  );
  assert.equal(member(facts, 'deleted'), true, JSON.stringify(result));
}

/**
 * One server for the cases of the describe it is called in: `binary` with
 * `flags`, started before them and closed after. The case calls the answer
 * to get it; where script runs cannot run here the case skips. With
 * `rfcScript`, on that script's RFC route (`startScriptServer`).
 */
export function serverFor(
  binary: Binary,
  flags: readonly string[],
  rfcScript?: string,
  choice?: RfcChoice,
): () => ScriptServer | undefined {
  let started: ScriptServer | undefined;
  before(async () => {
    if (!scriptRunsSupported()) return;
    started = await startScriptServer(binary, flags, rfcScript, choice);
  });
  after(async () => {
    const ending = started;
    started = undefined;
    await closeScriptServer(ending);
  });
  return () => {
    if (!scriptRunsHere()) return undefined;
    if (started === undefined) throw new Error('no server was started');
    return started;
  };
}

/** `make`, run once on its first call; every call answers that one promise. */
export function once<T>(make: () => Promise<T>): () => Promise<T> {
  let made: Promise<T> | undefined;
  return () => {
    made ??= make();
    return made;
  };
}

/**
 * Lists `$TMP` before the suite's first run and after its last, logging
 * both, and asserts the list after is the list before (another agent's
 * `ZCL_TMP_RFD_*` left out).
 */
export function temporaryClassesUnchanged(label: string): void {
  let listedBefore: string[] | undefined;
  before(async () => {
    if (!scriptRunsSupported()) return;
    listedBefore = await logTemporaryClasses(label, 'before the first run');
  });
  after(async () => {
    if (listedBefore === undefined) return;
    const listedAfter = await logTemporaryClasses(label, 'after the last run');
    assert.deepEqual(listedAfter, listedBefore);
  });
}

/** Sorted, for a comparison that does not depend on the order read. */
export function sorted(values: Iterable<string>): string[] {
  return [...values].sort();
}

/** The entries its index resources list for `field` (`{ of, unit, holds, uri }`), no unit read. */
export async function indexEntries(
  started: ScriptServer,
  result: unknown,
  field: string,
): Promise<unknown[]> {
  const parts = member(result, 'resources');
  if (!Array.isArray(parts)) return [];
  const entries: unknown[] = [];
  for (const part of parts) {
    const index = await resource(started, member(part, 'uri'));
    const listed = member(index, 'units');
    assert.ok(Array.isArray(listed), JSON.stringify(index));
    entries.push(...listed.filter((unit) => member(unit, 'of') === field));
  }
  return entries;
}
