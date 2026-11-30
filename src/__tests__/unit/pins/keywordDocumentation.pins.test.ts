/**
 * The ABAP keyword documentation, pinned on each variant on
 * `recordingConnection` with real adt-clients code: `GetAbapKeywordDocumentation`
 * (the query form) and compact `HandlerSystem` `keyword_documentation` (the
 * topic form, with the version a link carries). Each reads the discovery
 * first (the collection with its templates, `supportReads/served.ts`), then
 * sends its one `GET`. SAP's answer is the page recorded on ABAP cloud.
 */
import { corpusBody } from '../../helpers/adtCorpus';
import { pinCases } from '../../helpers/pinCases';
import { REQUEST_ID } from '../../helpers/recordingConnection';

const PAGE = [
  {
    status: 200,
    data: corpusBody('read-keyword-documentation-query-abap-cloud--01-query'),
  },
];

pinCases([
  {
    tool: 'GetAbapKeywordDocumentation',
    variant: 'onprem',
    stand: 'recording',
    args: { query: 'SELECT', background: false },
    answers: PAGE,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/discovery',
        headers: {
          Accept: 'application/atomsvc+xml',
          'sap-adt-request-id': REQUEST_ID,
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/docu/abap/langu?query=SELECT',
        headers: { Accept: 'application/vnd.sap.adt.docu.v1+html' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerSystem',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'keyword_documentation',
      topic: 'ABAPSELECT',
      topic_version: '5',
      background: false,
    },
    answers: PAGE,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/discovery',
        headers: {
          Accept: 'application/atomsvc+xml',
          'sap-adt-request-id': REQUEST_ID,
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/docu/abap/langu?object=ABAPSELECT&version=5',
        headers: { Accept: 'application/vnd.sap.adt.docu.v1+html' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetAbapKeywordDocumentation',
    variant: 'cloud',
    stand: 'recording',
    args: { query: 'SELECT', background: false },
    answers: PAGE,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/discovery',
        headers: {
          Accept: 'application/atomsvc+xml',
          'sap-adt-request-id': REQUEST_ID,
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/docu/abap/langu?query=SELECT',
        headers: { Accept: 'application/vnd.sap.adt.docu.v1+html' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerSystem',
    variant: 'cloud',
    stand: 'recording',
    args: {
      action: 'keyword_documentation',
      topic: 'ABAPSELECT',
      topic_version: '5',
      background: false,
    },
    answers: PAGE,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/discovery',
        headers: {
          Accept: 'application/atomsvc+xml',
          'sap-adt-request-id': REQUEST_ID,
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/docu/abap/langu?object=ABAPSELECT&version=5',
        headers: { Accept: 'application/vnd.sap.adt.docu.v1+html' },
        body: undefined,
      },
    ],
  },
]);
