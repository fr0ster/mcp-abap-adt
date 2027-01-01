/**
 * The one access decision (spec §5): what the model sees and what a script
 * may call. The precedence table of §5.2 row by row, the script-run tools
 * beside a script-only list (§5.4), the tools no script may call, the model
 * ceiling (§5.3), script-only by value and on the derived routes, and the
 * identity when nothing is configured.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as z from 'zod';
import { compactToolSet } from '../../../../compact/src/launcher';
import {
  type AllowedEntry,
  type DeniedActions,
  parseAllowedEntry,
  parseDeniedEntry,
  parseScriptOnlyEntry,
  type ToolActionPolicy,
} from '../../../lib/access/deniedActions';
import { ROW_WRITERS } from '../../../lib/access/partialUpdateRows';
import {
  SCRIPT_MODEL_CEILING,
  type ToolAccess,
  toolAccess,
} from '../../../lib/access/toolAccess';
import { toolProfileOf } from '../../../lib/access/toolProfile';
import {
  COMPACT_ACTIVATE,
  COMPACT_ACTIVATE_ROUTES,
  type ProjectionVariant,
} from '../../../lib/adtProjections';
import { READ_TYPES } from '../../../lib/compact/readGroup';
import { CompactScriptHandlersGroup } from '../../../lib/compact/scriptRuns/group';
import { readAccessRestrictions } from '../../../lib/config/accessRestrictions';
import { BaseHandlerGroup } from '../../../lib/handlers/base/BaseHandlerGroup';
import { ScriptRunHandlersGroup } from '../../../lib/handlers/groups/ScriptRunHandlersGroup';
import {
  defineTool,
  type HandlerEntry,
  type IHandlerGroup,
  schemaOn,
} from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import {
  excludedFromScripts,
  scriptEligible,
} from '../../../lib/scriptRuns/eligibility';
import { isScriptRunTool } from '../../../lib/scriptRuns/tools';
import { CLASS_PART_TYPES } from '../../../lib/sourceParts/elementTypes';
import { declareSystemKind } from '../../../lib/systemKind';
import { fullToolSet } from '../../../lib/toolSet';
import {
  EXAMPLE_TOOLS,
  readAccessDocExamples,
} from '../../helpers/accessDocsExamples';
import { parityConnection, silentLogger } from '../../helpers/lowToCompact';
import { recordingConnection } from '../../helpers/recordingConnection';

/** A plain tool named `name`. */
function plain(name: string): HandlerEntry {
  return defineTool(
    { name, description: name, inputSchema: z.object({}) },
    async () => ({ content: [{ type: 'text' as const, text: name }] }),
  );
}

class Fixture extends BaseHandlerGroup {
  protected groupName = 'fixture';
  private readonly entries: readonly HandlerEntry[];
  constructor(entries: readonly HandlerEntry[]) {
    super(noConnectionContext());
    this.entries = entries;
  }
  getHandlers(): HandlerEntry[] {
    return [...this.entries];
  }
}

const compactGroups = (): IHandlerGroup[] =>
  compactToolSet.groups(noConnectionContext(), 'stdio', { dataTools: true });

const fullGroups = (): IHandlerGroup[] =>
  fullToolSet.groups(noConnectionContext(), 'stdio', { dataTools: true });

function entryIn(
  groups: readonly IHandlerGroup[],
  name: string,
): HandlerEntry | undefined {
  return groups
    .flatMap((group) => group.getHandlers())
    .find((entry) => entry.toolDefinition.name === name);
}

function entryOf(groups: readonly IHandlerGroup[], name: string): HandlerEntry {
  const entry = entryIn(groups, name);
  if (entry === undefined) throw new Error(`no tool ${name}`);
  return entry;
}

const namesOf = (groups: readonly IHandlerGroup[]): string[] =>
  groups.flatMap((group) =>
    group.getHandlers().map((entry) => entry.toolDefinition.name),
  );

/** The fixture: two plain tools, compact's HandlerRead, a session tool. */
function fixture(...more: readonly HandlerEntry[]): IHandlerGroup[] {
  return [
    new Fixture([
      plain('GetClass'),
      plain('GetProgram'),
      entryOf(compactGroups(), 'HandlerRead'),
      ...excludedFromScripts('session', [plain('SessionTool')]),
      ...more,
    ]),
  ];
}

interface Lists {
  readonly allow?: readonly string[];
  readonly scriptOnly?: readonly string[];
  readonly deny?: readonly string[];
  readonly defaultAction?: 'allow' | 'deny';
  readonly modelCeiling?: ReadonlySet<string>;
  readonly profile?: readonly string[];
}

function accessOf(lists: Lists): ToolAccess {
  const denied: DeniedActions = (lists.deny ?? []).map((entry) =>
    parseDeniedEntry(entry, 'deny'),
  );
  const allowed: AllowedEntry[] | undefined = lists.allow?.map((entry) =>
    parseAllowedEntry(entry, 'allow'),
  );
  const scriptOnly = lists.scriptOnly?.map((entry) =>
    parseScriptOnlyEntry(entry, 'script-only'),
  );
  const policy: ToolActionPolicy = {
    ...(allowed === undefined ? {} : { allowedActions: allowed }),
    ...(lists.defaultAction === undefined
      ? {}
      : { defaultAction: lists.defaultAction }),
    ...(scriptOnly === undefined ? {} : { scriptOnlyActions: scriptOnly }),
  };
  return toolAccess(denied, policy, {
    ...(lists.modelCeiling === undefined
      ? {}
      : { modelCeiling: lists.modelCeiling }),
    ...(lists.profile === undefined
      ? {}
      : { profile: toolProfileOf('mine', { allow: lists.profile }, 'mine') }),
  });
}

