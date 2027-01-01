/**
 * Package saves, each in an ABAP session no earlier save has used.
 *
 * A package created or updated in an ABAP session cannot be changed again by
 * that session: SAP answers PAK/058 "Package … is already locked". It is not
 * an enqueue. `CL_PACKAGE` keeps its instances in a static buffer for the life
 * of the session, a save leaves the instance `requested`, and
 * `CL_PAK_ADT_PERSIST` meets it in `set_changeable` on the next modify or
 * delete. No ADT call resets it (docs/installation/RFC_SETUP.md,
 * fr0ster/mcp-abap-adt-clients#176).
 *
 * So a package can be saved only once per ABAP session. The server holds one
 * connection across calls: over RFC one session for everything, so after
 * CreatePackage the next update was refused; over HTTP one stateful session
 * for every lock → update → unlock, so the second update was refused (on premise,
 * 2026-09-27, both). The workaround is the consumer's, and this is it: the
 * server's own session never saves a package.
 *
 * - A create over RFC runs on a fresh connection, closed when it answers. Over
 *   HTTP a create is a stateless request already, its session ends with it.
 * - A lock, on either transport, takes a fresh connection and keeps it under
 *   its lock handle; the update with that handle runs on it; the unlock
 *   releases it and closes it. The handle belongs to the session that took
 *   it, so the whole lock → update → unlock chain has to share that session.
 *
 * Where a fresh connection comes from is `openFreshConnection`: the factory's record of a connection the server built, or the host's
 * `freshConnection` for one it injected — never the connection's own
 * configuration. Without either the operation is refused.
 *
 * Every fresh connection is the server's from the moment it exists: recorded in the connection-ends registry (`ownedConnections.ts`) as
 * the calling instance's, and ended with its one `disconnect()` — the logoff —
 * when its operation ends, on every path, or by the instance's terminal close.
 */
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { isLatched } from './activeTools';
import { ClosedInstanceRefusal } from './auth/failures';
import { ServerRefusal } from './auth/serverRefusal';
import {
  admitOnKind,
  createAbapConnection,
  siblingRecordOf,
  systemKindOf,
  withScriptRfc,
  withSystemKindOf,
} from './connectionFactory';
import { isRfcConnection } from './connectionKind';
import type { HandlerContext } from './handlers/interfaces';
import {
  endConnection,
  isEnded,
  isRecorded,
  own,
  refuseIfClosed,
  refuseWhenClosed,
  whenEnded,
} from './ownedConnections';
import type { LockSession } from './state/heldLocks';

type Logger = HandlerContext['logger'];

/**
 * The host's factory of fresh connections: a connection of
 * its own, built by the host with its credential. It receives no signal
 *: a fresh connection is made inside a started tool, which runs to its
 * end. Once returned it is the server's: held for the operation or
 * under a package lock's handle, then closed with `disconnect()`.
 */
export type FreshConnectionFactory = () => Promise<IAbapConnection>;

/** Injected connections whose host gave a fresh-connection factory. */
const hostFactories = new WeakMap<object, FreshConnectionFactory>();

/**
 * Records what the host gave beside the connection it injected
 * (a server's `freshConnection`): its factory, or none. The
 * latest injection of a connection object decides — one injected again
 * without a factory forgets the earlier one, and a fresh connection on it is
 * refused. Keyed weakly: a connection the host drops is not kept.
 */
export function registerFreshConnectionFactory(
  connection: object,
  factory: FreshConnectionFactory | undefined,
): void {
  if (factory) hostFactories.set(connection, factory);
  else hostFactories.delete(connection);
}

/**
 * A script run's connection source, as a connection it owns carries it
 * (`runConnectionSource`): opens a fresh connection for that run.
 */
export type RunConnectionOpener = (
  born?: (connection: IAbapConnection) => void,
) => Promise<IAbapConnection>;

/**
 * The run sources, by the run's own connections (its main one and its
 * replacements) — never by a starting connection or any other the run
 * does not own (spec §6.3). Keyed weakly; unbound at the run's cleanup.
 */
