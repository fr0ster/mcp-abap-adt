import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  COMPACT_CREATE_TAKES,
  COMPACT_DELETE_TAKES,
  COMPACT_UPDATE_TAKES,
} from '../../lib/compact/compactSchemas';
import { placementOf } from '../../lib/compact/write/arguments';
import { WRITE_CONTRACT } from '../../lib/compact/write/definitions';

/**
 * Guard: HandlerWrite's create, update and delete of object_type 'DDL' reach
 * the DDL writes, which require ddl_name (and ddl_source for update). The
 * group takes the name as object_name and places it in ddl_name; its update
 * takes ddl_source. Otherwise schema-driven MCP clients cannot write a DDL
 * through compact. (See issue #123 for the broader multi-type audit.)
 */
describe('compact DDL writes take the arguments their targets read', () => {
  for (const [action, takes] of [
    ['create', COMPACT_CREATE_TAKES],
    ['update', COMPACT_UPDATE_TAKES],
    ['delete', COMPACT_DELETE_TAKES],
  ] as const) {
    it(`${action}: object_name is placed in ddl_name, which the target takes`, () => {
      assert.equal(placementOf(action, 'DDL')?.name, 'ddl_name');
      const taken: readonly string[] = takes.members.DDL ?? [];
      assert.ok(taken.includes('ddl_name'));
      const contract: readonly string[] = WRITE_CONTRACT.fields[action].takes;
      assert.ok(contract.includes('object_name'));
    });
  }

  it('update takes ddl_source', () => {
    const taken: readonly string[] = COMPACT_UPDATE_TAKES.members.DDL ?? [];
    assert.ok(taken.includes('ddl_source'));
    const contract: readonly string[] = WRITE_CONTRACT.fields.update.takes;
    assert.ok(contract.includes('ddl_source'));
  });
});
