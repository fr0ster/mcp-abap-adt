/**
 * Compact's texts are its own (compact regroup, task 8): a compact text
 * edited in its table (`src/lib/compact/fieldTexts.ts`) changes the compact
 * `tools/list` and leaves core's bytes as they were recorded
 * (`tests/fixtures/tools/core-tools-list/`, the T1 guard's fixtures).
 *
 * Every text of the table is marked before any module reads it
 * (`markCompactTexts`, imported first); then every core start must list
 * exactly what was recorded, the compact starts must show every mark, and
 * every compact text carries one: none is read from core, but in the tools
 * both families serve alike, whose texts are core's. No module outside
 * compact imports the table.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import * as ts from 'typescript';
import type { ToolSets } from '../../../lib/toolSet';
import type { AdtStandIn } from '../../helpers/adtStandIn';
import type { Digested, Frozen, Transport } from '../../helpers/listedTools';
import { MARKS } from '../../helpers/markCompactTexts';
import { repositoryRoot } from '../../helpers/repoRoot';

/** What the tests load once the table is marked: nothing reads it before. */
interface Loaded {
  readonly core: ToolSets;
  readonly compact: ToolSets;
  readonly reset: () => void;
  readonly listed: typeof import('../../helpers/listedTools').listed;
  readonly recordOf: typeof import('../../helpers/listedTools').recordOf;
  readonly firstDifference: typeof import('../../helpers/listedTools').firstDifference;
  /** The tools both families serve alike: their texts are core's. */
  readonly servedAlike: readonly string[];
  /** The texts of every narrowed definition a deny list can leave a compact tool. */
  readonly narrowedTexts: () => string[];
  /** The texts a moved group's contract (`MOVED_CONTRACTS`) renders, over its open-action subsets: every `common.contract` word it uses. */
  readonly contractRendered: readonly string[];
  /** The texts of the definitions HandlerRead routes through (`READ_ROUTES`). */
  readonly readRouteTexts: readonly string[];
}

const TRANSPORTS: readonly Transport[] = ['stdio', 'http'];
const PROFILES = ['full', 'tiny', 'analysis', 'development', 'support'];
const SETS = ['ro', 'rw'] as const;
const KINDS = ['onprem', 'cloud'] as const;

const ROOT = repositoryRoot(__dirname);
const DIRECTORY = path.join(
  ROOT,
  'tests',
  'fixtures',
  'tools',
  'core-tools-list',
);

let standIn: AdtStandIn;
let loaded: Loaded;
const savedEnv = { ...process.env };

