/**
 * The facts `analysis/development-overview.js` and `analysis/examine-change.js`
 * answer, in both families: what an object is, what it consists of and uses,
 * who uses it, and what is not known — from what the runs stored, with no
 * read of SAP more.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, SAP played from the
 * sources (`fixtures/sourceWorld.ts`) or the fixture corpus; nothing leaves
 * the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import {
  DEVELOPMENT_TRANSPORT,
  FixtureServer,
  HOOKED_TRANSPORT,
  PACKAGE,
  TRANSPORT,
} from './fixtures/analysisCorpus';
import { failureText } from './fixtures/factsCorpus';
import { type WorldObject, WorldServer } from './fixtures/sourceWorld';
import {
  codeOf,
  listOf,
  objectOf,
  SETS,
  type SetName,
} from './parallelFixture';
import { runScript, summaryOf } from './quickjsRun';
import { isRunTool, runAnswerOf, runItemOf } from './runTool';

const LIBRARY = 'mcp-abap://library/analysis/';
const abap = (...lines: string[]): string => `${lines.join('\n')}\n`;

/** A played run of a library script on `server`: its document, as the run tool answers it. */
async function ranOn(
  set: SetName,
  server: FixtureServer,
  name: string,
  args: JsonValue,
): Promise<McpResult> {
  const call = runItemOf(name, args);
  const script = String(call.script_uri).slice(LIBRARY.length, -'.js'.length);
  const result = await runScript(
    codeOf(set, script),
    objectOf(call.args),
    server,
  );
  return runAnswerOf(name, { state: 'finished', result });
}

const isRun = isRunTool;

class RunningCorpus extends FixtureServer {
  constructor(private readonly set: SetName) {
    super();
  }
  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    return isRun(name)
      ? ranOn(this.set, this, name, args)
      : super.answer(name, args);
  }
}

/** A corpus whose objects' enhancements SAP refuses to list, each. */
class UnlistedCorpus extends RunningCorpus {
  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    const { objects, part } = objectOf(args);
    if (name !== 'GetEnhancements' && part !== 'enhancements') {
      return super.answer(name, args);
    }
    const refused = listOf(objects).map((each) => ({
      ...objectOf(each),
      error: 'no list today',
    }));
    return {
      content: [{ type: 'text', text: JSON.stringify(refused) }],
    };
  }
}

class RunningWorld extends WorldServer {
  constructor(
    private readonly set: SetName,
    objects: readonly WorldObject[],
  ) {
    super(objects);
  }
  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    return isRun(name)
      ? ranOn(this.set, this, name, args)
      : super.answer(name, args);
  }
}

/** A world whose objects SAP finds and then refuses to read: its message is in the exception document alone. */
class RefusingWorld extends RunningWorld {
  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    const reads =
      !isRun(name) && !name.includes('Resource') && name !== 'SearchObject';
    const action = String(objectOf(args).action ?? '');
    return reads && !action.includes('search')
      ? {
          isError: true,
          content: [{ type: 'text', text: failureText('ZCL_RULE is gone') }],
        }
      : super.answer(name, args);
  }
}

/** A corpus whose impact run stored `graph`. */
class GivenGraph extends RunningCorpus {
  constructor(
    set: SetName,
    private readonly graph: JsonObject,
  ) {
    super(set);
  }
  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    if (
      !isRun(name) ||
      runItemOf(name, args).script_uri !== `${LIBRARY}impact.js`
    ) {
      return super.answer(name, args);
    }
    const saved = await super.answer('WriteResource', {
      kind: 'transfer',
      text: JSON.stringify(this.graph),
      description: 'graph',
      mime_type: 'application/json',
    });
    const { uri } = objectOf(
      JSON.parse(String(objectOf(listOf(saved.content)[0]).text)),
    );
    const result = {
      graph_uri: uri ?? null,
      overview_uri: uri ?? null,
      evidence: 'the evidence',
      resources: [{ uri: uri ?? null, holds: 'the graph' }],
      next: [{ read: uri ?? null, for: 'x' }],
    };
    return runAnswerOf(name, {
      state: 'finished',
      result: { summary: result, data: { uses: [] } },
    });
  }
}

