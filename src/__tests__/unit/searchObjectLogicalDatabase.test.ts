/**
 * A logical database's program in SearchObject (measured on premise,
 * 2026-12-17; the answers below are SAP's, sanitised): SAP files the program
 * SAPDB<ldb> under its logical database (TADIR LDBA), so a quickSearch typed
 * PROG answers nothing for it while one typed LDBA answers it as PROG/P. A
 * PROG search SAP answers empty is asked once more as LDBA; one with hits,
 * or of another type, sends one request.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { handleSearchObject } from '../../handlers/search/readonly/handleSearchObject';
import { declareSystemKind } from '../../lib/systemKind';
import { recordingConnection } from '../helpers/recordingConnection';

const EMPTY =
  '<?xml version="1.0" encoding="utf-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"/>';
const LDB_PROGRAM =
  '<?xml version="1.0" encoding="utf-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:objectReference adtcore:uri="/sap/bc/adt/programs/programs/sapdbxyz" adtcore:type="PROG/P" adtcore:name="SAPDBXYZ" adtcore:packageName="PACKAGE" adtcore:description="SAPDBXYZ Logical Database"/></adtcore:objectReferences>';
const PROGRAM =
  '<?xml version="1.0" encoding="utf-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:objectReference adtcore:uri="/sap/bc/adt/programs/programs/zreport" adtcore:type="PROG/P" adtcore:name="ZREPORT" adtcore:packageName="PACKAGE"/></adtcore:objectReferences>';

/** The objectType of each search on the wire, in order. */
function sentTypes(urls: readonly string[]): (string | null)[] {
  return urls.map((url) =>
    new URL(url, 'https://system.invalid').searchParams.get('objectType'),
  );
}

async function search(objectType: string, answers: readonly string[]) {
  const connection = recordingConnection(
    answers.map((data) => ({ status: 200, data })),
  );
  declareSystemKind(connection, 'onprem');
  const result = await handleSearchObject(
    { connection },
    { object_name: 'SAPDBXYZ', object_type: objectType },
  );
  return {
    text: result.content.map((part) => part.text ?? '').join('\n'),
    isError: result.isError === true,
    types: sentTypes(connection.requests.map((request) => request.url)),
  };
}

describe('SearchObject: a logical database program under object_type PROG', () => {
  it('an empty PROG answer is asked again as LDBA, which answers the program', async () => {
    const answer = await search('PROG', [EMPTY, LDB_PROGRAM]);
    assert.equal(answer.isError, false, answer.text);
    assert.deepEqual(answer.types, ['PROG', 'LDBA']);
    assert.ok(answer.text.includes('SAPDBXYZ'), answer.text);
    assert.ok(answer.text.includes('PROG/P'), answer.text);
  });

  it('a PROG answer with hits: that answer, one request', async () => {
    const answer = await search('PROG', [PROGRAM]);
    assert.deepEqual(answer.types, ['PROG']);
    assert.ok(answer.text.includes('ZREPORT'), answer.text);
  });

  it('another type answering nothing: one request, nothing asked again', async () => {
    const answer = await search('CLAS', [EMPTY]);
    assert.deepEqual(answer.types, ['CLAS']);
  });
});
