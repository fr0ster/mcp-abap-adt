/**
 * The four resource tools on an embedder's instances (spec §3, §4, §11
 * "Sessions" and "Resources"): `WriteResource`, `ReadResource`,
 * `ListResources`, `DiscardResource` answer each resource's `scope`; a
 * session resource is its long session's alone — two sessions of one SAP
 * user see nothing of each other, and an unknown URI and another session's
 * answer alike —; a global one is read, listed and discarded from any
 * session, of another SAP user too; an operator script is read with scope
 * `operator`, neither listed nor discarded; the end of a session drops its
 * session resources and leaves the globals; a text over the bound is
 * refused naming the bound and the setting; none of the four sends anything
 * to SAP.
 *
 * Runs in `npm test`; temporary directories, recording connections, nothing
 * leaves the process.
 */

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { standaloneResourceStore } from '../../../../server-runtime/src/resourceStore';
import { EmbeddableMcpServer } from '../../../embeddable/EmbeddableMcpServer';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { resourceTooLargeWords } from '../../../lib/auth/serverRefusal';
import { closeInstance } from '../../../lib/instanceClose';
import type { IResourceStore } from '../../../lib/resources/index';
import type { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import { LiveSessionKeys } from '../../../lib/state/sessionKeys';
import { fullToolSet, registryOf } from '../../../lib/toolSet';
import {
  type RecordingConnection,
  recordingConnection,
} from '../../helpers/recordingConnection';
import { clientOf } from '../backgroundRuns/harness';
import { stand } from '../scriptRuns/runHarness';

afterEach(resetProcessLatchForTests);

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'mcp-test-resource-tools-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/** A script-run owner over `resources`, as the launchers build one. */
function ownerWith(resources: IResourceStore): ScriptRunOwner {
  return Object.assign(stand().owner, { resources });
}

interface Session {
  readonly server: EmbeddableMcpServer;
  readonly connection: RecordingConnection;
  readonly call: Awaited<ReturnType<typeof clientOf>>['call'];
  readonly close: () => Promise<void>;
}

/** One long session: an instance of its own (an embedder's), the given registry. */
async function session(
  owner: ScriptRunOwner,
  keys: LiveSessionKeys,
  principal: string,
): Promise<Session> {
  const connection = recordingConnection();
  const server = new EmbeddableMcpServer({
    connection,
    systemType: 'onprem',
    scriptRunPrincipal: principal,
    handlersRegistry: registryOf(fullToolSet, 'stdio', { dataTools: false }),
    scriptRuns: { owner, tools: 'full', scope: 'all' },
    liveSessionKeys: keys,
  });
  const client = await clientOf(server);
  return {
    server,
    connection,
    call: client.call,
    close: async () => {
      await client.close();
      await closeInstance(server);
    },
  };
}

describe('the four resource tools', () => {
  it('session resources: two sessions of one user see nothing of each other; an unknown URI answers alike', async () => {
    const store = standaloneResourceStore({ directory: join(root, 'dir') });
    const owner = ownerWith(store);
    const keys = new LiveSessionKeys({ stores: [store] });
    const one = await session(owner, keys, 'ALICE');
    const two = await session(owner, keys, 'ALICE');
    try {
      const write = await one.call('WriteResource', { text: 'mine' });
      assert.equal(write.isError, false);
      assert.deepEqual(Object.keys(write.payload).sort(), [
        'bytes',
        'kind',
        'mime_type',
        'scope',
        'uri',
      ]);
      assert.equal(write.payload.scope, 'session');
      assert.equal(write.payload.kind, 'transfer');
      const uri = String(write.payload.uri);

      const read = await one.call('ReadResource', { uri });
      assert.equal(read.payload.text, 'mine');
      assert.equal(read.payload.scope, 'session');
      assert.deepEqual(
        (await one.call('ListResources', {})).payload.resources,
        [write.payload],
      );

      const unknown = 'mcp-abap://resource/ffffffffffffffffffffffffffffffff';
      for (const tool of ['ReadResource', 'DiscardResource']) {
        const foreign = await two.call(tool, { uri });
        const missing = await two.call(tool, { uri: unknown });
        assert.equal(foreign.payload.error, 'resource_not_available');
        assert.deepEqual(foreign, missing);
      }
      assert.deepEqual(
        (await two.call('ListResources', {})).payload.resources,
        [],
      );

      const discarded = await one.call('DiscardResource', { uri });
      assert.deepEqual(discarded.payload, { discarded: uri });
      assert.equal(
        (await one.call('ReadResource', { uri })).payload.error,
        'resource_not_available',
      );
    } finally {
      await one.close();
      await two.close();
    }
  });

  it('a third, new session inherits nothing', async () => {
    const store = standaloneResourceStore();
    const owner = ownerWith(store);
    const keys = new LiveSessionKeys({ stores: [store] });
    const first = await session(owner, keys, 'ALICE');
    const uri = String(
      (await first.call('WriteResource', { kind: 'script', text: 'return 1' }))
        .payload.uri,
    );
    // Without a resource directory a script is a session resource.
    assert.equal(
      (await first.call('ReadResource', { uri })).payload.scope,
      'session',
    );
    await first.close();
    const third = await session(owner, keys, 'ALICE');
    try {
      assert.equal(
        (await third.call('ReadResource', { uri })).payload.error,
        'resource_not_available',
      );
      assert.deepEqual(
        (await third.call('ListResources', {})).payload.resources,
        [],
      );
    } finally {
      await third.close();
    }
  });

  it('a global resource written in one session is read, listed and discarded from another, of another SAP user', async () => {
    const store = standaloneResourceStore({ directory: join(root, 'dir') });
    const owner = ownerWith(store);
    const keys = new LiveSessionKeys({ stores: [store] });
    const alice = await session(owner, keys, 'ALICE');
    const bob = await session(owner, keys, 'BOB');
    try {
      const write = await alice.call('WriteResource', {
        kind: 'checkpoint',
        text: 'saved',
      });
      assert.equal(write.payload.scope, 'global');
      const uri = String(write.payload.uri);
      const read = await bob.call('ReadResource', { uri });
      assert.equal(read.payload.text, 'saved');
      assert.equal(read.payload.scope, 'global');
      assert.deepEqual(
        (await bob.call('ListResources', {})).payload.resources,
        [write.payload],
      );
      assert.deepEqual((await bob.call('DiscardResource', { uri })).payload, {
        discarded: uri,
      });
      assert.equal(
        (await alice.call('ReadResource', { uri })).payload.error,
        'resource_not_available',
      );
    } finally {
      await alice.close();
      await bob.close();
    }
  });

  it('the end of a session drops its session resources and leaves the globals', async () => {
    const store = standaloneResourceStore({ directory: join(root, 'dir') });
    const owner = ownerWith(store);
    const keys = new LiveSessionKeys({ stores: [store] });
    const ending = await session(owner, keys, 'ALICE');
    const key = ending.server.sessionKey;
    assert.ok(key !== undefined);
    await ending.call('WriteResource', { text: 'session' });
    const global = String(
      (await ending.call('WriteResource', { kind: 'script', text: 'g' }))
        .payload.uri,
    );
    assert.equal((await store.list(key)).length, 2);
    await ending.close();
    assert.deepEqual(
      (await store.list(key)).map((ref) => ref.uri),
      [global],
    );
    const later = await session(owner, keys, 'BOB');
    try {
      assert.equal(
        (await later.call('ReadResource', { uri: global })).payload.text,
        'g',
      );
    } finally {
      await later.close();
    }
  });

  it('an operator script: scope operator, not listed, not discarded', async () => {
    const scripts = join(root, 'operator');
    await mkdir(scripts);
    await writeFile(join(scripts, 'report.js'), 'return 3;');
    const store = standaloneResourceStore({ scriptDirectory: scripts });
    const owner = ownerWith(store);
    const keys = new LiveSessionKeys({ stores: [store] });
    const one = await session(owner, keys, 'ALICE');
    try {
      const uri = 'mcp-abap://scripts/report.js';
      const read = await one.call('ReadResource', { uri });
      assert.equal(read.payload.scope, 'operator');
      assert.equal(read.payload.text, 'return 3;');
      assert.deepEqual(
        (await one.call('ListResources', {})).payload.resources,
        [],
      );
      assert.equal(
        (await one.call('DiscardResource', { uri })).payload.error,
        'resource_not_available',
      );
      assert.deepEqual(await readdir(scripts), ['report.js']);
    } finally {
      await one.close();
    }
  });

  it('a text over the bound is refused resource_too_large, naming the bound and the setting', async () => {
    const store = standaloneResourceStore({ maxMegabytes: 5 });
    const owner = ownerWith(store);
    const one = await session(owner, new LiveSessionKeys(), 'ALICE');
    try {
      const refused = await one.call('WriteResource', {
        text: 'x'.repeat(5 * 1024 * 1024 + 1),
      });
      assert.equal(refused.payload.error, 'resource_too_large');
      assert.equal(refused.payload.message, resourceTooLargeWords(5));
      assert.match(String(refused.payload.message), /--resource-max-mb/);
    } finally {
      await one.close();
    }
  });

  it('none of the four sends anything to SAP', async () => {
    const store = standaloneResourceStore({ directory: join(root, 'dir') });
    const one = await session(ownerWith(store), new LiveSessionKeys(), 'ALICE');
    try {
      const uri = String(
        (await one.call('WriteResource', { text: 't' })).payload.uri,
      );
      await one.call('ReadResource', { uri });
      await one.call('ListResources', {});
      await one.call('DiscardResource', { uri });
      assert.deepEqual(one.connection.requests, []);
    } finally {
      await one.close();
    }
  });
});
