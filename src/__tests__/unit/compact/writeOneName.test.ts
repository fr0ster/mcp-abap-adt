/**
 * HandlerWrite names a function module by itself (SC2): its function group
 * goes in `parent_name`. A `GROUP|MODULE` name in `object_name` is refused
 * by every action before anything is sent (wave-2 review, Minor 2); the
 * group in `parent_name` still reaches the route.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type RoutedAction,
  routeArgumentsOf,
} from '../../../lib/compact/write/arguments';

const ACTIONS: readonly RoutedAction[] = [
  'create',
  'update',
  'delete',
  'delete_check',
  'lock',
  'unlock',
  'validate',
];

describe('HandlerWrite: a function module by one name (SC2)', () => {
  for (const action of ACTIONS) {
    it(`${action}: GROUP|MODULE in object_name is refused`, () => {
      const routed = routeArgumentsOf(action, {
        action,
        object_type: 'FUNCTION_MODULE',
        object_name: 'ZFG|Z_FM',
      });
      assert.equal(routed.ok, false);
      assert.ok(
        !routed.ok &&
          routed.words.startsWith(
            'object_name names the function module alone; its function group goes in parent_name',
          ),
      );
    });
  }

  it('delete_check: the module with its group in parent_name is routed', () => {
    const routed = routeArgumentsOf('delete_check', {
      action: 'delete_check',
      object_type: 'FUNCTION_MODULE',
      object_name: 'Z_FM',
      parent_name: 'ZFG',
    });
    assert.ok(routed.ok);
    assert.equal(routed.ok && routed.args.object_name, 'ZFG|Z_FM');
  });
});
