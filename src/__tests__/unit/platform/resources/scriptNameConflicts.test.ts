/**
 * Scripts of one name (owner, 2026-12-30), core and compact alike: none is
 * saved under a name another has; where two have one all the same (copies
 * an earlier version kept, the operator's files) neither is run by its URI
 * — by the model, in a list, in the background, by a script — until the
 * user decides which is deleted or renamed; every other script and inline
 * source run as before; the finder says the same facts. An inline script
 * can rename a saved one.
 *
 * Runs in the unit suite: a real `McpServer` over the SDK's in-memory
 * transport, the real script runner, injected recording connections and
 * temporary directories; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { launcherResourceProviders } from '../../../../../server-runtime/src/resourceProviders';
import { standaloneResourceStore } from '../../../../../server-runtime/src/resourceStore';
import { BaseMcpServer } from '../../../../embeddable/BaseMcpServer';
import { resetProcessLatchForTests } from '../../../../lib/activeTools';
import { noopLogger } from '../../../../lib/handlerLogger';
import { registerFreshConnectionFactory } from '../../../../lib/packageSessions';
import type { IResourceStore } from '../../../../lib/resources';
import { ScriptRunOwner } from '../../../../lib/scriptRuns/owner';
import { toolSets } from '../../../helpers/servedTools';
import { registryOf } from '../../../helpers/tinySets';
import {
  RecordingStore,
  realRunner,
  sapConnection,
} from '../../scriptRuns/runHarness';

type Family = 'core' | 'compact';

const script = (name: string, result = 'ran') => `/**
 * @script ${name}
 * @description Answers a word.
 * @input {"type": "object"}
 */
