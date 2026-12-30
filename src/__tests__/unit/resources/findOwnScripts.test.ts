/**
 * The script finder over the user's own scripts (owner, 2026-12-30), core
 * `FindScript` and compact `HandlerScript` `find` alike: a saved script and
 * a file of the operator's script folder are found by the name and the
 * words of their typed header, answered like a shipped one, and one whose
 * header is absent or broken by what is known of it.
 *
 * Runs in the unit suite: stdio servers over the SDK's in-memory transport,
 * temporary directories only; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  after,
  afterEach,
  before,
  beforeEach,
  describe,
  it,
  mock,
} from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { InMemoryBackgroundRuns } from '../../../../background-runs-memory/src/InMemoryBackgroundRuns';
import { InMemoryScriptRuns } from '../../../../script-runs/src/InMemoryScriptRuns';
import { launcherResourceProviders } from '../../../../server-runtime/src/resourceProviders';
import { standaloneResourceStore } from '../../../../server-runtime/src/resourceStore';
import { StdioServer } from '../../../../server-runtime/src/stdio/StdioServer';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { InstanceBatch } from '../../../lib/batch/InstanceBatch';
import type { IResourceStore } from '../../../lib/resources';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import { toolSets } from '../../helpers/servedTools';
import { registryOf } from '../../helpers/tinySets';

/** A user's script with every part of a header a search reads. */
const COLLECT_INFO = `/**
 * @script collect-info
 * @description Reads the parts asked and stores them; returns their count.
 * @purpose Gathers the groundwork of an investigation.
 * @topic zebra
 * @input {"type": "object",
 *   "properties": {
 *     "landmark": {"type": "string", "description": "The quokka to begin at."},
 *     "depth": {"type": "integer"}},
 *   "required": ["landmark"], "description": "Walks outwards, hop by hop."}
 * @output {"type": "object", "properties": {"count": {"type": "integer"}}}
 */
return { count: 0 };
`;

/** `COLLECT_INFO` as the finder answers it whole, its URI aside. */
const COLLECT_INFO_WHOLE = {
  group: 'own',
  does: 'Reads the parts asked and stores them; returns their count.',
  args: 'landmark: string, depth?: integer',
  returns: '{ count: integer }',
  how: 'Walks outwards, hop by hop.',
  arg_descriptions: { landmark: 'The quokka to begin at.' },
};

const BROKEN = `/**
 * @script broken
 * @description Holds a walrus.
 * @input {"type": "object"
 */
return 'narwhal';
`;

const HEADER_UNREAD =
  'Its typed header cannot be read: a run is refused until it is corrected.';
const PARTLY_UNREAD =
  "Some of the user's own scripts could not be read and may be missing here.";
const STORE_UNREAD =
  "The user's own scripts could not be read: resource storage is unavailable. The scripts are the shipped ones alone.";

/** A member of a value from outside the type system, or none. */
function memberOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

type Family = 'core' | 'compact';

interface Session {
  find(query?: string, limit?: number): Promise<Record<string, unknown>[]>;
  note(query?: string): Promise<string>;
  save(script: string, description?: string): Promise<string>;
  listed(): Promise<unknown[]>;
}

const clients: Client[] = [];

