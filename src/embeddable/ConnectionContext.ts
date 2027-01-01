import type { SapConfig, SapRfcConfig } from '@mcp-abap-adt/connection';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { DestinationSystemContext } from '../lib/auth/destinationSystemContext.js';
import type { SourcedCredential } from '../lib/credentialSources.js';

/**
 * What a connection source answers for one request: the connector's settings
 * and the credential it presents — separate facts from separate sources.
 */
export interface ResolvedConnection {
  /**
   * The connector's settings (URL, client, auth type, connection type).
   * They hold no secret: the credential holds it.
   */
  settings: SapConfig;
  /**
   * Where a script's RFC calls (`mcp.rfcCall`) go when ADT goes over HTTP:
   * the RFC address the destination states beside its URL, logged on to with
   * the same credential. Absent: no RFC beside HTTP.
   */
  scriptRfc?: SapRfcConfig | undefined;
  /**
   * The credential the connector presents: a destination's provider (core:
   * the broker's `getProvider`, answered as `credentialFromDestination`) or
   * the one a request's headers carry (`credentialFromHeaders`). Only the
   * sources make a `SourcedCredential`; the provider is its `provider`.
   */
  credential: SourcedCredential;
  /**
   * Who creates objects and on which system, as the source states it: the
   * destination's own `.env`, or an `x-sap-*` basic connection's login.
   * Entered into each call's scope below the request's headers.
   */
  systemContext?: DestinationSystemContext;
}

/**
 * Where an instance's connections come from, filled by the package that
 * serves it: core a destination through the broker, http
 * the request's headers (`headerSource`).
 */
export interface ConnectionSource {
  /**
   * The transport the connections it answers go over, where the source knows
   * it before any request (http: the request's headers, always `http`).
   * Absent: not stated; the instance then reads the host's `connectionType`
   * option. A library script that needs RFC (`@rfc`) is listed by it.
   */
  readonly connectionType?: 'http' | 'rfc' | undefined;
  /**
   * Whether the connections it answers over HTTP carry an RFC address for a
   * script's calls (`ResolvedConnection.scriptRfc`): an `@rfc` library
   * script is then listed as on RFC. Absent: not.
   */
  readonly scriptRfc?: boolean | undefined;
  /** The settings and the credential for one request; the request's signal bounds the waits. */
  resolve(signal: AbortSignal): Promise<ResolvedConnection>;
}

/**
 * How an instance gets its connection: built from a source, or injected by
 * an embedder and used as given (no `resolve`, no `connect()`, no wrap).
 */
export type Source =
  | { kind: 'built'; source: ConnectionSource }
  | {
      kind: 'injected';
      connection: IAbapConnection;
      /**
       * The system the host states for a connection that answers no URL
       * (the injecting host's `system`): the background-run identity.
       */
      system?: string;
    };

/**
 * Connection context for an MCP server instance: its source, and what
 * identifies it.
 */
export type ConnectionContext = Source & {
  /**
   * The destination the instance serves for its life (stdio's): who calls,
   * for its leftover sessions — a runtime file is the caller's when it names
   * this destination and points where the source's settings point. Absent:
   * the instance keeps no runtime file, and its leftover-session tools are
   * not available.
   */
  destination?: string;
};
