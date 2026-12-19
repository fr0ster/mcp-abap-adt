/**
 * The guidance the comparison runs asked for (2026-12-13): the analytics use
 * cases start from the corpus `root`, take evidence with the excerpt script
 * and the impact from the impact script, each named only where the library
 * serves it; a use case documents a development; the scripts hint says how
 * to read an `mcp.call` answer and not to re-read what the corpus read; the
 * where-used hints name a function module `GROUP|MODULE`; the instructions
 * name the two analytics use cases to read first.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type {
  ProviderEntry,
  ProviderView,
  ResourceProvider,
} from '@mcp-abap-adt/lib/embeddable';
import { fullToolSet } from '@mcp-abap-adt/lib/tool-set';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { tinyToolSet } from '../../../src/__tests__/helpers/tinySets';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { GUIDE_PREFIX, guidesProvider, TOOL_GROUPS } from '../index';
import { compactSet, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const LIBRARY = 'mcp-abap://library/analytics';

/** A library serving the analytics catalog and the scripts named, nothing else. */
function stubLibrary(names: readonly string[]): ResourceProvider {
  const entryOf = (uri: string, kind: 'catalog' | 'script'): ProviderEntry => ({
    uri,
    kind,
    description: uri,
    bytes: 1,
    mime_type: 'text/plain',
  });
  const uris = names.map((name) => `${LIBRARY}/${name}.js`);
  return {
    prefix: 'mcp-abap://library/',
    list: () => [entryOf(LIBRARY, 'catalog')],
    read: (uri) => {
      if (uri === LIBRARY) return { entry: entryOf(uri, 'catalog'), text: '#' };
      return uris.includes(uri)
        ? { entry: entryOf(uri, 'script'), text: '//' }
        : undefined;
    },
  };
}

const FULL = stubLibrary([
  'corpus',
  'call-graph',
  'dependency-graph',
  'excerpt',
  'impact',
]);

function textOf(
  provider: ResourceProvider,
  view: ProviderView,
  name: string,
): string {
  const read = provider.read(`${GUIDE_PREFIX}${name}`, view);
  assert.ok(read !== undefined, `${name} is served`);
  return read.text;
}

