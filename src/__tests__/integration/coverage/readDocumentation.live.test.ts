/**
 * `workaround/read-documentation.js`, live, on premise: the stdio binaries
 * of core and compact, started from the build with the flags of each route
 * the test system serves (`workaroundScripts.ts`), read in English the data
 * element documentation of `MATNR` and the long text of message `V1` `001`:
 *
 * - route sql (`--enable-data-tools`) and route temporary-class
 *   (`--allow-workaround` alone): the data element's document is
 *   DOKHL's active version in E and its lines DOKTL's lines of that
 *   version (`GetSqlQuery`);
 * - the message's long text, which DOKHL holds in another language but not
 *   in E, is answered missing, and the words say it is not there in this
 *   language — never that there is no such document;
 * - a method's document, whose name pads the class with blanks, is found:
 *   the first DOKHL lists with two blanks or more in its name;
 * - the answer of this small read carries its documents inline;
 * - compact answers the same documents as core on each route, and the
 *   helper class is deleted by its run.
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

const SCRIPT = 'read-documentation';
const ARGS = {
  language: 'E',
  documents: [{ id: 'DE', object: 'MATNR' }],
  messages: [{ class: 'V1', number: '001' }],
};

interface Expected {
  /** DOKHL's active version of DE MATNR in E. */
  readonly version: number;
  /** DOKTL's lines of it, in order: format and text. */
  readonly lines: readonly string[];
  /** The languages DOKHL holds NA V1001 in. */
  readonly messageLanguages: readonly string[];
  /** A method's active document in E: its name holds two blanks or more in a row. */
  readonly method: string;
}

let expected: Promise<Expected> | undefined;

function expectedOn(core: ScriptServer): Promise<Expected> {
  expected ??= (async () => {
    const headers = await sqlRows(
      core,
      "SELECT dokversion, dokstate FROM dokhl WHERE id = 'DE' AND object = 'MATNR' AND langu = 'E' AND dokstate = 'A'",
    );
    const versions = headers.map((row) => Number(col(row, 'DOKVERSION')));
    assert.ok(versions.length > 0, 'DOKHL holds no active DE MATNR in E');
    const version = Math.max(...versions);
    const lines = await sqlRows(
      core,
      `SELECT line, doktext FROM doktl WHERE id = 'DE' AND object = 'MATNR' AND langu = 'E' AND dokversion = '${String(version).padStart(4, '0')}' ORDER BY line`,
    );
    const messages = await sqlRows(
      core,
      "SELECT langu FROM dokhl WHERE id = 'NA' AND object = 'V1001'",
    );
    const messageLanguages = sorted(
      new Set(messages.map((row) => col(row, 'LANGU'))),
    );
    assert.ok(
      messageLanguages.length > 0 && !messageLanguages.includes('E'),
      `DOKHL holds NA V1001 in ${messageLanguages.join(', ') || 'no language'}: the case needs it in another language than E only`,
    );
    const methods = await sqlRows(
      core,
      "SELECT object FROM dokhl WHERE id = 'IO' AND langu = 'E' AND typ = 'E' AND dokstate = 'A' AND object LIKE 'IF_EX_WXP%'",
    );
    const method = methods
      .map((row) => col(row, 'OBJECT'))
      .find((name) => name.includes('  '));
    assert.ok(method !== undefined, 'DOKHL holds no such method document in E');
    return {
      version,
      method,
      lines: lines.map((row) => col(row, 'DOKTEXT')),
      messageLanguages,
    };
  })();
  return expected;
}

function readFacts(): Promise<Expected> {
  if (expected === undefined) {
    throw new Error('the core sql group read no facts: it did not run');
  }
  return expected;
}

const answers = new Map<string, unknown[]>();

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
    const result = await finished(started, SCRIPT, ARGS);
    const units = await unitsOf(started, result, 'documents');
    answers.set(`${binary} ${route}`, units);
    return { result, units, want };
  });

  it(`${binary}, route ${route}: DE MATNR is DOKHL's active version and DOKTL's lines`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assert.deepEqual(
      member(factsOf(ran.result), 'routes'),
      route.split('+'),
      JSON.stringify(ran.result),
    );
    const unit: unknown = ran.units.find(
      (item) =>
        member(item, 'id') === 'DE' && member(item, 'object') === 'MATNR',
    );
    assert.ok(unit !== undefined, JSON.stringify(ran.units));
    assert.equal(member(unit, 'version'), ran.want.version);
    const lines = member(unit, 'lines');
    assert.ok(Array.isArray(lines), JSON.stringify(unit));
    assert.equal(lines.length, ran.want.lines.length, JSON.stringify(lines));
    ran.want.lines.forEach((text, at) => {
      assert.ok(
        String(lines[at]).includes(text),
        `line ${at + 1}: ${String(lines[at])} does not hold DOKTL's ${text}`,
      );
    });
  });

  it(`${binary}, route ${route}: message V1 001, in DOKHL only in another language, is missing in E, said so`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const unit: unknown = ran.units.find(
      (item) =>
        member(item, 'id') === 'NA' && member(item, 'object') === 'V1001',
    );
    assert.ok(unit !== undefined, JSON.stringify(ran.units));
    const missing = String(member(unit, 'missing'));
    assert.equal(member(unit, 'lines'), undefined, JSON.stringify(unit));
    assert.ok(
      !missing.includes('no such document') && missing.includes('language'),
      `the document is there in ${ran.want.messageLanguages.join(', ')}, the answer says: ${missing}`,
    );
  });

  it(`${binary}, route ${route}: the small answer carries its documents inline`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertCarriedInline(ran.result, 'documents', ran.units);
  });

  it(`${binary}, route ${route}: a method's document, its name padded with blanks, is found`, async () => {
    const started = server();
    if (started === undefined) return;
    const { method } = await facts(started);
    const result = await finished(started, SCRIPT, {
      language: 'E',
      documents: [{ id: 'IO', object: method }],
    });
    const [unit]: unknown[] = await unitsOf(started, result, 'documents');
    assert.equal(member(unit, 'object'), method, JSON.stringify(unit));
    assert.equal(member(unit, 'missing'), undefined, JSON.stringify(unit));
    assert.ok(Array.isArray(member(unit, 'lines')), JSON.stringify(unit));
  });

  if (route === 'temporary-class') {
    it(`${binary}, route temporary-class: the run deleted its helper class`, async () => {
      const ran = await run();
      if (ran === undefined) return;
      assertHelperDeleted(ran.result, 'ZCL_TMP_RDO_');
    });
  }

  if (binary === 'compact') {
    it(`compact, route ${route}: the same documents as core`, async () => {
      const ran = await run();
      if (ran === undefined) return;
      const core = answers.get(`core ${route}`);
      assert.ok(core !== undefined, `core answered nothing on route ${route}`);
      assert.deepEqual(masked(ran.units), masked(core));
    });
  }
}

liveSuite(
  ['onprem'],
  'read-documentation: data element documentation and message long texts',
  () => {
    temporaryClassesUnchanged(SCRIPT);
    describe('core, route sql', () => routeCases('core', 'sql', expectedOn));
    describe('compact, route sql', () =>
      routeCases('compact', 'sql', readFacts));
    describe('core, route temporary-class', () =>
      routeCases('core', 'temporary-class', readFacts));
    describe('compact, route temporary-class', () =>
      routeCases('compact', 'temporary-class', readFacts));
  },
);
