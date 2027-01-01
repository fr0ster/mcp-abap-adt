/**
 * The workaround guides and the index (spec §7) as a server serves them,
 * with and without the script library beside the guides: a page links only
 * to what this server serves — tool hints, workarounds, library scripts and
 * their catalogs — and a page whose required links are gone is neither
 * listed nor read. The index lists every layer's served entries, each under
 * its layer, and nothing else; no page or index of a use case is left.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type {
  ProviderView,
  ResourceProvider,
} from '@mcp-abap-adt/lib/embeddable';
import { fullReadOnlyToolSet, fullToolSet } from '@mcp-abap-adt/lib/tool-set';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { SHIPPED_USE_TEXTS } from '../../../script-library/src/shipped';
import { tinyToolSet } from '../../../src/__tests__/helpers/tinySets';
import { parseAllowedEntry } from '../../../src/lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { GUIDE_PREFIX, guidesProvider, type Link, WORKAROUNDS } from '../index';
import { shippedProfiles } from '../profiles';
import { READING_PAGES } from '../readingPages';
import { DISPATCH_FIELDS } from '../render';
import { enumOf } from './sourcePages';
import { compactSet, type Served, TOOL_SETS, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const library = scriptLibraryProvider();
const withLibrary = guidesProvider({ library });
const alone = guidesProvider();

const workaroundUri = (name: string): string =>
  `${GUIDE_PREFIX}workaround/${name}`;

function textOf(
  provider: ResourceProvider,
  view: ProviderView,
  uri: string,
): string {
  const read = provider.read(uri, view);
  assert.ok(read !== undefined, `${uri} is served`);
  return read.text;
}

/** Every `mcp-abap://…` URI a text names in backticks, in order. */
function urisIn(text: string): string[] {
  const uris: string[] = [];
  for (const piece of text.split('`')) {
    // A pattern (`…/<group>/<name>`) names a family of URIs, not one.
    if (
      piece.startsWith('mcp-abap://') &&
      !piece.includes(' ') &&
      !piece.includes('<')
    ) {
      uris.push(piece);
    }
  }
  return uris;
}

/** Whether `uri` is served by the guides or the library under `view`. */
function served(
  provider: ResourceProvider,
  libraryShown: boolean,
  view: ProviderView,
  uri: string,
): boolean {
  if (uri.startsWith('mcp-abap://library/')) {
    return libraryShown && library.read(uri, view) !== undefined;
  }
  return provider.read(uri, view) !== undefined;
}

const CONFIGS: readonly Served[] = [
  {},
  { denied: ['CreateClass', 'RuntimeRunClass'] },
  {
    denied: [
      'DebugSetBreakpoints',
      'DebugStartListener',
      'DebugTakeOverListener',
    ],
  },
  { denied: ['ReadResource'] },
  { denied: ['GetSqlQuery', 'GetTableContents', 'HandlerGetData'] },
];

describe('a guide links only to what the server serves', () => {
  it('on every set kind, with and without the library, under several access lists', async () => {
    let checked = 0;
    for (const [kind, set] of Object.entries(TOOL_SETS)) {
      for (const config of CONFIGS) {
        const view = await viewOf(set, config);
        for (const [provider, shown] of [
          [withLibrary, true],
          [alone, false],
        ] as const) {
          for (const entry of provider.list(view)) {
            const text = textOf(provider, view, entry.uri);
            for (const uri of urisIn(text)) {
              assert.ok(
                served(provider, shown, view, uri),
                `${kind} ${JSON.stringify(config)}: ${entry.uri} names ${uri}`,
              );
              checked += 1;
            }
          }
        }
      }
    }
    assert.ok(checked > 0);
  });

  it('drops a step whose tool is denied, and names no denied tool', async () => {
    const uri = workaroundUri('version-history');
    const open = textOf(withLibrary, await viewOf(fullToolSet), uri);
    assert.ok(open.includes('`GetObjectVersions`'), open);
    const text = textOf(
      withLibrary,
      await viewOf(fullToolSet, { denied: ['GetObjectVersions'] }),
      uri,
    );
    assert.equal(text.includes('`GetObjectVersions`'), false, text);
  });

  it('no page and no index of a use case is listed, found, read or linked', async () => {
    const gone = `${GUIDE_PREFIX}usecase`;
    for (const [kind, set] of Object.entries(TOOL_SETS)) {
      const view = await viewOf(set);
      for (const provider of [withLibrary, alone]) {
        const entries = provider.list(view);
        for (const { uri } of [
          ...entries,
          ...(provider.guidePages?.(view) ?? []),
        ]) {
          assert.ok(!uri.startsWith(gone), `${kind} ${uri}`);
        }
        for (const { uri } of entries) {
          const text = textOf(provider, view, uri);
          assert.ok(!text.includes(gone), `${kind} ${uri}\n${text}`);
        }
        for (const path of [
          'analytics',
          'development',
          'support',
          'analytics/understand-development',
          'development/change-activate',
          'support/script-generation',
        ]) {
          assert.equal(provider.read(`${gone}/${path}`, view), undefined, path);
        }
      }
    }
  });
});

