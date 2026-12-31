/**
 * The analysis scripts — corpus, dependency-graph, call-graph — in each
 * set, run in QuickJS through script-runs' job pump against the fixture
 * corpus (`fixtures/analysisCorpus.ts`): what each calls, what it writes
 * to resources, what it answers, and how it spreads its calls over the
 * session keys `mcp.parallelCalls` gives it. The catalog hides a graph script a view
 * cannot run.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, the server a fake
 * in this process; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { providerViewOf } from '@mcp-abap-adt/lib/embeddable';
import * as z from 'zod';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import { SESSION_RESOURCE_SCOPE } from '../../../server-runtime/src/resourceStore';
import {
  CLASS_IMPLEMENTATIONS,
  fixture,
  PROGRAM,
  world,
} from '../../../src/__tests__/helpers/sourcePartsWorld';
import {
  handlerResourceDefinition,
  RESOURCE_ACTIONS,
} from '../../../src/lib/compact/resourceGroup';
import { parseHeader, scriptLibraryProvider, shippedLibrary } from '../index';
import {
  CODE_UNITS,
  DEVELOPMENT_TRANSPORT,
  DYNAMIC_LINE,
  FixtureServer,
  type FixtureUnit,
  isStoreCall,
  MODIFIED_TEXT,
  NOTE_TRANSPORT,
  PACKAGE,
  Q_STATIC_LINE,
  R_MAIN,
  R_TOP,
  TOP_TEXT,
  TRANSPORT,
} from './fixtures/analysisCorpus';
import { WorldServer } from './fixtures/sourceWorld';
import { bareText } from './fixtures/storedCode';
import { hopWhereUsed, sameAsOneKey, transportRead } from './parallelFixture';
import {
  inFlightTogether,
  overlapOnDistinctKeys,
  runScript,
  summaryOf,
} from './quickjsRun';
import { compactSet, viewOf } from './stand';

const SETS = ['core', 'compact'] as const;
type SetName = (typeof SETS)[number];

const CORPUS = `DEVC ${PACKAGE}`;

/** The shipped code of `analysis/<set>/<name>.js`. */
function codeOf(set: SetName, name: string): string {
  const script = shippedLibrary().scripts.find(
    (each) =>
      each.group === 'analysis' && each.set === set && each.name === name,
  );
  assert.ok(script !== undefined, `analysis/${set}/${name}.js is shipped`);
  return script.code;
}

/** The tools `analysis/<set>/<name>.js` declares in `@calls`. */
function declared(set: SetName, name: string): string[] {
  const header = parseHeader(codeOf(set, name));
  assert.ok(!('problems' in header), JSON.stringify(header));
  return [
    ...new Set(header.calls.map((call) => call.tool)),
    ...header.callsWhenServed,
  ].sort();
}

function objectOf(value: JsonValue | undefined): JsonObject {
  assert.ok(
    value !== null &&
      value !== undefined &&
      typeof value === 'object' &&
      !Array.isArray(value),
    `an object: ${JSON.stringify(value)}`,
  );
  return value;
}

function listOf(value: JsonValue | undefined): JsonValue[] {
  assert.ok(Array.isArray(value), `a list: ${JSON.stringify(value)}`);
  return value;
}

function stringOf(value: JsonValue | undefined): string {
  assert.equal(typeof value, 'string', JSON.stringify(value));
  return String(value);
}

/** A list, or none for anything else. */
function listedOrNone(value: JsonValue | undefined): JsonValue[] {
  return Array.isArray(value) ? value : [];
}

/**
 * A where-used item's name as GetWhereUsed takes it: compact
 * `HandlerSearch` names a function module's group in `parent_name` beside
 * it, joined here as `GROUP|NAME`.
 */
function heldNameOf(each: JsonValue): string {
  const { object_name, parent_name } = objectOf(each);
  const name = stringOf(object_name);
  return typeof parent_name === 'string' ? `${parent_name}|${name}` : name;
}

/** The tools `server` was called with, each once, sorted. */
function toolsCalled(server: FixtureServer): string[] {
  return [...new Set(server.calls.map((call) => call.name))].sort();
}

/** The JSON a resource the server holds at `uri` carries. */
function resourceJson(server: FixtureServer, uri: string): JsonObject {
  const stored = server.resources.get(uri);
  assert.ok(stored !== undefined, `${uri} is written`);
  return objectOf(JSON.parse(stored.text));
}

/** The unit's description as the corpus writes it. */
function unitDescription(object: string, unit: FixtureUnit): string {
  const main = object.startsWith('ZCL') ? 'CLAS' : 'PROG';
  const level = unit.type.endsWith('/OM')
    ? 'method'
    : unit.type.endsWith('/PE')
      ? 'event'
      : 'form';
  return `${main} ${object} / ${level} ${unit.name}: full code`;
}

/** The corpus of the package, run on `server`: its answer. */
async function corpusOf(
  set: SetName,
  server: FixtureServer,
  args: JsonObject = { package: PACKAGE },
): Promise<JsonObject> {
  return summaryOf(await runScript(codeOf(set, 'corpus'), args, server));
}

/** The index URI of a fresh corpus of the package, the server's calls then cleared. */
async function indexOn(set: SetName, server: FixtureServer): Promise<string> {
  const answer = await corpusOf(set, server);
  server.calls.splice(0);
  return stringOf(answer.index_uri);
}

/** The edges of a graph resource, as `from → to`. */
function edgesOf(graph: JsonObject): string[] {
  return listOf(graph.edges).map((edge) => {
    const each = objectOf(edge);
    return `${stringOf(each.from)} → ${stringOf(each.to)}`;
  });
}

