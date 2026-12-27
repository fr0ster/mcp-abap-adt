/**
 * A script run's own read envelopes (core) and communication batches
 * (compact): the owner classes a server instance holds, one set per run. What
 * a run opens is reached by no other run and not by the model's session;
 * recording sends nothing and opens no session; an envelope goes out on the
 * session key of its execute call, several side by side on different keys;
 * compact's mode is one key's; what is open when the run ends is let go with
 * nothing sent; refusals are in the words the model gets.
 *
 * Runs in the unit suite: real instances of the shipped sets, their run's
 * context built from the instance's own snapshot, connections that answer an
 * envelope part by part; nothing leaves the process.
 */
process.env.SAP_SYSTEM_TYPE = 'onprem';

import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { compactToolSets } from '../../../../compact/src/launcher';
import { ALLOWED } from '../../../lib/access/accessChecks';
import { parseTableEntry } from '../../../lib/access/accessLists';
import { listedAccessChecks } from '../../../lib/access/listedAccessChecks';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { fullToolSet } from '../../../lib/toolSet';
import { type Fake, runWorld as world } from '../../helpers/runWorld';
import { tinyToolSet } from '../../helpers/tinySets';
import { deferred, until } from './runHarness';

afterEach(() => {
  mock.restoreAll();
  resetProcessLatchForTests();
});

type Run = Awaited<ReturnType<Awaited<ReturnType<typeof world>>['run']>>;

async function created(run: Run): Promise<string> {
  const answer = await run.call('CreateReadEnvelope');
  assert.equal(answer.isError, false, answer.text);
  const read = JSON.parse(answer.text);
  assert.deepEqual(Object.keys(read), ['envelope_handle']);
  return read.envelope_handle;
}

const sent = (fresh: readonly Fake[]) =>
  fresh.map((fake) => fake.envelopes.length);
const reads = (fake: Fake | undefined) =>
  fake?.directs.filter((request) => !request.url.includes('systeminformation'))
    .length;

