import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { format } from 'node:util';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import { answer, return_answer } from '../../lib/answer';
import { corpusBody } from '../helpers/adtCorpus';
import { assertMatchObject } from '../helpers/assertions';

function failure(
  error: Partial<IAdtError> & { messages?: unknown },
): IAdtResponse<never, IAdtError> {
  return {
    ok: false,
    getResult: () => {
      throw new Error('not a success');
    },
    getError: () => error,
  } as unknown as IAdtResponse<never, IAdtError>;
}

const project = (v: unknown) => v;

describe('return_answer — failure', () => {
  it('keeps the allowlist and omits what the strategy did not fill', () => {
    const result = return_answer(
      failure({
        message: 'Object is locked',
        origin: 'refusal',
        code: 'LOCK_FAILED',
      }),
      project,
      { tool: 'UpdateClass', detail: 'terse' },
    );

    assert.equal(result.isError, true);
    assert.deepStrictEqual(JSON.parse(result.content[0].text), {
      message: 'Object is locked',
      origin: 'refusal',
      code: 'LOCK_FAILED',
    });
  });

  it('carries the server classification and the request when present', () => {
    const result = return_answer(
      failure({
        message: 'No authorization',
        origin: 'refusal',
        adtType: 'CLAS/OC',
        namespace: '/SAP/',
        request: { method: 'POST', url: '/sap/bc/adt/oo/classes' },
      }),
      project,
      { tool: 'CreateClass', detail: 'terse' },
    );

    const payload = JSON.parse(result.content[0].text);
    assert.equal(payload.adt_type, 'CLAS/OC');
    assert.equal(payload.namespace, '/SAP/');
    assert.deepStrictEqual(payload.request, {
      method: 'POST',
      url: '/sap/bc/adt/oo/classes',
    });
  });

  it('copies method and url out of request and drops everything else', () => {
    const result = return_answer(
      failure({
        message: 'No authorization',
        origin: 'refusal',
        request: {
          method: 'POST',
          url: '/sap/bc/adt/oo/classes',
          headers: {
            authorization: 'Bearer secret-token',
            cookie: 'SAP_SESSIONID=x',
          },
          data: '<class/>',
        } as never,
      }),
      project,
      { tool: 'CreateClass', detail: 'raw' },
    );

    // Not on the object, and not anywhere in the text either: a nested leak that
    // toEqual would catch on request alone could still ride out on another field.
    assert.deepStrictEqual(JSON.parse(result.content[0].text).request, {
      method: 'POST',
      url: '/sap/bc/adt/oo/classes',
    });
    assert.ok(!result.content[0].text.includes('Bearer'));
    assert.ok(!result.content[0].text.includes('SAP_SESSIONID'));
  });

  it('names no lock handle: the url of a write under a lock goes without it', () => {
    const handle = 'A1B2C3D4E5F60718293A4B5C6D7E8F90LOCK';
    const result = return_answer(
      failure({
        message: 'Request failed with status code 400',
        origin: 'connection',
        request: {
          method: 'PUT',
          url: `/sap/bc/adt/ddic/domains/zd?lockHandle=${handle}&corrNr=SYSK900001`,
        },
      }),
      project,
      { tool: 'UpdateDomain', detail: 'full' },
    );

    assert.ok(!result.content[0].text.includes(handle));
    assert.deepStrictEqual(JSON.parse(result.content[0].text).request, {
      method: 'PUT',
      url: '/sap/bc/adt/ddic/domains/zd?corrNr=SYSK900001',
    });
  });

  it('omits request entirely when it carries neither method nor url', () => {
    const result = return_answer(
      failure({
        message: 'boom',
        origin: 'connection',
        request: { headers: { authorization: 'Bearer secret-token' } } as never,
      }),
      project,
      { tool: 'GetClass', detail: 'terse' },
    );

    const payload = JSON.parse(result.content[0].text);
    assert.equal(payload.request, undefined);
    assert.ok(!result.content[0].text.includes('Bearer'));
  });

  it('never serialises the response object', () => {
    const circular: Record<string, unknown> = { headers: { cookie: 'secret' } };
    circular.self = circular;
    const result = return_answer(
      failure({
        message: 'boom',
        origin: 'connection',
        response: circular as never,
      }),
      project,
      { tool: 'GetClass', detail: 'terse' },
    );
    assert.ok(!result.content[0].text.includes('cookie'));
    assert.equal(JSON.parse(result.content[0].text).response, undefined);
  });

  it('includes raw_body for a string body, at every detail', () => {
    // Changed deliberately. This used to assert that `terse` omitted the body,
    // which made `detail` the only way to reach the document SAP refused with
    // — and a tool that declares no `detail` could then never reach it at all.
    // `detail` shapes the result projection; a failure is not a projection.
    const error = {
      message: 'boom',
      origin: 'refusal' as const,
      response: { data: '<exc:exception/>' } as never,
    };

    for (const detail of ['terse', 'full', 'raw'] as const) {
      const result = return_answer(failure(error), project, {
        tool: 'GetClass',
        detail,
      });
      assert.equal(
        JSON.parse(result.content[0].text).raw_body,
        '<exc:exception/>',
      );
    }

    const parsed = return_answer(
      failure({
        message: 'boom',
        origin: 'refusal',
        response: { data: { a: 1 } } as never,
      }),
      project,
      { tool: 'GetClass', detail: 'raw' },
    );
    assert.equal(JSON.parse(parsed.content[0].text).raw_body, undefined);
  });

  it('passes messages through when the strategy supplied them', () => {
    const result = return_answer(
      failure({
        message: 'Check found errors',
        origin: 'refusal',
        messages: [{ type: 'E', text: 'Syntax error in line 3' }],
      }),
      project,
      { tool: 'CheckClass', detail: 'terse' },
    );
    assert.deepStrictEqual(JSON.parse(result.content[0].text).messages, [
      { type: 'E', text: 'Syntax error in line 3' },
    ]);
  });

  it('carries the T100 key through, on the message it belongs to', () => {
    // The message class, its number and the substituted placeholders are the
    // only thing in the whole corpus a caller can match on without reading
    // English. A payload that dropped them would make every caller parse the
    // sentence instead.
    const result = return_answer(
      failure({
        message:
          'Resource CLASS ZMCP_BLD_ANSCH01 is not locked (invalid lock handle: ZZ)',
        origin: 'refusal',
        messages: [
          {
            type: 'E',
            text: 'Resource CLASS ZMCP_BLD_ANSCH01 is not locked',
            code: 'ExceptionResourceInvalidLockHandle',
            t100: {
              id: 'SADT_RESOURCE',
              no: '026',
              values: ['CLASS', 'ZMCP_BLD_ANSCH01', 'ZZ'],
            },
          },
        ],
      }),
      project,
      { tool: 'UpdateClass', detail: 'terse' },
    );

    const [first] = JSON.parse(result.content[0].text).messages;
    assert.deepStrictEqual(first.t100, {
      id: 'SADT_RESOURCE',
      no: '026',
      values: ['CLASS', 'ZMCP_BLD_ANSCH01', 'ZZ'],
    });
    assert.equal(first.code, 'ExceptionResourceInvalidLockHandle');
    // The number is a zero-padded string, not a number: SADT_RESOURCE/26 is a
    // key no system knows.
    assert.equal(typeof first.t100.no, 'string');
    assert.equal(first.t100.no, '026');
  });
});

