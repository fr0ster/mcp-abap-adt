/**
 * A registry that registers its own tools (an embedder's, not a handler
 * group) on a server given a `readOnlyHint` list: the server applies the
 * list at the registration boundary — a tool the list names carries
 * `annotations.readOnlyHint: true` in `tools/list`, in either registration
 * form (`registerTool`, `tool`), the registry's other annotations kept; a
 * tool the list does not name keeps what its registry gave it. With no
 * list, nothing is added.
 *
 * Runs in the unit suite behind an in-process MCP client; nothing leaves
 * the process.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import type { IHandlersRegistry } from '../../../lib/handlers/interfaces';

const silent = { info() {}, debug() {}, warn() {}, error() {} };

/** Four tools of its own: two through `registerTool`, two through `tool`. */
const ownRegistry: IHandlersRegistry = {
  registerAllTools(server: McpServer) {
    const answer = async () => ({
      content: [{ type: 'text' as const, text: 'ok' }],
    });
    server.registerTool(
      'MyRead',
      {
        description: 'Reads.',
        annotations: { title: 'My read', openWorldHint: false },
      },
      answer,
    );
    server.registerTool('MyWrite', { description: 'Writes.' }, answer);
    server.tool('LegacyRead', 'Reads the old way.', answer);
    server.tool('OtherTool', 'Something else.', answer);
  },
  registerTool() {},
  getRegisteredTools: () => ['MyRead', 'MyWrite', 'LegacyRead', 'OtherTool'],
};

class RegistryServer extends BaseMcpServer {
  constructor(readOnlyHint: readonly string[] | undefined) {
    super({
      name: 'registry-read-only-hint',
      version: '1.0.0',
      logger: silent as never,
      ...(readOnlyHint === undefined
        ? {}
        : { toolAnnotations: { readOnlyHint } }),
    });
    this.registerHandlers(ownRegistry);
  }
}

async function annotations(readOnlyHint: readonly string[] | undefined) {
  const server = new RegistryServer(readOnlyHint);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'registry', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  const { tools } = await client.listTools();
  await client.close();
  return new Map(tools.map((tool) => [tool.name, tool.annotations]));
}

describe("a registry's own tools under the server's readOnlyHint list", () => {
  it('a tool the list names carries it, in either form; the others keep their own', async () => {
    const listed = await annotations(['MyRead', 'Legacy*']);
    assert.deepEqual(listed.get('MyRead'), {
      title: 'My read',
      openWorldHint: false,
      readOnlyHint: true,
    });
    assert.deepEqual(listed.get('LegacyRead'), { readOnlyHint: true });
    assert.equal(listed.get('MyWrite'), undefined);
    assert.equal(listed.get('OtherTool'), undefined);
  });

  it('no list: nothing is added', async () => {
    const listed = await annotations(undefined);
    assert.deepEqual(listed.get('MyRead'), {
      title: 'My read',
      openWorldHint: false,
    });
    for (const name of ['MyWrite', 'LegacyRead', 'OtherTool']) {
      assert.equal(listed.get(name), undefined, name);
    }
  });

  it('the empty list adds nothing', async () => {
    const listed = await annotations([]);
    for (const name of ['MyWrite', 'LegacyRead', 'OtherTool']) {
      assert.equal(listed.get(name), undefined, name);
    }
  });
});
