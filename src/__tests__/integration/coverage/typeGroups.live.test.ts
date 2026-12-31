/**
 * Type groups (`TYPE/DG`), live.
 *
 * - On both systems: the reads, the version tools and the name validation,
 *   on a delivered type group the configuration names (`type_group_read`,
 *   case `read_delivered_type_group`), read only; the validation of a free
 *   run name sends nothing that creates.
 * - GetWhereUsed of `TYPE/DG`: on the cloud the delivered type group's; on
 *   premise the run's own (the delivered `ABAP` answered `500` "SAP Paging
 *   overflow when storing data in the ABAP memory", 2026-11-30).
 * - On premise: the write cycle of the full tools and of the compact ones,
 *   each on a type group of its own in the package the coverage suites
 *   create in (`ownPackage`), its name read free first and recorded for
 *   cleanup before its create, then deleted and read absent. ABAP cloud
 *   offers no write: its create answers `403` EU/519 (`S_DEVELOP`, measured
 *   on the trial 2026-11-28 and 2026-11-30), so the tools are on premise only.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, it } from 'node:test';
import { getTestCase } from '../helpers/configHelpers';
import {
  deleteRecorded,
  expectAbsent,
  expectNameFree,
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

/** Run-unique names of five characters, the most a type group takes. */
const SUFFIX = randomBytes(2).toString('hex').toUpperCase().slice(0, 3);
const FULL = `ZT${SUFFIX}`;
const COMPACT = `ZU${SUFFIX}`;
const FREE = `ZV${SUFFIX}`;

/** The delivered type group the configuration names; `undefined` when none. */
function deliveredName(): string | undefined {
  const name = member(
    getTestCase('type_group_read', 'read_delivered_type_group')?.params,
    'type_group_name',
  );
  return typeof name === 'string' && name !== '' ? name : undefined;
}

const NOT_SET =
  'type_group_read.test_cases[name=read_delivered_type_group].params.type_group_name is not set';

/** The versions a list answered: each one's number, and no address. */
function versionIds(answer: LiveAnswer): string[] {
  const versions = member(payloadOf(answer), 'versions');
  if (!Array.isArray(versions) || versions.length === 0) {
    throw new Error(`no versions: ${answer.text}`);
  }
  assert.ok(!answer.text.includes('/sap/bc/adt'), answer.text);
  return versions.map((version) => {
    const id = member(version, 'versionId');
    if (typeof id !== 'string' || id === '') {
      throw new Error(`a version without versionId: ${answer.text}`);
    }
    return id;
  });
}

liveSuite(['onprem', 'cloud'], 'A delivered type group, read', () => {
  it('GetTypeGroup and HandlerRead read its source and its metadata', async () => {
    const name = deliveredName();
    if (name === undefined) {
      skipRunningTest(NOT_SET);
      return;
    }
    const source = await liveCall('GetTypeGroup', {
      type_group_name: name,
      part: 'source',
    });
    assert.ok(
      succeeded('GetTypeGroup source', source)
        .text.toUpperCase()
        .includes('TYPE-POOL'),
      source.text,
    );
    const metadata = await liveCall('GetTypeGroup', {
      type_group_name: name,
      part: 'metadata',
    });
    assert.ok(
      succeeded('GetTypeGroup metadata', metadata).text.includes(
        'abapTypeGroup',
      ),
      metadata.text,
    );
    const compactSource = await liveCall('HandlerRead', {
      object_type: 'TYPE_GROUP',
      part: 'source',
      object_name: name,
    });
    assert.equal(
      member(
        payloadOf(succeeded('HandlerRead source', compactSource)),
        'type_group_name',
      ),
      name.toUpperCase(),
    );
    const compactMetadata = await liveCall('HandlerRead', {
      object_type: 'TYPE_GROUP',
      part: 'metadata',
      object_name: name,
    });
    assert.ok(
      succeeded('HandlerRead metadata', compactMetadata).text.includes(
        'abapTypeGroup',
      ),
    );
  });

  it('the version tools list its versions, read one and compare it', async () => {
    const name = deliveredName();
    if (name === undefined) {
      skipRunningTest(NOT_SET);
      return;
    }
    const listed = await liveCall('GetTypeGroupVersions', {
      type_group_name: name,
    });
    const ids = versionIds(succeeded('GetTypeGroupVersions', listed));
    const to = ids[0] ?? '';
    const from = ids[ids.length - 1] ?? '';
    const read = await liveCall('GetTypeGroupVersionSource', {
      type_group_name: name,
      version_id: to,
    });
    succeeded('GetTypeGroupVersionSource', read);
    const diff = await liveCall('GetTypeGroupVersionDiff', {
      type_group_name: name,
      version_id_from: from,
      version_id_to: to,
    });
    succeeded('GetTypeGroupVersionDiff', diff);
    const objectVersions = await liveCall('GetObjectVersions', {
      object_type: 'type_group',
      object_name: name,
    });
    succeeded('GetObjectVersions type_group', objectVersions);
    const objectSource = await liveCall('GetObjectVersionSource', {
      object_type: 'type_group',
      object_name: name,
      version_id: to,
    });
    succeeded('GetObjectVersionSource type_group', objectSource);
    const objectDiff = await liveCall('GetObjectVersionDiff', {
      object_type: 'type_group',
      object_name: name,
      version_id_from: from,
      version_id_to: to,
    });
    succeeded('GetObjectVersionDiff type_group', objectDiff);
  });

  it('HandlerValidate admits a free name', async () => {
    const validated = await liveCall('HandlerWrite', {
      action: 'validate',
      object_type: 'TYPE_GROUP',
      object_name: FREE,
    });
    assert.equal(
      member(payloadOf(succeeded('HandlerValidate', validated)), 'admissible'),
      true,
      validated.text,
    );
  });
});