describe('raw_body, by who said no', () => {
  // A refusal SAP made (any status but a 2xx) carries its body at every
  // detail; a failure a strategy raised on a 2xx — SAP's answer an ordinary
  // document — carries it only with `detail: 'raw'`. Nothing else changes.
  const DOCUMENT = '<mc:messageClass>…</mc:messageClass>';
  const refusalOf = (status: number) =>
    failure({
      message: 'Message 999 not found in class ZX',
      origin: 'refusal',
      code: 'ADT_OBJECT_NOT_FOUND',
      response: { status, data: DOCUMENT },
    } as never);
  const payloadAt = (status: number, detail: 'terse' | 'full' | 'raw') =>
    JSON.parse(
      return_answer(refusalOf(status), project, {
        tool: 'GetMessageClassMessage',
        detail,
      }).content[0].text,
    );

  for (const detail of ['terse', 'full'] as const) {
    it(
      format(
        'a 2xx a strategy refused: no raw_body at detail=%s, the rest as it was',
        detail,
      ),
      () => {
        assert.deepStrictEqual(payloadAt(200, detail), {
          message: 'Message 999 not found in class ZX',
          origin: 'refusal',
          status: 200,
          code: 'ADT_OBJECT_NOT_FOUND',
        });
      },
    );
  }

  it('a 2xx a strategy refused: raw_body at detail=raw', () => {
    assert.equal(payloadAt(200, 'raw').raw_body, DOCUMENT);
  });

  for (const detail of ['terse', 'full', 'raw'] as const) {
    it(format("SAP's own refusal (404): raw_body at detail=%s", detail), () => {
      assert.equal(payloadAt(404, detail).raw_body, DOCUMENT);
    });
  }
});

