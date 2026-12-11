/**
 * One lock at a time in a session (the owner's rule): while the long
 * session holds a `HandlerLock` lock in its main SAP session, a second
 * `HandlerLock` lock is refused before anything is sent; after the unlock a
 * lock is taken again. A PACKAGE lock lives in a session of its own
 * (`packageSessions`) and does not count, either way.
 *
 * Runs in the unit suite on a recording connection; nothing leaves the
 * process.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import { recordingConnection } from '../../../src/__tests__/helpers/recordingConnection';
import {
  HeldLocks,
  SECOND_LOCK_WORDS,
  secondLockRefusal,
} from '../../../src/lib/state/heldLocks';
import { declareSystemKind } from '../../../src/lib/systemKind';
import { handleHandlerLock } from '../handlers/handleHandlerLock';

process.env.SAP_SYSTEM_TYPE = 'onprem';

const HANDLE = 'B92E65858E83454C783181344F429D4BFD8E395D';

/** A long session's context over a recording connection (every LOCK answered). */
function stand() {
  const connection = recordingConnection();
  declareSystemKind(connection, 'onprem');
  const heldLocks = new HeldLocks();
  const context = {
    connection,
    heldLocks,
    state: { handle: 'STATE_HANDLE_PLACEHOLDER' },
  } as unknown as HandlerContext;
  return { connection, heldLocks, context };
}

function textOf(answered: { content: readonly { text?: string }[] }): string {
  return answered.content[0]?.text ?? '';
}

describe('HandlerLock on the long session: one lock at a time', () => {
  it('lock A, then lock B is refused, nothing sent; after unlocking A, B locks', async () => {
    const { connection, heldLocks, context } = stand();
    const lockedA = await handleHandlerLock(context, {
      object_type: 'CLASS',
      object_name: 'ZCL_A',
    });
    assert.equal(lockedA.isError, false, textOf(lockedA));
    const sent = connection.requests.length;

    const refused = await handleHandlerLock(context, {
      object_type: 'CLASS',
      object_name: 'ZCL_B',
    });
    assert.equal(refused.isError, true);
    assert.ok(textOf(refused).includes(SECOND_LOCK_WORDS), textOf(refused));
    assert.equal(connection.requests.length, sent);

    const unlocked = await handleHandlerLock(context, {
      action: 'unlock',
      object_type: 'CLASS',
      object_name: 'ZCL_A',
      lock_handle: HANDLE,
    });
    assert.notEqual(unlocked.isError, true, textOf(unlocked));
    assert.equal(heldLocks.count(), 0);

    const lockedB = await handleHandlerLock(context, {
      object_type: 'CLASS',
      object_name: 'ZCL_B',
    });
    assert.equal(lockedB.isError, false, textOf(lockedB));
    assert.ok(
      connection.requests
        .slice(sent)
        .some(
          (request) =>
            request.url.includes('_action=LOCK') &&
            request.url.toLowerCase().includes('zcl_b'),
        ),
    );
  });

  it('a PACKAGE lock held in its own session does not block a lock in the main session', async () => {
    const { heldLocks, context } = stand();
    heldLocks.hold('PACKAGE_HANDLE', 'own');
    const locked = await handleHandlerLock(context, {
      object_type: 'CLASS',
      object_name: 'ZCL_A',
    });
    assert.equal(locked.isError, false, textOf(locked));
  });

  it('a PACKAGE lock is not refused by a lock held in the main session', () => {
    const heldLocks = new HeldLocks();
    heldLocks.hold(HANDLE, 'main');
    assert.equal(secondLockRefusal(heldLocks, 'own'), undefined);
    assert.equal(secondLockRefusal(heldLocks, 'main'), SECOND_LOCK_WORDS);
  });
});