for (const set of SETS) {
  describe(`analysis/${set}/corpus.js`, () => {
    it('reads a package unit by unit: one resource per unit with its full code', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server);
      const a = server.described('CLAS ZCL_FIX_A / method RUN: full code');
      assert.ok(a !== undefined, 'CLAS ZCL_FIX_A / method RUN is written');
      for (const { object, unit } of CODE_UNITS) {
        const description = unitDescription(object.name, unit);
        assert.equal(server.code(description), unit.text, description);
      }
      // A method's definition is not a unit of code.
      assert.equal(
        [...server.resources.values()].filter((resource) =>
          resource.description?.startsWith('CLAS ZCL_FIX_A / method RUN'),
        ).length,
        1,
      );
      assert.equal(answer.objects, 3);
      // The lines of each object no unit of its outline holds are one more.
      const rest = server.described(
        'PROG ZFIX_P / declarations ZFIX_P: the code outside the other units',
      );
      assert.ok(rest !== undefined);
      assert.equal(answer.units, CODE_UNITS.length + 3);
      assert.equal(answer.candidates, 1);
    });

    it('reaches every resource it wrote from its index: the objects’ resources, each naming its units, and the candidates', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server);
      const indexUri = stringOf(answer.index_uri);
      const index = resourceJson(server, indexUri);
      assert.equal(
        server.resources.get(indexUri)?.description,
        `${CORPUS} / corpus index`,
      );
      const named = (entry: JsonValue): string[] => {
        const each = objectOf(entry);
        return [stringOf(each.uri), stringOf(each.description)];
      };
      const objects = listOf(index.objects);
      const listed = [
        ...objects.map(named),
        ...objects.flatMap((entry) =>
          listOf(resourceJson(server, stringOf(objectOf(entry).uri)).units).map(
            named,
          ),
        ),
        [stringOf(index.candidates_uri), `${CORPUS} / dynamic call candidates`],
      ];
      const overviewUri = stringOf(answer.overview_uri);
      const written = [...server.resources.values()]
        .filter(
          (resource) =>
            resource.uri !== indexUri && resource.uri !== overviewUri,
        )
        .map((resource) => [resource.uri, resource.description ?? '']);
      assert.deepEqual(listed.sort(), written.sort());
      assert.equal(answer.written, listed.length);
      // The answer carries counts, its resources and the next steps only:
      // what it read is in the overview and the index, not in the answer.
      assert.equal(answer.read, undefined);
      assert.equal(answer.by_depth, undefined);
      assert.deepEqual(
        listOf(answer.resources).map((each) => objectOf(each).uri),
        [overviewUri, indexUri, answer.candidates_uri],
      );
      // The overview names each object read with the URI of its own
      // resource, the one the index names for it.
      assert.equal(
        server.resources.get(overviewUri)?.description,
        `${CORPUS} / corpus overview: the objects by role, each with the URI of its resource`,
      );
      const overview = resourceJson(server, overviewUri);
      assert.deepEqual(
        listOf(overview.objects)
          .map(objectOf)
          .map((entry) => [entry.object, entry.uri])
          .sort(),
        objects
          .map(objectOf)
          .map((entry) => [
            `${stringOf(entry.object_type)} ${stringOf(entry.object_name)}`,
            entry.uri,
          ])
          .sort(),
      );
      assert.equal(
        listOf(answer.next)
          .map(objectOf)
          .some((step) => step.read === overviewUri),
        true,
      );
      const excerptStep = listOf(answer.next)
        .map(objectOf)
        .find((step) => step.run === 'mcp-abap://library/analysis/excerpt.js');
      assert.ok(excerptStep !== undefined);
      assert.equal(objectOf(excerptStep.args).index, indexUri);
      assert.ok(
        server.described(
          'CLAS ZCL_FIX_A / object ZCL_FIX_A: outline and units',
        ) !== undefined,
      );
      // The table has no units of code: it is named among those not read.
      assert.ok(JSON.stringify(index.unread).includes('ZFIX_T'));
    });

    it('lists the dynamic call as a candidate: its unit, line and statement kind', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server);
      const uri = stringOf(answer.candidates_uri);
      const stored = server.resources.get(uri);
      assert.ok(stored !== undefined);
      assert.equal(stored.description, `${CORPUS} / dynamic call candidates`);
      assert.ok(stored.text.includes('ZFIX_P'));
      assert.ok(stored.text.includes('CALL FUNCTION lv_name'));
      const candidates = listOf(objectOf(JSON.parse(stored.text)).candidates);
      assert.equal(candidates.length, 1);
      const [candidate] = candidates.map(objectOf);
      assert.ok(candidate !== undefined);
      assert.equal(candidate.unit, 'PROG ZFIX_P / event START-OF-SELECTION');
      assert.equal(candidate.kind, 'CALL FUNCTION <var>');
      assert.equal(candidate.include_line, DYNAMIC_LINE);
      assert.equal(candidate.statement, 'CALL FUNCTION lv_name');
    });

    it('answers URIs and counts, no source text', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server);
      const text = JSON.stringify(answer);
      for (const { unit } of CODE_UNITS) {
        for (const line of unit.text.split('\n')) {
          assert.equal(text.includes(line.trim()), false, line);
        }
      }
      assert.ok(stringOf(answer.index_uri).startsWith('mcp-abap://resource/'));
    });

    it('calls the tools its header names, over its scope modes', async () => {
      const byPackage = new FixtureServer();
      await corpusOf(set, byPackage);
      const byRoot = new FixtureServer();
      await corpusOf(set, byRoot, {
        root: { type: 'PROG', name: 'ZROOT' },
        depth: 1,
      });
      // Its requests given, what its enhancements change by the SQL read.
      const byRootChecked = new FixtureServer();
      await corpusOf(set, byRootChecked, {
        root: { type: 'PROG', name: 'ZROOT' },
        ...DEVELOPMENT,
        depth: 1,
      });
      const byDevelopment = new FixtureServer();
      const { answer: development } = await developmentOn(set, byDevelopment);
      byDevelopment.calls.splice(0);
      await corpusOf(set, byDevelopment, {
        development: stringOf(development.development_uri),
      });
      const byTransport = new FixtureServer();
      await corpusOf(set, byTransport, { transport: TRANSPORT });
      const byObjects = new FixtureServer();
      const answer = await corpusOf(set, byObjects, {
        objects: [
          { type: 'CLAS', name: 'ZCL_FIX_A' },
          { type: 'PROG/P', name: 'ZFIX_P' },
        ],
      });
      assert.equal(answer.objects, 2);
      assert.ok(
        byObjects.described('CLAS ZCL_FIX_A / method RUN: full code') !==
          undefined,
      );
      const byInterface = new WorldServer([
        {
          type: 'INTF/OI',
          name: 'ZIF_FIX',
          sources: [{ text: 'INTERFACE zif_fix PUBLIC.\nENDINTERFACE.' }],
        },
      ]);
      await corpusOf(set, byInterface, {
        objects: [{ type: 'INTF', name: 'ZIF_FIX' }],
      });
      const calls = declared(set, 'corpus');
      const modes = [
        byInterface,
        byPackage,
        byObjects,
        byRoot,
        byRootChecked,
        byTransport,
        byDevelopment,
      ].map(toolsCalled);
      for (const used of modes) {
        for (const tool of used) assert.ok(calls.includes(tool), tool);
      }
      // Served only where many reads go together (analysisTogether.test.ts).
      const together = [
        'CreateReadEnvelope',
        'ExecuteReadEnvelope',
        'HandlerBatch',
      ];
      const byItself = (tool: string) => !together.includes(tool);
      assert.deepEqual(
        [...new Set(modes.flat())].filter(byItself).sort(),
        calls.filter(byItself),
      );
      // The object list reads no package's contents (compact lists them by
      // HandlerSearch package_tree).
      const sent = JSON.stringify(
        byObjects.calls.map((call) => [call.name, call.args]),
      );
      assert.equal(sent.includes('contents'), false);
      assert.equal(sent.includes('package_tree'), false);
    });
  });

  describe(`analysis/${set}/dependency-graph.js`, () => {
    it('writes the corpus’s dependency graph: ZCL_FIX_A → ZCL_FIX_B, no edge for a dynamic call', async () => {
      const server = new FixtureServer();
      const index = await indexOn(set, server);
      const answer = summaryOf(
        await runScript(codeOf(set, 'dependency-graph'), { index }, server),
      );
      const uri = stringOf(answer.graph_uri);
      assert.equal(
        server.resources.get(uri)?.description,
        `${CORPUS} / dependency graph`,
      );
      const graph = resourceJson(server, uri);
      assert.deepEqual(edgesOf(graph), ['CLAS ZCL_FIX_A → CLAS ZCL_FIX_B']);
      assert.equal(
        JSON.stringify(graph).toUpperCase().includes('LV_NAME'),
        false,
      );
      assert.deepEqual(toolsCalled(server), declared(set, 'dependency-graph'));
      assert.deepEqual(Object.keys(answer).sort(), [
        'edges',
        'gaps',
        'graph_uri',
        'next',
        'nodes',
        'not_in_edges',
        'overview_uri',
        'resources',
        'routes',
      ]);
      // The overview first, then the graph, each said in one line what it holds.
      assert.deepEqual(
        listOf(answer.resources).map((each) => objectOf(each).uri),
        [answer.overview_uri, answer.graph_uri],
      );
    });
  });

  describe(`analysis/${set}/call-graph.js`, () => {
    it('writes the corpus’s call graph: the PERFORM and the static method call', async () => {
      const server = new FixtureServer();
      const index = await indexOn(set, server);
      const answer = summaryOf(
        await runScript(codeOf(set, 'call-graph'), { index }, server),
      );
      const uri = stringOf(answer.graph_uri);
      assert.equal(
        server.resources.get(uri)?.description,
        `${CORPUS} / call graph`,
      );
      const graph = resourceJson(server, uri);
      const edges = edgesOf(graph);
      assert.ok(
        edges.includes(
          'PROG ZFIX_P / event START-OF-SELECTION → PROG ZFIX_P / form F1',
        ),
        JSON.stringify(edges),
      );
      assert.ok(
        edges.includes(
          'CLAS ZCL_FIX_A / method RUN → CLAS ZCL_FIX_B / method RUN',
        ),
        JSON.stringify(edges),
      );
      assert.equal(edges.length, 2, JSON.stringify(edges));
      assert.equal(
        JSON.stringify(graph).toUpperCase().includes('LV_NAME'),
        false,
      );
      assert.deepEqual(toolsCalled(server), declared(set, 'call-graph'));
      assert.equal(JSON.stringify(answer).includes('ENDMETHOD'), false);
      // The overview leads: each object with the URI of its slice, and the
      // slice of the called class holds the call to it.
      const overviewUri = stringOf(answer.overview_uri);
      assert.equal(objectOf(listOf(answer.resources)[0]).uri, overviewUri);
      const slices = listOf(resourceJson(server, overviewUri).objects).map(
        objectOf,
      );
      const called = slices.find((each) => each.object === 'CLAS ZCL_FIX_B');
      assert.deepEqual([called?.calls, called?.called_by], [0, 1]);
      const slice = resourceJson(server, stringOf(called?.uri));
      assert.deepEqual(
        listOf(slice.called_by).map((edge) => objectOf(edge).from),
        ['CLAS ZCL_FIX_A / method RUN'],
      );
    });
  });

  describe(`analysis/${set}: the session keys mcp.parallelCalls gives`, () => {
    for (const name of [
      'corpus',
      'dependency-graph',
      'call-graph',
      'excerpt',
      'where-used',
    ]) {
      it(`${name}: one key with a bound of 1; calls in flight together on distinct keys with a bound of 3`, async () => {
        /** The script's args, its corpus built first where it reads one. */
        const argsOn = async (server: FixtureServer): Promise<JsonObject> => {
          if (name === 'corpus') return { package: PACKAGE };
          const index = await indexOn(set, server);
          if (name === 'excerpt')
            return { index, take: [{ pattern: 'WRITE' }] };
          if (name === 'where-used') {
            return {
              targets: [
                { type: 'CLAS', name: 'ZCL_FIX_B' },
                { type: 'CLAS', name: 'ZCL_FIX_A' },
                { type: 'FUNC', name: 'Z_FM', group: 'ZFG' },
              ],
              depth: 1,
            };
          }
          return { index };
        };
        const one = new FixtureServer();
        await runScript(codeOf(set, name), await argsOn(one), one, 1);
        assert.ok(one.calls.length > 1);
        assert.deepEqual([...new Set(one.calls.map((c) => c.session))], [0]);

        const three = new FixtureServer();
        await runScript(codeOf(set, name), await argsOn(three), three, 3);
        assert.ok(
          three.calls.every((call) => call.session >= 0 && call.session < 3),
        );
        assert.ok(
          overlapOnDistinctKeys(three.calls),
          JSON.stringify(three.calls),
        );
      });
    }
  });
}

describe('the analysis catalog', () => {
  it('names call-graph and corpus nowhere under a view whose scripts cannot read resources, and keeps development', async () => {
    for (const served of [{}, { set: compactSet }]) {
      const full = await viewOf(served);
      // Scripts may not read resources: the graphs and the corpus (which
      // reads a development's resource) are hidden; development is not.
      const view = providerViewOf({
        setKind: full.setKind,
        registered: {
          model: [...full.modelTools.values()],
          // Compact's read is HandlerResource's action (2026-12-27): its
          // write stays, the read goes.
          script: [...full.scriptTools.values()]
            .filter((tool) => tool.name !== 'ReadResource')
            .map((tool) =>
              tool.name === 'HandlerResource' ? RESOURCE_WITHOUT_READ : tool,
            ),
        },
        may: full.may,
        ceiling: full.ceiling,
        sessionKeys: full.sessionKeys,
        nestingDepth: full.nestingDepth,
        systemKind: full.systemKind,
        codeRuns: full.codeRuns,
      });
      const provider = scriptLibraryProvider();
      const catalog = provider.read('mcp-abap://library/analysis', view);
      assert.ok(catalog !== undefined, 'the catalog is served');
      assert.ok(
        catalog.text.includes('mcp-abap://library/analysis/development.js'),
      );
      assert.equal(catalog.text.includes('call-graph'), false, catalog.text);
      assert.equal(catalog.text.includes('corpus.js'), false, catalog.text);
      assert.equal(catalog.entry.description.includes('call-graph'), false);
      assert.equal(
        provider.read('mcp-abap://library/analysis/call-graph.js', view),
        undefined,
      );
    }
  });
});

/**
 * Compact's `HandlerResource` with every action but `read`, as a server
 * that narrows it out builds it.
 */
const WITHOUT_READ = handlerResourceDefinition(
  RESOURCE_ACTIONS.filter((action) => action !== 'read'),
  { scopes: [SESSION_RESOURCE_SCOPE], providersOnly: false },
);
/** It as a view lists it: its JSON schema. */
const RESOURCE_WITHOUT_READ = {
  ...WITHOUT_READ,
  inputSchema: z.toJSONSchema(WITHOUT_READ.inputSchema),
};

/** The candidates a corpus listed, as `kind: statement`. */
function candidatesOf(server: FixtureServer, answer: JsonObject): string[] {
  const uri = stringOf(answer.candidates_uri);
  return listOf(resourceJson(server, uri).candidates)
    .map((candidate) => {
      const each = objectOf(candidate);
      return `${stringOf(each.kind)}: ${stringOf(each.statement)}`;
    })
    .sort();
}

/** The graph `name` writes for the corpus `index` on `server`. */
async function graphOf(
  set: SetName,
  name: string,
  server: FixtureServer,
  index: string,
): Promise<JsonObject> {
  const answer = summaryOf(
    await runScript(codeOf(set, name), { index }, server),
  );
  return resourceJson(server, stringOf(answer.graph_uri));
}

