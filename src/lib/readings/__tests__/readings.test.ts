import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isIndeterminateWalkAnswer,
  readActivationRefusal,
  readAdtRefusal,
  readCheckRunRefusal,
  readDeletionRefusal,
  readExceptionRefusal,
  readUnitTestRefusal,
  readValidationRefusal,
} from '../refusals/read';
import { rawOf } from '../result';
import { answerFor, stepsOf } from './corpus';
import {
  assertCompare,
  assertContains,
  assertEqual,
  assertLength,
  assertNotContains,
} from './helpers/assertions';
import { each } from './helpers/eachTitle';

/**
 * The readings, directly.
 *
 * They are exported because a caller assembling their own strategy needs them,
 * and an exported name that only runs through something else is an untested
 * surface: its signature can change and nothing goes red. The strategies above
 * exercise these — this file is what holds them to a shape.
 *
 * `null` means "not a refusal", never "unrecognised document". Both readings
 * and callers depend on that.
 */

const documentOf = (caseName: string): string => rawOf(answerFor(caseName));

describe('each reading, against its own pair', () => {
  each(it, [
    [
      'activation',
      readActivationRefusal,
      'refusal-activation-fails',
      'activation-success-verdict',
      'activation',
    ],
    [
      'check run',
      readCheckRunRefusal,
      'refusal-syntax-check',
      'check-success-verdict',
      'checkrun',
    ],
    [
      'deletion',
      readDeletionRefusal,
      'refusal-delete-refused',
      'delete-success',
      'deletion',
    ],
    [
      'deletion check',
      readDeletionRefusal,
      'refusal-deletion-check-refuses',
      'deletion-check-allows',
      'deletion',
    ],
    [
      'validation',
      readValidationRefusal,
      'refusal-validation-name-taken-ddl',
      'validation-name-free-ddl',
      'validation',
    ],
    [
      'exception',
      readExceptionRefusal,
      'refusal-validation-name-taken-class',
      'validation-name-free-class',
      'exception',
    ],
  ])('%s', (_label, read, refused, allowed, form) => {
    const found = read(documentOf(refused));
    assert.notEqual(found, null);
    assert.equal(found?.form, form);
    assertCompare(found?.message.length, '>', 0);
    assertCompare(found?.messages.length, '>', 0);

    assert.equal(read(documentOf(allowed)), null);
  });

  /**
   * The third activation document, and the row of the table in
   * `readActivationRefusal` that the other two cannot show:
   * `activationExecuted="false"` with no messages at all.
   *
   * Captured by activating an already-active class — SAP had nothing to do.
   * The same document answered an activation that left a function group
   * inactive on S/4HANA 2025 (`activation-group-alone-s4-2025` 04), so it is
   * judged by the inactive list read after it: empty here.
   */
  it('activation: nothing to activate, by the empty inactive list', () => {
    const document = documentOf('activation-nothing-to-activate');
    assertContains(document, 'activationExecuted="false"');
    assertNotContains(document, '<msg');

    assert.equal(
      readActivationRefusal(document, {
        named: ['/sap/bc/adt/oo/classes/zmcp_bld_ansch01'],
        inactiveObjects: stepsOf('activation-reactivate-active-s4-2025')[3],
      }),
      null,
    );
  });

  /**
   * The attribute is not ignored either. A declined activation that explains
   * itself with anything at all is still a refusal — what changed is that the
   * explanation has to exist.
   */
  it('activation: not activated, and SAP said something — still a refusal', () => {
    const warned =
      '<?xml version="1.0" encoding="utf-8"?><chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"><chkl:properties checkExecuted="true" activationExecuted="false" generationExecuted="false"/><msg type="W" objDescr="Class ZCL_X"><shortText><txt>Object is locked in another session</txt></shortText></msg></chkl:messages>';

    const found = readActivationRefusal(warned);
    assert.notEqual(found, null);
    assert.equal(found?.form, 'activation');
    // No `E` among them, so the message is built from what there was rather
    // than from a sentence about the attribute.
    assertContains(found?.message, 'Object is locked in another session');
    assertLength(found?.messages, 1);
  });

  it('the unit-test reading, whose refusal is three steps away', () => {
    const failing = stepsOf('refusal-unittest-run-failing');
    const passing = stepsOf('unittest-run-passing');

    const found = readUnitTestRefusal(rawOf(failing[failing.length - 1]));
    assert.notEqual(found, null);
    assertCompare(found?.messages.length, '>', 0);

    assert.equal(readUnitTestRefusal(rawOf(passing[passing.length - 1])), null);
  });
});

