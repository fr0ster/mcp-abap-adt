/**
 * A call whose need the system's capability map reads `not-served` is
 * refused in its fixed words with nothing of it sent, on every way a call
 * reaches a handler (spec, part 5):
 *
 * - on the server: inside an open batch (no part recorded),
 *   named for a read envelope (nothing recorded in it), with
 *   `background: true` (no run started), and from a script run's
 *   `mcp.call`;
 * - through `HandlerExporter`: a handed-out entry, a tool registered with
 *   `registerOnServer`, and a script run's call through the exporter.
 *
 * The server's map comes from the one discovery its logon read; the
 * exporter's from the host's owner (`adtHeaderPairs`), adopted before the
 * call. Runs in the unit suite: fake connections, the ADT stand-in; nothing
 * leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { AdtHeaderPairs } from '../../../lib/adtHeaders/AdtHeaderPairs';
import { readSystemDiscovery } from '../../../lib/adtHeaders/systemDiscovery';
import { InstanceEnvelopes } from '../../../lib/batch/InstanceEnvelopes';
import { capabilityNotServedWords } from '../../../lib/capabilities/capabilityCheck';
import { notifyConnectionResetListeners } from '../../../lib/connectionEvents';
import { createAbapConnection } from '../../../lib/connectionFactory';
import { credentialFromDestination } from '../../../lib/credentialSources';
import { noopLogger } from '../../../lib/handlerLogger';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import { exporterSystemKey } from '../../../lib/scriptRuns/exporterContext';
import { fullToolSet, registryOf } from '../../../lib/toolSet';
import {
  type AdtStandIn,
  adtStandIn,
  type StandInRequest,
} from '../../helpers/adtStandIn';
import type { InnerRequest } from '../../helpers/batchEnvelope';
import { batchStand, payloadOf } from '../../helpers/batchStand';
import { TestMcpServer } from '../../helpers/TestMcpServer';
import { clientOf } from '../backgroundRuns/harness';
import {
  type FakeChild,
  sapConnection,
  stand,
  until,
} from '../scriptRuns/runHarness';

process.env.SAP_SYSTEM_TYPE = 'onprem';

const FREESTYLE = '/sap/bc/adt/datapreview/freestyle';
const CLASSRUN = '/sap/bc/adt/oo/classrun';
const QUERY = { sql_query: 'SELECT * FROM T000', row_number: 1 };

/** A discovery listing the workspace `title` with `hrefs` only. */
const discoveryXml = (title: string, hrefs: readonly string[]): string =>
  '<?xml version="1.0" encoding="utf-8"?><app:service xmlns:app="http://www.w3.org/2007/app" xmlns:atom="http://www.w3.org/2005/Atom"><app:workspace>' +
  `<atom:title>${title}</atom:title>` +
  hrefs.map((href) => `<app:collection href="${href}"/>`).join('') +
  '</app:workspace></app:service>';

/** Data Preview listed without its free-style collection: `datapreview/freestyle` not served. */
const NO_FREESTYLE = discoveryXml('Data Preview', [
  '/sap/bc/adt/datapreview/ddic',
]);
/** Classes and Interfaces listed without `classrun`: `oo/classrun` not served. */
const NO_CLASSRUN = discoveryXml('Classes and Interfaces', [
  '/sap/bc/adt/oo/classes',
]);

const textOf = (answer: unknown): string =>
  ((answer as { content?: { text?: string }[] }).content ?? [])
    .map((part) => part.text ?? '')
    .join('\n');

afterEach(() => {
  mock.restoreAll();
  resetProcessLatchForTests();
});

