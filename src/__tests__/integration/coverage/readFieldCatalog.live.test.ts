/**
 * `workaround/read-field-catalog.js`, live, on premise: each case starts the
 * stdio binary from the build (`npm run build` first) through the live
 * harness's guarded launch (`launchStdio`, the data tools on) and runs the
 * script with `RunScript` (compact `HandlerScript` `run`) on two objects of an
 * on-premise system, one run each:
 *
 * - `FAGL_FC_DOCUMENTS`, an active structure with a substructure
 *   (`BEZUGSNR`, `FAGL_FC_REFERENCE`) — the object a bench run was told
 *   "no such table" for (2026-12-22);
 * - `VBAP`, a table of 446 fields.
 *
 * The routes, one case each, as the server's options give them:
 *
 * - ADT and SQL (the full profile's data tools, no temporary objects, no RFC;
 *   the script's text run as a script of one's own, as no library workaround
 *   script is served without `--allow-workaround`): the field list by `GetDdicFields`, the dictionary facts by the
 *   SQL read; the offsets said unread, first, with why and how;
 * - the temporary class (`--allow-workaround`), full and compact: the
 *   same, and the offsets from `DDIF_FIELDINFO_GET` in one helper class,
 *   which is deleted;
 * - RFC (`DDIF_FIELDINFO_GET` over RFC): only where the test config's
 *   destination is an RFC one (`environment.connection_type: rfc`), the
 *   module allowed in the config file the binary's `--init-conf` writes
 *   (`rfcConfText`); else it skips, saying so.
 *
 * Facts asserted, measured on premise (2026-12-23): the field counts (56 of
 * FAGL_FC_DOCUMENTS — 53 and the 3 components of BEZUGSNR —, 446 of VBAP),
 * positions, domains, data elements, check tables, conversion exits,
 * English labels (the logon language, told from DD04T), fixed values of
 * KOART and SHKZG, and — where a route gives them — the offsets
 * (BEZUGSNR-NR 228, HTEXT 620; VBAP POSNR 26, MATNR 38, NETWR 850).
 *
 * Each run logs, in one line, the UTF-8 bytes of the answer's `summary` and
 * of its `data` (read back from its resources where the run placed it there),
 * whether it was placed, the run's call count and the SAP requests the child
 * logged on its wire (`DEBUG_HTTP_WIRE=true` in the environment of the run:
 * the `[WIRE …]` lines on its stderr; none counted without it).
 *
 * Before and after the cases the suite lists `ZCL_TMP_%` in the package the server creates temporary classes in (`TEMPORARY_PACKAGE`, `$TMP`) through
 * TADIR (`GetSqlQuery`) and logs both lists; it asserts that no helper
 * class a case created is left, nor any `ZCL_TMP_RFD_…` that was not there
 * before. It does not assert the two lists equal: other runs of the same
 * user (other scripts' helper classes, `ZCL_TMP_RAL_…`, `ZCL_TMP_RVH_…`)
 * come and go in `$TMP` meanwhile (measured 2026-12-23).
 *
 * Read only but for the temporary class: SAP standard objects are read; the
 * class route creates one class in `$TMP` named `ZCL_TMP_RFD_…` per run and
 * deletes it. On premise only: the workaround scripts are listed there.
 *
 * **What is covered.** No coverage key: every call goes to the launched
 * child directly, never `liveCall`.
 *
 * **No timer.** A call is answered by its response or ends with the child's
 * exit; a child is closed and its exit awaited.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, before, it } from 'node:test';
import {
  SCRIPT_RUNS_UNSUPPORTED,
  scriptRunsSupported,
} from '../../../../script-runs/src/launch';
import type { McpResult } from '../../../lib/answer';
import { TEMPORARY_PACKAGE } from '../../../lib/scriptRuns/temporaryObjects';
import { loadTestConfig } from '../helpers/configHelpers';
import type { LaunchedServer } from '../helpers/launchedServers';
import { liveSuite } from '../helpers/live';
import { assertEquals } from '../helpers/liveAssert';
import { skipRunningTest } from '../helpers/runningTest';
import {
  type HardModeSet,
  launchStdio,
  testConnectionLogOn,
} from '../helpers/testers/hardMode';
import { member } from './ownObjects';
import {
  oneRun,
  resourceRead,
  rfcConfText,
  rfcDestination,
  scriptCall,
  scriptDestinationArgs,
  scriptText,
} from './workaroundScripts';

const SCRIPT_URI = 'mcp-abap://library/workaround/read-field-catalog.js';
/** The route where no class is allowed: run as a script of one's own (`scriptText`). */
const SQL_ALONE = 'adt+sql';
const STRUCTURE = 'FAGL_FC_DOCUMENTS';
const TABLE = 'VBAP';
/** The classes named `ZCL_TMP_*` in the package the server creates its temporary classes in, by TADIR, with their authors. */
const TMP_CLASSES = `SELECT obj_name, author FROM tadir WHERE devclass = '${TEMPORARY_PACKAGE}' AND obj_name LIKE 'ZCL_TMP_%'`;

