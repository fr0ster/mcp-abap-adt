import { classDocuments } from '@mcp-abap-adt/adt-clients';
/**
 * Fixture for analyseOmissions.test.ts — verdict: unknown.
 *
 * `analyse` is set to a value typed `T | undefined` — it may be a real
 * strategy or nothing, and this file gives the checker no way to narrow it
 * further. Reported as unprovable rather than as either definite answer.
 */
import type { IServerAdtClient } from '../../../lib/adtClientContract';
import type { analyseException } from '../../../lib/readings';

declare const client: IServerAdtClient;
declare const maybe: typeof analyseException | undefined;

export const call = () =>
  client
    .getClass(classDocuments)
    .read({ className: 'X' }, 'active', { analyse: maybe });