before(async () => {
  // Loaded only now: `MARKS` (imported above) marked the table first.
  const { adtStandIn } = await import('../../helpers/adtStandIn.js');
  const tools = await import('../../helpers/listedTools.js');
  const sets = await import('../../../lib/toolSet.js');
  const { resetProcessLatchForTests } = await import(
    '../../../lib/activeTools.js'
  );
  const modify = await import('@mcp-abap-adt/compact-modify');
  const readOnly = await import('@mcp-abap-adt/compact-readonly-entries');
  const resources = await import('../../../lib/resources/group.js');
  const guides = await import('../../../lib/resources/guideTools.js');
  const scripts = await import('../../../lib/resources/scriptTools.js');
  const { NARROWINGS } = await import('../../../lib/access/narrowing.js');
  const z = await import('zod');
  const { MOVED_CONTRACTS } = await import('../../helpers/compactGroups.js');
  const contractRendered: string[] = [];
  for (const moved of MOVED_CONTRACTS.values()) {
    const all = moved.contract.actions;
    const opens = [
      all,
      ...all.map((one) => [one]),
      ...all.map((one) => all.filter((other) => other !== one)),
    ];
    for (const open of opens) {
      textsIn(z.toJSONSchema(moved.schemaOf(open)), contractRendered);
    }
  }
  // HandlerRead's routes: tools no more, their definitions still built for
  // HandlerRead to route through (`handleHandlerRead`), each with its words
  // (26.6.0), as HandlerWrite's (`WRITE_ROUTES`).
  const readRouteTexts: string[] = [];
  for (const route of READ_ROUTES) {
    const { TOOL_DEFINITION: definition } = await import(
      `../../../../compact-readonly-entries/src/handlers/handle${route}.js`
    );
    for (const each of [
      definition,
      definition.variants?.onprem,
      definition.variants?.cloud,
    ]) {
      if (each === undefined) continue;
      readRouteTexts.push(each.description);
      textsIn(z.toJSONSchema(each.inputSchema), readRouteTexts);
    }
  }
  loaded = {
    contractRendered,
    readRouteTexts,
    core: sets.coreToolSets,
    compact: sets.compactToolSetsOf({
      readOnly: readOnly.compactReadOnlyEntries,
      data: readOnly.compactDataEntries,
      modify: modify.compactModifyEntries,
      run: modify.compactRunEntries,
    }),
    reset: resetProcessLatchForTests,
    listed: tools.listed,
    recordOf: tools.recordOf,
    firstDifference: tools.firstDifference,
    narrowedTexts: () => {
      const texts: string[] = [];
      for (const narrowing of NARROWINGS.values()) {
        for (const variant of KINDS) {
          const values = narrowing.values(variant);
          const lefts = [
            values,
            ...values.map((value) => [value]),
            ...values.map((value) => values.filter((other) => other !== value)),
          ];
          const actions = narrowing.actions ?? [];
          for (const left of lefts) {
            for (const kept of [undefined, ...actions.map((one) => [one])]) {
              for (const unnamed of [false, true]) {
                const definition = narrowing.definition(
                  variant,
                  left,
                  undefined,
                  kept,
                  unnamed,
                );
                texts.push(definition.description);
                textsIn(z.toJSONSchema(definition.inputSchema), texts);
              }
            }
          }
        }
      }
      return texts;
    },
    servedAlike: [
      resources.READ_RESOURCE,
      resources.WRITE_RESOURCE,
      resources.LIST_RESOURCES,
      resources.DISCARD_RESOURCE,
      resources.WRITE_SCRIPT,
      guides.FIND_GUIDE,
      guides.READ_GUIDE,
      guides.FIND_TOOL,
      scripts.FIND_SCRIPT,
    ],
  };
  standIn = await adtStandIn();
});
after(async () => {
  await standIn.close();
  process.env = { ...savedEnv };
});
beforeEach(() => {
  loaded?.reset();
  for (const name of Object.keys(process.env)) {
    if (name.startsWith('SAP_') || name.startsWith('MCP_')) {
      delete process.env[name];
    }
  }
});

/** Every text a listed value holds: a description, at any depth. */
function textsIn(value: unknown, into: string[]): void {
  if (typeof value !== 'object' || value === null) return;
  for (const key of Object.keys(value)) {
    const member: unknown = Reflect.get(value, key);
    if (key === 'description' && typeof member === 'string') into.push(member);
    else textsIn(member, into);
  }
}

/** Every text of `value` with where it sits: a description, at any depth. */
function placedTextsIn(
  value: unknown,
  at: string,
  into: Array<readonly [string, string]>,
): void {
  if (typeof value !== 'object' || value === null) return;
  for (const key of Object.keys(value)) {
    const member: unknown = Reflect.get(value, key);
    if (key === 'description' && typeof member === 'string') {
      into.push([at, member]);
    } else placedTextsIn(member, `${at}.${key}`, into);
  }
}

/** Each text of `tool` with where it sits: its description and its schema's. */
function placedTextsOf(tool: Frozen): Array<readonly [string, string]> {
  const texts: Array<readonly [string, string]> = [];
  if (tool.description !== undefined) {
    texts.push([`${tool.name} description`, tool.description]);
  }
  placedTextsIn(tool.inputSchema, tool.name, texts);
  return texts;
}

/** The texts of `tools`: each tool's description and its schema's. */
function textsOf(tools: readonly Frozen[]): string[] {
  const texts: string[] = [];
  for (const tool of tools) {
    if (tool.description !== undefined) texts.push(tool.description);
    textsIn(tool.inputSchema, texts);
  }
  return texts;
}

/**
 * HandlerWrite's routes: tools no more, their definitions still built for
 * HandlerWrite to route through (`handleHandlerWrite`), each with its words.
 */
const WRITE_ROUTES = [
  'HandlerActivate',
  'HandlerCreate',
  'HandlerDelete',
  'HandlerDeletionCheck',
  'HandlerLock',
  'HandlerServiceBindingListTypes',
  'HandlerServiceBindingValidate',
  'HandlerUpdate',
  'HandlerUpdatePartial',
  'HandlerValidate',
];

