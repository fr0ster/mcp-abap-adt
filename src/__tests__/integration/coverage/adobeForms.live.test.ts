/**
 * Adobe forms (`SFPF/5F`), live, on premise only: the cloud's table does not
 * list the type.
 *
 * GetAdobeForm reads the four parts of an existing, activated form with a
 * data provider and a layout that the configuration names
 * (`adobe_form_read`, case `read_adobe_form`), read only: nothing is locked,
 * written or deleted. Its active version is read; the source names the data
 * provider, the layout is an XDP and the schema an XSD.
 *
 * The write cycle, on a form and a service definition of the run's own in
 * `$TMP` (`ownPackage`), each name read free first and recorded for cleanup
 * only once its create is confirmed: CreateAdobeForm in the cloud language
 * version with the configured form's data provider and layout (read only),
 * activated; UpdateAdobeForm with a second layout on the active form, then
 * with the run's own data provider (a copy of the configured provider's
 * source under the run's name, CreateServiceDefinition), the latter
 * activated by ActivateAdobeForm, each read back; DeleteAdobeForm. The
 * configured form and its provider are only read.
 *
 * The compact cycle, on a third form of the run: HandlerValidate admits the
 * free name, HandlerCreate creates it (the create request alone), and under
 * one HandlerLock HandlerUpdate writes the metadata as HandlerRead read it
 * back, the configured form's layout and its data provider, in that order;
 * the unlock, HandlerActivate, HandlerRead reads the active layout (what was
 * sent), the source naming the provider, the metadata and the schema;
 * HandlerDelete under a second lock.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, it } from 'node:test';
import { getTestCase } from '../helpers/configHelpers';
import {
  deleteRecorded,
  expectAbsent,
  expectNameFree,
  forgetCreated,
  isNotFound,
  type LiveAnswer,
  liveCall,
  livePrepare,
  liveSuite,
  recordCreated,
} from '../helpers/live';
import { skipRunningTest } from '../helpers/runningTest';
import {
  holdLock,
  lockReleased,
  member,
  onRequest,
  ownPackage,
  payloadOf,
  releaseHeldLocks,
  request,
  succeeded,
  unlockSending,
} from './ownObjects';

/** The form the configuration names; `undefined` when none. */
function formName(): string | undefined {
  const name = member(
    getTestCase('adobe_form_read', 'read_adobe_form')?.params,
    'adobe_form_name',
  );
  return typeof name === 'string' && name !== '' ? name : undefined;
}

const NOT_SET =
  'adobe_form_read.test_cases[name=read_adobe_form].params.adobe_form_name is not set';

/** The text member `key` of a GetAdobeForm answer. */
function textOf(step: string, answer: LiveAnswer, key: string): string {
  const value = member(payloadOf(answer), key);
  assert.equal(typeof value, 'string', `${step}: ${answer.text}`);
  return typeof value === 'string' ? value : '';
}

liveSuite(['onprem'], 'An Adobe form, read', () => {
  it('GetAdobeForm reads its source, metadata, layout and schema', async () => {
    const name = formName();
    if (name === undefined) {
      skipRunningTest(NOT_SET);
      return;
    }
    const source = await liveCall('GetAdobeForm', {
      adobe_form_name: name,
      part: 'source',
    });
    const json = textOf(
      'source',
      succeeded('GetAdobeForm source', source),
      'source',
    );
    const provider = member(
      member(JSON.parse(json), 'generalInformation'),
      'dataprovider',
    );
    assert.ok(
      typeof provider === 'string' && provider !== '',
      `no data provider: ${json}`,
    );

    const metadata = await liveCall('GetAdobeForm', {
      adobe_form_name: name,
      part: 'metadata',
    });
    assert.ok(
      textOf(
        'metadata',
        succeeded('GetAdobeForm metadata', metadata),
        'metadata',
      ).includes('blueSource'),
      metadata.text,
    );

    const layout = await liveCall('GetAdobeForm', {
      adobe_form_name: name,
      part: 'layout',
      version: 'active',
    });
    assert.ok(
      textOf(
        'layout',
        succeeded('GetAdobeForm layout', layout),
        'layout',
      ).includes('xdp'),
      layout.text,
    );

    const schema = await liveCall('GetAdobeForm', {
      adobe_form_name: name,
      part: 'schema',
    });
    assert.ok(
      textOf(
        'schema',
        succeeded('GetAdobeForm schema', schema),
        'schema',
      ).includes('schema'),
      schema.text,
    );
  });
});