const runSources = new WeakMap<object, RunConnectionOpener>();

/**
 * Binds `opener` to `connection` — a connection a script run owns — so a
 * fresh connection opened from it (`openFreshConnection`) comes from the
 * run's source; `undefined` unbinds it. Called by `runConnectionSource`
 * alone.
 */
export function bindRunConnectionSource(
  connection: object,
  opener: RunConnectionOpener | undefined,
): void {
  if (opener) runSources.set(connection, opener);
  else runSources.delete(connection);
}

/**
 * Makes `fresh` — a connection `openFreshConnection` opened from `from` — a
 * source of fresh connections as `from` is: a connection the host's
 * `freshConnection` returned gets the same factory (a sibling the factory
 * built has its own record already). A script run's main connection
 * (spec §5.6) opens its long reads' and lock sessions' this way, as the
 * instance's does.
 */
export function inheritFreshConnectionFactory(
  from: object,
  fresh: object,
): void {
  const factory = hostFactories.get(from);
  if (factory !== undefined && !hostFactories.has(fresh)) {
    hostFactories.set(fresh, factory);
  }
}

/**
 * A connection of its own, ready for requests, decided from a registry keyed
 * by the connection object — never from the connection's configuration
 *:
 *
 * - built by the server (`createAbapConnection`) → the factory's record: the
 *   same settings and the same credential object, connected here (closed if
 *   that fails);
 * - injected with the host's `freshConnection` → that factory, called with
 *   no argument; what it returns is the server's, connected here
 *   like the server's own;
 * - anything else → refused `fresh_connection_unavailable`, nothing sent.
 *
 * Once the calling instance is latched closed (its close, the process's
 * shutdown), nothing is built and the host's factory is not called:
 * `ClosedInstanceRefusal`, nothing sent. A latch that closes while the
 * factory or the connect runs ends the connection and refuses the same way.
 *
 * A connection a script run's source is bound to (`bindRunConnectionSource`)
 * opens from that source before anything else.
 *
 * `born`, when given, is handed the connection as soon as it exists — once
 * owned, before its `connect()`: a background run hands it to the instance
 * that started it, whose close then reaches it while it still connects. A
 * `born` that throws (that instance closed while the host's factory ran)
 * refuses the open: the connection is ended unconnected, nothing sent.
 *
 * `notNew`, when given, requires the host's `freshConnection` to return a
 * new object (`acquireFreshConnection`): a script run's sessions.
 */
export async function openFreshConnection(
  connection: IAbapConnection,
  logger: Logger,
  born?: (connection: IAbapConnection) => void,
  notNew?: () => Error,
): Promise<IAbapConnection> {
  refuseIfClosed();
  // A script run's own connection opens from its run's source first
  // (spec §6.3): a lock session or a long read comes from the same factory
  // as the run's main connection, whatever else it carries.
  const runSource = runSources.get(connection);
  if (runSource !== undefined) return runSource(born);
  const record = siblingRecordOf(connection);
  if (record) {
    // Built for the kind recorded for the connection it is a sibling of,
    // never for what SAP_SYSTEM_TYPE says now.
    const built = createAbapConnection(
      record.settings,
      record.credential,
      logger ?? null,
      undefined,
      undefined,
      record.kind,
    );
    withScriptRfc(built, record.scriptRfc);
    own(built, { role: 'fresh' });
    await bornOrEnded(built, born, logger);
    return connectedOrClosed(built, logger);
  }
  const factory = hostFactories.get(connection);
  if (!factory) throw new ServerRefusal('fresh_connection_unavailable');
  return acquireFreshConnection(connection, logger, factory, born, notNew);
}

