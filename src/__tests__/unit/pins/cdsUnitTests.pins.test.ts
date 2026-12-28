/**
 * The core reads of a CDS unit test run by its run id (owner, 2026-12-26:
 * the three CDS reads in core), pinned on each variant on
 * `recordingConnection` with real adt-clients code: `GetCdsUnitTestStatus`
 * reads the status without long polling when asked, `GetCdsUnitTestResult`
 * reads the status and then the result of a finished run, and `GetCdsUnitTest` reads the status and then the
 * result of a finished run. SAP's answers are the run documents the corpus
 * captured for a class run: a CDS view's test class runs as a class.
 */
import { describe } from 'node:test';
import { corpusBody } from '../../helpers/adtCorpus';
import { pinCases } from '../../helpers/pinCases';

const RUN = 'FA53C505DD7B1FD1ABB8599833A05D44';
const FINISHED = {
  data: corpusBody(`unittest-run-passing--02-runs-${RUN.toLowerCase()}`),
};
const RESULT = {
  data: corpusBody(`unittest-run-passing--03-results-${RUN.toLowerCase()}`),
};
/** A run in progress, as SAP answered it without long polling. */
const RUNNING = {
  data: '<?xml version="1.0" encoding="utf-8"?><aunit:run xmlns:aunit="http://www.sap.com/adt/api/aunit"><aunit:progress status="RUNNING"/></aunit:run>',
};
const STATUS_ACCEPT = {
  Accept: 'application/vnd.sap.adt.api.abapunit.run-status.v1+xml',
};
const RESULT_ACCEPT = {
  Accept: 'application/vnd.sap.adt.api.abapunit.run-result.v1+xml',
};

describe('onprem', () => {
  pinCases([
    {
      tool: 'GetCdsUnitTestStatus',
      variant: 'onprem',
      stand: 'recording',
      args: { run_id: RUN, with_long_polling: false },
      answers: [RUNNING],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/abapunit/runs/FA53C505DD7B1FD1ABB8599833A05D44',
          headers: STATUS_ACCEPT,
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetCdsUnitTestResult',
      variant: 'onprem',
      stand: 'recording',
      args: { run_id: RUN },
      answers: [FINISHED, RESULT],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/abapunit/runs/FA53C505DD7B1FD1ABB8599833A05D44',
          headers: STATUS_ACCEPT,
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/abapunit/results/FA53C505DD7B1FD1ABB8599833A05D44?withNavigationUris=false',
          headers: RESULT_ACCEPT,
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetCdsUnitTest',
      variant: 'onprem',
      stand: 'recording',
      args: { run_id: RUN },
      answers: [FINISHED, RESULT],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/abapunit/runs/FA53C505DD7B1FD1ABB8599833A05D44',
          headers: STATUS_ACCEPT,
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/abapunit/results/FA53C505DD7B1FD1ABB8599833A05D44',
          headers: RESULT_ACCEPT,
          body: undefined,
        },
      ],
    },
  ]);
});

describe('cloud', () => {
  pinCases([
    {
      tool: 'GetCdsUnitTestStatus',
      variant: 'cloud',
      stand: 'recording',
      args: { run_id: RUN, with_long_polling: false },
      answers: [RUNNING],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/abapunit/runs/FA53C505DD7B1FD1ABB8599833A05D44',
          headers: STATUS_ACCEPT,
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetCdsUnitTestResult',
      variant: 'cloud',
      stand: 'recording',
      args: { run_id: RUN },
      answers: [FINISHED, RESULT],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/abapunit/runs/FA53C505DD7B1FD1ABB8599833A05D44',
          headers: STATUS_ACCEPT,
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/abapunit/results/FA53C505DD7B1FD1ABB8599833A05D44?withNavigationUris=false',
          headers: RESULT_ACCEPT,
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetCdsUnitTest',
      variant: 'cloud',
      stand: 'recording',
      args: { run_id: RUN },
      answers: [FINISHED, RESULT],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/abapunit/runs/FA53C505DD7B1FD1ABB8599833A05D44',
          headers: STATUS_ACCEPT,
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/abapunit/results/FA53C505DD7B1FD1ABB8599833A05D44',
          headers: RESULT_ACCEPT,
          body: undefined,
        },
      ],
    },
  ]);
});

/** The create of a CDS view's test class: final, named, in its package. */
const CDS_TEST_CLASS =
  '<?xml version="1.0" encoding="UTF-8"?><class:abapClass xmlns:class="http://www.sap.com/adt/oo/classes" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:description="Tests of a view" adtcore:name="ZCL_PIN_CDSUT" adtcore:type="CLAS/OC" class:final="true" class:visibility="public">\n\n\n\n  <adtcore:packageRef adtcore:name="ZPIN"/>\n\n\n\n  \n\n\n\n\n\n  <class:include adtcore:name="CLAS/OC" adtcore:type="CLAS/OC" class:includeType="testclasses"/>\n\n\n\n  <class:superClassRef/>\n\n\n\n</class:abapClass>';

