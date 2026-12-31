/**
 * What a development changes in standard code and what the analysis scripts
 * make of it, in both families: a modification is the development's, the
 * standard object around it is not, and each line of a source read whole is
 * held once. With it the other rules of what belongs to a development: the
 * group of a function module a request lists, the class of a BAdI
 * implementation, and what is no target.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, the objects played
 * from their sources; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import { DEVELOPMENT_TRANSPORT } from './fixtures/analysisCorpus';
import { legacyRead } from './fixtures/legacyRead';
import { type WorldObject, WorldServer } from './fixtures/sourceWorld';
import {
  codeOf,
  listOf,
  objectOf,
  resourceOf,
  SETS,
  type SetName,
} from './parallelFixture';
import { runScript, summaryOf } from './quickjsRun';
import { isRunTool, runAnswerOf, runItemOf } from './runTool';

/** A foreign request of the fixture: in the system, of another development. */
const FOREIGN = 'ZFXK999998';
const LIBRARY = 'mcp-abap://library/analysis/';

/** A standard report: lines 5 to 7 are the development's, lines 9 to 11 another's. */
const REPORT: WorldObject = {
  type: 'PROG/P',
  name: 'RSTD_REP',
  sources: [
    {
      text: [
        'REPORT rstd_rep.',
        'PARAMETERS p_std TYPE i.',
        'START-OF-SELECTION.',
        "  CALL FUNCTION 'STD_FM'.",
        `*{   INSERT         ${DEVELOPMENT_TRANSPORT}         1`,
        "  CALL FUNCTION 'Z_OWN'.",
        '*}   INSERT',
        '  zcl_used=>run( ).',
        `*{   INSERT         ${FOREIGN}         1`,
        "  CALL FUNCTION 'Z_THEIRS'.",
        '*}   INSERT',
      ].join('\n'),
    },
  ],
};

const CALLER: WorldObject = {
  type: 'PROG/P',
  name: 'ZCALLER',
  sources: [{ text: 'REPORT zcaller.\nSTART-OF-SELECTION.\n  WRITE 1.' }],
};

const json = (value: JsonValue): McpResult => ({
  content: [{ type: 'text', text: JSON.stringify(value) }],
});

const memberOf = (args: JsonValue, key: string): JsonValue =>
  objectOf(args)[key] ?? null;

/** The sources of `world`, with the development's request listing `entries` and the scripts run from a script. */
class ChangesServer extends WorldServer {
  /** Whether the version history of every object names the development's request. */
  history = false;
  /** The object whose outline SAP refuses. */
  outlineRefused = '';
  /** The users where-used names of each target, by its type and name; none for any other. */
  users: Readonly<Record<string, readonly JsonObject[]>> = {};
  /** The objects of each where-used call. */
  readonly searched: JsonObject[][] = [];
  /** The statements SAP answers for a usage, by its identifier; a usage not here goes on to the world. */
  snippets: Readonly<Record<string, readonly JsonObject[]>> = {};

  private readonly programs: readonly WorldObject[];

  constructor(
    private readonly set: SetName,
    world: readonly WorldObject[],
    private readonly entries: readonly JsonObject[],
  ) {
    super(world);
    this.programs = world.filter((each) => each.type === 'PROG/P');
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    // A HandlerRead call's members as sent, and those it does not carry as
    // the read it replaced names them (`view`, `transport_number`).
    const call = {
      ...objectOf(legacyRead(name, args).args),
      ...objectOf(args),
    };
    if (isRunTool(name)) {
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
      return runAnswerOf(name, { state: 'finished', result: objectOf(result) });
    }
    if (
      call.transport_number === DEVELOPMENT_TRANSPORT &&
      (name === 'ReadTransportObjects' ||
        (call.object_type === 'TRANSPORT' && call.part !== 'metadata'))
    ) {
      return json({
        transport_number: DEVELOPMENT_TRANSPORT,
        objects: [...this.entries],
      });
    }
    if (
      call.view === 'parts' &&
      String(call.object_name) === this.outlineRefused
    ) {
      return { ...json('no outline today'), isError: true };
    }
    const identifiers = listOf(call.object_identifiers ?? []).map(String);
    if (
      (name === 'GetWhereUsed' || call.action === 'where_used') &&
      identifiers.length > 0 &&
      identifiers.every((identifier) => this.snippets[identifier])
    ) {
      return json({
        queries: [
          {
            items: identifiers.map((identifier) => ({
              object_identifier: identifier,
              snippets: [...(this.snippets[identifier] ?? [])],
            })),
            errors: [],
          },
        ],
      });
    }
    if (
      (name === 'GetWhereUsed' || call.action === 'where_used') &&
      call.objects !== undefined
    ) {
      const targets = listOf(memberOf(args, 'objects')).map(objectOf);
      this.searched.push(targets);
      return json({
        queries: targets.map((target) => {
          // Core names a module GROUP|MODULE, compact its group in parent_name.
          const named =
            target.parent_name === undefined
              ? String(target.object_name)
              : `${String(target.parent_name)}|${String(target.object_name)}`;
          const items = [
            ...(this.users[`${String(target.object_type)} ${named}`] ?? []),
          ].map((item) => ({ ...item, role: 'result' }));
          return {
            items,
            errors: [],
            totals: {
              references_sap: items.length,
              references_returned: items.length,
            },
          };
        }),
      });
    }
    // With `history`, every object's versions name the development's request.
    if (
      this.history &&
      (name === 'GetObjectVersions' ||
        (name === 'HandlerRead' && call.part === 'versions'))
    ) {
      return super.answer(name, { ...call, object_name: 'ZROOT' });
    }
    // A program's source, as its tool answers it: a JSON text in both sets.
    const program = this.programs.find(
      (each) => each.name === (call.program_name ?? call.object_name),
    );
    if (
      program !== undefined &&
      (name === 'GetProgram' || name === 'HandlerRead') &&
      (call.part === undefined || call.part === 'source')
    ) {
      return json({ success: true, source: program.sources[0]?.text ?? '' });
    }
    return super.answer(name, args);
  }
}

