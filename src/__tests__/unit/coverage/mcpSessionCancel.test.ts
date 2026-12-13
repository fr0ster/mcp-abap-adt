/**
 * `McpSession.callToolCancellable` (the live tests' client): a call its
 * client cancels sends the protocol's `notifications/cancelled` naming the
 * request, and its wait settles without an answer — the protocol answers a
 * cancelled request with nothing —; a call answered first keeps its answer,
 * and its cancel sends nothing.
 *
 * On the SDK's in-memory transport, the other end read as raw messages:
 * nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js';
import { McpSession } from '../../integration/helpers/testers/hardMode';

/** A session and what its other end received. */
async function linked() {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const received: JSONRPCMessage[] = [];
  serverSide.onmessage = (message) => {
    received.push(message);
  };
  await serverSide.start();
  await clientSide.start();
  return { session: new McpSession(clientSide), serverSide, received };
}

/** The id of the one request received. */
function requestId(received: readonly JSONRPCMessage[]): number {
  const ids = received.flatMap((message) =>
    'id' in message && typeof message.id === 'number' ? [message.id] : [],
  );
  assert.equal(ids.length, 1);
  const [id] = ids;
  if (id === undefined) throw new Error('no request was received');
  return id;
}

describe('McpSession.callToolCancellable', () => {
  it('a cancel sends notifications/cancelled for the request, and the wait settles without an answer', async () => {
    const { session, received } = await linked();
    const call = await session.callToolCancellable('RunScript', {
      script: 'return 1;',
    });
    const id = requestId(received);
    await call.cancel();
    assert.deepEqual(received.at(-1), {
      jsonrpc: '2.0',
      method: 'notifications/cancelled',
      params: { requestId: id },
    });
    assert.equal(await call.answered, undefined);
    // A second cancel finds nothing waiting: nothing more is sent.
    const sent = received.length;
    await call.cancel();
    assert.equal(received.length, sent);
  });

  it('a call answered first keeps its answer, and its cancel sends nothing', async () => {
    const { session, serverSide, received } = await linked();
    const call = await session.callToolCancellable('GetClass', {
      class_name: 'ZCL_ONE',
    });
    const id = requestId(received);
    await serverSide.send({
      jsonrpc: '2.0',
      id,
      result: { content: [{ type: 'text', text: 'the source' }] },
    });
    assert.deepEqual(await call.answered, {
      isError: false,
      content: [{ type: 'text', text: 'the source' }],
    });
    await call.cancel();
    assert.equal(received.length, 1);
  });
});
