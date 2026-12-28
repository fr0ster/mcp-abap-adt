/**
 * The script library's provider (spec §4) as a server serves it: catalogs
 * per group, scripts by URI in the server's set, each script visible only
 * where every tool it calls is a script's and where it can be run by its
 * URI; the catalog's example the shallowest run the view allows. A hidden
 * script answers `resource_not_available` on `ReadResource` and on a run by
 * its URI, from the model and nested (Review Focus 3).
 *
 * Runs in the unit suite: a real `McpServer` over the SDK's in-memory
 * transport, the runner's children fakes; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import {
  type ProviderView,
  providerViewOf,
} from '@mcp-abap-adt/lib/embeddable';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { fullReadOnlyToolSet, fullToolSet } from '../../../src/lib/toolSet';
import {
  LIBRARY_PREFIX,
  type LibraryScript,
  parseHeader,
  parseUse,
  scriptLibraryProvider,
  shippedLibrary,
} from '../index';
import {
  A_SECTION,
  A_URI,
  B_SECTION,
  B_URI,
  CATALOG_URI,
  COMPOSITION,
  clientFor,
  compactReadOnlySet,
  compactSet,
  programOf,
  provider,
  running,
  SCRIPTS,
  type Served,
  scriptCall,
  viewOf,
} from './stand';

afterEach(() => {
  mock.restoreAll();
  resetProcessLatchForTests();
});

/** The catalog's text under `view`, which must be served. */
function catalogOf(view: ProviderView): string {
  const read = provider.read(CATALOG_URI, view);
  assert.ok(read !== undefined, 'the catalog is served');
  assert.equal(read.entry.kind, 'catalog');
  assert.equal(read.entry.bytes, Buffer.byteLength(read.text, 'utf8'));
  return read.text;
}

/** The block of script `name` in a catalog: from its heading to the next. */
function blockOf(text: string, name: string): string {
  const start = text.indexOf(`\n## ${name}\n`);
  assert.ok(start !== -1, `${name} is in the catalog`);
  const next = text.indexOf('\n## ', start + 1);
  return text.slice(start, next === -1 ? undefined : next);
}

/**
 * `view` with `RunScript` denied to the model and kept for scripts: no
 * access configuration of a lib tool set does that (a deny reaches both
 * callers; the script-run tools cannot be script-only), so the view is
 * rebuilt through lib's `providerViewOf` from the real one.
 */
function withoutModelRun(view: ProviderView): ProviderView {
  return providerViewOf({
    setKind: view.setKind,
    registered: {
      model: [...view.modelTools.values()].filter(
        (tool) => tool.name !== 'RunScript',
      ),
      script: [...view.scriptTools.values()],
    },
    may: view.may,
    ceiling: view.ceiling,
    sessionKeys: view.sessionKeys,
    nestingDepth: view.nestingDepth,
    systemKind: view.systemKind,
    codeRuns: view.codeRuns,
  });
}

async function catalogUnder(served: Served): Promise<string> {
  return catalogOf(await viewOf(served));
}

const MODEL_RUN = "RunScript({ script_uri: 'mcp-abap://library/ga/a.js'";
const NESTED_RUN =
  "mcp.call('RunScript', { script_uri: 'mcp-abap://library/ga/a.js'";

