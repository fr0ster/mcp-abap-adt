/**
 * `TestMcpServer` takes `stateHandleArgument` and `longSession` and
 * hands them to the base (#451):
 *
 * - `stateHandleArgument: true`: every listed tool declares an optional
 *   `state_handle`; a tool declaring its own keeps it as declared; without
 *   the option only those declare one;
 * - `longSession: new LongSession()` with a registry holding the session
 *   tools (the compact set on `http`): `HandlerSession` open answers the
 *   instance's `state_handle`; a lock without a handle is refused
 *   `long_session_required` and sends nothing; the same lock on a request
 *   the host states carried the handle (`useRequestHandle(true)`, public:
 *   no subclass) is admitted and sent, and refused again once the host
 *   states the next request carried none; close asks for the instance's
 *   close (`closeAsked()`).
 *
 * Without the options an embedder behaves as before: the existing
 * `transportCloseEndsSessionOption.test.ts`, `dataTools.test.ts` and
 * `sessionKeyLifetime.test.ts` pass unchanged.
 *
 * Runs in `npm test`; no system: a recording connection answers.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { HeldLocks, LongSession } from '../../../embeddable';
import {
  LONG_SESSION_LOCKED_WORDS,
  LONG_SESSION_REQUIRED_WORDS,
} from '../../../lib/auth/serverRefusal';
import { noopLogger } from '../../../lib/handlerLogger';
import { STATE_HANDLE_ARGUMENT_WORDS } from '../../../lib/state/stateHandleArgument';
import { compactToolSetOf, registryOf } from '../../../lib/toolSet';
import { recordingConnection } from '../../helpers/recordingConnection';
import { stateSystemKind } from '../../helpers/systemKind';
import {
  TestMcpServer,
  type TestMcpServerOptions,
} from '../../helpers/TestMcpServer';

beforeEach(() => {
  stateSystemKind();
});

const compactSet = compactToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
});

/** The compact set as the `http` transport serves it: `HandlerSession` in it. */
const httpRegistry = () => registryOf(compactSet, 'http', { dataTools: false });

/** The names of the registry's tools whose own schema declares `state_handle`. */
const declaringOwn = (registry: ReturnType<typeof httpRegistry>) =>
  registry
    .getHandlerGroups()
    .flatMap((group) => group.getHandlers())
    .filter((entry) =>
      Object.keys(entry.toolDefinition.inputSchema.shape).includes(
        'state_handle',
      ),
    )
    .map((entry) => entry.toolDefinition.name)
    .sort();

let clients: Client[] = [];

afterEach(async () => {
  for (const client of clients) await client.close().catch(() => undefined);
  clients = [];
});

async function clientOf(server: TestMcpServer): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'long-session-options', version: '1' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  clients.push(client);
  return client;
}

interface Property {
  description?: string;
}

async function stateHandlesListed(
  server: TestMcpServer,
): Promise<Map<string, Property | undefined>> {
  const client = await clientOf(server);
  const { tools } = await client.listTools();
  return new Map(
    tools.map((tool) => {
      const properties = tool.inputSchema.properties as
        | Record<string, Property>
        | undefined;
      return [tool.name, properties?.state_handle];
    }),
  );
}

const baseOptions = (): TestMcpServerOptions => ({
  connection: recordingConnection(),
  systemType: 'onprem',
  logger: noopLogger,
  handlersRegistry: httpRegistry(),
});

describe('stateHandleArgument', () => {
  it('true: every listed tool declares state_handle; one declaring its own keeps it', async () => {
    const own = declaringOwn(httpRegistry());
    assert.ok(own.length > 0, 'the set has tools declaring their own');
    const listed = await stateHandlesListed(
      new TestMcpServer({ ...baseOptions(), stateHandleArgument: true }),
    );
    assert.ok(listed.size > own.length);
    for (const [name, property] of listed) {
      assert.ok(property !== undefined, `${name} declares no state_handle`);
      if (own.includes(name)) {
        assert.notEqual(property.description, STATE_HANDLE_ARGUMENT_WORDS);
      } else {
        assert.equal(property.description, STATE_HANDLE_ARGUMENT_WORDS);
      }
    }
  });

  it('absent: only the tools declaring their own list state_handle', async () => {
    const own = declaringOwn(httpRegistry());
    const listed = await stateHandlesListed(new TestMcpServer(baseOptions()));
    const declaring = [...listed]
      .filter(([, property]) => property !== undefined)
      .map(([name]) => name)
      .sort();
    assert.deepStrictEqual(declaring, own);
  });
});

