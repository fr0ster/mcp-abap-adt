/**
 * `HandlerSearch` (compact regroup, spec §7): one compact tool, thirteen
 * actions, each the call of exactly one full tool's entry, picked by
 * `action` (and `flat` for package_tree's flat list).
 *
 * Each case runs real adt-clients code over a recording connection declared
 * the variant (no SAP): a `HandlerSearch` call sends, literal for literal,
 * what its full tool sends for the same arguments under their full names,
 * and answers what it answers. The routing itself is pinned with recording
 * doubles of the targets (`searchCall`): the target of the action sees the
 * call, no other.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { format } from 'node:util';
import {
  LONG_SEARCH_ACTIONS,
  SEARCH_ACTIONS,
  type SearchAction,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  defineTool,
  type HandlerContext,
  invalidArgumentsWords,
  type ToolArgs,
  type ToolResultLike,
} from '@mcp-abap-adt/lib/handlers';
import {
  handleDescribeByList,
  handleGetAbapKeywordDocumentation,
  handleGetAdtTypes,
  handleGetInactiveObjects,
  handleGetObjectsList,
  handleGetPackageTree,
  handleGetStructuresList,
  handleGetTypeInfo,
  handleGetVirtualFolders,
  handleGetWhereUsed,
  handleListTransports,
  handleSearchObject,
  handleSearchSource,
  READ_DEFINITIONS,
} from '@mcp-abap-adt/lib/handlers/read';
import { setSystemContext } from '../../../src/__tests__/helpers/processSystemContext';
import {
  type RecordedRequest,
  recordingConnection,
} from '../../../src/__tests__/helpers/recordingConnection';
import type { ProjectionVariant } from '../../../src/lib/adtProjections';
import { isJsonObject } from '../../../src/lib/json';
import { resetSystemContextCache } from '../../../src/lib/systemContext';
import { declareSystemKind } from '../../../src/lib/systemKind';
import {
  type HandlerSearchArgs,
  handleHandlerSearch,
  type SearchTarget,
  type SearchTargets,
  searchCall,
  TOOL_DEFINITION,
} from '../handlers/handleHandlerSearch';

const VARIANTS: readonly ProjectionVariant[] = ['onprem', 'cloud'];

const D = READ_DEFINITIONS;

/** Each action's full tool, by its own entry: what a HandlerSearch call must equal. */
const FULL: Readonly<
  Record<SearchAction, { readonly tool: string; readonly call: SearchTarget }>
> = {
  search_source: {
    tool: 'SearchSource',
    call: defineTool(D.SearchSource, handleSearchSource).call,
  },
  search_object: {
    tool: 'SearchObject',
    call: defineTool(D.SearchObject, handleSearchObject).call,
  },
  where_used: {
    tool: 'GetWhereUsed',
    call: defineTool(D.GetWhereUsed, handleGetWhereUsed).call,
  },
  package_tree: {
    tool: 'GetPackageTree',
    call: defineTool(D.GetPackageTree, handleGetPackageTree).call,
  },
  transports: {
    tool: 'ListTransports',
    call: defineTool(D.ListTransports, handleListTransports).call,
  },
  keyword_documentation: {
    tool: 'GetAbapKeywordDocumentation',
    call: defineTool(
      D.GetAbapKeywordDocumentation,
      handleGetAbapKeywordDocumentation,
    ).call,
  },
  inactive_objects: {
    tool: 'GetInactiveObjects',
    call: defineTool(D.GetInactiveObjects, handleGetInactiveObjects).call,
  },
  adt_types: {
    tool: 'GetAdtTypes',
    call: defineTool(D.GetAdtTypes, handleGetAdtTypes).call,
  },
  describe: {
    tool: 'DescribeByList',
    call: defineTool(D.DescribeByList, handleDescribeByList).call,
  },
  structures: {
    tool: 'GetStructuresList',
    call: defineTool(D.GetStructuresList, handleGetStructuresList).call,
  },
  type_info: {
    tool: 'GetTypeInfo',
    call: defineTool(D.GetTypeInfo, handleGetTypeInfo).call,
  },
  object_list: {
    tool: 'GetObjectsList',
    call: defineTool(D.GetObjectsList, handleGetObjectsList).call,
  },
  browse: {
    tool: 'GetVirtualFoldersLow',
    call: defineTool(D.GetVirtualFoldersLow, handleGetVirtualFolders).call,
  },
};

