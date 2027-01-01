/**
 * A stdio server lists `@rfc` scripts by its destination's own transport:
 * constructed directly, with no `connectionType` stated, it reads the
 * destination's settings once when it starts serving, so an RFC
 * destination's runnable script is listed and an HTTP one's hidden.
 *
 * Runs in the unit suite: stub destinations, an in-memory transport, no
 * logon; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import type { SapConfig, SapRfcConfig } from '@mcp-abap-adt/connection';
import type { ProviderView } from '@mcp-abap-adt/lib/embeddable';
import { CompositeHandlersRegistry } from '@mcp-abap-adt/lib/handlers';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  fakeRunner,
  RecordingStore,
} from '../../../../src/__tests__/unit/scriptRuns/runHarness';
import { ScriptRunOwner } from '../../../../src/lib/scriptRuns/owner';
import type { IDestinations } from '../auth/IAuthBrokerFactory.js';
import { StdioServer } from '../StdioServer.js';

class ViewStdioServer extends StdioServer {
  view(): ProviderView {
    return this.providerView();
  }
}

async function rfcViewFor(
  settings: SapConfig,
  scriptRfc?: SapRfcConfig,
): Promise<ProviderView['rfc']> {
  const destinations = {
    settingsFor: async () => settings,
    scriptRfcFor: async () => scriptRfc,
    getProvider: async () => new BasicAuthProvider('USER', 'secret'),
  } as unknown as IDestinations;
  const events: string[] = [];
  const server = new ViewStdioServer(
    new CompositeHandlersRegistry([]),
    destinations,
    {
      scriptRunOwner: new ScriptRunOwner({
        store: new RecordingStore(events),
        runner: fakeRunner(events),
        rfcModules: ['RFC_READ_TEXT'],
      }) as never,
    },
  );
  const [, serverSide] = InMemoryTransport.createLinkedPair();
  await server.start('dest', serverSide);
  try {
    return server.view().rfc;
  } finally {
    await server.close();
  }
}

it('an RFC destination, no connectionType stated: RFC listed with the allow list', async () => {
  const rfc = await rfcViewFor({
    connectionType: 'rfc',
    ashost: '127.0.0.1',
    sysnr: '00',
    client: '001',
    language: 'EN',
    authType: 'basic',
  } as SapConfig);
  assert.equal(rfc?.connected, true);
  assert.deepEqual([...(rfc?.modules ?? [])], ['RFC_READ_TEXT']);
});

it('an HTTP destination: not connected', async () => {
  const rfc = await rfcViewFor({
    url: 'https://sap.invalid',
    client: '001',
    authType: 'basic',
  } as SapConfig);
  assert.equal(rfc?.connected, false);
});

it('an HTTP destination with an RFC address for its scripts: RFC listed with the allow list', async () => {
  const rfc = await rfcViewFor(
    {
      url: 'https://sap.invalid',
      client: '001',
      authType: 'basic',
    } as SapConfig,
    {
      connectionType: 'rfc',
      ashost: '127.0.0.1',
      sysnr: '00',
      client: '001',
      language: 'EN',
      authType: 'basic',
    },
  );
  assert.equal(rfc?.connected, true);
  assert.deepEqual([...(rfc?.modules ?? [])], ['RFC_READ_TEXT']);
});
