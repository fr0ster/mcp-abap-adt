/**
 * The ATC library scripts, live, on premise, run by the stdio binaries of
 * core and compact:
 *
 * - `workaround/read-atc-setup`: the default check variant and its checks by
 *   ADT, the configuration by the SQL read with SAP's words for its values,
 *   the same variant by both; without the SQL read, what is unread first;
 * - `development/create-check-variant`: the plan with nothing written; a
 *   variant of the run's own in `$TMP` created, given its checks and active;
 *   its name refused the second time; a copy of it planned with the value
 *   that differs from the default; a classic variant SAP delivers
 *   (`SAP_CP_READINESS_INTERNAL`) planned with its values named as not taken;
 * - `workaround/atc-variant-usage`: the default variant named by its
 *   configuration, the run's own used by nothing.
 *
 * Writes the run's own check variants alone, deleted on a confirmed create.
 * No ATC setting is written by anything here.
 *
 * **What is covered.** No coverage key: every call goes to the launched
 * child directly.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, describe, it } from 'node:test';
import {
  deleteRecorded,
  liveSuite,
  recordCreated,
  throughServer,
} from '../helpers/live';
import { member, ownPackage } from './ownObjects';
import {
  answered,
  type Binary,
  call,
  finished,
  once,
  oneRun,
  ROUTE_FLAGS,
  resource,
  type ScriptServer,
  scriptCall,
  serverFor,
} from './workaroundScripts';

const PATTERN = 'CI_SEARCH_ABAP_PATTERN';
const FINDS_FUNCTIONS = [
  {
    check: PATTERN,
    parameters: [{ name: 'StatementPattern', value: ['FUNCTION *'] }],
  },
];

/** The answer of a `{ summary, data }` script, its data read back where the run stored it. */
async function whole(started: ScriptServer, name: string, args = {}) {
  const result = await finished(started, name, args);
  const stored = member(result, 'data_stored');
  const at = Array.isArray(stored) ? member(stored[0], 'uri') : undefined;
  const data =
    at === undefined ? member(result, 'data') : await resource(started, at);
  return { summary: member(result, 'summary'), data };
}

/** The run document of `create-check-variant`. */
async function creating(started: ScriptServer, args: Record<string, unknown>) {
  const [tool, runArgs] = scriptCall(started.binary, {
    script_uri: 'mcp-abap://library/development/create-check-variant.js',
    args,
  });
  const run = oneRun(
    started.binary,
    answered(tool, await call(started, tool, runArgs)),
  );
  return {
    state: member(run, 'state'),
    result: member(run, 'result'),
    text: JSON.stringify(run),
  };
}

