/**
 * The composing analysis scripts in each set, run in QuickJS through
 * script-runs' job pump against the fixture corpus
 * (`fixtures/analysisCorpus.ts`): the fake answers the run tool by running
 * the named library script in QuickJS on the same fake, as a nested run
 * does. What runs each makes, in order and with the URIs of the previous
 * answers; that a failed run ends the script naming it; that the catalog
 * hides each where a script may not run a script.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, the server a fake
 * in this process; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import { parseHeader, scriptLibraryProvider, shippedLibrary } from '../index';
import {
  CODE_UNITS,
  DEVELOPMENT_TRANSPORT,
  FixtureServer,
  isStoreCall,
  PACKAGE,
} from './fixtures/analysisCorpus';
import {
  canonical,
  canonicalResources,
  inFlightTogether,
  runScript,
  summaryOf,
} from './quickjsRun';
import { runAnswerOf, runItemOf, runToolOf } from './runTool';
import { compactSet, viewOf } from './stand';

const SETS = ['core', 'compact'] as const;
type SetName = (typeof SETS)[number];

const LIBRARY = 'mcp-abap://library/analysis/';
const SYSTEM = 'FIX';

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

function stringOf(value: JsonValue | undefined): string {
  assert.equal(typeof value, 'string', JSON.stringify(value));
  return String(value);
}

function listOf(value: JsonValue | undefined): JsonValue[] {
  assert.ok(Array.isArray(value), `a list: ${JSON.stringify(value)}`);
  return value;
}

/** The shipped code of `analysis/<set>/<name>.js`. */
function codeOf(set: SetName, name: string): string {
  const script = shippedLibrary().scripts.find(
    (each) =>
      each.group === 'analysis' && each.set === set && each.name === name,
  );
  assert.ok(script !== undefined, `analysis/${set}/${name}.js is shipped`);
  return script.code;
}

/** A nested run the fake made: the script's URI, its args and its result. */
interface InnerRun {
  readonly uri: string;
  readonly args: JsonObject;
  readonly result: JsonObject;
}

/**
 * The fixture server that also answers the set's run tool: the script
 * named by `script_uri` runs in QuickJS on this same fake, and the call
 * answers the run's document as `GetScriptRun` gives it — `finished` with
 * its result, or `failed` with its error. The script named `failing` ends
 * failed without running; the call naming `refusing` is refused
 * (`isError`), as a run the server does not start.
 */
class RunningServer extends FixtureServer {
  readonly ran: InnerRun[] = [];

  constructor(
    private readonly set: SetName,
    private readonly failing?: string,
    private readonly refusing?: string,
  ) {
    super();
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    if (name !== runToolOf(this.set)) return super.answer(name, args);
    const call = runItemOf(name, args);
    const uri = stringOf(call.script_uri);
    assert.ok(uri.startsWith(LIBRARY), uri);
    const script = uri.slice(LIBRARY.length, -'.js'.length);
    const inner = objectOf(call.args);
    const run = { handle: 'h', started_at: '2026-12-15T00:00:00Z' };
    if (script === this.refusing) {
      return {
        content: [{ type: 'text', text: `${script} refused in the fixture` }],
        isError: true,
      };
    }
    if (script === this.failing) {
      return runAnswerOf(name, {
        ...run,
        state: 'failed',
        system: SYSTEM,
        error: { message: `${script} failed in the fixture` },
        calls: [],
        log: [],
      });
    }
    const result = objectOf(
      await runScript(codeOf(this.set, script), inner, this),
    );
    this.ran.push({ uri, args: inner, result: summaryOf(result) });
    return runAnswerOf(name, {
      ...run,
      state: 'finished',
      system: SYSTEM,
      result,
      calls: [],
      log: [],
    });
  }
}

/** The runs the composing script asked for, in order: `[script, args]`. */
function runsAsked(set: SetName, server: FixtureServer): [string, JsonValue][] {
  return server.calls
    .filter((call) => call.name === runToolOf(set))
    .map((call) => {
      const each = runItemOf(call.name, call.args);
      return [stringOf(each.script_uri), each.args ?? null];
    });
}

/** The result of the nested run of `name`. */
function resultOf(server: RunningServer, name: string): JsonObject {
  const found = server.ran.find((run) => run.uri === `${LIBRARY}${name}.js`);
  assert.ok(found !== undefined, `${name} ran`);
  return found.result;
}

