/**
 * A tool's `listing` (#465): what its terse answer writes, declared as plain
 * data from the schemas and head shapes its writer is given.
 *
 * - completeness: every call of the listing writer (`writeListing(`) is
 *   named below, site by site, with the tools whose terse answer it writes,
 *   and those tools — and only those — declare `listing`; every compact
 *   source that names such a tool is named with the compact tool that
 *   routes to it, and that compact tool carries the target's modes, each
 *   under the selectors of its route; HandlerGet's route files name exactly
 *   the tools its listing routes to;
 * - match: every recorded terse answer of such a tool (the terse goldens
 *   and the shipped readings) is written as the one mode its call's
 *   arguments select declares: its heads where they belong, each header
 *   exactly a list's columns in order, each row within its list;
 * - the data is plain and frozen: equal after a JSON round trip, no
 *   function anywhere, a recursive list stated as a `repeat`, no write
 *   taken; a list written at a depth is declared a tree;
 * - `listedTool` carries `listing`, on every variant.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { compactToolSet } from '../../../../compact/src/launcher';
import {
  compactContentsRoutes,
  compactDraftRoutes,
  compactMainProgramsRoutes,
  compactMetadataRoutes,
  compactUrlRoutes,
  hasSourcePart,
} from '../../../../compact-readonly-entries/src/handlers/compactPartRoutes';
import { compactSourceEntries } from '../../../../compact-readonly-entries/src/handlers/compactReadRoutes';
import { ADDRESS_ROUTES } from '../../../../compact-readonly-entries/src/handlers/handleHandlerGet';
import {
  COMPACT_OBJECT_TYPES,
  type CompactObjectType,
  type CompactRoute,
} from '../../../lib/compact';
import type {
  ArgumentSelector,
  ListingList,
  ListingMode,
  TerseListing,
  ToolListing,
} from '../../../lib/detail/toolListing';
import type {
  HandlerEntry,
  ToolDefinition,
} from '../../../lib/handlers/interfaces';
import { READ_DEFINITIONS } from '../../../lib/handlers/readDefinitions';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { listedTool } from '../../../lib/listedTool';
import { fullToolSet } from '../../../lib/toolSet';
import { repositoryRoot } from '../../helpers/repoRoot';

const ROOT = repositoryRoot(__dirname);

/**
 * Every call of the listing writer, file by file: per site, the tools whose
 * terse answer it writes (none: it writes another level). A new writer
 * site, in a new file or one named here, fails the test until it is named.
 */
const WRITER_SITES: Readonly<Record<string, readonly (readonly string[])[]>> = {
  // Each read's terse and medium answer: the medium ones no tool's terse.
  'src/lib/abapGit/formats.ts': [
    ['ListAbapGitRepos'],
    [],
    ['CheckAbapGitExternalRepo'],
    [],
    ['GetAbapGitBranchInfo'],
    [],
    ['GetAbapGitModifiedObjects'],
    [],
    ['GetAbapGitStaging'],
    [],
    ['GetAbapGitErrorLog'],
    [],
  ],
  'src/lib/strategies/atcFindings.ts': [['GetATCFindings', 'GetATCResult']],
  'src/lib/strategies/functionGroupChildren.ts': [
    ['ListFunctionModules', 'ListFunctionGroupIncludes'],
  ],
  'src/handlers/atc/high/handleListATCResults.ts': [['ListATCResults']],
  'src/handlers/common/readonly/handleGetObjectVersions.ts': [
    ['GetObjectVersions'],
  ],
  // One object, with its includes and without; a list call, each way.
  'src/handlers/enhancement/readonly/handleGetEnhancements.ts': [
    ['GetEnhancements'],
    ['GetEnhancements'],
    ['GetEnhancements'],
    ['GetEnhancements'],
  ],
  // One object, and a list call.
  'src/handlers/include/readonly/handleGetIncludesList.ts': [
    ['GetIncludesList'],
    ['GetIncludesList'],
  ],
  'src/handlers/include/readonly/handleGetMainPrograms.ts': [
    ['GetMainPrograms'],
  ],
  'src/handlers/package/high/handleGetPackage.ts': [['GetPackage']],
  // One object, and a list call.
  'src/handlers/package/readonly/handleGetPackageContents.ts': [
    ['GetPackageContents'],
    ['GetPackageContents'],
  ],
  'src/handlers/search/readonly/handleGetObjectsByType.ts': [
    ['GetObjectsByType'],
  ],
  // One object, and a list call.
  'src/handlers/search/readonly/handleGetObjectsList.ts': [
    ['GetObjectsList'],
    ['GetObjectsList'],
  ],
  'src/handlers/search/readonly/handleSearchObject.ts': [['SearchObject']],
  // One object, and a list call.
  'src/handlers/structure/readonly/handleGetStructuresList.ts': [
    ['GetStructuresList'],
    ['GetStructuresList'],
  ],
  // One object, and a list call.
  'src/handlers/system/high/handleGetPackageTree.ts': [
    ['GetPackageTree'],
    ['GetPackageTree'],
  ],
  'src/handlers/system/low/handleGetNodeStructure.ts': [
    ['GetNodeStructureLow'],
  ],
  'src/handlers/system/readonly/handleDescribeByList.ts': [['DescribeByList']],
  'src/handlers/system/readonly/handleGetAbapKeywordDocumentation.ts': [
    ['GetAbapKeywordDocumentation'],
  ],
  'src/handlers/system/readonly/handleGetAllTypes.ts': [['GetAdtTypes']],
  'src/handlers/system/readonly/handleGetInactiveObjects.ts': [
    ['GetInactiveObjects'],
  ],
  // One object, and a list call.
  'src/handlers/system/readonly/handleGetObjectInfo.ts': [
    ['GetObjectInfo'],
    ['GetObjectInfo'],
  ],
  'src/handlers/system/readonly/handleGetObjectOutline.ts': [
    ['GetObjectOutline'],
  ],
  // The empty structure's line (`writeEmpty`), and the tree.
  'src/handlers/system/readonly/handleGetObjectStructure.ts': [
    ['GetObjectStructure'],
    ['GetObjectStructure'],
  ],
  // The data read both data tools answer with (`DATA_ANSWERS`).
  'src/handlers/system/readonly/handleGetSqlQuery.ts': [
    ['GetSqlQuery', 'GetTableContents'],
  ],
  'src/handlers/system/readonly/handleGetTransaction.ts': [['GetTransaction']],
  // One object, and a list call.
  'src/handlers/system/readonly/handleGetWhereUsed.ts': [
    ['GetWhereUsed'],
    ['GetWhereUsed'],
  ],
  'src/handlers/system/readonly/handleRuntimeGetGatewayErrorLog.ts': [
    ['RuntimeGetGatewayErrorLog'],
  ],
  // Each of the five feeds, and a list call.
  'src/handlers/system/readonly/handleRuntimeListFeeds.ts': [
    ['RuntimeListFeeds'],
    ['RuntimeListFeeds'],
    ['RuntimeListFeeds'],
    ['RuntimeListFeeds'],
    ['RuntimeListFeeds'],
    ['RuntimeListFeeds'],
  ],
  'src/handlers/system/readonly/handleRuntimeListProfilerTraceFiles.ts': [
    ['RuntimeListProfilerTraceFiles'],
  ],
  'src/handlers/system/readonly/handleRuntimeListSystemMessages.ts': [
    ['RuntimeListSystemMessages'],
  ],
  'src/handlers/system/readonly/handleSearchSource.ts': [['SearchSource']],
  'src/handlers/transport/readonly/handleListTransports.ts': [
    ['ListTransports'],
  ],
  'src/handlers/transport/readonly/handleReadTransportActionLog.ts': [
    ['ReadTransportActionLog'],
  ],
  'src/handlers/transport/readonly/handleReadTransportObjects.ts': [
    ['ReadTransportObjects'],
  ],
};

