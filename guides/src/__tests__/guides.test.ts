/**
 * The tool hints and the fixed guides (spec §7) as a server serves them:
 * each case reads the guides through the provider with the view a real
 * server instance builds for one of lib's tool sets under an access
 * configuration. A guide follows the same access decision the dispatcher
 * enforces: a denied tool is neither listed nor described, and a guide
 * with nothing left is neither listed nor read.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { ProviderView } from '@mcp-abap-adt/lib/embeddable';
import { fullToolSet } from '@mcp-abap-adt/lib/tool-set';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { tinyToolSet } from '../../../src/__tests__/helpers/tinySets';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { rfcViewOf } from '../../../src/lib/resources/providerView';
import {
  CORE_GROUP_TOOLS,
  GUIDE_PREFIX,
  guidesProvider,
  TOOL_GROUPS,
} from '../index';
import { firstSentence } from '../render';
import { compactSet, type Served, TOOL_SETS, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

// The guides as our launchers register them: with the library beside them.
const provider = guidesProvider({ library: scriptLibraryProvider() });
const uriOf = (name: string): string => `${GUIDE_PREFIX}${name}`;
const hintOf = (group: string): string => `tools/${group}`;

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

/** The block of a compact tool `name`: from its heading to the next. */
function blockOf(text: string, name: string): string {
  const start = text.indexOf(`\n### ${name}\n`);
  assert.ok(start !== -1, `${name} is listed`);
  const next = text.indexOf('\n### ', start + 1);
  const section = text.indexOf('\n## ', start + 1);
  const ends = [next, section].filter((at) => at !== -1);
  return text.slice(start, ends.length === 0 ? undefined : Math.min(...ends));
}

/** The line of `block` that starts with `head`. */
function lineOf(block: string, head: string): string | undefined {
  return block.split('\n').find((line) => line.startsWith(head));
}

async function core(served: Served = {}): Promise<ProviderView> {
  return viewOf(fullToolSet, served);
}

/**
 * `view` on an RFC destination with the operator's allow list `modules`:
 * its `rfc` as the server builds it (`rfcViewOf`) for a stated `rfc`.
 */
function onRfc(view: ProviderView, modules: readonly string[]): ProviderView {
  return { ...view, rfc: rfcViewOf('rfc', modules) };
}

async function compact(served: Served = {}): Promise<ProviderView> {
  return viewOf(compactSet, served);
}

describe('the tool hints', () => {
  it('are the same object-class groups on core and compact, under guide/tools/', async () => {
    for (const view of [await core(), await compact()]) {
      const uris = listed(view);
      for (const group of TOOL_GROUPS) {
        assert.ok(uris.includes(uriOf(hintOf(group))), group);
      }
    }
    assert.equal(provider.prefix, 'mcp-abap://guide/');
  });

  it('resolve every group on every server kind and transport', async () => {
    const missing: string[] = [];
    for (const [kind, set] of Object.entries(TOOL_SETS)) {
      for (const transport of ['stdio', 'http'] as const) {
        const view = await viewOf(set, { transport });
        for (const group of TOOL_GROUPS) {
          if (provider.read(uriOf(hintOf(group)), view) === undefined) {
            missing.push(`${kind} ${transport} ${group}`);
          }
        }
      }
    }
    assert.deepEqual(missing, []);
  });

  it('serve no guide at the old class or operation URIs', async () => {
    for (const view of [await core(), await compact()]) {
      for (const name of ['class-interface', 'read', 'change', 'search']) {
        assert.equal(provider.read(uriOf(name), view), undefined, name);
        assert.equal(listed(view).includes(uriOf(name)), false, name);
      }
    }
  });

  it('answer nothing for a URI outside the guides', async () => {
    const view = await core();
    assert.equal(provider.read(uriOf('tools/no-such-group'), view), undefined);
    assert.equal(provider.read('mcp-abap://library/analysis', view), undefined);
  });
});

describe('a tool hint on core', () => {
  it('leaves a denied tool out', async () => {
    const open = textOf(await core(), hintOf('class-interface'));
    assert.ok(open.includes('CreateClass'));
    const text = textOf(
      await core({ denied: ['CreateClass'] }),
      hintOf('class-interface'),
    );
    assert.equal(text.includes('CreateClass'), false);
    assert.ok(text.includes('GetClass'));
  });

  it('is neither listed, read nor indexed when its every tool is denied', async () => {
    const view = await core({ denied: CORE_GROUP_TOOLS.rap });
    assert.equal(listed(view).includes(uriOf(hintOf('rap'))), false);
    assert.equal(provider.read(uriOf(hintOf('rap')), view), undefined);
    assert.equal(textOf(view, 'index').includes(uriOf(hintOf('rap'))), false);
  });
});

