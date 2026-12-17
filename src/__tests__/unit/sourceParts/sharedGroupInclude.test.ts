/**
 * A function group whose first include is shared (measured on premise,
 * 2026-12-17: SALV's LSALVD01 answers `422` "Include LSALVD01 is used in 2
 * main programs"): its outline is read from the group's TOP include instead,
 * so the outline answers rather than failing whole. Over a recording world:
 * the group's outline listing the shared include first.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { declareSystemKind } from '../../../lib/systemKind';
import { servedEntries } from '../../helpers/servedEntries';
import {
  type Answer,
  fixture,
  GROUP,
  PartsConnection,
  type Traced,
} from '../../helpers/sourcePartsWorld';

const SHARED = '/sap/bc/adt/programs/includes/lzfgd01/objectstructure';
const TOP = '/sap/bc/adt/programs/includes/lzfgtop/objectstructure';

/** The group's outline with LZFGD01 listed before LZFGTOP. */
function sharedFirst(): string {
  const outline = fixture('group-outline.xml');
  const top = outline.indexOf(
    '<abapsource:objectStructureElement adtcore:name="LZFGTOP"',
  );
  const topEnd =
    outline.indexOf('</abapsource:objectStructureElement>', top) +
    '</abapsource:objectStructureElement>'.length;
  const element = outline.slice(top, topEnd);
  const removed = outline.slice(0, top) + outline.slice(topEnd);
  const d01 = removed.indexOf(
    '<abapsource:objectStructureElement adtcore:name="LZFGD01"',
  );
  const d01End =
    removed.indexOf('</abapsource:objectStructureElement>', d01) +
    '</abapsource:objectStructureElement>'.length;
  return `${removed.slice(0, d01End)}\n${element}${removed.slice(d01End)}`;
}

function sharedWorld(answerTop: boolean): PartsConnection {
  const connection = new PartsConnection((request: Traced): Answer => {
    const url = request.url;
    if (url.startsWith(`${GROUP}/objectstructure`))
      return { status: 200, data: sharedFirst() };
    if (url.startsWith(SHARED) || (url.startsWith(TOP) && !answerTop))
      return {
        status: 422,
        data: '<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt"/><type id="ExceptionUnprocessableEntity"/><message lang="EN">Include is used in 2 main programs</message></exc:exception>',
      };
    if (url.startsWith(TOP))
      return { status: 200, data: fixture('group-include-outline.xml') };
    throw new Error(`no answer for ${request.method} ${url}`);
  });
  declareSystemKind(connection, 'onprem');
  return connection;
}

describe('a function group whose first include is shared', () => {
  it("its outline is read from the TOP include after SAP's 422: the outline answers", async () => {
    const entry = servedEntries('onprem').get('GetObjectOutline');
    assert.ok(entry !== undefined);
    const connection = sharedWorld(true);
    const answer = await entry.call(
      { connection },
      { object_type: 'FUGR/F', object_name: 'zfg', view: 'kinds' },
    );
    assert.equal(answer.isError, false, answer.content?.[0]?.text);
    assert.deepEqual(
      connection.lines().map((line) => line.split('?')[0]),
      [`GET ${GROUP}/objectstructure`, `GET ${SHARED}`, `GET ${TOP}`],
    );
    const payload = JSON.parse(answer.content?.[0]?.text ?? '{}');
    const kinds: { type: string }[] = payload.kinds;
    assert.ok(
      kinds.some((kind) => kind.type === 'FUGR/PU'),
      'the include-level elements (a form) are there',
    );
  });

  it("the TOP include refused too: SAP's refusal is the answer, nothing more is read", async () => {
    const entry = servedEntries('onprem').get('GetObjectOutline');
    assert.ok(entry !== undefined);
    const connection = sharedWorld(false);
    const answer = await entry.call(
      { connection },
      { object_type: 'FUGR/F', object_name: 'zfg', view: 'kinds' },
    );
    assert.equal(answer.isError, true);
    assert.ok(String(answer.content?.[0]?.text).includes('422'));
    assert.equal(connection.lines().length, 3);
  });

  it("a 422 on an include outside the group: SAP's 422 is the answer, no TOP read", async () => {
    const foreign = '/sap/bc/adt/programs/includes/zforeign/objectstructure';
    const connection = new PartsConnection((request: Traced): Answer => {
      const url = request.url;
      if (url.startsWith(`${GROUP}/objectstructure`))
        // The group's outline naming, first, an include not of its own.
        return {
          status: 200,
          data: sharedFirst().split('"LZFGD01"').join('"ZFOREIGN"'),
        };
      if (url.startsWith(foreign))
        return {
          status: 422,
          data: '<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt"/><type id="ExceptionUnprocessableEntity"/><message lang="EN">Include is used in 2 main programs</message></exc:exception>',
        };
      throw new Error(`no answer for ${request.method} ${url}`);
    });
    declareSystemKind(connection, 'onprem');
    const entry = servedEntries('onprem').get('GetObjectOutline');
    assert.ok(entry !== undefined);
    const answer = await entry.call(
      { connection },
      { object_type: 'FUGR/F', object_name: 'zfg', view: 'kinds' },
    );
    assert.equal(answer.isError, true);
    assert.ok(String(answer.content?.[0]?.text).includes('422'));
    assert.deepEqual(
      connection.lines().map((line) => line.split('?')[0]),
      [`GET ${GROUP}/objectstructure`, `GET ${foreign}`],
    );
  });
});
