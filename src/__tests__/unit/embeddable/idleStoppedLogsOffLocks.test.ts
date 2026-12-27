/**
 * The idle bound on an embedder's instance that holds a lock (#4, review
 * round 1; ported from the removed SSE suite in 26.6.0): the bound's stop
 * (`BaseMcpServer.idleStopped`) lets go of the lock's handle, so it logs the
 * instance's own SAP session off — the logoff releases the lock in SAP
 * (measured). A package lock held in a session of its own logs that session
 * off and keeps the main one. The instance lives on, and its next call logs
 * on afresh.
 *
 * No transport of the binaries reaches this path any more (stdio states no
 * idle bound; Streamable HTTP's pool ends its instance at the bound): it is
 * an embedder's, whose instance keeps a built connection — here built from
 * `x-sap-*` headers (`headerContext`), against the ADT stand-in, over an
 * in-memory MCP transport.
 *
 * The bound's timer is the idle mechanism's own `setTimeout`: a timeout of
 * the bound's 30 minutes is the bound's and is run here by `expire()`; every
 * other timer is the real one.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, it, mock } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import * as z from 'zod';
import { CompactModifyHandlersGroup } from '../../../../compact-modify/src/group';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import { noopLogger } from '../../../lib/handlerLogger';
import {
  defineTool,
  type HandlerEntry,
  type IHandlerGroup,
} from '../../../lib/handlers/interfaces';
import { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { headerContext } from '../../../lib/httpTransport/headerSource';
import { own } from '../../../lib/ownedConnections';
import { HeldLocks } from '../../../lib/state/heldLocks';
import {
  type AdtStandIn,
  adtStandIn,
  isLogoff,
} from '../../helpers/adtStandIn';

const MINUTE = 60_000;
const ISSUED = 'B92E65858E83454C783181344F429D4BFD8E395D';

/**
 * A package lock over RFC, as `connectionForPackageLock` keeps it: a session
 * of its own, owned by the instance in role `lock`, its handle held in
 * session `own`. The stand-in speaks no RFC, so the session is a stand-in
 * whose logoff is counted.
 */
const PACKAGE_HANDLE = 'PACKAGE_LOCK_HANDLE_PLACEHOLDER';
let packageLogoffs = 0;
const packageLock: HandlerEntry = defineTool(
  {
    name: 'HoldPackageLock',
    description: 'holds a package lock in a session of its own',
    inputSchema: z.object({}),
  },
  async (context) => {
    const session = {
      disconnect: async () => {
        packageLogoffs += 1;
      },
    };
    own(session, { role: 'lock' });
    context.heldLocks?.hold(PACKAGE_HANDLE, 'own');
    return { content: [{ type: 'text', text: 'held' }] };
  },
);
const packageLockGroup: IHandlerGroup = {
  getName: () => 'package-lock',
  registerHandlers: () => {},
  getHandlers: () => [packageLock],
};

/** An embedder's instance: a built connection from the request's headers. */
class EmbedderServer extends BaseMcpServer {
  constructor(sapUrl: string) {
    super({
      name: 'idle-embedder',
      version: '0.0.0',
      logger: noopLogger,
      systemType: 'onprem',
      stateIdleMinutes: 30,
      heldLocks: new HeldLocks(),
    });
    this.setConnectionContext(
      headerContext({
        'x-sap-url': sapUrl,
        'x-sap-client': '100',
        'x-sap-login': 'IDLE_USER',
        'x-sap-password': 'idle-password',
      }),
    );
    this.registerHandlers(
      new CompositeHandlersRegistry([
        new CompactModifyHandlersGroup(noConnectionContext()),
        packageLockGroup,
      ]),
    );
  }
}

let standIn: AdtStandIn;
let server: EmbedderServer;
let client: Client;
/** The bound's callbacks, armed and not cleared. */
let bound: Array<{ run: () => void; timer: ReturnType<typeof setTimeout> }>;

const realSetTimeout = global.setTimeout;
const realClearTimeout = global.clearTimeout;

const turns = async (n = 10) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r));
};

async function until(done: () => boolean, limitMs = 10_000): Promise<void> {
  const end = Date.now() + limitMs;
  while (!done()) {
    if (Date.now() > end) throw new Error('the condition never held');
    await new Promise((r) => realSetTimeout(r, 2));
  }
}