describe('a tool hint on compact', () => {
  it('lists an object-type tool with the group’s object types only', async () => {
    const block = blockOf(
      textOf(await compact(), hintOf('program-include')),
      'HandlerRead',
    );
    assert.ok(block.includes('`PROGRAM`'), block);
    assert.ok(block.includes('`INCLUDE`'), block);
    assert.equal(block.includes('`CLASS`'), false, block);
  });

  it('keeps a tool’s other dispatch field whole', async () => {
    const block = blockOf(
      textOf(await compact(), hintOf('class-interface')),
      'HandlerWrite',
    );
    const actions = lineOf(block, '- action:');
    assert.ok(actions?.includes('`lock`') && actions.includes('`unlock`'));
    assert.ok(lineOf(block, '- object_type:')?.includes('`CLASS`'), block);
  });

  it('shows a tool only with the values its registered schema still offers', async () => {
    const block = blockOf(
      textOf(
        await compact({ denied: ['HandlerRead.CLASS'] }),
        hintOf('class-interface'),
      ),
      'HandlerRead',
    );
    assert.equal(block.includes('`CLASS`'), false);
    assert.ok(block.includes('`INTERFACE`'));
  });

  it('is neither listed nor read when its every tool is denied', async () => {
    const view = await compact({
      denied: ['HandlerDebug'],
    });
    assert.equal(listed(view).includes(uriOf(hintOf('debugger'))), false);
    assert.equal(provider.read(uriOf(hintOf('debugger')), view), undefined);
  });

  it('counts a restricted entry with none of its values left as absent', async () => {
    const view = await compact({
      denied: [
        'HandlerSearch.search_object',
        'HandlerSearch.search_source',
        'HandlerSearch.where_used',
        'HandlerSearch.keyword_documentation',
        'HandlerSearch.inactive_objects',
        'HandlerSearch.adt_types',
        'HandlerSearch.describe',
        'HandlerRead.TRANSFORMATION',
        'HandlerRead.ACCESS_CONTROL',
      ],
    });
    assert.ok(view.modelTools.has('HandlerSearch'));
    assert.ok(view.modelTools.has('HandlerSearch'));
    assert.equal(listed(view).includes(uriOf(hintOf('search'))), false);
  });

  it('lists only the group’s values of a restricted entry', async () => {
    const block = blockOf(
      textOf(await compact(), hintOf('search')),
      'HandlerSearch',
    );
    for (const value of ['search_object', 'search_source', 'where_used']) {
      assert.ok(block.includes(`\`${value}\``), value);
    }
    assert.equal(block.includes('`package_tree`'), false);
  });

  it('lists a value only a script may use under scripts, not under the model', async () => {
    const view = await compact({ scriptOnly: ['HandlerRead.CLASS'] });
    const block = blockOf(
      textOf(view, hintOf('class-interface')),
      'HandlerRead',
    );
    const model = lineOf(block, '- object_type:');
    const script = lineOf(block, '- From a script only:');
    assert.ok(model !== undefined && script !== undefined, block);
    assert.equal(model.includes('`CLASS`'), false);
    assert.ok(model.includes('`INTERFACE`'));
    assert.ok(script.includes('`CLASS`'));
  });

  it('gives an example of a tool’s arguments within the group', async () => {
    const block = blockOf(
      textOf(await compact(), hintOf('program-include')),
      'HandlerRead',
    );
    assert.equal(
      lineOf(block, '- Example:'),
      "- Example: `HandlerRead({ object_type: 'PROGRAM', object_name: 'ZDEMO' })`",
    );
  });
});

describe('a tool hint on tiny', () => {
  it('shows a script-only tool with its call from a script', async () => {
    const view = await viewOf(tinyToolSet);
    assert.equal(view.modelTools.has('GetClass'), false);
    const text = textOf(view, hintOf('class-interface'));
    assert.ok(text.includes("mcp.call('GetClass', {"), text.slice(0, 2000));
  });
});