/** HandlerRead's routes: tools no more, whose definitions HandlerRead routes through. */
const READ_ROUTES = [
  'HandlerGet',
  'HandlerGetPartial',
  'HandlerVersionHistory',
] as const;

/** The routes' message fields, declared once for the create and update routes. */
const ROUTE_FIELDS = [
  'FIELD_TEXTS.common.msgtext',
  'FIELD_TEXTS.common.self_explanatory',
  // The lock and deletion-check routes' object_name (lifecycleObjectSchema).
  'FIELD_TEXTS.common.object_name',
  // HandlerRead's routes' words built only where a deny list narrows the
  // route's own definition (no part named, no folder part, no type with a
  // source, no class among the version kinds, no element read): HandlerRead
  // is narrowed by its own contract, so no compact start shows them (26.6.0).
  'FIELD_TEXTS.HandlerGet.part_allowed',
  'FIELD_TEXTS.HandlerGet.part_folder',
  'FIELD_TEXTS.HandlerGet.part_absent_source',
  'FIELD_TEXTS.HandlerGetPartial.name_bare',
  'FIELD_TEXTS.HandlerVersionHistoryActions.kind_includes',
];

/** Whether the mark at `where` is a word of a route alone (`WRITE_ROUTES`). */
function routeOwn(where: string): boolean {
  if (ROUTE_FIELDS.includes(where)) return true;
  const [table, tool] = where.split('.');
  return (
    table !== undefined &&
    [
      'FIELD_TEXTS',
      'OBJECT_TYPE_TEXTS',
      'PURPOSE_TEXTS',
      'ROUTED_PURPOSE_TEXTS',
    ].includes(table) &&
    tool !== undefined &&
    WRITE_ROUTES.includes(tool)
  );
}

describe('a compact text edited in its table moves compact, never core', () => {
  it('the table is marked before any module read it', () => {
    assert.ok(MARKS.size > 100, `${MARKS.size} texts marked`);
  });

  for (const profile of PROFILES) {
    for (const set of SETS) {
      for (const kind of KINDS) {
        for (const transport of TRANSPORTS) {
          const where = `${profile} ${set} ${kind} ${transport}`;
          it(`core ${where} lists what was recorded`, async () => {
            const now = await loaded.listed(
              loaded.core,
              transport,
              kind,
              set,
              profile,
              standIn.url,
            );
            assert.ok(
              now.length > 0,
              'a start that lists nothing proves nothing',
            );
            assert.equal(
              textsOf(now).some((text) => text.includes('⟦')),
              false,
              `${where}: core shows a compact text`,
            );
            const was: Digested = JSON.parse(
              fs.readFileSync(
                path.join(
                  DIRECTORY,
                  `${profile}-${set}-${kind}-${transport}.json`,
                ),
                'utf8',
              ),
            );
            assert.equal(
              loaded.firstDifference(loaded.recordOf(now), was),
              undefined,
              `${where}: core's tools/list moved with a compact text`,
            );
          });
        }
      }
    }
  }

  it('the compact starts show every marked text', async () => {
    const shown: string[] = [];
    for (const profile of PROFILES)
      for (const set of SETS) {
        for (const kind of KINDS) {
          for (const transport of TRANSPORTS) {
            const now = await loaded.listed(
              loaded.compact,
              transport,
              kind,
              set,
              profile,
              standIn.url,
            );
            shown.push(...textsOf(now));
          }
        }
      }
    // Pushed one by one: the narrowed texts outgrow a spread's arguments.
    for (const text of loaded.narrowedTexts()) shown.push(text);
    // The shared contract's words (spec §12, T12a) are shown once the groups
    // that take them move (T13–T22): a word no moved contract renders for
    // any of its open-action subsets is left out; every word one renders is
    // held here (and by the contract test).
    const notYetUsed = (where: string, token: string) =>
      where.startsWith('FIELD_TEXTS.common.contract.') &&
      !loaded.contractRendered.some((text) => text.includes(token));
    const missing = [...MARKS].filter(
      ([where, token]) =>
        !notYetUsed(where, token) &&
        !routeOwn(where) &&
        !loaded.readRouteTexts.some((text) => text.includes(token)) &&
        !shown.some((text) => text.includes(token)),
    );
    assert.deepStrictEqual(
      missing.map(([where]) => where),
      [],
      'a text of the table no compact tool shows',
    );
  });

  it('every compact text carries a mark, but in the tools served alike', async () => {
    const unmarked = new Set<string>();
    for (const set of SETS) {
      for (const kind of KINDS) {
        for (const transport of TRANSPORTS) {
          const now = await loaded.listed(
            loaded.compact,
            transport,
            kind,
            set,
            'full',
            standIn.url,
          );
          for (const tool of now) {
            if (loaded.servedAlike.includes(tool.name)) continue;
            for (const [where, text] of placedTextsOf(tool)) {
              if (!text.includes('⟦')) unmarked.add(where);
            }
          }
        }
      }
    }
    assert.deepStrictEqual(
      [...unmarked],
      [],
      'a compact text that is not read from its table',
    );
  });

  it("the tools served alike serve core's texts", async () => {
    for (const kind of KINDS) {
      const listings = await Promise.all(
        [loaded.core, loaded.compact].map((family) =>
          loaded.listed(family, 'stdio', kind, 'rw', 'full', standIn.url),
        ),
      );
      const [core, compact] = listings.map((tools) =>
        tools
          .filter((tool) => loaded.servedAlike.includes(tool.name))
          .sort((one, other) => one.name.localeCompare(other.name)),
      );
      assert.deepStrictEqual(
        compact?.map((tool) => tool.name),
        [...loaded.servedAlike].sort(),
        `${kind}: compact serves every tool served alike`,
      );
      assert.deepStrictEqual(
        compact?.map(placedTextsOf),
        core?.map(placedTextsOf),
        `${kind}: a tool served alike says what core says`,
      );
    }
  });
});

