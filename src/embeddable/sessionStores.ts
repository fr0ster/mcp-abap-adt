/**
 * The stores of caller-visible state a host hands its instances, as its
 * live-key registry must hold them (spec §2.3): the script-run owner's
 * resource store and run store, and the background-run store. Each is told
 * `endSession` when a long session ends.
 */

import type { IBackgroundRuns } from '../lib/backgroundRuns/contract.js';
import type { ScriptRunOwner } from '../lib/scriptRuns/owner.js';
import type { SessionScopedStore } from '../lib/state/sessionKeys.js';

export interface SessionStoresOf {
  readonly scriptRunOwner?: ScriptRunOwner | undefined;
  readonly backgroundRuns?: IBackgroundRuns | undefined;
}

/** Every session-scoped store among `given`, each once. */
export function sessionStoresOf(given: SessionStoresOf): SessionScopedStore[] {
  const stores = new Set<SessionScopedStore>();
  const owner = given.scriptRunOwner;
  if (owner?.resources !== undefined) stores.add(owner.resources);
  if (owner !== undefined) stores.add(owner.store);
  if (given.backgroundRuns !== undefined) stores.add(given.backgroundRuns);
  return [...stores];
}
