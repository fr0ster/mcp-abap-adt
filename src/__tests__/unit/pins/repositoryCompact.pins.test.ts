/**
 * `HandlerSearch`'s repository reads and `HandlerRead`, each action pinned on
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
const TRANSACTION = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><opr:objectProperties xmlns:opr="http://www.sap.com/adt/objectproperties"><opr:object text="Object Navigator" name="SE80" package="SEU" type="TRAN/T" expandable="true"/><opr:property facet="PACKAGE" name="SEU" displayName="Package" text="Development Environment"/><opr:property facet="TYPE" name="TRAN/T" displayName="Type"/></opr:objectProperties>',
};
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
      tool: 'HandlerSearch',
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
      // A transaction is read by HandlerRead (26.6.0), its properties as before.
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'TRANSACTION',
        object_name: 'SE80',
        part: 'metadata',
      },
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
      tool: 'HandlerSearch',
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
      tool: 'HandlerSearch',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'describe',
        objects: [{ object_name: 'TEST_MCP_SHR_PKG', object_type: 'package' }],
      },
      answers: [NO_BATCH, FOUND],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            'Content-Type':
              'multipart/mixed; boundary=batch_fd5bcc10-8ada-4284-aff0-74485a18632a',
            Accept: 'multipart/mixed',
          },
          body: '--batch_fd5bcc10-8ada-4284-aff0-74485a18632a\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=TEST_MCP_SHR_PKG&objectType=DEVC HTTP/1.1\r\nAccept: application/xml\r\n\r\n\r\n\r\n--batch_fd5bcc10-8ada-4284-aff0-74485a18632a--\r\n',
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
      tool: 'HandlerSearch',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'object_list',
        object_type: 'PROG/P',
        object_name: 'ZPIN',
      },
      answers: [NO_BATCH, NODES],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            'Content-Type':
              'multipart/mixed; boundary=batch_c68ce192-778e-4a95-a15e-d82db5a59ecf',
            Accept: 'multipart/mixed',
          },
          body: '--batch_c68ce192-778e-4a95-a15e-d82db5a59ecf\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nPOST /sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=000000 HTTP/1.1\r\nAccept: application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml\r\nContent-Type: application/vnd.sap.as+xml; charset=UTF-8; dataname=null\r\nContent-Length: 181\r\n\r\n<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>000000</TV_NODEKEY></DATA></asx:values></asx:abap>\r\n\r\n--batch_c68ce192-778e-4a95-a15e-d82db5a59ecf--\r\n',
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
      tool: 'HandlerSearch',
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
              'multipart/mixed; boundary=batch_bfa58810-e058-46b4-a577-609baf30ea2b',
            Accept: 'multipart/mixed',
          },
          body: '--batch_bfa58810-e058-46b4-a577-609baf30ea2b\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/ddic/structures/zmcp_shr_stru/source/main?version=active HTTP/1.1\r\nAccept: text/plain\r\n\r\n\r\n\r\n--batch_bfa58810-e058-46b4-a577-609baf30ea2b--\r\n',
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
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: { part: 'versions', object_type: 'CLASS', object_name: 'ZPIN' },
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
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: {
        part: 'version_source',
        object_type: 'CLASS',
        object_name: 'ZPIN',
        version_id: '00001',
      },
      answers: [FEED, OLD],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zpin/includes/main/versions',
          headers: { Accept: 'application/atom+xml;type=feed' },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zpin/includes/main/versions/20260101000000/00001/content',
          headers: { Accept: 'text/plain' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: {
        part: 'version_diff',
        object_type: 'CLASS',
        object_name: 'ZPIN',
        version_id_from: '00001',
        version_id_to: '00002',
      },
      answers: [FEED, OLD, NEW],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zpin/includes/main/versions',
          headers: { Accept: 'application/atom+xml;type=feed' },
          body: undefined,
        },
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
      tool: 'HandlerSearch',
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
            'sap-adt-connection-id': 'b8a7b3fe-dd5f-4efb-a7b6-cdb14c6696a1',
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
            'sap-adt-connection-id': 'b8a7b3fe-dd5f-4efb-a7b6-cdb14c6696a1',
            'sap-adt-request-id': '29ba74282b46494fa5ae4afa4e286fc8',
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
            'sap-adt-connection-id': 'b8a7b3fe-dd5f-4efb-a7b6-cdb14c6696a1',
            'sap-adt-request-id': 'ea6ca132812741cba0f0942e96564617',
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
            'sap-adt-connection-id': 'b8a7b3fe-dd5f-4efb-a7b6-cdb14c6696a1',
            'sap-adt-request-id': 'd960bc5ee0c04220a3398568ba0e329c',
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
            'sap-adt-connection-id': 'b8a7b3fe-dd5f-4efb-a7b6-cdb14c6696a1',
            'sap-adt-request-id': '60d652c8fe72497fa5741298d2241656',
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
            'sap-adt-connection-id': 'b8a7b3fe-dd5f-4efb-a7b6-cdb14c6696a1',
            'sap-adt-request-id': 'd71c7bb8766d431ea662933515d50cc3',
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
            'sap-adt-request-id': 'a26494448ebf476dab339a64b03acd57',
            'sap-adt-connection-id': 'b8a7b3fe-dd5f-4efb-a7b6-cdb14c6696a1',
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
      tool: 'HandlerSearch',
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
      // A transaction is read by HandlerRead (26.6.0), its properties as before.
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'TRANSACTION',
        object_name: 'SE80',
        part: 'metadata',
      },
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
      tool: 'HandlerSearch',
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
      tool: 'HandlerSearch',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'describe',
        objects: [{ object_name: 'TEST_MCP_SHR_PKG', object_type: 'package' }],
      },
      answers: [NO_BATCH, FOUND],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            'Content-Type':
              'multipart/mixed; boundary=batch_fdb33bdd-8e77-4fbe-aeab-c3de65954412',
            Accept: 'multipart/mixed',
          },
          body: '--batch_fdb33bdd-8e77-4fbe-aeab-c3de65954412\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=TEST_MCP_SHR_PKG&objectType=DEVC HTTP/1.1\r\nAccept: application/xml\r\n\r\n\r\n\r\n--batch_fdb33bdd-8e77-4fbe-aeab-c3de65954412--\r\n',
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
      tool: 'HandlerSearch',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'object_list',
        object_type: 'PROG/P',
        object_name: 'ZPIN',
      },
      answers: [NO_BATCH, NODES],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            'Content-Type':
              'multipart/mixed; boundary=batch_cdd9b428-6ac9-431e-a5ee-e507353b0683',
            Accept: 'multipart/mixed',
          },
          body: '--batch_cdd9b428-6ac9-431e-a5ee-e507353b0683\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nPOST /sap/bc/adt/repository/nodestructure?parent_type=PROG%2FP&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false&node_id=000000 HTTP/1.1\r\nAccept: application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml\r\nContent-Type: application/vnd.sap.as+xml; charset=UTF-8; dataname=null\r\nContent-Length: 181\r\n\r\n<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>000000</TV_NODEKEY></DATA></asx:values></asx:abap>\r\n\r\n--batch_cdd9b428-6ac9-431e-a5ee-e507353b0683--\r\n',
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
      tool: 'HandlerSearch',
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
              'multipart/mixed; boundary=batch_2bfeb007-a2bd-4107-a8d5-f4a0f3fd4112',
            Accept: 'multipart/mixed',
          },
          body: '--batch_2bfeb007-a2bd-4107-a8d5-f4a0f3fd4112\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nGET /sap/bc/adt/ddic/structures/zmcp_shr_stru/source/main?version=active HTTP/1.1\r\nAccept: text/plain\r\n\r\n\r\n\r\n--batch_2bfeb007-a2bd-4107-a8d5-f4a0f3fd4112--\r\n',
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
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'recording',
      args: { part: 'versions', object_type: 'CLASS', object_name: 'ZPIN' },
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
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'recording',
      args: {
        part: 'version_source',
        object_type: 'CLASS',
        object_name: 'ZPIN',
        version_id: '00001',
      },
      answers: [FEED, OLD],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zpin/includes/main/versions',
          headers: { Accept: 'application/atom+xml;type=feed' },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zpin/includes/main/versions/20260101000000/00001/content',
          headers: { Accept: 'text/plain' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'recording',
      args: {
        part: 'version_diff',
        object_type: 'CLASS',
        object_name: 'ZPIN',
        version_id_from: '00001',
        version_id_to: '00002',
      },
      answers: [FEED, OLD, NEW],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zpin/includes/main/versions',
          headers: { Accept: 'application/atom+xml;type=feed' },
          body: undefined,
        },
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
      tool: 'HandlerSearch',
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
            'sap-adt-connection-id': '74971f9c-600f-4eef-af6a-e8de82d651ef',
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
            'sap-adt-connection-id': '74971f9c-600f-4eef-af6a-e8de82d651ef',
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
            'sap-adt-connection-id': '74971f9c-600f-4eef-af6a-e8de82d651ef',
            'sap-adt-request-id': 'e5a9e7acc18c4686a588250dcc68388c',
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
            'sap-adt-connection-id': '74971f9c-600f-4eef-af6a-e8de82d651ef',
            'sap-adt-request-id': 'af5fb6e29905467ba9770fb31c521bc7',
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
            'sap-adt-connection-id': '74971f9c-600f-4eef-af6a-e8de82d651ef',
            'sap-adt-request-id': 'f51e609766f44a5cafc7440a16dd2bfc',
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
            'sap-adt-connection-id': '74971f9c-600f-4eef-af6a-e8de82d651ef',
            'sap-adt-request-id': '60c4879b928743d4ab80019277479dfb',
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
            'sap-adt-connection-id': '74971f9c-600f-4eef-af6a-e8de82d651ef',
            'sap-adt-request-id': '5684daf85a534aaaa05ded9fa3b3dd32',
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
            'sap-adt-request-id': '07b1eff4cbb14f3ca0ab806e72d2d7b8',
            'sap-adt-connection-id': '74971f9c-600f-4eef-af6a-e8de82d651ef',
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
