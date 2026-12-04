/**
 * A script run's own connections on the exporter paths (spec §6.3): the
 * run-scoped source.
 *
 * - **The source** is bound to the run, never to the starting connection
 *   (`from`) or any connection the run does not own: `from` is an identity
 *   reference only — the factory is handed it, nothing is sent on it. With
 *   the exporter's `freshConnection`, every connection comes from it;
 *   without, from `openFreshConnection(from)` (a connection lib built).
 * - **One acquisition** (`acquireFreshConnection`, shared with the host's
 *   `freshConnection`, not copied): the run's latch and the process's asked
 *   before the factory is called, the kind of `from` carried, owned by the
 *   run, connected or closed. A connection that arrives after a stop (the
 *   run latched while the factory was pending) is ended at once, never used.
 * - **A new object**: the factory returning `from` itself, or a connection
 *   already owned (another run's, a pooled one handed out twice), fails
 *   `FRESH_CONNECTION_NOT_NEW_WORDS`, the object left untouched — it is not
 *   the run's to close.
 * - **The run's own connections carry it** (`attach`: its main one and each
 *   replacement), so a lock session or a long read opened from them
 *   (`openFreshConnection`) comes from the same factory; `drop()` at the
 *   run's cleanup unbinds them all.
 *
 * Identity is not checked here (spec §6.2, the owner's decision): the first
 * connection's SAP user is compared by the start (`sameUser`), as 26.2.0
 * does; a replacement and every other connection the run opens are used as
 * they come. The factory returning a connection of the caller's user,
 * system and client is the embedder's documented contract.
 */
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { ServerRefusal } from '../auth/serverRefusal';
import type { HandlerContext } from '../handlers/interfaces';
import {
  isOwnedBy,
  isRecorded,
  runAsOwner,
  whenEnded,
} from '../ownedConnections';
import {
  acquireFreshConnection,
  bindRunConnectionSource,
  openFreshConnection,
  type RunConnectionOpener,
} from '../packageSessions';
import { FRESH_CONNECTION_NOT_NEW_WORDS, ScriptStartFailure } from './run';

type Logger = HandlerContext['logger'];

/** The exporter's `freshConnection`: a new connection of the caller, for `from`. */
export type RunConnectionFactory = (
  from: IAbapConnection,
) => Promise<IAbapConnection>;

/** A run's own source of connections (spec §6.3). */
export interface RunConnectionSource {
  /**
   * A new connection, owned by the run and connected. `born`, when given,
   * is handed it once owned, before its connect (`openFreshConnection`'s).
   */
  open(born?: (connection: IAbapConnection) => void): Promise<IAbapConnection>;
  /**
   * Binds the source to `own` — a connection the run owns (its main one, a
   * replacement) — so fresh connections opened from it come from here.
   * Throws for a connection the run does not own; after `drop()`, binds
   * nothing.
   */
  attach(own: IAbapConnection): void;
  /** Unbinds every connection attached; `open()` is refused from then on. */
  drop(): void;
}

/**
 * The source of `run`'s connections, for a run started on `from`: from
 * `factory` when given, else `openFreshConnection(from)`. Registered on
 * nothing until `attach`.
 */
export function runConnectionSource(
  run: object,
  from: IAbapConnection,
  factory: RunConnectionFactory | undefined,
  logger: Logger,
): RunConnectionSource {
  let dropped = false;
  const attached = new Set<IAbapConnection>();

  /** The factory's connection, refused unless it is a new object. */
  const newConnection = async (
    make: RunConnectionFactory,
  ): Promise<IAbapConnection> => {
    const returned = await make(from);
    if (returned === from || isRecorded(returned)) {
      throw new ScriptStartFailure(FRESH_CONNECTION_NOT_NEW_WORDS);
    }
    return returned;
  };

  const open: RunConnectionOpener = (born) =>
    runAsOwner(run, () => {
      if (dropped) {
        return Promise.reject(
          new ServerRefusal('fresh_connection_unavailable'),
        );
      }
      if (factory === undefined) return openFreshConnection(from, logger, born);
      return acquireFreshConnection(
        from,
        logger,
        () => newConnection(factory),
        born,
      );
    });

  return {
    open,
    attach: (own) => {
      if (dropped) return;
      if (own === from || !isOwnedBy(own, run)) {
        throw new Error(
          'a run connection source is bound only to a connection its run owns',
        );
      }
      if (attached.has(own)) return;
      attached.add(own);
      bindRunConnectionSource(own, open);
      whenEnded(own, () => {
        attached.delete(own);
        bindRunConnectionSource(own, undefined);
      });
    },
    drop: () => {
      dropped = true;
      for (const own of attached) bindRunConnectionSource(own, undefined);
      attached.clear();
    },
  };
}
