/**
 * core's `ConnectionSource`: the destination the process serves,
 * through the destination layer. Per request — with the request's signal —
 * the settings (read once per process by the factory), the provider
 * (`getProvider(destination, { signal })`: the broker's provider, the same
 * one for the process's life) and what the destination's own `.env` states
 * about who creates objects.
 *
 * Each of the three waits races the request's signal: they are shared
 * work (one read, one build, one lookup for every caller), so a cancelled
 * caller settles at once while the work runs on for the others, and a late
 * rejection is handled.
 *
 * The server keeps no provider: asking `getProvider` per request is what
 * carries renewal, a failed session write's refusal and the cancel of a
 * login. On stdio the user is fixed for the process: the session is renewed
 * (refresh token, or a new login when the refresh fails) and written back by
 * that same provider — the same user. The instance's connection is kept
 * while the source answers the same provider, and replaced only when
 * SAP already lost the session, built with the provider `getProvider`
 * answers — the same one.
 */

import type {
  SapConfig,
  SapHttpConfig,
  SapRfcConfig,
} from '@mcp-abap-adt/connection';
import {
  type ConnectionSource,
  credentialFromDestination,
  raceRequestSignal,
} from '@mcp-abap-adt/lib/embeddable';
import type { IDestinations } from './auth/IAuthBrokerFactory.js';

/** A copy of `settings`, built as a literal of its own shape. */
function copyOf(settings: SapConfig): SapConfig {
  if (settings.connectionType === 'rfc') {
    const rfc: SapRfcConfig = { ...settings };
    return rfc;
  }
  const http: SapHttpConfig = { ...settings };
  return http;
}

export function destinationSource(
  destination: string,
  destinations: IDestinations,
  /** The destination's transport, read from its settings once; absent, unstated. */
  connectionType?: 'http' | 'rfc' | undefined,
  /** Whether it states an RFC address for its scripts beside HTTP. */
  scriptRfc = false,
): ConnectionSource {
  return {
    ...(connectionType !== undefined ? { connectionType } : {}),
    ...(scriptRfc ? { scriptRfc } : {}),
    async resolve(signal: AbortSignal) {
      const settings = await raceRequestSignal(
        destinations.settingsFor(destination),
        signal,
      );
      const rfc =
        destinations.scriptRfcFor === undefined
          ? undefined
          : await raceRequestSignal(
              destinations.scriptRfcFor(destination),
              signal,
            );
      const credential = credentialFromDestination(
        await raceRequestSignal(
          destinations.getProvider(destination, { signal }),
          signal,
        ),
      );
      const systemContext =
        destinations.systemContextFor === undefined
          ? undefined
          : await raceRequestSignal(
              destinations.systemContextFor(destination),
              signal,
            );
      return {
        settings: copyOf(settings),
        ...(rfc !== undefined ? { scriptRfc: { ...rfc } } : {}),
        credential,
        ...(systemContext !== undefined ? { systemContext } : {}),
      };
    },
  };
}