for (const set of SETS) {
  describe(`analysis/${set}: dynamic calls, chains, templates, types`, () => {
    it('lists each dynamic call as a candidate and makes none an edge; reads chain members, template expressions, and a SUBMIT as a program', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server, {
        objects: [
          { type: 'PROG', name: 'ZFIX_Q' },
          { type: 'CLAS', name: 'ZDEST' },
        ],
      });
      // A template's expression is in the statement once, as written.
      assert.deepEqual(candidatesOf(server, answer), [
        'CALL FUNCTION <var>: CALL FUNCTION lv_fm EXPORTING iv = |{ zcl_template=>value( ) }|',
        'CALL FUNCTION <var>: CALL FUNCTION lv_func',
        'CALL METHOD (…): CALL METHOD zcl_target=>(lv_method) EXPORTING iv_input = zcl_helper=>value( )',
        'PERFORM (…) IN PROGRAM: PERFORM f1 IN PROGRAM (lv_program) IF FOUND',
      ]);
      const index = stringOf(answer.index_uri);
      const callGraph = await graphOf(set, 'call-graph', server, index);
      const calls = edgesOf(callGraph);
      const start = 'PROG ZFIX_Q / event START-OF-SELECTION';
      // The static calls of a dynamic call's statement stay edges.
      assert.deepEqual(
        calls.sort(),
        [
          `${start} → ZCL_HELPER / method VALUE`,
          `${start} → ZCL_HIDDEN / method RUN`,
          `${start} → ZCL_TEMPLATE / method VALUE`,
          `${start} → function Z_STATIC`,
        ],
        JSON.stringify(calls),
      );
      // A chain member's call site is its own line.
      const chained = listOf(callGraph.edges)
        .map(objectOf)
        .find((edge) => edge.to === 'function Z_STATIC');
      assert.ok(chained !== undefined);
      assert.deepEqual(
        listOf(chained.sites).map((site) => objectOf(site).line),
        [Q_STATIC_LINE],
      );
      const uses = edgesOf(
        await graphOf(set, 'dependency-graph', server, index),
      );
      assert.deepEqual(
        uses.sort(),
        [
          'PROG ZFIX_Q → FUNC Z_STATIC',
          'PROG ZFIX_Q → PROG ZDEST',
          'PROG ZFIX_Q → ZCL_HELPER',
          'PROG ZFIX_Q → ZCL_HIDDEN',
          'PROG ZFIX_Q → ZCL_TEMPLATE',
        ],
        JSON.stringify(uses),
      );
    });
  });

  describe(`analysis/${set}: event blocks read across INCLUDEs`, () => {
    it('keeps each segment’s include and lines, and calls a part with a gap incomplete code, its gap and SAP’s error counted', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server, {
        objects: [{ type: 'PROG', name: 'ZFIX_R' }],
      });
      const whole = server.described(
        'PROG ZFIX_R / event START-OF-SELECTION: full code',
      );
      assert.ok(whole !== undefined);
      // Each line with its number in its include, the includes named at each change.
      assert.equal(
        whole.text,
        [
          '## ZFIX_R',
          '4: START-OF-SELECTION.',
          '5:   INCLUDE zfix_r_top.',
          '## ZFIX_R_TOP',
          "1:   WRITE 'top'.",
          '2:   SUBMIT (lv_report).',
        ].join('\n'),
      );
      assert.ok(
        server.described(
          'PROG ZFIX_R / event END-OF-SELECTION: incomplete code',
        ) !== undefined,
      );
      assert.equal(
        server.described('PROG ZFIX_R / event END-OF-SELECTION: full code'),
        undefined,
      );
      // The second: the plug-ins hooked into its include are not read.
      assert.equal(answer.gaps, 2);
      const index = resourceJson(server, stringOf(answer.index_uri));
      const [object] = listOf(index.objects).map(objectOf);
      assert.ok(object !== undefined);
      const units = listOf(
        resourceJson(server, stringOf(object.uri)).units,
      ).map(objectOf);
      const [start, end] = units;
      assert.ok(start !== undefined && end !== undefined);
      assert.deepEqual(start.segments, [
        { include: R_MAIN, first_line: 4, last_line: 5, unit_line: 1 },
        { include: R_TOP, first_line: 1, last_line: 2, unit_line: 3 },
      ]);
      assert.equal(start.complete, true);
      assert.equal(end.complete, false);
      const [gap] = listOf(index.gaps).map(objectOf);
      assert.ok(gap !== undefined);
      assert.equal(gap.code, 'ExceptionResourceNotFound');
      assert.equal(gap.include, R_MAIN);
      assert.equal(gap.line, 9);
      const [candidate] = listOf(
        resourceJson(server, stringOf(answer.candidates_uri)).candidates,
      ).map(objectOf);
      assert.ok(candidate !== undefined);
      assert.equal(candidate.statement, 'SUBMIT (lv_report)');
      assert.equal(candidate.line, 4);
      assert.equal(candidate.include, R_TOP);
      assert.equal(candidate.include_line, 2);
      for (const name of ['dependency-graph', 'call-graph']) {
        const graph = await graphOf(
          set,
          name,
          server,
          stringOf(answer.index_uri),
        );
        assert.deepEqual(graph.incomplete_units, [
          'PROG ZFIX_R / event END-OF-SELECTION',
        ]);
      }
    });
  });

  describe(`analysis/${set}: over the served outline and parts reads`, () => {
    it('reads the local methods GO (program) and HELP (class) as units, with their calls', async () => {
      // GO calls CALC; END-OF-SELECTION submits a program named as the local class LCL.
      const program = fixture('zprog.abap.txt')
        .replace("    WRITE 'go'.", '    PERFORM calc.')
        .replace("  WRITE 'one'.", '  SUBMIT lcl AND RETURN.');
      const helper = fixture('zcl_implementations.abap.txt').replace(
        '    RETURN.',
        '    zcl_target=>run( ).',
      );
      const server = new FixtureServer(
        world({
          texts: { [PROGRAM]: program, [CLASS_IMPLEMENTATIONS]: helper },
        }),
      );
      const answer = await corpusOf(set, server, {
        objects: [
          { type: 'PROG', name: 'ZPROG' },
          { type: 'CLAS', name: 'ZMCP_D1_276D_CL' },
        ],
      });
      const go = server.described('PROG ZPROG / method LCL=>GO: full code');
      assert.ok(go !== undefined, 'GO is a unit');
      assert.ok(go.text.includes('PERFORM calc.'), go.text);
      const help = server.described(
        'CLAS ZMCP_D1_276D_CL / method LCL_HELPER=>HELP: full code',
      );
      assert.ok(help !== undefined, 'HELP is a unit');
      // The plug-ins hooked into the includes of the program are not read.
      assert.equal(answer.gaps, 1);
      const index = stringOf(answer.index_uri);
      const calls = edgesOf(await graphOf(set, 'call-graph', server, index));
      for (const edge of [
        'PROG ZPROG / method LCL=>GO → PROG ZPROG / form CALC',
        'CLAS ZMCP_D1_276D_CL / method LCL_HELPER=>HELP → ZCL_TARGET / method RUN',
      ]) {
        assert.ok(calls.includes(edge), JSON.stringify(calls));
      }
      const uses = edgesOf(
        await graphOf(set, 'dependency-graph', server, index),
      );
      assert.ok(
        uses.includes('CLAS ZMCP_D1_276D_CL → ZCL_TARGET'),
        JSON.stringify(uses),
      );
      // A local class's name hides a class reference, not a program's.
      assert.ok(uses.includes('PROG ZPROG → PROG LCL'), JSON.stringify(uses));
    });
  });
}

/** The objects whose outline `server` was asked for, each time it was. */
function outlinesRead(server: FixtureServer): string[] {
  return server.calls
    .filter(
      (call) =>
        (call.name === 'GetObjectOutline' &&
          JSON.stringify(call.args).includes('"view":"parts"')) ||
        (call.name === 'HandlerRead' &&
          JSON.stringify(call.args).includes('"outline_view":"parts"')),
    )
    .map((call) => {
      const args = objectOf(call.args);
      return stringOf(args.object_name);
    })
    .sort();
}

/** The development of the root walk's tests: its request given. */
const DEVELOPMENT = { transports: [DEVELOPMENT_TRANSPORT] };

/** The index entry of `name` in the corpus `answer` wrote on `server`. */
function entryOf(
  server: FixtureServer,
  answer: JsonObject,
  name: string,
): JsonObject {
  const index = resourceJson(server, stringOf(answer.index_uri));
  const entry = listOf(index.objects)
    .map(objectOf)
    .find((each) => each.object_name === name);
  assert.ok(entry !== undefined, `${name} is in the index`);
  return entry;
}