describe('on the server, a not-served need is refused with nothing sent', () => {
  /** A batch stand serving GetSqlQuery; its logon reads `NO_FREESTYLE`; every other request recorded. */
  async function onStand(
    extra: Partial<Parameters<typeof batchStand>[0]> = {},
  ) {
    const sent: InnerRequest[] = [];
    const s = await batchStand({
      tools: ['GetSqlQuery'],
      part: (inner) => {
        if (inner.url.startsWith('/sap/bc/adt/discovery')) {
          return { status: 200, body: NO_FREESTYLE };
        }
        sent.push(inner);
        return { status: 200, body: '' };
      },
      ...extra,
    });
    const touchedFreestyle = () =>
      sent.some((r) => r.url.startsWith(FREESTYLE)) ||
      s.built.some((fake) =>
        fake.envelopes.some((e) =>
          e.parts.some((p) => p.url.startsWith(FREESTYLE)),
        ),
      );
    return { s, touchedFreestyle };
  }

  const refused = (answer: { content?: { text?: string }[] }) =>
    textOf(answer).includes(capabilityNotServedWords('datapreview/freestyle'));

  it('inside an open batch: nothing recorded', async () => {
    const { s, touchedFreestyle } = await onStand();
    // The logon (and its discovery read) before the batch opens.
    await s.call('GetSqlQuery', QUERY);
    s.begin();
    const answer = await s.call('GetSqlQuery', QUERY);
    assert.equal(answer.isError, true);
    assert.ok(refused(answer), textOf(answer));
    const { summary } = await s.end();
    // No envelope carried a part: the refused call recorded nothing.
    assert.deepStrictEqual(
      s.built.flatMap((fake) => fake.envelopes.flatMap((e) => e.parts)),
      [],
    );
    assert.equal(summary.recorded ?? 0, 0, JSON.stringify(summary));
    assert.equal(touchedFreestyle(), false);
    await s.close();
  });

  it('named for a read envelope: nothing recorded in it', async () => {
    const envelopes = new InstanceEnvelopes({ keepRawParts: false });
    const { s, touchedFreestyle } = await onStand({ envelopes });
    const handle = payloadOf(await s.call('CreateReadEnvelope'))
      .envelope_handle as string;
    const answer = await s.call('GetSqlQuery', {
      ...QUERY,
      envelope_handle: handle,
    });
    assert.equal(answer.isError, true);
    assert.ok(refused(answer), textOf(answer));
    assert.deepStrictEqual(payloadOf(await s.call('ListReadEnvelopes')), [
      { envelope_handle: handle, recorded: 0 },
    ]);
    assert.equal(touchedFreestyle(), false);
    await s.close();
  });

  it('with background: true: no run started', async () => {
    const backgroundRuns = new InMemoryBackgroundRuns();
    const { s, touchedFreestyle } = await onStand({ backgroundRuns });
    const answer = await s.call('GetSqlQuery', { ...QUERY, background: true });
    assert.equal(answer.isError, true);
    assert.ok(refused(answer), textOf(answer));
    const listed = await s.call('ListBackgroundRuns');
    assert.deepStrictEqual(payloadOf(listed), { runs: [] }, textOf(listed));
    assert.equal(touchedFreestyle(), false);
    await s.close();
  });

  it("from a script run's mcp.call: refused, nothing sent on the run's connection", async () => {
    const URL = 'https://capability-stand.invalid';
    const pairs = new AdtHeaderPairs();
    pairs.adopt(JSON.stringify(['http', URL, '']), {
      accepts: new Map([['/sap/bc/adt/datapreview/ddic', []]]),
      workspaces: new Set(['Data Preview']),
      templates: new Map(),
    });
    const s = stand();
    const connection = Object.assign(sapConnection('starting', 'SAP_USER'), {
      getBaseUrl: async () => URL,
    });
    const run = Object.assign(sapConnection('run', 'SAP_USER'), {
      getBaseUrl: async () => URL,
    });
    const client = await clientOf(
      new TestMcpServer({
        connection,
        freshConnection: async () => run,
        systemType: 'onprem',
        handlersRegistry: registryOf(fullToolSet, 'stdio', {
          dataTools: true,
        }),
        scriptRuns: { owner: s.owner, tools: 'full', scope: 'all' },
        adtHeaderPairs: pairs,
      }),
    );
    const started = client.call('RunScript', {
      script: 'return 1',
      wait: false,
    });
    await until(() => s.runner.children.length === 1);
    const child = s.runner.children[0];
    assert.ok(child !== undefined);
    child.ready();
    await started;
    child.call(1, 'GetSqlQuery', QUERY);
    const answer = await answerTo(child, 1);
    assert.ok(
      answer.includes(capabilityNotServedWords('datapreview/freestyle')),
      answer,
    );
    for (const used of [connection, run]) {
      assert.equal(
        used.requests.some((r) => r.url.startsWith(FREESTYLE)),
        false,
      );
    }
    child.done(0);
    await client.close();
  });
});

