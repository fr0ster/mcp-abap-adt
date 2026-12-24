/**
 * Object tree reads, pinned on each variant on `recordingConnection` with
 * real adt-clients code: `GetObjectsByType` reads one type folder of a
 * package's node structure (a minimal class folder answers), and
 * `GetObjectNodeFromCache` answers a node of the list it cached and reads
 * the object its `OBJECT_URI` names (a minimal class document answers).
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { handleGetObjectsByType } from '../../../handlers/search/readonly/handleGetObjectsByType';
import { declareSystemKind } from '../../../lib/systemKind';
import { PIN_STAND_HOST, pinCases } from '../../helpers/pinCases';
import { recordingConnection } from '../../helpers/recordingConnection';

/** A package's class folder, as SAP's node structure answers it (shortened). */
const CLASS_FOLDER = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><asx:abap version="1.0" xmlns:asx="http://www.sap.com/abapxml"><asx:values><DATA><TREE_CONTENT><SEU_ADT_REPOSITORY_OBJ_NODE><OBJECT_TYPE>CLAS/OC</OBJECT_TYPE><OBJECT_NAME>ZCL_MCP_PIN</OBJECT_NAME><TECH_NAME>ZCL_MCP_PIN</TECH_NAME><OBJECT_URI>/sap/bc/adt/oo/classes/zcl_mcp_pin</OBJECT_URI><EXPANDABLE>X</EXPANDABLE></SEU_ADT_REPOSITORY_OBJ_NODE></TREE_CONTENT><CATEGORIES/><OBJECT_TYPES/></DATA></asx:values></asx:abap>',
};

/** The class the node's `OBJECT_URI` names. */
const CLASS_METADATA = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><class:abapClass xmlns:class="http://www.sap.com/adt/oo/classes" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="ZCL_MCP_PIN" adtcore:type="CLAS/OC"/>',
};