/**
 * The one acquisition of a connection a factory outside the server returns
 * — the host's `freshConnection`, or a script run's connection source
 * (`runConnectionSource`, spec §6.3) — as a fresh connection for `from`:
 *
 * - the latch of the owner whose call runs (its instance's, a run's, the
 *   process's) asked before `factory` is called: once latched, the factory
 *   is not called (`ClosedInstanceRefusal`, nothing sent);
 * - the kind of `from` carried to it — one built or declared for another
 *   kind is refused before its connect, nothing sent;
 * - recorded as the server's (`own()`, role `fresh`): one that arrives
 *   after its owner was latched (a stop while the factory was pending) is
 *   ended at once and refused, never used;
 * - handed to `born` (`bornOrEnded`), then connected — closed when the
 *   connect fails (`connectedOrClosed`).
 *
 * With `notNew` (a script run's sessions, spec §6.3), what `factory`
 * returned must be a new object: `from` itself, or one already recorded
 * (another run's, a pooled one handed out twice — to two sessions opening
 * at once too), is refused with `notNew()` and left untouched. The check
 * and the record (`own()`) follow the factory's answer with no await
 * between them, so two acquisitions in flight cannot both take one object.
 */
export async function acquireFreshConnection(
  from: IAbapConnection,
  logger: Logger,
  factory: () => Promise<IAbapConnection>,
  born?: (connection: IAbapConnection) => void,
  notNew?: () => Error,
): Promise<IAbapConnection> {
  refuseIfClosed();
  // Once handed over it is the server's, treated exactly like a
  // connection the server built.
  // It runs on the kind of the connection it is fresh for (the server
  // declared its systemType on it), never on what SAP_SYSTEM_TYPE says now.
  const returned = await factory();
  // From here to `own()` nothing is awaited: no other acquisition records
  // this object between the check and the record.
  if (notNew !== undefined && (returned === from || isRecorded(returned))) {
    throw notNew();
  }
  // The one kind: a connection the host's factory built or declared for
  // another kind than the one it is fresh for is refused before its
  // connect — nothing sent.
  const conflict = admitOnKind(returned, systemKindOf(from));
  if (conflict !== undefined) throw conflict;
  const given = withSystemKindOf(returned, from);
  own(given, { role: 'fresh' });
  await bornOrEnded(given, born, logger);
  return connectedOrClosed(given, logger);
}

/**
 * Hands a fresh connection, not yet connected, to `born`; if that throws,
 * ends it (nothing was sent on it) and throws what `born` threw.
 */
async function bornOrEnded(
  fresh: IAbapConnection,
  born: ((connection: IAbapConnection) => void) | undefined,
  logger: Logger,
): Promise<void> {
  if (born === undefined) return;
  try {
    born(fresh);
  } catch (error) {
    await closeQuietly(fresh, logger, 'A fresh connection');
    throw error;
  }
}

/**
 * Whether `openFreshConnection` has a fresh connection to open for
 * `connection` — a run's source, the factory's record or the host's
 * `freshConnection` — so a caller can refuse before it sends anything
 * else. Nothing is opened.
 */
export function freshConnectionAvailable(connection: IAbapConnection): boolean {
  return (
    runSources.has(connection) ||
    siblingRecordOf(connection) !== undefined ||
    hostFactories.has(connection)
  );
}

/**
 * A fresh connection the server now holds, connected (RFC needs an explicit
 * `connect()`; `createAbapConnection` does not connect). If the connect
 * fails, the connection is closed and the failure is the answer: nothing
 * half-opened is left behind, on either path.
 */
async function connectedOrClosed(
  fresh: IAbapConnection,
  logger: Logger,
): Promise<IAbapConnection> {
  // Right before the connect, with no await between: a close that ended this
  // connection after it was recorded (its instance's sweep, or the cut of the
  // background runs that instance started) leaves nothing to connect.
  if (isEnded(fresh)) throw new ClosedInstanceRefusal(isLatched());
  refuseWhenClosed(fresh);
  try {
    await fresh.connect();
  } catch (error) {
    await closeQuietly(fresh, logger, 'A fresh connection');
    // A connect its instance's close cut short: the close's refusal.
    refuseWhenClosed(fresh);
    throw error;
  }
  refuseWhenClosed(fresh);
  return fresh;
}

