/**
 * The server's header pairs (`withAdtHeaders`): the system's kept pair, else
 * the operation's default; a `406` corrected once with the Accept SAP names,
 * a `415` once with the Content-Type it names; the corrected pair kept for
 * the system (`AdtHeaderPairs`), never for the credentials. A call recorded
 * in batch mode is made once.
 *
 * The answers here are a read's (`request.method` `GET`), whose `406` is
 * resent; the table by method is `headerTable.test.ts`.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IAdtHeaders } from '@mcp-abap-adt/interfaces-adt';
import { AdtHeaderPairs } from '../../../lib/adtHeaders/AdtHeaderPairs';
import { DEFAULT_ADT_HEADERS } from '../../../lib/adtHeaders/defaultPairs';
import { asRecordedCall } from '../../../lib/adtHeaders/scope';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import {
  SAP_EXCEPTION_HEADERS,
  unsupportedMediaTypeBody,
} from '../../helpers/sapRefusals';

const OP = 'utils.getWhereUsed';
const DEFAULT = DEFAULT_ADT_HEADERS[OP];
const NEWER =
  'application/vnd.sap.adt.repository.usagereferences.result.v2+xml';
const NEWER_BODY =
  'application/vnd.sap.adt.repository.usagereferences.request.v2+xml';

/** A member's answer: `ok`, or a failure carrying SAP's response. */
const okAnswer = (headers: IAdtHeaders) => ({
  ok: true as const,
  sent: headers,
  getResult: () => ({ value: 'answered' }),
});
const failed = (
  status: number,
  data: string,
  headers: Record<string, string> = {},
) => ({
  ok: false as const,
  getError: () => ({
    origin: 'refusal' as const,
    message: 'refused',
    response: { status, statusText: '', headers, data },
    request: { method: 'GET', url: '/sap/bc/adt/read' },
  }),
});
const notAcceptable = (types: string) =>
  failed(
    406,
    `<exc:exception><message>The message content is not acceptable. Accepted content types: ${types}</message></exc:exception>`,
  );

type Answer = ReturnType<typeof okAnswer> | ReturnType<typeof failed>;

/** A member SAP answers by `sap`; every pair it was called with, in order. */
function member(sap: (headers: IAdtHeaders) => Answer) {
  const sent: IAdtHeaders[] = [];
  return {
    sent,
    call: async (headers: IAdtHeaders) => {
      sent.push(headers);
      return sap(headers);
    },
  };
}

/** SAP serving only `NEWER` as the Accept. */
const acceptsNewer = (headers: IAdtHeaders): Answer =>
  headers.accept === NEWER ? okAnswer(headers) : notAcceptable(NEWER);

