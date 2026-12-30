import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { handleCreateLockObject } from '../../../handlers/lock_object/high/handleCreateLockObject';
import { handleDeleteLockObject } from '../../../handlers/lock_object/high/handleDeleteLockObject';
import { handleGetLockObject } from '../../../handlers/lock_object/high/handleGetLockObject';
import { handleUpdateLockObject } from '../../../handlers/lock_object/high/handleUpdateLockObject';
import {
  deletionCheckRefused,
  parseLockHandle,
  readLockObjectFields,
  replaceLockObjectXml,
} from '../../../handlers/lock_object/lockObjectApi';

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

const CHECK_NO =
  '<?xml version="1.0" encoding="utf-8"?>' +
  '<del:checkResponse xmlns:del="http://www.sap.com/adt/deletion" ' +
  'xmlns:adtcore="http://www.sap.com/adt/core">' +
  '<del:object del:isDeletable="false" adtcore:name="ZLOCK_OBJECT"/>' +
  '</del:checkResponse>';

interface SentRequest {
  method?: string;
  url?: string;
  data?: unknown;
  headers?: Record<string, string>;
}

function connectionAnswering(
  answer: (request: SentRequest) => { status: number; data: string },
) {
  const requests: SentRequest[] = [];
  const modes: string[] = [];
  const connection = {
    setSessionType(mode: string) {
      modes.push(mode);
    },
    async makeAdtRequest(request: SentRequest) {
      requests.push(request);
      const response = answer(request);
      return {
        status: response.status,
        statusText: 'OK',
        headers: {},
        data: response.data,
      };
    },
  };
  return { connection, requests, modes };
}

function payloadOf(result: {
  isError: boolean;
  content: Array<{ type: string; text: string }>;
}) {
  return JSON.parse(result.content[0]?.text ?? '{}');
}

describe('lock object wire documents', () => {
  it('reads the lock handle, deletion verdict and existing fields', () => {
    assert.equal(parseLockHandle(LOCK_XML), 'LOCK_HANDLE_1');
    assert.equal(deletionCheckRefused(CHECK_OK), false);
    assert.equal(deletionCheckRefused(CHECK_NO), true);
    assert.deepStrictEqual(readLockObjectFields(OBJECT_XML), {
      table: 'ZTABLE',
      mode: 'E',
      fields: ['MANDT'],
    });
  });

  it('updates the fields while keeping the rest of the document', () => {
    const patched = replaceLockObjectXml(OBJECT_XML, {
      description: 'New & <description>',
      primaryTable: 'ZTABLE2',
      lockMode: 'S',
      allowRfc: true,
      lockParameters: ['MANDT', 'KEY_FIELD'],
    });
    assert.match(
      patched,
      /adtcore:description="New &amp; &lt;description&gt;"/,
    );
    assert.match(
      patched,
      /<enqu:primaryTable><enqu:tableName>ZTABLE2<\/enqu:tableName><enqu:lockMode>S<\/enqu:lockMode><\/enqu:primaryTable>/,
    );
    assert.match(patched, /<enqu:allowRFC>true<\/enqu:allowRFC>/);
    assert.match(patched, /<enqu:fieldName>KEY_FIELD<\/enqu:fieldName>/);
    assert.match(patched, /ENQUEUE_ZLOCK_OBJECT/);
  });
});