/** The stdio binary of `set` on the configured destination, with `extra` arguments. */
function launched(
  set: HardModeSet,
  extra: readonly string[],
): Promise<LaunchedServer> {
  return launchStdio({
    set,
    kind: 'onprem',
    args: [...scriptDestinationArgs(false), ...extra],
    logOn: testConnectionLogOn,
  });
}

/** The answer's text, or the step fails naming the tool and what was answered. */
function textOf(step: string, answer: McpResult): string {
  const text = answer.content.map((item) => item.text).join('\n');
  if (answer.isError) throw new Error(`${step}: ${text.slice(0, 2000)}`);
  return text;
}

/** The UTF-8 bytes of `value`'s JSON text. */
function bytesOf(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), 'utf8');
}

/** `ZCL_TMP_%` in the temporary package by TADIR, each `name (author)`, sorted. */
async function temporaryClasses(server: LaunchedServer): Promise<string[]> {
  const read: unknown = JSON.parse(
    textOf(
      'GetSqlQuery TADIR',
      await server.call('GetSqlQuery', {
        sql_query: TMP_CLASSES,
        row_number: 1000,
        detail: 'medium',
      }),
    ),
  );
  const rows = member(read, 'rows');
  if (!Array.isArray(rows)) throw new Error('TADIR answered no rows');
  return rows
    .map(
      (row) =>
        `${String(member(row, 'OBJ_NAME'))} (${String(member(row, 'AUTHOR'))})`,
    )
    .sort();
}

/** `ZCL_TMP_%` in the temporary package, logged under `when`. */
async function logTemporaryClasses(when: string): Promise<string[]> {
  const server = await launched('full', []);
  try {
    const names = await temporaryClasses(server);
    console.log(
      `[readFieldCatalog] ${TEMPORARY_PACKAGE} ZCL_TMP_% by TADIR ${when}: ${names.join(', ') || '(none)'}`,
    );
    return names;
  } finally {
    await server.close();
  }
}

/** The SAP requests the child logged on its wire so far. */
function wireLines(server: LaunchedServer): number {
  const written = server.child?.stderr() ?? '';
  return written.split('\n').filter((line) => line.startsWith('[WIRE ')).length;
}

/** What one run answered: its summary and its data, read back where it was placed. */
interface Ran {
  readonly summary: unknown;
  readonly data: unknown[];
}

/** The parts of a `data_stored`, read back as `binary` reads a resource: the data's items, in order. */
async function storedData(
  server: LaunchedServer,
  binary: 'core' | 'compact',
  stored: unknown,
): Promise<unknown[]> {
  const resources = member(stored, 'resources');
  if (!Array.isArray(resources) || resources.length === 0) {
    throw new Error(`data_stored names no resource: ${JSON.stringify(stored)}`);
  }
  const items: unknown[] = [];
  for (const resource of resources) {
    const uri = String(member(resource, 'uri'));
    const [tool, args] = resourceRead(binary, uri);
    const read: unknown = JSON.parse(
      textOf(`${tool} ${uri}`, await server.call(tool, args)),
    );
    const part: unknown = JSON.parse(String(member(read, 'text')));
    if (Array.isArray(part)) items.push(...part);
    else items.push(part);
  }
  return items;
}