describe('withAdtHeaders', () => {
  it('sends the default pair when the system has none kept', async () => {
    const pairs = new AdtHeaderPairs();
    const m = member(okAnswer);
    await withAdtHeaders({ adtHeaders: pairs.forSystem('S1') }, OP, m.call);
    assert.deepStrictEqual(m.sent, [DEFAULT]);
  });

  it('sends the kept pair when the system has one', async () => {
    const pairs = new AdtHeaderPairs();
    const port = pairs.forSystem('S1');
    const kept = { accept: NEWER, contentType: NEWER_BODY };
    port.remember(OP, kept);
    const m = member(okAnswer);
    await withAdtHeaders({ adtHeaders: port }, OP, m.call);
    assert.deepStrictEqual(m.sent, [kept]);
  });

  it('a 406 naming a type is sent once more with it as the Accept, kept; the next call sends it directly', async () => {
    const pairs = new AdtHeaderPairs();
    const context = { adtHeaders: pairs.forSystem('S1') };
    const m = member(acceptsNewer);
    const answer = await withAdtHeaders(context, OP, m.call);
    assert.equal(answer.ok, true);
    assert.deepStrictEqual(m.sent, [
      DEFAULT,
      { accept: NEWER, contentType: DEFAULT.contentType },
    ]);
    assert.deepStrictEqual(pairs.forSystem('S1').pairFor(OP), {
      accept: NEWER,
      contentType: DEFAULT.contentType,
    });
    await withAdtHeaders(context, OP, m.call);
    assert.equal(m.sent.length, 3);
    assert.deepStrictEqual(m.sent[2], {
      accept: NEWER,
      contentType: DEFAULT.contentType,
    });
  });

  it('several types a 406 names are the Accept, joined', async () => {
    const m = member((headers) =>
      headers.accept === `${NEWER}, application/xml`
        ? okAnswer(headers)
        : notAcceptable(`${NEWER}, application/xml`),
    );
    await withAdtHeaders({}, OP, m.call);
    assert.equal(m.sent[1]?.accept, `${NEWER}, application/xml`);
  });

  it("SAP's 415 naming a type is sent once more with it as the Content-Type, kept; its own application/xml never", async () => {
    const pairs = new AdtHeaderPairs();
    const context = { adtHeaders: pairs.forSystem('S1') };
    const m = member((headers) =>
      headers.contentType === NEWER_BODY
        ? okAnswer(headers)
        : failed(
            415,
            unsupportedMediaTypeBody(NEWER_BODY),
            SAP_EXCEPTION_HEADERS,
          ),
    );
    const answer = await withAdtHeaders(context, OP, m.call);
    assert.equal(answer.ok, true);
    assert.deepStrictEqual(m.sent, [
      DEFAULT,
      { accept: DEFAULT.accept, contentType: NEWER_BODY },
    ]);
    assert.ok(!m.sent.map((h) => h.contentType).includes('application/xml'));
    assert.deepStrictEqual(pairs.forSystem('S1').pairFor(OP), {
      accept: DEFAULT.accept,
      contentType: NEWER_BODY,
    });
    await withAdtHeaders(context, OP, m.call);
    assert.equal(m.sent.length, 3);
    assert.deepStrictEqual(m.sent[2], {
      accept: DEFAULT.accept,
      contentType: NEWER_BODY,
    });
  });

  it('a bare "Unsupported Media Type" is the answer: nothing sent again, nothing kept', async () => {
    const pairs = new AdtHeaderPairs();
    const m = member(() =>
      failed(415, unsupportedMediaTypeBody(), SAP_EXCEPTION_HEADERS),
    );
    const answer = await withAdtHeaders(
      { adtHeaders: pairs.forSystem('S1') },
      OP,
      m.call,
    );
    assert.equal(answer.ok, false);
    assert.deepStrictEqual(m.sent, [DEFAULT]);
    assert.deepStrictEqual(pairs.forSystem('S1').pairFor(OP), DEFAULT);
  });

  it('a 406 naming no type is the answer: nothing sent again, nothing kept', async () => {
    const pairs = new AdtHeaderPairs();
    const m = member(() => notAcceptable(''));
    const answer = await withAdtHeaders(
      { adtHeaders: pairs.forSystem('S1') },
      OP,
      m.call,
    );
    assert.equal(answer.ok, false);
    assert.deepStrictEqual(m.sent, [DEFAULT]);
    assert.deepStrictEqual(pairs.forSystem('S1').pairFor(OP), DEFAULT);
  });

  it('a 406 naming the Accept sent is the answer: nothing sent again', async () => {
    const m = member(() => notAcceptable(DEFAULT.accept));
    const answer = await withAdtHeaders({}, OP, m.call);
    assert.equal(answer.ok, false);
    assert.deepStrictEqual(m.sent, [DEFAULT]);
  });

  it("the second call's answer is the call's answer, a second 406 included: one round", async () => {
    const m = member((headers) =>
      notAcceptable(headers.accept === NEWER ? 'application/xml' : NEWER),
    );
    const answer = await withAdtHeaders({}, OP, m.call);
    assert.equal(answer.ok, false);
    assert.equal(m.sent.length, 2);
  });

  it('a status other than 406/415 is the answer', async () => {
    const m = member(() => failed(404, 'Accepted content types: x/y'));
    await withAdtHeaders({}, OP, m.call);
    assert.equal(m.sent.length, 1);
  });

  it('a call recorded in batch mode is made once: its 406 is its answer', async () => {
    const pairs = new AdtHeaderPairs();
    const m = member(acceptsNewer);
    const answer = await asRecordedCall(() =>
      withAdtHeaders({ adtHeaders: pairs.forSystem('S1') }, OP, m.call),
    );
    assert.equal(answer.ok, false);
    assert.deepStrictEqual(m.sent, [DEFAULT]);
    assert.deepStrictEqual(pairs.forSystem('S1').pairFor(OP), DEFAULT);
  });

  it("the kept pair is the system's: shared by its ports, apart from another system's", async () => {
    const pairs = new AdtHeaderPairs();
    await withAdtHeaders(
      { adtHeaders: pairs.forSystem('S1') },
      OP,
      member(acceptsNewer).call,
    );
    const sameSystem = member(acceptsNewer);
    await withAdtHeaders(
      { adtHeaders: pairs.forSystem('S1') },
      OP,
      sameSystem.call,
    );
    assert.deepStrictEqual(sameSystem.sent, [
      { accept: NEWER, contentType: DEFAULT.contentType },
    ]);
    const otherSystem = member(acceptsNewer);
    await withAdtHeaders(
      { adtHeaders: pairs.forSystem('S2') },
      OP,
      otherSystem.call,
    );
    assert.deepStrictEqual(otherSystem.sent[0], DEFAULT);
  });

  it('the kept pair is per operation', async () => {
    const pairs = new AdtHeaderPairs();
    const port = pairs.forSystem('S1');
    await withAdtHeaders({ adtHeaders: port }, OP, member(acceptsNewer).call);
    assert.deepStrictEqual(
      port.pairFor('utils.getWhereUsedScope'),
      DEFAULT_ADT_HEADERS['utils.getWhereUsedScope'],
    );
  });
});
