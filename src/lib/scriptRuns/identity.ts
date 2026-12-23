/**
 * Who starts a script run (spec §2.2, §5): never its owner — a run belongs
 * to the long session that started it, by its session key. What is resolved
 * here is the run's **connection identity**: the system, the client and the
 * SAP user the starting session's connection authenticates as, never a
 * stated responsible, a header or a login the request names. Over HTTP it is
 * the user SAP reports for that session (`systeminformation`); over RFC the
 * user of a password logon — the one the connection's own credential logs on
 * with, which SAP accepted at that logon. An RFC logon without a password
 * (SNC) names none here: its user is in the RFC connection's attributes,
 * which `@mcp-abap-adt/sap-rfc-lite` and `@mcp-abap-adt/connection` do not
 * expose yet. It is what the
 * script-tools strategy is told (`ScriptCaller`) and what the run's own
 * connection is compared with.
 *
 * Resolved before anything is reserved: no system is `script_runs_unavailable`,
 * no user `script_owner_unknown`.
 *
 * Once the run's own connection logged on, its user, read the same way, is
 * compared with the user the starting session's connection authenticates as,
 * and a difference fails the start (`script_owner_mismatch`).
 */

import { AuthProviderFailure, authError, OK } from '@mcp-abap-adt/auth-errors';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { IAuthProvider } from '@mcp-abap-adt/interfaces-auth';
import { siblingRecordOf } from '../connectionFactory';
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
 * The SAP user `connection`'s session authenticates as, upper case;
 * `undefined` when none can be named. Any other failure is thrown as it
 * came.
 *
 * - **Over RFC** (a connection the server built for an RFC destination, its
 *   factory record): the user of a password logon (`rfcPasswordUser`) —
 *   nothing is asked of SAP. `systeminformation` is not asked: on 7.40 the
 *   ADT endpoint behind it answers `200` with an empty body.
 * - **Over HTTP**: `systeminformation`'s `userName`. A `404` (the endpoint
 *   absent) and a `2xx` that names no user — 7.40 answers `200`,
 *   `text/html`, an empty body for any URI under `core/http/` — are both
 *   SAP naming none.
 */
export async function sapUserOf(
  connection: IAbapConnection,
): Promise<string | undefined> {
  const record = siblingRecordOf(connection);
  if (record !== undefined && record.settings.connectionType === 'rfc') {
    return rfcPasswordUser(record.credential.provider);
  }
  try {
    const user = (await readSystemInformation(connection)).user?.trim();
    return user === undefined || user === '' ? undefined : user.toUpperCase();
  } catch (error) {
    if (isSystemInformationUnavailable(error)) return undefined;
    throw error;
  }
}

/**
 * The user an RFC credential logs on with by password, upper case: the
 * `user` it writes beside a `passwd` into its logon parameters — what the
 * RFC transport logs on with, so the user SAP accepted. Written to a target
 * that sends nothing. `undefined` for a logon without a password (SNC: its
 * user is the RFC connection's attribute, not exposed upstream yet). A
 * credential that refuses is a failure, thrown (`AuthProviderFailure` of its
 * refusal), so a holder keeps nothing and the next need asks again.
 */
async function rfcPasswordUser(
  provider: IAuthProvider,
): Promise<string | undefined> {
  const logon: Record<string, string> = {};
  const outcome = await provider.establish({
    tlsMaterial: () => ({
      ok: false,
      refusal: authError['logon-target']({
        wire: 'rfc',
        refused: 'tls-material',
      }),
    }),
    logonParameters: (parameters) => {
      Object.assign(logon, parameters);
      return OK;
    },
  });
  if (!outcome.ok) throw new AuthProviderFailure(outcome.refusal);
  const user = logon.user?.trim();
  const password = logon.passwd;
  if (user === undefined || user === '' || password === undefined) {
    return undefined;
  }
  return user.toUpperCase();
}

/**
 * The SAP user of each connection an instance holds (`sapUserOf`), resolved
 * once per connection and kept beside it for the connection's life: a
 * script run's start and the run's own connections read it here instead of
 * asking SAP per run. A connection SAP names no user for keeps `undefined`
 * (`script_owner_unknown` each time, nothing asked again); a failed read is
 * dropped, so the next need asks again. Owned by the instance that holds the
 * connections (`BaseMcpServer`, `HandlerExporter`), never shared between
 * instances; kept by the connection object, so a connection gone takes its
 * user with it.
 */
export class ConnectionUsers {
  private readonly users = new WeakMap<
    IAbapConnection,
    Promise<string | undefined>
  >();

  constructor(
    private readonly resolve: (
      connection: IAbapConnection,
    ) => Promise<string | undefined> = sapUserOf,
  ) {}

  /** `connection`'s user: the one kept, else resolved now and kept. */
  of(connection: IAbapConnection): Promise<string | undefined> {
    const kept = this.users.get(connection);
    if (kept !== undefined) return kept;
    // async wrapper: a resolver that throws synchronously rejects too.
    const pending = (async () => this.resolve(connection))();
    this.users.set(connection, pending);
    pending.catch(() => {
      if (this.users.get(connection) === pending) {
        this.users.delete(connection);
      }
    });
    return pending;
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
