/**
 * GetWhereUsed names the step that reads on where its list leaves the
 * question open (the bench's round 2, 2026-12-22):
 *
 * - a function module's list with no usage — SAP answers no where-used list
 *   for a customer exit, and no list names a call by a name in a variable —
 *   carries `next`: the library script read-callers.js with its `modules`,
 *   at every level, where that script is listed; else nothing is added;
 * - a message class asked for one message (`<class>/<number>`) is refused
 *   before any request, naming read-callers.js with its `messages` where it
 *   is listed; a namespaced class's name is a class's name.
 *
 * A pointer only: the tool reads no table. Replayed over a recording
 * connection: real adt-clients code, no SAP.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  handleGetWhereUsed,
  messageNamed,
  READ_CALLERS_URI,
} from '../../../handlers/system/readonly/handleGetWhereUsed';
import {
  createBatchAvailability,
  NO_BATCH_ENDPOINT_STATUS,
} from '../../../lib/batch/availability';
import type {
  ListedResource,
  ResourceTools,
} from '../../../lib/resources/port';
import { declareSystemKind } from '../../../lib/systemKind';
import { corpusBody } from '../../helpers/adtCorpus';
import { recordingConnection } from '../../helpers/recordingConnection';

/** SAP's answer for a customer exit: no row, its words a fixture's. */
const NO_USAGE = `<?xml version="1.0" encoding="utf-8"?><usagereferences:usageReferenceResult numberOfResults="0" resultDescription="Where-Used List is not supported for Function Module." xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences"><usagereferences:referencedObjects/></usagereferences:usageReferenceResult>`;

/** The function module's metadata, read for its group before the list. */
const MODULE = corpusBody('where-used-wdyn-same-names--01-function-module');

/** The module the corpus answers the metadata of, under its group. */
const MODULE_NAME = 'SU_USER|BAPI_USER_GET_DETAIL';

/** What the pointer for the module reads. */
const MODULE_NEXT = `run ${READ_CALLERS_URI} with args { modules: ['BAPI_USER_GET_DETAIL'] }`;

function noBatch() {
  const availability = createBatchAvailability();
  availability.noteOuterStatus(NO_BATCH_ENDPOINT_STATUS);
  return availability;
}

/** The resource port of a server whose providers list `uris`; nothing else is asked of it. */
function resourcesListing(uris: readonly string[]): ResourceTools {
  const listed: readonly ListedResource[] = uris.map((uri) => ({
    uri,
    kind: 'script',
    scope: 'provider',
    mime_type: 'text/javascript',
    bytes: 0,
  }));
  const unused = () => Promise.reject(new Error('not asked in this test'));
  return {
    read: unused,
    write: unused,
    list: unused,
    listProvided: () => listed,
    discard: unused,
  };
}

/** One call of GetWhereUsed with `args`, the library listing `uris`, on a connection answering `documents`. */
async function called(
  args: Record<string, unknown>,
  documents: readonly string[],
  uris: readonly string[],
) {
  const connection = recordingConnection(documents.map((data) => ({ data })));
  declareSystemKind(connection, 'onprem');
  const result = await handleGetWhereUsed(
    {
      connection,
      logger: undefined,
      batchAvailability: noBatch(),
      resources: resourcesListing(uris),
    },
    args,
  );
  return { result, connection };
}

/** The answer's text. */
const textOf = (result: { content: Array<{ text?: string }> }): string =>
  result.content.map((item) => item.text ?? '').join('\n');