const REP_ENTRY = { pgmid: 'R3TR', type: 'PROG', name: 'RSTD_REP' };

const run = async (
  set: SetName,
  name: string,
  server: ChangesServer,
  args: JsonObject,
): Promise<JsonObject> =>
  summaryOf(await runScript(codeOf(set, name), args, server));

const jsonAt = (server: ChangesServer, uri: JsonValue | undefined) =>
  objectOf(JSON.parse(server.resources.get(String(uri))?.text ?? 'null'));

/** The rows of a table of code-facts. */
function rowsOf(
  server: ChangesServer,
  facts: JsonObject,
  table: string,
): JsonObject[] {
  const { tables } = jsonAt(server, facts.facts_uri);
  const found = objectOf(tables)[table];
  return found === undefined
    ? []
    : listOf(jsonAt(server, objectOf(found).uri).rows).map(objectOf);
}

const ROOT = { type: 'PROG', name: 'RSTD_REP' };
const SCOPE = { transports: [DEVELOPMENT_TRANSPORT] };
const EVENT = 'PROG RSTD_REP / event START-OF-SELECTION';

async function modifiedCorpus(
  set: SetName,
  args: JsonObject = { root: ROOT, ...SCOPE },
) {
  const server = new ChangesServer(set, [REPORT, CALLER], [REP_ENTRY]);
  const answer = await run(set, 'corpus', server, args);
  const index = resourceOf(server, answer, 'index_uri');
  return {
    server,
    index,
    uri: String(answer.index_uri),
    entries: listOf(index.objects).map(objectOf),
  };
}

