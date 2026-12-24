/**
 * `HandlerRepository` and `HandlerVersionHistory`, each action pinned on
 * each variant on `recordingConnection` with real adt-clients code: each
 * call sends what its core tool sends (`repositoryReads.test.ts` compares the
 * two). SAP's answers are the documents the corpus captured, or a minimal one
 * where it has none; a batch is refused (`404`), so the description reads on
 * its own. The type lookup answers a JSON item, which the server's
 * registration serialises: it is pinned through the server's dispatch, its
 * requests with the connection's logon, answered by what each is.
 */
import { after, before, describe } from 'node:test';
import { corpusBody } from '../../helpers/adtCorpus';
import { PIN_STAND_HOST, pinCases } from '../../helpers/pinCases';

/** A document the corpus captured, as SAP's answer. */
const captured = (name: string) => ({ status: 200, data: corpusBody(name) });

const INACTIVE = captured('activation-group-alone-s4-2025--02-inactiveobjects');
const TYPES = {
  onprem: captured('system-description-s4-2025--05-objecttypes'),
  cloud: captured('system-description-abap-cloud--05-objecttypes'),
};
const FOUND = captured('read-package-quick-search-mask--01-quick-search');
const NODES = captured('read-object-tree-structure--01-nodestructure');
/** A structure's source. */
const STRUCTURE = {
  status: 200,
  data: 'define structure zmcp_shr_stru {\n  fld : abap.char(1);\n}',
};
/** A transaction's properties, as SAP answers them (its facets shortened). */
const TRANSACTION = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><opr:objectProperties xmlns:opr="http://www.sap.com/adt/objectproperties"><opr:object text="Object Navigator" name="SE80" package="SEU" type="TRAN/T" expandable="true"/><opr:property facet="PACKAGE" name="SEU" displayName="Package" text="Development Environment"/><opr:property facet="TYPE" name="TRAN/T" displayName="Type"/></opr:objectProperties>',
};
/** A program and the include it names. */
const PROGRAM = { status: 200, data: 'REPORT zpin.\nINCLUDE zpin_top.\n' };
const INCLUDE = { status: 200, data: '* include ZPIN_TOP' };
/** The batch endpoint SAP does not have. */
const NO_BATCH = { status: 404, data: '' };

/** A class's version feed of two entries, and the two versions' sources. */
const CLASS_FEED = '/sap/bc/adt/oo/classes/zpin/includes/main/versions';
const entry = (stamp: string, id: string) =>
  `<atom:entry><atom:author><atom:name>PIN_USER</atom:name></atom:author><atom:content type="text/plain" src="${CLASS_FEED}/${stamp}/${id}/content"/><atom:id>${id}</atom:id><atom:updated>2026-01-01T00:00:00Z</atom:updated></atom:entry>`;
const FEED = {
  status: 200,
  data: `<?xml version="1.0" encoding="utf-8"?><atom:feed xmlns:atom="http://www.w3.org/2005/Atom"><atom:title>Version List</atom:title>${entry('20260102000000', '00002')}${entry('20260101000000', '00001')}</atom:feed>`,
};
const OLD = { status: 200, data: "WRITE 'old'." };
const NEW = { status: 200, data: "WRITE 'new'." };

/** The type lookup's requests: the logon and one read per DDIC kind, a data element found. */
const LOOKUP = [
  { method: 'GET', path: '/sap/bc/adt/core/discovery' },
  { method: 'GET', path: '/sap/bc/adt/core/http/systeminformation' },
  { method: 'GET', path: '/sap/bc/adt/discovery' },
  { method: 'GET', path: '/sap/public/bc/icf/logoff' },
  {
    method: 'GET',
    path: '/sap/bc/adt/ddic/dataelements/zmcp_shr_dtel',
    answer: {
      status: 200,
      headers: { 'content-type': 'application/xml' },
      text: corpusBody('read-metadata-data-element--01-ddic-dataelements'),
    },
  },
  ...['domains', 'structures', 'tabletypes'].map((kind) => ({
    method: 'GET',
    path: `/sap/bc/adt/ddic/${kind}/zmcp_shr_dtel`,
    answer: { status: 404, headers: {}, text: 'Resource not found' },
  })),
];
/** Per variant: ABAP cloud reads its session first. */
const LOOKUP_MATCHED = {
  onprem: LOOKUP,
  cloud: [{ method: 'GET', path: '/sap/bc/adt/core/http/sessions' }, ...LOOKUP],
};