function cases(binary: Binary): void {
  const server = serverFor(binary, ROUTE_FLAGS.sql);
  const name = `ZMCP_CHKV_${randomBytes(3).toString('hex').toUpperCase()}`;
  const wanted = {
    name,
    package: ownPackage(),
    description: 'MCP check variant of a script',
  };
  let created = false;

  /** `create-check-variant` finished, its answer. */
  const planOf = async (
    started: ScriptServer,
    args: Record<string, unknown>,
  ) => {
    const run = await creating(started, args);
    assert.equal(run.state, 'finished', run.text.slice(0, 2000));
    return run.result;
  };

  const setup = once(async () => {
    const started = server();
    if (started === undefined) return undefined;
    return await whole(started, 'read-atc-setup');
  });

  it(`${binary}: read-atc-setup: ADT and the tables name one default variant, the settings in SAP's words`, async () => {
    const read = await setup();
    if (read === undefined) return;
    console.log(`[atc scripts] setup: ${JSON.stringify(read.summary)}`);
    assert.equal(member(read.summary, 'unread'), undefined);
    assert.deepEqual(member(read.summary, 'routes'), ['adt', 'sql']);
    const variant = member(read.summary, 'system_variant');
    const configurations = member(read.summary, 'configurations');
    assert.ok(Array.isArray(configurations) && configurations.length > 0);
    assert.ok(
      configurations.some((each) => member(each, 'check_variant') === variant),
      JSON.stringify(configurations),
    );
    assert.equal(
      typeof member(member(configurations[0], 'blocks_release'), 'means'),
      'string',
    );
    for (const each of configurations) {
      assert.match(
        String(member(each, 'checked_at_release')),
        /a correction transport \(attribute SAPCORR\)/,
      );
    }
    const checks = member(read.data, 'checks');
    assert.ok(Array.isArray(checks) && checks.length > 0);
  });

  it(`${binary}: create-check-variant: the plan, then the variant, active; its name is refused after that`, async () => {
    const started = server();
    if (started === undefined) return;
    const planned = await planOf(started, {
      ...wanted,
      checks: FINDS_FUNCTIONS,
    });
    assert.equal(member(planned, 'written'), false);
    assert.deepEqual(member(planned, 'checks'), FINDS_FUNCTIONS);

    const written = await creating(started, {
      ...wanted,
      checks: FINDS_FUNCTIONS,
      write: true,
    });
    // The script says so itself where the create went through and a later step failed.
    created =
      written.state === 'finished' ||
      written.text.includes(`${name} was created`);
    if (created)
      recordCreated('DeleteCheckVariant', { check_variant_name: name });
    console.log(`[atc scripts] ${name}: ${written.text.slice(0, 1500)}`);
    assert.equal(written.state, 'finished', written.text);
    assert.equal(member(written.result, 'written'), true);
    assert.equal(member(written.result, 'version'), 'active');
    assert.equal(member(written.result, 'missing'), undefined);

    const again = await creating(started, {
      ...wanted,
      checks: FINDS_FUNCTIONS,
      write: true,
    });
    assert.notEqual(again.state, 'finished');
    assert.ok(again.text.includes(`${name} exists`), again.text);
  });

  it(`${binary}: create-check-variant: a copy's plan, of the run's own and of a classic variant`, async () => {
    const started = server();
    if (started === undefined || !created) return;
    const other = { ...wanted, name: `${name}_C` };
    const own = await planOf(started, { ...other, copy_from: name });
    assert.equal(member(own, 'not_taken'), undefined);
    assert.deepEqual(member(own, 'checks'), FINDS_FUNCTIONS);

    const classic = await planOf(started, {
      ...other,
      copy_from: 'SAP_CP_READINESS_INTERNAL',
    });
    const checks = member(classic, 'checks');
    const left = member(classic, 'not_taken');
    console.log(
      `[atc scripts] classic copy: ${JSON.stringify(checks)}; not taken: ${JSON.stringify(left).slice(0, 1500)}`,
    );
    assert.ok(Array.isArray(checks) && checks.length > 0);
    assert.ok(checks.every((each) => member(each, 'parameters') === undefined));
    assert.ok(Array.isArray(left) && left.length > 0);
  });

  it(`${binary}: atc-variant-usage: the default variant by its configuration, the run's own by nothing`, async () => {
    const started = server();
    const read = await setup();
    if (started === undefined || read === undefined) return;
    const used = await whole(started, 'atc-variant-usage', {
      variant: member(read.summary, 'system_variant'),
    });
    console.log(`[atc scripts] usage: ${JSON.stringify(used.summary)}`);
    assert.equal(member(used.summary, 'unread'), undefined);
    assert.deepEqual(member(used.summary, 'routes'), ['sql']);
    const named = member(used.summary, 'configurations');
    assert.ok(Array.isArray(named) && named.length > 0);

    const own = await whole(started, 'atc-variant-usage', { variant: name });
    assert.deepEqual(own.summary, {
      routes: ['sql'],
      variant: name,
      configurations: [],
      run_series: 0,
      results: { count: 0, users: 0 },
      worklists: { count: 0 },
      inspections: 0,
      stands_for: [],
    });
  });
}

liveSuite(['onprem'], 'The ATC library scripts, live', () => {
  // The binaries are closed by then: the variants are deleted by the suite's
  // own server, so before its own end (the hooks run in this order).
  after(deleteRecorded);
  throughServer();
  describe('core', () => cases('core'));
  describe('compact', () => cases('compact'));

  describe('core without the SQL read', () => {
    const server = serverFor('core', ROUTE_FLAGS.adt);
    it('read-atc-setup: what the tables hold is unread, said first', async () => {
      const started = server();
      if (started === undefined) return;
      const { summary } = await whole(started, 'read-atc-setup');
      assert.equal(Object.keys(Object(summary))[0], 'unread');
      assert.deepEqual(member(summary, 'routes'), ['adt']);
      assert.equal(typeof member(summary, 'system_variant'), 'string');
    });
  });
});