for (const set of SETS) {
  describe(`analysis/${set}: a modification is the development's`, () => {
    it('in a source read whole: its lines stay in the unit that holds them, and the entry says which; the standard object is outside', async () => {
      const { server, entries, uri } = await modifiedCorpus(set);
      assert.deepEqual(
        entries.map((each) => [
          each.object_name,
          each.kind ?? null,
          each.in_development,
          each.units,
        ]),
        [
          ['RSTD_REP', null, false, 2],
          ['RSTD_REP', 'modification', true, 0],
        ],
      );
      const [block, ...more] = listOf(entries[1]?.modifications).map(objectOf);
      assert.deepEqual(more, []);
      assert.deepEqual(
        [block?.kind, block?.request, block?.first_line, block?.last_line],
        ['INSERT', DEVELOPMENT_TRANSPORT, 5, 7],
      );
      assert.deepEqual(
        listOf(block?.held_by).map((held) => {
          const { uri: at, unit, first_line, last_line } = objectOf(held);
          assert.ok(
            server.resources.get(String(at))?.text.includes('6:   CALL FUN'),
          );
          return [unit, first_line, last_line];
        }),
        [[EVENT, 5, 7]],
      );
      const excerpt = await run(set, 'excerpt', server, {
        index: uri,
        take: [{ pattern: 'Z_OWN' }],
      });
      const taken = server.resources.get(String(excerpt.excerpts_uri))?.text;
      assert.equal(
        String(taken).split("CALL FUNCTION 'Z_OWN'").length,
        2,
        taken,
      );
    });

    it('in the include of a function module the group read whole: its lines stay in the module’s unit, read by the module’s name', async () => {
      const group: WorldObject = {
        type: 'FUGR/F',
        name: 'RSTD_FG',
        sources: [
          { text: 'INCLUDE lrstd_fguxx.\n' },
          {
            name: 'LRSTD_FGUXX',
            text: 'INCLUDE lrstd_fgu01.\nINCLUDE lrstd_fgu02.\n',
          },
          {
            name: 'LRSTD_FGU01',
            module: true,
            moduleName: 'RSTD_FM',
            text: [
              'FUNCTION rstd_fm.',
              "  CALL FUNCTION 'STD_FM'.",
              `*{   INSERT         ${DEVELOPMENT_TRANSPORT}         1`,
              "  CALL FUNCTION 'RSTD_USED'.",
              '*}   INSERT',
              'ENDFUNCTION.',
            ].join('\n'),
          },
          {
            name: 'LRSTD_FGU02',
            module: true,
            moduleName: 'RSTD_USED',
            text: 'FUNCTION rstd_used.\nENDFUNCTION.',
          },
        ],
      };
      const server = new ChangesServer(
        set,
        [group, CALLER],
        [{ pgmid: 'LIMU', type: 'REPS', name: 'LRSTD_FGU01' }],
      );
      const answer = await run(set, 'corpus', server, {
        root: { type: 'FUGR', name: 'RSTD_FG' },
        ...SCOPE,
      });
      const entries = listOf(
        resourceOf(server, answer, 'index_uri').objects,
      ).map(objectOf);
      const entry = entries.find((each) => each.kind === 'modification');
      assert.deepEqual(
        [entry?.object_name, entry?.in_development, entry?.units],
        ['LRSTD_FGU01', true, 0],
      );
      const [block, ...more] = listOf(entry?.modifications).map(objectOf);
      assert.deepEqual(more, []);
      assert.deepEqual(
        listOf(block?.held_by).map((held) => {
          const {
            uri: at,
            unit,
            include,
            first_line,
            last_line,
          } = objectOf(held);
          assert.ok(
            server.resources
              .get(String(at))
              ?.text.includes("4:   CALL FUNCTION 'RSTD_USED'"),
          );
          return [unit, include, first_line, last_line];
        }),
        [
          [
            'FUGR RSTD_FG / function RSTD_FM',
            '/sap/bc/adt/functions/groups/rstd_fg/fmodules/rstd_fm/source/main',
            3,
            5,
          ],
        ],
      );
      // The include is read once, for its marks: the module's lines are compared with no read more.
      assert.equal(server.asked.get('include LRSTD_FGU01'), 1);
      // A use SAP names at the module's address is in the development's lines.
      const module = '/sap/bc/adt/functions/groups/rstd_fg/fmodules/rstd_fm';
      server.users = {
        'FUGR/FF RSTD_FG|RSTD_USED': [
          {
            object_type: 'FUGR/FF',
            object_name: 'RSTD_FM',
            package: 'SAP_STD',
            uri: module,
            reference_uri: `${module}/source/main`,
            object_identifier: 'in-module',
          },
        ],
      };
      server.snippets = {
        'in-module': [
          {
            uri: `${module}/source/main#start=4,3;end=4,28`,
            content: "  CALL FUNCTION 'RSTD_USED'.",
            matches: '3-28,gradeDirect',
          },
        ],
      };
      const graph = resourceOf(
        server,
        await run(set, 'where-used', server, {
          index: String(answer.index_uri),
        }),
        'graph_uri',
      );
      assert.deepEqual(
        listOf(graph.edges)
          .map(objectOf)
          .map((edge) => [edge.line, edge.in_development ?? false]),
        [[4, true]],
      );
    });

    it('in the include of a function module whose lines only a module of another group has: each block is a unit of the development', async () => {
      const block = [
        `*{   INSERT         ${DEVELOPMENT_TRANSPORT}         1`,
        "  CALL FUNCTION 'Z_OWN'.",
        '*}   INSERT',
      ];
      const groupOf = (name: string, module: string): WorldObject => ({
        type: 'FUGR/F',
        name,
        sources: [
          { text: `INCLUDE l${name.toLowerCase()}uxx.\n` },
          {
            name: `L${name}UXX`,
            text: `INCLUDE l${name.toLowerCase()}u01.\n`,
          },
          {
            name: `L${name}U01`,
            module: true,
            moduleName: module,
            text: [
              `FUNCTION ${module.toLowerCase()}.`,
              ...block,
              'ENDFUNCTION.',
            ].join('\n'),
          },
        ],
      });
      const server = new ChangesServer(
        set,
        [
          groupOf('RSTD_FG', 'RSTD_FM'),
          groupOf('RSTD_FH', 'RSTD_FM_TWO'),
          CALLER,
        ],
        [{ pgmid: 'LIMU', type: 'REPS', name: 'LRSTD_FGU01' }],
      );
      const answer = await run(set, 'corpus', server, {
        root: { type: 'FUGR', name: 'RSTD_FH' },
        ...SCOPE,
      });
      const entries = listOf(
        resourceOf(server, answer, 'index_uri').objects,
      ).map(objectOf);
      // The other group is read whole: its module has the same lines.
      assert.ok(
        entries.some(
          (each) => each.object_name === 'RSTD_FH' && Number(each.units) > 0,
        ),
        JSON.stringify(entries.map((each) => [each.object_name, each.units])),
      );
      const entry = entries.find((each) => each.kind === 'modification');
      assert.deepEqual([entry?.in_development, entry?.units], [true, 1]);
      const [held] = listOf(
        listOf(entry?.modifications).map(objectOf)[0]?.held_by,
      ).map(objectOf);
      assert.equal(held?.unit, 'PROG LRSTD_FGU01 / modification 2');
    });

    it('in the include of a function module whose lines two modules of the group have: each block is a unit of the development', async () => {
      const block = [
        `*{   INSERT         ${DEVELOPMENT_TRANSPORT}         1`,
        "  CALL FUNCTION 'Z_OWN'.",
        '*}   INSERT',
      ];
      const group: WorldObject = {
        type: 'FUGR/F',
        name: 'RSTD_FG',
        sources: [
          { text: 'INCLUDE lrstd_fguxx.\n' },
          {
            name: 'LRSTD_FGUXX',
            text: 'INCLUDE lrstd_fgu01.\nINCLUDE lrstd_fgu02.\n',
          },
          {
            name: 'LRSTD_FGU01',
            module: true,
            moduleName: 'RSTD_FM',
            text: ['FUNCTION rstd_fm.', ...block, 'ENDFUNCTION.'].join('\n'),
          },
          {
            name: 'LRSTD_FGU02',
            module: true,
            moduleName: 'RSTD_FM_TWO',
            text: ['FUNCTION rstd_fm_two.', ...block, 'ENDFUNCTION.'].join(
              '\n',
            ),
          },
        ],
      };
      const server = new ChangesServer(
        set,
        [group, CALLER],
        [{ pgmid: 'LIMU', type: 'REPS', name: 'LRSTD_FGU01' }],
      );
      const answer = await run(set, 'corpus', server, {
        root: { type: 'FUGR', name: 'RSTD_FG' },
        ...SCOPE,
      });
      const entry = listOf(resourceOf(server, answer, 'index_uri').objects)
        .map(objectOf)
        .find((each) => each.kind === 'modification');
      assert.deepEqual([entry?.in_development, entry?.units], [true, 1]);
    });

    it('in the include of a function module whose lines differ from the module’s: each block is a unit of the development', async () => {
      const group: WorldObject = {
        type: 'FUGR/F',
        name: 'RSTD_FG',
        sources: [
          { text: 'INCLUDE lrstd_fguxx.\n' },
          { name: 'LRSTD_FGUXX', text: 'INCLUDE lrstd_fgu01.\n' },
          {
            name: 'LRSTD_FGU01',
            module: true,
            moduleName: 'RSTD_FM',
            text: [
              'FUNCTION rstd_fm.',
              "  CALL FUNCTION 'STD_FM'.",
              `*{   INSERT         ${DEVELOPMENT_TRANSPORT}         1`,
              "  CALL FUNCTION 'Z_OWN'.",
              '*}   INSERT',
              'ENDFUNCTION.',
            ].join('\n'),
          },
        ],
      };
      class ChangedServer extends ChangesServer {
        override async answer(
          name: string,
          args: JsonValue,
        ): Promise<McpResult> {
          const answer = await super.answer(name, args);
          // The include as SAP has it now: its marked line is another than the module's.
          // Core names the include include_name, compact HandlerRead
          // object_name of an INCLUDE.
          const include =
            memberOf(args, 'object_type') === 'INCLUDE'
              ? memberOf(args, 'object_name')
              : memberOf(args, 'include_name');
          return include === 'LRSTD_FGU01'
            ? json({
                success: true,
                source: [
                  'FUNCTION rstd_fm.',
                  "  CALL FUNCTION 'STD_FM'.",
                  `*{   INSERT         ${DEVELOPMENT_TRANSPORT}         1`,
                  "  CALL FUNCTION 'Z_OTHER'.",
                  '*}   INSERT',
                  'ENDFUNCTION.',
                ].join('\n'),
              })
            : answer;
        }
      }
      const server = new ChangedServer(
        set,
        [group, CALLER],
        [{ pgmid: 'LIMU', type: 'REPS', name: 'LRSTD_FGU01' }],
      );
      const answer = await run(set, 'corpus', server, {
        root: { type: 'FUGR', name: 'RSTD_FG' },
        ...SCOPE,
      });
      const entry = listOf(resourceOf(server, answer, 'index_uri').objects)
        .map(objectOf)
        .find((each) => each.kind === 'modification');
      assert.deepEqual([entry?.in_development, entry?.units], [true, 1]);
      const [block] = listOf(entry?.modifications).map(objectOf);
      assert.deepEqual(
        listOf(block?.held_by).map((held) => objectOf(held).unit),
        ['PROG LRSTD_FGU01 / modification 3'],
      );
    });

    it('in a source not read whole: each block is a unit of the development', async () => {
      const { server, entries } = await modifiedCorpus(set, {
        root: { type: 'PROG', name: 'ZCALLER' },
        ...SCOPE,
      });
      const entry = entries.find((each) => each.kind === 'modification');
      assert.deepEqual([entry?.in_development, entry?.units], [true, 1]);
      const [unit] = listOf(resourceOf(server, objectOf(entry), 'uri').units);
      assert.equal(objectOf(unit).in_development, true);
      const [block] = listOf(entry?.modifications).map(objectOf);
      const [held] = listOf(block?.held_by).map(objectOf);
      assert.deepEqual(
        [held?.unit, held?.uri],
        ['PROG RSTD_REP / modification 5', objectOf(unit).uri],
      );
    });

    it('the facts and the edges of its lines are the development’s, the others of the unit are not', async () => {
      for (const given of [false, true]) {
        const { server, uri } = await modifiedCorpus(set);
        const facts = await run(set, 'code-facts', server, { index: uri });
        assert.deepEqual(
          rowsOf(server, facts, 'function_calls').map((row) => [
            row.name,
            row.line,
            row.in_development ?? null,
          ]),
          [
            ['STD_FM', 4, null],
            ['Z_OWN', 6, true],
            ['Z_THEIRS', 10, null],
          ],
        );
        const development = given
          ? {
              development: String(
                (
                  await run(set, 'development', server, {
                    root: ROOT,
                    ...SCOPE,
                  })
                ).development_uri,
              ),
            }
          : {};
        for (const name of ['call-graph', 'dependency-graph']) {
          const graph = resourceOf(
            server,
            await run(set, name, server, { index: uri, ...development }),
            'graph_uri',
          );
          const edges = listOf(graph.edges).map(objectOf);
          const marked = edges.filter((edge) => edge.in_development === true);
          assert.deepEqual(
            marked.map((edge) => edge.to),
            [name === 'call-graph' ? 'function Z_OWN' : 'FUNC Z_OWN'],
          );
          assert.deepEqual(
            listOf(marked[0]?.sites).map((site) => [
              objectOf(site).include_line,
              objectOf(site).in_development,
            ]),
            [[6, true]],
          );
          assert.ok(edges.length >= 4);
          const own = listOf(graph.nodes)
            .map(objectOf)
            .filter((node) => String(node.id).startsWith('PROG RSTD_REP'));
          assert.ok(own.length > 0);
          assert.deepEqual(
            own.filter((node) => node.in_development !== false),
            [],
          );
        }
      }
    });

    it('a block that is a unit: its node is the development’s, the node of its object is not', async () => {
      const { server, uri } = await modifiedCorpus(set, {
        root: { type: 'PROG', name: 'ZCALLER' },
        ...SCOPE,
      });
      const nodes = async (name: string) =>
        listOf(
          resourceOf(
            server,
            await run(set, name, server, { index: uri }),
            'graph_uri',
          ).nodes,
        )
          .map(objectOf)
          .filter((node) => String(node.id).startsWith('PROG RSTD_REP'))
          .map((node) => [node.id, node.in_development]);
      assert.deepEqual(await nodes('call-graph'), [
        ['PROG RSTD_REP / modification 5', true],
      ]);
      assert.deepEqual(await nodes('dependency-graph'), [
        ['PROG RSTD_REP', false],
      ]);
    });

    it('impact: a use in its lines is the development’s; the standard object that holds it is not followed', async () => {
      const { server, uri } = await modifiedCorpus(set);
      const address = '/sap/bc/adt/programs/programs/rstd_rep';
      const targets = [{ type: 'FUNC', name: 'ZG|Z_OWN' }];
      server.users = {
        'FUGR/FF ZG|Z_OWN': [
          {
            object_type: 'PROG/P',
            object_name: 'RSTD_REP',
            package: 'SAP_STD',
            uri: address,
            reference_uri: `${address}/source/main`,
            object_identifier: 'x',
          },
        ],
      };
      const development = String(
        (await run(set, 'development', server, { root: ROOT, ...SCOPE }))
          .development_uri,
      );
      const graph = resourceOf(
        server,
        await run(set, 'where-used', server, { targets, development }),
        'graph_uri',
      );
      const [edge, ...more] = listOf(graph.edges).map(objectOf);
      assert.deepEqual(more, []);
      assert.deepEqual([edge?.line, edge?.in_development], [6, true]);
      const user = listOf(graph.nodes)
        .map(objectOf)
        .find((node) => node.id === 'PROG/P RSTD_REP');
      assert.deepEqual([user?.in_development, user?.boundary], [false, true]);
      // The modified object of the corpus is a target, and stays outside.
      server.searched.splice(0);
      const whole = resourceOf(
        server,
        await run(set, 'where-used', server, { index: uri }),
        'graph_uri',
      );
      assert.deepEqual(
        server.searched.flat().map((each) => each.object_name),
        ['RSTD_REP'],
      );
      assert.deepEqual(
        listOf(whole.nodes)
          .map(objectOf)
          .map((node) => [node.name, node.depth, node.in_development]),
        [['RSTD_REP', 0, false]],
      );
    });

    it('the reports name it: the object, its blocks, their requests and where to read them', async () => {
      const named = {
        type: 'PROG/P',
        name: 'RSTD_REP',
        blocks: 1,
        requests: [DEVELOPMENT_TRANSPORT],
      };
      // ZROOT's version history names the request.
      const root: WorldObject = { ...CALLER, name: 'ZROOT' };
      for (const args of [
        { packages: ['ZFIX_SUB'], ...SCOPE },
        { root: { type: 'PROG', name: 'ZROOT' } },
      ]) {
        const server = new ChangesServer(set, [REPORT, root], [REP_ENTRY]);
        const answer = await run(set, 'development-overview', server, args);
        const facts = objectOf(answer.facts);
        // The root alone does not reach the modified object: it is named apart, its code not read.
        const beyond = args.root !== undefined;
        const holder = beyond ? facts.changes_elsewhere : facts.consists_of;
        const [found, ...more] = listOf(objectOf(holder).modifications);
        assert.deepEqual(more, []);
        const { uri, package: _package, ...rest } = objectOf(found);
        assert.deepEqual(rest, named);
        if (beyond) {
          assert.equal(uri, undefined);
          assert.equal(objectOf(facts.consists_of).modifications, undefined);
          continue;
        }
        assert.equal(
          listOf(jsonAt(server, uri).modifications).length,
          named.blocks,
        );
      }
    });

    it('impact-analysis names the modifications of the changed object, and a user whose modified lines use it', async () => {
      const changed = new ChangesServer(set, [REPORT], [REP_ENTRY]);
      changed.history = true;
      const standard = await run(set, 'impact-analysis', changed, {
        root: ROOT,
      });
      const { uris, ...counted } = objectOf(
        objectOf(objectOf(standard.facts).change).modifications,
      );
      assert.deepEqual(counted, {
        blocks: 1,
        requests: [DEVELOPMENT_TRANSPORT],
      });
      assert.equal(listOf(uris).length, 1);

      const text = String(REPORT.sources[0]?.text).replace(
        "CALL FUNCTION 'Z_OWN'",
        'zcl_fix_b=>run( )',
      );
      const server = new ChangesServer(
        set,
        [{ ...REPORT, sources: [{ text }] }, CLASS_B],
        [REP_ENTRY],
      );
      server.history = true;
      server.users = {
        'CLAS/OC ZCL_FIX_B': [
          {
            object_type: 'PROG/P',
            object_name: 'RSTD_REP',
            package: 'SAP_STD',
            reference_uri: '/sap/bc/adt/programs/programs/rstd_rep/source/main',
            object_identifier: 'x',
          },
        ],
      };
      const used = await run(set, 'impact-analysis', server, {
        root: { type: 'CLAS', name: 'ZCL_FIX_B' },
      });
      const found = Object.values(objectOf(used.facts)).flatMap((fact) =>
        fact !== null &&
        typeof fact === 'object' &&
        !Array.isArray(fact) &&
        fact.in_modifications !== undefined
          ? listOf(fact.in_modifications)
          : [],
      );
      assert.deepEqual(found, [
        { type: 'PROG/P', name: 'RSTD_REP', package: 'SAP_STD', uses: 1 },
      ]);
    });

    it('packages without a request: what the development modifies is not known, a gap that says why', async () => {
      const server = new ChangesServer(set, [REPORT, CALLER], [REP_ENTRY]);
      const development = await run(set, 'development', server, {
        packages: ['ZFIX_SUB'],
      });
      const unknown = (resource: JsonObject) =>
        listOf(resource.gaps)
          .map(objectOf)
          .filter((gap) => gap.code === 'modifications_unknown');
      const [gap, ...more] = unknown(
        resourceOf(server, development, 'development_uri'),
      );
      assert.deepEqual(more, []);
      assert.ok(String(gap?.message).includes('no request of it is known'));
      const corpus = await run(set, 'corpus', server, {
        development: String(development.development_uri),
      });
      assert.equal(unknown(resourceOf(server, corpus, 'index_uri')).length, 1);
      const walked = await run(set, 'corpus', server, {
        root: { type: 'PROG', name: 'ZCALLER' },
        packages: ['ZFIX_SUB'],
      });
      assert.equal(unknown(resourceOf(server, walked, 'index_uri')).length, 1);
      const known = await run(set, 'development', server, {
        packages: ['ZFIX_SUB'],
        ...SCOPE,
      });
      assert.deepEqual(
        unknown(resourceOf(server, known, 'development_uri')),
        [],
      );
    });

    it('a source only another development marked is listed as foreign, and is no target', async () => {
      const [source] = REPORT.sources;
      const server = new ChangesServer(
        set,
        [
          {
            ...REPORT,
            sources: [
              {
                text: String(source?.text)
                  .split(DEVELOPMENT_TRANSPORT)
                  .join(FOREIGN),
              },
            ],
          },
          CALLER,
        ],
        [REP_ENTRY],
      );
      const corpus = await run(set, 'corpus', server, {
        root: { type: 'PROG', name: 'ZCALLER' },
        ...SCOPE,
      });
      const index = resourceOf(server, corpus, 'index_uri');
      const foreign = listOf(index.objects)
        .map(objectOf)
        .filter((each) => each.kind === 'foreign-modification');
      assert.deepEqual(
        foreign.map((each) => [each.in_development, each.modifications]),
        [[false, undefined]],
      );
      await run(set, 'where-used', server, { index: String(corpus.index_uri) });
      assert.deepEqual(
        server.searched.flat().map((each) => each.object_name),
        ['ZCALLER'],
      );
    });
  });

  describe(`analysis/${set}: a root that was not read`, () => {
    it('the reports name the root asked for and why it was not read', async () => {
      for (const name of ['impact-analysis', 'development-overview']) {
        const server = new ChangesServer(set, [CALLER], []);
        server.outlineRefused = 'ZCALLER';
        const answer = await run(set, name, server, {
          root: { type: 'PROG', name: 'ZCALLER' },
        });
        const facts = objectOf(answer.facts);
        const asked = objectOf(facts.change ?? facts.object);
        assert.equal(asked.asked_for, 'PROG ZCALLER', name);
        assert.ok(
          JSON.stringify(asked.unread).includes('no outline today'),
          JSON.stringify(asked),
        );
        assert.equal(facts.of, undefined);
        assert.equal(facts.entry_points, undefined);
      }
    });
  });
}

