/**
 * The header table (spec §8): what a `406`/`415` does by the method of the
 * request the failure carries — read from the failure, never guessed.
 *
 * | SAP answered | method                      | resent once | pair kept |
 * |--------------|-----------------------------|-------------|-----------|
 * | `415`        | any (none included)         | yes         | yes       |
 * | `406`        | `GET`, `HEAD`               | yes         | yes       |
 * | `406`        | `POST`, `PUT`, `DELETE`, …  | no          | yes       |
 * | `406`        | absent                      | no          | yes       |
 *
 * On both paths: the direct one (`withAdtHeaders`, `correctOnce`) and an
 * internal batch phase (`runPhase`, `correctPhaseParts`). The failures are
 * the ones adt-clients 49.1.1 delivers: real members (`request.checkDeletion`
 * a `GET`, `request.addObject` a `PUT`, `request.delete` a `DELETE`,
 * `utils.getWhereUsed` a `POST`) over a fake connection that resolves the
 * refusal (`resolvedRefusal`) or throws it, and in a phase a real
 * `AdtBatchConnection`'s part failure. No member sends `HEAD` or no method:
 * those rows are a handmade answer on the direct path and a request recorded
 * on the phase's own connection on the batch path.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AdtClient } from '@mcp-abap-adt/adt-clients';
import type { IAdtHeaders } from '@mcp-abap-adt/interfaces-adt';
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
import {
  type AdtOperation,
  DEFAULT_ADT_HEADERS,
} from '../../../lib/adtHeaders/defaultPairs';
import {
  type AdtAnswer,
  withAdtHeaders,
} from '../../../lib/adtHeaders/withAdtHeaders';
import { runPhase } from '../../../lib/batch/phases';
import {
  envelopeConnection,
  type InnerRequest,
  type PartAnswer,
  partByPart,
  statusError,
} from '../../helpers/batchEnvelope';
import {
  SAP_EXCEPTION_HEADERS,
  unsupportedMediaTypeBody,
} from '../../helpers/sapRefusals';
import { withinTurns } from '../../helpers/withinTurns';

const TRANSPORT = 'E19K900001';
const NEWER_ACCEPT = 'application/vnd.sap.adt.newer.v9+xml';
const NEWER_BODY = 'application/vnd.sap.adt.newer.request.v9+xml';

/** What SAP answers: a `406` naming `NEWER_ACCEPT`, or a `415` naming `NEWER_BODY`. */
type Refusal = 406 | 415;

/** SAP refusing every request until it carries the type it names. */
function sap(refusal: Refusal) {
  return (accept: string | undefined, contentType: string | undefined) => {
    if (refusal === 406 && accept !== NEWER_ACCEPT) {
      return {
        status: 406,
        statusText: 'Not Acceptable',
        headers: {},
        body: `<exc:exception><message>The message content is not acceptable. Accepted content types: ${NEWER_ACCEPT}</message></exc:exception>`,
      } satisfies PartAnswer;
    }
    if (refusal === 415 && contentType !== NEWER_BODY) {
      return {
        status: 415,
        statusText: 'Unsupported Media Type',
        headers: SAP_EXCEPTION_HEADERS,
        body: unsupportedMediaTypeBody(NEWER_BODY),
      } satisfies PartAnswer;
    }
    return {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: '',
    } satisfies PartAnswer;
  };
}

const headerOf = (
  headers: IAbapRequestOptions['headers'],
  name: string,
): string | undefined => {
  for (const [key, value] of Object.entries(headers ?? {})) {
    if (key.toLowerCase() === name) return String(value);
  }
  return undefined;
};

/** How the fake connection delivers a refusal outside a batch. */
type Delivery = 'resolved' | 'thrown';

/** A system answering by `refusal`: envelopes part by part, other requests as `delivery` says. */
function system(refusal: Refusal, delivery: Delivery) {
  const answer = sap(refusal);
  return envelopeConnection(
    partByPart((inner: InnerRequest) =>
      answer(inner.headers.accept, inner.headers['content-type']),
    ),
    async (request): Promise<IAdtWireResponse> => {
      const part = answer(
        headerOf(request.headers, 'accept'),
        headerOf(request.headers, 'content-type'),
      );
      if (part.status >= 400 && delivery === 'thrown') {
        throw statusError(
          part.status,
          part.statusText,
          part.body,
          part.headers,
        );
      }
      return {
        status: part.status,
        statusText: part.statusText,
        headers: part.headers,
        data: part.body,
      } as IAdtWireResponse;
    },
  );
}

/** A real member, its operation and the method adt-clients sends it with. */
interface Member {
  readonly method: string;
  readonly operation: AdtOperation;
  readonly call: (
    connection: IAbapConnection,
    headers: IAdtHeaders,
  ) => Promise<AdtAnswer>;
}

