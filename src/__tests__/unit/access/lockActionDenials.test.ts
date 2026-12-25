/**
 * An edit lock needs a way to release it. Denying unlock, including with
 * the older HandlerUnlock spelling, leaves neither action available.
 * An explicit denial of lock still allows releasing a held lock.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compactToolSet } from '../../../../compact/src/launcher';
import {
  type DeniedActions,
  parseDeniedEntry,
} from '../../../lib/access/deniedActions';
import {
  unmatchedEntries,
  withoutDenied,
} from '../../../lib/access/withoutDenied';
import { ParameterRefusal } from '../../../lib/config/authParameters';
import type {
  HandlerEntry,
  IHandlerGroup,
} from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { listedJson } from '../../helpers/listedJson';
import { parityConnection, silentLogger } from '../../helpers/lowToCompact';

const denied = (...entries: string[]): DeniedActions =>
  entries.map((entry) => parseDeniedEntry(entry, 'test'));

const groups = (): IHandlerGroup[] =>
  compactToolSet.groups(noConnectionContext(), 'stdio', { dataTools: true });

const compact = (...entries: string[]) =>
  withoutDenied(groups(), denied(...entries));

function lockOf(narrowed: readonly IHandlerGroup[]): HandlerEntry | undefined {
  return narrowed
    .flatMap((group) => group.getHandlers())
    .find((entry) => entry.toolDefinition.name === 'HandlerLock');
}

function actionsOf(entry: HandlerEntry): string[] {
  const node = listedJson(entry.toolDefinition.inputSchema).properties?.action;
  if (node === undefined || typeof node === 'boolean') return [];
  if (node.const !== undefined) return [String(node.const)];
  return (node.enum ?? []).map(String);
}

/** Whether the narrowed call refuses `args` before anything is sent. */
async function refuses(entry: HandlerEntry, args: Record<string, unknown>) {
  const connection = parityConnection();
  await assert.rejects(
    entry.call({ connection, logger: silentLogger }, args),
    (error: unknown) =>
      error instanceof Error &&
      error.message.startsWith('Input validation error'),
  );
  assert.equal(connection.requests.length, 0);
}

const UNLOCK = {
  action: 'unlock',
  object_type: 'CLASS',
  object_name: 'ZCL_A',
  lock_handle: 'H',
};
const LOCK = { object_type: 'CLASS', object_name: 'ZCL_A' };

describe('the deny list on HandlerLock’s actions', () => {
  for (const entry of ['HandlerLock.unlock', 'HandlerUnlock', 'HandlerUn*']) {
    it(`${entry}: without unlock, no lock action is offered`, () => {
      assert.equal(lockOf(compact(entry)), undefined);
      assert.deepEqual(unmatchedEntries(groups(), denied(entry)), []);
    });
  }

  it('HandlerLock.lock: the lock refused, stated or by default; the unlock kept', async () => {
    const lock = lockOf(compact('HandlerLock.lock'));
    assert.ok(lock !== undefined);
    assert.deepEqual(actionsOf(lock), ['unlock']);
    await refuses(lock, LOCK);
    await refuses(lock, { ...LOCK, action: 'lock' });
    assert.equal(
      lock.toolDefinition.inputSchema.safeParse(UNLOCK).success,
      true,
    );
  });

  it('both actions denied leave HandlerLock out', () => {
    assert.equal(
      lockOf(compact('HandlerLock.lock', 'HandlerUnlock')),
      undefined,
    );
    assert.equal(
      lockOf(compact('HandlerLock.lock', 'HandlerLock.unlock')),
      undefined,
    );
  });

  it('a value entry on HandlerUnlock stops the start, naming HandlerLock', () => {
    for (const text of ['HandlerUnlock.CLASS', 'HandlerUnlock.CL*']) {
      assert.throws(
        () => parseDeniedEntry(text, 'MCP_DENY_ACTIONS'),
        (error: unknown) =>
          error instanceof ParameterRefusal &&
          error.message.includes('HandlerLock.unlock') &&
          error.message.includes('HandlerLock.<TYPE>'),
      );
    }
  });
});

function typesOf(entry: HandlerEntry): string[] {
  const node = listedJson(entry.toolDefinition.inputSchema).properties
    ?.object_type;
  if (node === undefined || typeof node === 'boolean') return [];
  return (node.enum ?? []).map(String);
}

describe('a denial naming an action and a type (two values)', () => {
  it('HandlerLock.unlock.CLASS: CLASS leaves, every other type keeps both actions', async () => {
    const entry = 'HandlerLock.unlock.CLASS';
    const lock = lockOf(compact(entry));
    assert.ok(lock !== undefined);
    assert.equal(typesOf(lock).includes('CLASS'), false);
    assert.equal(typesOf(lock).includes('PROGRAM'), true);
    assert.deepEqual([...actionsOf(lock)].sort(), ['lock', 'unlock']);
    assert.deepEqual(unmatchedEntries(groups(), denied(entry)), []);
    await refuses(lock, LOCK);
  });

  it('HandlerLock.unlock.*: the same as HandlerLock.unlock', () => {
    assert.equal(lockOf(compact('HandlerLock.unlock.*')), undefined);
  });

  it('a one-value HandlerLock.CLASS covers both actions on the type', () => {
    const lock = lockOf(compact('HandlerLock.CLASS'));
    assert.ok(lock !== undefined);
    assert.equal(typesOf(lock).includes('CLASS'), false);
    assert.deepEqual([...actionsOf(lock)].sort(), ['lock', 'unlock']);
  });

  it('a pair naming nothing of the tool is reported unmatched', () => {
    for (const entry of [
      'HandlerLock.nothing.CLASS',
      'HandlerLock.unlock.NOPE',
    ]) {
      assert.deepEqual(unmatchedEntries(groups(), denied(entry)), [entry]);
    }
  });
});