/** Each action's arguments under the compact names: valid, enough for its first request. Placeholder names only. */
const ARGS: Readonly<Record<SearchAction, ToolArgs>> = {
  search_source: {
    query: 'placeholder',
    source_objects: [{ object_adt_type: 'PROG/P', object_name: 'ZPROG_A' }],
  },
  search_object: { query: 'ZCL_A*', max_results: 5 },
  where_used: {
    object_type: 'function_module',
    parent_name: 'ZFG_A',
    object_name: 'Z_FM_A',
  },
  package_tree: { package_name: 'ZPKG_A' },
  transports: { user: 'USER_A' },
  keyword_documentation: { query: 'placeholder' },
  inactive_objects: {},
  adt_types: { max_item_count: 5 },
  describe: {
    objects: [
      { object_type: 'class', object_name: 'ZCL_A' },
      { object_name: 'ZPROG_A' },
    ],
  },
  structures: { structure_name: 'ZSTRUCT_A' },
  type_info: { type_name: 'ZTYPE_A' },
  object_list: { object_type: 'program', object_name: 'ZPROG_A' },
  browse: { object_search_pattern: 'ZCL_A*' },
};

/** The same arguments as the action's full tool names them (SC2, SC3, SC7, SC9). */
const FULL_ARGS: Readonly<Record<SearchAction, ToolArgs>> = {
  search_source: {
    query: 'placeholder',
    objects: [{ object_type: 'PROG/P', object_name: 'ZPROG_A' }],
  },
  search_object: { object_name: 'ZCL_A*', maxResults: 5 },
  where_used: { object_type: 'function_module', object_name: 'ZFG_A|Z_FM_A' },
  package_tree: ARGS.package_tree,
  transports: ARGS.transports,
  keyword_documentation: ARGS.keyword_documentation,
  inactive_objects: {},
  adt_types: ARGS.adt_types,
  describe: {
    objects: [{ name: 'ZCL_A', type: 'class' }, { name: 'ZPROG_A' }],
  },
  structures: ARGS.structures,
  type_info: ARGS.type_info,
  object_list: {
    parent_type: 'program',
    parent_name: 'ZPROG_A',
    parent_tech_name: 'ZPROG_A',
  },
  browse: ARGS.browse,
};

/** What a call answered, thrown or returned, as text. */
async function answerOf(work: Promise<ToolResultLike>): Promise<string> {
  const answered = await work.then(
    ({ structuredContent: _structured, ...legacy }) => legacy,
    (thrown: unknown) => ({
      thrown: thrown instanceof Error ? thrown.message : String(thrown),
    }),
  );
  return JSON.stringify(answered);
}

/** The length of the random part of an ADT batch envelope's boundary (a UUID). */
const BOUNDARY_ID = 36;

/** `text` with every envelope boundary's random part as `<boundary>`, read by plain string search. */
function boundaryFree(text: string): string {
  const parts = text.split('batch_');
  return parts
    .map((part, i) => (i === 0 ? part : `<boundary>${part.slice(BOUNDARY_ID)}`))
    .join('batch_');
}

/** The requests and the answer of one call on a fresh recording connection. */
async function run(
  variant: ProjectionVariant,
  send: (context: HandlerContext) => Promise<ToolResultLike>,
): Promise<{ requests: string; answered: string; sent: number }> {
  process.env.SAP_SYSTEM_TYPE = variant;
  const connection = recordingConnection();
  declareSystemKind(connection, variant);
  const answered = await answerOf(send({ connection, logger: undefined }));
  const requests: readonly RecordedRequest[] = connection.requests;
  return {
    requests: boundaryFree(JSON.stringify(requests)),
    answered: boundaryFree(answered),
    sent: requests.length,
  };
}

