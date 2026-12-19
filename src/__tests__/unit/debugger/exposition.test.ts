import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DebugHandlersGroup } from '../../../lib/handlers/groups/DebugHandlersGroup';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { fullReadOnlyToolSet, fullToolSet } from '../../../lib/toolSet';

describe('the debug set', () => {
  it('is a handler set of its own', () => {
    assert.equal(
      new DebugHandlersGroup({ connection: undefined } as any).getName(),
      'DebugHandlers',
    );
  });

  it('HandlerExporter leaves it out (its options have no includeDebug), the memory snapshot reads of the readonly group aside', () => {
    const names = new HandlerExporter({ systemType: 'onprem' })
      .getHandlerEntries()
      .map((e) => e.toolDefinition.name);
    assert.equal(
      names.some(
        (n: string) => n.startsWith('Debug') || n.startsWith('AmdpDebug'),
      ),
      false,
    );
    assert.ok(names.includes('MemorySnapshotList'));
  });

  // Both sets: the debugger changes a program's runtime, no persistent object.
  describe('the sets', () => {
    const groupsOf = (set: typeof fullToolSet) =>
      set
        .groups({ connection: undefined } as any, 'stdio', { dataTools: false })
        .map((g) => g.getName());

    it('rw serves it', () => {
      assert.ok(groupsOf(fullToolSet).includes('DebugHandlers'));
    });

    it('ro serves it whole, each start with its run', () => {
      const entriesOf = (set: typeof fullToolSet) =>
        new Map(
          set
            .groups(noConnectionContext(), 'stdio', { dataTools: false })
            .flatMap((g) => g.getHandlers())
            .map((entry) => [entry.toolDefinition.name, entry.toolDefinition]),
        );
      const rw = entriesOf(fullToolSet);
      const ro = entriesOf(fullReadOnlyToolSet);
      const started: string[] = [];
      for (const [name, definition] of rw) {
        if (!name.startsWith('Debug') && !name.startsWith('AmdpDebug')) {
          continue;
        }
        assert.equal(ro.get(name), definition, name);
        if ('run' in definition.inputSchema.shape) started.push(name);
      }
      assert.deepEqual(started.sort(), [
        'AmdpDebugStart',
        'DebugStartListener',
        'DebugTakeOverListener',
      ]);
    });

    it('the help names it, with what a breakpoint catches', () => {
      assert.match(
        fullToolSet.toolsHelp('stdio'),
        /debug: the debugger tools; a breakpoint or a listener catches every request of the connected SAP user/,
      );
      assert.ok(
        fullReadOnlyToolSet
          .toolsHelp('stdio')
          .includes('debug: the debugger tools'),
      );
    });
  });
});
