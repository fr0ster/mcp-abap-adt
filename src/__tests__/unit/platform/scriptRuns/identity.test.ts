/**
 * The platform part of a script run's connection identity (the rest:
 * `unit/scriptRuns/identity.test.ts`): a built instance against the ADT
 * stand-in, a local HTTP server.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import { runWithRequestContext } from '../../../../lib/requestContext';
import { adtStandIn } from '../../../helpers/adtStandIn';
import { StandServer, silent } from '../../backgroundRuns/harness';

/** A built instance whose script-run source a case reads. */
class BuiltServer extends StandServer {
  source() {
    return this.scriptRunSource(new AbortController().signal);
  }
}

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