return '${result}';
`;

const LIBRARY_CORPUS = 'mcp-abap://library/analysis/corpus.js';

/** A member of a value from outside the type system, or none. */
function memberOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

class TestServer extends BaseMcpServer {
  constructor(
    family: Family,
    connection: IAbapConnection,
    given: Pick<
      ConstructorParameters<typeof BaseMcpServer>[0],
      'resourceProviders' | 'scriptRunOwner'
    >,
  ) {
    super({
      name: 'script-name-conflicts',
      logger: noopLogger,
      systemType: 'onprem',
      toolSetKind: family,
      ...given,
    });
    this.setConnectionContext({ kind: 'injected', connection });
    this.registerHandlers(
      registryOf(toolSets.stdio[family], 'stdio', { dataTools: true }),
    );
  }
}

const closing: (() => Promise<void>)[] = [];

/** A client of a `family` server over `store`; `started` counts the children and the SAP sessions of its runs. */
async function session(family: Family, given: IResourceStore, library = false) {
  let key: Parameters<IResourceStore['write']>[0] | undefined;
  const store: IResourceStore = {
    ...given,
    write: (own, input) => {
      key = own;
      return given.write(own, input);
    },
  };
  const started = { children: 0, sessions: 0 };
  const runner = realRunner();
  const starting = sapConnection('starting', 'EMBEDDED_SAP');
  registerFreshConnectionFactory(starting, async () => {
    started.sessions += 1;
    return sapConnection('run', 'EMBEDDED_SAP');
  });
  const server = new TestServer(family, starting, {
    resourceProviders: launcherResourceProviders({ scriptLibrary: library }),
    scriptRunOwner: new ScriptRunOwner({
      store: new RecordingStore([]),
      resources: store,
      runner: {
        launch: () => {
          started.children += 1;
          return runner.launch();
        },
        readMessage: runner.readMessage,
      },
    }),
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'script-name-conflicts', version: '1' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  closing.push(() => client.close());
  const call = async (name: string, args: Record<string, unknown>) => {
    const answer = await client.callTool({ name, arguments: args });
    const content = memberOf(answer, 'content');
    assert.ok(Array.isArray(content));
    const text = content.map((each) => memberOf(each, 'text')).join('');
    return { isError: answer.isError === true, body: JSON.parse(text) };
  };
  const core = family === 'core';
  /** One program as the model runs it; its run's document. */
  const run = async (
    item: Record<string, unknown>,
    wait?: boolean,
  ): Promise<Record<string, unknown>> => {
    const waits = wait === undefined ? {} : { wait };
    const { body } = core
      ? await call('RunScript', { ...item, ...waits })
      : await call('HandlerScript', { action: 'run', runs: [item], ...waits });
    return body.runs?.[0] ?? body;
  };
  const write = (text: string) =>
    core
      ? call('WriteScript', { script: text })
      : call('HandlerResource', { action: 'write', kind: 'script', text });
  const save = async (
    text: string,
  ): Promise<{ uri: string; note?: string }> => {
    const { isError, body } = await write(text);
    assert.equal(isError, false, JSON.stringify(body));
    return body;
  };
  return {
    started,
    run,
    runs: (items: readonly Record<string, unknown>[]) =>
      core
        ? call('RunScripts', { runs: items })
        : call('HandlerScript', { action: 'run', runs: items }),
    find: async (query?: string, count?: number) => {
      const asked = {
        ...(query === undefined ? {} : { query }),
        ...(count === undefined
          ? {}
          : { [core ? 'limit' : 'max_results']: count }),
      };
      const { body } = core
        ? await call('FindScript', asked)
        : await call('HandlerScript', { action: 'find', ...asked });
      return body;
    },
    write,
    save,
    /** A copy as a server of an earlier version kept it: its name not asked. */
    keptBefore: async (text: string): Promise<string> => {
      if (key === undefined) await save('return 0;');
      assert.ok(key !== undefined);
      const kept = await given.write(key, { kind: 'script', text });
      assert.ok('uri' in kept);
      return kept.uri;
    },
    discard: (uri: string) =>
      core
        ? call('DiscardResource', { uri })
        : call('HandlerResource', { action: 'discard', uri }),
    /** Refused with every one of `facts`, nothing started and no SAP session opened. */
    refused: async (
      item: Record<string, unknown>,
      facts: readonly string[],
      wait?: boolean,
    ) => {
      const before = { ...started };
      const { error, message } = await run(item, wait);
      assert.equal(error, 'script_name_conflict', String(message));
      for (const fact of [...facts, 'Ask the user', 'Nothing was started']) {
        assert.ok(String(message).includes(fact), `${fact}: ${message}`);
      }
      assert.deepEqual(started, before);
      return String(message);
    },
    ran: async (item: Record<string, unknown>, result: unknown = 'ran') => {
      const answer = await run(item);
      assert.equal(answer.result, result, JSON.stringify(answer));
    },
  };
}

describe('scripts of one name', () => {
  let root: string;
  let folder: string;

  beforeEach(async () => {
    resetProcessLatchForTests();
    root = await mkdtemp(join(tmpdir(), 'script-names-'));
    folder = join(root, 'scripts');
    await mkdir(folder);
  });
  afterEach(async () => {
    for (const close of closing.splice(0)) await close();
    resetProcessLatchForTests();
    await rm(root, { recursive: true, force: true });
  });
  const stored = () => standaloneResourceStore({ scriptDirectory: folder });
  const file = (name: string, text: string) =>
    writeFile(join(folder, name), text);

  for (const family of ['core', 'compact'] as const) {
    const discardTool =
      family === 'core' ? 'DiscardResource' : 'HandlerResource discard';

    it(`${family}: two saved scripts of one name, the case ignored, are refused, each naming both; others and inline source run`, async () => {
      const one = await session(family, stored());
      const first = (await one.save(script('collect'))).uri;
      const other = (await one.save(script('alone'))).uri;
      await one.ran({ script_uri: first });
      const second = await one.keptBefore(script('Collect'));
      const facts = [
        '"collect"',
        `${first} (saved)`,
        `${second} (saved)`,
        discardTool,
      ];
      const words = await one.refused({ script_uri: first }, facts);
      assert.ok(!words.includes('script folder'), words);
      await one.refused({ script_uri: second }, facts);
      await one.refused({ script_uri: first }, facts, false);
      await one.ran({ script_uri: other });
      await one.ran({ script: script('collect', 'inline') }, 'inline');
      // The user decided: the one that is left runs.
      await one.discard(first);
      await one.ran({ script_uri: second });
    });

    it(`${family}: a list with such a script is refused whole, the item named`, async () => {
      const one = await session(family, stored());
      const { uri } = await one.save(script('collect'));
      await one.keptBefore(script('collect'));
      const { isError, body } = await one.runs([
        { script: "return 'inline';" },
        { script_uri: uri },
      ]);
      assert.equal(isError, true);
      assert.equal(body.error, 'script_name_conflict');
      assert.ok(body.message.startsWith('runs[1].script_uri: '), body.message);
      assert.deepEqual(one.started, { children: 0, sessions: 0 });
    });

    it(`${family}: files of the script folder, by file name or @script, a saved one and a shipped one conflict alike, each with its way out`, async () => {
      await file('a.js', script('same'));
      await file('Same.js', "return 'ran';");
      await file('corpus.js', "return 'ran';");
      const one = await session(family, stored(), true);
      const saved = await one.keptBefore(script('Excerpt'));
      const folderWay = "on the server's machine by whoever may change it";
      const libraryWay = 'a shipped script cannot be changed';
      const words = await one.refused(
        { script_uri: 'mcp-abap://scripts/a.js' },
        [
          '"same"',
          "mcp-abap://scripts/a.js (the server's script folder)",
          "mcp-abap://scripts/Same.js (the server's script folder)",
          folderWay,
        ],
      );
      assert.ok(!words.includes(discardTool), words);
      for (const script_uri of [
        'mcp-abap://scripts/corpus.js',
        LIBRARY_CORPUS,
      ]) {
        await one.refused({ script_uri, args: {} }, [
          `${LIBRARY_CORPUS} (shipped library)`,
          "mcp-abap://scripts/corpus.js (the server's script folder)",
          folderWay,
          libraryWay,
        ]);
      }
      await one.refused({ script_uri: saved }, [
        'mcp-abap://library/analysis/excerpt.js (shipped library)',
        `${saved} (saved)`,
        libraryWay,
        discardTool,
      ]);
    });

    it(`${family}: a script's own start of one is refused, and tells the script why`, async () => {
      const one = await session(family, stored());
      const { uri } = await one.save(script('collect'));
      await one.keptBefore(script('collect'));
      const tool = family === 'core' ? 'RunScript' : 'HandlerScript';
      const args =
        family === 'core'
          ? { script_uri: uri }
          : { action: 'run', runs: [{ script_uri: uri }] };
      const answer = await one.run({
        script: `try { return JSON.stringify(await mcp.call(${JSON.stringify(tool)}, ${JSON.stringify(args)})); } catch (error) { return String(error.message); }`,
      });
      assert.ok(
        String(answer.result).includes('script_name_conflict'),
        JSON.stringify(answer),
      );
      assert.ok(String(answer.result).includes(uri));
      assert.equal(one.started.children, 1);
    });

    it(`${family}: no conflict: a file's own two names, no header, a broken header, a URI in another spelling, a library that is not served`, async () => {
      await file('collect it.js', script('collect'));
      await file('same.js', script('same'));
      await file('corpus.js', "return 'ran';");
      // Its @script is not read: the file name alone is its name.
      await file('broken.js', "/**\n * @script same\n */\nreturn 'ran';");
      const one = await session(family, stored());
      const plain = (await one.save("return 'ran';")).uri;
      await one.save("return 'ran';");
      for (const script_uri of [
        plain,
        'mcp-abap://scripts/collect%20it.js',
        'mcp-abap://scripts/collect it.js',
        'mcp-abap://scripts/%73ame.js',
        'mcp-abap://scripts/corpus.js',
      ]) {
        await one.ran({ script_uri });
      }
    });

    it(`${family}: another session's script does not count, and a folder that cannot be read refuses no run`, async () => {
      const store = stored();
      const one = await session(family, store);
      const other = await session(family, store);
      const { uri } = await one.save(script('collect'));
      const theirs = await other.save(script('collect'));
      assert.equal(theirs.note, undefined);
      await one.ran({ script_uri: uri });
      await other.ran({ script_uri: theirs.uri });
      await rm(folder, { recursive: true });
      await one.ran({ script_uri: uri });
    });

    it(`${family}: a store that lists nothing refuses no run of what it reads`, async () => {
      const inner = stored();
      const { findableScripts: _, ...rest } = inner;
      const one = await session(family, {
        ...rest,
        list: async () => {
          throw new Error('down');
        },
      });
      const { uri } = await one.save(script('collect'));
      await one.ran({ script_uri: uri });
    });

    it(`${family}: the finder answers them all, each marked, and the note says the same facts, by name and by words`, async () => {
      const one = await session(family, stored());
      const alone = (await one.save(script('alone'))).uri;
      const { uri } = await one.save(script('collect'));
      // The operator adds a file of that name while the server runs.
      await file('collect.js', "return 'ran';");
      const shared = {
        [uri]: 'collect',
        'mcp-abap://scripts/collect.js': 'collect',
      };
      const marks = (body: { scripts: Record<string, unknown>[] }) =>
        Object.fromEntries(
          body.scripts.map((each) => [each.uri, each.shared_name]),
        );
      const refusal = await one.refused({ script_uri: uri }, []);
      const facts = refusal.slice(
        refusal.indexOf('The name '),
        refusal.indexOf(' Nothing was started'),
      );
      const named = await one.find('collect');
      assert.deepEqual(marks(named), shared);
      assert.ok(named.note.includes(facts), named.note);
      const listed = await one.find();
      assert.deepEqual(marks(listed), { ...shared, [alone]: undefined });
      assert.ok(listed.note.includes(facts), listed.note);
      const words = await one.find('answers word');
      assert.deepEqual(marks(words), { [uri]: 'collect', [alone]: undefined });
      assert.ok(words.note.includes(facts), words.note);
      assert.ok(!(await one.find('alone')).note?.includes('shared'));
    });

    it(`${family}: a save under a taken name is refused with the facts, nothing stored; the old one discarded, it is saved`, async () => {
      await file('report.js', script('totals'));
      const one = await session(family, stored(), true);
      const first = (await one.save(script('collect', 'first'))).uri;
      const refused = async (name: string, facts: readonly string[]) => {
        const before = (await one.find(undefined, 999)).scripts.length;
        const { isError, body } = await one.write(script(name, 'second'));
        assert.equal(isError, true);
        assert.equal(body.error, 'script_name_conflict');
        for (const fact of [...facts, 'Nothing was saved', 'Ask the user']) {
          assert.ok(body.message.includes(fact), `${fact}: ${body.message}`);
        }
        assert.equal((await one.find(undefined, 999)).scripts.length, before);
      };
      await refused('Collect', ['"collect"', `${first} (saved)`, discardTool]);
      await refused('corpus', [`${LIBRARY_CORPUS} (shipped library)`]);
      for (const name of ['report', 'totals']) {
        await refused(name, [
          "mcp-abap://scripts/report.js (the server's script folder)",
        ]);
      }
      // The old one is untouched; discarded, its name is free.
      await one.ran({ script_uri: first }, 'first');
      await one.discard(first);
      const { uri } = await one.save(script('collect', 'second'));
      await one.ran({ script_uri: uri }, 'second');
      // No header, no name; another kind of resource has none either.
      await one.save("return 'collect';");
      await one.save("return 'collect';");
    });

    it(`${family}: a global script's name is taken for every session`, async () => {
      const directory = join(root, 'global');
      const store = standaloneResourceStore({ directory });
      const one = await session(family, store);
      const other = await session(family, store);
      const { uri } = await one.save(script('collect'));
      const { body } = await other.write(script('collect'));
      assert.equal(body.error, 'script_name_conflict');
      assert.ok(body.message.includes(uri), body.message);
    });

    it(`${family}: a folder that cannot be read refuses no save, and the answer says what was not checked`, async () => {
      const one = await session(family, stored());
      assert.equal((await one.save(script('one'))).note, undefined);
      await rm(folder, { recursive: true });
      assert.equal(
        (await one.save(script('two'))).note,
        "Some of the user's own scripts could not be read: its name was not checked against theirs.",
      );
      const { body } = await one.write(script('one'));
      assert.equal(body.error, 'script_name_conflict');
    });

    it(`${family}: an inline script renames a saved one, its text never answered: both run`, async () => {
      const one = await session(family, stored());
      const first = (await one.save(script('collect', 'first'))).uri;
      const second = await one.keptBefore(script('collect', 'second'));
      const [read, write, discard] =
        family === 'core'
          ? [
              "'ReadResource', { uri: args.uri }",
              "'WriteScript', { script }",
              "'DiscardResource', { uri: args.uri }",
            ]
          : [
              "'HandlerResource', { action: 'read', uri: args.uri }",
              "'HandlerResource', { action: 'write', kind: 'script', text: script }",
              "'HandlerResource', { action: 'discard', uri: args.uri }",
            ];
      const answer = await one.run({
        script: `const data = (answer) => JSON.parse(answer.content[0].text);
const { text } = data(await mcp.call(${read}));
const script = text.replace('@script ' + args.from, '@script ' + args.to);
const kept = data(await mcp.call(${write}));
await mcp.call(${discard});
return kept.uri;`,
        args: { uri: second, from: 'collect', to: 'collect-more' },
      });
      assert.equal(answer.state, 'finished', JSON.stringify(answer));
      await one.ran({ script_uri: first }, 'first');
      await one.ran({ script_uri: String(answer.result) }, 'second');
      const found = await one.find('collect-more');
      assert.equal(found.scripts[0].uri, answer.result);
    });

    it(`${family}: no two scripts of the shipped library share a name`, async () => {
      const one = await session(family, stored(), true);
      const { scripts } = await one.find(undefined, 999);
      assert.ok(scripts.length > 10);
      assert.deepEqual(
        scripts.filter((each: object) => 'shared_name' in each),
        [],
      );
    });
  }
});