for (const set of SETS) {
  describe(`analysis/${set}/corpus.js from a root`, () => {
    it('depth 1 reads the root and its direct targets only: the FM’s group, the PERFORM’s and the SUBMIT’s programs, the logical database', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server, {
        root: { type: 'PROG', name: 'ZROOT' },
        ...DEVELOPMENT,
        depth: 1,
      });
      assert.deepEqual(outlinesRead(server), [
        'SAPDBZLDB',
        // The class of a BAdI implementation the development holds.
        'ZCL_FIX_B',
        'ZFG',
        'ZOTHER',
        'ZROOT',
        'ZSUB',
      ]);
      assert.equal(answer.by_depth, undefined);
      assert.deepEqual(
        resourceJson(server, stringOf(answer.index_uri)).by_depth,
        [
          { depth: 0, objects: 1, units: 3, boundary: 0 },
          { depth: 1, objects: 4, units: 8, boundary: 1 },
        ],
      );
      // The walk's five, and what the development changes: the modified
      // include, and the enhancements of its requests and packages; and the
      // plug-in of others in the logical database, read whole, and the class
      // of the BAdI implementation.
      assert.equal(answer.objects, 12);
      const fg = entryOf(server, answer, 'ZFG');
      assert.equal(fg.depth, 1);
      assert.deepEqual(fg.via, {
        from: 'PROG/P ZROOT',
        kind: 'function',
        name: 'Z_FM',
      });
      // The root's package, then the names of one hop, then the packages of
      // the hop still unknown: one batch call each on core, one search per
      // name on compact.
      const named = server.calls.filter(
        (call) =>
          call.name === 'DescribeByList' ||
          call.name === 'SearchObject' ||
          (call.name === 'HandlerSearch' &&
            objectOf(call.args).action === 'search_object'),
      );
      const namesOf = (args: JsonValue): string[] =>
        listOf(objectOf(args).objects)
          .map((each) => stringOf(objectOf(each).name))
          .sort();
      if (set === 'core') {
        assert.deepEqual(
          named.map((call) => namesOf(call.args)),
          [
            ['ZROOT'],
            ['ZCL_NOWHERE', 'Z_FM'],
            ['SAPDBZLDB', 'ZOTHER', 'ZSUB'],
            // Every package still unknown, in one batch; not that of a
            // plug-in of others.
            // The package list tells no kind of its enhancements: the search does.
            ['ZENH_BADI', 'ZENH_HOOK', 'ZENH_PKG'],
            ['RSTD_INC', 'ZCL_FIX_B', 'ZENH_LDB'],
          ],
        );
      } else {
        const searched = named.map((call) =>
          stringOf(objectOf(call.args).query),
        );
        assert.deepEqual(searched.sort(), [
          'RSTD_INC',
          'SAPDBZLDB',
          'ZCL_FIX_B',
          'ZCL_NOWHERE',
          'ZENH_BADI',
          'ZENH_HOOK',
          'ZENH_LDB',
          'ZENH_PKG',
          'ZOTHER',
          'ZROOT',
          'ZSUB',
          'Z_FM',
        ]);
      }
      const index = resourceJson(server, stringOf(answer.index_uri));
      assert.ok(JSON.stringify(index.not_followed).includes('ZCL_NOWHERE'));
    });

    it('marks the edge of the development in the index: inside, or one step outside', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server, {
        root: { type: 'PROG', name: 'ZROOT' },
        ...DEVELOPMENT,
        depth: 1,
      });
      const flags = (name: string) => {
        const entry = entryOf(server, answer, name);
        return [entry.in_development, entry.boundary];
      };
      assert.deepEqual(flags('ZROOT'), [true, false]);
      assert.deepEqual(flags('ZFG'), [true, false]);
      assert.deepEqual(flags('ZSUB'), [true, false]);
      // Another package, in the namespace but in none of the requests.
      assert.deepEqual(flags('ZOTHER'), [false, true]);
      // A standard package, but the root's logical database: read whole with
      // the root (its units are resources), and still not the development's.
      assert.deepEqual(flags('SAPDBZLDB'), [false, false]);
      assert.ok(
        server.described('PROG SAPDBZLDB / form PUT_PERNR: full code') !==
          undefined,
      );
      const index = resourceJson(server, stringOf(answer.index_uri));
      assert.deepEqual(objectOf(index.development).packages, [
        'ZFIX_MAIN',
        'ZFIX_PKG',
        'ZFIX_SUB',
      ]);
      // One step outside: the outline alone, no unit.
      assert.ok(
        server.described(
          'PROG ZOTHER / object ZOTHER: outline, outside the development',
        ) !== undefined,
      );
      assert.equal(
        [...server.resources.values()].some((each) =>
          each.description?.startsWith('PROG ZOTHER / form'),
        ),
        false,
      );
    });

    it('a standard root has no development of its own: the root, its logical database and what the root calls read whole; what the called objects call is not read', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server, {
        root: { type: 'PROG', name: 'RSTDROOT' },
        transports: [],
      });
      const index = resourceJson(server, stringOf(answer.index_uri));
      // No package is the development: its own package's RSTDSIB is outside
      // it, read whole because the root calls it.
      assert.deepEqual(objectOf(index.development).packages, []);
      const flags = (name: string) => {
        const entry = entryOf(server, answer, name);
        return [entry.depth, entry.in_development, entry.boundary];
      };
      assert.deepEqual(flags('RSTDROOT'), [0, true, false]);
      assert.deepEqual(flags('SAPDBZLDB'), [1, false, false]);
      assert.deepEqual(flags('ZFG'), [1, false, false]);
      assert.deepEqual(flags('RSTDSIB'), [1, false, false]);
      assert.ok(
        server.described('FUGR ZFG / function Z_FM: full code') !== undefined,
      );
      assert.ok(
        server.described('PROG RSTDSIB / form F: full code') !== undefined,
      );
      // RSTDSIB is not followed: ZSUB, which it submits, is never reached.
      assert.deepEqual(
        listOf(index.objects)
          .map(objectOf)
          .map((entry) => entry.object_name)
          .sort(),
        ['RSTDROOT', 'RSTDSIB', 'SAPDBZLDB', 'ZENH_FOREIGN', 'ZENH_LDB', 'ZFG'],
      );
      assert.deepEqual(index.by_depth, [
        { depth: 0, objects: 1, units: 2, boundary: 0 },
        { depth: 1, objects: 3, units: 8, boundary: 0 },
      ]);
      // The overview names each by its role.
      const overview = resourceJson(server, stringOf(answer.overview_uri));
      assert.deepEqual(
        listOf(overview.objects)
          .map(objectOf)
          .map((entry) => [entry.role, entry.object])
          .sort(),
        [
          // What hooks into the code read whole, of no development here.
          ['foreign-enhancement', 'ENHO/XHH ZENH_FOREIGN'],
          ['foreign-enhancement', 'ENHO/XHH ZENH_LDB'],
          ['function group called', 'FUGR/F ZFG'],
          ['logical database', 'PROG/P SAPDBZLDB'],
          ['program called', 'PROG/P RSTDSIB'],
          ['root', 'PROG/P RSTDROOT'],
        ],
      );
      const zfg = listOf(overview.objects)
        .map(objectOf)
        .find((entry) => entry.object === 'FUGR/F ZFG');
      assert.equal(zfg?.holds, '3 units, from RSTDROOT by function Z_FM');
      assert.equal(zfg?.uri, entryOf(server, answer, 'ZFG').uri);
    });

    it('walks the development to its closure, and one step outside it: a request’s object in the namespace is inside, a standard one locked with it is not', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server, {
        root: { type: 'PROG', name: 'ZROOT' },
        ...DEVELOPMENT,
      });
      const read = outlinesRead(server);
      assert.deepEqual(read, [...new Set(read)], 'each object read once');
      assert.deepEqual(read, [
        'CL_STD_X',
        'SAPDBZLDB',
        'ZCL_DEEP',
        'ZCL_DEEPER',
        'ZCL_FIX_B',
        'ZCL_X',
        'ZFG',
        'ZMISSING',
        'ZOTHER',
        'ZROOT',
        'ZSUB',
      ]);
      assert.equal(answer.by_depth, undefined);
      assert.deepEqual(
        resourceJson(server, stringOf(answer.index_uri)).by_depth,
        [
          { depth: 0, objects: 1, units: 3, boundary: 0 },
          { depth: 1, objects: 4, units: 8, boundary: 1 },
          { depth: 2, objects: 1, units: 2, boundary: 0 },
          { depth: 3, objects: 2, units: 2, boundary: 1 },
          { depth: 4, objects: 1, units: 0, boundary: 1 },
        ],
      );
      // In a request of the development and in its namespace: inside.
      const deep = entryOf(server, answer, 'ZCL_DEEP');
      assert.deepEqual([deep.in_development, deep.boundary], [true, false]);
      // In the same request, but standard: one step outside, not followed.
      const standard = entryOf(server, answer, 'CL_STD_X');
      assert.deepEqual(
        [standard.in_development, standard.boundary],
        [false, true],
      );
      assert.equal(read.includes('CL_STD_Y'), false);
    });

    it('depth 2 also reaches ZCL_X, not ZCL_DEEP; reads nothing twice; a missing object is a gap, and the walk goes on', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server, {
        root: { type: 'PROG', name: 'ZROOT' },
        ...DEVELOPMENT,
        depth: 2,
      });
      const read = outlinesRead(server);
      assert.deepEqual(read, [...new Set(read)], 'each object read once');
      assert.deepEqual(read, [
        'SAPDBZLDB',
        'ZCL_FIX_B',
        'ZCL_X',
        'ZFG',
        'ZMISSING',
        'ZOTHER',
        'ZROOT',
        'ZSUB',
      ]);
      assert.equal(answer.by_depth, undefined);
      assert.deepEqual(
        resourceJson(server, stringOf(answer.index_uri)).by_depth,
        [
          { depth: 0, objects: 1, units: 3, boundary: 0 },
          { depth: 1, objects: 4, units: 8, boundary: 1 },
          { depth: 2, objects: 1, units: 2, boundary: 0 },
        ],
      );
      // The development's enhancements no hook read answered are gaps too.
      // So are the plug-ins hooked into the includes of an object.
      assert.equal(answer.gaps, 3);
      const index = resourceJson(server, stringOf(answer.index_uri));
      const [gap] = listOf(index.gaps).map(objectOf);
      assert.ok(gap !== undefined);
      assert.equal(gap.object_name, 'ZMISSING');
      assert.equal(gap.code, 'read_failed');
      // The graphs built from the index cover the whole walk; what lies one
      // step outside the development is a boundary node.
      const graph = await graphOf(
        set,
        'call-graph',
        server,
        stringOf(answer.index_uri),
      );
      const calls = edgesOf(graph);
      for (const edge of [
        // The report's GET event, fed by its logical database's PUT form.
        'PROG ZROOT / event GET PERNR → PROG SAPDBZLDB / form PUT_PERNR',
        'PROG ZROOT / event START-OF-SELECTION → FUGR ZFG / function Z_FM',
        'PROG ZROOT / event START-OF-SELECTION → PROG ZOTHER / form F',
        'PROG ZSUB / event START-OF-SELECTION → CLAS ZCL_X / method RUN',
      ]) {
        assert.ok(calls.includes(edge), JSON.stringify(calls));
      }
      const boundary = listOf(graph.nodes)
        .map(objectOf)
        .filter((node) => node.boundary === true)
        .map((node) => stringOf(node.id))
        .sort();
      // The root's logical database is read whole with it: no boundary node.
      assert.deepEqual(boundary, ['PROG ZOTHER / form F']);
      const uses = listOf(
        (
          await graphOf(
            set,
            'dependency-graph',
            server,
            stringOf(answer.index_uri),
          )
        ).nodes,
      )
        .map(objectOf)
        .find((node) => node.id === 'PROG ZOTHER');
      assert.ok(uses !== undefined);
      assert.deepEqual([uses.in_development, uses.boundary], [false, true]);
    });

    it('derives the development from the root: its main package, its namespace, the requests of its version history', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server, {
        root: { type: 'PROG', name: 'ZROOT' },
      });
      const deep = entryOf(server, answer, 'ZCL_DEEP');
      const index = resourceJson(server, stringOf(answer.index_uri));
      const development = objectOf(index.development);
      assert.equal(development.namespace, 'Z');
      assert.deepEqual(development.transports, [DEVELOPMENT_TRANSPORT]);
      assert.deepEqual([deep.in_development, deep.boundary], [true, false]);
      // The two other scripts that work a development out make the same one of it.
      const others: readonly (readonly [string, JsonObject, string])[] = [
        [
          'development',
          { root: { type: 'PROG', name: 'ZROOT' } },
          'development_uri',
        ],
        [
          'where-used',
          { targets: [{ type: 'PROG', name: 'ZROOT' }], depth: 1 },
          'graph_uri',
        ],
      ];
      for (const [name, args, uri] of others) {
        const other = new FixtureServer();
        const made = summaryOf(await runScript(codeOf(set, name), args, other));
        const held = objectOf(
          resourceJson(other, stringOf(made[uri])).development,
        );
        assert.deepEqual(held, development, name);
      }
    });

    it('follows no dynamic call: they stay candidates', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server, {
        root: { type: 'PROG', name: 'ZROOT' },
        ...DEVELOPMENT,
      });
      // What was read or searched: the writes carry the code, its variables among it.
      const asked = JSON.stringify(
        server.calls
          .filter((call) => !isStoreCall(call.name, call.args, 'write'))
          .map((call) => call.args),
      );
      assert.equal(asked.toUpperCase().includes('LV_DYNAMIC'), false);
      assert.equal(asked.toUpperCase().includes('LV_REPORT'), false);
      assert.deepEqual(candidatesOf(server, answer), [
        'CALL FUNCTION <var>: CALL FUNCTION lv_dynamic',
        'SUBMIT (…): SUBMIT (lv_report)',
      ]);
    });
  });
}

for (const set of SETS) {
  describe(`analysis/${set}/corpus.js: a transport, packages and hops, declarations`, () => {
    it('reads a transport’s objects as the corpus: a class for a method, a group for a function module', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server, { transport: TRANSPORT });
      assert.deepEqual(outlinesRead(server), ['ZCL_FIX_A', 'ZFG', 'ZFIX_P']);
      const index = resourceJson(server, stringOf(answer.index_uri));
      assert.equal(
        server.resources.get(stringOf(answer.index_uri))?.description,
        `TRANSPORT ${TRANSPORT} / corpus index`,
      );
      const notRead = JSON.stringify(index.unread);
      assert.ok(notRead.includes('ZFIX_T'), notRead);
      assert.ok(notRead.includes('ZFIX_P_TOP'), notRead);
    });

    it('gives every object of the index its hop and its package', async () => {
      for (const args of [
        { transport: TRANSPORT },
        { objects: [{ type: 'CLAS', name: 'ZCL_FIX_A' }] },
        { package: PACKAGE },
        {
          root: { type: 'PROG', name: 'ZROOT' },
          ...DEVELOPMENT,
          depth: 1,
        },
      ]) {
        const server = new FixtureServer();
        const answer = await corpusOf(set, server, args);
        const index = resourceJson(server, stringOf(answer.index_uri));
        for (const entry of listOf(index.objects).map(objectOf)) {
          // The package of a plug-in of others is not looked up.
          if (entry.in_development === false && entry.kind === 'enhancement') {
            assert.equal(entry.package, null);
            continue;
          }
          assert.equal(typeof entry.package, 'string', JSON.stringify(entry));
          assert.notEqual(entry.package, '', JSON.stringify(entry));
          // No hop led to the class of a BAdI implementation.
          if (entry.kind === undefined && entry.object_name !== 'ZCL_FIX_B') {
            assert.equal(typeof entry.depth, 'number', JSON.stringify(entry));
          }
        }
      }
    });

    it('writes a function group’s TOP include as its declarations unit', async () => {
      const server = new FixtureServer();
      await corpusOf(set, server, { objects: [{ type: 'FUGR', name: 'ZFG' }] });
      const declarations = server.described(
        'FUGR ZFG / declarations LZFGTOP: full code',
      );
      assert.ok(declarations !== undefined);
      assert.equal(bareText(declarations.text), TOP_TEXT);
    });
  });
}

