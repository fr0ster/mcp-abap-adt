/**
 * The logoff matrix (the owner's rule: when a run is interrupted, every SAP
 * session it opened is logged off — first so that no session leaks, and so
 * that the locks an UNLOCK did not end go with it). For each interruption —
 * a stop, the host's shutdown (`owner.killAll()`), the process's shutdown
 * (the process latch, then the real `logOffAtOnce`: `killAll`, `forceClose`,
 * `interrupt`) — arriving at each point of a run, the start included (before
 * the runner is ready, while the first `freshConnection` is pending), on the
 * server's path and on the exporter's: every connection the run opened, a
 * PACKAGE lock's own session included, gets its logoff exactly once through
 * the connection-ends registry (`endConnection`), none is left owned
 * (`ownedConnections`), and no package lock's session record is left. A
 * shutdown logs every connection off before anything SAP holds — a LOCK, an
 * UNLOCK, a handler, a pending factory — answers: it waits on none of them.
 *
 * Runs in the unit suite on a fake runner child and fake connections;
 * nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { latch, resetProcessLatchForTests } from '../../../lib/activeTools';
import { noopLogger } from '../../../lib/handlerLogger';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import { own, ownedConnections } from '../../../lib/ownedConnections';
import {
  connectionHoldingPackageLock,
  registerFreshConnectionFactory,
} from '../../../lib/packageSessions';
import * as exporterContextModule from '../../../lib/scriptRuns/exporterContext';
import {
  type ExporterRunInput,
  exporterRunContext,
  type RunEntry,
} from '../../../lib/scriptRuns/exporterContext';
import { ConnectionUsers } from '../../../lib/scriptRuns/identity';
import { logOffAtOnce } from '../../../lib/shutdownSequence';
import { declareSystemKind } from '../../../lib/systemKind';
import {
  CALLER,
  deferred,
  type FakeChild,
  type FakeConnection,
  READ_ONLY_TEST_TOOLS,
  type Stand,
  sapConnection,
  settledWithin,
  stand,
  testEntries,
  turns,
  until,
} from './runHarness';

/** The handle a lock answers on the stands. */
const HANDLE = 'B92E65858E83454C783181344F429D4BFD8E395D';
const CLASS_LOCK = {
  action: 'lock',
  object_type: 'CLASS',
  object_name: 'ZCL_A',
};

/** What a case holds at SAP, and what it saw. */
interface Wire {
  /** The connections made for the run, in order: every one must log off once. */
  readonly opened: FakeConnection[];
  holdLock: boolean;
  holdUnlock: boolean;
  /** The open (counted from 1) whose connect never settles until it ends. */
  hangAt: number | undefined;
  rfc: boolean;
  locksSeen: number;
  unlocksSeen: number;
  readonly lockGate: ReturnType<typeof deferred<void>>;
  readonly unlockGate: ReturnType<typeof deferred<void>>;
  /** The open (counted from 1) held before its connection exists: a pending `freshConnection`. */
  holdOpenAt: number | undefined;
  opens: number;
  readonly openGate: ReturnType<typeof deferred<void>>;
  /** Each open's wait, before its connection exists. */
  arrive(): Promise<void>;
  /** A connection of the run: recorded, held at SAP as the case says. */
  make(): FakeConnection;
  /** Every gate the case holds at SAP or in the factory, let go. */
  release(): void;
}

function wire(events: string[]): Wire {
  const w: Wire = {
    opened: [],
    holdLock: false,
    holdUnlock: false,
    hangAt: undefined,
    rfc: false,
    locksSeen: 0,
    unlocksSeen: 0,
    lockGate: deferred(),
    unlockGate: deferred(),
    holdOpenAt: undefined,
    opens: 0,
    openGate: deferred(),
    arrive: async () => {
      w.opens += 1;
      if (w.opens === w.holdOpenAt) await w.openGate.promise;
    },
    release: () => {
      w.lockGate.resolve();
      w.unlockGate.resolve();
      w.openGate.resolve();
    },
    make: () => {
      const connection = sapConnection(
        `c${w.opened.length + 1}`,
        'RUN_USER',
        events,
      );
      const answer = connection.makeAdtRequest.bind(connection);
      connection.makeAdtRequest = (async (request) => {
        if (request.url.includes('_action=LOCK')) {
          w.locksSeen += 1;
          if (w.holdLock) await w.lockGate.promise;
        }
        if (request.url.includes('_action=UNLOCK')) {
          w.unlocksSeen += 1;
          if (w.holdUnlock) await w.unlockGate.promise;
        }
        return answer(request);
      }) as IAbapConnection['makeAdtRequest'];
      if (w.rfc) {
        connection.getConfig = () => ({ connectionType: 'rfc' }) as never;
      }
      if (w.opened.length + 1 === w.hangAt) {
        // Its connect settles only when it is ended (its socket gone).
        const ended = deferred();
        const disconnect = connection.disconnect?.bind(connection);
        connection.disconnect = async () => {
          ended.reject(new Error('the connection ended'));
          await disconnect?.();
        };
        connection.connect = () => ended.promise;
      }
      w.opened.push(connection);
      return connection;
    },
  };
  return w;
}

