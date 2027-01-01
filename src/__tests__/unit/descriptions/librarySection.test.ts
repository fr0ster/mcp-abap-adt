/**
 * `FindScript` (owner, 2026-12-20) on every binary: the library scripts the
 * server serves, from their typed headers — ranked by the words of the task,
 * at most `FIND_SCRIPT_LIMIT` unless `limit` says more (2026-12-25), one
 * whole where asked by its name; and the run tools —
 * `RunScript`, `RunScripts`, compact `HandlerScript` (its `run`) —, whose descriptions name it and hold no list: a
 * client cuts a long description, and the scripts after the cut are unknown
 * to the model.
 *
 * Runs in the unit suite: stdio servers over the SDK's in-memory
 * transport, as the launchers make them; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it, mock } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { InMemoryBackgroundRuns } from '../../../../background-runs-memory/src/InMemoryBackgroundRuns';
import { shippedLibrary } from '../../../../script-library/src/shippedLibrary';
import { launcherResourceProviders } from '../../../../server-runtime/src/resourceProviders';
import { StdioServer } from '../../../../server-runtime/src/stdio/StdioServer';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { InstanceBatch } from '../../../lib/batch/InstanceBatch';
import {
  COMPACT_LIBRARY_SECTION_TEXT,
  LIBRARY_SECTION_TEXT,
  librarySection,
  longRunning,
  modeOf,
  partsOfDescription,
  purpose,
  scriptWords,
  toolDescription,
  withLibrarySection,
} from '../../../lib/description';
import {
  FIND_SCRIPT_LIMIT,
  moreScriptsWords,
  NO_SCRIPT_HAS_WORDS,
  NO_SCRIPT_MATCHED_WORDS,
  noScriptHasWords,
} from '../../../lib/resources/scriptTools';
import { parseScriptHeader } from '../../../lib/scriptHeader';
import type { ToolSet } from '../../../lib/toolSet';
import { scriptRunsOf } from '../../helpers/listingScriptRuns';
import { toolSets } from '../../helpers/servedTools';
import {
  registryOf,
  tinyReadOnlyToolSet,
  tinyToolSet,
} from '../../helpers/tinySets';

/** A header for the renderer's own cases: modes, an enum, nested members, alternatives. */
const FIXTURE = `/**
 * @script sample
 * @description Reads the sample; stores nothing, returns its count.
 * @input {
 *   "type": "object",
 *   "properties": {
 *     "package": {"type": "string", "description": "With package: the package read."},
 *     "objects": {"type": "array", "items": {"type": "object", "properties": {"type": {"enum": ["CLAS", "INTF"]}, "name": {"type": "string"}}, "required": ["type", "name"]}, "description": "With objects: the objects."},
 *     "depth": {"type": "integer", "description": "Without package: the hops."},
 *     "number": {"type": ["integer", "string"]},
 *     "format": {"enum": ["json", "lines"], "description": "The form."}
 *   },
 *   "anyOf": [{"required": ["package"]}, {"required": ["objects"]}]
 * }
 * @output {
 *   "type": "object",
 *   "properties": {
 *     "index_uri": {"type": "string"},
 *     "count": {"type": "integer"},
 *     "mode": {"enum": ["a", "b"]},
 *     "resources": {"type": "array", "items": {"type": "object", "properties": {"uri": {"type": "string"}}}},
 *     "facts": {"type": "object", "properties": {"x": {"type": "string"}}}
 *   }
 * }
 */
return 1;`;

function fixtureHeader() {
  const header = parseScriptHeader(FIXTURE);
  assert.ok(header !== undefined && !('problems' in header));
  return header;
}

