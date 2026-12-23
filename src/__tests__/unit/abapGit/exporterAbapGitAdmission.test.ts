/**
 * Every abapGit call through `HandlerExporter` (`includeAbapGit`, 26.5.4) is
 * admitted as the server admits it (`admitAbapGitCall`) before its handler
 * runs: a direct entry's call (`getHandlerEntries`), a registered tool's
 * (`registerOnServer`) and a script run's call through the exporter. On an
 * on-premise ADT stand-in, through the real handlers:
 *
 * - `CheckAbapGitExternalRepo` to an approved remote (`abapGitEndpoints`)
 *   sends the endpoint's credential in the body SAP gets; without endpoints,
 *   no credential element;
 * - a system whose capability map (the host's owner, `adtHeaderPairs`,
 *   adopted from the discovery a logon read) reads `abapgit/repos` not
 *   served refuses `abapgit_not_served`, no abapGit request sent and no
 *   discovery read by the call;
 * - restrictions (`abapGitRestrictions`) refuse link and pull
 *   `abapgit_import_not_allowed`, nothing sent;
 * - an admission the caller's context carries is not taken;
 * - a `createRegistry()` registry handed to a server is admitted by that
 *   server alone, with its endpoints;
 * - an entry of `abapGitEndpoints` that cannot be an endpoint refuses the
 *   exporter at construction, naming its place, never a value.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { AbapGitRestrictionSignal } from '../../../lib/abapGit/admission';
import {
  type ApprovedEndpointConfig,
  ApprovedEndpointError,
} from '../../../lib/abapGit/approvedEndpoints';
import type {
  AccessCall,
  IAccessChecks,
} from '../../../lib/access/accessChecks';
import { AdtHeaderPairs } from '../../../lib/adtHeaders/AdtHeaderPairs';
import { readSystemDiscovery } from '../../../lib/adtHeaders/systemDiscovery';
import { notifyConnectionResetListeners } from '../../../lib/connectionEvents';
import { createAbapConnection } from '../../../lib/connectionFactory';
import { credentialFromDestination } from '../../../lib/credentialSources';
import { noopLogger } from '../../../lib/handlerLogger';
import {
  HandlerExporter,
  type HandlerExporterOptions,
} from '../../../lib/handlers/HandlerExporter';
import type { HandlerEntry } from '../../../lib/handlers/interfaces';
import { exporterSystemKey } from '../../../lib/scriptRuns/exporterContext';
import type { IScriptTools } from '../../../lib/scriptRuns/scriptTools';
import {
  type AdtStandIn,
  adtStandIn,
  type StandInRequest,
} from '../../helpers/adtStandIn';
import { TestMcpServer } from '../../helpers/TestMcpServer';
import { type FakeChild, stand, until } from '../scriptRuns/runHarness';

const REPO = 'https://git.example/org/repo';

const DISCOVERY = (collections: readonly string[]) =>
  '<?xml version="1.0" encoding="utf-8"?><app:service xmlns:app="http://www.w3.org/2007/app" xmlns:atom="http://www.w3.org/2005/Atom"><app:workspace>' +
  '<atom:title>abapGit Repositories</atom:title>' +
  collections.map((href) => `<app:collection href="${href}"/>`).join('') +
  '</app:workspace></app:service>';

const SERVED_DISCOVERY = DISCOVERY(['/sap/bc/adt/abapgit/repos']);
const UNSERVED_DISCOVERY = DISCOVERY(['/sap/bc/adt/programs/programs']);

const pathOf = (request: StandInRequest): string =>
  request.url.split('?')[0] ?? '';

const isDiscovery = (request: StandInRequest): boolean =>
  pathOf(request) === '/sap/bc/adt/discovery';

const isAbapGit = (request: StandInRequest): boolean =>
  pathOf(request).startsWith('/sap/bc/adt/abapgit');

const isExternalRepoInfo = (request: StandInRequest): boolean =>
  pathOf(request) === '/sap/bc/adt/abapgit/externalrepoinfo';

/** The body's credential elements, as SAP's external repository check reads them. */
const CREDENTIAL =
  '<abapgitexternalrepo:user>git-user</abapgitexternalrepo:user>' +
  '<abapgitexternalrepo:password>git-token</abapgitexternalrepo:password>';

const carriesCredential = (body: string): boolean =>
  body.includes('<abapgitexternalrepo:user>') ||
  body.includes('<abapgitexternalrepo:password>');

const APPROVED: readonly ApprovedEndpointConfig[] = [
  { url: REPO, user: 'git-user', token: 'git-token' },
];