describe('the script library: what a view serves', () => {
  it('has the library prefix and the instruction line, whatever is visible', () => {
    assert.equal(provider.prefix, 'mcp-abap://library/');
    assert.equal(LIBRARY_PREFIX, 'mcp-abap://library/');
    const empty = scriptLibraryProvider({ scripts: [], useTexts: {} });
    for (const setKind of ['core', 'compact'] as const) {
      const run = setKind === 'compact' ? 'HandlerScript run' : 'RunScript';
      const list =
        setKind === 'compact' ? '`HandlerResource` `list`' : '`ListResources`';
      // Compact's FindScript is HandlerScript's find (2026-12-27).
      const finder =
        setKind === 'compact' ? 'HandlerScript find' : 'FindScript';
      assert.deepEqual(
        empty.instructionLines?.(setKind, { scriptRuns: true }),
        [
          `${finder}, where served, finds the ready scripts of the library by the words of the task, best first — what each does and its args with their types and modes, a script's name alone answering it whole —, else ${list} with query \`library\`: run one with ${run} by its script_uri with those args.`,
        ],
      );
      // The shipped library holds the analysis chain: its line names it.
      const lines =
        scriptLibraryProvider().instructionLines?.(setKind, {
          scriptRuns: true,
        }) ?? [];
      assert.equal(lines.length, 2);
      for (const piece of [
        'mcp-abap://library/analysis/corpus.js',
        '`root`',
        'call-graph.js',
        'excerpt.js',
        finder,
      ]) {
        assert.ok(lines[1]?.includes(piece), `${piece}\n${lines[1]}`);
      }
      // The instructions are fixed before the access view: on compact,
      // every line naming the finder says it may be denied (core keeps its
      // released words).
      if (setKind === 'compact') {
        for (const line of lines.filter((each) => each.includes(finder))) {
          assert.ok(line.includes(`${finder}, where served,`), line);
        }
      }
    }
  });

  it('serves on a core view the core scripts only, and on a compact one the compact ones', async () => {
    const core = await viewOf();
    const coreA = provider.read(A_URI, core);
    assert.ok(coreA !== undefined);
    assert.equal(coreA.entry.kind, 'script');
    assert.equal(
      coreA.entry.description,
      'a(scope: string, parallel: number) → string — Reads the classes. Returns a resource URI; stores nothing.',
    );
    assert.equal(coreA.text, SCRIPTS[0]?.code);
    assert.equal(provider.read(B_URI, core)?.text, SCRIPTS[1]?.code);
    const coreCatalog = catalogOf(core);
    assert.ok(coreCatalog.includes(A_URI));
    assert.ok(coreCatalog.includes(B_URI));
    assert.equal(coreCatalog.includes('compact'), false);

    const compact = await viewOf({ set: compactSet });
    assert.equal(compact.setKind, 'compact');
    assert.equal(provider.read(A_URI, compact)?.text, SCRIPTS[2]?.code);
    assert.equal(provider.read(B_URI, compact), undefined);
    const compactCatalog = catalogOf(compact);
    assert.ok(compactCatalog.includes('Reads the classes, compact.'));
    assert.equal(compactCatalog.includes(B_URI), false);
    assert.ok(
      compactCatalog.includes(
        "HandlerScript({ action: 'run', runs: [{ script_uri: 'mcp-abap://library/ga/a.js'",
      ),
      compactCatalog,
    );
  });

  it('lists each catalog, then each visible script of its group with its interface on one line', async () => {
    const view = await viewOf();
    assert.deepEqual(
      provider.list(view).map((entry) => [entry.uri, entry.kind]),
      [
        [CATALOG_URI, 'catalog'],
        [A_URI, 'script'],
        [B_URI, 'script'],
      ],
    );
    const { client } = await clientFor();
    try {
      const listed = await client.call('ListResources', { query: 'library' });
      assert.equal(listed.isError, false);
      // The listing holds what the provider lists, the scripts described
      // by their interface on one line.
      assert.deepEqual(
        listed.payload.resources,
        provider.list(view).map((entry) => ({
          uri: entry.uri,
          description: entry.description,
          kind: entry.kind,
          scope: 'provider',
          bytes: entry.bytes,
        })),
      );
      assert.deepEqual(
        provider
          .list(view)
          .filter((entry) => entry.kind === 'script')
          .map((entry) => entry.description),
        [
          'a(scope: string, parallel: number) → string — Reads the classes. Returns a resource URI; stores nothing.',
          'b(scope: string) → string — Reads the programs. Returns a resource URI; stores nothing.',
        ],
      );
    } finally {
      await client.close();
    }
  });

  it('answers nothing for a URI it does not serve', async () => {
    const view = await viewOf();
    for (const uri of [
      'mcp-abap://library/',
      'mcp-abap://library/gb',
      'mcp-abap://library/ga/c.js',
      'mcp-abap://library/ga/a',
      'mcp-abap://library/ga/a.js/x',
      'mcp-abap://guide/index',
    ]) {
      assert.equal(provider.read(uri, view), undefined, uri);
    }
  });

  it('renders the intro, then each script with its section, then the composition', async () => {
    const text = await catalogUnder({});
    assert.ok(text.includes('The ga group: fixtures of the library suites.'));
    const a = blockOf(text, 'a');
    assert.ok(a.includes(A_SECTION));
    // Its purpose, its section, its args in brief, its run and where its
    // header is read whole; the arg words and the tools it calls stay in
    // the header (FindScript answers them for one script).
    assert.ok(a.includes('## a\n\nReads the classes.\n\n'), a);
    assert.ok(a.includes('\n- Args: scope: string, parallel: number\n'), a);
    assert.ok(a.includes(`script_uri: '${A_URI}'`), a);
    assert.ok(a.includes("\n- In full: `FindScript({ query: 'a' })`"), a);
    for (const gone of [
      'What the script reads',
      '- Interface:',
      '- Returns:',
      '`GetClass`',
    ]) {
      assert.equal(a.includes(gone), false, `${gone}\n${a}`);
    }
    const composition = blockOf(text, 'composition: a, b');
    assert.ok(composition.includes(COMPOSITION));
    assert.ok(text.indexOf('## composition: a, b') > text.indexOf('## b'));
  });
});

