/**
 * Every reading that takes a type code from an answer looks it up once
 * against the ADT type tables and answers an `IAdtAnsweredObject`: `type` for
 * a code the tables know, `unknownType` — the text exactly as ADT sent it —
 * for any other (review focus 4 of the ADT type codes plan: an unknown code
 * from ADT is not lost).
 *
 * A reading with a recorded answer in the corpus is read from it, and its
 * unknown case is that answer with one code replaced by `PROG/PS`, a code
 * ADT sends (it is in the corpus) that no table holds. The corpus has no
 * recorded search, inactive-objects listing or trace hit list; those three
 * are read from a written answer, said so in their names.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import { answeredObject } from '../results/answeredObject';
import { profilerHitList } from '../results/traces';
import {
  readSearchHits,
  utilInactiveObjects,
  utilNodeContents,
  utilWhereUsedReferences,
} from '../results/utils';
import { answerFor, stepsOf } from './corpus';
import {
  assertCompare,
  assertEqual,
  assertLength,
  assertMatchObject,
} from './helpers/assertions';

const UNKNOWN = 'PROG/PS';

const wire = (data: string) =>
  ({ status: 200, statusText: 'OK', headers: {}, data }) as IAdtWireResponse;

/** A recorded answer with every `from` replaced by `to`. */
function withCode(answer: IAdtWireResponse, from: string, to: string) {
  return wire(String(answer.data).split(from).join(to));
}

describe('answeredObject', () => {
  it('answers a code of the tables as its type', () => {
    assertEqual(answeredObject('CLAS/OC'), { type: 'CLAS/OC' });
    assertEqual(answeredObject('AUTH'), { type: 'AUTH' });
  });

  it('answers any other text as unknownType, as ADT sent it', () => {
    assertEqual(answeredObject(UNKNOWN), { unknownType: UNKNOWN });
    // No case folding and no prefix match: the lookup is exact.
    assertEqual(answeredObject('clas/oc'), { unknownType: 'clas/oc' });
    assertEqual(answeredObject('CLAS'), { unknownType: 'CLAS' });
    assertEqual(answeredObject(''), { unknownType: '' });
  });
});

describe('utilNodeContents (recorded: read-package-contents-structure, read-object-tree-structure)', () => {
  // The package level lists the child types; each object-tree level after the
  // first lists objects of one type.
  const levels = [
    answerFor('read-package-contents-structure'),
    ...stepsOf('read-object-tree-structure'),
  ];

  it('answers every recorded code as a type', () => {
    const nodes = levels.flatMap((level) => {
      const contents = utilNodeContents(level);
      return [...contents.objects, ...contents.childNodes];
    });
    assertCompare(
      levels.flatMap((level) => utilNodeContents(level).objects).length,
      '>',
      0,
    );
    assertCompare(
      levels.flatMap((level) => utilNodeContents(level).childNodes).length,
      '>',
      0,
    );
    for (const node of nodes) {
      assert.notEqual(node.type, undefined);
      assert.equal(node.unknownType, undefined);
    }
  });

  it('keeps a code the tables do not know as unknownType, and drops nothing for it', () => {
    for (const level of levels) {
      const before = utilNodeContents(level);
      const after = utilNodeContents(withCode(level, 'TABL/DT', UNKNOWN));
      assertLength(after.objects, before.objects.length);
      assertLength(after.childNodes, before.childNodes.length);
    }
    const unknown = levels
      .map((level) => utilNodeContents(withCode(level, 'TABL/DT', UNKNOWN)))
      .flatMap((contents) => [...contents.objects, ...contents.childNodes])
      .filter((node) => node.unknownType !== undefined);
    // The tables' child type on two levels, and every table of the last one.
    assertCompare(unknown.length, '>', 0);
    for (const node of unknown) {
      assert.equal(node.unknownType, UNKNOWN);
      assert.equal(node.type, undefined);
    }
  });
});

