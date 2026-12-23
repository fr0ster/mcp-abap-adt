/**
 * The discovery read at a connection's logon (`discoveredPairs.ts` says what
 * it decides). One request, `GET /sap/bc/adt/discovery`.
 */

import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { ILogger } from '@mcp-abap-adt/interfaces-utils';
import { createAdtClient } from '../clients';
import { analyseException, utilDiscoveryAccepts } from '../readings';
import { ourUtils } from '../strategies/resultSets';
import type { SystemDiscovery } from './discoveredPairs';

/**
 * The discovery of the system `connection` reaches. Answers `undefined` when
 * it cannot be read or answers no collection.
 */
export async function readSystemDiscovery(
  connection: IAbapConnection,
  logger?: ILogger,
): Promise<SystemDiscovery | undefined> {
  try {
    const read = await createAdtClient(connection, logger)
      .getUtils({ ...ourUtils, discovery: utilDiscoveryAccepts })
      .discovery({}, { analyse: analyseException });
    if (!read.ok) return undefined;
    const accepts = read.getResult().value;
    if (accepts === undefined || accepts.size === 0) return undefined;
    return { accepts };
  } catch {
    return undefined;
  }
}
