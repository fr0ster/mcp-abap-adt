/**
 * The header pairs of the systems the process talks to. There are two
 * sources, both kept for the system:
 *
 * - **Discovered at logon.** What the system's discovery decides
 *   (`discoveredPairs.ts`), adopted when a connection to it logs on
 *   (`adopt`). The port also answers the class type it read (`classType`),
 *   and the owner whether it lists a collection (`listed`, abapGit's) and
 *   what the system serves (`capabilities`, the capability map, built once
 *   with the pairs from the same read).
 * - **Corrected.** What a system answered `406`/`415` to, corrected
 *   (`withAdtHeaders`), and kept for the next call of the same operation on
 *   the same system.
 *
 * A kept correction comes first, then the discovered pair, then the default.
 * The key is the system and the operation, never the credentials: two
 * destinations to the same system share them. Nothing expires. A later
 * `406`/`415` on a kept pair is corrected again and overwrites it, and a
 * later discovery replaces the discovered state. It is held in memory, in
 * the owner the host creates (one per process, shared by its server
 * instances); no module state.
 */
import type { IAdtHeaders } from '@mcp-abap-adt/interfaces-adt';
import {
  type CapabilityMap,
  capabilityMap,
  UNKNOWN_CAPABILITIES,
} from '../capabilities/capabilityMap';
import { type AdtOperation, DEFAULT_ADT_HEADERS } from './defaultPairs';
import {
  discoveredClassType,
  discoveredPairs,
  type SystemDiscovery,
} from './discoveredPairs';

/** One system's header pairs and what its discovery said. */
export interface AdtHeaderPort {
  /**
   * The pair to send for `operation`: the system's kept correction, else the
   * pair its discovery decided, else the default.
   */
  pairFor(operation: AdtOperation): IAdtHeaders;
  /** Keeps `pair` as the system's pair for `operation`. */
  remember(operation: AdtOperation, pair: IAdtHeaders): void;
  /**
   * The class type the system's discovery decided; `undefined` when no
   * discovery was adopted or it decided none.
   */
  classType(): string | undefined;
}

/** One system's state: its corrections and its adopted discovery. */
interface SystemPairs {
  readonly corrected: Map<AdtOperation, IAdtHeaders>;
  discovered:
    | {
        readonly discovery: SystemDiscovery;
        readonly pairs: ReadonlyMap<AdtOperation, IAdtHeaders>;
        readonly classType: string | undefined;
        readonly capabilities: CapabilityMap;
      }
    | undefined;
}

function emptyPairs(): SystemPairs {
  return { corrected: new Map(), discovered: undefined };
}

function portOver(state: SystemPairs): AdtHeaderPort {
  return {
    pairFor: (operation) =>
      state.corrected.get(operation) ??
      state.discovered?.pairs.get(operation) ??
      DEFAULT_ADT_HEADERS[operation],
    remember: (operation, pair) => {
      state.corrected.set(
        operation,
        Object.freeze({ accept: pair.accept, contentType: pair.contentType }),
      );
    },
    classType: () => state.discovered?.classType,
  };
}

function adoptInto(state: SystemPairs, discovery: SystemDiscovery): void {
  state.discovered = {
    discovery,
    pairs: discoveredPairs(discovery),
    classType: discoveredClassType(discovery),
    capabilities: capabilityMap(discovery),
  };
}

/** The owner of the header pairs, created by the host. */
export class AdtHeaderPairs {
  private readonly bySystem = new Map<string, SystemPairs>();
  private readonly byConnection = new WeakMap<object, SystemPairs>();

  /** The port of the system named `system` (the target a destination points at). */
  forSystem(system: string): AdtHeaderPort {
    return portOver(this.systemState(system));
  }

  /** Whether a discovery was adopted for the system named `system`. */
  discovered(system: string): boolean {
    return this.bySystem.get(system)?.discovered !== undefined;
  }

  /**
   * Whether the discovery adopted for the system named `system` lists
   * `collection`; `undefined` when none was adopted. It reads; it makes no
   * port.
   * @deprecated Read the system's capability map (`capabilities(system)`),
   * which says served, not served or unknown; kept for embedders.
   */
  listed(system: string, collection: string): boolean | undefined {
    return this.bySystem
      .get(system)
      ?.discovered?.discovery.accepts.has(collection);
  }

  /**
   * The capability map of the system named `system`: built from the
   * discovery adopted for it, every capability `unknown` when none was. It
   * reads; it makes no port. Destinations to one system share it, whatever
   * their credentials: the key is the system's.
   */
  capabilities(system: string): CapabilityMap {
    return (
      this.bySystem.get(system)?.discovered?.capabilities ??
      UNKNOWN_CAPABILITIES
    );
  }

  /**
   * Adopts `discovery` for the system named `system`, as read when a
   * connection to it logged on. It replaces an earlier one; corrections
   * stay.
   */
  adopt(system: string, discovery: SystemDiscovery): void {
    adoptInto(this.systemState(system), discovery);
  }

  private systemState(system: string): SystemPairs {
    let pairs = this.bySystem.get(system);
    if (pairs === undefined) {
      pairs = emptyPairs();
      this.bySystem.set(system, pairs);
    }
    return pairs;
  }

  /**
   * The port of a connection with no destination (a host's own): the
   * system it talks to is known only as that connection.
   */
  forConnection(connection: object): AdtHeaderPort {
    let pairs = this.byConnection.get(connection);
    if (pairs === undefined) {
      pairs = emptyPairs();
      this.byConnection.set(connection, pairs);
    }
    return portOver(pairs);
  }
}
