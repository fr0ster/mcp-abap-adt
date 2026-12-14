/**
 * The version tools' kinds added on 2026-12-14 — the transformation, the
 * access control, the service definition and the enhancement (a source code
 * plugin, `ENHO/XHH`) — pinned on `recordingConnection` with real adt-clients
 * code, on each variant (both tables list their versions). The addresses are
 * the ones measured on premise (2026-12-14): the access control's feed hangs
 * off the object, the others' off its source; a version's content is read by
 * the URI its entry carries, as text. SAP's answers are a version feed of two
 * entries and a minimal source per kind.
 */
import assert from 'node:assert/strict';
import type { McpResult } from '../../../lib/answer';
import { pinCases } from '../../helpers/pinCases';

/** The answer's text. */
const textOf = (answer: McpResult): string => answer.content[0]?.text ?? '';

/** A version feed of two entries whose content URIs hang off `base`. */
function feedOf(base: string): { status: number; data: string } {
  const entry = (stamp: string, id: string) =>
    `<atom:entry><atom:author><atom:name>PIN_USER</atom:name></atom:author><atom:content type="text/plain" src="${base}/${stamp}/${id}/content"/><atom:id>${id}</atom:id><atom:updated>2026-01-0${id.slice(-1)}T00:00:00Z</atom:updated></atom:entry>`;
  return {
    status: 200,
    data: `<?xml version="1.0" encoding="utf-8"?><atom:feed xmlns:atom="http://www.w3.org/2005/Atom"><atom:title>Version List</atom:title>${entry('20260102000000', '00002')}${entry('20260101000000', '00001')}</atom:feed>`,
  };
}

/** The listing names both versions by their content URIs. */
const listsBoth =
  (base: string) =>
  (answer: McpResult): void => {
    assert.ok(
      textOf(answer).includes(`${base}/20260101000000/00001/content`),
      textOf(answer),
    );
    assert.ok(
      textOf(answer).includes(`${base}/20260102000000/00002/content`),
      textOf(answer),
    );
  };

/** One version's source, as SAP sent it. */
const answersSource =
  (source: string) =>
  (answer: McpResult): void =>
    assert.equal(
      Reflect.get(JSON.parse(textOf(answer)), 'source'),
      source,
      textOf(answer),
    );

/** Two versions compared: the line the newer adds. */
const answersDiff = (answer: McpResult): void =>
  assert.ok(textOf(answer).includes('ZPIN_NEW'), textOf(answer));

const TRANSFORMATION_FEED =
  '/sap/bc/adt/xslt/transformations/zpin/source/main/versions';
const TRANSFORMATION_SOURCE = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><xsl:transform version="1.0"/>',
};
const TRANSFORMATION_SOURCE_NEW = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><xsl:transform version="1.0"/>\n* ZPIN_NEW',
};

const ACCESS_CONTROL_FEED = '/sap/bc/adt/acm/dcl/sources/zpin/versions';
const ACCESS_CONTROL_SOURCE = {
  status: 200,
  data: '@MappingRole: true define role ZPIN { grant select on ZPIN_V; }',
};
const ACCESS_CONTROL_SOURCE_NEW = {
  status: 200,
  data: '@MappingRole: true define role ZPIN { grant select on ZPIN_V; }\n* ZPIN_NEW',
};

const SERVICE_DEFINITION_FEED =
  '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions';
const SERVICE_DEFINITION_SOURCE = {
  status: 200,
  data: 'define service ZPIN { expose ZPIN_V; }',
};
const SERVICE_DEFINITION_SOURCE_NEW = {
  status: 200,
  data: 'define service ZPIN { expose ZPIN_V; }\n* ZPIN_NEW',
};

const ENHANCEMENT_FEED =
  '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions';
const ENHANCEMENT_SOURCE = {
  status: 200,
  data: 'ENHANCEMENT 1 ZPIN.\nENDENHANCEMENT.',
};
const ENHANCEMENT_SOURCE_NEW = {
  status: 200,
  data: 'ENHANCEMENT 1 ZPIN.\nENDENHANCEMENT.\n* ZPIN_NEW',
};

