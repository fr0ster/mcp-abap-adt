/**
 * A tool's `listing` (#465): what its terse answer writes, declared as plain
 * data from the schemas and head shapes its writer is given.
 *
 * - completeness: every source file that writes a listing (`writeListing(`)
 *   is named below with the tools whose terse answer it writes, and those
 *   tools — and only those — declare `listing`; every compact source that
 *   names such a tool is named with the compact tool that routes to it, and
 *   that compact tool carries the target's listing, mode for mode;
 * - match: every recorded terse answer of such a tool (the terse goldens
 *   and the shipped readings) is written with the declared heads, headers,
 *   marks and columns of one of its modes;
 * - the data is plain: equal after a JSON round trip, no function anywhere,
 *   a recursive list stated as a `repeat`;
 * - `listedTool` carries `listing`, on every variant.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { compactToolSet } from '../../../../compact/src/launcher';
import type {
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
 * Every source file that calls the listing writer, and the tools whose terse
 * answer it writes. A new writer site fails the test until it is named here.
 */
const WRITERS: Readonly<Record<string, readonly string[]>> = {
  'src/lib/abapGit/formats.ts': [
    'ListAbapGitRepos',
    'CheckAbapGitExternalRepo',
    'GetAbapGitBranchInfo',
    'GetAbapGitModifiedObjects',
    'GetAbapGitStaging',
    'GetAbapGitErrorLog',
  ],
  'src/lib/strategies/atcFindings.ts': ['GetATCFindings', 'GetATCResult'],
  'src/lib/strategies/functionGroupChildren.ts': [
    'ListFunctionModules',
    'ListFunctionGroupIncludes',
  ],
  'src/handlers/atc/high/handleListATCResults.ts': ['ListATCResults'],
  'src/handlers/common/readonly/handleGetObjectVersions.ts': [
    'GetObjectVersions',
  ],
  'src/handlers/enhancement/readonly/handleGetEnhancements.ts': [
    'GetEnhancements',
  ],
  'src/handlers/include/readonly/handleGetIncludesList.ts': ['GetIncludesList'],
  'src/handlers/include/readonly/handleGetMainPrograms.ts': ['GetMainPrograms'],
  'src/handlers/package/high/handleGetPackage.ts': ['GetPackage'],
  'src/handlers/package/readonly/handleGetPackageContents.ts': [
    'GetPackageContents',
  ],
  'src/handlers/search/readonly/handleGetObjectsByType.ts': [
    'GetObjectsByType',
  ],
  'src/handlers/search/readonly/handleGetObjectsList.ts': ['GetObjectsList'],
  'src/handlers/search/readonly/handleSearchObject.ts': ['SearchObject'],
  'src/handlers/structure/readonly/handleGetStructuresList.ts': [
    'GetStructuresList',
  ],
  'src/handlers/system/high/handleGetPackageTree.ts': ['GetPackageTree'],
  'src/handlers/system/low/handleGetNodeStructure.ts': ['GetNodeStructureLow'],
  'src/handlers/system/readonly/handleDescribeByList.ts': ['DescribeByList'],
  'src/handlers/system/readonly/handleGetAbapKeywordDocumentation.ts': [
    'GetAbapKeywordDocumentation',
  ],
  'src/handlers/system/readonly/handleGetAllTypes.ts': ['GetAdtTypes'],
  'src/handlers/system/readonly/handleGetInactiveObjects.ts': [
    'GetInactiveObjects',
  ],
  'src/handlers/system/readonly/handleGetObjectInfo.ts': ['GetObjectInfo'],
  'src/handlers/system/readonly/handleGetObjectOutline.ts': [
    'GetObjectOutline',
  ],
  'src/handlers/system/readonly/handleGetObjectStructure.ts': [
    'GetObjectStructure',
  ],
  // The data read both data tools answer with (`DATA_ANSWERS`).
  'src/handlers/system/readonly/handleGetSqlQuery.ts': [
    'GetSqlQuery',
    'GetTableContents',
  ],
  'src/handlers/system/readonly/handleGetTransaction.ts': ['GetTransaction'],
  'src/handlers/system/readonly/handleGetWhereUsed.ts': ['GetWhereUsed'],
  'src/handlers/system/readonly/handleRuntimeGetGatewayErrorLog.ts': [
    'RuntimeGetGatewayErrorLog',
  ],
  'src/handlers/system/readonly/handleRuntimeListFeeds.ts': [
    'RuntimeListFeeds',
  ],
  'src/handlers/system/readonly/handleRuntimeListProfilerTraceFiles.ts': [
    'RuntimeListProfilerTraceFiles',
  ],
  'src/handlers/system/readonly/handleRuntimeListSystemMessages.ts': [
    'RuntimeListSystemMessages',
  ],
  'src/handlers/system/readonly/handleSearchSource.ts': ['SearchSource'],
  'src/handlers/transport/readonly/handleListTransports.ts': ['ListTransports'],
  'src/handlers/transport/readonly/handleReadTransportActionLog.ts': [
    'ReadTransportActionLog',
  ],
  'src/handlers/transport/readonly/handleReadTransportObjects.ts': [
    'ReadTransportObjects',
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

/** The compact tools whose routes reach a listing, and the full tools they reach. */
const COMPACT_TARGETS: Readonly<Record<string, readonly string[]>> = {
  HandlerSystem: [
    'SearchSource',
    'SearchObject',
    'GetWhereUsed',
    'GetPackageTree',
    'ListTransports',
    'GetATCFindings',
    'ListATCResults',
    'GetATCResult',
    'GetAbapKeywordDocumentation',
  ],
  HandlerGet: [
    'ReadTransportObjects',
    'GetPackage',
    'GetPackageContents',
    'GetMainPrograms',
    'GetNodeStructureLow',
    'GetObjectStructure',
  ],
  HandlerGetData: ['GetSqlQuery'],
  HandlerProfileList: ['RuntimeListProfilerTraceFiles'],
  HandlerDumpList: ['RuntimeListFeeds'],
  HandlerAbapGitGet: [
    'ListAbapGitRepos',
    'CheckAbapGitExternalRepo',
    'GetAbapGitModifiedObjects',
    'GetAbapGitStaging',
    'GetAbapGitErrorLog',
  ],
  HandlerAbapGit: ['GetAbapGitBranchInfo'],
};

/**
 * The compact tools that answer one mode of their target only, and why:
 * every other compact tool carries every mode of each target.
 */
const ONE_MODE: Readonly<Record<string, string>> = {
  HandlerDumpList: 'one page of one feed: the listing of one feed alone',
};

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
  it('every source file that writes a listing is named, with its tools', () => {
    const writers = [
      ...sourcesUnder('src'),
      ...sourcesUnder('compact-readonly-entries/src'),
      ...sourcesUnder('compact-modify/src'),
    ]
      .filter((file) => file !== 'src/lib/detail/listing.ts')
      .filter((file) =>
        readFileSync(path.join(ROOT, file), 'utf8').includes('writeListing('),
      )
      .sort();
    const named = Object.keys(WRITERS)
      .filter((file) => (WRITERS[file] ?? []).length > 0)
      .sort();
    assert.deepEqual(writers, named);
  });

  it('the full tools declaring listing are exactly the writers’ tools', () => {
    const written = new Set(Object.values(WRITERS).flat());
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
      assert.ok(tool in COMPACT_TARGETS, `${tool} names its targets`);
    }
  });

  it('the compact tools declaring listing are exactly those that route to a listing', () => {
    assert.deepEqual(declaring(COMPACT), Object.keys(COMPACT_TARGETS).sort());
  });

  it("a compact tool carries each target's listing, mode for mode", () => {
    for (const [tool, targets] of Object.entries(COMPACT_TARGETS)) {
      const compact = listingOf(tool);
      assert.ok(compact !== undefined, tool);
      const carried = compact.modes.map((mode) => mode.listing);
      assert.ok(carried.length > 0, `${tool} carries a listing`);
      // Every mode of the compact tool is a target's, and every target's
      // mode is carried.
      const targetModes = targets.flatMap(
        (target) => listingOf(target)?.modes ?? [],
      );
      for (const listing of carried) {
        assert.ok(
          targetModes.some((mode) => mode.listing === listing),
          `${tool}: a mode is none of its targets'`,
        );
      }
      for (const target of targets) {
        const modes = listingOf(target)?.modes ?? [];
        assert.ok(modes.length > 0, `${target} declares listing`);
        for (const mode of modes) {
          const routed: ListingMode | undefined = compact.modes.find(
            (own) => own.listing === mode.listing,
          );
          // A tool of one mode takes none of its target's selectors.
          if (tool in ONE_MODE) continue;
          assert.ok(routed !== undefined, `${tool} carries ${target}`);
          // The target's own selectors follow the compact tool's route.
          assert.deepEqual(
            routed.when.slice(routed.when.length - mode.when.length),
            mode.when,
            `${tool} → ${target}`,
          );
        }
      }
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
    ...(list.kind === 'kinds'
      ? list.kinds.flatMap((kind) =>
          'lists' in kind ? everyList(kind.lists) : [],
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
    const children = parts.lists.find((each) => each.list === 'children');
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

/** What one mode's listing admits in a written text. */
interface Admitted {
  readonly labels: ReadonlySet<string>;
  readonly headers: ReadonlySet<string>;
  /** The most cells a row of the mode may have; 0 when it writes no row. */
  readonly widest: number;
  readonly openColumns: boolean;
  readonly bullets: boolean;
  readonly titles: ReadonlySet<string>;
}

/** What `listing` admits: its labels, its headers, its widest row. */
function admitted(listing: TerseListing): Admitted {
  const labels = new Set(listing.heads.map((head) => head.label));
  const headers = new Set<string>();
  const titles = new Set<string>(['']);
  if (listing.title !== undefined) titles.add(listing.title);
  if (listing.empty !== undefined) titles.add(listing.empty);
  let widest = listing.root?.length ?? 0;
  let openColumns = false;
  let bullets = false;
  for (const list of everyList(listing.lists)) {
    switch (list.kind) {
      case 'rows':
      case 'node':
        for (const label of list.heads) labels.add(label);
        headers.add(list.columns.map((column) => column.name).join('\t'));
        widest = Math.max(widest, list.columns.length);
        if (list.columnsFrom !== undefined) openColumns = true;
        break;
      case 'marks':
      case 'whole-marks':
        labels.add(list.mark);
        break;
      case 'sections':
      case 'parts':
        for (const head of list.heads) labels.add(head.label);
        break;
      case 'kinds':
        if (list.header !== undefined) headers.add(list.header.join('\t'));
        for (const kind of list.kinds) {
          if (kind.written === 'mark') labels.add(kind.mark);
          if (kind.written === 'row') {
            widest = Math.max(widest, kind.columns.length);
          }
        }
        break;
      case 'bullets':
        bullets = true;
        break;
      default:
        break;
    }
  }
  return { labels, headers, widest, openColumns, bullets, titles };
}

/** Why `text` is not written by `listing`, or `undefined` when it is. */
function mismatch(text: string, listing: TerseListing): string | undefined {
  const allowed = admitted(listing);
  for (const line of text.split('\n')) {
    if (line.startsWith('# ')) {
      // A label may hold a space (a mark): the line is one declared label,
      // alone or before its value.
      const rest = line.slice(2);
      const declared = [...allowed.labels].some(
        (label) =>
          rest === label ||
          rest.startsWith(`${label} `) ||
          rest.startsWith(`${label}\t`),
      );
      if (!declared) return `undeclared head: ${rest}`;
      continue;
    }
    if (allowed.titles.has(line)) continue;
    const body = line.trimStart();
    if (body.startsWith('- ')) {
      if (!allowed.bullets) return `undeclared bullet: ${line}`;
      continue;
    }
    if (allowed.headers.has(body) || allowed.openColumns) continue;
    const cells = body.split('\t').length;
    if (cells > allowed.widest) return `row wider than declared: ${line}`;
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

describe('a recorded terse answer is written with its declared listing', () => {
  const answers = recordedTerse().filter(
    (answer) => listingOf(answer.tool) !== undefined,
  );

  it('there are recorded answers to read', () => {
    assert.ok(answers.length > 0);
  });

  for (const { tool, label, text } of answers) {
    it(label, () => {
      const listing = listingOf(tool);
      assert.ok(listing !== undefined);
      const reasons = listing.modes.map((mode) => mismatch(text, mode.listing));
      assert.ok(
        reasons.some((reason) => reason === undefined),
        `${label}: ${reasons.join('; ')}`,
      );
    });
  }
});