beforeEach(async () => {
  mock.method(console, 'error', () => {});
  bound = [];
  packageLogoffs = 0;
  mock.method(
    global,
    'setTimeout',
    (
      callback: (...args: unknown[]) => void,
      ms?: number,
      ...rest: unknown[]
    ) => {
      // The bound's 30 minutes; every other timer runs as ever.
      if (typeof ms === 'number' && ms === 30 * MINUTE) {
        // The bound's own timer stays armed, never firing on its own.
        const timer = realSetTimeout(() => {}, ms);
        timer.unref();
        bound.push({ run: () => callback(...rest), timer });
        return timer;
      }
      return realSetTimeout(callback, ms, ...rest);
    },
  );
  mock.method(global, 'clearTimeout', (timer?: NodeJS.Timeout) => {
    bound = bound.filter((each) => each.timer !== timer);
    realClearTimeout(timer);
  });
  standIn = await adtStandIn();
  server = new EmbedderServer(standIn.url);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'idle-embedder', version: '1' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
});

afterEach(async () => {
  await client.close();
  await server.terminalClose();
  mock.restoreAll();
  await standIn.close();
});

/** Runs the bound's last armed timer: its 30 minutes have passed. */
function expire(): void {
  const last = bound.pop();
  if (last === undefined) throw new Error('no idle bound is armed');
  realClearTimeout(last.timer);
  last.run();
}

const logoffs = () => standIn.requests.filter((r) => isLogoff(r.url)).length;

const call = async (name: string, args: Record<string, unknown>) => {
  const answer = await client.callTool({ name, arguments: args });
  return { isError: answer.isError === true };
};

it("the idle bound of an embedder's instance holding a lock logs its session off; the instance lives on and its next call logs on afresh", async () => {
  const locked = await call('HandlerWrite', {
    action: 'lock',
    object_type: 'CLASS',
    object_name: 'ZCL_IDLE',
  });
  assert.equal(locked.isError, false);
  await turns(20);
  assert.equal(logoffs(), 0);

  expire();
  await until(() => logoffs() === 1);

  // The handle went with the session: an unlock under it is refused before
  // any connection is taken — nothing sent, no logon either.
  const before = standIn.requests.length;
  const unlocked = await call('HandlerWrite', {
    action: 'unlock',
    object_type: 'CLASS',
    object_name: 'ZCL_IDLE',
    lock_handle: ISSUED,
  });
  assert.equal(unlocked.isError, true);
  assert.deepStrictEqual(standIn.requests.slice(before), []);

  // The instance is still usable: the next lock logs on afresh.
  const again = await call('HandlerWrite', {
    action: 'lock',
    object_type: 'CLASS',
    object_name: 'ZCL_IDLE',
  });
  assert.equal(again.isError, false);
  assert.equal(
    standIn.requests.slice(before).some((r) => r.url.includes('_action=LOCK')),
    true,
  );
});

it("the idle bound of an embedder's instance holding nothing it lets go of keeps the session", async () => {
  assert.equal(
    (
      await call('HandlerWrite', {
        action: 'lock',
        object_type: 'CLASS',
        object_name: 'ZCL_IDLE',
      })
    ).isError,
    false,
  );
  assert.equal(
    (
      await call('HandlerWrite', {
        action: 'unlock',
        object_type: 'CLASS',
        object_name: 'ZCL_IDLE',
        lock_handle: ISSUED,
      })
    ).isError,
    false,
  );
  await turns(20);
  // Nothing held: no bound is armed, and the session stays.
  assert.deepStrictEqual(bound, []);
  assert.equal(logoffs(), 0);
});

it("the idle bound of an embedder's instance holding a package lock logs that lock's own session off, and keeps the main one", async () => {
  // The main session first: a call that logs it on.
  assert.equal(
    (
      await call('HandlerWrite', {
        action: 'lock',
        object_type: 'CLASS',
        object_name: 'ZCL_IDLE',
      })
    ).isError,
    false,
  );
  assert.equal(
    (
      await call('HandlerWrite', {
        action: 'unlock',
        object_type: 'CLASS',
        object_name: 'ZCL_IDLE',
        lock_handle: ISSUED,
      })
    ).isError,
    false,
  );
  assert.equal((await call('HoldPackageLock', {})).isError, false);
  await turns(20);
  assert.equal(packageLogoffs, 0);

  expire();
  await until(() => packageLogoffs === 1);
  await turns(20);
  // No lock of the main session was let go: its session stays.
  assert.equal(logoffs(), 0);
});
