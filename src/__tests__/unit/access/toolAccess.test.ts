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
import { CompactScriptRunHandlersGroup } from '../../../lib/compact/scriptRuns/group';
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

/** The fixture: two plain tools, compact's HandlerGet, a session tool. */
function fixture(...more: readonly HandlerEntry[]): IHandlerGroup[] {
  return [
    new Fixture([
      plain('GetClass'),
      plain('GetProgram'),
      entryOf(compactGroups(), 'HandlerGet'),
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
  return toolAccess(
    denied,
    policy,
    lists.modelCeiling === undefined
      ? {}
      : { modelCeiling: lists.modelCeiling },
  );
}

describe('Compact enhancement host access', () => {
  const groupDocument =
    '<enh:enhancements><enh:enhancementImplementations adtcore:name="ZGROUP_PLUGIN">' +
    '<enh:source>V1JJVEUgLyAxLg==</enh:source>' +
    '</enh:enhancementImplementations></enh:enhancements>';

  for (const host of [
    { object_type: 'PROGRAM', program_name: 'sAplZGroup' },
    { objects: [{ object_type: 'PROGRAM', object_name: 'SAPLZGROUP' }] },
  ]) {
    it(`refuses a function group alias with a program-only grant (${'objects' in host ? 'list' : 'single'})`, async () => {
      const entry = entryOf(
        accessOf({ allow: ['HandlerGet.PROGRAM'] }).forModel(compactGroups()),
        'HandlerGet',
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
      accessOf({ allow: ['HandlerGet.DOMAIN'] }).forModel(compactGroups()),
      'HandlerGet',
    );
    const connection = recordingConnection();
    declareSystemKind(connection, 'onprem');
    for (const option of [{ detailed: true }, { program: 'ZMAIN' }]) {
      await assert.rejects(
        () =>
          entry.call(
            { connection, logger: silentLogger },
            { object_type: 'DOMAIN', domain_name: 'ZDOMAIN', ...option },
          ),
        /part enhancements/,
      );
    }
    assert.equal(connection.requests.length, 0);
  });

  it('reads a group explicitly with its own grant', async () => {
    const entry = entryOf(
      accessOf({ allow: ['HandlerGet.FUNCTION_GROUP'] }).forModel(
        compactGroups(),
      ),
      'HandlerGet',
    );
    const connection = recordingConnection([{ data: groupDocument }]);
    declareSystemKind(connection, 'onprem');
    const result = await entry.call(
      { connection, logger: silentLogger },
      {
        part: 'enhancements',
        detail: 'full',
        object_type: 'FUNCTION_GROUP',
        function_group_name: 'ZGROUP',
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
    const groups = fixture(plain('RunScript'), plain('HandlerScriptRun'));
    const access = accessOf({ scriptOnly: ['*'] });
    const model = namesOf(access.forModel(groups));
    assert.ok(model.includes('RunScript'));
    assert.ok(model.includes('HandlerScriptRun'));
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

  it('the model ceiling: the lists narrow within it, and add nothing to it', () => {
    const groups = fixture(plain('ReadResource'));
    const modelCeiling = new Set(['ReadResource']);
    const none = accessOf({ modelCeiling });
    assert.deepEqual(namesOf(none.forModel(groups)), ['ReadResource']);
    for (const lists of [
      { deny: ['*'] },
      { deny: ['ReadResource'] },
      { defaultAction: 'deny' },
      { allow: ['GetClass'] },
      { scriptOnly: ['ReadResource'] },
    ] satisfies readonly Lists[]) {
      const access = accessOf({ ...lists, modelCeiling });
      const named = JSON.stringify(lists);
      assert.deepEqual(namesOf(access.forModel(groups)), [], named);
      assert.equal(access.may('model', 'ReadResource'), false, named);
      assert.equal(access.may('model', 'GetClass'), false, named);
    }
    const kept = accessOf({
      deny: ['*'],
      allow: ['ReadResource', 'GetClass'],
      modelCeiling,
    });
    assert.deepEqual(namesOf(kept.forModel(groups)), ['ReadResource']);
    assert.equal(kept.may('model', 'GetClass'), false);
    assert.equal(kept.may('script', 'GetClass'), true);
  });

  it('SCRIPT_MODEL_CEILING', () => {
    assert.deepEqual(
      [...SCRIPT_MODEL_CEILING].sort(),
      [
        'RunScript',
        'RunScripts',
        'StopScript',
        'GetScriptRun',
        'HandlerScriptRun',
        'HandlerScriptRuns',
        'HandlerScriptStop',
        'HandlerScriptGet',
        'ListResources',
        'ReadResource',
        'WriteResource',
        'WriteScript',
        'DiscardResource',
        'FindGuide',
        'ReadGuide',
        'FindTool',
      ].sort(),
    );
  });

  it('SCRIPT_MODEL_CEILING holds every shipped script-run tool', () => {
    const names = [
      new ScriptRunHandlersGroup(noConnectionContext()),
      new CompactScriptRunHandlersGroup(noConnectionContext()),
    ].flatMap((group) =>
      group.getHandlers().map((entry) => entry.toolDefinition.name),
    );
    assert.equal(names.length, 8);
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
    const access = accessOf({ scriptOnly: ['HandlerGet.CLASS'] });
    const model = entryOf(access.forModel(groups), 'HandlerGet');
    const script = entryOf(access.forScripts(groups), 'HandlerGet');
    assert.equal(parses(model, 'CLASS'), false);
    assert.equal(parses(model, 'INTERFACE'), true);
    assert.equal(parses(script, 'CLASS'), true);
    const denyAll = accessOf({ scriptOnly: ['HandlerGet.CLASS'], deny: ['*'] });
    const narrowed = entryOf(denyAll.forScripts(groups), 'HandlerGet');
    assert.equal(parses(narrowed, 'CLASS'), true);
    assert.equal(parses(narrowed, 'INTERFACE'), false);
    assert.equal(entryIn(denyAll.forModel(groups), 'HandlerGet'), undefined);
  });

  it('HandlerLock unlock script-only', () => {
    const groups = compactGroups();
    const access = accessOf({
      deny: ['HandlerLock'],
      scriptOnly: ['HandlerLock.unlock'],
    });
    const lock = entryOf(access.forScripts(groups), 'HandlerLock');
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
    assert.equal(entryIn(access.forModel(groups), 'HandlerLock'), undefined);
  });

  describe('derived routes per view', () => {
    it('script-only HandlerGet: HandlerGetPartial out of the model, in the scripts', () => {
      const groups = compactGroups();
      const access = accessOf({ scriptOnly: ['HandlerGet'] });
      assert.equal(
        entryIn(access.forModel(groups), 'HandlerGetPartial'),
        undefined,
      );
      assert.ok(entryIn(access.forScripts(groups), 'HandlerGetPartial'));
    });

    it('deny HandlerGet plus script-only HandlerGet: scripts get HandlerGet, not HandlerGetPartial', () => {
      const groups = compactGroups();
      const access = accessOf({
        deny: ['HandlerGet'],
        scriptOnly: ['HandlerGet'],
      });
      const scripts = access.forScripts(groups);
      assert.ok(entryIn(scripts, 'HandlerGet'));
      assert.equal(entryIn(scripts, 'HandlerGetPartial'), undefined);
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
    const access = accessOf({ scriptOnly: ['HandlerGet.CLASS'] });
    assert.equal(access.may('script', 'HandlerGet', 'CLASS'), true);
    assert.equal(access.may('model', 'HandlerGet', 'CLASS'), false);
    assert.equal(access.may('model', 'HandlerGet', 'INTERFACE'), true);
    assert.equal(access.may('model', 'HandlerGet'), true);
  });

  it('the table per value: allow and default name a value as a tool', () => {
    const X = 'HandlerGet.CLASS';
    const other = 'HandlerGet.INTERFACE';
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
    /** Whether the view's HandlerGet takes object_type CLASS. */
    const takesClass = (groups: readonly IHandlerGroup[]) => {
      const entry = entryIn(groups, 'HandlerGet');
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
      check('may model', access.may('model', 'HandlerGet', 'CLASS'), model);
      check('may script', access.may('script', 'HandlerGet', 'CLASS'), script);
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
        { deny: ['HandlerLock.unlock'] },
        { deny: ['HandlerLock.lock'] },
        { deny: ['HandlerUnlock'] },
        { deny: ['HandlerGet.CLASS', 'HandlerActivate.CLAS/OC'] },
        { deny: ['*'], scriptOnly: ['HandlerGet.CLASS'] },
        { deny: ['HandlerLock'], scriptOnly: ['HandlerLock.unlock'] },
        { allow: ['HandlerLock.lock'] },
        { scriptOnly: ['HandlerGet'] },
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

    it('deny HandlerLock.unlock drops HandlerLock for the model', () => {
      const groups = compactGroups();
      const access = accessOf({ deny: ['HandlerLock.unlock'] });
      assert.equal(entryIn(access.forModel(groups), 'HandlerLock'), undefined);
      assert.equal(access.may('model', 'HandlerLock'), false);
      assert.equal(access.may('model', 'HandlerLock', 'lock'), false);
      assert.equal(access.may('script', 'HandlerLock'), false);
    });

    it('HandlerLock by value: a type, an action and a TYPE.action pair', () => {
      const access = accessOf({ deny: ['HandlerLock.lock'] });
      assert.equal(access.may('model', 'HandlerLock'), true);
      assert.equal(access.may('model', 'HandlerLock', 'unlock'), true);
      assert.equal(access.may('model', 'HandlerLock', 'lock'), false);
      assert.equal(access.may('model', 'HandlerLock', 'CLASS'), true);
      assert.equal(access.may('model', 'HandlerLock', 'CLASS.unlock'), true);
      assert.equal(access.may('model', 'HandlerLock', 'CLASS.lock'), false);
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
    // A ceiling changes nothing: the count is the lists' doing.
    const modelCeiling = new Set(['GetClass']);
    assert.equal(
      accessOf({
        scriptOnly: ['SessionTool'],
        deny: ['SessionTool'],
        modelCeiling,
      }).closedForEveryone(groups),
      0,
    );
    assert.equal(
      accessOf({ scriptOnly: ['SessionTool'], modelCeiling }).closedForEveryone(
        groups,
      ),
      1,
    );
    assert.equal(
      accessOf({ scriptOnly: ['GetProgram'], modelCeiling }).closedForEveryone(
        groups,
      ),
      0,
    );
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
        plain('HandlerScriptRun'),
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
    assert.equal(access.may('model', 'HandlerScriptRun'), false);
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
    assert.deepEqual(namesOf(model), ['OwnTool']);
  });

  it('unmatched names both lists', () => {
    const access = accessOf({
      deny: ['DebugStep', 'GetClass'],
      scriptOnly: ['GetFoo', 'GetProgram'],
    });
    assert.deepEqual(access.unmatched(fixture()), {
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
