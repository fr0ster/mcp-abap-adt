/**
 * The version tools' kinds added on 2026-12-14 — the transformation, the
 * access control, the service definition and the enhancement (a source code
 * plugin, `ENHO/XHH`) — pinned on `recordingConnection` with real adt-clients
 * code, on each variant (both tables list their versions); the include, the
 * function group and the service binding on premise only (the on-premise
 * table alone lists theirs), and a class enhancement (`ENHO/XH`) read through
 * its two includes. The addresses are the ones measured on premise
 * (2026-12-14): the access control's and the service binding's feed hang
 * off the object, the others' off its source; a version is named by its number:
 * its list is read, then its content by the URI its entry carries, as text — a service binding's as JSON. SAP's
 * answers are a version feed of two entries and a minimal source per kind.
 * The domain and the data element (adt-clients 49.3.0): their list alone, on
 * premise; the source and diff tools answer that SAP refuses the content and
 * send nothing.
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

/** The listing names both versions of each list by their numbers, and no address. */
const listsBoth =
  (lists = 1) =>
  (answer: McpResult): void => {
    const text = textOf(answer);
    const ids = text
      .split('\n')
      .map((line) => line.split('\t')[0])
      .filter((cell) => cell === '00001' || cell === '00002');
    assert.deepStrictEqual(
      ids,
      Array.from({ length: lists }, () => ['00002', '00001']).flat(),
      text,
    );
    assert.ok(!text.includes('/sap/bc/adt'), text);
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

const INCLUDE_FEED = '/sap/bc/adt/programs/includes/zpin/source/main/versions';
const INCLUDE_SOURCE = { status: 200, data: '* include ZPIN' };
const INCLUDE_SOURCE_NEW = {
  status: 200,
  data: '* include ZPIN\n* ZPIN_NEW',
};

const FUNCTION_GROUP_FEED =
  '/sap/bc/adt/functions/groups/zpin/source/main/versions';
const FUNCTION_GROUP_SOURCE = { status: 200, data: 'FUNCTION-POOL zpin.' };
const FUNCTION_GROUP_SOURCE_NEW = {
  status: 200,
  data: 'FUNCTION-POOL zpin.\n* ZPIN_NEW',
};

const SERVICE_BINDING_FEED =
  '/sap/bc/adt/businessservices/bindings/zpin/versions';
const SERVICE_BINDING_SOURCE = {
  status: 200,
  data: '{"formatVersion":"1","header":{"description":"ZPIN"}}',
};
const SERVICE_BINDING_SOURCE_NEW = {
  status: 200,
  data: '{"formatVersion":"1","header":{"description":"ZPIN_NEW"}}',
};

/** A class enhancement's two includes, as the version tool reads them. */
const XH_E_FEED =
  '/sap/bc/adt/programs/includes/zpin%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3De/source/main/versions';
const XH_EIMP_FEED =
  '/sap/bc/adt/programs/includes/zpin%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3Deimp/source/main/versions';
/** The repository search naming ZPIN a class enhancement. */
const XH_SEARCH = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:objectReference adtcore:uri="/sap/bc/adt/enhancements/enhoxh/zpin" adtcore:type="ENHO/XH" adtcore:name="ZPIN" adtcore:packageName="ZPINPKG"/></adtcore:objectReferences>',
};
/** A domain's and a data element's feeds: their list alone (on premise). */
const DOMAIN_FEED = '/sap/bc/adt/ddic/domains/zpin/versions';
const DATA_ELEMENT_FEED = '/sap/bc/adt/ddic/dataelements/zpin/versions';

/** The answer that SAP refuses a list-only kind's version content. */
const refusesContent =
  (object: string) =>
  (answer: McpResult): void => {
    const text = textOf(answer);
    assert.ok(text.includes(`SAP serves the version list of ${object}`), text);
    assert.ok(text.includes('guide workaround/version-history'), text);
  };

/** The source code plugin's feed refused: ZPIN is no source code plugin. */
const NO_PLUGIN = { status: 404, data: 'Resource not found' };