const MEMBERS: readonly Member[] = [
  {
    method: 'GET',
    operation: 'request.checkDeletion',
    call: (connection, headers) =>
      new AdtClient(connection)
        .getRequest()
        .checkDeletion({ transportNumber: TRANSPORT }, { headers }),
  },
  {
    method: 'PUT',
    operation: 'request.addObject',
    call: (connection, headers) =>
      new AdtClient(connection)
        .getRequest()
        .addObject(TRANSPORT, { name: 'ZCL_TABLE', type: 'CLAS' }, { headers }),
  },
  {
    method: 'DELETE',
    operation: 'request.delete',
    call: (connection, headers) =>
      new AdtClient(connection)
        .getRequest()
        .delete({ transportNumber: TRANSPORT }, { headers }),
  },
  {
    method: 'POST',
    operation: 'utils.getWhereUsed',
    call: (connection, headers) =>
      new AdtClient(connection)
        .getUtils()
        .getWhereUsed(
          { object_name: 'ZCL_TABLE', object_type: 'CLAS/OC' },
          { headers },
        ),
  },
];

/** Whether the table resends `refusal` to `method` (absent: `undefined`). */
const resent = (refusal: Refusal, method: string | undefined): boolean =>
  refusal === 415 || method === 'GET' || method === 'HEAD';

/** The corrected pair the table keeps for `refusal` over `sent`. */
const correctedFrom = (refusal: Refusal, sent: IAdtHeaders): IAdtHeaders =>
  refusal === 406
    ? { accept: NEWER_ACCEPT, contentType: sent.contentType }
    : { accept: sent.accept, contentType: NEWER_BODY };

/** The pairs every request outside an envelope carried, in order. */
const directPairs = (fake: ReturnType<typeof system>): IAdtHeaders[] =>
  fake.directs.map((request) => ({
    accept: headerOf(request.headers, 'accept') ?? '',
    contentType: headerOf(request.headers, 'content-type') ?? '',
  }));

/** The pairs and methods of every envelope's parts, envelope by envelope. */
const envelopeParts = (fake: ReturnType<typeof system>) =>
  fake.envelopes.map((envelope) =>
    envelope.parts.map((part) => ({
      method: part.method,
      accept: part.headers.accept,
      contentType: part.headers['content-type'],
    })),
  );

const contextOn = (
  fake: ReturnType<typeof system>,
  port: AdtHeaderPort,
): HandlerContext =>
  ({
    connection: fake.connection,
    logger: undefined,
    adtHeaders: port,
  }) as unknown as HandlerContext;

describe('the header table, direct path: a real member, a real failure', () => {
  for (const delivery of ['resolved', 'thrown'] as const) {
    for (const refusal of [406, 415] as const) {
      for (const member of MEMBERS) {
        const again = resent(refusal, member.method);
        it(`${refusal} to ${member.method} (${member.operation}, refusal ${delivery}): ${again ? 'resent once' : 'not resent'}, the pair kept`, async () => {
          const fake = system(refusal, delivery);
          const port = new AdtHeaderPairs().forSystem('S1');
          const sent = DEFAULT_ADT_HEADERS[member.operation];
          const failures: (string | undefined)[] = [];
          await withAdtHeaders(
            { adtHeaders: port },
            member.operation,
            async (headers) => {
              const answer = await member.call(
                fake.connection as unknown as IAbapConnection,
                headers,
              );
              // The method the failure carries, as adt-clients delivers it.
              if (!answer.ok) failures.push(answer.getError().request?.method);
              return answer;
            },
          );
          assert.equal(failures[0], member.method);
          const corrected = correctedFrom(refusal, sent);
          assert.deepStrictEqual(
            directPairs(fake),
            again ? [sent, corrected] : [sent],
          );
          assert.deepStrictEqual(port.pairFor(member.operation), corrected);
        });
      }
    }
  }
});

