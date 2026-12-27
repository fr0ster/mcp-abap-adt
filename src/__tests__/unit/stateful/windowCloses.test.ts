/**
 * A connection left stateful after its window. A read that follows a
 * tool's window on the same connection — stdio's kept one, a pooled HTTP
 * instance's — must run stateless and outside the lock's stateful context;
 * left stateful, it would run inside the old session, holding it open and
 * mixing another call into a lock's session.
 *
 * Against the stand-in, which records `x-sap-adt-sessiontype` and `Cookie`
 * per request: after an update, an activation, a lock, an unlock and a
 * check — also when the `LOCK` or the `UNLOCK` is refused — the next read is
 * stateless.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import type { StandInRequest } from '../../helpers/adtStandIn';
import {
  carriesContext,
  isActivation,
  isLock,
  isStateful,
  isUnlock,
  type StatefulStand,
  shown,
  statefulStand,
  toolRequests,
} from './harness';

const NAME = 'ZCL_PLACEHOLDER';
const SOURCE = 'CLASS zcl_placeholder DEFINITION. ENDCLASS.';
const HANDLE = 'B92E65858E83454C783181344F429D4BFD8E395D';

let s: StatefulStand;

beforeEach(async () => {
  s = await statefulStand([
    'UpdateClass',
    'ActivateClass',
    'GetClass',
    'HandlerWrite',
    'HandlerTest',
  ]);
});

afterEach(async () => {
  await s.close();
});

/** The next read on the connection: stateless, outside any context. */
async function expectTheNextReadStateless(): Promise<void> {
  const sent = toolRequests(
    await s.during(() => s.call('GetClass', { class_name: NAME })),
  );
  assert.ok(sent.length > 0);
  assert.deepStrictEqual(shown(sent.filter(isStateful)), []);
  assert.equal(sent.some(carriesContext), false);
}

/**
 * Runs a tool and asserts what it opened went out — a window that never
 * opened would make the next read's check vacuous.
 */
async function ran(
  name: string,
  args: Record<string, unknown>,
  opened: (r: StandInRequest) => boolean,
): Promise<void> {
  const sent = toolRequests(await s.during(() => s.call(name, args)));
  assert.ok(sent.filter(opened).length > 0);
}

const statefulLock = (r: StandInRequest) => isLock(r) && isStateful(r);
const statefulUnlock = (r: StandInRequest) => isUnlock(r) && isStateful(r);
const anyRequest = () => true;

it('after a full-binary update', async () => {
  await ran(
    'UpdateClass',
    { class_name: NAME, source_code: SOURCE },
    statefulUnlock,
  );
  await expectTheNextReadStateless();
});

it('after an update whose UNLOCK is refused', async () => {
  s.standIn.answer(isUnlock, 500);
  await ran(
    'UpdateClass',
    { class_name: NAME, source_code: SOURCE },
    statefulUnlock,
  );
  await expectTheNextReadStateless();
});

it('after an update whose LOCK is refused', async () => {
  s.standIn.answer(isLock, 403);
  await ran(
    'UpdateClass',
    { class_name: NAME, source_code: SOURCE },
    statefulLock,
  );
  await expectTheNextReadStateless();
});

it('after an activation', async () => {
  await ran('ActivateClass', { class_name: NAME }, isActivation);
  await expectTheNextReadStateless();
});

it("after compact's HandlerLock", async () => {
  await ran(
    'HandlerWrite',
    { action: 'lock', object_type: 'CLASS', object_name: NAME },
    statefulLock,
  );
  await expectTheNextReadStateless();
});

it("after compact's HandlerUnlock", async () => {
  await s.call('HandlerWrite', {
    action: 'lock',
    object_type: 'CLASS',
    object_name: NAME,
  });
  await ran(
    'HandlerWrite',
    {
      action: 'unlock',
      object_type: 'CLASS',
      object_name: NAME,
      lock_handle: HANDLE,
    },
    statefulUnlock,
  );
  await expectTheNextReadStateless();
});

it('after a check', async () => {
  await ran(
    'HandlerTest',
    { action: 'syntax', object_type: 'CLASS', object_name: NAME },
    anyRequest,
  );
  await expectTheNextReadStateless();
});
