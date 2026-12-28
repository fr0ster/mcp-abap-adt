/**
 * `HandlerWrite` `lock` with `object_type: FUNCTION_INCLUDE` (spec §8, last bullet):
 * the lock and the unlock of a function group's include, named by
 * `object_name` and `function_group_name`, are the requests
 * `UpdateFunctionInclude` sends for its own lock and unlock — so a compact
 * model can lock the include `HandlerWrite` `update` with part edits writes.
 *
 * Real adt-clients code runs over a recording connection. Pinned: the lock
 * and the unlock request equal `UpdateFunctionInclude`'s; without its group
 * the call is refused, nothing sent; the type is offered on premise and on
 * the cloud; and one compact chain — lock, partial update with that
 * handle, unlock — through a server instance.
 */

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { callLock } from '../../../src/__tests__/helpers/handlerWriteCalls';
import { holding } from '../../../src/__tests__/helpers/heldLocks';
import { jsonAt, listedJson } from '../../../src/__tests__/helpers/listedJson';
import { setSystemContext } from '../../../src/__tests__/helpers/processSystemContext';
import {
  type RecordedRequest,
  recordingConnection,
} from '../../../src/__tests__/helpers/recordingConnection';
import { TestMcpServer } from '../../../src/__tests__/helpers/TestMcpServer';
import {
  handleLockObject,
  TOOL_DEFINITION as LockObjectLow,
} from '../../../src/handlers/common/low/handleLockObject';
import { TOOL_DEFINITION as UnlockObjectLow } from '../../../src/handlers/common/low/handleUnlockObject';
import { handleUpdateFunctionInclude } from '../../../src/handlers/function_include/high/handleUpdateFunctionInclude';
import { WRITE_TYPES } from '../../../src/lib/compact/write/definitions';
import { noopLogger } from '../../../src/lib/handlerLogger';
import {
  defineTool,
  type HandlerContext,
  schemaOn,
  type ToolArgs,
} from '../../../src/lib/handlers/interfaces';
import { CompositeHandlersRegistry } from '../../../src/lib/handlers/registry/CompositeHandlersRegistry';
import { sourceHash } from '../../../src/lib/sourceParts/sourceHash';
import { resetSystemContextCache } from '../../../src/lib/systemContext';
import { declareSystemKind } from '../../../src/lib/systemKind';
import { CompactModifyHandlersGroup } from '../group';
import { TOOL_DEFINITION as HandlerWrite } from '../handlers/handleHandlerWrite';

/** The handle the recording connection's every LOCK answers. */
const ISSUED = 'B92E65858E83454C783181344F429D4BFD8E395D';
const INCLUDE_URL = '/sap/bc/adt/functions/groups/zfg/includes/lzfgtop';
const SOURCE = `${INCLUDE_URL}/source/main`;

const T = 'L1\nL2\nL3\nL4\nL5\n';
const M = 'L1\nL2\nX3\nL4\nL5\n';

before(() => {
  setSystemContext({ masterSystem: 'SID', responsible: 'SAPUSER01' });
});
after(() => resetSystemContextCache());

function connectionOn(variant: 'onprem' | 'cloud' = 'onprem') {
  const connection = recordingConnection();
  declareSystemKind(connection, variant);
  return connection;
}

const isLock = (r: RecordedRequest) =>
  r.url.includes('_action=LOCK') && !r.url.includes('_action=UNLOCK');
const isUnlock = (r: RecordedRequest) => r.url.includes('_action=UNLOCK');

/** What identifies a request on the wire: its method, address, headers and body. */
const wire = (r: RecordedRequest | undefined) =>
  r === undefined
    ? undefined
    : { method: r.method, url: r.url, headers: r.headers, data: r.data };

function textOf(answer: object): string {
  return JSON.stringify(Reflect.get(answer, 'content'));
}

