/**
 * A tool whose need the system's capability map reads `not-served` is
 * refused before its handler, in fixed words naming the capability, and
 * sends nothing; an `unknown` or `served` need goes on. The map is built
 * once per system, from the one discovery its first logon read, in the
 * owner of the header pairs: destinations with other credentials to the same
 * system, and other instances sharing the owner, read no discovery again and
 * use the same map.
 *
 * A server built from a source of settings against the ADT stand-in (the
 * real connection factory, a recording HTTP stand-in). The probe tool takes
 * the name of `RuntimeRunClass`, whose row needs `oo/classrun`, and sends
 * nothing itself.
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
import { adtSystemKey } from '../../../lib/adtHeaders/systemKey';
import { capabilityNotServedWords } from '../../../lib/capabilities/capabilityCheck';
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

const TOOL = 'RuntimeRunClass';
const DISCOVERY = '/sap/bc/adt/discovery';

const silent = { info() {}, debug() {}, warn() {}, error() {} };

let ran = 0;

/** A tool of `RuntimeRunClass`'s name: counts its runs and sends nothing. */
const probe: HandlerEntry = {
  toolDefinition: {
    name: TOOL,
    description: 'counts its runs',
    inputSchema: z.object({}),
  } as never,
  call: (async (_context: HandlerContext, _args: unknown) => {
    ran += 1;
    return { content: [{ type: 'text', text: 'ran' }] };
  }) as never,
};

type Source = { settings: SapConfig; credential: IAuthProvider };

class StandServer extends BaseMcpServer {
  private source: Source;
  constructor(source: Source, adtHeaderPairs: AdtHeaderPairs) {
    super({
      name: 'capability-stand',
      version: '1.0.0',
      logger: silent,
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
          getName: () => 'capability-probe',
          registerHandlers: () => {},
          getHandlers: () => [probe],
        } as never,
      ]),
    );
  }
  answer(source: Source): void {
    this.source = source;
  }
  async endInstanceConnection(): Promise<void> {
    await endConnection(await this.getConnection(new AbortController().signal));
  }
}

function destination(standIn: AdtStandIn, user: string): Source {
  return {
    settings: {
      url: standIn.url,
      client: '100',
      authType: 'basic',
      username: user,
    } as SapConfig,
    credential: new BasicAuthProvider(user, `${user.toLowerCase()}-password`),
  };
}

/** A discovery whose `Classes and Interfaces` workspace lists `hrefs`; `undefined`: no such workspace. */
function discoveryXml(hrefs: readonly string[] | undefined): string {
  const workspace =
    hrefs === undefined
      ? '<app:workspace><atom:title>Others</atom:title><app:collection href="/sap/bc/adt/packages"/></app:workspace>'
      : `<app:workspace><atom:title>Classes and Interfaces</atom:title>${hrefs
          .map((href) => `<app:collection href="${href}"/>`)
          .join('')}</app:workspace>`;
  return `<?xml version="1.0" encoding="utf-8"?><app:service xmlns:app="http://www.w3.org/2007/app" xmlns:atom="http://www.w3.org/2005/Atom">${workspace}</app:service>`;
}

let standIn: AdtStandIn;
const opened: { server: StandServer; client: Client }[] = [];

async function start(server: StandServer): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'capability-refusal', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  opened.push({ server, client });
  return client;
}

async function call(client: Client): Promise<{ text: string; error: boolean }> {
  const answer = (await client.callTool({ name: TOOL, arguments: {} })) as {
    content?: Array<{ text?: string }>;
    isError?: boolean;
  };
  return {
    text: answer.content?.[0]?.text ?? '',
    error: answer.isError === true,
  };
}

const discoveryReads = () =>
  standIn.requests.filter((r) => r.url.startsWith(DISCOVERY)).length;

function serve(hrefs: readonly string[] | undefined): void {
  standIn.respond(
    (r) => r.url.startsWith(DISCOVERY),
    () => ({ status: 200, text: discoveryXml(hrefs) }),
  );
}

beforeEach(async () => {
  ran = 0;
  standIn = await adtStandIn();
});

afterEach(async () => {
  for (const { server, client } of opened.splice(0)) {
    await client.close().catch(() => undefined);
    await server.terminalClose().catch(() => undefined);
  }
  await standIn.close();
});

describe('a need the system does not serve', () => {
  it('is refused in its own words, the handler not run, nothing sent', async () => {
    serve(['/sap/bc/adt/oo/classes']);
    const client = await start(
      new StandServer(destination(standIn, 'CAP_USER_A'), new AdtHeaderPairs()),
    );
    // The logon (and its one discovery read) happens on the first call.
    const first = await call(client);
    const before = standIn.requests.length;
    const second = await call(client);
    for (const answer of [first, second]) {
      assert.equal(answer.error, true);
      assert.ok(
        answer.text.includes(capabilityNotServedWords('oo/classrun')),
        answer.text,
      );
    }
    assert.equal(ran, 0);
    assert.equal(
      standIn.requests.length,
      before,
      'the refused call sent nothing',
    );
  });

  it('served: the call goes on', async () => {
    serve(['/sap/bc/adt/oo/classes', '/sap/bc/adt/oo/classrun']);
    const client = await start(
      new StandServer(destination(standIn, 'CAP_USER_A'), new AdtHeaderPairs()),
    );
    assert.deepEqual(await call(client), { text: 'ran', error: false });
    assert.equal(ran, 1);
  });

  it('unknown (its workspace not listed): the call goes on', async () => {
    serve(undefined);
    const client = await start(
      new StandServer(destination(standIn, 'CAP_USER_A'), new AdtHeaderPairs()),
    );
    assert.deepEqual(await call(client), { text: 'ran', error: false });
    assert.equal(ran, 1);
  });
});

describe('one system, one discovery read, one map', () => {
  it('destinations with other credentials and another instance on the same owner read none again', async () => {
    serve(['/sap/bc/adt/oo/classes']);
    const pairs = new AdtHeaderPairs();
    const server = new StandServer(destination(standIn, 'CAP_USER_A'), pairs);
    const client = await start(server);
    assert.equal((await call(client)).error, true);
    const key = adtSystemKey(destination(standIn, 'CAP_USER_A').settings);
    const map = pairs.capabilities(key);
    assert.equal(map['oo/classrun'].state, 'not-served');
    // Another user's destination to the same system.
    await server.endInstanceConnection();
    server.answer(destination(standIn, 'CAP_USER_B'));
    assert.equal((await call(client)).error, true);
    // Another instance sharing the owner, a third user.
    const other = await start(
      new StandServer(destination(standIn, 'CAP_USER_C'), pairs),
    );
    assert.equal((await call(other)).error, true);
    assert.equal(discoveryReads(), 1);
    assert.equal(pairs.capabilities(key), map, 'the same map');
    assert.equal(
      pairs.capabilities(
        adtSystemKey(destination(standIn, 'CAP_USER_B').settings),
      ),
      map,
    );
    assert.equal(ran, 0);
  });
});