/**
 * Every compact source that names a tool declaring `listing`, and the
 * compact tool it routes to that tool — or why it routes none (`null`).
 */
const COMPACT_SOURCES: Readonly<
  Record<string, { readonly tool: string } | { readonly none: string }>
> = {
  'compact-readonly-entries/src/handlers/handleHandlerSystem.ts': {
    tool: 'HandlerSystem',
  },
  'compact-readonly-entries/src/handlers/handleHandlerGet.ts': {
    tool: 'HandlerGet',
  },
  'compact-readonly-entries/src/handlers/compactReadRoutes.ts': {
    tool: 'HandlerGet',
  },
  'compact-readonly-entries/src/handlers/compactPartRoutes.ts': {
    tool: 'HandlerGet',
  },
  'compact-readonly-entries/src/handlers/handleHandlerGetData.ts': {
    tool: 'HandlerGetData',
  },
  'compact-readonly-entries/src/handlers/handleHandlerProfileList.ts': {
    tool: 'HandlerProfileList',
  },
  'compact-readonly-entries/src/handlers/handleHandlerDumpList.ts': {
    tool: 'HandlerDumpList',
  },
  'src/lib/compact/abapGit/definitions.ts': { tool: 'HandlerAbapGitGet' },
  'compact-readonly-entries/src/handlers/compactGetRefusals.ts': {
    none: "HandlerGet's refusals: they name the tools, they route nothing",
  },
  'compact-readonly-entries/src/group.ts': {
    none: 'the group: it names the data tools in its words alone',
  },
  'compact-readonly-entries/src/handlers/handleHandlerGetPartial.ts': {
    none: "an outline's views and index page: GetObjectOutline's answers that are no listing",
  },
  'compact-modify/src/handlers/compactConfirmWith.ts': {
    none: 'a confirmation read before a write: its answer is not the tool answer',
  },
  'src/lib/compact/compactSchemas.ts': {
    none: 'the compact schemas: they name the tools in their words alone',
  },
};

/**
 * A compact tool's route to a full tool whose terse answer is a listing:
 * the selectors of the route, the target's selectors the compact tool does
 * not take (its route fixes them), and — where it routes only some of the
 * target's modes — the values of one argument it routes.
 */
interface Route {
  readonly target: string;
  readonly prefix: readonly ArgumentSelector[];
  readonly drops?: readonly string[];
  /** The defaults the compact tool takes where they differ from its target's. */
  readonly defaults?: Readonly<Record<string, string>>;
  readonly only?: {
    readonly argument: string;
    readonly values: readonly string[];
  };
}

/** HandlerGet's `part`: a call that names none reads the source. */
const part = (value: string): ArgumentSelector => ({
  argument: 'part',
  equals: value,
  default: 'source',
});

const on = (argument: string, value: string): ArgumentSelector => ({
  argument,
  equals: value,
});

