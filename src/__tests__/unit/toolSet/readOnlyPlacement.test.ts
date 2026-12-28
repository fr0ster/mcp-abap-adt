/**
 * Where a read belongs: in the read-only set. A tool marked `[read-only]`
 * changes nothing in the system (`descriptionsFunctional.test.ts` holds the
 * marker to that), so every one the core set serves, core-ro serves too, on
 * every transport and system type — but for the tools that work only inside
 * a state a write tool opens:
 *
 * - a debug session's reads and waits: they take the `state_handle` a
 *   debugger start answers, and no read-only set starts a debugger;
 * - the debugger batch: its calls replay the steps of a stopped debuggee.
 *
 * And the other way round: every tool core-ro serves carries `[read-only]`,
 * but the runs, the debugger, the logoff and the abapGit branch info, which
 * changes no development object.
 *
 * Run: npm test -- src/__tests__/unit/toolSet/readOnlyPlacement.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type ServedTool,
  SYSTEM_TYPES,
  servedCatalog,
  setOf,
  TRANSPORTS,
} from '../descriptions/catalog';

/** The tools that run code, a script's among them: both sets serve them, none is a read. */
const RUN_TOOLS: ReadonlySet<string> = new Set([
  'RuntimeRunClass',
  'RuntimeRunProgram',
  'RuntimeCreateProfilerTraceParameters',
  'RunUnitTest',
  'RunCdsUnitTest',
  'RunProgramUnitTest',
  'RunFunctionGroupUnitTest',
  'RunFunctionModuleUnitTest',
  'RunAbapUnit',
  'RunScript',
  'RunScripts',
]);

/** A session ended at SAP: both sets serve it, and it is no read. */
const LOGOFF = 'LogoffLeftoverSession';

/**
 * The abapGit branch info: SAP links the repository and removes the link to
 * answer it, so it is no read; no development object changes, so both sets
 * serve it, as compact's `ro` serves `branch_info` (spec §12.8).
 */
const BRANCH_INFO = 'GetAbapGitBranchInfo';

/** A tool that debugs or runs code, ends a session, or reads a branch by linking. */
const isRuntime = (tool: ServedTool) =>
  RUN_TOOLS.has(tool.name) ||
  tool.name === LOGOFF ||
  tool.name === BRANCH_INFO ||
  tool.name.startsWith('Debug') ||
  tool.name.startsWith('AmdpDebug');

const isReadOnly = (tool: ServedTool) =>
  tool.description.startsWith('[read-only]');

describe('every read is in the read-only set', () => {
  for (const transport of TRANSPORTS) {
    for (const systemType of SYSTEM_TYPES) {
      it(`core-ro serves every read core serves, the debugger and the runs (${transport}, ${systemType})`, async () => {
        const core = await servedCatalog(setOf('core'), transport, systemType);
        const ro = new Set(
          (await servedCatalog(setOf('core-ro'), transport, systemType)).map(
            (tool) => tool.name,
          ),
        );
        const missing = core
          .filter((tool) => isReadOnly(tool) || isRuntime(tool))
          .map((tool) => tool.name)
          .filter((name) => !ro.has(name));
        assert.deepEqual(missing, []);
      });

      it(`every other tool core-ro serves is a read (${transport}, ${systemType})`, async () => {
        const ro = await servedCatalog(setOf('core-ro'), transport, systemType);
        assert.deepEqual(
          ro
            .filter((tool) => !isReadOnly(tool) && !isRuntime(tool))
            .map((tool) => tool.name),
          [],
        );
      });
    }
  }

  it('no tool that runs code carries [read-only], on either set', async () => {
    for (const kind of ['core', 'core-ro'] as const) {
      const tagged = (await servedCatalog(setOf(kind)))
        .filter((tool) => RUN_TOOLS.has(tool.name) && isReadOnly(tool))
        .map((tool) => tool.name);
      assert.deepEqual([kind, tagged], [kind, []]);
    }
  });

  it('the local includes of a class and the memory snapshots are read on core-ro', async () => {
    const ro = new Set(
      (await servedCatalog(setOf('core-ro'))).map((tool) => tool.name),
    );
    for (const name of [
      'GetLocalTypes',
      'GetLocalDefinitions',
      'GetLocalMacros',
      'GetLocalTestClass',
      'MemorySnapshotList',
      'MemorySnapshotGet',
      'MemorySnapshotDelta',
    ]) {
      assert.deepEqual([name, ro.has(name)], [name, true]);
    }
  });

  it('GetClass points at the reads of the local includes, on core and core-ro', async () => {
    for (const kind of ['core', 'core-ro'] as const) {
      const getClass = (await servedCatalog(setOf(kind))).find(
        (tool) => tool.name === 'GetClass',
      );
      assert.ok(
        getClass?.description.includes(
          'The local definitions, local types and implementations, local macros and local test classes of the class have read tools of their own.',
        ),
        `${kind}: ${getClass?.description}`,
      );
    }
  });
});
