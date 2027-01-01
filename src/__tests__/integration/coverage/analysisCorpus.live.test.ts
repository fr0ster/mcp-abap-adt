/**
 * `analysis/corpus.js` and the four scripts that read only its resources —
 * `dependency-graph.js`, `call-graph.js`, `code-facts.js`, `excerpt.js` —,
 * live, on premise, chained in one session as
 * `script-library/scripts/analysis/USE.md` shows (the corpus first, the
 * readers on its `index_uri`; a session resource lives only in the session
 * that wrote it, so the five share one file and one server per binary).
 *
 * The chain runs on the stdio binaries of core and compact, each started
 * from the build with `--set=rw --profile=read-code` alone
 * (`analysisScripts.ts`), on the report `PROG ZZAA_R_ADOBE_FORM` (a main
 * program and three includes in `ZZAA_PRINT_FORMS`) with `depth: 1`; the
 * excerpt takes `pattern: SELECT`. Each fact is checked against a direct
 * read of a core server with the data tools: the includes
 * (`GetObjectOutline`'s `PROG/I` elements), the sources (`GetProgram`, `GetInclude`), the
 * function groups of the modules called (TFDIR) and what each enhancement
 * implementation hooks (ENHOBJ) — never against numbers of an earlier run.
 *
 * What a correct answer holds, and each case asserts:
 *
 * - corpus: the root's includes; the function group of every module the
 *   root calls by name, reached at depth 1; only what the root reaches — no
 *   object the walk did not reach, no enhancement that ENHOBJ shows hooking
 *   another program; gaps only about the corpus, in true words;
 * - dependency-graph: the root's uses of those function groups; only nodes
 *   the root reaches through the graph's edges;
 * - call-graph: an edge for every `PERFORM` of the root; only units the
 *   root's units reach;
 * - code-facts: a row for every `CALL FUNCTION` and every `MESSAGE`
 *   statement of the root, at its include and line;
 * - excerpt: every code line of the root holding the pattern, at its
 *   include and line, with its text;
 * - every answer with gaps names each thing it could not read and says
 *   first that it is incomplete; a small answer (below the server's 64 KiB
 *   answer bound) carries its result inline, not only URIs and counts —
 *   checked for corpus, the two graphs and excerpt, whose results are
 *   resources only (code-facts and its tables lead with an evidence text);
 * - compact answers the same facts as core (resource URIs masked).
 *
 * A red case here is a defect of the script, fixed in place for its rework
 * (`docs/superpowers/plans/2026-12-23-script-live-findings.md`, analysis).
 *
 * Read only: no data tools and no helper class in the analysis servers,
 * nothing created; `$TMP`'s `ZCL_TMP_*` classes are listed before the first
 * run and after the last and must be the same. On premise only.
 *
 * **What is covered.** No coverage key: every call goes to the launched
 * child directly.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { liveSuite } from '../helpers/live';
import {
  analysisRun,
  analysisServerFor,
  assertNamesGaps,
  assertResultInline,
  assertSaysIncompleteFirst,
  DEPTH,
  enhancementsHooking,
  enhobjRows,
  functionGroupsOf,
  includeName,
  includesOf,
  linesHolding,
  listOf,
  literalFunctionCalls,
  nameAfter,
  objectId,
  type Place,
  programSources,
  ROOT,
  reachedFromRoot,
  resourceJson,
  type Source,
  sqlList,
  statementsStarting,
  text,
  urisMasked,
} from './analysisScripts';
import { member } from './ownObjects';
import {
  type Binary,
  once,
  ROUTE_FLAGS,
  type ScriptServer,
  serverFor,
  sorted,
  temporaryClassesUnchanged,
} from './workaroundScripts';

const LABEL = 'analysis corpus chain';
const PATTERN = 'SELECT';

/** What the direct reads say. */
interface Facts {
  readonly includes: readonly string[];
  readonly sources: readonly Source[];
  /** module → function group, for each module the root calls by a literal name. */
  readonly groups: ReadonlyMap<string, string>;
  /** ENHOBJ rows hooking the root or one of its includes. */
  readonly hooking: number;
}

