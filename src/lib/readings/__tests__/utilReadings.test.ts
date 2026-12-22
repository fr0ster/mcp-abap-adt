import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  ACTIVATION_RUNS_COLLECTION,
  extractRunId,
  readNamedItems,
  readNodeStructure,
  readSearchHits,
  utilActivationRunId,
  utilDiscoveryCollections,
  utilInactiveObjects,
  utilNamedItems,
  utilNodeContents,
  utilSearchHits,
  utilWhereUsedReferences,
} from '../results/utils';
import { stepTagged } from './corpus';
import { assertEqual, assertLength, assertThrows } from './helpers/assertions';
import { each } from './helpers/eachTitle';

/**
 * The cross-cutting readings, moved with their tests from adt-clients
 * (`parseSearchResults.test.ts`, `shared/nodeStructureParse.test.ts`,
 * `shared/whereUsedReferences.test.ts`, the reading half of
 * `shared/activationRunSequence.test.ts`), where five of them were `AdtUtils`'
 * defaults.
 *
 * One behaviour changed on the way, deliberately: a document the reading does
 * not recognise — an `exc:exception`, a logon page — reads as the empty shape
 * instead of throwing. Two of these called `throwIfSapError` inside the reading,
 * which is a verdict about the server taken by the part meant to shape a value;
 * that is the error strategy's to take, and it runs first.
 */
const wire = (data: string, headers: Record<string, unknown> = {}) =>
  ({ status: 200, statusText: 'OK', headers, data }) as IAdtWireResponse;

const EXCEPTION =
  '<?xml version="1.0" encoding="utf-8"?>' +
  '<exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework">' +
  '<namespace id="com.sap.adt"/><type id="ExceptionResourceNotFound"/>' +
  '<message lang="EN">Resource does not exist</message></exc:exception>';

const LOGON = '<html><body>Logon</body></html>';

// ---------------------------------------------------------------------------

// Captured verbatim from the ABAP Cloud system (quickSearch, query Z*). Every
// attribute carries the `adtcore:` prefix, and the second entry has no
// description — which is why `description` is normalised to ''.
const PREFIXED = `<?xml version="1.0" encoding="utf-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:objectReference adtcore:uri="/sap/bc/adt/packages/z" adtcore:type="DEVC/K" adtcore:name="Z" adtcore:packageName="Z" adtcore:description="gcek development"/><adtcore:objectReference adtcore:uri="/sap/bc/adt/vit/wb/object_type/sicftyp/object_name/ZX" adtcore:type="SICF/TYP" adtcore:name="ZX" adtcore:packageName="Z_RAG_PRO1"/></adtcore:objectReferences>`;

const UNPREFIXED = `<?xml version="1.0" encoding="UTF-8"?>
<objectReferences>
  <objectReference uri="/sap/bc/adt/oo/classes/zcl_a" type="CLAS/OC"
    name="ZCL_A" packageName="ZPKG" description="First class"/>
</objectReferences>`;

describe('utilSearchHits', () => {
  it('reads namespace-prefixed attributes', () => {
    const hits = utilSearchHits(wire(PREFIXED));
    assertLength(hits, 2);
    assertEqual(hits[0], {
      name: 'Z',
      type: 'DEVC/K',
      description: 'gcek development',
      packageName: 'Z',
      uri: '/sap/bc/adt/packages/z',
    });
  });

  // Not observed on the ABAP Cloud system, which prefixes everything. Kept because the
  // reading accepts both and dropping the case would leave that untested.
  it('also reads unprefixed attributes and a single hit', () => {
    const hits = readSearchHits(UNPREFIXED);
    assertLength(hits, 1);
    assert.equal(hits[0].name, 'ZCL_A');
    assert.equal(hits[0].type, 'CLAS/OC');
  });

  it('reports an absent description as an empty string, not undefined', () => {
    const hits = readSearchHits(PREFIXED);
    assert.equal(hits[1].description, '');
    assert.equal(hits[1].packageName, 'Z_RAG_PRO1');
  });

  it('drops a reference with no name or no type', () => {
    const partial = `<objectReferences>
      <objectReference type="CLAS/OC"/>
      <objectReference name="ZCL_OK" type="CLAS/OC"/>
      <objectReference name="ZCL_NO_TYPE"/>
    </objectReferences>`;
    assertEqual(
      readSearchHits(partial).map((h) => h.name),
      ['ZCL_OK'],
    );
  });

  it('answers no hits for a payload with none, and for a document it does not recognise', () => {
    assertEqual(readSearchHits('<objectReferences/>'), []);
    assertEqual(readSearchHits('<somethingElse/>'), []);
    assertEqual(utilSearchHits(wire('')), []);
    assertEqual(utilSearchHits(wire(EXCEPTION)), []);
  });
});

