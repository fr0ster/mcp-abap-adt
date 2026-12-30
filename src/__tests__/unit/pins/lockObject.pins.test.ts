/**
 * The DDIC lock object tools (ENQU/DL), pinned on premise: creation with its
 * activation, reading a version, the lock-read-patch-unlock-activate update
 * window, and the checked deletion. On premise only; the recording stand
 * answers the documents each step expects.
 */
import { describe } from 'node:test';
import { pinCases } from '../../helpers/pinCases';

const OBJECT_XML =
  '<?xml version="1.0" encoding="utf-8"?>' +
  '<enqu:lockobject xmlns:enqu="http://www.sap.com/adt/ddic/enqu" ' +
  'xmlns:adtcore="http://www.sap.com/adt/core" ' +
  'adtcore:name="ZLOCK_OBJECT" adtcore:type="ENQU/DL" ' +
  'adtcore:description="Old description">' +
  '<adtcore:packageRef adtcore:name="ZPACKAGE"/>' +
  '<enqu:content>' +
  '<enqu:allowRFC>false</enqu:allowRFC>' +
  '<enqu:primaryTable><enqu:tableName>ZTABLE</enqu:tableName>' +
  '<enqu:lockMode>E</enqu:lockMode></enqu:primaryTable>' +
  '<enqu:secondaryTables/>' +
  '<enqu:lockParameters><enqu:lockParameter>' +
  '<enqu:parameterWanted>true</enqu:parameterWanted>' +
  '<enqu:parameterName>MANDT</enqu:parameterName>' +
  '<enqu:tableName>ZTABLE</enqu:tableName>' +
  '<enqu:fieldName>MANDT</enqu:fieldName>' +
  '</enqu:lockParameter></enqu:lockParameters>' +
  '<enqu:lockModules><enqu:lockModule adtcore:name="ENQUEUE_ZLOCK_OBJECT"/>' +
  '</enqu:lockModules>' +
  '</enqu:content></enqu:lockobject>';

const LOCK_XML =
  '<?xml version="1.0" encoding="utf-8"?>' +
  '<asx:abap xmlns:asx="http://www.sap.com/abapxml"><asx:values><DATA>' +
  '<LOCK_HANDLE>LOCK_HANDLE_1</LOCK_HANDLE></DATA></asx:values></asx:abap>';

const CHECK_OK =
  '<?xml version="1.0" encoding="utf-8"?>' +
  '<del:checkResponse xmlns:del="http://www.sap.com/adt/deletion" ' +
  'xmlns:adtcore="http://www.sap.com/adt/core">' +
  '<del:object del:isDeletable="true" adtcore:name="ZLOCK_OBJECT"/>' +
  '</del:checkResponse>';

const DELETED =
  '<?xml version="1.0" encoding="utf-8"?>' +
  '<del:deletionResult xmlns:del="http://www.sap.com/adt/deletion" ' +
  'xmlns:adtcore="http://www.sap.com/adt/core">' +
  '<del:object del:isDeleted="true" adtcore:name="ZLOCK_OBJECT"/>' +
  '</del:deletionResult>';

const CREATE_BODY =
  '<?xml version="1.0" encoding="UTF-8"?>' +
  '<enqu:lockobject xmlns:enqu="http://www.sap.com/adt/ddic/enqu" ' +
  'xmlns:adtcore="http://www.sap.com/adt/core" ' +
  'adtcore:description="New description" adtcore:name="ZLOCK_OBJECT" ' +
  'adtcore:type="ENQU/DL"><adtcore:packageRef adtcore:name="ZPACKAGE"/>' +
  '<enqu:content><enqu:allowRFC>false</enqu:allowRFC>' +
  '<enqu:primaryTable><enqu:tableName>ZTABLE</enqu:tableName>' +
  '<enqu:lockMode>E</enqu:lockMode></enqu:primaryTable>' +
  '<enqu:secondaryTables/><enqu:lockParameters>' +
  '<enqu:lockParameter><enqu:parameterWanted>true</enqu:parameterWanted>' +
  '<enqu:parameterName>MANDT</enqu:parameterName>' +
  '<enqu:tableName>ZTABLE</enqu:tableName>' +
  '<enqu:fieldName>MANDT</enqu:fieldName></enqu:lockParameter>' +
  '<enqu:lockParameter><enqu:parameterWanted>true</enqu:parameterWanted>' +
  '<enqu:parameterName>KEY_FIELD</enqu:parameterName>' +
  '<enqu:tableName>ZTABLE</enqu:tableName>' +
  '<enqu:fieldName>KEY_FIELD</enqu:fieldName></enqu:lockParameter>' +
  '</enqu:lockParameters></enqu:content></enqu:lockobject>';

const ACTIVATE_BODY =
  '<?xml version="1.0" encoding="UTF-8"?>' +
  '<adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">' +
  '<adtcore:objectReference ' +
  'adtcore:uri="/sap/bc/adt/ddic/lockobjects/sources/zlock_object" ' +
  'adtcore:name="ZLOCK_OBJECT"/></adtcore:objectReferences>';

