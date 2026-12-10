/**
 * core's failure reader, from given values: a `DestinationConfigError` is
 * read first — `destination_refused`, `Destination "<name>" cannot be used:
 * <fields>`, the carried error's hint then one fixed hint per known field,
 * `cause_kind` — then lib's `failureOf`. Through a real `--env` file, and a
 * tool call on a server over a broker base on disk, is the platform part:
 * `server-runtime/src/stdio/__tests__/auth/destinationFailure.test.ts`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { format } from 'node:util';

import { DestinationConfigError } from '@mcp-abap-adt/auth-broker';
import { AuthProviderFailure, authError } from '@mcp-abap-adt/auth-errors';
import { answerFailure } from '@mcp-abap-adt/lib/auth';
import { assertNoProperty } from '../../../../../src/__tests__/helpers/assertions';
import {
  DestinationRefusal,
  destinationFailureOf,
  destinationFailureWords,
  HINTS,
  UnsupportedAuthenticationError,
} from '../../../stdio/auth/destinationFailure';
import { vetMeans } from '../../../stdio/auth/vocabulary';

const KNOWN = {
  grantType:
    'Write the destination again with `mcp-auth --destination <name> --type abap|xsuaa` or `mcp-auth --service-key <file> --output <file> --type abap|xsuaa` (from @mcp-abap-adt/auth-broker-cli), or add SAP_GRANT_TYPE to its .env.',
  SAP_URL: "Set SAP_URL to the system's URL.",
  XSUAA_MCP_URL:
    "Set XSUAA_MCP_URL in the destination's sessions/<destination>.env to the system's URL.",
  'connection-type': 'SNC logs on over RFC: set --connection-type=rfc.',
  browser:
    'Start with --browser=none and open the URL the login prints on stderr, or give --browser-program=<program>.',
} as const;

function payload(thrown: unknown): Record<string, unknown> {
  const read = destinationFailureOf(thrown, { platform: 'linux' });
  if (read === undefined) throw new Error('expected a read failure');
  return JSON.parse(answerFailure(read).content[0].text);
}

describe('a DestinationConfigError', () => {
  // `browser` has a headline of its own (below).
  for (const field of (Object.keys(KNOWN) as Array<keyof typeof KNOWN>).filter(
    (field) => field !== 'browser',
  )) {
    it(format('names %s with its own hint and no other', field), () => {
      const answer = payload(
        new DestinationConfigError('dest', [field], 'fixed reason'),
      );
      assert.deepStrictEqual(answer, {
        error: 'destination_refused',
        message: `Destination "dest" cannot be used: ${field}`,
        hint: KNOWN[field],
      });
    });
  }

  it('the hints are the ones the server holds, and no other', () => {
    assert.deepStrictEqual(HINTS, KNOWN);
  });

  it('a field without a known remedy: the headline alone', () => {
    assert.deepStrictEqual(
      payload(new DestinationConfigError('dest', ['uaaClientId'], 'r')),
      {
        error: 'destination_refused',
        message: 'Destination "dest" cannot be used: uaaClientId',
      },
    );
  });

  it('several fields: one headline naming them, one hint per known field, each once', () => {
    const answer = payload(
      new DestinationConfigError(
        'dest',
        ['uaaUrl', 'SAP_URL', 'grantType', 'SAP_URL'],
        'r',
      ),
    );
    assert.equal(
      answer.message,
      'Destination "dest" cannot be used: uaaUrl, SAP_URL, grantType, SAP_URL',
    );
    assert.equal(answer.hint, `${KNOWN.SAP_URL}\n${KNOWN.grantType}`);
  });

  it('a carried error: its hint first, then the fields’ hints; cause_kind its kind', () => {
    const carried = authError['credential-refused']({ credential: 'token' });
    const error = new DestinationConfigError(
      'dest',
      ['grantType'],
      'r',
      carried,
    );
    const answer = payload(error);
    assert.equal(answer.cause_kind, 'credential-refused');
    assert.equal(
      answer.hint,
      [carried.hint, KNOWN.grantType].filter(Boolean).join('\n'),
    );
    assertNoProperty(answer, 'kind');
  });

  it('carries no value read from a store', () => {
    let err: unknown;
    try {
      vetMeans('dest', {
        authType: 'jwt',
        grantType: 'made-up-grant-z9' as never,
      });
    } catch (e) {
      err = e;
    }
    const text = JSON.stringify(payload(err));
    assert.ok(
      text.includes('Destination \\"dest\\" cannot be used: grantType'),
    );
    assert.ok(!text.includes('made-up-grant-z9'));
  });

  it('browser alone: the browser headline naming the platform, and its hint', () => {
    const read = destinationFailureOf(
      new DestinationConfigError('default', ['browser'], 'r'),
      { platform: 'freebsd' },
    );
    assert.deepStrictEqual(read, {
      error: 'destination_refused',
      message:
        'Destination "default" logs in through a browser, and none is known on this platform (freebsd)',
      hint: 'Start with --browser=none and open the URL the login prints on stderr, or give --browser-program=<program>.',
    });
  });
});

describe('core’s own refusals and the rest', () => {
  it('an unsupported authentication: destination_refused in its words', () => {
    assert.deepStrictEqual(
      payload(
        new UnsupportedAuthenticationError('dest', 'jwt', 'client_credentials'),
      ),
      {
        error: 'destination_refused',
        message:
          'Destination "dest" uses jwt / client_credentials, which this server does not support',
      },
    );
  });

  it('a DestinationRefusal: destination_refused in its vetted words', () => {
    assert.deepStrictEqual(
      payload(new DestinationRefusal('--env-path: no such file.')),
      {
        error: 'destination_refused',
        message: '--env-path: no such file.',
      },
    );
  });

  it("a chain failure: lib's reading, with the server's sentence when it has one", () => {
    const error = authError['renewal-declined']({ trigger: 'expired' });
    const read = destinationFailureOf(new AuthProviderFailure(error), {
      sentenceFor: (e) => (e.kind === 'renewal-declined' ? 'S.' : undefined),
    });
    assert.equal(read?.error, 'authentication_failed');
    assert.equal(read?.server, 'S.');
  });

  it('anything else: undefined; its words are the class only', () => {
    const thrown = new SyntaxError('Unexpected token in "PLACEHOLDERSECRET"');
    assert.equal(destinationFailureOf(thrown), undefined);
    assert.equal(
      destinationFailureWords(thrown, 'dest'),
      'Destination "dest" cannot be read: SyntaxError',
    );
  });
});