describe('a script in words, and the pointer of the run tools', () => {
  it('gives what it does, its args in full with their modes, and the fields it answers', () => {
    assert.deepEqual(scriptWords(fixtureHeader()), {
      does: 'Reads the sample; stores nothing, returns its count.',
      args: 'package?: string (with package), objects?: { type: "CLAS"|"INTF", name: string }[] (with objects), depth?: integer (without package), number?: integer|string, format?: "json"|"lines"; give package, or objects',
      returns:
        '{ index_uri: string, count: integer, mode: "a"|"b", resources, facts: { x: string } }',
    });
  });

  it('reads a mode only from a description that opens With or Without and names it before a colon', () => {
    assert.equal(
      modeOf('With root and no development: x'),
      'with root and no development',
    );
    assert.equal(modeOf('Without development: x'), 'without development');
    assert.equal(modeOf('The URI: x'), undefined);
    assert.equal(modeOf('With no colon'), undefined);
    assert.equal(modeOf(undefined), undefined);
  });

  it('is absent for no script', () => {
    assert.equal(librarySection([]), undefined);
  });

  it('is put on an assembled description right after its purpose, and removed', () => {
    const note = longRunning;
    const base = toolDescription({
      purpose: purpose('Runs a thing.'),
      notes: [note],
    });
    const section = librarySection([
      { group: 'g', uri: 'u1', header: fixtureHeader() },
    ]);
    const pointed = withLibrarySection(base, section);
    assert.equal(pointed, `Runs a thing. ${LIBRARY_SECTION_TEXT} ${note.text}`);
    assert.equal(partsOfDescription(pointed)?.library, section);
    assert.equal(withLibrarySection(pointed, undefined), base);
    assert.equal(
      withLibrarySection('Written whole.', section),
      'Written whole.',
    );
  });
});