describe('the header table, direct path: a method no member sends', () => {
  const OP = 'utils.getWhereUsed';
  const SENT = DEFAULT_ADT_HEADERS[OP];

  /** SAP's refusal as a member's answer, carrying `request` as given. */
  const refusedAnswer = (
    refusal: Refusal,
    request: { method?: string } | undefined,
  ): AdtAnswer => {
    const part = sap(refusal)(undefined, undefined);
    return {
      ok: false,
      getError: () => ({
        origin: 'refusal',
        message: 'refused',
        response: {
          status: part.status,
          statusText: part.statusText,
          headers: part.headers,
          data: part.body,
        },
        ...(request !== undefined ? { request } : {}),
      }),
    } as AdtAnswer;
  };

  const cases: readonly {
    refusal: Refusal;
    request: { method?: string } | undefined;
    again: boolean;
    name: string;
  }[] = [
    { refusal: 406, request: { method: 'HEAD' }, again: true, name: 'HEAD' },
    { refusal: 406, request: { method: 'get' }, again: true, name: 'get' },
    { refusal: 406, request: { method: 'PATCH' }, again: false, name: 'PATCH' },
    { refusal: 406, request: undefined, again: false, name: 'no request' },
    { refusal: 406, request: {}, again: false, name: 'no method' },
    { refusal: 415, request: undefined, again: true, name: 'no request' },
    { refusal: 415, request: {}, again: true, name: 'no method' },
  ];

  for (const { refusal, request, again, name } of cases) {
    it(`${refusal} to ${name}: ${again ? 'resent once' : 'not resent'}, the pair kept`, async () => {
      const port = new AdtHeaderPairs().forSystem('S1');
      const sent: IAdtHeaders[] = [];
      const answer = await withAdtHeaders(
        { adtHeaders: port },
        OP,
        async (headers): Promise<AdtAnswer> => {
          sent.push(headers);
          return sent.length === 1
            ? refusedAnswer(refusal, request)
            : { ok: true };
        },
      );
      const corrected = correctedFrom(refusal, SENT);
      assert.deepStrictEqual(sent, again ? [SENT, corrected] : [SENT]);
      assert.equal(answer.ok, again);
      assert.deepStrictEqual(port.pairFor(OP), corrected);
    });
  }

  // A call that throws: the method is read off the thrown value.
  for (const { refusal, request, again, name } of cases) {
    it(`thrown: ${refusal} to ${name}: ${again ? 'resent once' : 'not resent'}, the pair kept`, async () => {
      const port = new AdtHeaderPairs().forSystem('S1');
      const sent: IAdtHeaders[] = [];
      const part = sap(refusal)(undefined, undefined);
      const thrown = Object.assign(
        statusError(part.status, part.statusText, part.body, part.headers),
        request !== undefined ? { request } : {},
      );
      const settled = withAdtHeaders(
        { adtHeaders: port },
        OP,
        async (headers): Promise<AdtAnswer> => {
          sent.push(headers);
          if (sent.length === 1) throw thrown;
          return { ok: true };
        },
      );
      if (again) assert.equal((await settled).ok, true);
      else await assert.rejects(settled, (error) => error === thrown);
      const corrected = correctedFrom(refusal, SENT);
      assert.deepStrictEqual(sent, again ? [SENT, corrected] : [SENT]);
      assert.deepStrictEqual(port.pairFor(OP), corrected);
    });
  }
});

describe('the header table, batch path: a real part failure', () => {
  for (const refusal of [406, 415] as const) {
    for (const member of MEMBERS) {
      const again = resent(refusal, member.method);
      it(`${refusal} to a ${member.method} part (${member.operation}): ${again ? 'recorded again in a correction envelope' : 'the part’s answer, no correction envelope'}, the pair kept`, async () => {
        const fake = system(refusal, 'resolved');
        const port = new AdtHeaderPairs().forSystem('S1');
        const context = contextOn(fake, port);
        const sent = DEFAULT_ADT_HEADERS[member.operation];
        const results = await withinTurns(
          runPhase(context, ['ONE'], (_item, connection) =>
            withAdtHeaders(context, member.operation, (headers) =>
              member.call(connection, headers),
            ),
          ),
        );
        const corrected = correctedFrom(refusal, sent);
        const first = { method: member.method, ...sent };
        assert.deepStrictEqual(
          envelopeParts(fake),
          again
            ? [[first], [{ method: member.method, ...corrected }]]
            : [[first]],
        );
        assert.equal(fake.directs.length, 0);
        const result = results[0];
        assert.ok(result?.ok === true);
        assert.equal(result.value.ok, again);
        assert.deepStrictEqual(port.pairFor(member.operation), corrected);
      });
    }
  }

  // No member sends HEAD or a request without a method: the request is
  // recorded on the phase's own connection, its part failure the batch
  // connection's.
  const OP = 'utils.getWhereUsed';
  const SENT = DEFAULT_ADT_HEADERS[OP];
  const recorded = (
    connection: IAbapConnection,
    headers: IAdtHeaders,
    method: string | undefined,
  ): Promise<AdtAnswer> =>
    connection
      .makeAdtRequest({
        url: '/sap/bc/adt/table/probe',
        method,
        timeout: 0,
        headers: {
          Accept: headers.accept,
          'Content-Type': headers.contentType,
        },
      } as IAbapRequestOptions)
      .then((): AdtAnswer => ({ ok: true }));

  const cases: readonly {
    refusal: Refusal;
    method: string | undefined;
    again: boolean;
  }[] = [
    { refusal: 406, method: 'HEAD', again: true },
    { refusal: 406, method: undefined, again: false },
    { refusal: 415, method: undefined, again: true },
  ];
  for (const { refusal, method, again } of cases) {
    it(`${refusal} to a part ${method ?? 'without a method'}: ${again ? 'recorded again' : 'the part’s answer'}, the pair kept`, async () => {
      const fake = system(refusal, 'resolved');
      const port = new AdtHeaderPairs().forSystem('S1');
      const context = contextOn(fake, port);
      const results = await withinTurns(
        runPhase(context, ['ONE'], (_item, connection) =>
          withAdtHeaders(context, OP, (headers) =>
            recorded(connection, headers, method),
          ),
        ),
      );
      const corrected = correctedFrom(refusal, SENT);
      const pairs = envelopeParts(fake).map((parts) =>
        parts.map(({ accept, contentType }) => ({ accept, contentType })),
      );
      assert.deepStrictEqual(pairs, again ? [[SENT], [corrected]] : [[SENT]]);
      assert.equal(results[0]?.ok, again);
      assert.deepStrictEqual(port.pairFor(OP), corrected);
    });
  }
});
