/**
 * What a model concludes wrongly, or tries in vain, without a word about it
 * stands in the text of the argument it fills in: what a list leaves out,
 * and what a write needs beside it. Each in both families where both have
 * the tool, and a compact text that names a type only where the deny list
 * left it.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { z } from 'zod';
import { TOOL_DEFINITION as CreateBehaviorDefinition } from '../../../handlers/behavior_definition/high/handleCreateBehaviorDefinition';
import { TOOL_DEFINITION as UpdateBehaviorDefinition } from '../../../handlers/behavior_definition/high/handleUpdateBehaviorDefinition';
import { TOOL_DEFINITION as GetEnhancementSpot } from '../../../handlers/enhancement/readonly/handleGetEnhancementSpot';
import { TOOL_DEFINITION as GetEnhancements } from '../../../handlers/enhancement/readonly/handleGetEnhancements';
import { TOOL_DEFINITION as GetWhereUsed } from '../../../handlers/system/readonly/handleGetWhereUsed';
import {
  COMPACT_LOCK,
  COMPACT_READ,
  COMPACT_UPDATE,
} from '../../../lib/adtProjections';
import {
  compactGetSchemaFor,
  compactLockSchemaFor,
  compactUpdateSchemaFor,
} from '../../../lib/compact/compactSchemas';
import { TOOL_DEFINITION as HandlerDebug } from '../../../lib/compact/debug/handleHandlerDebug';
import {
  handlerSearchDefinitionFor,
  SEARCH_ACTIONS,
} from '../../../lib/compact/searchGroup';

/** The text of the argument `name` of `schema`. */
function text(schema: z.ZodObject, name: string): string {
  const words = schema.shape[name]?.meta()?.description;
  assert.ok(words !== undefined, name);
  return words;
}

const without = <M extends string>(members: readonly M[], gone: string): M[] =>
  members.filter((member) => member !== gone);

const CLASS_ENHANCEMENT =
  'class enhancement (ENHO/XH) is not listed: it is among the users of the class';
const SPOT =
  'The classes that implement its BAdI are among the users of the interface of the BAdI.';
const HELD_NAME = 'a use by a name held in a variable is not listed';

describe('what a model would get wrong is said at the argument', () => {
  it('a class enhancement is not among the enhancements of a class', () => {
    assert.ok(
      text(GetEnhancements.inputSchema, 'object_type').includes(
        CLASS_ENHANCEMENT,
      ),
    );
    const get = COMPACT_READ.onprem;
    assert.ok(
      text(compactGetSchemaFor(get), 'part').includes(CLASS_ENHANCEMENT),
    );
    assert.ok(
      !text(compactGetSchemaFor(without(get, 'CLASS')), 'part').includes(
        CLASS_ENHANCEMENT,
      ),
    );
  });

  it('who implements the BAdI of an enhancement spot', () => {
    assert.ok(
      text(GetEnhancementSpot.inputSchema, 'enhancement_spot').includes(SPOT),
    );
    assert.ok(
      text(
        compactGetSchemaFor(COMPACT_READ.onprem),
        'enhancement_spot',
      ).includes(SPOT),
    );
  });

  it('what a where-used list leaves out', () => {
    assert.ok(
      text(GetWhereUsed.inputSchema, 'object_name').includes(HELD_NAME),
    );
    assert.ok(
      text(
        handlerSearchDefinitionFor('onprem', SEARCH_ACTIONS).inputSchema,
        'action',
      ).includes(HELD_NAME),
    );
  });

  it('the code a listen waits for is started apart', () => {
    assert.ok(
      text(HandlerDebug.inputSchema, 'hold_seconds').includes(
        'Start the code to catch by a call of its own while the listen holds.',
      ),
    );
  });

  it('a behavior definition whose views and class follow is not activated alone', () => {
    for (const { inputSchema } of [
      CreateBehaviorDefinition,
      UpdateBehaviorDefinition,
    ]) {
      assert.ok(
        text(inputSchema, 'activate').includes(
          'false where its views and class follow, to activate them together.',
        ),
      );
    }
  });

  it('a behavior pool is locked and its main source written as a class', () => {
    const lock =
      'A behavior implementation is locked by the lock of its class.';
    const main = 'The main source of the behavior pool is written as CLASS.';
    const locked = COMPACT_LOCK.onprem;
    const updated = COMPACT_UPDATE.onprem;
    assert.ok(text(compactLockSchemaFor(locked), 'object_type').includes(lock));
    assert.ok(
      text(compactUpdateSchemaFor(updated), 'implementation_code').includes(
        main,
      ),
    );
    for (const gone of ['CLASS', 'BEHAVIOR_IMPLEMENTATION']) {
      assert.ok(
        !text(
          compactLockSchemaFor(without(locked, gone)),
          'object_type',
        ).includes(lock),
        gone,
      );
    }
    assert.ok(
      !text(
        compactUpdateSchemaFor(without(updated, 'CLASS'), updated),
        'implementation_code',
      ).includes(main),
    );
  });
});
