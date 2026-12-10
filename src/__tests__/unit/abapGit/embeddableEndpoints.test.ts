/**
 * `EmbeddableMcpServer` takes the approved git endpoints of its instance
 * (`abapGitEndpoints`, 26.5.3): a call whose remote is one of them, or one of
 * its trusted aliases, goes to SAP with that endpoint's credential; any other,
 * and every call of an instance given none, goes without one. A configured
 * entry that cannot be an endpoint refuses the instance at creation, naming
 * its place, never a value. Through real dispatch: `CheckAbapGitExternalRepo`
 * on an on-premise ADT stand-in, the credential read from the body SAP gets.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { EmbeddableMcpServer } from '../../../embeddable/EmbeddableMcpServer';
import {
  type ApprovedEndpointConfig,
  ApprovedEndpointError,
} from '../../../embeddable/index';
import { createAbapConnection } from '../../../lib/connectionFactory';
import { credentialFromDestination } from '../../../lib/credentialSources';
import { noopLogger } from '../../../lib/handlerLogger';
import { AbapGitHandlersGroup } from '../../../lib/handlers/groups/AbapGitHandlersGroup';
import { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import {
  type AdtStandIn,
  adtStandIn,
  type StandInRequest,
} from '../../helpers/adtStandIn';

const REPO = 'https://git.example/org/repo';
const ALIAS = 'https://git.example/org/repo-alias';

const SERVED_DISCOVERY =
  '<?xml version="1.0" encoding="utf-8"?><app:service xmlns:app="http://www.w3.org/2007/app"><app:workspace>' +
  '<app:collection href="/sap/bc/adt/abapgit/repos"/>' +
  '</app:workspace></app:service>';

const pathOf = (request: StandInRequest): string =>
  request.url.split('?')[0] ?? '';

const isDiscovery = (request: StandInRequest): boolean =>
  pathOf(request) === '/sap/bc/adt/discovery';

const isExternalRepoInfo = (request: StandInRequest): boolean =>
  pathOf(request) === '/sap/bc/adt/abapgit/externalrepoinfo';

/** The body's credential elements, as SAP's external repository check reads them. */
const CREDENTIAL =
  '<abapgitexternalrepo:user>git-user</abapgitexternalrepo:user>' +
  '<abapgitexternalrepo:password>git-token</abapgitexternalrepo:password>';

/** Whether the body carries any credential element at all. */
const carriesCredential = (body: string): boolean =>
  body.includes('<abapgitexternalrepo:user>') ||
  body.includes('<abapgitexternalrepo:password>');

const APPROVED: readonly ApprovedEndpointConfig[] = [
  { url: REPO, user: 'git-user', token: 'git-token', aliases: [ALIAS] },
];

/** A connection to the stand-in, connected. */
async function connectionTo(
  stand: AdtStandIn,
): Promise<ReturnType<typeof createAbapConnection>> {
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

function serverFor(
  connection: ReturnType<typeof createAbapConnection>,
  abapGitEndpoints: readonly ApprovedEndpointConfig[] | undefined,
): EmbeddableMcpServer {
  return new EmbeddableMcpServer({
    connection,
    systemType: 'onprem',
    logger: noopLogger,
    handlersRegistry: new CompositeHandlersRegistry([
      new AbapGitHandlersGroup(noConnectionContext()),
    ]),
    ...(abapGitEndpoints !== undefined && { abapGitEndpoints }),
  });
}

/** Calls `CheckAbapGitExternalRepo` for `url`; answers the body SAP got. */
async function checkExternalRepo(
  stand: AdtStandIn,
  server: EmbeddableMcpServer,
  url: string,
): Promise<string> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'embeddable-endpoints', version: '1' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  try {
    await client.callTool({
      name: 'CheckAbapGitExternalRepo',
      arguments: { url },
    });
  } finally {
    await client.close().catch(() => undefined);
  }
  const sent = stand.requests.filter(isExternalRepoInfo);
  assert.equal(sent.length, 1, 'one external repository check reached SAP');
  const [request] = sent;
  assert.ok(request !== undefined);
  return request.body;
}

describe('EmbeddableMcpServer: the approved git endpoints of its instance', () => {
  let stand: AdtStandIn;
  let connection: ReturnType<typeof createAbapConnection>;

  beforeEach(async () => {
    stand = await adtStandIn();
    stand.body(isDiscovery, SERVED_DISCOVERY);
    connection = await connectionTo(stand);
  });

  afterEach(async () => {
    await stand.close();
  });

  it('a call to an approved remote goes with its credential', async () => {
    const body = await checkExternalRepo(
      stand,
      serverFor(connection, APPROVED),
      REPO,
    );
    assert.ok(body.includes(CREDENTIAL), 'the user and the token reach SAP');
    assert.ok(body.includes(`<abapgitexternalrepo:url>${REPO}<`));
  });

  it('a trusted alias sends the configured URL with its credential', async () => {
    const body = await checkExternalRepo(
      stand,
      serverFor(connection, APPROVED),
      ALIAS,
    );
    assert.ok(body.includes(CREDENTIAL), 'the user and the token reach SAP');
    assert.ok(body.includes(`<abapgitexternalrepo:url>${REPO}<`));
    assert.ok(!body.includes(ALIAS), 'the alias itself is not sent');
  });

  it('a remote not approved goes without a credential', async () => {
    const body = await checkExternalRepo(
      stand,
      serverFor(connection, APPROVED),
      'https://git.example/org/other',
    );
    assert.ok(!carriesCredential(body), 'no user, no token');
    assert.ok(body.includes('https://git.example/org/other'));
  });

  it('an instance given no endpoints sends no credential', async () => {
    const body = await checkExternalRepo(
      stand,
      serverFor(connection, undefined),
      REPO,
    );
    assert.ok(!carriesCredential(body), 'no user, no token');
    assert.ok(body.includes(REPO));
  });

  it('an entry that cannot be an endpoint refuses the instance, naming its place', () => {
    // Every value distinctive, so none of them can hide in the words.
    const values = [
      'cfg-user',
      'cfg-token',
      'secret-word',
      'secret-host.example',
      'cfg-path',
      'cfg-alias',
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
          token: 'cfg-token',
          aliases: ['https://secret-host.example/cfg-alias#secret-word'],
        },
      ],
      [
        {
          url: 'https://secret-host.example/cfg-path',
          user: 'cfg-user',
          token: '',
        },
      ],
      [
        {
          url: 'https://secret-host.example/cfg-path',
          user: '',
          token: 'cfg-token',
        },
      ],
    ];
    for (const config of refusals) {
      assert.throws(
        () => serverFor(connection, config),
        (error: unknown) =>
          error instanceof ApprovedEndpointError &&
          error.message.startsWith('abapGitEndpoints: endpoint 1') &&
          values.every((value) => !error.message.includes(value)),
      );
    }
  });
});