/** One binary's chain: each script's result and the resources the cases read. */
interface Chain {
  readonly corpus: Record<string, unknown>;
  readonly index: unknown;
  readonly overview: unknown;
  readonly dependency: Record<string, unknown>;
  readonly dependencyGraph: unknown;
  readonly calls: Record<string, unknown>;
  readonly callGraph: unknown;
  readonly codeFacts: Record<string, unknown>;
  readonly codeFactsOverview: unknown;
  readonly codeFactsGaps: unknown;
  readonly excerpt: Record<string, unknown>;
  readonly excerpts: unknown;
}

const chains = new Map<Binary, Chain>();

async function readFacts(facts: ScriptServer): Promise<Facts> {
  const includes = await includesOf(facts, ROOT.name);
  const sources = await programSources(facts, ROOT.name);
  const groups = await functionGroupsOf(facts, literalFunctionCalls(sources));
  const hooking = await enhancementsHooking(facts, [ROOT.name, ...includes]);
  return { includes, sources, groups, hooking: hooking.length };
}

async function runChain(started: ScriptServer): Promise<Chain> {
  const corpus = await analysisRun(started, 'corpus', {
    root: ROOT,
    depth: DEPTH,
  });
  const index = await resourceJson(started, corpus.index_uri);
  const overview = await resourceJson(started, corpus.overview_uri);
  const on = { index: corpus.index_uri };
  const dependency = await analysisRun(started, 'dependency-graph', on);
  const calls = await analysisRun(started, 'call-graph', on);
  const codeFacts = await analysisRun(started, 'code-facts', on);
  const excerpt = await analysisRun(started, 'excerpt', {
    ...on,
    take: [{ pattern: PATTERN }],
  });
  return {
    corpus,
    index,
    overview,
    dependency,
    dependencyGraph: await resourceJson(started, dependency.graph_uri),
    calls,
    callGraph: await resourceJson(started, calls.graph_uri),
    codeFacts,
    codeFactsOverview: await resourceJson(started, codeFacts.overview_uri),
    codeFactsGaps: await resourceJson(started, codeFacts.gaps_uri),
    excerpt,
    excerpts: await resourceJson(started, excerpt.excerpts_uri),
  };
}

/** `source:line` of each place, sorted. */
function placesOf(places: readonly Place[]): string[] {
  return sorted(places.map((place) => `${place.source}:${place.line}`));
}

/** The rows of a code-facts table, from the answer's data: in it, or in the resources it names. */
async function tableRows(
  started: ScriptServer,
  chain: Chain,
  table: string,
): Promise<unknown[]> {
  const inline = chain.codeFacts.data;
  if (inline !== undefined) {
    return ((inline as Record<string, unknown[]>)[table] ?? []) as unknown[];
  }
  const parts = listOf(
    member(chain.codeFacts.data_stored, 'resources'),
    'the resources of the data',
  );
  const rows: unknown[] = [];
  for (const part of parts) {
    const read = await resourceJson(started, member(part, 'uri'));
    rows.push(...((read as Record<string, unknown[]>)[table] ?? []));
  }
  return rows;
}

/** The nodes a graph's edges reach from `start`. */
function reachedByEdges(
  edges: readonly unknown[],
  start: Iterable<string>,
): Set<string> {
  const reached = new Set(start);
  let grew = true;
  while (grew) {
    grew = false;
    for (const edge of edges) {
      const to = text(edge, 'to');
      if (reached.has(text(edge, 'from')) && !reached.has(to)) {
        reached.add(to);
        grew = true;
      }
    }
  }
  return reached;
}