describe('a compact call that names no value, under a profile', () => {
  const LIST = {
    action: 'activate',
    objects: [
      { object_name: 'ZI_DEMO', object_adt_type: 'DDLS/DF' },
      { object_name: 'ZCL_DEMO', object_adt_type: 'CLAS/OC' },
    ],
  };

  /** What `lists` let the model send with one call: its method and path, or the refusal. */
  async function sent(
    lists: Lists,
    tool: string,
    args: Readonly<Record<string, unknown>>,
  ): Promise<string> {
    const entry = entryIn(accessOf(lists).forModel(compactGroups()), tool);
    if (entry === undefined) return 'no tool';
    const connection = recordingConnection([
      tool === 'HandlerWrite'
        ? {
            status: 202,
            headers: { location: '/sap/bc/adt/activation/runs/RUN0001' },
          }
        : {
            data: '<chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"/>',
          },
    ]);
    declareSystemKind(connection, 'onprem');
    try {
      await entry.call({ connection, logger: silentLogger }, { ...args });
    } catch (error) {
      assert.ok(error instanceof Error);
      assert.equal(connection.requests.length, 0);
      return 'refused';
    }
    const [request] = connection.requests;
    assert.ok(request);
    const [path] = request.url.split('?');
    return `${request.method} ${path}`;
  }

  const ACTIVATES = 'POST /sap/bc/adt/activation/runs';

  it('is served where the profile holds a value of the tool', async () => {
    const profile = [
      'HandlerRead.CLASS',
      'HandlerWrite.activate.CLASS',
      'HandlerWrite.activate.DDL',
    ];
    assert.equal(await sent({ profile }, 'HandlerWrite', LIST), ACTIVATES);
    // A value the profile does not hold stays closed.
    assert.equal(
      await sent({ profile }, 'HandlerRead', {
        object_type: 'PROGRAM',
        object_name: 'ZDEMO',
      }),
      'refused',
    );
  });

  it('is not served where the profile holds none', async () => {
    const profile = ['HandlerSearch.search_object'];
    assert.equal(await sent({ profile }, 'HandlerWrite', LIST), 'no tool');
  });

  const single = (type: string) => ({
    action: 'activate',
    object_name: 'ZDEMO',
    object_adt_type: type,
  });
  const listed = (type: string) => ({
    action: 'activate',
    objects: [{ object_name: 'ZDEMO', object_adt_type: type }],
  });

  it('an activation names the codes of the values held and the codes held, no other', async () => {
    const profile = [
      'HandlerWrite.activate.PACKAGE',
      'HandlerWrite.activate.DCLS/DL',
    ];
    for (const form of [single, listed]) {
      for (const code of ['DEVC/K', 'DCLS/DL']) {
        assert.equal(
          await sent({ profile }, 'HandlerWrite', form(code)),
          ACTIVATES,
          code,
        );
      }
      for (const code of ['DDLS/DF', 'CLAS/OC', 'XSLT/VT']) {
        assert.equal(
          await sent({ profile }, 'HandlerWrite', form(code)),
          'refused',
          code,
        );
      }
    }
    // One of the list that is not held refuses the list.
    assert.equal(
      await sent({ profile }, 'HandlerWrite', {
        action: 'activate',
        objects: [...listed('DEVC/K').objects, ...listed('CLAS/OC').objects],
      }),
      'refused',
    );
  });

  /** The codes the schema of HandlerWrite's activate lists under `profile`, in each form. */
  function codesListed(profile: readonly string[], variant: ProjectionVariant) {
    const entry = entryOf(
      accessOf({ profile }).forModel(compactGroups()),
      'HandlerWrite',
    );
    // One code alone is listed as a constant.
    const codes = z.union([
      z.object({ enum: z.array(z.string()) }).transform((each) => each.enum),
      z.object({ const: z.string() }).transform((each) => [each.const]),
    ]);
    const schema = z.object({
      properties: z.object({
        object_adt_type: codes,
        objects: z.object({
          items: z.object({
            properties: z.object({
              object_adt_type: codes,
            }),
          }),
        }),
      }),
    });
    const { properties } = schema.parse(
      z.toJSONSchema(schemaOn(entry.toolDefinition, variant), { io: 'input' }),
    );
    const one = properties.object_adt_type;
    assert.deepEqual(properties.objects.items.properties.object_adt_type, one);
    return new Set(one);
  }

  it('the schema lists the same codes', () => {
    assert.deepEqual(
      codesListed(
        ['HandlerWrite.activate.PACKAGE', 'HandlerWrite.activate.DCLS/DL'],
        'onprem',
      ),
      new Set(['DEVC/K', 'DCLS/DL']),
    );
    // One held value of two with the same code opens it.
    for (const value of ['CLASS', 'BEHAVIOR_IMPLEMENTATION']) {
      assert.deepEqual(
        codesListed([`HandlerWrite.activate.${value}`], 'onprem'),
        new Set(['CLAS/OC', ...CLASS_PART_TYPES]),
        value,
      );
    }
  });

  it('a profile with every value has all their codes, and they go out', async () => {
    for (const variant of ['onprem', 'cloud'] as const) {
      const values = COMPACT_ACTIVATE[variant];
      const profile = values.map((value) => `HandlerWrite.activate.${value}`);
      assert.deepEqual(
        codesListed(profile, variant),
        // A class's parts go with the class (#500).
        new Set([
          ...values.map((value) => COMPACT_ACTIVATE_ROUTES[value]),
          ...CLASS_PART_TYPES,
        ]),
      );
    }
    const all = COMPACT_ACTIVATE.onprem;
    const profile = all.map((value) => `HandlerWrite.activate.${value}`);
    // Two codes are named with their function group.
    for (const value of all.filter(
      (each) => each !== 'FUNCTION_MODULE' && each !== 'FUNCTION_GROUP',
    )) {
      const code = COMPACT_ACTIVATE_ROUTES[value];
      const answer = await sent({ profile }, 'HandlerWrite', {
        action: 'activate',
        objects: [
          { object_name: 'ZDEMO', object_adt_type: code },
          { object_name: 'ZDEMO2', object_adt_type: code },
        ],
      });
      assert.equal(answer, ACTIVATES, code);
    }
  });

  it('the restrictions stay the bound: a denied code, and an allow list, which opens what it names', async () => {
    const profile = ['HandlerRead.CLASS', 'HandlerWrite.activate.CLASS'];
    // A denied code closes the activation of its type: the profile's one
    // write is closed, so the tool is not served.
    assert.equal(
      await sent(
        { profile, deny: ['HandlerWrite.activate.CLAS/OC'] },
        'HandlerWrite',
        listed('CLAS/OC'),
      ),
      'no tool',
    );
    for (const lists of [{ allow: profile }, { allow: profile, profile }]) {
      assert.equal(
        await sent(lists, 'HandlerWrite', listed('CLAS/OC')),
        'refused',
      );
    }
  });
});