/** The compact tools whose routes reach a listing, and each route. */
const COMPACT_ROUTES: Readonly<Record<string, readonly Route[]>> = {
  HandlerSystem: [
    ['search_source', 'SearchSource'],
    ['search_object', 'SearchObject'],
    ['where_used', 'GetWhereUsed'],
    ['package_tree', 'GetPackageTree'],
    ['transports', 'ListTransports'],
    ['atc_findings', 'GetATCFindings'],
    ['atc_results', 'ListATCResults'],
    ['atc_result', 'GetATCResult'],
    ['keyword_documentation', 'GetAbapKeywordDocumentation'],
  ].map(([action = '', target = '']) => ({
    target,
    prefix: [on('action', action)],
  })),
  HandlerGet: [
    {
      target: 'ReadTransportObjects',
      prefix: [part('source'), on('object_type', 'TRANSPORT')],
    },
    {
      target: 'GetPackage',
      prefix: [part('metadata'), on('object_type', 'PACKAGE')],
    },
    {
      target: 'GetPackageContents',
      prefix: [part('contents'), on('object_type', 'PACKAGE')],
    },
    {
      target: 'GetMainPrograms',
      prefix: [part('main_programs'), on('object_type', 'INCLUDE')],
    },
    { target: 'GetNodeStructureLow', prefix: [part('node_structure')] },
    { target: 'GetObjectStructure', prefix: [part('object_structure')] },
  ],
  HandlerGetData: [{ target: 'GetSqlQuery', prefix: [] }],
  HandlerProfileList: [{ target: 'RuntimeListProfilerTraceFiles', prefix: [] }],
  HandlerDumpList: [
    {
      target: 'RuntimeListFeeds',
      prefix: [],
      drops: ['feed_types'],
      defaults: { feed_type: 'dumps' },
      only: {
        argument: 'feed_type',
        values: ['dumps', 'system_messages', 'gateway_errors'],
      },
    },
  ],
  HandlerAbapGitGet: [
    ['repos', 'ListAbapGitRepos'],
    ['external_repo', 'CheckAbapGitExternalRepo'],
    ['modified_objects', 'GetAbapGitModifiedObjects'],
    ['staging', 'GetAbapGitStaging'],
    ['error_log', 'GetAbapGitErrorLog'],
  ].map(([action = '', target = '']) => ({
    target,
    prefix: [on('action', action)],
  })),
  HandlerAbapGit: [
    { target: 'GetAbapGitBranchInfo', prefix: [on('action', 'branch_info')] },
  ],
};

/** The modes a compact tool carries by its routes: each target mode under its route. */
function routedModes(routes: readonly Route[]): ListingMode[] {
  return routes.flatMap((route) =>
    (listingOf(route.target)?.modes ?? []).flatMap((mode): ListingMode[] => {
      const only = route.only;
      if (
        only !== undefined &&
        !mode.when.some(
          (selector) =>
            selector.argument === only.argument &&
            'equals' in selector &&
            only.values.includes(String(selector.equals)),
        )
      ) {
        return [];
      }
      return [
        {
          when: [
            ...route.prefix,
            ...mode.when
              .filter(
                (selector) => !(route.drops ?? []).includes(selector.argument),
              )
              .map((selector): ArgumentSelector => {
                const own = route.defaults?.[selector.argument];
                return own !== undefined && 'equals' in selector
                  ? { ...selector, default: own }
                  : selector;
              }),
          ],
          listing: mode.listing,
        },
      ];
    }),
  );
}

/** Every entry of the full and the compact sets, over both transports, data tools included. */
function everyEntry(): ReadonlyMap<string, HandlerEntry> {
  const entries = new Map<string, HandlerEntry>();
  const context = noConnectionContext();
  for (const toolSet of [fullToolSet, compactToolSet]) {
    for (const transport of ['stdio', 'http'] as const) {
      for (const group of toolSet.groups(context, transport, {
        dataTools: true,
      })) {
        for (const entry of group.getHandlers()) {
          entries.set(entry.toolDefinition.name, entry);
        }
      }
    }
  }
  return entries;
}

const ENTRIES = everyEntry();

/**
 * The definitions a compact tool routes to that no set serves as a tool of
 * its own, and why: each must still declare its listing.
 */
const UNSERVED_WHY: Readonly<Record<string, string>> = {
  GetNodeStructureLow: "served only as HandlerGet's node_structure part",
};

/** The unserved definitions, from the read definitions a compact tool takes them from. */
const UNSERVED: ReadonlyMap<string, ToolDefinition> = new Map(
  Object.values(READ_DEFINITIONS)
    .filter((definition) => definition.name in UNSERVED_WHY)
    .map((definition): [string, ToolDefinition] => [
      definition.name,
      definition,
    ]),
);

/** A registered tool's listing, or `undefined`. */
function listingOf(name: string): ToolListing | undefined {
  return (ENTRIES.get(name)?.toolDefinition ?? UNSERVED.get(name))?.listing;
}

/** Every `.ts` source under `dir`, tests and type checks left out, relative to the root. */
function sourcesUnder(dir: string): string[] {
  const found: string[] = [];
  const walk = (relative: string): void => {
    for (const entry of readdirSync(path.join(ROOT, relative), {
      withFileTypes: true,
    })) {
      const child = `${relative}/${entry.name}`;
      if (entry.isDirectory()) {
        if (
          entry.name === '__tests__' ||
          entry.name === '__typechecks__' ||
          entry.name === 'node_modules'
        ) {
          continue;
        }
        walk(child);
      } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
        found.push(child);
      }
    }
  };
  walk(dir);
  return found;
}

