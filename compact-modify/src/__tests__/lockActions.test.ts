/**
 * `HandlerWrite`'s lock and unlock: `lock` takes the lock and keeps it;
 * `unlock` releases it under the handle the lock gave, one UNLOCK request.
 * An unlock without its handle, or with a blank one, is refused, nothing
 * sent.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import { moduleMetadataDocument } from '../../../src/__tests__/helpers/functionModuleMetadata';
import { callLock } from '../../../src/__tests__/helpers/handlerWriteCalls';
import {
  LOCK_SUCCESS_XML,
  recordingConnection,
} from '../../../src/__tests__/helpers/recordingConnection';
import { eligible } from '../../../src/lib/batch/eligibility';
import { runWithRequestSignal } from '../../../src/lib/requestSignal';
import { HeldLocks } from '../../../src/lib/state/heldLocks';
import { declareSystemKind } from '../../../src/lib/systemKind';
import type { ToolResultLike } from '../../../src/lib/toolResult';

process.env.SAP_SYSTEM_TYPE = 'onprem';

const HANDLE = 'B92E65858E83454C783181344F429D4BFD8E395D';

/** The words of an unlock refused for its lock handle (§12), the whole issue: no path tail. */
const UNLOCK_NEEDS_HANDLE = 'lock_handle is required for unlock';

/** A context over a recording connection answering the lock, then the unlock. */
function stand() {
  const connection = recordingConnection([
    { data: LOCK_SUCCESS_XML },
    { data: '' },
  ]);
  declareSystemKind(connection, 'onprem');
  const heldLocks = new HeldLocks();
  const context = {
    connection,
    heldLocks,
    state: { handle: 'STATE_HANDLE_PLACEHOLDER' },
  } as unknown as HandlerContext;
  return { connection, heldLocks, context };
}

/** The text of an MCP answer's first block. */
function textOf(answered: ToolResultLike): string {
  const [first] = answered.content ?? [];
  return first !== undefined &&
    'text' in first &&
    typeof first.text === 'string'
    ? first.text
    : '';
}

describe('HandlerWrite: lock, then unlock', () => {
  it('locks, then unlocks under the handle it gave', async () => {
    const { connection, heldLocks, context } = stand();

    const locked = await callLock(context, {
      object_type: 'CLASS',
      object_name: 'ZCL_A',
    });
    assert.equal(locked.isError, false, textOf(locked));
    assert.deepStrictEqual(JSON.parse(textOf(locked)), {
      lock_handle: HANDLE,
      state_handle: 'STATE_HANDLE_PLACEHOLDER',
    });
    assert.equal(heldLocks.holds(HANDLE), true);
    assert.equal(connection.requests.length, 1);
    assert.ok(connection.requests[0]?.url.includes('_action=LOCK'));

    const unlocked = await callLock(context, {
      action: 'unlock',
      object_type: 'CLASS',
      object_name: 'ZCL_A',
      lock_handle: HANDLE,
    });
    assert.notEqual(unlocked.isError, true, textOf(unlocked));
    assert.equal(connection.requests.length, 2);
    assert.ok(connection.requests[1]?.url.includes('_action=UNLOCK'));
    assert.ok(connection.requests[1]?.url.includes(`lockHandle=${HANDLE}`));
    assert.equal(heldLocks.holds(HANDLE), false);
  });

  it('refuses an unlock without its lock handle, sending nothing', async () => {
    const { connection, context } = stand();
    await assert.rejects(
      callLock(context, {
        action: 'unlock',
        object_type: 'CLASS',
        object_name: 'ZCL_A',
      }),
      (error: Error) =>
        error.message.endsWith(`HandlerWrite: ${UNLOCK_NEEDS_HANDLE}`),
    );
    assert.equal(connection.requests.length, 0);
  });

  it('requires a lock_handle that says something for an unlock, on each variant, before any request', async () => {
    for (const variant of ['onprem', 'cloud'] as const) {
      const { connection, context } = stand();
      declareSystemKind(connection, variant);
      // Absent: the contract's `needs`.
      await assert.rejects(
        callLock(context, {
          action: 'unlock',
          object_type: 'CLASS',
          object_name: 'ZCL_A',
        }),
        (error: Error) =>
          error.message.endsWith(`HandlerWrite: ${UNLOCK_NEEDS_HANDLE}`),
      );
      // Blank: the group's rule (`WRITE_FILLED_NEEDS`), in the same words.
      for (const lock_handle of ['', '  ']) {
        const refused = await callLock(context, {
          action: 'unlock',
          object_type: 'CLASS',
          object_name: 'ZCL_A',
          lock_handle,
        });
        assert.equal(refused.isError, true, variant);
        assert.ok(
          textOf(refused).endsWith(
            `Invalid arguments for tool HandlerWrite: ${UNLOCK_NEEDS_HANDLE}`,
          ),
          textOf(refused),
        );
      }
      assert.equal(connection.requests.length, 0, variant);
      const unlocked = await callLock(context, {
        action: 'unlock',
        object_type: 'CLASS',
        object_name: 'ZCL_A',
        lock_handle: HANDLE,
      });
      // Past the rules: the handle is not held here, so nothing is sent.
      assert.equal(unlocked.isError, true, variant);
      assert.ok(textOf(unlocked).includes('lock_handle is not held'), variant);
    }
  });

  it('the batch table records an unlock only with its lock handle', () => {
    const unlock = {
      action: 'unlock',
      object_type: 'CLASS',
      object_name: 'ZCL_A',
    };
    assert.equal(eligible('HandlerWrite', unlock, 'http', 'compact').ok, false);
    assert.equal(
      eligible(
        'HandlerWrite',
        { ...unlock, lock_handle: HANDLE },
        'http',
        'compact',
      ).ok,
      true,
    );
  });
});