/** The system kind the server reads, stated for a describe's cases and restored. */
function statedAs(kind: 'onprem' | 'cloud'): void {
  let was: string | undefined;
  before(() => {
    was = process.env.SAP_SYSTEM_TYPE;
    process.env.SAP_SYSTEM_TYPE = kind;
  });
  after(() => {
    if (was === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = was;
  });
}

describe('onprem', () => {
  pinCases([
    {
      tool: 'HandlerRepository',
      variant: 'onprem',
      stand: 'recording',
      args: { action: 'inactive_objects' },
      answers: [INACTIVE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/activation/inactiveobjects',
          headers: {
            Accept:
              'application/vnd.sap.adt.inactivectsobjects.v1+xml, application/xml;q=0.8',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRepository',
      variant: 'onprem',
      stand: 'recording',
      args: { action: 'transaction', transaction_name: 'SE80' },
      answers: [TRANSACTION],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/repository/informationsystem/objectproperties/values?uri=%2Fsap%2Fbc%2Fadt%2Fvit%2Fwb%2Fobject_type%2Ftrant%2Fobject_name%2FSE80',
          headers: {
            Accept:
              'application/vnd.sap.adt.repository.objproperties.result.v1+xml',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRepository',
      variant: 'onprem',
      stand: 'recording',
      args: { action: 'adt_types' },
      answers: [TYPES.onprem],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/repository/informationsystem/objecttypes?name=*&data=usedByProvider',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRepository',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'describe',
        objects: [{ name: 'TEST_MCP_SHR_PKG', type: 'package' }],
      },
      answers: [NO_BATCH, FOUND],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            'Content-Type':
              'multipart/mixed; boundary=batch_d6413136-7b78-40e4-aae3-a7afb5c7fd32',
            Accept: 'multipart/mixed',
          },
          body: '--batch_d6413136-7b78-40e4-aae3-a7afb5c7fd32\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=TEST_MCP_SHR_PKG&objectType=DEVC HTTP/1.1\r\nAccept: application/xml\r\n\r\n\r\n\r\n--batch_d6413136-7b78-40e4-aae3-a7afb5c7fd32--\r\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=TEST_MCP_SHR_PKG&objectType=DEVC',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRepository',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'object_list',
        parent_type: 'PROG/P',
        parent_name: 'ZPIN',
      },
      answers: [NO_BATCH, NODES],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            'Content-Type':
              'multipart/mixed; boundary=batch_886f0672-436e-443c-ae6b-cab659e55e01',
            Accept: 'multipart/mixed',
          },
          body: '--batch_886f0672-436e-443c-ae6b-cab659e55e01\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nPOST /sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=000000 HTTP/1.1\r\nAccept: application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml\r\nContent-Type: application/vnd.sap.as+xml; charset=UTF-8; dataname=null\r\nContent-Length: 181\r\n\r\n<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>000000</TV_NODEKEY></DATA></asx:values></asx:abap>\r\n\r\n--batch_886f0672-436e-443c-ae6b-cab659e55e01--\r\n',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=000000',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>000000</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=31',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>31</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=25',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>25</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=15',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>15</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=28',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>28</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=33',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>33</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=12',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>12</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=3',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>3</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
      ],
    },
    {
      tool: 'HandlerRepository',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'include_tree',
        object_type: 'PROG/P',
        object_name: 'ZPIN',
      },
      answers: [NO_BATCH, PROGRAM, INCLUDE],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            'Content-Type':
              'multipart/mixed; boundary=batch_cebd4569-61d3-4e6d-a7b3-922ff26d9aad',
            Accept: 'multipart/mixed',
          },
          body: '--batch_cebd4569-61d3-4e6d-a7b3-922ff26d9aad\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/programs/programs/zpin/source/main?version=active HTTP/1.1\r\nAccept: text/plain\r\n\r\n\r\n\r\n--batch_cebd4569-61d3-4e6d-a7b3-922ff26d9aad--\r\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zpin/source/main?version=active',
          headers: { Accept: 'text/plain' },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zpin_top/source/main?version=active',
          headers: { Accept: 'text/plain' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRepository',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'structures',
        structure_name: 'ZMCP_SHR_STRU',
        include_extensions: false,
      },
      answers: [NO_BATCH, STRUCTURE],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            'Content-Type':
              'multipart/mixed; boundary=batch_4ab3cb32-e860-4255-a51b-7850857253ed',
            Accept: 'multipart/mixed',
          },
          body: '--batch_4ab3cb32-e860-4255-a51b-7850857253ed\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/ddic/structures/zmcp_shr_stru/source/main?version=active HTTP/1.1\r\nAccept: text/plain\r\n\r\n\r\n\r\n--batch_4ab3cb32-e860-4255-a51b-7850857253ed--\r\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/structures/zmcp_shr_stru/source/main?version=active',
          headers: { Accept: 'text/plain' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerVersionHistory',
      variant: 'onprem',
      stand: 'recording',
      args: { action: 'list', object_type: 'class', object_name: 'ZPIN' },
      answers: [FEED],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zpin/includes/main/versions',
          headers: { Accept: 'application/atom+xml;type=feed' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerVersionHistory',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'source',
        object_type: 'class',
        content_uri: `${CLASS_FEED}/20260101000000/00001/content`,
      },
      answers: [OLD],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zpin/includes/main/versions/20260101000000/00001/content',
          headers: { Accept: 'text/plain' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerVersionHistory',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'diff',
        object_type: 'class',
        content_uri_from: `${CLASS_FEED}/20260101000000/00001/content`,
        content_uri_to: `${CLASS_FEED}/20260102000000/00002/content`,
      },
      answers: [OLD, NEW],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zpin/includes/main/versions/20260101000000/00001/content',
          headers: { Accept: 'text/plain' },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zpin/includes/main/versions/20260102000000/00002/content',
          headers: { Accept: 'text/plain' },
          body: undefined,
        },
      ],
    },
  ]);
});