/** One run of the script on `object` by `set`: finished, its answer, its sizes logged under `route`. */
async function ran(
  server: LaunchedServer,
  set: HardModeSet,
  route: string,
  object: string,
): Promise<Ran> {
  const wireBefore = wireLines(server);
  const binary = set === 'compact' ? 'compact' : 'core';
  const [tool, runArgs] = scriptCall(binary, {
    ...(route === SQL_ALONE
      ? { script: scriptText(binary, 'read-field-catalog') }
      : { script_uri: SCRIPT_URI }),
    // The class is made for the offsets only where they are asked for.
    args: {
      objects: [object],
      ...(route.endsWith('temporary-class') ? { offsets: true } : {}),
    },
  });
  const run: unknown = oneRun(
    binary,
    JSON.parse(textOf(`${tool} ${object}`, await server.call(tool, runArgs))),
  );
  assertEquals(
    { state: member(run, 'state'), error: member(run, 'error') },
    { state: 'finished', error: undefined },
  );
  const result = member(run, 'result');
  const summary = member(result, 'summary');
  const stored = member(result, 'data_stored');
  const data =
    stored === undefined
      ? member(result, 'data')
      : await storedData(server, binary, stored);
  if (!Array.isArray(data)) {
    throw new Error(`${object}: no data: ${JSON.stringify(result)}`);
  }
  const parts = member(stored, 'resources');
  const reads = Array.isArray(parts) ? parts.length : 0;
  console.log(
    `[readFieldCatalog] ${set} route ${route} ${object}: summary ${bytesOf(summary)} bytes, data ${bytesOf(data)} bytes, placed ${stored === undefined ? 'no' : `yes, ${reads} resource(s): ${reads} ReadResource call(s) to read it back`}, calls ${String(member(run, 'calls'))}, SAP requests on the wire ${wireLines(server) - wireBefore}`,
  );
  console.log(
    `[readFieldCatalog] ${set} route ${route} ${object} summary: ${JSON.stringify(summary)}`,
  );
  return { summary, data };
}

/** The object's catalog in `data`. */
function catalogOf(data: readonly unknown[], name: string): unknown {
  const found = data.find((each) => member(each, 'name') === name);
  assert.ok(found !== undefined, `${name} is in the data`);
  return found;
}

/** A field of a catalog, by its name. */
function fieldOf(catalog: unknown, name: string): unknown {
  const fields = member(catalog, 'fields');
  assert.ok(Array.isArray(fields), JSON.stringify(catalog).slice(0, 500));
  const found = fields.find((each) => member(each, 'name') === name);
  assert.ok(found !== undefined, `field ${name}`);
  return found;
}

/** The summary's entry of `name`. */
function summaryOf(summary: unknown, name: string): unknown {
  const objects = member(summary, 'objects');
  assert.ok(Array.isArray(objects), JSON.stringify(summary));
  return objects.find((each) => member(each, 'name') === name);
}

/** The facts every route gives of FAGL_FC_DOCUMENTS: list, positions, domains, labels, fixed values, the substructure's components. */
function assertStructureFacts(data: readonly unknown[]): void {
  const catalog = catalogOf(data, STRUCTURE);
  assert.equal(member(catalog, 'object_type'), 'TABL/DS');
  const fields = member(catalog, 'fields');
  assert.ok(Array.isArray(fields));
  assert.equal(fields.length, 56);
  const bukrs = fieldOf(catalog, 'BUKRS');
  assertEquals(
    {
      data_element: member(bukrs, 'data_element'),
      position: member(bukrs, 'position'),
      domain: member(bukrs, 'domain'),
      internal_type: member(bukrs, 'internal_type'),
      internal_length: member(bukrs, 'internal_length'),
      output_length: member(bukrs, 'output_length'),
      medium: member(member(bukrs, 'labels'), 'medium'),
      short: member(member(bukrs, 'labels'), 'short'),
    },
    {
      data_element: 'BUKRS',
      position: 2,
      domain: 'BUKRS',
      internal_type: 'C',
      internal_length: 8,
      output_length: 4,
      medium: 'Company Code',
      short: 'CoCode',
    },
  );
  const koart = member(fieldOf(catalog, 'KOART'), 'fixed_values');
  assert.ok(Array.isArray(koart), JSON.stringify(koart));
  assert.deepEqual(
    koart.find((value) => member(value, 'low') === 'D'),
    { low: 'D', text: 'Customers' },
  );
  assert.deepEqual(member(fieldOf(catalog, 'SHKZG'), 'fixed_values'), [
    { low: 'H', text: 'Credit' },
    { low: 'S', text: 'Debit' },
  ]);
  const component = fieldOf(catalog, 'BEZUGSNR-NR');
  assertEquals(
    {
      level: member(component, 'level'),
      position: member(component, 'position'),
      data_element: member(component, 'data_element'),
    },
    { level: 1, position: 17, data_element: 'DZUONR' },
  );
  // A component follows its substructure.
  const names = fields.map((each) => member(each, 'name'));
  assert.equal(names.indexOf('BEZUGSNR-NR'), names.indexOf('BEZUGSNR') + 1);
}

