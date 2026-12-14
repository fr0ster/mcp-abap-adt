/**
 * The development group's scripts, run in real QuickJS against a fake of
 * the tools they call: `read-class-enhancement` creates its helper class,
 * writes, activates and runs it, takes the lines it writes, and deletes it
 * at the end — also when a step failed; `read-version-history` runs the
 * version function modules inside its helper class the same way.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import { shippedLibrary } from '../index';
import { FixtureServer } from './fixtures/analyticsCorpus';
import { runScript } from './quickjsRun';

const SETS = ['core', 'compact'] as const;
type SetName = (typeof SETS)[number];

function codeOf(set: SetName, name: string): string {
  const script = shippedLibrary().scripts.find(
    (each) =>
      each.group === 'development' && each.set === set && each.name === name,
  );
  assert.ok(script !== undefined, `development/${set}/${name}.js is shipped`);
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
    create: 'CreateClass',
    update: 'UpdateClass',
    activate: 'ActivateClass',
    run: 'RuntimeRunClass',
    delete: 'DeleteClass',
  },
  compact: {
    create: 'HandlerCreate',
    update: 'HandlerUpdate',
    activate: 'HandlerActivate',
    run: 'HandlerProfileRun',
    delete: 'HandlerDelete',
  },
} as const;

/** The helper class's tools: each step answers, or fails where told to. */
class ClassRunServer extends FixtureServer {
  readonly sources: string[] = [];
  constructor(
    private readonly set: SetName,
    private readonly failAt: 'activate' | 'delete' | undefined,
    private readonly output: string,
  ) {
    super();
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    const step = STEP[this.set];
    if (name === step.create) return ok({ success: true });
    if (name === 'HandlerLock') {
      return field(args, 'action') === 'lock'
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
        class_name: field(args, 'class_name') ?? '',
        output: this.output,
      });
    }
    if (name === step.delete) {
      return this.failAt === 'delete'
        ? refused('locked by another user')
        : ok({ success: true });
    }
    return refused(`${name}: not a tool of the fake`);
  }
}

const OUTPUT = [
  'RCE:BEGIN',
  'RCE:LENHANCEMENT 1 zenh_x.',
  'RCE:L  me->x = 1.',
  'RCE:L',
  'RCE:LENDENHANCEMENT.',
  'RCE:END',
].join('\n');

