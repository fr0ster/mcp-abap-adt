/**
 * `analysis/collect-facts.js` in each set, run in QuickJS through
 * script-runs' job pump against the fixture corpus
 * (`fixtures/analysisCorpus.ts`): the fake answers the run tool by running
 * the named library script in QuickJS on the same fake, as a nested run
 * does — so development-overview runs its own scripts below it. The runs
 * made and their order, the answer holding what each stage gave, a failed
 * stage named with the others kept, nothing created, and the catalog
 * listing it only where its runs reach two levels down.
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
import { runScript, summaryOf } from './quickjsRun';
import { runAnswerOf, runItemOf, runToolOf } from './runTool';
import { compactSet, viewOf } from './stand';

const SETS = ['core', 'compact'] as const;
type SetName = (typeof SETS)[number];

const LIBRARY = 'mcp-abap://library/analysis/';
const URI = `${LIBRARY}collect-facts.js`;
const SYSTEM = 'FIX';
const ROOT = { type: 'PROG', name: 'ZROOT' };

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
  readonly result: JsonObject;
}

/**
 * The fixture server that also answers the set's run tool: the script
 * named by `script_uri` runs in QuickJS on this same fake, at any depth,
 * and the call answers the run's document — `finished` with its result, or
 * `failed` with its error. The script named `failing` ends failed without
 * running.
 */
class RunningServer extends FixtureServer {
  readonly ran: InnerRun[] = [];

