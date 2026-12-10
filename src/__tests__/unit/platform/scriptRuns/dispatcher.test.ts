/**
 * The platform part of a script run's dispatcher (the rest:
 * `unit/scriptRuns/dispatcher.test.ts`): dispatch after eviction on a built
 * connection, against the ADT stand-in, a local HTTP server.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import { CompositeHandlersRegistry } from '../../../../lib/handlers/registry/CompositeHandlersRegistry';
import { endConnection } from '../../../../lib/ownedConnections';
import { ScriptRunOwner } from '../../../../lib/scriptRuns/owner';
import { adtStandIn } from '../../../helpers/adtStandIn';
import { StandServer, silent } from '../../backgroundRuns/harness';
import {
  boundRuns,
  fakeRunner,
  RecordingStore,
  type Seen,
  TestGroup,
  testEntries,
  until,
} from '../../scriptRuns/runHarness';

/** A built instance (a source of settings, as http's headers give them). */
class BuiltInstance extends StandServer {
  source() {
    return this.scriptRunSource(new AbortController().signal);
  }
}

describe("a script's call", () => {
  it("dispatch after eviction: a built connection (Streamable HTTP), its session replaced from the evicted instance's settings", async () => {
    const standIn = await adtStandIn();
    try {
      standIn.systemInformation('RUN_USER');
      const seen: Seen[] = [];
      const events: string[] = [];
      const server = new BuiltInstance({
        name: 'built',
        logger: silent,
        systemType: 'onprem',
        transportCloseEndsSession: false,
      });
      server.use({
        settings: {
          url: standIn.url,
          client: '100',
          authType: 'basic',
          username: 'RUN_USER',
        },
        credential: new BasicAuthProvider('RUN_USER', 'secret'),
      });
      server.register(
        new CompositeHandlersRegistry([
          new TestGroup(testEntries({ seen, events })),
        ]),
      );
      const source = await server.source();
      assert.ok('snapshot' in source);
      const runner = fakeRunner(events);
      const store = new RecordingStore(events);
      const runs = boundRuns(store);
      const owner = new ScriptRunOwner({
        store,
        runner,
      });
      const answer = owner.start({
        instance: server,
        runs,
        script: 'return 1',
        snapshot: source.snapshot,
      });
      await until(() => runner.children.length === 1);
      const child = runner.children[0];
      assert.ok(child !== undefined);
      child.ready();
      const started = await answer;
      assert.ok('handle' in started && started.state === 'running');
      child.call(1, 'Echo', { text: 'before' });
      await until(() => child.sent.length === 2);
      const first = seen[0]?.context.connection;
      assert.ok(first !== undefined);
      // The pool evicts the instance; then SAP ends the run's session.
      await server.dispose();
      await server.terminalClose();
      await endConnection(first);
      child.call(2, 'Echo', { text: 'after' });
      await until(() => child.sent.length === 3);
      assert.deepEqual(child.sent[2], {
        type: 'answer',
        id: 2,
        result: { content: [{ type: 'text', text: 'after' }] },
      });
      // A new session of the run's own, from the evicted instance's settings.
      const second = seen[1]?.context.connection;
      assert.ok(second !== undefined);
      assert.notEqual(second, first);
      await owner.stop(started.handle, runs, 'stop');
    } finally {
      await standIn.close();
    }
  });
});