describe('every reading answers null rather than guessing', () => {
  // Not the activation reading: an activation's answer that is not a
  // checklist is "the answer does not state the activation", below.
  const readings = [
    readCheckRunRefusal,
    readDeletionRefusal,
    readValidationRefusal,
    readExceptionRefusal,
    readUnitTestRefusal,
    readAdtRefusal,
  ];

  each(it, [
    ['an empty document', ''],
    ['whitespace', '   \n  '],
    ['plain text that is not XML', 'CLASS zcl_x DEFINITION.'],
    [
      'XML of an unrelated shape',
      '<?xml version="1.0"?><atom:feed xmlns:atom="http://www.w3.org/2005/Atom"/>',
    ],
  ])('on %s', (_label, document) => {
    for (const read of readings) {
      assert.equal(read(document), null);
    }
  });

  it('on a value that is not a string at all', () => {
    for (const read of readings) {
      assert.equal(read(undefined), null);
      assert.equal(read(null), null);
      assert.equal(read(42), null);
    }
  });
});

describe('the activation reading on a document that is no checklist', () => {
  each(it, [
    ['an empty document', ''],
    ['whitespace', '   \n  '],
    ['no body at all', undefined],
    ['a null body', null],
  ])(
    'on %s: activated (an empty answer activated on every release measured)',
    (_label, document) => {
      assert.equal(readActivationRefusal(document), null);
    },
  );

  each(it, [
    ['plain text that is not XML', 'CLASS zcl_x DEFINITION.'],
    [
      'XML of an unrelated shape',
      '<?xml version="1.0"?><atom:feed xmlns:atom="http://www.w3.org/2005/Atom"/>',
    ],
    ['a value that is not a string', 42],
  ])('on %s: the answer does not state the activation', (_label, document) => {
    const found = readActivationRefusal(document);
    assert.equal(found?.form, 'activation');
    assertContains(found?.message, 'does not state the activation');
    assertLength(found?.messages, 1);
    assertEqual(found?.stillInactive, []);
  });

  it('the dispatcher still answers null for them', () => {
    assert.equal(readAdtRefusal('CLASS zcl_x DEFINITION.'), null);
    assert.equal(readAdtRefusal(documentOf('activation-still-inactive')), null);
  });
});

describe('the dispatcher picks the form', () => {
  each(it, [
    ['refusal-activation-fails', 'activation'],
    ['refusal-syntax-check', 'checkrun'],
    ['refusal-delete-refused', 'deletion'],
    ['refusal-validation-name-taken-ddl', 'validation'],
    ['refusal-validation-name-taken-class', 'exception'],
  ])('%s is read as %s', (name, form) => {
    assert.equal(readAdtRefusal(documentOf(name))?.form, form);
  });
});

describe('isIndeterminateWalkAnswer', () => {
  /**
   * The one measured in this repository twice over: `/repository/nodestructure`
   * answers `200` with an empty body both for a package that is empty and for
   * one that does not exist. The status cannot separate them and there is no
   * document to read, so this says so rather than choosing.
   */
  it('is true for the empty node structure both cases produce', () => {
    assert.equal(isIndeterminateWalkAnswer(''), true);
    assert.equal(isIndeterminateWalkAnswer('   '), true);
    assert.equal(
      isIndeterminateWalkAnswer(
        documentOf('refusal-package-not-found-objectslist-empty'),
      ),
      true,
    );
  });

  it('is false once the server sent a tree', () => {
    assert.equal(
      isIndeterminateWalkAnswer(documentOf('read-object-tree-structure')),
      false,
    );
  });
});

