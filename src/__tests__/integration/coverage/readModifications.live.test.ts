/**
 * `workaround/read-modifications.js`, live, on premise: the stdio binaries
 * of core and compact, started from the build (`workaroundScripts.ts`), run
 * the script on an SAP program with note corrections logged for it and its
 * includes, and on a transport request that logged one change:
 *
 * - route sql (`--enable-data-tools`, the script's only route): each object
 *   answered, with its changes and its note corrections, is SMODILOG's rows
 *   of that object (`GetSqlQuery`, operation `NOTE` counted apart); the
 *   request's objects are SMODILOG's rows of that request, each change
 *   naming it;
 * - `objects` and `requests` together, which the input schema accepts
 *   (`anyOf`): both are read, the objects of each as when asked alone — or,
 *   where the schema says `oneOf`, the run refuses it;
 * - the answer of these small reads carries its objects inline;
 * - without the SQL read (no `--enable-data-tools`) the library script is
 *   not served, as it has no other route; its text run as a script of one's
 *   own (`scriptText`) says what it needs, as its description promises
 *   ("else it says so");
 * - compact answers the same facts as core.
 *
 * The request is named by its number (`K900503`) and found in E070 with the
 * system's prefix. Read only: nothing is created. On premise only.
 *
 * **What is covered.** No coverage key: every call goes to the launched
 * child directly.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { repositoryRoot } from '../../helpers/repoRoot';
import { liveSuite } from '../helpers/live';
import { member } from './ownObjects';
import {
  assertCarriedInline,
  type Binary,
  call,
  col,
  finished,
  masked,
  once,
  oneRun,
  ROUTE_FLAGS,
  type ScriptServer,
  scriptCall,
  scriptText,
  scriptUri,
  serverFor,
  sorted,
  sqlRows,
  unitsOf,
} from './workaroundScripts';

const SCRIPT = 'read-modifications';
const PROGRAM = '/SDF/RC_START_CHECK';
const REQUEST_NUMBER = 'K900503';

/** An object's modifications as `type|name|changes|notes`. */
type Summary = string;

interface Expected {
  readonly request: string;
  /** SMODILOG's objects of the program and its includes. */
  readonly ofProgram: readonly Summary[];
  /** SMODILOG's objects of the request. */
  readonly ofRequest: readonly Summary[];
}

let expected: Promise<Expected> | undefined;

/** SMODILOG's rows grouped by object: changes, and note corrections apart. */
function summariesOf(
  rows: readonly Readonly<Record<string, string | null>>[],
): Summary[] {
  const by = new Map<string, { changes: number; notes: number }>();
  for (const row of rows) {
    const key = `${col(row, 'OBJ_TYPE')}|${col(row, 'OBJ_NAME')}`;
    const counts = by.get(key) ?? { changes: 0, notes: 0 };
    if (col(row, 'OPERATION') === 'NOTE') counts.notes += 1;
    else counts.changes += 1;
    by.set(key, counts);
  }
  return sorted(
    [...by].map(([key, { changes, notes }]) => `${key}|${changes}|${notes}`),
  );
}

function expectedOn(core: ScriptServer): Promise<Expected> {
  expected ??= (async () => {
    const requests = await sqlRows(
      core,
      `SELECT trkorr FROM e070 WHERE trkorr LIKE '%${REQUEST_NUMBER}'`,
    );
    assert.equal(requests.length, 1, JSON.stringify(requests));
    const request = col(requests[0], 'TRKORR');
    const ofProgram = summariesOf(
      await sqlRows(
        core,
        `SELECT obj_type, obj_name, operation FROM smodilog WHERE obj_name = '${PROGRAM}' OR main_prog = '${PROGRAM}'`,
      ),
    );
    const ofRequest = summariesOf(
      await sqlRows(
        core,
        `SELECT obj_type, obj_name, operation FROM smodilog WHERE trkorr = '${request}'`,
      ),
    );
    assert.ok(ofProgram.length > 0, 'SMODILOG logs nothing of the program');
    assert.ok(ofRequest.length > 0, 'SMODILOG logs nothing of the request');
    return { request, ofProgram, ofRequest };
  })();
  return expected;
}

function readFacts(): Promise<Expected> {
  if (expected === undefined) {
    throw new Error('the core group read no facts: it did not run');
  }
  return expected;
}

/** An answered object as `type|name|changes|notes`. */
function summaryOf(unit: unknown): Summary {
  const changes = member(unit, 'changes');
  assert.ok(Array.isArray(changes), JSON.stringify(unit));
  return `${String(member(unit, 'object_type'))}|${String(member(unit, 'object'))}|${changes.length}|${String(member(unit, 'note_corrections'))}`;
}