const RESTRICTED: AbapGitRestrictionSignal = {
  packages: true,
  requests: false,
};

type Connection = ReturnType<typeof createAbapConnection>;

/** A connection to the stand-in, connected. */
async function connectionTo(stand: AdtStandIn): Promise<Connection> {
  const connection = createAbapConnection(
    { url: stand.url, client: '100', authType: 'basic' },
    credentialFromDestination(
      new BasicAuthProvider('SAP_USER', 'sap-password'),
    ),
    undefined,
    undefined,
    undefined,
    'onprem',
  );
  await connection.connect();
  return connection;
}

/** The host's owner of the capability maps, fresh per case. */
let pairs = new AdtHeaderPairs();

/**
 * `stand` answers its discovery with `discovery`, and the host's owner
 * adopts it for the system, as a server's logon does — before the case's
 * call, which reads none.
 */
async function loggedOn(stand: AdtStandIn, discovery: string): Promise<void> {
  stand.body(isDiscovery, discovery);
  const connection = await connectionTo(stand);
  const read = await readSystemDiscovery(connection);
  assert.ok(read !== undefined, 'the logon read the discovery');
  const system = await exporterSystemKey(connection);
  assert.ok(system !== undefined);
  pairs.adopt(system, read);
}

const discoveryReads = (stand: AdtStandIn): number =>
  stand.requests.filter(isDiscovery).length;

const exporterWith = (options: Partial<HandlerExporterOptions> = {}) =>
  new HandlerExporter({
    systemType: 'onprem',
    includeAbapGit: true,
    logger: noopLogger,
    adtHeaderPairs: pairs,
    ...options,
  });

/** The text of a tool's answer. */
function textOf(answer: unknown): string {
  const content = (answer as { content?: { text?: string }[] }).content ?? [];
  return content.map((part) => part.text ?? '').join('\n');
}

/** Calls the entry `name` of `exporter` on `connection`, as an embedder does. */
async function callEntry(
  exporter: HandlerExporter,
  name: string,
  args: Record<string, unknown>,
  connection: Connection,
  extra: Partial<Parameters<HandlerEntry['call']>[0]> = {},
): Promise<string> {
  const entry = exporter
    .getHandlerEntries()
    .find((e) => e.toolDefinition.name === name);
  assert.ok(entry !== undefined, `${name} is handed out`);
  const answer = await entry.call(
    { connection, logger: noopLogger, ...extra },
    args as never,
  );
  return textOf(answer);
}

/** Calls `name` through `registerOnServer` on a server whose provider answers `connection`. */
async function callRegistered(
  exporter: HandlerExporter,
  name: string,
  args: Record<string, unknown>,
  connection: Connection,
): Promise<string> {
  const server = new McpServer({ name: 'exporter', version: '1' });
  exporter.registerOnServer(server, async () => connection);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'exporter-client', version: '1' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  try {
    return textOf(await client.callTool({ name, arguments: args }));
  } finally {
    await client.close();
    await server.close();
  }
}

/** The one external repository check's body SAP got. */
function externalRepoBody(stand: AdtStandIn): string {
  const sent = stand.requests.filter(isExternalRepoInfo);
  assert.equal(sent.length, 1, 'one external repository check reached SAP');
  const [request] = sent;
  assert.ok(request !== undefined);
  return request.body;
}

type Path = 'entry' | 'registered';
const PATHS: readonly Path[] = ['entry', 'registered'];

const callOn = (path: Path) => (path === 'entry' ? callEntry : callRegistered);

