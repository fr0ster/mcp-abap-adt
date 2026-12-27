/**
 * An edit lock needs a way to release it. Denying HandlerWrite's unlock,
 * including with the older HandlerUnlock spelling, leaves neither lock
 * action available, the other actions kept. An explicit denial of lock
 * still allows releasing a held lock.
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

function writeOf(narrowed: readonly IHandlerGroup[]): HandlerEntry | undefined {
  return narrowed
    .flatMap((group) => group.getHandlers())
    .find((entry) => entry.toolDefinition.name === 'HandlerWrite');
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
const LOCK = { action: 'lock', object_type: 'CLASS', object_name: 'ZCL_A' };
const ON_PROGRAM = { object_type: 'PROGRAM', object_name: 'ZPROG' };

/** Whether the narrowed schema takes `args`. */
const takes = (entry: HandlerEntry, args: Record<string, unknown>) =>
  entry.toolDefinition.inputSchema.safeParse(args).success;

/** HandlerWrite's actions but `gone`, in their order. */
const actionsBut = (...gone: string[]) =>
  actionsOf(writeOf(groups()) ?? assert.fail('HandlerWrite is served')).filter(
    (action) => !gone.includes(action),
  );

describe("the deny list on HandlerWrite's lock actions", () => {
  for (const entry of ['HandlerWrite.unlock', 'HandlerUnlock', 'HandlerUn*']) {
    it(`${entry}: without unlock, no lock action is offered; the other actions stay`, async () => {
      const write = writeOf(compact(entry));
      assert.ok(write !== undefined);
      assert.deepEqual(actionsOf(write), actionsBut('lock', 'unlock'));
      await refuses(write, LOCK);
      await refuses(write, UNLOCK);
      assert.deepEqual(unmatchedEntries(groups(), denied(entry)), []);
    });
  }

  it('HandlerWrite.lock: the lock refused; the unlock kept', async () => {
    const write = writeOf(compact('HandlerWrite.lock'));
    assert.ok(write !== undefined);
    assert.deepEqual(actionsOf(write), actionsBut('lock'));
    await refuses(write, LOCK);
    assert.equal(takes(write, UNLOCK), true);
  });

  it('both actions denied leave neither, the other actions kept', () => {
    for (const entries of [
      ['HandlerWrite.lock', 'HandlerUnlock'],
      ['HandlerWrite.lock', 'HandlerWrite.unlock'],
    ]) {
      const write = writeOf(compact(...entries));
      assert.ok(write !== undefined);
      assert.deepEqual(actionsOf(write), actionsBut('lock', 'unlock'));
    }
  });

  it('a value entry on HandlerUnlock stops the start, naming HandlerWrite.unlock', () => {
    for (const text of ['HandlerUnlock.CLASS', 'HandlerUnlock.CL*']) {
      assert.throws(
        () => parseDeniedEntry(text, 'MCP_DENY_ACTIONS'),
        (error: unknown) =>
          error instanceof ParameterRefusal &&
          error.message.includes('HandlerWrite.unlock') &&
          error.message.includes('HandlerWrite.unlock.<TYPE>'),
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

describe('a denial naming an action and a type (a pair)', () => {
  it('HandlerWrite.unlock.CLASS: no lock action on CLASS; CLASS kept for the other actions, every other type keeps both', async () => {
    const entry = 'HandlerWrite.unlock.CLASS';
    const write = writeOf(compact(entry));
    assert.ok(write !== undefined);
    assert.equal(typesOf(write).includes('CLASS'), true);
    assert.deepEqual(actionsOf(write), actionsBut());
    assert.deepEqual(unmatchedEntries(groups(), denied(entry)), []);
    await refuses(write, LOCK);
    await refuses(write, UNLOCK);
    assert.equal(takes(write, { action: 'lock', ...ON_PROGRAM }), true);
    assert.equal(
      takes(write, { action: 'unlock', ...ON_PROGRAM, lock_handle: 'H' }),
      true,
    );
  });

  it('HandlerWrite.unlock.*: the same as HandlerWrite.unlock', () => {
    const write = writeOf(compact('HandlerWrite.unlock.*'));
    assert.ok(write !== undefined);
    assert.deepEqual(actionsOf(write), actionsBut('lock', 'unlock'));
  });

  it('both pairs on CLASS close both actions on the type alone', async () => {
    const write = writeOf(
      compact('HandlerWrite.lock.CLASS', 'HandlerWrite.unlock.CLASS'),
    );
    assert.ok(write !== undefined);
    assert.equal(typesOf(write).includes('CLASS'), true);
    assert.deepEqual(actionsOf(write), actionsBut());
    await refuses(write, LOCK);
    await refuses(write, UNLOCK);
    assert.equal(takes(write, { action: 'lock', ...ON_PROGRAM }), true);
  });

  it('a pair naming nothing of the tool is reported unmatched', () => {
    for (const entry of [
      'HandlerWrite.lock.nothing',
      'HandlerWrite.unlock.nothing',
      'HandlerWrite.unlock.NOPE',
    ]) {
      assert.deepEqual(unmatchedEntries(groups(), denied(entry)), [entry]);
    }
  });
});
