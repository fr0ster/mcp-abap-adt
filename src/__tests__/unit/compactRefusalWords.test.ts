/**
 * §12's field-led refusals, through both paths a call takes: the entry's own
 * parse (`entry.call`, as an embedder or a script run calls it) and a real
 * McpServer's `tools/call` (the SDK parses the registered schema first and
 * writes the refusal itself). A refusal whose words begin with its field —
 * `<field> is required for <action>`, `<field> is not an argument of …` — is
 * raised with no path, so neither path adds ` at <field>`; an issue whose
 * words do not name its field (zod's own enum refusal) keeps its tail.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { schemaOn, type ToolArgs } from '../../lib/handlers/interfaces';
import { servedEntries } from '../helpers/servedEntries';
import { world } from '../helpers/sourcePartsWorld';

const CLASS = { object_type: 'CLASS', object_name: 'ZCL_A' };

/** Each call and the whole issue line it is refused with. */
const CASES: readonly (readonly [string, ToolArgs, string])[] = [
  [
    'HandlerWrite',
    { action: 'unlock', ...CLASS },
    'lock_handle is required for unlock',
  ],
  [
    'HandlerWrite',
    { action: 'delete_check', object_type: 'CLASS' },
    'object_name is required for delete_check',
  ],
  [
    'HandlerRead',
    { ...CLASS, part: 'elements', list: 'METHODS', unit_name: 'X' },
    'unit_name is not an argument of list METHODS',
  ],
  [
    'HandlerRead',
    { ...CLASS, bogus: 'X' },
    'bogus is not an argument of HandlerRead: name the object by object_name.',
  ],
  [
    'HandlerTransport',
    { action: 'create_request', description: 'D', bogus: 'X' },
    'bogus is not an argument of HandlerTransport',
  ],
  // Not led by its field: the tail stays.
  [
    'HandlerWrite',
    { action: 'delete_check', object_type: 'NOPE', object_name: 'X' },
    ' at object_type',
  ],
];

const PREFIX = (tool: string) =>
  `Input validation error: Invalid arguments for tool ${tool}: `;

/** The message `tool` is refused with when the SDK parses `args` (`tools/call`). */
async function sdkRefusal(tool: string, args: ToolArgs): Promise<string> {
  const entry = servedEntries('onprem').get(tool);
  assert.ok(entry !== undefined, tool);
  const server = new McpServer({ name: 'probe', version: '1.0.0' });
  server.registerTool(
    tool,
    { inputSchema: schemaOn(entry.toolDefinition, 'onprem') },
    async (): Promise<CallToolResult> => ({
      content: [{ type: 'text', text: 'not refused' }],
    }),
  );
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'c', version: '1.0.0' });
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  try {
    const answered = await client.callTool({ name: tool, arguments: args });
    const [first] = Array.isArray(answered.content) ? answered.content : [];
    return first !== undefined && first.type === 'text' ? first.text : '';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  } finally {
    await client.close();
  }
}

/** The message `tool`'s entry refuses `args` with (its own parse). */
async function entryRefusal(tool: string, args: ToolArgs): Promise<string> {
  const entry = servedEntries('onprem').get(tool);
  assert.ok(entry !== undefined, tool);
  try {
    await entry.call({ connection: world() }, args);
    return 'not refused';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

describe('compact refusals led by their field carry no path tail', () => {
  for (const [tool, args, words] of CASES) {
    for (const [path, refusal] of [
      ['entry', entryRefusal],
      ['tools/call', sdkRefusal],
    ] as const) {
      it(`${tool} ${JSON.stringify(args)} through ${path}`, async () => {
        const message = await refusal(tool, args);
        assert.ok(message.includes(PREFIX(tool)), message);
        assert.ok(message.endsWith(words), message);
        if (!words.startsWith(' at '))
          assert.ok(message.endsWith(`${PREFIX(tool)}${words}`), message);
      });
    }
  }
});