const entry = defineTool(TOOL_DEFINITION, handleHandlerSearch);

/** A HandlerSearch call of `action` with `args`, through its entry. */
const searchOf =
  (action: string, args: ToolArgs) => (context: HandlerContext) =>
    entry.call(context, { action, ...args });

/** Recording doubles of the targets: each records the call it sees. */
function recordingTargets() {
  const seen: Array<{ tool: string; args: ToolArgs }> = [];
  const double =
    (tool: string): SearchTarget =>
    async (_context, args) => {
      seen.push({ tool, args });
      return { isError: false, content: [{ type: 'text', text: tool }] };
    };
  const targets: SearchTargets = {
    SearchSource: double('SearchSource'),
    SearchObject: double('SearchObject'),
    GetWhereUsed: double('GetWhereUsed'),
    GetPackageTree: double('GetPackageTree'),
    GetPackageContents: double('GetPackageContents'),
    ListTransports: double('ListTransports'),
    GetAbapKeywordDocumentation: double('GetAbapKeywordDocumentation'),
    GetInactiveObjects: double('GetInactiveObjects'),
    GetAdtTypes: double('GetAdtTypes'),
    DescribeByList: double('DescribeByList'),
    GetStructuresList: double('GetStructuresList'),
    GetTypeInfo: double('GetTypeInfo'),
    GetObjectsList: double('GetObjectsList'),
    GetVirtualFoldersLow: double('GetVirtualFoldersLow'),
  };
  return { seen, targets };
}

const context: HandlerContext = {
  connection: recordingConnection(),
  logger: undefined,
};

/** `args` parsed by HandlerSearch's schema, as the handler receives them. */
function parsedArgs(args: ToolArgs): HandlerSearchArgs {
  const parsed = TOOL_DEFINITION.inputSchema.parse(args);
  const action = SEARCH_ACTIONS.find((each) => each === parsed.action);
  assert.ok(action !== undefined);
  return { ...parsed, action };
}

/** The words HandlerSearch's schema refuses `args` with, or '' where it takes them. */
function refusal(args: ToolArgs): string {
  const parsed = TOOL_DEFINITION.inputSchema.safeParse(args);
  return parsed.success
    ? ''
    : invalidArgumentsWords('HandlerSearch', parsed.error.issues);
}

