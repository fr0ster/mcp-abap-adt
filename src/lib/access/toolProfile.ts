/**
 * Named tool profiles (named tool profiles design, 2026-12-16): a name and
 * the restriction lists' grammar — `allow-actions`, `deny-actions` —
 * that a server applies to the model's list within its set, so the model
 * is served only what one use case needs; a script's view is the
 * restrictions' alone (owner, 2026-12-16). The shipped profiles are the
 * guides' (one per use-case and workaround page, derived from its links);
 * a launch configuration adds its own (YAML `profiles`). This module
 * parses a profile's lists; `toolAccess` applies one (`profile` option).
 */
import {
  type DeniedActions,
  parseAllowedEntry,
  parseDeniedEntry,
} from './deniedActions.js';
import type { ToolProfile } from './toolAccess.js';

/** A profile's lists as written: the entries of `allow-actions` and `deny-actions`. */
export interface ProfileGrants {
  readonly allow: readonly string[];
  readonly deny?: readonly string[] | undefined;
}

/**
 * The profile `name` of `grants`, each entry parsed in the grammar of its
 * restriction list; a malformed one throws the list's `ParameterRefusal`,
 * naming `form` (`profiles.<name>.allow-actions (config file)`, or the
 * shipped profile's name).
 */
export function toolProfileOf(
  name: string,
  grants: ProfileGrants,
  form: (list: 'allow-actions' | 'deny-actions') => string,
): ToolProfile {
  const denied: DeniedActions = (grants.deny ?? []).map((entry) =>
    parseDeniedEntry(entry, form('deny-actions')),
  );
  return {
    name,
    allowed: grants.allow.map((entry) =>
      parseAllowedEntry(entry, form('allow-actions')),
    ),
    denied,
  };
}
