/**
 * The guides (spec §3) as a server serves them: each case reads the guides
 * through the provider with the view a real server instance builds for one
 * of lib's tool sets under an access configuration. A guide follows the
 * same access decision the dispatcher enforces: a denied tool is neither
 * listed nor described, and a guide with nothing left is neither listed
 * nor read.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { ProviderView } from '@mcp-abap-adt/lib/embeddable';
import { fullToolSet, tinyToolSet } from '@mcp-abap-adt/lib/tool-set';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import {
  COMPACT_OPERATIONS,
  CORE_CLASSES,
  GUIDE_PREFIX,
  guidesProvider,
} from '../index';
import { compactSet, type Served, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const provider = guidesProvider();
const uriOf = (name: string): string => `${GUIDE_PREFIX}${name}`;

function listed(view: ProviderView): string[] {
  return provider.list(view).map((entry) => entry.uri);
}

/** The text of the guide `name`, which must be served. */
function textOf(view: ProviderView, name: string): string {
  const read = provider.read(uriOf(name), view);
  assert.ok(read !== undefined, `${name} is served`);
  assert.equal(read.entry.uri, uriOf(name));
  assert.equal(read.entry.bytes, Buffer.byteLength(read.text, 'utf8'));
  return read.text;
}

/** The block of a compact guide's tool `name`: from its heading to the next. */
function blockOf(text: string, name: string): string {
  const start = text.indexOf(`\n### ${name}\n`);
  assert.ok(start !== -1, `${name} is listed`);
  const next = text.indexOf('\n### ', start + 1);
  const tableStart = text.indexOf('\n## ', start + 1);
  const ends = [next, tableStart].filter((at) => at !== -1);
  return text.slice(start, ends.length === 0 ? undefined : Math.min(...ends));
}

/** The line of `block` that starts with `head`. */
function lineOf(block: string, head: string): string | undefined {
  return block.split('\n').find((line) => line.startsWith(head));
}

async function core(served: Served = {}): Promise<ProviderView> {
  return viewOf(fullToolSet, served);
}

async function compact(served: Served = {}): Promise<ProviderView> {
  return viewOf(compactSet, served);
}

describe('the guides on core', () => {
  it('serve one guide per object class, the index, scripts and tool-search', async () => {
    const view = await core();
    const uris = listed(view);
    for (const name of [
      'index',
      'scripts',
      'tool-search',
      ...Object.keys(CORE_CLASSES),
    ]) {
      assert.ok(uris.includes(uriOf(name)), name);
    }
    assert.equal(provider.prefix, 'mcp-abap://guide/');
  });

  it('leave a denied tool out of its class guide', async () => {
    const open = textOf(await core(), 'class-interface');
    assert.ok(open.includes('CreateClass'));
    const text = textOf(
      await core({ denied: ['CreateClass'] }),
      'class-interface',
    );
    assert.equal(text.includes('CreateClass'), false);
    assert.ok(text.includes('GetClass'));
  });

  it('neither list nor read a class guide whose every tool is denied', async () => {
    const rap = CORE_CLASSES.rap;
    assert.ok(rap !== undefined);
    const view = await core({ denied: rap });
    assert.equal(listed(view).includes(uriOf('rap')), false);
    assert.equal(provider.read(uriOf('rap'), view), undefined);
    assert.equal(textOf(view, 'index').includes(uriOf('rap')), false);
  });

  it('list in the index exactly the guides served', async () => {
    for (const view of [
      await core(),
      await core({ denied: [...(CORE_CLASSES.rap ?? [])] }),
      await compact(),
    ]) {
      const index = textOf(view, 'index');
      const inIndex = index
        .split('\n')
        .filter((line) => line.startsWith('- `'))
        .map((line) => line.slice(3, line.indexOf('`', 3)));
      const served = listed(view).filter((uri) => uri !== uriOf('index'));
      assert.deepEqual(inIndex, served);
    }
  });

  it('answer nothing for a URI outside the guides', async () => {
    const view = await core();
    assert.equal(provider.read(uriOf('no-such-guide'), view), undefined);
    assert.equal(
      provider.read('mcp-abap://library/analytics', view),
      undefined,
    );
  });
});

