/**
 * Access-policy parity for the four resource tools (spec §4, §11
 * "Access-policy parity"): under one mixed allow and deny list a direct
 * call, a script's own call and a call stating `background: true` reach the
 * same verdict. The policy: every tool allowed by default, `List*` and
 * `DiscardResource` denied, `ListResources` reopened by name — so
 * `ReadResource`, `WriteResource` and `ListResources` are served and
 * `DiscardResource` is not, on every path.
 *
 * Runs in `npm test` on a fake runner child and a fake connection; nothing
 * leaves the process.
 */

import assert from 'node:assert/strict';
import { afterEach, it } from 'node:test';
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import { standaloneResourceStore } from '../../../../server-runtime/src/resourceStore';
import { EmbeddableMcpServer } from '../../../embeddable/EmbeddableMcpServer';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { readAccessRestrictions } from '../../../lib/config/accessRestrictions';
import { fullToolSet, restrictedStart } from '../../../lib/toolSet';
import { clientOf } from '../backgroundRuns/harness';
import { sapConnection, stand, until } from '../scriptRuns/runHarness';

afterEach(resetProcessLatchForTests);

const POLICY = [
  '--default-action=allow',
  '--deny-actions=List*,DiscardResource,WriteScript',
  '--allow-actions=ListResources',
];

const EXPECTED: Readonly<Record<string, boolean>> = {
  WriteResource: true,
  WriteScript: false,
  ReadResource: true,
  ListResources: true,
  DiscardResource: false,
};

it('direct, script and background-stated calls reach one verdict per resource tool', async () => {
  const s = stand();
  const owner = Object.assign(s.owner, {
    resources: standaloneResourceStore(),
  });
  const { registry } = restrictedStart(
    fullToolSet,
    'stdio',
    { dataTools: false },
    readAccessRestrictions(POLICY, {}),
  );
  const server = new EmbeddableMcpServer({
    connection: sapConnection('starting', 'SAP_USER'),
    freshConnection: async () => sapConnection('run', 'SAP_USER'),
    systemType: 'onprem',
    scriptRunPrincipal: 'ALICE',
    handlersRegistry: registry,
    scriptRuns: { owner, tools: 'full', scope: 'all' },
    backgroundRuns: new InMemoryBackgroundRuns(),
  });
  const client = await clientOf(server);
  try {
    const listed = (await client.list()).tools.map((tool) => tool.name);
    for (const [tool, served] of Object.entries(EXPECTED)) {
      assert.equal(listed.includes(tool), served, `${tool} listed`);
    }
    const uri = String(
      (await client.call('WriteResource', { text: 'seed' })).payload.uri,
    );
    const argsOf = (tool: string): Record<string, unknown> =>
      tool === 'WriteResource'
        ? { text: 'more' }
        : tool === 'WriteScript'
          ? { script: 'return 2' }
          : tool === 'ListResources'
            ? {}
            : { uri };

    // Direct, and direct stating `background: true`.
    const direct: Record<string, boolean> = {};
    const background: Record<string, boolean> = {};
    for (const tool of Object.keys(EXPECTED)) {
      direct[tool] = !(await client.call(tool, argsOf(tool))).isError;
      background[tool] = !(
        await client.call(tool, { ...argsOf(tool), background: true })
      ).isError;
    }

    // A script's own calls.
    const start = client.call('RunScript', { script: 'return 1', wait: false });
    await until(() => s.runner.children.length === 1);
    const child = s.runner.children[0];
    assert.ok(child);
    child.ready();
    assert.equal((await start).payload.state, 'running');
    const script: Record<string, boolean> = {};
    let id = 0;
    for (const tool of Object.keys(EXPECTED)) {
      id += 1;
      const asked = id;
      child.call(asked, tool, argsOf(tool));
      await until(() =>
        child.sent.some((m) => m.type === 'answer' && m.id === asked),
      );
      const answer = child.sent.find(
        (m) => m.type === 'answer' && m.id === asked,
      );
      assert.ok(answer?.type === 'answer');
      script[tool] = answer.result.isError !== true;
    }
    child.done(1);

    assert.deepEqual(direct, EXPECTED);
    assert.deepEqual(script, EXPECTED);
    assert.deepEqual(background, EXPECTED);
  } finally {
    await client.close();
    await server.terminalClose();
  }
});
