/**
 * The end of life of the Streamable HTTP listen stream and of `UseProfile`'s
 * held answer (owner-approved design 2026-12-16, §3–§4), the three paths no
 * launcher test reaches on its own:
 *
 * - the client closes its listen: the stream stops following its instance
 *   — its list-change listener removed —, so a later change goes nowhere;
 * - the instance leaves the pool (`closeFor`, `InstancePool.onLeave`): its
 *   listens end with their empty result, its held answers are written;
 * - a held answer whose client already closed its POST is released: nothing
 *   is written on that response, and the release does not throw.
 *
 * `ListenStreams` runs behind a real express server on 127.0.0.1:0, its
 * instance a stand-in that counts its listeners. Runs in the unit suite:
 * nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { afterEach, describe, it } from 'node:test';
import type { ServerDiscovery } from '@mcp-abap-adt/lib/embeddable';
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js';
import express, { type Response } from 'express';
import * as z from 'zod';
import { type ListenSource, ListenStreams } from '../listenStreams';
import { turns, until } from './shutdown/harness';

/** An instance a listen follows: its listeners counted, its changes made by the test. */
class Instance implements ListenSource {
  readonly listeners = new Set<(list: 'tools' | 'prompts') => void>();

  discovery(): ServerDiscovery {
    return {
      serverInfo: { name: 'stand-in', version: '0' },
      instructions: undefined,
      capabilities: { tools: { listChanged: true } },
    };
  }

  onListChanged(listener: (list: 'tools' | 'prompts') => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** A profile switch changed the tool list. */
  toolsChanged(): void {
    for (const listener of [...this.listeners]) listener('tools');
  }
}

const SWITCH_ANSWER: JSONRPCMessage = {
  jsonrpc: '2.0',
  id: 7,
  result: { content: [{ type: 'text', text: 'switched' }] },
};

const Message = z.record(z.string(), z.unknown());

/** The stand: `ListenStreams` over one instance, a listen route and a switch route. */
async function stand() {
  const streams = new ListenStreams<Instance>();
  const instance = new Instance();
  /** Each switch POST's response, as the route got it, and whether it was held. */
  const switches: Array<{ res: Response; held: boolean; closed: boolean }> = [];
  const app = express();
  app.post('/listen', (_req, res) => {
    streams.open(
      res,
      'listen-1',
      { toolsListChanged: true },
      instance,
      instance.discovery(),
    );
  });
  app.post('/switch', (_req, res) => {
    const held = streams.holdSwitchAnswer(instance, res, SWITCH_ANSWER);
    const entry = { res, held, closed: false };
    res.once('close', () => {
      entry.closed = true;
    });
    switches.push(entry);
    if (!held) res.status(200).json(SWITCH_ANSWER);
  });
  const server: Server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  const address = server.address();
  assert.ok(address !== null && typeof address === 'object');
  const url = `http://127.0.0.1:${address.port}`;
  return {
    streams,
    instance,
    switches,
    url,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

/** An open listen: the messages it received, whether it ended, and its abort. */
function listen(url: string) {
  const controller = new AbortController();
  const messages: Array<Record<string, unknown>> = [];
  let ended = false;
  const reading = (async () => {
    const response = await fetch(`${url}/listen`, {
      method: 'POST',
      signal: controller.signal,
    });
    const body = response.body;
    assert.ok(body !== null);
    const decoder = new TextDecoder();
    let buffered = '';
    for await (const chunk of body) {
      buffered += decoder.decode(chunk, { stream: true });
      let at = buffered.indexOf('\n\n');
      while (at >= 0) {
        for (const line of buffered.slice(0, at).split('\n')) {
          if (line.startsWith('data: ')) {
            messages.push(Message.parse(JSON.parse(line.slice(6))));
          }
        }
        buffered = buffered.slice(at + 2);
        at = buffered.indexOf('\n\n');
      }
    }
    ended = true;
  })().catch(() => {
    ended = true;
  });
  return {
    messages,
    ended: () => ended,
    reading,
    close: () => controller.abort(),
  };
}

let close: (() => Promise<void>) | undefined;

afterEach(async () => {
  await close?.();
  close = undefined;
});

describe('the listen stream and the held answer at their end', () => {
  it('a client that closes its listen leaves no listener: a later change goes nowhere and holds nothing', async () => {
    const s = await stand();
    close = s.close;
    const stream = listen(s.url);
    await until(() => stream.messages.length > 0);
    assert.equal(s.instance.listeners.size, 1);
    stream.close();
    await stream.reading;
    await until(() => s.instance.listeners.size === 0);
    s.instance.toolsChanged();
    // No listen took the change: the next switch answers at once.
    const answer = await fetch(`${s.url}/switch`, { method: 'POST' });
    assert.equal(answer.status, 200);
    assert.deepEqual(await answer.json(), SWITCH_ANSWER);
    assert.equal(s.switches[0]?.held, false);
  });

  it('the instance leaving the pool ends its listen with the empty result and writes its held answer', async () => {
    const s = await stand();
    close = s.close;
    const stream = listen(s.url);
    await until(() => stream.messages.length > 0);
    s.instance.toolsChanged();
    await until(() => stream.messages.length > 1);
    let answered: unknown;
    const switched = fetch(`${s.url}/switch`, { method: 'POST' }).then(
      async (response) => {
        answered = await response.json();
      },
    );
    await until(() => s.switches.length === 1);
    assert.equal(s.switches[0]?.held, true);
    await turns(20);
    assert.equal(answered, undefined, 'held until released');
    s.streams.closeFor(s.instance);
    // Bounded by the test's own wait: a path that writes nothing fails.
    await until(() => answered !== undefined);
    await switched;
    assert.deepEqual(answered, SWITCH_ANSWER);
    await until(() => stream.ended());
    const last = stream.messages.at(-1);
    assert.equal(last?.id, 'listen-1');
    assert.equal(
      z.object({ resultType: z.string() }).parse(last?.result).resultType,
      'complete',
    );
    assert.equal(s.instance.listeners.size, 0);
  });

  it('a held answer whose client left is released with nothing written, and the release does not throw', async () => {
    const s = await stand();
    close = s.close;
    const stream = listen(s.url);
    await until(() => stream.messages.length > 0);
    s.instance.toolsChanged();
    await until(() => stream.messages.length > 1);
    const controller = new AbortController();
    const abandoned = fetch(`${s.url}/switch`, {
      method: 'POST',
      signal: controller.signal,
    }).catch(() => undefined);
    await until(() => s.switches.length === 1);
    const held = s.switches[0];
    assert.ok(held !== undefined);
    assert.equal(held.held, true);
    controller.abort();
    await abandoned;
    await until(() => held.closed);
    s.streams.relisted(s.instance);
    await turns(20);
    assert.equal(held.res.writableEnded, false, 'nothing written');
    stream.close();
    await stream.reading;
  });
});