/** Run-unique names: the form and the run's own data provider. */
const SUFFIX = randomBytes(3).toString('hex').toUpperCase();
const FORM = `ZMCP_AFP_${SUFFIX}`;
const PROVIDER = `ZMCP_AFP_SD_${SUFFIX}`;
/** A second form of the run: a data provider and no layout. */
const BARE = `ZMCP_AFP_${randomBytes(3).toString('hex').toUpperCase()}`;
/** A third form of the run: the compact tools' cycle. */
const COMPACT = `ZMCP_AFP_${randomBytes(3).toString('hex').toUpperCase()}`;

/** The data provider a source names. */
function providerOf(source: string): unknown {
  return member(
    member(JSON.parse(source), 'generalInformation'),
    'dataprovider',
  );
}

/** `layout` with a comment before its last closing tag: another layout. */
function secondLayout(layout: string): string {
  const end = layout.lastIndexOf('</');
  assert.ok(end > 0, 'the layout has no closing tag');
  return `${layout.slice(0, end)}<!-- MCP live layout B -->${layout.slice(end)}`;
}

/** The service definition `source` under the name `name`. */
function renamedService(source: string, name: string): string {
  const keyword = 'define service ';
  const at = source.indexOf(keyword);
  assert.ok(at >= 0, `no "define service" in the provider's source: ${source}`);
  const start = at + keyword.length;
  let end = start;
  while (end < source.length && !' {\n\r\t'.includes(source[end] ?? ' ')) {
    end += 1;
  }
  return `${source.slice(0, start)}${name}${source.slice(end)}`;
}

/**
 * Whether the create answered or the object reads: a create that answered
 * an error may have created it all the same (a later step of the call
 * failed). A clean `404` means it is absent: nothing to delete, nothing
 * unknown. Any other failed read leaves the outcome unknown: it is named on
 * stderr and nothing is recorded, so nothing is deleted.
 */
async function confirmedCreate(
  answer: LiveAnswer,
  read: { tool: string; args: Record<string, string> },
): Promise<boolean> {
  if (answer.isError !== true) return true;
  const reads = await livePrepare(read.tool, read.args);
  if (reads.isError !== true) return true;
  if (isNotFound(reads)) return false;
  console.error(
    `[adobe forms] create outcome unknown, nothing recorded for deletion: ${JSON.stringify(read.args)}`,
  );
  return false;
}