describe('HandlerWrite lock FUNCTION_INCLUDE: the requests of UpdateFunctionInclude', () => {
  it("the lock and the unlock are UpdateFunctionInclude's own", async () => {
    const full = connectionOn();
    const updated = await handleUpdateFunctionInclude(
      { connection: full },
      {
        function_group_name: 'zfg',
        include_name: 'lzfgtop',
        source_code: T,
      },
    );
    assert.equal(updated.isError, false, textOf(updated));
    const fullLock = full.requests.find(isLock);
    const fullUnlock = full.requests.find(isUnlock);
    assert.ok(fullLock !== undefined && fullUnlock !== undefined);
    assert.equal(fullLock.url, `${INCLUDE_URL}?_action=LOCK&accessMode=MODIFY`);

    const compact = connectionOn();
    const context: HandlerContext = {
      connection: compact,
      heldLocks: holding(),
    };
    const locked = await callLock(context, {
      object_type: 'FUNCTION_INCLUDE',
      object_name: 'lzfgtop',
      function_group_name: 'zfg',
    });
    assert.equal(locked.isError, false, textOf(locked));
    assert.ok(textOf(locked).includes(ISSUED));
    const unlocked = await callLock(context, {
      action: 'unlock',
      object_type: 'FUNCTION_INCLUDE',
      object_name: 'lzfgtop',
      function_group_name: 'zfg',
      lock_handle: ISSUED,
    });
    assert.equal(unlocked.isError, false, textOf(unlocked));
    assert.equal(compact.requests.length, 2);
    assert.deepStrictEqual(wire(compact.requests[0]), wire(fullLock));
    assert.deepStrictEqual(wire(compact.requests[1]), wire(fullUnlock));
    // The unlock released the instance's lock.
    assert.equal(context.heldLocks?.holds(ISSUED), false);
  });

  for (const action of ['lock', 'unlock'] as const) {
    it(`${action} without function_group_name: refused, nothing sent`, async () => {
      const connection = connectionOn();
      const answer = await callLock(
        { connection, heldLocks: holding(ISSUED) },
        {
          action,
          object_type: 'FUNCTION_INCLUDE',
          object_name: 'lzfgtop',
          ...(action === 'unlock' ? { lock_handle: ISSUED } : {}),
        },
      );
      assert.equal(answer.isError, true);
      assert.ok(
        textOf(answer).includes(
          'function_group_name is required with object_type FUNCTION_INCLUDE',
        ),
        textOf(answer),
      );
      assert.deepStrictEqual(connection.requests, []);
    });
  }

  for (const action of ['lock', 'unlock'] as const) {
    it(`${action} with GROUP|INCLUDE in object_name: refused, nothing sent`, async () => {
      const connection = connectionOn();
      const answer = await callLock(
        { connection, heldLocks: holding(ISSUED) },
        {
          action,
          object_type: 'FUNCTION_INCLUDE',
          object_name: 'zfg|lzfgtop',
          function_group_name: 'zfg',
          ...(action === 'unlock' ? { lock_handle: ISSUED } : {}),
        },
      );
      assert.equal(answer.isError, true);
      assert.ok(
        textOf(answer).includes(
          'object_name names the include alone with object_type FUNCTION_INCLUDE',
        ),
        textOf(answer),
      );
      assert.deepStrictEqual(connection.requests, []);
    });
  }

  for (const action of ['lock', 'unlock'] as const) {
    it(`${action} with a | in function_group_name: refused, nothing sent`, async () => {
      const connection = connectionOn();
      const answer = await callLock(
        { connection, heldLocks: holding(ISSUED) },
        {
          action,
          object_type: 'FUNCTION_INCLUDE',
          object_name: 'lzfgtop',
          function_group_name: 'zfg|x',
          ...(action === 'unlock' ? { lock_handle: ISSUED } : {}),
        },
      );
      assert.equal(answer.isError, true);
      assert.ok(
        textOf(answer).includes(
          'function_group_name names the function group alone with object_type FUNCTION_INCLUDE',
        ),
        textOf(answer),
      );
      assert.deepStrictEqual(connection.requests, []);
    });
  }

  it('the low lock and unlock tools offer no function_include', async () => {
    for (const definition of [LockObjectLow, UnlockObjectLow]) {
      const kinds: unknown = Reflect.get(
        definition.inputSchema.shape.object_type,
        'options',
      );
      assert.ok(Array.isArray(kinds) && kinds.includes('function_module'));
      assert.equal(kinds.includes('function_include'), false, definition.name);
    }
    const connection = connectionOn();
    await assert.rejects(
      defineTool(LockObjectLow, handleLockObject).call(
        { connection },
        { object_type: 'function_include', object_name: 'ZFG|LZFGTOP' },
      ),
      /Invalid arguments for tool LockObjectLow/,
    );
    assert.deepStrictEqual(connection.requests, []);
  });

  it('is offered on premise and on the cloud, its group in parent_name', () => {
    for (const variant of ['onprem', 'cloud'] as const) {
      const listed = listedJson(schemaOn(HandlerWrite, variant));
      assert.ok(
        jsonAt(listed, 'object_type').enum?.includes('FUNCTION_INCLUDE'),
        variant,
      );
      assert.ok('parent_name' in (listed.properties ?? {}), variant);
      for (const action of ['lock', 'unlock'] as const) {
        assert.ok(
          WRITE_TYPES[action][variant].includes('FUNCTION_INCLUDE'),
          `${variant} ${action}`,
        );
      }
    }
  });
});

