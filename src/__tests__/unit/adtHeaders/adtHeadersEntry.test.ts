/**
 * `@mcp-abap-adt/lib/adt-headers`, the subpath an embedder imports to send
 * the server's ADT request headers and apply its one-shot `406`/`415`
 * correction: the correction working through it, keyed by the system as the
 * server keys it. Its resolution through the package's own `exports` in a
 * node process of its own is the platform part:
 * `unit/platform/adtHeaders/adtHeadersEntry.test.ts`.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  AdtHeaderPairs,
  adtSystemKey,
  DEFAULT_ADT_HEADERS,
  withAdtHeaders,
} from '@mcp-abap-adt/lib/adt-headers';

describe('the one-shot correction through the subpath', () => {
  const NEWER =
    'application/vnd.sap.adt.repository.usagereferences.result.v2+xml';
  const notAcceptable = () =>
    Object.assign(new Error('Request failed with status code 406'), {
      response: {
        status: 406,
        headers: {},
        data: `<exc:exception><message>The message content is not acceptable. Accepted content types: ${NEWER}</message></exc:exception>`,
      },
      // A read: a `406` to a `GET` is answered once more (spec §8).
      request: { method: 'GET', url: '/sap/bc/adt/read' },
    });

  it('a 406 is answered once more with the type SAP named, and the system keeps it, keyed as the server keys it', async () => {
    const pairs = new AdtHeaderPairs();
    const system = adtSystemKey({
      url: 'https://sap.invalid/',
      client: '100',
      authType: 'basic',
    });
    const port = pairs.forSystem(system);
    const sent: string[] = [];
    const answer = await withAdtHeaders(
      { adtHeaders: port },
      'utils.getWhereUsed',
      async (headers) => {
        sent.push(headers.accept);
        if (sent.length === 1) throw notAcceptable();
        return { ok: true as const, getResult: () => ({ value: 'answered' }) };
      },
    );
    assert.equal(answer.getResult().value, 'answered');
    assert.deepStrictEqual(sent, [
      DEFAULT_ADT_HEADERS['utils.getWhereUsed'].accept,
      NEWER,
    ]);
    // The same system, another spelling of its URL: the kept pair.
    const again = pairs.forSystem(
      adtSystemKey({
        url: 'https://sap.invalid',
        client: '100',
        authType: 'basic',
      }),
    );
    assert.equal(again.pairFor('utils.getWhereUsed').accept, NEWER);
  });
});