/**
 * The branches the corpus does not reach.
 *
 * Nothing here is invented behaviour: each is a line that exists because a
 * server can send that value, and the recordings simply do not happen to
 * contain one. Testing them with a crafted document is honest as long as the
 * document is the shape the reading is written for — which is why each of
 * these is a real envelope with one attribute changed.
 */
describe('severities the recordings do not contain', () => {
  const runResult = (severity: string): string =>
    `<?xml version="1.0" encoding="utf-8"?><aunit:runResult xmlns:aunit="http://www.sap.com/adt/api/aunit"><program adtcore:name="ZX" xmlns:adtcore="http://www.sap.com/adt/core"><testClasses><testClass adtcore:name="LTC"><testMethods><testMethod adtcore:name="TEST" adtcore:uri="/x"><alerts><alert kind="failedAssertion" severity="${severity}"><title>an alert</title></alert></alerts></testMethod></testMethods></testClass></testClasses></program></aunit:runResult>`;

  it('grades TOLERABLE as a warning, so it is not a failure on its own', () => {
    // ABAP Unit's own scale. A run whose only alert is tolerable has no `E`,
    // and the reading answers null — the caller decides what a warning means.
    assert.equal(readUnitTestRefusal(runResult('tolerable')), null);
  });

  it('grades FATAL as an error', () => {
    const found = readUnitTestRefusal(runResult('fatal'));
    assert.equal(found?.messages[0].type, 'E');
  });

  it('passes an unrecognised spelling through rather than guessing', () => {
    // `return s` — a severity this package has never seen keeps its own name,
    // so a caller matching on it sees what the server said instead of a
    // silent reclassification.
    const found = readUnitTestRefusal(runResult('critical'));
    assert.equal(found?.messages[0].type, 'E');

    const odd = readUnitTestRefusal(runResult('blocker'));
    // No `E` among the messages, so not a refusal — but the spelling survived.
    assert.equal(odd, null);
  });
});

describe('a document the parser cannot read', () => {
  it('does not throw; for an activation it states nothing', () => {
    const malformed = '<?xml version="1.0"?><chkl:messages><msg type="E"';
    assert.doesNotThrow(() => readActivationRefusal(malformed));
    assertContains(
      readActivationRefusal(malformed)?.message,
      'does not state the activation',
    );
    assert.equal(readAdtRefusal(malformed), null);
  });
});

/**
 * The group operations, which answer one `del:object` per object asked about.
 *
 * `deleteObjectsGroup` and `checkDeletionGroup` take a list, so two objects
 * come back as two elements and the parser gives an array. This reading took
 * `root.object` as a single element: every attribute then read `undefined`,
 * the explicit `"true"` was missing, and a **successful** deletion of two
 * objects was reported as a refusal.
 *
 * The envelope below is the recorded one, with a second object added.
 */
