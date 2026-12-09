/**
 * `recordTotals` with its `objects` option (#462): the distinct objects of
 * a listing's result records, told apart by their `uri` alone, per ADT type
 * (`by_type`) and for records without one (`untyped`); a record without a
 * uri is `unidentified`, never an object. The groups add up to the
 * top-level counts, and the terse count heads (`objectCountHeads`) carry
 * exactly those numbers. Plain values, no handler.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { objectCountHeads } from '../../../lib/detail';
import { recordTotals } from '../../../lib/structuredAnswers/listings';
import { Totals } from '../../../lib/structuredAnswers/schemas';
import { assertCountsAddUp } from '../../helpers/objectCounts';

interface Record {
  role: 'result' | 'container';
  object_type: string | null;
  object_name: string | null;
  uri?: string | undefined;
}

function result(
  object_type: string | null,
  object_name: string | null,
  uri?: string,
): Record {
  return uri === undefined
    ? { role: 'result', object_type, object_name }
    : { role: 'result', object_type, object_name, uri };
}

describe('recordTotals counts objects only when asked', () => {
  it('without the option: records and containers, nothing else', () => {
    assert.deepStrictEqual(
      recordTotals([
        result('CLAS/OC', 'A', '/a'),
        { role: 'container', object_type: 'DEVC/K', object_name: 'P' },
      ]),
      { items: 1, containers: 1 },
    );
  });

  it('one object with many rows is one object', () => {
    const totals = recordTotals(
      [
        result('CLAS/OC', 'ZCL_A', '/oo/classes/zcl_a'),
        result('CLAS/OC', 'ZCL_A', '/oo/classes/zcl_a'),
        result('CLAS/OC', 'ZCL_A', '/oo/classes/zcl_a'),
      ],
      { objects: true },
    );
    assert.equal(totals.objects, 1);
    assert.equal(totals.usage_rows, 3);
    assert.deepStrictEqual(totals.by_type, {
      'CLAS/OC': { objects: 1, usage_rows: 3, unidentified: 0 },
    });
    assertCountsAddUp(totals);
  });

  it('one name in two places is two objects: identity is the uri, never the name or package', () => {
    const totals = recordTotals(
      [
        result('WDYN/WZ', 'MAIN', '/wdynwz/object_name/ZCOMP_A MAIN'),
        result('WDYN/WZ', 'MAIN', '/wdynwz/object_name/ZCOMP_B MAIN'),
      ],
      { objects: true },
    );
    assert.equal(totals.objects, 2);
    assert.deepStrictEqual(totals.by_type, {
      'WDYN/WZ': { objects: 2, usage_rows: 2, unidentified: 0 },
    });
    assertCountsAddUp(totals);
  });

  it('a result without a uri is unidentified, at the top and in its type; a container counts nowhere', () => {
    const totals = recordTotals(
      [
        result('PROG/P', 'ZPROG', '/programs/zprog'),
        result('PROG/P', 'ZPROG'),
        result('PROG/P', 'ZPROG', ''),
        { role: 'container', object_type: 'DEVC/K', object_name: 'P' },
      ],
      { objects: true },
    );
    assert.deepStrictEqual(
      {
        items: totals.items,
        containers: totals.containers,
        objects: totals.objects,
        unidentified: totals.unidentified,
        usage_rows: totals.usage_rows,
      },
      {
        items: 3,
        containers: 1,
        objects: 1,
        unidentified: 2,
        usage_rows: 3,
      },
    );
    assert.deepStrictEqual(totals.by_type, {
      'PROG/P': { objects: 1, usage_rows: 3, unidentified: 2 },
    });
    assertCountsAddUp(totals);
  });

  it('a result without a type is counted under untyped, not under a key of by_type', () => {
    const totals = recordTotals(
      [
        result(null, 'RUN', '/classes/zcl_absent/source/main#name=RUN'),
        result(null, null),
        result('CLAS/OC', 'ZCL_A', '/oo/classes/zcl_a'),
      ],
      { objects: true },
    );
    assert.deepStrictEqual(Object.keys(totals.by_type), ['CLAS/OC']);
    assert.deepStrictEqual(totals.untyped, {
      objects: 1,
      usage_rows: 2,
      unidentified: 1,
    });
    assert.equal(totals.objects, 2);
    assertCountsAddUp(totals);
  });

  it('untyped is absent when every result has a type; by_type is empty, not absent, for no result', () => {
    const typed = recordTotals([result('CLAS/OC', 'A', '/a')], {
      objects: true,
    });
    assert.equal(typed.untyped, undefined);
    const none = recordTotals([], { objects: true });
    assert.deepStrictEqual(none, {
      items: 0,
      containers: 0,
      usage_rows: 0,
      objects: 0,
      unidentified: 0,
      by_type: {},
      untyped: undefined,
    });
  });

  it('a uri met under a second type is still one object, counted under its first', () => {
    const totals = recordTotals(
      [result('CLAS/OC', 'A', '/same'), result('INTF/OI', 'A', '/same')],
      { objects: true },
    );
    assert.equal(totals.objects, 1);
    assert.deepStrictEqual(totals.by_type, {
      'CLAS/OC': { objects: 1, usage_rows: 1, unidentified: 0 },
      'INTF/OI': { objects: 0, usage_rows: 1, unidentified: 0 },
    });
    assertCountsAddUp(totals);
  });

  it('by_type is keyed in type-code order, whatever the order of the records', () => {
    const totals = recordTotals(
      [
        result('PROG/P', 'B', '/b'),
        result('CLAS/OC', 'A', '/a'),
        result('FUGR/FF', 'C', '/c'),
      ],
      { objects: true },
    );
    assert.deepStrictEqual(Object.keys(totals.by_type), [
      'CLAS/OC',
      'FUGR/FF',
      'PROG/P',
    ]);
  });

  it('the counted totals are a valid Totals value', () => {
    const totals = recordTotals(
      [result(null, null), result('CLAS/OC', 'A', '/a')],
      { objects: true },
    );
    assert.equal(Totals.safeParse(totals).success, true);
  });
});

describe('the terse count heads carry exactly the structured numbers', () => {
  it('objects, unidentified, one line per type in by_type order, then untyped', () => {
    const totals = recordTotals(
      [
        result('PROG/P', 'B', '/b'),
        result('CLAS/OC', 'A', '/a'),
        result('CLAS/OC', 'A', '/a'),
        result(null, 'RUN'),
      ],
      { objects: true },
    );
    assert.deepStrictEqual(objectCountHeads(totals), [
      { head: 'objects', value: '2' },
      { head: 'unidentified', value: '1' },
      {
        head: 'by_type',
        value: 'CLAS/OC objects 1 usage_rows 2 unidentified 0',
      },
      {
        head: 'by_type',
        value: 'PROG/P objects 1 usage_rows 1 unidentified 0',
      },
      { head: 'untyped', value: 'objects 0 usage_rows 1 unidentified 1' },
    ]);
  });

  it('no untyped line without an untyped group', () => {
    const totals = recordTotals([result('CLAS/OC', 'A', '/a')], {
      objects: true,
    });
    assert.deepStrictEqual(
      objectCountHeads(totals).map((head) => head.head),
      ['objects', 'unidentified', 'by_type'],
    );
  });
});