/** A stdio server of `toolSet` as a launcher makes it, `library` on or off (and `--allow-workaround` with `workaround`), and a client of it. */
async function clientOf(
  toolSet: ToolSet,
  library: boolean,
  workaround = false,
): Promise<{ client: Client; tools: Tool[] }> {
  const server = new StdioServer(
    registryOf(toolSet, 'stdio', { dataTools: true }),
    undefined,
    {
      batch: new InstanceBatch({ keepRawParts: false }),
      ...(toolSet.backgroundRuns
        ? { backgroundRuns: new InMemoryBackgroundRuns() }
        : {}),
      ...scriptRunsOf(toolSet),
      resourceProviders: launcherResourceProviders({ scriptLibrary: library }),
      allowWorkaround: workaround,
    },
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.start(undefined, serverSide);
  const client = new Client({ name: 'library-section', version: '1' });
  await client.connect(clientSide);
  const { tools } = await client.listTools();
  if (!tools.some((tool) => tool.name === 'FindScript')) {
    COMPACT_CLIENTS.add(client);
  }
  return { client, tools };
}

/** The clients of a compact server: its scripts are found by HandlerScript find (2026-12-27). */
const COMPACT_CLIENTS = new WeakSet<Client>();

/** What finds the scripts on `client`'s server, in its answer's words: FindScript, or HandlerScript find. */
function finderOf(client: Client): 'core' | 'compact' {
  return COMPACT_CLIENTS.has(client) ? 'compact' : 'core';
}

/** The JSON the script finder of `client`'s server answers: FindScript, or compact's HandlerScript find (`limit` its `max_results`). */
async function findJson(
  client: Client,
  args: { readonly query?: string; readonly limit?: number },
): Promise<unknown> {
  if (finderOf(client) === 'core') return jsonOf(client, 'FindScript', args);
  return jsonOf(client, 'HandlerScript', {
    action: 'find',
    ...(args.query === undefined ? {} : { query: args.query }),
    ...(args.limit === undefined ? {} : { max_results: args.limit }),
  });
}

/** A member of a value from outside the type system, or none. */
function memberOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

/** The JSON a tool answers. */
async function jsonOf(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const content = memberOf(
    await client.callTool({ name, arguments: args }),
    'content',
  );
  assert.ok(Array.isArray(content));
  return JSON.parse(content.map((each) => memberOf(each, 'text')).join(''));
}

/** What `FindScript` (compact: HandlerScript find) answers. */
async function found(
  client: Client,
  args: { readonly query?: string; readonly limit?: number },
): Promise<{
  scripts: { uri?: unknown }[];
  run: unknown;
  note: unknown;
  more: unknown;
}> {
  const answer = await findJson(client, args);
  const scripts = memberOf(answer, 'scripts');
  assert.ok(Array.isArray(scripts));
  return {
    scripts,
    run: memberOf(answer, 'run'),
    note: memberOf(answer, 'note'),
    more: memberOf(answer, 'more'),
  };
}

/** Whether `note` is a text holding `words`. */
function says(note: unknown, words: string): boolean {
  return typeof note === 'string' && note.includes(words);
}

/**
 * The script URIs the resource listing lists under the library on this
 * server, as its answer's JSON names them: `ListResources`, or compact's
 * `HandlerResource` `list` where the server lists it.
 */
async function listedScripts(client: Client): Promise<string[]> {
  const { tools } = await client.listTools();
  const answer = await client.callTool(
    tools.some((tool) => tool.name === 'HandlerResource')
      ? {
          name: 'HandlerResource',
          arguments: { action: 'list', query: 'library' },
        }
      : { name: 'ListResources', arguments: { query: 'library' } },
  );
  const content = memberOf(answer, 'content');
  assert.ok(Array.isArray(content));
  const text = content.map((each) => memberOf(each, 'text')).join('');
  const resources = memberOf(JSON.parse(text), 'resources');
  assert.ok(Array.isArray(resources));
  const uris: string[] = [];
  for (const resource of resources) {
    const uri = memberOf(resource, 'uri');
    if (memberOf(resource, 'kind') === 'script' && typeof uri === 'string') {
      uris.push(uri);
    }
  }
  return uris;
}

/** The binaries whose run tools carry the section: their set, its family and its run tools. */
const BINARIES: readonly {
  readonly name: string;
  readonly toolSet: ToolSet;
  readonly set: 'core' | 'compact';
  readonly runTools: readonly string[];
}[] = [
  {
    name: 'core',
    toolSet: toolSets.stdio.core,
    set: 'core',
    runTools: ['RunScript', 'RunScripts'],
  },
  {
    name: 'core-ro',
    toolSet: toolSets.stdio['core-ro'],
    set: 'core',
    runTools: ['RunScript', 'RunScripts'],
  },
  {
    name: 'tiny',
    toolSet: tinyToolSet,
    set: 'core',
    runTools: ['RunScript', 'RunScripts'],
  },
  {
    name: 'tiny-ro',
    toolSet: tinyReadOnlyToolSet,
    set: 'core',
    runTools: ['RunScript', 'RunScripts'],
  },
  {
    name: 'compact',
    toolSet: toolSets.stdio.compact,
    set: 'compact',
    runTools: ['HandlerScript'],
  },
  {
    name: 'compact-ro',
    toolSet: toolSets.stdio['compact-ro'],
    set: 'compact',
    runTools: ['HandlerScript'],
  },
];

describe('the run tools of every binary list the served library scripts', () => {
  const clients: Client[] = [];

  before(() => {
    mock.method(console, 'error', () => {});
    resetProcessLatchForTests();
  });

  after(async () => {
    for (const client of clients) await client.close();
    resetProcessLatchForTests();
    mock.restoreAll();
  });

  for (const binary of BINARIES) {
    it(`${binary.name}: FindScript answers every served script in short with a limit, the first ${FIND_SCRIPT_LIMIT} without, and ${binary.runTools.join(' and ')} name it in place of a list`, async () => {
      const { client, tools } = await clientOf(binary.toolSet, true);
      clients.push(client);
      const served = await listedScripts(client);
      assert.ok(
        served.length > FIND_SCRIPT_LIMIT,
        'the library serves scripts here',
      );
      const answer = await found(client, { limit: served.length });
      const expected = shippedLibrary()
        .scripts.filter((script) => script.set === binary.set)
        .map((script) => ({
          uri: `mcp-abap://library/${script.group}/${script.name}.js`,
          group: script.group,
          does: script.header.purpose ?? script.header.script.description,
          args: scriptWords(script.header.script).args,
        }))
        .filter(({ uri }) => served.includes(uri));
      assert.equal(expected.length, served.length);
      assert.deepEqual(answer.scripts, expected);
      assert.equal(
        answer.run,
        binary.set === 'compact'
          ? "HandlerScript({ action: 'run', runs: [{ script_uri: <uri>, args: { … } }] })"
          : `${binary.runTools[0]}({ script_uri: <uri>, args: { … } })`,
      );
      assert.equal(answer.more, undefined);
      assert.ok(!says(answer.note, 'more'), String(answer.note));
      // Without limit: the first ones, and how many more there are.
      const first = await found(client, {});
      assert.deepEqual(first.scripts, expected.slice(0, FIND_SCRIPT_LIMIT));
      assert.equal(first.more, served.length - FIND_SCRIPT_LIMIT);
      // Every group with its count, beside them.
      const counts: Record<string, number> = {};
      for (const { group } of expected) {
        counts[group] = (counts[group] ?? 0) + 1;
      }
      assert.deepEqual(memberOf(await findJson(client, {}), 'groups'), counts);
      assert.ok(
        says(
          first.note,
          moreScriptsWords(
            served.length - FIND_SCRIPT_LIMIT,
            served.length,
            binary.set,
          ),
        ),
        String(first.note),
      );
      const sectionText =
        binary.set === 'compact'
          ? COMPACT_LIBRARY_SECTION_TEXT
          : LIBRARY_SECTION_TEXT;
      for (const tool of tools) {
        const description = tool.description ?? '';
        const runs = binary.runTools.includes(tool.name);
        assert.equal(description.includes(sectionText), runs, tool.name);
        // No script after a client's cut: none is named in a description.
        assert.equal(
          description.includes('mcp-abap://library/analysis/'),
          false,
          tool.name,
        );
        if (runs) {
          // What a client keeps of a long description (4,096 characters):
          // the first section after the purpose — one sentence, the tag
          // aside, before it — and, but for compact's HandlerScript, whose
          // purpose states each of its seven actions, in its first 300.
          const start = description.indexOf(sectionText);
          const before = description.slice(0, start).trimEnd();
          assert.ok(
            start > 0 &&
              before.endsWith('.') &&
              !before.slice(0, -1).includes('. '),
            `${tool.name} names it right after its purpose`,
          );
          if (tool.name !== 'HandlerScript') {
            assert.ok(start < 300, `${tool.name} names it at its start`);
          }
        }
      }
    });

    it(`${binary.name}: with the library off FindScript answers the user's own scripts alone, and the run tools do not name it`, async () => {
      const { client, tools } = await clientOf(binary.toolSet, false);
      clients.push(client);
      assert.deepEqual((await found(client, {})).scripts, []);
      for (const name of binary.runTools) {
        const tool = tools.find((each) => each.name === name);
        assert.ok(tool !== undefined, `${name} is listed`);
        assert.equal((tool.description ?? '').includes('FindScript'), false);
        assert.equal(
          (tool.description ?? '').includes(COMPACT_LIBRARY_SECTION_TEXT),
          false,
        );
      }
    });
  }

  it('words of the task find the script that does the work, through FindScript and FindTool', async () => {
    const impact = 'mcp-abap://library/analysis/where-used.js';
    for (const toolSet of [tinyToolSet, toolSets.stdio.compact]) {
      const { client } = await clientOf(toolSet, true);
      clients.push(client);
      for (const query of [
        'where used',
        'where-used include',
        'where-used RVDIREKT',
      ]) {
        const { scripts, note } = await found(client, { query });
        assert.equal(scripts[0]?.uri, impact, query);
        // A word no script has hides none of those holding the others.
        assert.equal(
          says(note, NO_SCRIPT_MATCHED_WORDS),
          query === 'where-used RVDIREKT',
          `${query}: ${String(note)}`,
        );
      }
      // Words no script has answer none, and say how to list them.
      const unknown = await found(client, { query: 'RVDIREKT' });
      assert.deepEqual(unknown.scripts, []);
      assert.ok(
        says(
          unknown.note,
          finderOf(client) === 'compact'
            ? noScriptHasWords('compact')
            : NO_SCRIPT_HAS_WORDS,
        ),
        String(unknown.note),
      );
      // Compact's FindTool is HandlerHelp's find_tool (spec §7).
      const findTool = (query: string) =>
        toolSet === tinyToolSet
          ? jsonOf(client, 'FindTool', { query })
          : jsonOf(client, 'HandlerHelp', { action: 'find_tool', query });
      const tools = await findTool('where used');
      const ready = memberOf(tools, 'scripts');
      assert.ok(Array.isArray(ready));
      assert.ok(ready.some((each) => memberOf(each, 'uri') === impact));
      const none = await findTool('FORM_BODY');
      assert.equal(memberOf(none, 'scripts'), undefined);
    }
  });

  it('words of a caller or message task find read-callers, on core and compact (the bench, round 2)', async () => {
    const callers = 'mcp-abap://library/workaround/read-callers.js';
    // The workaround scripts are listed on a server that states on premise.
    const previous = process.env.SAP_SYSTEM_TYPE;
    process.env.SAP_SYSTEM_TYPE = 'onprem';
    try {
      for (const toolSet of [tinyToolSet, toolSets.stdio.compact]) {
        // --allow-workaround: the workaround scripts are served.
        const { client } = await clientOf(toolSet, true, true);
        clients.push(client);
        for (const query of [
          'customer exit',
          'exit callers',
          'where-used function module',
          'message where used',
          'who calls',
        ]) {
          const { scripts } = await found(client, { query });
          assert.ok(
            scripts.some(({ uri }) => uri === callers),
            `${query}: ${JSON.stringify(scripts.map(({ uri }) => uri))}`,
          );
        }
      }
    } finally {
      if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
      else process.env.SAP_SYSTEM_TYPE = previous;
    }
  });

  it('FindTool names the nearest script where no tool has the words and no script has them all (the bench, 2027-01-01)', async () => {
    const screens = 'mcp-abap://library/workaround/screens.js';
    const previous = process.env.SAP_SYSTEM_TYPE;
    process.env.SAP_SYSTEM_TYPE = 'onprem';
    try {
      for (const toolSet of [tinyToolSet, toolSets.stdio.compact]) {
        const { client } = await clientOf(toolSet, true, true);
        clients.push(client);
        const scriptsOf = async (query: string): Promise<unknown> =>
          memberOf(
            toolSet === tinyToolSet
              ? await jsonOf(client, 'FindTool', { query })
              : await jsonOf(client, 'HandlerHelp', {
                  action: 'find_tool',
                  query,
                }),
            'scripts',
          );
        const near = await scriptsOf('screen dynpro flow logic');
        assert.ok(Array.isArray(near), 'scripts are named');
        assert.deepEqual(
          near.map((each) => memberOf(each, 'uri')),
          [screens],
        );
        // One word of several names no script.
        assert.equal(await scriptsOf('screen RVDIREKT'), undefined);
      }
    } finally {
      if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
      else process.env.SAP_SYSTEM_TYPE = previous;
    }
  });

  it('words of a bench task rank the script for it first, in short, with how to read it whole (the bench, 2026-12-25)', async () => {
    const previous = process.env.SAP_SYSTEM_TYPE;
    process.env.SAP_SYSTEM_TYPE = 'onprem';
    try {
      for (const toolSet of [tinyToolSet, toolSets.stdio.compact]) {
        // --allow-workaround: the workaround scripts are served.
        const { client } = await clientOf(toolSet, true, true);
        clients.push(client);
        for (const [query, uri, all] of [
          ['ALV field catalog', 'workaround/read-field-catalog.js', false],
          ['job', 'workaround/background-jobs.js', true],
          ['job log', 'workaround/background-jobs.js', true],
          ['dynpro screen', 'workaround/screens.js', true],
          ['screen', 'workaround/screens.js', true],
        ] as const) {
          const answer = await findJson(client, { query });
          const { scripts, note } = await found(client, { query });
          assert.equal(
            scripts[0]?.uri,
            `mcp-abap://library/${uri}`,
            `${query}: ${JSON.stringify(scripts.map((each) => each.uri))}`,
          );
          assert.ok(scripts.length <= FIND_SCRIPT_LIMIT, query);
          assert.equal(says(note, NO_SCRIPT_MATCHED_WORDS), !all, query);
          assert.ok(
            says(
              note,
              `${finderOf(client) === 'compact' ? 'HandlerScript find' : 'FindScript'} with a script's name alone`,
            ),
          );
          for (const each of scripts) {
            for (const whole of ['returns', 'how', 'arg_descriptions']) {
              assert.equal(memberOf(each, whole), undefined, whole);
            }
          }
          // Measured before: 1.3–15.6 KB; the whole catalogue where no
          // script held every word. Under --allow-workaround (2026-12-29)
          // a script's `here` names its temporary class too: 3,015 for
          // `job log` on compact, under 3,200.
          assert.ok(
            JSON.stringify(answer).length < 3200,
            `${query}: ${JSON.stringify(answer).length}`,
          );
        }
      }
    } finally {
      if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
      else process.env.SAP_SYSTEM_TYPE = previous;
    }
  });

  it('a script found by its name alone carries its args in words and how it works; several carry neither', async () => {
    const uri = 'mcp-abap://library/analysis/corpus.js';
    for (const toolSet of [tinyToolSet, toolSets.stdio.compact]) {
      const { client } = await clientOf(toolSet, true);
      clients.push(client);
      for (const query of ['corpus', 'corpus.js', uri]) {
        const { scripts } = await found(client, { query });
        assert.equal(
          scripts.length,
          1,
          JSON.stringify(scripts.map((each) => memberOf(each, 'uri'))),
        );
        const [one] = scripts;
        assert.equal(memberOf(one, 'uri'), uri);
        const words = memberOf(one, 'arg_descriptions');
        assert.ok(String(memberOf(words, 'root')).startsWith('With root:'));
        assert.ok(
          String(memberOf(words, 'package')).startsWith('With package:'),
        );
        assert.ok(
          String(memberOf(one, 'how')).startsWith('Reads the ABAP code'),
        );
        // A script that declares no route claims nothing of this server.
        assert.equal(memberOf(one, 'here'), undefined);
      }
      const { scripts: several } = await found(client, {});
      assert.ok(several.length > 1);
      for (const each of several) {
        assert.equal(memberOf(each, 'arg_descriptions'), undefined);
        assert.equal(memberOf(each, 'how'), undefined);
      }
    }
  });

  it('a script of the user’s own is listed after the shipped ones, with the words it was stored with', async () => {
    const { client } = await clientOf(tinyToolSet, true);
    clients.push(client);
    const written = await client.callTool({
      name: 'WriteScript',
      arguments: { script: FIXTURE },
    });
    assert.notEqual(written.isError, true, JSON.stringify(written));
    const { scripts } = await found(client, { query: 'the sample' });
    // The one script holding both words comes first.
    assert.equal(memberOf(scripts[0], 'group'), 'own');
    assert.ok(
      String(memberOf(scripts[0], 'does')).includes('Reads the sample'),
    );
    const { scripts: all } = await found(client, { limit: 1000 });
    assert.equal(memberOf(all.at(-1), 'group'), 'own');
  });

  it('the instructions send the model to FindScript first', async () => {
    for (const binary of BINARIES) {
      const { client } = await clientOf(binary.toolSet, true);
      clients.push(client);
      const said = client.getInstructions() ?? '';
      const at = said.indexOf(
        binary.set === 'compact' ? 'HandlerScript find' : 'FindScript',
      );
      assert.ok(at >= 0, binary.name);
      assert.ok(at < said.indexOf('mcp-abap://guide/'), binary.name);
    }
  });
});
