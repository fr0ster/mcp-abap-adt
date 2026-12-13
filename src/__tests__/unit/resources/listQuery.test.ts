/**
 * `ListResources`' `query` (spec §2): split on white space, every word
 * must occur, case-insensitively, in an entry's URI or description; an
 * empty or blank query lists everything. Through the tool on a server
 * instance with a store and a provider, and `matchesQuery` itself.
 *
 * Runs in the unit suite: a real `McpServer` over the SDK's in-memory
 * transport, a memory store; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { MemoryResourceStore } from '../../../../server-runtime/src/resourceStore';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { matchesQuery } from '../../../lib/resources/providers';
import { fullToolSet, registryOf } from '../../../lib/toolSet';
import { clientOf } from '../backgroundRuns/harness';
import { stand } from '../scriptRuns/runHarness';
import {
  fakeProvider,
  GUIDE_INDEX_URI,
  GUIDE_SCRIPT_URI,
  ProviderServer,
} from './providerStand';

afterEach(() => {
  mock.restoreAll();
  resetProcessLatchForTests();
});

const CLASS_PART = 'CLAS ZCL_A / method RUN: the source of one method';
const PROGRAM_PART = 'PROG ZPROG_B / include ZPROG_B_TOP: the declarations';

describe('matchesQuery', () => {
  const entry = { uri: 'mcp-abap://resource/1', description: CLASS_PART };

  it('matches when every word occurs, whatever the case', () => {
    assert.equal(matchesQuery(entry, 'clas zcl_a'), true);
    assert.equal(matchesQuery(entry, 'ZCL_A missing'), false);
  });

  it('matches everything for an absent, empty or blank query', () => {
    assert.equal(matchesQuery(entry, undefined), true);
    assert.equal(matchesQuery(entry, ''), true);
    assert.equal(matchesQuery(entry, '   '), true);
    assert.equal(matchesQuery({ uri: 'x' }, '\t\n '), true);
  });

  it('matches on the URI alone', () => {
    assert.equal(
      matchesQuery(
        { uri: 'mcp-abap://guide/debugger', description: 'Stepping a run' },
        'guide/debugger',
      ),
      true,
    );
    assert.equal(
      matchesQuery({ uri: 'mcp-abap://guide/debugger' }, 'GUIDE/DEBUGGER'),
      true,
    );
  });

  it('lets words fall on either field', () => {
    assert.equal(matchesQuery(entry, 'resource method'), true);
  });
});

describe("ListResources' query", () => {
  it('filters the store and the providers alike', async () => {
    const s = stand();
    Object.assign(s.owner, { resources: new MemoryResourceStore() });
    const client = await clientOf(
      new ProviderServer({
        registry: registryOf(fullToolSet, 'stdio', { dataTools: false }),
        owner: s.owner,
        providers: [fakeProvider()],
      }),
    );
    try {
      const write = async (description: string) => {
        const written = await client.call('WriteResource', {
          text: 'part',
          description,
        });
        assert.equal(written.isError, false);
        return written.payload.uri;
      };
      const classPart = await write(CLASS_PART);
      const programPart = await write(PROGRAM_PART);
      const uris = async (args: Record<string, unknown>) => {
        const listing = await client.call('ListResources', args);
        assert.equal(listing.isError, false, JSON.stringify(listing.payload));
        const resources = listing.payload.resources;
        assert.ok(Array.isArray(resources));
        return resources.map((entry: { uri: string }) => entry.uri);
      };
      const everything = [
        classPart,
        programPart,
        GUIDE_INDEX_URI,
        GUIDE_SCRIPT_URI,
      ];
      assert.deepEqual(await uris({ query: 'clas zcl_a' }), [classPart]);
      assert.deepEqual(await uris({ query: 'ZCL_A missing' }), []);
      assert.deepEqual(await uris({ query: '' }), everything);
      assert.deepEqual(await uris({ query: '   ' }), everything);
      assert.deepEqual(await uris({}), everything);
      assert.deepEqual(await uris({ query: 'guide/index' }), [GUIDE_INDEX_URI]);
    } finally {
      await client.close();
    }
  });

  it("describes the argument in the tool's schema", async () => {
    const client = await clientOf(
      new ProviderServer({
        registry: registryOf(fullToolSet, 'stdio', { dataTools: false }),
        providers: [fakeProvider()],
      }),
    );
    try {
      const tool = (await client.list()).tools.find(
        (each) => each.name === 'ListResources',
      );
      assert.ok(tool !== undefined);
      assert.deepEqual(tool.inputSchema.properties?.query, {
        type: 'string',
        description:
          "Words to look for in each resource's URI and description; every word must occur, case does not matter.",
      });
      assert.equal(tool.inputSchema.required, undefined);
    } finally {
      await client.close();
    }
  });
});