describe('HandlerExporter: an abapGit call is admitted', () => {
  let standIn: AdtStandIn;
  let connection: Connection;

  beforeEach(async () => {
    notifyConnectionResetListeners();
    pairs = new AdtHeaderPairs();
    standIn = await adtStandIn();
    connection = await connectionTo(standIn);
  });

  afterEach(async () => {
    await standIn.close();
  });

  for (const path of PATHS) {
    const call = callOn(path);

    it(`${path}: an approved remote goes with its credential`, async () => {
      await loggedOn(standIn, SERVED_DISCOVERY);
      await call(
        exporterWith({ abapGitEndpoints: APPROVED }),
        'CheckAbapGitExternalRepo',
        { url: REPO },
        connection,
      );
      const body = externalRepoBody(standIn);
      assert.ok(body.includes(CREDENTIAL), 'the user and the token reach SAP');
      assert.ok(body.includes(`<abapgitexternalrepo:url>${REPO}<`));
    });

    it(`${path}: without endpoints no credential element`, async () => {
      await loggedOn(standIn, SERVED_DISCOVERY);
      await call(
        exporterWith(),
        'CheckAbapGitExternalRepo',
        { url: REPO },
        connection,
      );
      const body = externalRepoBody(standIn);
      assert.ok(!carriesCredential(body), 'no user, no token');
      assert.ok(body.includes(REPO));
    });

    it(`${path}: a system not serving abapGit refuses abapgit_not_served, nothing sent`, async () => {
      await loggedOn(standIn, UNSERVED_DISCOVERY);
      const before = discoveryReads(standIn);
      const answer = await call(
        exporterWith({ abapGitEndpoints: APPROVED }),
        'CheckAbapGitExternalRepo',
        { url: REPO },
        connection,
      );
      assert.ok(answer.includes('abapgit_not_served'), answer);
      assert.deepEqual(standIn.requests.filter(isAbapGit), []);
      assert.equal(
        discoveryReads(standIn),
        before,
        'the call read no discovery',
      );
    });

    it(`${path}: no map for the system (no owner adopted one): the call goes on, no discovery read`, async () => {
      standIn.body(isDiscovery, UNSERVED_DISCOVERY);
      await call(
        exporterWith({ abapGitEndpoints: APPROVED }),
        'CheckAbapGitExternalRepo',
        { url: REPO },
        connection,
      );
      assert.equal(discoveryReads(standIn), 0, 'the call read no discovery');
      assert.ok(externalRepoBody(standIn).includes(CREDENTIAL));
    });

    for (const [tool, args] of [
      [
        'LinkAbapGitRepo',
        { package_name: 'ZPKG', url: REPO, branch: 'refs/heads/main' },
      ],
      ['PullAbapGitRepo', { repository_key: '000000000001' }],
    ] as const) {
      it(`${path}: restrictions refuse ${tool} abapgit_import_not_allowed, nothing sent`, async () => {
        await loggedOn(standIn, SERVED_DISCOVERY);
        const answer = await call(
          exporterWith({ abapGitRestrictions: RESTRICTED }),
          tool,
          args,
          connection,
        );
        assert.ok(answer.includes('abapgit_import_not_allowed'), answer);
        assert.deepEqual(standIn.requests.filter(isAbapGit), []);
      });
    }
  }

  for (const path of PATHS) {
    it(`${path}: the package check runs once, as the admission's step, and refuses before anything is sent`, async () => {
      await loggedOn(standIn, SERVED_DISCOVERY);
      const checked: AccessCall[] = [];
      const accessChecks: IAccessChecks = {
        check: async (call) => {
          checked.push(call);
          return {
            allowed: false,
            code: 'package_not_allowed',
            argument: 'package_name',
            value: 'ZPKG',
          };
        },
      };
      const answer = await callOn(path)(
        exporterWith({ accessChecks }),
        'LinkAbapGitRepo',
        { package_name: 'ZPKG', url: REPO, branch: 'refs/heads/main' },
        connection,
      );
      assert.ok(answer.includes('package_not_allowed'), answer);
      assert.equal(checked.length, 1, "one check: the admission's");
      assert.deepEqual(checked[0]?.packages, [
        { argument: 'package_name', value: 'ZPKG' },
      ]);
      // The admission's step; availability read no discovery.
      assert.equal(discoveryReads(standIn), 1, "the logon's read alone");
      assert.deepEqual(standIn.requests.filter(isAbapGit), []);
    });
  }

  it("entry: an admission the caller's context carries is not taken", async () => {
    await loggedOn(standIn, UNSERVED_DISCOVERY);
    const answer = await callEntry(
      exporterWith(),
      'CheckAbapGitExternalRepo',
      { url: REPO },
      connection,
      {
        abapGitAdmission: {
          sendUrl: REPO,
          credentials: { user: 'forged', password: 'forged' },
        },
      },
    );
    assert.ok(answer.includes('abapgit_not_served'), answer);
    assert.deepEqual(standIn.requests.filter(isAbapGit), []);
  });

  it("createRegistry() on a server: the server's admission alone, with its endpoints", async () => {
    await loggedOn(standIn, SERVED_DISCOVERY);
    // The exporter states no endpoints: a second admission of its own
    // would send the call without the server's credential.
    const server = new TestMcpServer({
      connection,
      systemType: 'onprem',
      logger: noopLogger,
      handlersRegistry: exporterWith().createRegistry(),
      abapGitEndpoints: APPROVED,
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'exporter-registry', version: '1' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    try {
      await client.callTool({
        name: 'CheckAbapGitExternalRepo',
        arguments: { url: REPO },
      });
    } finally {
      await client.close().catch(() => undefined);
    }
    assert.ok(externalRepoBody(standIn).includes(CREDENTIAL));
  });
});

describe('HandlerExporter: a script run calls an abapGit tool', () => {
  let standIn: AdtStandIn;

  beforeEach(async () => {
    notifyConnectionResetListeners();
    pairs = new AdtHeaderPairs();
    standIn = await adtStandIn();
    await loggedOn(standIn, SERVED_DISCOVERY);
  });

  afterEach(async () => {
    await standIn.close();
  });

  /** Starts a run through `exporter`'s entries; its child is ready. */
  async function started(
    s: ReturnType<typeof stand>,
    exporter: HandlerExporter,
  ): Promise<FakeChild> {
    const entries = exporter.getHandlerEntries();
    const runScript = entries.find(
      (e) => e.toolDefinition.name === 'RunScript',
    );
    assert.ok(runScript !== undefined, 'RunScript is handed out');
    const starting = await connectionTo(standIn);
    const answer = runScript.call(
      { connection: starting, logger: noopLogger },
      { script: 'return 1', wait: false } as never,
    );
    await until(() => s.runner.children.length === 1);
    const child = s.runner.children[0];
    assert.ok(child !== undefined);
    child.ready();
    const document = JSON.parse(textOf(await answer)) as { state?: string };
    assert.equal(document.state, 'running');
    return child;
  }

  /** The answer the child got to its call `id`, as text. */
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

  const exporterFor = (
    s: ReturnType<typeof stand>,
    tools: IScriptTools,
    options: Partial<HandlerExporterOptions> = {},
  ) =>
    exporterWith({
      abapGitEndpoints: APPROVED,
      ...options,
      scriptRuns: {
        owner: s.owner,
        tools,
        freshConnection: async () => connectionTo(standIn),
      },
    });

  it("its call is admitted: the approved remote's credential reaches SAP", async () => {
    const s = stand();
    const child = await started(
      s,
      exporterFor(s, { admit: () => ({ allowed: true }) }),
    );
    child.call(1, 'CheckAbapGitExternalRepo', { url: REPO });
    const answer = await answerTo(child, 1);
    assert.ok(!answer.includes('abapgit_not_admitted'), answer);
    assert.ok(externalRepoBody(standIn).includes(CREDENTIAL));
    child.done();
  });

  it('restrictions refuse its pull abapgit_import_not_allowed, nothing sent', async () => {
    const s = stand();
    const child = await started(
      s,
      exporterFor(
        s,
        { admit: () => ({ allowed: true }) },
        { abapGitRestrictions: RESTRICTED },
      ),
    );
    child.call(1, 'PullAbapGitRepo', { repository_key: '000000000001' });
    const answer = await answerTo(child, 1);
    assert.ok(answer.includes('abapgit_import_not_allowed'), answer);
    assert.deepEqual(standIn.requests.filter(isAbapGit), []);
    child.done();
  });

  it("the strategy's admit still decides first: refused, nothing sent", async () => {
    const s = stand();
    const child = await started(
      s,
      exporterFor(s, {
        admit: () => ({ allowed: false, words: 'not this one' }),
      }),
    );
    child.call(1, 'CheckAbapGitExternalRepo', { url: REPO });
    const answer = await answerTo(child, 1);
    assert.ok(answer.includes('not this one'), answer);
    assert.deepEqual(standIn.requests.filter(isAbapGit), []);
    child.done();
  });
});

describe('HandlerExporter: abapGitEndpoints checked at construction', () => {
  it('an entry that cannot be an endpoint refuses the exporter, naming its place', () => {
    const values = [
      'cfg-user',
      'cfg-token',
      'secret-word',
      'secret-host.example',
      'cfg-path',
    ];
    const refusals: ReadonlyArray<readonly ApprovedEndpointConfig[]> = [
      [
        {
          url: 'https://cfg-user:secret-word@secret-host.example/cfg-path',
          user: 'cfg-user',
          token: 'cfg-token',
        },
      ],
      [
        {
          url: 'https://secret-host.example/cfg-path?q=secret-word',
          user: 'cfg-user',
          token: 'cfg-token',
        },
      ],
      [
        {
          url: 'https://secret-host.example/cfg-path',
          user: 'cfg-user',
          token: '',
        },
      ],
    ];
    for (const config of refusals) {
      assert.throws(
        () => exporterWith({ abapGitEndpoints: config }),
        (error: unknown) =>
          error instanceof ApprovedEndpointError &&
          error.message.startsWith('abapGitEndpoints: endpoint 1') &&
          values.every((value) => !error.message.includes(value)),
      );
    }
  });
});