describe('the guides on compact', () => {
  it('serve one guide per operation', async () => {
    const uris = listed(await compact());
    for (const name of Object.keys(COMPACT_OPERATIONS)) {
      assert.ok(uris.includes(uriOf(name)), name);
    }
    assert.equal(uris.includes(uriOf('class-interface')), false);
  });

  it('show a tool only with the values its registered schema still offers', async () => {
    const open = blockOf(textOf(await compact(), 'read'), 'HandlerGet');
    assert.ok(open.includes('`CLASS`'));
    const block = blockOf(
      textOf(await compact({ denied: ['HandlerGet.CLASS'] }), 'read'),
      'HandlerGet',
    );
    assert.equal(block.includes('`CLASS`'), false);
    assert.ok(block.includes('`PROGRAM`'));
  });

  it('neither list nor read an operation guide whose every tool is denied', async () => {
    const tools = (COMPACT_OPERATIONS.debugger ?? []).map(
      (entry) => entry.tool,
    );
    assert.ok(tools.length > 0);
    const view = await compact({ denied: tools });
    assert.equal(listed(view).includes(uriOf('debugger')), false);
    assert.equal(provider.read(uriOf('debugger'), view), undefined);
  });

  it('count a restricted entry with none of its values left as absent', async () => {
    const view = await compact({
      denied: [
        'HandlerSystem.search_object',
        'HandlerSystem.search_source',
        'HandlerSystem.where_used',
      ],
    });
    assert.ok(view.modelTools.has('HandlerSystem'));
    assert.equal(listed(view).includes(uriOf('search')), false);
    assert.equal(provider.read(uriOf('search'), view), undefined);
  });

  it('list only the restricted values of a restricted entry', async () => {
    const block = blockOf(textOf(await compact(), 'search'), 'HandlerSystem');
    for (const value of ['search_object', 'search_source', 'where_used']) {
      assert.ok(block.includes(`\`${value}\``), value);
    }
    assert.equal(block.includes('`package_tree`'), false);
  });

  it('carry the particulars table of change', async () => {
    const text = textOf(await compact(), 'change');
    assert.ok(text.includes('| Object type | What is particular |'));
    assert.ok(text.includes('| `CLASS` |'));
    // A pipe inside a note is escaped, so every row keeps its two cells.
    assert.ok(text.includes('`GROUP\\|MODULE`'), text);
  });

  it('list a value only a script may use under scripts, not under the model', async () => {
    const view = await compact({ scriptOnly: ['HandlerGet.CLASS'] });
    const block = blockOf(textOf(view, 'read'), 'HandlerGet');
    const model = lineOf(block, '- object_type:');
    const script = lineOf(block, '- From a script only:');
    assert.ok(model !== undefined && script !== undefined, block);
    assert.equal(model.includes('`CLASS`'), false);
    assert.ok(model.includes('`PROGRAM`'));
    assert.ok(script.includes('`CLASS`'));
  });

  it('give an example of each tool’s arguments', async () => {
    const block = blockOf(textOf(await compact(), 'read'), 'HandlerGetPartial');
    assert.ok(
      lineOf(block, '- Example: `HandlerGetPartial({ object_type:') !==
        undefined,
      block,
    );
  });
});

describe('the guides on tiny', () => {
  it('show a script-only tool with its call from a script', async () => {
    const view = await viewOf(tinyToolSet);
    assert.equal(view.modelTools.has('GetClass'), false);
    const text = textOf(view, 'class-interface');
    assert.ok(text.includes("mcp.call('GetClass', {"), text.slice(0, 2000));
  });
});

describe('the scripts guide', () => {
  it('names WriteScript only where the model has it', async () => {
    assert.ok(textOf(await core(), 'scripts').includes('WriteScript'));
    const text = textOf(await core({ denied: ['WriteScript'] }), 'scripts');
    assert.equal(text.includes('WriteScript'), false);
  });

  it('names the compact run tools and a HandlerGet example on compact', async () => {
    const text = textOf(await compact(), 'scripts');
    assert.ok(text.includes('HandlerScriptRun'));
    assert.ok(text.includes('HandlerScriptRuns'));
    assert.ok(text.includes("mcp.call('HandlerGet', { object_type: '"), text);
    assert.equal(text.includes('RunScript'), false);
  });

  it('leaves out a run tool the view lacks', async () => {
    const text = textOf(await core({ denied: ['RunScripts'] }), 'scripts');
    assert.ok(text.includes('RunScript'));
    assert.equal(text.includes('RunScripts'), false);
  });

  it('names the session keys of the view', async () => {
    const text = textOf(await core({ parallelCalls: 4 }), 'scripts');
    assert.ok(text.includes('`{ session: n }` (n from 0 to 3)'), text);
  });

  it('starts with the owner-approved title and goal', async () => {
    const text = textOf(await core(), 'scripts');
    assert.ok(
      text.startsWith(
        "# Working with scripts\n\nGoal: the task's result in the fewest model turns. Check the result answers the task before you stop.\n",
      ),
    );
  });
});