describe('a page whose requirements are gone', () => {
  it('the helper class names its worked example, the library script, where the library serves it', async () => {
    for (const set of [fullToolSet, compactSet]) {
      // Temporary objects allowed: the script's route runs, so the library serves it.
      const view = await viewOf(set, { temporaryObjects: true });
      const uri = workaroundUri('helper-class');
      const example = 'mcp-abap://library/workaround/read-class-enhancement.js';
      const text = withLibrary.read(uri, view)?.text ?? '';
      assert.ok(text.includes(`\`${example}\``), text);
      assert.equal(alone.read(uri, view)?.text.includes(example), false);
    }
  });

  it('class enhancement code points to read-class-enhancement where the library serves it: the class-interface hint, the GetEnhancements advice line and its FindTool card', async () => {
    const script = 'mcp-abap://library/workaround/read-class-enhancement.js';
    const hint = `${GUIDE_PREFIX}tools/class-interface`;
    for (const set of [fullToolSet, compactSet, tinyToolSet]) {
      // Temporary objects allowed: the script's route runs, so the library serves it.
      const view = await viewOf(set, { temporaryObjects: true });
      const text = textOf(withLibrary, view, hint);
      assert.ok(text.includes(`\`${script}\``), text);
      assert.equal(textOf(alone, view, hint).includes(script), false);
    }
    for (const set of [fullToolSet, tinyToolSet]) {
      // Temporary objects allowed: the script's route runs, so the library serves it.
      const view = await viewOf(set, { temporaryObjects: true });
      // The advice line beside GetEnhancements in the hint (core) or on its
      // schema page (tiny, where only a script reaches it).
      const page =
        set === tinyToolSet
          ? textOf(withLibrary, view, `${GUIDE_PREFIX}tool/GetEnhancements`)
          : textOf(withLibrary, view, hint);
      assert.ok(
        page.includes('a class enhancement (pre-, post- and overwrite'),
        page,
      );
      const card = (withLibrary.toolCards?.(view) ?? []).find(
        (each) => each.name === 'GetEnhancements',
      );
      assert.ok(card?.advice?.includes(script), JSON.stringify(card));
      const bare = (alone.toolCards?.(view) ?? []).find(
        (each) => each.name === 'GetEnhancements',
      );
      assert.ok(bare !== undefined);
      assert.equal(bare.advice, undefined);
    }
    // Compact: what part `enhancements` leaves out, beside HandlerRead
    // wherever the part is served; the script only with the library.
    const line = 'a class enhancement (pre-, post- and overwrite';
    for (const denied of [[], ['HandlerRead.CLASS.outline']]) {
      const compact = await viewOf(compactSet, {
        denied,
        temporaryObjects: true,
      });
      for (const [provider, named] of [
        [withLibrary, true],
        [alone, false],
      ] as const) {
        const text = textOf(provider, compact, hint);
        assert.ok(text.includes(line), text);
        assert.equal(text.includes(`read by \`${script}\``), named, text);
      }
    }
  });

  it('the helper class says to read a table’s columns before the class selects from it, where the field list is served', async () => {
    for (const [set, named] of [
      [fullToolSet, '`GetDdicFields`'],
      [compactSet, '`HandlerRead` `TABLE`'],
    ] as const) {
      const view = await viewOf(set);
      const text = textOf(alone, view, workaroundUri('helper-class'));
      assert.ok(text.includes('read the table’s columns first'), text);
      assert.ok(text.includes(named), text);
    }
  });

  it('the version-history workaround names its script, where the library serves it (--allow-workaround)', async () => {
    for (const set of [fullToolSet, compactSet]) {
      const view = await viewOf(set, { temporaryObjects: true });
      const uri = workaroundUri('version-history');
      const script = 'mcp-abap://library/workaround/read-version-history.js';
      const text = withLibrary.read(uri, view)?.text ?? '';
      assert.ok(text.includes(`\`${script}\``), text);
      assert.equal(alone.read(uri, view)?.text.includes(script), false);
      // Without the flag the library serves no workaround script to name.
      const shut = await viewOf(set);
      assert.equal(withLibrary.read(uri, shut)?.text.includes(script), false);
    }
  });

  it("the version-history workaround names the function modules that read a data element's and a domain's version", async () => {
    for (const set of [fullToolSet, compactSet]) {
      const view = await viewOf(set);
      const text =
        alone.read(workaroundUri('version-history'), view)?.text ?? '';
      for (const module of [
        'SVRS_GET_VERSION_DTED_40',
        'SVRS_GET_VERSION_DOMD_40',
      ]) {
        assert.ok(text.includes(module), text);
      }
    }
  });

  it('the logs, texts, field catalog and transport keys workarounds name their scripts, where the library serves them', async () => {
    const named = [
      ['logs', 'read-application-logs'],
      ['logs', 'background-jobs'],
      ['texts', 'read-documentation'],
      ['texts', 'read-sapscript-texts'],
      ['field-catalog', 'read-field-catalog'],
      ['transport-keys', 'read-transport-keys'],
    ];
    for (const set of [fullToolSet, compactSet]) {
      // Temporary objects allowed: the script's route runs, so the library serves it.
      const view = await viewOf(set, { temporaryObjects: true });
      for (const [page, name] of named) {
        const uri = workaroundUri(page ?? '');
        const script = `mcp-abap://library/workaround/${name}.js`;
        const text = withLibrary.read(uri, view)?.text ?? '';
        assert.ok(text.includes(`\`${script}\``), `${page}: ${text}`);
        assert.equal(alone.read(uri, view)?.text.includes(script), false);
      }
    }
  });

  it('no workaround is listed or read, and no guide names one, where the class tools are left to scripts and no script can run', async () => {
    const rows = [
      [fullToolSet, ['RunScript', 'RunScripts']],
      [compactSet, ['HandlerScript.run']],
    ] as const;
    for (const [set, denied] of rows) {
      // `changes`: the model reads, its scripts alone may create a class.
      const name = 'changes';
      const shipped = shippedProfiles(await viewOf(set)).get(name);
      assert.ok(shipped !== undefined);
      const allowed = shipped.allow.map((entry) =>
        parseAllowedEntry(entry, 'test'),
      );
      const profile = { name, allowed };
      const guide = `${GUIDE_PREFIX}workaround/`;
      const named = (view: ProviderView) =>
        withLibrary
          .list(view)
          .map((entry) => entry.uri)
          .filter((uri) => uri.startsWith(guide));
      const open = await viewOf(set, { profile, temporaryObjects: true });
      assert.ok(named(open).includes(workaroundUri('version-history')));
      const shut = await viewOf(set, {
        profile,
        denied,
        temporaryObjects: true,
      });
      assert.deepEqual(named(shut), []);
      assert.equal(
        withLibrary.read(workaroundUri('version-history'), shut),
        undefined,
      );
      for (const { uri } of withLibrary.list(shut)) {
        const text = textOf(withLibrary, shut, uri);
        assert.equal(text.includes(guide), false, `${uri}: ${text}`);
      }
    }
  });

  it('is neither listed nor read: the helper class on a read-only server', async () => {
    const view = await viewOf(fullReadOnlyToolSet);
    const uri = workaroundUri('helper-class');
    assert.equal(withLibrary.read(uri, view), undefined);
    assert.equal(
      withLibrary.list(view).some((entry) => entry.uri === uri),
      false,
    );
  });
});

