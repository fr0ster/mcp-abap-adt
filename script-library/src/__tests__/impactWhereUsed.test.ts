/**
 * `analysis/<set>/impact.js` over the served where-used entry itself: the
 * answers are the handler's own (`detail: full`), over a connection that
 * plays SAP, so the script reads the shape a server gives it and never a
 * hand-made one. The main list is SAP's own, recorded on premise
 * (`where-used-wdyn-same-names`: one function module, 43 usages).
 *
 * The line answers are played in SAP's measured form (`usageSnippets.ts`):
 * one `codeSnippetObject` per identifier asked, with its lines; an
 * identifier of `DROPPED` is left out of a request that holds several, as
 * SAP was seen to do, and answered when asked alone.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import { readParentMessage } from '../../../script-runs/src/runner/wire';
import { corpusBody } from '../../../src/__tests__/helpers/adtCorpus';
import {
  type RecordedRequest,
  recordingConnection,
} from '../../../src/__tests__/helpers/recordingConnection';
import { servedEntries } from '../../../src/__tests__/helpers/servedEntries';
import {
  createBatchAvailability,
  NO_BATCH_ENDPOINT_STATUS,
} from '../../../src/lib/batch/availability';
import { USAGE_SNIPPETS_URL } from '../../../src/lib/strategies/usageSnippets';
import { declareSystemKind } from '../../../src/lib/systemKind';
import { FixtureServer } from './fixtures/analysisCorpus';
import {
  arg,
  type Call,
  codeOf,
  listOf,
  objectOf,
  resourceOf,
  SETS,
  type SetName,
} from './parallelFixture';
import { runScript } from './quickjsRun';

const CASE = 'where-used-wdyn-same-names';
const MODULE_DOCUMENT = corpusBody(`${CASE}--01-function-module`);
const MODULE_LIST = corpusBody(`${CASE}--02-informationsystem-usagereferences`);
/** The recorded list's target and how many usages it holds. */
const MODULE = { type: 'FUNC', name: 'BAPI_USER_GET_DETAIL', group: 'SU_USER' };
const MODULE_KEY = 'FUGR/FF SU_USER|BAPI_USER_GET_DETAIL';
const USAGES = 43;

/** One usage of a played list. */
interface Usage {
  readonly uri: string;
  readonly name?: string;
  readonly type?: string;
  readonly parentUri?: string;
  readonly identifier?: string;
  /** A node SAP groups usages under: no usage itself. */
  readonly node?: true;
}

/** A where-used document of `usages`, `total` the count SAP states. */
function listOfUsages(usages: readonly Usage[], total?: number): string {
  const rows = usages.map((usage) => {
    const parent =
      usage.parentUri === undefined ? '' : ` parentUri="${usage.parentUri}"`;
    const used = usage.node ? '' : ' usageInformation="gradeDirect"';
    const type =
      usage.type === undefined ? '' : ` adtcore:type="${usage.type}"`;
    const identifier =
      usage.identifier === undefined
        ? ''
        : `<objectIdentifier>${usage.identifier}</objectIdentifier>`;
    return `<u:referencedObject uri="${usage.uri}"${parent}${used}><u:adtObject adtcore:name="${usage.name ?? ''}"${type} xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:packageRef adtcore:type="DEVC/K" adtcore:name="ZEXT_PKG"/></u:adtObject>${identifier}</u:referencedObject>`;
  });
  return `<?xml version="1.0" encoding="utf-8"?><u:usageReferenceResult numberOfResults="${total ?? usages.filter((usage) => !usage.node).length}" xmlns:u="http://www.sap.com/adt/ris/usageReferences"><u:referencedObjects>${rows.join('')}</u:referencedObjects></u:usageReferenceResult>`;
}

/** The identifiers a `usageSnippets` request asks, in its order. */
function askedOf(request: RecordedRequest): string[] {
  const open = '<usagereferences:objectIdentifier optional="false">';
  return String(request.data)
    .split(open)
    .slice(1)
    .map((rest) => rest.slice(0, rest.indexOf('<')));
}

/** What SAP is played to answer. */
interface Played {
  /** The where-used documents, by a part of the target's address. */
  readonly lists: Readonly<Record<string, string>>;
  /** The lines of an identifier: its snippets, `undefined` for none said. */
  readonly lines?: (identifier: string) => readonly string[] | undefined;
  /** Left out of a request that holds several. */
  readonly dropped?: ReadonlySet<string>;
  /** Asked in a request, the request is refused. */
  readonly refused?: ReadonlySet<string>;
}