describe('lock object handlers', () => {
  it('creates and activates a lock object', async () => {
    const { connection, requests } = connectionAnswering((request) =>
      request.url?.includes('/activation')
        ? { status: 200, data: '<activation/>' }
        : { status: 201, data: '' },
    );
    const result = await handleCreateLockObject(
      { connection, logger: undefined } as never,
      {
        lock_object_name: 'zlock_object',
        package_name: 'zpackage',
        transport_request: 'REQUEST_1',
        description: 'New description',
        primary_table_name: 'ztable',
        lock_mode: 'E',
        allow_rfc: false,
        lock_parameters: ['MANDT', 'key_field'],
        activate: true,
      },
    );
    assert.equal(result.isError, false);
    assert.deepStrictEqual(payloadOf(result), {
      success: true,
      lock_object_name: 'ZLOCK_OBJECT',
      package_name: 'ZPACKAGE',
      created_status: 201,
      activated: true,
      activation_status: 200,
    });
    assert.equal(requests.length, 2);
    assert.equal(
      requests[0]?.url,
      '/sap/bc/adt/ddic/lockobjects/sources?corrNr=REQUEST_1',
    );
    assert.match(String(requests[0]?.data), /adtcore:name="ZPACKAGE"/);
    assert.match(
      String(requests[0]?.data),
      /<enqu:fieldName>KEY_FIELD<\/enqu:fieldName>/,
    );
    assert.equal(
      requests[1]?.url,
      '/sap/bc/adt/activation?method=activate&preauditRequested=false',
    );
  });

  it('reads the requested version', async () => {
    const { connection, requests } = connectionAnswering(() => ({
      status: 200,
      data: OBJECT_XML,
    }));
    const result = await handleGetLockObject(
      { connection, logger: undefined } as never,
      { lock_object_name: 'zlock_object', version: 'inactive' },
    );
    assert.equal(result.isError, false);
    assert.equal(payloadOf(result).metadata, OBJECT_XML);
    assert.equal(
      requests[0]?.url,
      '/sap/bc/adt/ddic/lockobjects/sources/zlock_object?version=inactive',
    );
  });

  it('locks, patches the working copy, unlocks and activates an update', async () => {
    const { connection, requests, modes } = connectionAnswering((request) => {
      if (request.url?.includes('_action=LOCK')) {
        return { status: 200, data: LOCK_XML };
      }
      if (request.url?.includes('version=workingArea')) {
        return { status: 200, data: OBJECT_XML };
      }
      if (request.method === 'PUT') {
        return { status: 200, data: '' };
      }
      if (request.url?.includes('_action=UNLOCK')) {
        return { status: 200, data: '' };
      }
      return { status: 200, data: '<activation/>' };
    });
    const result = await handleUpdateLockObject(
      { connection, logger: undefined } as never,
      {
        lock_object_name: 'zlock_object',
        description: 'Updated',
        allow_rfc: true,
        activate: true,
      },
    );
    assert.equal(result.isError, false);
    assert.deepStrictEqual(payloadOf(result), {
      success: true,
      lock_object_name: 'ZLOCK_OBJECT',
      updated_status: 200,
      activated: true,
      activation_status: 200,
    });
    assert.equal(requests.length, 5);
    assert.equal(requests[2]?.method, 'PUT');
    assert.equal(
      requests[2]?.url,
      '/sap/bc/adt/ddic/lockobjects/sources/zlock_object?lockHandle=LOCK_HANDLE_1',
    );
    assert.match(String(requests[2]?.data), /adtcore:description="Updated"/);
    assert.deepStrictEqual(modes, [
      'stateful',
      'stateless',
      'stateful',
      'stateless',
    ]);
  });

  it('refuses to delete when the deletion check says no', async () => {
    const { connection, requests } = connectionAnswering(() => ({
      status: 200,
      data: CHECK_NO,
    }));
    const result = await handleDeleteLockObject(
      { connection, logger: undefined } as never,
      { lock_object_name: 'zlock_object' },
    );
    assert.equal(result.isError, true);
    assert.equal(requests.length, 1);
  });

  it('checks and deletes a lock object with its transport', async () => {
    const { connection, requests } = connectionAnswering((request) =>
      request.url?.includes('/deletion/check')
        ? { status: 200, data: CHECK_OK }
        : {
            status: 200,
            data:
              '<del:deletionResult xmlns:del="http://www.sap.com/adt/deletion">' +
              '<del:object del:isDeleted="true"/></del:deletionResult>',
          },
    );
    const result = await handleDeleteLockObject(
      { connection, logger: undefined } as never,
      { lock_object_name: 'zlock_object', transport_request: 'REQUEST_1' },
    );
    assert.equal(result.isError, false);
    assert.equal(payloadOf(result).deleted_status, 200);
    assert.equal(requests.length, 2);
    assert.match(
      String(requests[1]?.data),
      /<del:transportNumber>REQUEST_1<\/del:transportNumber>/,
    );
  });
});
