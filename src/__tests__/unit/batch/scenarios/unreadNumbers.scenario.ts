/**
 * Plain-node scenario (`plainNode.ts`): numbers never read (spec §6). A
 * batch of two calls is begun and ended with the served tools, and its
 * envelope answered; number 1 is read, number 2 never. Then —
 *
 * - `replace`: the next batch's end replaces the map;
 * - `close`: the instance close (`closeInstance`).
 *
 * The handler of number 2 does not guard its parts: it records two and
 * awaits them one after the other; both came inside the batch end, so it
 * finished there, before its map is let go. Reports whether every recorded
 * handler settled, the answers read, and every unhandled rejection the
 * process saw.
 */
import type { IAbapRequestOptions } from '@mcp-abap-adt/interfaces-adt-connection';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import * as z from 'zod';
import {
  InstanceBatch,
  type RecordedCall,
} from '../../../../lib/batch/InstanceBatch';
import { CompactBatchHandlersGroup } from '../../../../lib/compact/batch/group';
import type {
  HandlerContext,
  HandlerEntry,
  IHandlerGroup,
} from '../../../../lib/handlers/interfaces';
import { CompositeHandlersRegistry } from '../../../../lib/handlers/registry/CompositeHandlersRegistry';
import { closeInstance } from '../../../../lib/instanceClose';
import {
  envelopeResponse,
  innerRequests,
} from '../../../helpers/batchEnvelope';
import { HandlerLedger } from '../../../helpers/handlerLedger';
import {
  recordUnhandled,
  report,
  turns,
} from '../../../helpers/plainNodeRecorder';
import { TestMcpServer } from '../../../helpers/TestMcpServer';

recordUnhandled();

const how = process.argv[2] === 'close' ? 'close' : 'replace';

const envelopes: number[] = [];
let session: 'stateful' | 'stateless' = 'stateless';
const connection = {
  connect: async () => undefined,
  getBaseUrl: async () => 'https://system.invalid',
  getSessionId: () => null,
  setSessionType: (type: 'stateful' | 'stateless') => {
    session = type;
  },
  getSessionType: () => session,
  makeAdtRequest: async (request: IAbapRequestOptions) => {
    const parts = innerRequests(request);
    envelopes.push(parts.length);
    return envelopeResponse(
      parts.map(() => ({ status: 200, statusText: 'OK', body: 'part' })),
    );
  },
};

type Handler = (context: HandlerContext, args: never) => Promise<unknown>;

const tool = (name: string, property: string, handler: Handler) =>
  ({
    toolDefinition: {
      name,
      description: name,
      inputSchema: z.object({
        action: z.string().optional(),
        [property]: z.string().optional(),
      }),
    },
    call: handler as never,
  }) as HandlerEntry;

const group = {
  getName: () => 'unread-numbers',
  getHandlers: () => [
    tool('HandlerRun', 'program_name', async (context, _args) => {
      await context.connection.makeAdtRequest({
        url: '/sap/bc/adt/programs/programs/prog_a/source/main',
        method: 'GET',
        timeout: 0,
      });
      return { isError: false, content: [{ type: 'text', text: 'a' }] };
    }),
    tool(
      // HandlerWrite's binding_types: one entry of the batch table (26.6.0,
      // HandlerServiceBindingListTypes before).
      'HandlerWrite',
      'interface_name',
      async (context, _args) => {
        const first = context.connection.makeAdtRequest({
          url: '/sap/bc/adt/oo/interfaces/if_a/source/main',
          method: 'GET',
          timeout: 0,
        });
        const second = context.connection.makeAdtRequest({
          url: '/sap/bc/adt/oo/interfaces/if_a',
          method: 'GET',
          timeout: 0,
        });
        await first;
        await second;
        return { isError: false, content: [{ type: 'text', text: 'b' }] };
      },
    ),
  ],
  registerHandlers: () => undefined,
} as unknown as IHandlerGroup;

const textOf = (answer: unknown) =>
  JSON.parse(
    (answer as { content: Array<{ text: string }> }).content[0]?.text ?? 'null',
  );

const ledger = new HandlerLedger();

(async () => {
  const owner = new InstanceBatch({ keepRawParts: false });
  const server = new TestMcpServer({
    connection: connection as never,
    handlersRegistry: new CompositeHandlersRegistry([
      ledger.watch(group),
      new CompactBatchHandlersGroup({ connection: undefined as never }),
    ]),
    systemType: 'onprem',
    logger: { info() {}, debug() {}, warn() {}, error() {} } as never,
    batch: owner,
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'unread-numbers', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  const call = (name: string, args: Record<string, unknown> = {}) =>
    client.callTool({ name, arguments: args });

  await call('HandlerBatch', { action: 'begin' });
  await call('HandlerRun', { action: 'run', program_name: 'PROG_A' });
  await call('HandlerWrite', {
    action: 'binding_types',
    interface_name: 'IF_A',
  });
  const recorded: RecordedCall[] = [...(owner.opened()?.recorded ?? [])];
  const summary = textOf(await call('HandlerBatch', { action: 'end' }));
  const read = textOf(
    await call('HandlerBatch', { action: 'answers', number: 1 }),
  );

  // Number 2 is never read: its handler went on inside the batch end.
  await turns();
  const settledBefore = ledger.endedOf('HandlerWrite');

  if (how === 'replace') {
    await call('HandlerBatch', { action: 'begin' });
    await call('HandlerBatch', { action: 'end' });
  } else {
    await closeInstance(server);
  }
  await turns();

  await turns();
  const settled = ledger.allEnded();
  report({
    numbers: recorded.map((c) => c.number),
    summary,
    read: read.map((entry: { number: number; content?: unknown }) => [
      entry.number,
      entry.content,
    ]),
    envelopes,
    settledBefore,
    settled,
    holdsState: owner.holdsState(),
  });
})().catch((error: unknown) => {
  process.stderr.write(
    `scenario failed: ${error instanceof Error ? error.stack : 'value'}\n`,
  );
  process.exit(1);
});
