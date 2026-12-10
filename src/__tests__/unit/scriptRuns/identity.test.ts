/**
 * A script run's connection identity (spec §2.2 "connection identity is not
 * ownership", §5): the SAP user the starting session's connection
 * authenticates as — what SAP's `systeminformation` names —, never a stated
 * responsible, a login or an embedder's principal; refused before anything
 * is reserved when no system or no user can be established; a run whose own
 * connection authenticates as another user fails `script_owner_mismatch`.
 * The run's owner is its session's key, never this identity.
 *
 * Runs in the unit suite: a built instance against the ADT stand-in (a
 * local HTTP server), an injected instance on recording connections.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import { noopLogger } from '../../../lib/handlerLogger';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import { runWithRequestContext } from '../../../lib/requestContext';
import { resolveScriptCaller } from '../../../lib/scriptRuns/identity';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import { SCRIPT_OWNER_MISMATCH_WORDS } from '../../../lib/scriptRuns/run';
import { adtStandIn } from '../../helpers/adtStandIn';
import { StandServer, silent } from '../backgroundRuns/harness';
import {
  boundRuns,
  fakeRunner,
  RecordingStore,
  sapConnection,
  settledWithin,
  until,
} from './runHarness';

/** A built instance whose script-run source a case reads. */
class BuiltServer extends StandServer {
  source() {
    return this.scriptRunSource(new AbortController().signal);
  }
}

/** An instance on an injected connection. */
class InjectedServer extends BaseMcpServer {
  constructor(
    connection: IAbapConnection,
    options: { principal?: string; system?: string } = {},
  ) {
    super({
      name: 'injected',
      logger: noopLogger,
      systemType: 'onprem',
      ...(options.principal !== undefined
        ? { scriptRunPrincipal: options.principal }
        : {}),
    });
    this.setConnectionContext({
      kind: 'injected',
      connection,
      ...(options.system !== undefined ? { system: options.system } : {}),
    });
  }
  source() {
    return this.scriptRunSource(new AbortController().signal);
  }
}

describe('resolveScriptCaller', () => {
  it('refuses script_runs_unavailable without a system, asking no user', async () => {
    let asked = false;
    assert.deepEqual(
      await resolveScriptCaller({
        system: undefined,
        client: '',
        user: async () => {
          asked = true;
          return 'U';
        },
      }),
      { refused: 'script_runs_unavailable' },
    );
    assert.equal(asked, false);
  });

  it('refuses script_owner_unknown without a user', async () => {
    for (const user of [undefined, '', '  ']) {
      assert.deepEqual(
        await resolveScriptCaller({
          system: 'S',
          client: '1',
          user: async () => user,
        }),
        { refused: 'script_owner_unknown' },
      );
    }
  });
});

describe("a built connection's identity", () => {
  it('is the SAP user its session authenticates as: a stated responsible and the login change nothing', async () => {
    const standIn = await adtStandIn();
    try {
      standIn.systemInformation('RUN_USER');
      const server = new BuiltServer({
        name: 'owner',
        logger: silent,
        systemType: 'onprem',
      });
      server.use({
        settings: {
          url: standIn.url,
          client: '100',
          authType: 'basic',
          username: 'LOGIN_USER',
        },
        credential: new BasicAuthProvider('LOGIN_USER', 'secret'),
        systemContext: { responsible: 'CONFIGURED_RESPONSIBLE' },
      });
      const source = await runWithRequestContext(
        { responsible: 'HEADER_RESPONSIBLE', login: 'HEADER_LOGIN' },
        () => server.source(),
      );
      assert.ok('snapshot' in source);
      assert.equal(source.caller.user, 'RUN_USER');
      assert.equal(source.caller.client, '100');
      assert.equal(source.snapshot.expectedUser, 'RUN_USER');
      await server.terminalClose();
    } finally {
      await standIn.close();
    }
  });

  it('an unknown user (systeminformation absent) is refused before anything is reserved', async () => {
    const standIn = await adtStandIn();
    try {
      standIn.systemInformation(null);
      const server = new BuiltServer({
        name: 'owner',
        logger: silent,
        systemType: 'onprem',
        systemContextResolver: null,
      });
      server.use({
        settings: {
          url: standIn.url,
          client: '100',
          authType: 'basic',
          username: 'LOGIN_USER',
        },
        credential: new BasicAuthProvider('LOGIN_USER', 'secret'),
      });
      // The identity check needs a known user: with none, nothing is
      // reserved.
      assert.deepEqual(await server.source(), {
        refused: 'script_owner_unknown',
      });
      await server.terminalClose();
    } finally {
      await standIn.close();
    }
  });
});

describe("an injected connection's identity", () => {
  it('is the SAP user the starting connection authenticates as: a stated principal changes nothing', async () => {
    const starting = sapConnection('starting', 'EMBEDDED_SAP');
    const server = new InjectedServer(starting, { principal: 'principal-7' });
    const source = await server.source();
    assert.ok('snapshot' in source);
    assert.deepEqual(source.caller, {
      system: JSON.stringify(['http', 'https://example.com', '']),
      client: '',
      user: 'EMBEDDED_SAP',
    });
    assert.equal(source.snapshot.expectedUser, 'EMBEDDED_SAP');
  });

  it('needs no stated principal', async () => {
    const server = new InjectedServer(sapConnection('starting', 'U'));
    const source = await server.source();
    assert.ok('snapshot' in source);
    assert.equal(source.caller.user, 'U');
  });

  it('with neither a URL nor a stated system: script_runs_unavailable', async () => {
    const connection = sapConnection('starting', 'U');
    connection.getBaseUrl = async () => undefined as never;
    const server = new InjectedServer(connection, { principal: 'p' });
    assert.deepEqual(await server.source(), {
      refused: 'script_runs_unavailable',
    });
  });

  it('a run whose own connection authenticates as another SAP user fails script_owner_mismatch and is logged off', async (t) => {
    const events: string[] = [];
    const starting = sapConnection('starting', 'EMBEDDED_SAP', events);
    const runs = sapConnection('run', 'ANOTHER_SAP', events);
    registerFreshConnectionFactory(starting, async () => runs);
    const server = new InjectedServer(starting, { principal: 'p' });
    const source = await server.source();
    assert.ok('snapshot' in source);
    const runner = fakeRunner(events);
    const store = new RecordingStore(events);
    const owner = new ScriptRunOwner({ store, runner });
    // A red case leaves no run behind.
    t.after(() => owner.killAll());
    const started = await settledWithin(
      owner.start({
        instance: server,
        runs: boundRuns(store),
        script: 'return 1',
        snapshot: source.snapshot,
      }),
    );
    assert.ok('handle' in started);
    assert.equal(started.state, 'failed');
    assert.deepEqual(started.error, { message: SCRIPT_OWNER_MISMATCH_WORDS });
    assert.equal(runner.children.length, 0);
    await until(() => events.includes('logoff run'));
  });
});