describe('the analytics use cases', () => {
  it('offers the merged workflows while keeping their workaround pages readable', async () => {
    const view = await viewOf(fullToolSet);
    const provider = guidesProvider({ library: scriptLibraryProvider() });
    const run = textOf(provider, view, 'usecase/development/run-code');
    const incident = textOf(
      provider,
      view,
      'usecase/support/diagnose-incident',
    );
    const debug = textOf(provider, view, 'usecase/support/debug');
    assert.ok(run.includes(`${GUIDE_PREFIX}workaround/run-sequence`), run);
    assert.ok(incident.includes(`${GUIDE_PREFIX}workaround/logs`), incident);
    assert.ok(debug.includes('To reproduce a short dump'), debug);
    assert.ok(!incident.includes('To reproduce a short dump'), incident);
  });

  it('diagnose-incident and the logs workaround point to both compact runtime feeds', async () => {
    const view = await viewOf(compactSet);
    const provider = guidesProvider();
    const incident = textOf(
      provider,
      view,
      'usecase/support/diagnose-incident',
    );
    const feed = incident
      .split('\n')
      .find((line) => line.includes('`feed_type`'));
    assert.ok(feed !== undefined, incident);
    assert.ok(feed.includes('`system_messages`'), feed);
    assert.ok(feed.includes('`gateway_errors`'), feed);
    assert.ok(feed.includes('`HandlerDumpList`'), feed);
    const logs = textOf(provider, view, 'workaround/logs');
    assert.ok(logs.includes('`HandlerDumpList`'), logs);
    assert.ok(logs.includes(`${GUIDE_PREFIX}tools/runtime-trace`), logs);
  });

  it('start the corpus from a root, not an objects scope', async () => {
    const view = await viewOf(fullToolSet);
    const provider = guidesProvider({ library: scriptLibraryProvider() });
    for (const name of ['understand-development', 'change-impact']) {
      const text = textOf(provider, view, `usecase/analytics/${name}`);
      assert.equal(text.includes('objects scope'), false, text);
      assert.ok(text.includes('`root`'), text);
    }
  });

  it('take evidence with the excerpt script and the impact with the impact script, where the library serves them', async () => {
    const view = await viewOf(fullToolSet);
    const served = guidesProvider({ library: FULL });
    const explain = textOf(
      served,
      view,
      'usecase/analytics/understand-development',
    );
    assert.ok(explain.includes(`\`${LIBRARY}/excerpt.js\``), explain);
    const impact = textOf(served, view, 'usecase/analytics/change-impact');
    assert.ok(impact.includes(`\`${LIBRARY}/impact.js\``), impact);
    assert.ok(impact.includes(`\`${LIBRARY}/excerpt.js\``), impact);
    const without = guidesProvider({
      library: stubLibrary(['corpus', 'call-graph', 'dependency-graph']),
    });
    for (const name of ['understand-development', 'change-impact']) {
      const text = textOf(without, view, `usecase/analytics/${name}`);
      assert.equal(text.includes('excerpt'), false, text);
      assert.equal(text.includes('impact.js'), false, text);
    }
  });

  it('change-impact reads no where-used list and searches no source by hand where the library covers them', async () => {
    const view = await viewOf(fullToolSet);
    const steps = (provider: ResourceProvider) =>
      textOf(provider, view, 'usecase/analytics/change-impact');
    const impactSteps = (page: string) =>
      page
        .split('\n')
        .filter((line) => !line.includes('For a list-only request, search'));
    // The impact script reads the where-used lists and the corpus lists the
    // dynamic call candidates. Only the list-only route can search directly.
    const full = steps(guidesProvider({ library: FULL }));
    assert.equal(full.includes('List where the object is used.'), false, full);
    assert.equal(
      impactSteps(full).some((line) => line.includes('SearchSource')),
      false,
      full,
    );
    assert.ok(
      full
        .split('\n')
        .some(
          (line) =>
            line.includes('For a list-only request, search') &&
            line.includes('dynamic uses of the name') &&
            line.includes('SearchSource'),
        ),
      full,
    );
    assert.ok(full.includes('dynamic call candidates the corpus lists'), full);
    // Without the impact script, where-used is listed directly.
    const noImpact = steps(
      guidesProvider({
        library: stubLibrary(['corpus', 'call-graph', 'dependency-graph']),
      }),
    );
    assert.ok(noImpact.includes('List where the object is used.'), noImpact);
    assert.equal(
      noImpact.includes('use the where-used list to collect direct users'),
      false,
      noImpact,
    );
    assert.equal(
      impactSteps(noImpact).some((line) => line.includes('SearchSource')),
      false,
      noImpact,
    );
    // Without the library, the source search is scoped to the object's own packages.
    const bare = steps(guidesProvider());
    const search = bare
      .split('\n')
      .find((line) => line.includes('SearchSource'));
    assert.ok(search !== undefined, bare);
    assert.ok(
      search.includes("Search the object's own packages only for the name"),
      search,
    );
    assert.ok(
      search.includes('where-used misses a name held in a variable'),
      search,
    );
  });

  it('understand-development reads text elements and field lists only when the question asks for them', async () => {
    const view = await viewOf(fullToolSet);
    const text = textOf(
      guidesProvider({ library: FULL }),
      view,
      'usecase/analytics/understand-development',
    );
    const lines = text.split('\n');
    const texts = lines.find((line) => line.includes('selection texts'));
    assert.ok(texts?.includes('Only when the question asks'), text);
    const fields = lines.find((line) => line.includes('full field list'));
    assert.ok(fields?.includes('Only when the question asks'), text);
  });

  it('document a development with both graphs and excerpts', async () => {
    const view = await viewOf(fullToolSet);
    const text = textOf(
      guidesProvider({ library: FULL }),
      view,
      'usecase/analytics/understand-development',
    );
    for (const name of [
      'corpus',
      'call-graph',
      'dependency-graph',
      'excerpt',
    ]) {
      assert.ok(text.includes(`\`${LIBRARY}/${name}.js\``), `${name}\n${text}`);
    }
    assert.ok(text.includes('transport'), text);
    assert.ok(text.includes('package'), text);
  });

  it('understand-development keeps the call graph when only that graph is served', async () => {
    const view = await viewOf(fullToolSet);
    const provider = guidesProvider({
      library: stubLibrary(['corpus', 'call-graph']),
    });
    const text = textOf(
      provider,
      view,
      'usecase/analytics/understand-development',
    );
    assert.ok(text.includes(`\`${LIBRARY}/call-graph.js\``), text);
    assert.equal(text.includes('dependency graph'), false, text);
  });
});

