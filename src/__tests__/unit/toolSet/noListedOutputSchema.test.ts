/**
 * No `tools/list` of ours carries an `outputSchema` (owner, 2026-12-30;
 * core's since 2026-12-29), with structured content on, and the structured
 * answers are sent all the same:
 *
 * - every start, core and compact: profile × set (`ro`, `rw`) × system kind
 *   × transport. Compact's own reads serve routes with no structured form,
 *   so their definitions state no schema; each compact set carries one more
 *   tool here that states one, which is what the compact starts prove;
 * - an embedder's registration: `HandlerExporter.registerOnServer`, with the
 *   script, resource and guide tools it registers, and a registry or a group
 *   on its own `McpServer`.
 *
 * Starts use a deferred logon against the local ADT stand-in: nothing leaves
 * the machine.
 */
import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod';
import { compactToolSets } from '../../../../compact/src/launcher';
import { launcherResourceProviders } from '../../../../server-runtime/src/resourceProviders';
import { MemoryResourceStore } from '../../../../server-runtime/src/resourceStore';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import {
  BaseHandlerGroup,
  defineTool,
  type HandlerContext,
  HandlerExporter,
  noConnectionContext,
} from '../../../lib/handlers';
import { answerArm, answerEnvelope } from '../../../lib/structuredAnswers';
import {
  coreToolSets,
  type ToolSet,
  type ToolSets,
} from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import {
  MATRIX_KINDS as KINDS,
  MATRIX_PROFILES as PROFILES,
  MATRIX_SETS as SETS,
} from '../../helpers/coreToolsList';
import { startHttp, startStdio, TRANSPORTS } from '../../helpers/listedTools';
import { sapConnection, stand } from '../scriptRuns/runHarness';

let standIn: AdtStandIn;
const savedEnv = { ...process.env };

before(async () => {
  standIn = await adtStandIn();
});
after(async () => {
  await standIn.close();
});
beforeEach(() => {
  resetProcessLatchForTests();
  for (const name of Object.keys(process.env)) {
    if (name.startsWith('SAP_') || name.startsWith('MCP_')) {
      delete process.env[name];
    }
  }
});
afterEach(() => {
  process.env = { ...savedEnv };
});

const PROBE = 'StructuredProbe';
const PROBE_ANSWER = { answer: { kind: 'answer', data: { value: 'value' } } };

/** One tool whose definition states an output schema and whose answer is structured. */
class ProbeGroup extends BaseHandlerGroup {
  protected groupName = 'StructuredProbe';
  getHandlers() {
    return [
      defineTool(
        {
          name: PROBE,
          description: 'Read a test value.',
          inputSchema: z.object({}),
          outputSchema: answerEnvelope(
            answerArm(z.object({ value: z.string() })),
          ),
        },
        async () => ({
          content: [{ type: 'text', text: 'value' }],
          structuredContent: PROBE_ANSWER,
        }),
      ),
    ];
  }
}

const withProbe = (set: ToolSet): ToolSet => ({
  ...set,
  groups: (context: HandlerContext, transport, served) => [
    ...set.groups(context, transport, served),
    new ProbeGroup(context),
  ],
});

const FAMILIES: Readonly<Record<'core' | 'compact', ToolSets>> = {
  core: coreToolSets,
  compact: {
    ...compactToolSets,
    ro: withProbe(compactToolSets.ro),
    rw: withProbe(compactToolSets.rw),
  },
};

/** The names `client` lists, once none of them carries an `outputSchema`. */
async function namesWithoutSchema(
  client: Client,
  where: string,
): Promise<readonly string[]> {
  const { tools } = await client.listTools();
  assert.ok(tools.length > 0, `${where}: a list of nothing proves nothing`);
  assert.deepEqual(
    tools.filter((tool) => 'outputSchema' in tool).map((tool) => tool.name),
    [],
    `${where}: listed with an output schema`,
  );
  return tools.map((tool) => tool.name);
}

/** The probe's answer reaches the client with its structured content. */
async function probeAnswers(client: Client): Promise<void> {
  const result = await client.callTool({ name: PROBE, arguments: {} });
  assert.notEqual(result.isError, true, JSON.stringify(result));
  assert.deepEqual(result.content, [{ type: 'text', text: 'value' }]);
  assert.deepEqual(result.structuredContent, PROBE_ANSWER);
}

