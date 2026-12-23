/**
 * The keyword documentation's availability is read from the system's
 * capability map, never from a discovery read during the call: through a
 * server, the one discovery read is the logon's; through `HandlerExporter`,
 * the map of the host's owner (`adtHeaderPairs`) — the calls it hands out,
 * and a script run started through it (`mcp.capabilities()`), see that map.
 *
 * Runs in the unit suite: a server built from a source of settings against
 * the ADT stand-in (the real connection factory, a recording HTTP
 * stand-in), and the exporter on recording connections and the run
 * harness's fake children; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import type { SapConfig } from '@mcp-abap-adt/connection';
import type { IAuthProvider } from '@mcp-abap-adt/interfaces-auth';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import { TOOL_DEFINITION } from '../../../handlers/system/readonly/handleGetAbapKeywordDocumentation';
import { AdtHeaderPairs } from '../../../lib/adtHeaders/AdtHeaderPairs';
import type { SystemDiscovery } from '../../../lib/adtHeaders/discoveredPairs';
import {
  capabilitiesJson,
  capabilityMap,
} from '../../../lib/capabilities/capabilityMap';
import { credentialFromDestination } from '../../../lib/credentialSources';
import { noopLogger } from '../../../lib/handlerLogger';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import {
  defineTool,
  type HandlerEntry,
} from '../../../lib/handlers/interfaces';
import { handleGetAbapKeywordDocumentation } from '../../../lib/handlers/read';
import { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { stepTagged } from '../../../lib/readings/__tests__/corpus';
import { utilDiscoveryReading } from '../../../lib/readings/results/utils';
import { defaultSystemContextResolver } from '../../../lib/requestSystemResolution';
import type { IScriptTools } from '../../../lib/scriptRuns/scriptTools';
import { corpusBody } from '../../helpers/adtCorpus';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import { recordingConnection } from '../../helpers/recordingConnection';
import { stateSystemKind } from '../../helpers/systemKind';
import { sapConnection, stand, until } from '../scriptRuns/runHarness';

/** The collection of the ABAP keyword documentation. */
const KEYWORD_DOCUMENTATION_COLLECTION = '/sap/bc/adt/docu/abap/langu';

const TOOL = 'GetAbapKeywordDocumentation';
const DISCOVERY = '/sap/bc/adt/discovery';
const QUERY_PAGE = 'read-keyword-documentation-query-abap-cloud--01-query';

const silent = { info() {}, debug() {}, warn() {}, error() {} };

/** The recorded discovery of `caseName`, as the logon reads it. */
function recorded(caseName: string): SystemDiscovery {
  const reading = utilDiscoveryReading(stepTagged(caseName, 'discovery'));
  assert.ok(reading !== undefined, caseName);
  return reading;
}

const entry: HandlerEntry = defineTool(
  TOOL_DEFINITION,
  handleGetAbapKeywordDocumentation,
);

type Source = { settings: SapConfig; credential: IAuthProvider };

class StandServer extends BaseMcpServer {
  constructor(source: Source) {
    super({
      name: 'support-read-stand',
      version: '1.0.0',
      logger: silent,
      systemType: 'onprem',
      systemContextResolver: defaultSystemContextResolver,
      adtHeaderPairs: new AdtHeaderPairs(),
    });
    stateSystemKind();
    this.setConnectionContext({
      kind: 'built',
      source: {
        resolve: async () => ({
          ...source,
          credential: credentialFromDestination(source.credential),
        }),
      },
    });
    this.registerHandlers(
      new CompositeHandlersRegistry([
        {
          getName: () => 'support-read-probe',
          registerHandlers: () => {},
          getHandlers: () => [entry],
        } as never,
      ]),
    );
  }
}