describe('GetObjectsByType node IDs', () => {
  const parent = {
    parent_name: '/DMO/FLIGHT_LEGACY',
    parent_tech_name: '/DMO/FLIGHT_LEGACY',
    parent_type: 'DEVC',
  };

  for (const variant of ['onprem', 'cloud'] as const) {
    it(`refuses malformed node IDs without sending a request (${variant})`, async () => {
      const connection = recordingConnection();
      declareSystemKind(connection, variant);
      for (const node_id of [
        'CLAS',
        'CLAS/OC',
        '',
        ' 29',
        '29\n',
        '-1',
        '2.9',
      ]) {
        const result = await handleGetObjectsByType(
          { connection, logger: undefined },
          { ...parent, node_id },
        );
        assert.equal(result.isError, true);
        assert.match(
          result.content[0]?.text ?? '',
          /^invalid_node_id:.*GetObjectStructure/,
        );
      }
      assert.deepStrictEqual(connection.requests, []);
    });

    it(`reports an empty level as inconclusive (${variant})`, async () => {
      const connection = recordingConnection([
        {
          status: 200,
          data: '<?xml version="1.0" encoding="utf-8"?><asx:abap version="1.0" xmlns:asx="http://www.sap.com/abapxml"><asx:values><DATA><TREE_CONTENT/><CATEGORIES/><OBJECT_TYPES/></DATA></asx:values></asx:abap>',
        },
      ]);
      declareSystemKind(connection, variant);
      const result = await handleGetObjectsByType(
        { connection, logger: undefined },
        { ...parent, node_id: '999999' },
      );
      assert.equal(result.isError, false);
      assert.equal(connection.requests.length, 1);
      assert.match(
        result.content[0]?.text ?? '',
        /# node_id 999999\n# count 0\n# note SAP returned no entries; cannot tell whether this node_id exists or is empty\./,
      );
    });

    it(`accepts an unpadded numeric node ID (${variant})`, async () => {
      const connection = recordingConnection([CLASS_FOLDER]);
      declareSystemKind(connection, variant);
      const result = await handleGetObjectsByType(
        { connection, logger: undefined },
        { ...parent, node_id: '29' },
      );
      assert.equal(result.isError, false);
      assert.equal(connection.requests.length, 1);
      assert.match(result.content[0]?.text ?? '', /# node_id 29\n# count 1/);
      assert.match(result.content[0]?.text ?? '', /CLAS\/OC\tZCL_MCP_PIN/);
    });
  }
});

/** The server's requests around a cached node's read, answered by what each is. */
const answerOf = (wire: { status: number; data: string }) => ({
  status: wire.status,
  headers: { 'content-type': 'application/xml' },
  text: wire.data,
});
const NODE_READS = [
  {
    method: 'POST',
    path: '/sap/bc/adt/repository/nodestructure',
    answer: answerOf(CLASS_FOLDER),
  },
  {
    method: 'GET',
    path: '/sap/bc/adt/oo/classes/zcl_mcp_pin',
    answer: answerOf(CLASS_METADATA),
  },
];
const NODE_MATCHED = {
  onprem: [
    { method: 'GET', path: '/sap/bc/adt/core/discovery' },
    { method: 'GET', path: '/sap/bc/adt/core/http/systeminformation' },
    { method: 'GET', path: '/sap/bc/adt/discovery' },
    { method: 'GET', path: '/sap/public/bc/icf/logoff' },
    ...NODE_READS,
  ],
  cloud: [
    { method: 'GET', path: '/sap/bc/adt/core/http/sessions' },
    { method: 'GET', path: '/sap/bc/adt/core/discovery' },
    { method: 'GET', path: '/sap/bc/adt/core/http/systeminformation' },
    { method: 'GET', path: '/sap/bc/adt/discovery' },
    { method: 'GET', path: '/sap/public/bc/icf/logoff' },
    ...NODE_READS,
  ],
};

/**
 * `SAP_SYSTEM_TYPE` stated as `variant` for the enclosing describe's
 * cases (the server's dispatch reads it), and restored after them.
 */
function statedAs(variant: 'onprem' | 'cloud'): void {
  let previous: string | undefined;
  before(() => {
    previous = process.env.SAP_SYSTEM_TYPE;
    process.env.SAP_SYSTEM_TYPE = variant;
  });
  after(() => {
    if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = previous;
  });
}

describe('onprem', () => {
  statedAs('onprem');
  pinCases([
    {
      tool: 'GetObjectsByType',
      variant: 'onprem',
      stand: 'recording',
      args: {
        parent_name: 'ZMCP_PIN_PKG',
        parent_tech_name: 'ZMCP_PIN_PKG',
        parent_type: 'DEVC/K',
        node_id: '000029',
      },
      answers: [CLASS_FOLDER],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=DEVC%2FK&parent_name=ZMCP_PIN_PKG&parent_tech_name=ZMCP_PIN_PKG&withShortDescriptions=true&node_id=000029',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>000029</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
      ],
    },
    {
      tool: 'GetObjectNodeFromCache',
      variant: 'onprem',
      stand: 'server',
      matched: NODE_MATCHED.onprem,
      before: [
        {
          tool: 'GetObjectsByType',
          args: {
            parent_name: 'ZMCP_PIN_PKG',
            parent_tech_name: 'ZMCP_PIN_PKG',
            parent_type: 'DEVC/K',
            node_id: '000029',
          },
        },
      ],
      args: {
        object_type: 'CLAS/OC',
        object_name: 'ZCL_MCP_PIN',
        tech_name: 'ZCL_MCP_PIN',
      },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_mcp_pin?version=active',
          headers: {
            accept: 'application/xml, application/json, text/plain, */*',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': '22cfed9f-0994-4002-a7e9-50d79fa03673',
            'sap-adt-request-id': '5a06f2ba5dc3432daac86a8601a426df',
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
  statedAs('cloud');
  pinCases([
    {
      tool: 'GetObjectsByType',
      variant: 'cloud',
      stand: 'recording',
      args: {
        parent_name: 'ZMCP_PIN_PKG',
        parent_tech_name: 'ZMCP_PIN_PKG',
        parent_type: 'DEVC/K',
        node_id: '000029',
      },
      answers: [CLASS_FOLDER],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/repository/nodestructure?parent_type=DEVC%2FK&parent_name=ZMCP_PIN_PKG&parent_tech_name=ZMCP_PIN_PKG&withShortDescriptions=true&node_id=000029',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml',
            'Content-Type':
              'application/vnd.sap.as+xml; charset=UTF-8; dataname=null',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>000029</TV_NODEKEY></DATA></asx:values></asx:abap>',
        },
      ],
    },
    {
      tool: 'GetObjectNodeFromCache',
      variant: 'cloud',
      stand: 'server',
      matched: NODE_MATCHED.cloud,
      before: [
        {
          tool: 'GetObjectsByType',
          args: {
            parent_name: 'ZMCP_PIN_PKG',
            parent_tech_name: 'ZMCP_PIN_PKG',
            parent_type: 'DEVC/K',
            node_id: '000029',
          },
        },
      ],
      args: {
        object_type: 'CLAS/OC',
        object_name: 'ZCL_MCP_PIN',
        tech_name: 'ZCL_MCP_PIN',
      },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_mcp_pin?version=active',
          headers: {
            accept: 'application/xml, application/json, text/plain, */*',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '59cfccd3-8e74-43de-a9be-6a978fb499a9',
            'sap-adt-request-id': '27b5563d6b3240daa8622c6aa1a086d7',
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
