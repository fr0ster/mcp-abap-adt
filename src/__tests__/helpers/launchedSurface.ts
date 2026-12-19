/**
 * What a launcher serves, as a client reads it: the real stdio launcher in
 * inspection mode over an in-memory transport, the real Streamable HTTP one
 * on 127.0.0.1 — its tools, its prompts, its instructions — and the tools a
 * script of that instance reaches, read from the instance's own provider
 * view. The caller starts the launcher; nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { BaseMcpServer } from '../../embeddable/BaseMcpServer';
import type { ProviderView } from '../../lib/resources/providerView';

/** One launch's surface. */
export interface LaunchedSurface {
  readonly tools: readonly Tool[];
  /** The tools a script reaches, by name, sorted. */
  readonly scriptTools: readonly string[];
  readonly prompts: readonly string[];
  readonly instructions: string;
}

/** The last provider view an instance built, while {@link watchViews} holds. */
let lastView: ProviderView | undefined;

/** Keeps the provider view of every instance built from here; ends with the answer. */
export function watchViews(): () => void {
  const prototype = BaseMcpServer.prototype;
  const original: (this: BaseMcpServer) => ProviderView = Reflect.get(
    prototype,
    'providerView',
  );
  Reflect.set(
    prototype,
    'providerView',
    function watched(this: BaseMcpServer): ProviderView {
      lastView = original.call(this);
      return lastView;
    },
  );
  return () => {
    Reflect.set(prototype, 'providerView', original);
    lastView = undefined;
  };
}

/** The surface `client` reads of the instance that serves it. */
export async function surfaceOf(client: Client): Promise<LaunchedSurface> {
  // A server with no tool at all does not declare the capability.
  const tools =
    client.getServerCapabilities()?.tools === undefined
      ? []
      : (await client.listTools()).tools;
  const prompts =
    client.getServerCapabilities()?.prompts === undefined
      ? []
      : (await client.listPrompts()).prompts;
  assert.ok(lastView !== undefined, 'no instance built its view');
  return {
    tools,
    scriptTools: [...lastView.scriptTools.keys()].sort(),
    prompts: prompts.map((prompt) => prompt.name).sort(),
    instructions: client.getInstructions() ?? '',
  };
}