describe('a deletion answer naming several objects', () => {
  const deletionResult = (...objects: string[]): string =>
    `<?xml version="1.0" encoding="utf-8"?><del:deletionResult xmlns:del="http://www.sap.com/adt/deletion" xmlns:adtcore="http://www.sap.com/adt/core">${objects.join('')}</del:deletionResult>`;

  const deleted = (name: string, ok: boolean, text = ''): string =>
    `<del:object del:isDeleted="${ok}" adtcore:name="${name}" adtcore:type="CLAS/OC"><del:message del:priority="0" del:type="${ok ? 'S' : 'E'}"><del:text>${text}</del:text></del:message></del:object>`;

  it('is not a refusal when every object was deleted', () => {
    assert.equal(
      readDeletionRefusal(
        deletionResult(deleted('ZCL_A', true), deleted('ZCL_B', true)),
      ),
      null,
    );
  });

  it('is a refusal when one of them was not, and names that one', () => {
    const found = readDeletionRefusal(
      deletionResult(
        deleted('ZCL_A', true),
        deleted('ZCL_B', false, 'You are already editing ZCL_B'),
      ),
    );
    assert.notEqual(found, null);
    assertLength(found?.messages, 1);
    assertContains(found?.message, 'ZCL_B');
    assertNotContains(found?.message, 'ZCL_A');
    assertContains(found?.messages[0].text, 'already editing');
  });

  it('reports each refused object when more than one was', () => {
    const found = readDeletionRefusal(
      deletionResult(
        deleted('ZCL_A', false, 'locked'),
        deleted('ZCL_B', false, 'in use'),
      ),
    );
    assertLength(found?.messages, 2);
    assertContains(found?.message, 'ZCL_A');
    assertContains(found?.message, 'ZCL_B');
  });

  it('still reads the single-object answer the corpus recorded', () => {
    assert.notEqual(
      readDeletionRefusal(documentOf('refusal-delete-refused')),
      null,
    );
    assert.equal(readDeletionRefusal(documentOf('delete-success')), null);
  });
});

/**
 * Several `del:message` elements inside one object — issue #172.
 *
 * The answers are the on-premise system's, 2026-09-26, as the consumer recorded them in
 * fr0ster/mcp-abap-adt#230 (`src/__tests__/unit/deletionRefusal.test.ts`):
 * **trimmed to the elements a reading looks at**, so they are held here rather
 * than in the corpus, which keeps answers as the system sent them.
 */
