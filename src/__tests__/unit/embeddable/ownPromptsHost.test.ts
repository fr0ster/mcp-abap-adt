/**
 * Offline suite: own prompts of an embedder's servers (`ownPrompts` of
 * `BaseMcpServer`, `OwnPromptsHost`): offered beside the prompts the
 * embedder registers itself, the capability stated where it has none, and a
 * change told to every connected instance of the host.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { completable } from '@modelcontextprotocol/sdk/server/completable.js';
import { PromptListChangedNotificationSchema } from '@modelcontextprotocol/sdk/types.js';
import * as z from 'zod';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import type { IResourceStore } from '../../../lib/resources';
import { OwnPromptsHost } from '../../../lib/resources/ownPromptsHost';
import { ownPrompt } from '../../helpers/ownDocuments';

const URI = 'mcp-abap://resource/0123456789abcdef0123456789abcdef';
const silent = { info() {}, debug() {}, warn() {}, error() {} };

/** A store of one global prompt; `failing` makes every operation reject. */
function storeOf(text: string) {
  const state = { failing: false };
  const reference = {
    uri: URI,
    kind: 'prompt',
    mime_type: 'text/markdown',
    scope: 'global',
    bytes: Buffer.byteLength(text),
  } as const;
  const asked = async <T>(value: T): Promise<T> => {
    if (state.failing) throw new Error('no store');
    return value;
  };
  const store: IResourceStore = {
    scopes: [
      { name: 'global', description: 'every session', kinds: ['prompt'] },
    ],
    list: () => asked([reference]),
    read: () => asked({ ...reference, text }),
    write: () => asked(reference),
    discard: () => asked(true),
    endSession: async () => undefined,
  };
  return { store, state };
}

class Embedded extends BaseMcpServer {
  constructor(ownPrompts: OwnPromptsHost, registered: readonly string[] = []) {
    super({ name: 'own', version: '1.0.0', logger: silent, ownPrompts });
    this.registerHandlers(new CompositeHandlersRegistry([]));
    for (const name of registered) {
      const argsSchema = {
        of: completable(z.string().default(''), () => ['completed']),
      };
      this.registerPrompt(name, { argsSchema }, () => ({
        messages: [
          { role: 'user', content: { type: 'text', text: 'registered' } },
        ],
      }));
    }
  }
}

async function connected(server: BaseMcpServer) {
  const [ofClient, ofServer] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1.0.0' });
  let told = 0;
  client.setNotificationHandler(PromptListChangedNotificationSchema, () => {
    told += 1;
  });
  await Promise.all([server.connect(ofServer), client.connect(ofClient)]);
  return { client, told: () => told };
}

const textOf = async (client: Client, name: string): Promise<string> => {
  const content = (await client.getPrompt({ name, arguments: {} })).messages[0]
    ?.content;
  assert.ok(content?.type === 'text');
  return content.text;
};

describe('own prompts of an embedder', () => {
  it('a server with no prompt of its own states the capability and offers the stored one', async () => {
    const { store } = storeOf(ownPrompt(['name: kept'], 'Do it.'));
    const { client } = await connected(
      new Embedded(new OwnPromptsHost({ store })),
    );
    try {
      assert.deepEqual(client.getServerCapabilities()?.prompts, {
        listChanged: true,
      });
      assert.deepEqual((await client.listPrompts()).prompts, [
        { name: 'kept' },
      ]);
      assert.equal(
        await textOf(client, 'kept'),
        'Reach the goal in <goal> with the tools of this server.\n\n<goal>\nDo it.\n</goal>',
      );
    } finally {
      await client.close();
    }
  });

  it('a prompt the embedder registered is got while the store cannot be read', async () => {
    const { store, state } = storeOf(ownPrompt(['name: kept']));
    const { client } = await connected(
      new Embedded(new OwnPromptsHost({ store }), ['theirs']),
    );
    try {
      assert.deepEqual(
        (await client.listPrompts()).prompts.map(({ name }) => name),
        ['theirs', 'kept'],
      );
      state.failing = true;
      assert.deepEqual(
        (await client.listPrompts()).prompts.map(({ name }) => name),
        ['theirs'],
      );
      assert.equal(await textOf(client, 'theirs'), 'registered');
      await assert.rejects(
        client.getPrompt({ name: 'kept' }),
        /resource storage is unavailable/,
      );
    } finally {
      await client.close();
    }
  });

  it('of one name the registered prompt is listed and got, the store readable or not', async () => {
    const { store, state } = storeOf(
      ownPrompt(['name: same', 'description: stored']),
    );
    const { client } = await connected(
      new Embedded(new OwnPromptsHost({ store }), ['same']),
    );
    try {
      for (const failing of [false, true]) {
        state.failing = failing;
        assert.deepEqual(
          (await client.listPrompts()).prompts.map((each) => [
            each.name,
            each.description,
          ]),
          [['same', undefined]],
        );
        assert.equal(await textOf(client, 'same'), 'registered');
        const { completion } = await client.complete({
          ref: { type: 'ref/prompt', name: 'same' },
          argument: { name: 'of', value: '' },
        });
        assert.deepEqual(completion.values, ['completed']);
      }
    } finally {
      await client.close();
    }
  });

  it('a change is told to every connected instance but the one that made it; nothing reaches a closed one', async () => {
    const { store } = storeOf(ownPrompt(['name: kept']));
    const host = new OwnPromptsHost({ store });
    const closing = new Embedded(host);
    const staying = new Embedded(host);
    const reached = { closing: 0, staying: 0, maker: 0 };
    closing.onListChanged(() => {
      reached.closing += 1;
    });
    staying.onListChanged(() => {
      reached.staying += 1;
    });
    const a = await connected(closing);
    const b = await connected(staying);
    const maker = () => {
      reached.maker += 1;
    };
    host.follow(maker);
    host.changed(maker);
    await a.client.ping();
    await b.client.ping();
    assert.deepEqual([a.told(), b.told()], [1, 1]);
    assert.deepEqual(reached, { closing: 1, staying: 1, maker: 0 });
    await a.client.close();
    host.changed(maker);
    await b.client.ping();
    assert.equal(b.told(), 2);
    assert.deepEqual(reached, { closing: 1, staying: 2, maker: 0 });
    await b.client.close();
  });
});
