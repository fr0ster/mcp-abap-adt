/**
 * The denied actions at registration (spec §3.1): a denied tool absent from
 * its group, a denied value or code absent from the narrowed definition and
 * refused by the narrowed call, a compact tool left out only when every form
 * of it is denied, the groups keeping their class, the entries matching
 * nothing named, and nothing denied changing nothing.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { compactToolSet } from '../../../../compact/src/launcher';
import {
  type DeniedActions,
  parseDeniedEntry,
} from '../../../lib/access/deniedActions';
import {
  unmatchedEntries,
  withoutDenied,
} from '../../../lib/access/withoutDenied';
import { COMPACT_ACTIVATE } from '../../../lib/adtProjections';
import { SYSTEM_ACTIONS, type SystemAction } from '../../../lib/compact';
import { readAccessRestrictions } from '../../../lib/config/accessRestrictions';
import { BaseHandlerGroup } from '../../../lib/handlers/base/BaseHandlerGroup';
import type {
  HandlerEntry,
  IHandlerGroup,
  ToolDefinition,
} from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { listedTool, searchMeta } from '../../../lib/listedTool';
import { declareSystemKind } from '../../../lib/systemKind';
import { TOOL_SEARCH_META_KEY } from '../../../lib/toolSearch';
import {
  fullToolSet,
  restrictedStart,
  type ToolSet,
} from '../../../lib/toolSet';
import { holding } from '../../helpers/heldLocks';
import { listedJson } from '../../helpers/listedJson';
import { parityConnection, silentLogger } from '../../helpers/lowToCompact';
import { TestMcpServer } from '../../helpers/TestMcpServer';

const denied = (...entries: string[]): DeniedActions =>
  entries.map((entry) => parseDeniedEntry(entry, 'test'));

const groupsOf = (set: ToolSet): IHandlerGroup[] =>
  set.groups(noConnectionContext(), 'stdio', { dataTools: true });

const namesOf = (groups: readonly IHandlerGroup[]): string[] =>
  groups.flatMap((group) =>
    group.getHandlers().map((entry) => entry.toolDefinition.name),
  );

function entryOf(groups: readonly IHandlerGroup[], name: string): HandlerEntry {
  for (const group of groups) {
    for (const entry of group.getHandlers()) {
      if (entry.toolDefinition.name === name) return entry;
    }
  }
  throw new Error(`no tool ${name}`);
}

/** The values the definition's `argument` lists, on its own statement. */
function enumOf(definition: ToolDefinition, argument: string): string[] {
  const node = listedJson(definition.inputSchema).properties?.[argument];
  if (node === undefined || typeof node === 'boolean') return [];
  if (node.const !== undefined) return [String(node.const)];
  return (node.enum ?? []).map(String);
}

const compact = (...entries: string[]) =>
  withoutDenied(groupsOf(compactToolSet), denied(...entries));

/** Whether the narrowed call refuses `args` before anything runs. */
async function refuses(entry: HandlerEntry, args: Record<string, unknown>) {
  const connection = parityConnection();
  await assert.rejects(
    entry.call({ connection, logger: silentLogger }, args),
    (error: unknown) =>
      error instanceof Error &&
      error.message.startsWith('Input validation error'),
  );
  assert.equal(connection.requests.length, 0);
}

