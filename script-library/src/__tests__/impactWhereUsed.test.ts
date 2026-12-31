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
 * SAP was seen to do, and answered when asked alone. The sources of the users
 * are played by their address (`sources`), 404 for any other; they are read
 * through a script run of a real instance of the set (`runWorld`), so the
 * envelopes and the batches are the run's own and the requests are counted as
 * they leave.
 */
process.env.SAP_SYSTEM_TYPE = 'onprem';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compactToolSets } from '../../../compact/src/launcher';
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
import {
  type RunWorldCall,
  runWorld,
} from '../../../src/__tests__/helpers/runWorld';
import { servedEntries } from '../../../src/__tests__/helpers/servedEntries';
import {
  createBatchAvailability,
  NO_BATCH_ENDPOINT_STATUS,
} from '../../../src/lib/batch/availability';
import { USAGE_SNIPPETS_URL } from '../../../src/lib/strategies/usageSnippets';
import { declareSystemKind } from '../../../src/lib/systemKind';
import { fullToolSet } from '../../../src/lib/toolSet';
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
  /** SAP's list names no package for it. */
  readonly noPackage?: true;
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
    const inPackage = usage.noPackage
      ? ''
      : '<adtcore:packageRef adtcore:type="DEVC/K" adtcore:name="ZEXT_PKG"/>';
    return `<u:referencedObject uri="${usage.uri}"${parent}${used}><u:adtObject adtcore:name="${usage.name ?? ''}"${type} xmlns:adtcore="http://www.sap.com/adt/core">${inPackage}</u:adtObject>${identifier}</u:referencedObject>`;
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
  /** The where-used documents, by a part of the target's address; an empty one is a refused read. */
  readonly lists: Readonly<Record<string, string>>;
  /** The lines of an identifier: its snippets, `undefined` for none said. */
  readonly lines?: (identifier: string) => readonly string[] | undefined;
  /** Left out of a request that holds several. */
  readonly dropped?: ReadonlySet<string>;
  /** The sources by their address, read for the lines that name a target. */
  readonly sources?: Readonly<Record<string, string>>;
  /** What a search of a name finds, `type package`, by the name; nothing for any other. Given, the searches are the served entries' own. */
  readonly found?: Readonly<Record<string, string>>;
  /** Asked in a request, the request is refused. */
  readonly refused?: ReadonlySet<string>;
  /** Asked alone, the request is refused. */
  readonly refusedAlone?: string;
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
  /** The run's calls, and the connections it opened. */
  private run:
    | Promise<{
        call: RunWorldCall;
        sent: () => { envelopes: number[]; alone: number };
      }>
    | undefined;

  constructor(
    private readonly set: SetName,
    private readonly sap: Played,
  ) {
    super();
  }

  private runOf() {
    this.run ??= (async () => {
      const toolSet = this.set === 'core' ? fullToolSet : compactToolSets.rw;
      const world = await runWorld(toolSet, {
        answer: (inner) => {
          const { status = 200, data } = this.played({
            method: inner.method,
            url: inner.url,
            data: inner.body,
          });
          return {
            status,
            headers: { 'content-type': 'text/plain' },
            body: data,
          };
        },
      });
      const { call } = await world.run();
      const sent = () => ({
        envelopes: world.fresh.flatMap((fake) =>
          fake.envelopes.map((envelope) => envelope.parts.length),
        ),
        alone: world.fresh
          .flatMap((fake) => fake.directs)
          .filter((request) => !request.url.includes('systeminformation'))
          .length,
      });
      return { call, sent };
    })();
    return this.run;
  }

  /** The requests that read sources: each envelope's number of reads, and those sent by themselves. */
  async sent() {
    return (await this.runOf()).sent();
  }

  override async served(
    name: string,
    args: JsonValue,
    session: number,
  ): Promise<McpResult> {
    if (!sourceRead({ name, args })) return this.answer(name, args);
    const { call } = await this.runOf();
    const { answer } = await call(name, objectOf(args), session);
    const message = readParentMessage({
      type: 'answer',
      id: 1,
      result: JSON.parse(JSON.stringify(answer)),
    });
    assert.ok(message?.type === 'answer', JSON.stringify(answer));
    return message.result;
  }

  private played(request: RecordedRequest): { data: string; status?: number } {
    this.requests.push(request);
    if (request.url === USAGE_SNIPPETS_URL) {
      const asked = askedOf(request);
      if (
        asked.some((each) => this.sap.refused?.has(each)) ||
        (asked.length === 1 && asked[0] === this.sap.refusedAlone)
      ) {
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
      if (list[1] === '') return { data: 'refused', status: 500 };
      return { data: list[1] };
    }
    if (request.url.includes('/informationsystem/search')) {
      const name = (
        new URL(request.url, 'http://sap').searchParams.get('query') ?? ''
      ).toUpperCase();
      const [type, inPackage] = this.sap.found?.[name]?.split(' ') ?? [];
      return {
        data: `<?xml version="1.0" encoding="utf-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">${
          type === undefined
            ? ''
            : `<adtcore:objectReference adtcore:uri="/x/${name}" adtcore:type="${type}" adtcore:name="${name}" adtcore:packageName="${inPackage}"/>`
        }</adtcore:objectReferences>`,
      };
    }
    const path = request.url.split('?')[0] ?? '';
    if (path.endsWith('/source/main') || path.includes('/includes/')) {
      const source = this.sap.sources?.[path];
      return source === undefined
        ? { data: 'not found', status: 404 }
        : { data: source };
    }
    // The group check of a function module.
    return { data: MODULE_DOCUMENT };
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    const search =
      name === 'DescribeByList' ||
      (name === 'HandlerSearch' &&
        arg({ name, args }, 'action') === 'search_object');
    if (!played({ name, args }) && !(search && this.sap.found !== undefined)) {
      return super.answer(name, args);
    }
    const entry = servedEntries('onprem').get(name);
    assert.ok(entry !== undefined, name);
    const connection = recordingConnection(
      Array.from(
        { length: 400 },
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
  /** The sources read, by address, in order. */
  get sourcesRead(): string[] {
    return this.requests
      .map((each) => each.url.split('?')[0] ?? '')
      .filter(
        (path) => path.endsWith('/source/main') || path.includes('/includes/'),
      );
  }
}

/** The tools that read sources together, or one source. */
const SOURCE_READS = new Set([
  'CreateReadEnvelope',
  'ExecuteReadEnvelope',
  'HandlerBatch',
  'GetClass',
  'GetLocalTypes',
  'GetLocalTestClass',
  'GetProgram',
  'GetInclude',
  'GetFunctionInclude',
  'GetFunctionModule',
  'GetDdl',
  'GetTypeGroup',
]);

/** Whether `call` reads sources, through the run. */
const sourceRead = (call: Call): boolean =>
  SOURCE_READS.has(call.name) ||
  (call.name === 'HandlerRead' && arg(call, 'part') === 'source');

/** Whether the served entries answer `call`: a where-used call of either set. */
const played = (call: Call): boolean =>
  call.name === 'GetWhereUsed' ||
  (call.name === 'HandlerSearch' && arg(call, 'action') === 'where_used');

/** The graph of `targets` (their direct users) on `server`, and the answer. */
async function graphOf(
  set: SetName,
  server: WhereUsedServer,
  targets: JsonValue[],
  lanes?: number,
): Promise<{ graph: JsonObject; answer: JsonObject }> {
  const answer = objectOf(
    await runScript(
      codeOf(set, 'impact'),
      { targets, depth: 1 },
      server,
      lanes,
    ),
  );
  return { graph: resourceOf(server, answer, 'graph_uri'), answer };
}

for (const set of SETS) {
  describe(`analysis/${set}/impact.js over the served where-used`, () => {
    it('every usage of the recorded list is an edge with its include, line and statement', async () => {
      const server = new WhereUsedServer(set, {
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

    /** Two usages in methods of one class, one in a program, one in a view with no line, one in a table; no source of theirs is read. */
    const CLASS = '/sap/bc/adt/oo/classes/zcl_user';
    const TARGET = { type: 'CLAS', name: 'ZCL_T' };
    const TARGET_KEY = 'CLAS/OC ZCL_T';
    const USED: readonly Usage[] = [
      { uri: CLASS, name: 'ZCL_USER', type: 'CLAS/OC', node: true },
      { uri: `${CLASS}#m1`, name: 'M1', parentUri: CLASS, identifier: 'ID-M1' },
      { uri: `${CLASS}#m2`, name: 'M2', parentUri: CLASS, identifier: 'ID-M2' },
      { uri: '/p/zuser', name: 'ZUSER', type: 'PROG/P', identifier: 'ID-P' },
      { uri: '/v/zview', name: 'ZVIEW', type: 'WDYN/WZ', identifier: 'ID-V' },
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
      'ID-V': [],
    };
    const lines = (identifier: string) => LINES[identifier];

    /** The graph's edges as `user include:line statement`. */
    const sitesOf = (graph: JsonObject): string[] =>
      listOf(graph.edges)
        .map(objectOf)
        .map(
          (edge) =>
            `${String(edge.user)} ${String(edge.include)}:${String(edge.line ?? edge.line_in_element ?? null)} ${String(edge.statement)}`,
        );
    const CLASS_SITES = [
      `CLAS/OC ZCL_USER ${CLASS}/source/main:2 DATA o TYPE zcl_t.`,
      `CLAS/OC ZCL_USER ${CLASS}/source/main:5 CREATE OBJECT o.`,
      `CLAS/OC ZCL_USER ${CLASS}/source/main:2 DATA o TYPE zcl_t.`,
    ];
    const PROGRAM_SITE = 'PROG/P ZUSER /p/zuser/source/main:3 zcl_t=>run( ).';

    it('an edge per site, the usages of a class in its methods under the class; a usage with no line is a gap and an edge without a place; one in a table is no gap and not asked', async () => {
      const server = new WhereUsedServer(set, { lists: LISTS, lines });
      const { graph, answer } = await graphOf(set, server, [TARGET]);
      assert.deepEqual(sitesOf(graph), [
        ...CLASS_SITES,
        PROGRAM_SITE,
        'WDYN/WZ ZVIEW null:null null',
        'TABL/DT ZTAB null:null null',
      ]);
      // SAP's lines say so, and name the method they count from.
      assert.deepEqual(
        listOf(graph.edges)
          .map(objectOf)
          .map((edge) => [
            edge.element,
            edge.found_by,
            edge.line,
            edge.line_in_element,
          ]),
        [
          // No source shows the line: the number is the method's, no line.
          ['M1', 'sap', null, 2],
          ['M1', 'sap', null, 5],
          ['M2', 'sap', null, 2],
          [null, 'sap', 3, undefined],
          [null, null, null, undefined],
          [null, null, null, undefined],
        ],
      );
      assert.equal(answer.users, 4);
      const gaps = listOf(graph.gaps).map(objectOf);
      assert.deepEqual(
        gaps.map(({ target, user, code, usages }) => [
          target,
          user,
          code,
          usages,
        ]),
        [[TARGET_KEY, 'WDYN/WZ ZVIEW', 'line_absent', ['/v/zview']]],
      );
      // The pack, then the one that came without a line, alone.
      assert.equal(server.lists, 1);
      assert.deepEqual(server.lineRequests, [
        ['ID-M1', 'ID-M2', 'ID-P', 'ID-V'],
        ['ID-V'],
      ]);
    });

    it('a usage SAP leaves out of a pack is asked alone and has its line; one left out alone too is a gap', async () => {
      const served = new WhereUsedServer(set, {
        lists: LISTS,
        lines,
        dropped: new Set(['ID-P']),
      });
      const found = await graphOf(set, served, [TARGET]);
      assert.ok(sitesOf(found.graph).includes(PROGRAM_SITE));
      assert.deepEqual(served.lineRequests.slice(1), [['ID-P'], ['ID-V']]);

      const silent = new WhereUsedServer(set, {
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
      const server = new WhereUsedServer(set, {
        lists: LISTS,
        lines,
        refused: new Set(['ID-M1']),
      });
      const { graph, answer } = await graphOf(set, server, [TARGET]);
      assert.equal(answer.users, 4);
      assert.deepEqual(
        listOf(graph.gaps)
          .map(objectOf)
          .map((gap) => [gap.user, gap.code]),
        [
          ['CLAS/OC ZCL_USER', 'lines_failed'],
          ['PROG/P ZUSER', 'lines_failed'],
          ['WDYN/WZ ZVIEW', 'lines_failed'],
        ],
      );
      assert.equal(server.lineRequests.length, 1);
    });

    it('a line refused to one usage asked alone is that usage’s gap; the others have theirs', async () => {
      const server = new WhereUsedServer(set, {
        lists: LISTS,
        lines,
        dropped: new Set(['ID-P']),
        refusedAlone: 'ID-P',
      });
      const { graph } = await graphOf(set, server, [TARGET]);
      assert.deepEqual(
        listOf(graph.gaps)
          .map(objectOf)
          .map((gap) => [gap.user, gap.code]),
        [
          ['PROG/P ZUSER', 'lines_failed'],
          ['WDYN/WZ ZVIEW', 'line_absent'],
        ],
      );
      for (const site of CLASS_SITES) assert.ok(sitesOf(graph).includes(site));
    });

    it('a count above the list, and a usage no object is named for, are gaps', async () => {
      const server = new WhereUsedServer(set, {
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
      const once = new WhereUsedServer(set, { lists: LISTS, lines });
      const twice = new WhereUsedServer(set, { lists: LISTS, lines });
      const single = await graphOf(set, once, [TARGET]);
      const double = await graphOf(set, twice, [
        TARGET,
        { type: 'clas', name: 'zcl_t' },
      ]);
      assert.deepEqual(double.graph, single.graph);
      assert.equal(double.answer.targets, 1);
      assert.equal(double.answer.users, 4);
      assert.equal(twice.lists, 1);
    });

    it('a function module in another group, and one not found, are gaps; the other targets are answered', async () => {
      const server = new WhereUsedServer(set, { lists: LISTS, lines });
      const { graph, answer } = await graphOf(set, server, [
        { type: 'FUNC', name: 'Z_NOWHERE' },
        // The recorded metadata names the group SU_USER.
        { type: 'FUNC', name: MODULE.name, group: 'ZOTHER' },
        TARGET,
      ]);
      assert.equal(answer.users, 4);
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
      const server = new WhereUsedServer(set, {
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

    const ADT = '/sap/bc/adt';
    const PROGRAM = `${ADT}/programs/programs/zuser/source/main`;
    const MAIN = `${ADT}/oo/classes/zcl_user/source/main`;

    /** A played SAP where `TARGET` is used at `usages`, the sources as given. */
    const used = (
      usages: readonly Usage[],
      sources: Readonly<Record<string, string>>,
    ) =>
      new WhereUsedServer(set, {
        lists: { '/classes/zcl_t': listOfUsages(usages) },
        lines,
        sources,
      });

    /** The edges' places: `include:line found_by`. */
    const placesOf = (graph: JsonObject): string[] =>
      listOf(graph.edges)
        .map(objectOf)
        .map(
          (edge) =>
            `${String(edge.include)}:${String(edge.line)} ${String(edge.found_by)}`,
        );

    it('the lines that name the target are the call sites: the whole word, in either case, outside comments, a literal too', async () => {
      const source = [
        '* zcl_t in a comment line',
        '  DATA o TYPE REF TO ZCL_T. "zcl_t',
        '  DATA x TYPE zcl_t2.',
        '  DATA y TYPE /ns/zcl_t.',
        "  WRITE 'a \" zcl_t'.",
        "  x = |{ zcl_t=>a( '|\"' ) }|.",
        '  y = 1. " zcl_t later',
        '  z = |\\|"| && zcl_t=>b.',
        '  my_zcl_t = 1.',
        '  w = `"` && zcl_t=>c.',
      ].join('\n');
      const server = used(
        [{ uri: PROGRAM, name: 'ZUSER', type: 'PROG/P', identifier: 'ID-P' }],
        { [PROGRAM]: source },
      );
      const { graph, answer } = await graphOf(set, server, [TARGET]);
      assert.deepEqual(
        placesOf(graph),
        [2, 5, 6, 8, 10].map((line) => `${PROGRAM}:${line} name`),
      );
      assert.equal(
        objectOf(listOf(graph.edges)[0]).statement,
        'DATA o TYPE REF TO ZCL_T. "zcl_t',
      );
      assert.deepEqual(server.lineRequests, []);
      assert.deepEqual(graph.gaps, []);
      // The graph says what a line found by name is; the answer cautions
      // of the one line of these that has the name in a literal alone.
      assert.ok(String(graph.lines).includes('through a variable'));
      assert.deepEqual(answer.cautions, [
        '1 of 5 uses names the object inside a literal only: a dynamic use, or mere text.',
      ]);
    });

    it('a name in a namespace is found as a whole, not inside a longer one', async () => {
      const server = new WhereUsedServer(set, {
        lists: {
          '/classes/%2Fns%2Fcl_t': listOfUsages([
            { uri: PROGRAM, name: 'ZUSER', type: 'PROG/P', identifier: 'ID-P' },
          ]),
        },
        lines,
        sources: {
          [PROGRAM]: [
            'x = /ns/cl_t_more=>a( ).',
            'x = /ns/cl_t=>a( ).',
            'x = cl_t=>a( ).',
          ].join('\n'),
        },
      });
      const { graph } = await graphOf(set, server, [
        { type: 'CLAS', name: '/NS/CL_T' },
      ]);
      assert.deepEqual(placesOf(graph), [`${PROGRAM}:2 name`]);
    });

    it('a source with several usages is read once; a class line is the source’s own; an include of a group is read alone', async () => {
      const include = `${ADT}/functions/groups/zfg/includes/lzfgf01/source/main`;
      // Compact reads a group's include as an include, by its name.
      const read =
        set === 'core'
          ? include
          : `${ADT}/programs/includes/lzfgf01/source/main`;
      const method = (name: string) => `${MAIN}#type=CLAS%2FOM;name=${name}`;
      const server = used(
        [
          { uri: MAIN, name: 'ZCL_USER', type: 'CLAS/OC', node: true },
          {
            uri: method('M1'),
            name: 'M1',
            parentUri: MAIN,
            identifier: 'ID-M1',
          },
          {
            uri: method('M2'),
            name: 'M2',
            parentUri: MAIN,
            identifier: 'ID-M2',
          },
          {
            uri: `${include}?context=x#start=3,1`,
            name: 'LZFGF01',
            type: 'FUGR/I',
            identifier: 'ID-P',
          },
        ],
        {
          [MAIN]: 'CLASS zcl_user.\n\nzcl_t=>a( ).\nzcl_t=>b( ).',
          [read]: 'zcl_t=>c( ).',
        },
      );
      const { graph } = await graphOf(set, server, [TARGET]);
      assert.deepEqual(placesOf(graph), [
        `${MAIN}:3 name`,
        `${MAIN}:4 name`,
        `${include}:1 name`,
      ]);
      assert.deepEqual(server.sourcesRead, [MAIN, read]);
      assert.deepEqual(server.lineRequests, []);
    });

    it('SAP’s lines are asked for a user whose source names the target nowhere, and for one whose source is not read; found nowhere is a gap', async () => {
      const gone = `${ADT}/programs/programs/zgone/source/main`;
      const server = used(
        [
          { uri: PROGRAM, name: 'ZUSER', type: 'PROG/P', identifier: 'ID-P' },
          { uri: gone, name: 'ZGONE', type: 'PROG/P', identifier: 'ID-V' },
          { uri: MAIN, name: 'ZCL_USER', type: 'CLAS/OC', identifier: 'ID-N' },
        ],
        { [PROGRAM]: 'IF g_timer IS INITIAL.', [MAIN]: 'zcl_t=>a( ).' },
      );
      const { graph } = await graphOf(set, server, [TARGET]);
      assert.deepEqual(placesOf(graph), [
        '/p/zuser/source/main:3 sap',
        'null:null null',
        `${MAIN}:1 name`,
      ]);
      assert.deepEqual(server.lineRequests, [['ID-P', 'ID-V'], ['ID-V']]);
      assert.deepEqual(
        listOf(graph.gaps)
          .map(objectOf)
          .map((gap) => [gap.user, gap.code]),
        [['PROG/P ZGONE', 'line_absent']],
      );
    });

    it('two targets: each name is looked for in its own users’ sources', async () => {
      const row = { name: 'ZUSER', type: 'PROG/P', identifier: 'ID-P' };
      const server = new WhereUsedServer(set, {
        lists: {
          '/classes/zcl_t': listOfUsages([{ uri: PROGRAM, ...row }]),
          '/classes/zcl_u': listOfUsages([{ uri: PROGRAM, ...row }]),
        },
        lines,
        sources: { [PROGRAM]: 'zcl_u=>a( ).\nzcl_t=>a( ).' },
      });
      const { graph } = await graphOf(set, server, [
        TARGET,
        { type: 'CLAS', name: 'ZCL_U' },
      ]);
      assert.deepEqual(
        listOf(graph.edges)
          .map(objectOf)
          .map((edge) => [edge.target, edge.line]),
        [
          ['CLAS/OC ZCL_T', 2],
          ['CLAS/OC ZCL_U', 1],
        ],
      );
    });

    it('a class’s local include, a function module and a CDS source are read too, the comments of CDS left out; a source read once serves two targets', async () => {
      const local = `${ADT}/oo/classes/zcl_user/includes/implementations`;
      const module = `${ADT}/functions/groups/su_user/fmodules/bapi_user_get_detail`;
      const view = `${ADT}/ddic/ddl/sources/zv_user/source/main`;
      const rows = [
        { uri: local, name: 'ZCL_USER', type: 'CLAS/OC', identifier: 'ID-M1' },
        {
          uri: module,
          name: 'BAPI_USER_GET_DETAIL',
          type: 'FUGR/FF',
          identifier: 'ID-M2',
        },
        { uri: view, name: 'ZV_USER', type: 'DDLS/DF', identifier: 'ID-P' },
      ];
      const server = new WhereUsedServer(set, {
        lists: {
          '/classes/zcl_t': listOfUsages(rows),
          '/classes/zcl_u': listOfUsages(rows.slice(0, 1)),
        },
        lines,
        sources: {
          [local]: 'zcl_t=>a( ).\nzcl_u=>a( ).',
          [`${module}/source/main`]: '\nzcl_t=>b( ).',
          [view]: [
            '// zcl_t',
            '/* zcl_t',
            "zcl_t */ @x: 'ABAP:ZCL_T' -- zcl_t",
            "@y: '/* // --' /* */ zcl_t",
          ].join('\n'),
        },
      });
      const { graph } = await graphOf(set, server, [
        TARGET,
        { type: 'CLAS', name: 'ZCL_U' },
      ]);
      assert.deepEqual(placesOf(graph), [
        `${local}:1 name`,
        `${module}/source/main:2 name`,
        `${view}:3 name`,
        `${view}:4 name`,
        `${local}:2 name`,
      ]);
      assert.deepEqual(server.lineRequests, []);
      assert.equal(
        server.sourcesRead.filter((path) => path === local).length,
        1,
      );
    });

    it('two views of one name in two components are two users, each with its own lines', async () => {
      const component = (name: string, id: string): Usage[] => [
        { uri: `/wdy/${name}`, name, type: 'WDYN/YC', node: true },
        {
          uri: `/wdy/views/${name}/main`,
          name: 'MAIN',
          type: 'WDYN/WZ',
          parentUri: `/wdy/${name}`,
          identifier: id,
        },
      ];
      const server = used(
        [...component('ZCOMP_A', 'ID-P'), ...component('ZCOMP_B', 'ID-V')],
        {},
      );
      const { graph, answer } = await graphOf(set, server, [TARGET]);
      assert.equal(answer.users, 2);
      assert.deepEqual(
        listOf(graph.nodes)
          .map(objectOf)
          .slice(1)
          .map((node) => [node.id, node.name]),
        [
          ['WDYN/WZ ZCOMP_A|MAIN', 'ZCOMP_A|MAIN'],
          ['WDYN/WZ ZCOMP_B|MAIN', 'ZCOMP_B|MAIN'],
        ],
      );
      assert.deepEqual(
        listOf(graph.gaps)
          .map(objectOf)
          .map((gap) => gap.user),
        ['WDYN/WZ ZCOMP_B|MAIN'],
      );
    });

    it('a statement SAP gives without its line is kept, and a gap; the step that reads on promises no line for every use', async () => {
      const server = new WhereUsedServer(set, {
        lists: {
          '/classes/zcl_t': listOfUsages([
            { uri: '/v/zv', name: 'ZV', type: 'PROG/P', identifier: 'ID-X' },
          ]),
        },
        lines: () => [
          '<u:codeSnippet uri="/v/zv/source/main"><content>zcl_t=&gt;x( ).</content></u:codeSnippet>',
        ],
      });
      const { graph, answer } = await graphOf(set, server, [TARGET]);
      assert.deepEqual(
        listOf(graph.edges)
          .map(objectOf)
          .map(({ line, statement }) => [line, statement]),
        [[null, 'zcl_t=>x( ).']],
      );
      assert.deepEqual(
        listOf(graph.gaps)
          .map(objectOf)
          .map(({ user, code, usages }) => [user, code, usages]),
        [['PROG/P ZV', 'line_absent', ['/v/zv']]],
      );
      assert.ok(
        String(answer.evidence).startsWith(
          'Partial: a line is missing for the use in PROG/P ZV. ',
        ),
      );
      assert.ok(
        listOf(answer.next)
          .map(objectOf)
          .some((step) => step.read === answer.gaps_uri),
      );
    });

    it('a type group’s source is read for the lines', async () => {
      const group = `${ADT}/ddic/typegroups/zpin/source/main`;
      const server = used(
        [{ uri: group, name: 'ZPIN', type: 'TYPE/DG', identifier: 'ID-P' }],
        {
          // The tool names the type group in upper case.
          [`${ADT}/ddic/typegroups/ZPIN/source/main`]:
            'TYPE-POOL zpin.\r\nTYPES zpin_t TYPE REF TO zcl_t,\r\n  x.',
        },
      );
      const { graph, answer } = await graphOf(set, server, [TARGET]);
      assert.deepEqual(placesOf(graph), [`${group}:2 name`]);
      const [row] = listOf(resourceOf(server, answer, 'uses_uri').uses);
      assert.equal(objectOf(row).code, 'TYPES zpin_t TYPE REF TO zcl_t,');
      assert.deepEqual(server.lineRequests, []);
      const { envelopes, alone } = await server.sent();
      // Compact records it in its batch, core has no envelope for it.
      assert.deepEqual([envelopes, alone], set === 'core' ? [[], 1] : [[1], 0]);
    });

    it('one source is read once and its lines counted once, however its address is spelled', async () => {
      const lower = `${ADT}/oo/classes/%2fns%2fcl_x/source/main`;
      const upper = `${ADT}/oo/classes/%2Fns%2Fcl_x/source/main`;
      const ofGroup = `${ADT}/functions/groups/zfg/includes/lzfgf01/source/main`;
      const ofIncludes = `${ADT}/programs/includes/lzfgf01/source/main`;
      const source = 'zcl_t=>a( ).';
      const inClass = { name: '/NS/CL_X', type: 'CLAS/OC' };
      const inGroup = { name: 'LZFGF01', type: 'PROG/I' };
      const server = used(
        [
          { uri: lower, ...inClass, identifier: 'ID-M1' },
          { uri: upper, ...inClass, identifier: 'ID-M2' },
          { uri: ofGroup, ...inGroup, identifier: 'ID-P' },
          { uri: ofIncludes, ...inGroup, identifier: 'ID-V' },
        ],
        {
          [lower]: source,
          [upper]: source,
          [ofGroup]: source,
          [ofIncludes]: source,
        },
      );
      const { graph } = await graphOf(set, server, [TARGET]);
      assert.deepEqual(placesOf(graph), [
        `${lower}:1 name`,
        `${ofGroup}:1 name`,
      ]);
      assert.equal(server.sourcesRead.length, 2);
    });

    // Each lane is one call; a call's reads go in envelopes of at most 100
    // parts (the default bound): one lane's 283 reads are three envelopes.
    for (const [lanes, calls] of [
      [16, 16],
      [1, 3],
    ] as const) {
      it(`283 users over ${lanes} lane(s): one list, ${calls} envelope(s) of even size for the sources, no line request`, async () => {
        const address = (at: number) =>
          `${ADT}/programs/programs/zu${at}/source/main`;
        const every = Array.from({ length: 283 }, (_, at) => at);
        const server = used(
          every.map((at) => ({
            uri: address(at),
            name: `ZU${at}`,
            type: 'PROG/P',
            identifier: `ID-${at}`,
          })),
          Object.fromEntries(every.map((at) => [address(at), 'zcl_t=>a( ).'])),
        );
        const { graph, answer } = await graphOf(set, server, [TARGET], lanes);
        assert.equal(answer.users, 283);
        assert.equal(answer.edges, 283);
        assert.deepEqual(graph.gaps, []);
        assert.equal(server.lists, 1);
        assert.deepEqual(server.lineRequests, []);
        const { envelopes: sizes, alone } = await server.sent();
        assert.equal(sizes.length, calls);
        assert.equal(alone, 0);
        // Even: no envelope holds more than its share, rounded up.
        assert.ok(
          Math.max(...sizes) <= Math.ceil(283 / calls),
          JSON.stringify(sizes),
        );
        assert.equal(new Set(server.sourcesRead).size, 283);
        assert.equal(server.sourcesRead.length, 283);
      });
    }

    /** The rows of the uses of one target, and the answer. */
    async function rowsOf(server: WhereUsedServer, targets: JsonValue[]) {
      const { answer } = await graphOf(set, server, targets);
      const piece = resourceOf(server, answer, 'uses_uri');
      return { answer, piece, rows: listOf(piece.uses).map(objectOf) };
    }
    const INCLUDE_TARGET = { type: 'INCL', name: 'RVDIREKT' };
    const including = (sources: Readonly<Record<string, string>>) =>
      new WhereUsedServer(set, {
        lists: {
          '/includes/rvdirekt': listOfUsages(
            Object.keys(sources).map((name) => ({
              uri: `${ADT}/programs/includes/${name.toLowerCase()}/source/main`,
              name,
              type: 'PROG/I',
              identifier: `ABAPFullName;ZMAIN;${name};\\IC:RVDIREKT`,
            })),
          ),
        },
        lines,
        sources: Object.fromEntries(
          Object.entries(sources).map(([name, source]) => [
            `${ADT}/programs/includes/${name.toLowerCase()}/source/main`,
            source,
          ]),
        ),
      });

    it('a use is a row: the line as written, the lines before and after that complete its statement, the other parts of a chain named by their lines', async () => {
      const { answer, piece, rows } = await rowsOf(
        including({
          ZCHAIN: [
            '* head',
            'DATA a TYPE i. DATA b TYPE i.',
            '',
            'INCLUDE:',
            '  other1,  "rvdirekt',
            '* a comment',
            '  other2,',
            '  rvdirekt,',
            '  other3.',
          ].join('\r\n'),
          ZSPLIT: "WRITE 'a. b'.\nINCLUDE  \"why.\n  rvdirekt.\nWRITE 1.",
          ZFIRST: 'INCLUDE:  RVDIREKT,\n          OTHER.',
          ZONE: '  INCLUDE rvdirekt.   " the direct values, all. of them',
        }),
        [INCLUDE_TARGET],
      );
      const row = (name: string, more: JsonObject) => ({
        type: 'PROG/I',
        name,
        package: 'ZEXT_PKG',
        program: 'ZMAIN',
        ...more,
      });
      assert.deepEqual(rows, [
        row('ZCHAIN', {
          line: 8,
          code: '  rvdirekt,',
          before: [{ line: 4, text: 'INCLUDE:' }],
          left_out: [{ first_line: 5, last_line: 7 }],
        }),
        row('ZSPLIT', {
          line: 3,
          code: '  rvdirekt.',
          before: [{ line: 2, text: 'INCLUDE  "why.' }],
        }),
        row('ZFIRST', { line: 1, code: 'INCLUDE:  RVDIREKT,' }),
        row('ZONE', {
          line: 1,
          code: '  INCLUDE rvdirekt.   " the direct values, all. of them',
        }),
      ]);
      assert.deepEqual(piece.target, { type: 'PROG/I', name: 'RVDIREKT' });
      // One target, one package: the rows alone, then the record.
      assert.equal(
        answer.stored_in,
        `Stored in 2 resources of this session; read ${String(answer.uses_uri)} first.`,
      );
      assert.equal(answer.overview_uri, undefined);
      assert.equal(answer.cautions, undefined);
      assert.equal(answer.gaps_uri, undefined);
      assert.equal(
        answer.evidence,
        "SAP's where-used list of PROG/I RVDIREKT names 4 users in 4 usages, as many as SAP counts. " +
          "4 users are includes: program is the one main program SAP's list names with each; an include can be part of others too. " +
          'The active source of every use was read: 4 of 4. ' +
          '4 lines in them name the object used (all in INCLUDE statements). ' +
          'No user in code is without its line. ' +
          'Who uses these users was not searched. ' +
          "A use that SAP's list does not hold is not looked for.",
      );
    });

    it('a use in an include is the pair SAP’s list names, the include and its main program, with no read of its own; a package the list leaves out is found', async () => {
      const usage = (
        name: string,
        type: string,
        program: string,
        more: Partial<Usage> = {},
      ): Usage => ({
        uri: `${ADT}/programs/${type === 'PROG/P' ? 'programs' : 'includes'}/${name.toLowerCase()}/source/main`,
        name,
        type,
        identifier: `ABAPFullName;${program.padEnd(40)};${name.padEnd(40)};\\IC:RVDIREKT`,
        ...more,
      });
      const usages = [
        usage('ZPROG', 'PROG/P', 'ZPROG'),
        usage('ZMANY', 'PROG/I', 'ZP_B'),
        usage('LZFGTOP', 'FUGR/I', 'SAPLZFG'),
        usage('ZALONE', 'PROG/I', 'ZALONE'),
        usage('DBZLDBTOP', 'PROG/I', 'SAPDBZLDB', { noPackage: true }),
        usage('LXZUTOP', 'FUGR/I', 'SAPLXZU', { noPackage: true }),
        usage('ZLOST', 'PROG/I', 'ZLOST', { noPackage: true }),
      ];
      const server = new WhereUsedServer(set, {
        lists: { '/includes/rvdirekt': listOfUsages(usages) },
        found: { SAPDBZLDB: 'PROG/P ZLDB_PKG', LXZUTOP: 'FUGS/I ZEXIT_PKG' },
        sources: Object.fromEntries(
          usages.map((each) => [each.uri, 'INCLUDE rvdirekt.']),
        ),
      });
      const { answer, rows } = await rowsOf(server, [INCLUDE_TARGET]);
      assert.deepEqual(
        rows.map((row) => [
          row.name,
          row.program,
          row.package,
          row.package_of,
          row.line,
        ]),
        [
          ['ZPROG', 'ZPROG', 'ZEXT_PKG', undefined, 1],
          ['ZMANY', 'ZP_B', 'ZEXT_PKG', undefined, 1],
          ['LZFGTOP', 'SAPLZFG', 'ZEXT_PKG', undefined, 1],
          ['ZALONE', 'ZALONE', 'ZEXT_PKG', undefined, 1],
          ['DBZLDBTOP', 'SAPDBZLDB', 'ZLDB_PKG', 'SAPDBZLDB', 1],
          ['LXZUTOP', 'SAPLXZU', 'ZEXIT_PKG', undefined, 1],
          ['ZLOST', 'ZLOST', null, undefined, 1],
        ],
      );
      assert.deepEqual(
        server.requests.filter((each) => each.url.includes('/mainprograms')),
        [],
      );
      const gaps = listOf(resourceOf(server, answer, 'gaps_uri').gaps)
        .map(objectOf)
        .map(({ user, code }) => [user, code]);
      assert.deepEqual(gaps, [['PROG/I ZLOST', 'package_unknown']]);
      const evidence = String(answer.evidence);
      assert.ok(
        evidence.startsWith('Partial: no package is known of PROG/I ZLOST. '),
        evidence,
      );
      assert.ok(
        evidence.includes(
          "6 users are includes: program is the one main program SAP's list names with each; an include can be part of others too.",
        ),
        evidence,
      );
    });

    it('a statement is bounded by its syntax: literals, templates over lines, a part over lines, two statements on a line; native SQL and CDS say so', async () => {
      const view = `${ADT}/ddic/ddl/sources/zv_user/source/main`;
      const source = [
        'DATA: a TYPE i,',
        '      o TYPE REF TO',
        '        zcl_t',
        '        ##NEEDED,',
        '      b TYPE i.',
        "x = 'a.b' && |c. { zcl_t=>a(",
        "  'd.' ) } e.| && `.`.",
        'CALL METHOD zcl_t=>a. WRITE',
        '  b.',
        'EXEC SQL.',
        '  SELECT zcl_t FROM x.y',
        'ENDEXEC.',
        'CALL METHOD zcl_t=>run( : 1 ),',
        '  2 ).',
        'zcl_t=>open(',
      ].join('\n');
      const { rows, answer } = await rowsOf(
        used(
          [
            { uri: PROGRAM, name: 'ZUSER', type: 'PROG/P', identifier: 'ID-P' },
            { uri: view, name: 'ZV_USER', type: 'DDLS/DF', identifier: 'ID-V' },
          ],
          { [PROGRAM]: source, [view]: 'define view v\nas select from zcl_t' },
        ),
        [TARGET],
      );
      const around = (list: JsonValue | undefined) =>
        list === undefined
          ? []
          : listOf(list).map((each) => objectOf(each).line);
      assert.deepEqual(
        rows.map((row) => [
          row.line,
          around(row.before),
          around(row.after),
          row.note ?? null,
        ]),
        [
          [3, [1, 2], [4], null],
          [6, [], [7], null],
          [8, [], [], null],
          [
            11,
            [],
            [],
            'in native SQL: where its statement begins and ends is not known',
          ],
          [13, [], [14], null],
          [15, [], [], null],
          [2, [], [], 'a CDS source: it has no ABAP statement'],
        ],
      );
      assert.ok(String(answer.evidence).includes('1 DATA'));
      assert.ok(String(answer.evidence).includes('2 CALL'));
      assert.equal(answer.cautions, undefined);
    });

    it('SAP’s line of a source that was read has its statement from there; of one that was not, the row and a caution say what is not known', async () => {
      const { rows, answer } = await rowsOf(
        new WhereUsedServer(set, {
          lists: {
            '/classes/zcl_t': listOfUsages([
              {
                uri: PROGRAM,
                name: 'ZUSER',
                type: 'PROG/P',
                identifier: 'ID-A',
              },
              {
                uri: '/p/zgone',
                name: 'ZGONE',
                type: 'PROG/P',
                identifier: 'ID-B',
              },
              {
                uri: '/t/ztab',
                name: 'ZTAB',
                type: 'TABL/DT',
                identifier: 'ID-T',
              },
            ]),
          },
          lines: (identifier) =>
            identifier === 'ID-A'
              ? [
                  snippetOf(PROGRAM, 2, 'go( ).'),
                  // Not what the source holds at that line.
                  snippetOf(PROGRAM, 1, 'other( ).'),
                ]
              : [snippetOf('/p/zgone/source/main', 5, 'o-&gt;go( ).')],
          sources: { [PROGRAM]: 'o->\n  go( ).' },
        }),
        [TARGET],
      );
      assert.deepEqual(
        rows.map(({ name, line, code, before, note }) => [
          name,
          line,
          code,
          before ?? null,
          note ?? null,
        ]),
        [
          ['ZUSER', 2, '  go( ).', [{ line: 1, text: 'o->' }], null],
          [
            'ZUSER',
            1,
            'other( ).',
            null,
            "SAP's line: the other lines of its statement are not known",
          ],
          [
            'ZGONE',
            5,
            'o->go( ).',
            null,
            "SAP's line, the source was not read: the other lines of its statement are not known",
          ],
          [
            'ZTAB',
            null,
            null,
            null,
            'not in code: an object of its type holds no ABAP',
          ],
        ],
      );
      assert.deepEqual(answer.cautions, [
        "2 of 4 uses are lines of SAP's answer alone: the other lines of the statement are not known, and in a method whose source does not show which line it is, line is null and line_in_element SAP's number, which may count from the method's start.",
      ]);
      assert.equal(
        answer.evidence,
        "SAP's where-used list of CLAS/OC ZCL_T names 3 users in 3 usages, as many as SAP counts. " +
          'Active sources of the uses read: 1 of 1. 0 lines in them name the object used. ' +
          '1 user is in a source no tool reads. ' +
          "3 lines are SAP's own, where the source was not read or does not name the object. " +
          '1 use is in an object without code and has no line. ' +
          'No user in code is without its line. ' +
          'Who uses these users was not searched. ' +
          "A use that SAP's list does not hold is not looked for.",
      );
    });

    it('SAP’s line in a method, counted from its start, is the include’s line where the source proves it; else line is null and the number its own field', async () => {
      const SOURCE = [
        'CLASS zcl_user IMPLEMENTATION.',
        '  METHOD m1.',
        '    go( ).',
        '    go( ).',
        '    stop( ).',
        '  ENDMETHOD.',
        '  METHOD m2.',
        '    go( ).',
        '    run( one',
        '      two ).',
        '  ENDMETHOD.',
        '  METHOD if~m3.',
        '    " a comment',
        '    again( ).',
        '    again( ).',
        '  ENDMETHOD.',
        'ENDCLASS.',
      ].join('\n');
      const uses: readonly (readonly [string, number, string])[] = [
        // Line 2 of m2, not of the source nor of m1, which hold the same text.
        ['M2', 2, 'go( ).'],
        ['M2', 4, 'two ).'],
        // A number of the source itself, inside the method.
        ['M1', 5, 'stop( ).'],
        ['IF~M3', 4, 'again( ).'],
        // Its method holds another text there, and the next one is past its end.
        ['M1', 2, 'stop( ).'],
        ['M1', 7, 'go( ).'],
        ['GONE', 2, 'go( ).'],
        // Line 3 of the source and line 3 of m1 hold the same text: either.
        ['M1', 3, 'go( ).'],
      ];
      const { rows, answer } = await rowsOf(
        new WhereUsedServer(set, {
          lists: {
            '/classes/zcl_t': listOfUsages([
              {
                uri: MAIN,
                name: 'ZCL_USER',
                type: 'CLAS/OC',
                identifier: 'ID-A',
              },
            ]),
          },
          lines: () =>
            uses.map(([name, line, text]) =>
              snippetOf(`${MAIN}#type=CLAS%2FOM;name=${name};`, line, text),
            ),
          sources: { [MAIN]: SOURCE },
        }),
        [TARGET],
      );
      assert.deepEqual(
        rows.map((row) => [
          row.element,
          row.line,
          row.line_in_element ?? null,
          row.code,
        ]),
        [
          ['M2', 8, null, '    go( ).'],
          ['M2', 10, null, '      two ).'],
          ['M1', 5, null, '    stop( ).'],
          ['IF~M3', 15, null, '    again( ).'],
          ['M1', null, 2, 'stop( ).'],
          ['M1', null, 7, 'go( ).'],
          ['GONE', null, 2, 'go( ).'],
          ['M1', null, 3, 'go( ).'],
        ],
      );
      // A proved line has its statement and no note.
      assert.deepEqual(
        rows.map((row) => row.note === undefined),
        [true, true, true, true, false, false, false, false],
      );
      assert.deepEqual(rows[1]?.before, [{ line: 9, text: '    run( one' }]);
      assert.ok(String(rows[6]?.note).includes('line_in_element'));
      assert.equal(listOf(answer.cautions).length, 1);
    });

    it('several objects and packages: an overview of small pieces, the rows of each package as in the whole; the module of a CALL FUNCTION is no literal to caution of', async () => {
      const at = (name: string, pack: string) =>
        listOfUsages([
          { uri: PROGRAM, name: 'ZUSER', type: 'PROG/P', identifier: 'ID-P' },
          { uri: MAIN, name, type: 'CLAS/OC', identifier: 'ID-N' },
        ]).replace('ZEXT_PKG', pack);
      const server = new WhereUsedServer(set, {
        lists: {
          '/classes/zcl_t': at('ZCL_USER', 'ZOTHER_PKG'),
          '/fmodules/bapi_user_get_detail': at('ZCL_USER', 'ZOTHER_PKG'),
          '/classes/zcl_none': listOfUsages([]),
        },
        lines,
        sources: {
          [PROGRAM]:
            "zcl_t=>a( ).\nCALL FUNCTION\n  'BAPI_USER_GET_DETAIL'.\nzcl_t=>b( ).",
          [MAIN]: "zcl_t=>c( ).\nx = 'BAPI_USER_GET_DETAIL'.",
        },
      });
      const { answer } = await graphOf(set, server, [
        TARGET,
        MODULE,
        { type: 'CLAS', name: 'ZCL_NONE' },
      ]);
      assert.equal(answer.uses_uri, undefined);
      const overview = resourceOf(server, answer, 'overview_uri');
      const usedOnes = listOf(overview.used).map(objectOf);
      assert.deepEqual(
        usedOnes.map(
          ({ type, name, function_group, users, uses, packages }) => [
            type,
            name,
            function_group ?? null,
            users,
            uses,
            listOf(packages)
              .map(objectOf)
              .map((each) => [each.package, each.users, each.uses]),
          ],
        ),
        [
          [
            'CLAS/OC',
            'ZCL_T',
            null,
            2,
            3,
            [
              ['ZOTHER_PKG', 1, 2],
              ['ZEXT_PKG', 1, 1],
            ],
          ],
          [
            'FUGR/FF',
            'BAPI_USER_GET_DETAIL',
            'SU_USER',
            2,
            2,
            [
              ['ZOTHER_PKG', 1, 1],
              ['ZEXT_PKG', 1, 1],
            ],
          ],
        ],
      );
      assert.deepEqual(overview.no_user_named, ['CLAS/OC ZCL_NONE']);
      for (const each of usedOnes) {
        const whole = listOf(resourceOf(server, each, 'uri').uses);
        const parts = listOf(each.packages)
          .map(objectOf)
          .flatMap((part) => listOf(resourceOf(server, part, 'uri').uses));
        assert.deepEqual(parts, whole);
      }
      assert.deepEqual(answer.cautions, [
        '1 of 5 uses names the object inside a literal only: a dynamic use, or mere text.',
      ]);
      assert.equal(objectOf(listOf(answer.next)[0]).read, answer.overview_uri);
      // One object used from two packages: the overview first, then the whole list, for a script.
      const alone = await graphOf(set, server, [TARGET]);
      const [first, second] = listOf(alone.answer.next).map(objectOf);
      assert.equal(first?.read, alone.answer.overview_uri);
      assert.equal(second?.read, alone.answer.uses_uri);
      assert.ok(String(second?.for).includes('the source for a script'));
      assert.ok(
        String(alone.answer.stored_in).endsWith(
          `read ${String(alone.answer.overview_uri)} first.`,
        ),
      );
      const textAt = (uri: JsonValue | undefined): string =>
        server.resources.get(String(uri))?.text ?? '';
      const [, whole] = listOf(alone.answer.resources).map(objectOf);
      assert.ok(
        String(whole?.holds).endsWith(
          `; ${textAt(alone.answer.uses_uri).length} characters`,
        ),
      );
      const [used] = listOf(
        resourceOf(server, alone.answer, 'overview_uri').used,
      ).map(objectOf);
      for (const each of [used, ...listOf(used?.packages).map(objectOf)]) {
        assert.equal(each?.characters, textAt(each?.uri).length);
      }
    });

    it('an object is no user of itself: its own usages are left out and said, the other users stay', async () => {
      const own = {
        uri: '/sap/bc/adt/oo/classes/zcl_t',
        name: 'ZCL_T',
        type: 'CLAS/OC',
        identifier: 'OWN',
      };
      const other = {
        uri: '/sap/bc/adt/oo/classes/zcl_v',
        name: 'ZCL_V',
        type: 'CLAS/OC',
        identifier: 'V',
      };
      const run = async (usages: readonly Usage[]) =>
        graphOf(
          set,
          new WhereUsedServer(set, {
            lists: { '/classes/zcl_t': listOfUsages(usages) },
            lines,
          }),
          [TARGET],
          1,
        );
      const { answer, graph } = await run([
        own,
        { ...own, identifier: 'OWN2' },
        other,
      ]);
      assert.equal(answer.users, 1);
      assert.deepEqual(
        [...new Set(listOf(graph.edges).map((edge) => objectOf(edge).user))],
        ['CLAS/OC ZCL_V'],
      );
      assert.ok(
        String(answer.evidence).includes(
          "names 1 user in 3 usages, as many as SAP counts. 2 of SAP's usages are in the object itself and left out.",
        ),
        String(answer.evidence),
      );
      const alone = await run([own]);
      assert.equal(alone.answer.users, 0);
      assert.ok(
        String(alone.answer.evidence).startsWith(
          "SAP's where-used list of CLAS/OC ZCL_T names no user. 1 of SAP's usages is in the object itself and left out.",
        ),
        String(alone.answer.evidence),
      );
    });

    it('no user named: said so, with the boundary of what is known, no caution; a list refused: partial first', async () => {
      const server = new WhereUsedServer(set, {
        lists: { '/classes/zcl_t': listOfUsages([]) },
      });
      const { answer } = await graphOf(set, server, [TARGET]);
      assert.equal(
        answer.evidence,
        "SAP's where-used list of CLAS/OC ZCL_T names no user. A use that SAP's list does not hold is not looked for.",
      );
      assert.equal(answer.cautions, undefined);
      assert.equal(answer.uses_uri, undefined);
      assert.equal(objectOf(listOf(answer.next)[0]).read, answer.graph_uri);
      // One of two lists of one call refused.
      const half = await graphOf(
        set,
        new WhereUsedServer(set, {
          lists: { '/classes/zcl_t': listOfUsages([]), '/classes/zcl_u': '' },
        }),
        [TARGET, { type: 'CLAS', name: 'ZCL_U' }],
        1,
      );
      assert.equal(
        half.answer.evidence,
        "Partial: no where-used list of CLAS/OC ZCL_U. SAP's where-used list of CLAS/OC ZCL_T names no user. A use that SAP's list does not hold is not looked for.",
      );
      const refused = await graphOf(
        set,
        new WhereUsedServer(set, { lists: LISTS, lines }),
        [{ type: 'FUNC', name: MODULE.name, group: 'ZOTHER' }],
      );
      assert.equal(
        refused.answer.evidence,
        `Partial: no where-used list of FUGR/FF ZOTHER|${MODULE.name}. No where-used list was read. A use that SAP's list does not hold is not looked for.`,
      );
    });
  });
}