/** Whether `text` holds `name` as a whole identifier: no letter, digit or `_` on either side. */
function namesWord(text: string, name: string): boolean {
  const isWordChar = (char: string | undefined): boolean =>
    char !== undefined &&
    ((char >= 'a' && char <= 'z') ||
      (char >= 'A' && char <= 'Z') ||
      (char >= '0' && char <= '9') ||
      char === '_');
  let from = text.indexOf(name);
  while (from >= 0) {
    const before = text[from - 1];
    const after = text[from + name.length];
    // `handleX` names X's handler: a preceding `handle` is part of the name.
    const handled = text.slice(from - 'handle'.length, from) === 'handle';
    if ((!isWordChar(before) || handled) && !isWordChar(after)) return true;
    from = text.indexOf(name, from + 1);
  }
  return false;
}

/** How many times `text` holds `part`. */
function occurrences(text: string, part: string): number {
  let count = 0;
  for (let at = text.indexOf(part); at >= 0; at = text.indexOf(part, at + 1)) {
    count += 1;
  }
  return count;
}

/** How many times `text` calls a listing writer: `writeListing(` or `writeEmpty(`. */
function writerCalls(text: string): number {
  return occurrences(text, 'writeListing(') + occurrences(text, 'writeEmpty(');
}

/** The tools declaring `listing` among `names`. */
function declaring(names: Iterable<string>): string[] {
  return [...names].filter((name) => listingOf(name) !== undefined).sort();
}

/** The compact tools' names: every tool of the compact set. */
function compactNames(): Set<string> {
  const names = new Set<string>();
  const context = noConnectionContext();
  for (const transport of ['stdio', 'http'] as const) {
    for (const group of compactToolSet.groups(context, transport, {
      dataTools: true,
    })) {
      for (const entry of group.getHandlers()) {
        names.add(entry.toolDefinition.name);
      }
    }
  }
  return names;
}

const COMPACT = compactNames();
const FULL = new Set([...ENTRIES.keys()].filter((name) => !COMPACT.has(name)));

describe('a tool declares listing exactly when its terse answer is a listing', () => {
  it('every call of the listing writer is named, site by site, with its tools', () => {
    const sites = Object.fromEntries(
      [
        ...sourcesUnder('src'),
        ...sourcesUnder('compact-readonly-entries/src'),
        ...sourcesUnder('compact-modify/src'),
      ]
        .filter((file) => file !== 'src/lib/detail/listing.ts')
        .map((file): [string, number] => [
          file,
          writerCalls(readFileSync(path.join(ROOT, file), 'utf8')),
        ])
        .filter(([, count]) => count > 0),
    );
    assert.deepEqual(
      sites,
      Object.fromEntries(
        Object.entries(WRITER_SITES).map(([file, tools]) => [
          file,
          tools.length,
        ]),
      ),
    );
  });

  it('the full tools declaring listing are exactly the writers’ tools', () => {
    const written = new Set(Object.values(WRITER_SITES).flat(2));
    for (const name of written) {
      assert.ok(
        ENTRIES.has(name) !== UNSERVED.has(name),
        `${name} is registered, or named unserved`,
      );
      assert.ok(listingOf(name) !== undefined, `${name} declares listing`);
    }
    assert.deepEqual(
      [...UNSERVED.keys()].sort(),
      Object.keys(UNSERVED_WHY).sort(),
    );
    assert.deepEqual(
      declaring(FULL),
      [...written].filter((name) => !UNSERVED.has(name)).sort(),
    );
  });

  it('every compact source naming a listing tool is named, with its compact tool', () => {
    const listingTools = [...declaring(FULL), ...UNSERVED.keys()];
    const naming = [
      ...sourcesUnder('compact-readonly-entries/src'),
      ...sourcesUnder('compact-modify/src'),
      ...sourcesUnder('src/lib/compact'),
    ]
      .filter((file) => {
        const text = readFileSync(path.join(ROOT, file), 'utf8');
        return listingTools.some((name) => namesWord(text, name));
      })
      .sort();
    assert.deepEqual(naming, Object.keys(COMPACT_SOURCES).sort());
    const routing = new Set(
      Object.values(COMPACT_SOURCES).flatMap((source) =>
        'tool' in source ? [source.tool] : [],
      ),
    );
    for (const tool of routing) {
      assert.ok(tool in COMPACT_ROUTES, `${tool} names its routes`);
    }
  });

  it('the compact tools declaring listing are exactly those that route to a listing', () => {
    assert.deepEqual(declaring(COMPACT), Object.keys(COMPACT_ROUTES).sort());
  });

  it("a compact tool carries each target's modes under its route, and no other", () => {
    for (const [tool, routes] of Object.entries(COMPACT_ROUTES)) {
      const compact = listingOf(tool);
      assert.ok(compact !== undefined, tool);
      const expected = routedModes(routes);
      assert.ok(expected.length > 0, `${tool} routes to a listing`);
      assert.equal(compact.modes.length, expected.length, tool);
      for (const mode of expected) {
        const carried = compact.modes.find(
          (own) =>
            own.listing === mode.listing &&
            JSON.stringify(own.when) === JSON.stringify(mode.when),
        );
        assert.ok(
          carried !== undefined,
          `${tool} carries ${JSON.stringify(mode.when)}`,
        );
      }
    }
  });

  it("HandlerGet's listing is every listing its route tables reach, under the part and type that route it", () => {
    const sourceTable: Readonly<
      Partial<Record<CompactObjectType, CompactRoute>>
    > = compactSourceEntries;
    const sourced = Object.fromEntries(
      COMPACT_OBJECT_TYPES.filter((member) => hasSourcePart(member)).map(
        (member) => [member, sourceTable[member]],
      ),
    );
    const tables: ReadonlyArray<
      [string, Readonly<Partial<Record<string, CompactRoute>>>]
    > = [
      ['source', sourced],
      ['metadata', compactMetadataRoutes],
      ['urls', compactUrlRoutes],
      ['contents', compactContentsRoutes],
      [
        'main_programs',
        {
          ...compactMainProgramsRoutes('onprem'),
          ...compactMainProgramsRoutes('cloud'),
        },
      ],
      [
        'draft',
        { ...compactDraftRoutes('onprem'), ...compactDraftRoutes('cloud') },
      ],
    ];
    const reached: ListingMode[] = [
      ...tables.flatMap(([name, table]) =>
        Object.entries(table).flatMap(([member, route]) =>
          (route?.toolDefinition.listing?.modes ?? []).map((mode) => ({
            when: [part(name), on('object_type', member), ...mode.when],
            listing: mode.listing,
          })),
        ),
      ),
      ...Object.entries(ADDRESS_ROUTES).flatMap(([name, route]) =>
        (route.toolDefinition.listing?.modes ?? []).map((mode) => ({
          when: [part(name), ...mode.when],
          listing: mode.listing,
        })),
      ),
    ];
    const listing = listingOf('HandlerGet');
    assert.ok(listing !== undefined);
    assert.ok(reached.length > 0);
    assert.equal(listing.modes.length, reached.length);
    for (const mode of reached) {
      assert.ok(
        listing.modes.some(
          (own) =>
            own.listing === mode.listing &&
            JSON.stringify(own.when) === JSON.stringify(mode.when),
        ),
        JSON.stringify(mode.when),
      );
    }
  });
});