liveSuite(['cloud'], 'A delivered type group, its where-used', () => {
  // On ABAP cloud the where-used of the delivered type group answers (200,
  // measured 2026-11-30). On premise it does not: SAP answered `500`
  // "SAP Paging overflow when storing data in the ABAP memory" for `ABAP`
  // (2026-11-30), a type group with very many users; the on-premise case
  // reads the run's own type group (the write suite).
  it('GetWhereUsed answers the users of the delivered type group', async () => {
    const name = deliveredName();
    if (name === undefined) {
      skipRunningTest(NOT_SET);
      return;
    }
    const used = await liveCall('GetWhereUsed', {
      object_type: 'TYPE/DG',
      object_name: name,
      background: false,
    });
    succeeded('GetWhereUsed TYPE/DG', used);
    assert.ok(used.text.length > 0);
  });
});

liveSuite(['onprem'], 'A type group of the run, written', () => {
  after(async () => {
    await releaseHeldLocks();
    await deleteRecorded();
    await expectAbsent({
      tool: 'GetTypeGroup',
      args: { type_group_name: FULL },
    });
    await expectAbsent({
      tool: 'GetTypeGroup',
      args: { type_group_name: COMPACT },
    });
  });

  it('CreateTypeGroup, UpdateTypeGroup, ActivateTypeGroup, DeleteTypeGroup', async () => {
    await expectNameFree({
      tool: 'GetTypeGroup',
      args: { type_group_name: FULL },
    });
    recordCreated('DeleteTypeGroup', {
      type_group_name: FULL,
      ...onRequest(),
    });
    const created = await liveCall('CreateTypeGroup', {
      type_group_name: FULL,
      package_name: ownPackage(),
      description: 'MCP type group live case',
      transport_request: request(),
    });
    succeeded('CreateTypeGroup', created);
    const updated = await liveCall('UpdateTypeGroup', {
      type_group_name: FULL,
      source_code: `TYPE-POOL ${FULL.toLowerCase()}.\nTYPES ${FULL.toLowerCase()}_x TYPE c LENGTH 10.\n`,
      transport_request: request(),
    });
    succeeded('UpdateTypeGroup', updated);
    const activated = await liveCall('ActivateTypeGroup', {
      type_group_name: FULL,
    });
    succeeded('ActivateTypeGroup', activated);
    const read = succeeded(
      'GetTypeGroup after the activation',
      await livePrepare('GetTypeGroup', {
        type_group_name: FULL,
        part: 'source',
      }),
    );
    assert.ok(read.text.toLowerCase().includes(`${FULL.toLowerCase()}_x`));
    // Its where-used: SAP answers the type group no object uses yet.
    const used = await liveCall('GetWhereUsed', {
      object_type: 'TYPE/DG',
      object_name: FULL,
      background: false,
    });
    succeeded('GetWhereUsed TYPE/DG of the run', used);
    const deleted = await liveCall('DeleteTypeGroup', {
      type_group_name: FULL,
      transport_request: request(),
    });
    succeeded('DeleteTypeGroup', deleted);
    await expectAbsent({
      tool: 'GetTypeGroup',
      args: { type_group_name: FULL },
    });
  });

  it('HandlerCreate, HandlerLock, HandlerUpdate, HandlerActivate, HandlerDelete', async () => {
    await expectNameFree({
      tool: 'GetTypeGroup',
      args: { type_group_name: COMPACT },
    });
    recordCreated('DeleteTypeGroup', {
      type_group_name: COMPACT,
      ...onRequest(),
    });
    const created = await liveCall('HandlerWrite', {
      action: 'create',
      object_type: 'TYPE_GROUP',
      object_name: COMPACT,
      package_name: ownPackage(),
      description: 'MCP type group compact case',
      transport_request: request(),
    });
    succeeded('HandlerCreate TYPE_GROUP', created);

    const locked = await liveCall('HandlerWrite', {
      action: 'lock',
      object_type: 'TYPE_GROUP',
      object_name: COMPACT,
    });
    const handle = member(
      payloadOf(succeeded('HandlerLock TYPE_GROUP', locked)),
      'lock_handle',
    );
    assert.equal(typeof handle, 'string', locked.text);
    if (typeof handle === 'string') {
      holdLock({
        object_type: 'TYPE_GROUP',
        object_name: COMPACT,
        lock_handle: handle,
      });
    }
    const written = await liveCall('HandlerWrite', {
      action: 'update',
      object_type: 'TYPE_GROUP',
      object_name: COMPACT,
      source_code: `TYPE-POOL ${COMPACT.toLowerCase()}.\nTYPES ${COMPACT.toLowerCase()}_y TYPE i.\n`,
      lock_handle: handle,
      transport_request: request(),
    });
    unlockSending(String(handle));
    const unlockAnswer = await liveCall('HandlerWrite', {
      action: 'unlock',
      object_type: 'TYPE_GROUP',
      object_name: COMPACT,
      lock_handle: handle,
    });
    const unlocked = succeeded('HandlerWrite unlock TYPE_GROUP', unlockAnswer);
    if (unlocked.isError !== true) lockReleased(String(handle));
    succeeded('HandlerUpdate TYPE_GROUP', written);
    const activated = await liveCall('HandlerWrite', {
      action: 'activate',
      object_type: 'TYPE_GROUP',
      object_name: COMPACT,
    });
    succeeded('HandlerActivate TYPE_GROUP', activated);

    const relocked = payloadOf(
      succeeded(
        'HandlerLock before the delete',
        await livePrepare('HandlerWrite', {
          action: 'lock',
          object_type: 'TYPE_GROUP',
          object_name: COMPACT,
        }),
      ),
    );
    const deleteHandle = member(relocked, 'lock_handle');
    if (typeof deleteHandle === 'string') {
      holdLock({
        object_type: 'TYPE_GROUP',
        object_name: COMPACT,
        lock_handle: deleteHandle,
      });
    }
    const deleted = await liveCall('HandlerWrite', {
      action: 'delete',
      object_type: 'TYPE_GROUP',
      object_name: COMPACT,
      lock_handle: deleteHandle,
      transport_request: request(),
    });
    succeeded('HandlerDelete TYPE_GROUP', deleted);
    await expectAbsent({
      tool: 'HandlerRead',
      args: {
        object_type: 'TYPE_GROUP',
        part: 'source',
        object_name: COMPACT,
      },
    });
    unlockSending(String(deleteHandle));
    const freed = await livePrepare('HandlerWrite', {
      action: 'unlock',
      object_type: 'TYPE_GROUP',
      object_name: COMPACT,
      lock_handle: deleteHandle,
    });
    if (freed.isError !== true) lockReleased(String(deleteHandle));
  });
});