// ---------------------------------------------------------------------------

const NODE_XML =
  '<?xml version="1.0" encoding="utf-8"?>' +
  '<asx:abap xmlns:asx="http://www.sap.com/abapxml"><asx:values><DATA>' +
  '<TREE_CONTENT>' +
  '<SEU_ADT_REPOSITORY_OBJ_NODE>' +
  '<OBJECT_TYPE>PROG/P</OBJECT_TYPE><OBJECT_NAME>ZMY_PROGRAM</OBJECT_NAME>' +
  '<TECH_NAME>ZMY_PROGRAM</TECH_NAME>' +
  '<OBJECT_URI>/sap/bc/adt/programs/programs/zmy_program</OBJECT_URI>' +
  '</SEU_ADT_REPOSITORY_OBJ_NODE>' +
  // Missing OBJECT_URI — in incompleteObjects since 0.28.1 (dropped before).
  '<SEU_ADT_REPOSITORY_OBJ_NODE>' +
  '<OBJECT_TYPE>PROG/I</OBJECT_TYPE><OBJECT_NAME>ZBROKEN</OBJECT_NAME>' +
  '<TECH_NAME>ZBROKEN</TECH_NAME>' +
  '</SEU_ADT_REPOSITORY_OBJ_NODE>' +
  '</TREE_CONTENT>' +
  '<OBJECT_TYPES>' +
  '<SEU_ADT_OBJECT_TYPE_INFO>' +
  '<OBJECT_TYPE>PROG/I</OBJECT_TYPE><NODE_ID>000010</NODE_ID>' +
  '<OBJECT_TYPE_LABEL>Includes</OBJECT_TYPE_LABEL>' +
  '</SEU_ADT_OBJECT_TYPE_INFO>' +
  '<SEU_ADT_OBJECT_TYPE_INFO>' +
  '<OBJECT_TYPE>CLAS/OC</OBJECT_TYPE><NODE_ID>000020</NODE_ID>' +
  '</SEU_ADT_OBJECT_TYPE_INFO>' +
  '</OBJECT_TYPES>' +
  '</DATA></asx:values></asx:abap>';

describe('utilNodeContents', () => {
  it('keeps each child node id with the type it holds, leading zeros intact', () => {
    const contents = utilNodeContents(wire(NODE_XML));
    assertEqual(contents.childNodes, [
      { type: 'PROG/I', nodeId: '000010' },
      { type: 'CLAS/OC', nodeId: '000020' },
    ]);
  });

  it('answers a node without OBJECT_URI in incompleteObjects (since 0.28.1)', () => {
    const contents = utilNodeContents(wire(NODE_XML));
    assertEqual(contents.objects, [
      {
        type: 'PROG/P',
        objectName: 'ZMY_PROGRAM',
        techName: 'ZMY_PROGRAM',
        objectUri: '/sap/bc/adt/programs/programs/zmy_program',
      },
    ]);
    assertEqual(contents.incompleteObjects, [
      { type: 'PROG/I', objectName: 'ZBROKEN', techName: 'ZBROKEN' },
    ]);
  });

  it('answers an empty level for an empty document', () => {
    assertEqual(utilNodeContents(wire('')), {
      objects: [],
      childNodes: [],
    });
  });

  it('answers an empty level, not a throw, for a document that is not this one', () => {
    // In adt-clients this threw — `throwIfSapError` for the exception document,
    // `AdtParseError` for the logon page. Telling "the server said no" from
    // "empty" is the error strategy's (analyseException / analyseAny), which
    // runs before a reading is asked; the reading says what it found.
    const empty = { objects: [], childNodes: [] };
    assertEqual(utilNodeContents(wire(EXCEPTION)), empty);
    assertEqual(utilNodeContents(wire(LOGON)), empty);
  });

  it('hands the raw nodes to a caller walking the tree', () => {
    const { nodes, objectTypes } = readNodeStructure(NODE_XML);
    assertLength(nodes, 2);
    assertLength(objectTypes, 2);
  });
});

