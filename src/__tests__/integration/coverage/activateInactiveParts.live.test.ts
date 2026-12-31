/**
 * `development/activate-inactive-parts`, live, on premise, run by the stdio
 * binaries of core and compact on a class of the run's own in `$TMP`: its
 * methods and its macros changed and left inactive are activated together,
 * and a second run finds nothing; a method with an error is SAP's refusal,
 * the class still inactive.
 *
 * The class is created only on a free name and deleted on a confirmed
 * create.
 *
 * **What is covered.** No coverage key: every call goes to the launched
 * child directly, or through `livePrepare`.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, describe, it } from 'node:test';
import {
  deleteRecorded,
  expectNameFree,
  livePrepare,
  liveSuite,
  recordCreated,
} from '../helpers/live';
import { member, ownPackage, succeeded } from './ownObjects';
import {
  answered,
  type Binary,
  call,
  oneRun,
  ROUTE_FLAGS,
  type ScriptServer,
  scriptCall,
  serverFor,
} from './workaroundScripts';

/** The script's answer for `name`, a class. */
async function activating(started: ScriptServer, name: string) {
  const [tool, runArgs] = scriptCall(started.binary, {
    script_uri: 'mcp-abap://library/development/activate-inactive-parts.js',
    args: { type: 'CLAS', name },
  });
  const run = oneRun(
    started.binary,
    answered(tool, await call(started, tool, runArgs)),
  );
  assert.equal(member(run, 'state'), 'finished', JSON.stringify(run));
  const result = member(run, 'result');
  console.log(
    `[activate parts] ${started.binary}: ${JSON.stringify(result).slice(0, 1500)}`,
  );
  assert.deepEqual(member(result, 'routes'), ['adt']);
  return result;
}

/** The names of the parts under `field`. */
function namesOf(result: unknown, field: string): string[] {
  const parts = member(result, field);
  return Array.isArray(parts)
    ? parts.map((each) => String(member(each, 'name')))
    : [];
}

function cases(binary: Binary): void {
  const server = serverFor(binary, ROUTE_FLAGS.adt);
  const name = `ZCL_MCP_AP${randomBytes(3).toString('hex').toUpperCase()}`;
  const prepared = async (tool: string, args: Record<string, unknown>) =>
    succeeded(tool, await livePrepare(tool, { class_name: name, ...args }));
  /** The class's source with its two methods' variables of `type`, left inactive. */
  const change = (type: string) =>
    prepared('UpdateClass', {
      source_code: [
        `CLASS ${name.toLowerCase()} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
        '  PUBLIC SECTION.',
        '    METHODS first.',
        '    METHODS second.',
        'ENDCLASS.',
        `CLASS ${name.toLowerCase()} IMPLEMENTATION.`,
        '  METHOD first.',
        `    DATA lv_first TYPE ${type}.`,
        '  ENDMETHOD.',
        '  METHOD second.',
        `    DATA lv_second TYPE ${type}.`,
        '  ENDMETHOD.',
        'ENDCLASS.',
        '',
      ].join('\n'),
      activate: false,
    });

  it(`${binary}: everything inactive of a class in one activation; a second run finds nothing; an error is SAP's refusal`, async () => {
    const started = server();
    if (started === undefined) return;
    await expectNameFree({ tool: 'GetClass', args: { class_name: name } });
    await prepared('CreateClass', {
      package_name: ownPackage(),
      description: 'MCP activate inactive parts',
    });
    recordCreated('DeleteClass', { class_name: name });
    await change('i');
    await prepared('UpdateLocalMacros', {
      macros_code: 'DEFINE mcp_nothing.\nEND-OF-DEFINITION.\n',
    });

    const first = await activating(started, name);
    assert.equal(member(first, 'refused'), undefined);
    assert.equal(member(first, 'still_inactive'), undefined);
    const parts = namesOf(first, 'activated');
    for (const part of ['FIRST', 'SECOND', name]) {
      assert.ok(parts.includes(part), JSON.stringify(first));
    }

    const second = await activating(started, name);
    assert.deepEqual(member(second, 'activated'), []);
    assert.equal(typeof member(second, 'note'), 'string');

    const none = `zz_no_type_${randomBytes(2).toString('hex')}`;
    await change(none);
    const refused = await activating(started, name);
    assert.equal(typeof member(refused, 'refused'), 'string');
    assert.ok(
      JSON.stringify(member(refused, 'messages')).toLowerCase().includes(none),
    );
    assert.ok(namesOf(refused, 'still_inactive').includes('FIRST'));
  });
}

liveSuite(['onprem'], 'Everything inactive of one object activated', () => {
  after(deleteRecorded);
  describe('core', () => cases('core'));
  describe('compact', () => cases('compact'));
});
