/**
 * Whether the system a connection reaches serves a form of the ABAP keyword
 * documentation (the goal's "Availability", step 2): its discovery lists
 * `/sap/bc/adt/docu/abap/langu`, for the query form with `query` among its
 * template parameters (the topic form is announced by no template; the
 * documentation's own links use it). Measured: the S/4HANA 2025 and the
 * ABAP cloud discoveries list both; the 7.40 one lists the collection with
 * no `query` (adt-clients' corpus `system-description-*--03-discovery`).
 *
 * The discovery is read once per connection and kept for that connection's
 * life (a background long read has a session of its own, and reads its own);
 * concurrent callers share one read. A failed or unreadable discovery is not
 * kept: the call answers "not served" (fail closed) and the next one reads
 * again. The connection-reset hook drops every kept answer. Nothing else is
 * sent to decide availability.
 */
import {
  analyseException,
  utilDiscoveryTemplates,
} from '@mcp-abap-adt/adt-strategies';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { ILogger } from '@mcp-abap-adt/interfaces-utils';
import { createAdtClient } from '../clients';
import { registerConnectionResetHook } from '../connectionEvents';
import { ourUtils } from '../strategies/resultSets';
import type { DocuForm } from './eligibility';

/** The collection of the ABAP keyword documentation. */
export const KEYWORD_DOCUMENTATION_COLLECTION = '/sap/bc/adt/docu/abap/langu';

/** A discovery read: each collection with its template parameters. */
type Templates = ReadonlyMap<string, ReadonlySet<string>>;

/** The kept answers, by connection. */
let kept = new WeakMap<object, Templates>();

/** The read in flight per connection, shared by every concurrent caller. */
let reading = new WeakMap<object, Promise<Templates | undefined>>();

/** Bumped by the reset hook: a read started before a reset keeps nothing. */
let generation = 0;

registerConnectionResetHook(() => {
  generation += 1;
  kept = new WeakMap();
  reading = new WeakMap();
});

/** Whether the discovery `templates` lists what `form` needs. */
function lists(templates: Templates, form: DocuForm): boolean {
  const parameters = templates.get(KEYWORD_DOCUMENTATION_COLLECTION);
  if (parameters === undefined) return false;
  if (form === 'query') return parameters.has('query');
  if (form === 'position') return parameters.has('uri');
  return true;
}

/** The discovery's templates, `undefined` when it cannot be read. */
async function readTemplates(
  connection: IAbapConnection,
  logger: ILogger | undefined,
): Promise<Templates | undefined> {
  try {
    const read = await createAdtClient(connection, logger)
      .getUtils({ ...ourUtils, discovery: utilDiscoveryTemplates })
      .discovery({}, { analyse: analyseException });
    if (!read.ok) return undefined;
    const templates = read.getResult().value;
    return templates === undefined || templates.size === 0
      ? undefined
      : templates;
  } catch {
    return undefined;
  }
}

/** Whether the system `connection` reaches serves `form`. */
export async function docuFormServed(
  connection: IAbapConnection,
  form: DocuForm,
  logger?: ILogger,
): Promise<boolean> {
  const known = kept.get(connection);
  if (known !== undefined) return lists(known, form);
  let inFlight = reading.get(connection);
  if (inFlight === undefined) {
    const started = generation;
    inFlight = readTemplates(connection, logger).then((templates) => {
      if (generation === started) {
        reading.delete(connection);
        if (templates !== undefined) kept.set(connection, templates);
      }
      return templates;
    });
    reading.set(connection, inFlight);
  }
  const templates = await inFlight;
  return templates !== undefined && lists(templates, form);
}