async function answerOn(
  set: SetName,
  server: FixtureServer,
  name: string,
  args: JsonObject,
): Promise<JsonObject> {
  return summaryOf(await runScript(codeOf(set, name), args, server));
}

async function factsOn(
  set: SetName,
  server: FixtureServer,
  name: string,
  args: JsonObject,
): Promise<JsonObject> {
  return objectOf((await answerOn(set, server, name, args)).facts);
}

/** `facts` without the URIs, each of which must be of a resource the run stored. */
function withoutUris(server: FixtureServer, value: JsonValue): JsonValue {
  if (Array.isArray(value)) {
    return value.map((each) => withoutUris(server, each));
  }
  if (value === null || typeof value !== 'object') return value;
  const kept: JsonObject = {};
  for (const [key, each] of Object.entries(value)) {
    if (key === 'uri' || key === 'all' || key === 'dynamic_calls_uri') {
      assert.ok(server.resources.has(String(each)), `${key}: ${String(each)}`);
    } else if (each !== undefined) kept[key] = withoutUris(server, each);
  }
  return kept;
}

const CLASS: WorldObject = {
  type: 'CLAS/OC',
  name: 'ZCL_FACTS',
  sources: [
    {
      text: abap(
        'CLASS zcl_facts DEFINITION PUBLIC INHERITING FROM zcl_super CREATE PUBLIC.',
        '  PUBLIC SECTION.',
        '    INTERFACES zif_one.',
        '    METHODS: first, second IMPORTING iv TYPE i.',
        '    CLASS-METHODS third.',
        '  PRIVATE SECTION.',
        '    METHODS hidden.',
        'ENDCLASS.',
        'CLASS zcl_facts IMPLEMENTATION.',
        '  METHOD first.',
        '  ENDMETHOD.',
        '  METHOD second.',
        '  ENDMETHOD.',
        '  METHOD third.',
        '  ENDMETHOD.',
        '  METHOD hidden.',
        '  ENDMETHOD.',
        'ENDCLASS.',
      ),
    },
    {
      name: 'definitions',
      text: abap(
        'CLASS lcl_other DEFINITION.',
        '  PUBLIC SECTION.',
        '    METHODS local.',
        'ENDCLASS.',
      ),
    },
  ],
};

const IMPLEMENTING: WorldObject = {
  type: 'CLAS/OC',
  name: 'ZCL_RULE',
  sources: [
    {
      text: [
        'CLASS zcl_rule DEFINITION PUBLIC.',
        '  PUBLIC SECTION.',
        '    INTERFACES zif_rule.',
        '  PRIVATE SECTION.',
        '    METHODS hidden.',
        'ENDCLASS.',
        'CLASS zcl_rule IMPLEMENTATION.',
        '  METHOD zif_rule~calculate.',
        '  ENDMETHOD.',
        '  METHOD zif_rule~check.',
        '  ENDMETHOD.',
        '  METHOD hidden.',
        '  ENDMETHOD.',
        'ENDCLASS.',
      ].join('\n'),
    },
    {
      name: 'implementations',
      text: [
        'CLASS lcl_local DEFINITION.',
        '  PUBLIC SECTION.',
        '    INTERFACES zif_local.',
        'ENDCLASS.',
        'CLASS lcl_local IMPLEMENTATION.',
        '  METHOD zif_local~run.',
        '  ENDMETHOD.',
        'ENDCLASS.',
      ].join('\n'),
    },
  ],
};

const INTERFACE: WorldObject = {
  type: 'INTF/OI',
  name: 'ZIF_FACTS',
  sources: [
    {
      text: abap(
        'INTERFACE zif_facts PUBLIC.',
        '  INTERFACES zif_one.',
        '  METHODS go.',
        'ENDINTERFACE.',
      ),
    },
  ],
};

const HOST: WorldObject = {
  type: 'PROG/P',
  name: 'ZHOST',
  sources: [
    {
      text: abap('REPORT zhost.', 'INCLUDE zhost_f01.', 'START-OF-SELECTION.'),
    },
    { name: 'ZHOST_F01', text: abap('FORM out.', 'ENDFORM.') },
  ],
  plugins: [
    {
      name: 'ZENH_IN',
      line: 3,
      option: 'PR:ZHOST:A:EI',
      mode: 'static',
      replacing: false,
      text: "  WRITE 'x'.",
    },
  ],
};