pinCases([
  {
    tool: 'GetObjectVersions',
    variant: 'onprem',
    stand: 'recording',
    args: { object_type: 'domain', object_name: 'ZPIN' },
    answers: [feedOf(DOMAIN_FEED)],
    ran: listsBoth(),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/domains/zpin/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersions',
    variant: 'onprem',
    stand: 'recording',
    args: { object_type: 'data_element', object_name: 'ZPIN' },
    answers: [feedOf(DATA_ELEMENT_FEED)],
    ran: listsBoth(),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/dataelements/zpin/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
    ],
  },
  {
    // SAP refuses a domain's version content: nothing is sent.
    tool: 'GetObjectVersionSource',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'domain',
      object_name: 'ZPIN',
      version_id: '00001',
    },
    refusal: 'answer',
    expected: 'none',
    ran: refusesContent('a domain'),
  },
  {
    tool: 'GetObjectVersionSource',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'data_element',
      object_name: 'ZPIN',
      version_id: '00001',
    },
    refusal: 'answer',
    expected: 'none',
    ran: refusesContent('a data element'),
  },
  {
    tool: 'GetObjectVersionDiff',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'domain',
      object_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    refusal: 'answer',
    expected: 'none',
    ran: refusesContent('a domain'),
  },
  {
    tool: 'GetObjectVersionDiff',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'data_element',
      object_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    refusal: 'answer',
    expected: 'none',
    ran: refusesContent('a data element'),
  },
  {
    tool: 'GetObjectVersions',
    variant: 'onprem',
    stand: 'recording',
    args: { object_type: 'transformation', object_name: 'ZPIN' },
    answers: [feedOf(TRANSFORMATION_FEED)],
    ran: listsBoth(),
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
      object_name: 'ZPIN',
      version_id: '00001',
    },
    answers: [feedOf(TRANSFORMATION_FEED), TRANSFORMATION_SOURCE],
    ran: answersSource(TRANSFORMATION_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/xslt/transformations/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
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
      object_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    answers: [
      feedOf(TRANSFORMATION_FEED),
      TRANSFORMATION_SOURCE,
      TRANSFORMATION_SOURCE_NEW,
    ],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/xslt/transformations/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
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
    ran: listsBoth(),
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
      object_name: 'ZPIN',
      version_id: '00001',
    },
    answers: [feedOf(ACCESS_CONTROL_FEED), ACCESS_CONTROL_SOURCE],
    ran: answersSource(ACCESS_CONTROL_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/acm/dcl/sources/zpin/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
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
      object_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    answers: [
      feedOf(ACCESS_CONTROL_FEED),
      ACCESS_CONTROL_SOURCE,
      ACCESS_CONTROL_SOURCE_NEW,
    ],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/acm/dcl/sources/zpin/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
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
    ran: listsBoth(),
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
      object_name: 'ZPIN',
      version_id: '00001',
    },
    answers: [feedOf(SERVICE_DEFINITION_FEED), SERVICE_DEFINITION_SOURCE],
    ran: answersSource(SERVICE_DEFINITION_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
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
      object_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    answers: [
      feedOf(SERVICE_DEFINITION_FEED),
      SERVICE_DEFINITION_SOURCE,
      SERVICE_DEFINITION_SOURCE_NEW,
    ],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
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
    ran: listsBoth(),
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
      object_name: 'ZPIN',
      version_id: '00001',
    },
    answers: [feedOf(ENHANCEMENT_FEED), ENHANCEMENT_SOURCE],
    ran: answersSource(ENHANCEMENT_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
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
      object_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    answers: [
      feedOf(ENHANCEMENT_FEED),
      ENHANCEMENT_SOURCE,
      ENHANCEMENT_SOURCE_NEW,
    ],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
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
    ran: listsBoth(),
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
      object_name: 'ZPIN',
      version_id: '00001',
    },
    answers: [feedOf(TRANSFORMATION_FEED), TRANSFORMATION_SOURCE],
    ran: answersSource(TRANSFORMATION_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/xslt/transformations/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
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
      object_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    answers: [
      feedOf(TRANSFORMATION_FEED),
      TRANSFORMATION_SOURCE,
      TRANSFORMATION_SOURCE_NEW,
    ],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/xslt/transformations/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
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
    ran: listsBoth(),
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
      object_name: 'ZPIN',
      version_id: '00001',
    },
    answers: [feedOf(ACCESS_CONTROL_FEED), ACCESS_CONTROL_SOURCE],
    ran: answersSource(ACCESS_CONTROL_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/acm/dcl/sources/zpin/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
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
      object_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    answers: [
      feedOf(ACCESS_CONTROL_FEED),
      ACCESS_CONTROL_SOURCE,
      ACCESS_CONTROL_SOURCE_NEW,
    ],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/acm/dcl/sources/zpin/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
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
    ran: listsBoth(),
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
      object_name: 'ZPIN',
      version_id: '00001',
    },
    answers: [feedOf(SERVICE_DEFINITION_FEED), SERVICE_DEFINITION_SOURCE],
    ran: answersSource(SERVICE_DEFINITION_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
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
      object_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    answers: [
      feedOf(SERVICE_DEFINITION_FEED),
      SERVICE_DEFINITION_SOURCE,
      SERVICE_DEFINITION_SOURCE_NEW,
    ],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/srvd/sources/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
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
    ran: listsBoth(),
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
      object_name: 'ZPIN',
      version_id: '00001',
    },
    answers: [feedOf(ENHANCEMENT_FEED), ENHANCEMENT_SOURCE],
    ran: answersSource(ENHANCEMENT_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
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
      object_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    answers: [
      feedOf(ENHANCEMENT_FEED),
      ENHANCEMENT_SOURCE,
      ENHANCEMENT_SOURCE_NEW,
    ],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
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
    variant: 'onprem',
    stand: 'recording',
    args: { object_type: 'include', object_name: 'ZPIN' },
    answers: [feedOf(INCLUDE_FEED)],
    ran: listsBoth(),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/includes/zpin/source/main/versions',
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
      object_type: 'include',
      object_name: 'ZPIN',
      version_id: '00001',
    },
    answers: [feedOf(INCLUDE_FEED), INCLUDE_SOURCE],
    ran: answersSource(INCLUDE_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/includes/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/includes/zpin/source/main/versions/20260101000000/00001/content',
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
      object_type: 'include',
      object_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    answers: [feedOf(INCLUDE_FEED), INCLUDE_SOURCE, INCLUDE_SOURCE_NEW],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/includes/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/includes/zpin/source/main/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/includes/zpin/source/main/versions/20260102000000/00002/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersions',
    variant: 'onprem',
    stand: 'recording',
    args: { object_type: 'function_group', object_name: 'ZPIN' },
    answers: [feedOf(FUNCTION_GROUP_FEED)],
    ran: listsBoth(),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/functions/groups/zpin/source/main/versions',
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
      object_type: 'function_group',
      object_name: 'ZPIN',
      version_id: '00001',
    },
    answers: [feedOf(FUNCTION_GROUP_FEED), FUNCTION_GROUP_SOURCE],
    ran: answersSource(FUNCTION_GROUP_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/functions/groups/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/functions/groups/zpin/source/main/versions/20260101000000/00001/content',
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
      object_type: 'function_group',
      object_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    answers: [
      feedOf(FUNCTION_GROUP_FEED),
      FUNCTION_GROUP_SOURCE,
      FUNCTION_GROUP_SOURCE_NEW,
    ],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/functions/groups/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/functions/groups/zpin/source/main/versions/20260101000000/00001/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/functions/groups/zpin/source/main/versions/20260102000000/00002/content',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersions',
    variant: 'onprem',
    stand: 'recording',
    args: { object_type: 'service_binding', object_name: 'ZPIN' },
    answers: [feedOf(SERVICE_BINDING_FEED)],
    ran: listsBoth(),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/businessservices/bindings/zpin/versions',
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
      object_type: 'service_binding',
      object_name: 'ZPIN',
      version_id: '00001',
    },
    answers: [feedOf(SERVICE_BINDING_FEED), SERVICE_BINDING_SOURCE],
    ran: answersSource(SERVICE_BINDING_SOURCE.data),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/businessservices/bindings/zpin/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/businessservices/bindings/zpin/versions/20260101000000/00001/content',
        headers: { Accept: 'application/json' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionDiff',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'service_binding',
      object_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    answers: [
      feedOf(SERVICE_BINDING_FEED),
      SERVICE_BINDING_SOURCE,
      SERVICE_BINDING_SOURCE_NEW,
    ],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/businessservices/bindings/zpin/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/businessservices/bindings/zpin/versions/20260101000000/00001/content',
        headers: { Accept: 'application/json' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/businessservices/bindings/zpin/versions/20260102000000/00002/content',
        headers: { Accept: 'application/json' },
        body: undefined,
      },
    ],
  },
  {
    // A class enhancement: the source code plugin's feed refused, one search
    // names the subtype, then each include's feed — declarations first.
    tool: 'GetObjectVersions',
    variant: 'onprem',
    stand: 'recording',
    args: { object_type: 'enhancement', object_name: 'ZPIN' },
    answers: [NO_PLUGIN, XH_SEARCH, feedOf(XH_E_FEED), feedOf(XH_EIMP_FEED)],
    ran: listsBoth(2),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/enhancements/enhoxhh/zpin/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=ZPIN&objectType=ENHO',
        headers: { Accept: 'application/xml' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/includes/zpin%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3De/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/programs/includes/zpin%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%3Deimp/source/main/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
    ],
  },
]);
