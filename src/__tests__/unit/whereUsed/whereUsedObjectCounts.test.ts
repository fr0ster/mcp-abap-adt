/**
 * GetWhereUsed counts distinct objects (#462): `totals.objects`, `by_type`,
 * `untyped`, `unidentified` and `usage_rows`, the object told apart by the
 * `uri` its record resolves to — never by name and package — and the terse
 * text carries the same numbers, written from the same totals.
 *
 * First, SAP's own answer, recorded on premise (`where-used-wdyn-same-names`
 * in the ADT corpus): the Web Dynpro usages of one function module, where
 * twenty components each hold a `COMPONENTCONTROLLER` and four a view
 * `MAIN` — 21 and 22 distinct uris, counted from the document itself.
 *
 * Then answers built in the shape SAP gives where-used (the measured
 * shapes of `whereUsedElements.test.ts`), the WDYN addresses following the URI templates
 * SAP's type structure answered (`system-description-s4-2025--07-
 * typestructure`): `…/object_type/wdynwz/object_name/` + the component
 * name padded to 30 characters + the view name. Two components each have a
 * view `MAIN` and a `COMPONENTCONTROLLER` — one name, two objects each. A
 * class is used from three of its methods: SAP lists each method usage
 * untyped, its class only as the `parentUri` node — three rows, one object.
 *
 * Replayed over a recording connection: real adt-clients code, no SAP.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  TOOL_DEFINITION as GetWhereUsedDefinition,
  handleGetWhereUsed as readGetWhereUsed,
} from '../../../handlers/system/readonly/handleGetWhereUsed';
import {
  createBatchAvailability,
  NO_BATCH_ENDPOINT_STATUS,
} from '../../../lib/batch/availability';
import { declareSystemKind } from '../../../lib/systemKind';
import { corpusBody } from '../../helpers/adtCorpus';
import { assertCountsAddUp, countedTotals } from '../../helpers/objectCounts';
import { recordingConnection } from '../../helpers/recordingConnection';
import { terseOf } from '../../integration/helpers/terseAnswer';
import {
  assertMediumText,
  assertTerseText,
  checkedHandler,
} from '../structuredAnswers/checkAnswer';

const handleGetWhereUsed = checkedHandler(
  GetWhereUsedDefinition.outputSchema,
  readGetWhereUsed,
);

const PACKAGE_URI = '/sap/bc/adt/packages/zpkg';
const CLASS_URI = '/sap/bc/adt/oo/classes/zcl_user';

/** The type structure's URI template: the component padded to 30 characters. */
function wdynUri(code: 'wdynwz' | 'wdynyt', component: string, name: string) {
  const padding = '%20'.repeat(30 - component.length);
  return `/sap/bc/adt/vit/wb/object_type/${code}/object_name/${component}${padding}${name}`;
}

interface Row {
  uri: string;
  parentUri?: string;
  usage?: string;
  name: string;
  type?: string;
  pkg?: string;
}

function referenced(row: Row): string {
  const attributes = [
    `uri="${row.uri}"`,
    ...(row.parentUri === undefined ? [] : [`parentUri="${row.parentUri}"`]),
    'isResult="false"',
    ...(row.usage === undefined ? [] : [`usageInformation="${row.usage}"`]),
  ].join(' ');
  const type = row.type === undefined ? '' : ` adtcore:type="${row.type}"`;
  const pkg =
    row.pkg === undefined
      ? ''
      : `<adtcore:packageRef adtcore:uri="/sap/bc/adt/packages/${row.pkg.toLowerCase()}" adtcore:type="DEVC/K" adtcore:name="${row.pkg}"/>`;
  return `<usagereferences:referencedObject ${attributes}><usagereferences:adtObject adtcore:name="${row.name}"${type} xmlns:adtcore="http://www.sap.com/adt/core">${pkg}</usagereferences:adtObject></usagereferences:referencedObject>`;
}

function documentOf(rows: Row[]): string {
  const usages = rows.filter((row) => row.usage !== undefined).length;
  return `<?xml version="1.0" encoding="utf-8"?><usagereferences:usageReferenceResult numberOfResults="${usages}" resultDescription="Where-Used List: ZCL_TARGET (Class)" xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences"><usagereferences:referencedObjects>${rows.map(referenced).join('')}</usagereferences:referencedObjects></usagereferences:usageReferenceResult>`;
}

const USED = 'gradeDirect,includeProductive';

