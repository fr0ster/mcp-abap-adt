/**
 * The facts tables answer by (tool, action) (M7): with no action, or an
 * action no table holds, a name-keyed table answers as it always did; with
 * an action of a group, that action's own fact.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isCompactModify } from '../../../lib/access/compactModifyTools';
import {
  COMPACT_READ_ONLY_TOOL_NAMES,
  readsByAction,
} from '../../../lib/access/compactReadOnlyTools';
import { isBackgroundTool } from '../../../lib/backgroundRuns/tools';
import { scriptExcludedAction } from '../../../lib/scriptRuns/eligibility';
import { scriptExclusion } from '../../../lib/scriptRuns/exclusions';
import {
  isScriptRunTool,
  startsScriptRun,
  startsScriptRuns,
} from '../../../lib/scriptRuns/tools';

describe('facts by tool and action', () => {
  it('read and modify: no action answers by name, an action by its fact', () => {
    // HandlerWrite has a half in each list: its actions decide.
    for (const name of COMPACT_READ_ONLY_TOOL_NAMES.filter(
      (each) => each !== 'HandlerWrite',
    )) {
      assert.equal(isCompactModify(name), false);
    }
    const reads = (tool: string, action: string) =>
      readsByAction(tool, { action });
    for (const action of ['run', 'schedule', 'unit_run', 'atc_run']) {
      assert.equal(reads('HandlerRun', action), false);
      assert.equal(isCompactModify('HandlerRun', action), true);
    }
    assert.equal(isCompactModify('HandlerWrite'), true);
    assert.equal(reads('HandlerWrite', 'validate'), true);
    assert.equal(isCompactModify('HandlerWrite', 'validate'), false);
    assert.equal(reads('HandlerWrite', 'create'), false);
    assert.equal(isCompactModify('HandlerWrite', 'create'), true);
    assert.equal(
      COMPACT_READ_ONLY_TOOL_NAMES.includes('HandlerTransport'),
      false,
    );
    assert.equal(reads('HandlerAbapGit', 'repos'), true);
    assert.equal(reads('HandlerAbapGit', 'pull'), false);
    assert.equal(isCompactModify('HandlerAbapGit', 'pull'), true);
    assert.equal(isCompactModify('HandlerAbapGit', 'repos'), false);
    assert.equal(reads('HandlerTest', 'unit_status'), true);
    // An action no table holds is no read by its action: the name decides.
    assert.equal(reads('HandlerRead', 'anything'), false);
    assert.equal(COMPACT_READ_ONLY_TOOL_NAMES.includes('HandlerRead'), true);
  });

  it('script runs: HandlerScript by action', () => {
    // The joined tool by its name is a script-run tool (the launcher's
    // owner check and tiny's ceiling go by name); the former names are none.
    assert.equal(isScriptRunTool('HandlerScriptRun'), false);
    assert.equal(isScriptRunTool('HandlerScript'), true);
    assert.equal(isScriptRunTool('HandlerScript', 'run'), true);
    assert.equal(isScriptRunTool('HandlerScript', 'stop'), true);
    assert.equal(isScriptRunTool('HandlerScript', 'resource_read'), false);
    assert.equal(isScriptRunTool('HandlerScript', 'get'), true);
    assert.equal(isScriptRunTool('HandlerScript', 'list'), true);
    assert.equal(isScriptRunTool('HandlerScript', 'run_get'), false);
    assert.equal(startsScriptRun('HandlerScript', 'run'), true);
    assert.equal(startsScriptRun('HandlerScript', 'stop'), false);
    assert.equal(startsScriptRuns('HandlerScript', 'run'), true);
    assert.equal(startsScriptRun('HandlerScriptRun'), false);
    assert.equal(startsScriptRuns('HandlerScriptRun'), false);
  });

  it('background: an action of HandlerAbapGit or HandlerRun', () => {
    assert.equal(isBackgroundTool('HandlerAbapGit'), true);
    assert.equal(isBackgroundTool('HandlerRun'), true);
    assert.equal(isBackgroundTool('HandlerAbapGit', 'pull'), true);
    assert.equal(isBackgroundTool('HandlerAbapGit', 'repos'), false);
    assert.equal(isBackgroundTool('HandlerRun', 'run'), true);
    assert.equal(isBackgroundTool('HandlerRun', 'unit_run'), false);
  });

  it('script exclusion: the debugger batch actions of HandlerDebug', () => {
    assert.equal(
      scriptExcludedAction('HandlerDebug', 'batch_begin'),
      'debugger',
    );
    assert.equal(scriptExcludedAction('HandlerDebug', 'stepInto'), undefined);
    const entry = {};
    assert.notEqual(
      scriptExclusion(entry, 'HandlerDebug', { action: 'batch_end' }),
      undefined,
    );
    assert.equal(
      scriptExclusion(entry, 'HandlerDebug', { action: 'stepInto' }),
      undefined,
    );
  });
});
