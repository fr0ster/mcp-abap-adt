/**
 * `defineTool` pairs a definition with its handler under the compiler: a
 * handler whose arguments disagree with the definition's schema does not
 * compile (`npm run test:check`, and the test build's own type check). A
 * debugger tool outside the main flow (`DEBUGGER_OWN_CONNECTION_TOOLS`) is
 * paired by `defineOutOfFlowTool` alone: its handler is handed a context
 * without the call's `connection`, and reading it does not compile.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  handleDebugSetVariable,
  TOOL_DEFINITION as SetVariable,
} from '../../../handlers/debugger/debug/handleDebugSetVariable';
import {
  handleDebugWait,
  TOOL_DEFINITION as Wait,
} from '../../../handlers/debugger/debug/handleDebugWait';
import { TOOL_DEFINITION as MemorySnapshotList } from '../../../handlers/debugger/debug/handleMemorySnapshotList';
import type { OutOfFlowContext } from '../../../lib/debugger/access';
import {
  defineOutOfFlowTool,
  defineTool,
} from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { assertRejects } from '../../helpers/assertions';

const RAN = { content: [{ type: 'text', text: 'ran' }] };

describe('defineTool', () => {
  it('answers the definition and the handler as an entry', () => {
    const entry = defineOutOfFlowTool(Wait, handleDebugWait);
    assert.equal(entry.toolDefinition, Wait);
  });

  it("calls the handler with the arguments as the definition's schema parses them", async () => {
    const seen: unknown[] = [];
    const entry = defineOutOfFlowTool(Wait, async (_context, args) => {
      seen.push(args);
      return RAN;
    });
    assert.equal(
      await entry.call(noConnectionContext(), { state_handle: 'h', extra: 1 }),
      RAN,
    );
    assert.deepStrictEqual(seen, [
      { state_handle: 'h', hold_seconds: 10, detail: 'terse' },
    ]);
  });

  it('refuses arguments the schema does not parse, naming the tool, and the handler does not run', async () => {
    const seen: unknown[] = [];
    const entry = defineOutOfFlowTool(Wait, async (_context, args) => {
      seen.push(args);
      return RAN;
    });
    await assertRejects(
      entry.call(noConnectionContext(), { hold_seconds: 'long' }),
      'Input validation error: Invalid arguments for tool DebugWait',
    );
    assert.deepStrictEqual(seen, []);
  });

  it('refuses, at compile time, a handler that takes other arguments', () => {
    // DebugWait's schema gives no name and no value; this handler needs both.
    // @ts-expect-error the handler disagrees with the schema
    defineOutOfFlowTool(Wait, handleDebugSetVariable);

    // A declared type the handler does not take: value is a string.
    const numeric = async (_c: OutOfFlowContext, _a: { value: number }) => RAN;
    // @ts-expect-error the handler disagrees with the schema
    defineOutOfFlowTool(SetVariable, numeric);

    // The right pairing compiles.
    defineOutOfFlowTool(SetVariable, handleDebugSetVariable);
    assert.equal(true, true);
  });

  it('refuses, at compile time, a handler whose answer is not a tool result', () => {
    // @ts-expect-error a handler answers a tool result, not a bare value
    defineOutOfFlowTool(Wait, async () => 'ran');
    defineOutOfFlowTool(Wait, async () => RAN);
    assert.equal(true, true);
  });

  it('refuses, at compile time, a debugger tool outside the main flow through defineTool, and its handler reading the call connection', () => {
    // @ts-expect-error a listed tool takes defineOutOfFlowTool
    defineTool(Wait, async () => RAN);
    defineOutOfFlowTool(Wait, async (context) => {
      // @ts-expect-error an out-of-flow handler is handed no connection
      void context.connection;
      // @ts-expect-error nor the context a recorded call came from, which holds it
      void context.recordedFrom?.connection;
      return RAN;
    });
    // @ts-expect-error a tool in the main flow is not an out-of-flow one
    defineOutOfFlowTool(MemorySnapshotList, async () => RAN);
    defineTool(MemorySnapshotList, async (context) => {
      void context.connection;
      return RAN;
    });
    assert.equal(true, true);
  });
});