// ---------------------------------------------------------------------------

const TYPES_XML =
  '<?xml version="1.0" encoding="utf-8"?>' +
  '<nameditem:namedItemList xmlns:nameditem="http://www.sap.com/adt/nameditems">' +
  '<nameditem:namedItem>' +
  '<nameditem:name>CLAS/OC</nameditem:name>' +
  '<nameditem:description>Class</nameditem:description>' +
  '</nameditem:namedItem>' +
  '<nameditem:namedItem>' +
  '<nameditem:name>PROG/P</nameditem:name>' +
  '</nameditem:namedItem>' +
  '<nameditem:namedItem>' +
  '<nameditem:description>Nameless</nameditem:description>' +
  '</nameditem:namedItem>' +
  '</nameditem:namedItemList>';

describe('utilNamedItems', () => {
  // Since 0.28.0 an absent description stays absent (it was `''`).
  it('keeps the name verbatim and a missing description absent', () => {
    assertEqual(utilNamedItems(wire(TYPES_XML)), [
      { name: 'CLAS/OC', description: 'Class' },
      { name: 'PROG/P' },
    ]);
    const second = utilNamedItems(wire(TYPES_XML))[1];
    // A present `description: undefined` is refused too.
    assert.equal(second !== undefined && 'description' in second, false);
  });

  it('reads a single entry the parser does not wrap in an array', () => {
    const one =
      '<nameditem:namedItemList xmlns:nameditem="http://www.sap.com/adt/nameditems">' +
      '<nameditem:namedItem><nameditem:name>TABL/DT</nameditem:name>' +
      '<nameditem:description>Table</nameditem:description>' +
      '</nameditem:namedItem></nameditem:namedItemList>';
    assertEqual(readNamedItems(one), [
      { name: 'TABL/DT', description: 'Table' },
    ]);
  });

  it('answers no items for an empty document, and for one that is not this one', () => {
    // Formerly a throw, for the reason given on utilNodeContents above.
    assertEqual(readNamedItems(''), []);
    assertEqual(utilNamedItems(wire(EXCEPTION)), []);
    assertEqual(utilNamedItems(wire(LOGON)), []);
  });
});

// ---------------------------------------------------------------------------

const INACTIVE_XML =
  '<?xml version="1.0" encoding="utf-8"?>' +
  '<ioc:inactiveObjects xmlns:ioc="http://www.sap.com/abapxml/inactiveCtsObjects" xmlns:adtcore="http://www.sap.com/adt/core">' +
  '<ioc:entry><ioc:object ioc:user="DEV"><ioc:ref adtcore:uri="/sap/bc/adt/oo/classes/zcl_a" adtcore:type="CLAS/OC" adtcore:name="ZCL_A"/></ioc:object></ioc:entry>' +
  '<ioc:entry><ioc:object ioc:user="DEV"><ioc:ref adtcore:uri="/sap/bc/adt/ddic/tables/zt" adtcore:type="TABL/DT" adtcore:name="ZT"/></ioc:object></ioc:entry>' +
  // A transport entry carries no object — nothing to activate.
  '<ioc:entry><ioc:transport/></ioc:entry>' +
  '</ioc:inactiveObjects>';