/** The answer `child` got to its call `id`, as text. */
async function answerTo(child: FakeChild, id: number): Promise<string> {
  let found: unknown;
  await until(() => {
    for (const message of child.sent) {
      if (message.type === 'answer' && message.id === id) {
        found = message.result;
        return true;
      }
    }
    return false;
  });
  return textOf(found);
}

describe('through HandlerExporter, a not-served need is refused with nothing sent', () => {
  type Connection = ReturnType<typeof createAbapConnection>;
  let standIn: AdtStandIn;
  let connection: Connection;
  let pairs: AdtHeaderPairs;

  const isDiscovery = (r: StandInRequest) =>
    r.url.split('?')[0] === '/sap/bc/adt/discovery';
  const classRuns = () =>
    standIn.requests.filter((r) => r.url.startsWith(CLASSRUN)).length;
  const discoveryReads = () => standIn.requests.filter(isDiscovery).length;

  async function connectionTo(): Promise<Connection> {
    const opened = createAbapConnection(
      { url: standIn.url, client: '100', authType: 'basic' },
      credentialFromDestination(
        new BasicAuthProvider('SAP_USER', 'sap-password'),
      ),
      undefined,
      undefined,
      undefined,
      'onprem',
    );
    await opened.connect();
    return opened;
  }

  beforeEach(async () => {
    notifyConnectionResetListeners();
    pairs = new AdtHeaderPairs();
    standIn = await adtStandIn();
    standIn.body(isDiscovery, NO_CLASSRUN);
    connection = await connectionTo();
    // The host's logon: its one discovery read, adopted for the system.
    const read = await readSystemDiscovery(connection);
    assert.ok(read !== undefined);
    const system = await exporterSystemKey(connection);
    assert.ok(system !== undefined);
    pairs.adopt(system, read);
  });

  afterEach(async () => {
    await standIn.close();
  });

  const exporter = (extra: Record<string, unknown> = {}) =>
    new HandlerExporter({
      systemType: 'onprem',
      logger: noopLogger,
      adtHeaderPairs: pairs,
      ...extra,
    });
  const ARGS = { class_name: 'ZCL_RUN' };
  const WORDS = capabilityNotServedWords('oo/classrun');

  it('a handed-out entry', async () => {
    const before = discoveryReads();
    const entry = exporter()
      .getHandlerEntries()
      .find((e) => e.toolDefinition.name === 'RuntimeRunClass');
    assert.ok(entry !== undefined);
    const answer = textOf(
      await entry.call({ connection, logger: noopLogger }, ARGS as never),
    );
    assert.ok(answer.includes(WORDS), answer);
    assert.equal(classRuns(), 0);
    assert.equal(discoveryReads(), before, 'the call read no discovery');
  });

  it('a tool registered with registerOnServer', async () => {
    const server = new McpServer({ name: 'exporter', version: '1' });
    exporter().registerOnServer(server, async () => connection);
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'exporter-client', version: '1' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    try {
      const answer = textOf(
        await client.callTool({ name: 'RuntimeRunClass', arguments: ARGS }),
      );
      assert.ok(answer.includes(WORDS), answer);
      assert.equal(classRuns(), 0);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("a script run's call through the exporter", async () => {
    const s = stand();
    const entries = exporter({
      scriptRuns: {
        owner: s.owner,
        tools: { admit: () => ({ allowed: true }) },
        freshConnection: async () => connectionTo(),
      },
    }).getHandlerEntries();
    const runScript = entries.find(
      (e) => e.toolDefinition.name === 'RunScript',
    );
    assert.ok(runScript !== undefined);
    const answered = runScript.call(
      { connection: await connectionTo(), logger: noopLogger },
      { script: 'return 1', wait: false } as never,
    );
    await until(() => s.runner.children.length === 1);
    const child = s.runner.children[0];
    assert.ok(child !== undefined);
    child.ready();
    await answered;
    child.call(1, 'RuntimeRunClass', ARGS);
    const answer = await answerTo(child, 1);
    assert.ok(answer.includes(WORDS), answer);
    assert.equal(classRuns(), 0);
    child.done();
  });
});