describe('utilWhereUsedReferences (recorded: read-where-used-list-structure)', () => {
  const recorded = answerFor('read-where-used-list-structure');

  // Since 0.28.0 the package nodes are references too, of kind `package`.
  it('answers the recorded codes as types, packages included', () => {
    const { references } = utilWhereUsedReferences(recorded);
    assertEqual(
      references.map((r) => [r.kind, r.type]),
      [
        ['object', 'BDEF/BDO'],
        ['package', 'DEVC/K'],
        ['package', 'DEVC/K'],
        ['package', 'DEVC/K'],
      ],
    );
    for (const reference of references) {
      assert.equal(reference.unknownType, undefined);
    }
  });

  it('keeps a code the tables do not know as unknownType', () => {
    const { references } = utilWhereUsedReferences(
      withCode(recorded, 'BDEF/BDO', UNKNOWN),
    );
    const objects = references.filter((r) => r.kind === 'object');
    assertLength(objects, 1);
    for (const reference of objects) {
      assert.equal(reference.unknownType, UNKNOWN);
      assert.equal(reference.type, undefined);
    }
  });
});

describe('readSearchHits (written answer: no search is recorded)', () => {
  const hits = readSearchHits(
    `<adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">
      <adtcore:objectReference adtcore:name="ZCL_A" adtcore:type="CLAS/OC"/>
      <adtcore:objectReference adtcore:name="ZREP_S" adtcore:type="${UNKNOWN}"/>
    </adtcore:objectReferences>`,
  );

  it('answers a code of the tables as a type, and keeps the other as unknownType', () => {
    assertEqual(hits, [
      { name: 'ZCL_A', type: 'CLAS/OC', description: '' },
      { name: 'ZREP_S', unknownType: UNKNOWN, description: '' },
    ]);
  });
});

// Every reference carries an address since 0.28.0, as every recorded one does.
describe('utilInactiveObjects (written answer: no listing is recorded)', () => {
  it('answers a code of the tables as a type, and keeps the other as unknownType', () => {
    const xml = `<ioc:inactiveObjects xmlns:ioc="http://www.sap.com/abapxml/inactiveCtsObjects" xmlns:adtcore="http://www.sap.com/adt/core">
      <ioc:entry><ioc:object><ioc:ref adtcore:uri="/sap/bc/adt/oo/classes/zcl_a" adtcore:name="ZCL_A" adtcore:type="CLAS/OC"/></ioc:object></ioc:entry>
      <ioc:entry><ioc:object><ioc:ref adtcore:uri="/sap/bc/adt/x/zrep_s" adtcore:name="ZREP_S" adtcore:type="${UNKNOWN}"/></ioc:object></ioc:entry>
    </ioc:inactiveObjects>`;
    assertEqual(utilInactiveObjects(wire(xml)), {
      objects: [
        { type: 'CLAS/OC', name: 'ZCL_A', uri: '/sap/bc/adt/oo/classes/zcl_a' },
        { unknownType: UNKNOWN, name: 'ZREP_S', uri: '/sap/bc/adt/x/zrep_s' },
      ],
    });
  });
});

describe('profilerHitList (written answer: no hit list is recorded)', () => {
  it('answers the program a row names with its code looked up', () => {
    const hitList = (type: string) =>
      profilerHitList(
        wire(
          `<?xml version="1.0"?><trc:hitlist xmlns:trc="x" xmlns:adtcore="y"><trc:entry trc:index="1"><trc:callingProgram adtcore:name="ZX" adtcore:type="${type}" adtcore:uri="/sap/bc/adt/x"/></trc:entry></trc:hitlist>`,
        ),
      ).entries[0]?.callingProgram;
    assertMatchObject(hitList('CLAS/OC'), { name: 'ZX', type: 'CLAS/OC' });
    assertMatchObject(hitList(UNKNOWN), {
      name: 'ZX',
      unknownType: UNKNOWN,
    });
    assert.equal(hitList(UNKNOWN)?.type, undefined);
  });
});