pinCases([
  {
    tool: 'GetObjectVersions',
    variant: 'onprem',
    stand: 'recording',
    args: { object_type: 'transformation', object_name: 'ZPIN' },
    answers: [feedOf(TRANSFORMATION_FEED)],
    ran: listsBoth(TRANSFORMATION_FEED),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/xslt/transformations/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionSource',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'transformation',
      content_uri:
        '/sap/bc/adt/xslt/transformations/zpin/source/main/versions/20260101000000/00001/content',
    },
    answers: [TRANSFORMATION_SOURCE],
    ran: answersSource(TRANSFORMATION_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/xslt/transformations/zpin/source/main/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionDiff',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'transformation',
      content_uri_from:
        '/sap/bc/adt/xslt/transformations/zpin/source/main/versions/20260101000000/00001/content',
      content_uri_to:
        '/sap/bc/adt/xslt/transformations/zpin/source/main/versions/20260102000000/00002/content',
    },
    answers: [TRANSFORMATION_SOURCE, TRANSFORMATION_SOURCE_NEW],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/xslt/transformations/zpin/source/main/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/xslt/transformations/zpin/source/main/versions/20260102000000/00002/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersions',
    variant: 'onprem',
    stand: 'recording',
    args: { object_type: 'access_control', object_name: 'ZPIN' },
    answers: [feedOf(ACCESS_CONTROL_FEED)],
    ran: listsBoth(ACCESS_CONTROL_FEED),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/acm/dcl/sources/zpin/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionSource',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'access_control',
      content_uri:
        '/sap/bc/adt/acm/dcl/sources/zpin/versions/20260101000000/00001/content',
    },
    answers: [ACCESS_CONTROL_SOURCE],
    ran: answersSource(ACCESS_CONTROL_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/acm/dcl/sources/zpin/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionDiff',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'access_control',
      content_uri_from:
        '/sap/bc/adt/acm/dcl/sources/zpin/versions/20260101000000/00001/content',
      content_uri_to:
        '/sap/bc/adt/acm/dcl/sources/zpin/versions/20260102000000/00002/content',
    },
    answers: [ACCESS_CONTROL_SOURCE, ACCESS_CONTROL_SOURCE_NEW],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/acm/dcl/sources/zpin/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/acm/dcl/sources/zpin/versions/20260102000000/00002/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersions',
    variant: 'onprem',
    stand: 'recording',
    args: { object_type: 'service_definition', object_name: 'ZPIN' },
    answers: [feedOf(SERVICE_DEFINITION_FEED)],
    ran: listsBoth(SERVICE_DEFINITION_FEED),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionSource',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'service_definition',
      content_uri:
        '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions/20260101000000/00001/content',
    },
    answers: [SERVICE_DEFINITION_SOURCE],
    ran: answersSource(SERVICE_DEFINITION_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionDiff',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'service_definition',
      content_uri_from:
        '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions/20260101000000/00001/content',
      content_uri_to:
        '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions/20260102000000/00002/content',
    },
    answers: [SERVICE_DEFINITION_SOURCE, SERVICE_DEFINITION_SOURCE_NEW],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions/20260102000000/00002/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersions',
    variant: 'onprem',
    stand: 'recording',
    args: { object_type: 'enhancement', object_name: 'ZPIN' },
    answers: [feedOf(ENHANCEMENT_FEED)],
    ran: listsBoth(ENHANCEMENT_FEED),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionSource',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'enhancement',
      content_uri:
        '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions/20260101000000/00001/content',
    },
    answers: [ENHANCEMENT_SOURCE],
    ran: answersSource(ENHANCEMENT_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionDiff',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'enhancement',
      content_uri_from:
        '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions/20260101000000/00001/content',
      content_uri_to:
        '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions/20260102000000/00002/content',
    },
    answers: [ENHANCEMENT_SOURCE, ENHANCEMENT_SOURCE_NEW],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions/20260102000000/00002/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersions',
    variant: 'cloud',
    stand: 'recording',
    args: { object_type: 'transformation', object_name: 'ZPIN' },
    answers: [feedOf(TRANSFORMATION_FEED)],
    ran: listsBoth(TRANSFORMATION_FEED),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/xslt/transformations/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionSource',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'transformation',
      content_uri:
        '/sap/bc/adt/xslt/transformations/zpin/source/main/versions/20260101000000/00001/content',
    },
    answers: [TRANSFORMATION_SOURCE],
    ran: answersSource(TRANSFORMATION_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/xslt/transformations/zpin/source/main/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionDiff',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'transformation',
      content_uri_from:
        '/sap/bc/adt/xslt/transformations/zpin/source/main/versions/20260101000000/00001/content',
      content_uri_to:
        '/sap/bc/adt/xslt/transformations/zpin/source/main/versions/20260102000000/00002/content',
    },
    answers: [TRANSFORMATION_SOURCE, TRANSFORMATION_SOURCE_NEW],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/xslt/transformations/zpin/source/main/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/xslt/transformations/zpin/source/main/versions/20260102000000/00002/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersions',
    variant: 'cloud',
    stand: 'recording',
    args: { object_type: 'access_control', object_name: 'ZPIN' },
    answers: [feedOf(ACCESS_CONTROL_FEED)],
    ran: listsBoth(ACCESS_CONTROL_FEED),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/acm/dcl/sources/zpin/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionSource',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'access_control',
      content_uri:
        '/sap/bc/adt/acm/dcl/sources/zpin/versions/20260101000000/00001/content',
    },
    answers: [ACCESS_CONTROL_SOURCE],
    ran: answersSource(ACCESS_CONTROL_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/acm/dcl/sources/zpin/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionDiff',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'access_control',
      content_uri_from:
        '/sap/bc/adt/acm/dcl/sources/zpin/versions/20260101000000/00001/content',
      content_uri_to:
        '/sap/bc/adt/acm/dcl/sources/zpin/versions/20260102000000/00002/content',
    },
    answers: [ACCESS_CONTROL_SOURCE, ACCESS_CONTROL_SOURCE_NEW],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/acm/dcl/sources/zpin/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/acm/dcl/sources/zpin/versions/20260102000000/00002/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersions',
    variant: 'cloud',
    stand: 'recording',
    args: { object_type: 'service_definition', object_name: 'ZPIN' },
    answers: [feedOf(SERVICE_DEFINITION_FEED)],
    ran: listsBoth(SERVICE_DEFINITION_FEED),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionSource',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'service_definition',
      content_uri:
        '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions/20260101000000/00001/content',
    },
    answers: [SERVICE_DEFINITION_SOURCE],
    ran: answersSource(SERVICE_DEFINITION_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionDiff',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'service_definition',
      content_uri_from:
        '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions/20260101000000/00001/content',
      content_uri_to:
        '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions/20260102000000/00002/content',
    },
    answers: [SERVICE_DEFINITION_SOURCE, SERVICE_DEFINITION_SOURCE_NEW],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions/20260102000000/00002/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersions',
    variant: 'cloud',
    stand: 'recording',
    args: { object_type: 'enhancement', object_name: 'ZPIN' },
    answers: [feedOf(ENHANCEMENT_FEED)],
    ran: listsBoth(ENHANCEMENT_FEED),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionSource',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'enhancement',
      content_uri:
        '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions/20260101000000/00001/content',
    },
    answers: [ENHANCEMENT_SOURCE],
    ran: answersSource(ENHANCEMENT_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionDiff',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'enhancement',
      content_uri_from:
        '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions/20260101000000/00001/content',
      content_uri_to:
        '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions/20260102000000/00002/content',
    },
    answers: [ENHANCEMENT_SOURCE, ENHANCEMENT_SOURCE_NEW],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions/20260102000000/00002/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
]);
