/** The script-only grammar and the one access decision, through the lib entry. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type Caller,
  parseScriptOnlyEntry,
  SCRIPT_MODEL_CEILING,
  type ToolAccess,
  type ToolAccessOptions,
  toolAccess,
} from '../../../index';

describe('the lib entry', () => {
  it('exports toolAccess, parseScriptOnlyEntry and SCRIPT_MODEL_CEILING', () => {
    const options: ToolAccessOptions = {};
    const access: ToolAccess = toolAccess([], undefined, options);
    const caller: Caller = 'script';
    assert.equal(typeof parseScriptOnlyEntry, 'function');
    assert.ok(SCRIPT_MODEL_CEILING.size > 0);
    assert.equal(access.hasScriptView(), false);
    assert.equal(caller, 'script');
  });
});