describe('the scripts hint', () => {
  it('says in one line that mcp.call answers the tool’s MCP result', async () => {
    for (const view of [await viewOf(fullToolSet), await viewOf(compactSet)]) {
      const text = textOf(guidesProvider(), view, 'scripts');
      const line = text.split('\n').find((each) => each.includes('MCP result'));
      assert.ok(line !== undefined, text);
      for (const field of ['`content`', '`structuredContent`', '`isError`']) {
        assert.ok(line.includes(field), `${field}\n${line}`);
      }
      // Which tools answer what: terse text by default, JSON at medium or
      // full, the structured answer's data, JSON text for the rest.
      for (const words of [
        '`detail` argument answers `terse` text by default',
        "JSON text with `detail: 'medium'`",
        "`structuredContent.answer` with `kind: 'answer'`, its `data`",
        'Any other tool answers JSON text',
      ]) {
        assert.ok(line.includes(words), `${words}\n${line}`);
      }
    }
  });

  it('takes evidence from the corpus, never re-reading what it read', async () => {
    const view = await viewOf(fullToolSet);
    const text = textOf(guidesProvider({ library: FULL }), view, 'scripts');
    assert.ok(text.includes(`\`${LIBRARY}/excerpt.js\``), text);
    assert.ok(text.includes('Never re-read from SAP'), text);
    assert.ok(text.includes('never return raw source'), text);
    // A library that serves the corpus but no excerpt script names none.
    const plain = textOf(
      guidesProvider({
        library: stubLibrary(['corpus', 'call-graph', 'dependency-graph']),
      }),
      view,
      'scripts',
    );
    assert.ok(plain.includes('Never re-read from SAP'), plain);
    assert.equal(plain.includes('excerpt.js'), false, plain);
  });
});

describe('result shapes', () => {
  it('appear on no core or compact tool hint', async () => {
    for (const view of [await viewOf(fullToolSet), await viewOf(compactSet)]) {
      for (const group of TOOL_GROUPS) {
        const text = guidesProvider().read(
          `${GUIDE_PREFIX}tools/${group}`,
          view,
        )?.text;
        if (text === undefined) continue;
        assert.equal(text.includes('Result:'), false, `${group}\n${text}`);
      }
    }
  });

  it('follow each mcp.call on tiny, from the output schema where one is registered', async () => {
    const view = await viewOf(tinyToolSet);
    let lines = 0;
    for (const group of TOOL_GROUPS) {
      const text = guidesProvider().read(
        `${GUIDE_PREFIX}tools/${group}`,
        view,
      )?.text;
      if (text === undefined) continue;
      for (const line of text.split('\n')) {
        if (!line.includes("`mcp.call('")) continue;
        lines += 1;
        // The result is on the tool's schema page the line links.
        assert.ok(line.includes('mcp-abap://guide/tool/'), line);
      }
    }
    assert.ok(lines > 0);
    const search =
      guidesProvider().read(`${GUIDE_PREFIX}tools/search`, view)?.text ?? '';
    const whereUsed = search
      .split('\n')
      .find((line) => line.startsWith('- **GetWhereUsed**'));
    assert.ok(
      whereUsed?.includes('mcp-abap://guide/tool/GetWhereUsed'),
      whereUsed,
    );
  });
});

describe('the where-used hints', () => {
  it('name a function module GROUP|MODULE', async () => {
    for (const view of [await viewOf(fullToolSet), await viewOf(compactSet)]) {
      const text = textOf(guidesProvider(), view, 'tools/search');
      assert.ok(text.includes('`GROUP|MODULE`'), text);
    }
  });
});

describe('the instructions', () => {
  it('name the two analytics use cases to read first', () => {
    for (const setKind of ['core', 'compact'] as const) {
      const lines =
        guidesProvider().instructionLines?.(setKind, { scriptRuns: true }) ??
        [];
      const line = lines.find((each) => each.includes('usecase/'));
      assert.ok(line !== undefined);
      assert.ok(
        line.includes(
          `${GUIDE_PREFIX}usecase/analytics/understand-development`,
        ),
      );
      assert.ok(
        line.includes(`${GUIDE_PREFIX}usecase/analytics/change-impact`),
      );
      assert.ok(line.includes('ReadResource'), line);
    }
  });
});

