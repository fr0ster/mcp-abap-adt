/**
 * `@mcp-abap-adt/compact-readonly-entries/routes` keeps its exported names
 * as they were — calls of a context and arguments — beside the routes that
 * carry their tool (#465), and the read router map it keeps for its
 * importers is what dispatch reads, each call its type's source entry, so a
 * route a consumer sets there is still the one called.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  COMPACT_OBJECT_TYPES,
  type CompactHandler,
  type CompactObjectType,
  type CompactRoute,
} from '@mcp-abap-adt/lib/compact-shared';
import { recordingConnection } from '../../../src/__tests__/helpers/recordingConnection';
import { declareSystemKind } from '../../../src/lib/systemKind';
import {
  compactReadRouterMap,
  compactSourceEntries,
  compactSourceRoutes,
  includePartRoute,
  readIncludePart,
  readMainPrograms,
  readTableType,
  readTransport,
  readTypeGroupPart,
  routeCompactRead,
} from '../handlers/compactReadRoutes';

describe('the routes entry point keeps its names', () => {
  it('each old name is a call, as before', () => {
    const calls: readonly CompactHandler[] = [
      ...Object.values(compactSourceRoutes),
      readIncludePart('source'),
      readTypeGroupPart('metadata'),
      readMainPrograms,
      readTransport,
      readTableType,
    ];
    for (const call of calls) assert.equal(typeof call, 'function');
  });

  it('an old call answers as its route does', async () => {
    const answers = [{ data: '<x/>', status: 404 }];
    const context = () => {
      const connection = recordingConnection([...answers]);
      declareSystemKind(connection, 'onprem');
      return { connection, logger: undefined };
    };
    const viaCall = await readIncludePart('metadata')(context(), {
      include_name: 'ZINC',
    });
    const viaRoute = await includePartRoute('metadata').call(context(), {
      include_name: 'ZINC',
    });
    assert.deepEqual(viaCall, viaRoute);
  });

  it("the router map calls each type's source entry, and nothing else", () => {
    const entries: Partial<Record<CompactObjectType, CompactRoute>> =
      compactSourceEntries;
    for (const type of COMPACT_OBJECT_TYPES) {
      assert.equal(compactReadRouterMap[type].get, entries[type]?.call, type);
    }
  });

  it('a route a consumer sets in the router map is the one dispatch calls, as before', async () => {
    const answer = { content: [{ type: 'text' as const, text: 'stub' }] };
    const route = compactReadRouterMap.RUNTIME_DUMP;
    route.get = async () => answer;
    try {
      const result = await routeCompactRead(
        { connection: recordingConnection([]), logger: undefined },
        { object_type: 'RUNTIME_DUMP' },
      );
      assert.equal(result, answer);
    } finally {
      delete route.get;
    }
  });
});
