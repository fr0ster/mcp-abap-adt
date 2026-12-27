import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import * as z from 'zod';
import { corpusBody } from '../../../src/__tests__/helpers/adtCorpus';
import { jsonAt, listedJson } from '../../../src/__tests__/helpers/listedJson';
import { setSystemContext } from '../../../src/__tests__/helpers/processSystemContext';
import {
  type RecordingAnswer,
  recordingConnection,
} from '../../../src/__tests__/helpers/recordingConnection';
import { VERSIONED_TYPES } from '../../../src/handlers/common/high/objectVersionTools';
import {
  parseAllowedEntry,
  parseDeniedEntry,
} from '../../../src/lib/access/deniedActions';
import { withoutDenied } from '../../../src/lib/access/withoutDenied';
import {
  VERSION_SOURCE_KINDS,
  VERSIONED_KINDS,
  type VersionSourceKind,
} from '../../../src/lib/adtProjections';
import {
  createBatchAvailability,
  NO_BATCH_ENDPOINT_STATUS,
} from '../../../src/lib/batch/availability';
import { READ_TYPES, versionKindOf } from '../../../src/lib/compact/readGroup';
import { HighLevelHandlersGroup } from '../../../src/lib/handlers/groups/HighLevelHandlersGroup';
import { ReadOnlyHandlersGroup } from '../../../src/lib/handlers/groups/ReadOnlyHandlersGroup';
import { SearchHandlersGroup } from '../../../src/lib/handlers/groups/SearchHandlersGroup';
import { SystemHandlersGroup } from '../../../src/lib/handlers/groups/SystemHandlersGroup';
import type {
  HandlerContext,
  ToolArgs,
} from '../../../src/lib/handlers/interfaces';
import { withStateHandle } from '../../../src/lib/state/stateHandleArgument';
import { resetSystemContextCache } from '../../../src/lib/systemContext';
import { declareSystemKind } from '../../../src/lib/systemKind';
import { CompactReadOnlyHandlersGroup } from '../group';

const VARIANTS = ['onprem', 'cloud'] as const;

const versionPath =
  '/sap/bc/adt/enhancements/enhoxhh/zdemo/source/main/versions/';
const from = `${versionPath}20260101000000/00001/content`;
const to = `${versionPath}20260102000000/00002/content`;
const versionFeed = (older: string, newer: string) =>
  '<feed><entry><id>00001</id><content src="' +
  older +
  '"/></entry>' +
  '<entry><id>00002</id><content src="' +
  newer +
  '"/></entry></feed>';
const feed = versionFeed(from, to);

const VERSION_NAMES: Partial<Record<VersionSourceKind, string>> = {
  class: '/NS/ZCLASS',
  ddl: 'Z#OLD',
  include: '<ICON>',
  type_group: '%_CICON',
  structure: 'Z&A',
  program: 'SAPMZ.1',
  function_module: 'Z_MCP_SHR_FM',
};

const versionList = z.object({
  object_type: z.string(),
  versions: z.array(z.object({ contentUri: z.string() })),
});

const historicalContent = (feedUrl: string) =>
  [`${feedUrl}/revision-a/source`, `${feedUrl}/revision-b`] as const;

const requestedFeed: RecordingAnswer = ({ url }) => {
  assert.ok(url.endsWith('/versions'), url);
  return { data: versionFeed(...historicalContent(url)) };
};

const REPOSITORY_CASES = [
  ['inactive_objects', 'GetInactiveObjects', {}],
  ['adt_types', 'GetAdtTypes', { max_item_count: 10 }],
  [
    'describe',
    'DescribeByList',
    { objects: [{ name: 'TEST_MCP_SHR_PKG', type: 'DEVC/K' }] },
  ],
  [
    'object_list',
    'GetObjectsList',
    {
      objects: [{ parent_type: 'PROG/P', parent_name: 'ZDEMO' }],
      with_short_descriptions: false,
    },
  ],
  [
    'structures',
    'GetStructuresList',
    {
      structure_names: ['ZMCP_SHR_STRU'],
      include_extensions: false,
    },
  ],
  [
    'type_info',
    'GetTypeInfo',
    { type_name: 'ZMCP_SHR_DTEL', include_structure_fallback: false },
  ],
] as const satisfies ReadonlyArray<readonly [string, string, ToolArgs]>;

