import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  readSearchHits,
  utilInactiveObjects,
  utilNamedItems,
  utilNodeContents,
  utilSearchHits,
  utilWhereUsedReferences,
} from '../results/utils';
import { stepsOf, stepTagged } from './corpus';
import {
  assertEqual,
  assertLength,
  assertMatchObject,
  assertNotContains,
  assertThrows,
  objectContaining,
} from './helpers/assertions';
import { each } from './helpers/eachTitle';
import {
  NAMED_ITEMS,
  NODE_NAME_ONLY,
  NODE_NOT_LOADED,
  SEARCH_ENTITY,
} from './serverDocuments';

/**
 * The readings the server team found reading something other than what the
 * document holds (adt-strategies 0.28.0), each pinned on the document it was
 * found with: a recording of adt-clients' corpus (`stepTagged`), or a
 * document of the server's tests (`serverDocuments.ts`, which names the file
 * each came from).
 */
const wire = (data: string): IAdtWireResponse => ({
  status: 200,
  statusText: 'OK',
  headers: {},
  data,
});

// ---------------------------------------------------------------------------
// utilWhereUsedReferences
// ---------------------------------------------------------------------------

describe('utilWhereUsedReferences keeps every reference the document holds', () => {
  const answer = stepTagged(
    'read-where-used-list-structure',
    'informationsystem-usagereferences',
  );

  it('reads the four references of the recorded document, packages included, each with its kind', () => {
    const { references } = utilWhereUsedReferences(answer);
    assertEqual(
      references.map((r) => [r.kind, r.type, r.name]),
      [
        ['object', 'BDEF/BDO', 'ZMCP_SHR_I_ROOT'],
        ['package', 'DEVC/K', 'ZADT_BLD_PKG03'],
        ['package', 'DEVC/K', 'ZLOCAL'],
        ['package', 'DEVC/K', 'ZMCP_SHR_PKG'],
      ],
    );
    assertMatchObject(references[0], {
      uri: '/sap/bc/adt/bo/behaviordefinitions/zmcp_shr_i_root',
      parentUri: '/sap/bc/adt/packages/zmcp_shr_pkg',
      packageName: 'ZMCP_SHR_PKG',
      responsible: 'SAPUSER01',
      isResult: false,
      usageInformation: 'gradeDirect,includeProductive',
      objectIdentifier:
        'ObjectType_BDEF/BDO;ZMCP_SHR_I_ROOT;\\TY:ZBP_MCP_SHR_I_ROOT',
    });
    assert.equal(references[2].parentUri, undefined);
  });
});

// ---------------------------------------------------------------------------
// utilInactiveObjects
// ---------------------------------------------------------------------------

describe('utilInactiveObjects reads both forms and refuses any other', () => {
  it('reads the 7.40 adtcore:objectReferences form (recorded on SAP_BASIS 7.40 SP04)', () => {
    const { objects } = utilInactiveObjects(
      stepTagged('activation-class-basis-740', 'inactiveobjects'),
    );
    assertEqual(
      objects.map((o) => [o.type, o.name, o.uri]),
      [
        [
          'CLAS/OC',
          'ZMCP_BLD_CLSUT_L1',
          '/sap/bc/adt/oo/classes/zmcp_bld_clsut_l1',
        ],
        [
          'CLAS/OC',
          'ZMCP_TMP_177_DQQY',
          '/sap/bc/adt/oo/classes/zmcp_tmp_177_dqqy',
        ],
        [
          'PROG/P',
          'ZMCP_SYS_PROG_H1',
          '/sap/bc/adt/programs/programs/zmcp_sys_prog_h1',
        ],
        [
          'PROG/P',
          'ZMCP_SYS_PROG_L1',
          '/sap/bc/adt/programs/programs/zmcp_sys_prog_l1',
        ],
        ['PROG/P', 'ZOK_TESTER', '/sap/bc/adt/programs/programs/zok_tester'],
      ],
    );
  });

  it('reads every object of an entry and every reference of an object', () => {
    const ref = (name: string) =>
      `<ioc:ref adtcore:uri="/sap/bc/adt/oo/classes/${name.toLowerCase()}" adtcore:type="CLAS/OC" adtcore:name="${name}"/>`;
    const listing =
      '<?xml version="1.0" encoding="utf-8"?>' +
      '<ioc:inactiveObjects xmlns:ioc="http://www.sap.com/abapxml/inactiveCtsObjects" xmlns:adtcore="http://www.sap.com/adt/core">' +
      `<ioc:entry><ioc:object>${ref('ZCL_A')}${ref('ZCL_B')}</ioc:object><ioc:object>${ref('ZCL_C')}</ioc:object><ioc:transport/></ioc:entry>` +
      '</ioc:inactiveObjects>';
    assertEqual(
      utilInactiveObjects(wire(listing)).objects.map((o) => o.name),
      ['ZCL_A', 'ZCL_B', 'ZCL_C'],
    );
  });

  it('reads the recorded S/4HANA 2025 listing as before', () => {
    const { objects } = utilInactiveObjects(
      stepTagged('activation-group-alone-s4-2025', 'inactiveobjects'),
    );
    assertEqual(
      objects.map((o) => o.name),
      ['ZACT751P9325', 'SAPLZACT751P9325'],
    );
  });

  each(it, [
    ['an exception document', '<exc:exception xmlns:exc="x"/>'],
    ['a logon page', '<html><body>Logon</body></html>'],
    ['an empty body', ''],
    ['a body that is not XML', '<ioc:inactiveObjects'],
  ])('refuses %s, in fixed words', (_what, data) => {
    assertThrows(
      () => utilInactiveObjects(wire(data)),
      'utilInactiveObjects: the answer is no inactive-objects list',
    );
  });
});