  constructor(
    private readonly set: SetName,
    private readonly failing?: string,
  ) {
    super();
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    if (name !== runToolOf(this.set)) return super.answer(name, args);
    const call = runItemOf(name, args);
    const uri = stringOf(call.script_uri);
    assert.ok(uri.startsWith(LIBRARY), uri);
    const script = uri.slice(LIBRARY.length, -'.js'.length);
    const run = { handle: 'h', started_at: '2026-12-21T00:00:00Z' };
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
      await runScript(codeOf(this.set, script), objectOf(call.args), this),
    );
    this.ran.push({ uri, result: summaryOf(result) });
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

/** The runs asked for, at every level, in the order they were asked: `[script, args]`. */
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

/** Runs collect-facts in `set` with `args` on a fresh running server. */
async function specify(
  set: SetName,
  args: JsonObject,
  failing?: string,
): Promise<{ answer: JsonObject; server: RunningServer }> {
  const server = new RunningServer(set, failing);
  const answer = summaryOf(
    await runScript(codeOf(set, 'collect-facts'), args, server),
  );
  return { answer, server };
}

/**
 * What creates, changes, activates, locks or runs an object in SAP, by the
 * tool's name in either set: a read envelope is a read.
 */
function creates(tool: string): boolean {
  const bare = tool.startsWith('Handler') ? tool.slice('Handler'.length) : tool;
  return (
    (bare.startsWith('Create') && tool !== 'CreateReadEnvelope') ||
    [
      'Update',
      'Delete',
      'Activate',
      'Lock',
      'Unlock',
      'RuntimeRun',
      'ProfileRun',
      'Transport',
    ].some((prefix) => bare.startsWith(prefix))
  );
}

for (const set of SETS) {
  describe(`analysis/${set}: collect-facts`, () => {
    it('declares in @runs development-overview and code-facts, and calls the run tool and WriteResource alone', () => {
      const header = parseHeader(codeOf(set, 'collect-facts'));
      assert.ok(!('problems' in header), JSON.stringify(header));
      assert.deepEqual(header.runs, [
        'analysis/development-overview',
        'analysis/code-facts',
      ]);
      assert.deepEqual(
        header.calls.map((call) => call.tool),
        [
          runToolOf(set),
          set === 'compact' ? 'HandlerResource' : 'WriteResource',
        ],
      );
    });

    it('runs development-overview with the scope, its scripts below it, then code-facts on its corpus index; answers what both gave', async () => {
      const { answer, server } = await specify(set, { root: ROOT });
      const corpus = resultOf(server, 'corpus');
      const index = stringOf(corpus.index_uri);
      // A root without depth reads the object with its includes: depth 0.
      assert.deepEqual(runsAsked(set, server), [
        [`${LIBRARY}development-overview.js`, { root: ROOT, depth: 0 }],
        [`${LIBRARY}corpus.js`, { root: ROOT, depth: 0 }],
        [`${LIBRARY}call-graph.js`, { index }],
        [`${LIBRARY}dependency-graph.js`, { index }],
        [`${LIBRARY}code-facts.js`, { index }],
      ]);
      const explained = resultOf(server, 'development-overview');
      const facts = resultOf(server, 'code-facts');
      assert.deepEqual(answer.facts, explained.facts);
      assert.deepEqual(answer.tables, {
        overview_uri: facts.overview_uri,
        facts_uri: facts.facts_uri,
        ...(facts.gaps_uri === undefined ? {} : { gaps_uri: facts.gaps_uri }),
        rows: facts.counts,
        evidence: facts.evidence,
      });
      for (const key of [
        'index_uri',
        'overview_uri',
        'candidates_uri',
        'call_overview_uri',
        'dependency_overview_uri',
      ]) {
        assert.equal(answer[key], explained[key], key);
      }
      assert.equal(answer.runs, 4);
      assert.deepEqual(Object.keys(objectOf(answer.counts)), [
        'corpus',
        'call-graph',
        'dependency-graph',
        'code-facts',
      ]);
      assert.equal(answer.failed, undefined);
      assert.equal(answer.system, SYSTEM);
      assert.equal(objectOf(listOf(answer.next)[0]).read, facts.overview_uri);
      // Every resource either stage wrote is listed, and the record of its own runs.
      const listed = listOf(answer.resources).map((each) =>
        stringOf(objectOf(each).uri),
      );
      // What `resources` lists is no step again, but the one to read first; the rows by table are in `tables` alone.
      assert.deepEqual(
        listOf(answer.next)
          .slice(1)
          .map((step) => objectOf(step).read)
          .filter((uri) => uri !== undefined && listed.includes(String(uri))),
        [],
      );
      assert.equal(
        objectOf(objectOf(answer.counts)['code-facts']).counts,
        undefined,
      );
      assert.ok(objectOf(answer.tables).rows !== undefined);
      for (const stage of [explained, facts]) {
        for (const each of listOf(stage.resources)) {
          assert.ok(listed.includes(stringOf(objectOf(each).uri)));
        }
      }
      const record = server.resources.get(stringOf(answer.runs_uri));
      assert.ok(record !== undefined);
      assert.deepEqual(
        listOf(objectOf(JSON.parse(record.text)).runs).map(
          (each) => objectOf(each).script,
        ),
        [`${LIBRARY}development-overview.js`, `${LIBRARY}code-facts.js`],
      );
      // No unit's code is in the answer: it stays in the corpus's resources.
      const text = JSON.stringify(answer);
      for (const { unit } of CODE_UNITS) {
        assert.equal(
          text.includes(JSON.stringify(unit.text).slice(1, -1)),
          false,
        );
      }
    });

    it('a root with depth passes it to development-overview and the corpus as given', async () => {
      for (const depth of [1, 3]) {
        const { server } = await specify(set, { root: ROOT, depth });
        assert.deepEqual(runsAsked(set, server).slice(0, 2), [
          [`${LIBRARY}development-overview.js`, { root: ROOT, depth }],
          [`${LIBRARY}corpus.js`, { root: ROOT, depth }],
        ]);
      }
    });

    it('depth with packages or a transport is refused before calling any tool', async () => {
      for (const scope of [
        { packages: [PACKAGE], depth: 0 },
        { transport: DEVELOPMENT_TRANSPORT, depth: 1 },
      ]) {
        const server = new RunningServer(set);
        await assert.rejects(
          runScript(codeOf(set, 'collect-facts'), scope, server),
          { message: 'the script failed: depth: only applies with root' },
        );
        assert.deepEqual(server.calls, []);
      }
    });

    it('passes packages with their transports, or a transport, to development-overview as given, with no depth', async () => {
      const packages = await specify(set, {
        packages: [PACKAGE],
        transports: [DEVELOPMENT_TRANSPORT],
      });
      assert.deepEqual(runsAsked(set, packages.server)[0], [
        `${LIBRARY}development-overview.js`,
        { packages: [PACKAGE], transports: [DEVELOPMENT_TRANSPORT] },
      ]);
      assert.equal(
        runsAsked(set, packages.server).at(-1)?.[0],
        `${LIBRARY}code-facts.js`,
      );
      assert.equal(
        packages.answer.development_uri,
        resultOf(packages.server, 'development').development_uri,
      );
      // The corpus reads the development as before: no depth.
      assert.deepEqual(
        runsAsked(set, packages.server).find(
          ([uri]) => uri === `${LIBRARY}corpus.js`,
        ),
        [
          `${LIBRARY}corpus.js`,
          { development: packages.answer.development_uri },
        ],
      );
      const transport = await specify(set, {
        transport: DEVELOPMENT_TRANSPORT,
      });
      assert.deepEqual(runsAsked(set, transport.server).slice(0, 2), [
        [
          `${LIBRARY}development-overview.js`,
          { transport: DEVELOPMENT_TRANSPORT },
        ],
        [`${LIBRARY}corpus.js`, { transport: DEVELOPMENT_TRANSPORT }],
      ]);
    });

    it('refuses mixed scopes before calling any tool', async () => {
      const server = new RunningServer(set);
      await assert.rejects(
        runScript(
          codeOf(set, 'collect-facts'),
          { root: ROOT, transport: DEVELOPMENT_TRANSPORT },
          server,
        ),
        {
          message:
            'the script failed: Give one of root, packages or transport.',
        },
      );
      assert.deepEqual(server.calls, []);
    });

    it('creates nothing: no call at any level creates, changes or runs an object; it writes resources alone', async () => {
      for (const args of [
        { root: ROOT },
        { packages: [PACKAGE] },
        { transport: DEVELOPMENT_TRANSPORT },
      ]) {
        const { server } = await specify(set, args);
        const called = [...new Set(server.calls.map((call) => call.name))];
        assert.ok(
          server.calls.some((call) =>
            isStoreCall(call.name, call.args, 'write'),
          ),
          JSON.stringify(called),
        );
        assert.deepEqual(
          called.filter(creates),
          [],
          `${JSON.stringify(args)}: ${JSON.stringify(called)}`,
        );
      }
    });

    it('a failed code-facts keeps what development-overview gave and names the stage with the step to run it again', async () => {
      const { answer, server } = await specify(
        set,
        { root: ROOT },
        'code-facts',
      );
      const explained = resultOf(server, 'development-overview');
      assert.deepEqual(answer.facts, explained.facts);
      assert.equal(answer.index_uri, explained.index_uri);
      assert.equal(answer.tables, undefined);
      assert.equal(answer.runs, 3);
      const [failed, ...more] = listOf(answer.failed).map(objectOf);
      assert.deepEqual(more, []);
      assert.ok(failed !== undefined);
      assert.deepEqual(
        [failed.script, failed.state, failed.error],
        [
          `${LIBRARY}code-facts.js`,
          'failed',
          { message: 'code-facts failed in the fixture' },
        ],
      );
      const again = listOf(answer.next)
        .map(objectOf)
        .find((step) => step.run === `${LIBRARY}code-facts.js`);
      assert.deepEqual(again?.args, { index: explained.index_uri });
      assert.equal(
        objectOf(listOf(answer.next)[0]).read,
        explained.overview_uri,
      );
    });

    it('a failed stage inside development-overview is named, and code-facts still reads the corpus', async () => {
      const { answer, server } = await specify(
        set,
        { root: ROOT },
        'call-graph',
      );
      assert.deepEqual(
        listOf(answer.failed).map((each) => objectOf(each).script),
        [`${LIBRARY}call-graph.js`],
      );
      assert.equal(
        objectOf(answer.tables).overview_uri,
        resultOf(server, 'code-facts').overview_uri,
      );
      assert.equal(answer.call_overview_uri, undefined);
    });

    it('where development-overview reads no corpus index, code-facts is named not run beside the failed corpus', async () => {
      const { answer, server } = await specify(
        set,
        { packages: [PACKAGE] },
        'corpus',
      );
      assert.equal(
        runsAsked(set, server).some(
          ([uri]) => uri === `${LIBRARY}code-facts.js`,
        ),
        false,
      );
      assert.equal(
        answer.development_uri,
        resultOf(server, 'development').development_uri,
      );
      assert.deepEqual(
        listOf(answer.failed).map((each) => {
          const { script, state } = objectOf(each);
          return [script, state];
        }),
        [
          [`${LIBRARY}corpus.js`, 'failed'],
          [`${LIBRARY}code-facts.js`, 'not run'],
        ],
      );
      assert.equal(answer.tables, undefined);
    });

    it('a failed development-overview ends it with that stage’s error: nothing else runs, nothing is written', async () => {
      const server = new RunningServer(set, 'development-overview');
      const failed = assert.rejects(
        runScript(codeOf(set, 'collect-facts'), { root: ROOT }, server),
        (thrown: unknown) => {
          assert.ok(thrown instanceof Error);
          const prefix = 'the script failed: ';
          assert.ok(thrown.message.startsWith(prefix), thrown.message);
          assert.deepEqual(JSON.parse(thrown.message.slice(prefix.length)), {
            script: `${LIBRARY}development-overview.js`,
            state: 'failed',
            error: { message: 'development-overview failed in the fixture' },
          });
          return true;
        },
      );
      await failed;
      assert.deepEqual(
        runsAsked(set, server).map(([uri]) => uri),
        [`${LIBRARY}development-overview.js`],
      );
      assert.equal(
        server.calls.some((call) => isStoreCall(call.name, call.args, 'write')),
        false,
      );
    });
  });
}

describe('collect-facts in the catalog', () => {
  for (const served of [{}, { set: compactSet }]) {
    it(`listed where its runs reach two levels down, not at depth 1, where development-overview is (${served.set === undefined ? 'core' : 'compact'})`, async () => {
      const library = scriptLibraryProvider();
      const uris = async (nestingDepth: number): Promise<string[]> =>
        library
          .list(await viewOf({ ...served, nestingDepth }))
          .map((entry) => entry.uri);
      const explain = `${LIBRARY}development-overview.js`;
      assert.ok((await uris(1)).includes(explain));
      assert.equal((await uris(1)).includes(URI), false);
      assert.ok((await uris(2)).includes(URI));
      // The default depth (3) lists it.
      assert.ok(
        library
          .list(await viewOf({ ...served }))
          .some((entry) => entry.uri === URI),
        'listed at the default depth',
      );
      const deep = await viewOf({ ...served, nestingDepth: 2 });
      const catalog = library.read('mcp-abap://library/analysis', deep);
      assert.ok(catalog !== undefined);
      assert.ok(catalog.text.includes('\n## collect-facts\n'));
      assert.ok(
        catalog.text.includes(
          '## composition: collect-facts, development-overview, code-facts\n',
        ),
      );
      assert.ok(
        library.scriptInterfaces?.(deep).some((each) => each.uri === URI),
        'the run tools and FindScript list it',
      );
    });
  }
});