describe('HandlerWrite lock: where a PACKAGE lock lives', () => {
  it("over HTTP in the caller's session: held as that session's, so its end drops it", async () => {
    const { connection, heldLocks, context } = stand();
    const locked = await callLock(context, {
      object_type: 'PACKAGE',
      object_name: 'ZPKG',
    });
    assert.equal(locked.isError, false, textOf(locked));
    // On the caller's connection: no session of its own.
    assert.ok(connection.requests[0]?.url.includes('_action=LOCK'));
    assert.equal(heldLocks.holds(HANDLE), true);
    heldLocks.mainSessionEnded();
    assert.equal(heldLocks.holds(HANDLE), false);
  });
});

describe("HandlerWrite lock: a lock's release under the host's shutdown", () => {
  it('a function module: the shutdown during the group check sends no UNLOCK after it', async () => {
    const sent: string[] = [];
    let metadataReads = 0;
    let releaseGate: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    const connection = {
      async connect() {},
      async getBaseUrl() {
        return 'https://example.com';
      },
      getSessionId() {
        return null;
      },
      setSessionType() {},
      async makeAdtRequest(options: { method: string; url: string }) {
        const url = String(options.url);
        sent.push(`${options.method} ${url}`);
        if (url.includes('_action=LOCK')) {
          return {
            status: 200,
            statusText: 'OK',
            headers: {},
            data: LOCK_SUCCESS_XML,
          };
        }
        if (url.includes('/fmodules/z_fm_a') && !url.includes('_action=')) {
          metadataReads += 1;
          // The unlock's group check is held until the case lets it go.
          if (metadataReads === 2) await gate;
          return {
            status: 200,
            statusText: 'OK',
            headers: {},
            data: moduleMetadataDocument('Z_FM_A', 'ZFG_A'),
          };
        }
        return { status: 200, statusText: 'OK', headers: {}, data: '' };
      },
    };
    declareSystemKind(connection as never, 'onprem');
    const heldLocks = new HeldLocks();
    const context = {
      connection,
      heldLocks,
      state: { handle: 'STATE_HANDLE_PLACEHOLDER' },
    } as unknown as HandlerContext;
    const locked = await callLock(context, {
      object_type: 'FUNCTION_MODULE',
      object_name: 'ZFG_A|Z_FM_A',
    });
    assert.equal(locked.isError, false, textOf(locked));
    assert.equal(heldLocks.holds(HANDLE), true);
    const shutdown = new AbortController();
    const releasing = heldLocks.releaseHeld(shutdown.signal);
    let released: boolean | undefined;
    void releasing.then((answer) => {
      released = answer;
    });
    for (let i = 0; i < 200 && metadataReads < 2; i += 1) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    assert.equal(metadataReads, 2, sent.join(', '));
    shutdown.abort();
    releaseGate();
    for (let i = 0; i < 50; i += 1) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    assert.equal(released, false);
    assert.deepEqual(
      sent.filter((line) => line.includes('_action=UNLOCK')),
      [],
    );
  });

  it("an explicit unlock: the request's signal aborted during the group check sends no UNLOCK", async () => {
    const sent: string[] = [];
    let metadataReads = 0;
    let releaseGate: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    const connection = {
      async connect() {},
      async getBaseUrl() {
        return 'https://example.com';
      },
      getSessionId() {
        return null;
      },
      setSessionType() {},
      async makeAdtRequest(options: { method: string; url: string }) {
        const url = String(options.url);
        sent.push(`${options.method} ${url}`);
        if (url.includes('_action=LOCK')) {
          return {
            status: 200,
            statusText: 'OK',
            headers: {},
            data: LOCK_SUCCESS_XML,
          };
        }
        if (url.includes('/fmodules/z_fm_a') && !url.includes('_action=')) {
          metadataReads += 1;
          if (metadataReads === 2) await gate;
          return {
            status: 200,
            statusText: 'OK',
            headers: {},
            data: moduleMetadataDocument('Z_FM_A', 'ZFG_A'),
          };
        }
        return { status: 200, statusText: 'OK', headers: {}, data: '' };
      },
    };
    declareSystemKind(connection as never, 'onprem');
    const heldLocks = new HeldLocks();
    const context = {
      connection,
      heldLocks,
      state: { handle: 'STATE_HANDLE_PLACEHOLDER' },
    } as unknown as HandlerContext;
    const locked = await callLock(context, {
      object_type: 'FUNCTION_MODULE',
      object_name: 'ZFG_A|Z_FM_A',
    });
    assert.equal(locked.isError, false, textOf(locked));
    const request = new AbortController();
    const unlocking = runWithRequestSignal(request.signal, () =>
      callLock(context, {
        action: 'unlock',
        object_type: 'FUNCTION_MODULE',
        object_name: 'ZFG_A|Z_FM_A',
        lock_handle: HANDLE,
      }),
    );
    for (let i = 0; i < 200 && metadataReads < 2; i += 1) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    assert.equal(metadataReads, 2, sent.join(', '));
    request.abort();
    releaseGate();
    const unlocked = await unlocking;
    assert.equal(unlocked.isError, true);
    assert.deepEqual(
      sent.filter((line) => line.includes('_action=UNLOCK')),
      [],
    );
    // Still held: the lock was not released.
    assert.equal(heldLocks.holds(HANDLE), true);
  });
});