/** A component node, and its view `MAIN` and its controller using the target. */
function component(name: string): Row[] {
  const uri = `/sap/bc/adt/vit/wb/object_type/wdynyc/object_name/${name}`;
  return [
    { uri, parentUri: PACKAGE_URI, name, type: 'WDYN/YC', pkg: 'ZPKG' },
    {
      uri: wdynUri('wdynwz', name, 'MAIN'),
      parentUri: uri,
      usage: USED,
      name: 'MAIN',
      type: 'WDYN/WZ',
      pkg: 'ZPKG',
    },
    {
      uri: wdynUri('wdynyt', name, 'COMPONENTCONTROLLER'),
      parentUri: uri,
      usage: USED,
      name: 'COMPONENTCONTROLLER',
      type: 'WDYN/YT',
      pkg: 'ZPKG',
    },
  ];
}

/** A method usage: untyped, the class only as its parentUri node. */
function method(name: string): Row {
  return {
    uri: `${CLASS_URI}/source/main#type=CLAS%2FOM;name=${name}`,
    parentUri: CLASS_URI,
    usage: 'gradeElement,includeProductive',
    name,
  };
}

function program(name: string): Row {
  return {
    uri: `/sap/bc/adt/programs/programs/${name.toLowerCase()}`,
    parentUri: PACKAGE_URI,
    usage: USED,
    name,
    type: 'PROG/P',
    pkg: 'ZPKG',
  };
}

const ROWS: Row[] = [
  { uri: PACKAGE_URI, name: 'ZPKG', type: 'DEVC/K', pkg: 'ZPKG' },
  ...component('ZCOMP_A'),
  ...component('ZCOMP_B'),
  {
    uri: CLASS_URI,
    parentUri: PACKAGE_URI,
    name: 'ZCL_USER',
    type: 'CLAS/OC',
    pkg: 'ZPKG',
  },
  method('RUN'),
  method('CHECK'),
  method('SAVE'),
  program('ZPROG_A'),
  program('ZPROG_B'),
];

/** A usage with no type and no node at its parentUri: answered untyped. */
const ORPHAN: Row = {
  uri: '/sap/bc/adt/oo/classes/zcl_absent/source/main#type=CLAS%2FOM;name=RUN',
  parentUri: '/sap/bc/adt/oo/classes/zcl_absent',
  usage: 'gradeElement,includeProductive',
  name: 'RUN',
};

function noBatch() {
  const availability = createBatchAvailability();
  availability.noteOuterStatus(NO_BATCH_ENDPOINT_STATUS);
  return availability;
}

/** One call of GetWhereUsed at `detail`, on its own connection answering `documents`. */
async function called(
  detail: 'terse' | 'medium' | 'full',
  documents: string[],
  objects?: Array<{ object_name: string; object_type: string }>,
) {
  const connection = recordingConnection(documents.map((data) => ({ data })));
  declareSystemKind(connection, 'onprem');
  const result = await handleGetWhereUsed(
    { connection, logger: undefined, batchAvailability: noBatch() },
    {
      ...(objects === undefined
        ? { object_name: 'ZCL_TARGET', object_type: 'CLAS/OC' }
        : { objects }),
      detail,
    },
  );
  assert.equal(result.isError, false, result.content[0]?.text);
  return result;
}

/**
 * The text at `detail`, and the structured totals of the same reading: at
 * terse and medium the structured answer is the text alone, so the totals
 * are read at full.
 */
async function whereUsed(
  detail: 'terse' | 'medium' | 'full',
  documents: string[],
  objects?: Array<{ object_name: string; object_type: string }>,
) {
  const result = await called(detail, documents, objects);
  if (detail === 'terse') assertTerseText(result);
  if (detail === 'medium') assertMediumText(result);
  const typed =
    detail === 'full' ? result : await called('full', documents, objects);
  const structured: {
    answer: { data: { queries: Array<{ totals: unknown }> } };
  } = JSON.parse(JSON.stringify(typed.structuredContent));
  return {
    text: result.content[0]?.text ?? '',
    totals: structured.answer.data.queries.map((query) =>
      countedTotals(query.totals),
    ),
  };
}

const EXPECTED_BY_TYPE = {
  'CLAS/OC': { objects: 1, usage_rows: 3, unidentified: 0 },
  'PROG/P': { objects: 2, usage_rows: 2, unidentified: 0 },
  'WDYN/WZ': { objects: 2, usage_rows: 2, unidentified: 0 },
  'WDYN/YT': { objects: 2, usage_rows: 2, unidentified: 0 },
};

