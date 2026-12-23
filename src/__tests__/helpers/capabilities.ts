/**
 * Capability maps for tests that call a handler directly: what a server's
 * logon would have built from the system's discovery, handed in as the
 * context's `capabilities`.
 */
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  type CapabilityMap,
  capabilityMap,
} from '../../lib/capabilities/capabilityMap';
import { utilDiscoveryReading } from '../../lib/readings/results/utils';
import { RUNS_DISCOVERY } from './recordingConnection';

/** The map of a discovery `xml`. */
export function mapOfDiscovery(xml: string): CapabilityMap {
  const reading = utilDiscoveryReading({
    status: 200,
    statusText: 'OK',
    headers: {},
    data: xml,
  } as IAdtWireResponse);
  if (reading === undefined) throw new Error('no discovery document');
  return capabilityMap(reading);
}

/** A system whose discovery lists `/sap/bc/adt/activation/runs` (S/4HANA 2025's activation collections). */
export const RUNS_SERVED: CapabilityMap = mapOfDiscovery(RUNS_DISCOVERY);
