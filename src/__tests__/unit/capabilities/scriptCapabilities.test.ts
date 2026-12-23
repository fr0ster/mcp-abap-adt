/**
 * A script run sees the capability map of the system its starting call
 * reaches: the start the run sends its child carries it as
 * `mcp.capabilities()` answers it (each capability's reading, a served
 * one's types), and every capability `unknown` where no discovery was
 * adopted for that system.
 *
 * Runs in the unit suite on the run harness's fake children; nothing leaves
 * the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { AdtHeaderPairs } from '../../../lib/adtHeaders/AdtHeaderPairs';
import {
  CAPABILITY_NAMES,
  capabilitiesJson,
  capabilityMap,
  UNKNOWN_CAPABILITIES,
} from '../../../lib/capabilities/capabilityMap';
import { fullToolSet, registryOf } from '../../../lib/toolSet';
import { TestMcpServer } from '../../helpers/TestMcpServer';
import { clientOf } from '../backgroundRuns/harness';
import { sapConnection, stand, until } from '../scriptRuns/runHarness';

afterEach(resetProcessLatchForTests);

const URL = 'https://capability-stand.invalid';

/** The `capabilities` of the start a run sent, the run's server built on `pairs`. */
async function startedCapabilities(pairs: AdtHeaderPairs): Promise<unknown> {
  const s = stand();
  const connection = Object.assign(sapConnection('starting', 'SAP_USER'), {
    getBaseUrl: async () => URL,
  });
  const client = await clientOf(
    new TestMcpServer({
      connection,
      freshConnection: async () => sapConnection('run', 'SAP_USER'),
      systemType: 'onprem',
      handlersRegistry: registryOf(fullToolSet, 'stdio', { dataTools: false }),
      scriptRuns: { owner: s.owner, tools: 'full', scope: 'all' },
      adtHeaderPairs: pairs,
    }),
  );
  const answer = client.call('RunScript', { script: 'return 1', wait: false });
  await until(() => s.runner.children.length === 1);
  const child = s.runner.children[0];
  assert.ok(child !== undefined);
  child.ready();
  await answer;
  const sent = child.sent.find((message) => message.type === 'start');
  assert.ok(sent?.type === 'start');
  child.done(0);
  return sent.capabilities;
}

describe('a script run sees the map', () => {
  it("the system's adopted discovery: its map, as mcp.capabilities() answers it", async () => {
    const pairs = new AdtHeaderPairs();
    const discovery = {
      accepts: new Map([['/sap/bc/adt/datapreview/freestyle', ['text/plain']]]),
      workspaces: new Set(['Data Preview', 'Classes and Interfaces']),
      templates: new Map(),
    };
    pairs.adopt(JSON.stringify(['http', URL, '']), discovery);
    const told = await startedCapabilities(pairs);
    assert.deepEqual(told, capabilitiesJson(capabilityMap(discovery)));
    assert.deepEqual(
      (told as Record<string, unknown>)['datapreview/freestyle'],
      { state: 'served', accepts: ['text/plain'], parameters: [] },
    );
    assert.deepEqual((told as Record<string, unknown>)['oo/classrun'], {
      state: 'not-served',
    });
  });

  it('no discovery adopted: every capability unknown', async () => {
    const told = await startedCapabilities(new AdtHeaderPairs());
    assert.deepEqual(told, capabilitiesJson(UNKNOWN_CAPABILITIES));
    assert.equal(Object.keys(told as object).length, CAPABILITY_NAMES.length);
  });
});