liveSuite(['onprem'], 'An Adobe form of the run, written', () => {
  after(async () => {
    await releaseHeldLocks();
    await deleteRecorded();
  });

  it('CreateAdobeForm, UpdateAdobeForm (layout, data provider), ActivateAdobeForm, DeleteAdobeForm', async () => {
    const reference = formName();
    if (reference === undefined) {
      skipRunningTest(NOT_SET);
      return;
    }
    // The configured form and its data provider, read only (set-up).
    const referenceRead = await livePrepare('GetAdobeForm', {
      adobe_form_name: reference,
    });
    const referenceSource = textOf(
      'reference source',
      succeeded('GetAdobeForm reference source', referenceRead),
      'source',
    );
    const referenceProvider = providerOf(referenceSource);
    assert.equal(typeof referenceProvider, 'string', referenceSource);
    const referenceLayout = await livePrepare('GetAdobeForm', {
      adobe_form_name: reference,
      part: 'layout',
      version: 'active',
    });
    const layoutA = textOf(
      'reference layout',
      succeeded('GetAdobeForm reference layout', referenceLayout),
      'layout',
    );
    const layoutB = secondLayout(layoutA);
    const providerRead = await livePrepare('GetServiceDefinition', {
      service_definition_name: String(referenceProvider),
    });
    const ownSource = renamedService(
      textOf(
        'provider source',
        succeeded(
          'GetServiceDefinition of the reference provider',
          providerRead,
        ),
        'source',
      ),
      PROVIDER,
    );

    // The run's own data provider (set-up).
    await expectNameFree({
      tool: 'GetServiceDefinition',
      args: { service_definition_name: PROVIDER },
    });
    const sdCreated = await livePrepare('CreateServiceDefinition', {
      service_definition_name: PROVIDER,
      description: 'MCP Adobe form live provider',
      package_name: ownPackage(),
      source_code: ownSource,
      activate: true,
      transport_request: request(),
    });
    if (
      await confirmedCreate(sdCreated, {
        tool: 'GetServiceDefinition',
        args: { service_definition_name: PROVIDER },
      })
    ) {
      recordCreated('DeleteServiceDefinition', {
        service_definition_name: PROVIDER,
        ...onRequest(),
      });
    }
    succeeded('CreateServiceDefinition', sdCreated);

    // The form: cloud language version, the reference's provider, layout A.
    await expectNameFree({
      tool: 'GetAdobeForm',
      args: { adobe_form_name: FORM, part: 'metadata' },
    });
    const created = await liveCall('CreateAdobeForm', {
      adobe_form_name: FORM,
      package_name: ownPackage(),
      description: 'MCP Adobe form live case',
      abap_language_version: 'cloudDevelopment',
      data_provider: String(referenceProvider),
      layout: layoutA,
      activate: true,
      transport_request: request(),
    });
    if (
      await confirmedCreate(created, {
        tool: 'GetAdobeForm',
        args: { adobe_form_name: FORM, part: 'metadata' },
      })
    ) {
      recordCreated('DeleteAdobeForm', {
        adobe_form_name: FORM,
        ...onRequest(),
      });
    }
    succeeded('CreateAdobeForm', created);
    const createdLayout = await liveCall('GetAdobeForm', {
      adobe_form_name: FORM,
      part: 'layout',
      version: 'active',
    });
    assert.equal(
      textOf(
        'created layout',
        succeeded('GetAdobeForm', createdLayout),
        'layout',
      ),
      layoutA,
    );

    // Layout B on the active form, activated.
    const relaid = await liveCall('UpdateAdobeForm', {
      adobe_form_name: FORM,
      layout: layoutB,
      activate: true,
      transport_request: request(),
    });
    succeeded('UpdateAdobeForm layout', relaid);
    const activeB = await liveCall('GetAdobeForm', {
      adobe_form_name: FORM,
      part: 'layout',
      version: 'active',
    });
    assert.equal(
      textOf('layout B', succeeded('GetAdobeForm layout B', activeB), 'layout'),
      layoutB,
    );
    const metadataRead = await liveCall('GetAdobeForm', {
      adobe_form_name: FORM,
      part: 'metadata',
    });
    const metadata = textOf(
      'metadata',
      succeeded('GetAdobeForm metadata', metadataRead),
      'metadata',
    );
    assert.ok(
      metadata.includes('adtcore:abapLanguageVersion="cloudDevelopment"'),
      metadata,
    );
    // Nothing inactive is left: SAP refuses the inactive layout.
    const inactive = await liveCall('GetAdobeForm', {
      adobe_form_name: FORM,
      part: 'layout',
      version: 'inactive',
    });
    assert.equal(inactive.isError, true, inactive.text);

    // The run's own data provider, given in lower case, not activated by
    // the update: ActivateAdobeForm activates it.
    const reprovided = await liveCall('UpdateAdobeForm', {
      adobe_form_name: FORM,
      data_provider: PROVIDER.toLowerCase(),
      transport_request: request(),
    });
    succeeded('UpdateAdobeForm data provider', reprovided);
    const activated = await liveCall('ActivateAdobeForm', {
      adobe_form_name: FORM,
    });
    succeeded('ActivateAdobeForm', activated);
    const sourceRead = await liveCall('GetAdobeForm', {
      adobe_form_name: FORM,
      part: 'source',
    });
    const source = textOf(
      'source',
      succeeded('GetAdobeForm source', sourceRead),
      'source',
    );
    assert.equal(providerOf(source), PROVIDER, source);
    const keptB = await liveCall('GetAdobeForm', {
      adobe_form_name: FORM,
      part: 'layout',
      version: 'active',
    });
    assert.equal(
      textOf(
        'layout kept',
        succeeded('GetAdobeForm layout kept', keptB),
        'layout',
      ),
      layoutB,
    );

    const deleted = await liveCall('DeleteAdobeForm', {
      adobe_form_name: FORM,
      transport_request: request(),
    });
    succeeded('DeleteAdobeForm', deleted);
    await expectAbsent({
      tool: 'GetAdobeForm',
      args: { adobe_form_name: FORM, part: 'metadata' },
    });
    forgetCreated('DeleteAdobeForm', {
      adobe_form_name: FORM,
      ...onRequest(),
    });
  });

  it('CreateAdobeForm with a data provider and no layout: the source alone, and what SAP answers its activation', async () => {
    const reference = formName();
    if (reference === undefined) {
      skipRunningTest(NOT_SET);
      return;
    }
    const referenceRead = await livePrepare('GetAdobeForm', {
      adobe_form_name: reference,
    });
    const referenceProvider = providerOf(
      textOf(
        'reference source',
        succeeded('GetAdobeForm reference source', referenceRead),
        'source',
      ),
    );
    assert.equal(typeof referenceProvider, 'string');
    await expectNameFree({
      tool: 'GetAdobeForm',
      args: { adobe_form_name: BARE, part: 'metadata' },
    });
    const created = await liveCall('CreateAdobeForm', {
      adobe_form_name: BARE,
      package_name: ownPackage(),
      description: 'MCP Adobe form live, no layout',
      data_provider: String(referenceProvider),
      transport_request: request(),
    });
    if (
      await confirmedCreate(created, {
        tool: 'GetAdobeForm',
        args: { adobe_form_name: BARE, part: 'metadata' },
      })
    ) {
      recordCreated('DeleteAdobeForm', {
        adobe_form_name: BARE,
        ...onRequest(),
      });
    }
    succeeded('CreateAdobeForm without a layout', created);
    const sourceRead = await liveCall('GetAdobeForm', {
      adobe_form_name: BARE,
      part: 'source',
      version: 'inactive',
    });
    const source = textOf(
      'inactive source',
      succeeded('GetAdobeForm inactive source', sourceRead),
      'source',
    );
    assert.equal(providerOf(source), referenceProvider, source);
    // SAP's own answer to a form with no layout, as it came.
    const activated = await liveCall('ActivateAdobeForm', {
      adobe_form_name: BARE,
    });
    console.error(
      `[adobe forms] activation without a layout: ${activated.text}`,
    );
    assert.equal(activated.isError, true, activated.text);
    assert.ok(activated.text.includes('Please upload layout'), activated.text);
  });

  it('HandlerValidate, HandlerCreate, HandlerLock, HandlerUpdate (metadata, layout, source), HandlerActivate, HandlerRead, HandlerDelete', async () => {
    const reference = formName();
    if (reference === undefined) {
      skipRunningTest(NOT_SET);
      return;
    }
    // The configured form's data provider and layout, read only (set-up).
    const referenceRead = await livePrepare('GetAdobeForm', {
      adobe_form_name: reference,
    });
    const referenceProvider = providerOf(
      textOf(
        'reference source',
        succeeded('GetAdobeForm reference source', referenceRead),
        'source',
      ),
    );
    assert.equal(typeof referenceProvider, 'string');
    const layout = textOf(
      'reference layout',
      succeeded(
        'GetAdobeForm reference layout',
        await livePrepare('GetAdobeForm', {
          adobe_form_name: reference,
          part: 'layout',
          version: 'active',
        }),
      ),
      'layout',
    );

    // SAP refuses a form's validation without a description (400
    // "The description is missing", measured 2026-12-25).
    const validated = await liveCall('HandlerWrite', {
      action: 'validate',
      object_type: 'ADOBE_FORM',
      object_name: COMPACT,
      package_name: ownPackage(),
      description: 'MCP Adobe form compact case',
    });
    assert.equal(
      member(
        payloadOf(succeeded('HandlerValidate ADOBE_FORM', validated)),
        'admissible',
      ),
      true,
      validated.text,
    );
    await expectNameFree({
      tool: 'GetAdobeForm',
      args: { adobe_form_name: COMPACT, part: 'metadata' },
    });
    const created = await liveCall('HandlerWrite', {
      action: 'create',
      object_type: 'ADOBE_FORM',
      object_name: COMPACT,
      package_name: ownPackage(),
      description: 'MCP Adobe form compact case',
      transport_request: request(),
    });
    if (
      await confirmedCreate(created, {
        tool: 'GetAdobeForm',
        args: { adobe_form_name: COMPACT, part: 'metadata' },
      })
    ) {
      recordCreated('DeleteAdobeForm', {
        adobe_form_name: COMPACT,
        ...onRequest(),
      });
    }
    succeeded('HandlerCreate ADOBE_FORM', created);

    const locked = await liveCall('HandlerWrite', {
      action: 'lock',
      object_type: 'ADOBE_FORM',
      object_name: COMPACT,
    });
    const handle = member(
      payloadOf(succeeded('HandlerLock ADOBE_FORM', locked)),
      'lock_handle',
    );
    assert.equal(typeof handle, 'string', locked.text);
    if (typeof handle === 'string') {
      holdLock({
        object_type: 'ADOBE_FORM',
        object_name: COMPACT,
        lock_handle: handle,
      });
    }
    // Metadata as read back, then the layout, then the data provider.
    const metadataRead = await liveCall('HandlerRead', {
      object_type: 'ADOBE_FORM',
      object_name: COMPACT,
      part: 'metadata',
      version: 'inactive',
    });
    const metadata = textOf(
      'metadata read back',
      succeeded('HandlerRead ADOBE_FORM metadata', metadataRead),
      'metadata',
    );
    const metadataWritten = await liveCall('HandlerWrite', {
      action: 'update',
      object_type: 'ADOBE_FORM',
      object_name: COMPACT,
      part: 'metadata',
      source_code: metadata,
      lock_handle: handle,
      transport_request: request(),
    });
    succeeded('HandlerUpdate ADOBE_FORM metadata', metadataWritten);
    const layoutWritten = await liveCall('HandlerWrite', {
      action: 'update',
      object_type: 'ADOBE_FORM',
      object_name: COMPACT,
      part: 'layout',
      layout,
      lock_handle: handle,
      transport_request: request(),
    });
    succeeded('HandlerUpdate ADOBE_FORM layout', layoutWritten);
    const sourceWritten = await liveCall('HandlerWrite', {
      action: 'update',
      object_type: 'ADOBE_FORM',
      object_name: COMPACT,
      part: 'source',
      data_provider: String(referenceProvider),
      lock_handle: handle,
      transport_request: request(),
    });
    succeeded('HandlerUpdate ADOBE_FORM source', sourceWritten);
    unlockSending(String(handle));
    const unlockAnswer = await liveCall('HandlerWrite', {
      action: 'unlock',
      object_type: 'ADOBE_FORM',
      object_name: COMPACT,
      lock_handle: handle,
    });
    const unlocked = succeeded('HandlerWrite unlock ADOBE_FORM', unlockAnswer);
    if (unlocked.isError !== true) lockReleased(String(handle));

    const activated = await liveCall('HandlerWrite', {
      action: 'activate',
      object_type: 'ADOBE_FORM',
      object_name: COMPACT,
    });
    succeeded('HandlerActivate ADOBE_FORM', activated);
    const activeLayout = await liveCall('HandlerRead', {
      object_type: 'ADOBE_FORM',
      object_name: COMPACT,
      part: 'layout',
      version: 'active',
    });
    assert.equal(
      textOf(
        'active layout',
        succeeded('HandlerRead ADOBE_FORM layout', activeLayout),
        'layout',
      ),
      layout,
    );
    const activeSource = await liveCall('HandlerRead', {
      object_type: 'ADOBE_FORM',
      object_name: COMPACT,
      part: 'source',
    });
    const source = textOf(
      'active source',
      succeeded('HandlerRead ADOBE_FORM source', activeSource),
      'source',
    );
    assert.equal(providerOf(source), referenceProvider, source);
    const schema = await liveCall('HandlerRead', {
      object_type: 'ADOBE_FORM',
      object_name: COMPACT,
      part: 'schema',
    });
    assert.ok(
      textOf(
        'schema',
        succeeded('HandlerRead ADOBE_FORM schema', schema),
        'schema',
      ).includes('schema'),
      schema.text,
    );

    const relocked = payloadOf(
      succeeded(
        'HandlerLock before the delete',
        await livePrepare('HandlerWrite', {
          action: 'lock',
          object_type: 'ADOBE_FORM',
          object_name: COMPACT,
        }),
      ),
    );
    const deleteHandle = member(relocked, 'lock_handle');
    if (typeof deleteHandle === 'string') {
      holdLock({
        object_type: 'ADOBE_FORM',
        object_name: COMPACT,
        lock_handle: deleteHandle,
      });
    }
    const deleted = await liveCall('HandlerWrite', {
      action: 'delete',
      object_type: 'ADOBE_FORM',
      object_name: COMPACT,
      lock_handle: deleteHandle,
      transport_request: request(),
    });
    succeeded('HandlerDelete ADOBE_FORM', deleted);
    await expectAbsent({
      tool: 'HandlerRead',
      args: {
        object_type: 'ADOBE_FORM',
        object_name: COMPACT,
        part: 'metadata',
      },
    });
    forgetCreated('DeleteAdobeForm', {
      adobe_form_name: COMPACT,
      ...onRequest(),
    });
    unlockSending(String(deleteHandle));
    const freed = await livePrepare('HandlerWrite', {
      action: 'unlock',
      object_type: 'ADOBE_FORM',
      object_name: COMPACT,
      lock_handle: deleteHandle,
    });
    if (freed.isError !== true) lockReleased(String(deleteHandle));
  });
});