describe('the compact chain over a function group include', () => {
  it('HandlerWrite lock FUNCTION_INCLUDE, update with part edits under its handle, unlock', async () => {
    const connection = recordingConnection([
      undefined,
      { data: T },
      { data: T },
      undefined,
      { data: M },
      undefined,
    ]);
    declareSystemKind(connection, 'onprem');
    const context = { connection, logger: noopLogger, systemType: 'onprem' };
    const server = new TestMcpServer({
      connection,
      systemType: 'onprem',
      logger: noopLogger,
      handlersRegistry: new CompositeHandlersRegistry([
        new CompactModifyHandlersGroup(context),
      ]),
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'chain', version: '1' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    const call = async (name: string, args: ToolArgs) => {
      const answer = await client.callTool({ name, arguments: args });
      return { isError: answer.isError === true, text: textOf(answer) };
    };

    const locked = await call('HandlerWrite', {
      action: 'lock',
      object_type: 'FUNCTION_INCLUDE',
      object_name: 'lzfgtop',
      parent_name: 'zfg',
    });
    assert.equal(locked.isError, false, locked.text);
    assert.ok(locked.text.includes(ISSUED), locked.text);
    const written = await call('HandlerWrite', {
      action: 'update',
      part: 'edits',
      object_type: 'FUNCTION_GROUP',
      object_name: 'zfg',
      program_include: 'lzfgtop',
      source_hash: sourceHash(T),
      edits: [{ relative_to: 'include', diff: '@@ -3,1 +3,1 @@\n-L3\n+X3\n' }],
      lock_handle: ISSUED,
    });
    assert.equal(written.isError, false, written.text);
    const unlocked = await call('HandlerWrite', {
      action: 'unlock',
      object_type: 'FUNCTION_INCLUDE',
      object_name: 'lzfgtop',
      parent_name: 'zfg',
      lock_handle: ISSUED,
    });
    assert.equal(unlocked.isError, false, unlocked.text);
    // The handle is held no more: a second write under it is refused.
    const after = await call('HandlerWrite', {
      action: 'update',
      part: 'edits',
      object_type: 'FUNCTION_GROUP',
      object_name: 'zfg',
      program_include: 'lzfgtop',
      source_hash: sourceHash(M),
      edits: [{ relative_to: 'include', diff: '@@ -3,1 +3,1 @@\n-X3\n+Y3\n' }],
      lock_handle: ISSUED,
    });
    await client.close();
    assert.equal(after.isError, true);
    assert.ok(after.text.includes('lock_handle is not held by this instance'));

    assert.deepStrictEqual(
      connection.requests.map((r) => `${r.method} ${r.url}`),
      [
        `POST ${INCLUDE_URL}?_action=LOCK&accessMode=MODIFY`,
        `GET ${SOURCE}?version=active`,
        `GET ${SOURCE}?version=inactive`,
        `PUT ${SOURCE}?lockHandle=${ISSUED}`,
        `GET ${SOURCE}?version=inactive`,
        `POST ${INCLUDE_URL}?_action=UNLOCK&lockHandle=${ISSUED}`,
      ],
    );
    assert.equal(connection.requests[3]?.data, M);
  });
});
