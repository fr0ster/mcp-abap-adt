/**
 * The platform part of the compact structured answers (the rest:
 * `unit/structuredAnswers/compact.test.ts`): a script run on the real
 * QuickJS runner, which forks a child process.
 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { compactToolSet } from '../../../../../compact/src/launcher';
import { jsonAt, parseJson } from '../../../../lib/json';
import { registryOf } from '../../../../lib/toolSet';
import { corpusBody } from '../../../helpers/adtCorpus';
import { recordingConnection } from '../../../helpers/recordingConnection';
import { TestMcpServer } from '../../../helpers/TestMcpServer';
import { realRunner, sapConnection, stand } from '../../scriptRuns/runHarness';

const searchDocument = corpusBody(
  'read-package-quick-search-mask--01-quick-search',
);

it('compact set: QuickJS reads search records with the MCP delivery switch off and on', async () => {
  for (const structuredContent of [false, true]) {
    const run = stand({ runner: realRunner() });
    const fresh = async () => {
      const connection = sapConnection('compact-run', 'RUN_USER');
      const initial = connection.makeAdtRequest.bind(connection);
      const recorded = recordingConnection([{ data: searchDocument }]);
      connection.makeAdtRequest = (options) =>
        options.url.includes('systeminformation')
          ? initial(options)
          : recorded.makeAdtRequest(options);
      return connection;
    };
    const finished = new Promise<void>((resolve) => {
      const finish = run.store.finish.bind(run.store);
      run.store.finish = (key, handle, answer) => {
        const kept = finish(key, handle, answer);
        resolve();
        return kept;
      };
    });
    const server = new TestMcpServer({
      connection: sapConnection('compact-start', 'RUN_USER'),
      freshConnection: fresh,
      systemType: 'onprem',
      structuredContent,
      handlersRegistry: registryOf(compactToolSet, 'stdio', {
        dataTools: false,
      }),
      scriptRuns: { owner: run.owner, tools: 'compact', scope: 'all' },
    });
    const client = new Client({ name: 'compact-script', version: '1' });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    try {
      await Promise.all([client.connect(ct), server.connect(st)]);
      const started = await client.callTool({
        name: 'HandlerScript',
        arguments: {
          action: 'run',
          wait: false,
          runs: [
            {
              script: [
                'const result = await mcp.call("HandlerSystem", { action: "search_object", object_name: "OBJECT*", detail: "full" });',
                'const { operation, data } = result.structuredContent.answer;',
                'return { operation, names: data.items.map(item => item.object_name), count: data.totals.items };',
              ].join('\n'),
            },
          ],
        },
      });
      assert.notEqual(started.isError, true, JSON.stringify(started));
      // `run` answers a list: one run, started with its handle.
      const runs = jsonAt(
        parseJson(firstText(CallToolResultSchema.parse(started).content)),
        'runs',
      );
      assert.ok(Array.isArray(runs) && runs.length === 1);
      const handle = jsonAt(runs[0], 'handle');
      assert.ok(typeof handle === 'string');
      await finished;
      const result = await client.callTool({
        name: 'HandlerScript',
        arguments: { action: 'get', handle },
      });
      const read = parseJson(
        firstText(CallToolResultSchema.parse(result).content),
      );
      assert.equal(jsonAt(read, 'state'), 'finished', JSON.stringify(read));
      assert.equal(jsonAt(read, 'result', 'operation'), 'search_object');
      const names = jsonAt(read, 'result', 'names');
      assert.ok(Array.isArray(names) && names.length > 0);
      assert.equal(jsonAt(read, 'result', 'count'), names.length);
    } finally {
      await client.close();
      await server.close();
    }
  }
});

function firstText(
  content: ReturnType<typeof CallToolResultSchema.parse>['content'],
) {
  const first = content[0];
  assert.ok(first?.type === 'text');
  return first.text;
}