describe('utilInactiveObjects', () => {
  it('reads each entry into a reference activateObjectsGroup takes', () => {
    assertEqual(utilInactiveObjects(wire(INACTIVE_XML)), {
      objects: [
        { type: 'CLAS/OC', name: 'ZCL_A', uri: '/sap/bc/adt/oo/classes/zcl_a' },
        { type: 'TABL/DT', name: 'ZT', uri: '/sap/bc/adt/ddic/tables/zt' },
      ],
    });
  });

  // Since 0.28.0 a document that is no listing is refused, not read as empty:
  // an activation is confirmed off this list.
  it('answers no objects for an empty listing, and refuses a document that is not one', () => {
    assertEqual(
      utilInactiveObjects(
        wire(
          '<ioc:inactiveObjects xmlns:ioc="http://www.sap.com/abapxml/inactiveCtsObjects"/>',
        ),
      ),
      { objects: [] },
    );
    assertThrows(
      () => utilInactiveObjects(wire('')),
      'utilInactiveObjects: the answer is no inactive-objects list',
    );
    assertThrows(
      () => utilInactiveObjects(wire(EXCEPTION)),
      'utilInactiveObjects: the answer is no inactive-objects list',
    );
  });
});

// ---------------------------------------------------------------------------

// The prefix is system-dependent: some releases emit `usagereferences:`, others
// `usageReferences:` (camel-case, observed live). The reading must not care.
const resultWith = (prefix: string) =>
  `<?xml version="1.0" encoding="utf-8"?>` +
  `<${prefix}:usageReferenceResult xmlns:${prefix}="http://www.sap.com/adt/ris/usageReferences" numberOfResults="2" resultDescription="References for: VBAK">` +
  `<${prefix}:referencedObjects>` +
  `<${prefix}:referencedObject uri="/a" parentUri="/p" isResult="false" usageInformation="gradeDirect">` +
  `<${prefix}:adtObject adtcore:responsible="DEV" adtcore:name="ZAPPEND_VBAK" adtcore:type="TABL/DS" adtcore:description="d" xmlns:adtcore="http://www.sap.com/adt/core">` +
  `<adtcore:packageRef adtcore:name="ZPKG"/></${prefix}:adtObject></${prefix}:referencedObject>` +
  `<${prefix}:referencedObject uri="/b">` +
  `<${prefix}:adtObject adtcore:name="CL_FOO" adtcore:type="CLAS/OC" xmlns:adtcore="http://www.sap.com/adt/core"/>` +
  `</${prefix}:referencedObject></${prefix}:referencedObjects></${prefix}:usageReferenceResult>`;

describe('utilWhereUsedReferences', () => {
  for (const prefix of ['usagereferences', 'usageReferences']) {
    it(`reads the result regardless of the "${prefix}:" namespace prefix`, () => {
      const result = utilWhereUsedReferences(wire(resultWith(prefix)));
      assert.equal(result.totalReferences, 2);
      assert.equal(result.resultDescription, 'References for: VBAK');
      assertLength(result.references, 2);
      const append = result.references.find((r) => r.type === 'TABL/DS');
      assert.equal(append?.name, 'ZAPPEND_VBAK');
      assert.equal(append?.packageName, 'ZPKG');
      assert.equal(append?.responsible, 'DEV');
      assert.equal(append?.parentUri, '/p');
      assert.equal(append?.usageInformation, 'gradeDirect');
    });
  }

  // Since 0.28.0 a package is kept, its kind `package`: which to show is the caller's.
  it('keeps packages, of kind package', () => {
    const withPackage =
      `<?xml version="1.0" encoding="utf-8"?>` +
      `<u:usageReferenceResult xmlns:u="http://www.sap.com/adt/ris/usageReferences" numberOfResults="1">` +
      `<u:referencedObjects><u:referencedObject uri="/p">` +
      `<u:adtObject adtcore:name="ZPKG" adtcore:type="DEVC/K" xmlns:adtcore="http://www.sap.com/adt/core"/>` +
      `</u:referencedObject></u:referencedObjects></u:usageReferenceResult>`;
    assertEqual(
      utilWhereUsedReferences(wire(withPackage)).references.map((r) => [
        r.kind,
        r.name,
      ]),
      [['package', 'ZPKG']],
    );
  });

  it('answers an empty reading for a document it does not recognise', () => {
    const result = utilWhereUsedReferences(wire('<html>logon</html>'));
    assert.equal(result.totalReferences, 0);
    assertEqual(result.references, []);
  });
});

