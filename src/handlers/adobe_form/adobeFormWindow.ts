/**
 * The writes of an Adobe form (`SFPF/5F`, on premise) under a lock the
 * caller holds, in the one order SAP keeps them (measured on premise,
 * 2026-12-25, own `$TMP` forms):
 *
 * 1. the object metadata, written back as read — only when the form has no
 *    inactive version: this write opens it, the layout a copy of the active
 *    one. A form with an inactive version already (a fresh create, or a
 *    save not activated) gets no metadata write;
 * 2. the layout upload (`model_version=inactive`), read back and compared
 *    byte for byte with what was sent;
 * 3. the source, its `generalInformation.dataprovider` set (all lowercase:
 *    SAP skips `dataProvider` without a word), guarded by the read's ETag,
 *    and the inactive source read back checked for the name sent.
 *
 * Never the source before the metadata: SAP then refuses the metadata write
 * `400` `SWB_TOOL(019)` ("The description is missing …") and the upload
 * answers `200` and writes nothing (measured). A data provider changed
 * alone is not activatable ("Please upload layout and click Save/Check",
 * measured), so a data provider without a layout uploads the layout the
 * form holds: the active one, or the inactive one when the form has an
 * inactive version (the version the activation will take).
 *
 * What SAP did not keep is the call's failure, naming the part — no retry.
 * Nothing here locks, unlocks or activates: the caller owns the lock.
 */

import { adobeFormDocuments, wireItself } from '@mcp-abap-adt/adt-clients';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { ILogger } from '@mcp-abap-adt/interfaces-utils';
import type { AdobeFormApi } from '../../lib/adtClientContract';
import { withAdtHeaders } from '../../lib/adtHeaders/withAdtHeaders';
import { createOnPremAdtClient } from '../../lib/clients';
import type { HandlerContext } from '../../lib/handlers/interfaces';
import { isJsonObject, type JsonObject, parseJson } from '../../lib/json';
import { analyseException } from '../../lib/readings';
import { etagOf } from '../../lib/sourceParts/readBuffer';
import { adobeFormFileOf } from '../../lib/strategies/adobeFormFile';
import {
  type AdtReading,
  attributeOf,
  firstAttribute,
  parseStructure,
  rawOf,
  verbatim,
} from '../../lib/strategies/reading';
import { resultsFor } from '../../lib/strategies/resultSets';
import { atStep, withStep } from '../../lib/strategies/step';
import {
  failed,
  type StepResponse,
  succeeded,
} from '../../lib/strategies/stepResponse';
import { child, text, walk } from '../../lib/xml/tree';

/**
 * The result set of the writes: the source read as it came on the wire (its
 * ETag guards the source write) and the source write's answer kept as it
 * came (the check reads the source back instead).
 */
export const adobeFormWriteResults = () => ({
  ...resultsFor(adobeFormDocuments),
  source: wireItself,
  updated: verbatim,
});

/** The form handler the writes call. */
export type AdobeFormWriter = AdobeFormApi<
  ReturnType<typeof adobeFormWriteResults>
>;

/** The on-premise form handler of the writes. */
export function adobeFormWriter(
  connection: IAbapConnection,
  logger?: ILogger,
): AdobeFormWriter {
  return createOnPremAdtClient(connection, logger).getAdobeForm(
    adobeFormWriteResults(),
  );
}

/** The form a write names, and the request it goes on. */
export interface AdobeFormTarget {
  readonly adobeFormName: string;
  readonly transportRequest?: string | undefined;
}

/** What a write changes: the data provider, the layout, or both. */
export interface AdobeFormChange {
  /** The service definition's name, as SAP stores it (upper case). */
  readonly dataProvider?: string | undefined;
  /** The XDP, sent as its UTF-8 bytes. */
  readonly layout?: string | undefined;
}

/**
 * What a write ends on: a read or an answer that carries text (the metadata
 * read, the upload's result, the source read back), or a write SAP answers
 * with no body (the metadata write).
 */