/** Whether `value` holds a function anywhere. */
function holdsFunction(value: unknown): boolean {
  if (typeof value === 'function') return true;
  if (typeof value !== 'object' || value === null) return false;
  return Object.values(value).some(holdsFunction);
}

/** Every list of `lists`, at any depth. */
function everyList(lists: readonly ListingList[]): ListingList[] {
  return lists.flatMap((list) => [
    list,
    ...('lists' in list ? everyList(list.lists) : []),
    ...(list.kind === 'parts' ? everyList(list.listing.lists) : []),
    ...(list.kind === 'kinds'
      ? list.kinds.flatMap((kind) =>
          'lists' in kind
            ? everyList(kind.lists)
            : kind.written === 'part'
              ? everyList(kind.listing.lists)
              : [],
        )
      : []),
  ]);
}

describe('the listing is plain data', () => {
  const declared = [...ENTRIES.values()].flatMap((entry) => {
    const listing = entry.toolDefinition.listing;
    return listing === undefined
      ? []
      : [[entry.toolDefinition.name, listing] as const];
  });

  it('is equal after a JSON round trip and holds no function', () => {
    assert.ok(declared.length > 0);
    for (const [name, listing] of declared) {
      assert.equal(holdsFunction(listing), false, name);
      assert.deepEqual(JSON.parse(JSON.stringify(listing)), listing, name);
    }
  });

  it('states a recursive list as a repeat of the list it repeats', () => {
    const tree = listingOf('GetPackageTree');
    assert.ok(tree !== undefined);
    const [mode] = tree.modes;
    assert.ok(mode !== undefined);
    const lists = everyList(mode.listing.lists);
    const children = lists.find(
      (list) => list.list === 'children' && list.kind === 'rows',
    );
    assert.ok(children !== undefined && children.kind === 'rows');
    assert.deepEqual(
      children.lists.map((list) => [list.kind, list.list]),
      [['repeat', 'children']],
    );
    const repeat = children.lists[0];
    assert.ok(repeat?.kind === 'repeat');
    assert.equal(repeat.repeats, 'children');
  });
});

/** Whether no call satisfies both `a` and `b`: they differ on one argument. */
function exclusive(
  a: readonly ArgumentSelector[],
  b: readonly ArgumentSelector[],
): boolean {
  return a.some((one) =>
    b.some((other) => {
      if (one.argument !== other.argument) return false;
      if ('equals' in one && 'equals' in other) {
        return one.equals !== other.equals;
      }
      if ('given' in one && 'given' in other) return one.given !== other.given;
      if ('stated' in one && 'stated' in other) {
        return one.stated !== other.stated;
      }
      return false;
    }),
  );
}

describe("a call selects one mode at most: no two modes' selectors hold together", () => {
  for (const [name, entry] of [...ENTRIES, ...UNSERVED.entries()].map(
    ([key, value]): [string, ToolDefinition] => [
      key,
      'toolDefinition' in value ? value.toolDefinition : value,
    ],
  )) {
    const modes = entry.listing?.modes ?? [];
    if (modes.length < 2) continue;
    it(name, () => {
      modes.forEach((mode, i) => {
        modes.slice(i + 1).forEach((other) => {
          assert.ok(
            exclusive(mode.when, other.when),
            `${JSON.stringify(mode.when)} / ${JSON.stringify(other.when)}`,
          );
        });
      });
    });
  }
});