describe('the script library under a view that denies GetClass to scripts', () => {
  it('lists b and not a in the catalog, with no text of a’s section and no composition', async () => {
    const text = await catalogUnder({ denied: ['GetClass'] });
    assert.ok(text.includes(B_URI));
    assert.ok(text.includes(B_SECTION));
    assert.ok(text.includes('\n## b\n'));
    assert.equal(text.includes(A_URI), false);
    assert.equal(text.includes(A_SECTION), false);
    assert.equal(text.includes('\n## a\n'), false);
    assert.equal(text.includes('composition: a, b'), false);
    assert.equal(text.includes(COMPOSITION), false);
    assert.equal(
      provider.read(A_URI, await viewOf({ denied: ['GetClass'] })),
      undefined,
    );
  });

  it('answers resource_not_available to ReadResource and a run of a, from the model and nested', async () => {
    const { client, stand: s } = await clientFor({ denied: ['GetClass'] });
    try {
      const read = await client.call('ReadResource', { uri: A_URI });
      assert.equal(read.isError, true);
      assert.equal(read.payload.error, 'resource_not_available');
      const run = await client.call('RunScript', { script_uri: A_URI });
      assert.equal(run.payload.error, 'resource_not_available');
      assert.equal(s.runner.children.length, 0);
      // b still runs by its URI: the refusal is a's alone.
      const start = client.call('RunScript', {
        script_uri: B_URI,
        args: { scope: 'X' },
        wait: false,
      });
      const top = await running(s, 0);
      assert.equal((await start).payload.state, 'running');
      assert.equal(programOf(top), SCRIPTS[1]?.code);
      // Nested: the running script's own RunScript of a.
      const nested = await scriptCall(top, 1, 'RunScript', {
        script_uri: A_URI,
      });
      assert.equal(nested.isError, true);
      assert.equal(nested.payload.error, 'resource_not_available');
      assert.equal(s.runner.children.length, 1);
      top.done('outer');
    } finally {
      await client.close();
    }
  });

  it('serves no catalog when both scripts are hidden', async () => {
    const view = await viewOf({ denied: ['GetClass', 'GetProgram'] });
    assert.deepEqual(provider.list(view), []);
    assert.equal(provider.read(CATALOG_URI, view), undefined);
    const { client } = await clientFor({
      denied: ['GetClass', 'GetProgram'],
    });
    try {
      const listed = await client.call('ListResources', { query: 'library' });
      assert.deepEqual(listed.payload.resources, []);
      const read = await client.call('ReadResource', { uri: CATALOG_URI });
      assert.equal(read.payload.error, 'resource_not_available');
    } finally {
      await client.close();
    }
  });
});

