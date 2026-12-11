/**
 * A script view does not decide how the model's long tools run (script-only
 * spec §6): only the model's registration records a long tool as answered
 * in the call. A script view that serves no tool reading the runs leaves
 * the model's `background: true` a background run.
 */

import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { CompactBackgroundRunHandlersGroup } from '../../../lib/compact/backgroundRuns/group';
import { BackgroundRunHandlersGroup } from '../../../lib/handlers/groups/BackgroundRunHandlersGroup';
import { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import { type Caller, callerOn, shippedGroups } from './harness';

const SQL = { sql_query: 'SELECT * FROM placeholder_table', row_number: 5 };

let standIn: AdtStandIn | undefined;
let caller: Caller | undefined;

afterEach(async () => {
  await caller?.close();
  await standIn?.close();
  caller = undefined;
  standIn = undefined;
  resetProcessLatchForTests();
});

/** Whether every run `caller` lists has ended. */
async function finished(caller: Caller): Promise<boolean> {
  const runs = (await caller.call('ListBackgroundRuns')).payload.runs;
  return (
    Array.isArray(runs) &&
    runs.every(
      (run) =>
        typeof run === 'object' &&
        run !== null &&
        'state' in run &&
        run.state !== 'running',
    )
  );
}

describe('a script view beside the long tools', () => {
  it("a script view without the run tools leaves the model's background read in the background", async () => {
    standIn = await adtStandIn();
    const groups = shippedGroups().getHandlerGroups();
    const registry = new CompositeHandlersRegistry(groups, true, undefined, {
      forModel: (added) => added,
      script: {
        groups: groups.filter(
          (group) =>
            !(group instanceof BackgroundRunHandlersGroup) &&
            !(group instanceof CompactBackgroundRunHandlersGroup),
        ),
        filterImplicitGroups: (implicit) => implicit,
        forScripts: (added) => added,
      },
    });
    caller = await callerOn(
      standIn,
      new InMemoryBackgroundRuns(),
      { user: 'RUN_USER' },
      undefined,
      registry,
    );
    const started = await caller.call('GetSqlQuery', {
      ...SQL,
      background: true,
    });
    assert.equal(
      typeof started.payload.run_handle,
      'string',
      JSON.stringify(started.payload),
    );
    // The run ends before the stand closes; each turn lets the stand-in's
    // answer in.
    while (!(await finished(caller))) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  });
});