describe("RuntimeListFeeds' list call: each part by its feed's own listing", () => {
  it("a part of each feed kind, its listing that feed's single-call listing", () => {
    const modes = listingOf('RuntimeListFeeds')?.modes ?? [];
    const listCall = modes.find((mode) =>
      mode.when.some(
        (selector) =>
          selector.argument === 'feed_types' &&
          'stated' in selector &&
          selector.stated,
      ),
    );
    const [parts] = listCall?.listing.lists ?? [];
    assert.ok(parts?.kind === 'kinds');
    assert.equal(parts.discriminant, 'feed');
    const feeds = [
      'descriptors',
      'variants',
      'dumps',
      'system_messages',
      'gateway_errors',
    ];
    assert.deepEqual(
      parts.kinds.map((kind) => kind.value),
      feeds,
    );
    for (const kind of parts.kinds) {
      assert.ok(kind.written === 'part');
      assert.deepEqual(
        kind.heads.map((head) => head.label),
        ['feed', 'error'],
      );
      const single = modes.find((mode) =>
        mode.when.some(
          (selector) =>
            selector.argument === 'feed_type' &&
            'equals' in selector &&
            selector.equals === kind.value,
        ),
      );
      assert.deepEqual(kind.listing, single?.listing, kind.value);
    }
  });
});

describe('a rows list written at a depth is a tree', () => {
  for (const [tool, list] of [
    ['GetPackageTree', 'children'],
    ['GetObjectInfo', 'CHILDREN'],
  ] as const) {
    it(`${tool}: ${list}, below the root row, indented by depth`, () => {
      const [mode] = listingOf(tool)?.modes ?? [];
      assert.ok(mode !== undefined);
      const rows = mode.listing.lists.find((each) => each.list === list);
      assert.ok(rows !== undefined && rows.kind === 'rows');
      assert.equal(rows.tree, true);
    });
  }

  it('a list call part of GetPackageTree: its children below the root row', () => {
    const modes = listingOf('GetPackageTree')?.modes ?? [];
    const listCall = modes.find((mode) =>
      mode.when.some(
        (selector) =>
          'stated' in selector &&
          selector.argument === 'package_name' &&
          !selector.stated,
      ),
    );
    const parts = listCall?.listing.lists[0];
    assert.ok(parts?.kind === 'parts');
    const children = parts.listing.lists.find(
      (each) => each.list === 'children',
    );
    assert.ok(children?.kind === 'rows');
    assert.equal(children.tree, true);
  });

  it('a flat list stays flat', () => {
    const [mode] = listingOf('GetMainPrograms')?.modes ?? [];
    const rows = mode?.listing.lists[0];
    assert.ok(rows?.kind === 'rows');
    assert.equal(rows.tree, false);
  });
});

describe('the listing cannot be changed at run time', () => {
  it('a listing, its modes, selectors and lists are frozen', () => {
    for (const name of ['GetMainPrograms', 'HandlerSystem', 'GetPackageTree']) {
      const listing = listingOf(name);
      assert.ok(listing !== undefined);
      const [mode] = listing.modes;
      assert.ok(mode !== undefined);
      const [list] = mode.listing.lists;
      assert.ok(list !== undefined);
      for (const target of [
        listing,
        listing.modes,
        mode,
        mode.when,
        mode.listing,
        mode.listing.lists,
        list,
      ]) {
        assert.equal(Object.isFrozen(target), true, name);
      }
      assert.equal(
        Reflect.defineProperty(mode.listing, 'heads', { value: [] }),
        false,
      );
    }
  });

  it('a mutation attempt leaves what listedTool and a compact tool answer', () => {
    const definition = ENTRIES.get('SearchObject')?.toolDefinition;
    assert.ok(definition !== undefined);
    const before = JSON.stringify(listingOf('HandlerSystem'));
    const listed = listedTool(definition, 'onprem');
    assert.ok(listed.listed && listed.listing !== undefined);
    const [mode] = listed.listing.modes;
    assert.ok(mode !== undefined);
    assert.equal(Reflect.set(mode.listing.heads, 0, { label: 'x' }), false);
    assert.equal(Reflect.deleteProperty(mode.listing, 'lists'), false);
    assert.equal(JSON.stringify(listingOf('HandlerSystem')), before);
    assert.deepEqual(listedTool(definition, 'onprem'), listed);
  });
});

describe('listedTool carries listing', () => {
  for (const name of ['GetMainPrograms', 'HandlerSystem', 'GetObjectsList']) {
    it(`${name}, on no variant and on each`, () => {
      const entry = ENTRIES.get(name);
      assert.ok(entry !== undefined);
      const definition = entry.toolDefinition;
      assert.ok(definition.listing !== undefined);
      for (const environment of [undefined, 'onprem', 'cloud'] as const) {
        const listed = listedTool(definition, environment);
        assert.ok(listed.listed, `${name} on ${environment}`);
        assert.equal(listed.listing, definition.listing);
      }
    });
  }

  it('none for a tool that declares none', () => {
    const entry = ENTRIES.get('GetTransport');
    assert.ok(entry !== undefined);
    const listed = listedTool(entry.toolDefinition, 'onprem');
    assert.ok(listed.listed);
    assert.equal('listing' in listed, false);
  });
});

/**
 * The arguments of each recorded call that select a mode, by its case:
 * stated in full, defaults included. A case not named here is a call with
 * none (its tool's one mode, or the default of each selector).
 */