describe('the script library: the example follows the view', () => {
  it('names each required arg and fills in no value, parallel no more than another: a script reads its bound from mcp.parallelCalls', async () => {
    const view = await viewOf({ parallelCalls: 4 });
    assert.equal(view.sessionKeys, 4);
    const text = catalogOf(view);
    const a = blockOf(text, 'a');
    assert.ok(
      a.includes(
        "RunScript({ script_uri: 'mcp-abap://library/ga/a.js', args: { scope, parallel } })",
      ),
      a,
    );
    assert.equal(a.includes('parallel: 4'), false, a);
    const b = blockOf(text, 'b');
    assert.ok(
      b.includes(
        "RunScript({ script_uri: 'mcp-abap://library/ga/b.js', args: { scope } })",
      ),
      b,
    );
    assert.equal(b.includes('parallel'), false, b);
  });

  it('leaves an optional arg out of the example, parallel among them', async () => {
    const code = [
      '/**',
      ' * @script c',
      ' * @description Reads a scope. Returns a resource URI; stores nothing.',
      ' * @input {"type": "object", "properties": {',
      ' *   "package": {"type": "string", "description": "The package to read"},',
      ' *   "objects": {"type": "array", "description": "The objects to read instead"},',
      ' *   "parallel": {"type": "number", "description": "How many session keys it uses"}',
      ' * }, "required": ["package"]}',
      ' * @output {"type": "string", "description": "A resource URI."}',
      ' * @calls GetClass',
      ' * @set core',
      ' * @group gc',
      ' */',
      "await mcp.call('GetClass', {});",
    ].join('\n');
    const header = parseHeader(code);
    assert.ok(!('problems' in header));
    const own = scriptLibraryProvider({
      scripts: [{ group: 'gc', set: 'core', name: 'c', header, code }],
      useTexts: {},
    });
    const withKeys = own.read(
      'mcp-abap://library/gc',
      await viewOf({ parallelCalls: 4 }),
    )?.text;
    assert.ok(withKeys !== undefined);
    assert.ok(
      withKeys.includes(
        "RunScript({ script_uri: 'mcp-abap://library/gc/c.js', args: { package } })",
      ),
      withKeys,
    );
    assert.ok(withKeys.includes('objects?: '), withKeys);
  });

  it('shows only the model’s direct run where both runs are possible', async () => {
    const view = await viewOf();
    const a = blockOf(catalogOf(view), 'a');
    assert.ok(a.includes(MODEL_RUN), a);
    assert.equal(a.includes(NESTED_RUN), false, a);
  });

  it('without ReadResource in both views: no model run, no nested run, so the script is hidden', async () => {
    const view = await viewOf({ denied: ['ReadResource'] });
    assert.deepEqual(provider.list(view), []);
    assert.equal(provider.read(A_URI, view), undefined);
    assert.equal(provider.read(CATALOG_URI, view), undefined);
  });

  it('with RunScript denied to the model: the nested run instead', async () => {
    const view = withoutModelRun(await viewOf());
    assert.equal(view.modelTools.has('RunScript'), false);
    const a = blockOf(catalogOf(view), 'a');
    assert.equal(a.includes(MODEL_RUN), false, a);
    assert.ok(a.includes(NESTED_RUN), a);
    assert.ok(provider.read(A_URI, view) !== undefined);
  });

  it('with nesting depth 0: no nested run, so with no model run the script is hidden', async () => {
    const view = withoutModelRun(await viewOf({ nestingDepth: 0 }));
    assert.equal(view.nestingDepth, 0);
    assert.deepEqual(provider.list(view), []);
    assert.equal(provider.read(A_URI, view), undefined);
    // The model's run is unaffected by the depth.
    const open = blockOf(await catalogUnder({ nestingDepth: 0 }), 'a');
    assert.ok(open.includes(MODEL_RUN), open);
  });
});

