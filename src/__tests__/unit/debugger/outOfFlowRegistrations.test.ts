/**
 * Every debugger tool outside the main flow (`DEBUGGER_OWN_CONNECTION_TOOLS`)
 * is registered, in the full or the compact set, through
 * `defineOutOfFlowTool` — its handler handed a context without the call's
 * connection — and every tool so registered is listed. A stale list entry,
 * or a listed tool registered through `defineTool` with a definition whose
 * name is typed `string` (which the compiler cannot refuse), fails here.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { DEBUGGER_OWN_CONNECTION_TOOLS } from '../../../lib/debugger/ownConnectionTools';
import {
  definedOutOfFlow,
  type HandlerEntry,
} from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import {
  compactToolSetOf,
  fullToolSet,
  type ToolSet,
} from '../../../lib/toolSet';

function entriesOf(set: ToolSet): HandlerEntry[] {
  return set
    .groups(noConnectionContext(), 'stdio', { dataTools: true })
    .flatMap((group) => group.getHandlers());
}

describe('the debugger tools outside the main flow', () => {
  const entries = [
    ...entriesOf(fullToolSet),
    ...entriesOf(
      compactToolSetOf({
        readOnly: compactReadOnlyEntries,
        data: compactDataEntries,
        modify: compactModifyEntries,
      }),
    ),
  ];

  it('each listed name is registered, and only through defineOutOfFlowTool', () => {
    const byName = new Map<string, boolean[]>();
    for (const entry of entries) {
      const name = entry.toolDefinition.name;
      byName.set(name, [...(byName.get(name) ?? []), definedOutOfFlow(entry)]);
    }
    assert.deepStrictEqual(
      DEBUGGER_OWN_CONNECTION_TOOLS.filter(
        (name) =>
          byName.get(name) === undefined ||
          byName.get(name)?.some((outOfFlow) => !outOfFlow),
      ),
      [],
    );
  });

  it('each tool registered through defineOutOfFlowTool is listed', () => {
    assert.deepStrictEqual(
      entries
        .filter(definedOutOfFlow)
        .map((entry) => entry.toolDefinition.name)
        .filter((name) => !DEBUGGER_OWN_CONNECTION_TOOLS.includes(name)),
      [],
    );
  });

  it('the memory-snapshot reads are in the main flow', () => {
    for (const name of [
      'MemorySnapshotList',
      'MemorySnapshotGet',
      'MemorySnapshotDelta',
    ]) {
      const found = entries.filter((e) => e.toolDefinition.name === name);
      assert.ok(found.length > 0, name);
      assert.ok(!found.some(definedOutOfFlow), name);
      assert.ok(!DEBUGGER_OWN_CONNECTION_TOOLS.includes(name), name);
    }
  });
});