describe('onprem, through the server', () => {
  statedAs('onprem');
  pinCases([
    {
      tool: 'HandlerRepository',
      variant: 'onprem',
      stand: 'server',
      matched: LOOKUP_MATCHED.onprem,
      args: { action: 'type_info', type_name: 'ZMCP_SHR_DTEL' },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'c1e2ecd5-a48f-4d7c-aa45-cc02fc0f548e',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': 'c1e2ecd5-a48f-4d7c-aa45-cc02fc0f548e',
            'sap-adt-request-id': '031780eecdbd44bcaf2e86a1d451b0b8',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/dataelements/zmcp_shr_dtel?version=workingArea',
          headers: {
            accept:
              'application/vnd.sap.adt.dataelements.v1+xml, application/vnd.sap.adt.dataelements.v2+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': 'c1e2ecd5-a48f-4d7c-aa45-cc02fc0f548e',
            'sap-adt-request-id': '69a90d58b85949cbac43345251f6be28',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/domains/zmcp_shr_dtel?version=workingArea',
          headers: {
            accept:
              'application/vnd.sap.adt.domains.v2+xml, application/vnd.sap.adt.domains.v1+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': 'c1e2ecd5-a48f-4d7c-aa45-cc02fc0f548e',
            'sap-adt-request-id': '8949cfc312af49baa3923eb0dfd94e3a',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/structures/zmcp_shr_dtel?version=workingArea',
          headers: {
            accept:
              'application/vnd.sap.adt.structures.v2+xml, application/vnd.sap.adt.structures.v1+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': 'c1e2ecd5-a48f-4d7c-aa45-cc02fc0f548e',
            'sap-adt-request-id': '36cd369d92604ccdaa3343b71432ff40',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/tabletypes/zmcp_shr_dtel?version=workingArea',
          headers: {
            accept: 'application/vnd.sap.adt.tabletype.v1+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': 'c1e2ecd5-a48f-4d7c-aa45-cc02fc0f548e',
            'sap-adt-request-id': 'ad543ee6ad504c1aabe05e55f492898b',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-request-id': '5d285abf0c75458badedb82bca210a73',
            'sap-adt-connection-id': 'c1e2ecd5-a48f-4d7c-aa45-cc02fc0f548e',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
  ]);
});

describe('cloud', () => {
  pinCases([
    {
      tool: 'HandlerRepository',
      variant: 'cloud',
      stand: 'recording',
      args: { action: 'inactive_objects' },
      answers: [INACTIVE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/activation/inactiveobjects',
          headers: {
            Accept:
              'application/vnd.sap.adt.inactivectsobjects.v1+xml, application/xml;q=0.8',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRepository',
      variant: 'cloud',
      stand: 'recording',
      args: { action: 'transaction', transaction_name: 'SE80' },
      answers: [TRANSACTION],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/repository/informationsystem/objectproperties/values?uri=%2Fsap%2Fbc%2Fadt%2Fvit%2Fwb%2Fobject_type%2Ftrant%2Fobject_name%2FSE80',
          headers: {
            Accept:
              'application/vnd.sap.adt.repository.objproperties.result.v1+xml',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRepository',
      variant: 'cloud',
      stand: 'recording',
      args: { action: 'adt_types' },
      answers: [TYPES.cloud],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/repository/informationsystem/objecttypes?name=*&data=usedByProvider',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRepository',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'describe',
        objects: [{ name: 'TEST_MCP_SHR_PKG', type: 'package' }],
      },
      answers: [NO_BATCH, FOUND],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            'Content-Type':
              'multipart/mixed; boundary=batch_5bbbd29e-d6f6-4bdd-a4a3-201631453738',
            Accept: 'multipart/mixed',
          },
          body: '--batch_5bbbd29e-d6f6-4bdd-a4a3-201631453738\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=TEST_MCP_SHR_PKG&objectType=DEVC HTTP/1.1\r\nAccept: application/xml\r\n\r\n\r\n\r\n--batch_5bbbd29e-d6f6-4bdd-a4a3-201631453738--\r\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=TEST_MCP_SHR_PKG&objectType=DEVC',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRepository',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'object_list',
        parent_type: 'PROG/P',
        parent_name: 'ZPIN',
      },
      answers: [NO_BATCH, NODES],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            'Content-Type':
              'multipart/mixed; boundary=batch_293b8c1f-09e3-4f94-a708-5129f236a212',
            Accept: 'multipart/mixed',
          },
          body: '--batch_293b8c1f-09e3-4f94-a708-5129f236a212\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nPOST /sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=000000 HTTP/1.1\r\nAccept: application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml\r\nContent-Type: application/vnd.sap.as+xml; charset=UTF-8; dataname=null\r\nContent-Length: 181\r\n\r\n<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>000000</TV_NODEKEY></DATA></asx:values></asx:abap>\r\n\r\n--batch_293b8c1f-09e3-4f94-a708-5129f236a212--\r\n',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=000000',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>000000</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=31',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>31</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=25',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>25</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=15',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>15</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=28',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>28</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=33',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>33</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=12',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>12</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=3',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>3</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
      ],
    },
    {
      tool: 'HandlerRepository',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'include_tree',
        object_type: 'PROG/P',
        object_name: 'ZPIN',
      },
      answers: [NO_BATCH, PROGRAM, INCLUDE],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            'Content-Type':
              'multipart/mixed; boundary=batch_ec34b9b8-6aec-4323-a701-ef7b3e8812b1',
            Accept: 'multipart/mixed',
          },
          body: '--batch_ec34b9b8-6aec-4323-a701-ef7b3e8812b1\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/programs/programs/zpin/source/main?version=active HTTP/1.1\r\nAccept: text/plain\r\n\r\n\r\n\r\n--batch_ec34b9b8-6aec-4323-a701-ef7b3e8812b1--\r\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zpin/source/main?version=active',
          headers: { Accept: 'text/plain' },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zpin_top/source/main?version=active',
          headers: { Accept: 'text/plain' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRepository',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'structures',
        structure_name: 'ZMCP_SHR_STRU',
        include_extensions: false,
      },
      answers: [NO_BATCH, STRUCTURE],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            'Content-Type':
              'multipart/mixed; boundary=batch_983250f6-237f-4f01-a23d-cd79e703a0e4',
            Accept: 'multipart/mixed',
          },
          body: '--batch_983250f6-237f-4f01-a23d-cd79e703a0e4\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/ddic/structures/zmcp_shr_stru/source/main?version=active HTTP/1.1\r\nAccept: text/plain\r\n\r\n\r\n\r\n--batch_983250f6-237f-4f01-a23d-cd79e703a0e4--\r\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/structures/zmcp_shr_stru/source/main?version=active',
          headers: { Accept: 'text/plain' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerVersionHistory',
      variant: 'cloud',
      stand: 'recording',
      args: { action: 'list', object_type: 'class', object_name: 'ZPIN' },
      answers: [FEED],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zpin/includes/main/versions',
          headers: { Accept: 'application/atom+xml;type=feed' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerVersionHistory',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'source',
        object_type: 'class',
        content_uri: `${CLASS_FEED}/20260101000000/00001/content`,
      },
      answers: [OLD],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zpin/includes/main/versions/20260101000000/00001/content',
          headers: { Accept: 'text/plain' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerVersionHistory',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'diff',
        object_type: 'class',
        content_uri_from: `${CLASS_FEED}/20260101000000/00001/content`,
        content_uri_to: `${CLASS_FEED}/20260102000000/00002/content`,
      },
      answers: [OLD, NEW],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zpin/includes/main/versions/20260101000000/00001/content',
          headers: { Accept: 'text/plain' },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zpin/includes/main/versions/20260102000000/00002/content',
          headers: { Accept: 'text/plain' },
          body: undefined,
        },
      ],
    },
  ]);
});