// ---------------------------------------------------------------------------
// utilSearchHits
// ---------------------------------------------------------------------------

describe('utilSearchHits decodes references as an XML parser does', () => {
  it('reads &#x26; as &', () => {
    assert.equal(
      utilSearchHits(wire(SEARCH_ENTITY))[0].description,
      'this & that',
    );
  });

  it('decodes decimal and hex references and the predefined entities in one pass', () => {
    const hit = (description: string) =>
      readSearchHits(
        `<adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:objectReference adtcore:type="CLAS/OC" adtcore:name="ZCL_A" adtcore:description="${description}"/></adtcore:objectReferences>`,
      )[0].description;
    assert.equal(
      hit('&#38;&#x3C;&#X3c;&lt;&gt;&quot;&apos;&amp;'),
      '&<&#X3c;<>"\'&',
    );
    assert.equal(hit('&amp;#x26;'), '&#x26;');
    assert.equal(hit('&#x1F600;'), '\u{1F600}');
    assert.equal(hit('&nbsp;&#0;&#xD800;&;&#x;'), '&nbsp;&#0;&#xD800;&;&#x;');
  });
});

// ---------------------------------------------------------------------------
// utilNamedItems
// ---------------------------------------------------------------------------

describe('utilNamedItems keeps text as written', () => {
  it('keeps 007 as 007 and an absent description absent', () => {
    const items = utilNamedItems(wire(NAMED_ITEMS));
    assertEqual(items, [
      { name: '007', description: 'leading zeros' },
      { name: 'NODESC' },
    ]);
    // A present `description: undefined` is refused, not only a missing one.
    assert.equal(items[1] !== undefined && 'description' in items[1], false);
  });
});

// ---------------------------------------------------------------------------
// utilNodeContents
// ---------------------------------------------------------------------------

describe('utilNodeContents keeps the node descriptions', () => {
  it('reads each object’s description off the recorded node structure', () => {
    const { objects } = utilNodeContents(
      // Step 02: one object, with its description.
      stepsOf('read-object-tree-structure')[1],
    );
    assertEqual(objects, [
      objectContaining({
        objectName: 'ZMCP_SHR_I_ROOT',
        description:
          'Shared BDEF for BehaviorDefinition and BehaviorImplementatio',
      }),
    ]);
  });
});

/** The recorded step with one element of its one object left out. */
const withoutElement = (answer: IAdtWireResponse, name: string): string => {
  const data = String(answer.data);
  const open = data.indexOf(`<${name}>`);
  const close = `</${name}>`;
  const end = data.indexOf(close, open) + close.length;
  if (open < 0 || end < close.length) throw new Error(`no ${name}`);
  return data.slice(0, open) + data.slice(end);
};

