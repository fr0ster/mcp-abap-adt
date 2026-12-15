/**
 * The run tools name the task route (spec §7.3, §7.6): RunScript and
 * HandlerScriptRun carry the sentence, RunScripts and HandlerScriptRuns
 * do not, and no description names a client.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as z from 'zod';
import {
  RUN_SCRIPT_SCHEMA,
  TOOL_DEFINITION as RunScript,
} from '../../../handlers/script_run/handleRunScript';
import { TOOL_DEFINITION as RunScripts } from '../../../handlers/script_run/handleRunScripts';
import { TOOL_DEFINITION as HandlerScriptRun } from '../../../lib/compact/scriptRuns/handleHandlerScriptRun';
import { TOOL_DEFINITION as HandlerScriptRuns } from '../../../lib/compact/scriptRuns/handleHandlerScriptRuns';

const SENTENCE =
  'Where the client asks for background tasks, a run started with wait absent or true comes back as a task the client follows; otherwise the call waits.';
const CLIENTS = ['Claude', 'Codex', 'agy', 'Antigravity', 'Gemini', 'Cursor'];

describe('the task route in the run tools', () => {
  it('RunScript and HandlerScriptRun carry the sentence', () => {
    assert.ok(RunScript.description.includes(SENTENCE));
    assert.ok(HandlerScriptRun.description.includes(SENTENCE));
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
