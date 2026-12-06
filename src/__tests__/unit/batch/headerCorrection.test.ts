/**
 * The format correction of an internal batch phase (`runPhase`): right after
 * the phase's envelope answered, the parts SAP answered `406`/`415` go in one
 * envelope of their own, each recorded again by the same member call
 * (`withAdtHeaders`) with the corrected pair; the corrected pair is kept for
 * the system, the same pairs the calls outside a batch take.
 *
 * Real `AdtBatchConnection` and real adt-clients members (`getWhereUsed`);
 * only the connection is a fake, answering every request — an envelope's
 * part or a request outside a batch — from one model of SAP. A where-used
 * read is a `POST`, so its `406` is never resent (spec §8): the model here
 * refuses with `415`, resent whatever the method; the table by method is
 * `adtHeaders/headerTable.test.ts`.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AdtClient } from '@mcp-abap-adt/adt-clients';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import type { HandlerContext } from '../../../handlers/interfaces';
import {
  AdtHeaderPairs,
  type AdtHeaderPort,
} from '../../../lib/adtHeaders/AdtHeaderPairs';
import { DEFAULT_ADT_HEADERS } from '../../../lib/adtHeaders/defaultPairs';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { runPhase, runPhaseOutcome } from '../../../lib/batch/phases';
import { assertMatchObject } from '../../helpers/assertions';
import {
  envelopeConnection,
  type PartAnswer,
  partByPart,
  statusError,
} from '../../helpers/batchEnvelope';
import {
  SAP_EXCEPTION_HEADERS,
  unsupportedMediaTypeBody,
} from '../../helpers/sapRefusals';
import { withinTurns } from '../../helpers/withinTurns';

const OP = 'utils.getWhereUsed';
const DEFAULT = DEFAULT_ADT_HEADERS[OP];
const NEWER_BODY =
  'application/vnd.sap.adt.repository.usagereferences.request.v2+xml';
const OTHER_BODY =
  'application/vnd.sap.adt.repository.usagereferences.request.v3+xml';
const ITEMS = ['ITEM_A', 'ITEM_B', 'ITEM_C'] as const;

const notAcceptable = (types: string): PartAnswer => ({
  status: 406,
  statusText: 'Not Acceptable',
  body: `<exc:exception><message>The message content is not acceptable. Accepted content types: ${types}</message></exc:exception>`,
});

/** What a model of SAP answers a where-used request of `item`. */
type Sap = (
  item: string,
  accept: string | undefined,
  contentType: string | undefined,
) => PartAnswer;

/** SAP's `415` naming `types` as the Content-Type it takes. */
const unsupported = (types: string): PartAnswer => ({
  status: 415,
  statusText: 'Unsupported Media Type',
  headers: SAP_EXCEPTION_HEADERS,
  body: unsupportedMediaTypeBody(types),
});

/** `item_b` takes only `NEWER_BODY` as the Content-Type; every other item any. */
const takesNewerBody: Sap = (item, _accept, contentType) =>
  item === 'item_b' && contentType !== NEWER_BODY
    ? unsupported(NEWER_BODY)
    : { status: 200, statusText: 'OK', body: `references of ${item}` };

const headerOf = (
  headers: Record<string, unknown> | undefined,
  name: string,
) => {
  for (const [key, value] of Object.entries(headers ?? {})) {
    if (key.toLowerCase() === name) return String(value);
  }
  return undefined;
};

/** The item a where-used request names (its object URI). */
const itemOf = (url: string) =>
  ITEMS.find((item) =>
    decodeURIComponent(url).toLowerCase().endsWith(item.toLowerCase()),
  )?.toLowerCase() ?? '';