describe("a run's read envelopes", () => {
  it('records reads made on any key, sends nothing and opens no session; the execute sends them in one request on its own key', async () => {
    const w = await world(fullToolSet);
    const run = await w.run();
    const envelope_handle = await created(run);
    const names = ['ZCL_A', 'ZCL_B', 'ZCL_C'];
    const recorded = await Promise.all(
      names.map((class_name, key) =>
        run.call('GetClass', { class_name, envelope_handle }, key),
      ),
    );
    assert.deepEqual(
      recorded.map((answer) => JSON.parse(answer.text)),
      [1, 2, 3].map((number) => ({ envelope_handle, number })),
    );
    // The run's main connection alone, and nothing on it.
    assert.equal(w.fresh.length, 1);
    assert.deepEqual(sent(w.fresh), [0]);
    assert.equal(reads(w.fresh[0]), 0);
    const listed = JSON.parse((await run.call('ListReadEnvelopes')).text);
    assert.deepEqual(listed, [{ envelope_handle, recorded: 3 }]);

    const answer = await run.call(
      'ExecuteReadEnvelope',
      { envelope_handle },
      2,
    );
    assert.equal(answer.isError, false, answer.text);
    assert.deepEqual(sent(w.fresh), [0, 1]);
    assert.equal(w.fresh[1]?.envelopes[0]?.parts.length, 3);
    for (const name of names) {
      assert.ok(answer.text.includes(name.toLowerCase()), answer.text);
    }
    await run.dispose();
  });

  it('sends several side by side, each on the session of its execute call', async () => {
    const gate = deferred();
    const w = await world(fullToolSet, { gate: gate.promise });
    const run = await w.run();
    const handles = [await created(run), await created(run)];
    for (const [at, envelope_handle] of handles.entries()) {
      await run.call('GetClass', { class_name: `ZCL_${at}`, envelope_handle });
    }
    const executed = handles.map((envelope_handle, key) =>
      run.call('ExecuteReadEnvelope', { envelope_handle }, key),
    );
    // Both out before either is answered.
    await until(() => sent(w.fresh).join() === '1,1');
    gate.resolve();
    for (const answer of await Promise.all(executed)) {
      assert.equal(answer.isError, false, answer.text);
    }
    await run.dispose();
  });

  it("is reached by its run alone: not another run, not the model's session", async () => {
    const w = await world(fullToolSet);
    const run = await w.run();
    const other = await w.run();
    const envelope_handle = await created(run);
    assert.equal(w.envelopes.size(), 0);
    assert.equal((await other.call('ListReadEnvelopes')).text, '[]');
    const unknown = 'A'.repeat(32);
    for (const [tool, args] of [
      ['GetClass', { class_name: 'ZCL_A' }],
      ['ExecuteReadEnvelope', {}],
      ['DiscardReadEnvelope', {}],
    ] as const) {
      const theirs = await other.call(tool, { ...args, envelope_handle });
      const none = await other.call(tool, {
        ...args,
        envelope_handle: unknown,
      });
      assert.equal(theirs.isError, true, tool);
      assert.equal(theirs.text, none.text, tool);
      assert.equal(JSON.parse(theirs.text).error, 'envelope_unavailable');
    }
    // It is still its run's.
    const listed = JSON.parse((await run.call('ListReadEnvelopes')).text);
    assert.deepEqual(listed, [{ envelope_handle, recorded: 0 }]);
    await run.dispose();
    await other.dispose();
  });

  it('is let go when the run ends, nothing sent', async () => {
    const w = await world(fullToolSet);
    const run = await w.run();
    const envelope_handle = await created(run);
    await run.call('GetClass', { class_name: 'ZCL_A', envelope_handle });
    await run.dispose();
    assert.equal((await run.call('ListReadEnvelopes')).text, '[]');
    assert.deepEqual(sent(w.fresh), [0]);
    assert.equal(reads(w.fresh[0]), 0);
  });

  it("holds to the host's limit, each run by itself", async () => {
    const w = await world(fullToolSet, { openEnvelopes: 1 });
    const run = await w.run();
    await created(run);
    const over = await run.call('CreateReadEnvelope');
    assert.equal(over.isError, true);
    assert.equal(JSON.parse(over.text).error, 'envelope_limit');
    const other = await w.run();
    await created(other);
    await run.dispose();
    await other.dispose();
  });

  it('refuses a call an envelope does not record, nothing sent', async () => {
    const w = await world(fullToolSet);
    const run = await w.run();
    const envelope_handle = await created(run);
    const answer = await run.call('GetFunctionModule', {
      function_group_name: 'ZGROUP',
      function_module_name: 'Z_MODULE',
      envelope_handle,
    });
    assert.equal(answer.isError, true);
    assert.equal(JSON.parse(answer.text).error, 'envelope_not_recordable');
    assert.equal(reads(w.fresh[0]), 0);
    await run.dispose();
  });

  it('a stop while one request of an executed envelope is out: the rest of it is not sent', async () => {
    const gate = deferred();
    const w = await world(fullToolSet, {
      gate: gate.promise,
      partsPerEnvelope: 1,
    });
    const run = await w.run();
    const envelope_handle = await created(run);
    for (const class_name of ['ZCL_A', 'ZCL_B', 'ZCL_C']) {
      await run.call('GetClass', { class_name, envelope_handle });
    }
    const stop = new AbortController();
    const executed = run.call(
      'ExecuteReadEnvelope',
      { envelope_handle },
      0,
      stop.signal,
    );
    await until(() => sent(w.fresh).join() === '1');
    stop.abort();
    gate.resolve();
    const answer = await executed;
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(sent(w.fresh), [1]);
    assert.ok(answer.text.includes('cancelled'), answer.text);
    await run.dispose();
  });

  it('a recorded read opens no session for an access check that reads nothing', async () => {
    const w = await world(fullToolSet, {
      dataTools: true,
      accessChecks: listedAccessChecks({
        deniedTables: [parseTableEntry('MARC', 'test')],
      }),
    });
    const run = await w.run();
    const envelope_handle = await created(run);
    const answer = await run.call(
      'GetSqlQuery',
      { sql_query: 'SELECT mandt FROM t000', row_number: 1, envelope_handle },
      1,
    );
    assert.equal(JSON.parse(answer.text).number, 1, answer.text);
    assert.equal(w.fresh.length, 1);
    await run.dispose();
  });

  it('an access check that reads a package reads it on the session of the recorded call’s key', async () => {
    const asked: string[] = [];
    const w = await world(fullToolSet, {
      dataTools: true,
      accessChecks: {
        check: async (_call, sap) => {
          asked.push('ZPKG');
          await sap.superPackageOf('ZPKG').catch(() => undefined);
          return ALLOWED;
        },
      },
    });
    const run = await w.run();
    const envelope_handle = await created(run);
    const answer = await run.call(
      'GetSqlQuery',
      { sql_query: 'SELECT mandt FROM t000', row_number: 1, envelope_handle },
      1,
    );
    assert.equal(JSON.parse(answer.text).number, 1, answer.text);
    assert.deepEqual(asked, ['ZPKG']);
    assert.equal(w.fresh.length, 2);
    // The read went on key 1's session, none on the main one.
    assert.deepEqual([reads(w.fresh[0]), reads(w.fresh[1])], [0, 1]);
    assert.deepEqual(sent(w.fresh), [0, 0]);
    await run.dispose();
  });

  it('is refused where the host gave no owner, in the words the model gets', async () => {
    const w = await world(fullToolSet, { noOwners: true });
    const run = await w.run();
    const answer = await run.call('CreateReadEnvelope');
    assert.equal(answer.isError, true);
    assert.equal(JSON.parse(answer.text).error, 'envelopes_unavailable');
    await run.dispose();
  });

  it("is in a script's view under tiny, whose model is served none", async () => {
    const { snapshot } = await world(tinyToolSet);
    for (const tool of [
      'CreateReadEnvelope',
      'ExecuteReadEnvelope',
      'DiscardReadEnvelope',
      'ListReadEnvelopes',
    ]) {
      assert.ok(snapshot.tools.has(tool), tool);
    }
    assert.ok(
      'envelope_handle' in
        (snapshot.tools.get('GetClass')?.inputSchema.shape ?? {}),
    );
  });
});