const CALLS: Readonly<Record<string, Readonly<Record<string, ArgumentValue>>>> =
  {
    'GetPackageContents one package, a subpackage @terse': {
      package_name: 'ZPKG',
      include_descriptions: false,
    },
    'GetPackageContents two packages, one refused @terse': {
      package_names: ['ZSUB', 'ZGONE'],
      include_descriptions: false,
    },
    'GetPackageContents one package, a subpackage, descriptions @terse': {
      package_name: 'ZPKG',
      include_descriptions: true,
    },
    'GetPackageContents two packages, one refused, descriptions @terse': {
      package_names: ['ZSUB', 'ZGONE'],
      include_descriptions: true,
    },
    'GetPackageContents a root SAP could not load @terse': {
      package_name: 'ZPKG',
    },
    'GetPackageContents a subpackage node SAP could not load @terse': {
      package_name: 'ZPKG',
    },
    'GetPackageContents two objects SAP listed without a name @terse': {
      package_name: 'ZPKG',
    },
    'GetPackageContents a subpackage SAP listed without a name @terse': {
      package_name: 'ZPKG',
    },
    'GetPackageTree one package, a subpackage @terse': {
      package_name: 'ZPKG',
      include_descriptions: false,
    },
    'GetPackageTree two packages, one refused @terse': {
      package_names: ['ZSUB', 'ZGONE'],
      include_descriptions: false,
    },
    'GetPackageTree one package, a subpackage, descriptions @terse': {
      package_name: 'ZPKG',
      include_descriptions: true,
    },
    'GetPackageTree two packages, one refused, descriptions @terse': {
      package_names: ['ZSUB', 'ZGONE'],
      include_descriptions: true,
    },
    'GetPackageTree a root SAP could not load @terse': {
      package_name: 'ZPKG',
    },
    'GetPackageTree a subpackage node SAP could not load @terse': {
      package_name: 'ZPKG',
    },
    'GetPackageTree a subpackage SAP listed without a name @terse': {
      package_name: 'ZPKG',
    },
    'GetObjectsList two parents, one refused @terse': {
      objects: ['ZPROG', 'ZGONE'],
    },
    'GetIncludesList two programs, one refused @terse': {
      objects: ['ZPROG', 'ZGONE'],
    },
    'GetStructuresList two structures, one refused @terse': {
      structure_names: ['ZSTR', 'ZGONE'],
    },
    'GetEnhancements a class with two enhancements @terse': {},
    'GetEnhancements two classes, one refused @terse': {
      objects: ['ZCL_A', 'ZCL_GONE'],
    },
    'GetEnhancements include_nested, the object holding only refused probes @terse':
      { include_nested: true },
    'GetWhereUsed two objects, one refused @terse': {
      objects: ['ZCL_X', 'ZCL_GONE'],
    },
    'RuntimeListFeeds descriptors through the handler @terse': {
      feed_type: 'descriptors',
    },
    'RuntimeListFeeds terse descriptors': { feed_type: 'descriptors' },
    'RuntimeListFeeds terse variants': { feed_type: 'variants' },
    'RuntimeListFeeds terse dumps': { feed_type: 'dumps' },
    'RuntimeListFeeds terse system_messages': { feed_type: 'system_messages' },
    'RuntimeListFeeds terse gateway_errors': { feed_type: 'gateway_errors' },
    'SearchSource rows at objects': { answer: 'objects' },
    'SearchSource rows at lines': { answer: 'lines' },
    'SearchSource rows at snippets': { answer: 'snippets' },
    'GetObjectsByType objects, a nameless one, two nodes not loaded, descriptions':
      { with_short_descriptions: true },
    'GetObjectsByType objects without descriptions': {
      with_short_descriptions: false,
    },
    'GetObjectsByType an empty level': { with_short_descriptions: true },
  };

/** A recorded call's argument, as far as a selector reads it. */
type ArgumentValue = string | boolean | readonly string[];

/** Whether `selector` holds for a call of `args`. */
function holds(
  selector: ArgumentSelector,
  args: Readonly<Record<string, ArgumentValue>>,
): boolean {
  const value = args[selector.argument];
  if ('equals' in selector) {
    return (value ?? selector.default) === selector.equals;
  }
  if ('given' in selector) return (value !== undefined) === selector.given;
  const stated =
    typeof value === 'string'
      ? value.trim() !== ''
      : Array.isArray(value)
        ? value.length > 0
        : false;
  return stated === selector.stated;
}

/** Every label a list of `lists` writes, at any depth. */
function labelsOf(lists: readonly ListingList[]): Set<string> {
  const labels = new Set<string>();
  for (const list of everyList(lists)) {
    if (list.kind === 'rows' || list.kind === 'node') {
      for (const label of list.heads) labels.add(label);
    } else if (list.kind === 'marks' || list.kind === 'whole-marks') {
      labels.add(list.mark);
    } else if (list.kind === 'parts') {
      for (const head of list.heads) labels.add(head.label);
      for (const head of list.listing.heads) labels.add(head.label);
    } else if (list.kind === 'sections' || list.kind === 'heads') {
      for (const head of list.heads) labels.add(head.label);
    } else if (list.kind === 'kinds') {
      for (const kind of list.kinds) {
        if (kind.written === 'mark') labels.add(kind.mark);
        if (kind.written === 'section') {
          for (const head of kind.heads) labels.add(head.label);
        }
        if (kind.written === 'part') {
          for (const head of kind.heads) labels.add(head.label);
          for (const head of kind.listing.heads) labels.add(head.label);
        }
      }
    }
  }
  return labels;
}

/** The label of a `#` line among `labels`: a label may hold a space (a mark). */
function labelOf(
  rest: string,
  labels: ReadonlySet<string>,
): string | undefined {
  return [...labels].find(
    (label) =>
      rest === label ||
      rest.startsWith(`${label} `) ||
      rest.startsWith(`${label}\t`),
  );
}