describe('the tool-search guide', () => {
  it('leaves a denied tool out', async () => {
    assert.ok(
      textOf(await core(), 'tool-search').includes('### CreateClass\n'),
    );
    const text = textOf(await core({ denied: ['CreateClass'] }), 'tool-search');
    assert.equal(text.includes('CreateClass'), false);
  });

  it('carries each listed tool’s keywords and semantic text', async () => {
    const view = await core();
    const search = view.modelTools.get('GetClass')?.search;
    assert.ok(search !== undefined);
    const block = blockOf(textOf(view, 'tool-search'), 'GetClass');
    for (const keyword of search.keywords)
      assert.ok(block.includes(keyword), keyword);
    assert.ok(block.includes(search.semantic));
  });
});

describe('fixed words name a tool only where the caller has it', () => {
  it('the index names ReadResource only where the model has it', async () => {
    assert.ok(textOf(await core(), 'index').includes('ReadResource'));
    const text = textOf(await core({ denied: ['ReadResource'] }), 'index');
    assert.equal(text.includes('ReadResource'), false);
  });

  it('a compact tool carries no description sentence, only its values and example', async () => {
    const view = await compact({
      denied: ['HandlerSystem.search_source', 'HandlerSystem.where_used'],
    });
    const block = blockOf(textOf(view, 'search'), 'HandlerSystem');
    const lines = block.split('\n').filter((line) => line !== '');
    assert.equal(lines[0], '### HandlerSystem');
    for (const line of lines.slice(1)) assert.ok(line.startsWith('- '), line);
    assert.equal(block.includes('package'), false, block);
  });

  it('the scripts guide offers a run by URI only where the caller may run one', async () => {
    const open = textOf(await core(), 'scripts');
    assert.ok(open.includes('**Library script first.**'));
    assert.ok(open.includes("mcp.call('RunScript', { script_uri"));
    const text = textOf(await core({ denied: ['ReadResource'] }), 'scripts');
    assert.equal(text.includes('Library script first'), false, text);
    assert.equal(text.includes('script_uri'), false, text);
    assert.equal(text.includes('library'), false, text);
  });

  it('the scripts guide names a debugger wait only where the script schema offers it', async () => {
    assert.ok(textOf(await compact(), 'scripts').includes('`listen`'));
    const text = textOf(
      await compact({ denied: ['HandlerDebugSession.listen'] }),
      'scripts',
    );
    assert.equal(text.includes('listen'), false, text);
    assert.ok(textOf(await core(), 'scripts').includes('`DebugWait`'));
    const coreText = textOf(await core({ denied: ['DebugWait'] }), 'scripts');
    assert.equal(coreText.includes('DebugWait'), false, coreText);
  });
});

describe('the re-review', () => {
  it('a compact run example takes script_uri only where the caller may run by URI', async () => {
    const open = textOf(await compact(), 'scripts-resources');
    assert.ok(blockOf(open, 'HandlerScriptRun').includes('script_uri'));
    const view = await compact({ denied: ['ReadResource'] });
    const text = textOf(view, 'scripts-resources');
    for (const tool of ['HandlerScriptRun', 'HandlerScriptRuns']) {
      const block = blockOf(text, tool);
      assert.equal(block.includes('script_uri'), false, block);
      assert.ok(block.includes("script: '"), block);
    }
  });

  it('the debugger wait is advised only where a script can start its debug session', async () => {
    const text = textOf(
      await core({ denied: ['DebugStartListener', 'DebugTakeOverListener'] }),
      'scripts',
    );
    assert.equal(text.includes('DebugWait'), false, text);
    const one = textOf(
      await core({ denied: ['DebugStartListener'] }),
      'scripts',
    );
    assert.ok(one.includes('`DebugWait`'), one);
  });

  it('a compact tool without dispatch values keeps its first description sentence', async () => {
    const view = await compact();
    const tool = view.modelTools.get('HandlerUnitTestRun');
    assert.ok(tool !== undefined);
    const block = blockOf(textOf(view, 'check-test'), 'HandlerUnitTestRun');
    const lines = block.split('\n').filter((line) => line !== '');
    assert.equal(lines[0], '### HandlerUnitTestRun');
    assert.ok(lines[1] !== undefined && !lines[1].startsWith('- '), block);
    assert.ok(tool.description.startsWith(lines[1] ?? '-'), block);
  });
});

describe('the instruction lines', () => {
  it('name the index and the scripts guide', () => {
    for (const setKind of ['core', 'compact'] as const) {
      const lines = provider.instructionLines?.(setKind) ?? [];
      assert.equal(lines.length, 2);
      assert.ok(lines[0]?.includes('mcp-abap://guide/index'));
      assert.ok(lines[1]?.includes('mcp-abap://guide/scripts'));
    }
  });
});
