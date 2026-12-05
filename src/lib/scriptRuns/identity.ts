/**
 * Who starts a script run (spec §2.2, §5): never its owner — a run belongs
 * to the long session that started it, by its session key. What is resolved
 * here is the run's **connection identity**: the system, the client and the
 * SAP user the starting session's connection authenticates as — the user SAP
 * reports for that session (`systeminformation`), never a stated
 * responsible, a header or a login the request names. It is what the
 * script-tools strategy is told (`ScriptCaller`) and what the run's own
 * connection is compared with.
 *
 * Resolved before anything is reserved: no system is `script_runs_unavailable`,
 * no user `script_owner_unknown`.
 *
 * Once the run's own connection logged on, the user SAP reports for it is
 * compared with the user the starting session's connection authenticates as,
 * and a difference fails the start (`script_owner_mismatch`).
 */

import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  isSystemInformationUnavailable,
  readSystemInformation,
} from '../systemInformation';
import type { ScriptCaller } from './scriptTools';

/** Why a run's connection identity cannot be established: nothing is reserved. */
export type ScriptOwnerRefusal =
  | 'script_runs_unavailable'
  | 'script_owner_unknown'
  | 'fresh_connection_unavailable'
  | 'script_tool_name_conflict'
  | 'script_tools_unavailable';

/**
 * What the identity is resolved from, the starting session's: its system
 * (`undefined`: none can be named — an injected connection with neither a
 * URL nor a stated system), its client, and the SAP user its connection
 * authenticates as (`undefined`: none).
 */
export interface ScriptCallerSource {
  readonly system: string | undefined;
  readonly client: string;
  user(): Promise<string | undefined>;
}

/**
 * The starting session's connection identity, or why it cannot be
 * established. The user is asked only once the system is known.
 */
export async function resolveScriptCaller(
  source: ScriptCallerSource,
): Promise<ScriptCaller | { readonly refused: ScriptOwnerRefusal }> {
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