const user = (
  id: string,
  pkg: string,
  inside: boolean,
  depth: number,
): JsonObject => ({
  id,
  type: id.slice(0, id.indexOf(' ')),
  name: id.slice(id.indexOf(' ') + 1),
  package: pkg,
  depth,
  in_development: inside,
  boundary: !inside,
});
const use = (target: string, by: string, pkg: string): JsonObject => ({
  target,
  user: by,
  package: pkg,
});
const ROOT_ID = 'PROG/P ZROOT';

for (const set of SETS) {
  describe(`analysis/${set}: the facts of the composing scripts`, () => {
    it('a root: what it is, its units, what it uses, the enhancements of the others counted, the gaps in words', async () => {
      const server = new RunningCorpus(set);
      const answer = await answerOn(set, server, 'development-overview', {
        root: { type: 'PROG', name: 'ZROOT' },
      });
      const {
        object,
        consists_of,
        entry_points,
        uses,
        enhanced_by,
        logical_database,
        not_known,
        other_enhancements,
        changes_elsewhere,
      } = objectOf(withoutUris(server, objectOf(answer.facts)));
      assert.deepEqual(object, {
        type: 'PROG/P',
        name: 'ZROOT',
        package: 'ZFIX_PKG',
        description: 'The text of ZROOT',
      });
      assert.deepEqual(objectOf(consists_of).units, {
        event: ['START-OF-SELECTION', 'GET PERNR'],
      });
      assert.equal(entry_points, '2 event units, named in consists_of');
      assert.deepEqual(logical_database, {
        name: 'ZLDB',
        program: 'SAPDBZLDB',
      });
      const { by_what_it_reaches, ...direct } = objectOf(uses);
      assert.deepEqual(direct, {
        in_development: { FUGR: ['ZFG'], PROG: ['ZSUB'] },
        outside: { PROG: ['ZOTHER'] },
      });
      assert.deepEqual(
        listOf(by_what_it_reaches).filter((each) =>
          ['ZFIX_SUB', 'SAP_STD'].includes(String(objectOf(each).package)),
        ),
        [
          {
            type: 'CLAS',
            package: 'SAP_STD',
            in_development: false,
            objects: 1,
          },
          {
            type: 'FUGR',
            package: 'ZFIX_SUB',
            in_development: true,
            objects: 1,
          },
        ],
      );
      assert.deepEqual(enhanced_by, []);
      assert.ok(
        listOf(objectOf(other_enhancements).objects).some(
          (each) => objectOf(each).type === 'ENHO/XHH',
        ),
      );
      // What the root's development changes beyond what the root reaches.
      assert.deepEqual(
        listOf(objectOf(changes_elsewhere).objects).map(
          (each) => objectOf(each).type,
        ),
        ['PROG/I', 'ENHO/XHB'],
      );
      const unknown = objectOf(not_known);
      assert.deepEqual(unknown.not_found, {
        by_the_root: ['ZCL_NOWHERE'],
        by_others: 0,
      });
      assert.equal(
        unknown.dynamic_calls,
        '2 calls have a target only a run knows',
      );
      assert.ok(
        listOf(answer.unread)
          .map(objectOf)
          .some(
            ({ what, why }) =>
              String(what).includes('ENHO ZENH_PKG') &&
              String(why).startsWith(
                'a class enhancement, or another kind ADT has no read for',
              ),
          ),
        JSON.stringify(answer.unread),
      );
    });

    it('a class: its superclass, interfaces and public methods, none private and none of a local class', async () => {
      const server = new RunningWorld(set, [CLASS]);
      const facts = await factsOn(set, server, 'development-overview', {
        root: { type: 'CLAS', name: 'ZCL_FACTS' },
      });
      assert.deepEqual(
        [facts.superclass, facts.interfaces, facts.entry_points],
        [
          'ZCL_SUPER',
          ['ZIF_ONE'],
          { public_methods: ['FIRST', 'SECOND', 'THIRD'] },
        ],
      );
      // An interface's methods are all public.
      const other = await factsOn(
        set,
        new RunningWorld(set, [INTERFACE]),
        'development-overview',
        { root: { type: 'INTF', name: 'ZIF_FACTS' } },
      );
      assert.deepEqual(
        [other.superclass, other.interfaces, other.entry_points],
        [null, ['ZIF_ONE'], { public_methods: ['GO'] }],
      );
    });

    it('a class: the methods it implements of its interfaces are entry points, as its units name them; a local class’s are not', async () => {
      const facts = await factsOn(
        set,
        new RunningWorld(set, [IMPLEMENTING]),
        'development-overview',
        { root: { type: 'CLAS', name: 'ZCL_RULE' } },
      );
      assert.deepEqual(facts.entry_points, {
        public_methods: ['ZIF_RULE~CALCULATE', 'ZIF_RULE~CHECK'],
      });
      const units = objectOf(objectOf(facts.consists_of).units).method;
      assert.ok(Array.isArray(units));
      assert.ok(units.includes('ZIF_RULE~CALCULATE'));
    });

    it('a program: its own include is no use outside it; the plug-in that hooks into it is named', async () => {
      const server = new RunningWorld(set, [HOST]);
      const facts = await factsOn(set, server, 'development-overview', {
        root: { type: 'PROG', name: 'ZHOST' },
      });
      const uses = objectOf(facts.uses);
      assert.deepEqual([uses.in_development, uses.outside], [{}, {}]);
      assert.deepEqual(
        listOf(objectOf(facts.enhanced_by).known).map(
          (each) => objectOf(each).name,
        ),
        ['ZENH_IN'],
      );
      // The plug-ins of its include were not asked for: more may hook in.
      assert.ok(
        String(listOf(objectOf(facts.enhanced_by).not_known)[0]).startsWith(
          'whether source code plug-ins hook into its includes',
        ),
      );
      assert.deepEqual(
        listOf(objectOf(facts.consists_of).sources).map(
          (each) => objectOf(each).name,
        ),
        ['ZHOST', 'ZHOST_F01'],
      );
    });

    it('packages: the objects whose enhancements were not all listed are counted, with why', async () => {
      const server = new UnlistedCorpus(set);
      const answer = await answerOn(set, server, 'development-overview', {
        packages: ['ZFIX_PKG', 'ZFIX_SUB'],
      });
      const index = objectOf(
        JSON.parse(server.resources.get(String(answer.index_uri))?.text ?? ''),
      );
      const unread = listOf(index.gaps)
        .map(objectOf)
        .filter((gap) => String(gap.code).endsWith('enhancements_unread'));
      assert.ok(unread.length > 0, JSON.stringify(index.gaps));
      const { objects, why } = objectOf(
        objectOf(objectOf(answer.facts).enhanced_by).not_known,
      );
      assert.equal(objects, new Set(unread.map((gap) => gap.object_name)).size);
      assert.deepEqual(why, [...new Set(unread.map((gap) => gap.message))]);
    });

    it('packages and a transport: objects, entry points and uses counted by type and package', async () => {
      const server = new RunningCorpus(set);
      const held = await factsOn(set, server, 'development-overview', {
        packages: [PACKAGE],
      });
      assert.deepEqual(withoutUris(server, held.of ?? null), {
        packages: [{ name: PACKAGE, description: `The text of ${PACKAGE}` }],
        with_subpackages: 1,
      });
      const facts = objectOf(
        withoutUris(
          server,
          await factsOn(set, server, 'development-overview', {
            transport: TRANSPORT,
          }),
        ),
      );
      assert.deepEqual(
        listOf(objectOf(facts.consists_of).objects).slice(0, 3),
        [
          { type: 'PROG/P', package: 'ZFIX_PKG', objects: 1 },
          { type: 'CLAS/OC', package: 'ZFIX_PKG', objects: 1 },
          { type: 'FUGR/F', package: 'ZFIX_SUB', objects: 1 },
        ],
      );
      assert.deepEqual(facts.entry_points, {
        programs_with_events: 1,
        function_modules: 1,
        public_methods: 0,
      });
      assert.equal(
        objectOf(facts.not_known).dynamic_calls,
        '1 call has a target only a run knows',
      );
    });

    it('a transport’s own enhancement is an object of it; one of others that hooks into its program is not', async () => {
      const typesOf = async (transport: string) =>
        listOf(
          objectOf(
            objectOf(
              await factsOn(
                set,
                new RunningCorpus(set),
                'development-overview',
                {
                  transport,
                },
              ),
            ).consists_of,
          ).objects,
        ).map((each) => objectOf(each).type);
      assert.ok((await typesOf(DEVELOPMENT_TRANSPORT)).includes('ENHO/XHH'));
      assert.deepEqual(await typesOf(HOOKED_TRANSPORT), ['PROG/P']);
    });

    it('a change: the direct user with its package and uses, the further one by its hop; a BAdI is asked for, a class enhancement is not', async () => {
      const server = new RunningCorpus(set);
      const answer = await answerOn(set, server, 'examine-change', {
        root: { type: 'CLAS', name: 'ZCL_FIX_B' },
      });
      const facts = objectOf(withoutUris(server, objectOf(answer.facts)));
      assert.deepEqual(facts.change, {
        type: 'CLAS/OC',
        name: 'ZCL_FIX_B',
        package: 'ZFIX_PKG',
        description: 'The text of ZCL_FIX_B',
      });
      assert.deepEqual(facts.direct_users, {
        in_development: [
          { type: 'CLAS/OC', name: 'ZCL_FIX_A', package: 'ZFIX_PKG', uses: 1 },
        ],
        outside: [],
      });
      assert.deepEqual(facts.users_further, {
        by_hop: [{ hop: 2, users: 1, in_development: 0 }],
      });
      const asked = JSON.stringify(
        server.calls.filter(
          ({ name, args }) =>
            name === 'GetWhereUsed' || objectOf(args).action === 'where_used',
        ),
      );
      assert.ok(asked.includes('"ENHO/XHB"'), asked);
      assert.equal(asked.includes('ZENH_PKG'), false);
      const gaps = listOf(answer.unread).map((each) => JSON.stringify(each));
      assert.equal(
        gaps.filter((gap) => gap.includes('SAP serves no where-used list'))
          .length,
        1,
      );
      assert.equal(
        gaps.some((gap) => gap.includes('not one of')),
        false,
      );
      assert.equal(String(facts.evidence).includes('ZENH_PKG'), false);
    });

    it('a package whose list files every enhancement as a class enhancement: the search tells each kind', async () => {
      const server = new RunningCorpus(set);
      const answer = summaryOf(
        await runScript(codeOf(set, 'corpus'), { package: 'ZFIX_SUB' }, server),
      );
      const index = objectOf(
        JSON.parse(server.resources.get(String(answer.index_uri))?.text ?? ''),
      );
      assert.deepEqual(
        listOf(index.objects)
          .map(objectOf)
          .map(({ object_type, object_name, units, implementation }) => [
            object_type,
            object_name,
            units,
            implementation ?? null,
          ]),
        [
          ['ENHO/XHB', 'ZENH_BADI', 0, ['CLAS/OC ZCL_FIX_B']],
          ['ENHO/XHH', 'ZENH_HOOK', 1, null],
          ['ENHO/XH', 'ZENH_PKG', 0, null],
          ['CLAS/OC', 'ZCL_FIX_B', 2, null],
        ],
      );
      assert.deepEqual(index.unread, []);
      assert.deepEqual(
        listOf(index.gaps)
          .map(objectOf)
          .map((gap) => [gap.object_name, gap.code]),
        [['ZENH_PKG', 'enhancement_unread']],
      );
    });

    it('a package of enhancements alone: each is an object of it', async () => {
      const answer = summaryOf(
        await runScript(
          codeOf(set, 'development-overview'),
          { packages: ['ZFIX_SUB'] },
          new RunningCorpus(set),
        ),
      );
      assert.deepEqual(
        objectOf(objectOf(answer.facts).consists_of).objects,
        ['ENHO/XHB', 'ENHO/XHH', 'ENHO/XH'].map((type) => ({
          type,
          package: 'ZFIX_SUB',
          objects: 1,
        })),
      );
    });

    it('a root SAP refuses to read: why, in SAP’s words, the exception document in no part of the answer', async () => {
      for (const [script, part] of [
        ['development-overview', 'object'],
        ['examine-change', 'change'],
      ] as const) {
        const answer = await answerOn(
          set,
          new RefusingWorld(set, [IMPLEMENTING]),
          script,
          { root: { type: 'CLAS', name: 'ZCL_RULE' } },
        );
        const facts = objectOf(answer.facts);
        const told = JSON.stringify(answer);
        assert.match(told, /ZCL_RULE is gone/, script);
        assert.equal(told.includes('raw_body'), false, told);
        assert.equal(told.includes('<message'), false, told);
        const unread = listOf(objectOf(facts[part]).unread).map(String);
        assert.ok(
          unread.every((each) => each.endsWith('ZCL_RULE is gone')),
          JSON.stringify(unread),
        );
      }
    });

    it('a function module to change: the users of that module', async () => {
      const server = new RunningCorpus(set);
      const facts = await factsOn(set, server, 'examine-change', {
        root: { type: 'FUNC', name: 'Z_FM' },
      });
      const change = objectOf(facts.change);
      assert.deepEqual(
        [change.asked_for, change.name, change.description],
        ['FUNC Z_FM', 'ZFG', 'The text of Z_FM'],
      );
      assert.deepEqual(
        listOf(objectOf(facts.direct_users).in_development).map(
          (each) => objectOf(each).name,
        ),
        ['ZROOT'],
      );
    });

    it('many users outside: counted by type and package, one alone by its name; those of another object apart', async () => {
      const graph = {
        nodes: [
          user(ROOT_ID, 'ZFIX_PKG', true, 0),
          user('CLAS/OC ZCL_X', 'ZFIX_PKG', true, 0),
          user('PROG/P ZIN', 'ZFIX_PKG', true, 1),
          user('PROG/P ZA', 'ZEXT', false, 1),
          user('PROG/P ZB', 'ZEXT', false, 1),
          user('CLAS/OC ZC', 'ZEXT', false, 1),
          user('PROG/P ZFAR', 'ZFIX_PKG', true, 2),
          user('PROG/P ZREST', 'ZEXT', false, 1),
        ],
        edges: [
          use(ROOT_ID, 'PROG/P ZIN', 'ZFIX_PKG'),
          use(ROOT_ID, 'PROG/P ZIN', 'ZFIX_PKG'),
          use(ROOT_ID, 'PROG/P ZA', 'ZEXT'),
          use(ROOT_ID, 'PROG/P ZA', 'ZEXT'),
          use(ROOT_ID, 'PROG/P ZB', 'ZEXT'),
          use(ROOT_ID, 'CLAS/OC ZC', 'ZEXT'),
          use('PROG/P ZIN', 'PROG/P ZFAR', 'ZFIX_PKG'),
          // Back to one already counted.
          use('PROG/P ZFAR', 'PROG/P ZIN', 'ZFIX_PKG'),
          use('CLAS/OC ZCL_X', 'PROG/P ZREST', 'ZEXT'),
        ],
        gaps: [],
      };
      const server = new GivenGraph(set, graph);
      const facts = objectOf(
        withoutUris(
          server,
          await factsOn(set, server, 'examine-change', {
            root: { type: 'PROG', name: 'ZROOT' },
          }),
        ),
      );
      assert.deepEqual(facts.direct_users, {
        in_development: [
          { type: 'PROG/P', name: 'ZIN', package: 'ZFIX_PKG', uses: 2 },
        ],
        outside: [
          { type: 'PROG/P', package: 'ZEXT', users: 2, uses: 3 },
          { type: 'CLAS/OC', name: 'ZC', package: 'ZEXT', uses: 1 },
        ],
      });
      assert.deepEqual(objectOf(facts.users_further).by_hop, [
        { hop: 2, users: 1, in_development: 1 },
      ]);
      assert.deepEqual(facts.users_of_the_rest_of_the_corpus, {
        users: 1,
      });
    });

    it('targets: the targets are the change, with no corpus', async () => {
      const server = new RunningCorpus(set);
      const facts = await factsOn(set, server, 'examine-change', {
        targets: [{ type: 'CLAS', name: 'ZCL_FIX_B' }],
      });
      assert.deepEqual(facts.change, [{ type: 'CLAS/OC', name: 'ZCL_FIX_B' }]);
      assert.equal(
        listOf(objectOf(facts.direct_users).in_development).length,
        1,
      );
    });
  });
}
