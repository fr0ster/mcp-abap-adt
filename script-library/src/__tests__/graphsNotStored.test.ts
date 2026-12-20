/**
 * The graphs over the store's bound of one resource, in both families: the
 * whole graph refused `resource_too_large` is a gap `graph_not_stored`, the
 * run keeps its overview and its slices, which hold the graph, and the
 * composing script answers the same facts from them.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, the server a fake
 * in this process; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import { FixtureServer, PACKAGE, TRANSPORT } from './fixtures/analysisCorpus';
import {
  codeOf,
  listOf,
  objectOf,
  ROOT,
  SETS,
  type SetName,
} from './parallelFixture';
import { runScript } from './quickjsRun';

const LIBRARY = 'mcp-abap://library/analysis/';

/** The store's words for a resource over its bound, as the server gives them. */
const TOO_LARGE_WORDS =
  "the resource's text and description are larger than 4 MiB together, the bound of one resource; nothing was stored";

/**
 * Whether the bounded store refuses the write `given`: a graph whole, and a
 * part of the reverse dependency graph's uses holding more than one.
 */
function overBound(given: JsonObject): boolean {
  const description = String(given.description ?? '');
  if (
    description.endsWith(' / call graph') ||
    description.endsWith(' / dependency graph') ||
    description.endsWith(' / reverse dependency graph')
  ) {
    return true;
  }
  return (
    description.includes(' / reverse dependency graph, uses ') &&
    listOf(objectOf(JSON.parse(String(given.text))).edges).length > 1
  );
}

const isRun = (name: string): boolean =>
  name === 'RunScript' || name === 'HandlerScriptRun';

/**
 * The fixture server that runs the library scripts a composing script asks
 * for; with `bounded`, its store refuses every whole graph for its bound of
 * one resource.
 */
class GraphServer extends FixtureServer {
  constructor(
    private readonly set: SetName,
    private readonly bounded: boolean,
    /** Another refusal of the store for a graph whole: it is down. */
    private readonly down = false,
  ) {
    super();
  }
  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    const given = objectOf(args);
    if (isRun(name)) {
      const script = String(given.script_uri).slice(
        LIBRARY.length,
        -'.js'.length,
      );
      const result = await runScript(
        codeOf(this.set, script),
        objectOf(given.args),
        this,
      );
      return {
        content: [
          { type: 'text', text: JSON.stringify({ state: 'finished', result }) },
        ],
      };
    }
    if (this.down && name === 'WriteResource' && overBound(given)) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: 'resource_store_unavailable',
              message: 'the store is down',
            }),
          },
        ],
      };
    }
    if (
      this.bounded &&
      name === 'WriteResource' &&
      String(given.description ?? '').includes(' / dependency graph overview')
    ) {
      // Its objects in the other order: the edges are put back in the graph's order by their place.
      const overview = objectOf(JSON.parse(String(given.text)));
      return super.answer(name, {
        ...given,
        text: JSON.stringify({
          ...overview,
          objects: [...listOf(overview.objects)].reverse(),
        }),
      });
    }
    if (this.bounded && name === 'WriteResource' && overBound(given)) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: 'resource_too_large',
              message: TOO_LARGE_WORDS,
            }),
          },
        ],
      };
    }
    return super.answer(name, args);
  }
}

async function scriptOn(
  set: SetName,
  server: FixtureServer,
  name: string,
  args: JsonObject,
): Promise<JsonObject> {
  return objectOf(await runScript(codeOf(set, name), args, server));
}

/** The JSON of a resource the server keeps. */
function stored(server: FixtureServer, uri: JsonValue | undefined): JsonObject {
  const resource = server.resources.get(String(uri));
  assert.ok(resource !== undefined, `stored: ${String(uri)}`);
  return objectOf(JSON.parse(resource.text));
}

/**
 * `value` with each member that names a resource of one run as `<uri>`:
 * the URI is another in each run, the member is there in both. The URI of
 * a whole graph is left out: a graph refused whole has none.
 */
function withoutUris(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(withoutUris);
  if (value === null || typeof value !== 'object') return value;
  const kept: JsonObject = {};
  for (const [key, each] of Object.entries(value)) {
    if (key === 'graph_uri' || each === undefined) continue;
    kept[key] =
      (key.endsWith('uri') || key === 'all') && typeof each === 'string'
        ? '<uri>'
        : withoutUris(each);
  }
  return kept;
}

