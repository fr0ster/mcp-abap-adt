/**
 * A DDIC lock object (ENQU/DL) of the run, on premise: created over the
 * shared table, read, updated, read again, deleted and read absent. The
 * shared table the configured system provides is the primary table; its
 * standard client and first key field are the lock parameters.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, it } from 'node:test';
import {
  configuredSystemKind,
  getSharedDependenciesConfig,
} from '../helpers/configHelpers';
import {
  deleteRecorded,
  expectAbsent,
  expectNameFree,
  liveCall,
  liveSuite,
  recordCreated,
} from '../helpers/live';
import { onRequest, ownPackage, request, succeeded } from './ownObjects';

const SUFFIX = randomBytes(2).toString('hex').toUpperCase();
const NAME = `EZMCP_${SUFFIX}`;

function member(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

function sharedTable(): string {
  const kind = configuredSystemKind();
  const tables: unknown = getSharedDependenciesConfig()?.tables;
  const found = Array.isArray(tables)
    ? tables.find((table) => {
        const availableIn = member(table, 'available_in');
        return (
          typeof member(table, 'name') === 'string' &&
          (!Array.isArray(availableIn) || availableIn.includes(kind))
        );
      })
    : undefined;
  const name = member(found, 'name');
  if (typeof name !== 'string') {
    throw new Error('the test config names no shared table for this system');
  }
  return name;
}

liveSuite(['onprem'], 'A DDIC lock object of the run', () => {
  after(async () => {
    await deleteRecorded();
    await expectAbsent({
      tool: 'GetLockObject',
      args: { lock_object_name: NAME },
    });
  });

  it('CreateLockObject, GetLockObject, UpdateLockObject, DeleteLockObject', async () => {
    await expectNameFree({
      tool: 'GetLockObject',
      args: { lock_object_name: NAME },
    });
    recordCreated('DeleteLockObject', {
      lock_object_name: NAME,
      ...onRequest(),
    });
    const created = await liveCall('CreateLockObject', {
      lock_object_name: NAME,
      package_name: ownPackage(),
      description: 'MCP lock object live case',
      primary_table_name: sharedTable(),
      lock_mode: 'E',
      allow_rfc: false,
      lock_parameters: ['MANDT', 'FLD1'],
      transport_request: request(),
    });
    succeeded('CreateLockObject', created);
    const read = await liveCall('GetLockObject', {
      lock_object_name: NAME,
    });
    succeeded('GetLockObject after creation', read);
    assert.ok(read.text.includes('MCP lock object live case'));
    const updated = await liveCall('UpdateLockObject', {
      lock_object_name: NAME,
      description: 'MCP lock object live case changed',
      allow_rfc: true,
      transport_request: request(),
    });
    succeeded('UpdateLockObject', updated);
    const changed = await liveCall('GetLockObject', {
      lock_object_name: NAME,
    });
    succeeded('GetLockObject after the update', changed);
    assert.ok(changed.text.includes('MCP lock object live case changed'));
    const deleted = await liveCall('DeleteLockObject', {
      lock_object_name: NAME,
      transport_request: request(),
    });
    succeeded('DeleteLockObject', deleted);
    await expectAbsent({
      tool: 'GetLockObject',
      args: { lock_object_name: NAME },
    });
  });
});