describe('the script library: a tool called only where served, a way it reads', () => {
  const code = [
    '/**',
    ' * @script d',
    ' * @description Reads a scope. Returns a resource URI; stores nothing.',
    ' * @input {"type": "object", "properties": {}}',
    ' * @output {"type": "string", "description": "A resource URI."}',
    ' * @calls GetClass',
    ' * @calls [GetSqlQuery]',
    ' * @route sql: tool GetSqlQuery',
    ' * @route class: tool GetClass',
    ' * @set core',
    ' * @group gd',
    ' */',
    "await mcp.call('GetClass', {});",
  ].join('\n');
  const header = parseHeader(code);
  assert.ok(!('problems' in header));
  const own = scriptLibraryProvider({
    scripts: [{ group: 'gd', set: 'core', name: 'd', header, code }],
    useTexts: {},
  });

  it('keeps the script where the tool is not served, and names the route through it where it is', async () => {
    const without = own.read('mcp-abap://library/gd', await viewOf())?.text;
    assert.ok(without !== undefined);
    assert.ok(without.includes('## d'), without);
    assert.equal(without.includes('GetSqlQuery'), false, without);
    assert.ok(
      without.includes('\n- Here it reads only, with GetClass.\n'),
      without,
    );

    const withData = own.read(
      'mcp-abap://library/gd',
      await viewOf({ dataTools: true }),
    )?.text;
    assert.ok(withData !== undefined);
    assert.ok(
      withData.includes('\n- Here it reads only, with GetSqlQuery.\n'),
      withData,
    );
  });
});

describe('the script library: a nested run of a hidden URI keeps lib’s precedence', () => {
  /** The answer of a nested `RunScript` of a hidden `a` at `nestingDepth`. */
  async function nestedRunOfHidden(
    nestingDepth: number,
  ): Promise<Record<string, unknown>> {
    const { client, stand: s } = await clientFor({
      denied: ['GetClass'],
      nestingDepth,
    });
    try {
      const start = client.call('RunScript', { script: 'top', wait: false });
      const top = await running(s, 0);
      assert.equal((await start).payload.state, 'running');
      const nested = await scriptCall(top, 1, 'RunScript', {
        script_uri: A_URI,
      });
      assert.equal(nested.isError, true);
      assert.equal(s.runner.children.length, 1);
      top.done('outer');
      return nested.payload;
    } finally {
      await client.close();
    }
  }

  it('beyond the depth: script_nesting_depth, before the URI is read', async () => {
    assert.equal((await nestedRunOfHidden(0)).error, 'script_nesting_depth');
  });

  it('within the depth: resource_not_available', async () => {
    assert.equal((await nestedRunOfHidden(1)).error, 'resource_not_available');
  });
});