describe('the scripts guide', () => {
  it('puts reuse and retention under the user’s direction', async () => {
    const view = await compact();
    const scriptGuide = textOf(view, 'scripts');
    assert.ok(scriptGuide.includes('decides which scripts to keep'));
    assert.ok(scriptGuide.includes('improve it and run it again'));
    const tools = textOf(view, hintOf('scripts-resources'));
    for (const name of ['HandlerResource']) {
      assert.ok(blockOf(tools, name).includes('the user chooses to keep'));
    }
    for (const name of ['WriteScript', 'WriteResource']) {
      assert.equal(tools.includes(`### ${name}\n`), false, name);
    }
  });

  it('names WriteScript only where the model has it', async () => {
    assert.ok(textOf(await core(), 'scripts').includes('WriteScript'));
    const text = textOf(await core({ denied: ['WriteScript'] }), 'scripts');
    assert.equal(text.includes('WriteScript'), false);
  });

  it('names the compact run tools and a HandlerRead example on compact', async () => {
    const text = textOf(await compact(), 'scripts');
    assert.ok(text.includes('HandlerScript'));
    assert.ok(text.includes("mcp.call('HandlerRead', { object_type: '"), text);
    assert.equal(text.includes('RunScript'), false);
  });

  it('leaves out a run tool the view lacks', async () => {
    const text = textOf(await core({ denied: ['RunScripts'] }), 'scripts');
    assert.ok(text.includes('RunScript'));
    assert.equal(text.includes('RunScripts'), false);
  });

  it('names mcp.rfcCall on an RFC destination: its allow list and its refusal', async () => {
    const text = textOf(onRfc(await core(), ['RFC_READ_TABLE']), 'scripts');
    for (const words of [
      '`await mcp.rfcCall(module, parameters)`',
      '`rfc.allow` in the config file',
      'allowed here: `RFC_READ_TABLE`',
      '`rfc_module_not_allowed`',
    ]) {
      assert.ok(text.includes(words), words);
    }
    assert.equal(text.includes('On a legacy system'), false, text);
  });

  it('on a legacy RFC destination mcp.rfcCall is how a script reads data; with no list, every call is refused', async () => {
    const text = textOf(
      onRfc(await core({ systemType: 'legacy' }), []),
      'scripts',
    );
    assert.ok(text.includes("it is how a script reads SAP's data"), text);
    assert.ok(text.includes('`rfc_allow_list_empty`'), text);
  });

  it('names no mcp.rfcCall over HTTP', async () => {
    for (const view of [
      await core(),
      {
        ...(await core()),
        rfc: rfcViewOf('http', ['RFC_READ_TABLE']),
      },
    ]) {
      assert.equal(textOf(view, 'scripts').includes('mcp.rfcCall'), false);
    }
  });

  it('names the session keys of the view', async () => {
    const text = textOf(await core({ parallelCalls: 4 }), 'scripts');
    assert.ok(text.includes('`{ session: n }` (n from 0 to 3)'), text);
  });

  it('makes a discovery one script that follows the references itself', async () => {
    for (const view of [await core(), await compact()]) {
      assert.ok(
        textOf(view, 'scripts').includes(
          'A discovery or traversal is one script that follows the references itself, not a script per hop.',
        ),
      );
    }
  });

  it('the run tools answer when their runs have ended; no client is named', async () => {
    const core1 = textOf(await core(), 'scripts');
    assert.ok(
      core1.includes(
        '**RunScript answers when the run has ended,** with its result. Call it and wait.',
      ),
      core1,
    );
    assert.equal(core1.includes('task the client follows'), false, core1);
    assert.ok(
      core1.includes(
        '**RunScripts answers when the runs have ended,** with their results. Call it and wait.',
      ),
    );
    const compact1 = textOf(await compact(), 'scripts');
    assert.ok(
      compact1.includes(
        '**HandlerScript run answers when the runs have ended,** with their results, a list in the order given (one script, a list of one). Call it and wait.',
      ),
      compact1,
    );
    for (const text of [core1, compact1]) {
      for (const name of [
        'Claude',
        'Codex',
        'agy',
        'Antigravity',
        'Gemini',
        'Cursor',
      ]) {
        assert.equal(text.includes(name), false, name);
      }
    }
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

  it('a compact tool with dispatch values carries its advice and values, no description sentence', async () => {
    const view = await compact({
      denied: ['HandlerSearch.search_source', 'HandlerSearch.where_used'],
    });
    const tool = view.modelTools.get('HandlerSearch');
    assert.ok(tool !== undefined);
    const block = blockOf(textOf(view, hintOf('search')), 'HandlerSearch');
    const lines = block.split('\n').filter((line) => line !== '');
    assert.equal(lines[0], '### HandlerSearch');
    for (const line of lines.slice(1)) assert.ok(line.startsWith('- '), line);
    assert.equal(block.includes(firstSentence(tool.description)), false);
    assert.equal(block.includes('package'), false, block);
  });

  it('the scripts guide names the library only where one is served beside the guides', async () => {
    const view = await core();
    const text = guidesProvider().read(uriOf('scripts'), view)?.text ?? '';
    assert.ok(text.startsWith('# Working with scripts'), text);
    assert.equal(text.includes('library'), false, text);
    assert.equal(text.includes('Library script first'), false, text);
  });

  it('the scripts guide offers a run by URI only where the caller may run one', async () => {
    const open = textOf(await core(), 'scripts');
    assert.ok(open.includes('**Library script first.**'));
    // Where a script's interface is shown; no claim that every script
    // stores its result.
    assert.ok(
      open.includes(
        'its args and what it returns — is shown in its resource description (ListResources)',
      ),
      open,
    );
    assert.equal(open.includes('answers `resources`'), false, open);
    assert.ok(open.includes("mcp.call('RunScript', { script_uri"));
    const text = textOf(await core({ denied: ['ReadResource'] }), 'scripts');
    assert.equal(text.includes('Library script first'), false, text);
    assert.equal(text.includes('script_uri'), false, text);
    assert.equal(text.includes('library'), false, text);
  });

  it('the scripts guide names a debugger wait only where the script schema offers it', async () => {
    assert.ok(textOf(await compact(), 'scripts').includes('`listen`'));
    const text = textOf(
      await compact({ denied: ['HandlerDebug.listen'] }),
      'scripts',
    );
    assert.equal(text.includes('listen'), false, text);
    assert.ok(textOf(await core(), 'scripts').includes('`DebugWait`'));
    const coreText = textOf(await core({ denied: ['DebugWait'] }), 'scripts');
    assert.equal(coreText.includes('DebugWait'), false, coreText);
  });

  it('a compact run example takes script_uri only where the caller may run by URI', async () => {
    const open = textOf(await compact(), hintOf('scripts-resources'));
    assert.ok(blockOf(open, 'HandlerScript').includes('script_uri'));
    const view = await compact({ denied: ['HandlerResource.read'] });
    const text = textOf(view, hintOf('scripts-resources'));
    for (const tool of ['HandlerScript']) {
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

  it('a compact tool with nothing to say is named in the closing line only', async () => {
    // Since the domain tools (2026-12-27) every compact tool of a hint has
    // something to say: each tool a closing line names has no block.
    const view = await compact();
    let read = 0;
    for (const group of TOOL_GROUPS) {
      const hint = provider.read(uriOf(hintOf(group)), view);
      if (hint === undefined) continue;
      read += 1;
      assert.deepStrictEqual(blockedAlsoNames(hint.text), [], group);
    }
    assert.ok(read > 0);
    // The check finds a tool both named and given a block.
    const planted = [
      '## Tools',
      '',
      '### HandlerFeed',
      "- Example: `HandlerFeed({ action: 'list' })`",
      '',
      'Also in this group: `HandlerFeed`, `HandlerDebug`.',
    ].join('\n');
    assert.deepStrictEqual(blockedAlsoNames(planted), ['HandlerFeed']);
  });
});

/** The tools a hint's closing line names that also have a block of their own. */
function blockedAlsoNames(text: string): string[] {
  const also = lineOf(text, 'Also in this group:') ?? '';
  return also
    .split('`')
    .filter((_, at) => at % 2 === 1)
    .filter((named) => text.includes(`### ${named}\n`));
}

describe('the instruction lines', () => {
  it('name the index, its layers and the scripts guide', () => {
    for (const setKind of ['core', 'compact'] as const) {
      const lines =
        provider.instructionLines?.(setKind, { scriptRuns: true }) ?? [];
      assert.ok(lines[0]?.startsWith('See first whether a ready script'));
      assert.ok(lines[1]?.startsWith("Know an object's structure"));
      const index = lines.find((each) =>
        each.includes('mcp-abap://guide/index'),
      );
      assert.ok(index?.includes('tool hints by object class, workarounds'));
      assert.ok(
        lines.some((each) => each.includes('mcp-abap://guide/scripts')),
      );
      const clients = lines.find((each) => each.includes('guide/clients/'));
      for (const client of ['codex', 'claude-code', 'antigravity']) {
        assert.ok(clients?.includes(`mcp-abap://guide/clients/${client}`));
      }
    }
  });
});
