/**
 * The check a tool call passes before its handler runs: what the call needs
 * (`toolNeeds.ts`), read against the capability map of the system it is
 * called on (`capabilityMap.ts`). A need the map reads `not-served` refuses
 * the call in fixed words, naming the capability, before its handler: the
 * call's own requests are not sent (taking the connection may still have
 * logged on and read the system's information, as for any call); a
 * need it reads `unknown` lets the call go on as before, and SAP's own
 * answer reaches the model.
 */

import {
  type CapabilityNotServedWords,
  ServerRefusal,
} from '../auth/serverRefusal';
import type { ToolArgs } from '../handlers/interfaces';
import {
  type Capability,
  type CapabilityMap,
  collectionOf,
  workspaceOf,
} from './capabilityMap';
import { needsOf } from './toolNeeds';

/**
 * The words of a call refused because the system does not serve
 * `capability`: the one place they are made (`CapabilityNotServedWords`).
 */
export function capabilityNotServedWords(
  capability: Capability,
): CapabilityNotServedWords {
  return `this system does not serve ${collectionOf(capability)}: its discovery lists the ${workspaceOf(capability)} workspace without it, so this call was not sent`;
}

/** The first capability a call of `tool` with `args` needs that `map` reads `not-served`. */
export function notServedNeed(
  tool: string,
  args: ToolArgs,
  map: CapabilityMap,
): Capability | undefined {
  return needsOf(tool, args).find(
    (capability) => map[capability].state === 'not-served',
  );
}

/** The refusal of a call of `tool` with `args` on a system whose map is `map`; `undefined`: it goes on. */
export function capabilityRefusal(
  tool: string,
  args: ToolArgs,
  map: CapabilityMap,
): ServerRefusal | undefined {
  const missing = notServedNeed(tool, args, map);
  return missing === undefined
    ? undefined
    : new ServerRefusal(
        'capability_not_served',
        capabilityNotServedWords(missing),
      );
}