for (const set of SETS) {
  describe(`analysis/${set}/excerpt.js`, () => {
    /** The excerpts `take` gives over the corpus of `args`, and the tools the excerpt called. */
    async function excerpts(
      args: JsonObject,
      take: JsonValue[],
    ): Promise<{
      excerpts: JsonObject[];
      tools: string[];
      answer: JsonObject;
    }> {
      const server = new FixtureServer();
      const index = stringOf((await corpusOf(set, server, args)).index_uri);
      server.calls.splice(0);
      const answer = summaryOf(
        await runScript(codeOf(set, 'excerpt'), { index, take }, server),
      );
      const stored = server.resources.get(stringOf(answer.excerpts_uri));
      assert.ok(stored !== undefined);
      assert.equal(stored.description?.endsWith(' / excerpts'), true);
      return {
        excerpts: listOf(objectOf(JSON.parse(stored.text)).excerpts).map(
          objectOf,
        ),
        tools: toolsCalled(server),
        answer,
      };
    }

    /** An excerpt's lines as `include:line text`. */
    function linesOf(excerpt: JsonObject | undefined): string[] {
      assert.ok(excerpt !== undefined);
      return listOf(excerpt.lines).map((line) => {
        const each = objectOf(line);
        return `${stringOf(each.include)}:${String(each.include_line)} ${stringOf(each.text)}`;
      });
    }

    it('format lines: plain text, `# <unit>`, the include named once where it changes, then `<line>: <text>`; data in the same form', async () => {
      const server = new FixtureServer();
      const index = stringOf(
        (
          await corpusOf(set, server, {
            objects: [{ type: 'PROG', name: 'ZFIX_R' }],
          })
        ).index_uri,
      );
      const result = await runScript(
        codeOf(set, 'excerpt'),
        {
          index,
          format: 'lines',
          take: [
            {
              unit: 'PROG ZFIX_R / event START-OF-SELECTION',
              from: 3,
              to: 4,
            },
          ],
        },
        server,
      );
      const answer = summaryOf(result);
      const stored = server.resources.get(stringOf(answer.excerpts_uri));
      assert.equal(stored?.mimeType, 'text/plain');
      assert.equal(
        stored?.text,
        [
          '# PROG ZFIX_R / event START-OF-SELECTION',
          '## ZFIX_R_TOP',
          "1:   WRITE 'top'.",
          '2:   SUBMIT (lv_report).',
        ].join('\n'),
      );
      assert.deepEqual(objectOf(objectOf(result).data).excerpts, [
        {
          unit: 'PROG ZFIX_R / event START-OF-SELECTION',
          lines: [
            '## ZFIX_R_TOP',
            "1:   WRITE 'top'.",
            '2:   SUBMIT (lv_report).',
          ],
        },
      ]);
    });

    it('takes a unit’s lines by range, each mapped to its include and line through the segments', async () => {
      const {
        excerpts: found,
        tools,
        answer,
      } = await excerpts({ objects: [{ type: 'PROG', name: 'ZFIX_R' }] }, [
        { unit: 'PROG ZFIX_R / event START-OF-SELECTION', from: 3, to: 4 },
      ]);
      assert.deepEqual(linesOf(found[0]), [
        `${R_TOP}:1   WRITE 'top'.`,
        `${R_TOP}:2   SUBMIT (lv_report).`,
      ]);
      // Corpus resources alone: nothing read from SAP again.
      assert.deepEqual(
        tools,
        set === 'compact'
          ? ['HandlerResource']
          : ['ReadResource', 'WriteResource'],
      );
      assert.deepEqual(Object.keys(answer).sort(), [
        'excerpts',
        'excerpts_uri',
        'lines',
        'next',
        'resources',
        'routes',
      ]);
      assert.deepEqual(listOf(answer.next), [
        {
          read: answer.excerpts_uri,
          for: 'the lines taken, to quote with their include and line',
        },
      ]);
    });

    it('takes an include’s lines by its own line numbers', async () => {
      const { excerpts: found } = await excerpts(
        { objects: [{ type: 'PROG', name: 'ZFIX_R' }] },
        [{ include: 'ZFIX_R_TOP', from: 2, to: 2 }],
      );
      assert.deepEqual(linesOf(found[0]), [`${R_TOP}:2   SUBMIT (lv_report).`]);
    });

    /**
     * The excerpts of `take` over a corpus of one unit `id` whose code is
     * `code`, stored as the corpus stores it — the index, the object's
     * resource with the unit and its segment, the unit's numbered code —
     * on a fresh server: what the excerpt reads, and nothing else.
     */
    async function storedExcerpts(
      units: readonly { id: string; code: readonly string[] }[],
      take: JsonValue[],
    ): Promise<JsonObject[]> {
      const server = new FixtureServer();
      const put = (uri: string, text: string) =>
        server.resources.set(uri, {
          uri,
          text,
          description: undefined,
          mimeType: undefined,
        });
      const include = '/sap/bc/adt/programs/includes/zfix_stmt/source/main';
      units.forEach((unit, at) => {
        put(
          `mcp-abap://resource/unit${at}`,
          unit.code.map((line, n) => `${n + 1}: ${line}`).join('\n'),
        );
      });
      put(
        'mcp-abap://resource/object',
        JSON.stringify({
          units: units.map((unit, at) => ({
            unit: unit.id,
            uri: `mcp-abap://resource/unit${at}`,
            segments: [
              {
                include,
                unit_line: 1,
                first_line: 10,
                last_line: 9 + unit.code.length,
              },
            ],
          })),
        }),
      );
      put(
        'mcp-abap://resource/index',
        JSON.stringify({
          corpus: 'stored',
          objects: [{ uri: 'mcp-abap://resource/object' }],
        }),
      );
      const answer = summaryOf(
        await runScript(
          codeOf(set, 'excerpt'),
          { index: 'mcp-abap://resource/index', take },
          server,
        ),
      );
      const stored = server.resources.get(stringOf(answer.excerpts_uri));
      assert.ok(stored !== undefined);
      return listOf(objectOf(JSON.parse(stored.text)).excerpts).map(objectOf);
    }

    /** An excerpt's lines as `<include line> <text>`. */
    function numbered(excerpt: JsonObject | undefined): string[] {
      assert.ok(excerpt !== undefined);
      return listOf(excerpt.lines).map((line) => {
        const each = objectOf(line);
        return `${String(each.include_line)} ${stringOf(each.text)}`;
      });
    }

    const SCREEN = [
      'REPORT zfix_stmt.',
      '* the version',
      'PARAMETERS: bilavers LIKE t011t-versn MEMORY ID bil',
      '            OBLIGATORY.',
      "WRITE 'a'. CALL FUNCTION 'Z_FM'",
      "  EXPORTING iv = 'x.y'. \" a comment.",
      'DATA: a TYPE i,',
      '      b TYPE i.',
    ];

    it('a line a text was found on comes with its whole statement, to its full stop', async () => {
      const found = await storedExcerpts(
        [{ id: 'PROG ZFIX_STMT / declarations ZFIX_STMT', code: SCREEN }],
        [{ pattern: 'bilavers' }],
      );
      assert.deepEqual(numbered(found[0]), [
        '12 PARAMETERS: bilavers LIKE t011t-versn MEMORY ID bil',
        '13             OBLIGATORY.',
      ]);
    });

    it('a statement begun after another’s full stop on the same line, a stop in a literal or a comment not its end', async () => {
      const found = await storedExcerpts(
        [{ id: 'PROG ZFIX_STMT / declarations ZFIX_STMT', code: SCREEN }],
        [{ pattern: 'EXPORTING' }, { pattern: 'b TYPE' }],
      );
      assert.deepEqual(numbered(found[0]), [
        "14 WRITE 'a'. CALL FUNCTION 'Z_FM'",
        "15   EXPORTING iv = 'x.y'. \" a comment.",
      ]);
      // A chained statement: from its first line, the comment line before
      // it and the statement before that left out.
      assert.deepEqual(numbered(found[1]), [
        '16 DATA: a TYPE i,',
        '17       b TYPE i.',
      ]);
    });

    it('takes a unit by its part’s name alone, where one unit has it', async () => {
      const found = await storedExcerpts(
        [
          {
            id: 'FUGR BSPL / function BSPL_GRID_CREATE',
            code: ['FUNCTION bspl_grid_create.', 'ENDFUNCTION.'],
          },
          {
            id: 'FUGR BSPL / function BSPL_LIST_CREATE',
            code: ['FUNCTION bspl_list_create.', 'ENDFUNCTION.'],
          },
        ],
        [{ unit: 'BSPL_GRID_CREATE' }, { unit: 'function bspl_list_create' }],
      );
      assert.deepEqual(
        found.map((each) => each.unit),
        [
          'FUGR BSPL / function BSPL_GRID_CREATE',
          'FUGR BSPL / function BSPL_LIST_CREATE',
        ],
      );
    });

    it('refuses a part’s name several units share, naming their ids', async () => {
      await assert.rejects(
        storedExcerpts(
          [
            { id: 'CLAS ZCL_A / method RUN', code: ['METHOD run.'] },
            { id: 'CLAS ZCL_B / method RUN', code: ['METHOD run.'] },
          ],
          [{ unit: 'RUN' }],
        ),
        (error: unknown) =>
          String(error).includes(
            'RUN: 2 units of the corpus have this name; give one of their ids: CLAS ZCL_A / method RUN; CLAS ZCL_B / method RUN',
          ),
      );
    });

    it('with a text and no unit, searches every unit of the corpus', async () => {
      const { excerpts: found } = await excerpts({ package: PACKAGE }, [
        { pattern: 'ZCL_FIX_B=>' },
      ]);
      assert.equal(found.length, 1);
      assert.equal(found[0]?.unit, 'CLAS ZCL_FIX_A / method RUN');
      assert.deepEqual(linesOf(found[0]), [
        '/sap/bc/adt/oo/classes/zcl_fix_a/source/main:10     zcl_fix_b=>run( ).',
      ]);
    });
  });
}