describe('through a server: the logon reads the discovery, the calls do not', () => {
  let standIn: AdtStandIn;
  const opened: { server: StandServer; client: Client }[] = [];

  beforeEach(async () => {
    standIn = await adtStandIn();
  });

  afterEach(async () => {
    for (const { server, client } of opened.splice(0)) {
      await client.close().catch(() => undefined);
      await server.terminalClose().catch(() => undefined);
    }
    await standIn.close();
  });

  async function clientOn(discoveryCase: string): Promise<Client> {
    standIn.respond(
      (r) => r.url.startsWith(DISCOVERY),
      () => ({
        status: 200,
        text: corpusBody(`${discoveryCase}--03-discovery`),
      }),
    );
    standIn.respond(
      (r) => r.url.startsWith(KEYWORD_DOCUMENTATION_COLLECTION),
      () => ({ status: 200, text: corpusBody(QUERY_PAGE) }),
    );
    const server = new StandServer({
      settings: {
        url: standIn.url,
        client: '100',
        authType: 'basic',
        username: 'DOCU_USER',
      } as SapConfig,
      credential: new BasicAuthProvider('DOCU_USER', 'docu-password'),
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'support-read', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    opened.push({ server, client });
    return client;
  }

  async function query(
    client: Client,
  ): Promise<{ text: string; error: boolean }> {
    const answer = (await client.callTool({
      name: TOOL,
      arguments: { query: 'SELECT' },
    })) as { content?: Array<{ text?: string }>; isError?: boolean };
    return {
      text: answer.content?.[0]?.text ?? '',
      error: answer.isError === true,
    };
  }

  const count = (prefix: string) =>
    standIn.requests.filter((r) => r.url.startsWith(prefix)).length;

  it('served: one discovery read (the logon), every call one documentation GET', async () => {
    const client = await clientOn('system-description-abap-cloud');
    for (const _ of [1, 2]) {
      const answer = await query(client);
      assert.equal(answer.error, false, answer.text);
    }
    assert.equal(count(DISCOVERY), 1);
    assert.equal(count(KEYWORD_DOCUMENTATION_COLLECTION), 2);
  });

  it('the query form where the map lists no query: refused, no documentation GET, no discovery read but the logon', async () => {
    const client = await clientOn('system-description-basis-740');
    for (const _ of [1, 2]) {
      const answer = await query(client);
      assert.equal(answer.error, true);
      assert.ok(answer.text.includes('support_read_not_served'), answer.text);
    }
    assert.equal(count(DISCOVERY), 1);
    assert.equal(count(KEYWORD_DOCUMENTATION_COLLECTION), 0);
  });
});

describe("through HandlerExporter: the host's owner's map", () => {
  /** The key the exporter names a recording connection's system by. */
  const KEY = JSON.stringify(['http', 'https://example.com', '']);

  function exporterEntry(pairs: AdtHeaderPairs | undefined): HandlerEntry {
    const exporter = new HandlerExporter({
      systemType: 'onprem',
      ...(pairs === undefined ? {} : { adtHeaderPairs: pairs }),
    });
    const found = exporter
      .getHandlerEntries()
      .find((e) => e.toolDefinition.name === TOOL);
    assert.ok(found !== undefined, `${TOOL} is handed out`);
    return found;
  }

  it('a map reading the query form not served: refused, nothing sent', async () => {
    const pairs = new AdtHeaderPairs();
    pairs.adopt(KEY, recorded('system-description-basis-740'));
    const connection = recordingConnection([
      { status: 200, data: corpusBody(QUERY_PAGE) },
    ]);
    const answer = (await exporterEntry(pairs).call(
      { connection, logger: noopLogger },
      { query: 'SELECT' } as never,
    )) as { content: Array<{ text?: string }>; isError?: boolean };
    assert.equal(answer.isError, true);
    assert.ok(
      (answer.content[0]?.text ?? '').includes('support_read_not_served'),
    );
    assert.deepStrictEqual(connection.requests, []);
  });

  it('a map reading it served: one documentation GET, no discovery read', async () => {
    const pairs = new AdtHeaderPairs();
    pairs.adopt(KEY, recorded('system-description-abap-cloud'));
    const connection = recordingConnection([
      { status: 200, data: corpusBody(QUERY_PAGE) },
    ]);
    const answer = (await exporterEntry(pairs).call(
      { connection, logger: noopLogger },
      { query: 'SELECT' } as never,
    )) as { content: Array<{ text?: string }>; isError?: boolean };
    assert.equal(answer.isError, false, answer.content[0]?.text);
    assert.deepStrictEqual(
      connection.requests.map((r) => r.url),
      [KEYWORD_DOCUMENTATION_COLLECTION],
    );
  });

  it("a script run started through it sees the owner's map of the caller's system", async () => {
    const pairs = new AdtHeaderPairs();
    const discovery = recorded('system-description-basis-740');
    pairs.adopt(KEY, discovery);
    const s = stand();
    const admitAll: IScriptTools = { admit: () => ({ allowed: true }) };
    const exporter = new HandlerExporter({
      systemType: 'onprem',
      adtHeaderPairs: pairs,
      scriptRuns: {
        owner: s.owner,
        tools: admitAll,
        freshConnection: async () => sapConnection('run', 'RUN_USER'),
      },
    });
    const runScript = exporter
      .getHandlerEntries()
      .find((e) => e.toolDefinition.name === 'RunScript');
    assert.ok(runScript !== undefined);
    const answer = runScript.call(
      { connection: sapConnection('starting', 'RUN_USER'), logger: noopLogger },
      { script: 'return 1', wait: false } as never,
    );
    await until(() => s.runner.children.length === 1);
    const child = s.runner.children[0];
    assert.ok(child !== undefined);
    child.ready();
    await answer;
    const sent = child.sent.find((message) => message.type === 'start');
    assert.ok(sent?.type === 'start');
    child.done(0);
    assert.deepEqual(
      sent.capabilities,
      capabilitiesJson(capabilityMap(discovery)),
    );
  });
});