export type AdobeFormWindowReading = AdtReading<string> | AdtReading<undefined>;

/** The code of a write SAP answered and did not keep. */
const NOT_KEPT = 'NOT_KEPT';

/** A refusal of ours at `step`, naming what SAP did not keep or answer. */
function refusal(step: string, message: string): StepResponse<never> {
  return failed(
    withStep({ origin: 'refusal', code: NOT_KEPT, message }, step),
    'adobeFormWindow',
  );
}

/** The metadata's `adtcore:version` (`active`, `inactive`), as SAP spelled it. */
function versionOf(metadata: string): string | undefined {
  const document = parseStructure(metadata);
  return document === null
    ? undefined
    : firstAttribute(document, 'adtcore:version');
}

/** The action's `status` (`OK` when SAP took the file) and its short text. */
function uploadVerdict(actionResult: string): {
  status: string | undefined;
  text: string | undefined;
} {
  const document = parseStructure(actionResult);
  const root =
    document === null ? undefined : child(document, 'actions:actionResult');
  if (root === undefined) return { status: undefined, text: undefined };
  const shortText = walk(root).find(
    (visit) => visit.name === 'actions:shortText',
  );
  return {
    status: attributeOf(root, 'status'),
    text: shortText === undefined ? undefined : text(shortText.node),
  };
}

/** The form's JSON source as an object; `undefined` when it is none. */
function sourceObject(text: string): JsonObject | undefined {
  const json = parseJson(text);
  return json !== undefined && isJsonObject(json) ? json : undefined;
}

/** `generalInformation.dataprovider` of a source text, as SAP wrote it. */
export function dataProviderOf(text: string): string | undefined {
  const document = sourceObject(text);
  const general = document?.generalInformation;
  if (general === undefined || !isJsonObject(general)) return undefined;
  const provider = general.dataprovider;
  return typeof provider === 'string' ? provider : undefined;
}

/**
 * The writes of `change` under `lockHandle`, in the measured order; each a
 * step of its own. The first failure ends the window: the caller's release
 * runs after it. The answer is SAP's answer to the last write.
 */
export async function writeAdobeFormUnderLock(
  context: HandlerContext,
  form: AdobeFormWriter,
  target: AdobeFormTarget,
  change: AdobeFormChange,
  lockHandle: string,
): Promise<StepResponse<AdobeFormWindowReading>> {
  const config = {
    adobeFormName: target.adobeFormName,
    transportRequest: target.transportRequest,
  };
  const identity = { adobeFormName: target.adobeFormName };

  // Whether the form has an inactive version: a metadata read at
  // `inactive` names `adtcore:version="inactive"` only then — with none it
  // answers the active document (measured).
  const metadata = await atStep('read metadata', () =>
    form.readMetadata(identity, {
      version: 'inactive',
      analyse: analyseException,
    }),
  )();
  if (!metadata.ok) return metadata;
  const metadataDocument = metadata.getResult().value.raw;
  const version = versionOf(metadataDocument);
  if (version !== 'active' && version !== 'inactive') {
    return refusal(
      'read metadata',
      `The metadata of ${target.adobeFormName} names no adtcore:version this tool reads (active or inactive); nothing was written`,
    );
  }
  const opened = version === 'inactive';

  // A data provider alone uploads the layout the form holds.
  let layout = change.layout;
  if (layout === undefined && change.dataProvider !== undefined) {
    const held = opened ? 'inactive' : 'active';
    const heldSource = await atStep(`read ${held} source`, () =>
      form.read(identity, held, { analyse: analyseException }),
    )();
    if (!heldSource.ok) return heldSource;
    const heldLayout = await atStep(`read ${held} layout`, () =>
      withAdtHeaders(context, 'adobeForm.readLayout', (headers) =>
        form.readLayout(identity, {
          headers,
          modelSource: rawOf(heldSource.getResult().value),
          version: held,
          analyse: analyseException,
        }),
      ),
    )();
    if (!heldLayout.ok) return heldLayout;
    const file = adobeFormFileOf(heldLayout.getResult().value.raw);
    if (file.kind === 'unreadable') {
      return refusal(
        `read ${held} layout`,
        `The ${held} layout of ${target.adobeFormName} answered no file this tool can read: the data provider was not written`,
      );
    }
    // A form with no layout yet: the source alone (a fresh form).
    if (file.kind === 'file') layout = file.file;
  }

  let last: AdobeFormWindowReading = metadata.getResult().value;
  if (!opened) {
    const written = await atStep('write metadata', () =>
      withAdtHeaders(context, 'adobeForm.updateMetadata', (headers) =>
        form.updateMetadata(config, {
          headers,
          source: metadataDocument,
          lockHandle,
          analyse: analyseException,
        }),
      ),
    )();
    if (!written.ok) return written;
    last = written.getResult().value;
  }

  if (layout !== undefined) {
    const uploaded = await uploadLayoutChecked(
      context,
      form,
      target,
      layout,
      lockHandle,
    );
    if (!uploaded.ok) return uploaded;
    last = uploaded.getResult().value;
  }

  if (change.dataProvider !== undefined) {
    const written = await writeDataProvider(
      context,
      form,
      target,
      change.dataProvider,
      lockHandle,
    );
    if (!written.ok) return written;
    last = written.getResult().value;
  }

  // SAP's answer to the window's last write (the metadata read when it
  // wrote nothing).
  return succeeded(last, 'adobeFormWindow');
}

