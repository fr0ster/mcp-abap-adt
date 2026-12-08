/**
 * One admission-and-execution boundary (spec §6.1): a call through the
 * model's path — an MCP client, the raw-request seam, the SDK's validation,
 * the registered wrapper — and the same call through `admitAndExecute` with
 * the instance's own call site answer byte for byte the same, whatever
 * decides it: an allowed call, a tool not offered, a denied tool, bad
 * arguments, the raw abapGit refusal, a package or a request outside the
 * access lists, a lock handle the instance does not hold.
 *
 * The site's answer is read as the client reads the model's (the result
 * schema it parses with), then both are compared as JSON text.
 *
 * Each side runs on an instance of its own, built alike, so neither sees
 * what the other's call left behind. Runs in the unit suite; nothing leaves
 * the process (a recording connection answers every request).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { CompactModifyHandlersGroup } from '../../../../compact-modify/src/group';
import {
  admitAndExecute,
  type CallSite,
  executeValidated,
} from '../../../embeddable/admission/admitAndExecute';
import { EmbeddableMcpServer } from '../../../embeddable/EmbeddableMcpServer';
import type { IAccessChecks } from '../../../lib/access/accessChecks';
import {
  parsePackageEntry,
  parseRequestEntry,
} from '../../../lib/access/accessLists';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import { listedAccessChecks } from '../../../lib/access/listedAccessChecks';
import { withoutDenied } from '../../../lib/access/withoutDenied';
import { noopLogger } from '../../../lib/handlerLogger';
import { AbapGitHandlersGroup } from '../../../lib/handlers/groups/AbapGitHandlersGroup';
import { HighLevelHandlersGroup } from '../../../lib/handlers/groups/HighLevelHandlersGroup';
import { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { recordingConnection } from '../../helpers/recordingConnection';

const NAME = 'parity';

/** The instance, its call site within reach of the test. */
class SiteServer extends EmbeddableMcpServer {
  site() {
    return this.callSite();
  }
}

type Build = () => SiteServer;

const onprem =
  (checks?: IAccessChecks): Build =>
  () =>
    new SiteServer({
      connection: recordingConnection(),
      systemType: 'onprem',
      logger: noopLogger,
      exposition: ['readonly', 'high'],
      structuredContent: true,
      ...(checks !== undefined ? { accessChecks: checks } : {}),
    });

const withRegistry =
  (
    systemType: 'onprem' | 'cloud',
    registry: () => CompositeHandlersRegistry,
  ): Build =>
  () =>
    new SiteServer({
      connection: recordingConnection(),
      systemType,
      logger: noopLogger,
      handlersRegistry: registry(),
      structuredContent: true,
    });

/** The model's path: a client's `tools/call`, its result as the client reads it. */
async function throughTheModel(
  server: SiteServer,
  name: string,
  args: Record<string, unknown>,
): Promise<string> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'parity', version: '1' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  try {
    return JSON.stringify(await client.callTool({ name, arguments: args }));
  } finally {
    await client.close();
  }
}

const CASES: ReadonlyArray<
  readonly [string, Build, string, Record<string, unknown>, string]
> = [
  [
    'an allowed call',
    onprem(),
    'GetClass',
    { class_name: 'ZC' },
    '\\"success\\":true',
  ],
  [
    'a tool not offered',
    onprem(),
    'NoSuchTool',
    {},
    'Tool NoSuchTool not found',
  ],
  [
    'a denied tool',
    withRegistry(
      'onprem',
      () =>
        new CompositeHandlersRegistry(
          withoutDenied(
            [new HighLevelHandlersGroup(noConnectionContext())],
            [parseDeniedEntry('CreateClass', NAME)],
          ),
        ),
    ),
    'CreateClass',
    { class_name: 'ZC', package_name: 'ZFOO', description: 'D' },
    'Tool CreateClass not found',
  ],
  [
    'bad arguments',
    onprem(),
    'GetClass',
    { class_name: 42 },
    'Invalid arguments for tool GetClass',
  ],
  [
    'the raw abapGit refusal',
    withRegistry(
      'cloud',
      () =>
        new CompositeHandlersRegistry([
          new AbapGitHandlersGroup(noConnectionContext()),
        ]),
    ),
    'PullAbapGitRepo',
    { repository_key: 'K1', transport_request: 'A4HK900123', background: true },
    'abapgit_background_not_declared',
  ],
  [
    'a package outside the allowed packages',
    onprem(
      listedAccessChecks({
        allowedPackages: [parsePackageEntry('Z*', NAME)],
      }),
    ),
    'CreateClass',
    { class_name: 'ZC', package_name: 'YFOO', description: 'D' },
    'package_not_allowed',
  ],
  [
    'a request outside the allowed requests',
    onprem(
      listedAccessChecks({
        allowedRequests: [parseRequestEntry('B4HK*', NAME)],
      }),
    ),
    'CreateClass',
    {
      class_name: 'ZC',
      package_name: 'ZFOO',
      description: 'D',
      transport_request: 'A4HK900123',
    },
    'request_not_allowed',
  ],
  [
    'a lock handle the instance does not hold',
    withRegistry(
      'onprem',
      () =>
        new CompositeHandlersRegistry([
          new CompactModifyHandlersGroup(noConnectionContext()),
        ]),
    ),
    'HandlerLock',
    {
      action: 'unlock',
      object_type: 'CLASS',
      object_name: 'ZC',
      lock_handle: 'FOREIGN',
    },
    'lock_handle is not held by this instance',
  ],
];

describe('the model’s path and admitAndExecute answer alike', () => {
  for (const [what, build, name, args, decided] of CASES) {
    it(what, async () => {
      const model = await throughTheModel(build(), name, args);
      // The answer as a client reads it off the wire: the client parses a
      // result with this schema, which orders its keys.
      const site = JSON.stringify(
        CallToolResultSchema.parse(
          await admitAndExecute(build().site(), name, args),
        ),
      );
      assert.ok(model.includes(decided), model);
      if (what === 'an allowed call') {
        assert.ok(model.includes('"structuredContent":'), model);
      }
      assert.equal(site, model);
    });
  }
});

describe('the model’s call is registered in the tick it arrives', () => {
  it('executeValidated reaches the site’s registration before anything is awaited', async () => {
    const site = onprem()().site();
    let tracked = false;
    const spied: CallSite = {
      ...site,
      track: <T>(name: string, run: (signal: AbortSignal) => Promise<T>) => {
        tracked = true;
        return site.track(name, run);
      },
    };
    const answer = executeValidated(spied, 'GetClass', { class_name: 'ZC' });
    assert.equal(tracked, true);
    assert.ok(JSON.stringify(await answer).includes('\\"success\\":true'));
  });
});