function chainCases(
  binary: Binary,
  facts: () => ScriptServer | undefined,
): void {
  const server = analysisServerFor(binary);
  const run = once(async () => {
    const started = server();
    const factsServer = facts();
    if (started === undefined || factsServer === undefined) return undefined;
    const want = await readFacts(factsServer);
    const chain = await runChain(started);
    chains.set(binary, chain);
    return { started, factsServer, want, chain };
  });

  // ---- corpus

  it(`${binary}, corpus: the root's includes are its outline's`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const root = listOf(
      member(ran.chain.overview, 'objects'),
      'the overview objects',
    ).find((object) => member(object, 'role') === 'root');
    assert.ok(root !== undefined, JSON.stringify(ran.chain.overview));
    assert.deepEqual(
      sorted(
        listOf(member(root, 'includes'), 'the root includes').map((name) =>
          includeName(String(name)),
        ),
      ),
      sorted([ROOT.name, ...ran.want.includes]),
    );
  });

  it(`${binary}, corpus: the function group of every module the root calls by name is reached at depth ${DEPTH}`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assert.ok(ran.want.groups.size > 0, 'the root calls no module by name');
    const reached = reachedFromRoot(ran.chain.index, DEPTH);
    const groups = sorted(new Set(ran.want.groups.values()));
    assert.deepEqual(
      groups.filter((group) => !reached.has(`FUGR/F ${group}`)),
      [],
      `reached: ${[...reached].join(', ')}`,
    );
  });

  it(`${binary}, corpus: every object it holds is one the root reaches within depth ${DEPTH}`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const reached = reachedFromRoot(ran.chain.index, DEPTH);
    const unreached = listOf(member(ran.chain.index, 'objects'), 'objects')
      .filter((object) => !reached.has(objectId(object)))
      .map(
        (object) =>
          `${objectId(object)} (depth ${JSON.stringify(member(object, 'depth'))}, via ${JSON.stringify(member(object, 'via') ?? null)}, ${text(object, 'kind') || 'no kind'})`,
      );
    assert.deepEqual(
      unreached,
      [],
      `${unreached.length} object(s) the walk from ${ROOT.type} ${ROOT.name} did not reach`,
    );
  });

  it(`${binary}, corpus: no enhancement it holds hooks another program than the root (ENHOBJ)`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const enhancements = listOf(member(ran.chain.index, 'objects'), 'objects')
      .filter((object) => text(object, 'object_type').startsWith('ENHO'))
      .map((object) => text(object, 'object_name'));
    if (enhancements.length === 0) return;
    const programs = new Set([ROOT.name, ...ran.want.includes]);
    const rows = await enhobjRows(
      ran.factsServer,
      `enhname IN ( ${sqlList(enhancements)} )`,
    );
    const foreign = enhancements
      .filter(
        (name) =>
          !rows.some(
            (row) =>
              row.enhname === name &&
              (programs.has(row.mainName) || programs.has(row.objName)),
          ),
      )
      .map(
        (name) =>
          `${name} hooks ${
            sorted(
              new Set(
                rows
                  .filter((row) => row.enhname === name)
                  .map((row) => `${row.mainType} ${row.mainName}`),
              ),
            ).join(', ') || 'nothing ENHOBJ lists'
          }`,
      );
    assert.deepEqual(foreign, []);
  });

  it(`${binary}, corpus: each gap is about an object of the corpus or its package`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const objects = listOf(member(ran.chain.index, 'objects'), 'objects');
    const names = new Set(objects.map((object) => text(object, 'object_name')));
    const packages = new Set(objects.map((object) => text(object, 'package')));
    const outside = listOf(member(ran.chain.index, 'gaps'), 'gaps')
      .filter(
        (gap) =>
          !names.has(text(gap, 'object_name')) &&
          !packages.has(text(gap, 'package')),
      )
      .map((gap) => JSON.stringify(gap));
    assert.deepEqual(outside, []);
  });

  it(`${binary}, corpus: a gap that counts the plug-ins of the root's includes counts what ENHOBJ holds`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    for (const gap of listOf(member(ran.chain.index, 'gaps'), 'gaps')) {
      if (member(gap, 'code') !== 'include_enhancements_unread') continue;
      const words = text(gap, 'message');
      const open = words.indexOf('plug-ins');
      const paren = words.indexOf('(', open);
      if (open < 0 || paren < 0) continue;
      const stated = Number.parseInt(words.slice(paren + 1), 10);
      assert.equal(
        stated,
        ran.want.hooking,
        `the gap says "${words}": ${stated} plug-ins; ENHOBJ holds ${ran.want.hooking} hooking ${ROOT.name} or its includes (the ${stated} is ${JSON.stringify({ includes: member(gap, 'includes') })})`,
      );
    }
  });

  it(`${binary}, corpus: the answer names each thing it could not read`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertNamesGaps(
      'corpus',
      ran.chain.corpus,
      listOf(member(ran.chain.index, 'gaps'), 'gaps'),
    );
  });

  it(`${binary}, corpus: the answer says first that it is incomplete`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertSaysIncompleteFirst(
      'corpus',
      ran.chain.corpus,
      listOf(member(ran.chain.index, 'gaps'), 'gaps'),
    );
  });

  it(`${binary}, corpus: the small answer carries its objects inline`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const objects = listOf(
      member(ran.chain.overview, 'objects'),
      'the overview objects',
    );
    assertResultInline(
      'corpus',
      ran.chain.corpus,
      objects.map((object) => text(object, 'object')),
      ran.chain.overview,
    );
  });

  // ---- dependency-graph

  it(`${binary}, dependency-graph: the root uses the function group of every module it calls by name`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const edges = listOf(member(ran.chain.dependencyGraph, 'edges'), 'edges');
    const from = `${ROOT.type} ${ROOT.name}`;
    const missing = sorted(new Set(ran.want.groups.values())).filter(
      (group) =>
        !edges.some(
          (edge) =>
            text(edge, 'from') === from &&
            text(edge, 'to') === `FUGR ${group}` &&
            listOf(member(edge, 'kinds'), 'kinds').includes('function'),
        ),
    );
    assert.deepEqual(missing, []);
  });

  it(`${binary}, dependency-graph: every node is reached from the root through its edges`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const edges = listOf(member(ran.chain.dependencyGraph, 'edges'), 'edges');
    const reached = reachedByEdges(edges, [`${ROOT.type} ${ROOT.name}`]);
    const unreached = listOf(
      member(ran.chain.dependencyGraph, 'nodes'),
      'nodes',
    )
      .map((node) => text(node, 'id'))
      .filter((id) => !reached.has(id));
    assert.deepEqual(
      unreached,
      [],
      `${unreached.length} node(s) the root does not reach`,
    );
  });

  it(`${binary}, dependency-graph: the answer names each thing it could not read`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertNamesGaps(
      'dependency-graph',
      ran.chain.dependency,
      listOf(member(ran.chain.dependencyGraph, 'gaps'), 'gaps'),
    );
  });

  it(`${binary}, dependency-graph: the answer says first that it is incomplete`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertSaysIncompleteFirst(
      'dependency-graph',
      ran.chain.dependency,
      listOf(member(ran.chain.dependencyGraph, 'gaps'), 'gaps'),
    );
  });

  it(`${binary}, dependency-graph: the small answer carries its uses inline`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const edges = listOf(member(ran.chain.dependencyGraph, 'edges'), 'edges');
    assertResultInline(
      'dependency-graph',
      ran.chain.dependency,
      sorted(
        new Set(
          edges.flatMap((edge) => [text(edge, 'from'), text(edge, 'to')]),
        ),
      ),
      ran.chain.dependencyGraph,
    );
  });

  // ---- call-graph

  it(`${binary}, call-graph: every PERFORM of the root is an edge to its form`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const performs = statementsStarting(ran.want.sources, 'PERFORM').map(
      (place) => nameAfter(place.code, 'PERFORM'),
    );
    assert.ok(performs.length > 0, 'the root performs no form');
    const edges = listOf(member(ran.chain.callGraph, 'edges'), 'edges');
    const prefix = `${ROOT.type} ${ROOT.name} / `;
    const missing = sorted(new Set(performs)).filter(
      (form) =>
        !edges.some(
          (edge) =>
            text(edge, 'kind') === 'perform' &&
            text(edge, 'from').startsWith(prefix) &&
            text(edge, 'to') === `${prefix}form ${form}`,
        ),
    );
    assert.deepEqual(missing, []);
  });

  it(`${binary}, call-graph: every unit is the root's or one the root's units call`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const nodes = listOf(member(ran.chain.callGraph, 'nodes'), 'nodes');
    const edges = listOf(member(ran.chain.callGraph, 'edges'), 'edges');
    const rootUnits = nodes
      .filter((node) => text(node, 'object_name') === ROOT.name)
      .map((node) => text(node, 'id'));
    const reached = reachedByEdges(edges, rootUnits);
    const unreached = nodes
      .map((node) => text(node, 'id'))
      .filter((id) => !reached.has(id));
    const unreachedCallers = listOf(
      member(ran.chain.callGraph, 'unresolved'),
      'unresolved',
    )
      .map((call) => text(call, 'from'))
      .filter((from) => !reached.has(from));
    assert.deepEqual(
      { units: unreached, unresolved_calls_from: unreachedCallers },
      { units: [], unresolved_calls_from: [] },
      `units of the graph the root does not reach`,
    );
  });

  it(`${binary}, call-graph: the answer names each thing it could not read`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertNamesGaps(
      'call-graph',
      ran.chain.calls,
      listOf(member(ran.chain.callGraph, 'gaps'), 'gaps'),
    );
  });

  it(`${binary}, call-graph: the answer says first that it is incomplete`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertSaysIncompleteFirst(
      'call-graph',
      ran.chain.calls,
      listOf(member(ran.chain.callGraph, 'gaps'), 'gaps'),
    );
  });

  it(`${binary}, call-graph: the small answer carries its calls inline`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const edges = listOf(member(ran.chain.callGraph, 'edges'), 'edges');
    assertResultInline(
      'call-graph',
      ran.chain.calls,
      sorted(new Set(edges.map((edge) => text(edge, 'to')))),
      ran.chain.callGraph,
    );
  });

  // ---- code-facts

  it(`${binary}, code-facts: a function_calls row for every CALL FUNCTION of the root, at its include and line`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const rows = await tableRows(ran.started, ran.chain, 'function_calls');
    assert.deepEqual(
      sorted(
        rows.map(
          (row) => `${text(row, 'include')}:${String(member(row, 'line'))}`,
        ),
      ),
      placesOf(statementsStarting(ran.want.sources, 'CALL FUNCTION')),
    );
  });

  it(`${binary}, code-facts: a messages row for every MESSAGE of the root, at its include and line`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const rows = await tableRows(ran.started, ran.chain, 'messages');
    assert.deepEqual(
      sorted(
        rows.map(
          (row) => `${text(row, 'include')}:${String(member(row, 'line'))}`,
        ),
      ),
      placesOf(statementsStarting(ran.want.sources, 'MESSAGE')),
    );
  });

  it(`${binary}, code-facts: the answer names each thing it could not read`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertNamesGaps(
      'code-facts',
      ran.chain.codeFacts,
      listOf(member(ran.chain.codeFactsGaps, 'gaps'), 'gaps'),
    );
  });

  it(`${binary}, code-facts: the answer says first that it is incomplete`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertSaysIncompleteFirst(
      'code-facts',
      ran.chain.codeFacts,
      listOf(member(ran.chain.codeFactsGaps, 'gaps'), 'gaps'),
    );
  });

  // ---- excerpt

  it(`${binary}, excerpt: every code line of the root holding "${PATTERN}", at its include and line, with its text`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const lines = listOf(member(ran.chain.excerpts, 'excerpts'), 'excerpts')
      .flatMap((excerpt) => listOf(member(excerpt, 'lines'), 'lines'))
      .map((line) => ({
        source: includeName(text(line, 'include')),
        line: Number(member(line, 'include_line')),
        code: text(line, 'text').trim(),
      }));
    const want = linesHolding(ran.want.sources, PATTERN);
    assert.deepEqual(
      placesOf(
        lines.filter((line) => line.code.toUpperCase().includes(PATTERN)),
      ),
      placesOf(want),
    );
    const wrong = lines.filter((line) => {
      const source = ran.want.sources.find((item) => item.name === line.source);
      return source?.lines[line.line - 1]?.trim() !== line.code;
    });
    assert.deepEqual(wrong, [], 'lines whose text is not the source line');
  });

  it(`${binary}, excerpt: the small answer carries the lines to quote inline`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const lines = listOf(member(ran.chain.excerpts, 'excerpts'), 'excerpts')
      .flatMap((excerpt) => listOf(member(excerpt, 'lines'), 'lines'))
      .map((line) => text(line, 'text').trim());
    assertResultInline('excerpt', ran.chain.excerpt, lines, ran.chain.excerpts);
  });

  if (binary === 'compact') {
    it('compact: every script of the chain gives the same facts as core', async () => {
      const ran = await run();
      if (ran === undefined) return;
      const core = chains.get('core');
      assert.ok(core !== undefined, 'core answered nothing');
      const factsOf = (chain: Chain) =>
        urisMasked({
          corpus: chain.corpus,
          index: chain.index,
          dependency: chain.dependency,
          dependencyGraph: chain.dependencyGraph,
          calls: chain.calls,
          callGraph: chain.callGraph,
          codeFacts: chain.codeFacts,
          excerpt: chain.excerpt,
          excerpts: chain.excerpts,
        });
      assert.deepEqual(factsOf(ran.chain), factsOf(core));
    });
  }
}

liveSuite(['onprem'], 'analysis: corpus and the scripts that read it', () => {
  temporaryClassesUnchanged(LABEL);
  const facts = serverFor('core', ROUTE_FLAGS.sql);
  describe('core', () => chainCases('core', facts));
  describe('compact', () => chainCases('compact', facts));
});
