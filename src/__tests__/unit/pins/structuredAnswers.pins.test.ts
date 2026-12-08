/** Requests for the read-only structured contracts on both served variants. */
import { corpusBody } from '../../helpers/adtCorpus';
import { envelopeResponse } from '../../helpers/batchEnvelope';
import { pinCases } from '../../helpers/pinCases';

const CLASS_SOURCE = {
  status: 200,
  data: 'CLASS zcl_pin DEFINITION. ENDCLASS.',
};
const TABLE_SOURCE = {
  status: 200,
  data: 'define table zpin { key id : abap.int4; }',
};
const CLASS_METADATA = {
  status: 200,
  data: corpusBody('read-metadata-class--01-classes-zbpmcpshriroot'),
};
const TABLE_METADATA = {
  status: 200,
  data: '<adtcore:metadata xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:packageRef adtcore:name="ZPIN"/></adtcore:metadata>',
};
const SEARCH = {
  status: 200,
  data: corpusBody('read-package-quick-search-mask--01-quick-search'),
};
const EMPTY_PACKAGE = envelopeResponse([
  {
    status: 200,
    body: '<asx:abap xmlns:asx="http://www.sap.com/abapxml"><asx:values><DATA><TREE_CONTENT/></DATA></asx:values></asx:abap>',
  },
]);

pinCases([
  {
    tool: 'GetClass',
    variant: 'onprem',
    stand: 'recording',
    args: { class_name: 'ZBP_MCP_SHR_I_ROOT', part: 'source' },
    answers: [CLASS_SOURCE],
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/oo/classes/zbp_mcp_shr_i_root/source/main?version=active',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetClass',
    variant: 'onprem',
    stand: 'recording',
    args: { class_name: 'ZBP_MCP_SHR_I_ROOT', part: 'metadata' },
    answers: [CLASS_METADATA],
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/oo/classes/zbp_mcp_shr_i_root?version=active',
        headers: {
          Accept:
            'application/vnd.sap.adt.oo.classes.v4+xml, application/vnd.sap.adt.oo.classes.v3+xml, application/vnd.sap.adt.oo.classes.v2+xml, application/vnd.sap.adt.oo.classes.v1+xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetTable',
    variant: 'onprem',
    stand: 'recording',
    args: { table_name: 'ZPIN', part: 'source' },
    answers: [TABLE_SOURCE],
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/tables/zpin/source/main?version=active',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetTable',
    variant: 'onprem',
    stand: 'recording',
    args: { table_name: 'ZPIN', part: 'metadata' },
    answers: [TABLE_METADATA],
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/tables/zpin?version=active',
        headers: {
          Accept:
            'application/vnd.sap.adt.blues.v1+xml, application/vnd.sap.adt.tables.v2+xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'SearchObject',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_name: 'ZCL_MCP_SHARED_CLS',
      object_type: 'CLAS/OC',
      detail: 'terse',
    },
    answers: [SEARCH],
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=ZCL_MCP_SHARED_CLS&objectType=CLAS',
        headers: { Accept: 'application/xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetPackageContents',
    variant: 'onprem',
    stand: 'recording',
    args: { package_name: 'ZPIN', detail: 'terse' },
    answers: [EMPTY_PACKAGE],
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/communication/batch',
        headers: {
          'Content-Type':
            'multipart/mixed; boundary=batch_4caf4de6-b6d4-4222-ae80-2807bda2d286',
          Accept: 'multipart/mixed',
        },
        body: '--batch_4caf4de6-b6d4-4222-ae80-2807bda2d286\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nPOST /sap/bc/adt/repository/nodestructure?parent_type=DEVC%2FK&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false HTTP/1.1\r\nAccept: application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml\r\nContent-Type: application/vnd.sap.as+xml; charset=UTF-8; dataname=null\r\nContent-Length: 181\r\n\r\n<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>000000</TV_NODEKEY></DATA></asx:values></asx:abap>\r\n\r\n--batch_4caf4de6-b6d4-4222-ae80-2807bda2d286--\r\n',
      },
    ],
  },
  {
    tool: 'GetClass',
    variant: 'cloud',
    stand: 'recording',
    args: { class_name: 'ZBP_MCP_SHR_I_ROOT', part: 'source' },
    answers: [CLASS_SOURCE],
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/oo/classes/zbp_mcp_shr_i_root/source/main?version=active',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetClass',
    variant: 'cloud',
    stand: 'recording',
    args: { class_name: 'ZBP_MCP_SHR_I_ROOT', part: 'metadata' },
    answers: [CLASS_METADATA],
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/oo/classes/zbp_mcp_shr_i_root?version=active',
        headers: {
          Accept:
            'application/vnd.sap.adt.oo.classes.v4+xml, application/vnd.sap.adt.oo.classes.v3+xml, application/vnd.sap.adt.oo.classes.v2+xml, application/vnd.sap.adt.oo.classes.v1+xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetTable',
    variant: 'cloud',
    stand: 'recording',
    args: { table_name: 'ZPIN', part: 'source' },
    answers: [TABLE_SOURCE],
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/tables/zpin/source/main?version=active',
        headers: { Accept: 'text/plain' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetTable',
    variant: 'cloud',
    stand: 'recording',
    args: { table_name: 'ZPIN', part: 'metadata' },
    answers: [TABLE_METADATA],
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/tables/zpin?version=active',
        headers: {
          Accept:
            'application/vnd.sap.adt.blues.v1+xml, application/vnd.sap.adt.tables.v2+xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'SearchObject',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_name: 'ZCL_MCP_SHARED_CLS',
      object_type: 'CLAS/OC',
      detail: 'terse',
    },
    answers: [SEARCH],
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=ZCL_MCP_SHARED_CLS&objectType=CLAS',
        headers: { Accept: 'application/xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetPackageContents',
    variant: 'cloud',
    stand: 'recording',
    args: { package_name: 'ZPIN', detail: 'terse' },
    answers: [EMPTY_PACKAGE],
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/communication/batch',
        headers: {
          'Content-Type':
            'multipart/mixed; boundary=batch_54f72fb9-3e9b-4be1-aaab-e72147ff8abb',
          Accept: 'multipart/mixed',
        },
        body: '--batch_54f72fb9-3e9b-4be1-aaab-e72147ff8abb\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nPOST /sap/bc/adt/repository/nodestructure?parent_type=DEVC%2FK&parent_name=ZPIN&parent_tech_name=ZPIN&withShortDescriptions=false HTTP/1.1\r\nAccept: application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml\r\nContent-Type: application/vnd.sap.as+xml; charset=UTF-8; dataname=null\r\nContent-Length: 181\r\n\r\n<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>000000</TV_NODEKEY></DATA></asx:values></asx:abap>\r\n\r\n--batch_54f72fb9-3e9b-4be1-aaab-e72147ff8abb--\r\n',
      },
    ],
  },
]);