/**
 * The data provider written under `lockHandle`: the inactive source read
 * (its ETag guards the write), its `generalInformation.dataprovider` set to
 * `provider`, the whole JSON written back and checked
 * ({@link writeSourceChecked}). Answers the write's own answer.
 */
export async function writeDataProvider(
  context: HandlerContext,
  form: AdobeFormWriter,
  target: AdobeFormTarget,
  provider: string,
  lockHandle: string,
): Promise<StepResponse<AdtReading<string>>> {
  // Read now, not reused from an earlier read: an upload changes the
  // inactive version, so the write needs the ETag it holds now.
  const read = await atStep('read source', () =>
    form.read({ adobeFormName: target.adobeFormName }, 'inactive', {
      analyse: analyseException,
    }),
  )();
  if (!read.ok) return read;
  const answered = read.getResult().value;
  const etag = etagOf(answered);
  if (etag === undefined || etag === '') {
    return refusal(
      'read source',
      `The source read of ${target.adobeFormName} answered no ETag to guard the write; the data provider was not written`,
    );
  }
  const document = sourceObject(rawOf(answered));
  if (document === undefined) {
    return refusal(
      'read source',
      `The source of ${target.adobeFormName} is no JSON object; the data provider was not written`,
    );
  }
  const general = document.generalInformation;
  const source = JSON.stringify({
    ...document,
    generalInformation: {
      ...(general !== undefined && isJsonObject(general) ? general : {}),
      dataprovider: provider,
    },
  });
  return writeSourceChecked(
    context,
    form,
    target,
    { source, dataProvider: provider, ifMatch: etag },
    lockHandle,
  );
}

/**
 * The layout upload under `lockHandle` (`model_version=inactive`), its
 * model the inactive source: SAP's `status` must be `OK`, and the inactive
 * layout read back must equal `layout` byte for byte (measured: SAP keeps
 * the XDP as sent). Answers the upload's answer.
 */