describe('withoutDenied', () => {
  it('leaves a denied tool out, and every tool a prefix names', () => {
    const full = withoutDenied(groupsOf(fullToolSet), denied('DeleteClass'));
    assert.equal(namesOf(full).includes('DeleteClass'), false);
    assert.ok(namesOf(full).includes('DeleteProgram'));
    const prefixed = namesOf(
      withoutDenied(groupsOf(fullToolSet), denied('Delete*')),
    );
    assert.deepEqual(
      prefixed.filter((name) => name.startsWith('Delete')),
      [],
    );
    assert.ok(
      namesOf(groupsOf(fullToolSet)).some((n) => n.startsWith('Delete')),
    );
    assert.ok(namesOf(compact('Delete*')).includes('HandlerDeletionCheck'));
  });

  it('HandlerActivate.CLASS: CLASS gone from object_type, BEHAVIOR_IMPLEMENTATION kept, the code arguments free strings', async () => {
    const entry = entryOf(compact('HandlerActivate.CLASS'), 'HandlerActivate');
    const types = enumOf(entry.toolDefinition, 'object_type');
    assert.equal(types.includes('CLASS'), false);
    assert.ok(types.includes('BEHAVIOR_IMPLEMENTATION'));
    const shape = listedJson(entry.toolDefinition.inputSchema).properties;
    const adtType = shape?.object_adt_type;
    assert.ok(adtType !== undefined && typeof adtType !== 'boolean');
    assert.equal(adtType.type, 'string');
    assert.equal(adtType.enum, undefined);
    await refuses(entry, { object_type: 'CLASS', object_name: 'ZC' });
  });

  it('HandlerActivate.CLAS/OC: the code refused in every spelling, CLASS and BEHAVIOR_IMPLEMENTATION kept', async () => {
    const entry = entryOf(
      compact('HandlerActivate.CLAS/OC'),
      'HandlerActivate',
    );
    const types = enumOf(entry.toolDefinition, 'object_type');
    assert.ok(types.includes('CLASS'));
    assert.ok(types.includes('BEHAVIOR_IMPLEMENTATION'));
    for (const code of ['CLAS/OC', 'clas/oc', 'class']) {
      await refuses(entry, { object_adt_type: code, object_name: 'ZC' });
      await refuses(entry, { objects: [{ name: 'ZC', type: code }] });
    }
  });

  it('HandlerGet.CLAS/OC: object_adt_type refuses it', async () => {
    const entry = entryOf(compact('HandlerGet.CLAS/OC'), 'HandlerGet');
    assert.equal(
      enumOf(entry.toolDefinition, 'object_adt_type').includes('CLAS/OC'),
      false,
    );
    assert.ok(enumOf(entry.toolDefinition, 'object_type').includes('CLASS'));
    await refuses(entry, {
      part: 'object_structure',
      object_adt_type: 'CLAS/OC',
      object_name: 'ZC',
    });
  });

  it('keeps old HandlerGet restrictions on partial reads', async () => {
    assert.equal(
      namesOf(compact('HandlerGet')).includes('HandlerGetPartial'),
      false,
    );
    for (const deny of [
      'HandlerGet.CLASS',
      'HandlerGet.CLAS/OC',
      'HandlerGetPartial.CLASS',
    ]) {
      const entry = entryOf(compact(deny), 'HandlerGetPartial');
      const types = enumOf(entry.toolDefinition, 'object_type');
      assert.ok(types.includes('PROGRAM'));
      assert.equal(types.includes('CLASS'), false);
      await refuses(entry, { object_type: 'CLASS', object_name: 'ZC' });
      await refuses(entry, {
        object_type: 'CLASS',
        object_name: 'ZC',
        targets: [{ address: { type: 'CLAS/OM', name: 'RUN' } }],
      });
    }
  });

  it('a HandlerUpdate denial closes the partial update of the same types', async () => {
    assert.equal(
      namesOf(compact('HandlerUpdate')).includes('HandlerUpdatePartial'),
      false,
    );
    for (const deny of [
      'HandlerUpdate.CLASS',
      'HandlerUpdate.CLAS/OC',
      'HandlerUpdatePartial.CLASS',
    ]) {
      const entry = entryOf(compact(deny), 'HandlerUpdatePartial');
      const types = enumOf(entry.toolDefinition, 'object_type');
      assert.ok(types.includes('PROGRAM'), deny);
      assert.equal(types.includes('CLASS'), false, deny);
      await refuses(entry, {
        object_type: 'CLASS',
        object_name: 'ZC',
        include: '/sap/bc/adt/oo/classes/zc/source/main',
        source_hash: 'h',
        edits: [{ relative_to: 'include', diff: '@@ -1,1 +1,1 @@\n-a\n+b\n' }],
        lock_handle: 'H',
      });
    }
    // A type HandlerUpdate has that the partial update does not leaves it whole.
    const whole = entryOf(compact('HandlerUpdate.DDL'), 'HandlerUpdatePartial');
    assert.ok(enumOf(whole.toolDefinition, 'object_type').includes('CLASS'));
    // The full set keeps its partial update under any compact denial.
    assert.ok(
      namesOf(
        withoutDenied(groupsOf(fullToolSet), denied('HandlerUpdate')),
      ).includes('UpdateSourcePart'),
    );
  });

  describe('a HandlerUpdate denial leaves no way round it through the partial update', () => {
    const FM_LINK =
      '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main';
    const INCLUDE_LINK = '/sap/bc/adt/programs/includes/zinc/source/main';
    /** A partial update under a held handle, as the narrowed entry answers it: nothing sent. */
    async function writtenUnder(
      entry: HandlerEntry,
      args: Record<string, unknown>,
    ): Promise<Record<string, unknown>> {
      const connection = parityConnection();
      declareSystemKind(connection, 'onprem');
      const answer = await entry.call(
        { connection, logger: silentLogger, heldLocks: holding('H') },
        {
          source_hash: 'h',
          edits: [
            { relative_to: 'include', diff: '@@ -1,1 +1,1 @@\n-a\n+b\n' },
          ],
          lock_handle: 'H',
          ...args,
        },
      );
      assert.equal(connection.requests.length, 0);
      assert.equal(answer.isError, true);
      const first = answer.content?.[0];
      const text =
        first !== undefined && 'text' in first ? String(first.text) : '';
      return JSON.parse(text);
    }

    it('FUNCTION_MODULE denied: gone, and a module under FUNCTION_GROUP refused', async () => {
      const entry = entryOf(
        compact('HandlerUpdate.FUNCTION_MODULE'),
        'HandlerUpdatePartial',
      );
      const types = enumOf(entry.toolDefinition, 'object_type');
      assert.equal(types.includes('FUNCTION_MODULE'), false);
      assert.ok(types.includes('FUNCTION_GROUP'));
      const refused = await writtenUnder(entry, {
        object_type: 'FUNCTION_GROUP',
        object_name: 'zfg',
        include: FM_LINK,
      });
      assert.equal(refused.code, 'include_not_member');
    });

    it('INCLUDE denied: gone, and an include under PROGRAM refused', async () => {
      const entry = entryOf(
        compact('HandlerUpdate.INCLUDE'),
        'HandlerUpdatePartial',
      );
      const types = enumOf(entry.toolDefinition, 'object_type');
      assert.equal(types.includes('INCLUDE'), false);
      assert.ok(types.includes('PROGRAM'));
      const refused = await writtenUnder(entry, {
        object_type: 'PROGRAM',
        object_name: 'zprog',
        include: INCLUDE_LINK,
      });
      assert.equal(refused.code, 'include_not_member');
    });

    for (const local of [
      'LOCAL_TYPES',
      'LOCAL_DEFINITIONS',
      'LOCAL_MACROS',
      'LOCAL_TEST_CLASS',
      'BEHAVIOR_IMPLEMENTATION',
      'UNIT_TEST',
      'CDS_UNIT_TEST',
    ]) {
      it(`${local} denied: CLASS gone, the rest kept`, () => {
        const entry = entryOf(
          compact(`HandlerUpdate.${local}`),
          'HandlerUpdatePartial',
        );
        const types = enumOf(entry.toolDefinition, 'object_type');
        assert.equal(types.includes('CLASS'), false);
        assert.ok(types.includes('INTERFACE'));
      });
    }
  });

  describe('a full-set Update<Type> denial closes the rows it writes in UpdateSourcePart', () => {
    const CLASS_LINK = '/sap/bc/adt/oo/classes/zcl_a';
    const GROUP_LINK = '/sap/bc/adt/functions/groups/zfg';
    /** Each row: the tool that writes it, and a call naming its include. */
    const ROWS: readonly [string, Record<string, unknown>][] = [
      [
        'UpdateClass',
        {
          object_type: 'CLAS/OC',
          object_name: 'ZCL_A',
          include: `${CLASS_LINK}/source/main`,
        },
      ],
      [
        'UpdateLocalTypes',
        {
          object_type: 'CLAS/OC',
          object_name: 'ZCL_A',
          include: `${CLASS_LINK}/includes/implementations`,
        },
      ],
      [
        'UpdateLocalDefinitions',
        {
          object_type: 'CLAS/OC',
          object_name: 'ZCL_A',
          include: `${CLASS_LINK}/includes/definitions`,
        },
      ],
      [
        'UpdateLocalMacros',
        {
          object_type: 'CLAS/OC',
          object_name: 'ZCL_A',
          include: `${CLASS_LINK}/includes/macros`,
        },
      ],
      [
        'UpdateLocalTestClass',
        {
          object_type: 'CLAS/OC',
          object_name: 'ZCL_A',
          include: `${CLASS_LINK}/includes/testclasses`,
        },
      ],
      [
        'UpdateInterface',
        {
          object_type: 'INTF/OI',
          object_name: 'ZIF_A',
          include: '/sap/bc/adt/oo/interfaces/zif_a/source/main',
        },
      ],
      [
        'UpdateProgram',
        {
          object_type: 'PROG/P',
          object_name: 'ZPROG',
          include: '/sap/bc/adt/programs/programs/zprog/source/main',
        },
      ],
      [
        'UpdateInclude',
        {
          object_type: 'PROG/P',
          object_name: 'ZPROG',
          include: '/sap/bc/adt/programs/includes/zprog_top/source/main',
        },
      ],
      [
        'UpdateInclude',
        {
          object_type: 'PROG/I',
          object_name: 'ZPROG_TOP',
          include: '/sap/bc/adt/programs/includes/zprog_top/source/main',
        },
      ],
      [
        'UpdateFunctionInclude',
        {
          object_type: 'FUGR/F',
          object_name: 'ZFG',
          include: `${GROUP_LINK}/includes/lzfgtop/source/main`,
        },
      ],
      [
        'UpdateFunctionModule',
        {
          object_type: 'FUGR/F',
          object_name: 'ZFG',
          include: `${GROUP_LINK}/fmodules/z_fm/source/main`,
        },
      ],
      [
        'UpdateFunctionModule',
        {
          object_type: 'FUGR/FF',
          object_name: 'Z_FM',
          function_group: 'ZFG',
          include: `${GROUP_LINK}/fmodules/z_fm/source/main`,
        },
      ],
    ];
    const full = (...entries: string[]) =>
      entryOf(
        withoutDenied(groupsOf(fullToolSet), denied(...entries)),
        'UpdateSourcePart',
      );
    /** The answer's code; `edits: []` reaches the tool's own `edits_empty`. */
    async function codeOf(
      entry: HandlerEntry,
      args: Record<string, unknown>,
    ): Promise<{ code: unknown; tool: unknown }> {
      const connection = parityConnection();
      declareSystemKind(connection, 'onprem');
      const answer = await entry.call(
        { connection, logger: silentLogger },
        { source_hash: 'h', edits: [], ...args },
      );
      assert.equal(connection.requests.length, 0);
      const first = answer.content?.[0];
      const text =
        first !== undefined && 'text' in first ? String(first.text) : '';
      const parsed = JSON.parse(text);
      return { code: parsed.code, tool: parsed.tool };
    }

    for (const [tool, args] of ROWS) {
      it(`${tool} denied: ${String(args.object_type)} ${String(args.include)} refused, every other row open`, async () => {
        const entry = full(tool);
        for (const [other, otherArgs] of ROWS) {
          const answer = await codeOf(entry, otherArgs);
          if (other === tool) {
            assert.deepEqual(answer, { code: 'include_denied', tool }, other);
          } else {
            assert.deepEqual(
              answer,
              { code: 'edits_empty', tool: undefined },
              other,
            );
          }
        }
      });
    }

    /**
     * The writers whose object kind the link cannot tell: each closes the
     * row of the writer named beside it, of any object, coarsely.
     */
    const COARSE: readonly [string, string][] = [
      ['UpdateBehaviorImplementation', 'UpdateLocalTypes'],
      ['UpdateUnitTest', 'UpdateLocalTestClass'],
      ['UpdateCdsUnitTest', 'UpdateLocalTestClass'],
      ['UpdateProgramUnitTest', 'UpdateInclude'],
      ['UpdateFunctionGroupUnitTest', 'UpdateFunctionInclude'],
    ];
    for (const [tool, rowOf] of COARSE) {
      it(`${tool} denied: the rows ${rowOf} writes refused, naming ${tool}; every other row open`, async () => {
        const entry = full(tool);
        for (const [other, args] of ROWS) {
          assert.deepEqual(
            await codeOf(entry, args),
            other === rowOf
              ? { code: 'include_denied', tool }
              : { code: 'edits_empty', tool: undefined },
            `${other} ${String(args.include)}`,
          );
        }
      });
    }

    it('a prefix closes every row it names: UpdateLocal* the four local includes', async () => {
      const entry = full('UpdateLocal*');
      for (const [tool, args] of ROWS) {
        const { code } = await codeOf(entry, args);
        assert.equal(
          code,
          tool.startsWith('UpdateLocal') ? 'include_denied' : 'edits_empty',
          tool,
        );
      }
    });

    it('every cloud row closed: offered on premise only; every row closed: left out', () => {
      const cloudWriters = [
        'UpdateClass',
        'UpdateLocal*',
        'UpdateInterface',
        'UpdateFunctionInclude',
        'UpdateFunctionModule',
      ];
      assert.deepEqual(full(...cloudWriters).toolDefinition.available_in, [
        'onprem',
      ]);
      assert.deepEqual(full('UpdateProgram').toolDefinition.available_in, [
        'onprem',
        'cloud',
      ]);
      assert.equal(
        namesOf(
          withoutDenied(
            groupsOf(fullToolSet),
            denied(...cloudWriters, 'UpdateProgram', 'UpdateInclude'),
          ),
        ).includes('UpdateSourcePart'),
        false,
      );
    });

    it('a denial naming no writer leaves every row open', async () => {
      const entry = full('DeleteClass', 'UpdateDdl');
      assert.deepEqual(entry.toolDefinition.available_in, ['onprem', 'cloud']);
      for (const [tool, args] of ROWS) {
        assert.equal((await codeOf(entry, args)).code, 'edits_empty', tool);
      }
    });
  });

  it('HandlerActivate.CLAS* removes CLASS and CLAS/OC', async () => {
    const entry = entryOf(compact('HandlerActivate.CLAS*'), 'HandlerActivate');
    assert.equal(
      enumOf(entry.toolDefinition, 'object_type').includes('CLASS'),
      false,
    );
    await refuses(entry, { object_adt_type: 'CLAS/OC', object_name: 'ZC' });
  });

  it('HandlerActivate: names alone denied leaves codes, codes alone leaves names, both leave it out', () => {
    const names = entryOf(
      compact(
        ...COMPACT_ACTIVATE.onprem.map((name) => `HandlerActivate.${name}`),
      ),
      'HandlerActivate',
    );
    assert.deepEqual(enumOf(names.toolDefinition, 'object_type'), []);
    assert.equal(
      names.toolDefinition.inputSchema.safeParse({
        object_adt_type: 'INTF/OI',
        object_name: 'Z',
      }).success,
      true,
    );
    const everyCode = compact(
      ...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(
        (letter) => `HandlerActivate.${letter}*`,
      ),
    );
    assert.equal(namesOf(everyCode).includes('HandlerActivate'), false);
  });

  it('HandlerSystem.where_used: where_used refused before anything is sent, the other actions run', async () => {
    const entry = entryOf(compact('HandlerSystem.where_used'), 'HandlerSystem');
    assert.equal(
      enumOf(entry.toolDefinition, 'action').includes('where_used'),
      false,
    );
    await refuses(entry, {
      action: 'where_used',
      object_name: 'ZCL_A',
      object_type: 'class',
    });
    const connection = parityConnection();
    declareSystemKind(connection, 'onprem');
    await entry.call(
      { connection, logger: silentLogger },
      { action: 'search_object', object_name: 'Z*', background: false },
    );
    assert.equal(connection.requests.length, 1);
  });

  it('HandlerSystem with every action denied is left out', () => {
    assert.equal(
      namesOf(
        compact(
          'HandlerSystem.search_source',
          'HandlerSystem.search_object',
          'HandlerSystem.where_used',
          'HandlerSystem.package_tree',
          'HandlerSystem.transports',
          'HandlerSystem.atc_*',
          'HandlerSystem.keyword_documentation',
        ),
      ).includes('HandlerSystem'),
      false,
    );
  });

  it('HandlerProfile with every action denied is left out', () => {
    assert.equal(
      namesOf(
        compact(
          'HandlerProfile.list',
          'HandlerProfile.view',
          'HandlerProfile.run',
          'HandlerProfile.schedule',
        ),
      ).includes('HandlerProfile'),
      false,
    );
  });

  it('HandlerProfile with both run targets denied keeps its other actions', () => {
    const entry = entryOf(
      compact('HandlerProfile.CLASS', 'HandlerProfile.PROGRAM'),
      'HandlerProfile',
    );
    assert.deepEqual(enumOf(entry.toolDefinition, 'action'), [
      'list',
      'view',
      'schedule',
    ]);
  });

  it('HandlerProfile with run CLASS denied runs a program alone', async () => {
    const entry = entryOf(
      compact('HandlerProfile.run.CLASS'),
      'HandlerProfile',
    );
    assert.deepEqual(enumOf(entry.toolDefinition, 'target_type'), ['PROGRAM']);
    assert.ok(enumOf(entry.toolDefinition, 'action').includes('run'));
    await refuses(entry, {
      action: 'run',
      target_type: 'CLASS',
      class_name: 'ZCL_A',
    });
  });

  it('HandlerGetData.sql: sql_query gone; the given query never reaches SAP', async () => {
    const entry = entryOf(compact('HandlerGetData.sql'), 'HandlerGetData');
    assert.equal(
      'sql_query' in
        (listedJson(entry.toolDefinition.inputSchema).properties ?? {}),
      false,
    );
    const alone = parityConnection();
    declareSystemKind(alone, 'onprem');
    await entry
      .call(
        { connection: alone, logger: silentLogger },
        {
          sql_query: 'SELECT carrid FROM scarr',
          max_rows: 5,
        },
      )
      .catch(() => undefined);
    assert.equal(alone.requests.length, 0);
    const beside = parityConnection();
    declareSystemKind(beside, 'onprem');
    const answer = await entry.call(
      { connection: beside, logger: silentLogger },
      {
        object_name: 'MARA',
        sql_query: 'SELECT carrid FROM scarr',
        max_rows: 5,
      },
    );
    assert.equal(beside.requests.length, 1, JSON.stringify(answer));
    assert.equal(beside.requests[0]?.data, 'SELECT * FROM MARA');
  });

  it('with no variant stated, the search texts name only the members left', () => {
    const entry = entryOf(compact('HandlerDelete.CLASS'), 'HandlerDelete');
    const listed = listedTool(entry.toolDefinition, undefined);
    assert.ok(listed.listed);
    const members = entry.toolDefinition.members ?? [];
    assert.equal(members.includes('CLASS'), false);
    assert.deepEqual(listed.search, searchMeta('HandlerDelete', members));
    assert.notDeepEqual(listed.search, searchMeta('HandlerDelete'));
  });

  it('keeps each group’s class, name and stated system type', () => {
    const groups = groupsOf(compactToolSet);
    const narrowed = withoutDenied(
      groups,
      denied('HandlerDelete.CLASS', 'HandlerDebug'),
    );
    assert.equal(narrowed.length, groups.length);
    for (const [index, group] of narrowed.entries()) {
      const inner = groups[index];
      assert.ok(inner !== undefined);
      assert.ok(group instanceof BaseHandlerGroup);
      assert.ok(inner instanceof BaseHandlerGroup);
      assert.equal(group.getName(), inner.getName());
      assert.equal(group.statedSystemType(), inner.statedSystemType());
    }
  });

  it('names the entries that match nothing here', () => {
    const groups = [...groupsOf(fullToolSet), ...groupsOf(compactToolSet)];
    assert.deepEqual(
      unmatchedEntries(
        groups,
        denied(
          'HandlerCreate.PROGRAM',
          'HandlerCreate.NOPE',
          'DebugStepX',
          'GetPackage.CLASS',
          'DeleteClass',
          'HandlerSystem.where_used',
          'HandlerWhereUsed.CLASS',
        ),
      ),
      [
        'HandlerCreate.NOPE',
        'DebugStepX',
        'GetPackage.CLASS',
        'HandlerWhereUsed.CLASS',
      ],
    );
  });

  it('nothing denied returns the same groups', () => {
    const groups = groupsOf(compactToolSet);
    const same = withoutDenied(groups, []);
    assert.equal(same.length, groups.length);
    for (const [index, group] of same.entries()) {
      assert.equal(group, groups[index]);
    }
  });
});