describe('a chain of library scripts in one script', () => {
  it('is the scripts hint’s recipe, with the set’s run tool, where a script may run a URI', async () => {
    for (const [view, run] of [
      [await viewOf(fullToolSet), 'RunScript'],
      [await viewOf(compactSet), 'HandlerScriptRun'],
    ] as const) {
      const text = textOf(guidesProvider({ library: FULL }), view, 'scripts');
      assert.ok(text.includes('**Run a library chain in one script.**'), text);
      assert.ok(text.includes(`mcp.call('${run}', { script_uri`), text);
    }
  });

  it('is not offered where a script may not run scripts: the use case keeps one direct run per script', async () => {
    const view = await viewOf(fullToolSet, { nestingDepth: 0 });
    const provider = guidesProvider({ library: FULL });
    const text = textOf(provider, view, 'scripts');
    assert.equal(text.includes('library chain'), false, text);
    const explain = textOf(
      provider,
      view,
      'usecase/analytics/understand-development',
    );
    assert.equal(explain.includes('one script of your own'), false, explain);
    assert.ok(explain.includes('one by one'), explain);
    const open = textOf(
      provider,
      await viewOf(fullToolSet),
      'usecase/analytics/understand-development',
    );
    assert.ok(open.includes('one script of your own'), open);
    assert.ok(open.includes(`\`${GUIDE_PREFIX}scripts\``), open);
  });
});