const CLASS_B: WorldObject = {
  type: 'CLAS/OC',
  name: 'ZCL_FIX_B',
  sources: [
    {
      text: [
        'CLASS zcl_fix_b DEFINITION PUBLIC.',
        '  PUBLIC SECTION.',
        '    CLASS-METHODS run.',
        'ENDCLASS.',
        'CLASS zcl_fix_b IMPLEMENTATION.',
        '  METHOD run.',
        '    WRITE 1.',
        '  ENDMETHOD.',
        'ENDCLASS.',
      ].join('\n'),
    },
  ],
};

const GROUP: WorldObject = {
  type: 'FUGR/F',
  name: 'ZFG',
  sources: [{ text: 'FUNCTION-POOL zfg.' }],
};

/** An index of `objects`, each its outline's elements and its units, as corpus.js stores one. */
function indexOf(
  server: ChangesServer,
  objects: readonly { entry: JsonObject; data: JsonObject }[],
): string {
  const put = (uri: string, value: JsonValue): string => {
    server.resources.set(uri, {
      uri,
      text: JSON.stringify(value),
      description: undefined,
      mimeType: undefined,
    });
    return uri;
  };
  return put('mcp-abap://resource/index', {
    corpus: 'DEVC Z',
    gaps: [],
    objects: objects.map(({ entry, data }, at) => ({
      ...entry,
      uri: put(`mcp-abap://resource/object-${at}`, data),
    })),
  });
}