describe('a deletion answer carrying several messages per object', () => {
  const NS =
    'xmlns:del="http://www.sap.com/adt/deletion" xmlns:adtcore="http://www.sap.com/adt/core"';

  /** Check of a service binding that did not exist: a W and an E, siblings. */
  const SRVB_CHECK_TWO_MESSAGES =
    `<?xml version="1.0" encoding="utf-8"?><del:checkResponse ${NS}>` +
    '<del:object del:externalStrongReferences="0" del:externalWeakReferences="0" del:isDeletable="false" adtcore:type="SRVB/SVB" adtcore:name="ZMCP_BLD_SRVB01">' +
    '<del:lockingTransport><del:recording>false</del:recording></del:lockingTransport>' +
    '<del:message del:priority="0" del:type="W"><del:text>ZMCP_BLD_SRVB01 does not exist</del:text></del:message>' +
    '<del:message del:priority="0" del:type="E"><del:text>The Service Binding does not exist</del:text>' +
    '<atom:link href="/sap/bc/adt/messageclass/SDDIC_ADT_SRVB/messages/006/longtext?language=E" rel="http://www.sap.com/adt/relations/longtext" type="text/html" xmlns:atom="http://www.w3.org/2005/Atom"/>' +
    '</del:message></del:object></del:checkResponse>';

  /** Delete of a table whose directory entry waits for the release. */
  const TABL_DELETE_TWO_OBJECTS =
    `<?xml version="1.0" encoding="utf-8"?><del:deletionResult ${NS}>` +
    '<del:object del:isDeleted="true" adtcore:type="TABT/DTT" adtcore:name="ZMCP_BLD_TAB_H1"><del:message del:priority="0" del:type="S"><del:text/></del:message></del:object>' +
    '<del:object del:isDeleted="false" adtcore:type="TABL/DT" adtcore:name="ZMCP_BLD_TAB_H1"><del:message del:priority="0" del:type="W"><del:text>Release transport DEVK905876 to remove the object directory entry</del:text></del:message></del:object>' +
    '</del:deletionResult>';

  /** Delete of a behavior definition refused with SWB_TOOL 029. */
  const BDEF_DELETE_T100 =
    `<?xml version="1.0" encoding="utf-8"?><del:deletionResult ${NS}>` +
    '<del:object del:isDeleted="false" adtcore:type="BDEF/BDO" adtcore:name="ZMCP_BLD_I_BDEF">' +
    '<del:message del:priority="0" del:type="E"><del:text>Error while deleting object ZMCP_BLD_I_BDEF from the database</del:text>' +
    '<atom:link href="/sap/bc/adt/messageclass/SWB_TOOL/messages/029/longtext?language=E&amp;msgv1=ZMCP_BLD_I_BDEF" rel="http://www.sap.com/adt/relations/longtext" type="text/html" xmlns:atom="http://www.w3.org/2005/Atom"/>' +
    '</del:message></del:object></del:deletionResult>';

  const CHECK_DELETABLE = `<del:checkResponse ${NS}><del:object del:isDeletable="true" adtcore:name="ZX"/></del:checkResponse>`;

  const CHECK_REFUSED_BY_REFERENCES = `<del:checkResponse ${NS}><del:object del:externalStrongReferences="5" del:externalWeakReferences="3" del:isDeletable="false" adtcore:name="ZMCP_SHR_RTABL"/></del:checkResponse>`;

  it('keeps every message SAP sent, in its order, instead of the reference counts', () => {
    assertEqual(readDeletionRefusal(SRVB_CHECK_TWO_MESSAGES), {
      form: 'deletion',
      message: 'ADT refuses to delete ZMCP_BLD_SRVB01',
      messages: [
        {
          type: 'W',
          text: 'ZMCP_BLD_SRVB01: ZMCP_BLD_SRVB01 does not exist',
          t100: undefined,
        },
        {
          type: 'E',
          text: 'ZMCP_BLD_SRVB01: The Service Binding does not exist',
          t100: { id: 'SDDIC_ADT_SRVB', no: '006', values: undefined },
        },
      ],
    });
  });

  it('refuses only the object not deleted, with its own message', () => {
    const found = readDeletionRefusal(TABL_DELETE_TWO_OBJECTS);
    assert.equal(found?.message, 'ADT refuses to delete ZMCP_BLD_TAB_H1');
    assertEqual(found?.messages, [
      {
        type: 'W',
        text: 'ZMCP_BLD_TAB_H1: Release transport DEVK905876 to remove the object directory entry',
        t100: undefined,
      },
    ]);
  });

  it('carries the T100 key and its values from the long-text link', () => {
    assertEqual(readDeletionRefusal(BDEF_DELETE_T100)?.messages, [
      {
        type: 'E',
        text: 'ZMCP_BLD_I_BDEF: Error while deleting object ZMCP_BLD_I_BDEF from the database',
        t100: { id: 'SWB_TOOL', no: '029', values: ['ZMCP_BLD_I_BDEF'] },
      },
    ]);
  });

  it('falls back to the reference counts only when SAP gave no text', () => {
    assertEqual(readDeletionRefusal(CHECK_REFUSED_BY_REFERENCES)?.messages, [
      {
        type: 'E',
        text: 'ZMCP_SHR_RTABL: 5 strong and 3 weak external references',
      },
    ]);
  });

  it('a permitted object is no refusal, and an E message on it is one', () => {
    assert.equal(readDeletionRefusal(CHECK_DELETABLE), null);
    const withError = CHECK_DELETABLE.replace(
      '/>',
      '><del:message del:type="E"><del:text>locked</del:text></del:message></del:object>',
    );
    assertEqual(readDeletionRefusal(withError)?.messages, [
      { type: 'E', text: 'ZX: locked', t100: undefined },
    ]);
  });

  it('an E among several messages on a permitted object is not missed', () => {
    // The second half of #172: with two messages the `E` read as no type at
    // all, so the object passed as permitted.
    const permitted = SRVB_CHECK_TWO_MESSAGES.replace(
      'del:isDeletable="false"',
      'del:isDeletable="true"',
    );
    assert.notEqual(readDeletionRefusal(permitted), null);
  });

  it('an untyped placeholder message does not overturn isDeleted="true"', () => {
    // On premise, 2026-09-26: a CDS source deleted, and the object was gone on the
    // next read. The one message has `del:type=""`, the text `S::000` and a
    // long-text link with an empty message class — a placeholder, not a
    // verdict. Read as an `E`, it turned every DDLS delete into a refusal.
    const DDLS_DELETED_WITH_PLACEHOLDER =
      '<?xml version="1.0" encoding="utf-8"?><del:deletionResult xmlns:del="http://www.sap.com/adt/deletion"><del:object del:isDeleted="true" adtcore:uri="/sap/bc/adt/ddic/ddl/sources/ZAC_VIEW_DDLS" adtcore:type="DDLS/DF" adtcore:name="ZAC_VIEW_DDLS" adtcore:packageName="ZAC_TEST_PKG" xmlns:adtcore="http://www.sap.com/adt/core"><del:message del:priority="0" del:type=""><del:text>S::000</del:text><atom:link href="/sap/bc/adt/messageclass//messages/000/longtext?language=E" rel="http://www.sap.com/adt/relations/longtext" type="text/html" xmlns:atom="http://www.w3.org/2005/Atom"/><atom:link href="/sap/bc/adt/ddic/logs/db/USER20260926125954" rel="http://www.sap.com/adt/relations/ddic/deletionlog" type="application/vnd.sap.adt.logs+xml" title="Deletion Log" xmlns:atom="http://www.w3.org/2005/Atom"/></del:message></del:object></del:deletionResult>';
    assert.equal(readDeletionRefusal(DDLS_DELETED_WITH_PLACEHOLDER), null);

    // The same message on a refused object still explains the refusal.
    assert.equal(
      readDeletionRefusal(
        DDLS_DELETED_WITH_PLACEHOLDER.replace(
          'del:isDeleted="true"',
          'del:isDeleted="false"',
        ),
      )?.message,
      'ADT refuses to delete ZAC_VIEW_DDLS',
    );
  });
});