describe('the guides of steps', () => {
  it('name only tools and values a set of their kind serves', async () => {
    const core = await viewOf(fullToolSet);
    const compact = await viewOf(compactSet);
    const has = (view: ProviderView, name: string) =>
      view.modelTools.has(name) || view.scriptTools.has(name);
    const links: Link[] = [...READING_PAGES, ...WORKAROUNDS].flatMap((page) => [
      ...page.requires,
      ...page.steps.flatMap((step) => [
        ...(step.needs ?? []),
        ...(step.unless ?? []),
        ...(step.see ?? []),
      ]),
    ]);
    let checked = 0;
    for (const link of links) {
      if (!('tool' in link)) continue;
      const { core: coreName, compact: compactName, compactValue } = link.tool;
      if (coreName !== undefined) assert.ok(has(core, coreName), coreName);
      if (compactName !== undefined) {
        assert.ok(has(compact, compactName), compactName);
        const tool =
          compact.modelTools.get(compactName) ??
          compact.scriptTools.get(compactName);
        if (compactValue !== undefined) {
          assert.ok(
            DISPATCH_FIELDS.some((field) =>
              enumOf(tool?.inputSchema, field).includes(compactValue),
            ),
            `${compactName} ${compactValue}`,
          );
        }
      }
      checked += 1;
    }
    assert.ok(checked > 0);
  });

  it('are all served on a full core and a full compact server', async () => {
    for (const view of [await viewOf(fullToolSet), await viewOf(compactSet)]) {
      const uris = withLibrary.list(view).map((entry) => entry.uri);
      for (const workaround of WORKAROUNDS) {
        assert.ok(
          uris.includes(workaroundUri(workaround.name)),
          workaround.name,
        );
      }
    }
  });

  it('their scripts are a group of the library beside the three of its tasks', () => {
    assert.deepEqual(
      SHIPPED_USE_TEXTS.map((use) => use.group),
      ['analysis', 'development', 'support', 'workaround'],
    );
  });
});