/** The facts every route gives of VBAP. */
function assertTableFacts(data: readonly unknown[]): void {
  const catalog = catalogOf(data, TABLE);
  assert.equal(member(catalog, 'object_type'), 'TABL/DT');
  const fields = member(catalog, 'fields');
  assert.ok(Array.isArray(fields));
  assert.equal(fields.length, 446);
  const vbeln = fieldOf(catalog, 'VBELN');
  assertEquals(
    {
      key: member(vbeln, 'key'),
      check_table: member(vbeln, 'check_table'),
      conversion_exit: member(vbeln, 'conversion_exit'),
      domain: member(vbeln, 'domain'),
    },
    {
      key: true,
      check_table: 'VBAK',
      conversion_exit: 'ALPHA',
      domain: 'VBELN',
    },
  );
  const posnr = fieldOf(catalog, 'POSNR');
  assertEquals(
    {
      position: member(posnr, 'position'),
      domain: member(posnr, 'domain'),
      medium: member(member(posnr, 'labels'), 'medium'),
    },
    { position: 3, domain: 'POSNR', medium: 'Sales Doc. Item' },
  );
}

/** The offsets DDIF_FIELDINFO_GET gives (measured on premise, 2026-12-23). */
function assertOffsets(data: readonly unknown[]): void {
  const structure = catalogOf(data, STRUCTURE);
  const table = catalogOf(data, TABLE);
  assertEquals(
    {
      nr: member(fieldOf(structure, 'BEZUGSNR-NR'), 'offset'),
      ja: member(fieldOf(structure, 'BEZUGSNR-JA'), 'offset'),
      htext: member(fieldOf(structure, 'HTEXT'), 'offset'),
      posnr: member(fieldOf(table, 'POSNR'), 'offset'),
      matnr: member(fieldOf(table, 'MATNR'), 'offset'),
      netwr: member(fieldOf(table, 'NETWR'), 'offset'),
    },
    { nr: 228, ja: 264, htext: 620, posnr: 26, matnr: 38, netwr: 850 },
  );
}

/** The case, when script runs can run here; else it skips with the reason. */
function runsHere(): boolean {
  if (!scriptRunsSupported()) {
    skipRunningTest(SCRIPT_RUNS_UNSUPPORTED);
    return false;
  }
  return true;
}

/** Both objects, one run each, by `set` under the server's `extra` options, on `route`. */
async function bothObjects(
  set: HardModeSet,
  extra: readonly string[],
  route: string,
): Promise<{ structure: Ran; table: Ran }> {
  const server = await launched(set, extra);
  try {
    return {
      structure: await ran(server, set, route, STRUCTURE),
      table: await ran(server, set, route, TABLE),
    };
  } finally {
    await server.close();
  }
}

/** Every object of a run read by `routes`, with nothing unread. */
function assertWhole(run: Ran, name: string, routes: readonly string[]): void {
  assert.equal(
    member(run.summary, 'unread'),
    undefined,
    JSON.stringify(run.summary),
  );
  assert.deepEqual(member(summaryOf(run.summary, name), 'routes'), routes);
}

/** The helper class of a run: named with the prefix, deleted. */
/** The helper classes the cases created, by name. */
const created: string[] = [];

function assertClassDeleted(run: Ran): void {
  const name = String(member(run.summary, 'class_name'));
  created.push(name);
  assert.ok(name.startsWith('ZCL_TMP_RFD_'), name);
  assert.equal(member(run.summary, 'deleted'), true);
}