for (const set of SETS) {
  describe(`analysis/${set}/where-used.js`, () => {
    /** The reverse graph of `args` on `server`, and the answer. */
    async function impactOf(
      server: FixtureServer,
      args: JsonObject,
    ): Promise<{ graph: JsonObject; answer: JsonObject; description: string }> {
      const answer = summaryOf(
        await runScript(codeOf(set, 'where-used'), args, server),
      );
      const uri = stringOf(answer.graph_uri);
      return {
        graph: resourceJson(server, uri),
        answer,
        description: server.resources.get(uri)?.description ?? '',
      };
    }

    /** A graph's edges as `target ← user include:line statement`. */
    function usesOf(graph: JsonObject): string[] {
      return listOf(graph.edges).map((edge) => {
        const each = objectOf(edge);
        return `${stringOf(each.target)} ← ${stringOf(each.user)} ${String(each.include)}:${String(each.line)} ${String(each.statement)}`;
      });
    }

    /** The where-used calls of `server` for a list, not for lines: one per group. */
    function batchCalls(server: FixtureServer): JsonObject[] {
      return server.calls
        .filter(
          (call) =>
            (call.name === 'GetWhereUsed' || call.name === 'HandlerSearch') &&
            objectOf(call.args).object_identifiers === undefined &&
            objectOf(call.args).action !== 'search_object',
        )
        .map((call) => objectOf(call.args));
    }

    it('follows the users inside the development to the closure; a user outside it is shown with its call site, its own users not searched', async () => {
      const server = new FixtureServer();
      const { graph, answer, description } = await impactOf(server, {
        targets: [{ type: 'CLAS', name: 'ZCL_FIX_B' }],
      });
      assert.equal(description, 'CLAS ZCL_FIX_B / reverse dependency graph');
      assert.deepEqual(usesOf(graph), [
        'CLAS/OC ZCL_FIX_B ← CLAS/OC ZCL_FIX_A /sap/bc/adt/oo/classes/zcl_fix_a/source/main:10 zcl_fix_b=>run( ).',
        'CLAS/OC ZCL_FIX_A ← PROG/P ZUSE_A /sap/bc/adt/programs/programs/zuse_a/source/main:4 zcl_fix_a=>run( ).',
      ]);
      assert.deepEqual(
        listOf(graph.edges).map((edge) => objectOf(edge).package),
        [PACKAGE, 'ZEXT_PKG'],
      );
      assert.deepEqual(
        listOf(graph.nodes)
          .map(objectOf)
          .map((node) => [node.id, node.in_development, node.boundary]),
        [
          ['CLAS/OC ZCL_FIX_B', true, false],
          ['CLAS/OC ZCL_FIX_A', true, false],
          ['PROG/P ZUSE_A', false, true],
        ],
      );
      // ZUSE_A's own users are never asked for.
      assert.equal(
        JSON.stringify(server.calls.map((call) => call.args)).includes(
          'ZUSE_TOP',
        ),
        false,
      );
      assert.equal(answer.by_depth, undefined);
      assert.deepEqual(graph.by_depth, [
        { depth: 1, targets: 1, users: 1 },
        { depth: 2, targets: 1, users: 1 },
      ]);
      assert.equal(answer.boundary, 1);
    });

    it('stops at depth', async () => {
      const server = new FixtureServer();
      const { graph } = await impactOf(server, {
        targets: [{ type: 'CLAS', name: 'ZCL_FIX_B' }],
        depth: 1,
      });
      assert.equal(listOf(graph.edges).length, 1);
    });

    it('asks for a function module as GROUP|FM at once, never by its plain name', async () => {
      const server = new FixtureServer();
      const { graph } = await impactOf(server, {
        targets: [{ type: 'FUNC', name: 'Z_FM' }],
        depth: 1,
      });
      const [first] = batchCalls(server);
      assert.ok(first !== undefined);
      assert.deepEqual(listOf(first.objects).map(heldNameOf), ['ZFG|Z_FM']);
      // No where-used call names the module without its group.
      assert.equal(
        server.calls.some(
          (call) =>
            (call.name === 'GetWhereUsed' ||
              (call.name === 'HandlerSearch' &&
                objectOf(call.args).action === 'where_used')) &&
            [call.args, ...listedOrNone(objectOf(call.args).objects)].some(
              (each) =>
                typeof objectOf(each).object_name === 'string' &&
                heldNameOf(each) === 'Z_FM',
            ),
        ),
        false,
      );
      assert.deepEqual(usesOf(graph), [
        "FUGR/FF ZFG|Z_FM ← PROG/P ZROOT /sap/bc/adt/programs/programs/zroot/source/main:4 CALL FUNCTION 'Z_FM'.",
      ]);
    });

    it('takes a corpus’s objects as the targets, each in a where-used group of its own with sixteen keys', async () => {
      const server = new FixtureServer();
      const index = await indexOn(set, server);
      const { graph, description } = await impactOf(server, {
        index,
        depth: 1,
      });
      assert.equal(description, `${CORPUS} / reverse dependency graph`);
      // Three targets, sixteen keys: three groups of one.
      const batches = batchCalls(server);
      assert.deepEqual(
        batches.map((batch) => listOf(batch.objects).length),
        [1, 1, 1],
      );
      assert.deepEqual(
        batches
          .flatMap((batch) => listOf(batch.objects))
          .map((each) => stringOf(objectOf(each).object_name))
          .sort(),
        ['ZCL_FIX_A', 'ZCL_FIX_B', 'ZFIX_P'],
      );
      assert.equal(listOf(graph.edges).length, 2);
      for (const tool of toolsCalled(server)) {
        assert.ok(declared(set, 'where-used').includes(tool), tool);
      }
    });

    it('takes only the corpus’s development: a standard object read to explain it is no target', async () => {
      const server = new FixtureServer();
      const corpus = await corpusOf(set, server, {
        root: { type: 'PROG', name: 'RSTDROOT' },
        transports: [],
      });
      const before = batchCalls(server).length;
      await impactOf(server, { index: stringOf(corpus.index_uri), depth: 1 });
      const targets = batchCalls(server)
        .slice(before)
        .flatMap((batch) => listOf(batch.objects))
        .map((each) => stringOf(objectOf(each).object_name))
        .sort();
      // The root alone: ZFG, RSTDSIB and the logical database, read whole to
      // explain it, are standard objects it calls.
      assert.deepEqual(targets, ['RSTDROOT']);
    });

    /** Five targets of the fixture, in the order given. */
    const FIVE: JsonObject = {
      targets: [
        { type: 'CLAS', name: 'ZCL_FIX_B' },
        { type: 'CLAS', name: 'ZCL_FIX_A' },
        { type: 'PROG', name: 'ZFIX_P' },
        { type: 'FUNC', name: 'Z_FM', group: 'ZFG' },
        { type: 'PROG', name: 'ZROOT' },
      ],
      depth: 1,
    };

    /** The hop's where-used calls: each group's targets, its key, in the order sent. */
    function groupsOf(server: FixtureServer): [string[], number][] {
      return server.calls
        .filter(hopWhereUsed)
        .map((call) => [
          listOf(objectOf(call.args).objects).map(heldNameOf),
          call.session,
        ]);
    }

    it('asks where-used for a hop’s targets in balanced groups of neighbours, one call per key, side by side, a function module alone', async () => {
      for (const [bound, expected] of [
        [
          2,
          [
            [['ZCL_FIX_B', 'ZCL_FIX_A'], 0],
            [['ZFIX_P', 'ZROOT'], 1],
            [['ZFG|Z_FM'], 0],
          ],
        ],
        [
          3,
          [
            [['ZCL_FIX_B', 'ZCL_FIX_A'], 0],
            [['ZFIX_P'], 1],
            [['ZROOT'], 2],
            [['ZFG|Z_FM'], 0],
          ],
        ],
        [
          16,
          [
            [['ZCL_FIX_B'], 0],
            [['ZCL_FIX_A'], 1],
            [['ZFIX_P'], 2],
            [['ZROOT'], 3],
            [['ZFG|Z_FM'], 4],
          ],
        ],
        [
          1,
          [
            [['ZCL_FIX_B', 'ZCL_FIX_A', 'ZFIX_P', 'ZROOT'], 0],
            [['ZFG|Z_FM'], 0],
          ],
        ],
      ] as const) {
        const server = new FixtureServer();
        await runScript(codeOf(set, 'where-used'), FIVE, server, bound);
        assert.deepEqual(groupsOf(server), expected, `bound ${bound}`);
        if (bound > 1) {
          assert.ok(
            inFlightTogether(server.calls, hopWhereUsed, hopWhereUsed),
            `bound ${bound}: the groups' calls are in flight together`,
          );
        }
      }
    });

    it('answers with groups the graph one call answers: nodes, edges, gaps and their order', async () => {
      // The uses in the order of the targets given, as one call lists them.
      const { graph } = await impactOf(new FixtureServer(), FIVE);
      assert.deepEqual(
        listOf(graph.edges).map((edge) => [
          objectOf(edge).target,
          objectOf(edge).user,
        ]),
        [
          ['CLAS/OC ZCL_FIX_B', 'CLAS/OC ZCL_FIX_A'],
          ['CLAS/OC ZCL_FIX_A', 'PROG/P ZUSE_A'],
          ['FUGR/FF ZFG|Z_FM', 'PROG/P ZROOT'],
        ],
      );
      await sameAsOneKey(set, 'where-used', FIVE);
      await sameAsOneKey(set, 'where-used', {
        targets: listOf(FIVE.targets),
        depth: 2,
      });
    });

    it('a group whose call fails is a where_used_failed gap for each of its targets; the other groups are kept', async () => {
      const tool = set === 'core' ? 'GetWhereUsed' : 'HandlerSearch';
      /** A server that refuses the hop's where-used call naming ZCL_FIX_A. */
      class RefusingServer extends FixtureServer {
        override async answer(
          name: string,
          args: JsonValue,
        ): Promise<McpResult> {
          if (
            hopWhereUsed({ name, args }) &&
            listOf(objectOf(args).objects).some(
              (each) => objectOf(each).object_name === 'ZCL_FIX_A',
            )
          ) {
            return {
              content: [{ type: 'text', text: 'where-used refused' }],
              isError: true,
            };
          }
          return super.answer(name, args);
        }
      }
      const args: JsonObject = {
        targets: [
          { type: 'CLAS', name: 'ZCL_FIX_B' },
          { type: 'CLAS', name: 'ZCL_FIX_A' },
          { type: 'PROG', name: 'ZFIX_P' },
        ],
        depth: 1,
      };
      const failedOf = (graph: JsonObject): JsonValue[] =>
        listOf(graph.gaps).filter(
          (gap) => objectOf(gap).code === 'where_used_failed',
        );
      const graphAt = async (bound: number): Promise<JsonObject> => {
        const server = new RefusingServer();
        const answer = summaryOf(
          await runScript(codeOf(set, 'where-used'), args, server, bound),
        );
        return resourceJson(server, stringOf(answer.graph_uri));
      };

      // Three keys, three groups: ZCL_FIX_A's alone fails.
      const grouped = await graphAt(3);
      assert.deepEqual(failedOf(grouped), [
        {
          target: 'CLAS/OC ZCL_FIX_A',
          code: 'where_used_failed',
          message: `${tool}: where-used refused`,
        },
      ]);
      assert.deepEqual(
        listOf(grouped.edges).map((edge) => objectOf(edge).target),
        ['CLAS/OC ZCL_FIX_B'],
      );

      // One key, one group: the hop's one call fails for all, as before.
      const single = await graphAt(1);
      assert.deepEqual(
        failedOf(single).map((gap) => objectOf(gap).target),
        ['CLAS/OC ZCL_FIX_B', 'CLAS/OC ZCL_FIX_A', 'PROG/P ZFIX_P'],
      );
      assert.deepEqual(listOf(single.edges), []);
    });
  });
}

