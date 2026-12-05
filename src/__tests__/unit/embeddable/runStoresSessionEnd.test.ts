/**
 * Every live-key registry a server makes holds the run stores it is given
 * (spec §2.3; ruling: both run stores are session-scoped stores): the end of
 * an instance's long session tells the script-run store and the
 * background-run store to drop the key's records (`endSession`), after the
 * session's runs were stopped — as it tells the resource store.
 *
 * Runs in the unit suite: an instance with no connection, recording stores.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import { sessionStoresOf } from '../../../embeddable/sessionStores';
import { noopLogger } from '../../../lib/handlerLogger';
import { closeInstance } from '../../../lib/instanceClose';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import type { SessionKey } from '../../../lib/state/sessionKeys';
import { fakeRunner, RecordingStore } from '../scriptRuns/runHarness';

/** A server instance with no tools of its own. */
class RunServer extends BaseMcpServer {}

function stores() {
  const events: string[] = [];
  const scripts = new RecordingStore(events);
  const owner = new ScriptRunOwner({ store: scripts, runner: fakeRunner([]) });
  const background = new InMemoryBackgroundRuns();
  const ended: SessionKey[] = [];
  const end = background.endSession.bind(background);
  background.endSession = (key) => {
    ended.push(key);
    return end(key);
  };
  return { events, scripts, owner, background, ended };
}

describe('the run stores are told when a session ends', () => {
  it("an instance's own registry: its close ends the key in the script-run store and in the background-run store", async () => {
    const s = stores();
    const server = new RunServer({
      name: 'run-stores',
      logger: noopLogger,
      systemType: 'onprem',
      scriptRunOwner: s.owner,
      backgroundRuns: s.background,
    });
    const key = server.sessionKey;
    assert.ok(key !== undefined);
    const ended: SessionKey[] = [];
    const end = s.scripts.endSession.bind(s.scripts);
    s.scripts.endSession = (own) => {
      ended.push(own);
      return end(own);
    };
    await closeInstance(server);
    assert.deepEqual(ended, [key]);
    assert.deepEqual(s.ended, [key]);
  });

  it('sessionStoresOf: each store given, the resource store, the script-run store and the background-run store', () => {
    const s = stores();
    assert.deepEqual(
      sessionStoresOf({
        scriptRunOwner: s.owner,
        backgroundRuns: s.background,
      }),
      [s.scripts, s.background],
    );
    assert.deepEqual(sessionStoresOf({}), []);
  });
});
