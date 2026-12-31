/**
 * The writes of an ATC check variant (`CHKV/TYP`, on premise), shared by the
 * core tools, which hold the lock themselves, and the compact writes under
 * the caller's lock. Each reads the variant's document first and goes on
 * only when the variant is the logged-on user's own (`checkVariantOwner.ts`).
 *
 * SAP's write replaces the whole document, so the one read is changed and
 * sent back (`checkVariantPatch.ts`). SAP also takes a check it does not
 * have, and its activation then ends in a short dump (measured on premise,
 * 2026-12-30): a check the variant does not hold yet is looked up in the
 * system's catalogue, and its default values are read there.
 */
import {
  AdtRuntimeClient,
  checkVariantDocuments,
} from '@mcp-abap-adt/adt-clients';
import { withAdtHeaders } from '../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../lib/answer';
import { createOnPremAdtClient } from '../../lib/clients';
import type { HandlerContext } from '../../lib/handlers/interfaces';
import { analyseException } from '../../lib/readings';
import { loggedOnUser } from '../../lib/requestSystemResolution';
import { parseCheckCatalogue } from '../../lib/strategies/atcCheckCatalogue';
import { checkCatalogueDocuments } from '../../lib/strategies/atcConfigurationDocuments';
import {
  type CheckVariantReading,
  parseCheckVariant,
} from '../../lib/strategies/checkVariantDocument';
import { ownCheckVariant } from '../../lib/strategies/checkVariantOwner';
import {
  type CheckVariantChanges,
  changedCheckVariant,
  changeRefused,
} from '../../lib/strategies/checkVariantPatch';
import {
  type AnswerDetail,
  project,
  terseWrite,
} from '../../lib/strategies/projections';
import type { AdtReading } from '../../lib/strategies/reading';
import { resultsFor } from '../../lib/strategies/resultSets';
import { atStep } from '../../lib/strategies/step';
import {
  type StepResponse,
  succeeded,
} from '../../lib/strategies/stepResponse';

/** The variant's client: on premise only (`ADT_TYPES_ONPREM`). */
export const checkVariantClient = ({ connection, logger }: HandlerContext) =>
  createOnPremAdtClient(connection, logger).getCheckVariant(
    resultsFor(checkVariantDocuments),
  );

/** A variant to write, and the request its write is recorded in. */
export interface CheckVariantTarget {
  readonly name: string;
  readonly transportRequest?: string | undefined;
}

/** A variant read, found to be the logged-on user's own. */
export interface OwnCheckVariant {
  readonly document: string;
  readonly reading: CheckVariantReading;
}

/** SAP's answer that nothing is under the name: the status alone, never its text. */
const NOT_FOUND = 404;

/** The variant as last written, active or not, when it is the logged-on user's. */
async function ownVariant(
  context: HandlerContext,
  name: string,
): Promise<StepResponse<OwnCheckVariant>> {
  const read = await atStep('read metadata', () =>
    checkVariantClient(context).readMetadata(
      { checkVariantName: name },
      { version: 'workingArea', analyse: analyseException },
    ),
  )();
  if (!read.ok) return read;
  const document = read.getResult().value.raw;
  const own = ownCheckVariant(
    parseCheckVariant(document),
    loggedOnUser(context.connection),
  );
  return own.ok ? succeeded({ document, reading: own.getResult().value }) : own;
}

/**
 * The answer of `write` on the variant `name`, sent only when the variant is
 * the logged-on user's own. ADT serves no classic variant, so a name it
 * answers `404` for is said to be one, or none at all.
 */
export function answeredOwnWrite<T>(
  context: HandlerContext,
  asked: { readonly tool: string; readonly detail: AnswerDetail },
  name: string,
  write: (own: OwnCheckVariant) => Promise<StepResponse<AdtReading<T>>>,
) {
  let absent = false;
  return answer(
    {
      ...asked,
      beside: () =>
        absent
          ? {
              classic_variant: `ADT serves no check variant ${name}: there is none, or it is a classic one (Code Inspector), which is only read and run. Its checks can be set in a new variant of your own.`,
            }
          : undefined,
    },
    async () => {
      const own = await ownVariant(context, name);
      if (own.ok) return write(own.getResult().value);
      absent = own.getError().response?.status === NOT_FOUND;
      return own;
    },
    project<T, 'SUCCESS' | undefined>(asked.detail, terseWrite),
  );
}

/** The document of `own` with `changes`, the checks it does not hold yet read from the system's catalogue. */
export async function changedDocument(
  { connection, logger }: HandlerContext,
  own: OwnCheckVariant,
  changes: CheckVariantChanges,
): Promise<StepResponse<string>> {
  const held = new Set(own.reading.checks.map((each) => each.check));
  const added = changes.checks.filter((each) => !held.has(each.check));
  const defaults = new Map<string, string>();
  if (added.length > 0) {
    const catalogue = new AdtRuntimeClient(
      connection,
      logger,
    ).getAtcCheckCatalogue(checkCatalogueDocuments);
    const template = await atStep('read checks', () =>
      catalogue.readFormTemplate({ analyse: analyseException }),
    )();
    if (!template.ok) return template;
    const known = new Set(
      parseCheckCatalogue(template.getResult().value).map((each) => each.check),
    );
    const unknown = added.filter((each) => !known.has(each.check));
    if (unknown.length > 0) {
      return changeRefused(
        `The system has no check ${unknown.map((each) => each.check).join(', ')}`,
      );
    }
    for (const { check } of added) {
      const read = await atStep('read check defaults', () =>
        catalogue.readCheckDefaults(check, { analyse: analyseException }),
      )();
      if (!read.ok) return read;
      defaults.set(check, read.getResult().value);
    }
  }
  return changedCheckVariant(own.document, changes, defaults);
}

/** The write of the whole `document` under `lockHandle`. */
export const writeDocument = (
  context: HandlerContext,
  { name, transportRequest }: CheckVariantTarget,
  document: string,
  lockHandle: string,
) =>
  atStep('update metadata', () =>
    withAdtHeaders(context, 'checkVariant.updateMetadata', (headers) =>
      checkVariantClient(context).updateMetadata(
        { checkVariantName: name, transportRequest },
        { headers, source: document, lockHandle, analyse: analyseException },
      ),
    ),
  )();

/** The deletion under `lockHandle`. */
export const deleteVariant = (
  context: HandlerContext,
  { name, transportRequest }: CheckVariantTarget,
  lockHandle: string,
) =>
  atStep('delete', () =>
    withAdtHeaders(context, 'checkVariant.delete', (headers) =>
      checkVariantClient(context).delete(
        { checkVariantName: name, transportRequest },
        { headers, lockHandle, analyse: analyseException },
      ),
    ),
  )();
