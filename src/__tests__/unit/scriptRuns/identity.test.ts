/**
 * A script run's connection identity (spec §2.2 "connection identity is not
 * ownership", §5): the SAP user the starting session's connection
 * authenticates as — what SAP's `systeminformation` names —, never a stated
 * responsible, a login or an embedder's principal; refused before anything
 * is reserved when no system or no user can be established; a run whose own
 * connection authenticates as another user fails `script_owner_mismatch`.
 * The run's owner is its session's key, never this identity. Over RFC the
 * user is the one the connection's credential logs on with by password,
 * nothing asked of SAP; a logon without a password (SNC) names none. Over
 * HTTP a `2xx` naming no user (7.40's empty `text/html`) is no user.
 *
 * Runs in the unit suite: a built instance against the ADT stand-in (a
 * local HTTP server), an injected instance on recording connections.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  authError,
  isAuthProviderFailure,
  OK,
} from '@mcp-abap-adt/auth-errors';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { IAuthProvider } from '@mcp-abap-adt/interfaces-auth';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import { CurrentCredential } from '../../../lib/auth/currentCredential';
import { createAbapConnection } from '../../../lib/connectionFactory';
import {
  credentialFromDestination,
  heldCredential,
} from '../../../lib/credentialSources';
import { noopLogger } from '../../../lib/handlerLogger';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import { runWithRequestContext } from '../../../lib/requestContext';
import {
  ConnectionUsers,
  resolveScriptCaller,
  sameSapUser,
  sapUserOf,
} from '../../../lib/scriptRuns/identity';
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

/** A connection the server's factory built for an RFC destination, logging on with `provider`. */
const rfcBuilt = (provider: IAuthProvider, held = false) =>
  createAbapConnection(
    {
      connectionType: 'rfc',
      ashost: '127.0.0.1',
      sysnr: '00',
      client: '182',
      language: 'EN',
      authType: 'basic',
    },
    // `held`: as every server-built connection carries it, through the
    // instance's current credential (`CurrentCredential`).
    held
      ? heldCredential(
          new CurrentCredential(credentialFromDestination(provider)),
        )
      : credentialFromDestination(provider),
    undefined,
    undefined,
    undefined,
    'onprem',
  );

/** A logon without a password, as an SNC credential writes one: no `user`, no `passwd`. */
const sncLike: IAuthProvider = {
  kind: 'snc',
  prepare: async () => OK,
  establish: async (logon) =>
    logon.logonParameters({
      snc_mode: '1',
      snc_partnername: 'p:CN=TESTSYS',
      snc_lib: '/opt/sapcrypto/libsapcrypto.so',
    }),
  authorize: async () => OK,
  rejected: async () => OK,
};

describe("an RFC connection's user", () => {
  it("through the server's current credential (CurrentCredential), as a server-built connection holds it: the same password user", async () => {
    const connection = rfcBuilt(
      new BasicAuthProvider('ztest_user', 'secret'),
      true,
    );
    assert.equal(await sapUserOf(connection), 'ZTEST_USER');
  });

  it('a credential that refuses is a failure, thrown, and not kept: the next need asks again', async () => {
    let asked = 0;
    const refusing: IAuthProvider = {
      kind: 'refusing',
      prepare: async () => OK,
      establish: async () => {
        asked += 1;
        return {
          ok: false,
          refusal: authError['logon-target']({
            wire: 'rfc',
            refused: 'logon-parameters',
          }),
        };
      },
      authorize: async () => OK,
      rejected: async () => OK,
    };
    const connection = rfcBuilt(refusing);
    const users = new ConnectionUsers();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await assert.rejects(users.of(connection), (thrown) =>
        isAuthProviderFailure(thrown),
      );
    }
    assert.equal(asked, 2);
  });

  it('is the user its credential logs on with by password, upper case; nothing is asked of SAP', async () => {
    const connection = rfcBuilt(new BasicAuthProvider('ztest_user', 'secret'));
    assert.equal(await sapUserOf(connection), 'ZTEST_USER');
  });

  it('a logon without a password (SNC) names no user: script_owner_unknown, nothing reserved', async () => {
    const connection = rfcBuilt(sncLike);
    assert.equal(await sapUserOf(connection), undefined);
    assert.deepEqual(
      await resolveScriptCaller({
        system: 'TESTSYS',
        client: '182',
        user: () => sapUserOf(connection),
      }),
      { refused: 'script_owner_unknown' },
    );
  });

  it("the run's own connection is compared the same way: another password user differs, the same user in another case does not", async () => {
    const starting = await sapUserOf(
      rfcBuilt(new BasicAuthProvider('ZTEST_USER', 'secret')),
    );
    assert.equal(
      sameSapUser(
        starting,
        await sapUserOf(rfcBuilt(new BasicAuthProvider('another', 'secret'))),
      ),
      false,
    );
    assert.equal(
      sameSapUser(
        starting,
        await sapUserOf(
          rfcBuilt(new BasicAuthProvider('ztest_user', 'other-secret')),
        ),
      ),
      true,
    );
    assert.equal(
      sameSapUser(starting, await sapUserOf(rfcBuilt(sncLike))),
      false,
    );
  });

  it('a connection the factory did not build for RFC is asked systeminformation', async () => {
    assert.equal(
      await sapUserOf(sapConnection('http', 'HTTP_USER')),
      'HTTP_USER',
    );
  });
});

