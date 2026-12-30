/**
 * Which endpoint a group activation takes (fr0ster/mcp-abap-adt#351), from
 * the system's capability map (`capabilities/capabilityMap.ts`): the
 * discovery its logon read is the system's configuration, kept for the
 * system (owner, 2026-12-24). No activation reads the discovery.
 *
 * - `activation/runs` served: the activation run (`/sap/bc/adt/activation/runs`).
 * - not served, or unknown (no discovery adopted for the system, or one not
 *   listing the `Activation` workspace): the classic synchronous
 *   `POST /sap/bc/adt/activation` (`activateObjects`) — SAP_BASIS 751 with a
 *   partial discovery, and 7.40.
 *
 * Parts of one class alone take the synchronous one on every system, before
 * this is asked (`partsOfOneClass`, `activationParts.ts`).
 *
 * One route per call: a refusal on it is the call's answer, and no other
 * route is tried. `ActivateObjectLow`'s group path, the unit-test writer's
 * function-group activation and the admin shared setup decide by it.
 */

import {
  type CapabilityMap,
  UNKNOWN_CAPABILITIES,
} from '../capabilities/capabilityMap';
import type { HandlerContext } from '../handlers/interfaces';

/** The endpoint a group activation takes. */
export type ActivationRoute = 'runs' | 'classic';

/** The route on a system whose capability map is `map`. */
export function activationRoute(map: CapabilityMap): ActivationRoute {
  return map['activation/runs'].state === 'served' ? 'runs' : 'classic';
}

/** The route of a call whose context is `context` (its map; absent, unknown). */
export function activationRouteOf(
  context: Pick<HandlerContext, 'capabilities'>,
): ActivationRoute {
  return activationRoute(context.capabilities ?? UNKNOWN_CAPABILITIES);
}