/** A client of a `family` server over `store`, the library on or off. */
async function session(
  family: Family,
  store: IResourceStore,
  library = false,
): Promise<Session> {
  const server = new StdioServer(
    registryOf(toolSets.stdio[family], 'stdio', { dataTools: true }),
    undefined,
    {
      batch: new InstanceBatch({ keepRawParts: false }),
      backgroundRuns: new InMemoryBackgroundRuns(),
      scriptRunOwner: new ScriptRunOwner({
        store: new InMemoryScriptRuns(),
        resources: store,
        runner: {
          launch: () => {
            throw new Error('no run starts in this test');
          },
          readMessage: () => undefined,
        },
      }),
      resourceProviders: launcherResourceProviders({ scriptLibrary: library }),
    },
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.start(undefined, serverSide);
  const client = new Client({ name: 'find-own-scripts', version: '1' });
  await client.connect(clientSide);
  clients.push(client);
  const call = async (name: string, args: Record<string, unknown>) => {
    const answer = await client.callTool({ name, arguments: args });
    const content = memberOf(answer, 'content');
    assert.ok(Array.isArray(content));
    const text = content.map((each) => memberOf(each, 'text')).join('');
    assert.notEqual(answer.isError, true, text);
    return JSON.parse(text);
  };
  const found = (query?: string, limit?: number) =>
    family === 'core'
      ? call('FindScript', {
          ...(query === undefined ? {} : { query }),
          ...(limit === undefined ? {} : { limit }),
        })
      : call('HandlerScript', {
          action: 'find',
          ...(query === undefined ? {} : { query }),
          ...(limit === undefined ? {} : { max_results: limit }),
        });
  return {
    find: async (query, limit) => (await found(query, limit)).scripts,
    note: async (query) => (await found(query)).note ?? '',
    save: async (text, description) => {
      const input = {
        kind: 'script',
        text,
        ...(description === undefined ? {} : { description }),
      };
      const written =
        family === 'core'
          ? await call('WriteResource', input)
          : await call('HandlerResource', { action: 'write', ...input });
      return String(written.uri);
    },
    listed: async () => {
      const { resources } =
        family === 'core'
          ? await call('ListResources', {})
          : await call('HandlerResource', { action: 'list' });
      assert.ok(Array.isArray(resources));
      return resources.filter((each) => memberOf(each, 'scope') !== 'provider');
    },
  };
}

const uris = (scripts: readonly Record<string, unknown>[]) =>
  scripts.map(({ uri }) => uri);

describe("the finder and the user's own scripts", () => {
  let root: string;
  let folder: string;

  before(() => {
    mock.method(console, 'error', () => {});
    resetProcessLatchForTests();
  });
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'find-own-scripts-'));
    folder = join(root, 'scripts');
    await mkdir(folder);
  });
  afterEach(() => rm(root, { recursive: true, force: true }));
  after(async () => {
    for (const client of clients) await client.close();
    resetProcessLatchForTests();
    mock.restoreAll();
  });

  for (const family of ['core', 'compact'] as const) {
    it(`${family}: a saved script is found by the name in its header alone, whole`, async () => {
      const one = await session(family, standaloneResourceStore());
      const uri = await one.save(COLLECT_INFO);
      for (const query of ['collect-info', 'Collect-Info.js', uri]) {
        assert.deepEqual(
          await one.find(query),
          [{ uri, ...COLLECT_INFO_WHOLE }],
          query,
        );
      }
    });

    it(`${family}: a file of the script folder is found by its file name, its header's name and its URI, whole, and stays unlisted`, async () => {
      await writeFile(join(folder, 'first step.js'), COLLECT_INFO);
      await writeFile(join(folder, 'notes.txt'), COLLECT_INFO);
      const one = await session(
        family,
        standaloneResourceStore({ scriptDirectory: folder }),
      );
      const uri = 'mcp-abap://scripts/first%20step.js';
      for (const query of [
        'first step',
        'first step.js',
        'collect-info',
        uri,
      ]) {
        assert.deepEqual(
          await one.find(query),
          [{ uri, ...COLLECT_INFO_WHOLE }],
          query,
        );
      }
      assert.deepEqual(await one.listed(), []);
      // Read at each call: a file put there now is found now.
      await writeFile(join(folder, 'later.js'), 'return 1;');
      assert.deepEqual(uris(await one.find('later')), [
        'mcp-abap://scripts/later.js',
      ]);
    });

    it(`${family}: each word of a header finds it: the purpose, an arg, its description, another tag, the output`, async () => {
      const one = await session(
        family,
        standaloneResourceStore({ scriptDirectory: folder }),
      );
      const saved = await one.save(COLLECT_INFO);
      // The operator's copy, put there later: both have the name now.
      await writeFile(join(folder, 'collect-info.js'), COLLECT_INFO);
      for (const word of [
        'groundwork',
        'landmark',
        'quokka',
        'zebra',
        'count',
        'outwards',
      ]) {
        const short = {
          group: 'own',
          does: 'Gathers the groundwork of an investigation.',
          args: COLLECT_INFO_WHOLE.args,
          shared_name: 'collect-info',
        };
        assert.deepEqual(
          await one.find(word),
          [
            { uri: saved, ...short },
            { uri: 'mcp-abap://scripts/collect-info.js', ...short },
          ],
          word,
        );
      }
      assert.deepEqual(await one.find('narwhal'), []);
    });

    it(`${family}: a script with no header is found by its file name or its description`, async () => {
      await writeFile(join(folder, 'plain-report.js'), "return 'narwhal';");
      const one = await session(
        family,
        standaloneResourceStore({ scriptDirectory: folder }),
      );
      const saved = await one.save('return 1;', 'Totals of a pangolin');
      assert.deepEqual(await one.find('plain-report'), [
        {
          uri: 'mcp-abap://scripts/plain-report.js',
          group: 'own',
          does: '',
        },
      ]);
      assert.deepEqual(await one.find('some pangolin'), [
        { uri: saved, group: 'own', does: 'Totals of a pangolin' },
      ]);
    });

    it(`${family}: a script whose header is broken is found by its file name, says so, and breaks nothing`, async () => {
      await writeFile(join(folder, 'broken-one.js'), BROKEN);
      await writeFile(join(folder, 'collect-info.js'), COLLECT_INFO);
      const one = await session(
        family,
        standaloneResourceStore({ scriptDirectory: folder }),
      );
      const broken = {
        uri: 'mcp-abap://scripts/broken-one.js',
        group: 'own',
        does: HEADER_UNREAD,
      };
      assert.deepEqual(await one.find('broken-one'), [broken]);
      assert.deepEqual((await one.find())[0], broken);
      assert.equal((await one.find('collect-info')).length, 1);
      // Nothing of the file itself is answered or searched.
      assert.deepEqual(await one.find('walrus'), []);
    });

    it(`${family}: scripts of one name are all answered, the shipped one with the user's`, async () => {
      const corpus = COLLECT_INFO.replace('collect-info', 'corpus');
      const store = standaloneResourceStore({
        directory: join(root, 'global'),
        scriptDirectory: folder,
      });
      // Saved while the library was off, the file put there later.
      const saved = await (await session(family, store)).save(corpus);
      await writeFile(join(folder, 'corpus.js'), corpus);
      const one = await session(family, store, true);
      const same = await one.find('corpus');
      assert.deepEqual(uris(same), [
        'mcp-abap://library/analysis/corpus.js',
        saved,
        'mcp-abap://scripts/corpus.js',
      ]);
      for (const script of same) assert.ok('arg_descriptions' in script);
      // A limit still holds, and the answer says how many more there are.
      assert.equal((await one.find('corpus', 1)).length, 1);
    });

    it(`${family}: a folder that cannot be read hides no other script, and the answer says so`, async () => {
      const one = await session(
        family,
        standaloneResourceStore({
          directory: join(root, 'global'),
          scriptDirectory: folder,
        }),
      );
      const saved = await one.save(COLLECT_INFO);
      assert.ok(!(await one.note('collect-info')).includes(PARTLY_UNREAD));
      await rm(folder, { recursive: true });
      assert.deepEqual(uris(await one.find('collect-info')), [saved]);
      assert.ok((await one.note('collect-info')).includes(PARTLY_UNREAD));
      assert.ok((await one.note()).includes(PARTLY_UNREAD));
      // The other way round: the resource folder gone, the script folder there.
      await mkdir(folder);
      await writeFile(join(folder, 'collect-info.js'), COLLECT_INFO);
      await rm(join(root, 'global'), { recursive: true });
      assert.deepEqual(uris(await one.find('collect-info')), [
        'mcp-abap://scripts/collect-info.js',
      ]);
      assert.ok((await one.note('collect-info')).includes(PARTLY_UNREAD));
    });

    it(`${family}: a store of the embedder's own, with the contract's required methods alone, is searched by the headers of what it lists`, async () => {
      const inner = standaloneResourceStore({ scriptDirectory: folder });
      await writeFile(join(folder, 'operator.js'), COLLECT_INFO);
      let readable = true;
      let listable = true;
      const store: IResourceStore = {
        write: (key, input) => inner.write(key, input),
        read: async (key, uri) => {
          if (!readable) throw new Error('down');
          return inner.read(key, uri);
        },
        list: async (key) => {
          if (!listable) throw new Error('down');
          return inner.list(key);
        },
        discard: (key, uri) => inner.discard(key, uri),
        endSession: (key) => inner.endSession(key),
      };
      const one = await session(family, store);
      const saved = await one.save(COLLECT_INFO);
      assert.deepEqual(await one.find('collect-info'), [
        { uri: saved, ...COLLECT_INFO_WHOLE },
      ]);
      // One that is listed but cannot be read is answered as listed.
      readable = false;
      const [known] = await one.find('landmark');
      assert.equal(known?.uri, saved);
      assert.equal(known?.args, undefined);
      assert.ok((await one.note('landmark')).includes(PARTLY_UNREAD));
      listable = false;
      assert.deepEqual(await one.find('landmark'), []);
      assert.ok((await one.note('landmark')).includes(STORE_UNREAD));
    });

    it(`${family}: another session's scripts are not found`, async () => {
      const store = standaloneResourceStore();
      const one = await session(family, store);
      const other = await session(family, store);
      const saved = await one.save(COLLECT_INFO);
      assert.deepEqual(uris(await one.find('collect-info')), [saved]);
      assert.deepEqual(await other.find('collect-info'), []);
      assert.deepEqual(await other.find('quokka'), []);
    });
  }

  it('a link, an oversized file and one that is not UTF-8 are no scripts to find, as they are none to read', {
    skip: process.platform === 'win32' && 'links need a right on Windows',
  }, async () => {
    await writeFile(join(root, 'outside.js'), COLLECT_INFO);
    await symlink(join(root, 'outside.js'), join(folder, 'link.js'));
    await writeFile(
      join(folder, 'large.js'),
      `${COLLECT_INFO}//${'x'.repeat(4 * 1024 * 1024)}`,
    );
    await writeFile(join(folder, 'bytes.js'), Buffer.from([0xff, 0xfe]));
    await mkdir(join(folder, 'directory.js'));
    await writeFile(join(folder, 'good.js'), COLLECT_INFO);
    const one = await session(
      'core',
      standaloneResourceStore({ scriptDirectory: folder }),
    );
    assert.deepEqual(uris(await one.find()), ['mcp-abap://scripts/good.js']);
  });
});
