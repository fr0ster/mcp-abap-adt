/**
 * The read routes and HandlerWrite's typed writes, together, are exactly the
 * CRUD matrix.
 *
 * The reads are routes in `compactReadRoutes`; the writes are HandlerWrite's
 * create, update and delete, which call their targets directly
 * (compact-modify's `writeTargets`), so that a read-only tool list can be
 * assembled without a write in its module graph
 * (`compactCapabilitySplit.test.ts` asserts that). Two halves create one new
 * way to be wrong: an operation that lands in NEITHER. So the union is what
 * is checked here, and each half is checked for carrying only its own
 * operations.
 */

import assert from 'node:assert/strict';
import { describe, it, test } from 'node:test';
import { format } from 'node:util';
import { compactReadRouterMap } from '@mcp-abap-adt/compact-readonly-entries/routes';
import {
  CLASS_INCLUDE_TYPES,
  COMPACT_CRUD_MATRIX,
  COMPACT_OBJECT_TYPES,
  type CompactCrudOperation,
  type CompactObjectType,
  WRITE_TYPES,
} from '@mcp-abap-adt/lib/compact-shared';

type WriteOperation = Exclude<CompactCrudOperation, 'get'>;

const WRITES: readonly WriteOperation[] = ['create', 'update', 'delete'];

/** A class's local include, written by update and delete as CLASS with `include`. */
const INCLUDE_TYPES: readonly CompactObjectType[] =
  Object.values(CLASS_INCLUDE_TYPES);

/** The writes HandlerWrite takes `objectType` under, on either kind. */
function writesOf(objectType: CompactObjectType): WriteOperation[] {
  return WRITES.filter(
    (operation) =>
      WRITE_TYPES[operation].onprem.includes(objectType) ||
      WRITE_TYPES[operation].cloud.includes(objectType) ||
      (operation !== 'create' && INCLUDE_TYPES.includes(objectType)),
  );
}

/**
 * The matrix's writes HandlerWrite does not take: the unit tests' update and
 * delete (compact dropped `UNIT_TEST`, D5; its results are HandlerTest's),
 * and the create of a type created by a chain of requests (refused, naming
 * the full set's tool, as the create route refused it).
 */
const DROPPED: Readonly<Partial<Record<CompactObjectType, WriteOperation[]>>> =
  {
    UNIT_TEST: ['create', 'update', 'delete'],
    CDS_UNIT_TEST: ['create'],
  };

const routesFor = (objectType: CompactObjectType) => [
  ...writesOf(objectType),
  ...Object.keys(compactReadRouterMap[objectType]),
];

describe('Compact Router Coverage', () => {
  for (const objectType of COMPACT_OBJECT_TYPES) {
    test(format('should define CRUD router maps for %s', objectType), () => {
      assert.notEqual(compactReadRouterMap[objectType], undefined);
    });
  }

  for (const [objectType, expectedOps] of Object.entries(COMPACT_CRUD_MATRIX)) {
    test(
      format('should expose expected CRUD routes for %s', objectType),
      () => {
        const type = objectType as CompactObjectType;
        const operations = routesFor(type).sort();
        const dropped: readonly string[] = DROPPED[type] ?? [];
        // A transaction is read by HandlerRead's own route (GetTransaction),
        // in no router map.
        assert.deepStrictEqual(
          operations,
          objectType === 'TRANSACTION'
            ? []
            : expectedOps.filter((op) => !dropped.includes(op)).sort(),
        );
      },
    );
  }

  it('keeps each half to its own operations', () => {
    const read = new Set(
      Object.values(compactReadRouterMap).flatMap((routes) =>
        Object.keys(routes),
      ),
    );
    const write = new Set(COMPACT_OBJECT_TYPES.flatMap(writesOf));
    assert.deepStrictEqual([...read].sort(), ['get']);
    assert.deepStrictEqual([...write].sort(), ['create', 'delete', 'update']);
  });
});
