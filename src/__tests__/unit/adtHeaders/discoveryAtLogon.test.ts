/**
 * The system's discovery is read once, when a connection logs on
 * (`BaseMcpServer.discoverAtLogon`), and what it decides is adopted for the
 * system (`AdtHeaderPairs.adopt`). Every tool then sends it, and no tool
 * reads the discovery. A discovery that cannot be read keeps the defaults
 * and says so in one log line; the next logon reads again.
 *
 * A server built from a source of settings against the ADT stand-in; the
 * real connection factory. The probe tool answers the class create's pair
 * from its context's port and sends nothing.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import type { SapConfig } from '@mcp-abap-adt/connection';
import type { IAuthProvider } from '@mcp-abap-adt/interfaces-auth';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import * as z from 'zod';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import { AdtHeaderPairs } from '../../../lib/adtHeaders/AdtHeaderPairs';
import { DEFAULT_ADT_HEADERS } from '../../../lib/adtHeaders/defaultPairs';
import { UNVERSIONED_CLASS_TYPE } from '../../../lib/adtHeaders/discoveredPairs';
import { credentialFromDestination } from '../../../lib/credentialSources';
import type {
  HandlerContext,
  HandlerEntry,
} from '../../../lib/handlers/interfaces';
import { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { endConnection } from '../../../lib/ownedConnections';
import { defaultSystemContextResolver } from '../../../lib/requestSystemResolution';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import { stateSystemKind } from '../../helpers/systemKind';

const TOOL = 'DiscoveryProbe';
const DISCOVERY = '/sap/bc/adt/discovery';
const V3 = 'application/vnd.sap.adt.oo.classes.v3+xml';

/** A logger of the shape the server takes, quiet unless told. */
interface TestLogger {
  info(message: string): void;
  debug(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

const silent: TestLogger = {
  info() {},
  debug() {},
  warn() {},
  error() {},
};

/** A tool that answers the class create's pair of its context and sends nothing. */
const probe: HandlerEntry = {
  toolDefinition: {
    name: TOOL,
    description: 'answers the class create pair',
    inputSchema: z.object({}),
  } as never,
  call: (async (context: HandlerContext, _args: unknown) => {
    const pair = context.adtHeaders?.pairFor('class.create');
    return { content: [{ type: 'text', text: pair?.contentType ?? 'none' }] };
  }) as never,
};

class StandServer extends BaseMcpServer {
  private source: { settings: SapConfig; credential: IAuthProvider };
  constructor(
    source: { settings: SapConfig; credential: IAuthProvider },
    adtHeaderPairs: AdtHeaderPairs,
    logger: TestLogger,
  ) {
    super({
      name: 'header-pairs-stand',
      version: '1.0.0',
      logger,
      systemType: 'onprem',
      systemContextResolver: defaultSystemContextResolver,
      adtHeaderPairs,
    });
    this.source = source;
    stateSystemKind();
    this.setConnectionContext({
      kind: 'built',
      source: {
        resolve: async () => ({
          ...this.source,
          credential: credentialFromDestination(this.source.credential),
        }),
      },
    });
    this.registerHandlers(
      new CompositeHandlersRegistry([
        {
          getName: () => 'header-pairs',
          registerHandlers: () => {},
          getHandlers: () => [probe],
        } as never,
      ]),
    );
  }
  answer(source: { settings: SapConfig; credential: IAuthProvider }): void {
    this.source = source;
  }
  async endInstanceConnection(): Promise<void> {
    const connection = await this.getConnection(new AbortController().signal);
    await endConnection(connection);
  }
}

function destination(standIn: AdtStandIn, user: string, client: string) {
  return {
    settings: {
      url: standIn.url,
      client,
      authType: 'basic',
      username: user,
    } as SapConfig,
    credential: new BasicAuthProvider(user, `${user.toLowerCase()}-password`),
  };
}

/** A discovery listing the classes collection with `accepts`; `undefined`: an ES-only one, as a 7.40 system answers. */
function discoveryXml(accepts: readonly string[] | undefined): string {
  const classes =
    accepts === undefined
      ? '<app:collection href="/sap/bc/esproxy/contracts"/>'
      : `<app:collection href="/sap/bc/adt/oo/classes">${accepts
          .map((type) => `<app:accept>${type}</app:accept>`)
          .join('')}</app:collection>`;
  return (
    '<?xml version="1.0" encoding="utf-8"?><app:service xmlns:app="http://www.w3.org/2007/app"><app:workspace>' +
    classes +
    '</app:workspace></app:service>'
  );
}

let standIn: AdtStandIn;
let server: StandServer;
let client: Client;
let warnings: string[];

async function start(): Promise<void> {
  warnings = [];
  server = new StandServer(
    destination(standIn, 'DISCOVERY_USER_A', '100'),
    new AdtHeaderPairs(),
    {
      ...silent,
      warn: (message: string) => {
        warnings.push(message);
      },
    },
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'discovery-at-logon', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
}

beforeEach(async () => {
  standIn = await adtStandIn();
});

afterEach(async () => {
  await client.close().catch(() => undefined);
  await server.terminalClose().catch(() => undefined);
  await standIn.close();
});

async function call(): Promise<string> {
  const answer = (await client.callTool(
    { name: TOOL, arguments: {} },
    undefined,
    { timeout: 30_000 },
  )) as { content?: Array<{ text?: string }> };
  return answer.content?.[0]?.text ?? '';
}

const discoveryReads = () =>
  standIn.requests.filter((r) => r.url.startsWith(DISCOVERY)).length;

describe('the discovery at logon', () => {
  it('is read once at logon; every call sends what it decided, none reads it', async () => {
    standIn.respond(
      (r) => r.url.startsWith(DISCOVERY),
      () => ({
        status: 200,
        text: discoveryXml(['application/vnd.sap.adt.oo.classes.v1+xml', V3]),
      }),
    );
    await start();
    assert.equal(await call(), V3);
    assert.equal(await call(), V3);
    assert.equal(discoveryReads(), 1);
    assert.deepEqual(warnings, []);
  });

  it('a 7.40 discovery (no classes collection) decides nothing: today’s default', async () => {
    standIn.respond(
      (r) => r.url.startsWith(DISCOVERY),
      () => ({ status: 200, text: discoveryXml(undefined) }),
    );
    await start();
    assert.equal(await call(), DEFAULT_ADT_HEADERS['class.create'].contentType);
  });

  it('the unversioned type named: the unversioned class type', async () => {
    standIn.respond(
      (r) => r.url.startsWith(DISCOVERY),
      () => ({ status: 200, text: discoveryXml([UNVERSIONED_CLASS_TYPE]) }),
    );
    await start();
    assert.equal(await call(), UNVERSIONED_CLASS_TYPE);
  });

  it('a logger that throws on the warning does not fail the logon', async () => {
    standIn.respond(
      (r) => r.url.startsWith(DISCOVERY),
      () => ({ status: 500, text: '' }),
    );
    warnings = [];
    server = new StandServer(
      destination(standIn, 'DISCOVERY_USER_A', '100'),
      new AdtHeaderPairs(),
      {
        ...silent,
        warn: () => {
          throw new Error('the logger failed');
        },
      },
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'discovery-at-logon', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    assert.equal(await call(), DEFAULT_ADT_HEADERS['class.create'].contentType);
  });

  it('another logon to the same system reads it no more', async () => {
    standIn.respond(
      (r) => r.url.startsWith(DISCOVERY),
      () => ({ status: 200, text: discoveryXml([V3]) }),
    );
    await start();
    assert.equal(await call(), V3);
    await server.endInstanceConnection();
    server.answer(destination(standIn, 'DISCOVERY_USER_B', '100'));
    assert.equal(await call(), V3);
    assert.equal(discoveryReads(), 1);
  });

  it('unreadable: the defaults stay, one log line says so, the next logon reads again', async () => {
    standIn.respond(
      (r) => r.url.startsWith(DISCOVERY),
      () => ({ status: 500, text: '' }),
    );
    await start();
    assert.equal(await call(), DEFAULT_ADT_HEADERS['class.create'].contentType);
    assert.equal(warnings.length, 1);
    assert.ok(warnings[0]?.includes('discovery could not be read'));
    await server.endInstanceConnection();
    server.answer(destination(standIn, 'DISCOVERY_USER_B', '100'));
    await call();
    assert.equal(discoveryReads(), 2);
  });
});
