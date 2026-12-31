/**
 * The tool needs table (`capabilities/toolNeeds.ts`) against what the
 * starts serve: every tool `tools/list` answers, on every binary, set and
 * variant, is a row of `SERVED_TOOLS` (whose mapped type makes `TOOL_NEEDS`
 * refuse a row missing at compile time), and no row names a tool no start
 * serves. The compact tools that dispatch read their needs per object type,
 * mode or kind.
 *
 * Runs in the unit suite over the ADT stand-in; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  COMPACT_DELETE,
  COMPACT_DELETE_ROUTES,
} from '../../../lib/adtProjections';
import {
  needsOf,
  SERVED_TOOLS,
  TOOL_NEEDS,
} from '../../../lib/capabilities/toolNeeds';
import { servedTools } from '../../helpers/servedTools';

describe('every served tool has a row', () => {
  it('the rows are exactly the tools the starts list', async () => {
    const served = new Set((await servedTools()).map((tool) => tool.name));
    const rows = new Set<string>(SERVED_TOOLS);
    assert.deepEqual(
      [...served].filter((name) => !rows.has(name)).sort(),
      [],
      'served without a row',
    );
    assert.deepEqual(
      [...rows].filter((name) => !served.has(name)).sort(),
      [],
      'a row no start serves',
    );
    assert.equal(Object.keys(TOOL_NEEDS).length, SERVED_TOOLS.length);
  });

  it('a tool with no row (a host tool) needs nothing', () => {
    assert.deepEqual(needsOf('HostOwnTool', {}), []);
  });
});

describe('the compact tools read their needs from the call', () => {
  it('HandlerDelete: the deletion framework exactly where its route deletes through it', () => {
    const members = new Set([
      ...COMPACT_DELETE.onprem,
      ...COMPACT_DELETE.cloud,
    ]);
    for (const member of members) {
      const route: { api: string; operation: string } =
        COMPACT_DELETE_ROUTES[member];
      const framework =
        route.operation === 'delete' &&
        route.api !== 'metadataExtension' &&
        route.api !== 'typeGroup' &&
        route.api !== 'adobeForm' &&
        route.api !== 'checkVariant';
      const own =
        member === 'CLASS'
          ? ['oo/classes']
          : member === 'INTERFACE'
            ? ['oo/interfaces']
            : [];
      assert.deepEqual(
        needsOf('HandlerWrite', { action: 'delete', object_type: member }),
        framework ? [...own, 'deletion/delete'] : [],
        member,
      );
    }
  });

  it('HandlerGetData and GetTableContents: the free-style preview, for SQL and for a table (the table read sends SELECT * through it)', () => {
    assert.deepEqual(needsOf('HandlerGetData', { sql_query: 'SELECT' }), [
      'datapreview/freestyle',
    ]);
    assert.deepEqual(needsOf('HandlerGetData', { object_name: 'T' }), [
      'datapreview/freestyle',
    ]);
    assert.deepEqual(needsOf('GetTableContents', { table_name: 'T' }), [
      'datapreview/freestyle',
    ]);
  });

  it('a class and an interface delete need their collection, core and compact alike', () => {
    assert.deepEqual(
      needsOf('HandlerWrite', { action: 'delete', object_type: 'CLASS' }),
      needsOf('DeleteClass', {}),
    );
    assert.deepEqual(
      needsOf('HandlerWrite', { action: 'delete', object_type: 'INTERFACE' }),
      needsOf('DeleteInterface', {}),
    );
  });

  it('HandlerRun run: the class run or the program run', () => {
    assert.deepEqual(
      needsOf('HandlerRun', { action: 'run', object_type: 'CLASS' }),
      ['oo/classrun'],
    );
    assert.deepEqual(
      needsOf('HandlerRun', { action: 'run', object_type: 'PROGRAM' }),
      ['programs/programrun'],
    );
  });

  it('the compact debugger: AMDP for kind amdp, the ABAP debugger else', () => {
    const tool = 'HandlerDebug';
    assert.deepEqual(needsOf(tool, { kind: 'amdp' }), ['amdp/debugger/main']);
    assert.deepEqual(needsOf(tool, { kind: 'abap' }), ['debugger']);
    // Its batch actions take no kind: the ABAP debugger, as before.
    assert.deepEqual(needsOf(tool, { action: 'batch_begin' }), ['debugger']);
  });

  it('the compact reads and writes: a class or an interface its collection, another type nothing', () => {
    for (const [tool, action] of [
      ['HandlerRead', undefined],
      ['HandlerWrite', 'create'],
      ['HandlerWrite', 'update'],
    ] as const) {
      const of = (object_type: string) =>
        needsOf(tool, { action, object_type });
      assert.deepEqual(of('CLASS'), ['oo/classes']);
      assert.deepEqual(of('INTERFACE'), ['oo/interfaces']);
      assert.deepEqual(of('TABLE'), []);
    }
  });
});
