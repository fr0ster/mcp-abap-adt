/**
 * The owner of script runs a listing's server is given, as the launchers
 * give theirs: every set serves script runs, so its tools are listed. A
 * listing starts none — its runner refuses a launch.
 */

import { InMemoryScriptRuns } from '../../../script-runs/src/InMemoryScriptRuns';
import { MemoryResourceStore } from '../../../server-runtime/src/resourceStore';
import { ScriptRunOwner } from '../../lib/scriptRuns/owner';
import type { ToolSet } from '../../lib/toolSet';

/** An owner over the in-memory store whose runner launches nothing. */
export function listingScriptRunOwner(): ScriptRunOwner {
  return new ScriptRunOwner({
    store: new InMemoryScriptRuns(),
    resources: new MemoryResourceStore(),
    runner: {
      launch: () => {
        throw new Error('a listing starts no script run');
      },
      readMessage: () => undefined,
    },
  });
}

/** `scriptRunOwner` where `toolSet` serves script runs, as a launcher passes it. */
export const scriptRunsOf = (
  toolSet: ToolSet,
): { scriptRunOwner?: ScriptRunOwner } =>
  toolSet.scriptRuns ? { scriptRunOwner: listingScriptRunOwner() } : {};