export async function uploadLayoutChecked(
  context: HandlerContext,
  form: AdobeFormWriter,
  target: AdobeFormTarget,
  layout: string,
  lockHandle: string,
): Promise<StepResponse<AdtReading<string>>> {
  const identity = { adobeFormName: target.adobeFormName };
  const model = await atStep('read source', () =>
    form.read(identity, 'inactive', { analyse: analyseException }),
  )();
  if (!model.ok) return model;
  const modelSource = rawOf(model.getResult().value);
  const uploaded = await atStep('upload layout', () =>
    withAdtHeaders(context, 'adobeForm.updateLayout', (headers) =>
      form.updateLayout(
        {
          adobeFormName: target.adobeFormName,
          transportRequest: target.transportRequest,
        },
        {
          headers,
          modelSource,
          layout,
          lockHandle,
          analyse: analyseException,
        },
      ),
    ),
  )();
  if (!uploaded.ok) return uploaded;
  const verdict = uploadVerdict(uploaded.getResult().value.raw);
  if (verdict.status !== 'OK') {
    return refusal(
      'upload layout',
      `SAP did not take the layout of ${target.adobeFormName}: the upload answered status ${verdict.status ?? '(none)'}${verdict.text === undefined ? '' : ` "${verdict.text}"`}`,
    );
  }
  const readBack = await atStep('read layout', () =>
    withAdtHeaders(context, 'adobeForm.readLayout', (headers) =>
      form.readLayout(identity, {
        headers,
        modelSource,
        version: 'inactive',
        analyse: analyseException,
      }),
    ),
  )();
  if (!readBack.ok) return readBack;
  const kept = adobeFormFileOf(readBack.getResult().value.raw);
  if (kept.kind !== 'file' || kept.file !== layout) {
    return refusal(
      'read layout',
      `SAP did not keep the layout of ${target.adobeFormName}: the inactive layout read back ${kept.kind === 'file' ? 'differs from the one sent' : 'holds no file'}`,
    );
  }
  return uploaded;
}

/** A source write: the whole JSON, the data provider it names, its guard. */
export interface AdobeFormSourceWrite {
  readonly source: string;
  /** The data provider `source` names; the source read back must name it too. */
  readonly dataProvider: string | undefined;
  readonly ifMatch?: string | undefined;
}

/**
 * The source write under `lockHandle`, then the inactive source read back:
 * it must name the data provider the source named, else the call fails
 * naming it (SAP skips a member it does not know without a word, and its
 * echo of the write is no proof it kept it, measured). Answers the write's
 * own answer.
 */
export async function writeSourceChecked(
  context: HandlerContext,
  form: AdobeFormWriter,
  target: AdobeFormTarget,
  write: AdobeFormSourceWrite,
  lockHandle: string,
): Promise<StepResponse<AdtReading<string>>> {
  const config = {
    adobeFormName: target.adobeFormName,
    transportRequest: target.transportRequest,
  };
  const { ifMatch } = write;
  // Guarded when the caller read an ETag; the guard's absence is a call of
  // its own, so the pair handed is plain in each.
  const written = await atStep('write source', () =>
    withAdtHeaders(context, 'adobeForm.update', (headers) =>
      ifMatch === undefined
        ? form.update(config, {
            headers,
            source: write.source,
            lockHandle,
            analyse: analyseException,
          })
        : form.update(config, {
            headers,
            source: write.source,
            lockHandle,
            ifMatch,
            analyse: analyseException,
          }),
    ),
  )();
  if (!written.ok) return written;
  // Kept is what a read of the inactive source names after the write, not
  // what the write's answer echoes: the echo named a new provider SAP did
  // not keep (measured, Task 2 round 2).
  const readBack = await atStep('read source back', () =>
    form.read({ adobeFormName: target.adobeFormName }, 'inactive', {
      analyse: analyseException,
    }),
  )();
  if (!readBack.ok) return readBack;
  const kept = dataProviderOf(rawOf(readBack.getResult().value));
  if (kept !== write.dataProvider) {
    return refusal(
      'read source back',
      `SAP did not keep the data provider of ${target.adobeFormName}: the inactive source names ${kept ?? 'none'} for ${write.dataProvider ?? 'none'}`,
    );
  }
  return written;
}