describe('GetWhereUsed: a function module with no usage names read-callers.js', () => {
  it('terse: a # next head after the counts, with the module and its args', async () => {
    const { result } = await called(
      { object_name: MODULE_NAME, object_type: 'FUGR/FF' },
      [MODULE, NO_USAGE],
      [READ_CALLERS_URI],
    );
    assert.equal(result.isError, false, textOf(result));
    const next = textOf(result)
      .split('\n')
      .find((line) => line.startsWith('# next '));
    assert.ok(next?.endsWith(MODULE_NEXT), textOf(result));
  });

  it('medium and full: next in the JSON; full: in the structured query too', async () => {
    for (const detail of ['medium', 'full'] as const) {
      const { result } = await called(
        { object_name: MODULE_NAME, object_type: 'FUGR/FF', detail },
        [MODULE, NO_USAGE],
        [READ_CALLERS_URI],
      );
      assert.equal(result.isError, false, textOf(result));
      const answer: { next?: unknown } = JSON.parse(textOf(result));
      assert.ok(String(answer.next).endsWith(MODULE_NEXT), detail);
      if (detail === 'full') {
        const structured: {
          answer: { data: { queries: Array<{ next?: unknown }> } };
        } = JSON.parse(JSON.stringify(result.structuredContent));
        const [query] = structured.answer.data.queries;
        assert.ok(String(query?.next).endsWith(MODULE_NEXT));
      }
    }
  });

  it('several objects: the module has its next in the structured list', async () => {
    const { result } = await called(
      {
        objects: [{ object_name: MODULE_NAME, object_type: 'FUGR/FF' }],
        detail: 'full',
      },
      [MODULE, NO_USAGE],
      [READ_CALLERS_URI],
    );
    assert.equal(result.isError, false, textOf(result));
    const structured: {
      answer: { data: { queries: Array<{ next?: unknown }> } };
    } = JSON.parse(JSON.stringify(result.structuredContent));
    assert.ok(
      String(structured.answer.data.queries[0]?.next).endsWith(MODULE_NEXT),
    );
  });

  it('where the library does not list the script, nothing is added', async () => {
    const { result } = await called(
      { object_name: MODULE_NAME, object_type: 'FUGR/FF', detail: 'medium' },
      [MODULE, NO_USAGE],
      [],
    );
    assert.equal(result.isError, false, textOf(result));
    const answer: { next?: unknown } = JSON.parse(textOf(result));
    assert.equal(answer.next, undefined);
  });

  it('a module with usages, and an object of another type with none, get no next', async () => {
    const usage = `<?xml version="1.0" encoding="utf-8"?><usagereferences:usageReferenceResult numberOfResults="1" resultDescription="Where-Used List" xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences"><usagereferences:referencedObjects><usagereferences:referencedObject uri="/sap/bc/adt/programs/programs/zprog" isResult="false" canHaveChildren="true" usageInformation="gradeDirect,includeProductive"><usagereferences:adtObject adtcore:name="ZPROG" adtcore:type="PROG/P" xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:packageRef adtcore:uri="/sap/bc/adt/packages/zpkg" adtcore:type="DEVC/K" adtcore:name="ZPKG"/></usagereferences:adtObject></usagereferences:referencedObject></usagereferences:referencedObjects></usagereferences:usageReferenceResult>`;
    const used = await called(
      { object_name: MODULE_NAME, object_type: 'FUGR/FF', detail: 'medium' },
      [MODULE, usage],
      [READ_CALLERS_URI],
    );
    assert.equal(used.result.isError, false, textOf(used.result));
    assert.equal(JSON.parse(textOf(used.result)).next, undefined);
    const other = await called(
      { object_name: 'ZCL_NONE', object_type: 'CLAS/OC', detail: 'medium' },
      [NO_USAGE],
      [READ_CALLERS_URI],
    );
    assert.equal(other.result.isError, false, textOf(other.result));
    assert.equal(JSON.parse(textOf(other.result)).next, undefined);
  });
});

describe('GetWhereUsed: one message of a message class is refused, naming read-callers.js', () => {
  it('<class>/<number>: refused before any request, with the script and its messages', async () => {
    for (const name of ['FE/752', 'fe/752', '/ACME/MSG/7']) {
      const { result, connection } = await called(
        { object_name: name, object_type: 'MSAG/N' },
        [],
        [READ_CALLERS_URI],
      );
      assert.equal(result.isError, true, name);
      const text = textOf(result);
      assert.ok(text.includes('nothing was sent'), text);
      assert.ok(text.includes(READ_CALLERS_URI), text);
      assert.deepEqual(connection.requests, [], name);
    }
    const { result } = await called(
      { object_name: 'FE/752', object_type: 'MSAG/N' },
      [],
      [READ_CALLERS_URI],
    );
    assert.ok(
      textOf(result).includes(
        `run ${READ_CALLERS_URI} with args { messages: [{ class: 'FE', number: '752' }] }`,
      ),
      textOf(result),
    );
  });

  it('in objects too; without the script listed the refusal names none', async () => {
    const { result, connection } = await called(
      { objects: [{ object_name: 'FE/752', object_type: 'MSAG/N' }] },
      [],
      [],
    );
    assert.equal(result.isError, true);
    assert.ok(textOf(result).includes('nothing was sent'), textOf(result));
    assert.equal(textOf(result).includes(READ_CALLERS_URI), false);
    assert.deepEqual(connection.requests, []);
  });

  it('messageNamed: a class with a number after its last /; a class name, a namespaced one included, is none', () => {
    assert.deepEqual(messageNamed('FE/752'), {
      messageClass: 'FE',
      number: '752',
    });
    assert.deepEqual(messageNamed(' fe/7 '), {
      messageClass: 'FE',
      number: '007',
    });
    assert.deepEqual(messageNamed('/ACME/MSG/12'), {
      messageClass: '/ACME/MSG',
      number: '012',
    });
    for (const name of [
      'FE',
      '/ACME/MSG',
      '/ACME/123',
      'FE/',
      'FE/7520',
      'FE/7a',
      '/752',
    ]) {
      assert.equal(messageNamed(name), undefined, name);
    }
  });
});