/** A snippet at `line` of `include` (`…#name=M1;` a method's own lines). */
const snippetOf = (include: string, line: number, content: string): string =>
  `<u:codeSnippet uri="${include}${include.includes('#') ? '' : '#'}start=${line},1;end=${line},9" matches="1-9,gradeDirect"><content>${content}</content></u:codeSnippet>`;

/** The line every identifier has unless a case says otherwise. */
const usualLine = (identifier: string): string[] => [
  snippetOf('/sap/bc/adt/x/source/main', 7, `  USE ${identifier}.`),
];

/** The fixture server, where-used answered by the served entries over a played SAP. */
class WhereUsedServer extends FixtureServer {
  readonly requests: RecordedRequest[] = [];
  constructor(private readonly sap: Played) {
    super();
  }

  private played(request: RecordedRequest): { data: string; status?: number } {
    this.requests.push(request);
    if (request.url === USAGE_SNIPPETS_URL) {
      const asked = askedOf(request);
      if (asked.some((each) => this.sap.refused?.has(each))) {
        return { data: 'refused', status: 500 };
      }
      const objects = asked.flatMap((identifier) => {
        if (asked.length > 1 && this.sap.dropped?.has(identifier)) return [];
        const lines = (this.sap.lines ?? usualLine)(identifier);
        return lines === undefined
          ? []
          : [
              `<u:codeSnippetObject><objectIdentifier>${identifier}</objectIdentifier><u:codeSnippets>${lines.join('')}</u:codeSnippets></u:codeSnippetObject>`,
            ];
      });
      return {
        data: `<?xml version="1.0" encoding="utf-8"?><u:usageSnippetResult xmlns:u="http://www.sap.com/adt/ris/usageReferences"><u:codeSnippetObjects>${objects.join('')}</u:codeSnippetObjects></u:usageSnippetResult>`,
      };
    }
    if (request.url.includes('/usageReferences')) {
      const address = decodeURIComponent(request.url);
      const list = Object.entries(this.sap.lists).find(([part]) =>
        address.includes(part),
      );
      assert.ok(list !== undefined, `no list for ${address}`);
      return { data: list[1] };
    }
    // The group check of a function module.
    return { data: MODULE_DOCUMENT };
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    if (!whereUsed({ name, args })) return super.answer(name, args);
    const entry = servedEntries('onprem').get(name);
    assert.ok(entry !== undefined, name);
    const connection = recordingConnection(
      Array.from(
        { length: 40 },
        () => (request: RecordedRequest) => this.played(request),
      ),
    );
    declareSystemKind(connection, 'onprem');
    // Sequential reads, so each request is seen as itself.
    const batchAvailability = createBatchAvailability();
    batchAvailability.noteOuterStatus(NO_BATCH_ENDPOINT_STATUS);
    const result = await entry.call(
      { connection, batchAvailability },
      objectOf(args),
    );
    const message = readParentMessage({
      type: 'answer',
      id: 1,
      result: JSON.parse(JSON.stringify(result)),
    });
    assert.ok(message?.type === 'answer', JSON.stringify(result));
    return message.result;
  }

  /** The where-used lists read, and the line requests, each its identifiers. */
  get lists(): number {
    return this.requests.filter((each) => each.url.includes('usageReferences?'))
      .length;
  }
  get lineRequests(): string[][] {
    return this.requests
      .filter((each) => each.url === USAGE_SNIPPETS_URL)
      .map(askedOf);
  }
}

/** Whether `call` is a where-used call of either set. */
const whereUsed = (call: Call): boolean =>
  call.name === 'GetWhereUsed' ||
  (call.name === 'HandlerSystem' && arg(call, 'action') === 'where_used');

/** The graph of `targets` (their direct users) on `server`, and the answer. */
async function graphOf(
  set: SetName,
  server: WhereUsedServer,
  targets: JsonValue[],
): Promise<{ graph: JsonObject; answer: JsonObject }> {
  const answer = objectOf(
    await runScript(codeOf(set, 'impact'), { targets, depth: 1 }, server),
  );
  return { graph: resourceOf(server, answer, 'graph_uri'), answer };
}