/** A run on one path: its start asked on the stand (`launch`), or started with its child ready. */
interface Path {
  readonly name: 'server' | 'exporter';
  /** The start asked, its answer not awaited (it settles once the child is ready). */
  launch(
    s: Stand,
    w: Wire,
  ): Promise<{ readonly answer: ReturnType<Stand['owner']['start']> }>;
}

/** `path`'s run, its child ready. */
async function started(
  path: Path,
  s: Stand,
  w: Wire,
): Promise<{ handle: string; child: FakeChild }> {
  return ready(s, (await path.launch(s, w)).answer);
}

async function ready(
  s: Stand,
  answer: ReturnType<Stand['owner']['start']>,
): Promise<{ handle: string; child: FakeChild }> {
  await until(() => s.runner.children.length === 1);
  const child = s.runner.children[0];
  assert.ok(child !== undefined);
  child.ready();
  const started = await settledWithin(answer);
  assert.ok('handle' in started && started.state === 'running');
  return { handle: started.handle, child };
}

/** The server's path: the snapshot's own opener, as `openFreshConnection` opens. */
const SERVER: Path = {
  name: 'server',
  launch: async (s, w) => ({
    answer: s.owner.start({
      ...s.input(),
      snapshot: {
        ...s.snapshot,
        openConnection: async (born) => {
          await w.arrive();
          const connection = w.make();
          own(connection, { role: 'fresh' });
          born?.(connection);
          // A lock session opened from it comes from the host's factory.
          registerFreshConnectionFactory(connection, async () => {
            await w.arrive();
            return w.make();
          });
          await connection.connect();
          return connection;
        },
      },
    }),
  }),
};

/** The wrapping a real exporter hands a run's context. */
async function exporterWrap(
  exporter: HandlerExporter,
): Promise<ExporterRunInput['wrap']> {
  let wrap: ExporterRunInput['wrap'] | undefined;
  const taken = new Error('the wrapping was taken');
  const spy = mock.method(
    exporterContextModule,
    'exporterRunContext',
    (input: ExporterRunInput) => {
      wrap = input.wrap;
      throw taken;
    },
  );
  try {
    const runScript = exporter
      .getHandlerEntries()
      .find((entry) => entry.toolDefinition.name === 'RunScript');
    assert.ok(runScript !== undefined);
    await assert.rejects(
      runScript.call(
        { connection: sapConnection('from', 'RUN_USER'), logger: noopLogger },
        { script: 'return 1' } as never,
      ),
      (thrown) => thrown === taken,
    );
  } finally {
    spy.mock.restore();
  }
  assert.ok(wrap !== undefined);
  return wrap;
}

/** The exporter's path: the run's connections from its factory. */
const EXPORTER: Path = {
  name: 'exporter',
  launch: async (s, w) => {
    const exporter = new HandlerExporter({
      includeReadOnly: false,
      includeHighLevel: false,
      includeSystem: false,
      includeSearch: false,
      systemType: 'onprem',
      scriptRuns: {
        owner: s.owner,
        tools: { admit: () => ({ allowed: true }) },
        freshConnection: async () => sapConnection('unused', 'RUN_USER'),
      },
    });
    const wrap = await exporterWrap(exporter);
    const raw = [
      ...testEntries({ seen: s.seen, gate: s.gate.promise, events: s.events }),
      ...compactModifyEntries(),
    ];
    const entries = new Map<string, RunEntry>(
      raw.map((entry) => [
        entry.toolDefinition.name,
        {
          entry,
          readOnly: READ_ONLY_TEST_TOOLS.has(entry.toolDefinition.name),
        },
      ]),
    );
    // The starting connection, of the kind the host declared; the run's
    // connections carry its transport.
    const from = Object.assign(sapConnection('from', 'RUN_USER'), {
      ...(w.rfc
        ? { getConfig: () => ({ connectionType: 'rfc' }) as never }
        : {}),
    });
    declareSystemKind(from, 'onprem');
    const build = exporterRunContext({
      entries,
      wrap,
      users: new ConnectionUsers(),
      scripted: { caller: CALLER, admit: () => ({ allowed: true }) },
      runConnections: {
        from,
        factory: async () => {
          await w.arrive();
          return w.make();
        },
      },
      exporter: { logger: noopLogger, strategies: {}, systemType: 'onprem' },
    });
    return {
      answer: s.owner.start({
        instance: s.instance,
        runs: s.runs,
        script: 'return 1',
        context: (run, parallelCalls) => build(run, parallelCalls),
      }),
    };
  },
};

