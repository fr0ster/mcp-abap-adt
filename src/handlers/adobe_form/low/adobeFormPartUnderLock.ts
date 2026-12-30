/**
 * One write of an Adobe form (`SFPF/5F`, on premise) under the lock the
 * caller holds — the low-level step of the measured sequence, for the
 * update under lock (`part: 'source' | 'metadata' | 'layout'`). It does not
 * lock, unlock or activate: the caller orders the steps, as SAP keeps them
 * only in one order (lock → metadata → layout → source → unlock →
 * activate; `adobeFormWindow.ts`).
 *
 * - `metadata`: the whole `blue:blueSource` document, sent as given — on an
 *   active form this write opens its inactive version;
 * - `layout`: the XDP, uploaded with the inactive source as its model and
 *   read back: the call fails naming the layout when SAP did not keep it
 *   (an upload after a source write answers `200` and writes nothing,
 *   measured);
 * - `source`: the data provider, set in the inactive source read under the
 *   write's ETag guard; the call fails when the source read back does not
 *   name it (`writeDataProvider`).
 *
 * Before the write, one repository search tells the form's kind: a classic
 * form (transaction SFP) is refused, nothing written (`adobeFormKind.ts`).
 */

import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseException } from '../../../lib/readings';
import { atStep } from '../../../lib/strategies/step';
import type { StepResponse } from '../../../lib/strategies/stepResponse';
import { adtWritableForm } from '../adobeFormKind';
import {
  type AdobeFormWindowReading,
  type AdobeFormWriter,
  adobeFormWriter,
  uploadLayoutChecked,
  writeDataProvider,
} from '../adobeFormWindow';

export {
  ADOBE_FORM_LOCKED_PARTS,
  type AdobeFormLockedPart,
} from '../adobeFormFields';

/** What every write under the caller's lock names. */
interface AdobeFormLockedWrite {
  readonly adobeFormName: string;
  readonly lockHandle: string;
  readonly transportRequest?: string | undefined;
}

/** One write under the caller's lock: a document, or the data provider. */
export type AdobeFormPartWrite = AdobeFormLockedWrite &
  (
    | {
        readonly part: 'metadata' | 'layout';
        /** The whole document of the part: the metadata or the XDP. */
        readonly content: string;
      }
    | {
        readonly part: 'source';
        /** The service definition the source is to name. */
        readonly dataProvider: string;
      }
  );

/**
 * The write of `write.part` under `write.lockHandle`, checked as above, once
 * the form is known to be one ADT writes (`adtWritableForm`).
 */
export async function writeAdobeFormPart(
  context: HandlerContext,
  write: AdobeFormPartWrite,
  form: AdobeFormWriter = adobeFormWriter(context.connection, context.logger),
): Promise<StepResponse<AdobeFormWindowReading>> {
  const target = {
    adobeFormName: write.adobeFormName.toUpperCase(),
    transportRequest: write.transportRequest,
  };
  const kind = await adtWritableForm(context, target.adobeFormName);
  if (!kind.ok) return kind;
  switch (write.part) {
    case 'metadata':
      return atStep('write metadata', () =>
        withAdtHeaders(context, 'adobeForm.updateMetadata', (headers) =>
          form.updateMetadata(target, {
            headers,
            source: write.content,
            lockHandle: write.lockHandle,
            analyse: analyseException,
          }),
        ),
      )();
    case 'layout':
      return uploadLayoutChecked(
        context,
        form,
        target,
        write.content,
        write.lockHandle,
      );
    case 'source':
      // SAP stores the name upper case (the read-back names it so).
      return writeDataProvider(
        context,
        form,
        target,
        write.dataProvider.toUpperCase(),
        write.lockHandle,
      );
  }
}
