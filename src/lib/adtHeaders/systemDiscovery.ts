/**
 * The discovery read at a connection's logon (`discoveredPairs.ts` says what
 * it decides). One request, `GET /sap/bc/adt/discovery`.
 */

import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { ILogger } from '@mcp-abap-adt/interfaces-utils';
import { createAdtClient } from '../clients';
import { analyseException, utilDiscoveryReading } from '../readings';
import { ourUtils } from '../strategies/resultSets';
import type { SystemDiscovery } from './discoveredPairs';

/**
 * The discovery of the system `connection` reaches. Answers `undefined` when
 * it cannot be read or answers no collection. Its workspaces' titles and
 * its collections' template parameters are kept beside the collections:
 * the capability map reads them (`capabilities/capabilityMap.ts`).
 */
export async function readSystemDiscovery(
  connection: IAbapConnection,
  logger?: ILogger,
): Promise<SystemDiscovery | undefined> {
  try {
    const read = await createAdtClient(connection, logger)
      .getUtils({ ...ourUtils, discovery: utilDiscoveryReading })
      .discovery({}, { analyse: analyseException });
    if (!read.ok) return undefined;
    const reading = read.getResult().value;
    if (reading === undefined || reading.accepts.size === 0) return undefined;
    return {
      accepts: reading.accepts,
      workspaces: reading.workspaces,
      templates: reading.templates,
    };
  } catch {
    return undefined;
  }
}
