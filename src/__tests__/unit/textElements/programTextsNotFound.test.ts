/**
 * SAP answers the text elements of a logical database's program with the
 * `404` it gives for a program that does not exist, though its texts exist
 * (measured on premise, 2026-12-30): the error says what the answer leaves
 * open. An answer that carries its own reason is passed on as it came.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ToolArgs } from '../../../lib/handlers/interfaces';
import { declareSystemKind } from '../../../lib/systemKind';
import { servedEntries } from '../../helpers/servedEntries';
import { textStandIn } from './textStandIn';

/** SAP's `404`, with the T100 key given or, as for such a program, none. */
function notFound(text: string, id: string, no: string) {
  const key =
    id === ''
      ? '<entry key="T100KEY-ID"/>'
      : `<entry key="T100KEY-ID">${id}</entry>`;
  return Object.assign(new Error('Request failed with status code 404'), {
    response: {
      status: 404,
      data: `<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt"/><type id="ExceptionResourceNotFound"/><message lang="EN">${text}</message><localizedMessage lang="EN">${text}</localizedMessage><properties>${key}<entry key="T100KEY-NO">${no}</entry></properties></exc:exception>`,
    },
  });
}

async function call(tool: string, args: ToolArgs, refusal: Error) {
  const entry = servedEntries('onprem').get(tool);
  assert.ok(entry !== undefined, tool);
  const { connection } = textStandIn(() => refusal);
  declareSystemKind(connection, 'onprem');
  const answer = await entry.call({ connection }, args);
  assert.equal(answer.isError, true);
  return {
    error: JSON.parse(answer.content?.[0]?.text ?? ''),
    sent: connection.requests.length,
  };
}

const NO_ENTRY = notFound('I::000', '', '000');

describe('text elements SAP does not serve', () => {
  for (const [tool, args] of [
    ['GetTextElements', { object_kind: 'program', object_name: 'sapdbxyz' }],
    [
      'HandlerRead',
      { object_type: 'PROGRAM_TEXT_ELEMENTS', object_name: 'sapdbxyz' },
    ],
  ] as const) {
    it(`${tool}: a 404 without a reason says what it leaves open, beside SAP's answer, after the one request`, async () => {
      const { error, sent } = await call(tool, args, NO_ENTRY);
      assert.equal(error.code, 'ADT_PROGRAM_TEXTS_NOT_FOUND');
      assert.match(error.message, /SAPDBXYZ/);
      assert.match(
        error.message,
        /the same for a program that does not exist and for one without a repository entry/,
      );
      assert.match(error.message, /does not say that it has no text elements/);
      assert.equal(error.status, 404);
      assert.equal(error.adt_type, 'ExceptionResourceNotFound');
      assert.match(error.messages[0].text, /I::000/);
      assert.equal(sent, 1);
    });
  }

  it("a 404 with its own message, an include's, is SAP's answer as it came", async () => {
    const { error } = await call(
      'GetTextElements',
      { object_kind: 'program', object_name: 'ZINC' },
      notFound('You cannot edit text elements for includes', 'DS', '514'),
    );
    assert.notEqual(error.code, 'ADT_PROGRAM_TEXTS_NOT_FOUND');
    assert.equal(error.messages[0].t100.no, '514');
  });

  it("a function group's 404 is left as it came: not measured", async () => {
    const { error } = await call(
      'GetTextElements',
      { object_kind: 'function_group', object_name: 'ZFG' },
      NO_ENTRY,
    );
    assert.notEqual(error.code, 'ADT_PROGRAM_TEXTS_NOT_FOUND');
  });
});