describe("an HTTP connection's user from systeminformation", () => {
  it('a 2xx naming no user (7.40: 200, text/html, an empty body) is none: script_owner_unknown, nothing reserved', async () => {
    const standIn = await adtStandIn();
    try {
      standIn.systemInformation(undefined);
      standIn.body(
        (request) => request.url.includes('/core/http/systeminformation'),
        '',
        { 'content-type': 'text/html' },
      );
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
      // Closed whatever the answer, so a red case ends rather than hangs.
      const answered = await server
        .source()
        .finally(() => server.terminalClose());
      assert.deepEqual(answered, { refused: 'script_owner_unknown' });
    } finally {
      await standIn.close();
    }
  });
});

/** `connection` with its systeminformation requests counted. */
function countingSystemInformation(connection: IAbapConnection) {
  const counted = { requests: 0 };
  const answer = connection.makeAdtRequest.bind(connection);
  connection.makeAdtRequest = ((options) => {
    if (options.url.includes('systeminformation')) counted.requests += 1;
    return answer(options);
  }) as IAbapConnection['makeAdtRequest'];
  return counted;
}

describe('the SAP user is held beside its connection (ConnectionUsers)', () => {
  it('is resolved once per connection: a second need, concurrent or later, asks nothing', async () => {
    const asked: string[] = [];
    const users = new ConnectionUsers(async (connection) => {
      asked.push(String(Reflect.get(connection, 'name')));
      return 'U';
    });
    const a = sapConnection('a', 'U');
    const b = sapConnection('b', 'U');
    const [first, concurrent] = await Promise.all([users.of(a), users.of(a)]);
    assert.deepEqual([first, concurrent, await users.of(a)], ['U', 'U', 'U']);
    assert.equal(await users.of(b), 'U');
    assert.deepEqual(asked, ['a', 'b']);
  });

  it('a connection SAP names no user for keeps unknown: asked once, unknown each time', async () => {
    let asked = 0;
    const users = new ConnectionUsers(async () => {
      asked += 1;
      return undefined;
    });
    const connection = sapConnection('none', 'U');
    assert.equal(await users.of(connection), undefined);
    assert.equal(await users.of(connection), undefined);
    assert.equal(asked, 1);
  });

  it('a failed read is not kept: the next need asks again', async () => {
    const failure = new Error('network');
    let asked = 0;
    const users = new ConnectionUsers(async () => {
      asked += 1;
      if (asked === 1) throw failure;
      return 'U';
    });
    const connection = sapConnection('flaky', 'U');
    await assert.rejects(users.of(connection), (thrown) => thrown === failure);
    assert.equal(await users.of(connection), 'U');
    assert.equal(asked, 2);
  });

  it('on a server: two starts ask systeminformation once, and the run compares the held user', async () => {
    const starting = sapConnection('starting', 'EMBEDDED_SAP');
    const counted = countingSystemInformation(starting);
    const server = new InjectedServer(starting);
    const first = await server.source();
    const second = await server.source();
    assert.ok('snapshot' in first && 'snapshot' in second);
    assert.equal(first.caller.user, 'EMBEDDED_SAP');
    assert.equal(second.snapshot.expectedUser, 'EMBEDDED_SAP');
    assert.equal(counted.requests, 1);
    // The run's comparison reads the same holder: nothing asked again.
    assert.equal(await second.snapshot.sapUserOf(starting), 'EMBEDDED_SAP');
    assert.equal(counted.requests, 1);
  });
});
