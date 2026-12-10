/**
 * The platform part of the four resource tools (the rest:
 * `unit/resources/resourceTools.test.ts`): an operator script, read from a
 * directory on disk with scope `operator`, neither listed nor discarded —
 * the file is still there after the refused discard.
 */

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { standaloneResourceStore } from '../../../../../server-runtime/src/resourceStore';
import { EmbeddableMcpServer } from '../../../../embeddable/EmbeddableMcpServer';
import { resetProcessLatchForTests } from '../../../../lib/activeTools';
import { closeInstance } from '../../../../lib/instanceClose';
import type { IResourceStore } from '../../../../lib/resources/index';
import type { ScriptRunOwner } from '../../../../lib/scriptRuns/owner';
import { LiveSessionKeys } from '../../../../lib/state/sessionKeys';
import { fullToolSet, registryOf } from '../../../../lib/toolSet';
import {
  type RecordingConnection,
  recordingConnection,
} from '../../../helpers/recordingConnection';
import { clientOf } from '../../backgroundRuns/harness';
import { stand } from '../../scriptRuns/runHarness';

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
});