// ---------------------------------------------------------------------------

describe('utilActivationRunId', () => {
  const RUN_ID = 'ACT0000000042';

  it('reads the id out of Location, whichever case the transport used', () => {
    assert.equal(
      utilActivationRunId(
        wire('', { location: `/sap/bc/adt/activation/runs/${RUN_ID}` }),
      ),
      RUN_ID,
    );
    assert.equal(
      utilActivationRunId(
        wire('', { Location: [`/sap/bc/adt/activation/runs/${RUN_ID}`] }),
      ),
      RUN_ID,
    );
  });

  it('answers empty when no header carried an id — not a verdict', () => {
    assert.equal(utilActivationRunId(wire('')), '');
  });

  it('exports the header helper a caller composes with', () => {
    assert.equal(extractRunId(`/sap/bc/adt/activation/runs/${RUN_ID}`), RUN_ID);
    assert.equal(extractRunId('/sap/bc/adt/somewhere/else'), null);
    assert.equal(extractRunId(undefined), null);
  });
});

describe('utilDiscoveryCollections', () => {
  const collections = (caseName: string): ReadonlySet<string> =>
    utilDiscoveryCollections(stepTagged(caseName, 'discovery'));

  each(it, ['system-description-s4-2025', 'system-description-abap-cloud'])(
    '%s lists /activation/runs',
    (caseName) => {
      const found = collections(caseName);
      assert.equal(found.has(ACTIVATION_RUNS_COLLECTION), true);
      assert.equal(found.has('/sap/bc/adt/activation'), true);
    },
  );

  each(it, ['system-description-basis-740', 'system-description-751-partial'])(
    '%s does not list /activation/runs',
    (caseName) => {
      const found = collections(caseName);
      assert.equal(found.has(ACTIVATION_RUNS_COLLECTION), false);
      assert.equal(found.has('/sap/bc/adt/activation'), true);
      assert.equal(found.has('/sap/bc/adt/activation/inactiveobjects'), true);
    },
  );

  it('names the constant for the exact path', () => {
    assert.equal(ACTIVATION_RUNS_COLLECTION, '/sap/bc/adt/activation/runs');
  });

  const service = (...hrefs: string[]): string =>
    '<?xml version="1.0" encoding="utf-8"?><app:service xmlns:app="http://www.w3.org/2007/app"><app:workspace>' +
    hrefs.map((href) => `<app:collection href="${href}"/>`).join('') +
    '</app:workspace></app:service>';

  it('a collection that only starts with the runs path is not runs', () => {
    const found = utilDiscoveryCollections(
      wire(service('/sap/bc/adt/activation', '/sap/bc/adt/activation/runsx')),
    );
    assert.equal(found.has('/sap/bc/adt/activation/runsx'), true);
    assert.equal(found.has(ACTIVATION_RUNS_COLLECTION), false);
  });

  it('skips an absolute href', () => {
    const found = utilDiscoveryCollections(
      wire(
        service(
          'https://abap.example.com:44300/sap/bc/adt/activation/runs',
          '/sap/bc/adt/activation',
        ),
      ),
    );
    assertEqual([...found], ['/sap/bc/adt/activation']);
  });

  it('reads the collections of every workspace', () => {
    const two =
      '<?xml version="1.0" encoding="utf-8"?><app:service xmlns:app="http://www.w3.org/2007/app">' +
      '<app:workspace><app:collection href="/a"/></app:workspace>' +
      '<app:workspace><app:collection href="/b"/><app:collection href="/c"/></app:workspace>' +
      '</app:service>';
    assertEqual([...utilDiscoveryCollections(wire(two))].sort(), [
      '/a',
      '/b',
      '/c',
    ]);
  });

  each(it, [
    ['an exception document', EXCEPTION],
    ['a logon page', LOGON],
    ['an empty body', ''],
  ])('%s gives the empty set', (_what, data) => {
    assert.equal(utilDiscoveryCollections(wire(data)).size, 0);
  });
});