describe('cloud, through the server', () => {
  statedAs('cloud');
  pinCases([
    {
      tool: 'HandlerRepository',
      variant: 'cloud',
      stand: 'server',
      matched: LOOKUP_MATCHED.cloud,
      args: { action: 'type_info', type_name: 'ZMCP_SHR_DTEL' },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '83d048d4-87d0-4463-ac52-c0890cb4fe12',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '83d048d4-87d0-4463-ac52-c0890cb4fe12',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '83d048d4-87d0-4463-ac52-c0890cb4fe12',
            'sap-adt-request-id': '7968e3901e074740a6980e6096531935',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/dataelements/zmcp_shr_dtel?version=workingArea',
          headers: {
            accept:
              'application/vnd.sap.adt.dataelements.v1+xml, application/vnd.sap.adt.dataelements.v2+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '83d048d4-87d0-4463-ac52-c0890cb4fe12',
            'sap-adt-request-id': 'afe2e1818d804ca7ac5158d7272d814d',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/domains/zmcp_shr_dtel?version=workingArea',
          headers: {
            accept:
              'application/vnd.sap.adt.domains.v2+xml, application/vnd.sap.adt.domains.v1+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '83d048d4-87d0-4463-ac52-c0890cb4fe12',
            'sap-adt-request-id': 'ff31cf889f6b4de8a484e958509ee7d2',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/structures/zmcp_shr_dtel?version=workingArea',
          headers: {
            accept:
              'application/vnd.sap.adt.structures.v2+xml, application/vnd.sap.adt.structures.v1+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '83d048d4-87d0-4463-ac52-c0890cb4fe12',
            'sap-adt-request-id': 'ddc78124f1d246cda715d870ade66f58',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/tabletypes/zmcp_shr_dtel?version=workingArea',
          headers: {
            accept: 'application/vnd.sap.adt.tabletype.v1+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '83d048d4-87d0-4463-ac52-c0890cb4fe12',
            'sap-adt-request-id': 'e1e6d25b37c94de4acabc2409081b13c',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-request-id': 'd3ed4cc0316045d2a6d6e42011e2d9ab',
            'sap-adt-connection-id': '83d048d4-87d0-4463-ac52-c0890cb4fe12',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
  ]);
});