/** Whether the script's input schema says `anyOf` (both may be given) or `oneOf`. */
function schemaCombines(): 'anyOf' | 'oneOf' {
  const source = readFileSync(
    path.join(
      repositoryRoot(__dirname),
      'script-library/scripts/workaround/core/read-modifications.js',
    ),
    'utf8',
  );
  const input = source.slice(
    source.indexOf('@input'),
    source.indexOf('@output'),
  );
  return input.includes('"oneOf"') ? 'oneOf' : 'anyOf';
}

const answers = new Map<string, unknown[]>();

function cases(
  binary: Binary,
  facts: (started: ScriptServer) => Promise<Expected>,
): void {
  const server = serverFor(binary, ROUTE_FLAGS.sql);
  const byObject = once(async () => {
    const started = server();
    if (started === undefined) return undefined;
    const want = await facts(started);
    const result = await finished(started, SCRIPT, { objects: [PROGRAM] });
    return { result, units: await unitsOf(started, result, 'objects'), want };
  });
  const byRequest = once(async () => {
    const started = server();
    if (started === undefined) return undefined;
    const want = await facts(started);
    const result = await finished(started, SCRIPT, {
      requests: [want.request],
    });
    return { result, units: await unitsOf(started, result, 'objects'), want };
  });

  it(`${binary}: the program's objects, changes and note corrections are SMODILOG's`, async () => {
    const ran = await byObject();
    if (ran === undefined) return;
    answers.set(`${binary} objects`, ran.units);
    assert.deepEqual(sorted(ran.units.map(summaryOf)), ran.want.ofProgram);
  });

  it(`${binary}: the request's objects are SMODILOG's, each change by that request`, async () => {
    const ran = await byRequest();
    if (ran === undefined) return;
    answers.set(`${binary} requests`, ran.units);
    assert.deepEqual(sorted(ran.units.map(summaryOf)), ran.want.ofRequest);
    for (const unit of ran.units) {
      const changes = member(unit, 'changes') as unknown[];
      for (const change of changes) {
        assert.equal(member(change, 'request'), ran.want.request);
      }
    }
  });

  it(`${binary}: objects and requests together, as the input schema says`, async () => {
    const started = server();
    if (started === undefined) return;
    const want = await facts(started);
    const args = { objects: [PROGRAM], requests: [want.request] };
    if (schemaCombines() === 'oneOf') {
      const [tool, runArgs] = scriptCall(binary, {
        script_uri: scriptUri(SCRIPT),
        args,
      });
      const run = oneRun(
        binary,
        JSON.parse((await call(started, tool, runArgs)).text),
      );
      assert.equal(member(run, 'state'), 'failed', JSON.stringify(run));
      return;
    }
    const result = await finished(started, SCRIPT, args);
    const units = await unitsOf(started, result, 'objects');
    assert.deepEqual(
      sorted(units.map(summaryOf)),
      sorted(new Set([...want.ofProgram, ...want.ofRequest])),
    );
  });

  it(`${binary}: the small answers carry their objects inline`, async () => {
    const program = await byObject();
    const request = await byRequest();
    if (program === undefined || request === undefined) return;
    assertCarriedInline(program.result, 'objects', program.units);
    assertCarriedInline(request.result, 'objects', request.units);
  });

  if (binary === 'compact') {
    it('compact: the same objects as core', async () => {
      const program = await byObject();
      const request = await byRequest();
      if (program === undefined || request === undefined) return;
      const coreObjects = answers.get('core objects');
      const coreRequests = answers.get('core requests');
      assert.ok(coreObjects !== undefined && coreRequests !== undefined);
      assert.deepEqual(masked(program.units), masked(coreObjects));
      assert.deepEqual(masked(request.units), masked(coreRequests));
    });
  }
}

/** Without the SQL read: the library script is not served; its text run as one's own names what it needs. */
function withoutSql(binary: Binary): void {
  const server = serverFor(binary, ROUTE_FLAGS.adt);
  it(`${binary}, without --enable-data-tools: the answer says the SQL read is needed`, async () => {
    const started = server();
    if (started === undefined) return;
    const args = { objects: [PROGRAM] };
    const shipped = await call(
      started,
      ...scriptCall(binary, { script_uri: scriptUri(SCRIPT), args }),
    );
    assert.ok(shipped.isError, `the library script ran: ${shipped.text}`);
    const answer = await call(
      started,
      ...scriptCall(binary, {
        script: scriptText(binary, SCRIPT),
        args,
      }),
    );
    assert.ok(
      answer.text.includes('--enable-data-tools'),
      `the answer does not say what is needed: ${answer.text.slice(0, 2000)}`,
    );
  });
}

liveSuite(
  ['onprem'],
  'read-modifications: the modification log of objects and requests',
  () => {
    describe('core, route sql', () => cases('core', expectedOn));
    describe('compact, route sql', () => cases('compact', readFacts));
    describe('core, no route served', () => withoutSql('core'));
    describe('compact, no route served', () => withoutSql('compact'));
  },
);
