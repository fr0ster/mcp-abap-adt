/**
 * `HandlerSession`'s `[read-only]` tag follows the actions it serves: a
 * definition serving `leftover_logoff`, which ends SAP sessions and frees
 * their locks, is not tagged; the leftover list alone is, and so is the
 * long session (`open` / `close`), as the tools it replaced were.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  handlerSessionDefinition,
  SESSION_ACTIONS_ON,
} from '../../../lib/compact/session/handleHandlerSession';
import { readOnlyHintOf } from '../../../lib/config/readOnlyHint';
import { opensWithTag } from '../../../lib/description/toolDescription';

const tagged = (actions: Parameters<typeof handlerSessionDefinition>[0]) =>
  opensWithTag(handlerSessionDefinition(actions).description, 'read-only');

describe("HandlerSession's read-only tag follows the served actions", () => {
  it('stdio (leftover_list and leftover_logoff): not tagged, not hinted', () => {
    assert.equal(tagged(SESSION_ACTIONS_ON.stdio), false);
    assert.equal(
      readOnlyHintOf(
        {
          name: 'HandlerSession',
          ...handlerSessionDefinition(SESSION_ACTIONS_ON.stdio),
        },
        undefined,
      ),
      false,
    );
  });

  it('leftover_logoff alone: not tagged', () => {
    assert.equal(tagged(['leftover_logoff']), false);
  });

  it('leftover_list alone: tagged', () => {
    assert.equal(tagged(['leftover_list']), true);
  });

  it('Streamable HTTP (open and close): tagged, as the long session was', () => {
    assert.equal(tagged(SESSION_ACTIONS_ON.http), true);
  });
});