for (const set of SETS) {
  describe(`analysis/${set}: what belongs to a development`, () => {
    it('a function module its request lists is its group, which the corpus of the development reads', async () => {
      const server = new ChangesServer(
        set,
        [GROUP],
        [{ pgmid: 'LIMU', type: 'FUNC', name: 'Z_FM' }],
      );
      const answer = await run(set, 'development', server, {
        packages: ['ZFIX_SUB'],
        namespace: 'ZF',
        ...SCOPE,
      });
      assert.deepEqual(
        listOf(resourceOf(server, answer, 'development_uri').members)
          .map(objectOf)
          .filter((each) => !String(each.object_type).startsWith('ENHO'))
          .map((each) => [each.object_type, each.object_name, each.requests]),
        [['FUGR/F', 'ZFG', [DEVELOPMENT_TRANSPORT]]],
      );
      const corpus = await run(set, 'corpus', server, {
        development: String(answer.development_uri),
      });
      assert.deepEqual(
        listOf(resourceOf(server, corpus, 'index_uri').objects)
          .map(objectOf)
          .filter((each) => each.kind === undefined)
          .map((each) => [each.object_name, each.boundary]),
        [['ZFG', false]],
      );
    });

    it('the class of its BAdI implementation is read whole where the walk held it as an outline', async () => {
      const server = new ChangesServer(
        set,
        [
          {
            ...CALLER,
            sources: [
              {
                text: 'REPORT zcaller.\nSTART-OF-SELECTION.\n  zcl_fix_b=>run( ).',
              },
            ],
          },
          CLASS_B,
        ],
        [{ pgmid: 'R3TR', type: 'ENHO', name: 'ZENH_BADI' }],
      );
      const corpus = await run(set, 'corpus', server, {
        root: { type: 'PROG', name: 'ZCALLER' },
        ...SCOPE,
      });
      const index = resourceOf(server, corpus, 'index_uri');
      const found = listOf(index.objects)
        .map(objectOf)
        .filter((each) => each.object_name === 'ZCL_FIX_B');
      assert.deepEqual(
        found.map((each) => [each.boundary, Number(each.units) > 0]),
        [[false, true]],
      );
      assert.ok(
        listOf(index.by_depth)
          .map(objectOf)
          .every((each) => each.boundary === 0),
      );
    });

    it('a reference to a built-in type is no class: nothing is searched, no use of it is told', async () => {
      const server = new ChangesServer(
        set,
        [
          {
            ...CALLER,
            sources: [
              {
                text: [
                  'REPORT zcaller.',
                  'DATA gr_i TYPE REF TO i.',
                  'DATA gr_s TYPE REF TO string.',
                  'DATA gr_d TYPE REF TO data.',
                  'DATA go_b TYPE REF TO zcl_fix_b.',
                ].join('\n'),
              },
            ],
          },
          CLASS_B,
        ],
        [],
      );
      const corpus = await run(set, 'corpus', server, {
        root: { type: 'PROG', name: 'ZCALLER' },
      });
      assert.deepEqual(
        listOf(resourceOf(server, corpus, 'index_uri').objects)
          .map(objectOf)
          .map((each) => each.object_name),
        ['ZCALLER', 'ZCL_FIX_B'],
      );
      assert.equal(
        server.calls.some((call) =>
          ['"I"', '"STRING"', '"DATA"'].some((name) =>
            JSON.stringify(call.args).includes(name),
          ),
        ),
        false,
      );
      const graph = resourceOf(
        server,
        await run(set, 'dependency-graph', server, {
          index: String(corpus.index_uri),
        }),
        'graph_uri',
      );
      assert.deepEqual(
        listOf(graph.edges).map((edge) => objectOf(edge).to),
        ['CLAS ZCL_FIX_B'],
      );
    });
  });

  describe(`analysis/${set}/where-used.js: its targets and its counts`, () => {
    const user = (name: string): JsonObject => ({
      object_type: 'PROG/P',
      object_name: name,
      package: 'ZP',
      reference_uri: `/sap/bc/adt/programs/programs/${name.toLowerCase()}/source/main`,
      object_identifier: name,
    });

    it('the function modules of a group are its outline’s, one whose source was not read too', async () => {
      const server = new ChangesServer(set, [], []);
      const index = indexOf(server, [
        {
          entry: {
            object_type: 'FUGR/F',
            object_name: 'ZFG',
            depth: 0,
            in_development: true,
            boundary: false,
          },
          data: {
            elements: [
              { type: 'FUGR/FF', name: 'Z_READ', scope: [] },
              { type: 'FUGR/FF', name: 'Z_REFUSED', scope: [] },
              { type: 'FUGR/I', name: 'LZFGTOP', scope: [] },
            ],
            units: [{ level: 'function', name: 'Z_READ', part: 'Z_READ' }],
          },
        },
      ]);
      await run(set, 'where-used', server, { index });
      // Core names a module GROUP|MODULE, compact its group in parent_name.
      assert.deepEqual(
        server.searched
          .flat()
          .map((each) =>
            each.parent_name === undefined
              ? each.object_name
              : `${String(each.parent_name)}|${String(each.object_name)}`,
          )
          .sort(),
        ['ZFG|Z_READ', 'ZFG|Z_REFUSED'],
      );
    });

    it('a target that uses another is a user as any other', async () => {
      const server = new ChangesServer(set, [], []);
      server.users = {
        'PROG/P ZONE': [user('ZTWO'), user('ZTHREE')],
        'PROG/P ZTWO': [user('ZTHREE')],
      };
      const answer = await run(set, 'where-used', server, {
        targets: [
          { type: 'PROG', name: 'ZONE' },
          { type: 'PROG', name: 'ZTWO' },
        ],
        depth: 1,
      });
      assert.equal(answer.users, 2);
    });

    it('text elements go with whose they are; without it they are a gap, and the others are searched', async () => {
      const server = new ChangesServer(set, [], []);
      const answer = await run(set, 'where-used', server, {
        targets: [
          { type: 'PROG/PX', name: 'ZONE', container: 'program' },
          { type: 'PROG/PX', name: 'ZONE', container: 'function_group' },
          { type: 'PROG/PX', name: 'ZTWO' },
          { type: 'PROG', name: 'ZTHREE' },
        ],
      });
      assert.deepEqual(
        server.searched
          .flat()
          // Compact names the container by its holder type (parent_type).
          .map((each) => [
            each.object_type,
            each.object_name,
            each.container ??
              (each.parent_type === 'PROG'
                ? 'program'
                : each.parent_type === 'FUGR'
                  ? 'function_group'
                  : null),
          ])
          .sort(),
        [
          ['PROG/P', 'ZTHREE', null],
          ['PROG/PX', 'ZONE', 'function_group'],
          ['PROG/PX', 'ZONE', 'program'],
        ],
      );
      const graph = resourceOf(server, answer, 'graph_uri');
      assert.deepEqual(
        listOf(graph.gaps)
          .map(objectOf)
          .map((gap) => [gap.target, gap.code]),
        [['PROG/PX ZTWO', 'container_missing']],
      );
    });

    it('a local class’s include is read together with the other sources', async () => {
      const server = new ChangesServer(set, [], []);
      server.users = {
        'PROG/P ZONE': [
          'definitions',
          'implementations',
          'macros',
          'testclasses',
        ].map((include) => ({
          object_type: 'CLAS/OC',
          object_name: 'ZCL_U',
          package: 'ZP',
          reference_uri: `/sap/bc/adt/oo/classes/zcl_u/includes/${include}`,
          object_identifier: include,
        })),
      };
      await run(set, 'where-used', server, {
        targets: [{ type: 'PROG', name: 'ZONE' }],
        depth: 1,
      });
      // Core names the class class_name, compact HandlerRead object_name.
      const reads = server.calls.filter(
        (call) =>
          (objectOf(call.args).class_name ??
            objectOf(call.args).object_name) === 'ZCL_U',
      );
      assert.equal(reads.length, 4);
      // Recorded: into an envelope, or while its key has a batch open.
      for (const read of reads) {
        const batch = server.calls
          .slice(0, server.calls.indexOf(read))
          .filter(
            (call) =>
              call.name === 'HandlerBatch' && call.session === read.session,
          )
          .at(-1);
        assert.ok(
          set === 'core'
            ? objectOf(read.args).envelope_handle !== undefined
            : objectOf(batch?.args).action === 'begin',
          JSON.stringify(read),
        );
      }
    });
  });
}
