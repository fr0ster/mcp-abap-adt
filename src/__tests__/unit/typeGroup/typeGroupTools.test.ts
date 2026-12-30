/**
 * The type group (`TYPE/DG`) tools, driven through the real adt-clients
 * against a recording connection: what each tool sends, and what it
 * refuses before sending anything. The writes are on premise only: ABAP
 * cloud refuses a type group's create `403` EU/519 (`S_DEVELOP`, measured
 * on the trial 2026-11-28 and 2026-11-30).
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { handleCreateTypeGroup } from '../../../handlers/type_group/high/handleCreateTypeGroup';
import { handleDeleteTypeGroup } from '../../../handlers/type_group/high/handleDeleteTypeGroup';
import { handleUpdateTypeGroup } from '../../../handlers/type_group/high/handleUpdateTypeGroup';
import { handleActivateTypeGroup } from '../../../handlers/type_group/low/handleActivateTypeGroup';
import {
  handleGetTypeGroup,
  handleGetTypeGroupPart,
} from '../../../handlers/type_group/readonly/handleGetTypeGroup';
import { resetSystemContextCache } from '../../../lib/systemContext';
import { declareSystemKind } from '../../../lib/systemKind';
import { INACTIVE_LIST_URL } from '../../helpers/inactiveList';
import { setSystemContext } from '../../helpers/processSystemContext';
import {
  type RecordingConnection,
  recordingConnection,
} from '../../helpers/recordingConnection';

const previous = process.env.SAP_SYSTEM_TYPE;

beforeEach(() => {
  process.env.SAP_SYSTEM_TYPE = 'onprem';
  setSystemContext({
    masterSystem: 'SYSTEM_PLACEHOLDER',
    responsible: 'USER_PLACEHOLDER',
  });
});

afterEach(() => {
  resetSystemContextCache();
  if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
  else process.env.SAP_SYSTEM_TYPE = previous;
});

const TYPE_GROUPS = '/sap/bc/adt/ddic/typegroups';
const V3 = 'application/vnd.sap.adt.ddic.typegroups.v3+xml';
const HANDLE = 'B92E65858E83454C783181344F429D4BFD8E395D';
const LOCK_URL = `${TYPE_GROUPS}/ZTG1?_action=LOCK&accessMode=MODIFY`;
const UNLOCK_URL = `${TYPE_GROUPS}/ZTG1?_action=UNLOCK&lockHandle=${HANDLE}`;

/** A recording connection that notes the session type of each request. */
function sessionRecording(): RecordingConnection & {
  readonly sessions: string[];
} {
  const inner = recordingConnection();
  const sessions: string[] = [];
  let current = 'stateless';
  return {
    ...inner,
    sessions,
    setSessionType(type) {
      current = type;
    },
    async makeAdtRequest(options) {
      sessions.push(current);
      return inner.makeAdtRequest(options);
    },
  };
}

const ctx = (connection: RecordingConnection) => ({
  connection,
  logger: undefined,
});

describe('GetTypeGroup', () => {
  for (const kind of ['onprem', 'cloud'] as const) {
    it(`reads the source in one GET on ${kind}`, async () => {
      const connection = recordingConnection([{ data: 'TYPE-POOL ztg1.' }]);
      declareSystemKind(connection, kind);
      const result = await handleGetTypeGroup(ctx(connection), {
        type_group_name: 'ztg1',
      });
      assert.equal(result.isError, false, result.content[0]?.text);
      assert.deepStrictEqual(
        connection.requests.map((r) => `${r.method} ${r.url}`),
        [`GET ${TYPE_GROUPS}/ZTG1/source/main?version=active`],
      );
      assert.equal(connection.requests[0]?.headers?.Accept, 'text/plain');
    });

    it(`reads the metadata in one GET with the v3 Accept on ${kind}`, async () => {
      const connection = recordingConnection([
        { data: '<atypgr:abapTypeGroup adtcore:name="ZTG1"/>' },
      ]);
      declareSystemKind(connection, kind);
      const result = await handleGetTypeGroupPart(ctx(connection), {
        type_group_name: 'ztg1',
        part: 'metadata',
      });
      assert.equal(result.isError, false, result.content[0]?.text);
      assert.equal(connection.requests.length, 1);
      assert.equal(connection.requests[0]?.method, 'GET');
      assert.equal(
        connection.requests[0]?.url,
        `${TYPE_GROUPS}/ZTG1?version=active`,
      );
      assert.equal(connection.requests[0]?.headers?.Accept, V3);
    });
  }
});