describe('HandlerSearch', () => {
  const previous = process.env.SAP_SYSTEM_TYPE;

  beforeEach(() => {
    setSystemContext({
      masterSystem: 'SYSTEM_PLACEHOLDER',
      responsible: 'USER_PLACEHOLDER',
    });
  });

  afterEach(() => {
    resetSystemContextCache();
    if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = previous;
  });

  it('offers the thirteen actions, each one full tool, and no ATC action', () => {
    assert.deepStrictEqual(SEARCH_ACTIONS, [
      'search_source',
      'search_object',
      'where_used',
      'package_tree',
      'transports',
      'keyword_documentation',
      'inactive_objects',
      'adt_types',
      'describe',
      'structures',
      'type_info',
      'object_list',
      'browse',
    ]);
    assert.deepStrictEqual(
      SEARCH_ACTIONS.map((action) => FULL[action].tool),
      [
        'SearchSource',
        'SearchObject',
        'GetWhereUsed',
        'GetPackageTree',
        'ListTransports',
        'GetAbapKeywordDocumentation',
        'GetInactiveObjects',
        'GetAdtTypes',
        'DescribeByList',
        'GetStructuresList',
        'GetTypeInfo',
        'GetObjectsList',
        'GetVirtualFoldersLow',
      ],
    );
    assert.ok(refusal({ action: 'atc_run' }).length > 0);
  });

  for (const variant of VARIANTS) {
    for (const action of SEARCH_ACTIONS) {
      it(
        format(
          'each action sends and answers what its full tool does: %s on %s',
          action,
          variant,
        ),
        async () => {
          const full = await run(variant, (c) =>
            FULL[action].call(c, FULL_ARGS[action]),
          );
          const search = await run(variant, searchOf(action, ARGS[action]));
          assert.ok(full.sent > 0, full.answered);
          assert.deepStrictEqual(search, full);
        },
      );
    }
  }

  for (const action of SEARCH_ACTIONS) {
    it(
      format(
        "each action goes to its target alone, under the target's names: %s",
        action,
      ),
      async () => {
        const { seen, targets } = recordingTargets();
        await searchCall(
          targets,
          context,
          parsedArgs({
            action,
            ...(LONG_SEARCH_ACTIONS.some((long) => long === action)
              ? { background: false }
              : {}),
            ...ARGS[action],
          }),
        );
        // The target gets the call's arguments without action and background.
        assert.deepStrictEqual(seen, [
          { tool: FULL[action].tool, args: FULL_ARGS[action] },
        ]);
      },
    );
  }

  it('package_tree with flat goes to GetPackageContents, flat itself not handed on, descriptions left out as contents did', async () => {
    const { seen, targets } = recordingTargets();
    await searchCall(
      targets,
      context,
      parsedArgs({
        action: 'package_tree',
        package_names: ['ZPKG_A', 'ZPKG_B'],
        flat: true,
      }),
    );
    assert.deepStrictEqual(seen, [
      {
        tool: 'GetPackageContents',
        args: {
          package_names: ['ZPKG_A', 'ZPKG_B'],
          include_descriptions: false,
        },
      },
    ]);
  });

  it('where_used: parent_type names whose text elements they are (PROG, FUGR)', async () => {
    const { seen, targets } = recordingTargets();
    await searchCall(
      targets,
      context,
      parsedArgs({
        action: 'where_used',
        object_type: 'PROG/PX',
        object_name: 'ZPROG_A',
        parent_type: 'PROG',
      }),
    );
    await searchCall(
      targets,
      context,
      parsedArgs({
        action: 'where_used',
        objects: [
          {
            object_type: 'PROG/PX',
            object_name: 'ZFG_A',
            parent_type: 'FUGR',
          },
          {
            object_type: 'function_module',
            object_name: 'Z_FM_A',
            parent_name: 'ZFG_A',
          },
        ],
      }),
    );
    assert.deepStrictEqual(seen, [
      {
        tool: 'GetWhereUsed',
        args: {
          object_type: 'PROG/PX',
          object_name: 'ZPROG_A',
          container: 'program',
        },
      },
      {
        tool: 'GetWhereUsed',
        args: {
          objects: [
            {
              object_type: 'PROG/PX',
              object_name: 'ZFG_A',
              container: 'function_group',
            },
            { object_type: 'function_module', object_name: 'ZFG_A|Z_FM_A' },
          ],
        },
      },
    ]);
  });

  describe('argument errors, nothing sent', () => {
    it('action is required', async () => {
      const { requests, answered } = await run('onprem', (c) =>
        entry.call(c, { query: 'Z*' }),
      );
      assert.ok(answered.includes('Invalid arguments for tool HandlerSearch'));
      assert.ok(answered.includes('at action'));
      assert.equal(requests, '[]');
    });

    /** A call, and a fragment of the words it is refused with. */
    const REFUSED: ReadonlyArray<readonly [string, ToolArgs, string]> = [
      [
        'search_object without query',
        { action: 'search_object' },
        'query is required for search_object',
      ],
      [
        'search_source without query',
        { action: 'search_source', packages: ['ZPKG_A'] },
        'query is required for search_source',
      ],
      [
        'describe without objects',
        { action: 'describe' },
        'objects is required for describe',
      ],
      [
        'type_info without type_name',
        { action: 'type_info' },
        'type_name is required for type_info',
      ],
      [
        "search_object's old object_name",
        { action: 'search_object', query: 'Z*', object_name: 'Z*' },
        'object_name is not an argument of action search_object',
      ],
      [
        'the old maxResults',
        { action: 'search_object', query: 'Z*', maxResults: 5 },
        'maxResults is not an argument of HandlerSearch',
      ],
      [
        "where_used's old container",
        {
          action: 'where_used',
          object_type: 'PROG/PX',
          object_name: 'ZPROG_A',
          container: 'program',
        },
        'container is not an argument of HandlerSearch',
      ],
      [
        "describe's old item names",
        { action: 'describe', objects: [{ name: 'ZCL_A', type: 'class' }] },
        'objects',
      ],
      [
        "object_list's old parent_name",
        {
          action: 'object_list',
          parent_type: 'program',
          parent_name: 'ZPROG_A',
        },
        'parent_type is not an argument of action object_list',
      ],
      [
        'a parent in an object_list item',
        {
          action: 'object_list',
          objects: [
            {
              object_type: 'program',
              object_name: 'ZPROG_A',
              parent_name: 'ZFG_A',
            },
          ],
        },
        'parent_name is not an argument of action object_list',
      ],
      [
        'object_list of a package',
        {
          action: 'object_list',
          object_type: 'package',
          object_name: 'ZPKG_A',
        },
        'package_tree reads a package',
      ],
      [
        'an argument of another action',
        { action: 'transports', query: 'Z*' },
        'query is not an argument of action transports',
      ],
      [
        'background on a single request',
        { action: 'inactive_objects', background: true },
        'background is not an argument of action inactive_objects',
      ],
      ['an ATC action', { action: 'atc_status', run_id: 'RUN_A' }, 'at action'],
      [
        'debug beside flat',
        {
          action: 'package_tree',
          package_name: 'ZPKG_A',
          flat: true,
          debug: true,
        },
        'debug is not taken with flat',
      ],
      [
        "a source object's ADT type under object_type",
        {
          action: 'search_source',
          query: 'x',
          source_objects: [{ object_type: 'PROG/P', object_name: 'ZPROG_A' }],
        },
        'source_objects',
      ],
    ];

    for (const [what, args, words] of REFUSED) {
      it(format('%s: refused before dispatch', what), async () => {
        for (const variant of VARIANTS) {
          const { requests, answered } = await run(variant, (c) =>
            entry.call(c, args),
          );
          assert.ok(answered.includes(words), answered);
          assert.equal(requests, '[]');
        }
      });
    }

    it("a refusal of the target's schema names the target, at the compact argument", () => {
      const words = refusal({
        action: 'search_object',
        query: 'Z*',
        max_results: 0,
      });
      assert.ok(words.includes('max_results'), words);
    });
  });

  describe('answers', () => {
    it('search_object and where_used keep their structured answer, with the action as operation', async () => {
      for (const action of ['search_object', 'where_used'] as const) {
        const connection = recordingConnection();
        declareSystemKind(connection, 'onprem');
        process.env.SAP_SYSTEM_TYPE = 'onprem';
        const answered = await entry.call(
          { connection, logger: undefined },
          { action, ...ARGS[action] },
        );
        const answer = answered.structuredContent?.answer;
        if (answered.isError === true) continue;
        assert.ok(answer !== undefined && isJsonObject(answer));
        assert.equal(answer.operation, action);
      }
    });

    it('browse answers its text alone, as HandlerGet virtual_folders did', async () => {
      const connection = recordingConnection();
      declareSystemKind(connection, 'onprem');
      process.env.SAP_SYSTEM_TYPE = 'onprem';
      const answered = await entry.call(
        { connection, logger: undefined },
        { action: 'browse', ...ARGS.browse },
      );
      assert.equal(answered.structuredContent, undefined);
    });
  });
});