describe('a profile that holds less than the restrictions allow', () => {
  const activates = (profile: readonly string[], value: string) =>
    accessOf({
      allow: ['HandlerWrite.activate.CLASS', 'HandlerWrite.activate.TABL/DT'],
      profile,
    }).may('model', 'HandlerWrite', value);

  it('keeps the codes it does not hold closed', async () => {
    const profile = ['HandlerWrite.activate.CLASS'];
    assert.equal(activates(profile, 'TABL/DT'), false);
    assert.equal(
      activates([...profile, 'HandlerWrite.activate.TABL/DT'], 'TABL/DT'),
      true,
    );
    const entry = entryOf(
      accessOf({
        allow: ['HandlerWrite.activate.CLASS', 'HandlerWrite.activate.TABL/DT'],
        profile,
      }).forModel(compactGroups()),
      'HandlerWrite',
    );
    const connection = recordingConnection();
    declareSystemKind(connection, 'onprem');
    await assert.rejects(() =>
      entry.call(
        { connection, logger: silentLogger },
        { objects: [{ name: 'ZDEMO_TAB', type: 'TABL/DT' }] },
      ),
    );
    assert.equal(connection.requests.length, 0);
  });
});

describe('the parts a narrowed HandlerRead lists', () => {
  const ADDRESSED = ['object_structure'];
  const OBJECTS = ['source', 'metadata', 'size'];

  function partOf(lists: Lists) {
    const entry = entryOf(
      accessOf(lists).forModel(compactGroups()),
      'HandlerRead',
    );
    return z
      .object({
        properties: z.object({
          part: z.object({
            enum: z.array(z.string()),
            description: z.string(),
          }),
        }),
      })
      .parse(
        z.toJSONSchema(schemaOn(entry.toolDefinition, 'onprem'), {
          io: 'input',
        }),
      ).properties.part;
  }

  it('are the ones it can serve, and its words name none', () => {
    for (const [lists, served, closed] of [
      [{ profile: ['HandlerRead.CLASS'] }, OBJECTS, ADDRESSED],
      [
        { profile: ['HandlerRead.CLASS', 'HandlerRead.CLAS/OC'] },
        [...OBJECTS, ...ADDRESSED],
        [],
      ],
      [{ deny: ['HandlerRead.TABLE'] }, [...OBJECTS, ...ADDRESSED], []],
      [
        { deny: READ_TYPES.onprem.map((value) => `HandlerRead.${value}`) },
        ADDRESSED,
        OBJECTS,
      ],
    ] as const) {
      const part = partOf(lists);
      for (const each of served) assert.ok(part.enum.includes(each), each);
      for (const each of closed) assert.ok(!part.enum.includes(each), each);
      // The words name no part: the list is the enum's alone.
      for (const each of ADDRESSED) {
        assert.equal(part.description.includes(each), false, each);
      }
    }
  });
});

describe('Compact enhancement host access', () => {
  const groupDocument =
    '<enh:enhancements><enh:enhancementImplementations adtcore:name="ZGROUP_PLUGIN">' +
    '<enh:source>V1JJVEUgLyAxLg==</enh:source>' +
    '</enh:enhancementImplementations></enh:enhancements>';

  for (const host of [
    { object_type: 'PROGRAM', object_name: 'sAplZGroup' },
    { objects: [{ object_type: 'PROGRAM', object_name: 'SAPLZGROUP' }] },
  ]) {
    it(`refuses a function group alias with a program-only grant (${'objects' in host ? 'list' : 'single'})`, async () => {
      const entry = entryOf(
        accessOf({ allow: ['HandlerRead.PROGRAM'] }).forModel(compactGroups()),
        'HandlerRead',
      );
      const connection = recordingConnection([{ data: groupDocument }]);
      declareSystemKind(connection, 'onprem');
      await assert.rejects(
        () =>
          entry.call(
            { connection, logger: silentLogger },
            { part: 'enhancements', detail: 'full', ...host },
          ),
        /FUNCTION_GROUP/,
      );
      assert.equal(connection.requests.length, 0);
    });
  }

  it('refuses unlisted enhancement options on a domain read', async () => {
    const entry = entryOf(
      accessOf({ allow: ['HandlerRead.DOMAIN'] }).forModel(compactGroups()),
      'HandlerRead',
    );
    const connection = recordingConnection();
    declareSystemKind(connection, 'onprem');
    // `program` is no HandlerRead argument: an enhancement's main program is `parent_name`.
    for (const option of [{ detailed: true }, { include_nested: true }]) {
      await assert.rejects(
        () =>
          entry.call(
            { connection, logger: silentLogger },
            { object_type: 'DOMAIN', object_name: 'ZDOMAIN', ...option },
          ),
        /is not an argument of part metadata of a DOMAIN/,
      );
    }
    assert.equal(connection.requests.length, 0);
  });

  it('reads a group explicitly with its own grant', async () => {
    const entry = entryOf(
      accessOf({ allow: ['HandlerRead.FUNCTION_GROUP'] }).forModel(
        compactGroups(),
      ),
      'HandlerRead',
    );
    const connection = recordingConnection([{ data: groupDocument }]);
    declareSystemKind(connection, 'onprem');
    const result = await entry.call(
      { connection, logger: silentLogger },
      {
        part: 'enhancements',
        detail: 'full',
        object_type: 'FUNCTION_GROUP',
        object_name: 'ZGROUP',
      },
    );
    assert.equal(result.isError, false);
    assert.match(JSON.stringify(result.content), /ZGROUP_PLUGIN/);
    assert.deepEqual(
      connection.requests.map(({ url }) => url),
      ['/sap/bc/adt/functions/groups/zgroup/source/main/enhancements/elements'],
    );
  });
});