function system(sap: Sap) {
  return envelopeConnection(
    partByPart((inner) =>
      sap(
        itemOf(inner.url),
        inner.headers.accept,
        inner.headers['content-type'],
      ),
    ),
    async (request: IAbapRequestOptions): Promise<IAdtWireResponse> => {
      const headers = request.headers as Record<string, unknown>;
      const answer = sap(
        itemOf(request.url),
        headerOf(headers, 'accept'),
        headerOf(headers, 'content-type'),
      );
      if (answer.status >= 400) {
        throw statusError(
          answer.status,
          answer.statusText ?? '',
          answer.body ?? '',
          answer.headers ?? {},
        );
      }
      return {
        status: answer.status,
        statusText: answer.statusText ?? 'OK',
        headers: answer.headers ?? {},
        data: answer.body ?? '',
      } as IAdtWireResponse;
    },
  );
}

type Fake = ReturnType<typeof system>;

const contextOn = (fake: Fake, port: AdtHeaderPort): HandlerContext =>
  ({
    connection: fake.connection,
    logger: undefined,
    adtHeaders: port,
  }) as unknown as HandlerContext;

/** One item's where-used, through the wrapper, on `connection`. */
const whereUsed =
  (context: HandlerContext) =>
  async (item: string, connection: IAbapConnection) => {
    const answer = await withAdtHeaders(context, OP, (headers) =>
      new AdtClient(connection)
        .getUtils()
        .getWhereUsed(
          { object_name: item, object_type: 'CLAS/OC' },
          { headers },
        ),
    );
    return answer.ok
      ? { ok: true, raw: answer.getResult().value }
      : {
          ok: false,
          status: answer.getError().response?.status,
          data: answer.getError().response?.data,
        };
  };

const envelopeParts = (fake: Fake) =>
  fake.envelopes.map((e) =>
    e.parts.map((p) => [
      itemOf(p.url),
      p.headers.accept,
      p.headers['content-type'],
    ]),
  );

const phase = (fake: Fake, port: AdtHeaderPort) => {
  const context = contextOn(fake, port);
  return withinTurns(runPhase(context, ITEMS, whereUsed(context)));
};

describe("the consumer's bound and a failed correction envelope", () => {
  it('bound 2: the correction envelope of the first envelope fails — the phase ends, no later envelope is sent', async () => {
    let envelopes = 0;
    const fake = envelopeConnection((parts, seen) => {
      envelopes += 1;
      // The correction envelope (the second request) fails as a whole.
      if (envelopes === 2) throw statusError(500, 'Internal Server Error');
      return partByPart((inner) =>
        takesNewerBody(
          itemOf(inner.url),
          inner.headers.accept,
          inner.headers['content-type'],
        ),
      )(parts, seen);
    });
    const port = new AdtHeaderPairs().forSystem('S1');
    const context: HandlerContext = {
      connection: fake.connection,
      logger: undefined,
      adtHeaders: port,
      partsPerEnvelope: 2,
    };
    const items = ['ITEM_A', 'ITEM_B', 'ITEM_C', 'ITEM_A'];
    const results = await withinTurns(
      runPhaseOutcome(context, items, whereUsed(context)),
    );
    // The first envelope (A, B), B's correction — and nothing after it.
    assert.deepStrictEqual(
      fake.envelopes.map((e) => e.parts.length),
      [2, 1],
    );
    assert.equal(results.results.length, 4);
    // A and B answered (B by the failed correction, its read's failure);
    // the later reads settle with that failure, never sent.
    assert.deepStrictEqual(
      results.results.map((r) => r.ok && r.value.ok),
      [true, false, false, false],
    );
  });
});

