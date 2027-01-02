/**
 * GetDdicFields: one element info read of a table, structure or database
 * view, answered as one row per field, includes and appends resolved. The
 * document is the shape SAP answers (measured on premise, 2026-12-14),
 * sanitised to invented names.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  handleGetDdicFields,
  TOOL_DEFINITION,
} from '../../../handlers/structure/readonly/handleGetDdicFields';
import { declareSystemKind } from '../../../lib/systemKind';
import { readOnlyToolNames } from '../../../lib/toolSet';
import { recordingConnection } from '../../helpers/recordingConnection';
import { toolAnswer } from '../../helpers/toolAnswer';
import {
  DATA_ELEMENT_DOCUMENT,
  ELEMENT_INFO,
  NOTHING_DOCUMENT,
  structureDocument,
  TABLE_DOCUMENT,
} from './elementInfoStandIn';

function json(value: unknown): Record<string, unknown> {
  const answer = toolAnswer(value);
  return JSON.parse(answer.content.map((item) => item.text).join(''));
}

function textOf(value: unknown): string {
  return toolAnswer(value)
    .content.map((item) => item.text)
    .join('');
}

function connectionFor(data: string) {
  const connection = recordingConnection([{ status: 200, data }]);
  declareSystemKind(connection, 'onprem');
  return connection;
}

describe('GetDdicFields', () => {
  it('reads the element info once, with its media type', async () => {
    const connection = connectionFor(TABLE_DOCUMENT);
    await handleGetDdicFields(
      { connection, logger: undefined },
      { object_name: 'zfx_tab' },
    );
    assert.equal(connection.requests.length, 1);
    const [request] = connection.requests;
    assert.equal(request?.method, 'GET');
    assert.equal(request?.url, '/sap/bc/adt/ddic/elementinfo?path=zfx_tab');
    assert.equal(request?.headers?.Accept, ELEMENT_INFO);
  });

  it('answers one row per field in order, includes and appends resolved, absent facts left out', async () => {
    const connection = connectionFor(TABLE_DOCUMENT);
    const answer = json(
      await handleGetDdicFields(
        { connection, logger: undefined },
        { object_name: 'ZFX_TAB' },
      ),
    );
    assert.deepEqual(answer, {
      success: true,
      name: 'ZFX_TAB',
      object_type: 'TABL/DT',
      description: 'Fixture table',
      package: 'ZFX_PKG',
      field_count: 5,
      fields: [
        {
          name: 'CLIENT',
          key: true,
          data_element: 'MANDT',
          type: 'clnt',
          length: 3,
          text: 'Client',
        },
        { name: 'AMOUNT', type: 'dec', length: 15, decimals: 2 },
        {
          name: 'INC_A',
          data_element: 'ZFX_DE',
          type: 'char',
          length: 10,
          include: 'ZFX_INC',
          level: 1,
          text: 'Fixture element',
        },
        {
          name: 'INNER_A',
          type: 'int4',
          length: 10,
          include: 'ZFX_INNER',
          level: 2,
        },
        {
          name: 'ZZAPP_A',
          type: 'char',
          length: 5,
          include: 'ZZFX_APP',
          level: 1,
        },
      ],
      includes: [
        { kind: 'include', name: 'ZFX_INC', text: 'Fixture include' },
        {
          kind: 'include',
          name: 'ZFX_INNER',
          in: 'ZFX_INC',
          level: 1,
          text: 'Nested include',
        },
        { kind: 'append', name: 'ZZFX_APP', text: 'Fixture append' },
      ],
    });
  });

  it('gives a field typed by a structure the components of that structure, at any depth', async () => {
    const connection = recordingConnection([
      { status: 200, data: structureDocument('zfx_out', 'zfx_mid') },
      { status: 200, data: structureDocument('zfx_mid', 'zfx_in') },
      { status: 200, data: structureDocument('zfx_in') },
    ]);
    declareSystemKind(connection, 'onprem');
    const answer = json(
      await handleGetDdicFields(
        { connection, logger: undefined },
        { object_name: 'ZFX_OUT' },
      ),
    );
    assert.equal(connection.requests.length, 3);
    assert.equal(answer.field_count, 1);
    assert.equal('nested_not_read' in answer, false);
    assert.deepEqual(answer.fields, [
      {
        name: 'INNER',
        data_element: 'ZFX_MID',
        type: 'stru',
        components: [
          {
            name: 'INNER',
            data_element: 'ZFX_IN',
            type: 'stru',
            components: [{ name: 'INNER', type: 'char', length: 18 }],
          },
        ],
      },
    ]);
  });

  it('names a nested structure it could not read before the fields', async () => {
    const connection = recordingConnection([
      { status: 200, data: structureDocument('zfx_out', 'zfx_mid') },
      { status: 200, data: NOTHING_DOCUMENT },
    ]);
    declareSystemKind(connection, 'onprem');
    const answer = json(
      await handleGetDdicFields(
        { connection, logger: undefined },
        { object_name: 'ZFX_OUT' },
      ),
    );
    assert.deepEqual(answer.nested_not_read, [
      { structure: 'ZFX_MID', error: 'SAP names no such object.' },
    ]);
    assert.ok(
      Object.keys(answer).indexOf('nested_not_read') <
        Object.keys(answer).indexOf('fields'),
    );
    assert.deepEqual(answer.fields, [
      { name: 'INNER', data_element: 'ZFX_MID', type: 'stru' },
    ]);
  });

  it('writes compact JSON: no line break in the answer', async () => {
    const connection = connectionFor(TABLE_DOCUMENT);
    const written = textOf(
      await handleGetDdicFields(
        { connection, logger: undefined },
        { object_name: 'ZFX_TAB' },
      ),
    );
    assert.equal(written.includes('\n'), false);
    assert.equal(written.includes('\r'), false);
  });

  it('refuses a name SAP names no object for', async () => {
    const connection = connectionFor(NOTHING_DOCUMENT);
    const result = await handleGetDdicFields(
      { connection, logger: undefined },
      { object_name: 'ZFX_NONE' },
    );
    assert.equal(result.isError, true);
    assert.equal(
      textOf(result),
      "ZFX_NONE was not found: SAP's element info names no object.",
    );
  });

  it('refuses an object that is no table, structure or database view, by its type', async () => {
    const connection = connectionFor(DATA_ELEMENT_DOCUMENT);
    const result = await handleGetDdicFields(
      { connection, logger: undefined },
      { object_name: 'ZFX_DE' },
    );
    assert.equal(result.isError, true);
    assert.equal(
      textOf(result),
      'ZFX_DE is a DTEL/DE, not a database table, structure or database view.',
    );
  });

  it("passes SAP's refusal through as the answer", async () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'onprem');
    connection.makeAdtRequest = async (options) => {
      connection.requests.push({ method: options.method, url: options.url });
      throw Object.assign(new Error('Request failed with status code 406'), {
        response: {
          status: 406,
          statusText: 'Not Acceptable',
          headers: {},
          data: '<exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><type id="ExceptionNotAcceptable"/><message>Not acceptable</message></exc:exception>',
        },
      });
    };
    const result = await handleGetDdicFields(
      { connection, logger: undefined },
      { object_name: 'ZFX_TAB' },
    );
    assert.equal(result.isError, true);
    assert.equal(json(result).status, 406);
  });

  it('is served by the read-only builds, on premise and on the cloud', () => {
    assert.equal(readOnlyToolNames().has(TOOL_DEFINITION.name), true);
    assert.deepEqual([...TOOL_DEFINITION.available_in], ['onprem', 'cloud']);
  });
});