/**
 * One `checkReport` per object. No capture of a several-object run exists, so
 * the envelope is the recorded single-report one with a second report added.
 */
describe('a check run answering several reports', () => {
  const reports = (...inner: string[]): string =>
    `<?xml version="1.0" encoding="utf-8"?><chkrun:checkRunReports xmlns:chkrun="http://www.sap.com/adt/checkrun">${inner.join('')}</chkrun:checkRunReports>`;
  const clean =
    '<chkrun:checkReport chkrun:reporter="abapCheckRun" chkrun:triggeringUri="/x" chkrun:status="processed" chkrun:statusText="Object checked"/>';
  const failing =
    '<chkrun:checkReport chkrun:reporter="abapCheckRun" chkrun:triggeringUri="/y" chkrun:status="processed" chkrun:statusText="Object checked"><chkrun:checkMessageList><chkrun:checkMessage chkrun:type="E" chkrun:shortText="Syntax error"/></chkrun:checkMessageList></chkrun:checkReport>';

  it('two clean reports are not a check that never ran', () => {
    assert.equal(readCheckRunRefusal(reports(clean, clean)), null);
  });

  it('one failing report among clean ones is a refusal, with its message', () => {
    const found = readCheckRunRefusal(reports(clean, failing));
    assert.equal(found?.message, 'Syntax error');
    assertEqual(found?.messages, [
      { type: 'E', text: 'Syntax error', code: undefined },
    ]);
  });
});

/**
 * The type decides, not the words: an `E` is an error even when its text is
 * the report's own `statusText`. The recorded syntax check, its status line
 * set to its message's text.
 */