describe('a correction envelope keeps the bound', () => {
  it('bound 1: the corrected call records two parts — nothing past the bound is sent, the answer names both numbers', async () => {
    const fake = system(takesNewerBody);
    const context: HandlerContext = {
      connection: fake.connection,
      logger: undefined,
      adtHeaders: new AdtHeaderPairs().forSystem('S1'),
      partsPerEnvelope: 1,
    };
    // One call: a where-used read whose correction records it twice.
    let calls = 0;
    const read = async (item: string, connection: IAbapConnection) => {
      calls += 1;
      return withAdtHeaders(context, OP, async (headers) => {
        const utils = new AdtClient(connection).getUtils();
        const ask = () =>
          utils.getWhereUsed(
            { object_name: item, object_type: 'CLAS/OC' },
            { headers },
          );
        // The first round records one part; the redone round two.
        if (headers.contentType === NEWER_BODY) {
          const [a] = await Promise.all([ask(), ask()]);
          return a;
        }
        return ask();
      });
    };
    await assert.rejects(
      withinTurns(runPhaseOutcome(context, ['ITEM_B'], read)),
      (error: unknown) =>
        error instanceof Error &&
        error.message ===
          'a read of this step needs 2 parts in one ADT batch envelope, more than the 1 parts per envelope set (--batch-parts-per-envelope / partsPerEnvelope); nothing was sent',
    );
    // The first envelope only: the correction was not sent.
    assert.deepStrictEqual(
      fake.envelopes.map((e) => e.parts.length),
      [1],
    );
    assert.equal(calls, 1);
  });
});

describe('a corrected part answering 401', () => {
  it('bound 2: the correction envelope answers B with 401 — the phase ends, no later envelope is sent', async () => {
    let envelopes = 0;
    const fake = envelopeConnection((parts, seen) => {
      envelopes += 1;
      return partByPart((inner) =>
        envelopes === 2
          ? { status: 401, statusText: 'Unauthorized', body: '' }
          : takesNewerBody(
              itemOf(inner.url),
              inner.headers.accept,
              inner.headers['content-type'],
            ),
      )(parts, seen);
    });
    const context: HandlerContext = {
      connection: fake.connection,
      logger: undefined,
      adtHeaders: new AdtHeaderPairs().forSystem('S1'),
      partsPerEnvelope: 2,
    };
    await withinTurns(
      runPhaseOutcome(
        context,
        ['ITEM_A', 'ITEM_B', 'ITEM_C', 'ITEM_A'],
        whereUsed(context),
      ),
    );
    // The first envelope (A, B), B's correction answering 401 — nothing after.
    assert.deepStrictEqual(
      fake.envelopes.map((e) => e.parts.length),
      [2, 1],
    );
  });
});