/**
 * Closes a connection this process holds as its own — its one
 * `disconnect()`, joined if another end already asked for it; a failure
 * to close is only logged, in fixed words.
 */
export async function closeQuietly(
  opened: IAbapConnection,
  logger: Logger,
  what: string,
): Promise<void> {
  await endConnection(opened, () => {
    logger?.warn(`${what}: could not close its own connection`);
  });
}

/**
 * Runs `work` on a fresh connection over RFC, on the caller's otherwise, and
 * closes the fresh one whatever `work` does.
 */
export async function inOwnSessionOverRfc<T>(
  connection: IAbapConnection,
  logger: Logger,
  what: string,
  work: (connection: IAbapConnection) => Promise<T>,
): Promise<T> {
  if (!isRfcConnection(connection)) return work(connection);
  const fresh = await openFreshConnection(connection, logger);
  logger?.info(`${what}: over RFC, in an ABAP session of its own`);
  try {
    return await work(fresh);
  } finally {
    await closeQuietly(fresh, logger, what);
  }
}

/**
 * Where a package lock taken on `connection` lives: over RFC a session of
 * its own (`own`, `connectionForPackageLock`), over HTTP the caller's
 * (`main`). A held lock is classed by it, so the end of the caller's
 * session drops an HTTP package lock with the session it lived in, and
 * leaves an RFC one, whose session is another.
 */
export function packageLockSession(connection: IAbapConnection): LockSession {
  return isRfcConnection(connection) ? 'own' : 'main';
}

/** Sessions holding a package lock, by lock handle. */
const lockSessions = new Map<string, IAbapConnection>();

/**
 * A fresh connection to lock a package on, on either transport. `keep`
 * registers it under the handle the lock returned; `drop` closes it when the
 * lock was not taken.
 */
export async function connectionForPackageLock(
  connection: IAbapConnection,
  logger: Logger,
): Promise<{
  connection: IAbapConnection;
  keep: (lockHandle: string) => void;
  drop: () => Promise<void>;
}> {
  // HTTP: the connection keeps the lock's stateful context to the stateful
  // requests alone (`sap-contextid` only with `x-sap-adt-sessiontype:
  // stateful`), so the PUT runs outside it, as Eclipse's does, and the caller's
  // connection serves. RFC has no stateless request, so there it is a session
  // of its own.
  if (packageLockSession(connection) === 'main') {
    return { connection, keep: () => {}, drop: async () => {} };
  }
  const fresh = await openFreshConnection(connection, logger);
  logger?.info('LockPackage: over RFC, in an ABAP session of its own');
  return {
    connection: fresh,
    keep: (lockHandle) => {
      lockSessions.set(lockHandle, fresh);
      // Forgotten here once the session ends, whatever ends it — installed
      // first, so nothing below can leave the record behind.
      whenEnded(fresh, () => {
        if (lockSessions.get(lockHandle) === fresh) {
          lockSessions.delete(lockHandle);
        }
      });
      // Held under its handle until the unlock — or the instance's terminal
      // close, which logs it off and forgets it here. Its owner already
      // holds it: a stop meanwhile changes its role all the same.
      own(fresh, { role: 'lock' });
    },
    drop: () => closeQuietly(fresh, logger, 'LockPackage'),
  };
}

/** The session holding this lock, or the caller's connection if none does. */
export function connectionHoldingPackageLock(
  connection: IAbapConnection,
  lockHandle: string,
): IAbapConnection {
  return lockSessions.get(lockHandle) ?? connection;
}

/**
 * Forgets the session holding this lock and closes it. Called after the
 * unlock whatever it answered: a closed session releases its enqueue too.
 */
export async function releasePackageLockSession(
  lockHandle: string,
  logger: Logger,
): Promise<void> {
  const held = lockSessions.get(lockHandle);
  if (!held) return;
  lockSessions.delete(lockHandle);
  await closeQuietly(held, logger, 'UnlockPackage');
}