describe('utilNodeContents keeps every node SAP lists (since 0.28.1)', () => {
  // Step 02 of read-object-tree-structure: one BDEF, all fields written.
  const recorded = () => stepsOf('read-object-tree-structure')[1];
  const step = (): IAdtWireResponse => {
    const answer = recorded();
    if (answer === undefined) throw new Error('step 02 is not recorded');
    return answer;
  };

  each(it, [
    ['TECH_NAME', 'techName'],
    ['OBJECT_URI', 'objectUri'],
    ['OBJECT_NAME', 'objectName'],
  ])(
    'an object without %s is kept in incompleteObjects, the field absent',
    (element, key) => {
      const contents = utilNodeContents(wire(withoutElement(step(), element)));
      assertEqual(contents.objects, []);
      assertLength(contents.incompleteObjects, 1);
      const [object] = contents.incompleteObjects ?? [];
      assert.equal(object?.type, 'BDEF/BDO');
      assert.equal(object !== undefined && key in object, false);
      assert.equal(
        object?.description,
        'Shared BDEF for BehaviorDefinition and BehaviorImplementatio',
      );
    },
  );

  it('the server’s level of a named, typed object answers it in incompleteObjects', () => {
    assertEqual(utilNodeContents(wire(NODE_NAME_ONLY)), {
      objects: [],
      childNodes: [],
      incompleteObjects: [{ type: 'TABL/DT', objectName: 'ZT_ONE' }],
    });
  });

  it('a recorded level reads as before: every field, no notLoaded, no incompleteObjects', () => {
    const contents = utilNodeContents(step());
    assertEqual(contents.objects, [
      {
        type: 'BDEF/BDO',
        objectName: 'ZMCP_SHR_I_ROOT',
        techName: 'ZMCP_SHR_I_ROOT',
        objectUri: '/sap/bc/adt/bo/behaviordefinitions/zmcp_shr_i_root',
        description:
          'Shared BDEF for BehaviorDefinition and BehaviorImplementatio',
      },
    ]);
    assert.equal('notLoaded' in contents, false);
    assert.equal('incompleteObjects' in contents, false);
  });

  it('a node SAP could not load is marked notLoaded, none of SAP’s text kept', () => {
    const contents = utilNodeContents(wire(NODE_NOT_LOADED));
    assertEqual(contents, {
      objects: [],
      childNodes: [],
      notLoaded: [{ notLoaded: true }],
    });
    const shown = JSON.stringify(contents);
    assertNotContains(shown, 'SAP_TEXT_NEVER_IN_A_ROW');
    assertNotContains(shown, 'Error loading node');
  });

  it('beside the objects SAP did load, each not-loaded node once', () => {
    const [head, tail] = String(step().data).split('</TREE_CONTENT>');
    const notLoadedNode = NODE_NOT_LOADED.slice(
      NODE_NOT_LOADED.indexOf('<SEU_ADT_REPOSITORY_OBJ_NODE>'),
      NODE_NOT_LOADED.indexOf('</TREE_CONTENT>'),
    );
    const contents = utilNodeContents(
      wire(`${head}${notLoadedNode}${notLoadedNode}</TREE_CONTENT>${tail}`),
    );
    assertEqual(
      contents.objects.map((o) => o.objectName),
      ['ZMCP_SHR_I_ROOT'],
    );
    assertEqual(contents.notLoaded, [{ notLoaded: true }, { notLoaded: true }]);
  });
});

describe('utilNodeContents drops no row, an empty one included (0.28.1)', () => {
  // The recorded step 02 with an empty row added: a variant built here.
  const withRow = (row: string): IAdtWireResponse => {
    const answer = stepsOf('read-object-tree-structure')[1];
    if (answer === undefined) throw new Error('step 02 is not recorded');
    const [head, tail] = String(answer.data).split('</TREE_CONTENT>');
    return wire(`${head}${row}</TREE_CONTENT>${tail}`);
  };

  each(it, [
    ['self-closed', '<SEU_ADT_REPOSITORY_OBJ_NODE/>'],
    [
      'open and closed',
      '<SEU_ADT_REPOSITORY_OBJ_NODE></SEU_ADT_REPOSITORY_OBJ_NODE>',
    ],
  ])('a %s empty row, no OBJECT_TYPE, is in notLoaded', (_what, row) => {
    const contents = utilNodeContents(withRow(row));
    assertEqual(
      contents.objects.map((o) => o.objectName),
      ['ZMCP_SHR_I_ROOT'],
    );
    assertEqual(contents.notLoaded, [{ notLoaded: true }]);
  });
});