describe('no start lists an output schema, structured content on', () => {
  for (const family of ['core', 'compact'] as const) {
    for (const profile of PROFILES) {
      for (const set of SETS) {
        for (const kind of KINDS) {
          for (const transport of TRANSPORTS) {
            const where = `${family} ${profile} ${set} ${kind} ${transport}`;
            it(where, async () => {
              const argv = [
                `--system-type=${kind}`,
                `--set=${set}`,
                `--profile=${profile}`,
                '--structured-content',
              ];
              const started =
                transport === 'stdio'
                  ? await startStdio(FAMILIES[family], argv)
                  : await startHttp(FAMILIES[family], argv, standIn.url);
              try {
                assert.ok(
                  started.client !== undefined,
                  started.stderr.join('\n'),
                );
                const names = await namesWithoutSchema(started.client, where);
                if (family === 'core') return;
                // A narrower profile keeps its own tools.
                if (profile === 'full') assert.ok(names.includes(PROBE));
                // The stdio start here has no destination and refuses calls;
                // its answer is `dataToolsAtStart.test.ts`'s.
                if (transport === 'http' && names.includes(PROBE))
                  await probeAnswers(started.client);
              } finally {
                await started.stop();
              }
            });
          }
        }
      }
    }
  }
});

describe('no registration of an embedder lists an output schema, structured content on', () => {
  /** What `register` lists on an embedder's own server, and a client of it. */
  async function onOwnServer(
    register: (server: McpServer) => void,
    check: (client: Client) => Promise<void>,
  ): Promise<void> {
    const server = new McpServer({ name: 'embedder', version: '1' });
    register(server);
    const client = new Client({ name: 'embedder-client', version: '1' });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    try {
      await check(client);
    } finally {
      await client.close();
      await server.close();
    }
  }

  it('HandlerExporter.registerOnServer, its script, resource and guide tools included', async () => {
    const s = stand();
    Object.assign(s.owner, { resources: new MemoryResourceStore() });
    const exporter = new HandlerExporter({
      systemType: 'onprem',
      structuredContent: true,
      scriptRuns: {
        owner: s.owner,
        tools: { admit: () => ({ allowed: true }) },
        freshConnection: async () => sapConnection('run', 'RUN_USER'),
      },
      resourceProviders: launcherResourceProviders({}),
    });
    const stated = exporter
      .getHandlerEntries()
      .filter((entry) => entry.toolDefinition.outputSchema !== undefined)
      .map((entry) => entry.toolDefinition.name);
    await onOwnServer(
      (server) =>
        exporter.registerOnServer(server, () =>
          sapConnection('from', 'RUN_USER'),
        ),
      async (client) => {
        const names = await namesWithoutSchema(client, 'registerOnServer');
        // Their definitions keep the schema the listing leaves out.
        for (const name of ['GetClass', 'FindScript', 'FindGuide']) {
          assert.ok(stated.includes(name), `${name} states an output schema`);
          assert.ok(names.includes(name), `${name} is listed`);
        }
        assert.ok(names.includes('ReadResource'));
        for (const name of ['FindScript', 'FindGuide']) {
          const found = await client.callTool({
            name,
            arguments: { query: 'where used' },
          });
          assert.notEqual(found.isError, true, JSON.stringify(found));
          assert.ok(found.structuredContent !== undefined, name);
        }
      },
    );
  });

  it('a registry (HandlerExporter.createRegistry) on its own server', async () => {
    const registry = new HandlerExporter({
      systemType: 'onprem',
    }).createRegistry();
    await onOwnServer(
      (server) =>
        registry.registerAllTools(server, { structuredContent: true }),
      async (client) => {
        const names = await namesWithoutSchema(client, 'registerAllTools');
        assert.ok(names.includes('GetClass'));
      },
    );
  });

  it('a group on its own server, its structured answer sent', async () => {
    const group = new ProbeGroup(noConnectionContext());
    await onOwnServer(
      (server) => group.registerHandlers(server, { structuredContent: true }),
      async (client) => {
        assert.deepEqual(await namesWithoutSchema(client, 'group'), [PROBE]);
        await probeAnswers(client);
      },
    );
  });
});