describe('the format correction of an internal batch phase', () => {
  it('only the 415 part is recorded again, by its member with the corrected Content-Type, in one envelope', async () => {
    const fake = system(takesNewerBody);
    const port = new AdtHeaderPairs().forSystem('S1');
    const results = await phase(fake, port);

    assert.deepStrictEqual(envelopeParts(fake), [
      [
        ['item_a', DEFAULT.accept, DEFAULT.contentType],
        ['item_b', DEFAULT.accept, DEFAULT.contentType],
        ['item_c', DEFAULT.accept, DEFAULT.contentType],
      ],
      [['item_b', DEFAULT.accept, NEWER_BODY]],
    ]);
    assert.equal(fake.directs.length, 0);
    assert.deepStrictEqual(
      results.map((r) => r.ok && r.value.ok),
      [true, true, true],
    );
  });

  it('the answers equal the sequential answers for the same SAP', async () => {
    const batched = system(takesNewerBody);
    const results = await phase(batched, new AdtHeaderPairs().forSystem('S1'));

    const sequential = system(takesNewerBody);
    const context = contextOn(sequential, new AdtHeaderPairs().forSystem('S1'));
    const values: unknown[] = [];
    for (const item of ITEMS) {
      values.push(
        await whereUsed(context)(
          item,
          sequential.connection as unknown as IAbapConnection,
        ),
      );
    }
    assert.deepStrictEqual(
      results,
      values.map((value) => ({ ok: true, value })),
    );
  });

  it('the corrected pair is kept for the system; a later phase sends it directly', async () => {
    const fake = system(takesNewerBody);
    const port = new AdtHeaderPairs().forSystem('S1');
    await phase(fake, port);
    assert.deepStrictEqual(port.pairFor(OP), {
      accept: DEFAULT.accept,
      contentType: NEWER_BODY,
    });

    await phase(fake, port);
    assert.deepStrictEqual(envelopeParts(fake).slice(2), [
      [
        ['item_a', DEFAULT.accept, NEWER_BODY],
        ['item_b', DEFAULT.accept, NEWER_BODY],
        ['item_c', DEFAULT.accept, NEWER_BODY],
      ],
    ]);
  });

  it('a pair corrected outside a batch is sent by a batched part, and one corrected in a batch outside it', async () => {
    const first = system(takesNewerBody);
    const port = new AdtHeaderPairs().forSystem('S1');
    await whereUsed(contextOn(first, port))(
      'ITEM_B',
      first.connection as unknown as IAbapConnection,
    );
    assert.deepStrictEqual(
      first.directs.map((r) => headerOf(r.headers as never, 'content-type')),
      [DEFAULT.contentType, NEWER_BODY],
    );
    await phase(first, port);
    assert.deepStrictEqual(envelopeParts(first), [
      [
        ['item_a', DEFAULT.accept, NEWER_BODY],
        ['item_b', DEFAULT.accept, NEWER_BODY],
        ['item_c', DEFAULT.accept, NEWER_BODY],
      ],
    ]);

    const second = system(takesNewerBody);
    const other = new AdtHeaderPairs().forSystem('S1');
    await phase(second, other);
    await whereUsed(contextOn(second, other))(
      'ITEM_B',
      second.connection as unknown as IAbapConnection,
    );
    assert.deepStrictEqual(
      second.directs.map((r) => headerOf(r.headers as never, 'content-type')),
      [NEWER_BODY],
    );
  });

  it('a 415 part is recorded again with the Content-Type it names', async () => {
    const fake = system((item, accept, contentType) =>
      item === 'item_b' && contentType !== NEWER_BODY
        ? {
            status: 415,
            statusText: 'Unsupported Media Type',
            headers: SAP_EXCEPTION_HEADERS,
            body: unsupportedMediaTypeBody(NEWER_BODY),
          }
        : { status: 200, statusText: 'OK', body: `${item} as ${accept}` },
    );
    const port = new AdtHeaderPairs().forSystem('S1');
    const results = await phase(fake, port);
    assert.deepStrictEqual(envelopeParts(fake)[1], [
      ['item_b', DEFAULT.accept, NEWER_BODY],
    ]);
    assert.deepStrictEqual(
      results.map((r) => r.ok && r.value.ok),
      [true, true, true],
    );
    assert.deepStrictEqual(port.pairFor(OP), {
      accept: DEFAULT.accept,
      contentType: NEWER_BODY,
    });
  });

  it('a 406 naming no type is the part’s answer: no correction envelope, nothing kept', async () => {
    const fake = system((item, accept) =>
      item === 'item_b'
        ? notAcceptable('')
        : { status: 200, statusText: 'OK', body: `${item} as ${accept}` },
    );
    const port = new AdtHeaderPairs().forSystem('S1');
    const results = await phase(fake, port);
    assert.equal(fake.envelopes.length, 1);
    const second = results[1];
    assert.ok(second?.ok === true);
    assertMatchObject(second.value, { ok: false, status: 406 });
    assert.deepStrictEqual(Object.keys(second).sort(), ['ok', 'value']);
    assert.deepStrictEqual(port.pairFor(OP), DEFAULT);
  });

  it('the correction envelope’s answer is the call’s answer, a second 415 included: one round', async () => {
    const fake = system((item, _accept, contentType) =>
      item === 'item_b'
        ? unsupported(contentType === NEWER_BODY ? OTHER_BODY : NEWER_BODY)
        : { status: 200, statusText: 'OK', body: item },
    );
    const results = await phase(fake, new AdtHeaderPairs().forSystem('S1'));
    assert.equal(fake.envelopes.length, 2);
    const second = results[1] as {
      ok: true;
      value: { ok: boolean; status?: number; data?: string };
    };
    assert.equal(second.value.ok, false);
    assert.equal(second.value.status, 415);
    // The correction's answer, not the first one.
    const { data } = second.value;
    assert.ok(typeof data === 'string');
    assert.ok(data.includes(OTHER_BODY));
  });
});