const UPDATED_BODY =
  '<?xml version="1.0" encoding="utf-8"?>' +
  '<enqu:lockobject xmlns:enqu="http://www.sap.com/adt/ddic/enqu" ' +
  'xmlns:adtcore="http://www.sap.com/adt/core" ' +
  'adtcore:name="ZLOCK_OBJECT" adtcore:type="ENQU/DL" ' +
  'adtcore:description="Changed">' +
  '<adtcore:packageRef adtcore:name="ZPACKAGE"/><enqu:content>' +
  '<enqu:allowRFC>true</enqu:allowRFC>' +
  '<enqu:primaryTable><enqu:tableName>ZTABLE</enqu:tableName>' +
  '<enqu:lockMode>E</enqu:lockMode></enqu:primaryTable>' +
  '<enqu:secondaryTables/><enqu:lockParameters><enqu:lockParameter>' +
  '<enqu:parameterWanted>true</enqu:parameterWanted>' +
  '<enqu:parameterName>MANDT</enqu:parameterName>' +
  '<enqu:tableName>ZTABLE</enqu:tableName>' +
  '<enqu:fieldName>MANDT</enqu:fieldName></enqu:lockParameter>' +
  '</enqu:lockParameters><enqu:lockModules>' +
  '<enqu:lockModule adtcore:name="ENQUEUE_ZLOCK_OBJECT"/></enqu:lockModules>' +
  '</enqu:content></enqu:lockobject>';

const CHECK_BODY =
  '<?xml version="1.0" encoding="UTF-8"?>' +
  '<del:checkRequest xmlns:del="http://www.sap.com/adt/deletion" ' +
  'xmlns:adtcore="http://www.sap.com/adt/core">' +
  '<del:object adtcore:uri="/sap/bc/adt/ddic/lockobjects/sources/zlock_object"/>' +
  '</del:checkRequest>';

const DELETE_BODY =
  '<?xml version="1.0" encoding="UTF-8"?>' +
  '<del:deletionRequest xmlns:del="http://www.sap.com/adt/deletion" ' +
  'xmlns:adtcore="http://www.sap.com/adt/core">' +
  '<del:object adtcore:uri="/sap/bc/adt/ddic/lockobjects/sources/zlock_object">' +
  '<del:transportNumber>REQUEST_1</del:transportNumber>' +
  '</del:object></del:deletionRequest>';

describe('onprem', () => {
  pinCases([
    {
      tool: 'CreateLockObject',
      variant: 'onprem',
      stand: 'recording',
      args: {
        lock_object_name: 'zlock_object',
        package_name: 'zpackage',
        transport_request: 'REQUEST_1',
        description: 'New description',
        primary_table_name: 'ztable',
        lock_parameters: ['MANDT', 'KEY_FIELD'],
        activate: true,
      },
      answers: [
        { status: 201, data: '' },
        { status: 200, data: '<activation/>' },
      ],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/ddic/lockobjects/sources?corrNr=REQUEST_1',
          headers: {
            Accept: 'application/vnd.sap.adt.lockobjects.v1+xml',
            'Content-Type':
              'application/vnd.sap.adt.lockobjects.v1+xml; charset=utf-8',
          },
          body: CREATE_BODY,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/activation?method=activate&preauditRequested=false',
          headers: {
            Accept: 'application/xml',
            'Content-Type':
              'application/vnd.sap.adt.activation+xml; charset=utf-8',
          },
          body: ACTIVATE_BODY,
        },
      ],
    },
    {
      tool: 'GetLockObject',
      variant: 'onprem',
      stand: 'recording',
      args: { lock_object_name: 'zlock_object' },
      answers: [{ status: 200, data: OBJECT_XML }],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/lockobjects/sources/zlock_object?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.lockobjects.v1+xml',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'UpdateLockObject',
      variant: 'onprem',
      stand: 'recording',
      args: {
        lock_object_name: 'zlock_object',
        description: 'Changed',
        allow_rfc: true,
        activate: true,
      },
      answers: [
        { status: 200, data: LOCK_XML },
        { status: 200, data: OBJECT_XML },
        { status: 200, data: '' },
        { status: 200, data: '' },
        { status: 200, data: '<activation/>' },
      ],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/ddic/lockobjects/sources/zlock_object?_action=LOCK&accessMode=MODIFY',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.adt.lock.result+xml;q=0.9',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/lockobjects/sources/zlock_object?version=workingArea',
          headers: {
            Accept: 'application/vnd.sap.adt.lockobjects.v1+xml',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/ddic/lockobjects/sources/zlock_object?lockHandle=LOCK_HANDLE_1',
          headers: {
            Accept: 'application/vnd.sap.adt.lockobjects.v1+xml',
            'Content-Type':
              'application/vnd.sap.adt.lockobjects.v1+xml; charset=utf-8',
          },
          body: UPDATED_BODY,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/ddic/lockobjects/sources/zlock_object?_action=UNLOCK&lockHandle=LOCK_HANDLE_1',
          headers: {},
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/activation?method=activate&preauditRequested=false',
          headers: {
            Accept: 'application/xml',
            'Content-Type':
              'application/vnd.sap.adt.activation+xml; charset=utf-8',
          },
          body: ACTIVATE_BODY,
        },
      ],
    },
    {
      tool: 'DeleteLockObject',
      variant: 'onprem',
      stand: 'recording',
      args: {
        lock_object_name: 'zlock_object',
        transport_request: 'REQUEST_1',
      },
      answers: [
        { status: 200, data: CHECK_OK },
        { status: 200, data: DELETED },
      ],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/deletion/check',
          headers: {
            Accept: 'application/vnd.sap.adt.deletion.check.response.v1+xml',
            'Content-Type':
              'application/vnd.sap.adt.deletion.check.request.v1+xml',
          },
          body: CHECK_BODY,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/deletion/delete',
          headers: {
            Accept: 'application/vnd.sap.adt.deletion.response.v1+xml',
            'Content-Type': 'application/vnd.sap.adt.deletion.request.v1+xml',
          },
          body: DELETE_BODY,
        },
      ],
    },
  ]);
});