function contextOf(
  variant: (typeof VARIANTS)[number],
  bodies: readonly (string | RecordingAnswer)[] = [],
) {
  const connection = recordingConnection(
    bodies.map((body) => (typeof body === 'string' ? { data: body } : body)),
  );
  declareSystemKind(connection, variant);
  const batchAvailability = createBatchAvailability();
  batchAvailability.noteOuterStatus(NO_BATCH_ENDPOINT_STATUS);
  return { connection, logger: undefined, batchAvailability };
}

/** The HandlerRead part each version action of the retired HandlerVersionHistory is (T16). */
const READ_PART_OF: Readonly<Record<string, string>> = {
  list: 'versions',
  source: 'version_source',
  diff: 'version_diff',
};

/** The HandlerRead type of a version kind (`enhancement` → ENHANCEMENT_IMPLEMENTATION). */
function readTypeOf(kind: unknown): string {
  const named = String(kind);
  return (
    [...READ_TYPES.onprem, ...READ_TYPES.cloud].find(
      (type) => versionKindOf(type) === named,
    ) ?? named.toUpperCase()
  );
}

/** A version call in the retired shape (`action`, a kind, `function_group_name`) as HandlerRead takes it. */
function asRead(args: ToolArgs): ToolArgs {
  const { action, object_type, function_group_name, ...rest } = args;
  return {
    ...rest,
    object_type: readTypeOf(object_type),
    part: READ_PART_OF[String(action)] ?? String(action),
    ...(function_group_name === undefined
      ? {}
      : { parent_name: function_group_name }),
  };
}

/** HandlerRead, called with the version arguments of the retired HandlerVersionHistory. */
function historyOf(context: HandlerContext) {
  const read = entryOf(context, 'HandlerRead');
  return {
    toolDefinition: read.toolDefinition,
    call: (on: HandlerContext, args: ToolArgs) => read.call(on, asRead(args)),
  };
}

/** The version-call tool `name` names: HandlerRead for the retired HandlerVersionHistory. */
function toolOf(context: HandlerContext, name: string) {
  return name === 'HandlerVersionHistory'
    ? historyOf(context)
    : entryOf(context, name);
}

function entryOf(context: HandlerContext, name: string) {
  const groups = [
    new CompactReadOnlyHandlersGroup(context),
    new HighLevelHandlersGroup(context),
    new ReadOnlyHandlersGroup(context),
    new SearchHandlersGroup(context),
    new SystemHandlersGroup(context),
  ];
  const found = groups
    .flatMap((group) => group.getHandlers())
    .find((entry) => entry.toolDefinition.name === name);
  assert.ok(found, name);
  return found;
}

async function readListedVersions(
  variant: (typeof VARIANTS)[number],
  sourceTool: string,
  diffTool: string,
  args: ToolArgs,
  [older, newer]: readonly [string, string],
) {
  const source = contextOf(variant, ['BEFORE']);
  const read = await toolOf(source, sourceTool).call(source, {
    ...args,
    ...(sourceTool === 'HandlerVersionHistory' ? { action: 'source' } : {}),
    content_uri: older,
  });
  assert.equal(read.isError, false, read.content?.[0]?.text);
  assert.match(read.content?.[0]?.text ?? '', /BEFORE/);
  assert.deepEqual(
    source.connection.requests.map(({ url }) => url),
    [older],
  );

  const diff = contextOf(variant, ['BEFORE', 'AFTER']);
  const compared = await toolOf(diff, diffTool).call(diff, {
    ...args,
    ...(diffTool === 'HandlerVersionHistory' ? { action: 'diff' } : {}),
    content_uri_from: older,
    content_uri_to: newer,
  });
  assert.equal(compared.isError, false, compared.content?.[0]?.text);
  assert.match(compared.content?.[0]?.text ?? '', /-BEFORE/);
  assert.match(compared.content?.[0]?.text ?? '', /\+AFTER/);
  assert.deepEqual(
    diff.connection.requests.map(({ url }) => url),
    [older, newer],
  );
}

beforeEach(() => {
  setSystemContext({ masterSystem: 'SYS', responsible: 'DEMO' });
});

afterEach(() => resetSystemContextCache());

