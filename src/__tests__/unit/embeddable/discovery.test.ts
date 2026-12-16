/**
 * An instance's `discovery()` (spec §2): what `server/discover` answers of
 * it is what the legacy `initialize` answers — its identity, its
 * instructions and the capabilities the SDK registered for what it serves
 * — for every family and every choice that changes the capabilities
 * (prompts off, native resources on and off). Built from what the instance
 * registered, never from the SDK's privates: this equality is what catches
 * a drift.
 *
 * Runs in the unit suite: real instances over the SDK's in-memory
 * transport; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { noopLogger } from '../../../lib/handlerLogger';
import {
  compactToolSetOf,
  fullToolSet,
  registryOf,
} from '../../../lib/toolSet';
import { TestMcpServer } from '../../helpers/TestMcpServer';
import { fakeProvider, ProviderServer } from '../resources/providerStand';
import { sapConnection } from '../scriptRuns/runHarness';

afterEach(() => {
  resetProcessLatchForTests();
});

const compactSet = compactToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
});

const coreRegistry = () =>
  registryOf(fullToolSet, 'stdio', { dataTools: false });
const compactRegistry = () =>
  registryOf(compactSet, 'stdio', { dataTools: false });

const CASES: ReadonlyArray<{
  readonly name: string;
  readonly make: () => BaseMcpServer;
  /** The capabilities this case must state, so the cases differ. */
  readonly has: readonly string[];
  readonly lacks: readonly string[];
}> = [
  {
    name: 'core',
    make: () =>
      new TestMcpServer({
        connection: sapConnection('core', 'EMBEDDED_SAP'),
        handlersRegistry: coreRegistry(),
        systemType: 'onprem',
        logger: noopLogger,
        toolPrompts: true,
      }),
    has: ['tools', 'prompts'],
    lacks: ['resources'],
  },
  {
    name: 'compact',
    make: () =>
      new TestMcpServer({
        connection: sapConnection('compact', 'EMBEDDED_SAP'),
        handlersRegistry: compactRegistry(),
        systemType: 'onprem',
        logger: noopLogger,
        toolPrompts: true,
      }),
    has: ['tools', 'prompts'],
    lacks: ['resources'],
  },
  {
    // The operation prompts off (the default) and no provider: nothing to list.
    name: 'tool prompts off',
    make: () =>
      new TestMcpServer({
        connection: sapConnection('no-tool-prompts', 'EMBEDDED_SAP'),
        handlersRegistry: coreRegistry(),
        systemType: 'onprem',
        logger: noopLogger,
      }),
    has: ['tools'],
    lacks: ['prompts', 'resources'],
  },
  {
    name: 'prompts off',
    make: () =>
      new TestMcpServer({
        connection: sapConnection('no-prompts', 'EMBEDDED_SAP'),
        handlersRegistry: coreRegistry(),
        systemType: 'onprem',
        logger: noopLogger,
        prompts: false,
      }),
    has: ['tools'],
    lacks: ['prompts', 'resources'],
  },
  {
    name: 'native resources on',
    make: () =>
      new ProviderServer({
        registry: coreRegistry(),
        providers: [fakeProvider()],
        nativeResources: 'stdio',
      }),
    has: ['tools', 'resources'],
    lacks: [],
  },
  {
    name: 'native resources off',
    make: () => new ProviderServer({ registry: coreRegistry() }),
    has: ['tools'],
    lacks: ['resources'],
  },
];

describe("an instance's discovery", () => {
  for (const each of CASES) {
    it(`is what initialize answers: ${each.name}`, async () => {
      const server = each.make();
      const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: 'discovery', version: '1.0.0' });
      await Promise.all([
        server.connect(serverSide),
        client.connect(clientSide),
      ]);
      try {
        const discovery = server.discovery();
        assert.deepEqual(
          discovery.capabilities,
          client.getServerCapabilities(),
        );
        assert.equal(discovery.instructions, client.getInstructions());
        assert.deepEqual(discovery.serverInfo, client.getServerVersion());
        for (const capability of each.has) {
          assert.ok(
            capability in discovery.capabilities,
            `${capability} is stated`,
          );
        }
        for (const capability of each.lacks) {
          assert.ok(
            !(capability in discovery.capabilities),
            `${capability} is not stated`,
          );
        }
      } finally {
        await client.close();
      }
    });
  }
});