/** The answer the child got to call `id`. */
async function answered(child: FakeChild, id: number): Promise<void> {
  await until(() =>
    child.sent.some(
      (message) => message.type === 'answer' && message.id === id,
    ),
  );
}

/** Where the interruption comes: the run driven there. */
const POINTS: ReadonlyArray<
  readonly [string, (s: Stand, w: Wire, child: FakeChild) => Promise<void>]
> = [
  [
    "a session's connection still connecting",
    async (_s, w, child) => {
      w.hangAt = 2;
      child.call(1, 'Echo', { text: 'opens session 1' }, [], 1);
      await until(() => w.opened.length === 2);
    },
  ],
  [
    'an ordinary call',
    async (s, _w, child) => {
      child.call(1, 'Wait', {}, [], 0);
      await until(() => s.events.includes('tool Wait'));
    },
  ],
  [
    'a HandlerLock LOCK',
    async (_s, w, child) => {
      w.holdLock = true;
      child.call(1, 'HandlerWrite', CLASS_LOCK);
      await until(() => w.locksSeen === 1);
    },
  ],
  [
    'an explicit UNLOCK',
    async (_s, w, child) => {
      child.call(1, 'HandlerWrite', CLASS_LOCK);
      await answered(child, 1);
      w.holdUnlock = true;
      child.call(2, 'HandlerWrite', {
        ...CLASS_LOCK,
        action: 'unlock',
        lock_handle: HANDLE,
      });
      await until(() => w.unlocksSeen === 1);
    },
  ],
  [
    "the cleanup's UNLOCK",
    async (_s, w, child) => {
      child.call(1, 'HandlerWrite', CLASS_LOCK);
      await answered(child, 1);
      w.holdUnlock = true;
      child.done('done');
      await until(() => w.unlocksSeen === 1);
    },
  ],
  [
    'an RFC PACKAGE lock on its own session',
    async (_s, w, child) => {
      w.rfc = true;
      w.holdLock = true;
      child.call(1, 'HandlerWrite', {
        action: 'lock',
        object_type: 'PACKAGE',
        object_name: 'ZPKG',
      });
      await until(
        () =>
          w.locksSeen === 1 ||
          child.sent.some((message) => message.type === 'answer'),
      );
      assert.equal(w.locksSeen, 1, JSON.stringify(child.sent.at(-1)));
    },
  ],
  [
    'an RFC PACKAGE lock held on its own session',
    async (_s, w, child) => {
      w.rfc = true;
      child.call(1, 'HandlerWrite', {
        action: 'lock',
        object_type: 'PACKAGE',
        object_name: 'ZPKG',
      });
      await answered(child, 1);
      assert.equal(w.locksSeen, 1);
    },
  ],
  [
    "a call waiting for its session's turn",
    async (s, _w, child) => {
      child.call(1, 'Wait', {}, [], 0);
      await until(() => s.events.includes('tool Wait'));
      child.call(2, 'Echo', { text: 'queued' }, [], 0);
      await turns();
    },
  ],
  [
    'the script returned, a lock left',
    async (_s, _w, child) => {
      child.call(1, 'HandlerWrite', CLASS_LOCK);
      await answered(child, 1);
      child.done('done');
    },
  ],
];

/** An interruption, and whether it is a shutdown (which waits on nothing SAP holds). */
interface Interruption {
  readonly name: string;
  readonly shutdown: boolean;
  interrupt(s: Stand, handle: () => string): void;
}

