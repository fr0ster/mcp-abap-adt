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