describe('the index', () => {
  /** The URIs the index lists, each with the layer heading above it. */
  function indexed(text: string): { uri: string; layer: string }[] {
    const rows: { uri: string; layer: string }[] = [];
    let layer = '';
    for (const line of text.split('\n')) {
      if (line.startsWith('## ')) layer = line.slice(3);
      if (line.startsWith('- `')) {
        rows.push({ uri: line.slice(3, line.indexOf('`', 3)), layer });
      }
    }
    return rows;
  }

  it('lists exactly the served guides and library catalogs, each under its layer', async () => {
    for (const view of [
      await viewOf(fullToolSet),
      await viewOf(fullToolSet, { denied: ['RuntimeRunClass'] }),
      await viewOf(compactSet),
      await viewOf(fullReadOnlyToolSet),
    ]) {
      for (const [provider, shown] of [
        [withLibrary, true],
        [alone, false],
      ] as const) {
        const rows = indexed(textOf(provider, view, `${GUIDE_PREFIX}index`));
        const expected = [
          ...provider
            .list(view)
            .map((entry) => entry.uri)
            .filter((uri) => uri !== `${GUIDE_PREFIX}index`),
          ...(shown
            ? library
                .list(view)
                .filter((entry) => entry.kind === 'catalog')
                .map((entry) => entry.uri)
            : []),
        ];
        assert.deepEqual(
          rows.map((row) => row.uri),
          expected,
        );
        for (const row of rows) {
          const layer = row.uri.startsWith(`${GUIDE_PREFIX}tools/`)
            ? 'Tool hints'
            : row.uri.startsWith(`${GUIDE_PREFIX}workaround/`)
              ? 'Workarounds'
              : row.uri.startsWith('mcp-abap://library/')
                ? 'Script library'
                : 'Start here';
          assert.ok(row.layer.startsWith(layer), `${row.uri}: ${row.layer}`);
        }
      }
    }
  });
});

describe('a page tells the model to call no tool it lacks', () => {
  const CALL = '. In a script of your own, with mcp.call: ';

  it('on every tiny set, every step naming a tool only a script holds is worded as a call inside a script of the model’s own (a sweep over every page)', async () => {
    let scriptCalls = 0;
    for (const [kind, set] of Object.entries(TOOL_SETS)) {
      if (!kind.startsWith('tiny')) continue;
      const view = await viewOf(set);
      const scriptOnly = [...view.scriptTools.keys()].filter(
        (name) => !view.modelTools.has(name),
      );
      assert.ok(scriptOnly.length > 0, kind);
      for (const entry of withLibrary.list(view)) {
        if (!entry.uri.includes('/workaround/')) continue;
        for (const line of textOf(withLibrary, view, entry.uri).split('\n')) {
          const step = line.split(' — ')[0] ?? '';
          const named = line.split('`').filter((_, at) => at % 2 === 1);
          if (!scriptOnly.some((tool) => named.includes(tool))) continue;
          // A step worded as a script's own work names its tool inside it.
          assert.ok(
            line.includes(CALL) || step.includes(' script'),
            `${kind} ${entry.uri}: ${line}`,
          );
          scriptCalls += 1;
        }
      }
    }
    assert.ok(scriptCalls > 0);
  });

  it('a full server keeps the model’s steps; a tool only a script may call turns the step into a script call; one neither may call leaves it out', async () => {
    const STEP = 'Use the version tools for the history ADT serves.';
    const uri = workaroundUri('version-history');
    for (const set of [fullToolSet, compactSet]) {
      const text = textOf(withLibrary, await viewOf(set), uri);
      assert.equal(text.includes(CALL), false, text);
    }
    const tools = ['GetObjectVersions', 'GetObjectVersionSource'];
    const only = textOf(
      withLibrary,
      await viewOf(fullToolSet, { scriptOnly: tools }),
      uri,
    );
    assert.ok(only.includes(`${CALL}${STEP}`), only);
    const none = textOf(
      withLibrary,
      await viewOf(fullToolSet, { denied: tools }),
      uri,
    );
    assert.equal(none.includes(STEP), false, none);
  });
});
