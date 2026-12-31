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
import {
  FixtureServer,
  isStoreCall,
  PACKAGE,
  TRANSPORT,
} from './fixtures/analysisCorpus';
import { WorldServer } from './fixtures/sourceWorld';
import {
  codeOf,
  DEVELOPMENT,
  listOf,
  objectOf,
  ROOT,
  SETS,
  type SetName,
} from './parallelFixture';
import { runScript, summaryOf } from './quickjsRun';
import { isRunTool, runAnswerOf, runItemOf } from './runTool';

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

/**
 * The lists a record's write holds items of, by what its description names;
 * undefined for a write of no such record (a list of parts among them).
 */
function listsOf(description: string): readonly string[] | undefined {
  if (description.endsWith(': its parts, read in order')) return undefined;
  if (description.includes(' / call graph of '))
    return ['nodes', 'calls', 'called_by'];
  if (description.includes(' / dependency graph of '))
    return ['uses', 'used_by'];
  if (description.includes(' / uses overview')) return ['used'];
  if (description.includes(' / uses')) return ['uses'];
  if (description.includes(' / gaps of the where-used')) return ['gaps'];
  if (description.includes(' / reverse dependency graph'))
    return ['nodes', 'edges', 'gaps'];
  return undefined;
}

/** How many items the lists `lists` of the record `given` writes hold together. */
function itemsOf(given: JsonObject, lists: readonly string[]): number {
  const record = objectOf(JSON.parse(String(given.text)));
  return lists.reduce(
    (count, list) => count + listOf(record[list] ?? []).length,
    0,
  );
}