/** The graph a dependency-graph run on `index` builds, on a server stored whole or not. */
async function dependencyOf(set: SetName, bounded: boolean) {
  const server = new GraphServer(set, bounded);
  const corpus = await scriptOn(set, server, 'corpus', { root: ROOT });
  const answer = await scriptOn(set, server, 'dependency-graph', {
    index: String(corpus.index_uri),
  });
  return { server, answer, overview: stored(server, answer.overview_uri) };
}

/** The slices an overview names: each of its objects that has one. */
function slicesOf(server: FixtureServer, overview: JsonObject): JsonObject[] {
  return listOf(overview.objects)
    .map(objectOf)
    .filter((object) => object.slice !== null)
    .map((object) => stored(server, objectOf(object.slice).uri));
}

const notStoredOf = (what: string) => [
  {
    code: 'graph_not_stored',
    message: `the ${what}, whole, is not stored: ${TOO_LARGE_WORDS}; its overview and its slices, each object with its own, hold all of it`,
  },
];

for (const set of SETS) {
  describe(`analysis/${set}: a graph larger than one resource`, () => {
    it('dependency-graph: its overview and slices hold the graph, every node and every edge in its place', async () => {
      const { server, answer, overview } = await dependencyOf(set, false);
      const graph = stored(server, answer.graph_uri);
      const nodes = listOf(overview.objects)
        .map(objectOf)
        .map(({ slice, ...node }) => node);
      assert.deepEqual(nodes, graph.nodes);
      const slices = slicesOf(server, overview);
      const from = slices
        .flatMap((slice) => listOf(slice.uses).map(objectOf))
        .sort((a, b) => Number(a.at) - Number(b.at));
      assert.deepEqual(
        from.map((edge) => edge.at),
        listOf(graph.edges).map((_edge, at) => at),
      );
      assert.deepEqual(
        from.map(({ at, ...edge }) => edge),
        graph.edges,
      );
      // Each edge is in the slice of what it reaches too.
      const to = slices.flatMap((slice) =>
        listOf(slice.used_by).map((edge) => [slice.object, objectOf(edge).to]),
      );
      for (const [object, reached] of to) assert.equal(object, reached);
      assert.equal(to.length, listOf(graph.edges).length);
      // The gaps of the corpus are in the slices of the objects they name.
      const sliced = slices.flatMap((slice) =>
        listOf(slice.gaps ?? []).map((gap) => [slice.object, gap]),
      );
      assert.ok(sliced.length > 0, 'a slice with gaps');
      for (const [object, gap] of sliced) {
        assert.ok(
          listOf(graph.gaps).some((each) => isDeepStrictEqual(each, gap)),
        );
        const { object_type, object_name, type, name } = objectOf(gap ?? null);
        assert.ok(
          String(object).endsWith(` ${String(object_name ?? name)}`),
          `${String(object)}: ${String(object_type ?? type)} ${String(object_name ?? name)}`,
        );
      }
    });

    it('dependency-graph: the whole graph refused is a gap; the overview and slices are the same', async () => {
      const [whole, refused] = [
        await dependencyOf(set, false),
        await dependencyOf(set, true),
      ];
      assert.equal(refused.answer.graph_uri, undefined);
      assert.deepEqual(
        refused.answer.not_stored,
        notStoredOf('dependency graph'),
      );
      assert.deepEqual(
        refused.overview.not_stored,
        notStoredOf('dependency graph'),
      );
      const { not_stored, ...overview } = refused.overview;
      assert.deepEqual(
        withoutUris({
          ...overview,
          objects: [...listOf(overview.objects)].reverse(),
        }),
        withoutUris(whole.overview),
      );
      assert.deepEqual(
        withoutUris(slicesOf(refused.server, refused.overview).reverse()),
        withoutUris(slicesOf(whole.server, whole.overview)),
      );
      assert.equal(
        listOf(refused.answer.resources).length,
        listOf(whole.answer.resources).length - 1,
      );
    });

    it('call-graph: the whole graph refused is a gap; the overview, its slices and the objects outside are the same', async () => {
      const runs = [];
      for (const bounded of [false, true]) {
        const server = new GraphServer(set, bounded);
        const corpus = await scriptOn(set, server, 'corpus', {
          package: PACKAGE,
        });
        const answer = await scriptOn(set, server, 'call-graph', {
          index: String(corpus.index_uri),
        });
        const overview = stored(server, answer.overview_uri);
        const slices = listOf(overview.objects)
          .map(objectOf)
          .map((object) => stored(server, object.uri));
        runs.push({
          answer,
          overview,
          slices,
          outside: stored(server, overview.outside_uri),
        });
      }
      const [whole, refused] = runs;
      assert.ok(whole !== undefined && refused !== undefined);
      assert.equal(typeof whole.answer.graph_uri, 'string');
      assert.equal(refused.answer.graph_uri, undefined);
      assert.deepEqual(refused.answer.not_stored, notStoredOf('call graph'));
      const { not_stored, ...overview } = refused.overview;
      assert.deepEqual(not_stored, notStoredOf('call graph'));
      assert.deepEqual(withoutUris(overview), withoutUris(whole.overview));
      assert.deepEqual(withoutUris(refused.slices), withoutUris(whole.slices));
      assert.deepEqual(
        withoutUris(refused.outside),
        withoutUris(whole.outside),
      );
    });

    for (const script of ['call-graph', 'dependency-graph', 'impact']) {
      it(`${script}: any other refusal of the store ends the run`, async () => {
        const server = new GraphServer(set, false, true);
        const corpus = await scriptOn(set, server, 'corpus', { root: ROOT });
        await assert.rejects(
          scriptOn(set, server, script, { index: String(corpus.index_uri) }),
          /resource_store_unavailable/,
        );
      });
    }

    it('impact: the record refused whole is stored in parts, the record without its uses first, then one use a part', async () => {
      const runs = [];
      for (const bounded of [false, true]) {
        const server = new GraphServer(set, bounded);
        const corpus = await scriptOn(set, server, 'corpus', { root: ROOT });
        runs.push({
          server,
          answer: await scriptOn(set, server, 'impact', {
            index: String(corpus.index_uri),
          }),
        });
      }
      const [whole, refused] = runs;
      assert.ok(whole !== undefined && refused !== undefined);
      const graph = stored(whole.server, whole.answer.graph_uri);
      assert.equal(refused.answer.graph_uri, undefined);
      assert.deepEqual(refused.answer.not_stored, [
        {
          code: 'graph_not_stored',
          message: `the reverse dependency graph, whole, is not stored: ${TOO_LARGE_WORDS}; its parts, read in order, hold all of it`,
        },
      ]);
      const [head, ...rest] = listOf(refused.answer.graph_parts).map((uri) =>
        stored(refused.server, uri),
      );
      assert.ok(head !== undefined);
      const edges = listOf(graph.edges);
      assert.ok(edges.length > 1, 'more than one use to divide');
      assert.equal(rest.length, edges.length);
      assert.deepEqual(
        rest.map((part) => [part.first, part.last]),
        edges.map((_edge, at) => [at + 1, at + 1]),
      );
      const { edges: _edges, ...without } = graph;
      assert.deepEqual(head, without);
      assert.deepEqual(
        rest.flatMap((part) => listOf(part.edges)),
        edges,
      );
    });

    for (const args of [
      { root: { type: 'FUNC', name: 'Z_FM' } },
      { root: ROOT },
      { targets: [{ type: 'CLAS', name: 'ZCL_FIX_B' }] },
    ]) {
      it(`examine-change (${JSON.stringify(args)}): the same facts from the parts as from the whole record`, async () => {
        const answers = [];
        for (const bounded of [false, true]) {
          answers.push(
            await scriptOn(
              set,
              new GraphServer(set, bounded),
              'examine-change',
              args,
            ),
          );
        }
        const [whole, refused] = answers;
        assert.ok(whole !== undefined && refused !== undefined);
        assert.ok(objectOf(whole.facts).direct_users !== undefined);
        assert.deepEqual(
          withoutUris(refused.facts ?? null),
          withoutUris(whole.facts ?? null),
        );
        assert.equal(typeof whole.graph_uri, 'string');
        assert.equal(refused.graph_uri, undefined);
        assert.ok(listOf(refused.graph_parts).length > 1);
      });
    }

    for (const args of [{ root: ROOT }, { transport: TRANSPORT }]) {
      it(`explain-development (${Object.keys(args)[0]}): the same facts from the overview and slices as from the whole graph`, async () => {
        const answers = [];
        for (const bounded of [false, true]) {
          answers.push(
            await scriptOn(
              set,
              new GraphServer(set, bounded),
              'explain-development',
              args,
            ),
          );
        }
        const [whole, refused] = answers;
        assert.ok(whole !== undefined && refused !== undefined);
        assert.ok(Object.keys(objectOf(whole.facts)).length > 2);
        assert.deepEqual(
          withoutUris(refused.facts ?? null),
          withoutUris(whole.facts ?? null),
        );
        assert.equal(typeof whole.dependency_graph_uri, 'string');
        assert.equal(refused.dependency_graph_uri, undefined);
        assert.equal(refused.call_graph_uri, undefined);
        assert.equal(typeof refused.dependency_overview_uri, 'string');
        assert.equal(typeof refused.call_overview_uri, 'string');
      });
    }
  });
}
