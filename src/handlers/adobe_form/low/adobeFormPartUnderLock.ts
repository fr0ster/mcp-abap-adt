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
 * - `source`: the whole JSON, sent as given; the call fails when SAP's echo
 *   does not name the data provider the JSON named.
 */

import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseException } from '../../../lib/readings';
import { atStep } from '../../../lib/strategies/step';
import type { StepResponse } from '../../../lib/strategies/stepResponse';
import {
  type AdobeFormWindowReading,
  type AdobeFormWriter,
  adobeFormWriter,
  dataProviderOf,
  uploadLayoutChecked,
  writeSourceChecked,
} from '../adobeFormWindow';

/** The parts of a form written under the caller's lock. */
export const ADOBE_FORM_LOCKED_PARTS = [
  'source',
  'metadata',
  'layout',
] as const;

/** A part of {@link ADOBE_FORM_LOCKED_PARTS}. */
export type AdobeFormLockedPart = (typeof ADOBE_FORM_LOCKED_PARTS)[number];

/** One write under the caller's lock. */
export interface AdobeFormPartWrite {
  readonly adobeFormName: string;
  readonly part: AdobeFormLockedPart;
  /** The whole document of the part: the JSON, the metadata or the XDP. */
  readonly content: string;
  readonly lockHandle: string;
  readonly transportRequest?: string | undefined;
}

/** The write of `write.part` under `write.lockHandle`, checked as above. */
export async function writeAdobeFormPart(
  context: HandlerContext,
  write: AdobeFormPartWrite,
  form: AdobeFormWriter = adobeFormWriter(context.connection, context.logger),
): Promise<StepResponse<AdobeFormWindowReading>> {
  const target = {
    adobeFormName: write.adobeFormName.toUpperCase(),
    transportRequest: write.transportRequest,
  };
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
      return writeSourceChecked(
        context,
        form,
        target,
        {
          source: write.content,
          dataProvider: dataProviderOf(write.content),
        },
        write.lockHandle,
      );
  }
}
