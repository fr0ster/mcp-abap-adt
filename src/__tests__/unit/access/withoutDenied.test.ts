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
import { SEARCH_ACTIONS, type SearchAction } from '../../../lib/compact';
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

/** Whether the narrowed schema takes `args`. */
const takes = (entry: HandlerEntry, args: Record<string, unknown>) =>
  entry.toolDefinition.inputSchema.safeParse(args).success;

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
    assert.ok(namesOf(compact('Delete*')).includes('HandlerWrite'));
  });

  // A type and the ADT code that names it are one object to activate: a
  // denial of either closes both (wave-2 review, Minor 10).
  it('HandlerWrite.activate.CLASS: activating CLASS refused, by its code too, CLASS kept for the other actions, BEHAVIOR_IMPLEMENTATION kept, other codes kept', async () => {
    const entry = entryOf(
      compact('HandlerWrite.activate.CLASS'),
      'HandlerWrite',
    );
    const types = enumOf(entry.toolDefinition, 'object_type');
    assert.ok(types.includes('CLASS'));
    assert.ok(types.includes('BEHAVIOR_IMPLEMENTATION'));
    const codes = enumOf(entry.toolDefinition, 'object_adt_type');
    assert.equal(codes.includes('CLAS/OC'), false);
    assert.ok(codes.includes('INTF/OI'));
    await refuses(entry, {
      action: 'activate',
      object_type: 'CLASS',
      object_name: 'ZC',
    });
    await refuses(entry, {
      action: 'activate',
      object_adt_type: 'CLAS/OC',
      object_name: 'ZC',
    });
    await refuses(entry, {
      action: 'activate',
      objects: [{ object_name: 'ZC', object_adt_type: 'CLAS/OC' }],
    });
    assert.equal(
      takes(entry, {
        action: 'activate',
        object_type: 'BEHAVIOR_IMPLEMENTATION',
        object_name: 'ZBP',
      }),
      true,
    );
    assert.equal(
      takes(entry, { action: 'lock', object_type: 'CLASS', object_name: 'ZC' }),
      true,
    );
  });

  it('HandlerWrite.activate.CLAS/OC: the code refused in every spelling, CLASS by its name too, CLASS kept for the other actions', async () => {
    const entry = entryOf(
      compact('HandlerWrite.activate.CLAS/OC'),
      'HandlerWrite',
    );
    const types = enumOf(entry.toolDefinition, 'object_type');
    assert.ok(types.includes('CLASS'));
    await refuses(entry, {
      action: 'activate',
      object_type: 'CLASS',
      object_name: 'ZC',
    });
    assert.equal(
      takes(entry, { action: 'lock', object_type: 'CLASS', object_name: 'ZC' }),
      true,
    );
    for (const code of ['CLAS/OC', 'clas/oc', 'class']) {
      await refuses(entry, {
        action: 'activate',
        object_adt_type: code,
        object_name: 'ZC',
      });
      await refuses(entry, {
        action: 'activate',
        objects: [{ object_name: 'ZC', object_adt_type: code }],
      });
    }
  });

  // The class named by its code is the class: a denial of the type closes
  // its object_structure by code (wave-2 review, Minor 11).
  it('HandlerRead.CLASS: object_structure refuses the class by its code', async () => {
    const entry = entryOf(compact('HandlerRead.CLASS'), 'HandlerRead');
    assert.equal(
      enumOf(entry.toolDefinition, 'object_adt_type').includes('CLAS/OC'),
      false,
    );
    await refuses(entry, {
      part: 'object_structure',
      object_adt_type: 'CLAS/OC',
      object_name: 'ZC',
    });
    assert.equal(
      takes(entry, {
        part: 'object_structure',
        object_adt_type: 'PROG/P',
        object_name: 'ZP',
      }),
      true,
    );
  });

  it('HandlerRead.CLAS/OC: object_adt_type refuses it', async () => {
    const entry = entryOf(compact('HandlerRead.CLAS/OC'), 'HandlerRead');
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

  for (const deny of [
    'HandlerRead.CLASS',
    'HandlerRead.CLAS/OC',
    'HandlerRead.CLASS.elements',
  ]) {
    it(`${deny} closes the partial reads of a class`, async () => {
      const entry = entryOf(compact(deny), 'HandlerRead');
      await refuses(entry, {
        object_type: 'CLASS',
        object_name: 'ZC',
        part: 'elements',
        targets: [{ address: { type: 'CLAS/OM', name: 'RUN' } }],
      });
    });
  }

  it('a HandlerRead denial of a type closes the type', async () => {
    const entry = entryOf(compact('HandlerRead.CLASS'), 'HandlerRead');
    const types = enumOf(entry.toolDefinition, 'object_type');
    assert.ok(types.includes('PROGRAM'));
    assert.equal(types.includes('CLASS'), false);
    await refuses(entry, { object_type: 'CLASS', object_name: 'ZC' });
  });

  // A code names the class's partial reads (as HandlerGet.CLAS/OC closed
  // HandlerGetPartial's CLASS), not its whole read: the source stays.
  it('a HandlerRead denial of a code closes the outline and elements of its type', async () => {
    const entry = entryOf(compact('HandlerRead.CLAS/OC'), 'HandlerRead');
    assert.ok(enumOf(entry.toolDefinition, 'object_type').includes('CLASS'));
    for (const part of ['outline', 'elements']) {
      await refuses(entry, { object_type: 'CLASS', object_name: 'ZC', part });
    }
    assert.equal(
      takes(entry, { object_type: 'CLASS', object_name: 'ZC' }),
      true,
    );
    assert.equal(
      takes(entry, {
        object_type: 'PROGRAM',
        object_name: 'ZP',
        part: 'outline',
      }),
      true,
    );
  });

  // A behaviour pool's implementations and a CDS view's test classes are
  // written as CLASS with include: their update denial closes the class's
  // include and part updates, the main source left open.
  for (const deny of [
    'HandlerWrite.update.BEHAVIOR_IMPLEMENTATION',
    'HandlerWrite.update.CDS_UNIT_TEST',
    'HandlerWrite.BEHAVIOR_IMPLEMENTATION',
  ]) {
    it(`${deny} closes the include and part updates of a class`, async () => {
      const entry = entryOf(compact(deny), 'HandlerWrite');
      const update = {
        action: 'update',
        object_type: 'CLASS',
        object_name: 'ZC',
        source_code: 'CLASS zc DEFINITION. ENDCLASS.',
        lock_handle: 'H',
      };
      await refuses(entry, { ...update, include: 'implementations' });
      await refuses(entry, {
        action: 'update',
        object_type: 'CLASS',
        object_name: 'ZC',
        part: 'edits',
        source_hash: 'h',
        edits: [{ relative_to: 'include', diff: '@@ -1,1 +1,1 @@\n-a\n+b\n' }],
        lock_handle: 'H',
      });
      assert.equal(takes(entry, update), true);
      // A delete of the include empties it: closed by the same denial.
      const emptying = {
        action: 'delete',
        object_type: 'CLASS',
        object_name: 'ZC',
        include: 'testclasses',
        lock_handle: 'H',
      };
      await refuses(entry, emptying);
      // The class's own delete stays.
      assert.equal(
        takes(entry, {
          action: 'delete',
          object_type: 'CLASS',
          object_name: 'ZC',
        }),
        true,
      );
      // Another type's denial leaves them open.
      const ddl = entryOf(compact('HandlerWrite.update.DDL'), 'HandlerWrite');
      assert.equal(takes(ddl, { ...update, include: 'implementations' }), true);
      assert.equal(takes(ddl, emptying), true);
    });
  }

  // Emptying a class include is its delete: a delete denial of a type
  // written as CLASS with include closes it too, as the update denial does
  // (review 3, Minor 8); the include updates and the class's own delete stay.
  for (const deny of [
    'HandlerWrite.delete.CDS_UNIT_TEST',
    'HandlerWrite.delete.BEHAVIOR_IMPLEMENTATION',
  ]) {
    it(`${deny} closes the delete of a class include`, async () => {
      const entry = entryOf(compact(deny), 'HandlerWrite');
      await refuses(entry, {
        action: 'delete',
        object_type: 'CLASS',
        object_name: 'ZC',
        include: 'testclasses',
        lock_handle: 'H',
      });
      assert.equal(
        takes(entry, {
          action: 'delete',
          object_type: 'CLASS',
          object_name: 'ZC',
        }),
        true,
      );
      assert.equal(
        takes(entry, {
          action: 'update',
          object_type: 'CLASS',
          object_name: 'ZC',
          include: 'testclasses',
          source_code: 'CLASS ltc DEFINITION. ENDCLASS.',
          lock_handle: 'H',
        }),
        true,
      );
    });
  }

  it('a HandlerWrite update denial closes the part edits of the same type', async () => {
    assert.equal(
      namesOf(compact('HandlerWrite')).includes('HandlerWrite'),
      false,
    );
    const entry = entryOf(compact('HandlerWrite.update.CLASS'), 'HandlerWrite');
    const types = enumOf(entry.toolDefinition, 'object_type');
    assert.ok(types.includes('PROGRAM'));
    // CLASS stays for the actions not denied.
    assert.ok(types.includes('CLASS'));
    const edits = {
      action: 'update',
      part: 'edits',
      object_name: 'ZC',
      source_hash: 'h',
      edits: [{ relative_to: 'include', diff: '@@ -1,1 +1,1 @@\n-a\n+b\n' }],
      lock_handle: 'H',
    };
    await refuses(entry, { ...edits, object_type: 'CLASS' });
    await refuses(entry, {
      ...edits,
      object_type: 'CLASS',
      include: 'implementations',
    });
    assert.equal(takes(entry, { ...edits, object_type: 'PROGRAM' }), true);
    // Another type's denial leaves CLASS's part edits open.
    const ddl = entryOf(compact('HandlerWrite.update.DDL'), 'HandlerWrite');
    assert.equal(takes(ddl, { ...edits, object_type: 'CLASS' }), true);
    // The full set keeps its partial update under any compact denial.
    assert.ok(
      namesOf(
        withoutDenied(groupsOf(fullToolSet), denied('HandlerWrite')),
      ).includes('UpdateSourcePart'),
    );
  });

  describe("a HandlerWrite update denial leaves no way round it through another type's part edits", () => {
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
          action: 'update',
          part: 'edits',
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

    // A part edit names its include by its type (no link), so a module is
    // reached only as FUNCTION_MODULE: the denial refuses it.
    it('FUNCTION_MODULE denied: its update refused, FUNCTION_GROUP kept', async () => {
      const entry = entryOf(
        compact('HandlerWrite.update.FUNCTION_MODULE'),
        'HandlerWrite',
      );
      const types = enumOf(entry.toolDefinition, 'object_type');
      assert.ok(types.includes('FUNCTION_GROUP'));
      await refuses(entry, {
        action: 'update',
        part: 'edits',
        object_type: 'FUNCTION_MODULE',
        object_name: 'Z_FM',
        parent_name: 'ZFG',
        source_hash: 'h',
        edits: [{ relative_to: 'include', diff: '@@ -1,1 +1,1 @@\n-a\n+b\n' }],
        lock_handle: 'H',
      });
      await refuses(entry, {
        action: 'update',
        object_type: 'FUNCTION_MODULE',
        object_name: 'Z_FM',
        parent_name: 'ZFG',
        source_code: 'x',
        lock_handle: 'H',
      });
    });

    it('INCLUDE denied: its update refused, and an include under PROGRAM refused', async () => {
      const entry = entryOf(
        compact('HandlerWrite.update.INCLUDE'),
        'HandlerWrite',
      );
      const types = enumOf(entry.toolDefinition, 'object_type');
      assert.ok(types.includes('PROGRAM'));
      await refuses(entry, {
        action: 'update',
        part: 'edits',
        object_type: 'INCLUDE',
        object_name: 'ZINC',
        source_hash: 'h',
        edits: [{ relative_to: 'include', diff: '@@ -1,1 +1,1 @@\n-a\n+b\n' }],
        lock_handle: 'H',
      });
      const refused = await writtenUnder(entry, {
        object_type: 'PROGRAM',
        object_name: 'zprog',
        program_include: 'zinc',
      });
      assert.equal(refused.code, 'include_not_member');
    });

    // A class's local includes are CLASS with `include` (no type of their
    // own): HandlerWrite.update.CLASS closes them, above. The class kinds
    // with a type of their own close their type alone.
    for (const kind of ['BEHAVIOR_IMPLEMENTATION', 'CDS_UNIT_TEST']) {
      it(`${kind} denied: its update refused, CLASS and the rest kept`, async () => {
        const entry = entryOf(
          compact(`HandlerWrite.update.${kind}`),
          'HandlerWrite',
        );
        const types = enumOf(entry.toolDefinition, 'object_type');
        assert.ok(types.includes('CLASS'));
        assert.ok(types.includes('INTERFACE'));
        await refuses(entry, {
          action: 'update',
          object_type: kind,
          object_name: 'ZC',
          source_code: 'x',
          lock_handle: 'H',
        });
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

  it('HandlerWrite.activate.CLAS* refuses activating CLASS and CLAS/OC', async () => {
    const entry = entryOf(
      compact('HandlerWrite.activate.CLAS*'),
      'HandlerWrite',
    );
    assert.equal(
      enumOf(entry.toolDefinition, 'object_adt_type').includes('CLAS/OC'),
      false,
    );
    await refuses(entry, {
      action: 'activate',
      object_type: 'CLASS',
      object_name: 'ZC',
    });
    await refuses(entry, {
      action: 'activate',
      object_adt_type: 'CLAS/OC',
      object_name: 'ZC',
    });
  });

  it("HandlerWrite's activate: names alone denied close their codes, the codes no name stands for left; names and codes denied leave the action out, the tool kept", async () => {
    const names = entryOf(
      compact(
        ...COMPACT_ACTIVATE.onprem.map(
          (name) => `HandlerWrite.activate.${name}`,
        ),
      ),
      'HandlerWrite',
    );
    await refuses(names, {
      action: 'activate',
      object_type: 'INTERFACE',
      object_name: 'Z',
    });
    await refuses(names, {
      action: 'activate',
      object_adt_type: 'INTF/OI',
      object_name: 'Z',
    });
    assert.ok(enumOf(names.toolDefinition, 'action').includes('activate'));
    assert.ok(enumOf(names.toolDefinition, 'object_adt_type').length > 0);
    const everyCode = compact(
      ...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(
        (letter) => `HandlerWrite.activate.${letter}*`,
      ),
    );
    const write = entryOf(everyCode, 'HandlerWrite');
    assert.equal(
      enumOf(write.toolDefinition, 'action').includes('activate'),
      false,
    );
    assert.ok(enumOf(write.toolDefinition, 'action').includes('lock'));
  });

  it('HandlerSearch.where_used: where_used refused before anything is sent, the other actions run', async () => {
    const entry = entryOf(compact('HandlerSearch.where_used'), 'HandlerSearch');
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
      { action: 'search_object', query: 'Z*', background: false },
    );
    assert.equal(connection.requests.length, 1);
  });

  it('HandlerSearch with every action denied is left out', () => {
    assert.equal(
      namesOf(
        compact(...SEARCH_ACTIONS.map((action) => `HandlerSearch.${action}`)),
      ).includes('HandlerSearch'),
      false,
    );
  });

  it('HandlerRun with every action denied is left out', () => {
    assert.equal(
      namesOf(
        compact(
          'HandlerRun.run',
          'HandlerRun.schedule',
          'HandlerRun.unit_run',
          'HandlerRun.atc_run',
        ),
      ).includes('HandlerRun'),
      false,
    );
  });

  it('HandlerRun with both run targets denied keeps its other actions', () => {
    const entry = entryOf(
      compact('HandlerRun.CLASS', 'HandlerRun.PROGRAM'),
      'HandlerRun',
    );
    assert.deepEqual(enumOf(entry.toolDefinition, 'action'), [
      'schedule',
      'unit_run',
      'atc_run',
    ]);
  });

  it('HandlerRun with run CLASS denied runs a program alone', async () => {
    const entry = entryOf(compact('HandlerRun.run.CLASS'), 'HandlerRun');
    assert.deepEqual(enumOf(entry.toolDefinition, 'object_type'), ['PROGRAM']);
    assert.ok(enumOf(entry.toolDefinition, 'action').includes('run'));
    await refuses(entry, {
      action: 'run',
      object_type: 'CLASS',
      object_name: 'ZCL_A',
    });
  });

  it('HandlerRead.RUNTIME_PROFILE denied: no trace is read, the type is gone', async () => {
    const entry = entryOf(
      compact('HandlerRead.RUNTIME_PROFILE'),
      'HandlerRead',
    );
    assert.equal(
      enumOf(entry.toolDefinition, 'object_type').includes('RUNTIME_PROFILE'),
      false,
    );
    await refuses(entry, { object_type: 'RUNTIME_PROFILE', part: 'traces' });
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
    // Beside a table read it is a name the schema left out: refused, as
    // every name HandlerGetData does not take (T24 M-b), nothing sent —
    // before, it was dropped and the table read ran.
    const beside = parityConnection();
    declareSystemKind(beside, 'onprem');
    await assert.rejects(
      entry.call(
        { connection: beside, logger: silentLogger },
        {
          object_name: 'MARA',
          sql_query: 'SELECT carrid FROM scarr',
          max_rows: 5,
        },
      ),
      /sql_query is not an argument of HandlerGetData/,
    );
    assert.equal(beside.requests.length, 0);
  });

  it('with no variant stated, the search texts name only the members left', () => {
    // A type denied on every action leaves the members; a pair keeps it.
    const entry = entryOf(compact('HandlerWrite.CLASS'), 'HandlerWrite');
    const listed = listedTool(entry.toolDefinition, undefined);
    assert.ok(listed.listed);
    const members = entry.toolDefinition.members ?? [];
    assert.equal(members.includes('CLASS'), false);
    assert.deepEqual(listed.search, searchMeta('HandlerWrite', members));
    assert.notDeepEqual(listed.search, searchMeta('HandlerWrite'));
  });

  it('keeps each group’s class, name and stated system type', () => {
    const groups = groupsOf(compactToolSet);
    const narrowed = withoutDenied(
      groups,
      denied('HandlerWrite.delete.CLASS', 'HandlerDebug'),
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
          'HandlerWrite.create.PROGRAM',
          'HandlerWrite.create.NOPE',
          'DebugStepX',
          'GetPackage.CLASS',
          'DeleteClass',
          'HandlerSearch.where_used',
          'HandlerWhereUsed.CLASS',
        ),
      ),
      [
        'HandlerWrite.create.NOPE',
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

describe('HandlerSearch keeps its actions as members', () => {
  const searchOf = (groups: readonly IHandlerGroup[]) =>
    entryOf(groups, 'HandlerSearch').toolDefinition;
  const without = (action: SearchAction) =>
    SEARCH_ACTIONS.filter((each) => each !== action);

  it('with nothing denied, both variants state every action in order', () => {
    const definition = searchOf(compact());
    assert.deepEqual(definition.variants?.onprem.members, SEARCH_ACTIONS);
    assert.deepEqual(definition.variants?.cloud.members, SEARCH_ACTIONS);
  });

  it('the un-narrowed definition states no top-level members', () => {
    assert.equal(searchOf(compact()).members, undefined);
  });

  for (const action of ['where_used', 'transports'] as const) {
    it(`HandlerSearch.${action}: both variants state every action but ${action}`, () => {
      const definition = searchOf(compact(`HandlerSearch.${action}`));
      assert.deepEqual(definition.variants?.onprem.members, without(action));
      assert.deepEqual(definition.variants?.cloud.members, without(action));
    });
  }
});

describe('HandlerSearch: a denied action leaves its search texts', () => {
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
    'package contents',
    'transport requests',
    'keyword documentation',
    'list inactive objects',
    'ADT type codes',
    'describe repository objects',
    'composite object contents',
    'recursive includes',
    'structure appends',
    'DDIC type lookup',
    'virtual folders',
    'browse repository',
  ];
  const TODAY_SENTENCE =
    "Search and read across the repository by action: search source code in packages, find objects by name or pattern, list where an object is used, show a package tree, list transport requests, read the ABAP keyword documentation, list inactive repository objects, discover ADT repository types, describe repository objects by their known names, recursively list composite object contents, resolve nested DDIC includes and appends, look up a name across DDIC object types, and browse the repository's virtual folders.";

  /** The search texts HandlerSearch is listed with on onprem, after `entries` are denied. */
  function searchOf(...entries: string[]): {
    keywords: string[];
    semantic: string;
  } {
    const listed = listedTool(
      entryOf(compact(...entries), 'HandlerSearch').toolDefinition,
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

  it('HandlerSearch.where_used: no where-used keyword, no where-used phrase', () => {
    const { keywords, semantic } = searchOf('HandlerSearch.where_used');
    for (const word of ['where used', 'used by', 'references']) {
      assert.equal(keywords.includes(word), false, word);
    }
    assert.equal(semantic.includes('list where an object is used'), false);
  });

  it('HandlerSearch.transports: no transport keyword, no transport phrase', () => {
    const { keywords, semantic } = searchOf('HandlerSearch.transports');
    assert.equal(keywords.includes('transport requests'), false);
    assert.equal(semantic.includes('list transport requests'), false);
  });

  it('HandlerSearch.browse denied: the last phrase leaves, the list ends on the one before', () => {
    const { keywords, semantic } = searchOf('HandlerSearch.browse');
    assert.equal(keywords.includes('virtual folders'), false);
    assert.ok(
      semantic.endsWith('and look up a name across DDIC object types.'),
      semantic,
    );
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
      ['--allow-actions=HandlerRead.PROGRAM'],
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
        ['HandlerRead'],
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
      '--allow-actions=HandlerRead.PROGRAM',
    );
    assert.deepEqual(namesOf(groups), ['HandlerRead']);
    const entry = entryOf(groups, 'HandlerRead');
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

  it('omits HandlerWrite when the only grant is a lock without its unlock', () => {
    assert.deepEqual(
      namesOf(
        configured(compactToolSet, '--allow-actions=HandlerWrite.lock.CLASS'),
      ),
      [],
    );
  });

  it('keeps both lock actions only for the type granted lock and unlock', () => {
    const groups = configured(
      compactToolSet,
      '--allow-actions=HandlerWrite.lock.CLASS,HandlerWrite.unlock.CLASS',
    );
    const definition = entryOf(groups, 'HandlerWrite').toolDefinition;
    assert.deepEqual(enumOf(definition, 'object_type'), ['CLASS']);
    assert.deepEqual(enumOf(definition, 'action'), ['lock', 'unlock']);
  });

  it('permits unlock on another type without permitting a new lock on it', async () => {
    const groups = configured(
      compactToolSet,
      '--allow-actions=HandlerWrite.lock.CLASS,HandlerWrite.unlock.CLASS,HandlerWrite.unlock.PROGRAM',
    );
    const entry = entryOf(groups, 'HandlerWrite');
    const program = { object_type: 'PROGRAM', object_name: 'ZP' };
    assert.equal(
      entry.toolDefinition.inputSchema.safeParse({
        ...program,
        action: 'unlock',
        lock_handle: 'L',
      }).success,
      true,
    );
    await refuses(entry, { ...program, action: 'lock' });
  });
});
