/**
 * Where-used refuses a type it does not take with the codes that fit: those
 * of a kind the word names, and for a type filter the codes of the same main
 * type in the object's own scope.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { unsearchableTypes } from '../../../handlers/system/readonly/whereUsedScopeRefusal';
import type { ToolArgs } from '../../../lib/handlers/interfaces';
import { declareSystemKind } from '../../../lib/systemKind';
import { recordingConnection } from '../../helpers/recordingConnection';
import { servedEntries } from '../../helpers/servedEntries';
import { PartsConnection } from '../../helpers/sourcePartsWorld';

/** A data element's scope: the fields of tables and structures by codes of their own. */
const SCOPE = `<?xml version="1.0"?><usagereferences:usageScopeResult xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences"><usagereferences:objectTypes>${[
  'CLAS/OC',
  'TABL/DTF',
  'TABL/DSF',
]
  .map(
    (name) =>
      `<usagereferences:type isDefault="true" isSelected="true" name="${name}"/>`,
  )
  .join('')}</usagereferences:objectTypes></usagereferences:usageScopeResult>`;

/** What the schema refuses the call with: it reaches no connection. */
async function refusal(tool: string, args: ToolArgs): Promise<string> {
  const entry = servedEntries('onprem').get(tool);
  assert.ok(entry !== undefined, tool);
  const connection = recordingConnection();
  declareSystemKind(connection, 'onprem');
  try {
    await entry.call({ connection }, args);
  } catch (thrown) {
    assert.ok(thrown instanceof Error);
    assert.equal(connection.requests.length, 0);
    return thrown.message;
  }
  return assert.fail('the call was taken');
}

describe('where-used: a word that is no type code', () => {
  for (const [tool, args] of [
    ['GetWhereUsed', {}],
    ['HandlerSearch', { action: 'where_used' }],
  ] as const) {
    it(`${tool}: MESSAGE is answered with the message codes and what each is, nothing sent`, async () => {
      const text = await refusal(tool, {
        ...args,
        object_type: 'MESSAGE',
        object_name: '752',
      });
      assert.ok(
        text.includes(
          'object_type "MESSAGE" is no type code; the codes of a kind it names: MSAG/N (message_class), MSAG/NN (message_class_message). ',
        ),
        text,
      );
      assert.match(text, /is not one of: .*nothing was sent/);
    });
  }

  it('a word no kind has is refused as before', async () => {
    const text = await refusal('GetWhereUsed', {
      object_type: 'BIMP',
      object_name: 'X',
    });
    assert.ok(!text.includes('is no type code'), text);
    assert.match(text, /object_type "BIMP" is not one of: /);
  });
});

describe('where-used: a filter outside the scope', () => {
  for (const [name, batch, args] of [
    ['one object', true, { object_type: 'DTEL/DE', object_name: 'ZDE' }],
    [
      'several objects, read one after another',
      false,
      {
        objects: [
          { object_type: 'DTEL/DE', object_name: 'ZDE' },
          { object_type: 'DTEL/DE', object_name: 'ZDE2' },
        ],
      },
    ],
  ] as const) {
    it(`${name}: TABL/DT is answered with the scope's own codes of TABL`, async () => {
      const entry = servedEntries('onprem').get('GetWhereUsed');
      assert.ok(entry !== undefined);
      const connection = new PartsConnection((request) =>
        request.url.includes('/communication/batch')
          ? { status: batch ? 202 : 404 }
          : { status: 200, data: SCOPE },
      );
      declareSystemKind(connection, 'onprem');
      const answer = await entry.call(
        { connection },
        { ...args, enable_only_types: ['TABL/DT'] },
      );
      // Refused by the envelope endpoint, each scope is read on its own.
      assert.equal(
        connection.trace.some(
          (each) =>
            each.url.includes('/scope') &&
            (each.envelope === undefined) !== batch,
        ),
        true,
        connection.lines().join('\n'),
      );
      const text = JSON.stringify(answer);
      assert.ok(
        text.includes(
          "TABL/DT (of TABL, this object's scope has TABL/DSF, TABL/DTF). Supported types for this object: CLAS/OC, TABL/DSF, TABL/DTF.",
        ),
        text,
      );
    });
  }

  it('a filter with nothing of its main type in the scope names none', () => {
    const words = unsearchableTypes(
      {
        object_type: 'DTEL/DE',
        object_name: 'ZDE',
        enable_only_types: ['DDLS/DF', 'CLAS/OC'],
      },
      SCOPE,
    );
    assert.ok(words?.includes('of DTEL/DE/ZDE: DDLS/DF. Supported'), words);
    assert.equal(
      unsearchableTypes({ enable_only_types: ['CLAS/OC'] }, SCOPE),
      undefined,
    );
  });
});
