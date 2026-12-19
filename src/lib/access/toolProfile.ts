/**
 * Named tool profiles (named tool profiles design, 2026-12-16): a name and
 * the list of what it shows, in the grammar of `allow-actions`,
 * that a server applies to the model's list within its set, so the model
 * is served only what one use case needs; a script's view is the
 * restrictions' alone (owner, 2026-12-16). The shipped profiles are the
 * guides' (one per use-case and workaround page, derived from its links);
 * a launch configuration adds its own (YAML `profiles`). This module
 * parses a profile's list; `toolAccess` applies one (`profile` option).
 */
import { parseAllowedEntry } from './deniedActions.js';
import { type ToolProfile, toolAccess } from './toolAccess.js';

/** A profile's list as written: the entries of `allow-actions`. */
export interface ProfileGrants {
  readonly allow: readonly string[];
}

/**
 * The profile `name` of `grants`, each entry parsed in the grammar of
 * `allow-actions`; a malformed one throws a `ParameterRefusal` naming
 * `form`, where the list stands (the shipped profile's name).
 */
export function toolProfileOf(
  name: string,
  grants: ProfileGrants,
  form: string,
): ToolProfile {
  return {
    name,
    allowed: grants.allow.map((entry) => parseAllowedEntry(entry, form)),
  };
}

/**
 * Whether a profile of `grants` offers the model `value` of `tool` (a value
 * of its dispatching argument or an ADT code), with no other restriction:
 * the decision a server makes (`toolAccess`).
 */
export function profileOffers(
  grants: ProfileGrants,
  tool: string,
  value: string,
): boolean {
  return toolAccess([], {}, { profile: toolProfileOf('', grants, '') }).may(
    'model',
    tool,
    value,
  );
}