describe('the failure payload carries everything it has', () => {
  const document = corpusBody('refusal-object-not-found--01-read-source');

  for (const detail of ['terse', 'full', 'raw'] as const) {
    it(format('carries raw_body at detail=%s', detail), () => {
      // `detail` is a parameter of the RESULT projection, and a failure is not
      // a projection: on this path the consumer wants everything.
      const result = return_answer(
        failure({
          message: 'Not found',
          origin: 'refusal',
          response: { data: document },
        } as never),
        project,
        { tool: 'GetClass', detail },
      );
      assert.equal(JSON.parse(result.content[0].text).raw_body, document);
    });
  }

  for (const [_name, extra] of [
    ['a connection failure', {}],
    ['an empty answer', { response: { data: '' } }],
    ['a parsed body', { response: { data: { a: 1 } } }],
  ] satisfies Array<[string, Record<string, unknown>]>) {
    it(format('leaves raw_body absent for %s', _name), () => {
      // The empty string is not a document: emitting `raw_body: ""` would read as
      // "SAP sent an empty body" when nothing was sent at all.
      const result = return_answer(
        failure({ message: 'Nope', origin: 'refusal', ...extra } as never),
        project,
        { tool: 'GetClass', detail: 'raw' },
      );
      assert.equal('raw_body' in JSON.parse(result.content[0].text), false);
    });
  }

  it('carries cleanup, narrowed, on a refusal', () => {
    const SECRET = 'Bearer eyJhbGciOiJIUzI1NiJ9.tolkien';
    const result = return_answer(
      failure({
        message: 'Update refused',
        origin: 'refusal',
        cleanup: {
          message: 'Unlock refused',
          origin: 'refusal',
          request: {
            method: 'POST',
            url: '/u',
            headers: { authorization: SECRET },
          },
        },
      } as never),
      project,
      { tool: 'UpdateDomain', detail: 'terse' },
    );
    assert.ok(!result.content[0].text.includes(SECRET));
    assert.deepStrictEqual(JSON.parse(result.content[0].text).cleanup, {
      message: 'Unlock refused',
      origin: 'refusal',
      request: { method: 'POST', url: '/u' },
    });
  });

  it('carries operation on a refusal that succeeded under a failed release', () => {
    const result = return_answer(
      failure({
        message: 'Unlock refused',
        origin: 'refusal',
        operation: 'succeeded',
      } as never),
      project,
      { tool: 'UpdateDomain', detail: 'terse' },
    );
    assert.equal(JSON.parse(result.content[0].text).operation, 'succeeded');
  });

  it('carries cleanup and operation on the client_threw payload', async () => {
    // The only report a caller gets when the write landed and the unlock threw.
    const thrown = Object.assign(new Error('unlock called with no handle'), {
      operation: 'succeeded',
      cleanup: {
        error: 'client_threw',
        message: 'unlock called with no handle',
      },
    });
    const result = await answer(
      { tool: 'UpdateDomain', detail: 'terse' },
      async () => {
        throw thrown;
      },
      project,
    );
    const payload = JSON.parse(result.content[0].text);
    assert.equal(payload.error, 'client_threw');
    assert.equal(payload.operation, 'succeeded');
    assert.deepStrictEqual(payload.cleanup, {
      error: 'client_threw',
      message: 'unlock called with no handle',
    });
    // A local defect borrows no AdtFailureOrigin.
    assert.equal(payload.origin, undefined);
  });
});

describe('the facts a handler states beside its answer (AnswerContext.beside)', () => {
  const beside = () => ({ stored_definition: { key_kind: 'unique' } });

  it('ride along a throw answered as client_threw', async () => {
    const result = await answer(
      { tool: 'CreateTableType', detail: 'terse', beside },
      async () => {
        throw new Error('socket hang up');
      },
      project,
    );
    assert.equal(result.isError, true);
    const first = result.content[0];
    assertMatchObject(JSON.parse(first ? first.text : '{}'), {
      error: 'client_threw',
      message: 'socket hang up',
      stored_definition: { key_kind: 'unique' },
    });
  });

  it('ride along a refusal beside the allowlisted fields', () => {
    const result = return_answer(
      failure({ message: 'refused', origin: 'refusal' }),
      project,
      { tool: 'CreateTableType', detail: 'terse', beside },
    );
    const first = result.content[0];
    assert.deepStrictEqual(JSON.parse(first ? first.text : '{}'), {
      message: 'refused',
      origin: 'refusal',
      stored_definition: { key_kind: 'unique' },
    });
  });

  it('add nothing when the handler has nothing to state', () => {
    const result = return_answer(
      failure({ message: 'refused', origin: 'refusal' }),
      project,
      { tool: 'CreateTableType', detail: 'terse', beside: () => undefined },
    );
    const first = result.content[0];
    assert.deepStrictEqual(JSON.parse(first ? first.text : '{}'), {
      message: 'refused',
      origin: 'refusal',
    });
  });
});

describe("SAP's document beside what was read out of it", () => {
  const failedWith = (message: object, detail: 'terse' | 'raw') =>
    JSON.parse(
      return_answer(
        failure({
          message: 'Request failed with status code 404',
          origin: 'connection',
          messages: [message],
          response: { status: 404, headers: {}, data: '<said/>' },
        } as unknown as Partial<IAdtError>),
        (value) => value,
        { tool: 'GetClass', detail },
      ).content[0].text,
    );

  it('is left out where a message of SAP was read, but at raw', () => {
    const read = { type: 'E', text: 'Not there', code: 'NotFound' };
    assert.equal(failedWith(read, 'terse').raw_body, undefined);
    assert.equal(failedWith(read, 'raw').raw_body, '<said/>');
  });

  it("stays where the only message is the transport's: SAP's words are there alone", () => {
    const transport = {
      type: 'E',
      text: 'Request failed with status code 404',
    };
    assert.equal(failedWith(transport, 'terse').raw_body, '<said/>');
  });
});
