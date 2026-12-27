/**
 * `HandlerLock`'s two actions (the owner's merge of `HandlerUnlock` into it):
 * `lock`, the default, takes the lock and keeps it; `unlock` releases it
 * under the handle the lock gave, one UNLOCK request — each answer as it was
 * before the merge. An unlock without its handle is refused, nothing sent.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import { moduleMetadataDocument } from '../../../src/__tests__/helpers/functionModuleMetadata';
import {
  LOCK_SUCCESS_XML,
  recordingConnection,
} from '../../../src/__tests__/helpers/recordingConnection';
import { eligible } from '../../../src/lib/batch/eligibility';
import { runWithRequestSignal } from '../../../src/lib/requestSignal';
import { HeldLocks } from '../../../src/lib/state/heldLocks';
import { declareSystemKind } from '../../../src/lib/systemKind';
import {
  handleHandlerLock,
  TOOL_DEFINITION,
  UNLOCK_NEEDS_HANDLE_WORDS,
} from '../handlers/handleHandlerLock';

process.env.SAP_SYSTEM_TYPE = 'onprem';

const HANDLE = 'B92E65858E83454C783181344F429D4BFD8E395D';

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
function textOf(answered: { content: readonly { text?: string }[] }): string {
  return answered.content[0]?.text ?? '';
}

describe('HandlerLock: lock, then unlock through the same tool', () => {
  it('locks with the default action, then unlocks under the handle it gave', async () => {
    const { connection, heldLocks, context } = stand();

    const locked = await handleHandlerLock(context, {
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

    const unlocked = await handleHandlerLock(context, {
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
    const refused = await handleHandlerLock(context, {
      action: 'unlock',
      object_type: 'CLASS',
      object_name: 'ZCL_A',
    });
    assert.equal(refused.isError, true);
    assert.ok(textOf(refused).includes(UNLOCK_NEEDS_HANDLE_WORDS));
    assert.equal(connection.requests.length, 0);
  });

  it('the schema requires lock_handle for an unlock, on each variant, before any connection', () => {
    for (const variant of ['onprem', 'cloud'] as const) {
      const schema = TOOL_DEFINITION.variants[variant].inputSchema;
      for (const lock_handle of [undefined, '', '  ']) {
        const parsed = schema.safeParse({
          action: 'unlock',
          object_type: 'CLASS',
          object_name: 'ZCL_A',
          ...(lock_handle === undefined ? {} : { lock_handle }),
        });
        assert.equal(parsed.success, false);
        assert.deepStrictEqual(
          parsed.error?.issues.map((issue) => [issue.path, issue.message]),
          [[['lock_handle'], UNLOCK_NEEDS_HANDLE_WORDS]],
        );
      }
      assert.equal(
        schema.safeParse({
          action: 'unlock',
          object_type: 'CLASS',
          object_name: 'ZCL_A',
          lock_handle: HANDLE,
        }).success,
        true,
      );
      assert.equal(
        schema.safeParse({ object_type: 'CLASS', object_name: 'ZCL_A' })
          .success,
        true,
      );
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

describe('HandlerLock: where a PACKAGE lock lives', () => {
  it("over HTTP in the caller's session: held as that session's, so its end drops it", async () => {
    const { connection, heldLocks, context } = stand();
    const locked = await handleHandlerLock(context, {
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

describe("HandlerLock: a lock's release under the host's shutdown", () => {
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
    const locked = await handleHandlerLock(context, {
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
    const locked = await handleHandlerLock(context, {
      object_type: 'FUNCTION_MODULE',
      object_name: 'ZFG_A|Z_FM_A',
    });
    assert.equal(locked.isError, false, textOf(locked));
    const request = new AbortController();
    const unlocking = runWithRequestSignal(request.signal, () =>
      handleHandlerLock(context, {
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
