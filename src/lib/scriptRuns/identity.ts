/**
 * Who owns a script run (spec §5.1): `{ system, client, user }`, `user` the
 * SAP user the starting session's connection authenticates as — the user
 * SAP reports for that session (`systeminformation`), never a stated
 * responsible, a header or a login the request names. An embedder's run:
 * the injected connection's system, client `''`, and the principal the
 * embedder states for the session.
 *
 * Resolved before anything is reserved: no system is `script_runs_unavailable`,
 * no user (or no stated principal) `script_owner_unknown`.
 *
 * Once the run's own connection logged on, the user SAP reports for it is
 * compared with the user the starting session's connection authenticates as
 * — like with like, an embedder's principal never compared with a SAP user —
 * and a difference fails the start (`script_owner_mismatch`).
 */

import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  isSystemInformationUnavailable,
  readSystemInformation,
} from '../systemInformation';
import type { ScriptRunOwnerKey } from './contract';

/** Why a caller's owner cannot be established: nothing is reserved. */
export type ScriptOwnerRefusal =
  | 'script_runs_unavailable'
  | 'script_owner_unknown'
  | 'fresh_connection_unavailable'
  | 'script_tool_name_conflict'
  | 'script_tools_unavailable';

/**
 * What the owner is resolved from, the starting session's: its system
 * (`undefined`: none can be named — an injected connection with neither a
 * URL nor a stated system), its client, and its user — SAP's reported user
 * for a session the server connects, the embedder's stated principal for
 * an injected connection; `undefined`: none.
 */
export interface ScriptOwnerSource {
  readonly system: string | undefined;
  readonly client: string;
  user(): Promise<string | undefined>;
}

/**
 * The owner of a run the caller starts, or why it cannot be established
 * (spec §5.1). The user is asked only once the system is known.
 */
export async function resolveScriptOwner(
  source: ScriptOwnerSource,
): Promise<ScriptRunOwnerKey | { readonly refused: ScriptOwnerRefusal }> {
  if (source.system === undefined) {
    return { refused: 'script_runs_unavailable' };
  }
  const user = (await source.user())?.trim();
  if (user === undefined || user === '') {
    return { refused: 'script_owner_unknown' };
  }
  return { system: source.system, client: source.client.trim(), user };
}

/**
 * The SAP user `connection`'s session authenticates as, as SAP names it
 * (`systeminformation`), upper case; `undefined` when SAP names none or does
 * not serve the endpoint (`404`). Any other failure is thrown as it came.
 */
export async function sapUserOf(
  connection: IAbapConnection,
): Promise<string | undefined> {
  try {
    const user = (await readSystemInformation(connection)).user?.trim();
    return user === undefined || user === '' ? undefined : user.toUpperCase();
  } catch (error) {
    if (isSystemInformationUnavailable(error)) return undefined;
    throw error;
  }
}

/**
 * Whether the run's own connection authenticates as `expected` — the SAP
 * user of the starting session's connection: SAP's names, compared upper
 * case. An unknown user on either side is not the same.
 */
export function sameSapUser(
  expected: string | undefined,
  actual: string | undefined,
): boolean {
  if (expected === undefined || actual === undefined) return false;
  return expected.trim().toUpperCase() === actual.trim().toUpperCase();
}