describe('the script library: a fenced heading in USE.md', () => {
  const hiddenText = 'Hidden text of a.';
  const fenced = [
    'The ga group.',
    '',
    '## a',
    '',
    hiddenText,
    '',
    '~~~~markdown',
    '## b',
    'Fenced text inside a, not a heading.',
    '```',
    '~~~',
    'Still fenced: the closing run is shorter than the opening one.',
    '~~~~',
    '',
    'After the fence, still a.',
    '',
    '## b',
    '',
    B_SECTION,
    '',
  ].join('\n');

  it('is not a heading: a hidden script’s fenced `## b` stays in its section', async () => {
    const use = parseUse(fenced);
    assert.deepEqual(
      use.sections.map((section) => section.scripts),
      [['a'], ['b']],
    );
    const library = scriptLibraryProvider({
      scripts: SCRIPTS,
      useTexts: { ga: use },
    });
    const read = library.read(
      CATALOG_URI,
      await viewOf({ denied: ['GetClass'] }),
    );
    assert.ok(read !== undefined);
    assert.ok(read.text.includes(B_SECTION), read.text);
    for (const leak of [
      hiddenText,
      'Fenced text inside a',
      'Still fenced',
      'After the fence',
    ]) {
      assert.equal(read.text.includes(leak), false, leak);
    }
  });

  it('a fence is not closed by a run followed by a no-break space', () => {
    const use = parseUse(
      ['## a', '~~~', '~~~\u00a0', '## not b', '~~~ \t', '## b'].join('\n'),
    );
    assert.deepEqual(
      use.sections.map((section) => section.scripts),
      [['a'], ['b']],
    );
  });

  it('a backtick fence closes on a run as long, and a fence indented four spaces is none', () => {
    const use = parseUse(
      ['## a', '```', '## not a', '````', '## b', '    ```', '## c'].join('\n'),
    );
    assert.deepEqual(
      use.sections.map((section) => section.scripts),
      [['a'], ['b'], ['c']],
    );
  });
});