describe('CreateTypeGroup', () => {
  it('sends one POST to the type groups collection with the type group document', async () => {
    const connection = recordingConnection();
    const result = await handleCreateTypeGroup(ctx(connection), {
      type_group_name: 'ztg1',
      package_name: 'ZP',
      description: 'A type group',
    });
    assert.equal(result.isError, false, result.content[0]?.text);
    assert.equal(connection.requests.length, 1);
    const [sent] = connection.requests;
    assert.equal(sent?.method, 'POST');
    assert.equal(sent?.url, TYPE_GROUPS);
    const body = String(sent?.data);
    assert.ok(body.includes('<atypgr:abapTypeGroup'));
    assert.ok(body.includes('adtcore:name="ZTG1"'));
    assert.ok(body.includes('adtcore:type="TYPE/DG"'));
    assert.ok(body.includes('adtcore:description="A type group"'));
    assert.ok(body.includes('<adtcore:packageRef adtcore:name="ZP"/>'));
    assert.equal(sent?.headers?.Accept, V3);
    assert.equal(sent?.headers?.['Content-Type'], V3);
  });

  it('is refused variant_not_served on a connection declared cloud, sending nothing', async () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'cloud');
    const result = await handleCreateTypeGroup(ctx(connection), {
      type_group_name: 'ztg1',
      package_name: 'ZP',
    });
    assert.equal(result.isError, true);
    assert.ok(result.content[0]?.text.includes('variant_not_served'));
    assert.equal(connection.requests.length, 0);
  });
});

describe('UpdateTypeGroup', () => {
  it('locks stateful, writes the source stateless under the handle, unlocks stateful', async () => {
    const connection = sessionRecording();
    const result = await handleUpdateTypeGroup(ctx(connection), {
      type_group_name: 'ztg1',
      source_code: 'TYPE-POOL ztg1.',
      transport_request: 'K1',
    });
    assert.equal(result.isError, false, result.content[0]?.text);
    assert.deepStrictEqual(
      connection.requests.map((r) => `${r.method} ${r.url}`),
      [
        `POST ${LOCK_URL}`,
        `PUT ${TYPE_GROUPS}/ZTG1/source/main?lockHandle=${HANDLE}&corrNr=K1`,
        `POST ${UNLOCK_URL}`,
      ],
    );
    assert.deepStrictEqual(connection.sessions, [
      'stateful',
      'stateless',
      'stateful',
    ]);
    assert.equal(connection.requests[1]?.data, 'TYPE-POOL ztg1.');
    assert.equal(
      connection.requests[1]?.headers?.['Content-Type'],
      'text/plain; charset=utf-8',
    );
  });

  it('adds one activation POST naming the type group after the unlock when activate is true', async () => {
    const connection = sessionRecording();
    const result = await handleUpdateTypeGroup(ctx(connection), {
      type_group_name: 'ztg1',
      source_code: 'x',
      activate: true,
    });
    assert.equal(result.isError, false, result.content[0]?.text);
    assert.equal(connection.requests.length, 5);
    assert.equal(connection.requests[4]?.url, INACTIVE_LIST_URL);
    const activation = connection.requests[3];
    assert.ok(activation?.url.includes('/sap/bc/adt/activation'));
    assert.ok(String(activation?.data).includes(`${TYPE_GROUPS}/ZTG1`));
  });

  it('is refused variant_not_served on a connection declared cloud, sending nothing', async () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'cloud');
    const result = await handleUpdateTypeGroup(ctx(connection), {
      type_group_name: 'ztg1',
      source_code: 'x',
    });
    assert.equal(result.isError, true);
    assert.equal(connection.requests.length, 0);
  });
});

describe('DeleteTypeGroup', () => {
  it('locks, sends one DELETE under the handle, and unlocks', async () => {
    const connection = sessionRecording();
    const result = await handleDeleteTypeGroup(ctx(connection), {
      type_group_name: 'ztg1',
    });
    assert.equal(result.isError, false, result.content[0]?.text);
    assert.deepStrictEqual(
      connection.requests.map((r) => `${r.method} ${r.url}`),
      [
        `POST ${LOCK_URL}`,
        `DELETE ${TYPE_GROUPS}/ZTG1?lockHandle=${HANDLE}`,
        `POST ${UNLOCK_URL}`,
      ],
    );
  });

  it('is refused variant_not_served on a connection declared cloud, sending nothing', async () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'cloud');
    const result = await handleDeleteTypeGroup(ctx(connection), {
      type_group_name: 'ztg1',
    });
    assert.equal(result.isError, true);
    assert.equal(connection.requests.length, 0);
  });
});

describe('ActivateTypeGroup', () => {
  it('sends one activation POST naming the type group', async () => {
    const connection = recordingConnection();
    const result = await handleActivateTypeGroup(ctx(connection), {
      type_group_name: 'ztg1',
    });
    assert.equal(result.isError, false, result.content[0]?.text);
    assert.equal(connection.requests.length, 2);
    assert.equal(connection.requests[1]?.url, INACTIVE_LIST_URL);
    assert.ok(connection.requests[0]?.url.includes('/sap/bc/adt/activation'));
    assert.ok(
      String(connection.requests[0]?.data).includes(`${TYPE_GROUPS}/ZTG1`),
    );
  });
});