/** Runs `analysis/<set>/<name>.js` with `args` on a fresh running server. */
async function useCase(
  set: SetName,
  name: string,
  args: JsonObject,
  failing?: string,
): Promise<{ answer: JsonObject; server: RunningServer }> {
  const server = new RunningServer(set, failing);
  const answer = summaryOf(await runScript(codeOf(set, name), args, server));
  return { answer, server };
}

/** No unit's code is in `answer`: the code stays in the corpus's resources. */
function holdsNoSource(answer: JsonObject): void {
  const text = JSON.stringify(answer);
  for (const { unit } of CODE_UNITS) {
    assert.equal(text.includes(JSON.stringify(unit.text).slice(1, -1)), false);
  }
}

const ROOT = { type: 'PROG', name: 'ZROOT' };
const TARGETS = [{ type: 'CLAS', name: 'ZCL_FIX_B' }];

/** Each composing script, the args of its fixture run and the scripts it runs. */
const USE_CASES: readonly {
  readonly name: string;
  readonly args: JsonObject;
  readonly runs: readonly string[];
}[] = [
  {
    name: 'development-overview',
    args: { packages: [PACKAGE] },
    runs: ['development', 'corpus', 'call-graph', 'dependency-graph'],
  },
  {
    name: 'examine-change',
    args: { root: ROOT, depth: 1 },
    runs: ['corpus', 'impact'],
  },
];