describe('toolAccess', () => {
  it('the precedence table', () => {
    const X = 'GetClass';
    const other = 'GetProgram';
    /** Row, lists, model, script (spec §5.2 rows 1–15). */
    const ROWS: readonly [number, Lists, boolean, boolean][] = [
      [1, {}, true, true],
      [2, { scriptOnly: [X] }, false, true],
      [3, { deny: [X] }, false, false],
      [4, { scriptOnly: [X], deny: [X] }, false, true],
      [5, { allow: [X] }, true, true],
      [6, { allow: [X], scriptOnly: [X] }, true, true],
      [7, { allow: [X], deny: [X] }, true, true],
      [8, { allow: [X], scriptOnly: [X], deny: [X] }, true, true],
      [9, { allow: [other] }, false, false],
      [10, { allow: [other], scriptOnly: [X] }, false, true],
      [11, { allow: [other], deny: [X] }, false, false],
      [12, { allow: [other], scriptOnly: [X], deny: [X] }, false, true],
      [13, { allow: [other], defaultAction: 'allow' }, true, true],
      [14, { defaultAction: 'deny' }, false, false],
      [15, { defaultAction: 'deny', scriptOnly: [X] }, false, true],
    ];
    // Every row is checked; the failures name each row that went wrong.
    const wrong: string[] = [];
    for (const [row, lists, model, script] of ROWS) {
      const access = accessOf(lists);
      const groups = fixture();
      const check = (what: string, seen: boolean, expected: boolean) => {
        if (seen !== expected) wrong.push(`row ${row}: ${what}`);
      };
      check('may model', access.may('model', X), model);
      check('may script', access.may('script', X), script);
      check('forModel', namesOf(access.forModel(groups)).includes(X), model);
      check(
        'forScripts',
        namesOf(access.forScripts(groups)).includes(X),
        script,
      );
    }
    assert.deepEqual(wrong, []);
  });

  it('a script-only pattern skips the script-run tools', () => {
    const groups = fixture(plain('RunScript'), plain('HandlerScript'));
    const access = accessOf({ scriptOnly: ['*'] });
    const model = namesOf(access.forModel(groups));
    assert.ok(model.includes('RunScript'));
    assert.ok(model.includes('HandlerScript'));
    assert.equal(model.includes('GetClass'), false);
  });

  it('only an exact deny or a stated default closes a script-run tool', () => {
    const groups = [new Fixture([plain('RunScript'), plain('GetClass')])];
    const CASES: readonly [string, Lists, boolean][] = [
      ['deny *', { scriptOnly: ['GetClass'], deny: ['*'] }, true],
      ['deny Run*', { scriptOnly: ['GetClass'], deny: ['Run*'] }, true],
      [
        'an allowlist without it',
        { scriptOnly: ['GetClass'], allow: ['GetProgram'] },
        true,
      ],
      [
        'a stated default-action deny',
        { scriptOnly: ['GetClass'], defaultAction: 'deny' },
        false,
      ],
      [
        'a stated default-action deny, allowed by name',
        {
          scriptOnly: ['GetClass'],
          defaultAction: 'deny',
          allow: ['RunScript'],
        },
        true,
      ],
      [
        'an exact deny',
        { scriptOnly: ['GetClass'], deny: ['RunScript'] },
        false,
      ],
      ['no script-only list, deny *', { deny: ['*'] }, false],
    ];
    const wrong: string[] = [];
    for (const [name, lists, open] of CASES) {
      const access = accessOf(lists);
      if (access.may('model', 'RunScript') !== open) wrong.push(`${name}: may`);
      if (namesOf(access.forModel(groups)).includes('RunScript') !== open) {
        wrong.push(`${name}: forModel`);
      }
    }
    assert.deepEqual(wrong, []);
  });

  it('an entry that names an action of HandlerScript holds beside a script-only list', () => {
    const beside = { scriptOnly: ['HandlerWrite'] };
    const RUN = 'HandlerScript.run';
    /** What the model keeps of `run` and `stop`. */
    const CASES: readonly [string, Lists, readonly [boolean, boolean]][] = [
      ['no deny', beside, [true, true]],
      ['deny run', { ...beside, deny: [RUN] }, [false, true]],
      ['deny *', { ...beside, deny: ['*'] }, [true, true]],
      ['deny Handler*', { ...beside, deny: ['Handler*'] }, [true, true]],
      ['deny s*', { ...beside, deny: ['HandlerScript.s*'] }, [true, false]],
      [
        'deny run, allow run',
        { ...beside, deny: [RUN], allow: [RUN] },
        [true, true],
      ],
      [
        'deny the tool, allow run',
        { ...beside, deny: ['HandlerScript'], allow: [RUN] },
        [true, false],
      ],
      [
        'a stated default-action deny, allow run',
        { ...beside, defaultAction: 'deny', allow: [RUN] },
        [true, false],
      ],
      [
        'a stated default-action deny',
        { ...beside, defaultAction: 'deny' },
        [false, false],
      ],
    ];
    for (const [name, lists, kept] of CASES) {
      const access = accessOf(lists);
      assert.deepEqual(
        ['run', 'stop'].map((action) =>
          access.may('model', 'HandlerScript', action),
        ),
        kept,
        name,
      );
    }
  });

  it('a tool no script may call is closed for everyone', () => {
    const groups = fixture();
    /** Whether a script may call `name`: the script view and eligibility. */
    const scriptCalls = (access: ToolAccess, name: string) => {
      const entry = entryIn(access.forScripts(groups), name);
      return entry !== undefined && scriptEligible(entry);
    };
    // Row 20: closed for everyone, and counted; GetProgram is eligible.
    const row20 = accessOf({ scriptOnly: ['SessionTool', 'GetProgram'] });
    assert.equal(row20.may('model', 'SessionTool'), false);
    assert.equal(
      namesOf(row20.forModel(groups)).includes('SessionTool'),
      false,
    );
    assert.equal(scriptCalls(row20, 'SessionTool'), false);
    assert.equal(scriptCalls(row20, 'GetProgram'), true);
    assert.equal(row20.closedForEveryone(groups), 1);
    // Row 21: an exact allow opens it to the model.
    const row21 = accessOf({
      allow: ['SessionTool'],
      scriptOnly: ['SessionTool'],
    });
    assert.equal(row21.may('model', 'SessionTool'), true);
    assert.ok(namesOf(row21.forModel(groups)).includes('SessionTool'));
    assert.equal(scriptCalls(row21, 'SessionTool'), false);
    assert.equal(row21.closedForEveryone(groups), 0);
  });

  it('the model ceiling', () => {
    const groups = fixture(plain('ReadResource'));
    const modelCeiling = new Set(['ReadResource']);
    const denyAll = accessOf({ deny: ['*'], modelCeiling });
    assert.deepEqual(namesOf(denyAll.forModel(groups)), ['ReadResource']);
    assert.deepEqual(namesOf(denyAll.forScripts(groups)), []);
    assert.equal(denyAll.may('model', 'ReadResource'), true);
    assert.equal(denyAll.may('script', 'ReadResource'), false);
    const allowOne = accessOf({ allow: ['GetClass'], modelCeiling });
    assert.deepEqual(namesOf(allowOne.forModel(groups)), ['ReadResource']);
    assert.deepEqual(namesOf(allowOne.forScripts(groups)), ['GetClass']);
    assert.equal(allowOne.may('model', 'GetClass'), false);
    assert.equal(allowOne.may('script', 'GetClass'), true);
  });

  it('SCRIPT_MODEL_CEILING', () => {
    assert.deepEqual(
      [...SCRIPT_MODEL_CEILING].sort(),
      [
        'RunScript',
        'RunScripts',
        'StopScript',
        'GetScriptRun',
        'HandlerScript',
        'ListResources',
        'ReadResource',
        'WriteResource',
        'WriteScript',
        'DiscardResource',
        'FindGuide',
        'ReadGuide',
        'FindTool',
        'FindScript',
        'HandlerHelp',
        'HandlerResource',
      ].sort(),
    );
  });

  it('SCRIPT_MODEL_CEILING holds every shipped script-run tool', () => {
    const names = [
      new ScriptRunHandlersGroup(noConnectionContext()),
      new CompactScriptHandlersGroup(noConnectionContext()),
    ].flatMap((group) =>
      group.getHandlers().map((entry) => entry.toolDefinition.name),
    );
    assert.equal(names.length, 5);
    for (const name of names) {
      assert.equal(isScriptRunTool(name), true, name);
      assert.equal(SCRIPT_MODEL_CEILING.has(name), true, name);
    }
  });

  it('script-only by value', () => {
    const groups = fixture();
    /** Whether the schema takes `objectType` (the type's own fields aside). */
    const parses = (entry: HandlerEntry, objectType: string) =>
      !(
        schemaOn(entry.toolDefinition, 'onprem')
          .safeParse({ object_type: objectType, object_name: 'Z_A' })
          .error?.issues.some((issue) => issue.path[0] === 'object_type') ??
        false
      );
    const access = accessOf({ scriptOnly: ['HandlerRead.CLASS'] });
    const model = entryOf(access.forModel(groups), 'HandlerRead');
    const script = entryOf(access.forScripts(groups), 'HandlerRead');
    assert.equal(parses(model, 'CLASS'), false);
    assert.equal(parses(model, 'INTERFACE'), true);
    assert.equal(parses(script, 'CLASS'), true);
    const denyAll = accessOf({
      scriptOnly: ['HandlerRead.CLASS'],
      deny: ['*'],
    });
    const narrowed = entryOf(denyAll.forScripts(groups), 'HandlerRead');
    assert.equal(parses(narrowed, 'CLASS'), true);
    assert.equal(parses(narrowed, 'INTERFACE'), false);
    assert.equal(entryIn(denyAll.forModel(groups), 'HandlerRead'), undefined);
  });

  it("HandlerWrite's unlock script-only", () => {
    const groups = compactGroups();
    const access = accessOf({
      deny: ['HandlerWrite'],
      scriptOnly: ['HandlerWrite.unlock'],
    });
    const lock = entryOf(access.forScripts(groups), 'HandlerWrite');
    const parses = (args: Record<string, unknown>) =>
      schemaOn(lock.toolDefinition, 'onprem').safeParse(args).success;
    assert.equal(
      parses({
        action: 'unlock',
        object_type: 'CLASS',
        object_name: 'ZCL_A',
        lock_handle: 'H',
      }),
      true,
    );
    assert.equal(
      parses({ action: 'lock', object_type: 'CLASS', object_name: 'ZCL_A' }),
      false,
    );
    assert.equal(entryIn(access.forModel(groups), 'HandlerWrite'), undefined);
  });

  describe('derived routes per view', () => {
    it('script-only HandlerRead: out of the model, in the scripts, its partial reads too', () => {
      const groups = compactGroups();
      const access = accessOf({ scriptOnly: ['HandlerRead'] });
      assert.equal(entryIn(access.forModel(groups), 'HandlerRead'), undefined);
      assert.ok(entryIn(access.forScripts(groups), 'HandlerRead'));
    });

    it('deny HandlerRead plus script-only HandlerRead: scripts get HandlerRead', () => {
      const groups = compactGroups();
      const access = accessOf({
        deny: ['HandlerRead'],
        scriptOnly: ['HandlerRead'],
      });
      assert.ok(entryIn(access.forScripts(groups), 'HandlerRead'));
    });

    it("script-only UpdateClass closes UpdateSourcePart's class rows for the model only", async () => {
      const groups = fullGroups();
      const access = accessOf({ scriptOnly: ['UpdateClass'] });
      const codeOf = async (entry: HandlerEntry): Promise<unknown> => {
        const connection = parityConnection();
        declareSystemKind(connection, 'onprem');
        const answer = await entry.call(
          { connection, logger: silentLogger },
          {
            source_hash: 'h',
            edits: [],
            object_type: 'CLAS/OC',
            object_name: 'ZCL_A',
            include: '/sap/bc/adt/oo/classes/zcl_a/source/main',
          },
        );
        assert.equal(connection.requests.length, 0);
        const first = answer.content?.[0];
        const text =
          first !== undefined && 'text' in first ? String(first.text) : '';
        return JSON.parse(text).code;
      };
      assert.equal(
        await codeOf(entryOf(access.forModel(groups), 'UpdateSourcePart')),
        'include_denied',
      );
      assert.equal(
        await codeOf(entryOf(access.forScripts(groups), 'UpdateSourcePart')),
        'edits_empty',
      );
    });
  });

  describe('the identity returns', () => {
    it('no lists: the same group objects in both views', () => {
      const groups = fixture();
      const access = accessOf({});
      const model = access.forModel(groups);
      const scripts = access.forScripts(groups);
      assert.equal(model.length, groups.length);
      assert.equal(scripts.length, groups.length);
      groups.forEach((group, i) => {
        assert.equal(model[i], group);
        assert.equal(scripts[i], group);
      });
    });

    it('script-only alone: the scripts get the input groups as they are', () => {
      const groups = fixture();
      const scripts = accessOf({ scriptOnly: ['GetClass'] }).forScripts(groups);
      assert.equal(scripts.length, groups.length);
      groups.forEach((group, i) => {
        assert.equal(scripts[i], group);
      });
    });

    it('hasScriptView: a script-only list or a ceiling', () => {
      assert.equal(accessOf({}).hasScriptView(), false);
      assert.equal(accessOf({ deny: ['GetClass'] }).hasScriptView(), false);
      assert.equal(accessOf({ scriptOnly: [] }).hasScriptView(), false);
      assert.equal(
        accessOf({ scriptOnly: ['GetClass'] }).hasScriptView(),
        true,
      );
      assert.equal(
        accessOf({ modelCeiling: SCRIPT_MODEL_CEILING }).hasScriptView(),
        true,
      );
    });
  });

  it('may answers by value', () => {
    const access = accessOf({ scriptOnly: ['HandlerRead.CLASS'] });
    assert.equal(access.may('script', 'HandlerRead', 'CLASS'), true);
    assert.equal(access.may('model', 'HandlerRead', 'CLASS'), false);
    assert.equal(access.may('model', 'HandlerRead', 'INTERFACE'), true);
    assert.equal(access.may('model', 'HandlerRead'), true);
  });

  it('the table per value: allow and default name a value as a tool', () => {
    const X = 'HandlerRead.CLASS';
    const other = 'HandlerRead.INTERFACE';
    const ROWS: readonly [number, Lists, boolean, boolean][] = [
      [1, {}, true, true],
      [2, { scriptOnly: [X] }, false, true],
      [3, { deny: [X] }, false, false],
      [4, { scriptOnly: [X], deny: [X] }, false, true],
      [5, { allow: [X] }, true, true],
      [6, { allow: [X], scriptOnly: [X] }, true, true],
      [7, { allow: [X], deny: [X] }, true, true],
      [8, { allow: [X], scriptOnly: [X], deny: [X] }, true, true],
      [9, { allow: [other] }, false, false],
      [10, { allow: [other], scriptOnly: [X] }, false, true],
      [11, { allow: [other], deny: [X] }, false, false],
      [12, { allow: [other], scriptOnly: [X], deny: [X] }, false, true],
      [13, { allow: [other], defaultAction: 'allow' }, true, true],
      [14, { defaultAction: 'deny' }, false, false],
      [15, { defaultAction: 'deny', scriptOnly: [X] }, false, true],
    ];
    /** Whether the view's HandlerRead takes object_type CLASS. */
    const takesClass = (groups: readonly IHandlerGroup[]) => {
      const entry = entryIn(groups, 'HandlerRead');
      return (
        entry !== undefined &&
        !(
          schemaOn(entry.toolDefinition, 'onprem')
            .safeParse({ object_type: 'CLASS', object_name: 'Z_A' })
            .error?.issues.some((issue) => issue.path[0] === 'object_type') ??
          false
        )
      );
    };
    const wrong: string[] = [];
    for (const [row, lists, model, script] of ROWS) {
      const access = accessOf(lists);
      const groups = fixture();
      const check = (what: string, seen: boolean, expected: boolean) => {
        if (seen !== expected) wrong.push(`row ${row}: ${what}`);
      };
      check('may model', access.may('model', 'HandlerRead', 'CLASS'), model);
      check('may script', access.may('script', 'HandlerRead', 'CLASS'), script);
      check('forModel', takesClass(access.forModel(groups)), model);
      check('forScripts', takesClass(access.forScripts(groups)), script);
    }
    assert.deepEqual(wrong, []);
  });

  describe('may agrees with the views', () => {
    /** Every tool of `groups`: `may` answers as the view lists it. */
    function disagreements(lists: Lists, groups: readonly IHandlerGroup[]) {
      const access = accessOf(lists);
      const names = namesOf(groups);
      const wrong: string[] = [];
      for (const [caller, view] of [
        ['model', namesOf(access.forModel(groups))],
        ['script', namesOf(access.forScripts(groups))],
      ] as const) {
        for (const name of names) {
          if (access.may(caller, name) !== view.includes(name)) {
            wrong.push(`${caller} ${name}`);
          }
        }
      }
      return wrong;
    }

    it('over the compact set and the full set, under narrowing lists', () => {
      const compact = compactGroups();
      const full = fullGroups();
      const CONFIGS: readonly Lists[] = [
        {},
        { deny: ['HandlerWrite.unlock'] },
        { deny: ['HandlerWrite.lock'] },
        { deny: ['HandlerUnlock'] },
        { deny: ['HandlerRead.CLASS', 'HandlerWrite.activate.CLAS/OC'] },
        { deny: ['*'], scriptOnly: ['HandlerRead.CLASS'] },
        { deny: ['HandlerWrite'], scriptOnly: ['HandlerWrite.unlock'] },
        { allow: ['HandlerWrite.lock'] },
        { scriptOnly: ['HandlerRead'] },
        { deny: Object.values(ROW_WRITERS).flat() },
        { deny: ['UpdateClass'] },
      ];
      for (const lists of CONFIGS) {
        assert.deepEqual(
          [...disagreements(lists, compact), ...disagreements(lists, full)],
          [],
          JSON.stringify(lists),
        );
      }
    });

    it('deny HandlerWrite.unlock drops both lock actions for the model, the tool kept', () => {
      const groups = compactGroups();
      const access = accessOf({ deny: ['HandlerWrite.unlock'] });
      assert.ok(entryIn(access.forModel(groups), 'HandlerWrite') !== undefined);
      assert.equal(access.may('model', 'HandlerWrite'), true);
      assert.equal(access.may('model', 'HandlerWrite', 'unlock'), false);
      assert.equal(access.may('model', 'HandlerWrite', 'lock'), false);
      assert.equal(access.may('model', 'HandlerWrite', 'create'), true);
    });

    it('HandlerWrite by value: a type, an action and a TYPE.action pair', () => {
      const access = accessOf({ deny: ['HandlerWrite.lock'] });
      assert.equal(access.may('model', 'HandlerWrite'), true);
      assert.equal(access.may('model', 'HandlerWrite', 'unlock'), true);
      assert.equal(access.may('model', 'HandlerWrite', 'lock'), false);
      assert.equal(access.may('model', 'HandlerWrite', 'CLASS'), true);
      assert.equal(access.may('model', 'HandlerWrite', 'CLASS.unlock'), true);
      assert.equal(access.may('model', 'HandlerWrite', 'CLASS.lock'), false);
    });

    it('every UpdateSourcePart row closed: no UpdateSourcePart', () => {
      const groups = fullGroups();
      const access = accessOf({ deny: Object.values(ROW_WRITERS).flat() });
      assert.equal(
        entryIn(access.forModel(groups), 'UpdateSourcePart'),
        undefined,
      );
      assert.equal(access.may('model', 'UpdateSourcePart'), false);
      assert.equal(access.may('model', 'UpdateSourcePart', 'CLAS/OC'), false);
    });

    it('deny UpdateClass: the class main row closed, the rest of the class open', () => {
      const access = accessOf({ deny: ['UpdateClass'] });
      assert.equal(access.may('model', 'UpdateSourcePart'), true);
      // CLASS is no value of UpdateSourcePart: never offered.
      assert.equal(access.may('model', 'UpdateSourcePart', 'CLASS'), false);
      assert.equal(
        access.may('model', 'UpdateSourcePart', 'class_main'),
        false,
      );
      assert.equal(
        access.may('model', 'UpdateSourcePart', 'class_implementations'),
        true,
      );
      assert.equal(access.may('model', 'UpdateSourcePart', 'CLAS/OC'), true);
      // Scripts keep the row: the deny is the model's through script-only.
      const scriptOnly = accessOf({ scriptOnly: ['UpdateClass'] });
      assert.equal(
        scriptOnly.may('script', 'UpdateSourcePart', 'class_main'),
        true,
      );
      assert.equal(
        scriptOnly.may('model', 'UpdateSourcePart', 'class_main'),
        false,
      );
      const everyClassRow = accessOf({
        deny: ['UpdateClass', 'UpdateLocal*', 'UpdateBehaviorImplementation'],
      });
      assert.equal(
        everyClassRow.may('model', 'UpdateSourcePart', 'CLAS/OC'),
        false,
      );
      assert.equal(
        everyClassRow.may('model', 'UpdateSourcePart', 'INTF/OI'),
        true,
      );
    });
  });

  it('closed for everyone counts only what script-only closed', () => {
    const groups = fixture();
    // Deny closes SessionTool anyway: not counted.
    assert.equal(
      accessOf({
        scriptOnly: ['SessionTool'],
        deny: ['SessionTool'],
      }).closedForEveryone(groups),
      0,
    );
    assert.equal(
      accessOf({
        scriptOnly: ['SessionTool'],
        deny: ['Session*'],
      }).closedForEveryone(groups),
      0,
    );
    // An allowlist's implicit default closes it anyway: not counted.
    assert.equal(
      accessOf({
        scriptOnly: ['SessionTool'],
        allow: ['GetClass'],
      }).closedForEveryone(groups),
      0,
    );
    // Under a ceiling the lists do not reach the model: the script-only
    // names alone are counted, a deny beside them or not.
    const modelCeiling = new Set(['GetClass']);
    assert.equal(
      accessOf({
        scriptOnly: ['SessionTool'],
        deny: ['SessionTool'],
        modelCeiling,
      }).closedForEveryone(groups),
      1,
    );
    assert.equal(
      accessOf({ scriptOnly: ['GetProgram'], modelCeiling }).closedForEveryone(
        groups,
      ),
      0,
    );
  });

  it('an action no script may call is closed for everyone, by name', () => {
    const groups = compactGroups();
    const BATCH = [
      'HandlerDebug.batch_begin',
      'HandlerDebug.batch_end',
      'HandlerDebug.batch_answers',
    ];
    // The model loses HandlerDebug, and no script may call its batch.
    const whole = accessOf({ scriptOnly: ['HandlerDebug'] });
    assert.equal(whole.closedForEveryone(groups), 0);
    assert.deepEqual(
      [...whole.closedActionsForEveryone(groups)].sort(),
      [...BATCH].sort(),
    );
    // An entry naming one such action closes it alone.
    assert.deepEqual(
      accessOf({
        scriptOnly: ['HandlerDebug.batch_end'],
      }).closedActionsForEveryone(groups),
      ['HandlerDebug.batch_end'],
    );
    // An entry naming an action a script may call closes nothing.
    assert.deepEqual(
      accessOf({
        scriptOnly: ['HandlerDebug.get_stack'],
      }).closedActionsForEveryone(groups),
      [],
    );
    // A deny closes the batch anyway: not the list's doing.
    assert.deepEqual(
      accessOf({
        scriptOnly: ['HandlerDebug'],
        deny: ['HandlerDebug.batch_*'],
      }).closedActionsForEveryone(groups),
      [],
    );
    // No script-only list: nothing.
    assert.deepEqual(accessOf({}).closedActionsForEveryone(groups), []);
  });

  it('closed for everyone counts no script-run tool', () => {
    const groups = fixture(
      ...excludedFromScripts('script', [plain('RunScript')]),
    );
    const access = accessOf({ scriptOnly: ['*'], deny: ['RunScript'] });
    assert.equal(namesOf(access.forModel(groups)).includes('RunScript'), false);
    // SessionTool alone: RunScript was closed by the deny, not by script-only.
    assert.equal(access.closedForEveryone(groups), 1);
  });

  it('row 17a: a stated default deny, the three exact allows', () => {
    const groups = [
      new Fixture([
        plain('RunScript'),
        plain('StopScript'),
        plain('GetScriptRun'),
        plain('HandlerScript'),
        plain('GetClass'),
      ]),
    ];
    const access = accessOf({
      scriptOnly: ['GetClass'],
      defaultAction: 'deny',
      allow: ['RunScript', 'StopScript', 'GetScriptRun'],
    });
    assert.deepEqual(namesOf(access.forModel(groups)), [
      'RunScript',
      'StopScript',
      'GetScriptRun',
    ]);
    for (const name of ['RunScript', 'StopScript', 'GetScriptRun']) {
      assert.equal(access.may('model', name), true, name);
    }
    assert.equal(access.may('model', 'HandlerScript'), false);
  });

  it('row 18: an allowlist without a script-only list closes RunScript', () => {
    const groups = [new Fixture([plain('RunScript'), plain('GetClass')])];
    const access = accessOf({ allow: ['GetClass'] });
    assert.deepEqual(namesOf(access.forModel(groups)), ['GetClass']);
    assert.equal(access.may('model', 'RunScript'), false);
  });

  it("the ceiling passes an embedder's own group through unchanged", () => {
    const own: IHandlerGroup = {
      getName: () => 'own',
      getHandlers: () => [plain('OwnTool')],
      registerHandlers: () => {},
    };
    const groups = [own, ...fixture(plain('ReadResource'))];
    const model = accessOf({
      deny: ['*'],
      modelCeiling: new Set(['ReadResource']),
    }).forModel(groups);
    assert.equal(model[0], own);
    assert.deepEqual(namesOf(model), ['OwnTool', 'ReadResource']);
  });

  it('unmatched names every list', () => {
    const access = accessOf({
      allow: ['GetBar', 'GetClass'],
      deny: ['DebugStep', 'GetClass'],
      scriptOnly: ['GetFoo', 'GetProgram'],
    });
    assert.deepEqual(access.unmatched(fixture()), {
      allowed: ['GetBar'],
      denied: ['DebugStep'],
      scriptOnly: ['GetFoo'],
    });
  });
});

