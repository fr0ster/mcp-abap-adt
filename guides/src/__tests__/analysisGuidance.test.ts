/**
 * The guidance the comparison runs asked for (2026-12-13): the scripts hint
 * says how to read an `mcp.call` answer and not to re-read what the corpus
 * read; the where-used hints name a function module `GROUP|MODULE`; the
 * instructions name the catalog of the analysis scripts; the logs
 * workaround points to compact's runtime feeds.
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

const LIBRARY = 'mcp-abap://library/analysis';

/** A library serving the analysis catalog and the scripts named, nothing else. */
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
  'where-used',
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

describe('the logs workaround', () => {
  it('points to both compact runtime feeds', async () => {
    const logs = textOf(
      guidesProvider(),
      await viewOf(compactSet),
      'workaround/logs',
    );
    assert.ok(logs.includes('`HandlerFeed`'), logs);
    assert.ok(logs.includes(`${GUIDE_PREFIX}tools/runtime-trace`), logs);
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
  it('name a function module GROUP|MODULE on core, its group in parent_name on compact', async () => {
    const core = textOf(
      guidesProvider(),
      await viewOf(fullToolSet),
      'tools/search',
    );
    assert.ok(core.includes('`GROUP|MODULE`'), core);
    // HandlerSearch's where_used names the group in parent_name (contract).
    const compact = textOf(
      guidesProvider(),
      await viewOf(compactSet),
      'tools/search',
    );
    assert.ok(
      compact.includes('its group, when known, in `parent_name`'),
      compact,
    );
  });
});

describe('the instructions', () => {
  it('send to the ready scripts first where scripts run', () => {
    const library = scriptLibraryProvider();
    for (const setKind of ['core', 'compact'] as const) {
      const linesOf = (scriptRuns: boolean) =>
        (
          guidesProvider({ library }).instructionLines?.(setKind, {
            scriptRuns,
          }) ?? []
        ).join('\n');
      // Compact's FindScript is HandlerScript's find (2026-12-27).
      const finder =
        setKind === 'compact' ? 'HandlerScript find' : 'FindScript';
      assert.ok(linesOf(true).includes(finder), linesOf(true));
      assert.ok(!linesOf(false).includes(finder), linesOf(false));
      assert.ok(!linesOf(false).includes('library'), linesOf(false));
    }
  });
});

describe('a chain of library scripts in one script', () => {
  it('is the scripts hint’s recipe, with the set’s run tool, where a script may run a URI', async () => {
    for (const [view, call] of [
      [await viewOf(fullToolSet), "mcp.call('RunScript', { script_uri"],
      [
        await viewOf(compactSet),
        "mcp.call('HandlerScript', { action: 'run', runs: [{ script_uri",
      ],
    ] as const) {
      const text = textOf(guidesProvider({ library: FULL }), view, 'scripts');
      assert.ok(text.includes('**Run a library chain in one script.**'), text);
      assert.ok(text.includes(call), text);
    }
  });

  it('is not offered where a script may not run scripts', async () => {
    const view = await viewOf(fullToolSet, { nestingDepth: 0 });
    const provider = guidesProvider({ library: FULL });
    const text = textOf(provider, view, 'scripts');
    assert.equal(text.includes('library chain'), false, text);
  });
});

describe('the granular reads (owner, 2026-12-17)', () => {
  const alone = guidesProvider();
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
        "- By name: `HandlerRead({ object_type: 'CLASS', object_name: 'ZCL_DEMO', part: 'elements', list: 'METHODS' })`",
      ),
      classHint,
    );
    const program = textOf(alone, view, 'tools/program-include');
    assert.ok(
      program.includes("include: '<the include the list names it under>'"),
    );
    assert.ok(program.includes('start_line: 120, end_line: 160'), program);
    // The class's partial reads denied: the interface's partial read keeps
    // the tool's own advice and no class example.
    const noClass = await viewOf(compactSet, {
      denied: ['HandlerRead.CLASS.outline', 'HandlerRead.CLASS.elements'],
    });
    const narrowed = textOf(alone, noClass, 'tools/class-interface');
    assert.ok(narrowed.includes('### HandlerRead'), narrowed);
    assert.ok(narrowed.includes('`outline_view` `kinds`'), narrowed);
    assert.equal(narrowed.includes('`METHOD_BODY`'), false, narrowed);
    assert.equal(narrowed.includes("list: 'METHODS'"), false, narrowed);
  });
});