liveSuite(['onprem'], 'read-field-catalog on every route', () => {
  let before_: string[] | undefined;

  before(async () => {
    if (!scriptRunsSupported()) return;
    before_ = await logTemporaryClasses('before');
  });

  after(async () => {
    if (before_ === undefined) return;
    const after_ = await logTemporaryClasses('after');
    // Others' runs may come and go meanwhile: what is checked is that no class a case created is left.
    const left = after_.filter(
      (entry) =>
        created.some((name) => entry.startsWith(`${name} `)) ||
        (entry.startsWith('ZCL_TMP_RFD_') && !(before_ ?? []).includes(entry)),
    );
    console.log(
      `[readFieldCatalog] helper classes the cases created: ${created.join(', ') || '(none)'}; left in ${TEMPORARY_PACKAGE}: ${left.join(', ') || '(none)'}`,
    );
    assertEquals(left, []);
  });

  it('ADT and SQL: the list and the dictionary facts; the offsets said first as unread, with why and how', async () => {
    if (!runsHere()) return;
    const { structure, table } = await bothObjects('full', [], SQL_ALONE);
    for (const [run, name] of [
      [structure, STRUCTURE],
      [table, TABLE],
    ] as const) {
      const unread = member(run.summary, 'unread');
      assert.ok(Array.isArray(unread), JSON.stringify(run.summary));
      assert.equal(Object.keys(run.summary as object)[0], 'unread');
      const whats = unread.map((each) => String(member(each, 'what')));
      assert.equal(whats[0], 'the offsets', JSON.stringify(unread));
      assertEquals(
        { why: member(unread[0], 'why'), how: member(unread[0], 'how') },
        {
          why: `no table holds them; DDIF_FIELDINFO_GET over RFC: ${rfcDestination() ? 'rfc.allow does not list it' : "the run's connection is no RFC one"}; a temporary helper class: the server allows no temporary objects`,
          how: 'an RFC destination (--connection-type=rfc) whose rfc.allow lists DDIF_FIELDINFO_GET, or start the server with --allow-workaround',
        },
      );
      // Beside the offsets, only the sizes DD03L leaves empty (a substructure's, a field's typed without a data element), each named.
      assert.ok(
        whats
          .slice(1)
          .every((what) =>
            what.startsWith(
              'the internal type, internal length or output length of ',
            ),
          ),
        JSON.stringify(whats),
      );
      if (name === STRUCTURE) {
        const sizes = whats.find((what) =>
          what.startsWith(
            'the internal type, internal length or output length of ',
          ),
        );
        // The substructure itself, whose internal type and length DD03L leaves empty: measured, it is the only one.
        assert.equal(
          sizes,
          'the internal type, internal length or output length of 1 field(s) (BEZUGSNR)',
        );
      }
      assert.deepEqual(member(summaryOf(run.summary, name), 'routes'), [
        'adt',
        'sql',
      ]);
      assert.equal(member(run.summary, 'class_name'), undefined);
    }
    assertStructureFacts(structure.data);
    assertTableFacts(table.data);
    assert.equal(
      member(fieldOf(catalogOf(table.data, TABLE), 'POSNR'), 'offset'),
      undefined,
    );
  });

  for (const set of ['full', 'compact'] as const) {
    it(`${set}, the temporary class: the offsets from DDIF_FIELDINFO_GET in one helper class, deleted; nothing unread`, async () => {
      if (!runsHere()) return;
      const { structure, table } = await bothObjects(
        set,
        ['--allow-workaround'],
        'adt+sql+temporary-class',
      );
      assertWhole(structure, STRUCTURE, ['adt', 'sql', 'temporary-class']);
      assertWhole(table, TABLE, ['adt', 'sql', 'temporary-class']);
      assertClassDeleted(structure);
      assertClassDeleted(table);
      assertStructureFacts(structure.data);
      assertTableFacts(table.data);
      assertOffsets([...structure.data, ...table.data]);
    });
  }

  it('RFC: the offsets from DDIF_FIELDINFO_GET over RFC, no class; only on an RFC destination', async () => {
    if (!runsHere()) return;
    const environment = member(loadTestConfig(), 'environment');
    if (member(environment, 'connection_type') !== 'rfc') {
      skipRunningTest(
        "the test config's destination is no RFC one (environment.connection_type is not rfc): DDIF_FIELDINFO_GET cannot be called over RFC here",
      );
      return;
    }
    const directory = fs.mkdtempSync(
      path.join(os.tmpdir(), 'read-field-catalog-'),
    );
    try {
      const conf = path.join(directory, 'rfc.yaml');
      fs.writeFileSync(conf, rfcConfText('core', 'read-field-catalog'));
      const { structure, table } = await bothObjects(
        'full',
        [`--conf=${conf}`, '--allow-workaround'],
        'adt+sql+rfc',
      );
      assertWhole(structure, STRUCTURE, ['adt', 'sql', 'rfc']);
      assertWhole(table, TABLE, ['adt', 'sql', 'rfc']);
      assert.equal(member(structure.summary, 'class_name'), undefined);
      assertStructureFacts(structure.data);
      assertTableFacts(table.data);
      assertOffsets([...structure.data, ...table.data]);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});