describe('the examples of ACCESS_RESTRICTIONS.md', () => {
  const docs = readAccessDocExamples();
  const groups = () => [new Fixture(EXAMPLE_TOOLS.map(plain))];
  const sorted = (names: readonly string[]) => [...names].sort();
  /** The script tools a script calls: `RunScript` alone, in wait mode. */
  const scriptsSee = (name: string) =>
    !isScriptRunTool(name) || name === 'RunScript';

  /** The views of `config` as the docs read it, scripts with `RunScript` and no other script tool. */
  function viewsOf(
    config: (typeof docs.examples)[number]['config'],
    options: { modelCeiling?: ReadonlySet<string> } = {},
  ) {
    const read = readAccessRestrictions([], {}, config);
    const access = toolAccess(read.deniedActions, read, options);
    return {
      model: sorted(namesOf(access.forModel(groups()))),
      scripts: sorted(namesOf(access.forScripts(groups())).filter(scriptsSee)),
      access,
    };
  }

  it('the docs state the served tools and five examples', () => {
    for (const tool of EXAMPLE_TOOLS) {
      assert.ok(docs.served.includes(`\`${tool}\``), tool);
    }
    assert.equal(docs.examples.length, 5);
  });

  it('each example has the model view and the script view the docs state', () => {
    const wrong: string[] = [];
    for (const example of docs.examples) {
      const seen = viewsOf(example.config);
      if (seen.model.join() !== sorted(example.model).join()) {
        wrong.push(`${example.yaml}\nmodel: ${seen.model.join(', ')}`);
      }
      if (seen.scripts.join() !== sorted(example.scripts).join()) {
        wrong.push(`${example.yaml}\nscripts: ${seen.scripts.join(', ')}`);
      }
      for (const tool of EXAMPLE_TOOLS) {
        if (seen.access.may('model', tool) !== example.model.includes(tool)) {
          wrong.push(`${example.yaml}\nmay model ${tool}`);
        }
        if (
          scriptsSee(tool) &&
          seen.access.may('script', tool) !== example.scripts.includes(tool)
        ) {
          wrong.push(`${example.yaml}\nmay script ${tool}`);
        }
      }
    }
    assert.deepEqual(wrong, []);
  });

  it('the code example: entries parsed and a ceiling, as the docs write them', () => {
    assert.ok(
      docs.code.includes("parseScriptOnlyEntry(e, 'scriptOnlyActions')"),
    );
    assert.ok(docs.code.includes('modelCeiling: SCRIPT_MODEL_CEILING'));
    const first = docs.examples[0];
    if (first === undefined) throw new Error('no example');
    const entries = ['GetClass', 'UpdateClass'];
    const access = toolAccess(
      [],
      {
        scriptOnlyActions: entries.map((e) =>
          parseScriptOnlyEntry(e, 'scriptOnlyActions'),
        ),
      },
      { modelCeiling: SCRIPT_MODEL_CEILING },
    );
    assert.deepEqual(sorted(namesOf(access.forModel(groups()))), [
      'GetScriptRun',
      'RunScript',
      'RunScripts',
      'StopScript',
    ]);
    assert.deepEqual(
      sorted(namesOf(access.forScripts(groups())).filter(scriptsSee)),
      sorted(first.scripts),
    );
    // The same through the YAML example's own lists.
    const viaYaml = viewsOf(first.config, {
      modelCeiling: SCRIPT_MODEL_CEILING,
    });
    assert.deepEqual(viaYaml.model, [
      'GetScriptRun',
      'RunScript',
      'RunScripts',
      'StopScript',
    ]);
    assert.deepEqual(viaYaml.scripts, sorted(first.scripts));
  });
});