describe('no module outside compact imports its table', () => {
  /** The source trees, each a directory of the repository. */
  const TREES = [
    'src',
    'server',
    'server-runtime',
    'http',
    'compact',
    'compact-http',
    'compact-readonly-entries',
    'compact-modify',
    'background-runs-memory',
    'script-runs',
    'guides',
    'script-library',
    'responsible-rules',
  ];
  /** The places that may read it: compact's own modules and packages. */
  const OWNERS = [
    path.join('src', 'lib', 'compact') + path.sep,
    `compact-readonly-entries${path.sep}`,
    `compact-modify${path.sep}`,
  ];
  /** The table's names, as an importer names them. */
  const NAMES = [
    'FIELD_TEXTS',
    'PURPOSE_TEXTS',
    'ROUTED_PURPOSE_TEXTS',
    'OBJECT_TYPE_TEXTS',
    'SCRIPT_NOTE_TEXTS',
    'objectTypeText',
  ];
  /** The modules that hand the table out: compact's package, and its index by repository path. */
  const HOLDERS = ['compact-shared', path.join('src', 'lib', 'compact')];

  /** What `file` reads of other modules: each specifier, with the names it binds (`*`: all of them). */
  function readsOf(
    file: string,
    text: string,
  ): Array<{ specifier: string; names: readonly string[] }> {
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
    const reads: Array<{ specifier: string; names: readonly string[] }> = [];
    const visit = (node: ts.Node): void => {
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier !== undefined &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const names: string[] = [];
        if (ts.isImportDeclaration(node)) {
          const bindings = node.importClause?.namedBindings;
          if (node.importClause?.name !== undefined) names.push('*');
          if (bindings !== undefined && ts.isNamespaceImport(bindings)) {
            names.push('*');
          } else if (bindings !== undefined) {
            for (const element of bindings.elements) {
              names.push((element.propertyName ?? element.name).text);
            }
          }
        } else if (
          node.exportClause === undefined ||
          ts.isNamespaceExport(node.exportClause)
        ) {
          names.push('*');
        } else {
          for (const element of node.exportClause.elements) {
            names.push((element.propertyName ?? element.name).text);
          }
        }
        reads.push({ specifier: node.moduleSpecifier.text, names });
      }
      if (ts.isCallExpression(node)) {
        const [first] = node.arguments;
        const loads =
          node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(node.expression) &&
            node.expression.text === 'require');
        if (loads && first !== undefined && ts.isStringLiteralLike(first)) {
          reads.push({ specifier: first.text, names: ['*'] });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    return reads;
  }

  /**
   * The module `specifier` names from `file` (a repository path): a
   * relative one resolved, its `.js` and `/index` dropped; a package as
   * it is.
   */
  function moduleOf(file: string, specifier: string): string {
    if (!specifier.startsWith('.')) return specifier;
    let resolved = path.join(path.dirname(file), specifier);
    if (resolved.endsWith('.js')) resolved = resolved.slice(0, -3);
    const index = `${path.sep}index`;
    return resolved.endsWith(index)
      ? resolved.slice(0, -index.length)
      : resolved;
  }

  /** Whether `file` reads `names`: from `module` itself, or by name (or whole) from a holder. */
  function reads(
    file: string,
    text: string,
    module: string,
    holders: readonly string[],
    names: readonly string[],
  ): boolean {
    return readsOf(file, text).some(({ specifier, names: bound }) => {
      const named = moduleOf(file, specifier);
      return (
        named === module ||
        (holders.includes(named) &&
          bound.some((name) => name === '*' || names.includes(name)))
      );
    });
  }

  /** Whether `text` imports the table: from its module, or one of its names from a holder. */
  function importsTable(file: string, text: string): boolean {
    return reads(
      file,
      text,
      path.join('src', 'lib', 'compact', 'fieldTexts'),
      HOLDERS,
      NAMES,
    );
  }

  function sourcesIn(directory: string, into: string[]): void {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) sourcesIn(full, into);
      else if (entry.name.endsWith('.ts')) into.push(full);
    }
  }

  it('names the table only in compact and in the tests', () => {
    const files: string[] = [];
    for (const tree of TREES) {
      const directory = path.join(ROOT, tree);
      if (fs.existsSync(directory)) sourcesIn(directory, files);
    }
    assert.ok(files.length > 100, `${files.length} sources read`);
    const readers = files
      .map((file) => path.relative(ROOT, file))
      .filter(
        (file) =>
          !OWNERS.some((owner) => file.startsWith(owner)) &&
          !file.includes(`${path.sep}__tests__${path.sep}`),
      )
      .filter((file) => {
        const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
        return importsTable(file, text);
      });
    assert.deepStrictEqual(readers, []);
  });

  it('sees a namespace import, a require and a dynamic import of a holder', () => {
    const A_SOURCE = path.join('src', 'x', 'a.ts');
    assert.equal(importsTable(A_SOURCE, "export * from './compact';"), false);
    assert.equal(
      importsTable(A_SOURCE, "import * as c from 'compact-shared';"),
      true,
    );
    assert.equal(
      importsTable(A_SOURCE, "const c = require('../lib/compact');"),
      true,
    );
    assert.equal(
      importsTable(A_SOURCE, "await import('../lib/compact/index.js');"),
      true,
    );
    assert.equal(
      importsTable(A_SOURCE, "export * from '../lib/compact/fieldTexts';"),
      true,
    );
    assert.equal(
      importsTable(A_SOURCE, "import { other } from 'compact-shared';"),
      false,
    );
  });

  /** The holder of `ownNote`: the description index. */
  const NOTE_HOLDERS = [path.join('src', 'lib', 'description')];
  /** Where `ownNote` lives, and its barrel. */
  const NOTE_HOME = path.join('src', 'lib', 'description') + path.sep;

  it("calls ownNote only in compact: a note of its own is compact's", () => {
    const files: string[] = [];
    for (const tree of TREES) {
      const directory = path.join(ROOT, tree);
      if (fs.existsSync(directory)) sourcesIn(directory, files);
    }
    const callers = files
      .map((file) => path.relative(ROOT, file))
      .filter(
        (file) =>
          !OWNERS.some((owner) => file.startsWith(owner)) &&
          !file.startsWith(NOTE_HOME) &&
          !file.includes(`${path.sep}__tests__${path.sep}`),
      )
      .filter((file) => {
        const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
        return (
          reads(
            file,
            text,
            path.join('src', 'lib', 'description', 'notes'),
            NOTE_HOLDERS,
            ['ownNote'],
          ) && text.includes('ownNote')
        );
      });
    assert.deepStrictEqual(callers, []);
  });
});
