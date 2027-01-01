/**
 * Where the caller can run no script, nothing names one: the instructions,
 * the guides, the finders and the resources a server gives its model hold
 * no script and no catalog of the library, on core (the run tools are gone)
 * and on compact (`HandlerScript` stays served, without its `run`) alike.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { canRunScripts } from '@mcp-abap-adt/lib/embeddable';
import { fullToolSet, type ToolSet } from '@mcp-abap-adt/lib/tool-set';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { InMemoryBackgroundRuns } from '../../../background-runs-memory/src/InMemoryBackgroundRuns';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { InMemoryScriptRuns } from '../../../script-runs/src/InMemoryScriptRuns';
import { MemoryResourceStore } from '../../../server-runtime/src/resourceStore';
import { registryOf } from '../../../src/__tests__/helpers/tinySets';
import { ProviderServer } from '../../../src/__tests__/unit/resources/providerStand';
import { fakeRunner } from '../../../src/__tests__/unit/scriptRuns/runHarness';
import { parseDeniedEntry } from '../../../src/lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { ScriptRunOwner } from '../../../src/lib/scriptRuns/owner';
import { guidesProvider } from '../index';
import { compactSet, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const LIBRARY = 'mcp-abap://library';
const GUIDE = 'mcp-abap://guide/';
const TASKS = ['read', 'search', 'where-used', 'debug'];
const OBJECTS = ['class', 'program', 'table'];

const NAME = 'abcdefghijklmnopqrstuvwxyz0123456789-/';

/** The guide pages `text` links. */
function guidesIn(text: string): readonly string[] {
  return text
    .split(GUIDE)
    .slice(1)
    .map((rest) => {
      const end = [...rest].findIndex((char) => !NAME.includes(char));
      return `${GUIDE}${end < 0 ? rest : rest.slice(0, end)}`;
    });
}

/** Every text a server of `set` under `denied` gives its model on how to work. */
async function textsOf(
  set: ToolSet,
  denied: readonly string[],
): Promise<readonly string[]> {
  const library = scriptLibraryProvider();
  const server = new ProviderServer({
    registry: registryOf(
      set,
      'stdio',
      { dataTools: true, workaround: true, temporaryObjects: true },
      denied.map((entry) => parseDeniedEntry(entry, 'test')),
    ),
    owner: new ScriptRunOwner({
      store: new InMemoryScriptRuns(),
      runner: fakeRunner([]),
      resources: new MemoryResourceStore(),
    }),
    // The runs' reads of HandlerScript are served with their owner.
    backgroundRuns: new InMemoryBackgroundRuns(),
    allowWorkaround: true,
    providers: [guidesProvider({ library }), library],
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'no-script', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  try {
    const compact = set === compactSet;
    // Compact's tool stays, whatever of it is closed.
    const { tools } = await client.listTools();
    assert.equal(
      tools.some(({ name }) => name === 'HandlerScript'),
      compact,
    );
    const call = async (
      [name, action]: readonly [string, string],
      args: Record<string, string>,
    ): Promise<string> => {
      const answer = await client.callTool(
        compact
          ? { name: 'HandlerHelp', arguments: { action, ...args } }
          : { name, arguments: args },
      );
      const text = JSON.stringify(answer.content);
      assert.notEqual(answer.isError, true, text);
      return text;
    };
    const texts = [client.getInstructions() ?? ''];
    for (const task of TASKS) {
      const args = compact ? { task } : { action: task };
      texts.push(await call(['FindTool', 'find_tool'], args));
    }
    for (const object of OBJECTS) {
      texts.push(await call(['FindTool', 'find_tool'], { object }));
    }
    for (const query of ['script', 'class']) {
      texts.push(await call(['FindGuide', 'find_guide'], { query }));
    }
    const { resources } = await client.listResources();
    for (const { uri } of resources) texts.push(uri);
    // Every guide page the index leads to, and what each of them links.
    const pages = [`${GUIDE}index`];
    for (const uri of pages) {
      const page = await call(['ReadGuide', 'read_guide'], { uri });
      texts.push(page);
      for (const linked of guidesIn(page)) {
        if (!pages.includes(linked)) pages.push(linked);
      }
    }
    assert.ok(pages.length > 10, pages.join());
    return texts;
  } finally {
    await client.close();
    await server.close();
  }
}

const naming = (texts: readonly string[]): readonly string[] =>
  texts
    .filter((text) => text.includes(LIBRARY))
    .map((text) => {
      const at = text.indexOf(LIBRARY);
      return text.slice(Math.max(0, at - 80), at + 80);
    });

const CASES: ReadonlyArray<readonly [string, ToolSet, readonly string[]]> = [
  [
    'core without its run tools',
    fullToolSet,
    ['RunScript', 'RunScripts', 'FindScript'],
  ],
  [
    'compact with the runs’ reads alone',
    compactSet,
    ['run', 'stop', 'get', 'list', 'find'].map(
      (action) => `HandlerScript.${action}`,
    ),
  ],
  ['compact with only run closed', compactSet, ['HandlerScript.run']],
];

describe('where no script can be run, no library script is named', () => {
  for (const [title, set, denied] of CASES) {
    it(title, async () => {
      assert.deepEqual(naming(await textsOf(set, denied)), []);
    });
  }

  it('a deny of the run holds beside a script-only list: the served tool starts none', async () => {
    for (const [set, scriptOnly, denied] of [
      [fullToolSet, ['CreateClass'], ['RunScript']],
      [compactSet, ['HandlerWrite'], ['HandlerScript.run']],
    ] as const) {
      const open = await viewOf(set, { scriptOnly });
      assert.equal(canRunScripts(open.modelTools), true);
      const shut = await viewOf(set, { scriptOnly, denied });
      assert.equal(canRunScripts(shut.modelTools), false);
    }
  });

  it('where one can be run, they are: the cases above read the places', async () => {
    for (const set of [fullToolSet, compactSet]) {
      assert.ok(naming(await textsOf(set, [])).length > 3);
    }
  });
});