for (const set of SETS) {
  describe(`analysis/${set}/corpus.js: what a development changes in standard objects`, () => {
    it('reads a modification by its marks: each block of the development’s request a unit, another development’s block left out, the rest of the object one step outside', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server, {
        root: { type: 'PROG', name: 'ZROOT' },
        ...DEVELOPMENT,
        depth: 1,
      });
      const lines = MODIFIED_TEXT.split('\n');
      const block = (from: number, to: number) =>
        lines.slice(from - 1, to).join('\n');
      for (const [description, text] of [
        ['PROG RSTD_INC / modification 2: INSERT ZFXK900003', block(2, 4)],
        ['PROG RSTD_INC / modification 6: REPLACE ZFXK900003', block(6, 9)],
        ['PROG RSTD_INC / modification 10: DELETE ZFXK900003', block(10, 12)],
      ] as const) {
        assert.equal(server.code(description), text, description);
      }
      assert.equal(
        [...server.resources.values()].some((each) =>
          each.description?.includes('ZFXK999999'),
        ),
        false,
      );
      const entry = entryOf(server, answer, 'RSTD_INC');
      assert.deepEqual(
        [entry.kind, entry.changes, entry.boundary, entry.units],
        ['modification', 'PROG/I RSTD_INC', true, 4],
      );
    });

    it('reads an enhancement implementation of the development as its unit, linked to the standard program it hooks', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server, {
        root: { type: 'PROG', name: 'ZROOT' },
        ...DEVELOPMENT,
        depth: 1,
      });
      const index = resourceJson(server, stringOf(answer.index_uri));
      // One of others in the logical database, read whole: there, and not the development's.
      assert.ok(listOf(index.objects).length > 0);
      assert.equal(
        entryOf(server, answer, 'ZENH_FOREIGN').in_development,
        false,
      );
      const entry = entryOf(server, answer, 'ZENH_LDB');
      assert.deepEqual(
        [entry.kind, entry.changes, entry.in_development, entry.boundary],
        ['enhancement', 'PROG/P SAPDBZLDB', true, false],
      );
      assert.equal(
        server.code('ENHO ZENH_LDB / enhancement ZENH_LDB: full code'),
        "  CALL FUNCTION 'Z_FM'.",
      );
      const graph = await graphOf(
        set,
        'dependency-graph',
        server,
        stringOf(answer.index_uri),
      );
      const edge = listOf(graph.edges)
        .map(objectOf)
        .find(
          (each) =>
            each.from === 'ENHO ZENH_LDB' && each.to === 'PROG SAPDBZLDB',
        );
      assert.ok(edge !== undefined, JSON.stringify(graph.edges));
      assert.equal(edge.to, 'PROG SAPDBZLDB');
      assert.deepEqual(edge.kinds, ['enhancement']);
    });

    it('reads the bindings of a function group’s main program as its group’s; a plugin they give no source of is read by its name, else a gap', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server, {
        root: { type: 'PROG', name: 'ZROOT_GRP' },
        packages: ['ZFIX_PKG', 'ZFIX_SUB'],
      });
      // `PERFORM … IN PROGRAM saplstd`: the group STD, asked as a group (the
      // fixture refuses another type).
      const asked = server.calls
        .filter(
          (call) =>
            call.name === 'GetEnhancements' ||
            objectOf(call.args).part === 'enhancements',
        )
        .flatMap((call) => listOf(objectOf(call.args).objects ?? []))
        .map((each) => {
          const { object_type, object_name } = objectOf(each);
          return [object_type, object_name];
        });
      assert.deepEqual(asked, [
        [set === 'core' ? 'program' : 'PROGRAM', 'ZROOT_GRP'],
        [set === 'core' ? 'function_group' : 'FUNCTION_GROUP', 'STD'],
        // The class of the development's BAdI implementation.
        [set === 'core' ? 'class' : 'CLASS', 'ZCL_FIX_B'],
      ]);
      const bare = entryOf(server, answer, 'ZENH_BARE');
      assert.deepEqual(
        [bare.kind, bare.changes, bare.units],
        ['enhancement', 'FUGR/F STD', 1],
      );
      assert.equal(
        server.code('ENHO ZENH_BARE / enhancement ZENH_BARE: full code'),
        "  WRITE 'bare'.",
      );
      const lost = entryOf(server, answer, 'ZENH_LOST');
      assert.deepEqual([lost.changes, lost.units], ['FUGR/F STD', 0]);
      const index = resourceJson(server, stringOf(answer.index_uri));
      const unread = listOf(index.gaps)
        .map(objectOf)
        .filter((gap) =>
          ['STD', 'ZENH_BARE', 'ZENH_LOST'].includes(
            stringOf(gap.object_name ?? ''),
          ),
        );
      assert.deepEqual(
        unread.map((gap) => gap.object_name),
        ['ZENH_LOST'],
      );
      assert.ok(
        stringOf(unread[0]?.message ?? null).includes('no source to read'),
      );
    });
  });
}

for (const set of SETS) {
  describe(`analysis/${set}/corpus.js: the development's enhancements in its packages`, () => {
    it('lists an enhancement implementation of the development’s packages that no hook read answered, unread, as a gap', async () => {
      const server = new FixtureServer();
      const answer = await corpusOf(set, server, {
        root: { type: 'PROG', name: 'ZROOT' },
        ...DEVELOPMENT,
        depth: 1,
      });
      const entry = entryOf(server, answer, 'ZENH_PKG');
      assert.deepEqual(
        [entry.kind, entry.in_development, entry.units, entry.package],
        ['enhancement', true, 0, 'ZFIX_SUB'],
      );
      const index = resourceJson(server, stringOf(answer.index_uri));
      assert.ok(
        JSON.stringify(index.gaps).includes('"object_name":"ZENH_PKG"'),
        JSON.stringify(index.gaps),
      );
    });
  });
}

/** The development of ZROOT, its request given, run by development.js on `server`: its answer and its resource. */
async function developmentOn(
  set: SetName,
  server: FixtureServer,
): Promise<{ answer: JsonObject; resource: JsonObject }> {
  const answer = summaryOf(
    await runScript(
      codeOf(set, 'development'),
      { root: { type: 'PROG', name: 'ZROOT' }, ...DEVELOPMENT },
      server,
    ),
  );
  return {
    answer,
    resource: resourceJson(server, stringOf(answer.development_uri)),
  };
}

/** A member or boundary entry of a development resource, by name. */
function memberOf(list: JsonValue | undefined, name: string): JsonObject {
  const found = listOf(list)
    .map(objectOf)
    .find((each) => each.object_name === name);
  assert.ok(found !== undefined, `${name} in ${JSON.stringify(list)}`);
  return found;
}

for (const set of SETS) {
  describe(`analysis/${set}/development.js: the development, its members and its marks`, () => {
    it('a standard root has no development of its own: no package, so no member, whatever its package holds', async () => {
      const server = new FixtureServer();
      const answer = summaryOf(
        await runScript(
          codeOf(set, 'development'),
          { root: { type: 'PROG', name: 'RSTDROOT' }, transports: [] },
          server,
        ),
      );
      const resource = resourceJson(server, stringOf(answer.development_uri));
      assert.deepEqual(objectOf(resource.development).packages, []);
      assert.deepEqual(listOf(resource.members), []);
      // No package of the standard hierarchy was read for it.
      assert.equal(
        server.calls.some(
          (call) =>
            call.name === 'GetPackage' ||
            (call.name === 'HandlerRead' &&
              JSON.stringify(call.args).includes('SAP_STD')),
        ),
        false,
      );
    });

    it('lists members by kind; a mark of a request not in the system dropped, of another development at the boundary, of a task of its request counted', async () => {
      const server = new FixtureServer();
      const { answer, resource } = await developmentOn(set, server);
      assert.deepEqual(answer.members, {
        own: 1,
        enhancement: 4,
        modification: 1,
      });
      assert.equal(answer.boundary, 1);
      assert.deepEqual(answer.markers, {
        found: 6,
        counted: 4,
        dropped_not_in_system: 1,
        dropped_foreign: 1,
        dropped_unread: 0,
      });
      const own = memberOf(resource.members, 'ZCL_DEEP');
      assert.deepEqual(
        [own.kind, own.requests],
        ['own', [DEVELOPMENT_TRANSPORT]],
      );
      assert.equal(
        listOf(resource.members).some(
          (each) => objectOf(each).object_name === 'CL_STD_X',
        ),
        false,
      );
      const modified = memberOf(resource.members, 'RSTD_INC');
      assert.deepEqual(
        [modified.kind, modified.object_type, modified.requests],
        ['modification', 'PROG/I', ['ZFXK900003', 'ZFXK900004']],
      );
      assert.deepEqual(modified.blocks, [
        { kind: 'INSERT', first_line: 2, last_line: 4, request: 'ZFXK900003' },
        { kind: 'REPLACE', first_line: 6, last_line: 9, request: 'ZFXK900003' },
        {
          kind: 'DELETE',
          first_line: 10,
          last_line: 12,
          request: 'ZFXK900003',
        },
        {
          kind: 'INSERT',
          first_line: 19,
          last_line: 21,
          request: 'ZFXK900004',
        },
      ]);
      const foreign = memberOf(resource.boundary, 'RSTD_INC');
      assert.deepEqual(
        [foreign.kind, foreign.requests, foreign.blocks],
        [
          'foreign-modification',
          ['ZFXK999998'],
          [
            {
              kind: 'INSERT',
              first_line: 16,
              last_line: 18,
              request: 'ZFXK999998',
            },
          ],
        ],
      );
      const hook = memberOf(resource.members, 'ZENH_LDB');
      assert.deepEqual(
        [hook.kind, hook.tool, hook.objects],
        [
          'enhancement',
          'HOOK_IMPL',
          [{ object_type: 'PROG/P', object_name: 'SAPDBZLDB', usage: 'REDO' }],
        ],
      );
      const classEnhancement = memberOf(resource.members, 'ZENH_PKG');
      assert.deepEqual(
        [
          classEnhancement.kind,
          classEnhancement.tool,
          classEnhancement.package,
        ],
        ['enhancement', null, 'ZFIX_SUB'],
      );
      const gaps = listOf(resource.gaps).map(objectOf);
      assert.deepEqual(
        gaps
          .filter((gap) => gap.code === 'enhancement_unread')
          .map((gap) => gap.object_name),
        ['ZENH_PKG'],
      );
      assert.deepEqual(resource.requests_checked, {
        ZFXK900003: 'own',
        ZFXK900004: 'own',
        ZFXK999998: 'foreign',
        ZFXK999999: 'missing',
      });
      for (const tool of toolsCalled(server)) {
        assert.ok(declared(set, 'development').includes(tool), tool);
      }
    });

    it('what each enhancement changes and the classes of its BAdIs come from its metadata, read once each; no data tool is declared or asked', async () => {
      const server = new FixtureServer();
      const { answer, resource } = await developmentOn(set, server);
      const changes = (name: string) => {
        const member = memberOf(resource.members, name);
        return [member.changes ?? null, member.badis ?? null];
      };
      assert.deepEqual(changes('ZENH_HOOK'), ['FUGR/F ZFG', []]);
      assert.deepEqual(changes('ZENH_LDB'), ['PROG/P SAPDBZLDB', []]);
      assert.deepEqual(changes('ZENH_BADI'), [
        'ENHS/XSB ZES_FIX',
        [{ badi: 'ZBADI_FIX', class: 'ZCL_FIX_B' }],
      ]);
      // A type ADT has no read for is not asked.
      assert.deepEqual(changes('ZENH_PKG'), [null, null]);
      // Core names an enhancement enhancement_name, compact HandlerRead
      // object_name of an ENHANCEMENT_IMPLEMENTATION.
      const asked = () =>
        server.calls
          .map((call) => objectOf(call.args))
          .filter(
            (each) =>
              (each.enhancement_name !== undefined ||
                each.object_type === 'ENHANCEMENT_IMPLEMENTATION') &&
              each.part === 'metadata',
          )
          .map((each) => String(each.enhancement_name ?? each.object_name))
          .sort();
      assert.deepEqual(asked(), ['ZENH_BADI', 'ZENH_HOOK', 'ZENH_LDB']);
      // The corpus of this development takes them from it.
      const given = await corpusOf(set, server, {
        development: stringOf(answer.development_uri),
      });
      assert.equal(entryOf(server, given, 'ZENH_HOOK').changes, 'FUGR/F ZFG');
      assert.equal(asked().length, 3);
      for (const name of ['development', 'corpus']) {
        for (const tool of ['GetSqlQuery', 'HandlerGetData']) {
          assert.equal(codeOf(set, name).includes(tool), false, name);
        }
      }
    });

    it('an enhancement whose metadata is refused is a gap that names it; the others keep what they change', async () => {
      const server = new FixtureServer();
      const answerOf = server.answer.bind(server);
      server.answer = async (name, args) => {
        const each = objectOf(args);
        return each.enhancement_name === 'ZENH_BADI' && each.part === 'metadata'
          ? { content: [{ type: 'text', text: 'not today' }], isError: true }
          : answerOf(name, args);
      };
      const { answer, resource } = await developmentOn(set, server);
      const gaps = (from: JsonObject) =>
        listOf(from.gaps)
          .map(objectOf)
          .filter((gap) => gap.object_name === 'ZENH_BADI');
      assert.deepEqual(
        gaps(resource).map((gap) => gap.code),
        ['enhancement_objects_unread'],
      );
      assert.ok(String(gaps(resource)[0]?.message).includes('not today'));
      assert.equal(memberOf(resource.members, 'ZENH_BADI').tool, 'BADI_IMPL');
      assert.equal(
        memberOf(resource.members, 'ZENH_HOOK').changes,
        'FUGR/F ZFG',
      );
      // The corpus reads no class of it and says so, once each.
      const corpus = await corpusOf(set, server, {
        development: stringOf(answer.development_uri),
      });
      const index = resourceJson(server, stringOf(corpus.index_uri));
      assert.deepEqual(
        gaps(index)
          .map((gap) => gap.code)
          .sort(),
        ['enhancement_objects_unread', 'enhancement_unread'],
      );
      // So does one that reads the development itself.
      const own = await corpusOf(set, server, {
        root: { type: 'PROG', name: 'ZROOT' },
        ...DEVELOPMENT,
      });
      assert.deepEqual(
        gaps(resourceJson(server, stringOf(own.index_uri))).map(
          (gap) => gap.code,
        ),
        ['enhancement_objects_unread', 'enhancement_unread'],
      );
    });

    it('an enhancement a request names gets its kind and its package from the search, asked once', async () => {
      const server = new FixtureServer();
      const { resource } = await developmentOn(set, server);
      const hook = memberOf(resource.members, 'ZENH_LDB');
      assert.deepEqual(
        [hook.object_type, hook.tool, hook.package],
        ['ENHO/XHH', 'HOOK_IMPL', 'ZOTHER_PKG'],
      );
      assert.equal(
        server.calls.filter((call) =>
          JSON.stringify(call.args).includes('"ZENH_LDB"'),
        ).length,
        // The search and its metadata.
        2,
      );
    });

    it('takes packages without a root; refuses neither', async () => {
      const server = new FixtureServer();
      const answer = summaryOf(
        await runScript(
          codeOf(set, 'development'),
          { packages: ['ZFIX_SUB'] },
          server,
        ),
      );
      const resource = resourceJson(server, stringOf(answer.development_uri));
      assert.deepEqual(answer.members, {
        own: 0,
        enhancement: 3,
        modification: 0,
      });
      assert.equal(resource.name, 'DEVC ZFIX_SUB');
      await assert.rejects(
        runScript(codeOf(set, 'development'), {}, new FixtureServer()),
        /give root or packages/,
      );
    });
  });

  describe(`analysis/${set}: a development URI in corpus and impact`, () => {
    it('corpus of a development URI alone: its own objects of code, its modifications by the checked marks, its enhancements; no request checked again', async () => {
      const server = new FixtureServer();
      const { answer: development } = await developmentOn(set, server);
      server.calls.splice(0);
      const answer = await corpusOf(set, server, {
        development: stringOf(development.development_uri),
      });
      const index = resourceJson(server, stringOf(answer.index_uri));
      assert.equal(index.corpus, 'PROG ZROOT');
      const entry = entryOf(server, answer, 'ZCL_DEEP');
      assert.deepEqual([entry.in_development, entry.boundary], [true, false]);
      const modified = listOf(index.objects)
        .map(objectOf)
        .filter((each) => each.object_name === 'RSTD_INC');
      assert.deepEqual(
        modified.map((each) => [each.kind, each.units]),
        [['modification', 4]],
      );
      assert.equal(server.calls.some(transportRead), false);
      assert.deepEqual(objectOf(index.markers).counted, 4);
    });

    it('corpus with root and a development URI walks as it does with the development computed inline', async () => {
      const inline = new FixtureServer();
      const computed = await corpusOf(set, inline, {
        root: { type: 'PROG', name: 'ZROOT' },
        ...DEVELOPMENT,
        depth: 1,
      });
      const server = new FixtureServer();
      const { answer: development } = await developmentOn(set, server);
      const given = await corpusOf(set, server, {
        root: { type: 'PROG', name: 'ZROOT' },
        development: stringOf(development.development_uri),
        depth: 1,
      });
      const marks = (target: FixtureServer, answer: JsonObject) =>
        listOf(resourceJson(target, stringOf(answer.index_uri)).objects)
          .map(objectOf)
          .map(
            (each) =>
              `${stringOf(each.object_name)} ${String(each.in_development)}`,
          )
          .sort();
      assert.deepEqual(marks(server, given), marks(inline, computed));
    });

    it('impact given transports reads them itself, with no development computed before', async () => {
      const server = new FixtureServer();
      const answer = summaryOf(
        await runScript(
          codeOf(set, 'where-used'),
          {
            targets: [{ type: 'CLAS', name: 'ZCL_FIX_B' }],
            ...DEVELOPMENT,
            depth: 1,
          },
          server,
        ),
      );
      const graph = resourceJson(server, stringOf(answer.graph_uri));
      assert.deepEqual(objectOf(graph.development).transports, [
        DEVELOPMENT_TRANSPORT,
      ]);
      assert.equal(server.calls.some(transportRead), true);
    });

    it('impact with a development URI stays in that development', async () => {
      const server = new FixtureServer();
      const { answer: development } = await developmentOn(set, server);
      const answer = summaryOf(
        await runScript(
          codeOf(set, 'where-used'),
          {
            targets: [{ type: 'CLAS', name: 'ZCL_FIX_B' }],
            development: stringOf(development.development_uri),
            depth: 1,
          },
          server,
        ),
      );
      const graph = resourceJson(server, stringOf(answer.graph_uri));
      assert.deepEqual(objectOf(graph.development).transports, [
        DEVELOPMENT_TRANSPORT,
      ]);
    });
  });
}