describe('longSession', () => {
  const LOCK = {
    action: 'lock',
    object_type: 'CLASS',
    object_name: 'ZCL_LOCKED',
  };

  const textOf = (answer: Awaited<ReturnType<Client['callTool']>>) => {
    const content = answer.content as Array<{ type: string; text?: string }>;
    return content.map((item) => item.text ?? '').join('');
  };

  it('opens, refuses a lock without a handle, admits it with one (useRequestHandle, no subclass), and refuses the close while it is held', async () => {
    const connection = recordingConnection();
    const longSession = new LongSession();
    const server = new TestMcpServer({
      ...baseOptions(),
      connection,
      stateHandleArgument: true,
      longSession,
      heldLocks: new HeldLocks({ routedByStateHandle: true }),
    });
    const client = await clientOf(server);

    // Open: the instance's handle, nothing sent.
    server.useRequestHandle(false);
    const opened = await client.callTool({
      name: 'HandlerSession',
      arguments: { action: 'open' },
    });
    assert.notEqual(opened.isError, true, textOf(opened));
    const handle = (JSON.parse(textOf(opened)) as { state_handle: string })
      .state_handle;
    assert.equal(handle, server.stateHandle);
    assert.equal(longSession.isOpen(), true);
    assert.deepStrictEqual(connection.requests, []);

    // A lock on a request without a handle: refused, nothing sent.
    const refused = await client.callTool({
      name: 'HandlerLock',
      arguments: LOCK,
    });
    assert.equal(refused.isError, true);
    assert.ok(
      textOf(refused).includes(LONG_SESSION_REQUIRED_WORDS),
      textOf(refused),
    );
    assert.deepStrictEqual(connection.requests, []);

    // The same lock on a request that carried the handle: admitted, sent.
    server.useRequestHandle(true);
    const locked = await client.callTool({
      name: 'HandlerLock',
      arguments: { ...LOCK, state_handle: handle },
    });
    assert.ok(
      !textOf(locked).includes(LONG_SESSION_REQUIRED_WORDS),
      textOf(locked),
    );
    assert.ok(
      connection.requests.some((request) =>
        JSON.stringify(request).includes('LOCK'),
      ),
      'the lock reached the connection',
    );

    // The next request carried none: the lock refused again, nothing more sent.
    server.useRequestHandle(false);
    const sentBefore = connection.requests.length;
    const refusedAgain = await client.callTool({
      name: 'HandlerLock',
      arguments: { ...LOCK, object_name: 'ZCL_OTHER' },
    });
    assert.equal(refusedAgain.isError, true);
    assert.ok(
      textOf(refusedAgain).includes(LONG_SESSION_REQUIRED_WORDS),
      textOf(refusedAgain),
    );
    assert.equal(connection.requests.length, sentBefore);

    // Close while the lock is held: refused, the close not asked.
    const closed = await client.callTool({
      name: 'HandlerSession',
      arguments: { action: 'close', state_handle: handle },
    });
    assert.equal(closed.isError, true);
    assert.ok(
      textOf(closed).includes(LONG_SESSION_LOCKED_WORDS),
      textOf(closed),
    );
    assert.equal(server.closeAsked(), false);
  });

  it('absent: the instance is its long session, a lock is not refused for it', async () => {
    const connection = recordingConnection();
    const server = new TestMcpServer({ ...baseOptions(), connection });
    const client = await clientOf(server);
    const locked = await client.callTool({
      name: 'HandlerLock',
      arguments: LOCK,
    });
    assert.ok(
      !textOf(locked).includes(LONG_SESSION_REQUIRED_WORDS),
      textOf(locked),
    );
    assert.equal(server.closeAsked(), false);
  });
});
