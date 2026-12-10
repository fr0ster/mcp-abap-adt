import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import * as z from 'zod';
/**
 * core's failure reader: a `DestinationConfigError` is read
 * first — `destination_refused`, `Destination "<name>" cannot be used:
 * <fields>`, the carried error's hint then one fixed hint per known field,
 * `cause_kind` — then lib's `failureOf`. Through a real `--env` file too.
 *
 * This file is the platform part: a real `--env` file and a tool call over a
 * broker base on disk. The reader's answers from given values:
 * `server-runtime/src/__tests__/stdio/auth/destinationFailure.test.ts`.
 */

import { DestinationConfigError } from '@mcp-abap-adt/auth-broker';
import { answerFailure } from '@mcp-abap-adt/lib/auth';
import { CompositeHandlersRegistry } from '@mcp-abap-adt/lib/handlers';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { stateSystemKind } from '../../../../../src/__tests__/helpers/systemKind';
import { AuthBrokerFactory } from '../../auth/brokerFactory';
import {
  destinationFailureOf,
  JWT_NONE_HINT,
} from '../../auth/destinationFailure';
import { REFRESH_ONLY_SENTENCE } from '../../auth/serverSentences';
import { StdioServer } from '../../StdioServer';
import {
  authorizationCodeLines,
  type BrokerBase,
  brokerBase,
  factoryConfig,
  recordingLogins,
  SYSTEM_URL,
} from '../helpers/factoryFixture';

function payload(thrown: unknown): Record<string, unknown> {
  const read = destinationFailureOf(thrown, { platform: 'linux' });
  if (read === undefined) throw new Error('expected a read failure');
  return JSON.parse(answerFailure(read).content[0].text);
}

describe('through a real --env file (broker 5.0.1)', () => {
  let base: BrokerBase;
  beforeEach(() => {
    base = brokerBase('destination-failure');
  });
  afterEach(() => base.remove());

  it('jwt / none: refused as unsupported, with the hint where a token you hold goes', async () => {
    const file = base.writeFile('conn.env', [
      `SAP_URL=${SYSTEM_URL}`,
      'SAP_AUTH_TYPE=jwt',
      'SAP_GRANT_TYPE=none',
      'SAP_JWT_TOKEN=placeholder-token-value',
    ]);
    const factory = new AuthBrokerFactory(
      factoryConfig(base, recordingLogins(), {
        envFile: { path: file, source: '--env' },
      }),
    );
    let thrown: unknown;
    try {
      await factory.getProvider('default');
    } catch (e) {
      thrown = e;
    }
    assert.deepStrictEqual(payload(thrown), {
      error: 'destination_refused',
      message:
        'Destination "default" uses jwt / none, which this server does not support',
      hint: JWT_NONE_HINT,
    });
    assert.ok(
      !JSON.stringify(payload(thrown)).includes('placeholder-token-value'),
    );
  });

  it("jwt / authorization_code whose SAP_ISSUED_* name another destination's means: not refused — the broker does not use the stored session (measured)", async () => {
    // Broker 5.0.1 refuses naming issuedFor / issuedBy only for a
    // handed-over credential, which no handler of stdio serves any more, so
    // the server holds no hint for them. For a grant the provider obtains,
    // broker 5.0.1 discards a session bound elsewhere and the provider obtains a new one.
    const warnings: string[] = [];
    const file = base.writeFile('conn.env', [
      ...authorizationCodeLines(),
      'SAP_JWT_TOKEN=placeholder-token-value',
      'SAP_REFRESH_TOKEN=placeholder-refresh-value',
      'SAP_ISSUED_FOR=https://other-system.example.test',
      'SAP_ISSUED_BY=placeholder-record-of-other-means',
    ]);
    const factory = new AuthBrokerFactory(
      factoryConfig(base, recordingLogins(), {
        envFile: { path: file, source: '--env' },
        logger: {
          info: () => {},
          debug: () => {},
          error: () => {},
          warn: (line: string) => warnings.push(line),
        },
      }),
    );
    assert.notEqual(await factory.getProvider('default'), undefined);
    assert.deepStrictEqual(warnings, [
      "[AuthBroker] default: the stored session secret is not recorded as issued under the destination's current means; not used, the provider obtains a new one",
    ]);
  });
});

describe('a tool call on core (StdioServer): the server sentence beside the chain failure', () => {
  let base: BrokerBase;
  beforeEach(() => {
    base = brokerBase('destination-failure-tool');
    // The system kind is required: an authorization-code stand-in on cloud.
    stateSystemKind('cloud');
  });
  afterEach(() => base.remove());

  it('--renewal=refresh-only with no session: authentication_failed, renewal-declined, server: the refresh-only sentence', async (t) => {
    const file = base.writeFile('conn.env', authorizationCodeLines());
    const factory = new AuthBrokerFactory(
      factoryConfig(base, recordingLogins(), {
        envFile: { path: file, source: '--env' },
        renewal: 'refresh-only',
      }),
    );
    const reached = mock.fn();
    const group = {
      getName: () => 'stub',
      getHandlers: () => [
        {
          toolDefinition: {
            name: 'StubTool',
            description: 'a tool that would read the system',
            inputSchema: z.object({}),
          },
          call: async () => {
            reached();
            return { content: [{ type: 'text', text: 'read' }] };
          },
        },
      ],
      registerHandlers: () => {},
    };
    const server = new StdioServer(
      new CompositeHandlersRegistry([group as never]),
      factory,
      { sentenceFor: (error) => factory.sentenceFor(error) },
    );
    const stderr = t.mock.method(process.stderr, 'write', () => true);
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '1.0.0' });
    try {
      await Promise.all([
        server.start('default', serverSide),
        client.connect(clientSide),
      ]);
      const result = (await client.callTool({
        name: 'StubTool',
        arguments: {},
      })) as { isError?: boolean; content: Array<{ text: string }> };
      assert.equal(result.isError, true);
      const answer = JSON.parse(result.content[0].text);
      assert.equal(answer.error, 'authentication_failed');
      assert.equal(answer.kind, 'renewal-declined');
      assert.equal(answer.server, REFRESH_ONLY_SENTENCE);
      assert.equal(reached.mock.callCount(), 0);
    } finally {
      await client.close();
      stderr.mock.restore();
    }
  });
});