/**
 * Why `text` is not what `listing` writes, or `undefined` when it is: each
 * `#` line of a declared label — the listing's own heads only before its
 * lists —, each header (a line of column names of any of the tool's modes,
 * `columnNames`) exactly a declared list's columns in their order,
 * each row no wider than the list its header opened (else the widest
 * list without a header), an indented row only where a list is a tree.
 */
function mismatch(
  text: string,
  listing: TerseListing,
  columnNames: ReadonlySet<string>,
): string | undefined {
  const own = new Set(listing.heads.map((head) => head.label));
  const nested = labelsOf(listing.lists);
  const all = new Set([...own, ...nested]);
  const lists = everyList(listing.lists);
  const headers = new Map<string, number>();
  const names = new Set<string>();
  let headerless = listing.root?.length ?? 0;
  let open = false;
  let tree = listing.root !== undefined;
  for (const list of lists) {
    if (list.kind === 'rows' || list.kind === 'node') {
      const columns = list.columns.map((column) => column.name);
      headers.set(columns.join('\t'), columns.length);
      for (const name of columns) names.add(name);
      headerless = Math.max(headerless, columns.length);
      if (list.columnsFrom !== undefined) open = true;
      if (list.tree) tree = true;
    } else if (list.kind === 'kinds') {
      if (list.header !== undefined) {
        headers.set(list.header.join('\t'), list.header.length);
      }
      for (const kind of list.kinds) {
        if (kind.written === 'row') {
          headerless = Math.max(headerless, kind.columns.length);
        }
      }
    } else if (list.kind === 'bullets') {
      tree = true;
    } else if (list.kind === 'parts' && list.listing.root !== undefined) {
      // A part's tree: its root row, its nodes below it.
      headerless = Math.max(headerless, list.listing.root.length);
      tree = true;
    }
  }
  const titles = new Set(['', listing.title, listing.empty]);
  let body = false;
  let width: number | undefined;
  for (const line of text.split('\n')) {
    if (line.startsWith('# ')) {
      const label = labelOf(line.slice(2), all);
      if (label === undefined) return `undeclared head: ${line}`;
      if (body && !nested.has(label))
        return `the listing's own head among its lists: ${line}`;
      if (body) width = undefined;
      continue;
    }
    if (titles.has(line)) continue;
    body = true;
    // A row is indented by spaces, two per depth; a tab is its first, empty cell.
    let depth = 0;
    while (line[depth] === ' ') depth += 1;
    const cells = line.slice(depth);
    if (cells !== line && !tree)
      return `an indented row where no list is a tree: ${line}`;
    if (cells.startsWith('- ')) continue;
    if (open) continue;
    const declared = headers.get(cells);
    if (declared !== undefined) {
      width = declared;
      continue;
    }
    const parts = cells.split('\t');
    if (parts.length > 1 && parts.every((part) => columnNames.has(part))) {
      return `a header no list declares, or its columns out of order: ${line}`;
    }
    if (parts.length > (width ?? headerless)) {
      return `a row wider than its list: ${line}`;
    }
  }
  return undefined;
}

/** Every recorded terse answer: its case and its text, by the tool that wrote it. */
function recordedTerse(): Array<{ tool: string; label: string; text: string }> {
  const fixtures = path.join(ROOT, 'tests', 'fixtures', 'tools');
  const goldens: Record<string, { isError: boolean; parts: string[] }> =
    JSON.parse(readFileSync(path.join(fixtures, 'terse-goldens.json'), 'utf8'));
  const shipped: Record<string, { isError: boolean; text: string }> =
    JSON.parse(
      readFileSync(path.join(fixtures, 'shipped-readings.json'), 'utf8'),
    );
  const answers: Array<{ tool: string; label: string; text: string }> = [];
  for (const [label, answer] of Object.entries(goldens)) {
    if (label.endsWith(' @medium') || label.endsWith(' @full')) continue;
    if (answer.isError) continue;
    const tool = label.slice(0, label.indexOf(' '));
    for (const text of answer.parts) answers.push({ tool, label, text });
  }
  for (const [label, answer] of Object.entries(shipped)) {
    if (!label.endsWith(' @terse') || answer.isError) continue;
    answers.push({
      tool: label.slice(0, label.indexOf(' ')),
      label,
      text: answer.text,
    });
  }
  return answers;
}

describe('a recorded terse answer is what the mode its call selects writes', () => {
  const answers = recordedTerse().filter(
    (answer) => listingOf(answer.tool) !== undefined,
  );

  it('there are recorded answers to read, every named call among them', () => {
    assert.ok(answers.length > 0);
    const recorded = new Set(answers.map((answer) => answer.label));
    for (const label of Object.keys(CALLS)) {
      assert.ok(recorded.has(label), label);
    }
  });

  for (const { tool, label, text } of answers) {
    it(label, () => {
      const listing = listingOf(tool);
      assert.ok(listing !== undefined);
      const args = CALLS[label] ?? {};
      const selected = listing.modes.filter((mode) =>
        mode.when.every((selector) => holds(selector, args)),
      );
      assert.equal(selected.length, 1, `${label}: one mode selected`);
      const [mode] = selected;
      assert.ok(mode !== undefined);
      const columnNames = new Set(
        listing.modes.flatMap((each) =>
          everyList(each.listing.lists).flatMap((list) =>
            list.kind === 'rows' || list.kind === 'node'
              ? list.columns.map((column) => column.name)
              : [],
          ),
        ),
      );
      assert.equal(mismatch(text, mode.listing, columnNames), undefined, label);
    });
  }
});
