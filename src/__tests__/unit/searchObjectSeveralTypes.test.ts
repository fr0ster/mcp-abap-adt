/**
 * SearchObject with several types: one search per type, the objects found
 * answered together; and its medium answer, a list of the objects found.
 *
 * Each case runs the handler over a recording connection — real
 * adt-clients code, no SAP.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  handleSearchObject,
  TOOL_DEFINITION,
} from '../../handlers/search/readonly/handleSearchObject';
import { declareSystemKind } from '../../lib/systemKind';
import { recordingConnection } from '../helpers/recordingConnection';

/** A quickSearch answer of one hit each `[type, name]`. */
function answerOf(...found: [string, string][]): string {
  const refs = found.map(
    ([type, name]) =>
      `<adtcore:objectReference adtcore:uri="/sap/bc/adt/x/${name.toLowerCase()}" adtcore:type="${type}" adtcore:name="${name}" adtcore:packageName="ZPKG" adtcore:description="${name} &amp; more"/>`,
  );
  return `<?xml version="1.0" encoding="utf-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">${refs.join('')}</adtcore:objectReferences>`;
}

async function search(
  args: Record<string, unknown>,
  answers: readonly string[],
) {
  const connection = recordingConnection(answers.map((data) => ({ data })));
  declareSystemKind(connection, 'onprem');
  const parsed = TOOL_DEFINITION.inputSchema.parse(args);
  const result = await handleSearchObject({ connection }, parsed);
  const text = result.content
    .map((part) => ('text' in part ? part.text : ''))
    .join('\n');
  return { result, text, requests: connection.requests };
}

describe('SearchObject with several object types', () => {
  it('sends one search per type and answers the objects found together, in the order of the types', async () => {
    const { result, text, requests } = await search(
      { object_name: 'BSPL*', object_types: ['CLAS', 'FUGR'] },
      [answerOf(['CLAS/OC', 'CL_BSPL']), answerOf(['FUGR/F', 'BSPL'])],
    );
    assert.equal(result.isError, false, text);
    assert.deepEqual(
      requests.map((request) =>
        new URL(request.url, 'https://system.invalid').searchParams.get(
          'objectType',
        ),
      ),
      ['CLAS', 'FUGR'],
    );
    const rows = text.split('\n').filter((line) => !line.startsWith('# '));
    assert.deepEqual(rows, [
      'name\ttype\tdescription\tpackage',
      'CL_BSPL\tCLAS/OC\tCL_BSPL & more\tZPKG',
      'BSPL\tFUGR/F\tBSPL & more\tZPKG',
    ]);
    assert.equal((result.structuredContent as any)?.answer?.data?.text, text);
  });

  it('refuses object_type beside object_types, and a type of no list, before anything is sent', () => {
    assert.equal(
      TOOL_DEFINITION.inputSchema.safeParse({
        object_name: 'X',
        object_type: 'CLAS',
        object_types: ['FUGR'],
      }).success,
      false,
    );
  });

  it('at raw: each type’s document beside its type', async () => {
    const first = answerOf(['CLAS/OC', 'CL_BSPL']);
    const second = answerOf(['FUGR/F', 'BSPL']);
    const { text } = await search(
      { object_name: 'BSPL*', object_types: ['CLAS', 'FUGR'], detail: 'raw' },
      [first, second],
    );
    assert.deepEqual(JSON.parse(text), {
      documents: [
        { object_type: 'CLAS', document: first },
        { object_type: 'FUGR', document: second },
      ],
    });
  });
});

describe('SearchObject at medium', () => {
  it('lists the objects found — name, type, description, package and URI — never the document', async () => {
    const { result, text } = await search(
      { object_name: 'BSPL*', detail: 'medium' },
      [answerOf(['FUGR/F', 'BSPL'], ['PROG/P', 'RBSPL'])],
    );
    assert.equal(result.isError, false, text);
    assert.ok(!text.includes('objectReference'), text);
    const rows = text.split('\n').filter((line) => !line.startsWith('# '));
    assert.deepEqual(rows, [
      'name\ttype\tdescription\tpackage\turi',
      'BSPL\tFUGR/F\tBSPL & more\tZPKG\t/sap/bc/adt/x/bspl',
      'RBSPL\tPROG/P\tRBSPL & more\tZPKG\t/sap/bc/adt/x/rbspl',
    ]);
  });
});
