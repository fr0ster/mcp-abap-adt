/**
 * The workaround group's scripts, run in real QuickJS against a fake of
 * the tools they call: `read-class-enhancement` creates its helper class,
 * writes, activates and runs it, takes the lines it writes, and deletes it
 * at the end — also when a step failed; `read-version-history` runs the
 * version function modules inside its helper class the same way. The
 * scripts that need table rows read them with the SQL read where the fake
 * serves it (and create no class where that answers all) and otherwise
 * select them inside their helper class.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import {
  contextOn,
  standOn,
  textOf,
} from '../../../src/__tests__/helpers/searchSourceStand';
import { handleSearchSource } from '../../../src/handlers/system/readonly/handleSearchSource';
import { declareSystemKind } from '../../../src/lib/systemKind';
import { shippedLibrary } from '../index';
import { FixtureServer } from './fixtures/analysisCorpus';
import {
  type FakeRfc,
  NO_TEMPORARY,
  NO_TEMPORARY_CLOUD,
  overlapOnDistinctKeys,
  type RunEnvironment,
  runScript,
} from './quickjsRun';

/** A JSON object, asserted. */
function objectOf(value: JsonValue | undefined): JsonObject {
  assert.ok(
    value !== null &&
      value !== undefined &&
      typeof value === 'object' &&
      !Array.isArray(value),
    JSON.stringify(value),
  );
  return value;
}

/** A JSON list of objects, asserted. */
function objectsOf(value: JsonValue | undefined): JsonObject[] {
  assert.ok(Array.isArray(value), JSON.stringify(value));
  return value.map(objectOf);
}

/** The JSON of the resource `uri` the fake's store holds. */
function storedJson(
  server: FixtureServer,
  uri: JsonValue | undefined,
): JsonValue {
  assert.ok(typeof uri === 'string');
  const stored = server.resources.get(uri);
  assert.ok(stored !== undefined, `${uri} is stored`);
  return JSON.parse(stored.text);
}

/** The parts of the index a workaround script answered, in order, each `{ uri, holds }`. */
function indexPartsOf(answer: JsonObject): JsonObject[] {
  const listed = objectsOf(answer.resources);
  assert.ok(listed.length > 0);
  return listed;
}

/**
 * A `{ summary, data }` answer as one result: the summary's facts, and the
 * data under the name the summary counts it by — a list under its own, an
 * object's members under theirs. The count must be the list's length.
 */
function joined(answer: JsonObject): JsonObject {
  const facts = objectOf(answer.summary);
  const lists = Array.isArray(answer.data)
    ? Object.fromEntries(
        Object.entries(facts)
          .filter(([, value]) => typeof value === 'number')
          .slice(-1)
          .map(([field]) => [field, answer.data as JsonValue]),
      )
    : objectOf(answer.data);
  for (const [field, list] of Object.entries(lists)) {
    if (!(field in facts)) continue;
    assert.ok(Array.isArray(list) && list.length === facts[field], field);
  }
  return { ...facts, ...lists };
}

/**
 * A workaround script's whole result, rebuilt from where its answer says
 * (`runScript` checks the answer against the contract): the script stores
 * each unit of its result — a member of a list field, or a whole field — as
 * a resource of its own and answers the index of them, with the route and
 * the helper class beside. The result is the index's facts with each unit
 * put back in its field, in order; every list field the counts name is
 * present, empty when it has no unit.
 */
function rebuilt(server: FixtureServer, answer: JsonObject): JsonObject {
  if (answer.summary !== undefined) return joined(answer);
  const result: JsonObject = {};
  const counts = objectOf(answer.counts);
  for (const [at, part] of indexPartsOf(answer).entries()) {
    const index = objectOf(storedJson(server, part.uri));
    if (at === 0) {
      for (const [key, value] of Object.entries(index)) {
        if (!['script', 'counts', 'first', 'last', 'units'].includes(key)) {
          result[key] = value;
        }
      }
      for (const field of Object.keys(counts)) result[field] = [];
    }
    for (const unit of objectsOf(index.units)) {
      const of = unit.of;
      assert.ok(typeof of === 'string');
      assert.equal(unit.refused, undefined, `${String(unit.unit)} is stored`);
      const value = storedJson(server, unit.uri);
      const list = result[of];
      if (of in counts && Array.isArray(list)) list.push(value);
      else result[of] = value;
    }
  }
  for (const [field, count] of Object.entries(counts)) {
    const list = result[field];
    assert.ok(Array.isArray(list) && list.length === count, field);
  }
  return result;
}

/**
 * A workaround script's run, its result rebuilt from the resources its
 * answer names (`rebuilt`); the facts beside the index are the result's
 * own.
 */
async function runStored(
  script: string,
  args: JsonObject,
  server: FixtureServer,
  bound?: number,
  environment?: RunEnvironment,
): Promise<JsonValue | undefined> {
  const answer = objectOf(
    await runScript(script, args, server, bound, environment),
  );
  const result = rebuilt(server, answer);
  const facts = objectOf(answer.summary ?? answer);
  for (const key of [
    'route',
    'class_name',
    'deleted',
    'delete_failed',
    'incomplete',
    'detail_refused',
  ]) {
    assert.deepEqual(facts[key], result[key], key);
  }
  return result;
}

/**
 * A run as the cases over every SQL-reading script read it: background-jobs
 * and read-sapscript-texts answer `{ summary, data }` (its jobs or texts the
 * data, what it did not read in the summary's `unread` and `absent`), the others their stored units (`runStored`, what
 * they did not read in `incomplete`): the result, and the words of what was
 * not read as one JSON text.
 */
async function sqlScriptRun(
  name: string,
  script: string,
  args: JsonObject,
  server: FixtureServer,
): Promise<{ answer: JsonObject; said: string }> {
  const answers: Readonly<Record<string, string>> = {
    'background-jobs': 'jobs',
    'read-sapscript-texts': 'texts',
  };
  const listed = answers[name];
  if (listed !== undefined) {
    const answer = objectOf(await runScript(script, args, server));
    const summary = objectOf(answer.summary);
    return {
      answer: { ...summary, [listed]: answer.data ?? [] },
      said: JSON.stringify([summary.unread, summary.absent]) ?? '',
    };
  }
  const answer = objectOf(await runStored(script, args, server));
  return { answer, said: JSON.stringify(answer.incomplete) ?? '' };
}

const SETS = ['core', 'compact'] as const;
type SetName = (typeof SETS)[number];

function codeOf(set: SetName, name: string): string {
  const script = shippedLibrary().scripts.find(
    (each) =>
      each.group === 'workaround' && each.set === set && each.name === name,
  );
  assert.ok(script !== undefined, `workaround/${set}/${name}.js is shipped`);
  return script.code;
}

/** A field of a call's args, as text. */
function field(args: JsonValue, name: string): string | undefined {
  if (args === null || typeof args !== 'object' || Array.isArray(args))
    return undefined;
  const value = args[name];
  return typeof value === 'string' ? value : undefined;
}

const ok = (data: JsonObject): McpResult => ({
  content: [{ type: 'text', text: JSON.stringify(data) }],
});
const refused = (words: string): McpResult => ({
  content: [{ type: 'text', text: words }],
  isError: true,
});

/** The tool of each step, by set. */
const STEP = {
  core: {
    sql: 'GetSqlQuery',
    create: 'CreateClass',
    update: 'UpdateClass',
    activate: 'ActivateClass',
    run: 'RuntimeRunClass',
    delete: 'DeleteClass',
    store: 'WriteResource',
  },
  compact: {
    sql: 'HandlerGetData',
    create: 'HandlerWrite.create',
    update: 'HandlerWrite.update',
    activate: 'HandlerWrite.activate',
    run: 'HandlerRun',
    delete: 'HandlerWrite.delete',
    store: 'HandlerResource.write',
  },
} as const;

/**
 * A call by its step: compact's HandlerWrite and HandlerResource by their
 * action (`HandlerWrite.create`, `HandlerResource.write`), any other tool
 * by its name.
 */
function stepName(name: string, args: JsonValue): string {
  return name === 'HandlerWrite' || name === 'HandlerResource'
    ? `${name}.${field(args, 'action') ?? ''}`
    : name;
}

/** The tool a step's error names: a script names the tool, not HandlerWrite's action. */
const toolOf = (step: string): string => step.split('.')[0] ?? step;

/** A recorded call by its step (see {@link stepName}). */
const callName = (call: { readonly name: string; readonly args: JsonValue }) =>
  stepName(call.name, call.args);

/** The class a create, a delete or a run names: core's class_name, compact's object_name. */
const classOf = (args: JsonValue): string | undefined =>
  field(args, 'class_name') ?? field(args, 'object_name');

/** Compact's lock and unlock, which every write of the helper class sits between. */
const isLock = (name: string): boolean =>
  name === 'HandlerWrite.lock' || name === 'HandlerWrite.unlock';

/** The helper class's tools: each step answers, or fails where told to. */
class ClassRunServer extends FixtureServer {
  readonly sources: string[] = [];
  constructor(
    protected readonly set: SetName,
    private readonly failAt: 'activate' | 'delete' | undefined,
    private readonly output: string,
  ) {
    super();
  }

  /** Each call answered by its step: HandlerWrite by its action. */
  override async served(
    name: string,
    args: JsonValue,
    session: number,
  ): Promise<McpResult> {
    return super.served(stepName(name, args), args, session);
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    const step = STEP[this.set];
    if (name === step.create) return ok({ success: true });
    if (isLock(name)) {
      return name === 'HandlerWrite.lock'
        ? ok({ success: true, lock_handle: 'LOCK-1' })
        : ok({ success: true });
    }
    if (name === step.update) {
      this.sources.push(field(args, 'source_code') ?? '');
      if (this.set === 'compact' && field(args, 'lock_handle') !== 'LOCK-1') {
        return refused('no lock handle');
      }
      return ok({ success: true });
    }
    if (name === step.activate) {
      return this.failAt === 'activate'
        ? refused('syntax error')
        : ok({ success: true });
    }
    if (name === step.run) {
      return ok({
        success: true,
        class_name: classOf(args) ?? '',
        output: this.output,
      });
    }
    if (name === step.delete) {
      return this.failAt === 'delete'
        ? refused('locked by another user')
        : ok({ success: true });
    }
    // The resource tools: where a script stores its result.
    if (name === 'WriteResource' || name === 'ReadResource') {
      return super.answer(name, args);
    }
    // Compact's store, its step named by its action.
    if (toolOf(name) === 'HandlerResource') {
      return super.answer('HandlerResource', args);
    }
    return refused(`${name}: not a tool of the fake`);
  }
}

/** An include name of `enhancement`: its E include name, then `rest`. */
const includeOf = (enhancement: string, rest = ''): string =>
  `${enhancement.padEnd(30, '=')}E${rest}`;

const OUTPUT = [
  'RCE:HZENH_X',
  `RCE:I${includeOf('ZENH_X')}`,
  'RCE:LENHANCEMENT 1 zenh_x.',
  'RCE:L  me->x = 1.',
  // A line with & and && as the class run answers it: as written.
  "RCE:L  me->t = |a| && |b & c| && '&amp;'.",
  'RCE:L',
  'RCE:LENDENHANCEMENT.',
  `RCE:I${includeOf('ZENH_X', 'IMP')}`,
  'RCE:LMETHOD m.',
  'RCE:LENDMETHOD.',
  `RCE:I${includeOf('ZENH_X', 'M001')}`,
  'RCE:MISSING 4',
  'RCE:END',
].join('\n');

/** The includes OUTPUT holds, as the result lists them. */
const OUTPUT_INCLUDES = [
  {
    enhancement: 'ZENH_X',
    include: includeOf('ZENH_X'),
    lines: [
      'ENHANCEMENT 1 zenh_x.',
      '  me->x = 1.',
      "  me->t = |a| && |b & c| && '&amp;'.",
      '',
      'ENDENHANCEMENT.',
    ],
  },
  {
    enhancement: 'ZENH_X',
    include: includeOf('ZENH_X', 'IMP'),
    lines: ['METHOD m.', 'ENDMETHOD.'],
  },
  {
    enhancement: 'ZENH_X',
    include: includeOf('ZENH_X', 'M001'),
    missing: 'READ REPORT found no such include (sy-subrc 4)',
  },
];

for (const set of SETS) {
  describe(`workaround/${set}/read-class-enhancement.js`, () => {
    it('creates the helper class, writes its READ REPORT of every include of the enhancement (E, EIMP, EMnnn), activates and runs it, answers each include, and deletes it', async () => {
      const server = new ClassRunServer(set, undefined, OUTPUT);
      const answer = await runStored(
        codeOf(set, 'read-class-enhancement'),
        { enhancement: 'zenh_x' },
        server,
      );
      assert.ok(
        answer !== null && typeof answer === 'object' && !Array.isArray(answer),
      );
      const className = String(answer.class_name);
      assert.ok(
        className.startsWith('ZCL_TMP_RCE_') && className.length === 20,
        className,
      );
      assert.deepEqual(
        { ...answer, class_name: undefined },
        {
          unread: [
            {
              what: includeOf('ZENH_X', 'M001'),
              why: 'READ REPORT found no such include (sy-subrc 4)',
            },
          ],
          enhancements: ['ZENH_X'],
          includes: OUTPUT_INCLUDES,
          routes: ['temporary-class'],
          class_name: undefined,
          deleted: true,
        },
      );
      const source = server.sources[0] ?? '';
      assert.ok(source.includes("APPEND 'ZENH_X' TO enhancements."), source);
      assert.ok(
        source.includes(
          'SELECT name FROM trdir WHERE name LIKE @pattern ORDER BY name INTO TABLE @names.',
        ),
        source,
      );
      assert.ok(source.includes('READ REPORT name INTO lines.'), source);
      // No class lookup for a given enhancement, and no SQL read.
      assert.equal(source.includes('FROM enhobj'), false, source);
      assert.equal(
        server.calls.some((call) => callName(call) === SQL_TOOL[set]),
        false,
      );
      // Every source line fits ABAP's 255 characters.
      for (const line of source.split('\n')) assert.ok(line.length <= 255);
      const step = STEP[set];
      const order = server.calls.map(callName).filter((name) => !isLock(name));
      assert.deepEqual(order, [
        // ADT is asked first; this server gives it no version list.
        set === 'core' ? 'GetObjectVersions' : 'HandlerRead',
        step.create,
        step.update,
        step.activate,
        step.run,
        step.delete,
      ]);
      const deleted = server.calls.find(
        (call) => callName(call) === step.delete,
      );
      assert.equal(classOf(deleted?.args ?? null), className);
      if (set === 'compact') {
        const locks = server.calls.map(callName).filter(isLock);
        assert.deepEqual(locks, ['HandlerWrite.lock', 'HandlerWrite.unlock']);
        // Unlocked before the activation.
        const names = server.calls.map(callName);
        assert.ok(
          names.lastIndexOf('HandlerWrite.unlock') <
            names.indexOf(step.activate),
        );
      }
    });

    it('a failed step still deletes the class, and says so in its error', async () => {
      const server = new ClassRunServer(set, 'activate', OUTPUT);
      await assert.rejects(
        runStored(
          codeOf(set, 'read-class-enhancement'),
          { enhancement: 'ZENH_X' },
          server,
        ),
        (error: unknown) => {
          const message = String(
            (error as { message?: unknown })?.message ?? error,
          );
          assert.ok(message.includes('syntax error'), message);
          assert.ok(message.includes('was deleted'), message);
          return true;
        },
      );
      assert.ok(
        server.calls.some((call) => callName(call) === STEP[set].delete),
      );
      assert.equal(
        server.calls.some((call) => callName(call) === STEP[set].run),
        false,
      );
    });

    it('an enhancement with no include, or an output cut before END, is an error; a name that is not plain, or both or neither mode, is refused before any call', async () => {
      const missing = new ClassRunServer(
        set,
        undefined,
        'RCE:HZENH_X\nRCE:END',
      );
      await assert.rejects(
        runStored(
          codeOf(set, 'read-class-enhancement'),
          { enhancement: 'ZENH_X' },
          missing,
        ),
        /ZENH_X: no include of this class enhancement found.*was deleted/,
      );
      const cut = new ClassRunServer(
        set,
        undefined,
        `RCE:HZENH_X\nRCE:I${includeOf('ZENH_X')}\nRCE:LENHANCEMENT 1 zenh_x.`,
      );
      await assert.rejects(
        runStored(
          codeOf(set, 'read-class-enhancement'),
          { enhancement: 'ZENH_X' },
          cut,
        ),
        /no END mark.*was deleted/,
      );
      for (const [args, words] of [
        [{ class: "ZCL' OR 1 = 1" }, /class must be the name/],
        [{ enhancement: 'ZENH_X', class: 'ZCL_X' }, /not both/],
        [{}, /give enhancement or class/],
      ] as const) {
        const refusedFirst = new ClassRunServer(set, undefined, OUTPUT);
        await assert.rejects(
          runStored(
            codeOf(set, 'read-class-enhancement'),
            { ...args },
            refusedFirst,
          ),
          words,
        );
        assert.deepEqual(refusedFirst.calls, []);
      }
      const bad = new ClassRunServer(set, undefined, OUTPUT);
      await assert.rejects(
        runStored(
          codeOf(set, 'read-class-enhancement'),
          { enhancement: "ZX' INTO x." },
          bad,
        ),
        /enhancement must be the name/,
      );
      assert.deepEqual(bad.calls, []);
    });
  });
}

const VERSIONS = [
  {
    version: 0,
    request: '',
    author: 'DEVELOPER',
    date: '2025-04-02',
    time: '17:59:19',
  },
  {
    version: 2,
    request: 'K900002',
    author: 'DEVELOPER',
    date: '2025-06-25',
    time: '15:29:10',
  },
];

/** The directory lines the helper class writes for VERSIONS. */
const DIRECTORY = [
  'RVH:V00000;;DEVELOPER;20250402;175919',
  'RVH:V00002;K900002;DEVELOPER;20250625;152910',
];

const ENH = 'ZENH_X';
const E = `${ENH.padEnd(30, '=')}E`;
const EIMP = `${ENH.padEnd(30, '=')}EIMP`;

/** What the helper class writes for a class enhancement's version. */
const CLASS_ENHANCEMENT_OUTPUT = [
  ...DIRECTORY,
  'RVH:TCLASENH',
  `RVH:I${E}`,
  'RVH:LENHANCEMENT 1 .',
  'RVH:LENDENHANCEMENT.',
  `RVH:I${EIMP}`,
  'RVH:LMETHOD x.',
  // A line with & and && as the class run answers it: as written.
  "RVH:L  r = |a| && |b & c| && '&amp;'.",
  'RVH:LENDMETHOD.',
  'RVH:Cclass;CL_X',
  'RVH:Cattribute;%_ZENH_X',
  'RVH:Cpost;HANDLE',
  'RVH:Cnew;NEW_ONE',
  'RVH:K0;1;2',
  'RVH:END',
].join('\n');

/** The answer as an object. */
function answerObject(answer: JsonValue | undefined): Record<string, unknown> {
  assert.ok(
    answer !== null && typeof answer === 'object' && !Array.isArray(answer),
  );
  return { ...answer };
}

for (const set of SETS) {
  describe(`workaround/${set}/read-version-history.js`, () => {
    const code = () => codeOf(set, 'read-version-history');
    const step = STEP[set];

    it('a class enhancement, any version: its E include built from that version, its EIMP and a summary, read through the enhancement API in the helper class, which is deleted', async () => {
      const server = new ClassRunServer(
        set,
        undefined,
        CLASS_ENHANCEMENT_OUTPUT,
      );
      const answer = answerObject(
        await runStored(
          code(),
          { name: 'zenh_x', type: 'enho', version: 2 },
          server,
        ),
      );
      const className = String(answer.class_name);
      assert.ok(
        className.startsWith('ZCL_TMP_RVH_') && className.length === 20,
        className,
      );
      assert.deepEqual(
        { ...answer, class_name: undefined },
        {
          name: 'ZENH_X',
          type: 'ENHO',
          versions: VERSIONS,
          code: [
            {
              include: E,
              version: 2,
              lines: ['ENHANCEMENT 1 .', 'ENDENHANCEMENT.'],
            },
            {
              include: EIMP,
              version: 2,
              lines: [
                'METHOD x.',
                "  r = |a| && |b & c| && '&amp;'.",
                'ENDMETHOD.',
              ],
            },
          ],
          enhancement: {
            tool: 'CLASENH',
            class: 'CL_X',
            attributes: ['%_ZENH_X'],
            pre_methods: [],
            post_methods: ['HANDLE'],
            overwrite_methods: [],
            new_methods: ['NEW_ONE'],
            types: 0,
            events: 1,
            interfaces: 2,
          },
          routes: ['temporary-class'],
          class_name: undefined,
          deleted: true,
        },
      );
      const source = server.sources[0] ?? '';
      for (const fragment of [
        "DATA objname TYPE vrsd-objname VALUE 'ZENH_X'.",
        "DATA objtype TYPE vrsd-objtype VALUE 'ENHO'.",
        "DATA versno TYPE vrsd-versno VALUE '00002'.",
        "CALL FUNCTION 'SVRS_GET_VERSION_DIRECTORY_46'",
        "DATA enhancement_name TYPE enhname VALUE 'ZENH_X'.",
        'cl_enh_factory=>get_enhancement( enhancement_id = enhancement_name versno = versno',
        "enhancement_object->get_data( EXPORTING version = 'A' IMPORTING data = class_data ).",
        'cl_enh_tool_class=>get_enhincinx_and_einclude(',
        "hook_impls = hook_tool->get_hook_impls( version = 'A' ).",
      ]) {
        assert.ok(source.includes(fragment), fragment);
      }
      assert.equal(source.includes('SVRS_GET_REPS_FROM_OBJECT'), false);
      assert.equal(source.includes('SVRS_GET_VERSION_ENHO_40'), false);
      for (const line of source.split('\n')) {
        assert.ok(line.length <= 255, line);
      }
      // The version directory is tried by SQL first; an ENHO version needs the class.
      assert.equal(server.calls[0]?.name, step.sql);
      const order = server.calls
        .map(callName)
        .filter((name) => !isLock(name) && name !== step.sql);
      assert.deepEqual(order, [
        step.create,
        step.update,
        step.activate,
        step.run,
        step.delete,
      ]);
    });

    it('a hook implementation: each implementation by spot and position, with its source', async () => {
      const server = new ClassRunServer(
        set,
        undefined,
        [
          ...DIRECTORY,
          'RVH:THOOK_IMPL',
          'RVH:HFUGR ZFG;SAPLZFG',
          'RVH:P1;ZSPOT;\\PR:SAPLZFG\\ME:RUN\\SE:END\\EI',
          'RVH:L  me->refresh( ).',
          'RVH:P2;ZSPOT;\\PR:SAPLZFG\\ME:STOP\\SE:BEGIN\\EI',
          'RVH:L',
          'RVH:END',
        ].join('\n'),
      );
      const answer = answerObject(
        await runStored(
          code(),
          { name: ENH, type: 'ENHO', version: 'active' },
          server,
        ),
      );
      assert.deepEqual(answer.enhancement, {
        tool: 'HOOK_IMPL',
        enhanced: 'FUGR ZFG',
        program: 'SAPLZFG',
      });
      assert.deepEqual(answer.code, [
        {
          hook: 1,
          spot: 'ZSPOT',
          position: '\\PR:SAPLZFG\\ME:RUN\\SE:END\\EI',
          version: 0,
          lines: ['  me->refresh( ).'],
        },
        {
          hook: 2,
          spot: 'ZSPOT',
          position: '\\PR:SAPLZFG\\ME:STOP\\SE:BEGIN\\EI',
          version: 0,
          lines: [''],
        },
      ]);
    });

    it('a BAdI implementation: each implementation with its BAdI, class, flags and filter values, read field by field', async () => {
      const server = new ClassRunServer(
        set,
        undefined,
        [
          ...DIRECTORY,
          'RVH:TBADI_IMPL',
          'RVH:Cspot;ZSPOT',
          'RVH:Wimplementations',
          'RVH:DSPOT_NAME=ZSPOT',
          'RVH:DBADI_NAME=ZBADI',
          'RVH:DIMPL_NAME=ZIMPL',
          'RVH:DIMPL_CLASS=ZCL_IMPL',
          'RVH:DACTIVE=X',
          'RVH:DFILTER_VALUES#=1',
          'RVH:Wimplementations.filter_values',
          'RVH:DFILTER_NAME=COUNTRY',
          'RVH:DVALUE=DE',
          'RVH:END',
        ].join('\n'),
      );
      const answer = answerObject(
        await runStored(
          code(),
          { name: ENH, type: 'ENHO', version: 2 },
          server,
        ),
      );
      assert.deepEqual(answer.enhancement, {
        tool: 'BADI_IMPL',
        spot: 'ZSPOT',
        implementations: [
          {
            spot_name: 'ZSPOT',
            badi_name: 'ZBADI',
            impl_name: 'ZIMPL',
            impl_class: 'ZCL_IMPL',
            active: true,
            is_default: false,
            filter_values_count: 1,
            filter_values: [{ filter_name: 'COUNTRY', value: 'DE' }],
          },
        ],
      });
      const source = server.sources[0] ?? '';
      for (const fragment of [
        "enhancement_object->get_data( EXPORTING version = 'A' IMPORTING data = badi_data ).",
        'METHODS write_row IMPORTING kind TYPE string row TYPE any out TYPE REF TO if_oo_adt_classrun_out.',
        'description ?= cl_abap_typedescr=>describe_by_data( row ).',
      ]) {
        assert.ok(source.includes(fragment), fragment);
      }
    });

    it('an interface enhancement: its methods with their parameters, attributes and events; a function group enhancement: each function with its parameters by kind', async () => {
      const interfaceServer = new ClassRunServer(
        set,
        undefined,
        [
          ...DIRECTORY,
          'RVH:TINTFENH',
          'RVH:Cinterface;IF_X',
          'RVH:Wattributes',
          'RVH:DCMPNAME=ATTR',
          'RVH:Wmethods',
          'RVH:DMETHNAME=RUN',
          'RVH:DENHPARAMS#=1',
          'RVH:Wmethods.parameters',
          'RVH:DSCONAME=IV_X',
          'RVH:Wevents',
          'RVH:DEVENTNAME=DONE',
          'RVH:END',
        ].join('\n'),
      );
      const intf = answerObject(
        await runStored(
          code(),
          { name: ENH, type: 'ENHO', version: 0 },
          interfaceServer,
        ),
      );
      assert.deepEqual(intf.enhancement, {
        tool: 'INTFENH',
        interface: 'IF_X',
        attributes: [{ cmpname: 'ATTR' }],
        methods: [
          {
            methname: 'RUN',
            enhparams_count: 1,
            parameters: [{ sconame: 'IV_X' }],
          },
        ],
        events: [{ eventname: 'DONE' }],
      });
      const fugrServer = new ClassRunServer(
        set,
        undefined,
        [
          ...DIRECTORY,
          'RVH:TFUGRENH',
          'RVH:Cfunction_group;ZFG',
          'RVH:Wfunctions',
          'RVH:DFUBA=Z_RUN',
          'RVH:Wfunctions.importing',
          'RVH:DPARAMETER=IV_NEW',
          'RVH:Wfunctions.tables',
          'RVH:DPARAMETER=ET_ROWS',
          'RVH:END',
        ].join('\n'),
      );
      const fugr = answerObject(
        await runStored(
          code(),
          { name: ENH, type: 'ENHO', version: 0 },
          fugrServer,
        ),
      );
      assert.deepEqual(fugr.enhancement, {
        tool: 'FUGRENH',
        function_group: 'ZFG',
        functions: [
          {
            fuba: 'Z_RUN',
            importing: [{ parameter: 'IV_NEW' }],
            tables: [{ parameter: 'ET_ROWS' }],
          },
        ],
      });
      const source = fugrServer.sources[0] ?? '';
      for (const table of [
        'enhimport_visual',
        'enhexport_visual',
        'enhchange_visual',
        'enhtables_visual',
      ]) {
        assert.ok(
          source.includes(
            `LOOP AT fugr_function-${table} INTO fugr_parameter.`,
          ),
          table,
        );
      }
    });

    it('a Web Dynpro enhancement: its controllers with their new code, line by line, and its views', async () => {
      const server = new ClassRunServer(
        set,
        undefined,
        [
          ...DIRECTORY,
          'RVH:TWDYENH',
          'RVH:Ccomponent;ZWD',
          'RVH:Wcontrollers',
          'RVH:DCONTROLLER_NAME=V_MAIN',
          'RVH:DCTLR_COMPO_ENHANCEMENTS#=1',
          'RVH:Wcontrollers.code',
          'RVH:DCTLR_COMPO_NAME=WDDOINIT',
          'RVH:DCODE_BODY+=METHOD _pre .\r',
          'RVH:DCODE_BODY+=ENDMETHOD.',
          'RVH:Wviews',
          'RVH:DVIEW_NAME=V_MAIN',
          'RVH:END',
        ].join('\n'),
      );
      const answer = answerObject(
        await runStored(
          code(),
          { name: ENH, type: 'ENHO', version: 0 },
          server,
        ),
      );
      assert.deepEqual(answer.enhancement, {
        tool: 'WDYENH',
        component: 'ZWD',
        controllers: [
          {
            controller_name: 'V_MAIN',
            ctlr_compo_enhancements_count: 1,
            code: [
              {
                ctlr_compo_name: 'WDDOINIT',
                code_body: ['METHOD _pre .', 'ENDMETHOD.'],
              },
            ],
          },
        ],
        views: [{ view_name: 'V_MAIN' }],
      });
    });

    it('another enhancement tool is named, with a plain statement that its content is not read yet; a refused version says why', async () => {
      const other = new ClassRunServer(
        set,
        undefined,
        [...DIRECTORY, 'RVH:TWDYCONF', 'RVH:END'].join('\n'),
      );
      const answer = answerObject(
        await runStored(code(), { name: ENH, type: 'ENHO', version: 0 }, other),
      );
      assert.deepEqual(answer.enhancement, {
        tool: 'WDYCONF',
        note: 'The script does not render a WDYCONF enhancement yet: its versions are listed, its content is not read.',
      });
      assert.deepEqual(answer.code, []);
      const refusedVersion = new ClassRunServer(
        set,
        undefined,
        [
          ...DIRECTORY,
          'RVH:REFUSED Access to Enhancement Refused',
          'RVH:END',
        ].join('\n'),
      );
      const refusedAnswer = answerObject(
        await runStored(
          code(),
          { name: ENH, type: 'ENHO', version: 9 },
          refusedVersion,
        ),
      );
      assert.deepEqual(refusedAnswer.enhancement, {
        missing: 'Access to Enhancement Refused',
      });
    });

    it('a program include: one version read with SVRS_GET_REPS_FROM_OBJECT, a version it lacks answered missing', async () => {
      const include = `${'ZPROG'.padEnd(30, '=')}E`;
      const server = new ClassRunServer(
        set,
        undefined,
        [
          ...DIRECTORY,
          `RVH:I${include}`,
          'RVH:MISSING no such version (sy-subrc 1)',
          'RVH:END',
        ].join('\n'),
      );
      const answer = answerObject(
        await runStored(
          code(),
          { name: include, type: 'REPS', version: 2 },
          server,
        ),
      );
      assert.deepEqual(answer.code, [
        { include, version: 2, missing: 'no such version (sy-subrc 1)' },
      ]);
      assert.equal(answer.enhancement, undefined);
      const source = server.sources[0] ?? '';
      assert.ok(source.includes("CALL FUNCTION 'SVRS_GET_REPS_FROM_OBJECT'"));
      assert.ok(source.includes(`include_name = '${include}'.`));
      assert.equal(source.includes('cl_enh_factory'), false);
    });

    it('a type is taken for its version object type; without a version no code is read', async () => {
      const server = new ClassRunServer(
        set,
        undefined,
        'RVH:V00001;K900001;DEVELOPER;20250101;101010\nRVH:END',
      );
      const answer = answerObject(
        await runStored(code(), { name: 'ZDE_X', type: 'DTEL' }, server),
      );
      assert.equal(answer.type, 'DTED');
      assert.equal(answer.code, undefined);
      assert.deepEqual(answer.versions, [
        {
          version: 1,
          request: 'K900001',
          author: 'DEVELOPER',
          date: '2025-01-01',
          time: '10:10:10',
        },
      ]);
      const source = server.sources[0] ?? '';
      assert.ok(source.includes("VALUE 'DTED'."));
      assert.equal(source.includes('SVRS_GET_REPS_FROM_OBJECT'), false);
      assert.equal(source.includes('cl_enh_factory'), false);
    });

    it('a data element, any version: SVRS_GET_VERSION_DTED_40 in the helper class, rendered as its domain, type, flags and texts per language', async () => {
      const server = new ClassRunServer(
        set,
        undefined,
        [
          ...DIRECTORY,
          'RVH:Y0',
          'RVH:Wdd04v',
          'RVH:DROLLNAME=ZDE_X',
          'RVH:DDDLANGUAGE=E',
          'RVH:DDOMNAME=ZDOM_X',
          'RVH:DMEMORYID=ZXM',
          'RVH:DLOGFLAG=X',
          'RVH:DHEADLEN=18',
          'RVH:DSCRLEN1=10',
          'RVH:DSCRLEN2=15',
          'RVH:DSCRLEN3=20',
          'RVH:DDDTEXT=Material',
          'RVH:DAS4USER=DEVELOPER',
          'RVH:DAS4DATE=20250625',
          'RVH:DAS4TIME=152910',
          'RVH:DDTELMASTER=D',
          'RVH:DDATATYPE=CHAR',
          'RVH:DLENG=000040',
          'RVH:DOUTPUTLEN=000040',
          'RVH:DCONVEXIT=MATN1',
          'RVH:Wdd04tv',
          'RVH:DROLLNAME=ZDE_X',
          'RVH:DDDLANGUAGE=E',
          'RVH:DDDTEXT=Material number',
          'RVH:DREPTEXT=Material',
          'RVH:DSCRTEXT_S=Mat.',
          'RVH:Wdd04tv',
          'RVH:DROLLNAME=ZDE_X',
          'RVH:DDDLANGUAGE=D',
          'RVH:DDDTEXT=Materialnummer',
          'RVH:DSCRTEXT_L=Material',
          'RVH:END',
        ].join('\n'),
      );
      const answer = answerObject(
        await runStored(
          code(),
          { name: 'ZDE_X', type: 'DTEL', version: 2 },
          server,
        ),
      );
      assert.equal(answer.type, 'DTED');
      assert.deepEqual(answer.definition, {
        version: 2,
        lines: [
          'Data element ZDE_X',
          'Domain: ZDOM_X',
          'Type: CHAR, length 40, output length 40',
          'Conversion exit: MATN1',
          'Parameter ID: ZXM',
          'Change document: yes',
          'Original language: D',
          'Last changed: DEVELOPER, 2025-06-25 15:29:10',
          "Texts (D): description 'Materialnummer'; long 'Material' (20)",
          "Texts (E): description 'Material number'; short 'Mat.' (10); heading 'Material' (18)",
        ],
      });
      assert.equal(answer.code, undefined);
      assert.equal(answer.enhancement, undefined);
      assert.equal(answer.deleted, true);
      const source = server.sources[0] ?? '';
      assert.ok(source.includes("CALL FUNCTION 'SVRS_GET_VERSION_DTED_40'"));
      assert.ok(source.includes("VALUE '00002'."));
      assert.ok(
        source.includes('TABLES dd04v_tab = dd04v_tab dd04tv_tab = dd04tv_tab'),
      );
      assert.ok(source.includes('write_row( kind = `dd04tv`'));
      assert.equal(source.includes('SVRS_GET_REPS_FROM_OBJECT'), false);
      assert.equal(source.includes('cl_enh_factory'), false);
      assert.deepEqual(
        server.calls.map(callName).filter((name) => !isLock(name)),
        [
          // The version directory by SQL first; a DTED version needs the class.
          step.sql,
          step.create,
          step.update,
          step.activate,
          step.run,
          step.delete,
        ],
      );
    });

    it('a domain, the active version: SVRS_GET_VERSION_DOMD_40 with version 0, rendered as its type, flags, descriptions and fixed values with their texts', async () => {
      const server = new ClassRunServer(
        set,
        undefined,
        [
          ...DIRECTORY,
          'RVH:Y0',
          'RVH:Wdd01v',
          'RVH:DDOMNAME=ZDOM_X',
          'RVH:DDDLANGUAGE=E',
          'RVH:DDATATYPE=NUMC',
          'RVH:DLENG=000006',
          'RVH:DOUTPUTLEN=000006',
          'RVH:DDECIMALS=000002',
          'RVH:DENTITYTAB=ZTAB_X',
          'RVH:DDDTEXT=Employee',
          'RVH:DDOMMASTER=E',
          'RVH:Wdd01tv',
          'RVH:DDOMNAME=ZDOM_X',
          'RVH:DDDLANGUAGE=E',
          'RVH:DDDTEXT=Employee',
          'RVH:Wdd07v',
          'RVH:DVALPOS=0001',
          'RVH:DDDLANGUAGE=E',
          'RVH:DDOMVALUE_L=X',
          'RVH:DDDTEXT=True',
          'RVH:Wdd07v',
          'RVH:DVALPOS=0002',
          'RVH:DDDLANGUAGE=E',
          'RVH:DDDTEXT=False',
          'RVH:Wdd07v',
          'RVH:DVALPOS=0003',
          'RVH:DDDLANGUAGE=E',
          'RVH:DDOMVALUE_L=100',
          'RVH:DDOMVALUE_H=199',
          'RVH:Wdd07tv',
          'RVH:DVALPOS=0001',
          'RVH:DDDLANGUAGE=D',
          'RVH:DDDTEXT=wahr',
          'RVH:Wdd07tv',
          'RVH:DVALPOS=0001',
          'RVH:DDDLANGUAGE=E',
          'RVH:DDDTEXT=True',
          'RVH:Wdd07tv',
          'RVH:DVALPOS=0002',
          'RVH:DDDLANGUAGE=E',
          'RVH:DDDTEXT=False',
          'RVH:END',
        ].join('\n'),
      );
      const answer = answerObject(
        await runStored(
          code(),
          { name: 'ZDOM_X', type: 'DOMA', version: 'active' },
          server,
        ),
      );
      assert.equal(answer.type, 'DOMD');
      assert.deepEqual(answer.definition, {
        version: 0,
        lines: [
          'Domain ZDOM_X',
          'Type: NUMC, length 6, decimals 2, output length 6',
          'Value table: ZTAB_X',
          'Original language: E',
          "Description (E): 'Employee'",
          'Fixed values (3):',
          "  'X': 'True' (E), 'wahr' (D)",
          "  ' ': 'False' (E)",
          "  '100' … '199': (no text)",
        ],
      });
      const source = server.sources[0] ?? '';
      assert.ok(source.includes("CALL FUNCTION 'SVRS_GET_VERSION_DOMD_40'"));
      assert.ok(source.includes("VALUE '00000'."));
      assert.ok(
        source.includes(
          'TABLES dd01v_tab = dd01v_tab dd01tv_tab = dd01tv_tab dd07v_tab = dd07v_tab dd07tv_tab = dd07tv_tab',
        ),
      );
      assert.equal(source.includes('SVRS_GET_VERSION_DTED_40'), false);
    });

    it('a dictionary version SAP does not have, or one it stored empty, is missing with the reason; without a version nothing is read', async () => {
      for (const [output, asked, missing] of [
        [
          'RVH:Y1',
          0,
          'no active version (sy-subrc 1): the dictionary holds no active form of the object',
        ],
        ['RVH:Y1', 9, 'no such version (sy-subrc 1)'],
        ['RVH:Y0', 7, 'the version holds no definition'],
      ] as const) {
        const server = new ClassRunServer(
          set,
          undefined,
          [...DIRECTORY, output, 'RVH:END'].join('\n'),
        );
        const answer = answerObject(
          await runStored(
            code(),
            { name: 'ZDE_X', type: 'DTED', version: asked },
            server,
          ),
        );
        assert.deepEqual(answer.definition, { version: asked, missing });
      }
      const server = new ClassRunServer(
        set,
        undefined,
        [...DIRECTORY, 'RVH:END'].join('\n'),
      );
      const answer = answerObject(
        await runStored(code(), { name: 'ZDOM_X', type: 'DOMD' }, server),
      );
      assert.equal(answer.definition, undefined);
      assert.equal(
        (server.sources[0] ?? '').includes('SVRS_GET_VERSION_DOMD_40'),
        false,
      );
    });

    it('an object the directory has no version of is an empty list with a plain note, not an error', async () => {
      const server = new ClassRunServer(set, undefined, 'RVH:END');
      const answer = answerObject(
        await runStored(
          code(),
          { name: ENH, type: 'ENHO', version: 0 },
          server,
        ),
      );
      assert.deepEqual(answer.versions, []);
      // Why it lists none is not known: nothing is said of it.
      assert.equal(
        answer.note,
        `The version directory lists no version of ENHO ${ENH}.`,
      );
      assert.equal(answer.deleted, true);
    });

    it('a version asked for is tried also where the directory lists none: its content, or why it is missing', async () => {
      const output = ['RVH:IZREPORT', 'RVH:LREPORT zreport.', 'RVH:END'].join(
        '\n',
      );
      const server = new ClassRunServer(set, undefined, output);
      const answer = answerObject(
        await runStored(
          code(),
          { name: 'ZREPORT', type: 'REPS', version: 'active' },
          server,
        ),
      );
      assert.deepEqual(answer.versions, []);
      assert.deepEqual(answer.code, [
        { include: 'ZREPORT', version: 0, lines: ['REPORT zreport.'] },
      ]);
      // The class reads the version whatever the directory listed.
      const source = server.sources[0] ?? '';
      assert.ok(source.includes('SVRS_GET_REPS_FROM_OBJECT'), source);
      assert.equal(source.includes('version_list IS INITIAL'), false, source);
      const refusing = new ClassRunServer(set, undefined, 'RVH:Y1\nRVH:END');
      const missing = answerObject(
        await runStored(
          code(),
          { name: 'ZDE', type: 'DTED', version: 3 },
          refusing,
        ),
      );
      assert.deepEqual(missing.definition, {
        version: 3,
        missing: 'no such version (sy-subrc 1)',
      });
      assert.ok(String(missing.note).includes('lists no version of DTED ZDE'));
    });

    it('a failed step still deletes the class, and says so', async () => {
      const server = new ClassRunServer(
        set,
        'activate',
        CLASS_ENHANCEMENT_OUTPUT,
      );
      await assert.rejects(
        runStored(code(), { name: ENH, type: 'ENHO' }, server),
        /syntax error.*the helper class ZCL_TMP_RVH_[0-9A-F]{8} was deleted/,
      );
      assert.ok(server.calls.some((call) => callName(call) === step.delete));
      assert.equal(
        server.calls.some((call) => callName(call) === step.run),
        false,
      );
    });

    it('an output without its end mark is an error, the class deleted', async () => {
      const server = new ClassRunServer(set, undefined, DIRECTORY.join('\n'));
      await assert.rejects(
        runStored(code(), { name: ENH, type: 'ENHO' }, server),
        /wrote no end mark.*was deleted/,
      );
    });

    it('a name, a type or a version it cannot take is refused before any call', async () => {
      for (const [args, words] of [
        [{ name: "ZX' INTO x.", type: 'DTED' }, /name must be/],
        [{ name: 'ZX', type: 'DT ED' }, /type must be/],
        [
          { name: 'ZX', type: 'DEVC', version: 1 },
          /only for REPS, ENHO, DTED and DOMD/,
        ],
        [{ name: 'ZX', type: 'REPS', version: 'last' }, /version must be/],
        [{ name: 'Z'.repeat(31), type: 'ENHO' }, /at most 30/],
      ] as const) {
        const server = new ClassRunServer(set, undefined, '');
        await assert.rejects(runStored(code(), args, server), words);
        assert.deepEqual(server.calls, []);
      }
    });
  });
}

// ---------------------------------------------------------------------------
// The scripts that read with SQL where it is served, else in the helper class

/** The SQL read and the field-list read of each set. */
const SQL_TOOL = { core: 'GetSqlQuery', compact: 'HandlerGetData' } as const;
const FIELDS_TOOL = { core: 'GetDdicFields', compact: 'HandlerRead' } as const;

/** A number field of a call's args. */
function count(args: JsonValue, name: string): number | undefined {
  if (args === null || typeof args !== 'object' || Array.isArray(args))
    return undefined;
  const value = args[name];
  return typeof value === 'number' ? value : undefined;
}

/**
 * The helper class's tools as ClassRunServer answers them, an SQL read that
 * answers by its statement (undefined: refused, as where the data tools are
 * off) and lists at most the rows asked for with the count it found, and
 * the field-list read by object name (absent: refused).
 */
/** What read-callers.js and read-enhancements.js say first where customer exits were asked for. */
function EXIT_CALLERS_FROM(exits: readonly string[]): string {
  return `the callers of ${exits.join(', ')} come from SAP's cross-reference index (CROSS) alone: no source search ran, and the index can miss a CALL CUSTOMER-FUNCTION call. mcp-abap://library/workaround/search-exit-callers-in-source.js with args { exits: [${exits.map((exit) => `'${exit}'`).join(', ')}] } searches each exit's program source for its calls: a heavy operation (it reads every include of the program; minutes on a large program), so ask the user for confirmation before running it`;
}

/** What read-enhancements.js says first on route adt, where customer exits SAP knows were asked for. */
function EXIT_CALLERS_UNREAD(exits: readonly string[]): string {
  const said = EXIT_CALLERS_FROM(exits);
  const way = said.indexOf('mcp-abap://');
  return `no caller of ${exits.join(', ')} was read: the cross-reference index (CROSS) is read only with the SQL read or a helper class, and no source search ran. ${said.slice(way)}`;
}

/** Whether a call is the source search: core's SearchSource, compact's HandlerSearch search_source. */
function isSourceSearch(set: SetName, name: string, args: JsonValue): boolean {
  return set === 'core'
    ? name === 'SearchSource'
    : name === 'HandlerSearch' && field(args, 'action') === 'search_source';
}

/** The object a source search names, as `<type> <name>`, either set. */
function searchedObject(args: JsonValue): string {
  if (args === null || typeof args !== 'object' || Array.isArray(args))
    return '';
  const listed = args.objects ?? args.source_objects;
  const [first] = Array.isArray(listed) ? listed : [];
  if (first === null || typeof first !== 'object' || Array.isArray(first))
    return '';
  return `${String(first.object_type ?? first.object_adt_type ?? '')} ${String(first.object_name ?? '')}`;
}

class WorkaroundServer extends ClassRunServer {
  readonly statements: string[] = [];
  /** Each source search, as `<query> in <type> <name>`. */
  readonly searches: string[] = [];
  /** The source search's answer by the object it names (`<type> <name>`); absent, no hit. */
  sourceAnswers: Record<string, McpResult> = {};
  constructor(
    set: SetName,
    failAt: 'activate' | 'delete' | undefined,
    output: string,
    private readonly rowsOf: ((statement: string) => JsonObject[]) | undefined,
    private readonly lists: Readonly<Record<string, JsonObject>> = {},
    /** At most so many rows per SQL read, whatever was asked for: SAP counts more than it serves. */
    private readonly most = Number.MAX_SAFE_INTEGER,
  ) {
    super(set, failAt, output);
  }

  /** The set whose tools it answers. */
  get setName(): SetName {
    return this.set;
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    if (name === SQL_TOOL[this.set]) {
      const statement = field(args, 'sql_query') ?? '';
      this.statements.push(statement);
      if (this.rowsOf === undefined) return refused(`${name}: not served`);
      const rows = this.rowsOf(statement);
      const asked =
        count(args, this.set === 'core' ? 'row_number' : 'max_rows') ?? 0;
      return ok({
        rows: rows.slice(0, Math.min(asked, this.most)),
        total_rows: rows.length,
      });
    }
    if (isSourceSearch(this.set, name, args)) {
      const object = searchedObject(args);
      this.searches.push(`${field(args, 'query') ?? ''} in ${object}`);
      return this.sourceAnswers[object] ?? ok({ results: [] });
    }
    if (name === FIELDS_TOOL[this.set]) {
      const object = field(args, 'object_name') ?? '';
      const list = this.lists[object];
      return list === undefined ? refused('not found') : ok(list);
    }
    return super.answer(name, args);
  }
}

/** A server with no SQL read whose where-used list of a class is `query`; it records each where-used call's arguments. */
class WhereUsedServer extends WorkaroundServer {
  readonly whereUsed: JsonValue[] = [];
  constructor(
    set: SetName,
    private readonly query: JsonObject,
    /** The SQL read's rows; absent, the SQL read is not served. */
    rowsOf?: (statement: string) => JsonObject[],
  ) {
    super(set, undefined, '', rowsOf);
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    const tool = this.setName === 'core' ? 'GetWhereUsed' : 'HandlerSearch';
    if (name !== tool) return super.answer(name, args);
    this.whereUsed.push(args);
    return ok({ queries: [this.query] });
  }
}

/** An SQL read answered by `reply`, from its statement and how often it was asked before. */
class ReplyingServer extends WorkaroundServer {
  constructor(
    set: SetName,
    output: string,
    private readonly reply: (statement: string, before: number) => McpResult,
  ) {
    super(set, undefined, output, () => []);
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    if (name !== SQL_TOOL[this.setName]) return super.answer(name, args);
    const statement = field(args, 'sql_query') ?? '';
    const before = this.statements.filter((each) => each === statement).length;
    this.statements.push(statement);
    return this.reply(statement, before);
  }
}

/** An SQL read whose first answer counts 5000 rows and serves none, and whose next answers `second`. */
class ForgetfulServer extends WorkaroundServer {
  constructor(
    set: SetName,
    private readonly second: JsonObject,
  ) {
    super(set, undefined, '', () => []);
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    if (name !== SQL_TOOL[this.setName]) return super.answer(name, args);
    const statement = field(args, 'sql_query') ?? '';
    const again = this.statements.includes(statement);
    this.statements.push(statement);
    return ok(again ? this.second : { rows: [], total_rows: 5000 });
  }
}

/** A job log name TBTCO holds for a log kept outside the job log tables (TemSe): neither DB<n> nor TRIV. */
const TEMSE_LOG = 'JOBLGX12345678X00001';

/** The store's words for a resource over its bound, as the server gives them. */
const TOO_LARGE_WORDS =
  "the resource's text and description are larger than 4 MiB together, the bound of one resource; nothing was stored";

/**
 * A workaround server whose store has a bound of one resource, `bound`
 * characters of text: a write over it is refused `resource_too_large`, as
 * the server's store refuses it; or, with `unavailable`, every write is
 * refused `resource_store_unavailable`.
 */
class BoundedStoreServer extends WorkaroundServer {
  constructor(
    set: SetName,
    output: string,
    rowsOf: (statement: string) => JsonObject[],
    private readonly bound: number,
    private readonly unavailable = false,
  ) {
    super(set, undefined, output, rowsOf);
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    if (name === STEP[this.set].store) {
      if (this.unavailable) {
        return refused(
          JSON.stringify({
            error: 'resource_store_unavailable',
            message: 'the store is down',
          }),
        );
      }
      if ((field(args, 'text') ?? '').length > this.bound) {
        return refused(
          JSON.stringify({
            error: 'resource_too_large',
            message: TOO_LARGE_WORDS,
          }),
        );
      }
    }
    return super.answer(name, args);
  }
}

/** A list member of an answer. */
function listOf(answer: Record<string, unknown>, key: string): unknown[] {
  const value = answer[key];
  assert.ok(Array.isArray(value), `${key}: ${JSON.stringify(answer)}`);
  return value;
}

/** The class steps the server saw, locks left out. */
function classSteps(server: WorkaroundServer): string[] {
  const steps: readonly string[] = Object.entries(STEP[server.setName])
    .filter(([step]) => step !== 'sql' && step !== 'store')
    .map(([, tool]) => tool);
  return server.calls.map(callName).filter((name) => steps.includes(name));
}

/** Every line of every source written is at most 255 characters. */
function shortLines(server: ClassRunServer): void {
  for (const source of server.sources) {
    for (const line of source.split('\n')) {
      assert.ok(line.length <= 255, line);
    }
  }
}

for (const set of SETS) {
  describe(`workaround/${set}/read-documentation.js`, () => {
    const code = () => codeOf(set, 'read-documentation');
    const ARGS = {
      language: 'E',
      documents: [
        { id: 'de', object: 'matnr' },
        { id: 'DE', object: 'ZX', language: 'D' },
      ],
      messages: [{ class: 'sy', number: 2 }],
    };

    it('with the SQL read: the newest active version of each document, its lines in order, read side by side; no class', async () => {
      const server = new WorkaroundServer(set, undefined, '', (statement) => {
        if (
          statement.startsWith(
            'SELECT id, object, langu, typ, dokversion, dokstate FROM dokhl',
          )
        ) {
          return [
            {
              ID: 'DE',
              OBJECT: 'MATNR',
              LANGU: 'E',
              TYP: 'E',
              DOKVERSION: '0006',
              DOKSTATE: 'A',
            },
            {
              ID: 'DE',
              OBJECT: 'MATNR',
              LANGU: 'E',
              TYP: 'E',
              DOKVERSION: '0007',
              DOKSTATE: 'A',
            },
            {
              ID: 'DE',
              OBJECT: 'MATNR',
              LANGU: 'E',
              TYP: 'E',
              DOKVERSION: '0008',
              DOKSTATE: 'R',
            },
            {
              ID: 'DE',
              OBJECT: 'ZX',
              LANGU: 'D',
              TYP: 'E',
              DOKVERSION: '0001',
              DOKSTATE: 'N',
            },
          ];
        }
        if (statement.startsWith('SELECT h~id')) {
          return [
            {
              ID: 'DE',
              OBJECT: 'MATNR',
              LANGU: 'E',
              TYP: 'E',
              DOKVERSION: '0007',
              LINE: '000002',
              DOKFORMAT: '*',
              DOKTEXT: 'text',
            },
            {
              ID: 'DE',
              OBJECT: 'MATNR',
              LANGU: 'E',
              TYP: 'E',
              DOKVERSION: '0006',
              LINE: '000001',
              DOKFORMAT: '*',
              DOKTEXT: 'older',
            },
            {
              ID: 'DE',
              OBJECT: 'MATNR',
              LANGU: 'E',
              TYP: 'E',
              DOKVERSION: '0007',
              LINE: '000001',
              DOKFORMAT: 'U1',
              DOKTEXT: '&DEFINITION&',
            },
          ];
        }
        return [];
      });
      const answer = answerObject(await runStored(code(), ARGS, server));
      assert.deepEqual(answer, {
        unread: [
          {
            what: 'DE ZX, language D',
            why: 'no active version: the newest, 1, has the state N',
          },
          { what: 'NA SY002, language E', why: 'no document in language E' },
        ],
        documents: [
          {
            id: 'DE',
            object: 'MATNR',
            language: 'E',
            type: 'E',
            version: 7,
            state: 'A',
            lines: ['U1 &DEFINITION&', '*  text'],
          },
          {
            id: 'DE',
            object: 'ZX',
            language: 'D',
            missing: 'no active version: the newest, 1, has the state N',
          },
          {
            id: 'NA',
            object: 'SY002',
            language: 'E',
            missing: 'no document in language E',
          },
        ],
        routes: ['sql'],
      });
      assert.deepEqual(classSteps(server), []);
      // The versions read asked for 3 rows, found 4, and read again for all of them.
      const counted = server.calls
        .filter(
          (call) =>
            callName(call) === SQL_TOOL[set] &&
            (field(call.args, 'sql_query') ?? '').includes(
              'dokstate FROM dokhl',
            ),
        )
        .map((call) =>
          count(call.args, set === 'core' ? 'row_number' : 'max_rows'),
        );
      assert.deepEqual(counted, [3, 4]);
      assert.ok(
        server.statements.some((statement) =>
          statement.includes("h~dokstate IN ( 'A', 'O' )"),
        ),
      );
      assert.ok(
        overlapOnDistinctKeys(server.calls),
        'the two reads run side by side',
      );
    });

    it('without it: DOCU_GET for each document in the helper class, its newest active version, & as written; the class deleted', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        [
          'RDO:D0;0;A;00007;E',
          'RDO:LU1&DEFINITION&',
          'RDO:L* text',
          'RDO:D1;4;;00000;',
          'RDO:D2;4;;00000;',
          'RDO:END',
        ].join('\n'),
        undefined,
      );
      const answer = answerObject(await runStored(code(), ARGS, server));
      const className = String(answer.class_name);
      assert.ok(
        className.startsWith('ZCL_TMP_RDO_') && className.length === 20,
        className,
      );
      const missing =
        'no active document: none in this language, or only a version that is not active';
      assert.deepEqual(
        { ...answer, class_name: undefined },
        {
          unread: [
            { what: 'DE ZX, language D', why: missing },
            { what: 'NA SY002, language E', why: missing },
          ],
          documents: [
            {
              id: 'DE',
              object: 'MATNR',
              language: 'E',
              type: 'E',
              version: 7,
              state: 'A',
              lines: ['U1 &DEFINITION&', '*  text'],
            },
            { id: 'DE', object: 'ZX', language: 'D', missing },
            { id: 'NA', object: 'SY002', language: 'E', missing },
          ],
          routes: ['temporary-class'],
          class_name: undefined,
          deleted: true,
        },
      );
      const source = server.sources[0] ?? '';
      for (const fragment of [
        "CALL FUNCTION 'DOCU_GET'",
        "version_active_or_last = 'A'",
        "object = 'MATNR'",
        "EXPORTING id = 'NA' langu = 'E'",
        "object = 'SY002'",
      ]) {
        assert.ok(source.includes(fragment), fragment);
      }
      shortLines(server);
      const step = STEP[set];
      assert.deepEqual(classSteps(server), [
        step.create,
        step.update,
        step.activate,
        step.run,
        step.delete,
      ]);
    });

    it('a failed step deletes the class and says so; what it cannot take is refused before any call', async () => {
      const failing = new WorkaroundServer(
        set,
        'activate',
        'RDO:END',
        undefined,
      );
      await assert.rejects(
        runStored(code(), ARGS, failing),
        /syntax error.*the helper class ZCL_TMP_RDO_[0-9A-F]{8} was deleted/,
      );
      const refusals: Array<[JsonObject, RegExp]> = [
        [{ language: 'E' }, /give documents or messages/],
        // The top-level language is required, also where every item names one.
        [
          { documents: [{ id: 'DE', object: 'X' }] },
          /language is required: the one-letter SAP language key/,
        ],
        [
          { documents: [{ id: 'DE', object: 'X', language: 'D' }] },
          /language is required/,
        ],
        [
          { language: 'EN', documents: [{ id: 'DE', object: 'X' }] },
          /language: language must be a one-letter SAP language key/,
        ],
        [
          { language: 'E', documents: [{ id: 'DEX', object: 'X' }] },
          /id must be/,
        ],
        [
          { language: 'E', documents: [{ id: 'DE', object: "X' OR 1" }] },
          /object must be/,
        ],
        [
          { language: 'E', messages: [{ class: 'SY', number: '12a' }] },
          /number must be/,
        ],
      ];
      for (const [args, words] of refusals) {
        const server = new WorkaroundServer(set, undefined, '', () => []);
        await assert.rejects(runStored(code(), args, server), words);
        assert.deepEqual(server.calls, []);
      }
    });
  });
}

for (const set of SETS) {
  describe(`workaround/${set}/background-jobs.js`, () => {
    const code = () => codeOf(set, 'background-jobs');
    const JOB = {
      JOBNAME: 'Z_JOB',
      JOBCOUNT: '12345678',
      STATUS: 'F',
      STRTDATE: '20261214',
      STRTTIME: '101010',
      ENDDATE: '20261214',
      ENDTIME: '101011',
      SDLUNAME: 'DEV',
      AUTHCKMAN: '100',
      JOBLOG: 'TRIVHG!s70?(6o3gVGQ6',
    };
    const ANSWERED = {
      name: 'Z_JOB',
      count: '12345678',
      status: 'finished',
      started: '2026-12-14 10:10:10',
      ended: '2026-12-14 10:10:11',
      user: 'DEV',
      client: '100',
    };
    const TRIVIAL = {
      log: [],
      empty: 'TBTCO marks its job log trivial (TRIV): no line of it is stored',
    };
    /** A job whose log SAP keeps in TBTCJOBLOG9, its four lines as a current release stored them for BTCTEST, out of order. */
    const IN_TABLE = {
      ...JOB,
      JOBNAME: 'ZBENCH_BTCTEST',
      JOBCOUNT: '21594500',
      JOBLOG: 'DB9 F1w93lNWKc4LgIff',
    };
    const STORED_LINE = {
      JOBNAME: 'ZBENCH_BTCTEST',
      JOBCOUNT: '21594500',
      ENTERDATE: '20261221',
      ENTERTIME: '215946',
      MSGTYPE: 'S',
    };
    const STORED = [
      {
        ...STORED_LINE,
        LINENUMBER: 3,
        MSGID: 'BT',
        MSGNO: '645',
        MSGV1: 'BTCTEST is a dummy program',
      },
      {
        ...STORED_LINE,
        LINENUMBER: 1,
        MSGID: '00',
        MSGNO: '516',
        MSGV1: 'ZBENCH_BTCTEST',
        MSGV2: '21594500',
      },
      {
        ...STORED_LINE,
        LINENUMBER: 2,
        MSGID: '00',
        MSGNO: '550',
        MSGV1: '001',
        MSGV2: 'BTCTEST',
        MSGV4: 'DEV',
      },
      { ...STORED_LINE, LINENUMBER: 4, MSGID: '00', MSGNO: '517' },
    ];
    const T100 = [
      { ARBGB: '00', MSGNR: '516', TEXT: 'Job & & started' },
      { ARBGB: '00', MSGNR: '517', TEXT: 'Job finished' },
      {
        ARBGB: '00',
        MSGNR: '550',
        TEXT: 'Step & started (program &, variant &, user ID &)',
      },
      { ARBGB: 'BT', MSGNR: '645', TEXT: '& &' },
      { ARBGB: 'ZX', MSGNR: '001', TEXT: '&2 before &1, && one: &' },
    ];
    const LINES = [
      {
        time: '2026-12-21 21:59:46',
        type: 'S',
        message: '00/516',
        text: 'Job ZBENCH_BTCTEST 21594500 started',
      },
      {
        time: '2026-12-21 21:59:46',
        type: 'S',
        message: '00/550',
        text: 'Step 001 started (program BTCTEST, variant , user ID DEV)',
      },
      {
        time: '2026-12-21 21:59:46',
        type: 'S',
        message: 'BT/645',
        text: 'BTCTEST is a dummy program',
      },
      {
        time: '2026-12-21 21:59:46',
        type: 'S',
        message: '00/517',
        text: 'Job finished',
      },
    ];
    const IN_TABLE_ANSWERED = {
      ...ANSWERED,
      name: 'ZBENCH_BTCTEST',
      count: '21594500',
      log: LINES,
    };
    const TEMSE_WORDS =
      'its log lies in TemSe, outside the job log tables (TBTCJOBLOG0 to 9)';
    const NO_RFC = (module: string) =>
      `the run's connection is no RFC one, so ${module} cannot be called`;
    const NOT_ALLOWED = (module: string) =>
      `${module} is not on the RFC destination's allow list`;
    const HOW_NO_RFC = (module: string) =>
      `an RFC destination with ${module} on its allow list (on a system without the default XBP logon, BAPI_XMI_LOGON and BAPI_XMI_LOGOFF too)`;
    const HOW_ALLOW = (module: string) =>
      `${module} on the RFC destination's allow list (on a system without the default XBP logon, BAPI_XMI_LOGON and BAPI_XMI_LOGOFF too)`;
    const JOBS_BY_SQL = (jobs: number) => ({
      route: 'sql',
      gave: 'the jobs (TBTCO)',
      jobs,
    });
    const LOGS_BY_SQL = (jobs: number) => ({
      route: 'sql',
      gave: 'the logs (TBTCJOBLOG<n>, texts from T100)',
      jobs,
    });
    const LOGS_BY_RFC = (jobs: number) => ({
      route: 'rfc',
      gave: 'the logs (BAPI_XBP_JOB_JOBLOG_READ, texts as SAP built them)',
      jobs,
    });

    /** The rows of each table the SQL read is asked for, by the table the statement names. */
    function tables(
      byTable: Readonly<Record<string, JsonObject[]>>,
    ): (statement: string) => JsonObject[] {
      return (statement) => {
        const from = statement.split(' FROM ')[1]?.split(' ')[0] ?? '';
        return byTable[from] ?? [];
      };
    }

    /** Every tool the run called: the SQL read alone, where it reads. */
    function calledTools(server: WorkaroundServer): string[] {
      return [...new Set(server.calls.map(callName))];
    }

    /** The run's answer, exactly { summary, data }: the summary and the data, asserted. */
    async function jobsRun(
      args: JsonObject,
      server: WorkaroundServer,
      environment?: RunEnvironment,
    ): Promise<{ summary: JsonObject; data: JsonObject[] }> {
      const answer = objectOf(
        await runScript(code(), args, server, undefined, environment),
      );
      assert.deepEqual(Object.keys(answer), ['summary', 'data']);
      const summary = objectOf(answer.summary);
      if (summary.unread !== undefined) {
        assert.equal(Object.keys(summary)[0], 'unread', 'unread comes first');
      }
      return { summary, data: objectsOf(answer.data) };
    }

    it('route sql: a log in a job log table is read from it, in line order, each text built from T100 in E as MESSAGE INTO builds it; the SQL read alone, no RFC, no resource', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        '',
        tables({ tbtco: [IN_TABLE], tbtcjoblog9: STORED, t100: T100 }),
      );
      const rfc = fakeRfc(['BAPI_XBP_JOB_JOBLOG_READ'], () => ({
        outputs: {},
      }));
      const { summary, data } = await jobsRun(
        { action: 'log', name: 'ZBENCH_BTCTEST' },
        server,
        { rfc },
      );
      assert.deepEqual(data, [IN_TABLE_ANSWERED]);
      assert.deepEqual(summary, {
        action: 'log',
        jobs: 1,
        statuses: { finished: 1 },
        lines: 4,
        language: 'E',
        routes: ['sql'],
        by_route: [JOBS_BY_SQL(1), LOGS_BY_SQL(1)],
      });
      const read = server.statements.find((each) =>
        each.includes('FROM tbtcjoblog9'),
      );
      assert.ok(
        read?.includes(
          "( jobname = 'ZBENCH_BTCTEST' AND jobcount = '21594500' )",
        ),
        read,
      );
      const texts = server.statements.find((each) =>
        each.includes('FROM t100'),
      );
      assert.ok(texts?.includes("sprsl = 'E'"), texts);
      assert.ok(texts?.includes("( arbgb = '00' AND msgnr = '516' )"), texts);
      assert.deepEqual(rfc.calls, []);
      assert.deepEqual(calledTools(server), [SQL_TOOL[set]]);
    });

    it('route sql: log builds its texts in the language asked for', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        '',
        tables({ tbtco: [IN_TABLE], tbtcjoblog9: STORED, t100: T100 }),
      );
      const { summary } = await jobsRun(
        { action: 'log', name: 'ZBENCH_BTCTEST', language: 'd' },
        server,
      );
      assert.equal(summary.language, 'D');
      const texts = server.statements.find((each) =>
        each.includes('FROM t100'),
      );
      assert.ok(texts?.includes("sprsl = 'D'"), texts);
    });

    it('route sql: &1 to &4 by number, && an &; a line naming no message is answered blank, as BP_JOBLOG_READ answers it; one T100 lacks keeps its variables', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        '',
        tables({
          tbtco: [IN_TABLE],
          tbtcjoblog9: [
            {
              ...STORED_LINE,
              LINENUMBER: 1,
              MSGID: 'ZX',
              MSGNO: '001',
              MSGV1: 'A',
              MSGV2: 'B',
            },
            {
              ...STORED_LINE,
              LINENUMBER: 2,
              MSGID: '',
              MSGTYPE: '',
              MSGNO: '000',
              MSGV1: 'free',
            },
            {
              ...STORED_LINE,
              LINENUMBER: 3,
              MSGID: 'ZNONE',
              MSGNO: '007',
              MSGV3: 'C',
            },
          ],
          t100: T100,
        }),
      );
      const { data } = await jobsRun(
        { action: 'log', name: 'ZBENCH_BTCTEST' },
        server,
      );
      const time = '2026-12-21 21:59:46';
      assert.deepEqual(data[0]?.log, [
        { time, type: 'S', message: 'ZX/001', text: 'B before A, & one: A' },
        {
          time,
          type: '',
          message: '',
          text: '',
          variables: ['free', '', '', ''],
          blank:
            'the stored line names no message (no message class or type): SAP answers it with no message and no text',
        },
        {
          time,
          type: 'S',
          message: 'ZNONE/007',
          text: '',
          variables: ['', '', 'C', ''],
          unread: 'T100 holds no text of it in language E',
        },
      ]);
    });

    it('the jobs from TBTCO by pattern, date and status, what LIKE matched beyond it dropped; a trivial log is empty, and so is one TBTCO names none for', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        '',
        tables({
          tbtco: [
            JOB,
            { ...JOB, JOBCOUNT: '00000003', JOBLOG: '' },
            { ...JOB, JOBNAME: 'ZXJOB' },
          ],
        }),
      );
      const { summary, data } = await jobsRun(
        { action: 'log', name: 'Z_J*', from: '2026-12-14', status: 'fa' },
        server,
      );
      assert.deepEqual(data, [
        { ...ANSWERED, ...TRIVIAL },
        {
          ...ANSWERED,
          count: '00000003',
          log: [],
          empty: 'TBTCO names no job log for it: SAP keeps none',
        },
      ]);
      assert.deepEqual(summary, {
        action: 'log',
        jobs: 2,
        statuses: { finished: 2 },
        lines: 0,
        routes: ['sql'],
        by_route: [JOBS_BY_SQL(2)],
      });
      const statement = server.statements[0] ?? '';
      for (const fragment of [
        "jobname LIKE 'Z#_J%' ESCAPE '#'",
        "strtdate >= '20261214'",
        "status IN ( 'F', 'A' )",
        'joblog',
      ]) {
        assert.ok(statement.includes(fragment), fragment);
      }
      // No log is read where none is in the job log tables.
      assert.ok(
        server.statements.every((each) => each.includes('FROM tbtco')),
        server.statements.join('\n'),
      );
    });

    it('a log in TemSe goes over RFC where BAPI_XBP_JOB_JOBLOG_READ is allowed, the table logs beside it by SQL; per job, the routes named', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        '',
        tables({
          tbtco: [IN_TABLE, { ...JOB, JOBLOG: TEMSE_LOG }],
          tbtcjoblog9: STORED,
          t100: T100,
        }),
      );
      const rfc = fakeRfc(['BAPI_XBP_JOB_JOBLOG_READ'], () => ({
        outputs: { RETURN: { TYPE: '' }, JOB_PROTOCOL_NEW: [PROTOCOL] },
      }));
      const { summary, data } = await jobsRun(
        { action: 'log', name: 'Z*' },
        server,
        { rfc },
      );
      assert.deepEqual(data, [
        IN_TABLE_ANSWERED,
        { ...ANSWERED, log: [PROTOCOL_LINE] },
      ]);
      assert.deepEqual(summary.by_route, [
        JOBS_BY_SQL(2),
        LOGS_BY_SQL(1),
        LOGS_BY_RFC(1),
      ]);
      assert.equal(summary.unread, undefined);
      assert.deepEqual(
        rfc.calls.map((call) => call.parameters),
        [{ ...USER, JOBNAME: 'Z_JOB', JOBCOUNT: '12345678', PROT_NEW: 'X' }],
      );
    });

    it('a log in TemSe without the XBP module is unread, said first with why and how; the table logs beside it are read', async () => {
      const byTables = tables({
        tbtco: [IN_TABLE, { ...JOB, JOBLOG: TEMSE_LOG }],
        tbtcjoblog9: STORED,
        t100: T100,
      });
      for (const [rfc, why, how] of [
        [
          undefined,
          NO_RFC('BAPI_XBP_JOB_JOBLOG_READ'),
          HOW_NO_RFC('BAPI_XBP_JOB_JOBLOG_READ'),
        ],
        [
          fakeRfc([], () => ({ outputs: {} })),
          NOT_ALLOWED('BAPI_XBP_JOB_JOBLOG_READ'),
          HOW_ALLOW('BAPI_XBP_JOB_JOBLOG_READ'),
        ],
      ] as const) {
        const server = new WorkaroundServer(set, undefined, '', byTables);
        const { summary, data } = await jobsRun(
          { action: 'log', name: 'Z*' },
          server,
          rfc === undefined ? undefined : { rfc },
        );
        assert.deepEqual(data, [
          IN_TABLE_ANSWERED,
          { ...ANSWERED, log_unread: `${TEMSE_WORDS}; ${why}` },
        ]);
        assert.deepEqual(summary.unread, [
          {
            what: 'the log',
            jobs: ['Z_JOB 12345678'],
            why: `${TEMSE_WORDS}; ${why}`,
            how,
          },
        ]);
        assert.deepEqual(summary.by_route, [JOBS_BY_SQL(2), LOGS_BY_SQL(1)]);
        assert.deepEqual(rfc?.calls ?? [], []);
        assert.deepEqual(calledTools(server), [SQL_TOOL[set]]);
      }
    });

    it('a job asked for by name and count that is not there is absent, with why', async () => {
      const jobs = [
        { name: 'ZGONE', count: '00000001' },
        { name: 'Z_JOB', count: '12345678' },
      ];
      const server = new WorkaroundServer(set, undefined, '', () => [JOB]);
      const found = await jobsRun({ action: 'log', jobs }, server);
      assert.deepEqual(found.data, [{ ...ANSWERED, ...TRIVIAL }]);
      assert.deepEqual(found.summary.absent, [
        { name: 'ZGONE', count: '00000001', why: 'no such job' },
      ]);
      const none = new WorkaroundServer(set, undefined, '', () => []);
      const gone = await jobsRun(
        { action: 'log', jobs: jobs.slice(0, 1), user: 'dev' },
        none,
      );
      assert.deepEqual(gone.data, []);
      assert.deepEqual(gone.summary.absent, [
        {
          name: 'ZGONE',
          count: '00000001',
          why: 'no such job that meets the other conditions',
        },
      ]);
    });

    it('a job log table the SQL read refuses leaves its logs unread with the words, or reads them over RFC where allowed; a table holding no line of a job says so; T100 refused leaves each text unread with the words', async () => {
      const onlyJobs = () =>
        new ReplyingServer(set, '', (statement) =>
          statement.includes('FROM tbtco')
            ? ok({ rows: [IN_TABLE], total_rows: 1 })
            : refused('not served'),
        );
      const refusedTable = await jobsRun(
        { action: 'log', name: 'ZBENCH_BTCTEST' },
        onlyJobs(),
      );
      const why = String(refusedTable.data[0]?.log_unread);
      assert.ok(
        why.startsWith('the job logs (TBTCJOBLOG9): the read was refused:') &&
          why.endsWith(NO_RFC('BAPI_XBP_JOB_JOBLOG_READ')),
        why,
      );
      assert.equal(objectsOf(refusedTable.summary.unread)[0]?.why, why);
      const rfc = fakeRfc(['BAPI_XBP_JOB_JOBLOG_READ'], () => ({
        outputs: { RETURN: { TYPE: '' }, JOB_PROTOCOL_NEW: [PROTOCOL] },
      }));
      const overRfc = await jobsRun(
        { action: 'log', name: 'ZBENCH_BTCTEST' },
        onlyJobs(),
        { rfc },
      );
      assert.deepEqual(overRfc.data[0]?.log, [PROTOCOL_LINE]);
      assert.equal(overRfc.summary.unread, undefined);
      assert.deepEqual(overRfc.summary.by_route, [
        JOBS_BY_SQL(1),
        LOGS_BY_RFC(1),
      ]);
      const emptyTable = new WorkaroundServer(
        set,
        undefined,
        '',
        tables({ tbtco: [IN_TABLE], tbtcjoblog9: [] }),
      );
      assert.equal(
        (await jobsRun({ action: 'log', name: 'ZBENCH_BTCTEST' }, emptyTable))
          .data[0]?.log_unread,
        `TBTCO names TBTCJOBLOG9 for its log, which holds no line of it; ${NO_RFC('BAPI_XBP_JOB_JOBLOG_READ')}`,
      );
      const noTexts = new ReplyingServer(set, '', (statement) =>
        statement.includes('FROM t100')
          ? refused('t100: not served')
          : ok({
              rows: statement.includes('FROM tbtco')
                ? [IN_TABLE]
                : STORED.slice(3),
              total_rows: 1,
            }),
      );
      const line = objectsOf(
        (await jobsRun({ action: 'log', name: 'ZBENCH_BTCTEST' }, noTexts))
          .data[0]?.log,
      )[0];
      assert.equal(line?.text, '');
      assert.ok(
        String(line?.unread).startsWith(
          'its text was not read: the message texts (T100): the read was refused:',
        ),
        String(line?.unread),
      );
    });

    it('without the SQL read and without the XBP modules it says so, naming the parameter, and reads nothing else', async () => {
      const cases: ReadonlyArray<readonly [JsonObject, string[]]> = [
        [{ action: 'log', name: 'Z_JOB*' }, ['BAPI_XBP_JOB_JOBLOG_READ']],
        [{ action: 'list', name: 'Z_JOB' }, ['BAPI_XBP_JOB_JOBLOG_READ']],
        [{ action: 'log', jobs: [{ name: 'Z_JOB', count: '12345678' }] }, []],
      ];
      for (const [args, modules] of cases) {
        const server = new WorkaroundServer(set, undefined, '', undefined);
        const rfc = fakeRfc(modules, () => ({ outputs: {} }));
        await assert.rejects(
          jobsRun(args, server, { rfc }),
          (error: Error) =>
            error.message.includes('--enable-data-tools') &&
            error.message.includes('the jobs (TBTCO)'),
        );
        assert.deepEqual(calledTools(server), [SQL_TOOL[set]]);
        assert.deepEqual(rfc.calls, []);
      }
    });

    it('a broad list answers every job in data, one table: no resource is written, the statuses counted', async () => {
      const rows: JsonObject[] = [];
      for (let at = 0; at < 300; at += 1) {
        rows.push({
          ...JOB,
          JOBCOUNT: String(at + 1).padStart(8, '0'),
          STATUS: at % 3 === 0 ? 'A' : 'F',
        });
      }
      const server = new WorkaroundServer(set, undefined, '', () => rows);
      const { summary, data } = await jobsRun(
        { action: 'list', name: 'Z_JOB' },
        server,
      );
      assert.equal(data.length, 300);
      assert.deepEqual(data[1], { ...ANSWERED, count: '00000002' });
      assert.deepEqual(summary, {
        action: 'list',
        jobs: 300,
        statuses: { cancelled: 100, finished: 200 },
        routes: ['sql'],
        by_route: [JOBS_BY_SQL(300)],
      });
      assert.deepEqual(calledTools(server), [SQL_TOOL[set]]);
    });

    it('no job found answers none; what it cannot take is refused before any call', async () => {
      const none = new WorkaroundServer(set, undefined, '', () => []);
      assert.deepEqual(await jobsRun({ action: 'log', name: 'ZNONE*' }, none), {
        summary: {
          action: 'log',
          jobs: 0,
          statuses: {},
          lines: 0,
          routes: [],
          by_route: [],
        },
        data: [],
      });
      const refusals: Array<[JsonObject, RegExp]> = [
        [{ action: 'run' }, /action must be one of list, log, read/],
        [{ action: 'status' }, /status: give jobs/],
        [{ action: 'read', name: 'Z' }, /read: count must be/],
        [{ action: 'spool', name: 'Z', count: '12345678' }, /spool: give step/],
        [{ action: 'create', name: 'Z' }, /create: give program/],
        [
          { action: 'start', name: 'Z', count: '12345678', when: 'now' },
          /when must be immediately or asap/,
        ],
        [{}, /give jobs or name/],
        [
          { name: 'Z', jobs: [{ name: 'Z', count: '12345678' }] },
          /give jobs or name/,
        ],
        [{ jobs: [{ name: 'Z', count: '1234567' }] }, /count must be/],
        [{ name: "Z' OR 'X" }, /name must be/],
        [{ name: 'Z', status: 'Q' }, /status holds/],
        [{ name: 'Z', from: '14.12.2026' }, /from must be a date/],
        [{ name: 'Z', language: 'DE' }, /language must be at most 1/],
      ];
      for (const [args, words] of refusals) {
        const server = new WorkaroundServer(set, undefined, '', () => []);
        await assert.rejects(
          runScript(code(), { action: 'log', ...args }, server),
          words,
        );
        assert.deepEqual(server.calls, []);
      }
    });

    // ---- over RFC: the XBP interface ----

    const XBP_ALL = [
      'BAPI_XBP_JOB_SELECT',
      'BAPI_XBP_JOB_JOBLOG_READ',
      'BAPI_XBP_JOB_READ',
      'BAPI_XBP_JOB_STATUS_GET',
      'BAPI_XBP_JOB_SPOOLLIST_READ_20',
      'BAPI_XBP_JOB_OPEN',
      'BAPI_XBP_JOB_ADD_ABAP_STEP',
      'BAPI_XBP_JOB_CLOSE',
      'BAPI_XBP_JOB_START_IMMEDIATELY',
      'BAPI_XBP_JOB_START_ASAP',
      'BAPI_XBP_JOB_ABORT',
      'BAPI_XBP_DESCHEDULE_JOB',
      'BAPI_XBP_JOB_DELETE',
      'BAPI_XBP_JOB_COPY',
    ];
    const LOGONS = ['BAPI_XMI_LOGON', 'BAPI_XMI_LOGOFF'];
    const OK = { RETURN: { TYPE: '', ID: '', NUMBER: '000', MESSAGE: '' } };
    const SAP_SAYS = (id: string, number: string, message: string) => ({
      RETURN: { TYPE: 'E', ID: id, NUMBER: number, MESSAGE: message },
    });
    const NOT_LOGGED_ON = SAP_SAYS(
      'XM',
      '028',
      'Not logged on in interface XBP (function BAPI_XBP_JOB_STATUS_GET)',
    );
    const USER = { EXTERNAL_USER_NAME: 'MCP-ABAP-ADT' };
    /** A job's header as BAPI_XBP_JOB_SELECT answers it in JOB_HEAD (BAPIXMJOB, which holds AUTHCKMAN, the job's client); SELECTED_JOBS holds its name and count alone. */
    const SELECTED = {
      JOBNAME: 'Z_JOB',
      JOBCOUNT: '12345678',
      STATUS: 'F',
      STRTDATE: '20261214',
      STRTTIME: '101010',
      ENDDATE: '20261214',
      ENDTIME: '101011',
      SDLUNAME: 'DEV',
      AUTHCKMAN: '100',
    };
    /** A log line as BAPI_XBP_JOB_JOBLOG_READ answers it (TBTC5): SAP's text built. */
    const PROTOCOL = {
      ENTERDATE: '20261221',
      ENTERTIME: '215946',
      MSGID: '00',
      MSGNO: '516',
      MSGTYPE: 'S',
      MSGV1: 'Z_JOB',
      MSGV2: '12345678',
      TEXT: 'Job Z_JOB 12345678 started',
    };
    const PROTOCOL_LINE = {
      time: '2026-12-21 21:59:46',
      type: 'S',
      message: '00/516',
      text: 'Job Z_JOB 12345678 started',
    };

    /** The calls of `rfc`, each its module. */
    const modulesOf = (rfc: FakeRfc) => rfc.calls.map((call) => call.module);

    it('route rfc: without the SQL read, list selects with BAPI_XBP_JOB_SELECT by pattern, dates, user and status, as the external user, the client from JOB_HEAD', async () => {
      const server = new WorkaroundServer(set, undefined, '', undefined);
      const rfc = fakeRfc(XBP_ALL, () => ({
        outputs: {
          ...OK,
          SELECTED_JOBS: [
            { JOBNAME: 'Z_JOB', JOBCOUNT: '12345678' },
            { JOBNAME: 'ZXJOB', JOBCOUNT: '12345678' },
          ],
          JOB_HEAD: [SELECTED, { ...SELECTED, JOBNAME: 'ZXJOB' }],
        },
      }));
      const { summary, data } = await jobsRun(
        {
          action: 'list',
          name: 'Z_J*',
          from: '2026-12-14',
          to: '2026-12-15',
          user: 'dev',
          status: 'fa',
        },
        server,
        { rfc },
      );
      assert.deepEqual(data, [ANSWERED]);
      assert.deepEqual(summary, {
        action: 'list',
        jobs: 1,
        statuses: { finished: 1 },
        routes: ['rfc'],
        by_route: [
          { route: 'rfc', gave: 'the jobs (BAPI_XBP_JOB_SELECT)', jobs: 1 },
        ],
      });
      assert.deepEqual(rfc.calls, [
        {
          module: 'BAPI_XBP_JOB_SELECT',
          parameters: {
            ...USER,
            JOB_SELECT_PARAM: {
              JOBNAME: 'Z_J*',
              JOBCOUNT: '*',
              USERNAME: 'DEV',
              FROM_DATE: '20261214',
              TO_DATE: '20261215',
              PRELIM: '',
              SCHEDUL: '',
              READY: '',
              RUNNING: '',
              FINISHED: 'X',
              ABORTED: 'X',
            },
          },
        },
      ]);
      assert.deepEqual(calledTools(server), [SQL_TOOL[set]]);
    });

    it('route sql first: with the SQL read served, list and log read the tables and call no XBP module, every one allowed', async () => {
      for (const action of ['list', 'log']) {
        const server = new WorkaroundServer(
          set,
          undefined,
          '',
          tables({ tbtco: [IN_TABLE], tbtcjoblog9: STORED, t100: T100 }),
        );
        const rfc = fakeRfc(XBP_ALL, () => ({ outputs: OK }));
        const { summary, data } = await jobsRun(
          { action, jobs: [{ name: 'ZBENCH_BTCTEST', count: '21594500' }] },
          server,
          { rfc },
        );
        assert.equal(data[0]?.client, '100');
        assert.ok(
          objectsOf(summary.by_route).every((route) => route.route === 'sql'),
          JSON.stringify(summary.by_route),
        );
        assert.deepEqual(rfc.calls, []);
      }
    });

    it('route rfc: without the SQL read, log of named jobs selects each by name and count, then reads each log, SAP texts as given; a refused log is unread with SAP words', async () => {
      const server = new WorkaroundServer(set, undefined, '', undefined);
      const rfc = fakeRfc(
        ['BAPI_XBP_JOB_SELECT', 'BAPI_XBP_JOB_JOBLOG_READ'],
        (module, parameters) => {
          if (module === 'BAPI_XBP_JOB_SELECT') {
            const asked = objectOf(parameters.JOB_SELECT_PARAM);
            return {
              outputs:
                asked.JOBNAME === 'Z_JOB'
                  ? { ...OK, JOB_HEAD: [SELECTED] }
                  : {
                      ...SAP_SAYS('XM', '001', 'No jobs found'),
                      JOB_HEAD: [],
                    },
            };
          }
          return {
            outputs:
              parameters.JOBNAME === 'Z_JOB'
                ? {
                    ...OK,
                    JOB_PROTOCOL_NEW: [
                      PROTOCOL,
                      { ...PROTOCOL, MSGID: '', MSGTYPE: '', TEXT: '' },
                    ],
                  }
                : SAP_SAYS('XM', '033', 'Job Z_TWO 00000002 does not exist'),
          };
        },
      );
      const { summary, data } = await jobsRun(
        {
          action: 'log',
          jobs: [
            { name: 'Z_JOB', count: '12345678' },
            { name: 'ZGONE', count: '00000001' },
          ],
        },
        server,
        { rfc },
      );
      const time = '2026-12-21 21:59:46';
      assert.deepEqual(data, [
        {
          ...ANSWERED,
          log: [
            PROTOCOL_LINE,
            {
              time,
              type: '',
              message: '',
              text: '',
              variables: ['Z_JOB', '12345678', '', ''],
              blank:
                'the line names no message (no message class or type), as SAP answers it',
            },
          ],
        },
      ]);
      assert.deepEqual(summary.absent, [
        { name: 'ZGONE', count: '00000001', why: 'no such job' },
      ]);
      assert.deepEqual(summary.by_route, [
        { route: 'rfc', gave: 'the jobs (BAPI_XBP_JOB_SELECT)', jobs: 1 },
        LOGS_BY_RFC(1),
      ]);
      assert.equal(summary.language, undefined);
      assert.deepEqual(modulesOf(rfc), [
        'BAPI_XBP_JOB_SELECT',
        'BAPI_XBP_JOB_SELECT',
        'BAPI_XBP_JOB_JOBLOG_READ',
      ]);
      assert.deepEqual(rfc.calls[2]?.parameters, {
        ...USER,
        JOBNAME: 'Z_JOB',
        JOBCOUNT: '12345678',
        PROT_NEW: 'X',
      });
    });

    it('route rfc: without the SQL read and without BAPI_XBP_JOB_SELECT, log of named jobs reads each log and names the header unread, first, with why and how', async () => {
      const server = new WorkaroundServer(set, undefined, '', undefined);
      const rfc = fakeRfc(
        ['BAPI_XBP_JOB_JOBLOG_READ'],
        (_module, parameters) => ({
          outputs:
            parameters.JOBNAME === 'Z_JOB'
              ? { ...OK, JOB_PROTOCOL_NEW: [PROTOCOL] }
              : SAP_SAYS('XM', '033', 'Job ZGONE 00000001 does not exist'),
        }),
      );
      const { summary, data } = await jobsRun(
        {
          action: 'log',
          jobs: [
            { name: 'Z_JOB', count: '12345678' },
            { name: 'ZGONE', count: '00000001' },
          ],
        },
        server,
        { rfc },
      );
      const refusedLog =
        'BAPI_XBP_JOB_JOBLOG_READ: Job ZGONE 00000001 does not exist (XM/033)';
      assert.deepEqual(data, [
        { name: 'Z_JOB', count: '12345678', log: [PROTOCOL_LINE] },
        { name: 'ZGONE', count: '00000001', log_unread: refusedLog },
      ]);
      const unread = objectsOf(summary.unread);
      assert.equal(
        unread[0]?.what,
        'the status, start, end, scheduling user and client',
      );
      assert.deepEqual(unread[0]?.jobs, ['Z_JOB 12345678', 'ZGONE 00000001']);
      assert.ok(
        String(unread[0]?.why).includes(NOT_ALLOWED('BAPI_XBP_JOB_SELECT')),
        String(unread[0]?.why),
      );
      assert.equal(
        unread[0]?.how,
        `start the server with --enable-data-tools, or ${HOW_ALLOW('BAPI_XBP_JOB_SELECT')}`,
      );
      assert.deepEqual(unread[1], {
        what: 'the log',
        jobs: ['ZGONE 00000001'],
        why: refusedLog,
      });
      assert.equal(summary.statuses, undefined);
      assert.deepEqual(summary.by_route, [LOGS_BY_RFC(1)]);
    });

    it('a selection SAP answers with no job is no job; one asked for by name and count is absent', async () => {
      const server = new WorkaroundServer(set, undefined, '', undefined);
      const rfc = fakeRfc(['BAPI_XBP_JOB_SELECT'], () => ({
        outputs: {
          ...SAP_SAYS('XM', '001', 'No jobs found'),
          SELECTED_JOBS: [],
          JOB_HEAD: [],
        },
      }));
      const listed = await jobsRun(
        { action: 'list', jobs: [{ name: 'ZGONE', count: '00000001' }] },
        server,
        { rfc },
      );
      assert.deepEqual(listed.data, []);
      assert.deepEqual(listed.summary.absent, [
        { name: 'ZGONE', count: '00000001', why: 'no such job' },
      ]);
    });

    it('XM/028 with BAPI_XMI_LOGON and BAPI_XMI_LOGOFF allowed: where TBTCO is refused the run logs on to XBP 3.0 once, repeats the call, and logs off at its end', async () => {
      const server = new WorkaroundServer(set, undefined, '', undefined);
      let loggedOn = false;
      const rfc = fakeRfc([...XBP_ALL, ...LOGONS], (module) => {
        if (module === 'BAPI_XMI_LOGON') {
          loggedOn = true;
          return { outputs: { ...OK, SESSIONID: 'S1' } };
        }
        if (module === 'BAPI_XMI_LOGOFF') return { outputs: OK };
        return { outputs: loggedOn ? { ...OK, STATUS: 'F' } : NOT_LOGGED_ON };
      });
      const jobs = [
        { name: 'Z_JOB', count: '12345678' },
        { name: 'Z_TWO', count: '00000002' },
      ];
      const { summary, data } = await jobsRun(
        { action: 'status', jobs },
        server,
        { rfc },
      );
      assert.deepEqual(summary, {
        action: 'status',
        jobs: 2,
        statuses: { finished: 2 },
        routes: ['rfc-read'],
        by_route: [
          {
            route: 'rfc-read',
            gave: 'the status (BAPI_XBP_JOB_STATUS_GET)',
            jobs: 2,
          },
        ],
        logon:
          'logged on to XBP 3.0 (BAPI_XMI_LOGON) and off (BAPI_XMI_LOGOFF)',
      });
      assert.deepEqual(
        data,
        jobs.map((job) => ({ ...job, status: 'finished' })),
      );
      assert.deepEqual(modulesOf(rfc), [
        'BAPI_XBP_JOB_STATUS_GET',
        'BAPI_XMI_LOGON',
        'BAPI_XBP_JOB_STATUS_GET',
        'BAPI_XBP_JOB_STATUS_GET',
        'BAPI_XMI_LOGOFF',
      ]);
      assert.deepEqual(rfc.calls[1]?.parameters, {
        EXTCOMPANY: 'MCP-ABAP-ADT',
        EXTPRODUCT: 'MCP-ABAP-ADT',
        INTERFACE: 'XBP',
        VERSION: '3.0',
      });
      assert.deepEqual(rfc.calls[4]?.parameters, { INTERFACE: 'XBP' });
    });

    it('XM/028 after a logon SAP took: the words say the run logged on and SAP still answers XM/028, naming no module to allow', async () => {
      const server = new WorkaroundServer(set, undefined, '', undefined);
      const rfc = fakeRfc([...XBP_ALL, ...LOGONS], (module) => ({
        outputs:
          module === 'BAPI_XMI_LOGON' || module === 'BAPI_XMI_LOGOFF'
            ? OK
            : NOT_LOGGED_ON,
      }));
      const { summary } = await jobsRun(
        { action: 'status', jobs: [{ name: 'Z_JOB', count: '12345678' }] },
        server,
        { rfc },
      );
      const [entry] = objectsOf(summary.unread);
      assert.equal(entry?.what, 'the status');
      assert.ok(
        String(entry?.why).endsWith(
          'the run logged on to XBP 3.0 (BAPI_XMI_LOGON), and SAP still answers that it is not logged on',
        ),
        String(entry?.why),
      );
      assert.ok(!String(entry?.why).includes('allow list'), String(entry?.why));
      assert.equal(entry?.how, undefined);
      assert.equal(
        summary.logon,
        'logged on to XBP 3.0 (BAPI_XMI_LOGON) and off (BAPI_XMI_LOGOFF)',
      );
    });

    it('XM/028: the logoff also follows a failed step', async () => {
      const server = new WorkaroundServer(set, undefined, '', undefined);
      let loggedOn = false;
      const rfc = fakeRfc([...XBP_ALL, ...LOGONS], (module) => {
        if (module === 'BAPI_XMI_LOGON') {
          loggedOn = true;
          return { outputs: OK };
        }
        if (module === 'BAPI_XMI_LOGOFF') return { outputs: OK };
        return {
          outputs: loggedOn
            ? SAP_SAYS('XM', '033', 'Job Z_JOB 12345678 does not exist')
            : NOT_LOGGED_ON,
        };
      });
      await assert.rejects(
        runScript(
          code(),
          { action: 'read', name: 'Z_JOB', count: '12345678' },
          server,
          undefined,
          { rfc },
        ),
        (error: Error) =>
          error.message.includes('(XM/033)') &&
          error.message.includes(
            'logged on to XBP 3.0 (BAPI_XMI_LOGON) and off (BAPI_XMI_LOGOFF)',
          ),
      );
      assert.deepEqual(modulesOf(rfc), [
        'BAPI_XBP_JOB_READ',
        'BAPI_XMI_LOGON',
        'BAPI_XBP_JOB_READ',
        'BAPI_XMI_LOGOFF',
      ]);
    });

    it('XM/028 without both logon modules allowed: list, log and status name first that reading jobs needs the XMI logon and the two modules, and log on nowhere; read is the error naming them; a refused logon is the error with its words', async () => {
      const server = new WorkaroundServer(set, undefined, '', undefined);
      const NEEDS =
        'the system has no default XBP logon: reading jobs over XBP needs the XMI logon, and BAPI_XMI_LOGON and BAPI_XMI_LOGOFF are not both on the allow list for this run to log on and off';
      const HOW_XMI =
        "BAPI_XMI_LOGON and BAPI_XMI_LOGOFF on the RFC destination's allow list: the system has no default XBP logon, and the run logs on to XBP 3.0 for its reads and off at its end";
      for (const allowed of [XBP_ALL, [...XBP_ALL, 'BAPI_XMI_LOGON']]) {
        const listed = fakeRfc(allowed, () => ({ outputs: NOT_LOGGED_ON }));
        const list = await jobsRun({ action: 'list', name: 'Z*' }, server, {
          rfc: listed,
        });
        assert.deepEqual(list.data, []);
        const [jobsUnread] = objectsOf(list.summary.unread);
        assert.equal(jobsUnread?.what, 'the jobs');
        assert.ok(String(jobsUnread?.why).includes('(XM/028)'));
        assert.ok(String(jobsUnread?.why).includes(NEEDS));
        assert.equal(jobsUnread?.how, HOW_XMI);
        assert.deepEqual(modulesOf(listed), ['BAPI_XBP_JOB_SELECT']);

        const logged = fakeRfc(allowed, () => ({ outputs: NOT_LOGGED_ON }));
        const log = await jobsRun(
          { action: 'log', jobs: [{ name: 'Z_JOB', count: '12345678' }] },
          server,
          { rfc: logged },
        );
        assert.equal(objectsOf(log.summary.unread)[0]?.what, 'the jobs');
        assert.deepEqual(modulesOf(logged), ['BAPI_XBP_JOB_SELECT']);

        const statused = fakeRfc(allowed, () => ({ outputs: NOT_LOGGED_ON }));
        const status = await jobsRun(
          { action: 'status', jobs: [{ name: 'Z_JOB', count: '12345678' }] },
          server,
          { rfc: statused },
        );
        assert.deepEqual(status.data, []);
        const [statusUnread] = objectsOf(status.summary.unread);
        assert.equal(statusUnread?.what, 'the status');
        assert.deepEqual(statusUnread?.jobs, ['Z_JOB 12345678']);
        assert.ok(String(statusUnread?.why).includes(NEEDS));
        assert.equal(statusUnread?.how, HOW_XMI);
        assert.equal(status.summary.logon, undefined);
        assert.deepEqual(modulesOf(statused), ['BAPI_XBP_JOB_STATUS_GET']);
      }
      const without = fakeRfc(XBP_ALL, () => ({ outputs: NOT_LOGGED_ON }));
      await assert.rejects(
        runScript(
          code(),
          { action: 'read', name: 'Z_JOB', count: '12345678' },
          server,
          undefined,
          { rfc: without },
        ),
        (error: Error) =>
          error.message.includes('(XM/028)') && error.message.includes(NEEDS),
      );
      assert.deepEqual(modulesOf(without), ['BAPI_XBP_JOB_READ']);
      const refusedLogon = fakeRfc([...XBP_ALL, ...LOGONS], (module) => ({
        outputs:
          module === 'BAPI_XMI_LOGON'
            ? SAP_SAYS('XM', '014', 'No authorization for XMI logon')
            : NOT_LOGGED_ON,
      }));
      await assert.rejects(
        runScript(
          code(),
          { action: 'read', name: 'Z_JOB', count: '12345678' },
          server,
          undefined,
          { rfc: refusedLogon },
        ),
        (error: Error) =>
          error.message.includes(
            'BAPI_XMI_LOGON refused it: No authorization for XMI logon (XM/014)',
          ) && error.message.includes('nothing was done'),
      );
      assert.deepEqual(modulesOf(refusedLogon), [
        'BAPI_XBP_JOB_READ',
        'BAPI_XMI_LOGON',
      ]);
    });

    // ---- RFC_READ_TABLE, where the server serves no SQL read ----

    /** The widths RFC_READ_TABLE gives each field this script reads (DD03L-LENG, as DD03L holds them). */
    const WIDTHS: Readonly<Record<string, number>> = {
      JOBNAME: 32,
      JOBCOUNT: 8,
      STATUS: 1,
      STRTDATE: 8,
      STRTTIME: 6,
      ENDDATE: 8,
      ENDTIME: 6,
      SDLUNAME: 12,
      AUTHCKMAN: 3,
      JOBLOG: 20,
      LINENUMBER: 10,
      ENTERDATE: 8,
      ENTERTIME: 6,
      MSGID: 20,
      MSGNO: 3,
      MSGTYPE: 1,
      MSGV1: 50,
      MSGV2: 50,
      MSGV3: 50,
      MSGV4: 50,
      ARBGB: 20,
      MSGNR: 3,
      TEXT: 73,
    };

    /**
     * RFC_READ_TABLE over `byTable`: each row cut into the fields asked for
     * at their widths, as SAP answers DATA (its trailing blanks dropped) and
     * FIELDS; every row of the table, whatever the condition, which the
     * cases assert on instead. Another module answers `other`.
     */
    function readTable(
      byTable: Readonly<Record<string, JsonObject[]>>,
      other: FakeRfc['answer'] = () => ({ outputs: {} }),
    ): FakeRfc['answer'] {
      return (module, parameters) => {
        if (module !== 'RFC_READ_TABLE') return other(module, parameters);
        const table = String(parameters.QUERY_TABLE);
        const asked = objectsOf(parameters.FIELDS).map((each) =>
          String(each.FIELDNAME),
        );
        const fields: JsonObject[] = [];
        let offset = 0;
        for (const name of asked) {
          const width = WIDTHS[name] ?? 0;
          fields.push({
            FIELDNAME: name,
            OFFSET: String(offset).padStart(6, '0'),
            LENGTH: String(width).padStart(6, '0'),
          });
          offset += width;
        }
        const data = (byTable[table] ?? []).map((row) => ({
          WA: asked
            .map((name) => {
              const value = row[name];
              const text = value === undefined ? '' : String(value);
              return name === 'LINENUMBER'
                ? text.padStart(WIDTHS[name] ?? 0)
                : text.padEnd(WIDTHS[name] ?? 0);
            })
            .join('')
            .trimEnd(),
        }));
        return { outputs: { FIELDS: fields, DATA: data } };
      };
    }

    /** A server whose SQL read is not served: the tool is not among the run's tools, as an MCP client says it. */
    class UnservedSqlServer extends WorkaroundServer {
      constructor(
        set: SetName,
        private readonly words: (tool: string) => string,
      ) {
        super(set, undefined, '', undefined);
      }

      override async answer(name: string, args: JsonValue): Promise<McpResult> {
        if (name !== SQL_TOOL[this.setName]) return super.answer(name, args);
        this.statements.push(field(args, 'sql_query') ?? '');
        return refused(this.words(name));
      }
    }
    const TOOL_NOT_FOUND = (tool: string) =>
      `MCP error -32602: Tool ${tool} not found`;
    const NO_DATA_PREVIEW = () =>
      JSON.stringify({
        message:
          'Request failed with status 404: POST /sap/bc/adt/datapreview/freestyle?rowNumber=2',
        origin: 'connection',
        status: 404,
        request: {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2',
        },
      });

    /** The calls of RFC_READ_TABLE `rfc` took, each its table, fields and condition lines. */
    function tableReads(
      rfc: FakeRfc,
    ): { table: string; fields: string[]; lines: string[] }[] {
      return rfc.calls
        .filter((call) => call.module === 'RFC_READ_TABLE')
        .map((call) => ({
          table: String(call.parameters.QUERY_TABLE),
          fields: objectsOf(call.parameters.FIELDS).map((each) =>
            String(each.FIELDNAME),
          ),
          lines: objectsOf(call.parameters.OPTIONS).map((each) =>
            String(each.TEXT),
          ),
        }));
    }

    it('route rfc-table: where the server serves no SQL read, log reads TBTCO, the job log table and T100 with RFC_READ_TABLE, one table per call, its condition in lines of at most 72, a literal whole on one; the answer as by SQL', async () => {
      for (const words of [TOOL_NOT_FOUND, NO_DATA_PREVIEW]) {
        const server = new UnservedSqlServer(set, words);
        const rfc = fakeRfc(
          ['RFC_READ_TABLE', ...XBP_ALL],
          readTable({
            TBTCO: [IN_TABLE],
            TBTCJOBLOG9: STORED,
            T100: T100,
          }),
        );
        const { summary, data } = await jobsRun(
          {
            action: 'log',
            name: 'ZBENCH*',
            from: '2026-12-01',
            to: '2026-12-31',
            user: 'DEV',
            status: 'FA',
          },
          server,
          { rfc },
        );
        assert.deepEqual(data, [IN_TABLE_ANSWERED]);
        assert.deepEqual(summary, {
          action: 'log',
          jobs: 1,
          statuses: { finished: 1 },
          lines: 4,
          language: 'E',
          routes: ['rfc-table'],
          by_route: [
            { route: 'rfc-table', gave: 'the jobs (TBTCO)', jobs: 1 },
            {
              route: 'rfc-table',
              gave: 'the logs (TBTCJOBLOG<n>, texts from T100)',
              jobs: 1,
            },
          ],
        });
        const reads = tableReads(rfc);
        assert.deepEqual(
          reads.map((read) => read.table),
          ['TBTCO', 'TBTCJOBLOG9', 'T100'],
        );
        assert.deepEqual(reads[0]?.fields, [
          'JOBNAME',
          'JOBCOUNT',
          'STATUS',
          'STRTDATE',
          'STRTTIME',
          'ENDDATE',
          'ENDTIME',
          'SDLUNAME',
          'AUTHCKMAN',
          'JOBLOG',
        ]);
        for (const read of reads) {
          assert.ok(
            read.fields.reduce((sum, name) => sum + (WIDTHS[name] ?? 0), 0) <=
              512,
            read.table,
          );
          for (const line of read.lines) assert.ok(line.length <= 72, line);
          for (const line of read.lines) {
            assert.equal(
              line.split("'").length % 2,
              1,
              `a literal split: ${line}`,
            );
          }
        }
        assert.ok((reads[0]?.lines.length ?? 0) > 1);
        assert.equal(
          reads[0]?.lines.join(' '),
          "jobname LIKE 'ZBENCH%' AND strtdate >= '20261201' AND strtdate <= '20261231' AND sdluname = 'DEV' AND status IN ( 'F', 'A' )",
        );
        assert.equal(
          reads[1]?.lines.join(' '),
          "( jobname = 'ZBENCH_BTCTEST' AND jobcount = '21594500' )",
        );
        assert.ok(
          reads[2]?.lines.join(' ').startsWith("sprsl = 'E' AND ("),
          reads[2]?.lines.join(' '),
        );
        assert.deepEqual(modulesOf(rfc), [
          'RFC_READ_TABLE',
          'RFC_READ_TABLE',
          'RFC_READ_TABLE',
        ]);
      }
    });

    /**
     * RFC_READ_TABLE of a release whose message variables are 150 wide: a
     * job log row of more than 512, so the whole field list is refused
     * DATA_BUFFER_EXCEEDED, as the module raises it; each part answered in
     * its own order (every other part reversed), `dropped` left out of the
     * part of `droppedFrom`. Line numbers rendered right-aligned in 10, as
     * the module renders an INT4.
     */
    function wideRelease(
      byTable: Readonly<Record<string, JsonObject[]>>,
      dropped?: { field: string; line: number },
    ): FakeRfc['answer'] {
      const wide: Readonly<Record<string, number>> = {
        ...WIDTHS,
        MSGV1: 150,
        MSGV2: 150,
        MSGV3: 150,
        MSGV4: 150,
      };
      let part = 0;
      return (module, parameters) => {
        if (module !== 'RFC_READ_TABLE') return { outputs: OK };
        const table = String(parameters.QUERY_TABLE);
        const asked = objectsOf(parameters.FIELDS).map((each) =>
          String(each.FIELDNAME),
        );
        const width = asked.reduce((sum, name) => sum + (wide[name] ?? 0), 0);
        if (width > 512) {
          return {
            error: {
              message: `rfc_call_failed: the function module call failed: ID:AD Type:E Number:559 ${table}512`,
              reason: 'rfc_call_failed',
              key: 'DATA_BUFFER_EXCEEDED',
            },
          };
        }
        const fields: JsonObject[] = [];
        let offset = 0;
        for (const name of asked) {
          fields.push({
            FIELDNAME: name,
            OFFSET: String(offset).padStart(6, '0'),
            LENGTH: String(wide[name] ?? 0).padStart(6, '0'),
          });
          offset += wide[name] ?? 0;
        }
        part += 1;
        let rows = [...(byTable[table] ?? [])];
        if (part % 2 === 0) rows.reverse();
        if (dropped !== undefined && asked.includes(dropped.field)) {
          rows = rows.filter((row) => row.LINENUMBER !== dropped.line);
        }
        const data = rows.map((row) => ({
          WA: asked
            .map((name) => {
              const text = row[name] === undefined ? '' : String(row[name]);
              return name === 'LINENUMBER'
                ? text.padStart(wide[name] ?? 0)
                : text.padEnd(wide[name] ?? 0);
            })
            .join('')
            .trimEnd(),
        }));
        return { outputs: { FIELDS: fields, DATA: data } };
      };
    }

    it('route rfc-table: a row RFC_READ_TABLE refuses as wider than 512 is read in parts, each the row key and one field, joined on the key whatever order each part answers; line 1000 sorts after 999', async () => {
      const many = Array.from({ length: 1001 }, (_, at) => ({
        ...STORED_LINE,
        LINENUMBER: at + 1,
        MSGID: '00',
        MSGNO: '516',
        MSGV1: `v${at + 1}`,
        MSGV2: 'x',
      }));
      const rfc = fakeRfc(
        ['RFC_READ_TABLE'],
        wideRelease({
          TBTCO: [IN_TABLE],
          TBTCJOBLOG9: [...STORED, ...many.slice(4)],
          T100: T100,
        }),
      );
      const { summary, data } = await jobsRun(
        { action: 'log', name: 'ZBENCH_BTCTEST' },
        new UnservedSqlServer(set, TOOL_NOT_FOUND),
        { rfc },
      );
      const job = data[0];
      const log = objectsOf(job?.log);
      assert.equal(log.length, 1001);
      assert.deepEqual(log.slice(0, 4), LINES);
      assert.deepEqual(log[999], {
        time: '2026-12-21 21:59:46',
        type: 'S',
        message: '00/516',
        text: 'Job v1000 x started',
      });
      assert.equal(log[1000]?.text, 'Job v1001 x started');
      assert.equal(summary.unread, undefined, JSON.stringify(summary.unread));
      const reads = tableReads(rfc).filter(
        (read) => read.table === 'TBTCJOBLOG9',
      );
      // The whole list once, refused; then the key and one field per part.
      assert.equal(reads.length, 1 + 9);
      for (const read of reads.slice(1)) {
        assert.deepEqual(read.fields.slice(0, 3), [
          'JOBNAME',
          'JOBCOUNT',
          'LINENUMBER',
        ]);
        assert.equal(read.fields.length, 4);
      }
    });

    it('route rfc-table: a row one part of a split read lacks is left out and named, first, not answered half read', async () => {
      const rfc = fakeRfc(
        ['RFC_READ_TABLE'],
        wideRelease(
          { TBTCO: [IN_TABLE], TBTCJOBLOG9: STORED, T100: T100 },
          { field: 'MSGV1', line: 2 },
        ),
      );
      const { summary, data } = await jobsRun(
        { action: 'log', name: 'ZBENCH_BTCTEST' },
        new UnservedSqlServer(set, TOOL_NOT_FOUND),
        { rfc },
      );
      const log = objectsOf(data[0]?.log);
      assert.deepEqual(
        log.map((line) => line.message),
        ['00/516', 'BT/645', '00/517'],
      );
      const [entry] = objectsOf(summary.unread);
      assert.equal(entry?.what, 'part of the log lines or their texts');
      assert.equal(
        entry?.why,
        'the job logs (TBTCJOBLOG9): 1 row was missing from a part of the read, split for RFC_READ_TABLE, and was left out: the table changed between the parts',
      );
    });

    it('route rfc-table: the condition lines hold at most 72, a line of exactly 72 among them, and a literal with blanks stays whole on one line; joined they are the condition', async () => {
      let exactly = 0;
      for (let length = 1; length <= 32; length += 1) {
        const name = `Z JOB ${'X'.repeat(length)}`.slice(0, 32);
        const rfc = fakeRfc(['RFC_READ_TABLE'], readTable({ TBTCO: [] }));
        await jobsRun(
          {
            action: 'list',
            jobs: [
              { name, count: '12345678' },
              { name: 'ZOTHER', count: '00000001' },
            ],
            user: 'DEV',
          },
          new UnservedSqlServer(set, TOOL_NOT_FOUND),
          { rfc },
        );
        const [read] = tableReads(rfc);
        const lines = read?.lines ?? [];
        for (const line of lines) assert.ok(line.length <= 72, line);
        exactly += lines.filter((line) => line.length === 72).length;
        assert.ok(
          lines.some((line) => line.includes(`'${name}'`)),
          JSON.stringify(lines),
        );
        assert.equal(
          lines.join(' '),
          `( ( jobname = '${name}' AND jobcount = '12345678' ) OR ( jobname = 'ZOTHER' AND jobcount = '00000001' ) ) AND sdluname = 'DEV'`,
        );
      }
      assert.ok(exactly > 0, 'no line of exactly 72 was built');
    });

    it('route rfc-table: status reads TBTCO with RFC_READ_TABLE where no SQL read is served, the XBP module uncalled', async () => {
      const server = new UnservedSqlServer(set, TOOL_NOT_FOUND);
      const rfc = fakeRfc(
        ['RFC_READ_TABLE', ...XBP_ALL],
        readTable({ TBTCO: [{ ...JOB, STATUS: 'A' }] }),
      );
      const { summary, data } = await jobsRun(
        { action: 'status', jobs: [{ name: 'Z_JOB', count: '12345678' }] },
        server,
        { rfc },
      );
      assert.deepEqual(data, [
        { name: 'Z_JOB', count: '12345678', status: 'cancelled' },
      ]);
      assert.deepEqual(summary.by_route, [
        { route: 'rfc-table', gave: 'the status (TBTCO)', jobs: 1 },
      ]);
      assert.deepEqual(modulesOf(rfc), ['RFC_READ_TABLE']);
      assert.deepEqual(tableReads(rfc)[0]?.fields, [
        'JOBNAME',
        'JOBCOUNT',
        'STATUS',
      ]);
    });

    it('route rfc-table stands in only where no SQL read is served: a served read refused leaves RFC_READ_TABLE uncalled, the XBP route taking it', async () => {
      const server = new WorkaroundServer(set, undefined, '', undefined);
      const rfc = fakeRfc(
        ['RFC_READ_TABLE', ...XBP_ALL],
        readTable({}, (module) =>
          module === 'BAPI_XBP_JOB_SELECT'
            ? { outputs: { ...OK, JOB_HEAD: [SELECTED] } }
            : { outputs: OK },
        ),
      );
      const { summary } = await jobsRun(
        { action: 'list', name: 'Z*' },
        server,
        { rfc },
      );
      assert.deepEqual(summary.by_route, [
        { route: 'rfc', gave: 'the jobs (BAPI_XBP_JOB_SELECT)', jobs: 1 },
      ]);
      assert.ok(!modulesOf(rfc).includes('RFC_READ_TABLE'));
    });

    it('route rfc-table: RFC_READ_TABLE refused falls to the XBP route with its words; without it allowed, the jobs unread name it as the way', async () => {
      const server = new UnservedSqlServer(set, TOOL_NOT_FOUND);
      const rfc = fakeRfc(['RFC_READ_TABLE', ...XBP_ALL], (module) =>
        module === 'RFC_READ_TABLE'
          ? { error: { message: 'rfc_call_failed: TABLE_NOT_AVAILABLE' } }
          : { outputs: { ...OK, JOB_HEAD: [SELECTED] } },
      );
      const { summary } = await jobsRun(
        { action: 'list', name: 'Z*' },
        server,
        { rfc },
      );
      assert.deepEqual(summary.by_route, [
        { route: 'rfc', gave: 'the jobs (BAPI_XBP_JOB_SELECT)', jobs: 1 },
      ]);
      assert.deepEqual(modulesOf(rfc), [
        'RFC_READ_TABLE',
        'BAPI_XBP_JOB_SELECT',
      ]);

      const status = fakeRfc([], () => ({ outputs: {} }));
      const unread = await jobsRun(
        { action: 'status', jobs: [{ name: 'Z_JOB', count: '12345678' }] },
        new UnservedSqlServer(set, TOOL_NOT_FOUND),
        { rfc: status },
      );
      const [entry] = objectsOf(unread.summary.unread);
      assert.equal(entry?.what, 'the status');
      assert.ok(
        String(entry?.why).includes(
          `the server serves no SQL read (MCP error -32602: Tool ${SQL_TOOL[set]} not found), and RFC_READ_TABLE is not on the RFC destination's allow list`,
        ),
        String(entry?.why),
      );
      assert.equal(
        entry?.how,
        `RFC_READ_TABLE on the RFC destination's allow list, or ${HOW_ALLOW('BAPI_XBP_JOB_STATUS_GET')}`,
      );
      assert.deepEqual(status.calls, []);
    });

    it('route rfc-table: a log in TemSe goes over RFC, the XMI logon taken where both modules are allowed and ended at the run end', async () => {
      const server = new UnservedSqlServer(set, NO_DATA_PREVIEW);
      let loggedOn = false;
      const rfc = fakeRfc(
        ['RFC_READ_TABLE', ...XBP_ALL, ...LOGONS],
        readTable({ TBTCO: [{ ...JOB, JOBLOG: TEMSE_LOG }] }, (module) => {
          if (module === 'BAPI_XMI_LOGON') {
            loggedOn = true;
            return { outputs: OK };
          }
          if (module === 'BAPI_XMI_LOGOFF') return { outputs: OK };
          return {
            outputs: loggedOn
              ? { ...OK, JOB_PROTOCOL_NEW: [PROTOCOL] }
              : NOT_LOGGED_ON,
          };
        }),
      );
      const { summary, data } = await jobsRun(
        { action: 'log', jobs: [{ name: 'Z_JOB', count: '12345678' }] },
        server,
        { rfc },
      );
      assert.deepEqual(data, [{ ...ANSWERED, log: [PROTOCOL_LINE] }]);
      assert.deepEqual(summary.by_route, [
        { route: 'rfc-table', gave: 'the jobs (TBTCO)', jobs: 1 },
        LOGS_BY_RFC(1),
      ]);
      assert.equal(
        summary.logon,
        'logged on to XBP 3.0 (BAPI_XMI_LOGON) and off (BAPI_XMI_LOGOFF)',
      );
      assert.deepEqual(modulesOf(rfc), [
        'RFC_READ_TABLE',
        'BAPI_XBP_JOB_JOBLOG_READ',
        'BAPI_XMI_LOGON',
        'BAPI_XBP_JOB_JOBLOG_READ',
        'BAPI_XMI_LOGOFF',
      ]);
    });

    it('status: from TBTCO by the SQL read first, the XBP module uncalled; a job TBTCO lacks is absent; with the table read refused and no XBP module the status is unread, said first', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        '',
        tables({ tbtco: [JOB] }),
      );
      const rfc = fakeRfc(XBP_ALL, () => ({ outputs: { ...OK, STATUS: 'A' } }));
      const jobs = [
        { name: 'Z_JOB', count: '12345678' },
        { name: 'ZGONE', count: '00000001' },
      ];
      const { summary, data } = await jobsRun(
        { action: 'status', jobs },
        server,
        { rfc },
      );
      assert.deepEqual(data, [
        { name: 'Z_JOB', count: '12345678', status: 'finished' },
      ]);
      assert.deepEqual(summary, {
        action: 'status',
        jobs: 1,
        statuses: { finished: 1 },
        absent: [{ name: 'ZGONE', count: '00000001', why: 'no such job' }],
        routes: ['sql'],
        by_route: [{ route: 'sql', gave: 'the status (TBTCO)', jobs: 1 }],
      });
      assert.deepEqual(rfc.calls, []);
      const read = server.statements[0] ?? '';
      assert.ok(read.includes('FROM tbtco'), read);
      assert.ok(
        read.includes("( jobname = 'ZGONE' AND jobcount = '00000001' )"),
        read,
      );

      const refused = new WorkaroundServer(set, undefined, '', undefined);
      const unread = await jobsRun(
        { action: 'status', jobs: [{ name: 'Z_JOB', count: '12345678' }] },
        refused,
      );
      assert.deepEqual(unread.data, []);
      const [entry] = objectsOf(unread.summary.unread);
      assert.equal(entry?.what, 'the status');
      assert.ok(
        String(entry?.why).includes(NO_RFC('BAPI_XBP_JOB_STATUS_GET')),
        String(entry?.why),
      );
      assert.equal(
        entry?.how,
        `start the server with --enable-data-tools, or ${HOW_NO_RFC('BAPI_XBP_JOB_STATUS_GET')}`,
      );
    });

    it('read answers the header and the steps as SAP gives them, their empty fields left out', async () => {
      const server = new WorkaroundServer(set, undefined, '', () => []);
      const rfc = fakeRfc(XBP_ALL, () => ({
        outputs: {
          ...OK,
          JOBHEAD: {
            JOBNAME: 'Z_JOB  ',
            JOBCOUNT: '12345678',
            STATUS: 'F',
            JOBCLASS: '',
            PRDMINS: 0,
            AUTHCKMAN: '000',
          },
          STEPS: [{ PROGRAM: 'BTCTEST', PARAMETER: '', AUTHCKNAM: 'DEV' }],
        },
      }));
      assert.deepEqual(
        await jobsRun(
          { action: 'read', name: 'Z_JOB', count: '12345678' },
          server,
          { rfc },
        ),
        {
          summary: {
            action: 'read',
            job: { name: 'Z_JOB', count: '12345678' },
            steps: 1,
            routes: ['rfc-read'],
            by_route: [
              {
                route: 'rfc-read',
                gave: 'the header and the steps (BAPI_XBP_JOB_READ)',
              },
            ],
          },
          data: [
            {
              name: 'Z_JOB',
              count: '12345678',
              header: {
                JOBNAME: 'Z_JOB',
                JOBCOUNT: '12345678',
                STATUS: 'F',
                AUTHCKMAN: '000',
              },
              steps: [{ PROGRAM: 'BTCTEST', AUTHCKNAM: 'DEV' }],
            },
          ],
        },
      );
      assert.deepEqual(rfc.calls[0]?.parameters, {
        ...USER,
        JOBNAME: 'Z_JOB',
        JOBCOUNT: '12345678',
      });
    });

    it('spool reads the plain list of one step', async () => {
      const server = new WorkaroundServer(set, undefined, '', () => []);
      const rfc = fakeRfc(XBP_ALL, () => ({
        outputs: {
          ...OK,
          SPOOL_LIST_PLAIN: [{ LINE: 'first   ' }, { LINE: 'second' }],
        },
      }));
      const { summary, data } = await jobsRun(
        {
          action: 'spool',
          name: 'Z_JOB',
          count: '12345678',
          step: 1,
          first_page: 2,
        },
        server,
        { rfc },
      );
      assert.deepEqual(data, [
        {
          name: 'Z_JOB',
          count: '12345678',
          step: 1,
          lines: ['first', 'second'],
        },
      ]);
      assert.deepEqual(summary, {
        action: 'spool',
        job: { name: 'Z_JOB', count: '12345678' },
        step: 1,
        lines: 2,
        routes: ['rfc-read'],
        by_route: [
          {
            route: 'rfc-read',
            gave: 'the spool list (BAPI_XBP_JOB_SPOOLLIST_READ_20)',
          },
        ],
      });
      assert.deepEqual(rfc.calls[0]?.parameters, {
        ...USER,
        JOBNAME: 'Z_JOB',
        JOBCOUNT: '12345678',
        STEP_NUMBER: 1,
        PLAIN: 'X',
        FIRST_PAGE: 2,
      });
    });

    it('a writing action runs on an ro server (mcp.writes false): job control is bound by the allow list, not the set', async () => {
      const writing: [JsonObject, string][] = [
        [
          { action: 'create', name: 'ZBENCH_XBP', program: 'BTCTEST' },
          'BAPI_XBP_JOB_OPEN',
        ],
        [
          { action: 'start', name: 'Z_JOB', count: '12345678', when: 'asap' },
          'BAPI_XBP_JOB_START_ASAP',
        ],
        [
          { action: 'abort', name: 'Z_JOB', count: '12345678' },
          'BAPI_XBP_JOB_ABORT',
        ],
        [
          { action: 'deschedule', name: 'Z_JOB', count: '12345678' },
          'BAPI_XBP_DESCHEDULE_JOB',
        ],
        [
          { action: 'delete', name: 'Z_JOB', count: '12345678' },
          'BAPI_XBP_JOB_DELETE',
        ],
        [
          { action: 'copy', name: 'Z_JOB', count: '12345678' },
          'BAPI_XBP_JOB_COPY',
        ],
      ];
      for (const [args, first] of writing) {
        const server = new WorkaroundServer(set, undefined, '', () => []);
        const rfc = fakeRfc(XBP_ALL, (module) => ({
          outputs:
            module === 'BAPI_XBP_JOB_OPEN'
              ? { ...OK, JOBCOUNT: '22000001' }
              : module === 'BAPI_XBP_JOB_ADD_ABAP_STEP'
                ? { ...OK, STEP_NUMBER: 1 }
                : module === 'BAPI_XBP_JOB_COPY'
                  ? { ...OK, TARGET_JOBCOUNT: '22000002' }
                  : OK,
        }));
        const { summary, data } = await jobsRun(args, server, {
          rfc,
          writes: false,
        });
        assert.equal(summary.action, args.action);
        assert.equal(objectsOf(summary.by_route)[0]?.route, 'rfc-write');
        assert.equal(typeof summary.done, 'string');
        assert.deepEqual(data, []);
        assert.equal(modulesOf(rfc)[0], first);
      }
    });

    it('without RFC an action other than list and log says what it lacks, and calls nothing', async () => {
      for (const args of [
        { action: 'read', name: 'Z_JOB', count: '12345678' },
        { action: 'delete', name: 'Z_JOB', count: '12345678' },
      ] as JsonObject[]) {
        const server = new WorkaroundServer(set, undefined, '', () => [JOB]);
        await assert.rejects(
          runScript(code(), args, server, undefined, { writes: true }),
          (error: Error) =>
            error.message.includes('over RFC') &&
            error.message.includes(`${String(args.action)} has no other way`),
        );
        assert.deepEqual(server.calls, []);
      }
    });

    it('create opens the job, adds its ABAP step and closes it, in order, as asked', async () => {
      const server = new WorkaroundServer(set, undefined, '', () => []);
      const rfc = fakeRfc(XBP_ALL, (module) => ({
        outputs:
          module === 'BAPI_XBP_JOB_OPEN'
            ? { ...OK, JOBCOUNT: '22000001' }
            : module === 'BAPI_XBP_JOB_ADD_ABAP_STEP'
              ? { ...OK, STEP_NUMBER: 1 }
              : OK,
      }));
      assert.deepEqual(
        await jobsRun(
          {
            action: 'create',
            name: 'ZBENCH_XBP_1',
            program: 'btctest',
            variant: 'v1',
            user: 'dev',
            language: 'e',
            job_class: 'C',
            target_server: 'host_NPL_00',
          },
          server,
          { rfc, writes: true },
        ),
        {
          summary: {
            action: 'create',
            job: { name: 'ZBENCH_XBP_1', count: '22000001' },
            step: 1,
            done: 'created, scheduled: it runs once started',
            routes: ['rfc-write'],
            by_route: [
              {
                route: 'rfc-write',
                gave: 'the job created (BAPI_XBP_JOB_OPEN, BAPI_XBP_JOB_ADD_ABAP_STEP, BAPI_XBP_JOB_CLOSE)',
              },
            ],
          },
          data: [],
        },
      );
      const job = { JOBNAME: 'ZBENCH_XBP_1', JOBCOUNT: '22000001' };
      assert.deepEqual(rfc.calls, [
        {
          module: 'BAPI_XBP_JOB_OPEN',
          parameters: { ...USER, JOBNAME: 'ZBENCH_XBP_1', JOBCLASS: 'C' },
        },
        {
          module: 'BAPI_XBP_JOB_ADD_ABAP_STEP',
          parameters: {
            ...USER,
            ...job,
            ABAP_PROGRAM_NAME: 'BTCTEST',
            ABAP_VARIANT_NAME: 'V1',
            SAP_USER_NAME: 'DEV',
            LANGUAGE: 'E',
          },
        },
        {
          module: 'BAPI_XBP_JOB_CLOSE',
          parameters: { ...USER, ...job, TARGET_SERVER: 'host_NPL_00' },
        },
      ]);
    });

    it('create: a refused step deletes the job half made and says so; without the delete allowed it says the job is left', async () => {
      const refusing = (modules: string[]) =>
        fakeRfc(modules, (module) => ({
          outputs:
            module === 'BAPI_XBP_JOB_OPEN'
              ? { ...OK, JOBCOUNT: '22000001' }
              : module === 'BAPI_XBP_JOB_ADD_ABAP_STEP'
                ? SAP_SAYS('XM', '045', 'Program ZNONE does not exist')
                : OK,
        }));
      const args = { action: 'create', name: 'ZBENCH_XBP_1', program: 'ZNONE' };
      const server = new WorkaroundServer(set, undefined, '', () => []);
      const deleting = refusing(XBP_ALL);
      await assert.rejects(
        runScript(code(), args, server, undefined, {
          rfc: deleting,
          writes: true,
        }),
        (error: Error) =>
          error.message.endsWith(
            ': BAPI_XBP_JOB_ADD_ABAP_STEP: Program ZNONE does not exist (XM/045); the job ZBENCH_XBP_1 22000001 it opened was deleted again',
          ),
      );
      assert.deepEqual(modulesOf(deleting), [
        'BAPI_XBP_JOB_OPEN',
        'BAPI_XBP_JOB_ADD_ABAP_STEP',
        'BAPI_XBP_JOB_DELETE',
      ]);
      assert.deepEqual(deleting.calls[2]?.parameters, {
        ...USER,
        JOBNAME: 'ZBENCH_XBP_1',
        JOBCOUNT: '22000001',
      });
      const left = refusing(
        XBP_ALL.filter((module) => module !== 'BAPI_XBP_JOB_DELETE'),
      );
      await assert.rejects(
        runScript(code(), args, server, undefined, { rfc: left, writes: true }),
        (error: Error) =>
          error.message.includes('it opened is left') &&
          error.message.includes(
            'BAPI_XBP_JOB_DELETE is not on the allow list',
          ),
      );
      assert.deepEqual(modulesOf(left), [
        'BAPI_XBP_JOB_OPEN',
        'BAPI_XBP_JOB_ADD_ABAP_STEP',
      ]);
    });

    it('start, abort, deschedule, delete and copy call their module with the job; SAP refusing fails the run with its message', async () => {
      const cases: ReadonlyArray<
        readonly [JsonObject, string, JsonObject, string]
      > = [
        [
          { action: 'start', when: 'immediately' },
          'BAPI_XBP_JOB_START_IMMEDIATELY',
          { TARGET_SERVER: '' },
          'started at once',
        ],
        [
          { action: 'start', when: 'asap', target_server: 'host_NPL_00' },
          'BAPI_XBP_JOB_START_ASAP',
          { TARGET_SERVER: 'host_NPL_00' },
          'started as soon as possible',
        ],
        [{ action: 'abort' }, 'BAPI_XBP_JOB_ABORT', {}, 'cancelled'],
        [
          { action: 'deschedule' },
          'BAPI_XBP_DESCHEDULE_JOB',
          {},
          'descheduled: released no more, it waits as scheduled',
        ],
        [
          { action: 'delete' },
          'BAPI_XBP_JOB_DELETE',
          {},
          'deleted, with its log',
        ],
      ];
      const job = { name: 'Z_JOB', count: '12345678' };
      for (const [extra, module, parameters, done] of cases) {
        const server = new WorkaroundServer(set, undefined, '', () => []);
        const rfc = fakeRfc(XBP_ALL, () => ({ outputs: OK }));
        assert.deepEqual(
          await jobsRun({ ...job, ...extra }, server, { rfc, writes: true }),
          {
            summary: {
              action: extra.action,
              job,
              done,
              routes: ['rfc-write'],
              by_route: [
                { route: 'rfc-write', gave: `the job ${done} (${module})` },
              ],
            },
            data: [],
          },
        );
        assert.deepEqual(rfc.calls, [
          {
            module,
            parameters: {
              ...USER,
              JOBNAME: 'Z_JOB',
              JOBCOUNT: '12345678',
              ...parameters,
            },
          },
        ]);
      }
      const server = new WorkaroundServer(set, undefined, '', () => []);
      const copying = fakeRfc(XBP_ALL, () => ({
        outputs: { ...OK, TARGET_JOBCOUNT: '22000002' },
      }));
      assert.deepEqual(
        await jobsRun(
          { ...job, action: 'copy', target_name: 'ZBENCH_COPY', step: 1 },
          server,
          { rfc: copying, writes: true },
        ),
        {
          summary: {
            action: 'copy',
            job,
            copy: { name: 'ZBENCH_COPY', count: '22000002' },
            done: 'copied as job ZBENCH_COPY 22000002, scheduled',
            routes: ['rfc-write'],
            by_route: [
              { route: 'rfc-write', gave: 'the copy (BAPI_XBP_JOB_COPY)' },
            ],
          },
          data: [],
        },
      );
      assert.deepEqual(copying.calls[0]?.parameters, {
        ...USER,
        SOURCE_JOBNAME: 'Z_JOB',
        SOURCE_JOBCOUNT: '12345678',
        TARGET_JOBNAME: 'ZBENCH_COPY',
        STEP_NUMBER: 1,
      });
      const refusing = fakeRfc(XBP_ALL, () => ({
        outputs: SAP_SAYS('XM', '055', 'Job Z_JOB is not active'),
      }));
      await assert.rejects(
        runScript(code(), { ...job, action: 'abort' }, server, undefined, {
          rfc: refusing,
          writes: true,
        }),
        (error: Error) =>
          error.message.endsWith(
            ': BAPI_XBP_JOB_ABORT: Job Z_JOB is not active (XM/055)',
          ),
      );
    });
  });
}

for (const set of SETS) {
  describe(`workaround/${set}/read-application-logs.js`, () => {
    const code = () => codeOf(set, 'read-application-logs');
    const HEADER = {
      LOGNUMBER: '00000000000000000042',
      OBJECT: 'ZOBJ',
      SUBOBJECT: 'SUB',
      EXTNUMBER: 'EXT;1',
      ALDATE: '20261214',
      ALTIME: '052036',
      ALUSER: 'DEV',
      ALTCODE: 'SE38',
      ALPROG: 'ZPROG',
      MSG_CNT_AL: '000002',
    };
    const LOG = {
      number: '00000000000000000042',
      object: 'ZOBJ',
      subobject: 'SUB',
      external_id: 'EXT;1',
      time: '2026-12-14 05:20:36',
      user: 'DEV',
      transaction: 'SE38',
      program: 'ZPROG',
    };

    it('with the SQL read: the headers from BALHDR, then all their messages with one BAPI call in the helper class, in their order', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        [
          'RAL:M00000000000000000042;000002;W;ZMSG;002;second',
          'RAL:M00000000000000000042;000001;E;ZMSG;001;first; with &',
          'RAL:END',
        ].join('\n'),
        () => [HEADER],
      );
      const answer = answerObject(
        await runStored(code(), { lognumbers: ['42'] }, server),
      );
      assert.deepEqual(
        { ...answer, class_name: undefined },
        {
          logs: [
            {
              ...LOG,
              message_count: 2,
              messages: [
                { type: 'E', message: 'ZMSG/001', text: 'first; with &' },
                { type: 'W', message: 'ZMSG/002', text: 'second' },
              ],
            },
          ],
          routes: ['sql', 'temporary-class'],
          class_name: undefined,
          deleted: true,
        },
      );
      assert.ok(
        server.statements[0]?.includes(
          "lognumber IN ( '00000000000000000042' )",
        ),
      );
      const source = server.sources[0] ?? '';
      assert.ok(
        source.includes(
          "APPEND VALUE #( lognumber = '00000000000000000042' ) TO keys.",
        ),
      );
      assert.ok(
        source.includes("CALL FUNCTION 'BAPI_APPLICATIONLOG_GETDETAIL'"),
      );
      assert.equal(source.includes('FROM balhdr'), false);
      shortLines(server);
    });

    it('without it: the helper class selects the headers itself', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        [
          'RAL:H00000000000000000042;20261214;052036;000001;DEV;ZOBJ;SUB;SE38;ZPROG;EXT;1',
          'RAL:M00000000000000000042;000001;I;ZMSG;003;only',
          'RAL:END',
        ].join('\n'),
        undefined,
      );
      const answer = answerObject(
        await runStored(
          code(),
          { object: 'zobj', subobject: 'S*', from: '2026-12-14' },
          server,
        ),
      );
      assert.deepEqual(answer.logs, [
        {
          ...LOG,
          message_count: 1,
          messages: [{ type: 'I', message: 'ZMSG/003', text: 'only' }],
        },
      ]);
      assert.deepEqual(answer.routes, ['temporary-class']);
      const source = server.sources[0] ?? '';
      for (const fragment of [
        'FROM balhdr',
        "object = 'ZOBJ'",
        "AND subobject LIKE 'S%'",
        "AND aldate >= '20261214'",
      ]) {
        assert.ok(source.includes(fragment), fragment);
      }
    });

    it('a BAPI refusal is answered beside the logs that came: a log whose messages did not come says so, one without messages does not', async () => {
      const headers = [
        HEADER,
        { ...HEADER, LOGNUMBER: '00000000000000000043' },
        {
          ...HEADER,
          LOGNUMBER: '00000000000000000044',
          MSG_CNT_AL: '000000',
        },
      ];
      const server = new WorkaroundServer(
        set,
        undefined,
        [
          'RAL:RS&/115 No logs found',
          'RAL:M00000000000000000042;000001;E;ZMSG;001;first',
          'RAL:M00000000000000000042;000002;E;ZMSG;001;second',
          'RAL:END',
        ].join('\n'),
        () => headers,
      );
      const answer = answerObject(
        await runStored(code(), { object: 'ZOBJ' }, server),
      );
      assert.equal(
        answer.detail_refused,
        'BAPI_APPLICATIONLOG_GETDETAIL refused: S&/115 No logs found',
      );
      assert.deepEqual(
        objectsOf(answer.logs as JsonValue).map((log) => [
          log.number,
          Array.isArray(log.messages) ? log.messages.length : undefined,
          log.unread,
        ]),
        [
          ['00000000000000000042', 2, undefined],
          [
            '00000000000000000043',
            0,
            'its header counts 2 messages, 0 were read',
          ],
          ['00000000000000000044', 0, undefined],
        ],
      );
      assert.equal(answer.deleted, true);
    });

    it('a log asked for by its number that is not there is missing, on both routes', async () => {
      const lognumbers = ['42', '7'];
      const missing = {
        number: '00000000000000000007',
        missing: 'no such application log',
      };
      const messages = [
        'RAL:M00000000000000000042;000001;E;ZMSG;001;first',
        'RAL:M00000000000000000042;000002;E;ZMSG;001;second',
        'RAL:END',
      ];
      const sql = new WorkaroundServer(
        set,
        undefined,
        messages.join('\n'),
        () => [HEADER],
      );
      const classRun = new WorkaroundServer(
        set,
        undefined,
        [
          'RAL:H00000000000000000042;20261214;052036;000002;DEV;ZOBJ;SUB;SE38;ZPROG;EXT;1',
          ...messages,
        ].join('\n'),
        undefined,
      );
      for (const server of [sql, classRun]) {
        const answer = answerObject(
          await runStored(code(), { lognumbers }, server),
        );
        const logs = objectsOf(answer.logs as JsonValue);
        assert.equal(logs.length, 2);
        assert.equal(logs[0]?.number, '00000000000000000042');
        assert.deepEqual(logs[1], missing);
      }
      assert.ok(
        sql.statements[0]?.includes(
          "lognumber IN ( '00000000000000000042', '00000000000000000007' )",
        ),
        sql.statements[0],
      );
      const none = new WorkaroundServer(set, undefined, '', () => []);
      const gone = answerObject(
        await runStored(code(), { lognumbers: ['7'], object: 'ZOBJ' }, none),
      );
      assert.deepEqual(gone.logs, [
        {
          ...missing,
          missing: 'no such application log that meets the other conditions',
        },
      ]);
      assert.deepEqual(classSteps(none), []);
    });

    it('a _ and a % of a pattern are themselves, in SQL and where the helper class selects, before any message is read', async () => {
      const args = { object: 'ZOBJ', subobject: 'A_B*', external_id: '5%#*' };
      const sql = new WorkaroundServer(set, undefined, '', () => []);
      await runStored(code(), args, sql);
      const classRun = new WorkaroundServer(
        set,
        undefined,
        'RAL:END',
        undefined,
      );
      await runStored(code(), args, classRun);
      for (const text of [sql.statements[0] ?? '', classRun.sources[0] ?? '']) {
        assert.ok(text.includes("subobject LIKE 'A#_B%' ESCAPE '#'"), text);
        assert.ok(text.includes("extnumber LIKE '5#%##%' ESCAPE '#'"), text);
      }
    });

    it('no log found by SQL creates no class; what it cannot take is refused before any call', async () => {
      const none = new WorkaroundServer(set, undefined, '', () => []);
      assert.deepEqual(
        answerObject(await runStored(code(), { object: 'ZOBJ' }, none)),
        { logs: [], routes: ['sql'] },
      );
      assert.deepEqual(classSteps(none), []);
      const refusals: Array<[JsonObject, RegExp]> = [
        [{}, /give lognumbers or object/],
        [{ lognumbers: ['12a'] }, /must be a log number/],
        [{ object: "Z'" }, /object must be/],
      ];
      for (const [args, words] of refusals) {
        const server = new WorkaroundServer(set, undefined, '', () => []);
        await assert.rejects(runStored(code(), args, server), words);
        assert.deepEqual(server.calls, []);
      }
    });
  });
}

for (const set of SETS) {
  describe(`workaround/${set}/read-field-catalog.js`, () => {
    const code = () => codeOf(set, 'read-field-catalog');
    const step = STEP[set];
    const LIST = {
      success: true,
      name: 'T1',
      object_type: 'TABL/DT',
      description: 'Table',
      field_count: 2,
      fields: [
        {
          name: 'K',
          key: true,
          data_element: 'DE_K',
          type: 'char',
          length: 4,
          text: 'Key',
        },
        {
          name: 'V',
          data_element: 'DE_V',
          type: 'char',
          length: 1,
          text: 'Value',
        },
      ],
      includes: [],
    };
    /** A DD03L row of the joined read, its empty columns left out. */
    const row = (facts: Record<string, string>): JsonObject => ({
      REFTABLE: '',
      REFFIELD: '',
      DECIMALS: '000000',
      DEPTH: '00',
      COMPTYPE: 'E',
      KEYFLAG: '',
      CHECKTABLE: '',
      CONVEXIT: '',
      LOWERCASE: '',
      ...facts,
    });
    // In no order: the script orders them by position.
    const FIELD_ROWS: JsonObject[] = [
      row({
        TABNAME: 'S2',
        FIELDNAME: 'NR',
        POSITION: '0003',
        ROLLNAME: 'DE_NR',
        DOMNAME: 'DOM_NR',
        INTTYPE: 'N',
        // In characters, as a table last activated before Unicode keeps it: the script gives bytes.
        INTLEN: '000002',
        DATATYPE: 'NUMC',
        LENG: '000002',
        DEPTH: '01',
        OUTPUTLEN: '000002',
        ELTEXT: 'Number',
        SCRTEXT_M: 'No.',
      }),
      row({
        TABNAME: 'T1',
        FIELDNAME: 'V',
        POSITION: '0002',
        ROLLNAME: 'DE_V',
        DOMNAME: 'DOM_V',
        INTTYPE: 'C',
        INTLEN: '000002',
        DATATYPE: 'CHAR',
        LENG: '000001',
        OUTPUTLEN: '000001',
        LOWERCASE: 'X',
        ELTEXT: 'Value',
        SCRTEXT_S: 'Val',
      }),
      row({
        TABNAME: 'S2',
        FIELDNAME: 'X',
        POSITION: '0001',
        KEYFLAG: 'X',
        ROLLNAME: 'DE_X',
        INTTYPE: 'C',
        INTLEN: '000002',
        DATATYPE: 'CHAR',
        LENG: '000001',
        OUTPUTLEN: '000001',
        ELTEXT: 'X text',
      }),
      row({
        TABNAME: 'T1',
        FIELDNAME: 'K',
        POSITION: '0001',
        KEYFLAG: 'X',
        ROLLNAME: 'DE_K',
        DOMNAME: 'DOM_K',
        CHECKTABLE: 'TCHECK',
        INTTYPE: 'C',
        INTLEN: '000008',
        DATATYPE: 'CHAR',
        LENG: '000004',
        OUTPUTLEN: '000004',
        CONVEXIT: 'ALPHA',
        ELTEXT: 'Key',
        SCRTEXT_S: 'Key',
        SCRTEXT_M: 'Key m',
        SCRTEXT_L: 'Key long',
        REPTEXT: 'Key h',
      }),
      row({
        TABNAME: 'S2',
        FIELDNAME: 'SUB',
        POSITION: '0002',
        ROLLNAME: 'ZSUB',
        INTLEN: '000000',
        DATATYPE: 'STRU',
        LENG: '000000',
        COMPTYPE: 'S',
      }),
      row({
        TABNAME: 'S2',
        FIELDNAME: 'B',
        POSITION: '0004',
        INTTYPE: 'X',
        INTLEN: '000004',
        DATATYPE: 'RAW',
        LENG: '000004',
        FIELDTEXT: 'Bytes',
      }),
    ];
    const VALUE_ROWS: JsonObject[] = [
      {
        DOMNAME: 'DOM_V',
        VALPOS: '0002',
        DOMVALUE_L: 'B',
        DOMVALUE_H: 'C',
        DDTEXT: 'Range',
      },
      {
        DOMNAME: 'DOM_V',
        VALPOS: '0001',
        DOMVALUE_L: 'A',
        DOMVALUE_H: '',
        DDTEXT: 'Active & on',
      },
    ];
    /** The rows of each of the script's reads, by its statement; `language` the rows of the DD04T read. */
    const tables =
      (language: JsonObject[] = []) =>
      (statement: string): JsonObject[] => {
        // A text column is answered only where the read joins its text table.
        const without = (rows: JsonObject[], columns: string[]) =>
          rows.map((each) =>
            Object.fromEntries(
              Object.entries(each).filter(([key]) => !columns.includes(key)),
            ),
          );
        if (statement.includes('FROM dd04t WHERE')) return language;
        if (statement.includes('INNER JOIN dd07l')) {
          return statement.includes('dd07t')
            ? VALUE_ROWS
            : without(VALUE_ROWS, ['DDTEXT']);
        }
        if (statement.includes('FROM dd03l AS f LEFT OUTER JOIN dd04l')) {
          return statement.includes('dd04t')
            ? FIELD_ROWS
            : without(FIELD_ROWS, [
                'ELTEXT',
                'SCRTEXT_S',
                'SCRTEXT_M',
                'SCRTEXT_L',
                'REPTEXT',
                'FIELDTEXT',
              ]);
        }
        throw new Error(`a read the fake does not know: ${statement}`);
      };
    /** The offsets DDIF_FIELDINFO_GET answers, by object and field. */
    const OFFSETS: Readonly<Record<string, Readonly<Record<string, string>>>> =
      {
        T1: { K: '000000', V: '000008' },
        S2: { X: '000000', SUB: '000002', 'SUB-NR': '000002', B: '000006' },
      };
    /** DDIF_FIELDINFO_GET's row of a field, over RFC: its offset, and an output length for the raw field. */
    const dfiesRow = (object: string, name: string): JsonObject => ({
      LFIELDNAME: name,
      OFFSET: OFFSETS[object]?.[name] ?? '',
      OUTPUTLEN: name === 'B' ? '000008' : '',
      INTTYPE: name === 'SUB' ? 'u' : '',
      INTLEN: name === 'SUB' ? '000006' : '',
    });
    const offsetsOverRfc = () =>
      fakeRfc(['DDIF_FIELDINFO_GET'], (_module, parameters) => {
        const object = String(parameters.TABNAME ?? '');
        const offsets = OFFSETS[object];
        if (offsets === undefined) {
          return {
            error: {
              message: 'rfc_call_failed: NOT_FOUND',
              reason: 'rfc_call_failed',
              key: 'NOT_FOUND',
            },
          };
        }
        return {
          outputs: {
            DFIES_TAB: Object.keys(offsets).map((name) =>
              dfiesRow(object, name),
            ),
          },
        };
      });
    /** The class's lines of a field: its facts in DFIES order, then its texts, empty where not given. */
    const classField = (
      name: string,
      facts: Record<string, string>,
      texts: Record<string, string> = {},
    ): string[] => {
      const order = [
        'position',
        'offset',
        'domname',
        'checktable',
        'inttype',
        'intlen',
        'outputlen',
        'datatype',
        'leng',
        'decimals',
        'reftable',
        'reffield',
        'convexit',
        'lowercase',
        'keyflag',
        'rollname',
        'valexi',
      ];
      return [
        `RFD:F${name};${order.map((fact) => facts[fact] ?? '').join(';')}`,
        ...['T', 'S', 'M', 'L', 'H'].map(
          (mark) => `RFD:${mark}${texts[mark] ?? ''}`,
        ),
      ];
    };
    /** The class's output where it reads only the offsets the tables lack. */
    const OFFSET_OUTPUT = [
      'RFD:O0',
      'RFD:C0',
      ...Object.keys(OFFSETS.T1 ?? {}).flatMap((name) =>
        classField(name, { offset: OFFSETS.T1?.[name] ?? '' }),
      ),
      'RFD:O1',
      'RFD:C0',
      ...Object.keys(OFFSETS.S2 ?? {}).flatMap((name) =>
        classField(name, {
          offset: OFFSETS.S2?.[name] ?? '',
          outputlen: name === 'B' ? '000008' : '',
          inttype: name === 'SUB' ? 'u' : '',
          intlen: name === 'SUB' ? '000006' : '',
        }),
      ),
      // ZNONE, where the class is asked for it: NOT_FOUND, as SAP raises it.
      'RFD:O2',
      'RFD:C1',
      'RFD:END',
    ].join('\n');

    /** What the routes before DDIF_FIELDINFO_GET give of each object: the list and the dictionary tables. */
    const T1_FIELDS: JsonObject[] = [
      {
        name: 'K',
        key: true,
        data_element: 'DE_K',
        type: 'char',
        length: 4,
        text: 'Key',
        position: 1,
        domain: 'DOM_K',
        check_table: 'TCHECK',
        internal_type: 'C',
        internal_length: 8,
        output_length: 4,
        conversion_exit: 'ALPHA',
        labels: {
          short: 'Key',
          medium: 'Key m',
          long: 'Key long',
          heading: 'Key h',
        },
      },
      {
        name: 'V',
        data_element: 'DE_V',
        type: 'char',
        length: 1,
        text: 'Value',
        position: 2,
        domain: 'DOM_V',
        internal_type: 'C',
        internal_length: 2,
        output_length: 1,
        lowercase: true,
        labels: { short: 'Val' },
        fixed_values: [
          { low: 'A', text: 'Active & on' },
          { low: 'B', high: 'C', text: 'Range' },
        ],
      },
    ];
    const S2_FIELDS: JsonObject[] = [
      {
        name: 'X',
        key: true,
        data_element: 'DE_X',
        type: 'char',
        length: 1,
        text: 'X text',
        position: 1,
        internal_type: 'C',
        internal_length: 2,
        output_length: 1,
      },
      {
        name: 'SUB',
        data_element: 'ZSUB',
        type: 'stru',
        position: 2,
      },
      {
        name: 'SUB-NR',
        data_element: 'DE_NR',
        type: 'numc',
        length: 2,
        text: 'Number',
        position: 3,
        level: 1,
        domain: 'DOM_NR',
        internal_type: 'N',
        internal_length: 4,
        output_length: 2,
        labels: { medium: 'No.' },
      },
      {
        name: 'B',
        type: 'raw',
        length: 4,
        text: 'Bytes',
        position: 4,
        internal_type: 'X',
        internal_length: 4,
      },
    ];
    /** The same with what DDIF_FIELDINFO_GET adds: the offsets, and what the tables leave empty. */
    const withOffsets = (object: string, fields: JsonObject[]) =>
      fields.map((each) => {
        const name = String(each.name);
        const added: JsonObject = {
          ...each,
          offset: Number(OFFSETS[object]?.[name]),
        };
        if (name === 'B') added.output_length = 8;
        if (name === 'SUB') {
          added.internal_type = 'u';
          added.internal_length = 6;
        }
        return added;
      });
    const DATA_WITH_OFFSETS = [
      {
        name: 'T1',
        object_type: 'TABL/DT',
        description: 'Table',
        fields: withOffsets('T1', T1_FIELDS),
      },
      { name: 'S2', fields: withOffsets('S2', S2_FIELDS) },
    ];
    const LIST_FAILED = `the field list: ${FIELDS_TOOL[set]}: not found`;
    const ZNONE_EVIDENCE = `${LIST_FAILED}; DD03L holds no active field of it`;
    /** ZNONE, proven absent by DDIF_FIELDINFO_GET's NOT_FOUND on the route that asked it. */
    const ZNONE_MISSING = (route: 'rfc' | 'temporary-class') =>
      `no active table, structure or view of this name: ${ZNONE_EVIDENCE}; ${
        route === 'rfc'
          ? 'DDIF_FIELDINFO_GET over RFC failed (NOT_FOUND): rfc_call_failed: NOT_FOUND'
          : "DDIF_FIELDINFO_GET over RFC: the run's connection is no RFC one; DDIF_FIELDINFO_GET in the helper class raised NOT_FOUND"
      }`;
    /** ZNONE where no route beyond the tables runs: not read, with the evidence it has. */
    const ZNONE_NOT_READ = `${ZNONE_EVIDENCE}; DDIF_FIELDINFO_GET over RFC: the run's connection is no RFC one; a temporary helper class: the server allows no temporary objects`;
    /** The summary's objects, with the routes each was read by beyond the tables. */
    const summaryObjects = (route: string | undefined) => [
      {
        name: 'T1',
        kind: 'TABL/DT',
        description: 'Table',
        fields: 2,
        having: {
          check_table: 1,
          conversion_exit: 1,
          reference: 0,
          fixed_values: 1,
        },
        routes: ['adt', 'sql', ...(route === undefined ? [] : [route])],
      },
      {
        name: 'S2',
        fields: 4,
        top_level: 3,
        components: 1,
        // Read and held by no field: said, so an absence is no guess.
        having: {
          check_table: 0,
          conversion_exit: 0,
          reference: 0,
          fixed_values: 0,
        },
        routes: ['sql', ...(route === undefined ? [] : [route])],
      },
      route === 'rfc' || route === 'temporary-class'
        ? { name: 'ZNONE', missing: ZNONE_MISSING(route) }
        : { name: 'ZNONE', not_read: ZNONE_NOT_READ },
    ];
    const UNREAD_KIND = {
      object: 'S2',
      what: 'the kind and the description',
      why: LIST_FAILED,
    };
    const UNREAD_ZNONE = (route: 'rfc' | 'temporary-class' | undefined) =>
      route === undefined
        ? {
            object: 'ZNONE',
            what: 'the object',
            why: ZNONE_NOT_READ,
            how: 'an RFC destination (--connection-type=rfc) whose rfc.allow lists DDIF_FIELDINFO_GET, or start the server with --allow-workaround',
          }
        : { object: 'ZNONE', what: 'the object', why: ZNONE_MISSING(route) };
    const ARGS = { objects: ['t1', 'S2', 'ZNONE'], language: 'e' };
    const server = () =>
      new WorkaroundServer(set, undefined, OFFSET_OUTPUT, tables(), {
        T1: LIST,
      });

    it('every route in its order, each for what the ones before did not give: the lists by ADT, the dictionary facts by SQL, the offsets over RFC; no class, nothing stored', async () => {
      const fake = server();
      const rfc = offsetsOverRfc();
      const answer = objectOf(
        await runScript(code(), ARGS, fake, undefined, { rfc }),
      );
      assert.deepEqual(Object.keys(answer), ['summary', 'data']);
      assert.deepEqual(answer.summary, {
        routes: ['adt', 'sql', 'rfc'],
        unread: [UNREAD_KIND, UNREAD_ZNONE('rfc')],
        objects: summaryObjects('rfc'),
      });
      assert.deepEqual(answer.data, DATA_WITH_OFFSETS);
      // One read per object by ADT, two SQL reads for every object together, one RFC call per object: ZNONE's NOT_FOUND proves it absent, so no class is made.
      assert.equal(
        fake.calls.filter((each) => callName(each) === FIELDS_TOOL[set]).length,
        3,
      );
      assert.equal(fake.statements.length, 2);
      assert.ok(
        fake.statements.every((statement) =>
          statement.includes("tabname IN ( 'T1', 'S2', 'ZNONE' )"),
        ),
        fake.statements.join('\n'),
      );
      assert.ok(
        fake.statements.some((statement) =>
          statement.includes("t~ddlanguage = 'E'"),
        ),
      );
      assert.deepEqual(rfc.calls, [
        {
          module: 'DDIF_FIELDINFO_GET',
          parameters: {
            TABNAME: 'T1',
            ALL_TYPES: 'X',
            DO_NOT_WRITE: 'X',
            LANGU: 'E',
          },
        },
        {
          module: 'DDIF_FIELDINFO_GET',
          parameters: {
            TABNAME: 'S2',
            ALL_TYPES: 'X',
            DO_NOT_WRITE: 'X',
            LANGU: 'E',
          },
        },
        {
          module: 'DDIF_FIELDINFO_GET',
          parameters: {
            TABNAME: 'ZNONE',
            ALL_TYPES: 'X',
            DO_NOT_WRITE: 'X',
            LANGU: 'E',
          },
        },
      ]);
      assert.deepEqual(classSteps(fake), []);
      assert.equal(
        fake.calls.some((each) => callName(each) === 'WriteResource'),
        false,
      );
    });

    it('without RFC, the offsets nobody asked for make no class: they are said first as unread, with the argument that reads them', async () => {
      const fake = server();
      const answer = objectOf(await runScript(code(), ARGS, fake));
      const summary = objectOf(answer.summary);
      assert.deepEqual(summary.routes, ['adt', 'sql']);
      assert.equal(summary.class_name, undefined);
      assert.deepEqual(classSteps(fake), []);
      assert.deepEqual(objectsOf(summary.unread)[0], {
        object: 'T1',
        what: 'the offsets',
        why: "no table holds them; DDIF_FIELDINFO_GET over RFC: the run's connection is no RFC one; a temporary helper class: made for them only with offsets: true",
        how: 'an RFC destination (--connection-type=rfc) whose rfc.allow lists DDIF_FIELDINFO_GET, or run it with offsets: true, which creates one temporary helper class and deletes it',
      });
      assert.deepEqual(objectsOf(answer.data)[0]?.fields, T1_FIELDS);
    });

    it('without RFC, the offsets of every object, asked for, in one helper class with ALL_TYPES, which is deleted; the tables give the rest', async () => {
      const fake = server();
      const answer = objectOf(
        await runScript(code(), { ...ARGS, offsets: true }, fake),
      );
      const summary = objectOf(answer.summary);
      const className = String(summary.class_name);
      assert.ok(
        className.startsWith('ZCL_TMP_RFD_') && className.length === 20,
        className,
      );
      assert.deepEqual(summary, {
        routes: ['adt', 'sql', 'temporary-class'],
        unread: [UNREAD_KIND, UNREAD_ZNONE('temporary-class')],
        objects: summaryObjects('temporary-class'),
        class_name: className,
        deleted: true,
      });
      assert.deepEqual(answer.data, DATA_WITH_OFFSETS);
      const source = fake.sources[0] ?? '';
      for (const fragment of [
        "EXPORTING tabname = object langu = language all_types = 'X' do_not_write = 'X'",
        "catalog_of( object = 'T1' with_values = abap_false out = out ).",
        "catalog_of( object = 'S2' with_values = abap_false out = out ).",
        "DATA language TYPE sy-langu VALUE 'E'.",
      ]) {
        assert.ok(source.includes(fragment), fragment);
      }
      // An object neither the list nor DD03L found is asked all the same: only the module's NOT_FOUND proves it absent.
      assert.ok(
        source.includes(
          "catalog_of( object = 'ZNONE' with_values = abap_true out = out ).",
        ),
      );
      shortLines(fake);
      assert.deepEqual(classSteps(fake), [
        step.create,
        step.update,
        step.activate,
        step.run,
        step.delete,
      ]);
    });

    it('with neither RFC nor temporary objects, what ADT and SQL read is answered and the offsets are said first as unread, with why and how; nothing is created', async () => {
      const fake = server();
      const answer = objectOf(
        await runScript(code(), ARGS, fake, undefined, {
          temporary: NO_TEMPORARY,
        }),
      );
      const summary = objectOf(answer.summary);
      assert.equal(Object.keys(summary)[0], 'unread');
      const why =
        "no table holds them; DDIF_FIELDINFO_GET over RFC: the run's connection is no RFC one; a temporary helper class: the server allows no temporary objects";
      const how =
        'an RFC destination (--connection-type=rfc) whose rfc.allow lists DDIF_FIELDINFO_GET, or start the server with --allow-workaround';
      assert.deepEqual(summary, {
        routes: ['adt', 'sql'],
        unread: [
          { object: 'T1', what: 'the offsets', why, how },
          UNREAD_KIND,
          { object: 'S2', what: 'the offsets', why, how },
          {
            object: 'S2',
            what: 'the internal type, internal length or output length of 2 field(s) (SUB, B)',
            why: why.replace(
              'no table holds them',
              'no table holds them for a substructure, a deep component or a field typed without a data element',
            ),
            how,
          },
          UNREAD_ZNONE(undefined),
        ],
        objects: summaryObjects(undefined),
      });
      assert.deepEqual(answer.data, [
        {
          name: 'T1',
          object_type: 'TABL/DT',
          description: 'Table',
          fields: T1_FIELDS,
        },
        { name: 'S2', fields: S2_FIELDS },
      ]);
      assert.deepEqual(classSteps(fake), []);
    });

    it('without the SQL read, the catalog and the fixed values from DDIF_FIELDINFO_GET in the helper class; a refused object is named with its exception, never as absent', async () => {
      const output = [
        'RFD:O0',
        'RFD:C0',
        ...classField(
          'K',
          {
            position: '0001',
            offset: '000000',
            domname: 'DOM_K',
            inttype: 'C',
            intlen: '000008',
            outputlen: '000004',
            datatype: 'CHAR',
            leng: '000004',
            keyflag: 'X',
            rollname: 'DE_K',
          },
          { T: 'Key', S: 'Key', M: 'Key m', L: 'Key long', H: 'Key h' },
        ),
        ...classField(
          'V',
          {
            position: '0002',
            offset: '000008',
            domname: 'DOM_V',
            inttype: 'C',
            intlen: '000002',
            outputlen: '000001',
            lowercase: 'X',
            rollname: 'DE_V',
            valexi: 'X',
          },
          { T: 'Value', S: 'Val' },
        ),
        'RFD:VA',
        'RFD:W',
        'RFD:XActive; & on',
        'RFD:VB;1',
        'RFD:WC',
        'RFD:XRange',
        'RFD:O1',
        'RFD:C0',
        ...classField(
          'X',
          {
            position: '0001',
            offset: '000000',
            inttype: 'C',
            intlen: '000002',
            outputlen: '000001',
            datatype: 'CHAR',
            leng: '000001',
            keyflag: 'X',
            rollname: 'DE_X',
          },
          { T: 'X text' },
        ),
        ...classField('SUB', {
          position: '0002',
          offset: '000002',
          inttype: 'u',
          intlen: '000006',
          datatype: 'STRU',
          rollname: 'ZSUB',
        }),
        ...classField('SUB-NR', {
          position: '0003',
          offset: '000002',
          inttype: 'N',
          intlen: '000004',
          datatype: 'NUMC',
          leng: '000002',
          rollname: 'DE_NR',
        }),
        'RFD:O2',
        'RFD:C1',
        'RFD:END',
      ].join('\n');
      const fake = new WorkaroundServer(set, undefined, output, undefined, {
        T1: LIST,
      });
      const answer = objectOf(
        await runScript(code(), { objects: ['T1', 'S2', 'ZNONE'] }, fake),
      );
      const summary = objectOf(answer.summary);
      const notServed = `${toolOf(step.sql)}: ${toolOf(step.sql)}: not served`;
      assert.deepEqual(summary.unread, [
        UNREAD_KIND,
        {
          object: 'ZNONE',
          what: 'the object',
          why: `no active table, structure or view of this name: ${LIST_FAILED}; the dictionary tables: ${notServed}; DDIF_FIELDINFO_GET over RFC: the run's connection is no RFC one; DDIF_FIELDINFO_GET in the helper class raised NOT_FOUND`,
        },
      ]);
      assert.equal(JSON.stringify(answer).includes('no such'), false);
      assert.deepEqual(answer.data, [
        {
          name: 'T1',
          object_type: 'TABL/DT',
          description: 'Table',
          fields: [
            {
              ...LIST.fields[0],
              position: 1,
              offset: 0,
              domain: 'DOM_K',
              internal_type: 'C',
              internal_length: 8,
              output_length: 4,
              labels: {
                short: 'Key',
                medium: 'Key m',
                long: 'Key long',
                heading: 'Key h',
              },
            },
            {
              ...LIST.fields[1],
              position: 2,
              offset: 8,
              domain: 'DOM_V',
              internal_type: 'C',
              internal_length: 2,
              output_length: 1,
              lowercase: true,
              labels: { short: 'Val' },
              fixed_values: [
                { low: 'A', text: 'Active; & on' },
                { low: 'B;1', high: 'C', text: 'Range' },
              ],
            },
          ],
        },
        {
          name: 'S2',
          fields: [
            {
              name: 'X',
              key: true,
              data_element: 'DE_X',
              type: 'char',
              length: 1,
              text: 'X text',
              position: 1,
              offset: 0,
              internal_type: 'C',
              internal_length: 2,
              output_length: 1,
            },
            {
              name: 'SUB',
              data_element: 'ZSUB',
              type: 'stru',
              position: 2,
              offset: 2,
              internal_type: 'u',
              internal_length: 6,
            },
            {
              name: 'SUB-NR',
              data_element: 'DE_NR',
              type: 'numc',
              length: 2,
              position: 3,
              offset: 2,
              internal_type: 'N',
              internal_length: 4,
              level: 1,
            },
          ],
        },
      ]);
      // The language is the logon language; fixed values are read for each object.
      const source = fake.sources[0] ?? '';
      assert.ok(source.includes("DATA language TYPE sy-langu VALUE ''."));
      assert.ok(
        source.includes(
          "catalog_of( object = 'ZNONE' with_values = abap_true out = out ).",
        ),
      );
      assert.ok(source.includes('lfieldname = field-lfieldname'), source);
    });

    it('without language, the logon language is the one DD04T holds the lists’ texts in; where several hold them, the labels go on to DDIF_FIELDINFO_GET, its fixed values read field by field', async () => {
      const found = new WorkaroundServer(
        set,
        undefined,
        '',
        tables([
          { ROLLNAME: 'DE_K', DDLANGUAGE: 'E', DDTEXT: 'Key' },
          { ROLLNAME: 'DE_K', DDLANGUAGE: 'D', DDTEXT: 'Key' },
          { ROLLNAME: 'DE_V', DDLANGUAGE: 'E', DDTEXT: 'Value' },
          { ROLLNAME: 'DE_V', DDLANGUAGE: 'D', DDTEXT: 'Wert' },
        ]),
        { T1: LIST },
      );
      const rfc = offsetsOverRfc();
      const answer = objectOf(
        await runScript(code(), { objects: ['T1'] }, found, undefined, {
          rfc,
        }),
      );
      assert.ok(
        found.statements[0]?.includes(
          "WHERE as4local = 'A' AND rollname IN ( 'DE_K', 'DE_V' )",
        ),
        found.statements[0],
      );
      const joined = (statements: string[]) =>
        statements.find((statement) =>
          statement.includes('FROM dd03l AS f LEFT OUTER JOIN dd04l'),
        ) ?? '';
      assert.ok(joined(found.statements).includes("t~ddlanguage = 'E'"));
      assert.equal(rfc.calls.length, 1);
      assert.equal(rfc.calls[0]?.parameters.LANGU, undefined);
      assert.deepEqual(answer.data, [DATA_WITH_OFFSETS[0]]);

      const several = new WorkaroundServer(
        set,
        undefined,
        '',
        tables([
          { ROLLNAME: 'DE_K', DDLANGUAGE: 'E', DDTEXT: 'Key' },
          { ROLLNAME: 'DE_K', DDLANGUAGE: 'D', DDTEXT: 'Key' },
          { ROLLNAME: 'DE_V', DDLANGUAGE: 'E', DDTEXT: 'Value' },
          { ROLLNAME: 'DE_V', DDLANGUAGE: 'D', DDTEXT: 'Value' },
        ]),
        { T1: LIST },
      );
      const fieldByField = fakeRfc(['DDIF_FIELDINFO_GET'], (_m, parameters) =>
        parameters.LFIELDNAME === 'V'
          ? {
              outputs: {
                FIXED_VALUES: [{ LOW: 'A', HIGH: '', DDTEXT: 'Aktiv' }],
              },
            }
          : {
              outputs: {
                DFIES_TAB: [
                  { ...dfiesRow('T1', 'K'), SCRTEXT_S: 'Schl' },
                  { ...dfiesRow('T1', 'V'), VALEXI: 'X', SCRTEXT_S: 'Wert' },
                ],
              },
            },
      );
      const read = objectOf(
        await runScript(code(), { objects: ['T1'] }, several, undefined, {
          rfc: fieldByField,
        }),
      );
      // No label from the tables without a language; DDIF_FIELDINFO_GET's in the logon language.
      assert.equal(joined(several.statements).includes('dd04t'), false);
      assert.deepEqual(
        fieldByField.calls.map((each) => each.parameters.LFIELDNAME),
        [undefined, 'V'],
      );
      const fields = objectsOf(objectOf(objectsOf(read.data)[0]).fields);
      assert.deepEqual(fields[0]?.labels, { short: 'Schl' });
      assert.deepEqual(fields[1]?.fixed_values, [{ low: 'A', text: 'Aktiv' }]);
      assert.equal(objectOf(read.summary).unread, undefined);

      // With no route after the tables, the labels are said unread, with why and how.
      const alone = objectOf(
        await runScript(
          code(),
          { objects: ['T1'] },
          new WorkaroundServer(
            set,
            undefined,
            '',
            tables([
              { ROLLNAME: 'DE_K', DDLANGUAGE: 'E', DDTEXT: 'Key' },
              { ROLLNAME: 'DE_K', DDLANGUAGE: 'D', DDTEXT: 'Key' },
              { ROLLNAME: 'DE_V', DDLANGUAGE: 'E', DDTEXT: 'Value' },
              { ROLLNAME: 'DE_V', DDLANGUAGE: 'D', DDTEXT: 'Value' },
            ]),
            { T1: LIST },
          ),
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      const labels = objectsOf(objectOf(alone.summary).unread).find(
        (each) => each.what === 'the labels and the fixed value texts',
      );
      assert.ok(labels !== undefined, JSON.stringify(alone.summary));
      assert.ok(
        String(labels.why).startsWith(
          'the SQL read cannot tell the logon language: the field list texts are in DD04T in several languages (E, D)',
        ),
        String(labels.why),
      );
      assert.ok(String(labels.how).startsWith('give language, or '));
    });

    it('a refusal of one route leaves the rest read: DDIF_FIELDINFO_GET refusing an object over RFC sends it on to the class; a failed class step is said, the class deleted', async () => {
      const refusing = fakeRfc(['DDIF_FIELDINFO_GET'], () => ({
        error: {
          message: 'rfc_call_failed: NOT_FOUND',
          reason: 'rfc_call_failed',
          key: 'NOT_FOUND',
        },
      }));
      const fake = new WorkaroundServer(
        set,
        'activate',
        OFFSET_OUTPUT,
        tables(),
        { T1: LIST },
      );
      const answer = objectOf(
        await runScript(
          code(),
          { objects: ['T1'], language: 'E', offsets: true },
          fake,
          undefined,
          {
            rfc: refusing,
          },
        ),
      );
      const summary = objectOf(answer.summary);
      const className = String(summary.class_name);
      const [offsets] = objectsOf(summary.unread);
      assert.equal(offsets?.what, 'the offsets');
      assert.equal(
        offsets?.why,
        `no table holds them; DDIF_FIELDINFO_GET over RFC failed (NOT_FOUND): rfc_call_failed: NOT_FOUND; the helper class failed: ${toolOf(step.activate)}: syntax error; the helper class ${className} was deleted`,
      );
      assert.equal(offsets?.how, undefined);
      assert.equal(summary.deleted, true);
      assert.deepEqual(answer.data, [
        {
          name: 'T1',
          object_type: 'TABL/DT',
          description: 'Table',
          fields: T1_FIELDS,
        },
      ]);
      assert.equal(classSteps(fake).at(-1), step.delete);
    });

    it('a deletion that fails loses nothing: the answer is whole, with the class left and why', async () => {
      const fake = new WorkaroundServer(
        set,
        'delete',
        OFFSET_OUTPUT,
        tables(),
        { T1: LIST },
      );
      const answer = objectOf(
        await runScript(code(), { ...ARGS, offsets: true }, fake),
      );
      const summary = objectOf(answer.summary);
      assert.equal(summary.deleted, false);
      assert.equal(
        summary.delete_failed,
        `${toolOf(step.delete)}: locked by another user`,
      );
      const created = fake.calls.find((each) => callName(each) === step.create);
      assert.equal(summary.class_name, classOf(created?.args ?? null));
      assert.deepEqual(answer.data, DATA_WITH_OFFSETS);
    });

    it('a create that answers an error still gets a delete attempt: a class it wrote all the same does not stay', async () => {
      class CreateFails extends WorkaroundServer {
        override async answer(
          name: string,
          args: JsonValue,
        ): Promise<McpResult> {
          if (name === step.create) {
            return refused('timeout after the write');
          }
          return super.answer(name, args);
        }
      }
      const fake = new CreateFails(set, undefined, OFFSET_OUTPUT, tables(), {
        T1: LIST,
      });
      const answer = objectOf(
        await runScript(
          code(),
          { objects: ['T1'], language: 'E', offsets: true },
          fake,
        ),
      );
      const summary = objectOf(answer.summary);
      const className = String(summary.class_name);
      assert.ok(className.startsWith('ZCL_TMP_RFD_'), className);
      assert.equal(summary.deleted, true);
      assert.deepEqual(classSteps(fake), [step.create, step.delete]);
      const [offsets] = objectsOf(summary.unread);
      assert.equal(
        offsets?.why,
        `no table holds them; DDIF_FIELDINFO_GET over RFC: the run's connection is no RFC one; the helper class failed: ${toolOf(step.create)}: timeout after the write; the helper class ${className} was deleted`,
      );
    });

    it('where DD07L is refused, the fixed values come field by field over RFC; the rest of the tables is kept', async () => {
      class NoValues extends WorkaroundServer {
        override async answer(
          name: string,
          args: JsonValue,
        ): Promise<McpResult> {
          const statement = field(args, 'sql_query') ?? '';
          if (name === step.sql && statement.includes('dd07l')) {
            this.statements.push(statement);
            return refused('DD07L is not an allowed table');
          }
          return super.answer(name, args);
        }
      }
      const fake = new NoValues(set, undefined, '', tables(), { T1: LIST });
      const rfc = fakeRfc(['DDIF_FIELDINFO_GET'], (_m, parameters) =>
        parameters.LFIELDNAME === 'V'
          ? {
              outputs: {
                FIXED_VALUES: [
                  { LOW: 'A', HIGH: '', DDTEXT: 'Active & on' },
                  { LOW: 'B', HIGH: 'C', DDTEXT: 'Range' },
                ],
              },
            }
          : {
              outputs: {
                DFIES_TAB: [
                  dfiesRow('T1', 'K'),
                  { ...dfiesRow('T1', 'V'), VALEXI: 'X' },
                ],
              },
            },
      );
      const answer = objectOf(
        await runScript(
          code(),
          { objects: ['T1'], language: 'E' },
          fake,
          undefined,
          { rfc },
        ),
      );
      assert.equal(objectOf(answer.summary).unread, undefined);
      assert.deepEqual(answer.data, [DATA_WITH_OFFSETS[0]]);
      assert.deepEqual(
        rfc.calls.map((each) => each.parameters.LFIELDNAME),
        [undefined, 'V'],
      );
    });

    it('what it cannot take is refused before any call', async () => {
      const refusals: Array<[JsonObject, RegExp]> = [
        [{ objects: [] }, /at least one/],
        [{ objects: ['A-B'] }, /must be a table, structure or view name/],
        [{ objects: ['T1'], language: 'EN' }, /language must be/],
      ];
      for (const [args, words] of refusals) {
        const fake = new WorkaroundServer(set, undefined, '', undefined);
        await assert.rejects(runScript(code(), args, fake), words);
        assert.deepEqual(fake.calls, []);
      }
    });
  });
}

for (const set of SETS) {
  describe(`workaround/${set}/read-transport-keys.js`, () => {
    const code = () => codeOf(set, 'read-transport-keys');
    const KEY = {
      PGMID: 'R3TR',
      OBJECT: 'TABU',
      OBJNAME: 'ZT',
      MASTERTYPE: 'TABU',
      MASTERNAME: 'ZT',
      VIEWNAME: '',
      OBJFUNC: '',
      LANG: '',
    };
    const KEYS = [
      {
        name: 'ZT',
        pgmid: 'R3TR',
        object: 'TABU',
        master_type: 'TABU',
        master_name: 'ZT',
        view: 'ZV',
        function: 'K',
        language: 'E',
        key: '100A1',
      },
      {
        pgmid: 'R3TR',
        object: 'TABU',
        name: 'ZT',
        master_type: 'TABU',
        master_name: 'ZT',
        key: '100A2',
      },
      {
        task: 'K900002',
        pgmid: 'R3TR',
        object: 'TABU',
        name: 'ZT',
        master_type: 'TABU',
        master_name: 'ZT',
        key: '100B;*',
      },
    ];

    it('with the SQL read: the keys of each request and its tasks, in order, the task named; a request not in the system is missing; no class', async () => {
      const server = new WorkaroundServer(set, undefined, '', (statement) =>
        statement.startsWith('SELECT trkorr, strkorr FROM e070')
          ? [
              { TRKORR: 'K900001', STRKORR: '' },
              { TRKORR: 'K900002', STRKORR: 'K900001' },
            ]
          : [
              {
                ...KEY,
                TRKORR: 'K900002',
                STRKORR: 'K900001',
                AS4POS: '000001',
                TABKEY: '100B;*',
              },
              {
                ...KEY,
                TRKORR: 'K900001',
                STRKORR: '',
                AS4POS: '000002',
                TABKEY: '100A2',
              },
              {
                ...KEY,
                TRKORR: 'K900001',
                STRKORR: '',
                AS4POS: '000001',
                TABKEY: '100A1',
                VIEWNAME: 'ZV',
                OBJFUNC: 'K',
                LANG: 'E',
              },
            ],
      );
      const answer = answerObject(
        await runStored(
          code(),
          { requests: ['k900001', 'K900002', 'K999999'] },
          server,
        ),
      );
      assert.deepEqual(answer, {
        unread: [{ what: 'K999999', why: 'no such request or task' }],
        requests: [
          { request: 'K900001', keys: KEYS },
          {
            request: 'K900002',
            keys: [
              {
                pgmid: 'R3TR',
                object: 'TABU',
                name: 'ZT',
                master_type: 'TABU',
                master_name: 'ZT',
                key: '100B;*',
              },
            ],
          },
          { request: 'K999999', missing: 'no such request or task' },
        ],
        routes: ['sql'],
      });
      assert.deepEqual(classSteps(server), []);
      assert.ok(
        overlapOnDistinctKeys(server.calls),
        'the two reads run side by side',
      );
    });

    it('without it: the same SELECTs inside the helper class, the class deleted', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        [
          'RTK:HK900001;',
          'RTK:HK900002;K900001',
          'RTK:KK900001;;000002;R3TR;TABU;ZT;TABU;ZT;;;;100A2',
          'RTK:KK900001;;000001;R3TR;TABU;ZT;TABU;ZT;ZV;K;E;100A1',
          'RTK:KK900002;K900001;000001;R3TR;TABU;ZT;TABU;ZT;;;;100B;*',
          'RTK:END',
        ].join('\n'),
        undefined,
      );
      const answer = answerObject(
        await runStored(code(), { requests: ['K900001'] }, server),
      );
      assert.deepEqual(
        { ...answer, class_name: undefined },
        {
          requests: [{ request: 'K900001', keys: KEYS }],
          routes: ['temporary-class'],
          class_name: undefined,
          deleted: true,
        },
      );
      const source = server.sources[0] ?? '';
      assert.ok(
        source.includes(
          'FROM e071k AS k INNER JOIN e070 AS h ON h~trkorr = k~trkorr',
        ),
      );
      assert.ok(source.includes("        'K900001'"));
      shortLines(server);
    });

    it('what it cannot take is refused before any call; an output without its end mark is an error, the class deleted', async () => {
      for (const args of [{ requests: [] }, { requests: ["K9'"] }]) {
        const server = new WorkaroundServer(set, undefined, '', () => []);
        await assert.rejects(runStored(code(), args, server), /requests/);
        assert.deepEqual(server.calls, []);
      }
      const cut = new WorkaroundServer(
        set,
        undefined,
        'RTK:HK900001;',
        undefined,
      );
      await assert.rejects(
        runStored(code(), { requests: ['K900001'] }, cut),
        /wrote no end mark.*was deleted/,
      );
    });
  });
}

for (const set of SETS) {
  describe(`workaround/${set}/read-sapscript-texts.js`, () => {
    const code = () => codeOf(set, 'read-sapscript-texts');
    const step = STEP[set];

    /** A row of STXH as the SQL read answers it. */
    const HEADER = {
      TDOBJECT: 'TEXT',
      TDID: 'ST',
      TDSPRAS: 'E',
      TDTITLE: '',
      TDSTYLE: 'SYSTEM',
      TDFORM: 'ZFORM',
      TDFDATE: '20230103',
      TDFUSER: 'CREATOR',
      TDLDATE: '20240105',
      TDLUSER: 'CHANGER',
      TDTXTLINES: '00002',
    };
    const A1 = { ...HEADER, TDNAME: 'Z_A1', TDTITLE: 'A title' };
    const A2 = { ...HEADER, TDNAME: 'Z_A2', TDTXTLINES: '00001' };
    /** A1 and A2 as the answer carries their headers. */
    const A1_HEAD = {
      object: 'TEXT',
      name: 'Z_A1',
      id: 'ST',
      language: 'E',
      title: 'A title',
      style: 'SYSTEM',
      form: 'ZFORM',
      created_on: '2023-01-03',
      created_by: 'CREATOR',
      changed_on: '2024-01-05',
      changed_by: 'CHANGER',
    };
    const A2_HEAD = { ...A1_HEAD, name: 'Z_A2' };
    delete (A2_HEAD as Record<string, unknown>).title;

    /** The class-run interface's row of SEOCLASS, on a system a temporary class runs on. */
    const CLASS_RUN = [{ CLSNAME: 'IF_OO_ADT_CLASSRUN' }];

    /** The header reads of STXH: `rows` for each statement that reads it; SEOCLASS holds `classRun`. */
    const headers =
      (rows: JsonObject[], classRun: JsonObject[] = CLASS_RUN) =>
      (statement: string): JsonObject[] =>
        statement.startsWith('SELECT tdobject, tdname, tdid, tdspras, tdtitle')
          ? rows
          : statement.includes('FROM seoclass')
            ? classRun
            : [];

    /** RFC_READ_TEXT's answer: the lines of each text by name, with the module's messages. */
    const reader =
      (
        byName: Readonly<Record<string, readonly [string, string][]>>,
        messages: JsonObject[] = [],
      ): FakeRfc['answer'] =>
      (module, parameters) => {
        if (module !== 'RFC_READ_TEXT') return { outputs: {} };
        const lines: JsonObject[] = [];
        for (const asked of objectsOf(parameters.TEXT_LINES)) {
          for (const [at, [format, line]] of (
            byName[String(asked.TDNAME)] ?? []
          ).entries()) {
            lines.push({
              ...asked,
              COUNTER: String(at + 1).padStart(3, '0'),
              TDFORMAT: format,
              TDLINE: line,
            });
          }
        }
        // Out of order, as the module may answer them.
        return { outputs: { TEXT_LINES: lines.reverse(), MESSAGES: messages } };
      };

    /** A run's `{ summary, data }`, asserted to be that shape. */
    async function textsRun(
      args: JsonObject,
      server: WorkaroundServer,
      environment?: RunEnvironment,
    ): Promise<{ summary: JsonObject; data: JsonObject[] }> {
      const answer = objectOf(
        await runScript(code(), args, server, undefined, environment),
      );
      assert.deepEqual(Object.keys(answer).sort(), ['data', 'summary']);
      return {
        summary: objectOf(answer.summary),
        data: objectsOf(answer.data),
      };
    }

    /** No call writes a resource of the script's own: the run's handler places the answer. */
    function storesNothing(server: WorkaroundServer): void {
      assert.equal(
        server.calls.some((each) => callName(each) === 'WriteResource'),
        false,
      );
    }

    const TEXTS = [
      { object: 'text', name: 'Z_*', id: 'st' },
      { object: 'TEXT', name: 'ZGONE', id: 'ST', language: 'e' },
    ];

    it('route sql+rfc: the headers from STXH by one SQL read, the lines by one RFC_READ_TEXT call; a whole key not found absent; no class', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        '',
        headers([A2, A1, { ...A1, TDNAME: 'ZXA1' }]),
      );
      const rfc = fakeRfc(
        ['RFC_READ_TEXT'],
        reader({
          Z_A1: [
            ['*', 'line & one'],
            ['/', ''],
          ],
          Z_A2: [['*', 'two']],
        }),
      );
      const { summary, data } = await textsRun({ texts: TEXTS }, server, {
        temporary: NO_TEMPORARY,
        rfc,
      });
      assert.deepEqual(data, [
        { ...A1_HEAD, lines: ['*  line & one', '/'] },
        { ...A2_HEAD, lines: ['*  two'] },
      ]);
      assert.deepEqual(summary, {
        texts: 2,
        lines: 3,
        absent: [
          {
            object: 'TEXT',
            name: 'ZGONE',
            id: 'ST',
            language: 'E',
            why: 'no such text',
          },
        ],
        routes: ['sql', 'rfc'],
        by_route: [
          { route: 'sql', gave: 'the headers (STXH)', texts: 2 },
          { route: 'rfc', gave: 'the lines (RFC_READ_TEXT)', texts: 2 },
        ],
      });
      // One statement, asked again for all the rows SAP counts.
      assert.deepEqual(
        [...new Set(server.statements)],
        [
          "SELECT tdobject, tdname, tdid, tdspras, tdtitle, tdstyle, tdform, tdfdate, tdfuser, tdldate, tdluser, tdtxtlines FROM stxh WHERE ( tdobject = 'TEXT' AND tdname LIKE 'Z#_%' ESCAPE '#' AND tdid = 'ST' ) OR ( tdobject = 'TEXT' AND tdname = 'ZGONE' AND tdid = 'ST' AND tdspras = 'E' )",
        ],
      );
      // One call for every text the headers list, what LIKE matched beyond the pattern dropped.
      assert.deepEqual(rfc.calls, [
        {
          module: 'RFC_READ_TEXT',
          parameters: {
            TEXT_LINES: [
              { TDOBJECT: 'TEXT', TDNAME: 'Z_A2', TDID: 'ST', TDSPRAS: 'E' },
              { TDOBJECT: 'TEXT', TDNAME: 'Z_A1', TDID: 'ST', TDSPRAS: 'E' },
            ],
          },
        },
      ]);
      assert.deepEqual(classSteps(server), []);
      storesNothing(server);
    });

    it('a form: its header with style and form, its pages and windows read from the control commands, the lines kept as they are', async () => {
      const FORM = {
        ...HEADER,
        TDOBJECT: 'FORM',
        TDNAME: 'ZF',
        TDID: 'DEF',
        TDTITLE: 'Invoice Form',
        TDSTYLE: '',
        TDFORM: '',
        TDTXTLINES: '00009',
      };
      const commands: [string, string][] = [
        ['/:', 'FORM CPI 10; START-PAGE PAGE1;'],
        ['/:', 'WINDOW ADDRESS TYPE VAR; PARAGRAPH AD;'],
        ['/:', 'WINDOW MAIN PARAGRAPH HD;'],
        ['/:', 'WINDOW ITEMS TYPE VAR;'],
        ['/:', "WINDOW MAIN TEXT 'Main Window';"],
        ['/:', 'PAGE PAGE1 NEXT PAGE1;'],
        ['/:', 'PAGE PAGE1 MAIN 0 5 MM 93 MM 200 MM 150 MM;'],
        ['/:', 'PAGE PAGE1 WINDOW ADDRESS 0.50 CM 0.50 CM 10 CM 4 CM;'],
        ['*', 'WINDOW NOT_A_COMMAND'],
      ];
      const server = new WorkaroundServer(set, undefined, '', headers([FORM]));
      const rfc = fakeRfc(['RFC_READ_TEXT'], reader({ ZF: commands }));
      const { data } = await textsRun(
        { texts: [{ object: 'FORM', name: 'ZF', id: 'DEF', language: 'E' }] },
        server,
        { temporary: NO_TEMPORARY, rfc },
      );
      assert.deepEqual(data, [
        {
          object: 'FORM',
          name: 'ZF',
          id: 'DEF',
          language: 'E',
          title: 'Invoice Form',
          created_on: '2023-01-03',
          created_by: 'CREATOR',
          changed_on: '2024-01-05',
          changed_by: 'CHANGER',
          pages: [
            {
              name: 'PAGE1',
              next: 'PAGE1',
              windows: [
                {
                  window: 'MAIN',
                  index: '0',
                  left: '5 MM',
                  top: '93 MM',
                  width: '200 MM',
                  height: '150 MM',
                },
                {
                  window: 'ADDRESS',
                  left: '0.50 CM',
                  top: '0.50 CM',
                  width: '10 CM',
                  height: '4 CM',
                },
              ],
            },
          ],
          windows: [
            { name: 'ADDRESS', type: 'VAR', paragraph: 'AD' },
            {
              name: 'MAIN',
              type: 'MAIN',
              paragraph: 'HD',
              description: 'Main Window',
            },
            { name: 'ITEMS', type: 'VAR' },
          ],
          lines: commands.map(([format, line]) =>
            `${format.padEnd(2)} ${line}`.trimEnd(),
          ),
        },
      ]);
    });

    it('route sql+temporary-class: without RFC_READ_TEXT the lines by READ_TEXT in one class, the headers still STXH’s; the class deleted', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        [
          'RST:X0;TEXT;ST;E;19990101;OTHER;19990101;OTHER;Z_A1',
          'RST:HNot STXH’s title',
          'RST:L* line one',
          'RST:L/ ',
          'RST:X0;TEXT;ST;E;19990101;OTHER;19990101;OTHER;Z_A2',
          'RST:H',
          'RST:L* two',
          'RST:END',
        ].join('\n'),
        headers([A1, A2]),
      );
      const { summary, data } = await textsRun({ texts: TEXTS }, server);
      assert.deepEqual(data, [
        { ...A1_HEAD, lines: ['*  line one', '/'] },
        { ...A2_HEAD, lines: ['*  two'] },
      ]);
      const created = server.calls.find(
        (each) => callName(each) === step.create,
      );
      const name = classOf(created?.args ?? null) ?? '';
      assert.ok(name.startsWith('ZCL_TMP_RST_'), name);
      assert.deepEqual(summary, {
        texts: 2,
        lines: 3,
        absent: [
          {
            object: 'TEXT',
            name: 'ZGONE',
            id: 'ST',
            language: 'E',
            why: 'no such text',
          },
        ],
        routes: ['sql', 'temporary-class'],
        by_route: [
          { route: 'sql', gave: 'the headers (STXH)', texts: 2 },
          {
            route: 'temporary-class',
            gave: 'the lines (READ_TEXT)',
            texts: 2,
          },
        ],
        class_name: name,
        deleted: true,
      });
      const source = server.sources[0] ?? '';
      assert.ok(
        source.includes(
          "APPEND VALUE #( tdobject = 'TEXT' tdid = 'ST' tdspras = 'E'\n      tdname = 'Z_A1' ) TO texts.",
        ),
        source,
      );
      assert.ok(source.includes("tdname = 'Z_A2' ) TO texts."));
      assert.equal(source.includes('SELECT'), false, source);
      assert.equal(source.includes('ZGONE'), false, source);
      shortLines(server);
      storesNothing(server);
    });

    it('per text: one RFC_READ_TEXT answered no line of goes to the class, one STXH counts no line of is answered empty', async () => {
      const empty = { ...HEADER, TDNAME: 'Z_A3', TDTXTLINES: '00000' };
      const server = new WorkaroundServer(
        set,
        undefined,
        [
          'RST:X0;TEXT;ST;E;20230103;CREATOR;20240105;CHANGER;Z_A1',
          'RST:H',
          'RST:L* from the class',
          'RST:END',
        ].join('\n'),
        headers([A1, A2, empty]),
      );
      const rfc = fakeRfc(
        ['RFC_READ_TEXT'],
        reader({ Z_A2: [['*', 'two']] }, [
          { TYPE: 'E', MESSAGE: 'Z_A1 cannot be read', PARAMETER: 'Z_A1' },
        ]),
      );
      const { summary, data } = await textsRun(
        { texts: [TEXTS[0] ?? {}] },
        server,
        { rfc },
      );
      assert.deepEqual(data, [
        { ...A1_HEAD, lines: ['*  from the class'] },
        { ...A2_HEAD, lines: ['*  two'] },
        { ...A2_HEAD, name: 'Z_A3', lines: [] },
      ]);
      assert.deepEqual(summary.by_route, [
        { route: 'sql', gave: 'the headers (STXH)', texts: 3 },
        { route: 'rfc', gave: 'the lines (RFC_READ_TEXT)', texts: 1 },
        { route: 'temporary-class', gave: 'the lines (READ_TEXT)', texts: 1 },
      ]);
      // The text STXH counts no line of is asked of no route.
      assert.deepEqual(
        rfc.calls.map((each) =>
          objectsOf(each.parameters.TEXT_LINES).map((text) => text.TDNAME),
        ),
        [['Z_A1', 'Z_A2']],
      );
      const source = server.sources[0] ?? '';
      assert.ok(source.includes("tdname = 'Z_A1' ) TO texts."), source);
      assert.equal(source.includes('Z_A2'), false, source);
      assert.equal(source.includes('Z_A3'), false, source);
      assert.equal(summary.unread, undefined);
    });

    it('the headers read, no way to the lines: each text with its header and lines_unread, said first naming RFC_READ_TEXT and the option', async () => {
      const server = new WorkaroundServer(set, undefined, '', headers([A1]));
      const { summary, data } = await textsRun(
        { texts: [TEXTS[0] ?? {}] },
        server,
        { temporary: NO_TEMPORARY },
      );
      const why =
        "the run's connection is no RFC one, so RFC_READ_TEXT cannot be called; the server allows no temporary objects";
      assert.deepEqual(data, [{ ...A1_HEAD, lines_unread: why }]);
      assert.equal(Object.keys(summary)[0], 'unread');
      assert.deepEqual(summary.unread, [
        {
          what: 'the lines',
          texts: ['TEXT Z_A1 ST E'],
          why,
          how: 'an RFC destination with RFC_READ_TEXT on its allow list, or start the server with --allow-workaround',
        },
      ]);
      assert.equal(summary.lines, 0);
      assert.deepEqual(classSteps(server), []);
    });

    /** A server whose SQL read is refused with `words` (not served, or served and refused). */
    class SqlRefusingServer extends WorkaroundServer {
      constructor(
        set: SetName,
        output: string,
        private readonly words: (tool: string) => string,
        /** Where given, the class's activation is refused with these words. */
        private readonly activateRefused?: string,
      ) {
        super(set, undefined, output, undefined);
      }

      override async answer(name: string, args: JsonValue): Promise<McpResult> {
        if (
          this.activateRefused !== undefined &&
          name === STEP[this.setName].activate
        ) {
          return refused(this.activateRefused);
        }
        if (name !== SQL_TOOL[this.setName]) return super.answer(name, args);
        this.statements.push(field(args, 'sql_query') ?? '');
        return refused(this.words(name));
      }
    }
    const TOOL_NOT_FOUND = (tool: string) =>
      `MCP error -32602: Tool ${tool} not found`;
    const NO_DATA_PREVIEW = () =>
      JSON.stringify({
        message:
          'Request failed with status 404: POST /sap/bc/adt/datapreview/freestyle?rowNumber=2',
        status: 404,
        request: {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=2',
        },
      });
    const NO_AUTHORITY = () => 'no authorization for STXH';

    /** STXH's field widths, as RFC_READ_TABLE cuts its rows. */
    const WIDTHS: Readonly<Record<string, number>> = {
      TDOBJECT: 10,
      TDNAME: 70,
      TDID: 4,
      TDSPRAS: 1,
      TDTITLE: 50,
      TDSTYLE: 8,
      TDFORM: 16,
      TDFDATE: 8,
      TDFUSER: 12,
      TDLDATE: 8,
      TDLUSER: 12,
      TDTXTLINES: 5,
    };

    /**
     * RFC_READ_TABLE over STXH's `rows`, each row cut at WIDTHS; a field
     * list wider than `bound` refused DATA_BUFFER_EXCEEDED, as the module
     * raises it; `dropped` left out of each part that asks for `field`. Any
     * other module answers `other`.
     */
    function readTable(
      rows: JsonObject[],
      other: FakeRfc['answer'],
      bound = 512,
      dropped?: { field: string; name: string },
    ): FakeRfc['answer'] {
      return (module, parameters) => {
        if (module !== 'RFC_READ_TABLE') return other(module, parameters);
        const asked = objectsOf(parameters.FIELDS).map((each) =>
          String(each.FIELDNAME),
        );
        if (asked.reduce((sum, name) => sum + (WIDTHS[name] ?? 0), 0) > bound) {
          return {
            error: {
              message: 'rfc_call_failed: ID:AD Type:E Number:559 STXH512',
              reason: 'rfc_call_failed',
              key: 'DATA_BUFFER_EXCEEDED',
            },
          };
        }
        const fields: JsonObject[] = [];
        let offset = 0;
        for (const name of asked) {
          fields.push({
            FIELDNAME: name,
            OFFSET: String(offset).padStart(6, '0'),
            LENGTH: String(WIDTHS[name] ?? 0).padStart(6, '0'),
          });
          offset += WIDTHS[name] ?? 0;
        }
        const kept = rows.filter(
          (row) =>
            dropped === undefined ||
            !asked.includes(dropped.field) ||
            row.TDNAME !== dropped.name,
        );
        const data = kept.map((row) => ({
          WA: asked
            .map((name) => String(row[name] ?? '').padEnd(WIDTHS[name] ?? 0))
            .join('')
            .trimEnd(),
        }));
        return { outputs: { FIELDS: fields, DATA: data } };
      };
    }

    /** The calls of RFC_READ_TABLE `rfc` took, each its fields and condition lines. */
    function tableReads(rfc: FakeRfc): { fields: string[]; lines: string[] }[] {
      return rfc.calls
        .filter((each) => each.module === 'RFC_READ_TABLE')
        .map((each) => ({
          fields: objectsOf(each.parameters.FIELDS).map((one) =>
            String(one.FIELDNAME),
          ),
          lines: objectsOf(each.parameters.OPTIONS).map((one) =>
            String(one.TEXT),
          ),
        }));
    }

    it('route rfc-table+rfc: where the server serves no SQL read, the headers by RFC_READ_TABLE, its condition in lines of at most 72, a literal whole on one; the answer as by SQL', async () => {
      for (const words of [TOOL_NOT_FOUND, NO_DATA_PREVIEW]) {
        const server = new SqlRefusingServer(set, '', words);
        const rfc = fakeRfc(
          ['RFC_READ_TABLE', 'RFC_READ_TEXT'],
          readTable(
            [A1, A2],
            reader({ Z_A1: [['*', 'one']], Z_A2: [['*', 'two']] }),
          ),
        );
        const { summary, data } = await textsRun({ texts: TEXTS }, server, {
          temporary: NO_TEMPORARY,
          rfc,
        });
        assert.deepEqual(data, [
          { ...A1_HEAD, lines: ['*  one'] },
          { ...A2_HEAD, lines: ['*  two'] },
        ]);
        assert.deepEqual(summary.by_route, [
          { route: 'rfc-table', gave: 'the headers (STXH)', texts: 2 },
          { route: 'rfc', gave: 'the lines (RFC_READ_TEXT)', texts: 2 },
        ]);
        const [read, ...more] = tableReads(rfc);
        assert.deepEqual(more, []);
        assert.deepEqual(read?.fields, Object.keys(WIDTHS));
        for (const line of read?.lines ?? []) {
          assert.ok(line.length <= 72, line);
          assert.equal(
            line.split("'").length % 2,
            1,
            `a literal split: ${line}`,
          );
        }
        assert.ok((read?.lines.length ?? 0) > 1);
        assert.equal(
          read?.lines.join(' '),
          "( tdobject = 'TEXT' AND tdname LIKE 'Z#_%' ESCAPE '#' AND tdid = 'ST' ) OR ( tdobject = 'TEXT' AND tdname = 'ZGONE' AND tdid = 'ST' AND tdspras = 'E' )",
        );
        assert.equal(server.statements.length, 1);
      }
    });

    it('route rfc-table: a key whose condition is longer than a line of RFC_READ_TABLE is left out of its read, said unread alone; the others read', async () => {
      const long = `Z${'_'.repeat(35)}*`;
      const server = new SqlRefusingServer(set, '', TOOL_NOT_FOUND);
      const rfc = fakeRfc(
        ['RFC_READ_TABLE', 'RFC_READ_TEXT'],
        readTable([A1], reader({ Z_A1: [['*', 'hello']] })),
      );
      const { summary, data } = await textsRun(
        {
          texts: [
            { object: 'TEXT', name: 'Z_A1', id: 'ST', language: 'E' },
            { object: 'TEXT', name: long, id: 'ST' },
          ],
        },
        server,
        { rfc, temporary: NO_TEMPORARY },
      );
      assert.deepEqual(data, [{ ...A1_HEAD, lines: ['*  hello'] }]);
      assert.deepEqual(summary.unread, [
        {
          what: 'the texts a pattern or a missing language names',
          texts: [`TEXT ${long} ST *`],
          why: 'the text headers (STXH): its condition is longer than a line of RFC_READ_TABLE (72 characters); the server allows no temporary objects',
          how: 'a pattern of fewer characters, or the SQL read on a release with the data preview (start the server with --enable-data-tools (and, where restrictions.allowed-tables is set, allow STXH)), or start the server with --allow-workaround',
        },
      ]);
      const reads = tableReads(rfc);
      assert.equal(reads.length, 1);
      assert.equal(
        reads[0]?.lines.some((line) => line.includes('#_')),
        false,
        JSON.stringify(reads),
      );
    });

    it('route rfc-table: a row RFC_READ_TABLE refuses as too wide is read in parts joined on the key; a row a part lacks is left out and said first', async () => {
      const server = new SqlRefusingServer(set, '', TOOL_NOT_FOUND);
      const rfc = fakeRfc(
        ['RFC_READ_TABLE', 'RFC_READ_TEXT'],
        readTable(
          [A1, A2],
          reader({ Z_A1: [['*', 'one']], Z_A2: [['*', 'two']] }),
          150,
          { field: 'TDTITLE', name: 'Z_A2' },
        ),
      );
      const { summary, data } = await textsRun(
        { texts: [TEXTS[0] ?? {}] },
        server,
        { temporary: NO_TEMPORARY, rfc },
      );
      assert.deepEqual(data, [{ ...A1_HEAD, lines: ['*  one'] }]);
      const reads = tableReads(rfc);
      // The whole list refused, then one part per field beside the key.
      assert.equal(reads.length, 1 + 8);
      for (const read of reads.slice(1)) {
        assert.deepEqual(read.fields.slice(0, 4), [
          'TDOBJECT',
          'TDNAME',
          'TDID',
          'TDSPRAS',
        ]);
        assert.equal(read.fields.length, 5);
      }
      assert.deepEqual(summary.unread, [
        {
          what: 'texts beyond those read',
          why: 'the text headers (STXH): 1 row was missing from a part of the read, split for RFC_READ_TABLE, and was left out: the table changed between the parts',
          how: 'the call again, for fewer texts (a narrower pattern or fewer keys)',
        },
      ]);
    });

    it('route rfc: no table read and no class, a whole key by its lines alone, its header said unread first; a pattern said unread; nothing created', async () => {
      const server = new SqlRefusingServer(set, '', TOOL_NOT_FOUND);
      const rfc = fakeRfc(
        ['RFC_READ_TEXT'],
        reader(
          {
            ZTEXT: [
              ['*', 'first'],
              ['/', 'second'],
            ],
          },
          [
            {
              TYPE: 'E',
              MESSAGE: 'Text ZNONE ID ST language EN not found',
              PARAMETER: 'ZNONE',
            },
          ],
        ),
      );
      const { summary, data } = await textsRun(
        {
          texts: [
            { object: 'TEXT', name: 'ZTEXT', id: 'ST', language: 'E' },
            { object: 'TEXT', name: 'ZNONE', id: 'ST', language: 'E' },
            { object: 'TEXT', name: 'Z*', id: 'ST' },
          ],
        },
        server,
        { temporary: NO_TEMPORARY, rfc },
      );
      assert.deepEqual(data, [
        {
          object: 'TEXT',
          name: 'ZTEXT',
          id: 'ST',
          language: 'E',
          lines: ['*  first', '/  second'],
        },
      ]);
      const notServed = `the text headers (STXH): the server serves no SQL read (MCP error -32602: Tool ${SQL_TOOL[set]} not found), and RFC_READ_TABLE is not on the RFC destination's allow list`;
      assert.deepEqual(summary, {
        unread: [
          {
            what: 'the texts a pattern or a missing language names',
            texts: ['TEXT Z* ST *'],
            why: `${notServed}; the server allows no temporary objects`,
            how: "RFC_READ_TABLE on the RFC destination's allow list, or start the server with --allow-workaround",
          },
          {
            what: 'the text',
            texts: ['TEXT ZNONE ST E'],
            why: `${notServed}; RFC_READ_TEXT answered no line of it: Text ZNONE ID ST language EN not found; the server allows no temporary objects`,
            how: "RFC_READ_TABLE on the RFC destination's allow list, or start the server with --allow-workaround",
          },
          {
            what: 'the title, creation and last change',
            texts: ['TEXT ZTEXT ST E'],
            why: `${notServed}; the server allows no temporary objects`,
            how: "RFC_READ_TABLE on the RFC destination's allow list, or start the server with --allow-workaround",
          },
        ],
        texts: 1,
        lines: 2,
        routes: ['rfc'],
        by_route: [
          { route: 'rfc', gave: 'the lines (RFC_READ_TEXT)', texts: 1 },
        ],
      });
      assert.deepEqual(
        rfc.calls.map((each) => each.module),
        ['RFC_READ_TEXT'],
      );
      assert.deepEqual(classSteps(server), []);
    });

    /** STXH's rows as the class writes them: R with the header, T with the title. */
    function classRows(rows: JsonObject[]): string[] {
      return rows.flatMap((row) => [
        `RST:R${row.TDOBJECT};${row.TDID};${row.TDSPRAS};${row.TDFDATE};${row.TDFUSER};${row.TDLDATE};${row.TDLUSER};${row.TDSTYLE ?? ''};${row.TDFORM ?? ''};${row.TDTXTLINES};${row.TDNAME}`,
        `RST:T${row.TDTITLE}`,
      ]);
    }

    it('route temporary-class: an SQL read served and refused is not stood in for; RFC_READ_TEXT reads the whole keys first, then one class reads STXH and, with READ_TEXT, what no route before read; a whole key STXH lacks absent', async () => {
      const beyond = { ...HEADER, TDNAME: 'ZXA1' };
      const server = new SqlRefusingServer(
        set,
        [
          ...classRows([A1, beyond]),
          'RST:X0;TEXT;ST;E;20230103;CREATOR;20240105;CHANGER;Z_A1',
          'RST:H',
          'RST:L* hello',
          'RST:END',
        ].join('\n'),
        NO_AUTHORITY,
      );
      const rfc = fakeRfc(['RFC_READ_TABLE', 'RFC_READ_TEXT'], reader({}));
      const { summary, data } = await textsRun({ texts: TEXTS }, server, {
        rfc,
      });
      assert.deepEqual(data, [{ ...A1_HEAD, lines: ['*  hello'] }]);
      assert.deepEqual(summary.absent, [
        {
          object: 'TEXT',
          name: 'ZGONE',
          id: 'ST',
          language: 'E',
          why: 'no such text',
        },
      ]);
      assert.deepEqual(summary.by_route, [
        { route: 'temporary-class', gave: 'the headers (STXH)', texts: 1 },
        { route: 'temporary-class', gave: 'the lines (READ_TEXT)', texts: 1 },
      ]);
      assert.equal(summary.unread, undefined);
      // The read was served and refused: no RFC_READ_TABLE. RFC_READ_TEXT before the class, for the whole key.
      assert.deepEqual(
        rfc.calls.map((each) => [
          each.module,
          objectsOf(each.parameters.TEXT_LINES).map((text) => text.TDNAME),
        ]),
        [['RFC_READ_TEXT', ['ZGONE']]],
      );
      assert.equal(server.sources.length, 1);
      const source = server.sources[0] ?? '';
      assert.ok(source.includes('SELECT * FROM stxh'), source);
      assert.ok(source.includes("tdname LIKE 'Z#_%' ESCAPE '#'"), source);
      assert.ok(source.includes("tdname = 'ZGONE'"), source);
      shortLines(server);
    });

    it('a whole key RFC_READ_TEXT read, no table read: the class gives its header alone, READ_TEXT never asked for it', async () => {
      const server = new SqlRefusingServer(
        set,
        [...classRows([{ ...A1, TDNAME: 'ZT' }]), 'RST:END'].join('\n'),
        NO_AUTHORITY,
      );
      const rfc = fakeRfc(['RFC_READ_TEXT'], reader({ ZT: [['*', 'text']] }));
      const { summary, data } = await textsRun(
        { texts: [{ object: 'TEXT', name: 'ZT', id: 'ST', language: 'E' }] },
        server,
        { rfc },
      );
      assert.deepEqual(data, [{ ...A1_HEAD, name: 'ZT', lines: ['*  text'] }]);
      assert.deepEqual(summary.by_route, [
        { route: 'rfc', gave: 'the lines (RFC_READ_TEXT)', texts: 1 },
        { route: 'temporary-class', gave: 'the headers (STXH)', texts: 1 },
      ]);
      assert.equal(summary.unread, undefined);
      const source = server.sources[0] ?? '';
      assert.ok(source.includes("tdname = 'ZT' ) TO done."), source);
      assert.equal(source.includes(' ) TO texts.'), false, source);
    });

    it('route temporary-class without RFC_READ_TEXT: one class selects STXH and reads each row it counts a line of with READ_TEXT', async () => {
      const empty = { ...HEADER, TDNAME: 'Z_A3', TDTXTLINES: '00000' };
      const server = new SqlRefusingServer(
        set,
        [
          ...classRows([A1, empty]),
          'RST:X0;TEXT;ST;E;20230103;CREATOR;20240105;CHANGER;Z_A1',
          'RST:H',
          'RST:L* hello',
          'RST:END',
        ].join('\n'),
        NO_AUTHORITY,
      );
      const { summary, data } = await textsRun({ texts: TEXTS }, server);
      assert.deepEqual(data, [
        { ...A1_HEAD, lines: ['*  hello'] },
        { ...A2_HEAD, name: 'Z_A3', lines: [] },
      ]);
      assert.deepEqual(summary.by_route, [
        { route: 'temporary-class', gave: 'the headers (STXH)', texts: 2 },
        { route: 'temporary-class', gave: 'the lines (READ_TEXT)', texts: 1 },
      ]);
      assert.equal(summary.unread, undefined);
      assert.equal(server.sources.length, 1);
      const source = server.sources[0] ?? '';
      assert.ok(
        source.includes('IF row-tdtxtlines <> 0 AND NOT line_exists( done['),
        source,
      );
      // A row a text listed already names is not read twice by READ_TEXT.
      assert.ok(source.includes('AND NOT line_exists( texts['), source);
      assert.ok(source.includes('APPEND row TO texts.'), source);
    });

    it('a class that ran and left a text STXH lists unread is a defect of the class, said, never read by another route after it', async () => {
      const server = new SqlRefusingServer(
        set,
        [...classRows([A1]), 'RST:END'].join('\n'),
        NO_AUTHORITY,
      );
      const { summary, data } = await textsRun({ texts: TEXTS }, server);
      const why =
        "the temporary class ran and wrote nothing of it: a defect of the class; the run's connection is no RFC one, so RFC_READ_TEXT cannot be called";
      assert.deepEqual(data, [{ ...A1_HEAD, lines_unread: why }]);
      assert.deepEqual(summary.unread, [
        {
          what: 'the lines',
          texts: ['TEXT Z_A1 ST E'],
          why,
          how: 'an RFC destination with RFC_READ_TEXT on its allow list',
        },
      ]);
      assert.equal(server.sources.length, 1);
    });

    it('every route open and none read a text: its unread entry still says how, the answers in why being what to change', async () => {
      const server = new SqlRefusingServer(
        set,
        [...classRows([A1]), 'RST:END'].join('\n'),
        NO_AUTHORITY,
      );
      const rfc = fakeRfc(['RFC_READ_TEXT'], reader({}));
      const { summary } = await textsRun({ texts: [TEXTS[0] ?? {}] }, server, {
        rfc,
      });
      const lines = objectsOf(summary.unread).find(
        (each) => each.what === 'the lines',
      );
      assert.ok(
        String(lines?.why).includes('a defect of the class'),
        JSON.stringify(summary.unread),
      );
      assert.equal(
        lines?.how,
        'every route open here was tried: what each answered, in why, is what to change',
      );
      for (const each of objectsOf(summary.unread)) {
        assert.equal(typeof each.how, 'string', JSON.stringify(each));
      }
    });

    it('lines by RFC_READ_TEXT though the class that would select STXH fails: the headers said unread with its words, no second class', async () => {
      const server = new SqlRefusingServer(
        set,
        '',
        TOOL_NOT_FOUND,
        'syntax error',
      );
      const rfc = fakeRfc(['RFC_READ_TEXT'], reader({ ZT: [['*', 'text']] }));
      const { summary, data } = await textsRun(
        {
          texts: [
            { object: 'TEXT', name: 'ZT', id: 'ST', language: 'E' },
            { object: 'TEXT', name: 'Z_*', id: 'ST' },
          ],
        },
        server,
        { rfc },
      );
      assert.deepEqual(data, [
        {
          object: 'TEXT',
          name: 'ZT',
          id: 'ST',
          language: 'E',
          lines: ['*  text'],
        },
      ]);
      const unread = objectsOf(summary.unread);
      assert.deepEqual(
        unread.map((entry) => [entry.what, entry.texts]),
        [
          [
            'the texts a pattern or a missing language names',
            ['TEXT Z_* ST *'],
          ],
          ['the title, creation and last change', ['TEXT ZT ST E']],
        ],
      );
      for (const entry of unread) {
        assert.ok(
          String(entry.why).includes(`${toolOf(step.activate)}: syntax error`),
          JSON.stringify(entry),
        );
        assert.equal(
          entry.how,
          "RFC_READ_TABLE on the RFC destination's allow list",
          JSON.stringify(entry),
        );
      }
      assert.deepEqual(summary.by_route, [
        { route: 'rfc', gave: 'the lines (RFC_READ_TEXT)', texts: 1 },
      ]);
      assert.equal(
        server.calls.filter((each) => callName(each) === step.create).length,
        1,
      );
    });

    it('where the system has no IF_OO_ADT_CLASSRUN the temporary-class route is not served: said first, no class created', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        '',
        headers([A1], []),
      );
      const { summary, data } = await textsRun(
        { texts: [TEXTS[0] ?? {}] },
        server,
      );
      const notServed =
        'the system has no IF_OO_ADT_CLASSRUN (SEOCLASS), so no temporary class can run on it: the temporary-class route is not served here';
      const why = `the run's connection is no RFC one, so RFC_READ_TEXT cannot be called; ${notServed}`;
      assert.deepEqual(data, [{ ...A1_HEAD, lines_unread: why }]);
      assert.deepEqual(summary.unread, [
        {
          what: 'the temporary-class route',
          why: notServed,
          how: 'none on this system: the headers by the SQL read or RFC_READ_TABLE, the lines by RFC_READ_TEXT',
        },
        {
          what: 'the lines',
          texts: ['TEXT Z_A1 ST E'],
          why,
          how: 'an RFC destination with RFC_READ_TEXT on its allow list',
        },
      ]);
      assert.deepEqual(classSteps(server), []);
    });

    it('a class creation ADT answers ExceptionContentHandlerNotFound is the class tools defect, not a route not served: said first with the fix as its how; no other class, none named', async () => {
      class CreateRefusingServer extends SqlRefusingServer {
        override async answer(
          name: string,
          args: JsonValue,
        ): Promise<McpResult> {
          if (name === STEP[this.setName].create) {
            return refused(
              JSON.stringify({
                status: 400,
                adt_type: 'ExceptionContentHandlerNotFound',
                messages: [{ type: 'E', text: 'No content handler found' }],
              }),
            );
          }
          return super.answer(name, args);
        }
      }
      const server = new CreateRefusingServer(set, '', TOOL_NOT_FOUND);
      const rfc = fakeRfc(['RFC_READ_TEXT'], reader({ ZT: [['*', 'text']] }));
      const { summary, data } = await textsRun(
        { texts: [{ object: 'TEXT', name: 'ZT', id: 'ST', language: 'E' }] },
        server,
        { rfc },
      );
      assert.deepEqual(data, [
        {
          object: 'TEXT',
          name: 'ZT',
          id: 'ST',
          language: 'E',
          lines: ['*  text'],
        },
      ]);
      const unread = objectsOf(summary.unread);
      assert.equal(unread[0]?.what, 'the temporary-class route');
      assert.ok(
        String(unread[0]?.why).startsWith(
          "the server's class creation sent a content type this system's ADT does not accept (ExceptionContentHandlerNotFound): a defect of the server's class tools on this release",
        ),
        JSON.stringify(unread[0]),
      );
      assert.equal(
        unread[0]?.how,
        "only a fix of the server's class tools for this release opens this route here (no option opens it)",
      );
      assert.ok(
        !JSON.stringify(summary).includes('not served'),
        JSON.stringify(summary),
      );
      assert.equal(unread[1]?.what, 'the title, creation and last change');
      assert.ok(
        String(unread[1]?.how).includes("a fix of the server's class tools"),
        JSON.stringify(unread[1]),
      );
      assert.equal(summary.class_name, undefined);
      assert.equal(
        server.calls.filter((each) => callName(each) === step.create).length,
        1,
      );
    });

    it('a class whose run fails in IF_OO_ADT_CLASSRUN~MAIN stays a class failure: the route is not said not served, the texts carry the class words', async () => {
      const words =
        'Runtime error in IF_OO_ADT_CLASSRUN~MAIN of the class: CX_SY_ITAB_LINE_NOT_FOUND';
      class RunFailingServer extends SqlRefusingServer {
        override async answer(
          name: string,
          args: JsonValue,
        ): Promise<McpResult> {
          if (name === STEP[this.setName].run) return refused(words);
          return super.answer(name, args);
        }
      }
      const server = new RunFailingServer(set, '', NO_AUTHORITY);
      const { summary, data } = await textsRun(
        { texts: [TEXTS[0] ?? {}] },
        server,
      );
      const unread = objectsOf(summary.unread);
      assert.ok(
        unread.every((each) => each.what !== 'the temporary-class route'),
        JSON.stringify(unread),
      );
      assert.ok(
        !JSON.stringify(summary).includes('is not served here'),
        JSON.stringify(summary),
      );
      assert.ok(
        JSON.stringify(data).includes('the temporary class failed:') ||
          JSON.stringify(unread).includes('the temporary class failed:'),
        JSON.stringify({ summary, data }),
      );
      assert.ok(JSON.stringify({ summary, data }).includes(words));
    });

    it('a class that fails loses nothing the routes before it gave: the lines it should have read are unread with its words, the class named', async () => {
      const server = new WorkaroundServer(set, 'activate', '', headers([A1]));
      const { summary, data } = await textsRun(
        { texts: [TEXTS[0] ?? {}] },
        server,
      );
      const created = server.calls.find(
        (each) => callName(each) === step.create,
      );
      const name = classOf(created?.args ?? null) ?? '';
      const why = `the temporary class failed: ${toolOf(step.activate)}: syntax error; the temporary class ${name} was deleted`;
      assert.deepEqual(data, [
        {
          ...A1_HEAD,
          lines_unread: `${why}; the run's connection is no RFC one, so RFC_READ_TEXT cannot be called`,
        },
      ]);
      assert.equal(objectsOf(summary.unread)[0]?.what, 'the lines');
      assert.equal(summary.class_name, name);
      assert.equal(summary.deleted, true);
    });

    it('a deletion that fails loses nothing: the texts are answered with the class left and why', async () => {
      const output = [
        'RST:X0;TEXT;ST;E;20230103;CREATOR;20240105;CHANGER;ZT',
        'RST:H',
        'RST:L* text',
        'RST:END',
      ].join('\n');
      const args = {
        texts: [{ object: 'TEXT', name: 'ZT', id: 'ST', language: 'E' }],
      };
      const fine = await textsRun(
        args,
        new WorkaroundServer(set, undefined, output, undefined),
      );
      const server = new WorkaroundServer(set, 'delete', output, undefined);
      const left = await textsRun(args, server);
      assert.deepEqual(left.data, fine.data);
      assert.equal(left.summary.deleted, false);
      assert.equal(
        left.summary.delete_failed,
        `${toolOf(step.delete)}: locked by another user`,
      );
      assert.equal(fine.summary.deleted, true);
    });

    it('what it cannot take is refused before any call', async () => {
      const refusals: Array<[JsonObject, RegExp]> = [
        [{ texts: [] }, /at least one/],
        [{ texts: [{ object: 'TEXT', name: "Z'", id: 'ST' }] }, /name must be/],
        [{ texts: [{ object: 'TEXT', name: 'Z', id: 'STXYZ' }] }, /id must be/],
        [
          { texts: [{ object: 'TEXT', name: 'Z', id: 'ST', language: 'EN' }] },
          /language must be/,
        ],
      ];
      for (const [args, words] of refusals) {
        const server = new WorkaroundServer(set, undefined, '', () => []);
        await assert.rejects(runScript(code(), args, server), words);
        assert.deepEqual(server.calls, []);
      }
    });

    it('no table read, no RFC_READ_TEXT, no class: it says what it lacks and calls nothing after the SQL read', async () => {
      const server = new SqlRefusingServer(set, '', TOOL_NOT_FOUND);
      await assert.rejects(
        runScript(code(), { texts: TEXTS }, server, undefined, {
          temporary: NO_TEMPORARY,
          rfc: fakeRfc([], () => ({ outputs: {} })),
        }),
        (error: Error) =>
          error.message.includes('RFC_READ_TABLE') &&
          error.message.includes('RFC_READ_TEXT') &&
          error.message.includes('--allow-workaround') &&
          error.message.includes('nothing was created'),
      );
      assert.deepEqual(server.calls.map(callName), [SQL_TOOL[set]]);
    });
  });
}

// ---------------------------------------------------------------------------
// read-class-enhancement by class: its class enhancements found by SQL where
// it is served, else inside the helper class

for (const set of SETS) {
  describe(`workaround/${set}/read-class-enhancement.js with class`, () => {
    const TWO = [
      'RCE:HZENH_A',
      `RCE:I${includeOf('ZENH_A')}`,
      'RCE:LENHANCEMENT 1 zenh_a.',
      `RCE:I${includeOf('ZENH_A', 'M001')}`,
      'RCE:LMETHOD m.',
      'RCE:HZENH_B',
      'RCE:END',
    ].join('\n');

    it('finds the class enhancements by SQL where served, reads each in the helper class, and names the one with no include', async () => {
      const server = new WorkaroundServer(set, undefined, TWO, (statement) =>
        statement.includes('FROM enhobj')
          ? [{ ENHNAME: 'ZENH_A' }, { ENHNAME: 'ZENH_B' }]
          : [],
      );
      const answer = await runStored(
        codeOf(set, 'read-class-enhancement'),
        { class: 'zcl_x' },
        server,
      );
      assert.ok(
        answer !== null && typeof answer === 'object' && !Array.isArray(answer),
      );
      assert.deepEqual(
        { ...answer, class_name: undefined },
        {
          class: 'ZCL_X',
          found_by: 'sql',
          enhancements: ['ZENH_A', 'ZENH_B'],
          absent: ['ZENH_B'],
          includes: [
            {
              enhancement: 'ZENH_A',
              include: includeOf('ZENH_A'),
              lines: ['ENHANCEMENT 1 zenh_a.'],
            },
            {
              enhancement: 'ZENH_A',
              include: includeOf('ZENH_A', 'M001'),
              lines: ['METHOD m.'],
            },
          ],
          routes: ['sql', 'temporary-class'],
          class_name: undefined,
          deleted: true,
        },
      );
      assert.equal(server.statements.length, 1);
      const statement = server.statements[0] ?? '';
      assert.ok(statement.includes("o~obj_name = 'ZCL_X'"), statement);
      assert.ok(statement.includes("h~enhtooltype = 'CLASENH'"), statement);
      assert.ok(statement.includes("o~version = 'A'"), statement);
      const source = server.sources[0] ?? '';
      assert.ok(source.includes("APPEND 'ZENH_A' TO enhancements."), source);
      assert.ok(source.includes("APPEND 'ZENH_B' TO enhancements."), source);
      assert.equal(source.includes('FROM enhobj'), false, source);
    });

    it('creates no class when SQL finds no class enhancement', async () => {
      const server = new WorkaroundServer(set, undefined, TWO, () => []);
      const answer = answerObject(
        await runStored(
          codeOf(set, 'read-class-enhancement'),
          { class: 'ZCL_X' },
          server,
        ),
      );
      assert.deepEqual(answer.enhancements, []);
      assert.equal(answer.found_by, 'sql');
      assert.equal(answer.class_name, undefined);
      assert.equal(
        server.calls.some((call) => callName(call) === STEP[set].create),
        false,
      );
    });

    it('finds the class enhancements inside the helper class where no SQL read is served', async () => {
      const server = new WorkaroundServer(set, undefined, TWO, undefined);
      const answer = await runStored(
        codeOf(set, 'read-class-enhancement'),
        { class: 'ZCL_X' },
        server,
      );
      assert.ok(
        answer !== null && typeof answer === 'object' && !Array.isArray(answer),
      );
      assert.equal(answer.found_by, 'class');
      assert.deepEqual(answer.enhancements, ['ZENH_A', 'ZENH_B']);
      const source = server.sources[0] ?? '';
      assert.ok(
        source.includes('SELECT DISTINCT o~enhname FROM enhobj AS o'),
        source,
      );
      assert.ok(source.includes("o~obj_name = 'ZCL_X'"), source);
      assert.equal(source.includes('APPEND'), false, source);
      for (const line of source.split('\n')) assert.ok(line.length <= 255);
    });
  });
}

// ---------------------------------------------------------------------------
// What the scripts' common parts answer

/** A run of each script that ends in its helper class: args, and the class's output. */
const CLASS_RUNS: ReadonlyArray<{
  script: string;
  args: JsonObject;
  output: string;
}> = [
  {
    script: 'read-class-enhancement',
    args: { enhancement: 'ZENH_X' },
    output: OUTPUT,
  },
  {
    script: 'read-version-history',
    args: { name: 'ZPACKAGE', type: 'DEVC' },
    output: 'RVH:V00000;;DEV;20261214;101010\nRVH:END',
  },
  {
    script: 'read-documentation',
    args: { language: 'E', documents: [{ id: 'DE', object: 'ZX' }] },
    output: 'RDO:D0;0;A;00007;E\nRDO:L* text\nRDO:END',
  },
  {
    script: 'read-application-logs',
    args: { object: 'ZOBJ' },
    output:
      'RAL:H00000000000000000042;20261214;052036;000000;DEV;ZOBJ;SUB;SE38;ZPROG;EXT\nRAL:END',
  },
  {
    script: 'read-transport-keys',
    args: { requests: ['K900001'] },
    output: 'RTK:HK900001;\nRTK:END',
  },
];

/** `count` copies of a row, each with its own number in `key`. */
function numberedRows(
  count: number,
  key: string,
  width: number,
  row: JsonObject,
): JsonObject[] {
  return Array.from({ length: count }, (_, at) => ({
    ...row,
    [key]: String(at + 1).padStart(width, '0'),
  }));
}

for (const set of SETS) {
  describe(`workaround/${set}: what was read is answered, and what was not is said`, () => {
    for (const { script, args, output } of CLASS_RUNS) {
      it(`${script}: a deletion that fails loses nothing: the result is answered with the class left and why`, async () => {
        const whole = objectOf(
          await runStored(
            codeOf(set, script),
            args,
            new WorkaroundServer(set, undefined, output, undefined),
          ),
        );
        const server = new WorkaroundServer(set, 'delete', output, undefined);
        const answer = objectOf(
          await runStored(codeOf(set, script), args, server),
        );
        const { class_name, deleted, delete_failed, ...result } = answer;
        const { class_name: gone, deleted: went, ...expected } = whole;
        assert.equal(went, true);
        assert.deepEqual(result, expected);
        assert.equal(deleted, false);
        assert.equal(
          delete_failed,
          `${toolOf(STEP[set].delete)}: locked by another user`,
        );
        const created = server.calls.find(
          (call) => callName(call) === STEP[set].create,
        );
        assert.equal(class_name, classOf(created?.args ?? null));
        assert.notEqual(class_name, gone);
      });
    }

    /** A server whose SQL read serves 2 rows at most, whatever SAP counts. */
    const short = (
      output: string,
      rowsOf: (statement: string) => JsonObject[],
    ) => new WorkaroundServer(set, undefined, output, rowsOf, {}, 2);

    it('background-jobs and read-application-logs: what is asked for twice is selected once', async () => {
      const jobs = new WorkaroundServer(set, undefined, '', () => []);
      const job = { name: 'Z_JOB', count: '12345678' };
      const gone = objectOf(
        objectOf(
          await runScript(
            codeOf(set, 'background-jobs'),
            { action: 'log', jobs: [job, { ...job }] },
            jobs,
          ),
        ).summary,
      );
      assert.equal(objectsOf(gone.absent).length, 1);
      assert.equal(
        (jobs.statements[0] ?? '').split("jobname = 'Z_JOB'").length - 1,
        1,
      );
      const logs = new WorkaroundServer(set, undefined, '', () => []);
      const missing = objectOf(
        await runStored(
          codeOf(set, 'read-application-logs'),
          { lognumbers: ['42', '0042'] },
          logs,
        ),
      );
      assert.equal(objectsOf(missing.logs).length, 1);
      assert.ok(
        logs.statements[0]?.includes("lognumber IN ( '00000000000000000042' )"),
        logs.statements[0],
      );
    });

    it('read-sapscript-texts: the escape character in a pattern is itself too', async () => {
      const server = new WorkaroundServer(set, undefined, '', () => []);
      await runScript(
        codeOf(set, 'read-sapscript-texts'),
        { texts: [{ object: 'TEXT', name: 'A#_*', id: 'ST' }] },
        server,
      );
      assert.ok(
        server.statements[0]?.includes("tdname LIKE 'A###_%' ESCAPE '#'"),
        server.statements[0],
      );
    });

    it('read-sapscript-texts: a text asked for twice is read once, another language of it on its own', async () => {
      const server = new WorkaroundServer(set, undefined, 'RST:END', undefined);
      const text = { object: 'TEXT', name: 'ZT', id: 'ST', language: 'E' };
      await runScript(
        codeOf(set, 'read-sapscript-texts'),
        {
          texts: [
            text,
            { ...text, object: 'text', language: 'e' },
            { ...text, language: 'D' },
          ],
        },
        server,
      );
      // Each language once in the class's own read of STXH.
      const source = server.sources[0] ?? '';
      assert.equal(source.split("tdname = 'ZT'").length - 1, 2, source);
    });

    it('read-documentation: a document asked for twice, by its name or as a message, is read once', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        'RDO:D0;4;;00000;\nRDO:D1;4;;00000;\nRDO:END',
        undefined,
      );
      const answer = objectOf(
        await runStored(
          codeOf(set, 'read-documentation'),
          {
            language: 'E',
            documents: [
              { id: 'NA', object: 'SY002' },
              { id: 'na', object: 'sy002', language: 'e' },
              { id: 'NA', object: 'SY002', language: 'D' },
            ],
            messages: [{ class: 'SY', number: 2 }],
          },
          server,
        ),
      );
      assert.deepEqual(
        objectsOf(answer.documents).map((document) => document.language),
        ['E', 'D'],
      );
      const source = server.sources[0] ?? '';
      assert.equal(source.split("CALL FUNCTION 'DOCU_GET'").length - 1, 2);
    });

    it('read-transport-keys: the header read asks for the requested numbers alone, in SQL and in the helper class', async () => {
      const args = { requests: ['K900001', 'K900002', 'k900001'] };
      const sql = new WorkaroundServer(set, undefined, '', () => []);
      await runStored(codeOf(set, 'read-transport-keys'), args, sql);
      assert.ok(
        sql.statements.includes(
          "SELECT trkorr, strkorr FROM e070 WHERE trkorr IN ( 'K900001', 'K900002' )",
        ),
        JSON.stringify(sql.statements),
      );
      const classRun = new WorkaroundServer(
        set,
        undefined,
        'RTK:END',
        undefined,
      );
      await runStored(codeOf(set, 'read-transport-keys'), args, classRun);
      const source = classRun.sources[0] ?? '';
      const header = source.slice(0, source.indexOf('LOOP AT headers'));
      assert.ok(header.includes('WHERE trkorr IN ('), header);
      assert.equal(header.includes('strkorr IN ('), false, header);
      // The keys are still read with those of the requests' tasks.
      assert.ok(source.includes(') OR h~strkorr IN ('), source);
    });

    it('read-documentation: lines fewer than SAP counts are said as incomplete, in the answer and in the document', async () => {
      const key = { ID: 'DE', OBJECT: 'ZX', LANGU: 'E', TYP: 'E' };
      const server = short('', (statement) =>
        statement.startsWith('SELECT h~id')
          ? numberedRows(21, 'LINE', 6, {
              ...key,
              DOKVERSION: '0001',
              DOKFORMAT: '*',
              DOKTEXT: 'text',
            })
          : [{ ...key, DOKVERSION: '0001', DOKSTATE: 'A' }],
      );
      const args = { language: 'E', documents: [{ id: 'DE', object: 'ZX' }] };
      const answer = objectOf(
        await runStored(codeOf(set, 'read-documentation'), args, server),
      );
      const said =
        'the text lines (DOKTL): 2 of the 21 rows SAP counts were read';
      assert.deepEqual(answer.incomplete, [said]);
      const document = objectsOf(answer.documents)[0];
      assert.equal(document?.incomplete, said);
      assert.deepEqual(document?.lines, ['*  text', '*  text']);
      // Asked for 20, then for the 21 counted; not again.
      assert.deepEqual(
        server.calls
          .filter(
            (call) =>
              callName(call) === SQL_TOOL[set] &&
              (field(call.args, 'sql_query') ?? '').startsWith('SELECT h~id'),
          )
          .map((call) =>
            count(call.args, set === 'core' ? 'row_number' : 'max_rows'),
          ),
        [20, 21],
      );
      assert.deepEqual(answer.unread, [
        { what: 'DE ZX, language E', why: said },
      ]);
    });

    it('read-documentation: a document not among the versions read is not said to be none', async () => {
      const server = short('', (statement) =>
        statement.startsWith('SELECT h~id')
          ? []
          : numberedRows(3, 'DOKVERSION', 4, {
              ID: 'DE',
              OBJECT: 'ZX',
              LANGU: 'E',
              TYP: 'E',
              DOKSTATE: 'A',
            }),
      );
      const answer = objectOf(
        await runStored(
          codeOf(set, 'read-documentation'),
          { language: 'E', documents: [{ id: 'DE', object: 'ZOTHER' }] },
          server,
        ),
      );
      const said =
        'the documents (DOKHL): 2 of the 3 rows SAP counts were read';
      assert.deepEqual(answer.incomplete, [said]);
      assert.equal(
        objectsOf(answer.documents)[0]?.missing,
        `not found, but ${said}`,
      );
    });

    it('read-documentation: the version read may not be the newest, nor a state the last, where the versions were not all read', async () => {
      for (const state of ['A', 'N']) {
        const key = { ID: 'DE', OBJECT: 'ZX', LANGU: 'E', TYP: 'E' };
        const server = short('', (statement) =>
          statement.startsWith('SELECT h~id')
            ? []
            : numberedRows(3, 'DOKVERSION', 4, { ...key, DOKSTATE: state }),
        );
        const answer = objectOf(
          await runStored(
            codeOf(set, 'read-documentation'),
            { language: 'E', documents: [{ id: 'DE', object: 'ZX' }] },
            server,
          ),
        );
        const said =
          'the documents (DOKHL): 2 of the 3 rows SAP counts were read';
        const document = objectsOf(answer.documents)[0];
        if (state === 'A') {
          assert.equal(
            document?.incomplete,
            `the newest active version could not be established; ${said}`,
          );
        } else {
          assert.equal(
            document?.missing,
            `no active version among those read: the newest, 2, has the state N; ${said}`,
          );
        }
      }
    });

    it('read-transport-keys: keys fewer than SAP counts are said as incomplete, in the answer and in the request', async () => {
      const server = short('', (statement) =>
        statement.startsWith('SELECT trkorr')
          ? [{ TRKORR: 'K900001', STRKORR: '' }]
          : numberedRows(30, 'AS4POS', 6, {
              TRKORR: 'K900001',
              STRKORR: '',
              TABKEY: '100',
            }),
      );
      const answer = objectOf(
        await runStored(
          codeOf(set, 'read-transport-keys'),
          { requests: ['K900001'] },
          server,
        ),
      );
      const said = 'the keys (E071K): 2 of the 30 rows SAP counts were read';
      assert.deepEqual(answer.incomplete, [said]);
      const request = objectsOf(answer.requests)[0];
      assert.equal(request?.incomplete, said);
      assert.equal(objectsOf(request?.keys).length, 2);
    });

    it('read-transport-keys: a request not among the rows read is not said to be none', async () => {
      const server = short('', (statement) =>
        statement.startsWith('SELECT trkorr')
          ? numberedRows(3, 'TRKORR', 7, { STRKORR: '' })
          : [],
      );
      const answer = objectOf(
        await runStored(
          codeOf(set, 'read-transport-keys'),
          { requests: ['K900001'] },
          server,
        ),
      );
      const said = 'the requests (E070): 2 of the 3 rows SAP counts were read';
      assert.deepEqual(objectsOf(answer.requests)[0], {
        request: 'K900001',
        keys: [],
        incomplete: `the request itself was not among the rows read; ${said}`,
      });
      assert.deepEqual(answer.incomplete, [said]);
    });

    it('background-jobs: jobs fewer than SAP counts are said as incomplete, and one asked for is not said to be none', async () => {
      const server = short('', () =>
        numberedRows(5, 'JOBCOUNT', 8, {
          JOBNAME: 'Z_JOB',
          STATUS: 'F',
          JOBLOG: 'TRIV',
        }),
      );
      const answer = objectOf(
        await runScript(
          codeOf(set, 'background-jobs'),
          {
            action: 'log',
            jobs: [
              { name: 'Z_JOB', count: '00000001' },
              { name: 'Z_JOB', count: '00000002' },
              { name: 'ZGONE', count: '00000009' },
            ],
          },
          server,
        ),
      );
      const summary = objectOf(answer.summary);
      const said = 'the jobs (TBTCO): 2 of the 5 rows SAP counts were read';
      assert.deepEqual(summary.unread, [
        { what: 'jobs beyond those read', why: said },
      ]);
      assert.equal(objectsOf(answer.data).length, 2);
      assert.deepEqual(summary.absent, [
        { name: 'ZGONE', count: '00000009', why: `not found, but ${said}` },
      ]);
      assert.equal(objectsOf(summary.by_route)[0]?.route, 'sql');
    });

    it('read-application-logs: headers fewer than SAP counts are said as incomplete, also when none was served', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        '',
        () => [{ LOGNUMBER: '1' }, { LOGNUMBER: '2' }],
        {},
        0,
      );
      const answer = objectOf(
        await runStored(
          codeOf(set, 'read-application-logs'),
          { lognumbers: ['7'] },
          server,
        ),
      );
      const said =
        'the log headers (BALHDR): 0 of the 2 rows SAP counts were read';
      assert.deepEqual(answer.incomplete, [said]);
      assert.equal(
        objectsOf(answer.logs)[0]?.missing,
        `not found, but ${said}`,
      );
    });

    it('read-sapscript-texts: headers fewer than SAP counts are said as incomplete, and one asked for is not said to be none', async () => {
      const server = short('RST:END', () =>
        numberedRows(4, 'TDNAME', 3, {
          TDOBJECT: 'TEXT',
          TDID: 'ST',
          TDSPRAS: 'E',
        }),
      );
      const answer = objectOf(
        await runScript(
          codeOf(set, 'read-sapscript-texts'),
          {
            texts: [
              { object: 'TEXT', name: '0*', id: 'ST' },
              { object: 'TEXT', name: 'ZGONE', id: 'ST', language: 'E' },
            ],
          },
          server,
        ),
      );
      const summary = objectOf(answer.summary);
      const said =
        'the text headers (STXH): 2 of the 4 rows SAP counts were read';
      assert.deepEqual(objectsOf(summary.unread)[0], {
        what: 'texts beyond those read',
        why: said,
        how: 'the call again, for fewer texts (a narrower pattern or fewer keys)',
      });
      assert.equal(objectsOf(summary.absent)[0]?.why, `not found, but ${said}`);
    });

    it('read-class-enhancement: enhancements fewer than SAP counts are said as incomplete, and none served is not said to be none', async () => {
      const rows = [{ ENHNAME: 'ZENH_X' }, { ENHNAME: 'ZENH_Y' }];
      for (const most of [1, 0]) {
        const server = new WorkaroundServer(
          set,
          undefined,
          OUTPUT,
          () => rows,
          {},
          most,
        );
        const answer = objectOf(
          await runStored(
            codeOf(set, 'read-class-enhancement'),
            { class: 'ZCL_X' },
            server,
          ),
        );
        assert.deepEqual(answer.incomplete, [
          `the class's enhancements (ENHOBJ): ${most} of the 2 rows SAP counts were read`,
        ]);
        assert.equal(answer.note, undefined);
        assert.equal(objectsOf(answer.includes).length, most === 0 ? 0 : 3);
      }
    });

    it('a count SAP gave holds over a second read that counts less or not at all, in every script that reads SQL', async () => {
      const cases: ReadonlyArray<readonly [string, JsonObject]> = [
        ['read-application-logs', { lognumbers: ['7'] }],
        ['read-class-enhancement', { class: 'ZCL_X' }],
        [
          'read-documentation',
          { language: 'E', documents: [{ id: 'DE', object: 'ZX' }] },
        ],
        [
          'background-jobs',
          { action: 'log', jobs: [{ name: 'Z_JOB', count: '12345678' }] },
        ],
        [
          'read-sapscript-texts',
          { texts: [{ object: 'TEXT', name: 'Z*', id: 'ST' }] },
        ],
        ['read-transport-keys', { requests: ['K900001'] }],
      ];
      for (const [script, args] of cases) {
        for (const second of [{ rows: [] }, { rows: [], total_rows: 0 }]) {
          const server = new ForgetfulServer(set, second);
          const { said } = await sqlScriptRun(
            script,
            codeOf(set, script),
            args,
            server,
          );
          assert.ok(
            said?.includes('0 of the 5000 rows SAP counts were read'),
            `${script}: ${said}`,
          );
        }
      }
    });

    it('a quote in a name that SQL found is doubled in the helper class', async () => {
      const cases: ReadonlyArray<
        readonly [string, JsonObject, JsonObject, string, string]
      > = [
        [
          'read-sapscript-texts',
          { texts: [{ object: 'TEXT', name: 'Z*', id: 'ST' }] },
          { TDOBJECT: 'TEXT', TDNAME: "ZO'NEIL", TDID: 'ST', TDSPRAS: 'E' },
          'RST:X0;TEXT;ST;E;;;;;ZNAME\nRST:END',
          "tdname = 'ZO''NEIL'",
        ],
        [
          'read-class-enhancement',
          { class: 'ZCL_X' },
          { ENHNAME: "ZENH'X" },
          OUTPUT,
          "APPEND 'ZENH''X' TO enhancements.",
        ],
      ];
      for (const [script, args, row, output, written] of cases) {
        const server = new WorkaroundServer(set, undefined, output, () => [
          row,
        ]);
        // read-sapscript-texts answers { summary, data }; the other its stored units.
        if (script === 'read-sapscript-texts') {
          await runScript(codeOf(set, script), args, server);
        } else {
          await runStored(codeOf(set, script), args, server);
        }
        const source = server.sources[0] ?? '';
        assert.ok(source.includes(written), `${script}:\n${source}`);
      }
    });

    it('read-transport-keys: keys that came without their request’s row are answered, and it is said', async () => {
      const server = short('', (statement) =>
        statement.startsWith('SELECT trkorr')
          ? numberedRows(3, 'TRKORR', 7, { STRKORR: '' })
          : [
              {
                TRKORR: 'K900002',
                STRKORR: 'K900001',
                AS4POS: '1',
                TABKEY: '100',
              },
            ],
      );
      const answer = objectOf(
        await runStored(
          codeOf(set, 'read-transport-keys'),
          { requests: ['K900001'] },
          server,
        ),
      );
      const request = objectsOf(answer.requests)[0];
      assert.equal(request?.missing, undefined);
      assert.deepEqual(
        objectsOf(request?.keys).map((key) => [key.task, key.key]),
        [['K900002', '100']],
      );
      assert.equal(
        request?.incomplete,
        'the request itself was not among the rows read; the requests (E070): 2 of the 3 rows SAP counts were read',
      );
    });

    it('read-documentation: lines that came without their header are answered, the newest version said not established', async () => {
      const key = { ID: 'DE', OBJECT: 'ZX', LANGU: 'E', TYP: 'E' };
      const line = { ...key, LINE: '1', DOKFORMAT: '*' };
      for (const headers of ['none', 'inactive', 'older']) {
        const server = short('', (statement) => {
          if (statement.startsWith('SELECT h~id')) {
            return [
              { ...line, DOKVERSION: '0004', DOKTEXT: 'older' },
              { ...line, DOKVERSION: '0005', DOKTEXT: 'newer' },
            ];
          }
          if (headers === 'none') {
            return numberedRows(3, 'DOKVERSION', 4, {
              ...key,
              OBJECT: 'ZY',
              DOKSTATE: 'A',
            });
          }
          const state = headers === 'inactive' ? 'N' : 'A';
          return [
            { ...key, DOKVERSION: '0004', DOKSTATE: state },
            { ...key, DOKVERSION: '0003', DOKSTATE: state },
            { ...key, DOKVERSION: '0005', DOKSTATE: 'A' },
          ];
        });
        const answer = objectOf(
          await runStored(
            codeOf(set, 'read-documentation'),
            { language: 'E', documents: [{ id: 'DE', object: 'ZX' }] },
            server,
          ),
        );
        assert.deepEqual(
          objectsOf(answer.documents)[0],
          {
            id: 'DE',
            object: 'ZX',
            language: 'E',
            type: 'E',
            version: 5,
            lines: ['*  newer'],
            incomplete:
              'the newest active version could not be established; the documents (DOKHL): 2 of the 3 rows SAP counts were read',
          },
          headers,
        );
      }
    });

    it('read-documentation: a message and the same document named with type E are one DOCU_GET, both answered', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        'RDO:D0;0;A;00002;E\nRDO:L* text\nRDO:D1;4;;00000;\nRDO:END',
        undefined,
      );
      const answer = objectOf(
        await runStored(
          codeOf(set, 'read-documentation'),
          {
            language: 'E',
            documents: [
              { id: 'NA', object: 'ZMSG001', type: 'E' },
              { id: 'NA', object: 'ZMSG001', type: 'T' },
            ],
            messages: [{ class: 'ZMSG', number: 1 }],
          },
          server,
        ),
      );
      const source = server.sources[0] ?? '';
      assert.equal(source.split("CALL FUNCTION 'DOCU_GET'").length - 1, 2);
      assert.deepEqual(
        objectsOf(answer.documents).map((document) => [
          document.object,
          document.lines === undefined,
        ]),
        [
          ['ZMSG001', false],
          ['ZMSG001', true],
          ['ZMSG001', false],
        ],
      );
    });

    it('rows a first read brought are kept where the second is refused or shorter, in every script that reads SQL', async () => {
      const key = { ID: 'DE', OBJECT: 'ZX', LANGU: 'E', TYP: 'E' };
      const cases: ReadonlyArray<
        readonly [
          string,
          JsonObject,
          JsonObject,
          string,
          (answer: JsonObject) => boolean,
        ]
      > = [
        [
          'read-application-logs',
          { lognumbers: ['7'] },
          { LOGNUMBER: '00000000000000000007' },
          'RAL:END',
          (answer) => objectsOf(answer.logs)[0]?.missing === undefined,
        ],
        [
          'read-class-enhancement',
          { class: 'ZCL_X' },
          { ENHNAME: 'ZENH_X' },
          OUTPUT,
          (answer) => objectsOf(answer.includes).length === 3,
        ],
        [
          'read-documentation',
          { language: 'E', documents: [{ id: 'DE', object: 'ZX' }] },
          {
            ...key,
            DOKVERSION: '0001',
            DOKSTATE: 'A',
            LINE: '1',
            DOKFORMAT: '*',
            DOKTEXT: 'text',
          },
          '',
          (answer) =>
            listOf(objectsOf(answer.documents)[0] ?? {}, 'lines').length > 0,
        ],
        [
          'background-jobs',
          { action: 'log', jobs: [{ name: 'Z_JOB', count: '12345678' }] },
          { JOBNAME: 'Z_JOB', JOBCOUNT: '12345678', STATUS: 'F' },
          'RJL:J0;0\nRJL:END',
          (answer) => objectsOf(answer.jobs)[0]?.status !== undefined,
        ],
        [
          'read-sapscript-texts',
          { texts: [{ object: 'TEXT', name: 'Z*', id: 'ST' }] },
          { TDOBJECT: 'TEXT', TDNAME: 'ZT', TDID: 'ST', TDSPRAS: 'E' },
          'RST:X0;TEXT;ST;E;;;;;ZT\nRST:END',
          (answer) => objectsOf(answer.texts)[0]?.name === 'ZT',
        ],
        [
          'read-transport-keys',
          { requests: ['K900001'] },
          { TRKORR: 'K900001', STRKORR: '', AS4POS: '1', TABKEY: '100' },
          '',
          (answer) => objectsOf(objectsOf(answer.requests)[0]?.keys).length > 0,
        ],
      ];
      for (const [script, args, row, output, kept] of cases) {
        for (const counted of [true, false]) {
          for (const second of [
            refused('no more'),
            ok({ rows: [] }),
            ok({ rows: [], total_rows: 0 }),
          ]) {
            // As many rows as were asked for, so a second read follows.
            const server = new ReplyingServer(set, output, (_, before) =>
              before > 0
                ? second
                : ok({
                    rows: Array.from({ length: 20 }, () => row),
                    ...(counted ? { total_rows: 5000 } : {}),
                  }),
            );
            const { answer, said } = await sqlScriptRun(
              script,
              codeOf(set, script),
              args,
              server,
            );
            const label = `${script}, counted ${counted}, ${JSON.stringify(second)}`;
            assert.ok(kept(answer), `${label}: ${JSON.stringify(answer)}`);
            assert.ok(
              said.includes(
                counted
                  ? '20 of the 5000 rows SAP counts were read'
                  : 'only the first 20 rows were read',
              ),
              `${label}: ${said}`,
            );
            assert.equal(said.includes('no more'), second.isError === true);
          }
        }
      }
    });

    it('read-transport-keys: keys that came are answered where the read of the requests was refused, which is said', async () => {
      const server = new ReplyingServer(set, 'RTK:END', (statement) =>
        statement.startsWith('SELECT trkorr')
          ? refused('no authorization for E070')
          : ok({
              rows: [
                {
                  TRKORR: 'K900001',
                  STRKORR: '',
                  AS4POS: '1',
                  TABKEY: '100',
                },
              ],
              total_rows: 1,
            }),
      );
      const answer = objectOf(
        await runStored(
          codeOf(set, 'read-transport-keys'),
          { requests: ['K900001'] },
          server,
        ),
      );
      assert.deepEqual(answer.routes, ['sql']);
      assert.equal(server.sources.length, 0);
      const said =
        'the requests (E070): the read was refused: no authorization for E070';
      assert.deepEqual(answer.incomplete, [said]);
      const request = objectsOf(answer.requests)[0];
      assert.equal(objectsOf(request?.keys)[0]?.key, '100');
      assert.equal(
        request?.incomplete,
        `the request itself was not among the rows read; ${said}`,
      );
    });

    it('read-documentation: text that came is answered where the read of the headers was refused, which is said', async () => {
      const server = new ReplyingServer(set, 'RDO:END', (statement) =>
        statement.startsWith('SELECT h~id')
          ? ok({
              rows: [
                {
                  ID: 'DE',
                  OBJECT: 'ZX',
                  LANGU: 'E',
                  TYP: 'E',
                  DOKVERSION: '0002',
                  LINE: '1',
                  DOKFORMAT: '*',
                  DOKTEXT: 'text',
                },
              ],
              total_rows: 1,
            })
          : refused('no authorization for DOKHL'),
      );
      const answer = objectOf(
        await runStored(
          codeOf(set, 'read-documentation'),
          { language: 'E', documents: [{ id: 'DE', object: 'ZX' }] },
          server,
        ),
      );
      assert.deepEqual(answer.routes, ['sql']);
      const said =
        'the documents (DOKHL): the read was refused: no authorization for DOKHL';
      assert.deepEqual(answer.incomplete, [said]);
      const document = objectsOf(answer.documents)[0];
      assert.deepEqual(document?.lines, ['*  text']);
      assert.equal(
        document?.incomplete,
        `the newest active version could not be established; ${said}`,
      );
    });

    it('where the read of the headers was refused and nothing else came, the helper class reads', async () => {
      const cases: ReadonlyArray<readonly [string, JsonObject, string]> = [
        ['read-transport-keys', { requests: ['K900001'] }, 'RTK:END'],
        [
          'read-documentation',
          { language: 'E', documents: [{ id: 'DE', object: 'ZX' }] },
          'RDO:D0;4;;00000;\nRDO:END',
        ],
      ];
      for (const [script, args, output] of cases) {
        const server = new ReplyingServer(set, output, (statement) =>
          statement.startsWith('SELECT trkorr') ||
          statement.startsWith('SELECT id')
            ? refused('no')
            : ok({ rows: [], total_rows: 0 }),
        );
        const answer = objectOf(
          await runStored(codeOf(set, script), args, server),
        );
        assert.deepEqual(answer.routes, ['temporary-class'], script);
      }
    });
  });
}

/** A fake RFC destination allowing `modules`, answering each call with `answer`. */
function fakeRfc(
  modules: readonly string[],
  answer: FakeRfc['answer'],
): FakeRfc {
  return { modules, calls: [], answer };
}

/** Arguments each workaround script takes, for a run that reaches its first read. */
const SOME_ARGS: Readonly<Record<string, JsonObject>> = {
  'read-application-logs': { lognumbers: ['42'] },
  'read-class-enhancement': { enhancement: 'ZENH_X' },
  'read-documentation': {
    language: 'E',
    documents: [{ id: 'DE', object: 'ZDTEL' }],
  },
  'read-sapscript-texts': {
    texts: [{ object: 'TEXT', name: 'ZTEXT', id: 'ST', language: 'E' }],
  },
  'read-transport-keys': { requests: ['K900001'] },
  'read-version-history': { name: 'ZPROG', type: 'REPS', version: 2 },
};

for (const set of SETS) {
  describe(`workaround/${set}: without --allow-workaround`, () => {
    const step = STEP[set];

    for (const [script, args] of Object.entries(SOME_ARGS)) {
      it(`${script}: where no other way is there, it says what it lacks, naming the parameter, and creates nothing`, async () => {
        // No SQL read served, no RFC destination.
        const server = new WorkaroundServer(set, undefined, '', undefined);
        const failed = assert.rejects(
          runStored(codeOf(set, script), args, server, undefined, {
            temporary: NO_TEMPORARY,
          }),
          (error: Error) =>
            error.message.includes('--allow-workaround') &&
            error.message.includes('nothing was created'),
        );
        await failed;
        assert.equal(
          server.calls.some((call) => callName(call) === step.create),
          false,
        );
      });
    }

    it('read-application-logs: the headers by SQL and the messages over RFC, no class', async () => {
      const server = new WorkaroundServer(set, undefined, '', () => [
        {
          LOGNUMBER: '00000000000000000042',
          OBJECT: 'ZOBJ',
          SUBOBJECT: 'SUB',
          EXTNUMBER: 'EXT',
          ALDATE: '20261214',
          ALTIME: '052036',
          ALUSER: 'DEV',
          ALTCODE: 'SE38',
          ALPROG: 'ZPROG',
          MSG_CNT_AL: '000003',
        },
      ]);
      const rfc = fakeRfc(['BAPI_APPLICATIONLOG_GETDETAIL'], () => ({
        outputs: {
          RETURN: { TYPE: '', ID: '', NUMBER: '000', MESSAGE: '' },
          LOGDATA: [
            {
              LOGNUMBER: '00000000000000000042',
              MSGNUMBER: '000002',
              TYPE: 'W',
              ID: 'ZMSG',
              NUMBER: '002',
              MESSAGE: 'second',
            },
            {
              LOGNUMBER: '00000000000000000042',
              MSGNUMBER: '000001',
              TYPE: 'E',
              ID: 'ZMSG',
              NUMBER: '001',
              MESSAGE: '',
              MESSAGE_V1: 'A',
              MESSAGE_V2: '',
              MESSAGE_V3: '',
              MESSAGE_V4: '',
            },
          ],
        },
      }));
      const answer = answerObject(
        await runStored(
          codeOf(set, 'read-application-logs'),
          { lognumbers: ['42'] },
          server,
          undefined,
          { temporary: NO_TEMPORARY, rfc },
        ),
      );
      assert.deepEqual(answer.routes, ['sql', 'rfc']);
      const [log] = objectsOf(answer.logs as JsonValue);
      assert.deepEqual(log?.messages, [
        {
          type: 'E',
          message: 'ZMSG/001',
          text: '',
          variables: ['A', '', '', ''],
        },
        { type: 'W', message: 'ZMSG/002', text: 'second' },
      ]);
      assert.equal(log?.unread, 'its header counts 3 messages, 2 were read');
      assert.deepEqual(rfc.calls, [
        {
          module: 'BAPI_APPLICATIONLOG_GETDETAIL',
          parameters: { LOGKEYS: [{ LOGNUMBER: '00000000000000000042' }] },
        },
      ]);
      assert.deepEqual(classSteps(server), []);
    });

    it('read-application-logs: the headers by SQL, the module not allowed: it names the module and the parameter', async () => {
      const server = new WorkaroundServer(set, undefined, '', () => [
        { LOGNUMBER: '00000000000000000042', MSG_CNT_AL: '000001' },
      ]);
      await assert.rejects(
        runStored(
          codeOf(set, 'read-application-logs'),
          { lognumbers: ['42'] },
          server,
          undefined,
          {
            temporary: NO_TEMPORARY,
            rfc: fakeRfc([], () => ({ outputs: {} })),
          },
        ),
        (error: Error) =>
          error.message.includes('BAPI_APPLICATIONLOG_GETDETAIL') &&
          error.message.includes('--allow-workaround'),
      );
      assert.deepEqual(classSteps(server), []);
    });

    it('read-version-history: the directory by SQL, a REPS version over RFC, a version SAP lacks missing; no class', async () => {
      const server = new WorkaroundServer(set, undefined, '', () => [
        {
          VERSNO: '00002',
          KORRNUM: 'K900002',
          AUTHOR: 'DEV',
          DATUM: '20240405',
          ZEIT: '175712',
        },
        {
          VERSNO: '00000',
          KORRNUM: 'K900003',
          AUTHOR: 'DEV',
          DATUM: '20240406',
          ZEIT: '101010',
          // Row 0 is the newest stored version, listed after this number.
          LASTVERSNO: '00002',
        },
      ]);
      const rfc = fakeRfc(
        ['SVRS_GET_VERSION_REPS_40'],
        (_module, parameters) =>
          parameters.VERSNO === '00002'
            ? {
                outputs: {
                  REPOS_TAB: [{ LINE: 'REPORT zprog.' }, { LINE: 'WRITE 1.' }],
                },
              }
            : {
                error: {
                  message: 'rfc_call_failed: NO_VERSION',
                  reason: 'rfc_call_failed',
                  key: 'NO_VERSION',
                },
              },
      );
      const run = (version: number) =>
        runStored(
          codeOf(set, 'read-version-history'),
          { name: 'zprog', type: 'reps', version },
          server,
          undefined,
          { temporary: NO_TEMPORARY, rfc },
        );
      const answer = answerObject(await run(2));
      assert.deepEqual(answer.routes, ['sql', 'rfc']);
      assert.deepEqual(answer.versions, [
        {
          version: 2,
          request: 'K900002',
          author: 'DEV',
          date: '2024-04-05',
          time: '17:57:12',
        },
        {
          version: 3,
          request: 'K900003',
          author: 'DEV',
          date: '2024-04-06',
          time: '10:10:10',
        },
      ]);
      assert.deepEqual(answer.code, [
        { include: 'ZPROG', version: 2, lines: ['REPORT zprog.', 'WRITE 1.'] },
      ]);
      const absent = answerObject(await run(7));
      assert.deepEqual(absent.code, [
        {
          include: 'ZPROG',
          version: 7,
          missing: 'no such version (SVRS_GET_VERSION_REPS_40: NO_VERSION)',
        },
      ]);
      assert.ok(
        server.statements[0]?.includes(
          "objtype = 'REPS' AND objname = 'ZPROG'",
        ),
      );
      assert.deepEqual(classSteps(server), []);
    });

    it('read-version-history: a data element’s and a domain’s version over RFC, initial fields left out, a version SAP lacks missing; no class', async () => {
      const server = new WorkaroundServer(set, undefined, '', () => []);
      const asked: string[] = [];
      const rfc = fakeRfc(
        ['SVRS_GET_VERSION_DTED_40', 'SVRS_GET_VERSION_DOMD_40'],
        (module, parameters) => {
          asked.push(`${module} ${String(parameters.VERSNO)}`);
          if (parameters.VERSNO === '00007') {
            return {
              error: {
                message: 'rfc_call_failed: NO_VERSION',
                reason: 'rfc_call_failed',
                key: 'NO_VERSION',
              },
            };
          }
          return module === 'SVRS_GET_VERSION_DTED_40'
            ? {
                outputs: {
                  DD04V_TAB: [
                    {
                      ROLLNAME: 'ZDE_X',
                      DOMNAME: 'ZDOM_X',
                      MEMORYID: '',
                      HEADLEN: '18',
                      SCRLEN1: '00',
                      AS4USER: 'DEVELOPER',
                      AS4DATE: '20250625',
                      AS4TIME: '152910',
                      DTELMASTER: 'E',
                      DATATYPE: 'CHAR',
                      LENG: '000040',
                      DECIMALS: '000000',
                      OUTPUTLEN: '000040',
                    },
                  ],
                  DD04TV_TAB: [
                    {
                      DDLANGUAGE: 'E',
                      DDTEXT: 'Material number',
                      REPTEXT: 'Material',
                      SCRTEXT_S: 'Mat.',
                      SCRTEXT_M: '',
                    },
                  ],
                },
              }
            : {
                outputs: {
                  DD01V_TAB: [
                    {
                      DATATYPE: 'NUMC',
                      LENG: '000001',
                      OUTPUTLEN: '000001',
                      DECIMALS: '000000',
                    },
                  ],
                  DD01TV_TAB: [],
                  DD07V_TAB: [
                    { VALPOS: '0001', DOMVALUE_L: '0', DOMVALUE_H: '' },
                  ],
                  DD07TV_TAB: [
                    { VALPOS: '0001', DDLANGUAGE: 'E', DDTEXT: 'none' },
                  ],
                },
              };
        },
      );
      const run = async (type: string, version: number) =>
        answerObject(
          await runStored(
            codeOf(set, 'read-version-history'),
            { name: type === 'DTEL' ? 'ZDE_X' : 'ZDOM_X', type, version },
            server,
            undefined,
            { temporary: NO_TEMPORARY, rfc },
          ),
        );
      const element = await run('DTEL', 1);
      assert.deepEqual(element.routes, ['sql', 'rfc']);
      assert.deepEqual(element.definition, {
        version: 1,
        lines: [
          'Data element ZDE_X',
          'Domain: ZDOM_X',
          'Type: CHAR, length 40, output length 40',
          'Original language: E',
          'Last changed: DEVELOPER, 2025-06-25 15:29:10',
          "Texts (E): description 'Material number'; short 'Mat.'; heading 'Material' (18)",
        ],
      });
      // The fixed value 0 is a value, not an initial number.
      const domain = await run('DOMA', 0);
      assert.ok(
        (domain.definition as { lines: string[] }).lines.includes(
          "  '0': 'none' (E)",
        ),
        JSON.stringify(domain.definition),
      );
      const absent = await run('DTEL', 7);
      assert.deepEqual(absent.definition, {
        version: 7,
        missing: 'no such version (SVRS_GET_VERSION_DTED_40: NO_VERSION)',
      });
      assert.deepEqual(asked, [
        'SVRS_GET_VERSION_DTED_40 00001',
        'SVRS_GET_VERSION_DOMD_40 00000',
        'SVRS_GET_VERSION_DTED_40 00007',
      ]);
      assert.deepEqual(classSteps(server), []);
    });

    it('read-version-history: the directory alone by SQL, no class', async () => {
      const server = new WorkaroundServer(set, undefined, '', () => []);
      const answer = answerObject(
        await runStored(
          codeOf(set, 'read-version-history'),
          { name: 'ZPACK', type: 'DEVC' },
          server,
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      assert.deepEqual(answer.routes, ['sql']);
      assert.deepEqual(answer.versions, []);
      assert.deepEqual(classSteps(server), []);
    });
  });
}

// ---------------------------------------------------------------------------
// screens: read by SQL and RPY_DYNPRO_READ in the temporary class; write by RPY_DYNPRO_INSERT

/** The rows of the screen tables, by the statement read: D020S, D020T, D021T. */
function screenRows(statement: string): JsonObject[] {
  if (statement.includes('FROM d020s')) {
    return [
      { PROG: 'ZPROG', DNUM: '0200', TYPE: 'I' },
      // A normal screen: D020S holds a blank; the header's type is taken where it was read.
      { PROG: 'ZPROG', DNUM: '0100', TYPE: '' },
    ];
  }
  if (statement.includes('FROM d020t')) {
    return [
      { PROG: 'ZPROG', DYNR: '0100', LANG: 'E', DTXT: 'Order; entry' },
      { PROG: 'ZPROG', DYNR: '0100', LANG: 'D', DTXT: 'Auftrag' },
    ];
  }
  if (statement.includes('FROM d021t')) {
    return [
      {
        PROG: 'ZPROG',
        DYNR: '0100',
        LANG: 'E',
        FLDN: 'VBAK-VBELN',
        DTXT: 'Order',
      },
      {
        PROG: 'ZPROG',
        DYNR: '0100',
        LANG: 'D',
        FLDN: 'VBAK-VBELN',
        DTXT: 'Auftrag',
      },
      { PROG: 'ZPROG', DYNR: '0100', LANG: 'E', FLDN: 'BOX', DTXT: 'Box' },
    ];
  }
  return [];
}

/** What the class writes for ZPROG 0100 (read) and 0200 (refused, sy-subrc 2). */
const SCREEN_OUTPUT = [
  'RSC:S0;ZPROG;0100;',
  'RSC:H',
  'RSC:VPROGRAM=ZPROG',
  'RSC:VSCREEN=0100',
  'RSC:VDESCRIPT=Order; entry',
  'RSC:VTYPE=N',
  'RSC:VNEXTSCREEN=0100',
  'RSC:C',
  'RSC:VTYPE=SCREEN',
  'RSC:VNAME=SCREEN',
  'RSC:F',
  'RSC:VCONT_TYPE=SCREEN',
  'RSC:VNAME=VBAK-VBELN',
  'RSC:VTEXT=__________',
  'RSC:VINPUT_FLD=X',
  'RSC:LPROCESS BEFORE OUTPUT.',
  'RSC:L  MODULE status_0100.',
  'RSC:L',
  'RSC:P',
  'RSC:VNAME=P1',
  'RSC:S2;ZPROG;0200;I',
  'RSC:END',
].join('\n');

/** ZPROG 0100's list facts: type, titles and field texts. */
const SCREEN_0100 = {
  program: 'ZPROG',
  screen: '0100',
  type: 'N',
  titles: { E: 'Order; entry', D: 'Auftrag' },
  field_texts: {
    BOX: { E: 'Box' },
    'VBAK-VBELN': { E: 'Order', D: 'Auftrag' },
  },
};

/** What RPY_DYNPRO_READ gave of ZPROG 0100, as answered. */
const DETAILS_0100 = {
  header: { descript: 'Order; entry', type: 'N', nextscreen: '0100' },
  containers: [{ type: 'SCREEN', name: 'SCREEN' }],
  fields: [
    {
      cont_type: 'SCREEN',
      name: 'VBAK-VBELN',
      text: '__________',
      input_fld: 'X',
    },
  ],
  flow_logic: ['PROCESS BEFORE OUTPUT.', '  MODULE status_0100.', ''],
  params: [{ name: 'P1' }],
};

const UNREAD_0200 = {
  what: 'the header, containers, fields and flow logic of ZPROG 0200',
  why: 'the header, containers, fields and flow logic: RPY_DYNPRO_READ raised NOT_FOUND: no such screen',
};

/** The screen a write takes: ZPROG 0100 in the read's shape. */
const WRITTEN = {
  program: 'zprog',
  screen: '100',
  header: {
    language: 'E',
    descript: "Order's `entry`",
    type: 'N',
    nextscreen: '0100',
    lines: '010',
    columns: '040',
  },
  containers: [{ type: 'SCREEN', name: 'SCREEN' }],
  fields: [
    {
      cont_type: 'SCREEN',
      cont_name: 'SCREEN',
      type: 'TEXT',
      name: 'TXT',
      text: 'Hello',
      line: '002',
      column: 2,
      input_fld: false,
    },
  ],
  flow_logic: ['PROCESS BEFORE OUTPUT.', 'PROCESS AFTER INPUT.'],
};

/** What the write's class writes: the screen was there (`existed`) or not, RPY_DYNPRO_INSERT's sy-subrc, then the screen read back. */
function writeOutput(
  existed: boolean,
  subrc = '0',
  extra: readonly string[] = [],
): string {
  return [
    `RSC:E${existed ? 'X' : ''}`,
    ...extra,
    `RSC:W${subrc}`,
    ...(subrc === '0'
      ? [
          'RSC:S0;ZPROG;0100;',
          'RSC:H',
          'RSC:VPROGRAM=ZPROG',
          'RSC:VSCREEN=0100',
          'RSC:VTYPE=N',
          'RSC:VDESCRIPT=Order',
          'RSC:F',
          'RSC:VNAME=TXT',
          'RSC:F',
          'RSC:VTYPE=OKCODE',
          'RSC:LPROCESS BEFORE OUTPUT.',
          'RSC:LPROCESS AFTER INPUT.',
        ]
      : []),
    'RSC:END',
  ].join('\n');
}

/** An SQL read that refuses D021T with `words` and answers the other screen tables. */
function refusingTexts(words: string): (statement: string) => McpResult {
  return (statement) =>
    statement.includes('FROM d021t')
      ? refused(words)
      : ok({
          rows: screenRows(statement),
          total_rows: screenRows(statement).length,
        });
}

/** A byte field of an RFC row: one byte, or two with the high one first. */
const rawOf = (...bytes: number[]): JsonObject => ({
  $base64: Buffer.from(bytes).toString('base64'),
});

/** A D021S row as SVRS_GET_VERSION_DYNP_40 answers it over RFC: an element at line 2, column 5, with `set` of its own. */
const elementRow = (set: JsonObject): JsonObject => ({
  FNAM: '',
  FTYPE: 'TEXT',
  FILL: '',
  LTYP: '',
  STXT: '',
  TYPE: 'CHAR',
  LINE: rawOf(2),
  COLN: rawOf(5),
  LENG: rawOf(10),
  LANF: rawOf(0),
  FLG1: rawOf(0),
  FLG3: rawOf(0),
  // FMB1GES and FMB1NUM: no input.
  FMB1: rawOf(0x30),
  RES1: '',
  ...set,
});

/** D021S-RES1 with a function code at its place (D021S_RES1-FUNCCODE). */
const withCode = (code: string): string => `${' '.repeat(168)}${code}`;

const ELEMENT_ROWS: readonly JsonObject[] = [
  elementRow({ FNAM: 'LABEL', STXT: 'Order' }),
  elementRow({
    FNAM: 'VBAK-VBELN',
    FTYPE: 'I/O',
    STXT: '__________',
    FLG1: rawOf(0xa0),
    FLG3: rawOf(0xa0),
    FMB1: rawOf(0),
  }),
  elementRow({
    FNAM: 'SHOWN',
    FTYPE: 'I/O',
    GRP1: '',
    GRP4: 'ATL',
    FLG1: rawOf(0x80),
    FLG3: rawOf(0x80),
  }),
  elementRow({
    FNAM: 'SAVE',
    FTYPE: 'PUSH',
    FILL: 'P',
    STXT: 'Save',
    FLG1: rawOf(0x80),
    FLG3: rawOf(0x80),
    RES1: withCode('SAVE'),
  }),
  // An element that is no template is no output, whatever its FLG3 says.
  elementRow({ FNAM: 'BOX', FTYPE: 'FRAME', FILL: 'R', FLG3: rawOf(0x80) }),
  elementRow({ FNAM: 'ITEMS', FTYPE: 'TABLE', FILL: 'T', LANF: rawOf(101) }),
  // In a table control COLN is the column's number.
  elementRow({
    FNAM: 'POSNR',
    FTYPE: 'I/O',
    LTYP: 'T',
    TYPE: 'NUMC',
    COLN: rawOf(1),
    LANF: rawOf(101),
    FMB1: rawOf(0),
  }),
  elementRow({ FNAM: 'TABS', FTYPE: 'TBSTR', FILL: 'I', LANF: rawOf(102) }),
  // A subscreen area in a tabstrip stands at a column of the screen.
  elementRow({
    FNAM: 'AREA',
    FTYPE: 'SUBSC',
    FILL: 'B',
    LTYP: 'I',
    LANF: rawOf(102),
    LENG: rawOf(1, 4),
  }),
  elementRow({ FNAM: 'LOOPED', LANF: rawOf(103) }),
  elementRow({ FNAM: 'OK_CODE', FTYPE: 'OK', LTYP: 'O', FMB1: rawOf(0) }),
];

const AT = { line: 2, column: 4, length: 10 };
const ELEMENTS: readonly JsonObject[] = [
  { type: 'TEXT', name: 'LABEL', text: 'Order', ...AT, format: 'CHAR' },
  {
    type: 'I/O',
    name: 'VBAK-VBELN',
    text: '__________',
    ...AT,
    format: 'CHAR',
    input: true,
    required: true,
    output: true,
    from_dictionary: true,
  },
  {
    type: 'I/O',
    name: 'SHOWN',
    text: '',
    ...AT,
    format: 'CHAR',
    output: true,
    group4: 'ATL',
  },
  {
    type: 'PUSH',
    name: 'SAVE',
    text: 'Save',
    ...AT,
    format: 'CHAR',
    output: true,
    function_code: 'SAVE',
  },
  { type: 'FRAME', name: 'BOX', text: '', ...AT, format: 'CHAR' },
  { type: 'TABLE', name: 'ITEMS', text: '', ...AT },
  {
    type: 'I/O',
    name: 'POSNR',
    text: '',
    ...AT,
    column: 1,
    format: 'NUMC',
    input: true,
    in: 'ITEMS',
  },
  { type: 'TBSTR', name: 'TABS', text: '', ...AT },
  { type: 'SUBSC', name: 'AREA', text: '', ...AT, length: 260, in: 'TABS' },
  {
    type: 'TEXT',
    name: 'LOOPED',
    text: '',
    ...AT,
    format: 'CHAR',
    step_loop: true,
  },
  {
    type: 'OK',
    name: 'OK_CODE',
    text: '',
    length: 10,
    format: 'CHAR',
    input: true,
  },
];

const SCREEN_MODULE = 'SVRS_GET_VERSION_DYNP_40';

/** An RFC destination that reads ZPROG 0100 and answers `second` for 0200. */
const screenRfc = (second: ReturnType<FakeRfc['answer']>): FakeRfc =>
  fakeRfc([SCREEN_MODULE], (_module, parameters) =>
    String(parameters.OBJECT_NAME).endsWith('0100')
      ? {
          outputs: {
            D021S_TAB: [...ELEMENT_ROWS],
            D022S_TAB: [
              { LINE: 'PROCESS BEFORE OUTPUT.' },
              { LINE: '  MODULE status_0100.' },
            ],
          },
        }
      : second,
  );

for (const set of SETS) {
  describe(`workaround/${set}/screens.js`, () => {
    const code = () => codeOf(set, 'screens');
    const step = STEP[set];

    it('read: the list, titles and field texts by SQL, the header, fields and flow logic by RPY_DYNPRO_READ in one class, deleted; answers { summary, data }, the unread screen first', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        SCREEN_OUTPUT,
        screenRows,
      );
      const answer = objectOf(
        await runScript(
          code(),
          { action: 'read', programs: ['zprog', 'ZNONE'] },
          server,
        ),
      );
      const summary = objectOf(answer.summary);
      const className = String(summary.class_name);
      assert.ok(
        className.startsWith('ZCL_TMP_RSC_') && className.length === 20,
        className,
      );
      assert.deepEqual(
        { ...summary, class_name: undefined },
        {
          routes: ['sql', 'temporary-class'],
          unread: [UNREAD_0200],
          screens: [
            {
              program: 'ZPROG',
              screen: '0100',
              type: 'N',
              field_texts: 2,
              fields: 1,
              flow_lines: 3,
              routes: ['sql', 'temporary-class'],
            },
            {
              program: 'ZPROG',
              screen: '0200',
              type: 'I',
              field_texts: 0,
              routes: ['sql'],
            },
          ],
          absent: ['ZNONE'],
          class_name: undefined,
          deleted: true,
        },
      );
      assert.deepEqual(answer.data, [
        { ...SCREEN_0100, ...DETAILS_0100 },
        {
          program: 'ZPROG',
          screen: '0200',
          type: 'I',
          titles: {},
          field_texts: {},
          unread: UNREAD_0200.why,
        },
      ]);
      assert.equal(server.statements.length, 3);
      for (const statement of server.statements) {
        assert.ok(
          statement.includes("prog IN ( 'ZPROG', 'ZNONE' )"),
          statement,
        );
      }
      const source = server.sources[0] ?? '';
      for (const fragment of [
        "APPEND VALUE #( prog = 'ZPROG' dnum = '0100' type = '' ) TO screens.",
        "APPEND VALUE #( prog = 'ZPROG' dnum = '0200' type = 'I' ) TO screens.",
        "CALL FUNCTION 'RPY_DYNPRO_READ'",
        'TABLES containers = containers fields_to_containers = fields flow_logic = flow params = params',
      ]) {
        assert.ok(source.includes(fragment), fragment);
      }
      // The SQL read gave every table: the class selects nothing and inserts nothing.
      assert.equal(source.includes('SELECT'), false, source);
      assert.equal(source.includes('RPY_DYNPRO_INSERT'), false, source);
      shortLines(server);
      assert.deepEqual(classSteps(server), [
        step.create,
        step.update,
        step.activate,
        step.run,
        step.delete,
      ]);
    });

    it('read over RFC: the elements and flow logic of the active version, one call per screen, no class', async () => {
      const server = new WorkaroundServer(set, undefined, '', screenRows);
      const rfc = screenRfc({ outputs: { D021S_TAB: [], D022S_TAB: [] } });
      const answer = objectOf(
        await runScript(
          code(),
          { action: 'read', programs: ['ZPROG'] },
          server,
          undefined,
          { rfc },
        ),
      );
      assert.deepEqual(
        rfc.calls.map((call) => call.parameters),
        ['0200', '0100'].map((screen) => ({
          OBJECT_NAME: `${'ZPROG'.padEnd(40)}${screen}`,
          VERSNO: '00000',
        })),
      );
      assert.deepEqual(classSteps(server), []);
      const [first] = objectsOf(answer.data);
      assert.deepEqual(first, {
        ...SCREEN_0100,
        elements: [...ELEMENTS],
        flow_logic: ['PROCESS BEFORE OUTPUT.', '  MODULE status_0100.'],
      });
      const summary = objectOf(answer.summary);
      assert.deepEqual(summary.routes, ['sql', 'rfc']);
      assert.equal(summary.unread, undefined);
      assert.deepEqual(objectsOf(summary.screens)[0], {
        program: 'ZPROG',
        screen: '0100',
        type: 'N',
        field_texts: 2,
        elements: 11,
        flow_lines: 2,
        routes: ['sql', 'rfc'],
      });
    });

    it('read over RFC: a screen RFC refused is read by the class, and without a class unread says it with SAP’s words', async () => {
      const refusedSecond = { error: { message: 'no authorization' } };
      const output = [
        'RSC:S0;ZPROG;0200;I',
        'RSC:H',
        'RSC:VTYPE=I',
        'RSC:LPROCESS BEFORE OUTPUT.',
        'RSC:END',
      ].join('\n');
      const server = new WorkaroundServer(set, undefined, output, screenRows);
      const answer = objectOf(
        await runScript(
          code(),
          { action: 'read', programs: ['ZPROG'] },
          server,
          undefined,
          { rfc: screenRfc(refusedSecond) },
        ),
      );
      const source = server.sources[0] ?? '';
      assert.ok(source.includes("dnum = '0200'"), source);
      assert.equal(source.includes("dnum = '0100'"), false, source);
      assert.deepEqual(
        objectsOf(objectOf(answer.summary).screens).map((each) => each.routes),
        [
          ['sql', 'rfc'],
          ['sql', 'temporary-class'],
        ],
      );
      assert.equal(objectOf(answer.summary).unread, undefined);

      const closed = objectOf(
        await runScript(
          code(),
          { action: 'read', programs: ['ZPROG'] },
          new WorkaroundServer(set, undefined, '', screenRows),
          undefined,
          { rfc: screenRfc(refusedSecond), temporary: NO_TEMPORARY },
        ),
      );
      const unread = JSON.stringify(objectOf(closed.summary).unread);
      assert.ok(unread.includes('ZPROG 0200'), unread);
      assert.ok(unread.includes('no authorization'), unread);
      assert.equal(unread.includes('every screen'), false, unread);
    });

    it('read for a write: the class alone, whole, though RFC could read', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        SCREEN_OUTPUT,
        screenRows,
      );
      const rfc = screenRfc({ outputs: {} });
      const answer = objectOf(
        await runScript(
          code(),
          { action: 'read', programs: ['ZPROG'], for_write: true },
          server,
          undefined,
          { rfc },
        ),
      );
      assert.deepEqual(rfc.calls, []);
      assert.deepEqual(objectsOf(answer.data)[0], {
        ...SCREEN_0100,
        ...DETAILS_0100,
      });
    });

    it('read on ABAP Cloud: the class is refused by the system kind, so how names no start option', async () => {
      const server = new WorkaroundServer(set, undefined, '', screenRows);
      const answer = objectOf(
        await runScript(
          code(),
          { action: 'read', programs: ['ZPROG'] },
          server,
          undefined,
          { temporary: NO_TEMPORARY_CLOUD },
        ),
      );
      assert.deepEqual(objectOf(answer.summary).unread, [
        {
          what: 'the header, containers, fields and flow logic of every screen',
          why: 'a temporary class is the one way to RPY_DYNPRO_READ and RPY_DYNPRO_INSERT, which are not RFC-enabled, and ABAP Cloud has no local package for one',
          how: 'none on ABAP Cloud: --allow-workaround does not open a temporary class there',
        },
      ]);
    });

    it('write on ABAP Cloud is refused before any call, naming the system kind, not --allow-workaround as the way', async () => {
      const server = new WorkaroundServer(set, undefined, '', screenRows);
      await assert.rejects(
        runScript(
          code(),
          { action: 'write', screen: WRITTEN },
          server,
          undefined,
          { temporary: NO_TEMPORARY_CLOUD },
        ),
        (error: Error) =>
          error.message.includes('ABAP Cloud has no local package') &&
          error.message.includes('nothing was written (none on ABAP Cloud'),
      );
      assert.deepEqual(server.statements, []);
    });

    it('read without temporary objects: the SQL facts, and unread names first what only the class reads and how to open it; no class', async () => {
      const server = new WorkaroundServer(set, undefined, '', screenRows);
      const answer = objectOf(
        await runScript(
          code(),
          { action: 'read', programs: ['ZPROG'], screens: ['100', '0300'] },
          server,
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      assert.deepEqual(objectOf(answer.summary).unread, [
        {
          what: 'the header, containers, fields and flow logic of every screen',
          why: 'a temporary class is the one way to RPY_DYNPRO_READ and RPY_DYNPRO_INSERT, which are not RFC-enabled, and the server allows no temporary objects',
          how: 'start the server with --allow-workaround',
        },
      ]);
      assert.deepEqual(objectOf(answer.summary).absent, ['ZPROG 0300']);
      assert.deepEqual(answer.data, [
        // Without the header the type is D020S's: a blank.
        { ...SCREEN_0100, type: '' },
        {
          program: 'ZPROG',
          screen: '0200',
          type: 'I',
          titles: {},
          field_texts: {},
        },
      ]);
      assert.ok(
        server.statements.some((statement) =>
          statement.includes(
            "FROM d020s WHERE prog IN ( 'ZPROG' ) AND dnum IN ( '0100', '0300' )",
          ),
        ),
        server.statements.join('\n'),
      );
      assert.deepEqual(classSteps(server), []);
    });

    it('read: no screen found creates no class, and absent names the program', async () => {
      const server = new WorkaroundServer(set, undefined, '', () => []);
      const answer = objectOf(
        await runScript(
          code(),
          { action: 'read', programs: ['ZNONE'] },
          server,
        ),
      );
      assert.deepEqual(answer, {
        summary: { routes: [], screens: [], absent: ['ZNONE'] },
        data: [],
      });
      assert.deepEqual(classSteps(server), []);
    });

    it('read without the SQL read: the class selects the screen tables itself', async () => {
      const output = [
        'RSC:TZPROG;0100;E;Order; entry',
        'RSC:XZPROG;0100;E;VBAK-VBELN;Order',
        'RSC:S0;ZPROG;0100;',
        'RSC:H',
        'RSC:VTYPE=N',
        'RSC:VLINES=021',
        'RSC:LPROCESS AFTER INPUT.',
        'RSC:END',
      ].join('\n');
      const server = new WorkaroundServer(set, undefined, output, undefined);
      const answer = objectOf(
        await runScript(
          code(),
          { action: 'read', programs: ['ZPROG'] },
          server,
        ),
      );
      assert.deepEqual(answer.data, [
        {
          program: 'ZPROG',
          screen: '0100',
          type: 'N',
          titles: { E: 'Order; entry' },
          field_texts: { 'VBAK-VBELN': { E: 'Order' } },
          header: { type: 'N', lines: '021' },
          containers: [],
          fields: [],
          flow_logic: ['PROCESS AFTER INPUT.'],
        },
      ]);
      const summary = objectOf(answer.summary);
      assert.equal(summary.unread, undefined, JSON.stringify(summary));
      assert.deepEqual(objectsOf(summary.screens)[0]?.routes, [
        'temporary-class',
      ]);
      const source = server.sources[0] ?? '';
      for (const fragment of [
        'SELECT prog, dnum, type, noli, noco, bzmx, bzbr FROM d020s',
        'SELECT prog, dynr, lang, dtxt FROM d020t',
        'SELECT prog, dynr, lang, fldn, dtxt FROM d021t',
      ]) {
        assert.ok(source.includes(fragment), fragment);
      }
      assert.equal(source.includes('APPEND VALUE'), false, source);
      shortLines(server);
    });

    it('read: each screen size named from D020S — defined (NOLI, NOCO) and used (BZMX, BZBR) — by SQL, and by the class where SQL gave no list', async () => {
      const sized = (statement: string) =>
        statement.includes('FROM d020s')
          ? [
              {
                PROG: 'ZPROG',
                DNUM: '0100',
                TYPE: '',
                NOLI: '27',
                NOCO: '120',
                BZMX: '13',
                BZBR: '71',
              },
            ]
          : [];
      const SIZE = {
        defined: { lines: 27, columns: 120 },
        used: { lines: 13, columns: 71 },
      };
      const bySql = objectOf(
        await runScript(
          code(),
          { action: 'read', programs: ['ZPROG'] },
          new WorkaroundServer(set, undefined, '', sized),
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      assert.deepEqual(objectsOf(bySql.data)[0]?.size, SIZE);
      assert.deepEqual(Object.keys(objectsOf(bySql.data)[0] ?? {}), [
        'program',
        'screen',
        'type',
        'size',
        'titles',
        'field_texts',
      ]);
      const output = [
        'RSC:ZZPROG;0100;27;120;13;71',
        'RSC:S0;ZPROG;0100;',
        'RSC:H',
        'RSC:VTYPE=N',
        'RSC:VLINES=027',
        'RSC:VCOLUMNS=120',
        'RSC:END',
      ].join('\n');
      const server = new WorkaroundServer(set, undefined, output, undefined);
      const byClass = objectOf(
        await runScript(
          code(),
          { action: 'read', programs: ['ZPROG'] },
          server,
        ),
      );
      assert.deepEqual(objectsOf(byClass.data)[0]?.size, SIZE);
      const source = server.sources[0] ?? '';
      assert.ok(
        source.includes(
          '{ sized-noli };{ sized-noco };{ sized-bzmx };{ sized-bzbr }',
        ),
        source,
      );
      shortLines(server);
    });

    it('read: a refused field text read is taken by the class; the list and titles stay the SQL read’s', async () => {
      const server = new ReplyingServer(
        set,
        SCREEN_OUTPUT,
        refusingTexts('field texts: not authorized'),
      );
      const answer = objectOf(
        await runScript(
          code(),
          { action: 'read', programs: ['ZPROG'] },
          server,
        ),
      );
      const source = server.sources[0] ?? '';
      assert.ok(source.includes('FROM d021t'), source);
      assert.equal(source.includes('FROM d020t'), false, source);
      const [first] = objectsOf(answer.data);
      assert.deepEqual(first?.titles, SCREEN_0100.titles);
      assert.deepEqual(first?.field_texts, {});
    });

    it('read without temporary objects and a refused field text read: unread says it first with SAP’s words and the option', async () => {
      const server = new ReplyingServer(
        set,
        '',
        refusingTexts('field texts: not authorized'),
      );
      const answer = objectOf(
        await runScript(
          code(),
          { action: 'read', programs: ['ZPROG'] },
          server,
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      const [first] = objectsOf(objectOf(answer.summary).unread);
      assert.deepEqual(first, {
        what: 'the field texts of every screen',
        why: `${toolOf(step.sql)}: field texts: not authorized`,
        how: 'start the server with --enable-data-tools (and, where restrictions.allowed-tables is set, allow D020S, D020T and D021T)',
      });
    });

    it('read: a failed step or a cut output leaves the SQL facts and says what was not read, the class deleted; what it cannot take is refused before any call', async () => {
      for (const server of [
        new WorkaroundServer(set, 'activate', SCREEN_OUTPUT, screenRows),
        new WorkaroundServer(
          set,
          undefined,
          SCREEN_OUTPUT.replace('RSC:END', ''),
          screenRows,
        ),
      ]) {
        const answer = objectOf(
          await runScript(
            code(),
            { action: 'read', programs: ['ZPROG'] },
            server,
          ),
        );
        const [first] = objectsOf(objectOf(answer.summary).unread);
        assert.equal(
          first?.what,
          'the header, containers, fields and flow logic of every screen',
        );
        assert.match(
          String(first?.why),
          /(syntax error|no end mark).*the temporary class ZCL_TMP_RSC_[0-9A-F]{8} was deleted/,
        );
        assert.equal(objectsOf(answer.data).length, 2);
        assert.ok(server.calls.some((call) => callName(call) === step.delete));
      }
      const refusals: Array<[JsonObject, RegExp]> = [
        [{ action: 'read', programs: [] }, /at least one/],
        [
          { action: 'read', programs: ["Z' OR 1 = 1"] },
          /must be a program name/,
        ],
        [
          { action: 'read', programs: ['ZPROG'], screens: ['01000'] },
          /must be a screen number/,
        ],
      ];
      for (const [args, words] of refusals) {
        const server = new WorkaroundServer(set, undefined, '', screenRows);
        await assert.rejects(runScript(code(), args, server), words);
        assert.deepEqual(server.calls, []);
      }
    });

    it('write: a new screen is inserted by RPY_DYNPRO_INSERT with the transport, read back by RPY_DYNPRO_READ in the same class, deleted', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        writeOutput(false),
        screenRows,
      );
      const answer = objectOf(
        await runScript(
          code(),
          { action: 'write', screen: WRITTEN, transport: 'k900001' },
          server,
        ),
      );
      const summary = objectOf(answer.summary);
      assert.ok(String(summary.class_name).startsWith('ZCL_TMP_WSC_'));
      assert.deepEqual(
        { ...summary, class_name: undefined },
        {
          routes: ['temporary-class-write'],
          written: { program: 'ZPROG', screen: '0100', created: true },
          transport: 'K900001',
          generated: true,
          fields: 2,
          flow_lines: 2,
          class_name: undefined,
          deleted: true,
        },
      );
      assert.deepEqual(answer.data, [
        {
          program: 'ZPROG',
          screen: '0100',
          type: 'N',
          header: { type: 'N', descript: 'Order' },
          containers: [],
          fields: [{ name: 'TXT' }, { type: 'OKCODE' }],
          flow_logic: ['PROCESS BEFORE OUTPUT.', 'PROCESS AFTER INPUT.'],
        },
      ]);
      // No SQL read: the class tells whether the screen is there.
      assert.deepEqual(server.statements, []);
      const source = server.sources[0] ?? '';
      for (const fragment of [
        'put( EXPORTING tag = `H` name = `PROGRAM` value = `ZPROG` CHANGING row = header ).',
        'put( EXPORTING tag = `H` name = `SCREEN` value = `0100` CHANGING row = header ).',
        "put( EXPORTING tag = `H` name = `DESCRIPT` value = `Order's ``entry``` CHANGING row = header ).",
        'APPEND INITIAL LINE TO fields ASSIGNING <field>.',
        'put( EXPORTING tag = `F` name = `COLUMN` value = `2` CHANGING row = <field> ).',
        'put( EXPORTING tag = `F` name = `INPUT_FLD` value = `` CHANGING row = <field> ).',
        'APPEND VALUE #( line = `PROCESS AFTER INPUT.` ) TO flow.',
        "SELECT SINGLE @abap_true FROM d020s WHERE prog = 'ZPROG' AND dnum = '0100' INTO @exists.",
        "CALL FUNCTION 'RPY_DYNPRO_INSERT'",
        "EXPORTING header = header suppress_exist_checks = exists corrnum = 'K900001'",
        "read_screen( program = 'ZPROG' number = '0100' kind = space ).",
      ]) {
        assert.ok(source.includes(fragment), `${fragment}\n${source}`);
      }
      shortLines(server);
      assert.deepEqual(classSteps(server), [
        step.create,
        step.update,
        step.activate,
        step.run,
        step.delete,
      ]);
    });

    it('write: an existing screen is replaced (created false); a value longer than a line is split', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        writeOutput(true),
        screenRows,
      );
      const answer = objectOf(
        await runScript(
          code(),
          {
            action: 'write',
            screen: {
              ...WRITTEN,
              header: { ...WRITTEN.header, descript: 'X'.repeat(130) },
            },
          },
          server,
        ),
      );
      assert.deepEqual(objectOf(answer.summary).written, {
        program: 'ZPROG',
        screen: '0100',
        created: false,
      });
      assert.equal(objectOf(answer.summary).transport, undefined);
      const source = server.sources[0] ?? '';
      assert.ok(source.includes("corrnum = ''"), source);
      assert.ok(
        source.includes(
          `value = \`${'X'.repeat(60)}\`\n          && \`${'X'.repeat(60)}\`\n          && \`${'X'.repeat(10)}\``,
        ),
        source,
      );
      shortLines(server);
    });

    it('write: SAP’s refusal is the error as SAP gives it — exception and message —, the class deleted, nothing retried', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        writeOutput(false, '4', [
          'RSC:M37;200;Screen ZPROG 0100 is locked by user OTHER',
        ]),
        screenRows,
      );
      await assert.rejects(
        runScript(code(), { action: 'write', screen: WRITTEN }, server),
        (error: Error) =>
          error.message.includes(
            'write of ZPROG 0100: RPY_DYNPRO_INSERT raised NOT_EXECUTED: 37 200 Screen ZPROG 0100 is locked by user OTHER',
          ) &&
          /the temporary class ZCL_TMP_WSC_[0-9A-F]{8} was deleted/.test(
            error.message,
          ),
      );
      assert.equal(
        server.calls.filter((call) => callName(call) === step.run).length,
        1,
      );
      assert.ok(server.calls.some((call) => callName(call) === step.delete));
    });

    it('write: a component none of SAP’s structures has writes nothing and names it', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        ['RSC:E', 'RSC:UF;BOGUS', 'RSC:END'].join('\n'),
        screenRows,
      );
      await assert.rejects(
        runScript(
          code(),
          { action: 'write', screen: { ...WRITTEN, fields: [{ bogus: 'x' }] } },
          server,
        ),
        /nothing was written: these components are none of SAP's screen structures .*: F BOGUS; the temporary class .* was deleted/,
      );
    });

    it('write without temporary objects, or with what it cannot take, is refused before any call', async () => {
      const cases: Array<[JsonObject, RegExp, boolean]> = [
        [{ action: 'write', screen: WRITTEN }, /--allow-workaround/, false],
        [{ action: 'write' }, /screen must be the screen/, true],
        [
          { action: 'write', screen: { ...WRITTEN, screen: '12345' } },
          /must be a screen number/,
          true,
        ],
        [
          {
            action: 'write',
            screen: { ...WRITTEN, fields: [{ 'bad-name': 'x' }] },
          },
          /no component name/,
          true,
        ],
        [
          {
            action: 'write',
            screen: { ...WRITTEN, fields: [{ name: { x: 1 } }] },
          },
          /must be a text, a number or a boolean/,
          true,
        ],
        [
          {
            action: 'write',
            screen: { ...WRITTEN, flow_logic: ['X'.repeat(73)] },
          },
          /longer than a flow logic line takes \(72 characters\)/,
          true,
        ],
        [
          { action: 'write', screen: WRITTEN, transport: "K9' OR" },
          /transport must be a transport request/,
          true,
        ],
      ];
      for (const [args, words, allowed] of cases) {
        const server = new WorkaroundServer(set, undefined, '', screenRows);
        await assert.rejects(
          runScript(
            code(),
            args,
            server,
            undefined,
            allowed ? undefined : { temporary: NO_TEMPORARY },
          ),
          words,
        );
        assert.deepEqual(server.calls, []);
      }
    });
  });
}

// ---------------------------------------------------------------------------
// read-class-enhancement over RFC: RPY_PROGRAM_READ reads each include, no class

/** RPY_PROGRAM_READ as the fake answers it: the lines of the includes in `sources`, NOT_FOUND for any other. */
function programReader(sources: Readonly<Record<string, readonly string[]>>) {
  return fakeRfc(['RPY_PROGRAM_READ'], (_module, parameters) => {
    const name = String(parameters.PROGRAM_NAME ?? '');
    const lines = sources[name];
    return lines === undefined
      ? {
          error: {
            message: `rfc_call_failed: the function module call failed: ID:XI Type:E Number:004 ${name}`,
            reason: 'rfc_call_failed',
            key: 'NOT_FOUND',
          },
        }
      : { outputs: { SOURCE_EXTENDED: lines.map((line) => ({ LINE: line })) } };
  });
}

for (const set of SETS) {
  describe(`workaround/${set}/read-class-enhancement.js over RFC`, () => {
    const code = () => codeOf(set, 'read-class-enhancement');

    it('reads with RPY_PROGRAM_READ E, EIMP and each include their INCLUDE statements name, whatever the gaps in the numbers: no class; one named but not found is missing', async () => {
      const server = new WorkaroundServer(set, undefined, '', undefined);
      const rfc = programReader({
        [includeOf('ZENH_X')]: [
          'ENHANCEMENT 1 .  ',
          `INCLUDE ${includeOf('ZENH_X', 'M002')}.`,
          `* INCLUDE ${includeOf('ZENH_X', 'M003')}.`,
          'INCLUDE zother.',
        ],
        [includeOf('ZENH_X', 'IMP')]: [
          `include ${includeOf('ZENH_X', 'M005').toLowerCase()} .`,
          `  INCLUDE ${includeOf('ZENH_X', 'M007')}.`,
        ],
        [includeOf('ZENH_X', 'M002')]: ['METHOD b.'],
        [includeOf('ZENH_X', 'M005')]: ['METHOD e.'],
      });
      const answer = answerObject(
        await runStored(code(), { enhancement: 'zenh_x' }, server, undefined, {
          temporary: NO_TEMPORARY,
          rfc,
        }),
      );
      const missing =
        'named by an INCLUDE statement, but there is no such active include';
      assert.deepEqual(answer.unread, [
        { what: includeOf('ZENH_X', 'M007'), why: missing },
      ]);
      assert.deepEqual(answer.routes, ['rfc']);
      assert.deepEqual(
        objectsOf(answer.includes as JsonValue).map((include) => [
          include.include,
          include.missing ?? (include.lines as JsonValue[])[0],
        ]),
        [
          [includeOf('ZENH_X'), 'ENHANCEMENT 1 .'],
          [
            includeOf('ZENH_X', 'IMP'),
            `include ${includeOf('ZENH_X', 'M005').toLowerCase()} .`,
          ],
          [includeOf('ZENH_X', 'M002'), 'METHOD b.'],
          [includeOf('ZENH_X', 'M005'), 'METHOD e.'],
          [includeOf('ZENH_X', 'M007'), missing],
        ],
      );
      assert.deepEqual(
        rfc.calls.map((call) => call.parameters),
        ['', 'IMP', 'M002', 'M005', 'M007'].map((part) => ({
          PROGRAM_NAME: includeOf('ZENH_X', part),
          ONLY_SOURCE: 'X',
          WITH_LOWERCASE: 'X',
          WITH_INCLUDELIST: '',
        })),
      );
      assert.deepEqual(classSteps(server), []);
    });

    it('any other failure of the module is an error, not the end of the includes; an enhancement with none is an error', async () => {
      const failing = fakeRfc(['RPY_PROGRAM_READ'], () => ({
        error: {
          message: 'rfc_call_failed: no authorization',
          reason: 'rfc_call_failed',
          key: 'PERMISSION_ERROR',
        },
      }));
      await assert.rejects(
        runStored(
          code(),
          { enhancement: 'ZENH_X' },
          new WorkaroundServer(set, undefined, '', undefined),
          undefined,
          { temporary: NO_TEMPORARY, rfc: failing },
        ),
        /RPY_PROGRAM_READ failed: rfc_call_failed: no authorization/,
      );
      const none = new WorkaroundServer(set, undefined, '', undefined);
      await assert.rejects(
        runStored(code(), { enhancement: 'ZENH_X' }, none, undefined, {
          temporary: NO_TEMPORARY,
          rfc: programReader({}),
        }),
        /ZENH_X: no include of this class enhancement found/,
      );
      assert.deepEqual(classSteps(none), []);
    });

    it('a class over RFC: its where-used list, the SQL read of ENHOBJ not asked where the includes say which class they enhance; without the SQL read and the permission it names both ways', async () => {
      // SQL would name ZENH_A; the where-used list names ZENH_B: the list is taken.
      const server = new WhereUsedServer(
        set,
        {
          items: [
            { role: 'result', object_type: 'ENHO/XH', object_name: 'ZENH_B' },
          ],
          totals: { references_sap: 1, references_returned: 1 },
        },
        (statement) =>
          statement.includes('FROM enhobj') ? [{ ENHNAME: 'ZENH_A' }] : [],
      );
      const answer = answerObject(
        await runStored(code(), { class: 'ZCL_X' }, server, undefined, {
          temporary: NO_TEMPORARY,
          rfc: programReader({
            [includeOf('ZENH_A')]: ['ENHANCEMENT 1 zenh_a.'],
            [includeOf('ZENH_B')]: ['ENHANCEMENT 1 zenh_b.'],
            [includeOf('ZENH_B', 'IMP')]: [
              'CLASS zcl_x DEFINITION LOCAL FRIENDS lcl_zenh_b.',
            ],
          }),
        }),
      );
      assert.deepEqual(server.statements, []);
      assert.equal(answer.found_by, 'where-used');
      assert.deepEqual(answer.enhancements, ['ZENH_B']);
      assert.deepEqual(answer.routes, ['adt', 'rfc']);
      await assert.rejects(
        runStored(
          code(),
          { class: 'ZCL_X' },
          new WorkaroundServer(set, undefined, '', undefined),
          undefined,
          {
            temporary: NO_TEMPORARY,
            rfc: fakeRfc([], () => ({ outputs: {} })),
          },
        ),
        (error: Error) =>
          error.message.includes('RPY_PROGRAM_READ over RFC') &&
          !error.message.includes('--enable-data-tools') &&
          error.message.includes('--allow-workaround') &&
          error.message.includes('nothing was created'),
      );
    });

    it('a class without the SQL read: the class enhancements its where-used list names, each kept only where its includes say it enhances the class', async () => {
      const server = new WhereUsedServer(set, {
        items: [
          { role: 'result', object_type: 'ENHO/XH', object_name: 'ZENH_A' },
          { role: 'result', object_type: 'ENHO/XH', object_name: 'zenh_a' },
          // Another class's enhancement that uses this class.
          { role: 'result', object_type: 'ENHO/XH', object_name: 'ZENH_B' },
          { role: 'result', object_type: 'ENHO/XHH', object_name: 'ZENH_H' },
          { role: 'result', object_type: 'PROG/P', object_name: 'ZPROG' },
          { role: 'parent', object_type: 'ENHO/XH', object_name: 'ZENH_P' },
        ],
        totals: { references_sap: 7, references_returned: 7 },
      });
      const rfc = programReader({
        [includeOf('ZENH_A')]: [
          'ENHANCEMENT 1 .',
          `INCLUDE ${includeOf('ZENH_A', 'M001')}.`,
        ],
        [includeOf('ZENH_A', 'IMP')]: [
          'CLASS lcl_zenh_a DEFINITION DEFERRED.',
          'CLASS zcl_x  DEFINITION LOCAL FRIENDS lcl_zenh_a.',
        ],
        [includeOf('ZENH_A', 'M001')]: ['METHOD m.'],
        [includeOf('ZENH_B')]: ['ENHANCEMENT 1 .'],
        [includeOf('ZENH_B', 'IMP')]: [
          'DATA core_object TYPE REF TO zcl_other .',
          'DATA user TYPE REF TO zcl_x.',
        ],
      });
      const answer = answerObject(
        await runStored(code(), { class: 'ZCL_X' }, server, undefined, {
          temporary: NO_TEMPORARY,
          rfc,
        }),
      );
      assert.deepEqual(answer, {
        class: 'ZCL_X',
        found_by: 'where-used',
        enhancements: ['ZENH_A'],
        includes: [
          {
            enhancement: 'ZENH_A',
            include: includeOf('ZENH_A'),
            lines: [
              'ENHANCEMENT 1 .',
              `INCLUDE ${includeOf('ZENH_A', 'M001')}.`,
            ],
          },
          {
            enhancement: 'ZENH_A',
            include: includeOf('ZENH_A', 'IMP'),
            lines: [
              'CLASS lcl_zenh_a DEFINITION DEFERRED.',
              'CLASS zcl_x  DEFINITION LOCAL FRIENDS lcl_zenh_a.',
            ],
          },
          {
            enhancement: 'ZENH_A',
            include: includeOf('ZENH_A', 'M001'),
            lines: ['METHOD m.'],
          },
        ],
        routes: ['adt', 'rfc'],
      });
      // The module is asked only about the class enhancements the list names.
      assert.deepEqual(
        [
          ...new Set(
            rfc.calls.map((call) =>
              String(call.parameters.PROGRAM_NAME).slice(0, 30),
            ),
          ),
        ],
        ['ZENH_A', 'ZENH_B'].map((name) => name.padEnd(30, '=')),
      );
      assert.deepEqual(server.whereUsed, [
        {
          ...(set === 'compact' ? { action: 'where_used' } : {}),
          objects: [{ object_type: 'CLAS/OC', object_name: 'ZCL_X' }],
          detail: 'full',
        },
      ]);
      assert.deepEqual(classSteps(server), []);
    });

    it('a where-used list that holds fewer usages than SAP counts says so; one naming none answers the note; one not read is an error', async () => {
      const short = new WhereUsedServer(set, {
        items: [],
        totals: { references_sap: 3, references_returned: 1 },
      });
      const answer = answerObject(
        await runStored(code(), { class: 'ZCL_X' }, short, undefined, {
          temporary: NO_TEMPORARY,
          rfc: programReader({}),
        }),
      );
      assert.deepEqual(answer, {
        class: 'ZCL_X',
        found_by: 'where-used',
        enhancements: [],
        note: 'the class has no active class enhancement',
        includes: [],
        routes: ['adt'],
        incomplete: [
          'the where-used list of ZCL_X: SAP counts 3 usages, its list holds 1',
        ],
      });
      const failing = new WhereUsedServer(set, {
        items: [],
        totals: { references_sap: 0, references_returned: 0 },
        errors: [{ code: 'not_found', message: 'ZCL_X does not exist' }],
      });
      await assert.rejects(
        runStored(code(), { class: 'ZCL_X' }, failing, undefined, {
          temporary: NO_TEMPORARY,
          rfc: programReader({}),
        }),
        /ZCL_X: the where-used list of the class was not read: ZCL_X does not exist/,
      );
    });

    it('where the module is not allowed, the helper class reads as before', async () => {
      const server = new ClassRunServer(set, undefined, OUTPUT);
      const answer = answerObject(
        await runStored(code(), { enhancement: 'ZENH_X' }, server, undefined, {
          rfc: fakeRfc([], () => ({ outputs: {} })),
        }),
      );
      assert.deepEqual(answer.routes, ['temporary-class']);
      assert.deepEqual(answer.includes, OUTPUT_INCLUDES);
    });
  });
}

// ---------------------------------------------------------------------------
// read-modifications: the modification log (SMODILOG) by SQL, no class

/** Log rows of SAPMV45A and one of its includes, as SMODILOG holds them. */
const LOG_ROWS: JsonObject[] = [
  {
    OBJ_TYPE: 'PROG',
    OBJ_NAME: 'SAPMV45A',
    SUB_TYPE: 'DYNP',
    SUB_NAME: 'SAPMV45A                                8309',
    INT_TYPE: 'MODL',
    INT_NAME: 'PBO',
    OPERATION: 'MOD',
    MAIN_PROG: 'SAPMV45A',
    MOD_USER: 'DEV',
    MOD_DATE: '20261210',
    MOD_TIME: '101010',
    TRKORR: 'K900715',
  },
  {
    OBJ_TYPE: 'PROG',
    OBJ_NAME: 'SAPMV45A',
    SUB_TYPE: 'DYNP',
    SUB_NAME: 'SAPMV45A                                8309',
    OPERATION: 'ALL',
    MOD_USER: 'DEV',
    MOD_DATE: '20261209',
    MOD_TIME: '090000',
    TRKORR: 'K900715',
  },
  {
    OBJ_TYPE: 'PROG',
    OBJ_NAME: 'MV45AFZB',
    SUB_TYPE: 'REPS',
    SUB_NAME: 'MV45AFZB',
    OPERATION: 'ALL',
    MAIN_PROG: 'SAPMV45A',
    MOD_USER: 'DEV',
    MOD_DATE: '20250703',
    MOD_TIME: '081725',
    INACTIVE: 'R',
    PROT_ONLY: 'X',
    TRKORR: '',
  },
  {
    OBJ_TYPE: 'PROG',
    OBJ_NAME: 'SAPMV45A',
    SUB_TYPE: 'REPS',
    SUB_NAME: 'MV45AF0B',
    INT_NAME: '0001234567 0001',
    OPERATION: 'NOTE',
    MOD_USER: 'SAP',
    MOD_DATE: '20240101',
    MOD_TIME: '000000',
    TRKORR: 'K900100',
  },
];

for (const set of SETS) {
  describe(`workaround/${set}/read-modifications.js`, () => {
    const code = () => codeOf(set, 'read-modifications');

    it('objects: each changed object with its changes by date, the SAP note corrections counted apart, a change without a request counted; no class', async () => {
      const server = new WorkaroundServer(set, undefined, '', (statement) =>
        statement.includes('FROM smodilog') ? LOG_ROWS : [],
      );
      const answer = answerObject(
        await runStored(
          code(),
          { objects: ['sapmv45a', 'ZNONE'] },
          server,
          undefined,
          {
            temporary: NO_TEMPORARY,
          },
        ),
      );
      assert.deepEqual(answer, {
        routes: ['sql'],
        objects: [
          {
            object_type: 'PROG',
            object: 'MV45AFZB',
            changes: [
              {
                part_type: 'REPS',
                part: 'MV45AFZB',
                operation: 'ALL',
                main_program: 'SAPMV45A',
                user: 'DEV',
                date: '2025-07-03',
                time: '08:17:25',
                attributes: { inactive: 'R', prot_only: 'X' },
              },
            ],
            note_corrections: 0,
          },
          {
            object_type: 'PROG',
            object: 'SAPMV45A',
            changes: [
              {
                part_type: 'DYNP',
                part: 'SAPMV45A 8309',
                operation: 'ALL',
                user: 'DEV',
                date: '2026-12-09',
                time: '09:00:00',
                request: 'K900715',
              },
              {
                part_type: 'DYNP',
                part: 'SAPMV45A 8309',
                element_type: 'MODL',
                element: 'PBO',
                operation: 'MOD',
                main_program: 'SAPMV45A',
                user: 'DEV',
                date: '2026-12-10',
                time: '10:10:10',
                request: 'K900715',
              },
            ],
            note_corrections: 1,
          },
        ],
        absent: ['ZNONE'],
        changes: 3,
        note_corrections: 1,
        without_request: 1,
      });
      assert.equal(server.statements.length, 1);
      assert.ok(
        server.statements[0]?.includes(
          "FROM smodilog WHERE obj_name IN ( 'SAPMV45A', 'ZNONE' ) OR main_prog IN ( 'SAPMV45A', 'ZNONE' )",
        ),
        server.statements[0],
      );
      assert.deepEqual(classSteps(server), []);
    });

    it('packages: the log joined with the object directory; a package with no row is absent', async () => {
      const server = new WorkaroundServer(set, undefined, '', (statement) =>
        statement.includes('FROM smodilog')
          ? LOG_ROWS.slice(0, 1).map((row) => ({ ...row, DEVCLASS: 'VA' }))
          : [],
      );
      const answer = answerObject(
        await runStored(code(), { packages: ['va', 'ZEMPTY'] }, server),
      );
      assert.deepEqual(answer.absent, ['ZEMPTY']);
      assert.equal(objectsOf(answer.objects as JsonValue).length, 1);
      const statement = server.statements[0] ?? '';
      assert.ok(
        statement.includes(
          "FROM smodilog AS s INNER JOIN tadir AS t ON t~pgmid = 'R3TR' AND t~object = s~obj_type AND t~obj_name = s~obj_name WHERE t~devclass IN ( 'VA', 'ZEMPTY' )",
        ),
        statement,
      );
      assert.ok(
        statement.startsWith('SELECT s~obj_type, s~obj_name'),
        statement,
      );
    });

    it('requests: a task is read as its request (E070), as the log names it; one unknown is absent', async () => {
      const server = new WorkaroundServer(set, undefined, '', (statement) =>
        statement.includes('FROM e070')
          ? [
              { TRKORR: 'K900716', STRKORR: 'K900715' },
              { TRKORR: 'K900100', STRKORR: '' },
            ]
          : statement.includes('FROM smodilog')
            ? LOG_ROWS.filter((row) => row.TRKORR === 'K900715')
            : [],
      );
      const answer = answerObject(
        await runStored(
          code(),
          { requests: ['K900716', 'K900100', 'K999999'] },
          server,
        ),
      );
      assert.deepEqual(answer.absent, ['K900100', 'K999999']);
      assert.equal(answer.without_request, 0);
      assert.ok(
        server.statements[1]?.includes(
          "FROM smodilog WHERE trkorr IN ( 'K900715', 'K900100', 'K999999' )",
        ),
        server.statements[1],
      );
    });

    it('objects and requests together: what either finds, a change both find once', async () => {
      const server = new WorkaroundServer(set, undefined, '', (statement) =>
        !statement.includes('FROM smodilog')
          ? []
          : statement.includes('WHERE trkorr IN')
            ? LOG_ROWS.filter((row) => row.TRKORR === 'K900715')
            : LOG_ROWS.filter((row) => row.OBJ_NAME === 'MV45AFZB'),
      );
      const both = answerObject(
        await runStored(
          code(),
          { objects: ['MV45AFZB'], requests: ['K900715'] },
          server,
        ),
      );
      const changesOf = (answer: Readonly<Record<string, unknown>>) =>
        objectsOf(answer.objects as JsonValue).map((object) => [
          object.object,
          (object.changes as JsonValue[]).length,
        ]);
      assert.deepEqual(changesOf(both), [
        ['MV45AFZB', 1],
        ['SAPMV45A', 2],
      ]);
      const same = answerObject(
        await runStored(
          code(),
          { objects: ['MV45AFZB'], requests: ['K900715'] },
          new WorkaroundServer(set, undefined, '', (statement) =>
            statement.includes('FROM smodilog') ? LOG_ROWS : [],
          ),
        ),
      );
      assert.deepEqual(changesOf(same), [
        ['MV45AFZB', 1],
        ['SAPMV45A', 2],
      ]);
    });

    it('a short read claims no absence and says so in incomplete', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        '',
        (statement) => (statement.includes('FROM smodilog') ? LOG_ROWS : []),
        {},
        2,
      );
      const answer = answerObject(
        await runStored(code(), { objects: ['SAPMV45A', 'ZNONE'] }, server),
      );
      assert.equal(answer.absent, undefined);
      assert.deepEqual(answer.incomplete, [
        'the modification log (SMODILOG): 2 of the 4 rows SAP counts were read',
      ]);
    });

    it('without the SQL read it says so, naming the parameter, and reads nothing else; what it cannot take is refused before any call', async () => {
      const server = new WorkaroundServer(set, undefined, '', undefined);
      await assert.rejects(
        runStored(code(), { objects: ['SAPMV45A'] }, server),
        (error: Error) =>
          error.message.includes('the modification log (SMODILOG)') &&
          error.message.includes('--enable-data-tools') &&
          error.message.includes('nothing was created'),
      );
      assert.deepEqual(server.calls.map(callName), [SQL_TOOL[set]]);
      const refusals: Array<[JsonObject, RegExp]> = [
        [{}, /give objects, packages or requests/],
        [{ objects: [] }, /objects must name one/],
        [{ objects: ["A' OR 1 = 1"] }, /must be an object name/],
        [
          { requests: ['K900715K900715K900715'] },
          /must be a transport request/,
        ],
      ];
      for (const [args, words] of refusals) {
        const refusedFirst = new WorkaroundServer(set, undefined, '', () => []);
        await assert.rejects(runStored(code(), args, refusedFirst), words);
        assert.deepEqual(refusedFirst.calls, []);
      }
    });
  });
}

// ---------------------------------------------------------------------------
// read-program-enhancements: every enhancement of a program from SAP's tables by SQL

/** The tables' rows of one program's enhancements, by the table a statement reads. */
function programEnhancementRows(statement: string): JsonObject[] {
  // A read's subqueries name other tables: the outer table decides, checked first.
  if (statement.includes('FROM tadir')) {
    return [
      { OBJ_NAME: 'ZENH_SAVE_ORDER', DEVCLASS: 'ZPKG_ENH' },
      { OBJ_NAME: 'ZENH_POINT', DEVCLASS: '$TMP' },
    ];
  }
  if (statement.includes('FROM enhheader')) {
    return [
      { ENHNAME: 'ZENH_SAVE_ORDER', VERSION: 'I', ENHTOOLTYPE: 'X' },
      {
        ENHNAME: 'ZENH_SAVE_ORDER',
        VERSION: 'A',
        ENHTOOLTYPE: 'HOOK_IMPL',
      },
      {
        ENHNAME: 'ZENH_POINT',
        VERSION: 'A',
        ENHTOOLTYPE: 'HOOK_IMPL',
      },
    ];
  }
  if (statement.includes('FROM modattr')) {
    return [
      { NAME: 'ZPROJ', STATUS: 'A' },
      { NAME: 'ZOLD', STATUS: '' },
    ];
  }
  if (statement.includes('FROM modact')) {
    return [
      { NAME: 'ZPROJ', MEMBER: 'V45A0002' },
      { NAME: 'ZOLD', MEMBER: 'V45A0002' },
    ];
  }
  if (statement.includes('FROM modsap')) {
    return [
      { NAME: 'V45A0002', MEMBER: 'EXIT_SAPMV45A_002' },
      // LIKE's `_` matches any one character: another program's exit.
      { NAME: 'OTHER', MEMBER: 'EXIT_SAPMV45AX001' },
    ];
  }
  if (statement.includes('FROM enhincinx WHERE programname')) {
    return [
      {
        PROGRAMNAME: 'SAPMV45A',
        ENHNAME: 'ZENH_SAVE_ORDER',
        VERSION: 'A',
        FULL_NAME: '\\PR:SAPMV45A\\FO:USEREXIT_SAVE_DOCUMENT\\SE:BEGIN\\EI',
        ENHMODE: 'D',
        ENHINCLUDE: 'ZENH_SAVE_ORDER===============E',
      },
      // Its inactive version: the same implementation and place.
      {
        PROGRAMNAME: 'SAPMV45A',
        ENHNAME: 'ZENH_SAVE_ORDER',
        VERSION: 'I',
        FULL_NAME: '\\PR:SAPMV45A\\FO:USEREXIT_SAVE_DOCUMENT\\SE:BEGIN\\EI',
        ENHMODE: 'D',
        ENHINCLUDE: 'ZENH_SAVE_ORDER===============E',
      },
      {
        PROGRAMNAME: 'SAPMV45A',
        ENHNAME: 'ZENH_POINT',
        VERSION: 'A',
        FULL_NAME: '\\PR:SAPMV45A\\EX:SAPMV45A_01\\EI',
        ENHMODE: 'S',
        ENHINCLUDE: 'ZENH_POINT====================E',
      },
    ];
  }
  return [];
}

for (const set of SETS) {
  describe(`workaround/${set}/read-program-enhancements.js`, () => {
    const code = () => codeOf(set, 'read-program-enhancements');

    it('every enhancement of a program in six SQL reads: its implementations (each version once, the active kind), packages and points, and its customer exits with their projects; a program with none is absent; no class, no ADT read', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        '',
        programEnhancementRows,
      );
      const answer = answerObject(
        await runStored(
          code(),
          { programs: ['sapmv45a', 'ZNONE'] },
          server,
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      assert.deepEqual(answer, {
        routes: ['sql'],
        programs: [
          {
            program: 'SAPMV45A',
            implementations: [
              {
                enhancement: 'ZENH_POINT',
                package: '$TMP',
                kind: 'HOOK_IMPL',
                point: '\\PR:SAPMV45A\\EX:SAPMV45A_01\\EI',
                mode: 'S',
                include: 'ZENH_POINT====================E',
              },
              {
                enhancement: 'ZENH_SAVE_ORDER',
                package: 'ZPKG_ENH',
                kind: 'HOOK_IMPL',
                point: '\\PR:SAPMV45A\\FO:USEREXIT_SAVE_DOCUMENT\\SE:BEGIN\\EI',
                mode: 'D',
                include: 'ZENH_SAVE_ORDER===============E',
              },
            ],
            exits: [
              {
                function: 'EXIT_SAPMV45A_002',
                enhancement: 'V45A0002',
                projects: [
                  { project: 'ZOLD', status: '', active: false },
                  { project: 'ZPROJ', status: 'A', active: true },
                ],
              },
            ],
          },
          { program: 'ZNONE', implementations: [], exits: [] },
        ],
        absent: ['ZNONE'],
      });
      assert.equal(server.statements.length, 6, server.statements.join('\n'));
      assert.equal(
        server.statements[0],
        "SELECT programname, enhname, version, full_name, enhmode, enhinclude FROM enhincinx WHERE programname IN ( 'SAPMV45A', 'ZNONE' )",
      );
      assert.ok(
        server.statements[3]?.includes(
          "member LIKE 'EXIT_SAPMV45A_%' OR member LIKE 'EXIT_ZNONE_%'",
        ),
        server.statements[3],
      );
      assert.deepEqual(classSteps(server), []);
    });

    it('packages: only the implementations of the packages asked for, by name or start; the others counted by package, a program whose implementations are all left out not absent, one of no known package given', async () => {
      const run = async (packages: string[], rows = programEnhancementRows) => {
        const server = new WorkaroundServer(set, undefined, '', rows);
        const answer = objectOf(
          await runScript(code(), { programs: ['SAPMV45A'], packages }, server),
        );
        const summary = objectOf(answer.summary);
        const [program] = objectsOf(objectOf(answer.data).programs);
        assert.ok(program !== undefined);
        // Nothing is stored by the script: the run places the answer.
        assert.equal(server.resources.size, 0);
        assert.equal(summary.absent, undefined);
        assert.equal(objectsOf(program.exits).length, 1);
        return {
          left_out: summary.left_out,
          names: objectsOf(program.implementations).map(
            (each) => each.enhancement,
          ),
        };
      };
      assert.deepEqual(await run(['z*']), {
        left_out: { $TMP: 1 },
        names: ['ZENH_SAVE_ORDER'],
      });
      assert.deepEqual(await run(['$TMP', 'Z*']), {
        left_out: undefined,
        names: ['ZENH_POINT', 'ZENH_SAVE_ORDER'],
      });
      assert.deepEqual(await run(['ZPKG']), {
        left_out: { $TMP: 1, ZPKG_ENH: 1 },
        names: [],
      });
      assert.deepEqual(
        await run(['ZPKG'], (statement) =>
          statement.includes('FROM tadir')
            ? []
            : programEnhancementRows(statement),
        ),
        { left_out: undefined, names: ['ZENH_POINT', 'ZENH_SAVE_ORDER'] },
      );
      await assert.rejects(run(["Z' OR"]), /packages\[0\] must be/);
    });

    it('without the SQL read it says what it needs, the ADT read include by include named, and reads nothing', async () => {
      const server = new WorkaroundServer(set, undefined, '', undefined);
      await assert.rejects(
        runStored(code(), { programs: ['SAPMV45A'] }, server, undefined, {
          temporary: NO_TEMPORARY,
        }),
        (error: Error) =>
          error.message.includes('--enable-data-tools') &&
          error.message.includes('include_nested') &&
          error.message.includes('nothing was read'),
      );
      assert.deepEqual(classSteps(server), []);
    });

    it('a short read claims no absence and says so in incomplete', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        '',
        (statement) =>
          statement.includes('FROM modsap')
            ? [
                { NAME: 'A', MEMBER: 'EXIT_ZP_001' },
                { NAME: 'B', MEMBER: 'EXIT_ZP_002' },
              ]
            : [],
        {},
        1,
      );
      const answer = answerObject(
        await runStored(code(), { programs: ['ZP', 'ZQ'] }, server, undefined, {
          temporary: NO_TEMPORARY,
        }),
      );
      assert.equal(answer.absent, undefined, JSON.stringify(answer));
      assert.ok(Array.isArray(answer.incomplete), JSON.stringify(answer));
    });
  });
}

// ---------------------------------------------------------------------------
// read-program-includes: a program's includes from the program index (D010INC) by SQL

for (const set of SETS) {
  describe(`workaround/${set}/read-program-includes.js`, () => {
    const code = () => codeOf(set, 'read-program-includes');
    const run = async (names: string[] | undefined, most?: number) => {
      const server = new WorkaroundServer(
        set,
        undefined,
        '',
        names === undefined
          ? undefined
          : () => names.map((name) => ({ INCLUDE: name })),
        {},
        most,
      );
      const answer = objectOf(
        await runScript(code(), { program: 'sapmzx' }, server),
      );
      return { server, answer };
    };

    it('the includes in order, counted by the start of the name; parts of class pools, type groups and system entries counted apart', async () => {
      const { server, answer } = await run([
        'MZXABCO02',
        'MZXABCF01',
        'MZXABCF02',
        'MZXABCI01',
        'MZXABCO01',
        'MZXTOP',
        `ZCL_SHORT${'='.repeat(21)}CU`,
        // An owner of 30 characters leaves no filler.
        `${'ZCL_'.padEnd(30, 'X')}CU`,
        `ZENH${'='.repeat(26)}E`,
        // An include's own name may have 30 characters.
        'MZXABC_'.padEnd(30, 'Y'),
        '%_CICON',
        '<SYSINI>',
        '<ICON>',
      ]);
      assert.deepEqual(answer, {
        summary: {
          routes: ['sql'],
          program: 'SAPMZX',
          includes: 8,
          by_start: { MZXABC: 6, others: 2 },
          not_includes: { system: 1, type_groups: 1, parts: 3 },
        },
        data: {
          includes: [
            '<ICON>',
            'MZXABCF01',
            'MZXABCF02',
            'MZXABCI01',
            'MZXABCO01',
            'MZXABCO02',
            'MZXABC_'.padEnd(30, 'Y'),
            'MZXTOP',
          ],
        },
      });
      assert.deepEqual(server.statements, [
        "SELECT include FROM d010inc WHERE master = 'SAPMZX'",
      ]);
      assert.deepEqual(classSteps(server), []);
    });

    it('a program the index does not name is absent; a short read says so and claims no absence', async () => {
      assert.deepEqual((await run([])).answer, {
        summary: {
          routes: ['sql'],
          program: 'SAPMZX',
          absent: true,
          includes: 0,
        },
        data: { includes: [] },
      });
      const short = objectOf((await run(['MZXA', 'MZXB'], 1)).answer.summary);
      assert.equal(Object.keys(short)[0], 'incomplete');
      assert.equal(short.includes, 1);
      const none = objectOf((await run(['MZXA', 'MZXB'], 0)).answer.summary);
      assert.equal(none.absent, undefined);
      assert.ok(Array.isArray(none.incomplete));
    });

    it('without the SQL read it says what it needs and reads nothing', async () => {
      await assert.rejects(
        run(undefined),
        (error: Error) =>
          error.message.includes('--enable-data-tools') &&
          error.message.includes('nothing was read'),
      );
    });
  });
}

// ---------------------------------------------------------------------------
// read-callers: who calls function modules, from the cross-reference index (CROSS) by SQL

/** The index's rows of a customer exit, as CROSS holds them. */
const CROSS_ROWS: JsonObject[] = [
  { NAME: 'EXIT_SAPMM06E_012', INCLUDE: 'MM06EF0C_CUSTOMER_DATA_CHECK' },
  { NAME: 'EXIT_SAPMM06E_012', INCLUDE: 'LMEOUTD32' },
];

for (const set of SETS) {
  describe(`workaround/${set}/read-callers.js`, () => {
    const code = () => codeOf(set, 'read-callers');

    it('each module with its calling includes from CROSS, each include with the programs that include it; a module with no call is absent; no class', async () => {
      const server = new WorkaroundServer(set, undefined, '', (statement) =>
        statement.includes('FROM cross')
          ? CROSS_ROWS
          : statement.includes('FROM d010inc')
            ? [
                { MASTER: 'SAPMM06E', INCLUDE: 'MM06EF0C_CUSTOMER_DATA_CHECK' },
                {
                  MASTER: 'SAPLMEOUT',
                  INCLUDE: 'MM06EF0C_CUSTOMER_DATA_CHECK',
                },
              ]
            : [],
      );
      const answer = answerObject(
        await runStored(
          code(),
          { modules: ['exit_sapmm06e_012', 'Z_NONE'] },
          server,
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      assert.deepEqual(answer, {
        routes: ['sql'],
        callers_from: EXIT_CALLERS_FROM(['EXIT_SAPMM06E_012']),
        modules: [
          {
            module: 'EXIT_SAPMM06E_012',
            callers: [
              { include: 'LMEOUTD32', programs: ['LMEOUTD32'] },
              {
                include: 'MM06EF0C_CUSTOMER_DATA_CHECK',
                programs: ['SAPLMEOUT', 'SAPMM06E'],
              },
            ],
          },
          { module: 'Z_NONE', callers: [] },
        ],
        absent: ['Z_NONE'],
      });
      // No source is searched: the index alone names the callers.
      assert.deepEqual(server.searches, []);
      assert.deepEqual(server.statements, [
        "SELECT name, include FROM cross WHERE type = 'F' AND name IN ( 'EXIT_SAPMM06E_012', 'Z_NONE' )",
        "SELECT master, include FROM d010inc WHERE include IN ( 'LMEOUTD32', 'MM06EF0C_CUSTOMER_DATA_CHECK' )",
      ]);
      assert.deepEqual(classSteps(server), []);
    });

    it('each message with the includes that send it, from CROSS type N by <class>%<number>, kept where the name is its class filled to 20 and its number; beside the modules; a message with no use is absent', async () => {
      // The index keeps a message as its class filled with blanks to 20
      // characters, then its three-digit number (measured on premise).
      const named = `FE${' '.repeat(18)}752`;
      const server = new WorkaroundServer(set, undefined, '', (statement) =>
        statement.includes("type = 'N'")
          ? [
              { NAME: named, INCLUDE: 'RFBILA00_F01' },
              { NAME: named, INCLUDE: 'RFSBWA00' },
              // FE%752 matches another class's message too: left out.
              { NAME: `FEB${' '.repeat(17)}752`, INCLUDE: 'ZOTHER' },
            ]
          : statement.includes('FROM cross')
            ? CROSS_ROWS
            : statement.includes('FROM d010inc')
              ? [{ MASTER: 'RFBILA00', INCLUDE: 'RFBILA00_F01' }]
              : [],
      );
      const answer = answerObject(
        await runStored(
          code(),
          {
            modules: ['EXIT_SAPMM06E_012'],
            messages: [
              { class: 'fe', number: 752 },
              { class: 'FE', number: '752' },
              { class: 'ZNONE', number: '1' },
            ],
          },
          server,
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      assert.deepEqual(answer, {
        routes: ['sql'],
        callers_from: EXIT_CALLERS_FROM(['EXIT_SAPMM06E_012']),
        modules: [
          {
            module: 'EXIT_SAPMM06E_012',
            callers: [
              { include: 'LMEOUTD32', programs: ['LMEOUTD32'] },
              {
                include: 'MM06EF0C_CUSTOMER_DATA_CHECK',
                programs: ['MM06EF0C_CUSTOMER_DATA_CHECK'],
              },
            ],
          },
        ],
        messages: [
          {
            class: 'FE',
            number: '752',
            callers: [
              { include: 'RFBILA00_F01', programs: ['RFBILA00'] },
              { include: 'RFSBWA00', programs: ['RFSBWA00'] },
            ],
          },
          { class: 'ZNONE', number: '001', callers: [] },
        ],
        absent: ['ZNONE 001'],
      });
      assert.deepEqual([...server.statements].sort(), [
        "SELECT master, include FROM d010inc WHERE include IN ( 'LMEOUTD32', 'MM06EF0C_CUSTOMER_DATA_CHECK', 'RFBILA00_F01', 'RFSBWA00' )",
        "SELECT name, include FROM cross WHERE type = 'F' AND name IN ( 'EXIT_SAPMM06E_012' )",
        "SELECT name, include FROM cross WHERE type = 'N' AND ( name LIKE 'FE%752' OR name LIKE 'ZNONE%001' )",
      ]);
    });

    it('a customer exit the index records no call of: no source is searched, the exit is absent from the index, and the answer says first that the callers come from the index alone, naming the heavy script', async () => {
      const server = new WorkaroundServer(set, undefined, '', () => []);
      server.sourceAnswers['PROG/P SAPMV45A'] = ok({
        results: [
          {
            include: 'MV45AF0A_AG_VORSCHLAGEN',
            line: 12,
            snippet: "CALL CUSTOMER-FUNCTION '002'",
          },
        ],
        truncated: { by_object_cap: false },
      });
      const first = objectOf(
        objectOf(
          await runScript(
            code(),
            { modules: ['EXIT_SAPMV45A_002', 'Z_PLAIN'] },
            server,
            undefined,
            { temporary: NO_TEMPORARY },
          ),
        ).summary,
      );
      assert.equal(
        Object.keys(first)[0],
        'callers_from',
        JSON.stringify(first),
      );
      assert.equal(
        first.callers_from,
        EXIT_CALLERS_FROM(['EXIT_SAPMV45A_002']),
      );
      assert.deepEqual(server.searches, []);
      const again = new WorkaroundServer(set, undefined, '', () => []);
      again.sourceAnswers['PROG/P SAPMV45A'] =
        server.sourceAnswers['PROG/P SAPMV45A'];
      const answer = answerObject(
        await runStored(
          code(),
          { modules: ['EXIT_SAPMV45A_002'] },
          again,
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      assert.deepEqual(answer, {
        callers_from: EXIT_CALLERS_FROM(['EXIT_SAPMV45A_002']),
        routes: ['sql'],
        modules: [{ module: 'EXIT_SAPMV45A_002', callers: [] }],
        absent: ['EXIT_SAPMV45A_002'],
      });
      assert.deepEqual(again.searches, []);
    });

    it('a module that is no customer exit gets no word of the source search', async () => {
      const server = new WorkaroundServer(set, undefined, '', () => []);
      const answer = objectOf(
        await runScript(code(), { modules: ['Z_PLAIN'] }, server, undefined, {
          temporary: NO_TEMPORARY,
        }),
      );
      assert.equal(answer.callers_from, undefined, JSON.stringify(answer));
      assert.deepEqual(server.searches, []);
    });

    it('messages alone read no module, and a message the index holds no use of is absent', async () => {
      const server = new WorkaroundServer(set, undefined, '', () => []);
      const answer = answerObject(
        await runStored(
          code(),
          { messages: [{ class: 'FE', number: 1 }] },
          server,
        ),
      );
      assert.deepEqual(answer, {
        routes: ['sql'],
        messages: [{ class: 'FE', number: '001', callers: [] }],
        absent: ['FE 001'],
      });
      assert.deepEqual(server.statements, [
        "SELECT name, include FROM cross WHERE type = 'N' AND ( name LIKE 'FE%001' )",
      ]);
    });

    it('a short read claims no absence and says so in incomplete', async () => {
      const server = new WorkaroundServer(
        set,
        undefined,
        '',
        (statement) => (statement.includes('FROM cross') ? CROSS_ROWS : []),
        {},
        1,
      );
      const answer = answerObject(
        await runStored(code(), { modules: ['EXIT_SAPMM06E_012'] }, server),
      );
      assert.equal(answer.absent, undefined);
      assert.deepEqual(answer.incomplete, [
        'the cross-reference index (CROSS): 1 of the 2 rows SAP counts were read',
      ]);
    });

    it('without the SQL read it says so, naming the parameter, and reads nothing else; a name it cannot take is refused before any call', async () => {
      const server = new WorkaroundServer(set, undefined, '', undefined);
      await assert.rejects(
        runStored(code(), { modules: ['EXIT_SAPMM06E_012'] }, server),
        (error: Error) =>
          error.message.includes('the cross-reference index (CROSS)') &&
          error.message.includes('--enable-data-tools') &&
          error.message.includes('nothing was created'),
      );
      assert.deepEqual(server.calls.map(callName), [SQL_TOOL[set]]);
      const refusals: Array<[JsonObject, RegExp]> = [
        [{}, /give modules or messages/],
        [{ modules: [] }, /give modules or messages/],
        [{ modules: ["A' OR 1 = 1"] }, /must be a function module name/],
        [
          { messages: [{ class: "F' OR 1", number: 1 }] },
          /messages\[0\]\.class must be a message class/,
        ],
        [
          { messages: [{ class: 'FE', number: '7520' }] },
          /messages\[0\]\.number must be a message number/,
        ],
        [
          { messages: [{ class: 'FE', number: '7a' }] },
          /messages\[0\]\.number must be a message number/,
        ],
      ];
      for (const [args, words] of refusals) {
        const refusedFirst = new WorkaroundServer(set, undefined, '', () => []);
        await assert.rejects(runStored(code(), args, refusedFirst), words);
        assert.deepEqual(refusedFirst.calls, []);
      }
    });
  });
}

// ---------------------------------------------------------------------------
// read-enhancements: each case by ADT first, then what only the tables hold by SQL or a helper class; the answer names the last route taken

const FACTS_URI = 'mcp-abap://transfer/facts-enhancement-calls';

/** Which ADT read a call is, for either set: metadata, search, spot, where-used, function module, include. */
function adtRead(
  set: SetName,
  name: string,
  args: JsonValue,
): string | undefined {
  if (set === 'core') {
    return {
      GetEnhancementImpl: 'metadata',
      SearchObject: 'search',
      GetEnhancementSpot: 'spot',
      GetWhereUsed: 'where-used',
      GetFunctionModule: 'function',
      GetInclude: 'include',
    }[name];
  }
  if (name === 'HandlerSearch') {
    return { search_object: 'search', where_used: 'where-used' }[
      field(args, 'action') ?? ''
    ];
  }
  if (name !== 'HandlerRead') return undefined;
  return {
    ENHANCEMENT_IMPLEMENTATION: 'metadata',
    ENHANCEMENT_SPOT: 'spot',
    FUNCTION_MODULE: 'function',
    INCLUDE: 'include',
  }[field(args, 'object_type') ?? ''];
}

/** What the ADT side of the fake knows: each read by the name it is asked for; any other is refused 'not found'. */
type AdtFacts = {
  metadata?: Record<string, JsonObject[]>;
  search?: Record<string, JsonObject[]>;
  spot?: Record<string, JsonObject[]>;
  whereUsed?: Record<string, JsonObject>;
  function?: Record<string, JsonObject>;
  /** An include's source; null for one never created, which SAP answers ExceptionResourceNotFound. */
  include?: Record<string, string | null>;
};

/** The name an ADT read is asked for. */
function askedName(kind: string, args: JsonValue): string {
  if (kind === 'where-used') {
    const objects = (args as JsonObject).objects as JsonObject[];
    return String(objects[0]?.object_name ?? '');
  }
  const key = {
    metadata: 'enhancement_name',
    search: 'object_name',
    spot: 'enhancement_spot',
    function: 'function_module_name',
    include: 'include_name',
  }[kind];
  // HandlerSearch's search_object names its mask `query`.
  if (kind === 'search') {
    return field(args, 'query') ?? field(args, key ?? '') ?? '';
  }
  // HandlerRead names every object `object_name`.
  return field(args, key ?? '') ?? field(args, 'object_name') ?? '';
}

/** A server with the tables by `rowsOf` (undefined: no SQL read), the helper class's `output`, the ADT facts and a code-facts table. */
class EnhancementServer extends WorkaroundServer {
  readonly adtCalls: string[] = [];
  /** Each ADT read (`adt`) and SQL read (`sql`) in the order the script made them. */
  readonly order: string[] = [];
  constructor(
    set: SetName,
    rowsOf: ((statement: string) => JsonObject[]) | undefined,
    private readonly adt: AdtFacts = {},
    options: { output?: string; facts?: JsonObject; most?: number } = {},
  ) {
    super(set, undefined, options.output ?? '', rowsOf, {}, options.most);
    this.facts = options.facts ?? {};
  }
  private readonly facts: JsonObject;

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    const kind = adtRead(this.setName, name, args);
    if (kind !== undefined) {
      const asked = askedName(kind, args);
      this.adtCalls.push(`${kind} ${asked}`);
      this.order.push('adt');
      if (kind === 'include' && this.adt.include?.[asked] === null) {
        return refused('{"status":404,"adt_type":"ExceptionResourceNotFound"}');
      }
      const known = this.answerOf(kind, asked);
      return known === undefined ? refused('not found') : ok(known);
    }
    // Core's read, or compact's HandlerResource read by its step (2026-12-27).
    if (
      (name === 'ReadResource' || name === 'HandlerResource.read') &&
      field(args, 'uri') === FACTS_URI
    ) {
      return ok({ text: JSON.stringify(this.facts) });
    }
    if (name === SQL_TOOL[this.setName]) this.order.push('sql');
    return super.answer(name, args);
  }

  private answerOf(kind: string, asked: string): JsonObject | undefined {
    const adt = this.adt;
    if (kind === 'metadata') {
      const own = adt.metadata?.[asked];
      return own === undefined
        ? undefined
        : {
            enhancement_name: asked,
            part: 'metadata',
            metadata: { badi_implementations: own },
          };
    }
    if (kind === 'search') {
      return { items: adt.search?.[asked] ?? [], totals: {}, errors: [] };
    }
    if (kind === 'spot') {
      const own = adt.spot?.[asked];
      return own === undefined
        ? undefined
        : { enhancement_spot: asked, metadata: { badi_definitions: own } };
    }
    if (kind === 'where-used') {
      const own = adt.whereUsed?.[asked];
      return own === undefined ? undefined : { queries: [own] };
    }
    if (kind === 'function') return adt.function?.[asked];
    const code = adt.include?.[asked];
    return code === undefined || code === null
      ? undefined
      : { include_name: asked, source: code };
  }
}

/** The tables, by the read's id, as the SQL read and the helper class answer them. */
const ENHANCEMENT_TABLES: Readonly<Record<string, JsonObject[]>> = {
  BADI_MAIN: [
    {
      BADI_NAME: 'ZBADI',
      INTERFACE_NAME: 'ZIF_BADI',
      SINGLE_USE: '',
      DEFAULT_CLASS: '',
    },
    {
      BADI_NAME: 'ZBADI_NONE',
      INTERFACE_NAME: 'ZIF_NONE',
      SINGLE_USE: 'X',
      DEFAULT_CLASS: 'ZCL_FALLBACK',
    },
  ],
  BADI_SPOT: [
    { BADI_NAME: 'ZBADI', ENHSPOTNAME: 'ZSPOT' },
    { BADI_NAME: 'ZBADI_NONE', ENHSPOTNAME: 'ZSPOT_NONE' },
  ],
  BADI_IMPL: [
    {
      BADI_NAME: 'ZBADI',
      POS: '2',
      ENHNAME: 'ZENH_B',
      BADI_IMPL: 'ZIMPL_B',
      CLASS_NAME: 'ZCL_B',
      IS_DEFAULT: 'X',
    },
    {
      BADI_NAME: 'ZBADI',
      POS: '1',
      ENHNAME: 'ZENH_A',
      BADI_IMPL: 'ZIMPL_A',
      CLASS_NAME: 'ZCL_A',
      IS_DEFAULT: '',
    },
  ],
  SXS_ATTR: [
    {
      EXIT_NAME: 'ZCLASSIC',
      MLTP_USE: 'X',
      FLT_TYPE: '',
      INTERNAL: '',
      MIG_BADI_NAME: '',
    },
  ],
  SXS_INTER: [{ EXIT_NAME: 'ZCLASSIC', INTER_NAME: 'ZIF_EX_CLASSIC' }],
  SXC_EXIT: [
    { IMP_NAME: 'ZIMP_ON', EXIT_NAME: 'ZCLASSIC' },
    { IMP_NAME: 'ZIMP_OFF', EXIT_NAME: 'ZCLASSIC' },
  ],
  SXC_ATTR: [
    { IMP_NAME: 'ZIMP_ON', ACTIVE: 'X' },
    { IMP_NAME: 'ZIMP_OFF', ACTIVE: '' },
  ],
  SXC_CLASS: [
    {
      IMP_NAME: 'ZIMP_ON',
      INTER_NAME: 'ZIF_EX_CLASSIC',
      IMP_CLASS: 'ZCL_IM_ON',
    },
    {
      IMP_NAME: 'ZIMP_OFF',
      INTER_NAME: 'ZIF_EX_CLASSIC',
      IMP_CLASS: 'ZCL_IM_OFF',
    },
  ],
  // ZIMP_OFF has no directory entry: no package is said.
  TADIR: [{ OBJ_NAME: 'ZIMP_ON', DEVCLASS: 'ZPACKAGE' }],
  MODSAP: [{ NAME: 'V45A0001', MEMBER: 'EXIT_SAPMV45A_001' }],
  MODACT: [
    { NAME: 'ZPROJ_OLD', MEMBER: 'V45A0001' },
    { NAME: 'ZPROJ', MEMBER: 'V45A0001' },
  ],
  MODATTR: [
    { NAME: 'ZPROJ', STATUS: 'A' },
    { NAME: 'ZPROJ_OLD', STATUS: '' },
  ],
  CROSS: [
    { NAME: 'EXIT_SAPMV45A_001', INCLUDE: 'MV45AFZZ' },
    { NAME: 'EXIT_SAPMV45A_001', INCLUDE: 'LV45AU01' },
  ],
  D010INC: [
    { MASTER: 'SAPMV45A', INCLUDE: 'MV45AFZZ' },
    { MASTER: 'SAPMV45A', INCLUDE: 'MV45AFZZ' },
  ],
};

/** The table a statement reads: the name after its first FROM. */
function tableOf(statement: string): string {
  const rest = statement.slice(statement.indexOf(' FROM ') + 6);
  return rest.slice(0, rest.indexOf(' ')).toUpperCase();
}

/** The rows of a statement, from ENHANCEMENT_TABLES. */
const enhancementRows = (statement: string): JsonObject[] =>
  ENHANCEMENT_TABLES[tableOf(statement)] ?? [];

/** The helper class's output of every table, as its read method writes it. */
function helperOutput(tables: Readonly<Record<string, JsonObject[]>>): string {
  const ids: Record<string, string> = {
    BADI_MAIN: 'main',
    BADI_SPOT: 'spot',
    BADI_IMPL: 'impl',
    SXS_ATTR: 'sxs_attr',
    SXS_INTER: 'sxs_inter',
    SXC_EXIT: 'sxc_exit',
    SXC_ATTR: 'sxc_attr',
    SXC_CLASS: 'sxc_class',
    TADIR: 'tadir',
    MODSAP: 'modsap',
    MODACT: 'modact',
    MODATTR: 'modattr',
    CROSS: 'cross',
    D010INC: 'd010inc',
  };
  const lines: string[] = [];
  for (const [table, rows] of Object.entries(tables)) {
    for (const row of rows) {
      lines.push(`RSE:R${ids[table]}`);
      for (const [name, value] of Object.entries(row)) {
        if (value !== '') lines.push(`RSE:V${name}=${String(value)}`);
      }
    }
  }
  return [...lines, 'RSE:END'].join('\n');
}

/** A BAdI definition as the repository search answers it, in the spot `spot`. */
const definitionIn = (badi: string, spot: string): JsonObject[] => [
  {
    object_type: 'ENHS/XB',
    object_name: badi,
    uri: `/sap/bc/adt/enhancements/enhsxsb/${spot.toLowerCase()}#type=enhs%2fxb;name=${badi.toLowerCase()}`,
  },
];

/** An enhancement implementation a where-used list names. */
const enhancementUser = (name: string): JsonObject => ({
  role: 'result',
  object_type: 'ENHO/XHB',
  object_name: name,
});

/**
 * What ADT reads, read first: ZBADI whole — its spot, its interface, the
 * three enhancement implementations its where-used list names, ZENH_C's an
 * inactive one of ZBADI beside one of another BAdI; ZBADI_NONE found, its
 * spot not read, so the tables read it whole; ZNOWHERE has no definition;
 * EXIT_SAPMV45A_001's group and its include. Nothing else is known.
 */
const ENHANCEMENT_ADT: AdtFacts = {
  search: {
    ZBADI: definitionIn('ZBADI', 'ZSPOT'),
    ZBADI_NONE: definitionIn('ZBADI_NONE', 'ZSPOT_NONE'),
  },
  spot: { ZSPOT: [{ name: 'ZBADI', interface: 'ZIF_BADI' }] },
  whereUsed: {
    ZIF_BADI: {
      items: [
        enhancementUser('ZENH_A'),
        enhancementUser('ZENH_B'),
        enhancementUser('ZENH_C'),
      ],
      totals: { references_sap: 3, references_returned: 3 },
      errors: [],
    },
  },
  metadata: {
    ZENH_A: [
      {
        name: 'ZIMPL_A',
        active: true,
        default: false,
        badi_definition: 'ZBADI',
        implementing_class: 'ZCL_A',
      },
    ],
    ZENH_B: [
      {
        name: 'ZIMPL_B',
        active: true,
        default: true,
        badi_definition: 'ZBADI',
        implementing_class: 'ZCL_B',
      },
    ],
    ZENH_C: [
      {
        name: 'zimpl_c',
        active: false,
        default: false,
        badi_definition: 'ZBADI',
        implementing_class: 'ZCL_C',
      },
      { name: 'ZIMPL_OTHER', active: true, badi_definition: 'ZOTHER' },
    ],
  },
  function: {
    EXIT_SAPMV45A_001: {
      function_module_name: 'EXIT_SAPMV45A_001',
      function_group_name: 'xv45',
      source: 'FUNCTION exit_sapmv45a_001.\n  INCLUDE zxv45u01 .\nENDFUNCTION.',
    },
  },
  include: { ZXV45U01: 'x = 1.' },
};

/** The gap of ZBADI_NONE, which ADT could not read: its inactive implementations, with why. */
const noneUnread = (set: SetName): JsonObject => ({
  target: 'ZBADI_NONE',
  code: 'inactive_unknown',
  message: `its inactive implementations are not known: BADI_IMPL holds only the active ones, and ADT, which lists them all, did not read it: its interface is not known: the spot ZSPOT_NONE was not read: ${set === 'core' ? 'GetEnhancementSpot' : 'HandlerRead'}: not found; give it as { name, interface }`,
});

/** What ADT and the tables give together, on route sql and temporary-class alike. */
const TABLE_ANSWER = {
  badis: [
    {
      badi: 'ZBADI',
      spot: 'ZSPOT',
      interface: 'ZIF_BADI',
      single_use: false,
      implementations: [
        {
          implementation: 'ZIMPL_A',
          enhancement: 'ZENH_A',
          class: 'ZCL_A',
          active: true,
        },
        {
          implementation: 'ZIMPL_B',
          enhancement: 'ZENH_B',
          class: 'ZCL_B',
          default: true,
          active: true,
        },
        {
          implementation: 'ZIMPL_C',
          enhancement: 'ZENH_C',
          class: 'ZCL_C',
          active: false,
        },
      ],
    },
    {
      badi: 'ZBADI_NONE',
      spot: 'ZSPOT_NONE',
      interface: 'ZIF_NONE',
      single_use: true,
      default_class: 'ZCL_FALLBACK',
      implementations: [],
    },
  ],
  classic: [
    {
      badi: 'ZCLASSIC',
      interface: 'ZIF_EX_CLASSIC',
      multiple_use: true,
      implementations: [
        { implementation: 'ZIMP_OFF', class: 'ZCL_IM_OFF', active: false },
        {
          implementation: 'ZIMP_ON',
          class: 'ZCL_IM_ON',
          package: 'ZPACKAGE',
          active: true,
        },
      ],
    },
  ],
  functions: [
    {
      function: 'EXIT_SAPMV45A_001',
      function_group: 'XV45',
      includes: [{ include: 'ZXV45U01', lines: ['x = 1.'] }],
      enhancement: 'V45A0001',
      projects: [
        { project: 'ZPROJ', status: 'A', active: true },
        { project: 'ZPROJ_OLD', status: '', active: false },
      ],
      callers: [
        { include: 'LV45AU01', programs: ['LV45AU01'] },
        { include: 'MV45AFZZ', programs: ['SAPMV45A'] },
      ],
    },
  ],
  absent: ['ZNOWHERE', 'ZNO_CLASSIC', 'EXIT_SAPMV45A_999'],
  // The exit SAP knows, its callers from the index alone; the one it does not, absent.
  callers_from: EXIT_CALLERS_FROM(['EXIT_SAPMV45A_001']),
};

const ALL_KINDS: JsonObject = {
  badis: ['zbadi', 'ZBADI_NONE', 'ZNOWHERE'],
  classic: ['ZCLASSIC', 'ZNO_CLASSIC'],
  functions: ['EXIT_SAPMV45A_001', 'EXIT_SAPMV45A_999'],
};

for (const set of SETS) {
  describe(`workaround/${set}/search-exit-callers-in-source.js`, () => {
    const code = () => codeOf(set, 'search-exit-callers-in-source');

    it("each exit's callers from its program's source, CALL CUSTOMER-FUNCTION '<number>' — a comment and another number left out —, one search per program; an exit searched whole with no call is absent; no SQL read, no class", async () => {
      const server = new WorkaroundServer(set, undefined, '', () => []);
      server.sourceAnswers['PROG/P SAPMV45A'] = ok({
        results: [
          {
            include: 'MV45AF0A_AG_VORSCHLAGEN',
            line: 12,
            snippet: "CALL CUSTOMER-FUNCTION '002'",
          },
          {
            include: 'MV45AFZB',
            line: 4,
            snippet: "call customer-function '003'",
          },
          {
            include: 'MV45AFZC',
            line: 8,
            snippet: `WRITE 'x'. " CALL CUSTOMER-FUNCTION '002'`,
          },
        ],
        truncated: { by_object_cap: false },
      });
      const answer = answerObject(
        await runStored(
          code(),
          { exits: ['exit_sapmv45a_002', 'EXIT_SAPMV45A_005'] },
          server,
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      assert.deepEqual(answer, {
        routes: ['adt'],
        exits: [
          {
            exit: 'EXIT_SAPMV45A_002',
            program: 'SAPMV45A',
            callers: [
              { include: 'MV45AF0A_AG_VORSCHLAGEN', programs: ['SAPMV45A'] },
            ],
          },
          { exit: 'EXIT_SAPMV45A_005', program: 'SAPMV45A', callers: [] },
        ],
        absent: ['EXIT_SAPMV45A_005'],
      });
      assert.deepEqual(server.searches, [
        'CUSTOMER-FUNCTION in PROG/P SAPMV45A',
      ]);
      assert.deepEqual(server.statements, []);
      assert.deepEqual(classSteps(server), []);
    });

    it("a SAPL program's exit is searched in its function group; a search refused, or one that left a source unread, says so in incomplete and claims no absence", async () => {
      const server = new WorkaroundServer(set, undefined, '', () => []);
      server.sourceAnswers['FUGR/F XYZ'] = refused('the search was cancelled');
      server.sourceAnswers['PROG/P SAPMZZ'] = ok({
        results: [],
        truncated: { by_object_cap: false, by_unread: true },
        unread: [{ object_type: 'PROG', object_name: 'MZZ01', uri: '/x' }],
      });
      const answer = answerObject(
        await runStored(
          code(),
          { exits: ['EXIT_SAPLXYZ_001', 'EXIT_SAPMZZ_001'] },
          server,
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      assert.equal(answer.absent, undefined, JSON.stringify(answer));
      const incomplete = answer.incomplete;
      assert.ok(Array.isArray(incomplete), JSON.stringify(answer));
      assert.equal(incomplete.length, 2, JSON.stringify(incomplete));
      assert.ok(String(incomplete[0]).includes('SAPLXYZ'));
      assert.ok(String(incomplete[0]).includes('the search was cancelled'));
      assert.ok(String(incomplete[1]).includes('MZZ01'));
      assert.deepEqual(server.searches, [
        'CUSTOMER-FUNCTION in FUGR/F XYZ',
        'CUSTOMER-FUNCTION in PROG/P SAPMZZ',
      ]);
    });

    it('a function group that gave no source to search is not a group without the call: incomplete says so, nothing is absent', async () => {
      const server = new WorkaroundServer(set, undefined, '', () => []);
      // The served search's own answer over a group SAP lists nothing in.
      const sap = contextOn(
        standOn({ nodes: {}, sources: {}, fugrChildren: {}, masks: {} }),
      );
      declareSystemKind(sap.connection, 'onprem');
      const searched = await handleSearchSource(sap, {
        query: 'CUSTOMER-FUNCTION',
        objects: [{ object_type: 'FUGR/F', object_name: 'XYZ' }],
        detail: 'medium',
      });
      assert.equal(searched.isError, false, textOf(searched));
      server.sourceAnswers['FUGR/F XYZ'] = ok(JSON.parse(textOf(searched)));
      const answer = answerObject(
        await runStored(
          code(),
          { exits: ['EXIT_SAPLXYZ_001'] },
          server,
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      assert.equal(answer.absent, undefined, JSON.stringify(answer));
      assert.match(
        JSON.stringify(answer.incomplete),
        /not searched: FUGR XYZ: SAP lists no function module/,
      );
    });

    it('a name that is no customer exit is refused before anything is searched', async () => {
      const server = new WorkaroundServer(set, undefined, '', () => []);
      await assert.rejects(
        runScript(code(), { exits: ['Z_PLAIN'] }, server, undefined, {
          temporary: NO_TEMPORARY,
        }),
        /exits\[0\] must be a customer exit's function/,
      );
      assert.deepEqual(server.searches, []);
    });
  });

  describe(`workaround/${set}/read-enhancements.js`, () => {
    const code = () => codeOf(set, 'read-enhancements');

    it("a customer exit's callers from the index alone on route sql, none read on route adt: no source is searched, and the answer says so first, naming the heavy script", async () => {
      const hits = ok({
        results: [
          {
            include: 'MV45AF0A_X',
            line: 3,
            snippet: "CALL CUSTOMER-FUNCTION '001'",
          },
        ],
        truncated: { by_object_cap: false },
      });
      // The index holds no call of the exit here.
      const bySql = new EnhancementServer(
        set,
        (statement) =>
          statement.includes('FROM cross') ? [] : enhancementRows(statement),
        ENHANCEMENT_ADT,
      );
      bySql.sourceAnswers['PROG/P SAPMV45A'] = hits;
      const sql = objectOf(
        objectOf(
          await runScript(
            code(),
            { functions: ['EXIT_SAPMV45A_001'] },
            bySql,
            undefined,
            { temporary: NO_TEMPORARY },
          ),
        ).summary,
      );
      assert.equal(Object.keys(sql)[0], 'callers_from', JSON.stringify(sql));
      assert.equal(sql.callers_from, EXIT_CALLERS_FROM(['EXIT_SAPMV45A_001']));
      assert.deepEqual(sql.routes, ['adt', 'sql']);
      assert.deepEqual(bySql.searches, []);
      const byAdt = new EnhancementServer(set, undefined, ENHANCEMENT_ADT);
      byAdt.sourceAnswers['PROG/P SAPMV45A'] = hits;
      const adt = answerObject(
        await runStored(
          code(),
          { functions: ['EXIT_SAPMV45A_001'] },
          byAdt,
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      assert.deepEqual(adt.routes, ['adt']);
      assert.equal(
        adt.callers_from,
        EXIT_CALLERS_UNREAD(['EXIT_SAPMV45A_001']),
      );
      const [alone] = adt.functions as JsonObject[];
      assert.equal(alone?.callers, undefined, JSON.stringify(alone));
      assert.deepEqual(byAdt.searches, []);
    });

    it("route sql: each case by ADT first — a new BAdI, its implementations, inactive ones too, a customer exit's group and includes —, then only what the tables hold: BADI_MAIN for a BAdI ADT read, its spot and BADI_IMPL too for one it could not; classic and customer exits from their tables; no class", async () => {
      const server = new EnhancementServer(
        set,
        enhancementRows,
        ENHANCEMENT_ADT,
      );
      const answer = answerObject(
        await runStored(code(), ALL_KINDS, server, undefined, {
          temporary: NO_TEMPORARY,
        }),
      );
      assert.deepEqual(answer, {
        routes: ['adt', 'sql'],
        ...TABLE_ANSWER,
        gaps: [noneUnread(set)],
      });
      // Every ADT read before the first SQL read.
      const firstSql = server.order.indexOf('sql');
      assert.ok(firstSql > 0, server.order.join(' '));
      assert.equal(
        server.order.lastIndexOf('adt') < firstSql,
        true,
        server.order.join(' '),
      );
      assert.deepEqual(
        server.statements.filter((each) => each.includes(' FROM badi_')),
        [
          "SELECT badi_name, interface_name, single_use, default_class FROM badi_main WHERE badi_name IN ( 'ZBADI', 'ZBADI_NONE' )",
          "SELECT badi_name, enhspotname FROM badi_spot WHERE badi_name IN ( 'ZBADI_NONE' )",
          "SELECT badi_name, pos, enhname, badi_impl, class_name, is_default FROM badi_impl WHERE badi_name IN ( 'ZBADI_NONE' )",
        ],
      );
      assert.ok(
        server.statements.some((each) =>
          each.includes(
            "FROM sxc_attr WHERE imp_name IN ( SELECT imp_name FROM sxc_exit WHERE exit_name IN ( 'ZCLASSIC', 'ZNO_CLASSIC' ) )",
          ),
        ),
      );
      assert.ok(
        server.statements.some((each) =>
          each.includes(
            "FROM modattr WHERE name IN ( SELECT name FROM modact WHERE member IN ( SELECT name FROM modsap WHERE typ = 'E' AND member IN ( 'EXIT_SAPMV45A_001', 'EXIT_SAPMV45A_999' ) ) )",
          ),
        ),
      );
      // Who calls each exit: the index and the programs of its includes.
      for (const statement of [
        "SELECT name, include FROM cross WHERE type = 'F' AND name IN ( 'EXIT_SAPMV45A_001', 'EXIT_SAPMV45A_999' )",
        "SELECT master, include FROM d010inc WHERE include IN ( SELECT include FROM cross WHERE type = 'F' AND name IN ( 'EXIT_SAPMV45A_001', 'EXIT_SAPMV45A_999' ) )",
      ]) {
        assert.ok(server.statements.includes(statement), statement);
      }
      assert.deepEqual(classSteps(server), []);
      // The classes ADT's where-used list names stand beside the tables'
      // implementations where the tables give the interface ADT read.
      const same = new EnhancementServer(set, enhancementRows, {
        whereUsed: {
          ZIF_EX_CLASSIC: {
            items: [
              {
                role: 'result',
                object_type: 'CLAS/OC',
                object_name: 'ZCL_IM_ON',
              },
              {
                role: 'result',
                object_type: 'CLAS/OC',
                object_name: 'CL_EXM_IM_ZCLASSIC',
              },
            ],
            totals: {},
            errors: [],
          },
        },
      });
      const both = answerObject(
        await runStored(
          code(),
          { classic: [{ name: 'ZCLASSIC', interface: 'ZIF_EX_CLASSIC' }] },
          same,
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      assert.deepEqual(both.classic, [
        {
          ...TABLE_ANSWER.classic[0],
          classes: ['CL_EXM_IM_ZCLASSIC', 'ZCL_IM_ON'],
          example_classes: ['CL_EXM_IM_ZCLASSIC'],
        },
      ]);
      assert.equal(both.gaps, undefined);
    });

    it('route temporary-class: without the SQL read, after ADT one temporary class selects the same tables and the answer is that of route sql; the class is deleted', async () => {
      const server = new EnhancementServer(set, undefined, ENHANCEMENT_ADT, {
        output: helperOutput(ENHANCEMENT_TABLES),
      });
      const answer = answerObject(await runStored(code(), ALL_KINDS, server));
      const { class_name: className, ...rest } = answer;
      assert.match(String(className), /^ZCL_TMP_RSE_[0-9A-F]{8}$/);
      assert.deepEqual(rest, {
        routes: ['adt', 'temporary-class'],
        ...TABLE_ANSWER,
        gaps: [noneUnread(set)],
        deleted: true,
      });
      const source = server.sources.join('\n');
      assert.ok(
        source.includes(
          'SELECT (fields) FROM (table) WHERE (where) INTO CORRESPONDING FIELDS OF TABLE @<rows>.',
        ),
        source,
      );
      // A condition longer than one literal is split into literals joined by &&.
      assert.ok(source.includes('`\n        && `'), source);
      assert.ok(
        source.includes(
          'read( id = `impl` table = `BADI_IMPL` fields = `BADI_NAME, POS, ENHNAME, BADI_IMPL, CLASS_NAME, IS_DEFAULT`',
        ),
        source,
      );
      assert.equal(classSteps(server).includes(STEP[set].delete), true);
    });

    it('route adt: a new BAdI found by its exact name, its spot from the URI, its interface from the spot, the implementations its where-used list names; tables-only facts are gaps; a name with no definition is absent', async () => {
      const server = new EnhancementServer(set, undefined, {
        search: {
          ZBADI: [
            {
              object_type: 'ENHS/XB',
              object_name: 'ZBADI_NEAR',
              uri: '/sap/bc/adt/enhancements/enhsxsb/zwrong#type=enhs%2fxb;name=zbadi_near',
            },
            {
              object_type: 'ENHS/XB',
              object_name: 'ZBADI',
              uri: '/sap/bc/adt/enhancements/enhsxsb/zspot#type=enhs%2fxb;name=zbadi',
            },
          ],
          ZNOWHERE: [
            {
              object_type: 'ENHS/XB',
              object_name: 'ZNOWHERE_NEAR',
              uri: '/sap/bc/adt/enhancements/enhsxsb/zx#type=enhs%2fxb;name=znowhere_near',
            },
          ],
        },
        spot: { ZSPOT: [{ name: 'ZBADI', interface: 'zif_badi' }] },
        whereUsed: {
          ZIF_BADI: {
            items: [
              {
                role: 'result',
                object_type: 'ENHO/XHB',
                object_name: 'ZENH_A',
              },
              {
                role: 'result',
                object_type: 'ENHO/XHB',
                object_name: 'ZENH_A',
              },
              {
                role: 'container',
                object_type: 'ENHS/XSB',
                object_name: 'ZSPOT',
              },
              { role: 'result', object_type: 'ENHS/XSB', object_name: 'ZSPOT' },
              { role: 'result', object_type: 'CLAS/OC', object_name: 'ZCL_A' },
            ],
            totals: { references_sap: 4, references_returned: 4 },
            errors: [],
          },
        },
        metadata: {
          ZENH_A: [
            {
              name: 'ZIMPL_A',
              active: true,
              default: false,
              badi_definition: 'ZBADI',
              implementing_class: 'ZCL_A',
            },
            {
              name: 'ZIMPL_A2',
              active: false,
              badi_definition: 'ZBADI',
              implementing_class: 'ZCL_A2',
            },
            { name: 'ZIMPL_X', active: true, badi_definition: 'ZOTHER' },
          ],
        },
      });
      const answer = answerObject(
        await runStored(
          code(),
          { badis: ['ZBADI', 'ZNOWHERE'] },
          server,
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      assert.deepEqual(answer, {
        routes: ['adt'],
        badis: [
          {
            badi: 'ZBADI',
            spot: 'ZSPOT',
            interface: 'ZIF_BADI',
            implementations: [
              {
                implementation: 'ZIMPL_A',
                enhancement: 'ZENH_A',
                class: 'ZCL_A',
                active: true,
              },
              {
                implementation: 'ZIMPL_A2',
                enhancement: 'ZENH_A',
                class: 'ZCL_A2',
                active: false,
              },
            ],
          },
        ],
        classic: [],
        functions: [],
        absent: ['ZNOWHERE'],
        gaps: [
          {
            target: 'ZBADI',
            code: 'tables_only',
            message: `whether it is for single use and its default class are in BADI_MAIN, which this route does not read: the SQL read (${SQL_TOOL[set]}: start the server with --enable-data-tools) or a temporary helper class (start the server with --allow-workaround)`,
          },
        ],
      });
      assert.deepEqual(classSteps(server), []);
    });

    it('route adt: an interface given is used as it is, no search; a spot that names no such definition leaves the interface a gap, not a guess', async () => {
      const server = new EnhancementServer(set, undefined, {
        spot: { ZSPOT_Q: [{ name: 'ZOTHER', interface: 'ZIF_OTHER' }] },
        whereUsed: {
          ZIF_GIVEN: {
            items: [],
            totals: { references_sap: 2, references_returned: 1 },
            errors: [],
          },
        },
      });
      const answer = answerObject(
        await runStored(
          code(),
          {
            badis: [
              { name: 'ZBADI_G', interface: 'zif_given' },
              { name: 'ZBADI_Q', spot: 'ZSPOT_Q' },
            ],
          },
          server,
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      assert.deepEqual(answer.badis, [
        { badi: 'ZBADI_G', interface: 'ZIF_GIVEN', implementations: [] },
        { badi: 'ZBADI_Q', spot: 'ZSPOT_Q', implementations: [] },
      ]);
      assert.deepEqual(
        objectsOf(answer.gaps as JsonValue).map(
          (gap) => `${gap.target} ${gap.code}`,
        ),
        ['ZBADI_G tables_only', 'ZBADI_Q interface_unknown'],
      );
      assert.deepEqual(answer.incomplete, [
        'the where-used list of ZIF_GIVEN: SAP counts 2 usages, its list holds 1',
      ]);
      assert.equal(answer.absent, undefined);
      assert.deepEqual(
        server.adtCalls.filter((each) => each.startsWith('search')),
        [],
      );
    });

    it('route adt: the interface of a classic BAdI by the convention of SAP, said in the answer; the classes its where-used list names without the proxy of SAP, the example class of SAP marked; the group of a customer exit and the code of its includes', async () => {
      const server = new EnhancementServer(set, undefined, {
        whereUsed: {
          IF_EX_ZCLASSIC: {
            items: [
              {
                role: 'result',
                object_type: 'CLAS/OC',
                object_name: 'ZCL_IM_ON',
              },
              {
                role: 'result',
                object_type: 'CLAS/OC',
                object_name: 'ZCL_IM_ON',
              },
              {
                role: 'result',
                object_type: 'CLAS/OC',
                object_name: 'CL_EX_ZCLASSIC',
              },
              {
                role: 'result',
                object_type: 'CLAS/OC',
                object_name: 'CL_EXM_IM_ZCLASSIC',
              },
              {
                role: 'result',
                object_type: 'CLAS/OC',
                object_name: '/ACME/CL_IM_X',
              },
              {
                role: 'result',
                object_type: 'CLAS/OC',
                object_name: 'CL_IM_ZCLASSIC_SAP',
              },
              {
                role: 'result',
                object_type: 'FUGR/I',
                object_name: 'LZCALLER',
              },
            ],
            totals: { references_sap: 6, references_returned: 6 },
            errors: [],
          },
        },
        function: {
          EXIT_SAPMV45A_001: {
            function_module_name: 'EXIT_SAPMV45A_001',
            function_group_name: 'xv45',
            source:
              'FUNCTION exit_sapmv45a_001.\n  INCLUDE zxv45u01 .\n  include ZXV45U02.\n  INCLUDE zxv45u99.\nENDFUNCTION.',
          },
        },
        include: {
          ZXV45U01: 'DATA x TYPE i.\nx = 1.',
          ZXV45U02: 'y = 2.',
          ZXV45U99: null,
        },
      });
      const answer = answerObject(
        await runStored(
          code(),
          {
            classic: ['ZCLASSIC'],
            functions: ['EXIT_SAPMV45A_001', 'EXIT_GONE_001'],
          },
          server,
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      assert.deepEqual(answer.classic, [
        {
          badi: 'ZCLASSIC',
          interface: 'IF_EX_ZCLASSIC',
          interface_by: 'convention',
          classes: [
            '/ACME/CL_IM_X',
            'CL_EXM_IM_ZCLASSIC',
            'CL_IM_ZCLASSIC_SAP',
            'ZCL_IM_ON',
          ],
          example_classes: ['CL_EXM_IM_ZCLASSIC'],
        },
      ]);
      assert.deepEqual(answer.functions, [
        {
          function: 'EXIT_SAPMV45A_001',
          function_group: 'XV45',
          includes: [
            { include: 'ZXV45U01', lines: ['DATA x TYPE i.', 'x = 1.'] },
            { include: 'ZXV45U02', lines: ['y = 2.'] },
            { include: 'ZXV45U99', created: false },
          ],
        },
      ]);
      assert.deepEqual(
        objectsOf(answer.gaps as JsonValue).map(
          (gap) => `${gap.target} ${gap.code}`,
        ),
        [
          'ZCLASSIC tables_only',
          'EXIT_SAPMV45A_001 tables_only',
          'EXIT_GONE_001 function_unread',
        ],
      );
      assert.equal(answer.absent, undefined);
      const given = new EnhancementServer(set, undefined, {
        whereUsed: { ZIF_MINE: { items: [], totals: {}, errors: [] } },
      });
      const mine = answerObject(
        await runStored(
          code(),
          { classic: [{ name: 'ZCLASSIC', interface: 'ZIF_MINE' }] },
          given,
          undefined,
          { temporary: NO_TEMPORARY },
        ),
      );
      assert.deepEqual(mine.classic, [
        { badi: 'ZCLASSIC', interface: 'ZIF_MINE', classes: [] },
      ]);
    });

    it('a code-facts table: each named BAdI, a classic one with its interface where the row has it, each customer function by its main program; a dynamic or unnamed one is not read', async () => {
      const server = new EnhancementServer(
        set,
        enhancementRows,
        ENHANCEMENT_ADT,
        {
          facts: {
            table: 'enhancement_calls',
            rows: [
              { object: 'PROG SAPMV45A', kind: 'get badi', badi: 'zbadi_none' },
              { object: 'PROG SAPMV45A', kind: 'call badi', badi: null },
              {
                object: 'PROG SAPMV45A',
                kind: 'classic badi',
                badi: 'ZCLASSIC',
                interface: 'ZIF_EX_CLASSIC',
              },
              {
                object: 'PROG SAPMV45A',
                kind: 'customer function',
                number: "'001'",
              },
              { object: 'FUGR V45A', kind: 'customer function', number: '002' },
              {
                object: 'PROG SAPMV45A',
                kind: 'customer function',
                number: 'LV_NUMBER',
                dynamic: true,
              },
              {
                object: 'CLAS ZCL_X',
                kind: 'customer function',
                number: '003',
              },
            ],
          },
        },
      );
      const answer = answerObject(
        await runStored(code(), { facts: FACTS_URI }, server),
      );
      assert.deepEqual(
        objectsOf(answer.badis as JsonValue).map((each) => each.badi),
        ['ZBADI_NONE'],
      );
      assert.deepEqual(
        objectsOf(answer.classic as JsonValue).map((each) => each.badi),
        ['ZCLASSIC'],
      );
      assert.deepEqual(answer.absent, ['EXIT_SAPLV45A_002']);
      assert.ok(
        server.statements.some((each) =>
          each.includes(
            "member IN ( 'EXIT_SAPMV45A_001', 'EXIT_SAPLV45A_002' )",
          ),
        ),
        server.statements.join('\n'),
      );
      const adt = new EnhancementServer(
        set,
        undefined,
        {
          whereUsed: { ZIF_EX_CLASSIC: { items: [], totals: {}, errors: [] } },
        },
        {
          facts: {
            table: 'enhancement_calls',
            rows: [
              {
                object: 'PROG P',
                kind: 'classic badi',
                badi: 'ZCLASSIC',
                interface: 'ZIF_EX_CLASSIC',
              },
            ],
          },
        },
      );
      const byAdt = answerObject(
        await runStored(code(), { facts: FACTS_URI }, adt, undefined, {
          temporary: NO_TEMPORARY,
        }),
      );
      assert.deepEqual(byAdt.classic, [
        { badi: 'ZCLASSIC', interface: 'ZIF_EX_CLASSIC', classes: [] },
      ]);
      const wrong = new EnhancementServer(
        set,
        enhancementRows,
        {},
        { facts: { table: 'data', rows: [] } },
      );
      await assert.rejects(
        runStored(code(), { facts: FACTS_URI }, wrong),
        /facts must be the enhancement_calls table of a code-facts run/,
      );
    });

    it('a short read claims no absence; what it cannot take is refused before any call', async () => {
      const short = new EnhancementServer(
        set,
        (statement) =>
          tableOf(statement) === 'MODSAP'
            ? [
                { NAME: 'A', MEMBER: 'EXIT_X_001' },
                { NAME: 'B', MEMBER: 'EXIT_X_002' },
              ]
            : [],
        {},
        { most: 1 },
      );
      const answer = answerObject(
        await runStored(code(), { functions: ['EXIT_X_009'] }, short),
      );
      assert.equal(answer.absent, undefined);
      assert.equal((answer.incomplete as string[]).length, 1);
      const refusals: Array<[JsonObject, RegExp]> = [
        [{}, /give badis, classic, functions or facts/],
        [{ badis: ["Z' OR 1 = 1"] }, /badis\[0\] must be a BAdI name/],
        [
          { badis: [{ name: 'ZB', interface: 'ZIF X' }] },
          /badis\[0\]\.interface must be an interface name/,
        ],
        [
          { classic: ['ZCLASSIC_NAME_LONGER_THAN_20'] },
          /classic\[0\] must be a classic BAdI name/,
        ],
        [
          { facts: 'file:///etc/passwd' },
          /facts must be the URI of a code-facts table/,
        ],
      ];
      for (const [args, words] of refusals) {
        const first = new EnhancementServer(set, () => []);
        await assert.rejects(runStored(code(), args, first), words);
        assert.deepEqual(first.calls, []);
      }
    });
  });
}
