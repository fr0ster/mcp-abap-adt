/**
 * The run tools name the task route (spec §7.3, §7.6): RunScript and
 * HandlerScriptRun carry the sentence, RunScripts and HandlerScriptRuns
 * do not, and no description names a client.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as z from 'zod';
import { TOOL_DEFINITION as GetScriptRun } from '../../../handlers/script_run/handleGetScriptRun';
import {
  RUN_SCRIPT_SCHEMA,
  TOOL_DEFINITION as RunScript,
} from '../../../handlers/script_run/handleRunScript';
import { TOOL_DEFINITION as RunScripts } from '../../../handlers/script_run/handleRunScripts';
import { TOOL_DEFINITION as HandlerScriptGet } from '../../../lib/compact/scriptRuns/handleHandlerScriptGet';
import { TOOL_DEFINITION as HandlerScriptRun } from '../../../lib/compact/scriptRuns/handleHandlerScriptRun';
import { TOOL_DEFINITION as HandlerScriptRuns } from '../../../lib/compact/scriptRuns/handleHandlerScriptRuns';

const SENTENCE =
  "Where the client asks for background tasks, a run started with wait absent or true comes back as a task the client follows, and the client is given the run's result when it ends, which is the way to wait for it; otherwise the call waits.";
const NO_READ =
  'A run the client follows as a task reaches the client with its result when it ends: that is the way to wait for it, rather than reads here.';
const CLIENTS = ['Claude', 'Codex', 'agy', 'Antigravity', 'Gemini', 'Cursor'];

describe('the task route in the run tools', () => {
  it('RunScript and HandlerScriptRun carry the sentence', () => {
    assert.ok(RunScript.description.includes(SENTENCE));
    assert.ok(HandlerScriptRun.description.includes(SENTENCE));
  });

  it('GetScriptRun and HandlerScriptGet say a task is not waited for by a read', () => {
    assert.ok(GetScriptRun.description.includes(NO_READ));
    assert.ok(HandlerScriptGet.description.includes(NO_READ));
  });

  it('RunScripts and HandlerScriptRuns do not', () => {
    assert.equal(RunScripts.description.includes('background tasks'), false);
    assert.equal(
      HandlerScriptRuns.description.includes('background tasks'),
      false,
    );
  });

  it('the wait field says the same for its absent or true case', () => {
    const wait = z.toJSONSchema(RUN_SCRIPT_SCHEMA).properties?.wait;
    assert.ok(typeof wait === 'object');
    assert.ok(
      wait.description?.includes('where the client asks for background tasks'),
    );
  });

  it('no run tool description names a client', () => {
    for (const tool of [
      RunScript,
      RunScripts,
      GetScriptRun,
      HandlerScriptGet,
      HandlerScriptRun,
      HandlerScriptRuns,
    ]) {
      for (const name of CLIENTS) {
        assert.equal(
          tool.description.includes(name),
          false,
          `${tool.name}: ${name}`,
        );
      }
    }
  });
});