const INTERRUPTIONS: readonly Interruption[] = [
  {
    name: 'a stop',
    shutdown: false,
    interrupt: (s, handle) => {
      void s.owner.stop(handle(), s.runs, 'stop');
    },
  },
  {
    name: "the host's shutdown (killAll)",
    shutdown: true,
    interrupt: (s) => {
      s.owner.killAll();
    },
  },
  {
    name: "the process's shutdown (latch, then logOffAtOnce: killAll, forceClose, interrupt)",
    shutdown: true,
    interrupt: (s) => {
      // As the shutdown sequence starts: the process latch in the tick, then
      // the orderly run's logoffs at once.
      latch();
      void logOffAtOnce(s.owner);
    },
  },
];

/** Where the interruption comes during the start: the run launched there. */
const START_POINTS: ReadonlyArray<
  readonly [
    string,
    (
      path: Path,
      s: Stand,
      w: Wire,
    ) => Promise<{ readonly answer: Promise<unknown> }>,
  ]
> = [
  [
    'the start, before the runner is ready',
    async (path, s, w) => {
      const launched = await path.launch(s, w);
      await until(() => s.runner.children.length === 1);
      // Not awaited here: it settles only once the start ends.
      return launched;
    },
  ],
  [
    "the start, while the run's first freshConnection is pending",
    async (path, s, w) => {
      w.holdOpenAt = 1;
      const launched = await path.launch(s, w);
      await until(() => w.opens === 1);
      return launched;
    },
  ],
];

describe('the logoff matrix: no SAP session of a run leaks', () => {
  for (const path of [SERVER, EXPORTER]) {
    for (const interruption of INTERRUPTIONS) {
      for (const [point, drive] of POINTS) {
        it(`${path.name} path, ${interruption.name} during ${point}`, async () => {
          const s = stand({
            parallelCalls: 2,
            entries: compactModifyEntries(),
          });
          const w = wire(s.events);
          // RFC is decided before the first connection is made.
          if (point.includes('RFC')) w.rfc = true;
          try {
            const { handle, child } = await started(path, s, w);
            await drive(s, w, child);
            await interrupted(s, w, () => handle, interruption);
          } finally {
            w.release();
            s.gate.resolve();
            // The process's latch a shutdown closed.
            resetProcessLatchForTests();
          }
        });
      }
      for (const [point, launch] of START_POINTS) {
        it(`${path.name} path, ${interruption.name} during ${point}`, async () => {
          const s = stand({
            parallelCalls: 2,
            entries: compactModifyEntries(),
          });
          const w = wire(s.events);
          try {
            const { answer } = await launch(path, s, w);
            await interrupted(
              s,
              w,
              () => {
                const [reserved] = s.store.inner.list(s.key);
                assert.ok(reserved !== undefined);
                return reserved.handle;
              },
              interruption,
            );
            await settledWithin(answer);
          } finally {
            w.release();
            s.gate.resolve();
            resetProcessLatchForTests();
          }
        });
      }
    }
  }
});

/** Every connection the run opened logged off exactly once, so far. */
function loggedOffOnce(s: Stand, w: Wire): void {
  assert.deepEqual(
    w.opened.map((connection) => [connection.name, connection.logoffs]),
    w.opened.map((connection) => [connection.name, 1]),
    s.events.join(', '),
  );
}

/**
 * The interruption, then every connection the run opened logged off once,
 * none left owned, no package lock record left. A shutdown logs every one
 * off before anything SAP holds (a LOCK, an UNLOCK, a handler, a pending
 * `freshConnection`) answers: it waits on none of them.
 */
async function interrupted(
  s: Stand,
  w: Wire,
  handle: () => string,
  interruption: Interruption,
): Promise<void> {
  interruption.interrupt(s, handle);
  if (interruption.shutdown) {
    await until(() => w.opened.every((connection) => connection.logoffs >= 1));
    loggedOffOnce(s, w);
  }
  await turns();
  // What SAP held answers now; the run ends either way.
  w.release();
  s.gate.resolve();
  await until(() => s.store.finished.length === 1);
  await turns();
  loggedOffOnce(s, w);
  const owned = ownedConnections();
  assert.deepEqual(
    w.opened
      .filter((connection) => owned.includes(connection))
      .map((connection) => connection.name),
    [],
  );
  if (w.rfc) {
    // The package lock's own session was among them.
    assert.ok(w.opened.length >= 2, s.events.join(', '));
  }
  // No package lock's session record is left behind.
  const probe = sapConnection('probe', 'RUN_USER');
  assert.equal(connectionHoldingPackageLock(probe, HANDLE), probe);
}