describe("a run's communication batch", () => {
  const compact = compactToolSets.rw;
  const classOf = (object_name: string) => ({
    object_type: 'CLASS',
    object_name,
    part: 'source',
  });

  it('is the mode of one session key: the calls on that key are recorded, the others go on as they were', async () => {
    const w = await world(compact);
    const run = await w.run();
    const begun = await run.call('HandlerBatch', { action: 'begin' }, 1);
    assert.deepEqual(JSON.parse(begun.text), { batch: 'on' });
    const recorded = await run.call('HandlerRead', classOf('ZCL_A'), 1);
    // Recorded: the answer is empty, read by its number after the end.
    assert.equal(recorded.isError, false, recorded.text);
    assert.equal(recorded.text, '');
    const read = await run.call('HandlerRead', classOf('ZCL_B'), 0);
    assert.ok(read.text.includes('zcl_b'), read.text);
    assert.deepEqual(sent(w.fresh), [0, 0]);
    assert.equal(reads(w.fresh[1]), 0);
    // The model's own mode is off.
    assert.equal(w.batch.mode(), 'off');

    // Another key has no batch to end.
    assert.equal(
      (await run.call('HandlerBatch', { action: 'end' }, 0)).isError,
      true,
    );
    const ended = await run.call('HandlerBatch', { action: 'end' }, 1);
    assert.equal(ended.isError, false, ended.text);
    assert.deepEqual(sent(w.fresh), [0, 1]);
    const answers = await run.call(
      'HandlerBatch',
      { action: 'answers', numbers: [1] },
      1,
    );
    assert.ok(answers.text.includes('zcl_a'), answers.text);
    await run.dispose();
  });

  it('records a write as it does for the model, under what the script may call', async () => {
    const w = await world(compact, { denied: ['HandlerWrite.delete'] });
    const run = await w.run();
    await run.call('HandlerBatch', { action: 'begin' });
    const locked = await run.call('HandlerWrite', {
      action: 'lock',
      object_type: 'CLASS',
      object_name: 'ZCL_A',
    });
    assert.equal(locked.isError, false, locked.text);
    assert.equal(locked.text, '');
    const denied = await run.call('HandlerWrite', {
      action: 'delete',
      object_type: 'CLASS',
      object_name: 'ZCL_A',
    });
    assert.equal(denied.isError, true);
    assert.deepEqual(sent(w.fresh), [0]);
    await run.dispose();
  });

  it('is let go when the run ends, nothing sent', async () => {
    const w = await world(compact);
    const run = await w.run();
    await run.call('HandlerBatch', { action: 'begin' });
    await run.call('HandlerRead', classOf('ZCL_A'));
    await run.dispose();
    const ended = await run.call('HandlerBatch', { action: 'end' });
    assert.equal(ended.isError, true, ended.text);
    assert.deepEqual(sent(w.fresh), [0]);
    assert.equal(reads(w.fresh[0]), 0);
  });
});