describe('Compact repository and version reads', () => {
  it('publishes the supported repository actions and one shared detail enum', () => {
    const context = contextOf('onprem');
    const schema = entryOf(context, 'HandlerRepository').toolDefinition
      .inputSchema;
    assert.equal(schema.shape.parent_tech_name, undefined);
    assert.equal(schema.safeParse({ action: 'object_info' }).success, false);
    assert.equal(
      schema.safeParse({
        action: 'object_list',
        parent_name: 'ZDEMO',
        parent_type: 'package',
      }).success,
      false,
    );
    assert.deepEqual(jsonAt(listedJson(schema), 'detail').enum, [
      'terse',
      'medium',
      'full',
      'raw',
    ]);
    assert.match(schema.shape.parent_type?.description ?? '', /^object_list:/);
    assert.match(schema.shape.version?.description ?? '', /^structures:/);
  });

  it('uses the parent name for a single repository walk', async () => {
    const body = corpusBody('read-object-tree-structure--01-nodestructure');
    const core = contextOf('onprem', [body]);
    const compact = contextOf('onprem', [body]);
    const args = { parent_name: 'ZDEMO', parent_type: 'PROG/P' };
    const expected = await entryOf(core, 'GetObjectsList').call(core, {
      ...args,
      parent_tech_name: args.parent_name,
    });
    const actual = await entryOf(compact, 'HandlerRepository').call(compact, {
      action: 'object_list',
      ...args,
    });
    assert.deepEqual(actual, expected);
    assert.deepEqual(core.connection.requests, compact.connection.requests);
    assert.ok(compact.connection.requests.length);
  });

  it('takes explicit terse for reads with a single output level', async () => {
    const context = contextOf('onprem');
    const cases = [
      ['HandlerRepository', { action: 'type_info', type_name: 'ZPIN' }],
      [
        'HandlerVersionHistory',
        {
          action: 'source',
          object_type: 'enhancement',
          content_uri: from,
        },
      ],
      [
        'HandlerVersionHistory',
        {
          action: 'diff',
          object_type: 'enhancement',
          content_uri_from: from,
          content_uri_to: to,
        },
      ],
    ] as const;
    for (const [tool, args] of cases) {
      const entry = toolOf(context, tool);
      assert.ok(
        entry.toolDefinition.inputSchema.safeParse(
          tool === 'HandlerVersionHistory'
            ? asRead({ ...args, detail: 'terse' })
            : { ...args, detail: 'terse' },
        ).success,
      );
      await assert.rejects(
        entry.call(context, { ...args, detail: 'medium' }),
        /detail.*terse/,
      );
    }
  });

  it('accepts only connected-system paths for version content', async () => {
    const context = contextOf('onprem');
    const source = entryOf(context, 'GetObjectVersionSource');
    const diff = entryOf(context, 'GetObjectVersionDiff');
    const compact = historyOf(context);
    for (const address of [
      'https://example.invalid/version',
      '//example.invalid/version',
      'version',
      '/version\\main',
      '/version\n',
      '/version%00',
    ]) {
      const args = { object_type: 'enhancement', content_uri: address };
      for (const result of [
        await source.call(context, args),
        await compact.call(context, { action: 'source', ...args }),
        await diff.call(context, {
          object_type: 'enhancement',
          content_uri_from: from,
          content_uri_to: address,
        }),
      ]) {
        assert.equal(result.isError, true);
        assert.match(
          result.content?.[0]?.text ?? '',
          /path on the connected system/i,
        );
      }
      assert.deepEqual(context.connection.requests, []);
    }
  });

  it('requires version content from the named repository kind', async () => {
    const context = contextOf('onprem');
    const source = entryOf(context, 'GetObjectVersionSource');
    const diff = entryOf(context, 'GetObjectVersionDiff');
    const [group] = withoutDenied(
      [new CompactReadOnlyHandlersGroup(context)],
      [],
      {
        defaultAction: 'deny',
        allowedActions: [
          parseAllowedEntry('HandlerRead.PROGRAM', 'allowed-actions'),
        ],
      },
    );
    const read = group
      ?.getHandlers()
      .find(({ toolDefinition }) => toolDefinition.name === 'HandlerRead');
    assert.ok(read);
    const compact = {
      call: (on: HandlerContext, args: ToolArgs) => read.call(on, asRead(args)),
    };
    const program =
      '/sap/bc/adt/programs/programs/zpin/source/main/versions/20260101000000/00001/content';
    for (const content_uri of [
      from,
      '/sap/bc/adt/programs/programs/zpin/source/main',
      '/sap/bc/adt/programs/programs/zpin/source/main/versions',
    ]) {
      const args = { object_type: 'program', content_uri };
      for (const result of [
        await source.call(context, args),
        await compact.call(context, { action: 'source', ...args }),
        await diff.call(context, {
          object_type: 'program',
          content_uri_from: content_uri,
          content_uri_to: program,
        }),
      ]) {
        assert.equal(result.isError, true);
        assert.match(
          result.content?.[0]?.text ?? '',
          /version history for program/,
        );
      }
      assert.deepEqual(context.connection.requests, []);
    }
  });

  it('checks the version address within the selected repository collection', async () => {
    const context = contextOf('onprem');
    const history = historyOf(context);
    const cases = [
      [
        'function_group',
        '/sap/bc/adt/functions/groups/zpin/fmodules/zmod/source/main/versions/one',
      ],
      [
        'function_group',
        '/sap/bc/adt/functions/groups/zpin/fmodules%2Fzmod/versions/one',
        '/sap/bc/adt/functions/groups/zpin/FMODULES/zmod/source/main/versions/one',
        '/sap/bc/adt/functions/groups/zpin/versions/fmodules/zmod/source/main/versions/one',
      ],
      [
        'program',
        '/sap/bc/adt/programs/programs/zpin/units%2F.%2Fmain/versions/one',
      ],
      [
        'program',
        '/sap/bc/adt/programs/programs/%2F..%2FZPIN/source/main/versions/one',
      ],
      ['program', '/sap/bc/adt/programs/programs/zpin/versions/'],
      ['program', '/sap/bc/adt/programs/programs/zpin/versions/one?'],
      ['program', '/sap/bc/adt/programs/programs/zpin/versions/one#'],
      ['program', '/sap/bc/adt/programs/programs/zpin/versions/one?field=true'],
      ['program', '/sap/bc/adt/programs/programs/zpin/versions/one#source'],
      ['program', '/sap/bc/adt/programs/programs/%2FZPIN/versions/one'],
    ] as const;
    for (const [object_type, content_uri] of cases) {
      const result = await history.call(context, {
        action: 'source',
        object_type,
        content_uri,
      });
      assert.equal(result.isError, true, content_uri);
      assert.match(result.content?.[0]?.text ?? '', /content_uri/);
      assert.deepEqual(context.connection.requests, []);
    }
  });

  for (const variant of VARIANTS) {
    for (const object_type of VERSION_SOURCE_KINDS[variant]) {
      it(`${variant} ${object_type} version links read and compare`, async () => {
        const object_name = VERSION_NAMES[object_type] ?? 'ZPIN';
        const module = object_type === 'function_module';
        const group = module ? { function_group_name: 'ZMCP_SHR_FGRP' } : {};
        const bodies = [
          ...(module
            ? [
                corpusBody(
                  'read-metadata-function-module--01-fmodules-zmcpshrfm',
                ),
              ]
            : []),
          requestedFeed,
        ];
        const named = VERSIONED_TYPES.find(
          (entry) => entry.object_type === object_type,
        );
        const paths: ReadonlyArray<
          readonly [string, ToolArgs, string, string, ToolArgs]
        > = [
          [
            'GetObjectVersions',
            { object_type, object_name, detail: 'full', ...group },
            'GetObjectVersionSource',
            'GetObjectVersionDiff',
            { object_type },
          ],
          [
            'HandlerVersionHistory',
            {
              action: 'list',
              object_type,
              object_name,
              detail: 'full',
              ...group,
            },
            'HandlerVersionHistory',
            'HandlerVersionHistory',
            { object_type },
          ],
          ...(named === undefined
            ? []
            : ([
                [
                  `Get${named.display}Versions`,
                  { [named.nameParam]: object_name, ...group },
                  `Get${named.display}VersionSource`,
                  `Get${named.display}VersionDiff`,
                  {},
                ],
              ] as const)),
        ];
        for (const [
          listTool,
          listArgs,
          sourceTool,
          diffTool,
          readArgs,
        ] of paths) {
          const listing = contextOf(variant, bodies);
          const listed = await toolOf(listing, listTool).call(
            listing,
            listArgs,
          );
          assert.equal(listed.isError, false, listed.content?.[0]?.text);
          const feedRequest = listing.connection.requests.at(-1);
          assert.ok(feedRequest);
          if (object_type === 'class')
            assert.ok(feedRequest.url.endsWith('/includes/main/versions'));
          if (object_type === 'ddl')
            assert.ok(feedRequest.url.endsWith('/z%23old/versions'));
          if (object_type === 'include')
            assert.ok(feedRequest.url.includes('/%3Cicon%3E/'));
          const expected = historicalContent(feedRequest.url);
          const { versions } = versionList.parse(
            JSON.parse(listed.content?.[0]?.text ?? ''),
          );
          const [older, newer] = versions.map(({ contentUri }) => contentUri);
          assert.deepEqual([older, newer], expected);
          assert.ok(older && newer);
          await readListedVersions(variant, sourceTool, diffTool, readArgs, [
            older,
            newer,
          ]);
        }
      });
    }
    for (const object_type of VERSIONED_KINDS[variant].filter(
      (kind) =>
        !VERSION_SOURCE_KINDS[variant].some((source) => source === kind),
    )) {
      it(`${variant} ${object_type} answers history without reading content`, async () => {
        for (const tool of [
          'GetObjectVersions',
          'HandlerVersionHistory',
          ...(object_type === 'table_type' ? ['GetTableTypeVersions'] : []),
        ]) {
          const listing = contextOf(variant, [requestedFeed]);
          const listArgs =
            tool === 'GetTableTypeVersions'
              ? { table_type_name: 'ZPIN' }
              : {
                  object_type,
                  object_name: 'ZPIN',
                  detail: 'full',
                  ...(tool === 'HandlerVersionHistory'
                    ? { action: 'list' }
                    : {}),
                };
          const listed = await toolOf(listing, tool).call(listing, listArgs);
          assert.equal(listed.isError, false, listed.content?.[0]?.text);
          const request = listing.connection.requests.at(-1);
          assert.ok(request);
          assert.deepEqual(
            versionList
              .parse(JSON.parse(listed.content?.[0]?.text ?? ''))
              .versions.map(({ contentUri }) => contentUri),
            historicalContent(request.url),
          );
        }
      });
    }
    for (const [action, name, args] of REPOSITORY_CASES) {
      it(`${variant} repository ${action} uses the same read as ${name}`, async () => {
        const fixtures: Partial<Record<string, string>> = {
          inactive_objects:
            'activation-group-alone-s4-2025--02-inactiveobjects',
          adt_types:
            variant === 'onprem'
              ? 'system-description-s4-2025--07-typestructure'
              : 'system-description-abap-cloud--07-typestructure',
          describe: 'read-package-quick-search-mask--01-quick-search',
          object_list: 'read-object-tree-structure--01-nodestructure',
          structures: 'read-metadata-structure--01-structures-zmcpshrstru',
          type_info: 'read-metadata-data-element--01-ddic-dataelements',
        };
        const recorded = fixtures[action];
        const bodies = recorded === undefined ? [] : [corpusBody(recorded)];
        const details =
          name === 'GetTypeInfo'
            ? [undefined]
            : ['terse', 'medium', 'full', 'raw'];
        for (const detail of details) {
          const core = contextOf(variant, bodies);
          const compact = contextOf(variant, bodies);
          const given = {
            ...args,
            ...(detail === undefined ? {} : { detail }),
          };
          const expected = await entryOf(core, name).call(core, given);
          const actual = await entryOf(compact, 'HandlerRepository').call(
            compact,
            { action, ...given },
          );
          assert.deepEqual(actual, expected, detail);
          assert.ok(core.connection.requests.length > 0, detail);
          assert.deepEqual(
            compact.connection.requests,
            core.connection.requests,
            detail,
          );
        }
      });
    }

    for (const [action, name, args, bodies] of [
      ['list', 'GetObjectVersions', { object_name: 'ZDEMO' }, [feed]],
      [
        'source',
        'GetObjectVersionSource',
        { content_uri: from },
        ['DATA old TYPE i.'],
      ],
      [
        'diff',
        'GetObjectVersionDiff',
        {
          content_uri_from: from,
          content_uri_to: to,
        },
        ['DATA old TYPE i.', 'DATA new TYPE i.'],
      ],
    ] as const) {
      it(`${variant} version ${action} answers the same content as ${name}`, async () => {
        const core = contextOf(variant, bodies);
        const compact = contextOf(variant, bodies);
        const given = { object_type: 'enhancement', ...args };
        const expected = await entryOf(core, name).call(core, given);
        const actual = await historyOf(compact).call(compact, {
          action,
          ...given,
        });
        assert.equal(actual.isError, false);
        assert.deepEqual(actual, expected);
        assert.ok(core.connection.requests.length > 0);
        assert.deepEqual(compact.connection.requests, core.connection.requests);
      });
    }

    it(`${variant} refuses arguments for another action, including nested fields`, async () => {
      const context = contextOf(variant);
      const repository = entryOf(context, 'HandlerRepository');
      for (const [args, argument] of [
        [
          { action: 'type_info', type_name: 'ZDEMO', maxDepth: 1 },
          /maxDepth.*does not apply/,
        ],
        [
          { action: 'inactive_objects', unexpected: 'ZDEMO' },
          /unexpected.*does not apply/,
        ],
        [
          {
            action: 'describe',
            objects: [{ name: 'ZDEMO', object_name: 'OTHER' }],
          },
          /object_name.*does not apply/,
        ],
        [
          { action: 'adt_types', validate_type: 'CLAS' },
          /validate_type.*does not apply/,
        ],
        [
          {
            action: 'object_list',
            parent_type: 'package',
            parent_name: 'FIRST',
            parent_tech_name: 'SECOND',
          },
          /parent_tech_name.*does not apply/,
        ],
      ] as const) {
        await assert.rejects(repository.call(context, args), argument);
      }
      const version = historyOf(context);
      await assert.rejects(
        version.call(context, {
          action: 'list',
          object_type: 'function_module',
          object_name: 'GROUP_A|MODULE',
          function_group_name: 'GROUP_B',
        }),
        /object_name names the function module alone/,
      );
      await assert.rejects(
        version.call(context, {
          action: 'list',
          object_type: 'class',
          object_name: 'ZDEMO',
          function_group_name: 'GROUP_A',
        }),
        /parent_name names the holder/,
      );
      assert.deepEqual(context.connection.requests, []);
    });

    it(`${variant} accepts false for an option that has no effect on the selected action`, async () => {
      const core = contextOf(variant);
      const compact = contextOf(variant);
      assert.deepEqual(
        await entryOf(compact, 'HandlerRepository').call(compact, {
          action: 'inactive_objects',
          enrich: false,
          background: false,
        }),
        await entryOf(core, 'GetInactiveObjects').call(core, {}),
      );
      assert.deepEqual(compact.connection.requests, core.connection.requests);
    });
  }

  it('uses the class enhancement fallback and lists the two includes in order', async () => {
    const search =
      '<adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:objectReference adtcore:name="ZDEMO" adtcore:type="ENHO/XH" adtcore:uri="/sap/bc/adt/enhancements/enhoxh/zdemo"/></adtcore:objectReferences>';
    const args = { object_type: 'enhancement', object_name: 'ZDEMO' };
    const answers = [
      { data: '', status: 404 },
      search,
      requestedFeed,
      requestedFeed,
    ];
    for (const variant of VARIANTS) {
      for (const detail of ['terse', 'medium', 'full', 'raw']) {
        const compact = contextOf(variant, answers);
        const core = contextOf(variant, answers);
        const actual = await historyOf(compact).call(compact, {
          action: 'list',
          detail,
          ...args,
        });
        assert.deepEqual(
          actual,
          await entryOf(core, 'GetObjectVersions').call(core, {
            detail,
            ...args,
          }),
        );
        assert.deepEqual(compact.connection.requests, core.connection.requests);
        assert.equal(actual.isError, variant === 'cloud');
        assert.equal(
          compact.connection.requests.length,
          variant === 'cloud' ? 2 : 4,
        );
        if (variant === 'onprem') {
          assert.match(
            compact.connection.requests[2]?.url ?? '',
            /(?:=|%3D)E\/source\/main\/versions$/i,
          );
          if (detail === 'full') {
            const lists = z
              .array(versionList)
              .parse(JSON.parse(actual.content?.[0]?.text ?? ''));
            assert.deepEqual(
              lists.map(({ versions }) =>
                versions.map(({ contentUri }) => contentUri),
              ),
              compact.connection.requests
                .slice(2)
                .map(({ url }) => historicalContent(url)),
            );
            for (const { object_type, versions } of lists) {
              const [older, newer] = versions.map(
                ({ contentUri }) => contentUri,
              );
              assert.ok(older && newer);
              await readListedVersions(
                variant,
                'GetObjectVersionSource',
                'GetObjectVersionDiff',
                { object_type },
                [older, newer],
              );
              await readListedVersions(
                variant,
                'HandlerVersionHistory',
                'HandlerVersionHistory',
                { object_type },
                [older, newer],
              );
            }
          }
          assert.match(
            compact.connection.requests[3]?.url ?? '',
            /(?:=|%3D)EIMP\/source\/main\/versions$/i,
          );
        }
      }
    }
  });

  it('preserves the explanatory content refusal for list-only kinds', async () => {
    const core = contextOf('onprem');
    const compact = contextOf('onprem');
    const version = historyOf(compact);
    for (const object_type of ['domain', 'data_element']) {
      const source = { object_type, content_uri: from };
      const diff = { object_type, content_uri_from: from, content_uri_to: to };
      assert.deepEqual(
        await version.call(compact, { action: 'source', ...source }),
        await entryOf(core, 'GetObjectVersionSource').call(core, source),
      );
      assert.deepEqual(
        await version.call(compact, { action: 'diff', ...diff }),
        await entryOf(core, 'GetObjectVersionDiff').call(core, diff),
      );
    }
    assert.deepEqual(compact.connection.requests, []);
    assert.deepEqual(core.connection.requests, []);
  });

  it('narrows version parts and types, including fields that no remaining pair uses', async () => {
    const context = contextOf('onprem');
    const [group] = withoutDenied(
      [new CompactReadOnlyHandlersGroup(context)],
      [],
      {
        defaultAction: 'deny',
        allowedActions: [
          parseAllowedEntry(
            'HandlerRead.TABLE_TYPE.versions',
            'allowed-actions',
          ),
        ],
      },
    );
    const read = group
      ?.getHandlers()
      .find(({ toolDefinition }) => toolDefinition.name === 'HandlerRead');
    assert.ok(read);
    const entry = {
      toolDefinition: read.toolDefinition,
      call: (on: HandlerContext, args: ToolArgs) => read.call(on, asRead(args)),
    };
    const schema = entry.toolDefinition.inputSchema;
    assert.deepEqual(Object.keys(schema.shape).sort(), [
      'background',
      'detail',
      'object_name',
      'object_type',
      'part',
    ]);
    await assert.rejects(
      entry.call(context, {
        action: 'source',
        object_type: 'table_type',
        content_uri: from,
      }),
    );
    await assert.rejects(
      entry.call(context, {
        action: 'list',
        object_type: 'class',
        object_name: 'ZDEMO',
      }),
    );
    assert.deepEqual(context.connection.requests, []);
  });

  it('accepts the transport state handle when listed on a held session', () => {
    const context = contextOf('onprem');
    const repository = entryOf(context, 'HandlerRepository').toolDefinition;
    const history = historyOf(context).toolDefinition;
    assert.ok(
      withStateHandle(repository.inputSchema).safeParse({
        action: 'inactive_objects',
        state_handle: 'session',
      }).success,
    );
    assert.ok(
      withStateHandle(history.inputSchema).safeParse({
        object_type: 'ENHANCEMENT_IMPLEMENTATION',
        object_name: 'ZDEMO',
        part: 'versions',
        state_handle: 'session',
      }).success,
    );
  });

  it('refuses a denied repository action before any request', async () => {
    const context = contextOf('onprem');
    const [group] = withoutDenied(
      [new CompactReadOnlyHandlersGroup(context)],
      [parseDeniedEntry('HandlerRepository.type_info', 'deny-actions')],
    );
    const entry = group
      ?.getHandlers()
      .find(
        ({ toolDefinition }) => toolDefinition.name === 'HandlerRepository',
      );
    assert.ok(entry);
    assert.ok(
      !entry.toolDefinition.variants?.onprem.members?.includes('type_info'),
    );
    await assert.rejects(
      entry.call(context, { action: 'type_info', type_name: 'ZDEMO' }),
      /Invalid arguments for tool HandlerRepository/,
    );
    assert.deepEqual(context.connection.requests, []);
  });
});