describe("GetWhereUsed counts SAP's recorded answer by uri", () => {
  const CASE = 'where-used-wdyn-same-names';
  const documents = [
    corpusBody(`${CASE}--01-function-module`),
    corpusBody(`${CASE}--02-informationsystem-usagereferences`),
  ];

  for (const detail of ['terse', 'full'] as const) {
    it(`${detail}: twenty COMPONENTCONTROLLERs and four views MAIN of different components are as many objects`, async () => {
      const { text, totals } = await whereUsed(detail, documents, [
        { object_name: 'SU_USER|BAPI_USER_GET_DETAIL', object_type: 'FUGR/FF' },
      ]);
      const [query] = totals;
      assert.ok(query !== undefined, text);
      assert.deepStrictEqual(query.by_type, {
        'WDYN/WZ': { objects: 22, usage_rows: 22, unidentified: 0 },
        'WDYN/YT': { objects: 21, usage_rows: 21, unidentified: 0 },
      });
      assert.equal(query.objects, 43);
      assert.equal(query.usage_rows, 43);
      assert.equal(query.unidentified, 0);
      assert.equal(query.untyped, undefined);
      assertCountsAddUp(query);
    });
  }
});

describe('GetWhereUsed counts distinct objects by their uri', () => {
  for (const detail of ['terse', 'medium', 'full'] as const) {
    it(`${detail}: one name in two components is two objects; three method rows of one class one object`, async () => {
      const { totals } = await whereUsed(detail, [documentOf(ROWS)]);
      const [query] = totals;
      assert.ok(query !== undefined);
      assert.deepStrictEqual(query.by_type, EXPECTED_BY_TYPE);
      assert.equal(query.objects, 7);
      assert.equal(query.usage_rows, 9);
      assert.equal(query.unidentified, 0);
      assert.equal(query.untyped, undefined);
      assert.equal(query.usage_rows, query.items);
      assertCountsAddUp(query);
    });
  }

  it('a usage with no type and no node at its parentUri is counted under untyped, not as a type', async () => {
    const { totals } = await whereUsed('terse', [
      documentOf([...ROWS, ORPHAN]),
    ]);
    const [query] = totals;
    assert.ok(query !== undefined);
    assert.deepStrictEqual(query.by_type, EXPECTED_BY_TYPE);
    assert.deepStrictEqual(query.untyped, {
      objects: 1,
      usage_rows: 1,
      unidentified: 0,
    });
    assert.equal(query.objects, 8);
    assertCountsAddUp(query);
  });

  it('terse: the count heads carry exactly the structured numbers, after the total', async () => {
    const { text, totals } = await whereUsed('terse', [
      documentOf([...ROWS, ORPHAN]),
    ]);
    assert.deepStrictEqual(
      text
        .split('\n')
        .filter((line) => line.startsWith('# '))
        .slice(0, 8),
      [
        '# total 10',
        '# objects 8',
        '# unidentified 0',
        '# by_type CLAS/OC objects 1 usage_rows 3 unidentified 0',
        '# by_type PROG/P objects 2 usage_rows 2 unidentified 0',
        '# by_type WDYN/WZ objects 2 usage_rows 2 unidentified 0',
        '# by_type WDYN/YT objects 2 usage_rows 2 unidentified 0',
        '# untyped objects 1 usage_rows 1 unidentified 0',
      ],
      text,
    );
    const [query] = totals;
    assert.equal(
      terseOf(text).heads.find(([key]) => key === 'objects')?.[1],
      String(query?.objects),
    );
  });

  it('several objects at terse: each object its own count heads, from its own totals', async () => {
    const { text, totals } = await whereUsed(
      'terse',
      [documentOf(ROWS), documentOf([program('ZPROG_C')])],
      [
        { object_name: 'ZCL_TARGET', object_type: 'CLAS/OC' },
        { object_name: 'ZCL_OTHER', object_type: 'CLAS/OC' },
      ],
    );
    const heads = terseOf(text).heads;
    const objects = heads.filter(([key]) => key === 'objects');
    assert.deepStrictEqual(
      objects.map(([, value]) => value),
      totals.map((query) => String(query.objects)),
      text,
    );
    assert.deepStrictEqual(
      objects.map(([, value]) => value),
      ['7', '1'],
    );
    const second = text.slice(text.indexOf('# object CLAS/OC ZCL_OTHER'));
    assert.ok(
      second.includes('# by_type PROG/P objects 1 usage_rows 1 unidentified 0'),
      text,
    );
  });
});
