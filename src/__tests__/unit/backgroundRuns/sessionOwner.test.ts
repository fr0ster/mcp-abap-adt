/**
 * A background run belongs to the long session that started it (spec §2.2,
 * §5): it is kept under the session key, never under a system, a client or
 * a SAP user. No caller is resolved — an injected connection that answers
 * no URL and states no system starts a run all the same —, and two sessions
 * of the same system and SAP user never see each other's runs.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { EmbeddableMcpServer } from '../../../embeddable/EmbeddableMcpServer';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import type { IBackgroundRuns } from '../../../lib/backgroundRuns/contract';
import { createAbapConnection } from '../../../lib/connectionFactory';
import { credentialFromDestination } from '../../../lib/credentialSources';
import { defaultSystemContextResolver } from '../../../lib/requestSystemResolution';
import type { SessionKey } from '../../../lib/state/sessionKeys';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import { stateSystemKind } from '../../helpers/systemKind';
import { clientOf, isClassRun, shippedGroups, silent, until } from './harness';

beforeEach(() => {
  stateSystemKind();
});

afterEach(() => {
  resetProcessLatchForTests();
});

const RUN = { class_name: 'PLACEHOLDER_CLASS', background: true };
const USER = 'EMBEDDED_USER';

/** A connection to the stand-in whose `getBaseUrl()` answers `baseUrl`. */
async function connectionAnswering(
  standIn: AdtStandIn,
  baseUrl: string | undefined,
): Promise<{ connection: IAbapConnection; end: () => Promise<void> }> {
  const built = createAbapConnection(
    { url: standIn.url, client: '100', authType: 'basic' },
    credentialFromDestination(new BasicAuthProvider(USER, 'embedded-password')),
  );
  await built.connect();
  const connection = new Proxy(built, {
    get: (target, property) => {
      if (property === 'getBaseUrl') return async () => baseUrl;
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return {
    connection,
    end: async () => {
      await built.disconnect().catch(() => undefined);
    },
  };
}

interface Stand {
  server: EmbeddableMcpServer;
  call: (
    name: string,
    args: Record<string, unknown>,
  ) => Promise<{ isError: boolean; payload: Record<string, unknown> }>;
  close: () => Promise<void>;
}

async function embedder(
  standIn: AdtStandIn,
  strategy: IBackgroundRuns,
  injectedUrl: string | undefined,
  options: { system?: string; freshUrl?: string | undefined } = {},
): Promise<Stand> {
  const injected = await connectionAnswering(standIn, injectedUrl);
  const ends: Array<() => Promise<void>> = [injected.end];
  const server = new EmbeddableMcpServer({
    connection: injected.connection,
    freshConnection: async () => {
      const fresh = await connectionAnswering(
        standIn,
        'freshUrl' in options ? options.freshUrl : injectedUrl,
      );
      ends.push(fresh.end);
      return fresh.connection;
    },
    ...(options.system !== undefined && { system: options.system }),
    handlersRegistry: shippedGroups(),
    systemType: 'cloud',
    logger: silent,
    backgroundRuns: strategy,
    systemContextResolver: defaultSystemContextResolver,
  });
  const client = await clientOf(server);
  return {
    server,
    call: client.call,
    close: async () => {
      await client.close();
      for (const end of ends) await end();
    },
  };
}

async function standIn(): Promise<AdtStandIn> {
  const stand = await adtStandIn();
  stand.body(
    (r) => r.url.startsWith('/sap/bc/adt/core/http/systeminformation'),
    JSON.stringify({ systemID: 'SID', userName: 'embedded_user' }),
  );
  stand.body(isClassRun, 'run output');
  return stand;
}

const keyOf = (stand: Stand): SessionKey => {
  const key = stand.server.sessionKey;
  assert.ok(key !== undefined);
  return key;
};

describe("a background run is its session's", () => {
  it('kept under the session key of the instance that started it', async () => {
    const stand = await standIn();
    const strategy = new InMemoryBackgroundRuns();
    const server = await embedder(stand, strategy, stand.url);
    try {
      const started = await server.call('RuntimeRunClass', RUN);
      assert.equal(started.isError, false);
      const listed = strategy.list(keyOf(server));
      assert.deepEqual(
        listed.map((run) => run.run_handle),
        [started.payload.run_handle],
      );
    } finally {
      await server.close();
      await stand.close();
    }
  });

  it('no URL and no stated system: the run starts — no caller is resolved', async () => {
    const stand = await standIn();
    const strategy = new InMemoryBackgroundRuns();
    const server = await embedder(stand, strategy, undefined);
    try {
      const started = await server.call('RuntimeRunClass', RUN);
      assert.equal(started.isError, false);
      await until(() => strategy.list(keyOf(server))[0]?.state === 'finished');
    } finally {
      await server.close();
      await stand.close();
    }
  });

  it('two sessions of the same system and SAP user never share a run', async () => {
    const stand = await standIn();
    const strategy = new InMemoryBackgroundRuns();
    const a = await embedder(stand, strategy, stand.url);
    const b = await embedder(stand, strategy, stand.url);
    try {
      const started = await a.call('RuntimeRunClass', RUN);
      assert.equal(started.isError, false);
      const handle = started.payload.run_handle;
      assert.deepStrictEqual(strategy.list(keyOf(b)), []);
      const read = await b.call('GetBackgroundRun', { run_handle: handle });
      assert.equal(read.isError, true);
      assert.equal(read.payload.error, 'background_run_not_available');
      assert.deepEqual((await b.call('ListBackgroundRuns', {})).payload, {
        runs: [],
      });
      await until(() => strategy.list(keyOf(a))[0]?.state === 'finished');
      const own = await a.call('GetBackgroundRun', { run_handle: handle });
      assert.equal(own.isError, false);
    } finally {
      await a.close();
      await b.close();
      await stand.close();
    }
  });
});