for (const set of SETS) {
  describe(`analysis/${set}: the composing scripts`, () => {
    it('understanding a root runs corpus from the root, then call-graph and dependency-graph on its index', async () => {
      const { answer, server } = await useCase(set, 'development-overview', {
        root: ROOT,
      });
      const corpus = resultOf(server, 'corpus');
      const index = stringOf(corpus.index_uri);
      assert.deepEqual(runsAsked(set, server), [
        [`${LIBRARY}corpus.js`, { root: ROOT }],
        [`${LIBRARY}call-graph.js`, { index }],
        [`${LIBRARY}dependency-graph.js`, { index }],
      ]);
      const callGraph = resultOf(server, 'call-graph');
      assert.equal(answer.index_uri, index);
      assert.equal(answer.overview_uri, corpus.overview_uri);
      assert.equal(answer.candidates_uri, corpus.candidates_uri);
      assert.equal(answer.call_graph_uri, callGraph.graph_uri);
      assert.equal(answer.call_overview_uri, callGraph.overview_uri);
      assert.equal(
        answer.dependency_graph_uri,
        resultOf(server, 'dependency-graph').graph_uri,
      );
      assert.equal(answer.runs, 3);
      assert.equal(
        objectOf(objectOf(answer.counts).corpus).units,
        corpus.units,
      );
      assert.equal(answer.system, SYSTEM);
      assert.equal(objectOf(listOf(answer.next)[0]).read, corpus.overview_uri);
      holdsNoSource(answer);
      // next: the excerpt run with the index filled in.
      const excerpt = listOf(answer.next)
        .map(objectOf)
        .find((step) => step.run === `${LIBRARY}excerpt.js`);
      assert.ok(excerpt !== undefined, JSON.stringify(answer.next));
      assert.equal(objectOf(excerpt.args).index, index);
      // The record of the runs: each script with its args and its answer.
      const record = server.resources.get(stringOf(answer.runs_uri));
      assert.ok(record !== undefined);
      const runs = listOf(objectOf(JSON.parse(record.text)).runs).map(objectOf);
      assert.deepEqual(
        runs.map((run) => run.script),
        runsAsked(set, server).map(([uri]) => uri),
      );
      assert.deepEqual(runs[0]?.answer, corpus);
    });

    it('understanding a root with depth passes the depth to corpus; without it, corpus gets none', async () => {
      for (const depth of [0, 2]) {
        const { server } = await useCase(set, 'development-overview', {
          root: ROOT,
          depth,
        });
        assert.deepEqual(runsAsked(set, server)[0], [
          `${LIBRARY}corpus.js`,
          { root: ROOT, depth },
        ]);
      }
    });

    it('examine-change runs corpus from the root, then impact on its index with the depth', async () => {
      const { answer, server } = await useCase(set, 'examine-change', {
        root: ROOT,
        depth: 1,
      });
      const corpus = resultOf(server, 'corpus');
      const index = stringOf(corpus.index_uri);
      assert.deepEqual(runsAsked(set, server), [
        [`${LIBRARY}corpus.js`, { root: ROOT }],
        [`${LIBRARY}impact.js`, { index, depth: 1 }],
      ]);
      assert.equal(answer.index_uri, index);
      assert.equal(answer.graph_uri, resultOf(server, 'impact').graph_uri);
      assert.equal(answer.runs, 2);
      holdsNoSource(answer);
      // Without a depth, impact gets none.
      const open = await useCase(set, 'examine-change', { root: ROOT });
      assert.deepEqual(runsAsked(set, open.server)[1], [
        `${LIBRARY}impact.js`,
        { index: stringOf(resultOf(open.server, 'corpus').index_uri) },
      ]);
    });

    it('the list-only branch runs impact on the targets, their direct users only', async () => {
      const { answer, server } = await useCase(set, 'examine-change', {
        targets: TARGETS,
      });
      assert.deepEqual(runsAsked(set, server), [
        [`${LIBRARY}impact.js`, { targets: TARGETS, depth: 1 }],
      ]);
      assert.equal(answer.graph_uri, resultOf(server, 'impact').graph_uri);
      assert.equal(answer.runs, 1);
      // No corpus read, so no excerpt step.
      assert.equal(
        listOf(answer.next).some(
          (step) => objectOf(step).run === `${LIBRARY}excerpt.js`,
        ),
        false,
      );
    });

    it('documenting a package runs development, corpus on it, then call-graph and dependency-graph on its index', async () => {
      const { answer, server } = await useCase(set, 'development-overview', {
        packages: [PACKAGE],
      });
      const development = stringOf(
        resultOf(server, 'development').development_uri,
      );
      const index = stringOf(resultOf(server, 'corpus').index_uri);
      // No transports given: none passed, development defaults them itself.
      assert.deepEqual(runsAsked(set, server), [
        [`${LIBRARY}development.js`, { packages: [PACKAGE] }],
        [`${LIBRARY}corpus.js`, { development }],
        [`${LIBRARY}call-graph.js`, { index }],
        [`${LIBRARY}dependency-graph.js`, { index }],
      ]);
      assert.equal(answer.development_uri, development);
      assert.equal(answer.index_uri, index);
      assert.equal(answer.runs, 4);
      holdsNoSource(answer);
      // Transports given: passed on as they are.
      const given = await useCase(set, 'development-overview', {
        packages: [PACKAGE],
        transports: [DEVELOPMENT_TRANSPORT],
      });
      assert.deepEqual(runsAsked(set, given.server)[0], [
        `${LIBRARY}development.js`,
        { packages: [PACKAGE], transports: [DEVELOPMENT_TRANSPORT] },
      ]);
    });

    it('documents a transport without requiring packages', async () => {
      const { answer, server } = await useCase(set, 'development-overview', {
        transport: DEVELOPMENT_TRANSPORT,
      });
      assert.deepEqual(runsAsked(set, server)[0], [
        `${LIBRARY}corpus.js`,
        { transport: DEVELOPMENT_TRANSPORT },
      ]);
      assert.equal(answer.runs, 3);
      assert.equal(answer.development_uri, undefined);
    });

    for (const { name, args, message } of [
      {
        name: 'development-overview',
        args: { root: ROOT, packages: [PACKAGE] },
        message: 'Give one of root, packages or transport.',
      },
      {
        name: 'development-overview',
        args: { packages: [PACKAGE], depth: 0 },
        message: 'depth: only applies with root',
      },
      {
        name: 'development-overview',
        args: { transport: 'K900001', depth: 1 },
        message: 'depth: only applies with root',
      },
      {
        name: 'examine-change',
        args: { root: ROOT, targets: TARGETS },
        message: 'Give one of root or targets.',
      },
    ] satisfies readonly {
      name: string;
      args: JsonObject;
      message: string;
    }[]) {
      it(`${name}: refuses mixed scopes before calling any tool`, async () => {
        const server = new RunningServer(set);
        await assert.rejects(runScript(codeOf(set, name), args, server), {
          message: `the script failed: ${message}`,
        });
        assert.deepEqual(server.calls, []);
      });
    }

    for (const { name, args, runs } of USE_CASES) {
      it(`${name}: declares in @runs exactly the scripts it runs`, () => {
        const header = parseHeader(codeOf(set, name));
        assert.ok(!('problems' in header), JSON.stringify(header));
        assert.deepEqual(
          header.runs,
          runs.map((each) => `analysis/${each}`),
        );
        assert.deepEqual(
          header.calls.map((call) => call.tool),
          set === 'compact'
            ? [runToolOf(set), 'HandlerResource', 'HandlerResource']
            : [runToolOf(set), 'ReadResource', 'WriteResource'],
        );
        if (set === 'compact') {
          assert.deepEqual(
            header.calls.slice(1).map((call) => call.value),
            ['read', 'write'],
          );
        }
      });

      it(`${name}: a failed first run stops the chain: no further run`, async () => {
        const [first] = runs;
        assert.ok(first !== undefined);
        const server = new RunningServer(set, first);
        const failed = assert.rejects(
          runScript(codeOf(set, name), args, server),
          (thrown: unknown) => {
            assert.ok(thrown instanceof Error);
            assert.ok(
              thrown.message.includes(`"script":"${LIBRARY}${first}.js"`),
              thrown.message,
            );
            return true;
          },
        );
        await failed;
        assert.deepEqual(
          runsAsked(set, server).map(([uri]) => uri),
          [`${LIBRARY}${first}.js`],
        );
        assert.equal(
          server.calls.some((call) =>
            isStoreCall(call.name, call.args, 'write'),
          ),
          false,
        );
      });

      it(`${name}: a refused run call ends it with state refused and the refusal's words`, async () => {
        const [first] = runs;
        assert.ok(first !== undefined);
        const server = new RunningServer(set, undefined, first);
        const refused = assert.rejects(
          runScript(codeOf(set, name), args, server),
          (thrown: unknown) => {
            assert.ok(thrown instanceof Error);
            const prefix = 'the script failed: ';
            assert.ok(thrown.message.startsWith(prefix), thrown.message);
            assert.deepEqual(JSON.parse(thrown.message.slice(prefix.length)), {
              script: `${LIBRARY}${first}.js`,
              state: 'refused',
              error: { message: `${first} refused in the fixture` },
            });
            return true;
          },
        );
        await refused;
        assert.equal(runsAsked(set, server).length, 1);
      });

      it(`${name}: a failed last run leaves the others' results: their URIs, the failure, the step to run it again`, async () => {
        const failing = runs.at(-1);
        assert.ok(failing !== undefined);
        const server = new RunningServer(set, failing);
        const answer = summaryOf(
          await runScript(codeOf(set, name), args, server),
        );
        assert.equal(answer.runs, runs.length - 1);
        const corpus = resultOf(server, 'corpus');
        assert.equal(answer.index_uri, corpus.index_uri);
        assert.equal(answer.overview_uri, corpus.overview_uri);
        assert.equal(answer.dependency_graph_uri, undefined);
        assert.equal(answer.graph_uri, undefined);
        const [failed, ...more] = listOf(answer.failed).map(objectOf);
        assert.ok(failed !== undefined);
        assert.deepEqual(more, []);
        const script = `${LIBRARY}${failing}.js`;
        assert.deepEqual(
          [failed.script, failed.state, failed.error],
          [script, 'failed', { message: `${failing} failed in the fixture` }],
        );
        const again = listOf(answer.next)
          .map(objectOf)
          .find((step) => step.run === script);
        assert.deepEqual(again?.args, failed.args);
        const record = server.resources.get(stringOf(answer.runs_uri));
        assert.ok(record !== undefined);
        assert.deepEqual(objectOf(JSON.parse(record.text)).failed, [failed]);
      });

      it(`${name}: says how many gaps each run states`, async () => {
        const { answer, server } = await useCase(set, name, { root: ROOT });
        const stated: JsonObject = {};
        for (const run of Object.keys(objectOf(answer.counts))) {
          const gaps = resultOf(server, run).gaps;
          if (typeof gaps === 'number' && gaps > 0) stated[run] = gaps;
        }
        assert.ok(Object.keys(stated).length > 0, 'the fixture has gaps');
        assert.deepEqual(answer.gaps, stated);
        assert.equal(answer.failed, undefined);
      });
    }

    for (const { name, args, label } of [
      {
        name: 'development-overview',
        args: { root: ROOT },
        label: 'PROG ZROOT / object explanation',
      },
      {
        name: 'development-overview',
        args: { packages: [PACKAGE] },
        label: `DEVC ${PACKAGE} / development documentation`,
      },
    ]) {
      /** Whether `call` asks for the run of `script`. */
      const asks =
        (script: string) =>
        (call: { name: string; args: JsonValue }): boolean =>
          call.name === runToolOf(set) &&
          runItemOf(call.name, call.args).script_uri ===
            `${LIBRARY}${script}.js`;

      it(`${name}: call-graph and dependency-graph run side by side, each on its own key`, async () => {
        const { server } = await useCase(set, name, args);
        assert.ok(
          inFlightTogether(
            server.calls,
            asks('call-graph'),
            asks('dependency-graph'),
          ),
          JSON.stringify(
            server.calls
              .filter((call) => call.name === runToolOf(set))
              .map(({ session, start, end }) => ({ session, start, end })),
          ),
        );
      });

      it(`${name}: answers as one run after the other does — the same resources, the record in the same order`, async () => {
        const together = new RunningServer(set);
        const apart = new RunningServer(set);
        const both = await runScript(codeOf(set, name), args, together);
        const one = await runScript(codeOf(set, name), args, apart, 1);
        // With one key the runs are one after the other.
        const asked = apart.calls.filter(
          (call) => call.name === runToolOf(set),
        );
        assert.ok(asked.every((call) => call.session === 0));
        assert.equal(
          inFlightTogether(
            apart.calls,
            asks('call-graph'),
            asks('dependency-graph'),
          ),
          false,
        );
        assert.equal(
          canonical(together.resources, both),
          canonical(apart.resources, one),
        );
        assert.deepEqual(
          canonicalResources(together.resources),
          canonicalResources(apart.resources),
        );
      });

      it(`${name}: a failed call-graph leaves the finished dependency-graph's result in the answer and the record`, async () => {
        const server = new RunningServer(set, 'call-graph');
        const answer = summaryOf(
          await runScript(codeOf(set, name), args, server),
        );
        assert.equal(answer.call_graph_uri, undefined);
        assert.equal(
          answer.dependency_graph_uri,
          resultOf(server, 'dependency-graph').graph_uri,
        );
        assert.deepEqual(
          listOf(answer.failed).map((each) => objectOf(each).script),
          [`${LIBRARY}call-graph.js`],
        );
        assert.ok(server.described(label) !== undefined);
      });
    }
  });
}