for (const set of SETS) {
  describe(`development/${set}/read-class-enhancement.js`, () => {
    it('creates the helper class, writes its READ REPORT of the include, activates and runs it, answers the lines, and deletes it', async () => {
      const server = new ClassRunServer(set, undefined, OUTPUT);
      const answer = await runScript(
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
          enhancement: 'ZENH_X',
          include: `${'ZENH_X'.padEnd(30, '=')}E`,
          lines: [
            'ENHANCEMENT 1 zenh_x.',
            '  me->x = 1.',
            '',
            'ENDENHANCEMENT.',
          ],
          class_name: undefined,
          deleted: true,
        },
      );
      assert.ok(
        server.sources[0]?.includes(
          `READ REPORT '${'ZENH_X'.padEnd(30, '=')}E' INTO lines.`,
        ),
      );
      const step = STEP[set];
      const order = server.calls
        .map((call) => call.name)
        .filter((name) => name !== 'HandlerLock');
      assert.deepEqual(order, [
        step.create,
        step.update,
        step.activate,
        step.run,
        step.delete,
      ]);
      const deleted = server.calls.find((call) => call.name === step.delete);
      assert.equal(field(deleted?.args ?? null, 'class_name'), className);
      if (set === 'compact') {
        const locks = server.calls
          .filter((call) => call.name === 'HandlerLock')
          .map((call) => field(call.args, 'action'));
        assert.deepEqual(locks, ['lock', 'unlock']);
        // Unlocked before the activation.
        const names = server.calls.map((call) => call.name);
        assert.ok(
          names.lastIndexOf('HandlerLock') < names.indexOf(step.activate),
        );
      }
    });

    it('a failed step still deletes the class, and says so in its error', async () => {
      const server = new ClassRunServer(set, 'activate', OUTPUT);
      await assert.rejects(
        runScript(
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
      assert.ok(server.calls.some((call) => call.name === STEP[set].delete));
      assert.equal(
        server.calls.some((call) => call.name === STEP[set].run),
        false,
      );
    });

    it('a delete that fails is an error naming the class left behind', async () => {
      const server = new ClassRunServer(set, 'delete', OUTPUT);
      await assert.rejects(
        runScript(
          codeOf(set, 'read-class-enhancement'),
          { enhancement: 'ZENH_X' },
          server,
        ),
        /the helper class ZCL_TMP_RCE_[0-9A-F]{8} could not be deleted: .*locked by another user/,
      );
    });

    it('an include READ REPORT does not find is an error; a name that is not plain is refused before any call', async () => {
      const missing = new ClassRunServer(set, undefined, 'RCE:MISSING 4');
      await assert.rejects(
        runScript(
          codeOf(set, 'read-class-enhancement'),
          { enhancement: 'ZENH_X' },
          missing,
        ),
        /READ REPORT found no such include \(sy-subrc 4\).*was deleted/,
      );
      const bad = new ClassRunServer(set, undefined, OUTPUT);
      await assert.rejects(
        runScript(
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
  describe(`development/${set}/read-version-history.js`, () => {
    const code = () => codeOf(set, 'read-version-history');
    const step = STEP[set];

    it('a class enhancement, any version: its E include built from that version, its EIMP and a summary, read through the enhancement API in the helper class, which is deleted', async () => {
      const server = new ClassRunServer(
        set,
        undefined,
        CLASS_ENHANCEMENT_OUTPUT,
      );
      const answer = answerObject(
        await runScript(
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
              lines: ['METHOD x.', 'ENDMETHOD.'],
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
      const order = server.calls
        .map((call) => call.name)
        .filter((name) => name !== 'HandlerLock');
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
        await runScript(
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
        await runScript(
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
        await runScript(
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
        await runScript(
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
        await runScript(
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
        await runScript(code(), { name: ENH, type: 'ENHO', version: 0 }, other),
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
        await runScript(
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
        await runScript(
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
        await runScript(code(), { name: 'ZDE_X', type: 'DTEL' }, server),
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

    it('an object the directory has no version of is an empty list with a plain note, not an error', async () => {
      const server = new ClassRunServer(set, undefined, 'RVH:END');
      const answer = answerObject(
        await runScript(
          code(),
          { name: ENH, type: 'ENHO', version: 0 },
          server,
        ),
      );
      assert.deepEqual(answer.versions, []);
      assert.equal(answer.code, undefined);
      assert.equal(answer.enhancement, undefined);
      assert.ok(
        String(answer.note).includes(`lists no version of ENHO ${ENH}`),
        String(answer.note),
      );
      assert.equal(answer.deleted, true);
    });

    it('a failed step still deletes the class, and says so', async () => {
      const server = new ClassRunServer(
        set,
        'activate',
        CLASS_ENHANCEMENT_OUTPUT,
      );
      await assert.rejects(
        runScript(code(), { name: ENH, type: 'ENHO' }, server),
        /syntax error.*the helper class ZCL_TMP_RVH_[0-9A-F]{8} was deleted/,
      );
      assert.ok(server.calls.some((call) => call.name === step.delete));
      assert.equal(
        server.calls.some((call) => call.name === step.run),
        false,
      );
    });

    it('an output without its end mark is an error, the class deleted', async () => {
      const server = new ClassRunServer(set, undefined, DIRECTORY.join('\n'));
      await assert.rejects(
        runScript(code(), { name: ENH, type: 'ENHO' }, server),
        /wrote no end mark.*was deleted/,
      );
    });

    it('a name, a type or a version it cannot take is refused before any call', async () => {
      for (const [args, words] of [
        [{ name: "ZX' INTO x.", type: 'DTED' }, /name must be/],
        [{ name: 'ZX', type: 'DT ED' }, /type must be/],
        [{ name: 'ZX', type: 'DTED', version: 1 }, /only for REPS and ENHO/],
        [{ name: 'ZX', type: 'REPS', version: 'last' }, /version must be/],
        [{ name: 'Z'.repeat(31), type: 'ENHO' }, /at most 30/],
      ] as const) {
        const server = new ClassRunServer(set, undefined, '');
        await assert.rejects(runScript(code(), args, server), words);
        assert.deepEqual(server.calls, []);
      }
    });
  });
}
