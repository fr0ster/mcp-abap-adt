/**
 * A logical database's program in SearchObject (owner, 2026-12-17; measured
 * on premise the same day): SAP files the program SAPDB<ldb> as LDBA, so a
 * quickSearch typed PROG answers nothing for it, one typed LDBA or untyped
 * answers it as PROG/P. SearchObject sends exactly the request it is asked
 * for — a PROG search is one request, SAP's empty answer answered as it is
 * — and its type argument (core, and compact HandlerSystem search_object)
 * says to search such a program with LDBA or untyped.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as z from 'zod';
import {
  handleSearchObject,
  TOOL_DEFINITION,
} from '../../handlers/search/readonly/handleSearchObject';
import { declareSystemKind } from '../../lib/systemKind';
import { servedDefinition } from '../../lib/variantToolSet';
import { recordingConnection } from '../helpers/recordingConnection';
import { servedEntries } from '../helpers/servedEntries';

const EMPTY =
  '<?xml version="1.0" encoding="utf-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"/>';
const WORDS = 'filed as LDBA';

describe("SearchObject and a logical database's program", () => {
  it('a PROG search SAP answers empty: one request, the empty answer', async () => {
    const connection = recordingConnection([{ status: 200, data: EMPTY }]);
    declareSystemKind(connection, 'onprem');
    const result = await handleSearchObject(
      { connection },
      { object_name: 'SAPDBXYZ', object_type: 'PROG' },
    );
    assert.equal(result.isError, false);
    assert.equal(connection.requests.length, 1);
    const text = result.content.map((part) => part.text ?? '').join('\n');
    assert.ok(text.includes('# objects 0'), text);
  });

  it('the type argument says to search it with LDBA or untyped, on core and compact', () => {
    const core = JSON.stringify(z.toJSONSchema(TOOL_DEFINITION.inputSchema));
    assert.ok(core.includes(WORDS), 'SearchObject');
    for (const variant of ['onprem', 'cloud'] as const) {
      const entry = servedEntries(variant).get('HandlerSystem');
      assert.ok(entry !== undefined);
      const input = servedDefinition(
        entry.toolDefinition,
        variant,
      )?.inputSchema;
      assert.ok(input !== undefined);
      assert.ok(
        JSON.stringify(z.toJSONSchema(input, { io: 'input' })).includes(WORDS),
        `HandlerSystem on ${variant}`,
      );
    }
  });
});