for (const set of SETS) {
  describe(`analysis/${set}: the fix round — enhancements, patches, graphs of a development`, () => {
    it('corpus of a development URI alone reads its source code plugins by name, each linked to the object it hooks', async () => {
      const server = new FixtureServer();
      const { answer: development } = await developmentOn(set, server);
      const answer = await corpusOf(set, server, {
        development: stringOf(development.development_uri),
      });
      const index = resourceJson(server, stringOf(answer.index_uri));
      const unread = listOf(index.gaps)
        .map(objectOf)
        .filter((gap) => gap.code === 'enhancement_unread')
        .map((gap) => gap.object_name)
        .sort();
      const hook = entryOf(server, answer, 'ZENH_HOOK');
      assert.deepEqual(
        [hook.kind, hook.changes, hook.units],
        ['enhancement', 'FUGR/F ZFG', 1],
      );
      assert.equal(
        server.code('ENHO ZENH_HOOK / enhancement ZENH_HOOK: full code'),
        '  zcl_fix_a=>run( ).',
      );
      const ldb = entryOf(server, answer, 'ZENH_LDB');
      assert.deepEqual([ldb.changes, ldb.units], ['PROG/P SAPDBZLDB', 1]);
      assert.deepEqual(unread, ['ZENH_PKG']);
    });

    it('a BAdI implementation: its implementing class read, the entry linked to its spot and its class, not a gap', async () => {
      const server = new FixtureServer();
      const { answer: development } = await developmentOn(set, server);
      const answer = await corpusOf(set, server, {
        development: stringOf(development.development_uri),
      });
      const badi = entryOf(server, answer, 'ZENH_BADI');
      assert.deepEqual(
        [badi.kind, badi.changes, badi.implementation, badi.units],
        ['enhancement', 'ENHS/XSB ZES_FIX', ['CLAS/OC ZCL_FIX_B'], 0],
      );
      const implementing = entryOf(server, answer, 'ZCL_FIX_B');
      assert.deepEqual(
        [implementing.in_development, implementing.boundary],
        [true, false],
      );
      const index = resourceJson(server, stringOf(answer.index_uri));
      assert.equal(
        JSON.stringify(index.gaps).includes('ZENH_BADI'),
        false,
        JSON.stringify(index.gaps),
      );
      const graph = await graphOf(
        set,
        'dependency-graph',
        server,
        stringOf(answer.index_uri),
      );
      const kinds = (from: string, to: string) =>
        listOf(graph.edges)
          .map(objectOf)
          .find((each) => each.from === from && each.to === to)?.kinds;
      assert.deepEqual(kinds('ENHO ZENH_BADI', 'ENHS ZES_FIX'), [
        'enhancement',
      ]);
      assert.deepEqual(kinds('ENHO ZENH_BADI', 'CLAS ZCL_FIX_B'), [
        'implementation',
      ]);
    });

    it('a patch request: its standard objects with no counted modification are one summary entry, neither members nor gaps', async () => {
      const server = new FixtureServer();
      const answer = summaryOf(
        await runScript(
          codeOf(set, 'development'),
          {
            root: { type: 'PROG', name: 'ZROOT' },
            transports: [DEVELOPMENT_TRANSPORT, NOTE_TRANSPORT],
          },
          server,
        ),
      );
      const resource = resourceJson(server, stringOf(answer.development_uri));
      assert.equal(answer.dropped_requests, 2);
      assert.deepEqual(resource.dropped_requests, [
        {
          request: DEVELOPMENT_TRANSPORT,
          objects: 2,
          dropped: 1,
          all_dropped: false,
          reasons: { marks_not_read: 1 },
        },
        {
          request: NOTE_TRANSPORT,
          objects: 3,
          dropped: 3,
          all_dropped: true,
          reasons: { marks_not_read: 2, no_marks: 1 },
        },
      ]);
      const codes = listOf(resource.gaps).map((gap) =>
        stringOf(objectOf(gap).code),
      );
      assert.equal(
        codes.some((code) => code.startsWith('modification_')),
        false,
        JSON.stringify(codes),
      );
      const names = listOf(resource.members).map(
        (each) => objectOf(each).object_name,
      );
      assert.equal(names.includes('RSTD_NOTE'), false);
      assert.equal(names.includes('RSTD_INC'), true);
    });

    for (const graphName of ['dependency-graph', 'call-graph']) {
      it(`${graphName} judges its nodes by a development URI: a corpus object outside that development is not in it`, async () => {
        const server = new FixtureServer();
        const index = await indexOn(set, server);
        // A development of ZFIX_SUB alone: the package corpus's classes are outside it.
        const development = summaryOf(
          await runScript(
            codeOf(set, 'development'),
            { packages: ['ZFIX_SUB'] },
            server,
          ),
        );
        const answer = summaryOf(
          await runScript(
            codeOf(set, graphName),
            { index, development: stringOf(development.development_uri) },
            server,
          ),
        );
        const graph = resourceJson(server, stringOf(answer.graph_uri));
        assert.deepEqual(objectOf(graph.development).packages, ['ZFIX_SUB']);
        const nodes = listOf(graph.nodes).map(objectOf);
        const fixA = nodes.filter((node) =>
          JSON.stringify(node).includes('ZCL_FIX_A'),
        );
        assert.ok(fixA.length > 0);
        assert.ok(
          fixA.every((node) => node.in_development === false),
          JSON.stringify(fixA),
        );
        const plain = summaryOf(
          await runScript(codeOf(set, graphName), { index }, server),
        );
        const plainNodes = listOf(
          resourceJson(server, stringOf(plain.graph_uri)).nodes,
        )
          .map(objectOf)
          .filter((node) => JSON.stringify(node).includes('ZCL_FIX_A'));
        assert.ok(
          plainNodes.every((node) => node.in_development !== false),
          JSON.stringify(plainNodes),
        );
      });
    }
  });
}