describe('the script library: the system kind, a dispatch value and the scripts a script runs', () => {
  const shipped = shippedLibrary();
  const library = scriptLibraryProvider(shipped);
  /** The workaround scripts ABAP Cloud alone serves: a temporary link, no temporary class. */
  const CLOUD_WORKAROUNDS = ['abapgit-branch-info'];
  const workarounds = [
    ...new Set(
      shipped.scripts
        .filter((script) => script.group === 'workaround')
        .map((script) => script.name)
        .filter((name) => !CLOUD_WORKAROUNDS.includes(name)),
    ),
  ];
  const uriOf = (group: string, name: string): string =>
    `${LIBRARY_PREFIX}${group}/${name}.js`;

  it('ships its workaround scripts with @kind onprem, in both sets, but the cloud ones with @kind cloud', () => {
    assert.ok(workarounds.length > 0);
    for (const script of shipped.scripts) {
      if (script.group !== 'workaround') continue;
      assert.equal(
        script.header.kind,
        CLOUD_WORKAROUNDS.includes(script.name) ? 'cloud' : 'onprem',
        script.name,
      );
    }
    for (const name of CLOUD_WORKAROUNDS) {
      for (const set of ['core', 'compact'] as const) {
        assert.ok(
          shipped.scripts.some(
            (script) => script.name === name && script.set === set,
          ),
          `${name} in ${set}`,
        );
      }
    }
  });

  for (const set of ['core', 'compact'] as const) {
    it(`${set}: abapgit-branch-info is listed on ABAP Cloud alone, under --allow-workaround, on rw and on ro`, async () => {
      const sets =
        set === 'compact'
          ? [compactSet, compactReadOnlySet]
          : [fullToolSet, fullReadOnlyToolSet];
      for (const chosen of sets) {
        const uri = uriOf('workaround', 'abapgit-branch-info');
        const cloud = await viewOf({
          set: chosen,
          temporaryObjects: true,
          systemType: 'cloud',
        });
        assert.ok(
          library.list(cloud).some((entry) => entry.uri === uri),
          `${uri} on cloud`,
        );
        assert.ok(library.read(uri, cloud) !== undefined, uri);
        // Without the flag, and on premise, it is not there.
        for (const view of [
          await viewOf({ set: chosen, systemType: 'cloud' }),
          await viewOf({ set: chosen, temporaryObjects: true }),
        ]) {
          assert.equal(library.read(uri, view), undefined, uri);
          assert.equal(
            library.list(view).some((entry) => entry.uri === uri),
            false,
          );
        }
      }
    });
  }

  for (const set of ['core', 'compact'] as const) {
    it(`${set}: every workaround script is listed and read on onprem only, never on cloud or with no kind`, async () => {
      // Data tools and temporary objects on: a route of every workaround
      // script runs (read-modifications reads by the SQL read alone,
      // read-class-enhancement only through the class); a script none of
      // whose routes runs is not listed.
      const served =
        set === 'compact'
          ? { set: compactSet, dataTools: true, temporaryObjects: true }
          : { dataTools: true, temporaryObjects: true };
      const onprem = await viewOf(served);
      const listed = library.list(onprem).map((entry) => entry.uri);
      for (const name of workarounds) {
        const uri = uriOf('workaround', name);
        assert.ok(listed.includes(uri), `${uri} on onprem`);
        assert.ok(library.read(uri, onprem) !== undefined, uri);
      }
      // The set ro serves them too: the class tools are optional.
      const readOnly = await viewOf({
        set: set === 'compact' ? compactReadOnlySet : fullReadOnlyToolSet,
        dataTools: true,
        temporaryObjects: true,
      });
      const listedOnRo = library.list(readOnly).map((entry) => entry.uri);
      for (const name of workarounds) {
        const uri = uriOf('workaround', name);
        assert.ok(listedOnRo.includes(uri), `${uri} on ro`);
      }
      for (const systemType of ['cloud', 'none'] as const) {
        const view = await viewOf({ ...served, systemType });
        const shown = library.list(view).map((entry) => entry.uri);
        for (const name of workarounds) {
          const uri = uriOf('workaround', name);
          assert.equal(shown.includes(uri), false, `${uri} on ${systemType}`);
          assert.equal(library.read(uri, view), undefined, uri);
        }
        // On cloud the catalog holds the cloud workarounds alone.
        const catalog = library.read(`${LIBRARY_PREFIX}workaround`, view);
        if (systemType === 'none') {
          assert.equal(catalog, undefined, 'the workaround catalog, no kind');
        } else {
          assert.ok(catalog !== undefined && 'text' in catalog);
          for (const name of workarounds) {
            assert.equal(catalog.text.includes(`\n## ${name}\n`), false, name);
          }
        }
        const { client } = await clientFor({ ...served, systemType, library });
        try {
          const uri = uriOf('workaround', workarounds[0] ?? '');
          const read =
            set === 'compact'
              ? await client.call('HandlerResource', { action: 'read', uri })
              : await client.call('ReadResource', { uri });
          assert.equal(read.payload.error, 'resource_not_available');
        } finally {
          await client.close();
        }
      }
    });
  }

  it('compact: a workaround script stays listed where HandlerWrite create CLASS is denied: its class is optional, the denial is met at the call', async () => {
    const served = {
      set: compactSet,
      dataTools: true,
      temporaryObjects: true,
      denied: ['HandlerWrite.create.CLASS'],
    };
    const view = await viewOf(served);
    assert.ok(view.scriptTools.has('HandlerWrite'));
    for (const name of workarounds) {
      assert.ok(
        library.read(uriOf('workaround', name), view) !== undefined,
        name,
      );
    }
  });

  it('a @kind onprem script is listed and run on onprem, hidden on cloud and with no kind; on legacy no script is, since no code runs there', async () => {
    // Calls only tools a legacy server lists: the kind and the code-run
    // capability alone decide.
    const code = [
      '/**',
      ' * @script on-premise',
      ' * @description Stores a note. Returns a resource URI; stores one resource.',
      ' * @input {"type": "object", "properties": {}}',
      ' * @output {"type": "string", "description": "A resource URI."}',
      ' * @calls WriteResource',
      ' * @kind onprem',
      ' * @set core',
      ' * @group gk',
      ' */',
      "return 'ok';",
    ].join('\n');
    const header = parseHeader(code);
    assert.ok(!('problems' in header), JSON.stringify(header));
    const own = scriptLibraryProvider({
      scripts: [{ group: 'gk', set: 'core', name: 'on-premise', header, code }],
      useTexts: {},
    });
    const uri = uriOf('gk', 'on-premise');
    const onprem = await viewOf({ systemType: 'onprem' });
    assert.ok(own.read(uri, onprem) !== undefined, 'read on onprem');
    assert.deepEqual(
      own.list(onprem).map((entry) => entry.uri),
      [`${LIBRARY_PREFIX}gk`, uri],
    );
    for (const systemType of ['cloud', 'none'] as const) {
      assert.equal(own.read(uri, await viewOf({ systemType })), undefined);
    }
    // legacy reads as on premise, but no code runs there (owner,
    // 2026-12-15): no library script is shown, its kind notwithstanding.
    const legacy = await viewOf({ systemType: 'legacy' });
    assert.equal(legacy.systemKind, 'onprem');
    assert.equal(legacy.codeRuns, false);
    assert.equal(own.read(uri, legacy), undefined, 'hidden on legacy');
    assert.deepEqual(own.list(legacy), []);
    const { client, stand: s } = await clientFor({
      systemType: 'onprem',
      library: own,
    });
    try {
      const start = client.call('RunScript', {
        script_uri: uri,
        args: {},
        wait: false,
      });
      const child = await running(s, 0);
      assert.equal((await start).payload.state, 'running');
      assert.equal(programOf(child), code);
      child.done('ok');
    } finally {
      await client.close();
    }
    for (const name of workarounds) {
      assert.equal(library.read(uriOf('workaround', name), legacy), undefined);
    }
  });

  /** A fixture script of `analysis` that runs the scripts `runs` by their URI. */
  function composer(name: string, runs: readonly string[]): LibraryScript {
    const code = [
      '/**',
      ` * @script ${name}`,
      ' * @description Runs the corpus. Returns a resource URI; stores nothing.',
      ' * @input {"type": "object", "properties": {}}',
      ' * @output {"type": "string", "description": "A resource URI."}',
      ' * @calls RunScript',
      ...runs.map((path) => ` * @runs ${path}`),
      ' * @set core',
      ' * @group analysis',
      ' */',
      "await mcp.call('RunScript', { script_uri: 'mcp-abap://library/analysis/corpus.js' });",
    ].join('\n');
    const header = parseHeader(code);
    assert.ok(!('problems' in header), JSON.stringify(header));
    return { group: 'analysis', set: 'core', name, header, code };
  }

  it('@runs: visible where each script it runs is and a script may run a script, hidden otherwise', async () => {
    const composing = composer('composing', ['analysis/corpus']);
    const own = scriptLibraryProvider({
      scripts: [...shipped.scripts, composing],
      useTexts: shipped.useTexts,
    });
    const uri = uriOf('analysis', 'composing');
    const corpus = uriOf('analysis', 'corpus');
    const open = await viewOf({ nestingDepth: 1 });
    assert.ok(own.read(uri, open) !== undefined, 'served where all can run');
    // Nesting depth 0: a script may not run a script.
    const flat = await viewOf({ nestingDepth: 0 });
    assert.ok(own.read(corpus, flat) !== undefined, 'corpus itself stays');
    assert.equal(own.read(uri, flat), undefined);
    // corpus.js hidden (a tool it calls denied): so is the script running it.
    const noCorpus = await viewOf({ denied: ['GetPackageContents'] });
    assert.equal(own.read(corpus, noCorpus), undefined);
    assert.equal(own.read(uri, noCorpus), undefined);
    // A script it names that the library does not hold, or a cycle: hidden.
    const missing = composer('missing', ['analysis/nothing']);
    const cycleA = composer('cycle-a', ['analysis/cycle-b']);
    const cycleB = composer('cycle-b', ['analysis/cycle-a']);
    const broken = scriptLibraryProvider({
      scripts: [...shipped.scripts, missing, cycleA, cycleB],
      useTexts: shipped.useTexts,
    });
    for (const name of ['missing', 'cycle-a', 'cycle-b']) {
      assert.equal(broken.read(uriOf('analysis', name), open), undefined, name);
    }
  });
});
