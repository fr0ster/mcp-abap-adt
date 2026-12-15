/**
 * The use cases, the workaround guides and the index (spec §7) as a server
 * serves them, with and without the script library beside the guides: a
 * page links only to what this server serves — tool hints, workarounds,
 * other use cases, library scripts and their catalogs — and a page whose
 * required links are gone is neither listed nor read. The index lists
 * every layer's served entries, each under its layer, and nothing else.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type {
  ProviderView,
  ResourceProvider,
} from '@mcp-abap-adt/lib/embeddable';
import {
  fullReadOnlyToolSet,
  fullToolSet,
  tinyToolSet,
} from '@mcp-abap-adt/lib/tool-set';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { SHIPPED_USE_TEXTS } from '../../../script-library/src/shipped';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import {
  GUIDE_PREFIX,
  guidesProvider,
  type Link,
  USE_CASE_GROUPS,
  USE_CASES,
  WORKAROUNDS,
} from '../index';
import { DISPATCH_FIELDS, enumOf } from '../render';
import { compactSet, type Served, TOOL_SETS, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const library = scriptLibraryProvider();
const withLibrary = guidesProvider({ library });
const alone = guidesProvider();

const useCaseUri = (path: string): string => `${GUIDE_PREFIX}usecase/${path}`;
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

describe('a use case or workaround links only to what the server serves', () => {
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

  it('names a library script and its catalog only where the library serves it', async () => {
    const view = await viewOf(fullToolSet);
    const uri = useCaseUri('analytics/explain-report');
    const shown = textOf(withLibrary, view, uri);
    assert.ok(
      shown.includes('`mcp-abap://library/analytics/corpus.js`'),
      shown,
    );
    assert.ok(shown.includes('`mcp-abap://library/analytics`'), shown);
    const without = textOf(alone, view, uri);
    assert.equal(without.includes('mcp-abap://library'), false, without);
  });

  it('drops a step whose tool is denied, and names no denied tool', async () => {
    const uri = useCaseUri('development/run-class-or-fm');
    const open = textOf(withLibrary, await viewOf(fullToolSet), uri);
    assert.ok(open.includes('`RuntimeRunClass`'), open);
    const text = textOf(
      withLibrary,
      await viewOf(fullToolSet, { denied: ['RuntimeRunClass'] }),
      uri,
    );
    assert.equal(text.includes('RuntimeRunClass'), false, text);
  });
});

describe('a page whose requirements are gone', () => {
  it('is neither listed nor read: the debug use case without the debugger', async () => {
    const view = await viewOf(fullToolSet, {
      denied: [
        'DebugSetBreakpoints',
        'DebugStartListener',
        'DebugTakeOverListener',
        'DebugWait',
      ],
    });
    const uri = useCaseUri('support/debug');
    assert.equal(
      withLibrary.list(view).some((entry) => entry.uri === uri),
      false,
    );
    assert.equal(withLibrary.read(uri, view), undefined);
  });

  it('the helper class names its worked example, the library script, where the library serves it', async () => {
    for (const set of [fullToolSet, compactSet]) {
      const view = await viewOf(set);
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
      const view = await viewOf(set);
      const text = textOf(withLibrary, view, hint);
      assert.ok(text.includes(`\`${script}\``), text);
      assert.equal(textOf(alone, view, hint).includes(script), false);
    }
    for (const set of [fullToolSet, tinyToolSet]) {
      const view = await viewOf(set);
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
  });

  it('the helper class says to read a table’s columns before the class selects from it, where the field list is served', async () => {
    for (const [set, named] of [
      [fullToolSet, '`GetDdicFields`'],
      [compactSet, '`HandlerGet` `TABLE`'],
    ] as const) {
      const view = await viewOf(set);
      const text = textOf(alone, view, workaroundUri('helper-class'));
      assert.ok(text.includes('read the table’s columns first'), text);
      assert.ok(text.includes(named), text);
    }
  });

  it('the version-history workaround names its script, where the library serves it', async () => {
    for (const set of [fullToolSet, compactSet]) {
      const view = await viewOf(set);
      const uri = workaroundUri('version-history');
      const script = 'mcp-abap://library/workaround/read-version-history.js';
      const text = withLibrary.read(uri, view)?.text ?? '';
      assert.ok(text.includes(`\`${script}\``), text);
      assert.equal(alone.read(uri, view)?.text.includes(script), false);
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
      ['logs', 'read-job-logs'],
      ['texts', 'read-documentation'],
      ['texts', 'read-sapscript-texts'],
      ['field-catalog', 'read-field-catalog'],
      ['transport-keys', 'read-transport-keys'],
    ];
    for (const set of [fullToolSet, compactSet]) {
      const view = await viewOf(set);
      for (const [page, name] of named) {
        const uri = workaroundUri(page ?? '');
        const script = `mcp-abap://library/workaround/${name}.js`;
        const text = withLibrary.read(uri, view)?.text ?? '';
        assert.ok(text.includes(`\`${script}\``), `${page}: ${text}`);
        assert.equal(alone.read(uri, view)?.text.includes(script), false);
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

describe('the use cases and workarounds', () => {
  it('name only tools and values a set of their kind serves', async () => {
    const core = await viewOf(fullToolSet);
    const compact = await viewOf(compactSet);
    const has = (view: ProviderView, name: string) =>
      view.modelTools.has(name) || view.scriptTools.has(name);
    const links: Link[] = [...USE_CASES, ...WORKAROUNDS].flatMap((page) => [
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
      for (const useCase of USE_CASES) {
        assert.ok(
          uris.includes(useCaseUri(`${useCase.group}/${useCase.name}`)),
          `${useCase.group}/${useCase.name}`,
        );
      }
      for (const workaround of WORKAROUNDS) {
        assert.ok(
          uris.includes(workaroundUri(workaround.name)),
          workaround.name,
        );
      }
    }
  });

  it("group the use cases like the library: analytics, development, support; the library adds workaround, the workaround guides' scripts", () => {
    assert.deepEqual(
      [...USE_CASE_GROUPS],
      ['analytics', 'development', 'support'],
    );
    assert.deepEqual(
      SHIPPED_USE_TEXTS.map((use) => use.group),
      [...USE_CASE_GROUPS, 'workaround'],
    );
    for (const useCase of USE_CASES) {
      assert.ok(USE_CASE_GROUPS.includes(useCase.group), useCase.name);
    }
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
            : row.uri.startsWith(`${GUIDE_PREFIX}usecase/`)
              ? 'Use cases'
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

  it('groups the use cases by their library group', async () => {
    const text = textOf(
      withLibrary,
      await viewOf(fullToolSet),
      `${GUIDE_PREFIX}index`,
    );
    for (const group of USE_CASE_GROUPS) {
      assert.ok(text.includes(`### ${group}\n`), group);
    }
  });
});

describe('the analytics follow-ups that need a tool: a step for the model, a twin for a script', () => {
  const TWIN = 'make these calls inside a script of your own';
  const followUps = [
    ['change-impact', 'ListTransports', 'Check the open transports'],
    ['find-usages', 'SearchSource', 'Search the source for the name'],
    ['explain-report', 'GetTextElements', 'read the program'],
    ['explain-report', 'GetDdicFields', 'read the full field list'],
  ] as const;

  const lineOf = (text: string, start: string): string =>
    text.split('\n').find((line) => line.includes(start)) ?? '';

  it('tiny words each as calls inside a script of the model’s own, naming the tool as a script’s call and no step telling the model to call it', async () => {
    const view = await viewOf(tinyToolSet);
    for (const [name, tool, start] of followUps) {
      const text = textOf(withLibrary, view, useCaseUri(`analytics/${name}`));
      const line = lineOf(text, start);
      assert.ok(line.includes(TWIN), `${name} ${tool}: ${line}`);
      assert.ok(line.includes(`\`${tool}\``), line);
      assert.equal(
        text.split('\n').filter((each) => each.includes(tool)).length,
        1,
        text,
      );
    }
  });

  it('core and compact keep the step for the model and show no twin', async () => {
    for (const set of [fullToolSet, compactSet]) {
      const view = await viewOf(set);
      for (const [name] of followUps) {
        const text = textOf(withLibrary, view, useCaseUri(`analytics/${name}`));
        assert.equal(text.includes(TWIN), false, text);
      }
    }
    const text = textOf(
      withLibrary,
      await viewOf(fullToolSet),
      useCaseUri('analytics/change-impact'),
    );
    assert.ok(
      lineOf(text, 'Check the open transports').includes(
        "someone else's change may meet yours. — `ListTransports`",
      ),
      text,
    );
  });

  it('a tool only a script may call gets the twin on core, and the step for the model is gone', async () => {
    const view = await viewOf(fullToolSet, { scriptOnly: ['ListTransports'] });
    const text = textOf(
      withLibrary,
      view,
      useCaseUri('analytics/change-impact'),
    );
    const line = lineOf(text, 'Check the open transports');
    assert.ok(line.includes(TWIN), text);
    assert.equal(text.includes('may meet yours'), false, text);
  });

  it('a tool served to neither leaves neither step', async () => {
    const view = await viewOf(fullToolSet, { denied: ['ListTransports'] });
    const text = textOf(
      withLibrary,
      view,
      useCaseUri('analytics/change-impact'),
    );
    assert.equal(text.includes('Check the open transports'), false, text);
  });
});