const isRun = isRunTool;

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
  /** The store refuses a slice, a list of uses and a record's head holding more than one item. */
  pieces = false;
  /** The store refuses a write of such a record whose text holds this. */
  lost: string | undefined;
  /** Whether the store refuses the record `given` with `pieces` or `lost`. */
  private refusesPiece(given: JsonObject): boolean {
    const lists = listsOf(String(given.description ?? ''));
    if (lists === undefined) return false;
    if (this.lost !== undefined && String(given.text).includes(this.lost))
      return true;
    return this.pieces && itemsOf(given, lists) > 1;
  }
  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    const given = objectOf(args);
    if (isRun(name)) {
      const item = runItemOf(name, args);
      const script = String(item.script_uri).slice(
        LIBRARY.length,
        -'.js'.length,
      );
      const result = await runScript(
        codeOf(this.set, script),
        objectOf(item.args),
        this,
      );
      return runAnswerOf(name, { state: 'finished', result });
    }
    if (this.down && isStoreCall(name, args, 'write') && overBound(given)) {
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
      isStoreCall(name, args, 'write') &&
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
    if (
      this.bounded &&
      isStoreCall(name, args, 'write') &&
      (overBound(given) || this.refusesPiece(given))
    ) {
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
  return summaryOf(await runScript(codeOf(set, name), args, server));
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

/**
 * The record stored at `uri`: whole, or joined from its parts in order —
 * each list of `lists` joined (one with no item has no part: empty), every
 * other member as the parts give it, the places of a part (`first`, `last`)
 * left out.
 */
function joined(
  server: FixtureServer,
  uri: JsonValue | undefined,
  lists: readonly string[],
): JsonObject {
  const read = stored(server, uri);
  if (read.parts === undefined) return read;
  const whole: JsonObject = Object.fromEntries(lists.map((list) => [list, []]));
  for (const part of listOf(read.parts)) {
    const { first: _first, last: _last, ...rest } = stored(server, part);
    for (const [key, value] of Object.entries(rest)) {
      const before = whole[key];
      whole[key] =
        lists.includes(key) && Array.isArray(before) && Array.isArray(value)
          ? [...before, ...value]
          : value;
    }
  }
  return whole;
}

/** Whether the resource at `uri` is a record stored in parts. */
const inParts = (server: FixtureServer, uri: JsonValue | undefined) =>
  stored(server, uri).parts !== undefined;

/** A call-graph run on the package's corpus: its answer, overview and the URI of each object's slice. */
async function callGraphOf(server: GraphServer, set: SetName) {
  const corpus = await scriptOn(set, server, 'corpus', { package: PACKAGE });
  const answer = await scriptOn(set, server, 'call-graph', {
    index: String(corpus.index_uri),
  });
  const overview = stored(server, answer.overview_uri);
  const outside = stored(server, overview.outside_uri);
  const sliceUris = [
    ...listOf(overview.objects),
    ...listOf(overview.unread),
    ...listOf(outside.objects),
  ].map((entry) => objectOf(entry).uri);
  return { server, answer, overview, sliceUris };
}

const CALL_LISTS = ['nodes', 'calls', 'called_by'];
const USE_LISTS = ['uses', 'used_by'];

/** The gap of an item the store refused alone, as the scripts give it. */
const pieceGapOf = (what: string) => ({
  code: 'piece_not_stored',
  message: `${what} is not stored: ${TOO_LARGE_WORDS}; it is left out`,
});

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

    it('call-graph: every unit is in the slice of its object with all it records, one with no call among them', async () => {
      const server = new GraphServer(set, false);
      const { answer, sliceUris } = await callGraphOf(server, set);
      const graph = stored(server, answer.graph_uri);
      const sliced = sliceUris.flatMap((uri) =>
        listOf(stored(server, uri).nodes),
      );
      const byId = (a: JsonValue, b: JsonValue) =>
        String(objectOf(a).id).localeCompare(String(objectOf(b).id));
      assert.deepEqual(
        [...sliced].sort(byId),
        [...listOf(graph.nodes)].sort(byId),
      );
      // A unit no call reaches and that calls nothing is kept too.
      const ends = new Set(
        listOf(graph.edges).flatMap((edge) => [
          String(objectOf(edge).from),
          String(objectOf(edge).to),
        ]),
      );
      assert.ok(
        listOf(graph.nodes).some(
          (node) => !ends.has(String(objectOf(node).id)),
        ),
        'a unit with no call',
      );
    });

    it('call-graph: an object whose units call nothing and are called by none has its slice, its units in it', async () => {
      const server = new WorldServer([
        {
          type: 'PROG/P',
          name: 'ZLONE',
          sources: [
            { text: "REPORT zlone.\nSTART-OF-SELECTION.\n  WRITE 'x'.\n" },
          ],
        },
      ]);
      const corpus = await scriptOn(set, server, 'corpus', {
        objects: [{ type: 'PROG', name: 'ZLONE' }],
      });
      const answer = await scriptOn(set, server, 'call-graph', {
        index: String(corpus.index_uri),
      });
      const graph = stored(server, answer.graph_uri);
      const [entry, ...others] = listOf(
        stored(server, answer.overview_uri).objects,
      ).map(objectOf);
      assert.deepEqual(others, []);
      assert.equal(entry?.object, 'PROG ZLONE');
      assert.deepEqual(stored(server, entry?.uri).nodes, graph.nodes);
      assert.ok(listOf(graph.nodes).length > 0);
      assert.deepEqual(graph.edges, []);
    });

    it('call-graph: a slice the store refuses whole is stored in pieces that join to it', async () => {
      const whole = await callGraphOf(new GraphServer(set, false), set);
      const server = new GraphServer(set, true);
      server.pieces = true;
      const pieced = await callGraphOf(server, set);
      assert.ok(pieced.sliceUris.some((uri) => inParts(server, uri)));
      assert.deepEqual(
        withoutUris(
          pieced.sliceUris.map((uri) => joined(server, uri, CALL_LISTS)),
        ),
        withoutUris(whole.sliceUris.map((uri) => stored(whole.server, uri))),
      );
      assert.deepEqual(pieced.answer.not_stored, notStoredOf('call graph'));
    });

    it('dependency-graph: a slice the store refuses whole is stored in pieces that join to it; an item it refuses alone is a gap, and the run goes on', async () => {
      const whole = await dependencyOf(set, false);
      const server = new GraphServer(set, true);
      server.pieces = true;
      server.lost = '"at":0,';
      const corpus = await scriptOn(set, server, 'corpus', { root: ROOT });
      const answer = await scriptOn(set, server, 'dependency-graph', {
        index: String(corpus.index_uri),
      });
      const overview = stored(server, answer.overview_uri);
      // The bounded store gives the overview's objects in the other order.
      const uris = [...listOf(overview.objects)]
        .reverse()
        .map(objectOf)
        .filter((object) => object.slice !== null)
        .map((object) => objectOf(object.slice).uri);
      assert.ok(uris.some((uri) => inParts(server, uri)));
      // The first use of the graph is lost twice: in the slice of what
      // uses and of what is used.
      const graph = stored(whole.server, whole.answer.graph_uri);
      const first = objectOf(listOf(graph.edges)[0] ?? null);
      const places = slicesOf(whole.server, whole.overview).flatMap((slice) =>
        USE_LISTS.flatMap((list) => {
          const at = listOf(slice[list]).findIndex(
            (edge) => objectOf(edge).at === 0,
          );
          return at === -1
            ? []
            : [
                `${String(whole.overview.corpus)} / dependency graph of ${String(slice.object)}: what it uses and what uses it, ${list} ${at + 1}`,
              ];
        }),
      );
      assert.deepEqual(places.length, 2, JSON.stringify(first));
      const [graphGap, ...pieceGaps] = listOf(answer.not_stored);
      assert.deepEqual([graphGap], notStoredOf('dependency graph'));
      const message = (gap: JsonValue) => String(objectOf(gap).message);
      assert.deepEqual(
        [...pieceGaps].sort((a, b) => message(a).localeCompare(message(b))),
        places
          .map(pieceGapOf)
          .sort((a, b) => a.message.localeCompare(b.message)),
      );
      const without = (slice: JsonObject) =>
        Object.fromEntries(
          Object.entries(slice).map(([key, value]) => [
            key,
            USE_LISTS.includes(key)
              ? listOf(value ?? []).filter((edge) => objectOf(edge).at !== 0)
              : value,
          ]),
        );
      assert.deepEqual(
        withoutUris(uris.map((uri) => joined(server, uri, USE_LISTS))),
        withoutUris(
          slicesOf(whole.server, whole.overview).map((slice) => without(slice)),
        ),
      );
    });

    it('impact: its lists of uses and the record without its uses, refused whole, are stored in pieces; a use refused alone is a gap', async () => {
      const runs = [];
      for (const pieces of [false, true]) {
        const server = new GraphServer(set, pieces);
        server.pieces = pieces;
        const corpus = await scriptOn(set, server, 'corpus', {
          root: ROOT,
          ...DEVELOPMENT,
        });
        runs.push({
          server,
          answer: await scriptOn(set, server, 'impact', {
            index: String(corpus.index_uri),
          }),
        });
      }
      const [whole, pieced] = runs;
      assert.ok(whole !== undefined && pieced !== undefined);
      const graph = stored(whole.server, whole.answer.graph_uri);
      const overviews = [whole, pieced].map(({ server, answer }) =>
        joined(server, answer.overview_uri, ['used']),
      );
      assert.ok(inParts(pieced.server, pieced.answer.overview_uri));
      assert.deepEqual(
        withoutUris(overviews[1] ?? null),
        withoutUris(overviews[0] ?? null),
      );
      const usesOf = (run: typeof whole, overview: JsonObject | undefined) =>
        listOf(overview?.used ?? []).map((entry) =>
          joined(run.server, objectOf(entry).uri, ['uses']),
        );
      assert.deepEqual(
        usesOf(pieced, overviews[1]),
        usesOf(whole, overviews[0]),
      );
      // The record: its head, its nodes, its gaps and its uses in parts.
      const parts = listOf(pieced.answer.graph_parts).map((uri) =>
        stored(pieced.server, uri),
      );
      assert.ok(parts.length > listOf(graph.edges).length + 1);
      const record: JsonObject = {};
      for (const part of parts) {
        const { first: _first, last: _last, ...rest } = part;
        for (const [key, value] of Object.entries(rest)) {
          const before = record[key];
          record[key] =
            Array.isArray(before) && Array.isArray(value)
              ? [...before, ...value]
              : value;
        }
      }
      assert.deepEqual(record, graph);
      assert.deepEqual(pieced.answer.not_stored, [
        {
          code: 'graph_not_stored',
          message: `the reverse dependency graph, whole, is not stored: ${TOO_LARGE_WORDS}; its parts, read in order, hold all of it`,
        },
      ]);
      // A use the store refuses alone.
      const server = new GraphServer(set, true);
      server.lost = JSON.stringify(listOf(graph.edges)[0]);
      const corpus = await scriptOn(set, server, 'corpus', {
        root: ROOT,
        ...DEVELOPMENT,
      });
      const answer = await scriptOn(set, server, 'impact', {
        index: String(corpus.index_uri),
      });
      const gaps = listOf(answer.not_stored).map(objectOf);
      assert.equal(gaps.length, 2);
      assert.equal(gaps[1]?.code, 'piece_not_stored');
      assert.ok(
        String(gaps[1]?.message).endsWith(
          ` / reverse dependency graph, uses 1 is not stored: ${TOO_LARGE_WORDS}; it is left out`,
        ),
        String(gaps[1]?.message),
      );
    });

    for (const script of ['call-graph', 'dependency-graph', 'impact']) {
      it(`${script}: any other refusal of the store ends the run`, async () => {
        const server = new GraphServer(set, false, true);
        const corpus = await scriptOn(set, server, 'corpus', {
          root: ROOT,
          ...DEVELOPMENT,
        });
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
        const corpus = await scriptOn(set, server, 'corpus', {
          root: ROOT,
          ...DEVELOPMENT,
        });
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
      it(`examine-change (${JSON.stringify(args)}): the same facts from the parts as from the whole record, the record's head and its lists in pieces too`, async () => {
        const answers = [];
        for (const [bounded, pieces] of [
          [false, false],
          [true, false],
          [true, true],
        ] as const) {
          const server = new GraphServer(set, bounded);
          server.pieces = pieces;
          answers.push(await scriptOn(set, server, 'examine-change', args));
        }
        const [whole, refused, pieced] = answers;
        assert.ok(
          whole !== undefined && refused !== undefined && pieced !== undefined,
        );
        assert.ok(objectOf(whole.facts).direct_users !== undefined);
        assert.deepEqual(
          withoutUris(refused.facts ?? null),
          withoutUris(whole.facts ?? null),
        );
        assert.deepEqual(
          withoutUris(pieced.facts ?? null),
          withoutUris(whole.facts ?? null),
        );
        assert.equal(typeof whole.graph_uri, 'string');
        assert.equal(refused.graph_uri, undefined);
        assert.ok(listOf(refused.graph_parts).length > 1);
      });
    }

    for (const args of [{ root: ROOT }, { transport: TRANSPORT }]) {
      it(`development-overview (${Object.keys(args)[0]}): the same facts from the overview and slices as from the whole graph, slices in pieces too`, async () => {
        const answers = [];
        for (const [bounded, pieces] of [
          [false, false],
          [true, false],
          [true, true],
        ] as const) {
          const server = new GraphServer(set, bounded);
          server.pieces = pieces;
          answers.push(
            await scriptOn(set, server, 'development-overview', args),
          );
        }
        const [whole, refused, pieced] = answers;
        assert.ok(
          whole !== undefined && refused !== undefined && pieced !== undefined,
        );
        assert.ok(Object.keys(objectOf(whole.facts)).length > 2);
        assert.deepEqual(
          withoutUris(refused.facts ?? null),
          withoutUris(whole.facts ?? null),
        );
        assert.deepEqual(
          withoutUris(pieced.facts ?? null),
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
