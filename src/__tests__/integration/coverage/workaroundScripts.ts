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
 * SQL read, `--allow-temporary-objects` for the helper class, neither for a
 * route that reads ADT alone (the harness's `launchStdio` always adds the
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
  sql: ['--enable-data-tools'],
  'helper-class': ['--allow-temporary-objects'],
  'sql+helper-class': ['--enable-data-tools', '--allow-temporary-objects'],
  adt: [],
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
  compact: { run: 'HandlerScriptRun', sql: 'HandlerGetData' },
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
 * The `--init-conf` text of `binary` edited for the RFC route of `script`:
 * `rfc.allow` and, in the script's own block, exactly the modules its
 * header names that do not write uncommented (a `(w)` one stays commented);
 * `connection-type: rfc` stated. A module the header names that the file
 * does not list in the script's block, or whose `(w)` mark differs from
 * the header's, fails the start.
 */
export function rfcConfText(binary: Binary, script: string): string {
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
  for (let index = blockAt + 1; index < lines.length; index += 1) {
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
    if (!module.writes) edited[index] = uncommented(line);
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
 * that script's RFC route (`rfcConfText`), named by `--conf`.
 */
export async function startScriptServer(
  binary: Binary,
  flags: readonly string[],
  rfcScript?: string,
): Promise<ScriptServer> {
  let confDir: string | undefined;
  const conf: string[] = [];
  if (rfcScript !== undefined) {
    const text = rfcConfText(binary, rfcScript);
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

/** The library URI of a workaround script. */
export function scriptUri(name: string): string {
  return `mcp-abap://library/workaround/${name}.js`;
}

/** A library script's run document, whatever its state. */
export async function runOf(
  started: ScriptServer,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  return answered(
    `${TOOLS[started.binary].run} ${name}`,
    await call(started, TOOLS[started.binary].run, {
      script_uri: scriptUri(name),
      args,
    }),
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

/** A session resource the run wrote, as JSON. */
export async function resource(
  started: ScriptServer,
  uri: unknown,
): Promise<unknown> {
  const read = answered(
    `ReadResource ${String(uri)}`,
    await call(started, 'ReadResource', { uri }),
  );
  return JSON.parse(String(member(read, 'text')));
}

/**
 * The units of `field` the result holds: the list itself when the answer
 * carries it, else every unit of that field its index resources list, each
 * read from its resource.
 */
export async function unitsOf(
  started: ScriptServer,
  result: unknown,
  field: string,
): Promise<unknown[]> {
  const inline = member(result, field);
  if (Array.isArray(inline)) return inline;
  if (inline !== undefined && typeof inline === 'object') return [inline];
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
  const inline = member(result, field);
  assert.ok(
    Array.isArray(inline) ||
      (inline !== undefined && typeof inline === 'object'),
    `a small answer carries its ${field} inline: ${units.length} unit(s) of ${bytes} bytes in all, answered only as ${JSON.stringify({ stored_in: member(result, 'stored_in'), counts: member(result, 'counts') })}`,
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

/** The `$TMP` classes named `ZCL_TMP_*`, any author, read from TADIR on a core server with the data tools. */
export async function temporaryClasses(
  started: ScriptServer,
): Promise<string[]> {
  const rows = await sqlRows(
    started,
    "SELECT obj_name, author FROM tadir WHERE devclass = '$TMP' AND obj_name LIKE 'ZCL_TMP_%'",
    100,
  );
  return rows
    .map((row) => `${col(row, 'OBJ_NAME')} (${col(row, 'AUTHOR')})`)
    .sort();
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
  const name = member(result, 'class_name');
  assert.ok(
    typeof name === 'string' && name.startsWith(prefix),
    JSON.stringify(result),
  );
  assert.equal(member(result, 'deleted'), true, JSON.stringify(result));
}

/**
 * One server for the cases of the describe it is called in: `binary` with
 * `flags`, started before them and closed after. The case calls the answer
 * to get it; where script runs cannot run here the case skips.
 */
export function serverFor(
  binary: Binary,
  flags: readonly string[],
): () => ScriptServer | undefined {
  let started: ScriptServer | undefined;
  before(async () => {
    if (!scriptRunsSupported()) return;
    started = await startScriptServer(binary, flags);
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

/** The tool a binary runs a script with. */
export function runTool(binary: Binary): string {
  return TOOLS[binary].run;
}