for (const set of SETS) {
  describe(`analysis/${set}/impact.js over the served where-used`, () => {
    it('every usage of the recorded list is an edge with its include, line and statement', async () => {
      const server = new WhereUsedServer({
        lists: { '/fmodules/bapi_user_get_detail': MODULE_LIST },
      });
      const { graph } = await graphOf(set, server, [MODULE]);
      const edges = listOf(graph.edges).map(objectOf);
      assert.equal(edges.filter((edge) => edge.line === 7).length, USAGES);
      assert.equal(edges.length, USAGES);
      for (const edge of edges) {
        assert.equal(edge.target, MODULE_KEY);
        assert.equal(edge.include, '/sap/bc/adt/x/source/main');
        assert.equal(edge.line, 7);
        assert.ok(String(edge.statement).startsWith('USE ABAPFullName;'));
      }
      assert.deepEqual(graph.gaps, []);
      // One list, then the lines by the list's own identifiers, each once.
      assert.equal(server.lists, 1);
      const asked = server.lineRequests;
      assert.deepEqual(
        asked.map((each) => each.length),
        [...Array.from({ length: 10 }, () => 4), 3],
      );
      assert.equal(new Set(asked.flat()).size, USAGES);
    });

    /** Two usages in methods of one class, one in a program, one in a table. */
    const CLASS = '/sap/bc/adt/oo/classes/zcl_user';
    const TARGET = { type: 'CLAS', name: 'ZCL_T' };
    const TARGET_KEY = 'CLAS/OC ZCL_T';
    const USED: readonly Usage[] = [
      { uri: CLASS, name: 'ZCL_USER', type: 'CLAS/OC', node: true },
      { uri: `${CLASS}#m1`, name: 'M1', parentUri: CLASS, identifier: 'ID-M1' },
      { uri: `${CLASS}#m2`, name: 'M2', parentUri: CLASS, identifier: 'ID-M2' },
      { uri: '/p/zuser', name: 'ZUSER', type: 'PROG/P', identifier: 'ID-P' },
      { uri: '/t/ztab', name: 'ZTAB', type: 'TABL/DT', identifier: 'ID-T' },
    ];
    const LISTS = { '/classes/zcl_t': listOfUsages(USED) };
    const LINES: Readonly<Record<string, readonly string[]>> = {
      // The same line in two methods, each counted in its method: two sites.
      'ID-M1': [
        snippetOf(`${CLASS}/source/main#name=M1;`, 2, 'DATA o TYPE zcl_t.'),
        snippetOf(`${CLASS}/source/main#name=M1;`, 5, 'CREATE OBJECT o.'),
      ],
      'ID-M2': [
        snippetOf(`${CLASS}/source/main#name=M2;`, 2, 'DATA o TYPE zcl_t.'),
      ],
      'ID-P': [snippetOf('/p/zuser/source/main', 3, 'zcl_t=&gt;run( ).')],
      'ID-T': [],
    };
    const lines = (identifier: string) => LINES[identifier];

    /** The graph's edges as `user include:line statement`. */
    const sitesOf = (graph: JsonObject): string[] =>
      listOf(graph.edges)
        .map(objectOf)
        .map(
          (edge) =>
            `${String(edge.user)} ${String(edge.include)}:${String(edge.line)} ${String(edge.statement)}`,
        );
    const CLASS_SITES = [
      `CLAS/OC ZCL_USER ${CLASS}/source/main:2 DATA o TYPE zcl_t.`,
      `CLAS/OC ZCL_USER ${CLASS}/source/main:5 CREATE OBJECT o.`,
      `CLAS/OC ZCL_USER ${CLASS}/source/main:2 DATA o TYPE zcl_t.`,
    ];
    const PROGRAM_SITE = 'PROG/P ZUSER /p/zuser/source/main:3 zcl_t=>run( ).';

    it('an edge per site, the usages of a class in its methods under the class; a usage with no line is a gap and an edge without a place', async () => {
      const server = new WhereUsedServer({ lists: LISTS, lines });
      const { graph, answer } = await graphOf(set, server, [TARGET]);
      assert.deepEqual(sitesOf(graph), [
        ...CLASS_SITES,
        PROGRAM_SITE,
        'TABL/DT ZTAB null:null null',
      ]);
      assert.equal(answer.users, 3);
      const gaps = listOf(graph.gaps).map(objectOf);
      assert.deepEqual(
        gaps.map(({ target, user, code, usages }) => [
          target,
          user,
          code,
          usages,
        ]),
        [[TARGET_KEY, 'TABL/DT ZTAB', 'line_absent', ['/t/ztab']]],
      );
      // The pack, then the one that came without a line, alone.
      assert.equal(server.lists, 1);
      assert.deepEqual(server.lineRequests, [
        ['ID-M1', 'ID-M2', 'ID-P', 'ID-T'],
        ['ID-T'],
      ]);
    });

    it('a usage SAP leaves out of a pack is asked alone and has its line; one left out alone too is a gap', async () => {
      const served = new WhereUsedServer({
        lists: LISTS,
        lines,
        dropped: new Set(['ID-P']),
      });
      const found = await graphOf(set, served, [TARGET]);
      assert.ok(sitesOf(found.graph).includes(PROGRAM_SITE));
      assert.deepEqual(served.lineRequests.slice(1), [['ID-P'], ['ID-T']]);

      const silent = new WhereUsedServer({
        lists: LISTS,
        lines: (identifier) =>
          identifier === 'ID-P' ? undefined : LINES[identifier],
      });
      const { graph } = await graphOf(set, silent, [TARGET]);
      const gap = listOf(graph.gaps)
        .map(objectOf)
        .find((each) => each.user === 'PROG/P ZUSER');
      assert.equal(gap?.code, 'line_absent');
      assert.ok(String(gap?.message).includes('left the usage out'));
    });

    it('a refused line read is a gap for each of its users, the lines not asked again; the users stay', async () => {
      const server = new WhereUsedServer({
        lists: LISTS,
        lines,
        refused: new Set(['ID-M1']),
      });
      const { graph, answer } = await graphOf(set, server, [TARGET]);
      assert.equal(answer.users, 3);
      assert.deepEqual(
        listOf(graph.gaps)
          .map(objectOf)
          .map((gap) => [gap.user, gap.code]),
        [
          ['CLAS/OC ZCL_USER', 'lines_failed'],
          ['PROG/P ZUSER', 'lines_failed'],
          ['TABL/DT ZTAB', 'lines_failed'],
        ],
      );
      assert.equal(server.lineRequests.length, 1);
    });

    it('a count above the list, and a usage no object is named for, are gaps', async () => {
      const server = new WhereUsedServer({
        lists: {
          '/classes/zcl_t': listOfUsages(
            [
              {
                uri: '/p/zuser',
                name: 'ZUSER',
                type: 'PROG/P',
                identifier: 'ID-P',
              },
              { uri: '/x/lost', identifier: 'ID-X' },
            ],
            5,
          ),
        },
        lines,
      });
      const { graph } = await graphOf(set, server, [TARGET]);
      assert.deepEqual(listOf(graph.gaps).map(objectOf), [
        {
          target: TARGET_KEY,
          code: 'usages_missing',
          message: 'SAP counts 5 usages, its list holds 2',
        },
        {
          target: TARGET_KEY,
          code: 'user_unresolved',
          message: 'SAP names no object for the usage at /x/lost',
        },
      ]);
      assert.deepEqual(sitesOf(graph), [PROGRAM_SITE]);
    });

    it('a target given twice is one: asked once, its edges and users counted once', async () => {
      const once = new WhereUsedServer({ lists: LISTS, lines });
      const twice = new WhereUsedServer({ lists: LISTS, lines });
      const single = await graphOf(set, once, [TARGET]);
      const double = await graphOf(set, twice, [
        TARGET,
        { type: 'clas', name: 'zcl_t' },
      ]);
      assert.deepEqual(double.graph, single.graph);
      assert.equal(double.answer.targets, 1);
      assert.equal(double.answer.users, 3);
      assert.equal(twice.lists, 1);
    });

    it('a function module in another group, and one not found, are gaps; the other targets are answered', async () => {
      const server = new WhereUsedServer({ lists: LISTS, lines });
      const { graph, answer } = await graphOf(set, server, [
        { type: 'FUNC', name: 'Z_NOWHERE' },
        // The recorded metadata names the group SU_USER.
        { type: 'FUNC', name: MODULE.name, group: 'ZOTHER' },
        TARGET,
      ]);
      assert.equal(answer.users, 3);
      assert.ok(sitesOf(graph).includes(PROGRAM_SITE));
      assert.deepEqual(
        listOf(graph.gaps)
          .map(objectOf)
          .slice(0, 2)
          .map((gap) => [gap.target, gap.code]),
        [
          ['FUGR/FF Z_NOWHERE', 'target_not_found'],
          [`FUGR/FF ZOTHER|${MODULE.name}`, 'where_used_failed'],
        ],
      );
    });

    it('a function module that uses the target is named by the group in its address, not by the package it hangs under', async () => {
      const server = new WhereUsedServer({
        lists: {
          '/classes/zcl_t': listOfUsages([
            { uri: '/d/zpkg', name: 'ZEXT_PKG', type: 'DEVC/K', node: true },
            {
              uri: '/sap/bc/adt/functions/groups/zfg/fmodules/z_call',
              name: 'Z_CALL',
              type: 'FUGR/FF',
              parentUri: '/d/zpkg',
              identifier: 'ID-P',
            },
          ]),
        },
        lines,
      });
      const { graph } = await graphOf(set, server, [TARGET]);
      assert.equal(objectOf(listOf(graph.edges)[0]).user, 'FUGR/FF ZFG|Z_CALL');
    });
  });
}