describe('the granular reads (owner, 2026-12-17)', () => {
  const alone = guidesProvider();
  /** The use cases that read source, by URI under the guide prefix. */
  const READING = [
    'usecase/analytics/understand-development',
    'usecase/analytics/change-impact',
    'usecase/development/change-activate',
    'usecase/support/debug',
    'usecase/support/diagnose-incident',
    'usecase/support/trace-profile',
  ];
  /** Those whose steps learn names from the lists first. */
  const LISTING = READING.filter(
    (name) =>
      !name.endsWith('diagnose-incident') && !name.endsWith('trace-profile'),
  );

  it('the use cases name the unit reads by name, and the lists where a step learns names — core', async () => {
    const view = await viewOf(fullToolSet);
    for (const name of READING) {
      const text = textOf(alone, view, name);
      for (const tool of [
        '`GetMethodBody`',
        '`GetFormBody`',
        '`GetEventBody`',
      ]) {
        assert.ok(text.includes(tool), `${name}: ${tool}\n${text}`);
      }
      // A unit no list names stays read by its address.
      assert.ok(text.includes('`GetSourcePart`'), `${name}\n${text}`);
      if (LISTING.includes(name)) {
        for (const list of [
          '`ListClassMethods`',
          '`ListProgramEvents`',
          '`ListProgramForms`',
        ]) {
          if (
            name.endsWith('understand-development') &&
            list === '`ListClassMethods`'
          )
            continue;
          assert.ok(text.includes(list), `${name}: ${list}\n${text}`);
        }
      }
    }
  });

  it('the use cases name HandlerGetPartial with its read and list values — compact', async () => {
    const view = await viewOf(compactSet);
    for (const name of READING) {
      const text = textOf(alone, view, name);
      assert.ok(
        text.includes('`HandlerGetPartial` `PROGRAM` read `EVENT_BODY`'),
        `${name}\n${text}`,
      );
      assert.ok(
        text.includes('`HandlerGetPartial` `CLASS` read `METHOD_BODY`'),
        `${name}\n${text}`,
      );
      if (LISTING.includes(name)) {
        assert.ok(
          text.includes('`HandlerGetPartial` `PROGRAM` list `EVENTS`'),
          `${name}\n${text}`,
        );
      }
    }
  });

  it('a search over a program user reaches its includes as objects of their own (review, 2026-12-17)', async () => {
    const view = await viewOf(fullToolSet);
    for (const [name, words] of [
      [
        'usecase/analytics/change-impact',
        'If you still do not know where the changed name appears',
      ],
      [
        'usecase/analytics/change-impact',
        'if you still do not know where the method or routine name appears',
      ],
    ] as const) {
      const line =
        textOf(alone, view, name)
          .split('\n')
          .find((each) => each.includes(words)) ?? '';
      assert.ok(
        line.includes(
          "A program's includes are objects of their own, reached by a mask of the name they share with the program",
        ),
        `${name}\n${line}`,
      );
      const structure = line.indexOf('lists and outline');
      assert.ok(structure >= 0 && structure < line.indexOf(words), line);
      assert.ok(line.includes('by name'), line);
    }
  });

  it('whole reads stay named where a step needs the whole object', async () => {
    const view = await viewOf(fullToolSet);
    const explain = textOf(
      alone,
      view,
      'usecase/analytics/understand-development',
    );
    for (const tool of [
      '`GetProgram`',
      '`GetInclude`',
      '`GetFunctionModule`',
    ]) {
      assert.ok(explain.includes(tool), `${tool}\n${explain}`);
    }
    const change = textOf(alone, view, 'usecase/development/change-activate');
    for (const tool of ['`GetClass`', '`GetProgram`', '`GetFunctionModule`']) {
      assert.ok(change.includes(tool), `${tool}\n${change}`);
    }
  });

  it('the hints say what each granular read answers and how large, and how a local or test class’s methods are read', async () => {
    const view = await viewOf(fullToolSet);
    const lineOf = (text: string, tool: string) =>
      text.split('\n').find((line) => line.startsWith(`- **${tool}** — `)) ??
      '';
    const classHint = textOf(alone, view, 'tools/class-interface');
    const methods = lineOf(classHint, 'ListClassMethods');
    // A line per method, not "small": CL_GUI_ALV_GRID's list is 17.5 KB
    // (bench, 2026-12-17); an implemented interface method has its
    // implementation line alone, its declaration in the interface.
    assert.ok(methods.includes('no source: a line per method'), methods);
    assert.ok(methods.includes('`IF~M`'), methods);
    assert.ok(
      lineOf(classHint, 'GetMethodSignature').includes(
        'its declaration is read there',
      ),
    );
    // The fix wave (2026-12-17): the list holds the local and test classes'
    // methods, read with local_class.
    assert.ok(methods.includes('each local and test class'), methods);
    assert.ok(lineOf(classHint, 'GetMethodBody').includes('`local_class`'));
    assert.ok(lineOf(classHint, 'GetMethodBody').includes('as large as it'));
    const program = textOf(alone, view, 'tools/program-include');
    for (const tool of ['ListProgramEvents', 'ListProgramForms']) {
      assert.ok(lineOf(program, tool).includes('no source: small'), tool);
    }
    for (const tool of ['GetEventBody', 'GetFormBody', 'GetProgramMain']) {
      assert.ok(lineOf(program, tool).includes('as large as it'), tool);
    }
    const outline = lineOf(program, 'GetObjectOutline');
    assert.ok(outline.includes('short refs'), outline);
    assert.ok(outline.includes('listed by name'), outline);
    const fn = textOf(alone, view, 'tools/function');
    assert.ok(
      lineOf(fn, 'GetFunctionModuleSignature').includes('small'),
      'signature',
    );
  });

  it('compact hints show the read and list values with examples; a group’s advice falls back to the tool’s own where its values are cut', async () => {
    const view = await viewOf(compactSet);
    const classHint = textOf(alone, view, 'tools/class-interface');
    assert.ok(classHint.includes('`list` `METHODS`'), classHint);
    assert.ok(classHint.includes('with `local_class`'), classHint);
    assert.ok(
      classHint.includes(
        "- By name: `HandlerGetPartial({ object_type: 'CLASS', object_name: 'ZCL_DEMO', list: 'METHODS' })`",
      ),
      classHint,
    );
    const program = textOf(alone, view, 'tools/program-include');
    assert.ok(
      program.includes("include: '<the include the list names it under>'"),
    );
    assert.ok(program.includes('start_line: 120, end_line: 160'), program);
    // The class type denied: the class's reads are gone, the interface's
    // partial read keeps the tool's own advice and no class example.
    const noClass = await viewOf(compactSet, {
      denied: ['HandlerGetPartial.CLASS'],
    });
    const narrowed = textOf(alone, noClass, 'tools/class-interface');
    assert.ok(narrowed.includes('### HandlerGetPartial'), narrowed);
    assert.ok(narrowed.includes('view `kinds`'), narrowed);
    assert.equal(narrowed.includes('`METHOD_BODY`'), false, narrowed);
    assert.equal(narrowed.includes("list: 'METHODS'"), false, narrowed);
  });
});