describe('HandlerSystem keeps its actions as members', () => {
  const systemOf = (groups: readonly IHandlerGroup[]) =>
    entryOf(groups, 'HandlerSystem').toolDefinition;
  const without = (action: SystemAction) =>
    SYSTEM_ACTIONS.filter((each) => each !== action);

  it('with nothing denied, both variants state all eight actions in order', () => {
    const definition = systemOf(compact());
    assert.deepEqual(definition.variants?.onprem.members, SYSTEM_ACTIONS);
    assert.deepEqual(definition.variants?.cloud.members, SYSTEM_ACTIONS);
  });

  it('the un-narrowed definition states no top-level members', () => {
    assert.equal(systemOf(compact()).members, undefined);
  });

  for (const action of ['where_used', 'transports'] as const) {
    it(`HandlerSystem.${action}: both variants state every action but ${action}`, () => {
      const definition = systemOf(compact(`HandlerSystem.${action}`));
      assert.deepEqual(definition.variants?.onprem.members, without(action));
      assert.deepEqual(definition.variants?.cloud.members, without(action));
    });
  }
});

describe('HandlerSystem: a denied action leaves its search texts', () => {
  const TODAY_KEYWORDS = [
    'search source code',
    'grep',
    'find object',
    'search by name',
    'wildcard',
    'where used',
    'used by',
    'references',
    'package tree',
    'subpackages',
    'transport requests',
    'run ATC',
    'ABAP Test Cockpit',
    'check variant',
    'ATC run status',
    'ATC findings',
    'ATC results',
  ];
  const TODAY_SENTENCE =
    "Read across the system by action: search source code in packages, find objects by name or pattern, list where an object is used, show a package tree, list transport requests, run ATC checks on objects and packages, check an ATC run's status, and read ATC findings and results.";

  /** The search texts HandlerSystem is listed with on onprem, after `entries` are denied. */
  function searchOf(...entries: string[]): {
    keywords: string[];
    semantic: string;
  } {
    const listed = listedTool(
      entryOf(compact(...entries), 'HandlerSystem').toolDefinition,
      'onprem',
    );
    assert.ok(listed.listed);
    const text = listed.search._meta?.[TOOL_SEARCH_META_KEY];
    assert.ok(text);
    return text;
  }

  it('with nothing denied, the keywords and the sentence are today’s', () => {
    assert.deepEqual(searchOf(), {
      keywords: TODAY_KEYWORDS,
      semantic: TODAY_SENTENCE,
    });
  });

  it('HandlerSystem.where_used: no where-used keyword, no where-used phrase', () => {
    const { keywords, semantic } = searchOf('HandlerSystem.where_used');
    for (const word of ['where used', 'used by', 'references']) {
      assert.equal(keywords.includes(word), false, word);
    }
    assert.equal(semantic.includes('list where an object is used'), false);
  });

  it('HandlerSystem.transports: no transport keyword, no transport phrase', () => {
    const { keywords, semantic } = searchOf('HandlerSystem.transports');
    assert.equal(keywords.includes('transport requests'), false);
    assert.equal(semantic.includes('list transport requests'), false);
  });

  it('all the ATC actions denied: the ATC phrase and keywords leave', () => {
    const { keywords, semantic } = searchOf(
      'HandlerSystem.atc_run',
      'HandlerSystem.atc_status',
      'HandlerSystem.atc_findings',
      'HandlerSystem.atc_results',
      'HandlerSystem.atc_result',
    );
    assert.equal(semantic.includes('read ATC findings and results'), false);
    assert.equal(keywords.includes('ATC findings'), false);
    assert.equal(keywords.includes('ATC results'), false);
    assert.ok(
      semantic.endsWith('show a package tree, and list transport requests.'),
      semantic,
    );
  });

  it('only HandlerSystem.atc_findings denied: the ATC phrase stays, its keyword leaves', () => {
    const { keywords, semantic } = searchOf('HandlerSystem.atc_findings');
    assert.ok(semantic.includes('read ATC findings and results'), semantic);
    assert.equal(keywords.includes('ATC findings'), false);
    assert.ok(keywords.includes('ATC results'));
  });
});

