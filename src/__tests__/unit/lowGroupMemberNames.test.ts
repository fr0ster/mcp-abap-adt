/**
 * The low lock and unlock read a function module's or a function include's
 * name as `GROUP|MEMBER`: exactly two components, neither blank. Any other
 * name — a third component, an empty or blank side, no `|` — is refused
 * before any request, never cut to its first two parts; but a function
 * module's name alone is taken, its group from the repository search.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { lockRequest } from '../../handlers/common/low/handleLockObject';
import { unlockObject } from '../../handlers/common/low/handleUnlockObject';
import { noopLogger } from '../../lib/handlerLogger';
import { declareSystemKind } from '../../lib/systemKind';
import { recordingConnection } from '../helpers/recordingConnection';

const MALFORMED = [
  'ZFG',
  'ZFG|LZFGTOP|X',
  '|LZFGTOP',
  'ZFG|',
  ' |LZFGTOP',
  'ZFG| ',
];
const KINDS = ['function_module', 'function_include'] as const;

function connection() {
  const recorded = recordingConnection();
  declareSystemKind(recorded, 'onprem');
  return recorded;
}

describe('low unlock: a function module named alone', () => {
  it('sends the repository search for its group first', async () => {
    const recorded = connection();
    await unlockObject(
      { connection: recorded, logger: noopLogger },
      { object_type: 'function_module', object_name: 'ZFM', lock_handle: 'H' },
    );
    assert.ok(
      recorded.requests[0]?.url.startsWith(
        '/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=ZFM&objectType=FUNC',
      ),
      recorded.requests[0]?.url,
    );
  });
});

describe('low lock and unlock: GROUP|MEMBER exactly', () => {
  for (const object_type of KINDS) {
    for (const object_name of MALFORMED.filter(
      (name) => object_type !== 'function_module' || name.includes('|'),
    )) {
      it(`${object_type} "${object_name}": lock and unlock refused, nothing sent`, async () => {
        const recorded = connection();
        const context = { connection: recorded, logger: noopLogger };
        const request = lockRequest(context, { object_type, object_name });
        assert.ok('refused' in request, object_name);
        const unlocked = await unlockObject(context, {
          object_type,
          object_name,
          lock_handle: 'H',
        });
        assert.equal(unlocked.isError, true, object_name);
        assert.match(
          unlocked.content[0]?.text ?? '',
          /name must be in format GROUP\|/,
        );
        assert.deepStrictEqual(recorded.requests, []);
      });
    }

    it(`${object_type} "ZFG|MEMBER": accepted`, () => {
      const request = lockRequest(
        { connection: connection(), logger: noopLogger },
        { object_type, object_name: 'zfg|member' },
      );
      assert.equal('refused' in request, false);
    });
  }
});
