import assert from 'node:assert/strict';
import { afterEach, it } from 'node:test';
import { MemoryResourceStore } from '../../../../server-runtime/src/resourceStore';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import {
  capabilitiesJson,
  UNKNOWN_CAPABILITIES,
} from '../../../lib/capabilities/capabilityMap';
import { fullToolSet, registryOf } from '../../../lib/toolSet';
import { TestMcpServer } from '../../helpers/TestMcpServer';
import { clientOf } from '../backgroundRuns/harness';
import { sapConnection, stand, until } from './runHarness';

/** What a start tells `mcp.capabilities()` where no discovery was adopted. */
const NO_CAPABILITIES = capabilitiesJson(UNKNOWN_CAPABILITIES);

afterEach(resetProcessLatchForTests);

const script = 'return 42';

it('shares resource tools with the script and runs a saved script by URI', async () => {
  const s = stand();
  const owner = Object.assign(s.owner, {
    resources: new MemoryResourceStore(),
  });
  const open = async (user: string, denied: string[] = []) =>
    clientOf(
      new TestMcpServer({
        connection: sapConnection('starting', 'SAP_USER'),
        freshConnection: async () => sapConnection('run', 'SAP_USER'),
        systemType: 'onprem',
        scriptRunPrincipal: user,
        handlersRegistry: registryOf(
          fullToolSet,
          'stdio',
          { dataTools: false },
          denied.map((rule) => parseDeniedEntry(rule, 'test')),
        ),
        scriptRuns: { owner, tools: 'full', scope: 'all' },
      }),
    );
  const alice = await open('ALICE');
  const bob = await open('BOB');
  const denied = await open('ALICE', ['ReadResource']);
  try {
    const write = await alice.call('WriteResource', {
      kind: 'script',
      text: script,
    });
    assert.equal(write.isError, false);
    const uri = write.payload.uri;
    assert.equal(typeof uri, 'string');
    assert.equal('text' in write.payload, false);
    const read = await alice.call('ReadResource', { uri });
    assert.equal(read.payload.text, script);
    assert.equal(
      (await bob.call('ReadResource', { uri })).payload.error,
      'resource_not_available',
    );
    assert.equal(
      (await bob.call('RunScript', { script_uri: uri })).payload.error,
      'resource_not_available',
    );
    assert.equal(
      (await alice.call('RunScript', { script, script_uri: uri })).isError,
      true,
    );
    assert.equal(
      (await denied.call('RunScript', { script_uri: uri })).isError,
      true,
    );
    assert.equal(s.runner.children.length, 0);

    const start = alice.call('RunScript', { script_uri: uri, wait: false });
    await until(() => s.runner.children.length === 1);
    const child = s.runner.children[0];
    assert.ok(child);
    child.ready();
    assert.equal((await start).payload.state, 'running');
    assert.deepEqual(child.sent[0], {
      type: 'start',
      script,
      parallelCalls: 16,
      rfc: { connected: false, modules: [] },
      temporaryObjects: {
        allowed: false,
        package: '',
        prefix: '',
        refused: 'no-permission',
      },
      writes: false,
      capabilities: NO_CAPABILITIES,
    });
    child.call(1, 'ReadResource', { uri });
    await until(() =>
      child.sent.some((m) => m.type === 'answer' && m.id === 1),
    );
    child.call(2, 'WriteResource', { kind: 'transfer', text: 'from script' });
    await until(() =>
      child.sent.some((m) => m.type === 'answer' && m.id === 2),
    );
    assert.ok(
      child.sent.some(
        (m) =>
          m.type === 'answer' &&
          m.id === 1 &&
          JSON.parse(m.result.content[0]?.text ?? '{}').text === script,
      ),
    );
    const answer = child.sent.find((m) => m.type === 'answer' && m.id === 2);
    assert.ok(answer?.type === 'answer' && !answer.result.isError);
    const transfer = JSON.parse(answer.result.content[0]?.text ?? '{}').uri;
    assert.equal(typeof transfer, 'string');
    assert.equal(
      (await alice.call('ReadResource', { uri: transfer })).payload.text,
      'from script',
    );
    assert.equal(
      (await alice.call('RunScript', { script_uri: transfer })).payload.error,
      'resource_kind_mismatch',
    );
    child.done(42);
  } finally {
    await alice.close();
    await bob.close();
    await denied.close();
  }
});

it('a script writes a described resource and finds it in the listing', async () => {
  const s = stand();
  const owner = Object.assign(s.owner, {
    resources: new MemoryResourceStore(),
  });
  const alice = await clientOf(
    new TestMcpServer({
      connection: sapConnection('starting', 'SAP_USER'),
      freshConnection: async () => sapConnection('run', 'SAP_USER'),
      systemType: 'onprem',
      scriptRunPrincipal: 'ALICE',
      handlersRegistry: registryOf(fullToolSet, 'stdio', { dataTools: false }),
      scriptRuns: { owner, tools: 'full', scope: 'all' },
    }),
  );
  const description = 'OBJECT_A / PART_B: the source of one part';
  try {
    const start = alice.call('RunScript', { script, wait: false });
    await until(() => s.runner.children.length === 1);
    const child = s.runner.children[0];
    assert.ok(child);
    child.ready();
    assert.equal((await start).payload.state, 'running');
    const answerOf = async (id: number) => {
      await until(() =>
        child.sent.some((m) => m.type === 'answer' && m.id === id),
      );
      const answer = child.sent.find((m) => m.type === 'answer' && m.id === id);
      assert.ok(answer?.type === 'answer' && !answer.result.isError);
      return JSON.parse(answer.result.content[0]?.text ?? '{}');
    };
    child.call(1, 'WriteResource', { text: 'part', description });
    const written = await answerOf(1);
    assert.equal('description' in written, false);
    child.call(2, 'ListResources', {});
    const listing = await answerOf(2);
    assert.deepEqual(listing, {
      resources: [
        {
          uri: written.uri,
          description,
          kind: 'transfer',
          scope: 'session',
          bytes: 4,
        },
      ],
    });
    child.done(listing);
    const read = await alice.call('ReadResource', { uri: written.uri });
    assert.equal(read.payload.description, description);
  } finally {
    await alice.close();
  }
});