describe('the composing scripts in the catalog', () => {
  for (const served of [{}, { set: compactSet }]) {
    it(`listed where a script may run a script, absent at nesting depth 0 (${served.set === undefined ? 'core' : 'compact'})`, async () => {
      const library = scriptLibraryProvider();
      const uris = (view: Awaited<ReturnType<typeof viewOf>>): string[] =>
        library.list(view).map((entry) => entry.uri);
      const catalog = (view: Awaited<ReturnType<typeof viewOf>>): string => {
        const read = library.read('mcp-abap://library/analysis', view);
        assert.ok(read !== undefined, 'the catalog is served');
        return read.text;
      };
      const open = await viewOf({ ...served, nestingDepth: 1 });
      const flat = await viewOf({ ...served, nestingDepth: 0 });
      for (const { name, runs } of USE_CASES) {
        const uri = `${LIBRARY}${name}.js`;
        const composition = `## composition: ${[name, ...runs].join(', ')}\n`;
        assert.ok(uris(open).includes(uri), `${name} listed`);
        assert.ok(catalog(open).includes(`\n## ${name}\n`), name);
        assert.ok(catalog(open).includes(composition), composition);
        assert.ok(
          catalog(open).includes(`script_uri: '${uri}', args: { root }`),
          `${name}: the example supplies a scope`,
        );
        assert.equal(uris(flat).includes(uri), false, `${name} not listed`);
        assert.equal(catalog(flat).includes(`\n## ${name}\n`), false, name);
        assert.equal(catalog(flat).includes(composition), false, composition);
        // The scripts it runs stay.
        for (const each of runs) {
          assert.ok(uris(flat).includes(`${LIBRARY}${each}.js`), each);
        }
      }
    });
  }
});