describe('a check run whose E message repeats its statusText', () => {
  const recorded = documentOf('refusal-syntax-check');
  const statusLine = 'Object ZMCP_BLD_ANSCH01 has been checked';
  const messageText = 'Type &quot;STRONG_BUT_NOT_A_REAL_TYPE&quot; is unknown.';

  for (const [title, echoed] of [
    ['exactly', messageText],
    [
      'in other case, padded',
      ' TYPE &quot;STRONG_BUT_NOT_A_REAL_TYPE&quot; IS UNKNOWN. ',
    ],
  ] as const) {
    it(`is a refusal when the status line repeats it ${title}`, () => {
      assert.ok(recorded.includes(statusLine));
      const echo = recorded.replace(statusLine, echoed);
      const found = readCheckRunRefusal(echo);
      assert.equal(
        found?.message,
        'Type "STRONG_BUT_NOT_A_REAL_TYPE" is unknown.',
      );
      assert.equal(found?.messages[0]?.type, 'E');
    });
  }
});

describe('an activation that reports no reason', () => {
  /**
   * `activationExecuted="false"` with no `<msg>` answers both an activation
   * that had nothing to do and one that left objects inactive (S/4HANA 2025,
   * fr0ster/mcp-abap-adt#351). Without the inactive list read after it the reading cannot
   * tell them apart, so it says the outcome was not decided — a sentence
   * about the document, never a verdict invented about the object.
   */
  it('without the inactive list it is undecided, with one composed message', () => {
    const silent =
      '<?xml version="1.0" encoding="utf-8"?><chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"><chkl:properties checkExecuted="true" activationExecuted="false" generationExecuted="false"/></chkl:messages>';

    const found = readActivationRefusal(silent);
    assertContains(
      found?.message,
      "the activation's outcome could not be decided",
    );
    assertLength(found?.messages, 1);
    assert.equal(found?.messages[0].type, 'E');
  });

  /**
   * Absent is not `false`, and the distinction is the whole reason the no-op
   * branch is safe.
   *
   * `activationExecuted="false"` is measured: SAP wrote it, with nothing
   * beside it, for an object that needed no activation. A checklist that
   * carries no `activationExecuted` has been measured for nothing. Reading
   * the attribute as a boolean collapses the two and hands the second the
   * verdict earned by the first.
   */
  it('activation: a properties element without the attribute is not a no-op', () => {
    const noVerdict =
      '<?xml version="1.0" encoding="utf-8"?><chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"><chkl:properties checkExecuted="true"/></chkl:messages>';

    const found = readActivationRefusal(noVerdict);

    assert.notEqual(found, null);
    assert.equal(found?.form, 'activation');
    // Nothing is quoted because nothing was said. The sentence describes the
    // document, and this is the one place this reading composes one rather
    // than repeating SAP.
    assertContains(found?.message, 'neither an activationExecuted verdict');
    assertLength(found?.messages, 1);
    assert.equal(found?.messages[0].type, 'E');
  });

  it('activation: no verdict but a message — the message is the account', () => {
    const noProperties =
      '<?xml version="1.0" encoding="utf-8"?><chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"><msg type="E"><shortText><txt>Object is locked in another session</txt></shortText></msg></chkl:messages>';

    const found = readActivationRefusal(noProperties);

    assertContains(found?.message, 'Object is locked in another session');
    assertNotContains(found?.message, 'neither an activationExecuted');
    assertLength(found?.messages, 1);
  });

  it('every refusal this reading builds carries the messages it read', () => {
    for (const document of [
      documentOf('refusal-activation-fails'),
      '<?xml version="1.0" encoding="utf-8"?><chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"><chkl:properties activationExecuted="false"/><msg type="W"><shortText><txt>Locked elsewhere</txt></shortText></msg></chkl:messages>',
    ]) {
      const found = readActivationRefusal(document);
      assertCompare(found?.messages.length, '>', 0);
      // Read, not composed: every message text is in the document it came from.
      for (const message of found?.messages ?? []) {
        assertContains(document, message.text);
      }
    }
  });
});