/** The test classes a CDS unit test's update writes. */
const TEST_CLASSES = [
  '"! @testing ZI_PIN_VIEW',
  'CLASS ltc_view DEFINITION FINAL FOR TESTING DURATION SHORT RISK LEVEL HARMLESS.',
  '  PRIVATE SECTION.',
  '    METHODS passes FOR TESTING.',
  'ENDCLASS.',
  'CLASS ltc_view IMPLEMENTATION.',
  '  METHOD passes.',
  '  ENDMETHOD.',
  'ENDCLASS.',
].join('\n');

/** SAP's answer to a deletion, as the corpus captured it. */
const DELETED = {
  status: 200,
  data: corpusBody('delete-success--01-deletion-delete'),
};

/** The deletion of a CDS unit test: its class's, with no transport. */
const DELETION =
  '<?xml version="1.0" encoding="UTF-8"?>\n<del:deletionRequest xmlns:del="http://www.sap.com/adt/deletion" xmlns:adtcore="http://www.sap.com/adt/core">\n  <del:object adtcore:uri="/sap/bc/adt/oo/classes/zcl_pin_cdsut">\n    <del:transportNumber/>\n  </del:object>\n</del:deletionRequest>';

/**
 * Compact `HandlerWrite` of a `CDS_UNIT_TEST` (owner, 2026-12-28): `create`
 * the create request of its class alone, a final class — one request;
 * `update` its test classes under the caller's lock; `delete` the class's
 * deletion.
 */
describe('compact onprem', () => {
  pinCases([
    {
      tool: 'HandlerWrite',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'update',
        object_type: 'CDS_UNIT_TEST',
        object_name: 'ZCL_PIN_CDSUT',
        test_class_source: TEST_CLASSES,
        lock_handle: 'LOCK-PIN',
      },
      expected: [
        {
          method: 'PUT',
          url: '/sap/bc/adt/oo/classes/zcl_pin_cdsut/includes/testclasses?lockHandle=LOCK-PIN',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: TEST_CLASSES,
        },
      ],
    },
    {
      tool: 'HandlerWrite',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'delete',
        object_type: 'CDS_UNIT_TEST',
        object_name: 'ZCL_PIN_CDSUT',
      },
      answers: [DELETED],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/deletion/delete',
          headers: {
            Accept: 'application/vnd.sap.adt.deletion.response.v1+xml',
            'Content-Type': 'application/vnd.sap.adt.deletion.request.v1+xml',
          },
          body: DELETION,
        },
      ],
    },
    {
      tool: 'HandlerWrite',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'create',
        object_type: 'CDS_UNIT_TEST',
        object_name: 'ZCL_PIN_CDSUT',
        package_name: 'ZPIN',
        description: 'Tests of a view',
      },
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/oo/classes',
          headers: {
            Accept: 'application/vnd.sap.adt.oo.classes.v4+xml',
            'Content-Type': 'application/vnd.sap.adt.oo.classes.v4+xml',
          },
          body: CDS_TEST_CLASS,
        },
      ],
    },
  ]);
});

describe('compact cloud', () => {
  pinCases([
    {
      tool: 'HandlerWrite',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'update',
        object_type: 'CDS_UNIT_TEST',
        object_name: 'ZCL_PIN_CDSUT',
        test_class_source: TEST_CLASSES,
        lock_handle: 'LOCK-PIN',
      },
      expected: [
        {
          method: 'PUT',
          url: '/sap/bc/adt/oo/classes/zcl_pin_cdsut/includes/testclasses?lockHandle=LOCK-PIN',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: TEST_CLASSES,
        },
      ],
    },
    {
      tool: 'HandlerWrite',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'delete',
        object_type: 'CDS_UNIT_TEST',
        object_name: 'ZCL_PIN_CDSUT',
      },
      answers: [DELETED],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/deletion/delete',
          headers: {
            Accept: 'application/vnd.sap.adt.deletion.response.v1+xml',
            'Content-Type': 'application/vnd.sap.adt.deletion.request.v1+xml',
          },
          body: DELETION,
        },
      ],
    },
    {
      tool: 'HandlerWrite',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'create',
        object_type: 'CDS_UNIT_TEST',
        object_name: 'ZCL_PIN_CDSUT',
        package_name: 'ZPIN',
        description: 'Tests of a view',
      },
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/oo/classes',
          headers: {
            Accept: 'application/vnd.sap.adt.oo.classes.v4+xml',
            'Content-Type': 'application/vnd.sap.adt.oo.classes.v4+xml',
          },
          body: CDS_TEST_CLASS,
        },
      ],
    },
  ]);
});