describe('tool access policy at registration', () => {
  function configured(set: ToolSet, ...args: string[]) {
    return restrictedStart(
      set,
      'stdio',
      { dataTools: true },
      readAccessRestrictions(args, {}),
    ).registry.getHandlerGroups();
  }

  it('keeps only named tools when an allowlist is present', () => {
    assert.deepEqual(
      namesOf(
        configured(fullToolSet, '--allow-actions=GetProgram,RunScript'),
      ).sort(),
      // RunScripts takes RunScript's verdict.
      ['GetProgram', 'RunScript', 'RunScripts'],
    );
  });

  it('allows a named tool over a catch-all deny', () => {
    assert.deepEqual(
      namesOf(
        configured(
          fullToolSet,
          '--deny-actions=*',
          '--allow-actions=GetProgram',
        ),
      ),
      ['GetProgram'],
    );
  });

  it('keeps the default-allow tools and reopens one denied by a prefix', () => {
    const names = namesOf(
      configured(
        fullToolSet,
        '--default-action=allow',
        '--deny-actions=Get*',
        '--allow-actions=GetProgram',
      ),
    );
    assert.ok(names.includes('GetProgram'));
    assert.ok(names.includes('RunScript'));
    assert.ok(!names.includes('GetClass'));
  });

  it('keeps nothing for an explicitly empty YAML allowlist', () => {
    const restrictions = readAccessRestrictions(
      [],
      {},
      { restrictions: { 'allow-actions': [] } },
    );
    const { registry } = restrictedStart(
      fullToolSet,
      'stdio',
      { dataTools: true },
      restrictions,
    );
    assert.deepEqual(namesOf(registry.getHandlerGroups()), []);
  });

  it('refuses wildcard allow rules', () => {
    assert.throws(
      () => configured(fullToolSet, '--allow-actions=Get*'),
      /allow-actions/,
    );
  });

  it('does not restore background tools removed by the policy', async () => {
    const restrictions = readAccessRestrictions(
      ['--allow-actions=HandlerGet.PROGRAM'],
      {},
    );
    const { registry } = restrictedStart(
      compactToolSet,
      'stdio',
      { dataTools: true },
      restrictions,
    );
    const server = new TestMcpServer({
      connection: parityConnection(),
      systemType: 'onprem',
      handlersRegistry: registry,
      backgroundRuns: new InMemoryBackgroundRuns(),
      logger: silentLogger,
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'restricted-tools', version: '1' });
    await server.connect(serverSide);
    await client.connect(clientSide);
    try {
      const { tools } = await client.listTools();
      assert.deepEqual(
        tools.map((tool) => tool.name),
        ['HandlerGet'],
      );
      assert.equal(tools[0]?.inputSchema.properties?.background, undefined);
    } finally {
      await client.close();
      await server.terminalClose();
    }
  });

  it('keeps only the explicitly allowed compact type behind a denied tool', async () => {
    const groups = configured(
      compactToolSet,
      '--deny-actions=*',
      '--allow-actions=HandlerGet.PROGRAM',
    );
    assert.deepEqual(namesOf(groups), ['HandlerGet']);
    const entry = entryOf(groups, 'HandlerGet');
    assert.deepEqual(enumOf(entry.toolDefinition, 'object_type'), ['PROGRAM']);
    await refuses(entry, { object_type: 'CLASS', class_name: 'ZC' });
    await refuses(entry, {
      object_type: 'PROGRAM',
      program_name: 'ZP',
      part: 'activation_status',
      run_id: 'A',
    });
  });

  it('lists only the SQL mode when only HandlerGetData.sql is granted', async () => {
    const groups = configured(
      compactToolSet,
      '--allow-actions=HandlerGetData.sql',
    );
    assert.deepEqual(namesOf(groups), ['HandlerGetData']);
    const entry = entryOf(groups, 'HandlerGetData');
    assert.ok(
      listedJson(entry.toolDefinition.inputSchema).required?.includes(
        'sql_query',
      ),
    );
    await refuses(entry, { object_name: 'T100', max_rows: 10 });
  });

  it('omits HandlerLock when the only grant is lock', () => {
    assert.deepEqual(
      namesOf(configured(compactToolSet, '--allow-actions=HandlerLock.lock')),
      [],
    );
  });

  it('keeps both actions only for the type granted together with lock', () => {
    const groups = configured(
      compactToolSet,
      '--allow-actions=HandlerLock.CLASS,HandlerLock.lock',
    );
    const definition = entryOf(groups, 'HandlerLock').toolDefinition;
    assert.deepEqual(enumOf(definition, 'object_type'), ['CLASS']);
    assert.deepEqual(enumOf(definition, 'action'), ['lock', 'unlock']);
  });

  it('permits unlock on another type without permitting a new lock on it', async () => {
    const groups = configured(
      compactToolSet,
      '--allow-actions=HandlerLock.CLASS,HandlerLock.unlock',
    );
    const entry = entryOf(groups, 'HandlerLock');
    const program = { object_type: 'PROGRAM', object_name: 'ZP' };
    assert.equal(
      entry.toolDefinition.inputSchema.safeParse({
        ...program,
        action: 'unlock',
        lock_handle: 'L',
      }).success,
      true,
    );
    await refuses(entry, program);
  });
});
