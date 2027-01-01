/**
 * `HandlerExporterOptions.scriptRuns` on `registerOnServer()` (spec §3,
 * §4.0, §4.2, §4.4, §8): the three script-run tools registered on the
 * embedder's `McpServer` beside the others, decided by the option alone; a
 * run's map is what the registration listed on the exporter's kind; the
 * provider asked for the three tools' calls only; the SDK's request signal
 * is the starting call's.
 *
 * Runs in the unit suite behind an in-process MCP client, on a fake runner
 * child (`scriptRuns/runHarness.ts`) and fake connections; nothing leaves
 * the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { READ_ONLY_TOOL_DEFINITION as RunScriptReadOnly } from '../../handlers/script_run/handleRunScript';
import { withScriptParallelCalls } from '../../lib/description';
import { noopLogger } from '../../lib/handlerLogger';
import {
  HandlerExporter,
  type HandlerExporterOptions,
} from '../../lib/handlers/HandlerExporter';
import { withAnswerData } from '../../lib/scriptRuns/answerData';
import { DEFAULT_PARALLEL_CALLS } from '../../lib/scriptRuns/parallelCalls';
import type {
  EmbedderScriptRunTools,
  IScriptTools,
} from '../../lib/scriptRuns/scriptTools';
import { LiveSessionKeys } from '../../lib/state/sessionKeys';
import {
  deferred,
  type FakeChild,
  type FakeConnection,
  type Stand,
  sapConnection,
  stand,
  turns,
  until,
} from './scriptRuns/runHarness';

const SCRIPT_TOOLS = ['RunScript', 'RunScripts', 'StopScript', 'GetScriptRun'];

const admitAll: IScriptTools = { admit: () => ({ allowed: true }) };

interface Answer {
  content: { type: string; text: string }[];
  isError?: boolean;
}

/** The JSON document a script-run tool answered. */
function documentOf(answer: unknown): Record<string, unknown> {
  const text = (answer as Answer).content[0]?.text;
  assert.ok(text !== undefined);
  return JSON.parse(text) as Record<string, unknown>;
}

function exporterOf(
  s: Stand,
  options: Partial<HandlerExporterOptions> & { tools?: IScriptTools } = {},
): { exporter: HandlerExporter; made: FakeConnection[] } {
  const made: FakeConnection[] = [];
  const { tools, ...rest } = options;
  const exporter = new HandlerExporter({
    systemType: 'onprem',
    ...rest,
    scriptRuns: {
      owner: s.owner,
      tools: tools ?? admitAll,
      freshConnection: async () => {
        const connection = sapConnection(
          `c${made.length + 1}`,
          'RUN_USER',
          s.events,
        );
        made.push(connection);
        return connection;
      },
    },
  });
  return { exporter, made };
}

interface Served {
  client: Client;
  server: McpServer;
  /** What each registered script tool's callback answered, by tool. */
  answers: { name: string; answer: unknown }[];
  /** How many times the provider was asked. */
  asked(): number;
  close(): Promise<void>;
}

/**
 * `exporter` registered on an embedder's `McpServer` (`registerOnServer`)
 * with a provider answering `connection`, behind an in-process client.
 */
async function onServer(
  exporter: HandlerExporter,
  connection: IAbapConnection,
): Promise<Served> {
  const server = new McpServer({ name: 'embedder', version: '1.0.0' });
  const answers: Served['answers'] = [];
  // What a callback answered, seen on the server: a cancelled request's
  // answer never reaches the client.
  const register = server.registerTool.bind(server);
  server.registerTool = ((
    name: string,
    config: never,
    callback: (args: never, extra: never) => Promise<unknown>,
  ) =>
    register(name, config, (async (args: never, extra: never) => {
      const answer = await callback(args, extra);
      answers.push({ name, answer });
      return answer;
    }) as never)) as never;
  let asked = 0;
  exporter.registerOnServer(server, () => {
    asked += 1;
    return connection;
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'embedder-client', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return {
    client,
    server,
    answers,
    asked: () => asked,
    close: () => client.close(),
  };
}

async function listedNames(client: Client): Promise<string[]> {
  return (await client.listTools()).tools.map((tool) => tool.name);
}

/** Starts a run through the client, its child ready: the handle and the child. */
async function startOn(
  s: Stand,
  served: Served,
): Promise<{ handle: string; child: FakeChild }> {
  const before = s.runner.children.length;
  const answer = served.client.callTool({
    name: 'RunScript',
    arguments: { script: 'return 1', wait: false },
  });
  await until(() => s.runner.children.length === before + 1);
  const child = s.runner.children[before];
  assert.ok(child !== undefined);
  child.ready();
  const started = documentOf(await answer);
  assert.equal(started.state, 'running');
  assert.equal(typeof started.handle, 'string');
  return { handle: started.handle as string, child };
}

/** The answer the child got to its call `id`. */
async function answerTo(child: FakeChild, id: number): Promise<Answer> {
  let found: Answer | undefined;
  await until(() => {
    for (const message of child.sent) {
      if (message.type === 'answer' && message.id === id) {
        found = message.result as Answer;
        return true;
      }
    }
    return false;
  });
  assert.ok(found !== undefined);
  return found;
}

describe('registerOnServer with scriptRuns: the tools listed', () => {
  it('without scriptRuns no script-run tool is registered', async () => {
    const served = await onServer(
      new HandlerExporter({ systemType: 'onprem' }),
      sapConnection('from', 'RUN_USER'),
    );
    try {
      const listed = await listedNames(served.client);
      for (const name of SCRIPT_TOOLS) {
        assert.equal(listed.includes(name), false);
      }
    } finally {
      await served.close();
    }
  });

  it('setting only scriptRuns lists exactly RunScript, RunScripts, StopScript and GetScriptRun beside the others', async () => {
    const s = stand();
    const plain = await onServer(
      new HandlerExporter({ systemType: 'onprem' }),
      sapConnection('from', 'RUN_USER'),
    );
    const withRuns = await onServer(
      exporterOf(s).exporter,
      sapConnection('from', 'RUN_USER'),
    );
    try {
      const before = await listedNames(plain.client);
      const after = await listedNames(withRuns.client);
      assert.deepEqual(
        after.filter((name) => !before.includes(name)).sort(),
        [...SCRIPT_TOOLS].sort(),
      );
      assert.equal(after.length, before.length + SCRIPT_TOOLS.length);
      // Registered after the other tools.
      assert.deepEqual(
        after.slice(-SCRIPT_TOOLS.length).sort(),
        [...SCRIPT_TOOLS].sort(),
      );
    } finally {
      await plain.close();
      await withRuns.close();
    }
  });

  it('RunScript is [read-only] when every tool the registration listed is read-only and the strategy has no embedder tools', async () => {
    const s = stand();
    const served = await onServer(
      exporterOf(s, { includeHighLevel: false, includeSystem: false }).exporter,
      sapConnection('from', 'RUN_USER'),
    );
    try {
      const runScript = (await served.client.listTools()).tools.find(
        (tool) => tool.name === 'RunScript',
      );
      assert.equal(
        runScript?.description,
        withScriptParallelCalls(
          RunScriptReadOnly.description,
          DEFAULT_PARALLEL_CALLS,
        ),
      );
    } finally {
      await served.close();
    }
  });

  it("RunScripts states the owner's bounds: its scripts at once and each script's calls", async () => {
    const s = stand({ scriptRunsParallel: 3 });
    const served = await onServer(
      exporterOf(s).exporter,
      sapConnection('from', 'RUN_USER'),
    );
    try {
      const runScripts = (await served.client.listTools()).tools.find(
        (tool) => tool.name === 'RunScripts',
      );
      const description = runScripts?.description ?? '';
      assert.ok(
        description.includes(
          "At most 3 run at once; the rest wait in order and start as these end. They run outside the session's runs and its limit, and only the call's result reports them.",
        ),
        description,
      );
      assert.ok(
        description.includes(
          `Runs up to ${DEFAULT_PARALLEL_CALLS} SAP sessions at once`,
        ),
        description,
      );
    } finally {
      await served.close();
    }
  });

  it('a name the server already has: the script tools registered in that step removed, the words thrown, the others stay', async () => {
    const s = stand();
    const server = new McpServer({ name: 'embedder', version: '1.0.0' });
    server.registerTool(
      'GetScriptRun',
      { description: "the embedder's own" },
      async () => ({ content: [{ type: 'text', text: 'mine' }] }),
    );
    assert.throws(
      () =>
        exporterOf(s).exporter.registerOnServer(server, () =>
          sapConnection('from', 'RUN_USER'),
        ),
      {
        message:
          'a script tool could not be registered: the server already has a tool of its name',
      },
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'embedder-client', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    try {
      const tools = (await client.listTools()).tools;
      const names = tools.map((tool) => tool.name);
      assert.equal(names.includes('RunScript'), false);
      assert.equal(names.includes('StopScript'), false);
      assert.equal(
        tools.find((tool) => tool.name === 'GetScriptRun')?.description,
        "the embedder's own",
      );
      assert.ok(names.includes('GetClass'));
      assert.ok(names.includes('SearchObject'));
    } finally {
      await client.close();
    }
  });
});

describe('a run started on registerOnServer', () => {
  it("a tool the exporter's kind does not list is not dispatched: not a tool of this channel", async () => {
    const s = stand();
    const { exporter } = exporterOf(s, { systemType: 'cloud' });
    // Handed out on getHandlerEntries(), not listed on a cloud registration.
    assert.ok(
      exporter
        .getHandlerEntries()
        .some((entry) => entry.toolDefinition.name === 'DeleteProgram'),
    );
    const served = await onServer(exporter, sapConnection('from', 'RUN_USER'));
    try {
      assert.equal(
        (await listedNames(served.client)).includes('DeleteProgram'),
        false,
      );
      const { child } = await startOn(s, served);
      child.call(1, 'DeleteProgram', { program_name: 'ZPROG' });
      assert.deepEqual(await answerTo(child, 1), {
        content: [
          {
            type: 'text',
            text: 'DeleteProgram is not a tool of this channel; nothing was sent',
          },
        ],
        isError: true,
      });
    } finally {
      await served.close();
    }
  });

  it("the provider is asked for the three tools' calls, never for a script's call", async () => {
    const s = stand();
    const from = sapConnection('from', 'RUN_USER');
    const { exporter, made } = exporterOf(s);
    const served = await onServer(exporter, from);
    try {
      const { handle, child } = await startOn(s, served);
      assert.equal(served.asked(), 1);
      child.call(1, 'GetClass', { class_name: 'ZCL_ONE' });
      const read = await answerTo(child, 1);
      assert.notEqual(read.isError, true);
      child.call(2, 'SearchObject', { object_name: 'ZCL*' });
      await answerTo(child, 2);
      assert.equal(served.asked(), 1);
      const got = documentOf(
        await served.client.callTool({
          name: 'GetScriptRun',
          arguments: { handle },
        }),
      );
      assert.equal(got.state, 'running');
      const stopped = documentOf(
        await served.client.callTool({
          name: 'StopScript',
          arguments: { handle },
        }),
      );
      assert.deepEqual(stopped, { handle, state: 'stopped' });
      assert.equal(served.asked(), 3);
      // The script's calls ran on the run's own connections.
      assert.ok(made.length > 0);
      assert.deepEqual(
        (from as unknown as { requests: unknown[] }).requests,
        [],
      );
    } finally {
      await served.close();
    }
  });

  it("one script calls a library tool and an embedder tool and returns both: list() gets the caller, the run's call gets the args and { signal }, and its answer reaches the script with its data beside the text", async () => {
    const s = stand();
    const seen: {
      name: string;
      args: unknown;
      signal: AbortSignal;
      /** Whether the signal had aborted when the call came. */
      abortedAtCall: boolean;
      options: object;
    }[] = [];
    const listedFor: unknown[] = [];
    const mine = {
      content: [{ type: 'text' as const, text: 'the embedder answered' }],
    };
    const tools: IScriptTools = {
      admit: () => ({ allowed: true }),
      embedderTools: {
        list: (caller) => {
          listedFor.push(caller);
          return {
            tools: [{ name: 'Mine', inputSchema: { type: 'object' } }],
            call: (name, args, options) => {
              seen.push({
                name,
                args,
                signal: options.signal,
                abortedAtCall: options.signal.aborted,
                options,
              });
              return mine;
            },
          };
        },
      },
    };
    const served = await onServer(
      exporterOf(s, { tools }).exporter,
      sapConnection('from', 'RUN_USER'),
    );
    try {
      const { handle, child } = await startOn(s, served);
      child.call(1, 'GetClass', { class_name: 'ZCL_ONE' });
      const library = await answerTo(child, 1);
      assert.notEqual(library.isError, true);
      assert.ok(library.content.length > 0);
      child.call(2, 'Mine', { object: 'ZCL_ONE', depth: 2 });
      const embedder = await answerTo(child, 2);
      assert.deepEqual(embedder, withAnswerData(mine));
      assert.equal(seen.length, 1);
      const [call] = seen;
      assert.ok(call !== undefined);
      assert.equal(call.name, 'Mine');
      assert.deepEqual(call.args, { object: 'ZCL_ONE', depth: 2 });
      assert.ok(call.signal instanceof AbortSignal);
      assert.equal(call.abortedAtCall, false);
      assert.deepEqual(Object.keys(call.options), ['signal']);
      assert.deepEqual(listedFor, [
        {
          system: JSON.stringify(['http', 'https://example.com', '']),
          client: '',
          user: 'RUN_USER',
        },
      ]);
      child.done({ library: library.content, embedder: embedder.content });
      await until(() => s.store.finished.length === 1);
      const document = documentOf(
        await served.client.callTool({
          name: 'GetScriptRun',
          arguments: { handle },
        }),
      );
      assert.equal(document.state, 'finished');
      assert.deepEqual(document.result, {
        library: library.content,
        embedder: mine.content,
      });
    } finally {
      await served.close();
    }
  });

  it("an abort of the client's request while list() is pending: The request was cancelled., nothing reserved", async () => {
    const s = stand();
    const listing = deferred();
    const listed = deferred<EmbedderScriptRunTools>();
    const tools: IScriptTools = {
      admit: () => ({ allowed: true }),
      embedderTools: {
        list: () => {
          listing.resolve();
          return listed.promise;
        },
      },
    };
    const served = await onServer(
      exporterOf(s, { tools }).exporter,
      sapConnection('from', 'RUN_USER'),
    );
    try {
      const controller = new AbortController();
      const cancelled = assert.rejects(
        served.client.callTool(
          { name: 'RunScript', arguments: { script: 'return 1' } },
          undefined,
          { signal: controller.signal },
        ),
      );
      await listing.promise;
      controller.abort();
      await cancelled;
      await until(() => served.answers.length === 1);
      assert.deepEqual(served.answers[0], {
        name: 'RunScript',
        answer: {
          isError: true,
          content: [{ type: 'text', text: 'The request was cancelled.' }],
        },
      });
      // A late answer of list() is ignored.
      listed.resolve({
        tools: [{ name: 'Mine', inputSchema: {} }],
        call: () => ({ content: [] }),
      });
      await turns();
      assert.equal(s.events.includes('reserve'), false);
      assert.equal(s.runner.children.length, 0);
    } finally {
      await served.close();
    }
  });

  it("a run started via getHandlerEntries() is that entry list's session's: a server's session does not see it", async () => {
    const s = stand();
    const { exporter } = exporterOf(s);
    const from = sapConnection('from', 'RUN_USER');
    const entries = exporter.getHandlerEntries();
    const entry = (name: string) => {
      const found = entries.find((each) => each.toolDefinition.name === name);
      assert.ok(found !== undefined);
      return found;
    };
    const answer = entry('RunScript').call(
      { connection: from, logger: noopLogger },
      { script: 'return 1', wait: false } as never,
    );
    await until(() => s.runner.children.length === 1);
    s.runner.children[0]?.ready();
    const started = documentOf(await answer);
    const handle = started.handle as string;
    const served = await onServer(exporter, sapConnection('again', 'RUN_USER'));
    try {
      const got = documentOf(
        await served.client.callTool({
          name: 'GetScriptRun',
          arguments: { handle },
        }),
      );
      assert.equal(got.error, 'script_run_not_available');
      const stopped = documentOf(
        await entry('StopScript').call(
          { connection: from, logger: noopLogger },
          { handle } as never,
        ),
      );
      assert.deepEqual(stopped, { handle, state: 'stopped' });
    } finally {
      await served.close();
    }
  });

  it('two servers are two sessions: a run started on one is not seen on the other, of the same SAP user', async () => {
    const s = stand();
    const { exporter } = exporterOf(s);
    const one = await onServer(exporter, sapConnection('one', 'RUN_USER'));
    const two = await onServer(exporter, sapConnection('two', 'RUN_USER'));
    try {
      const answer = one.client.callTool({
        name: 'RunScript',
        arguments: { script: 'return 1', wait: false },
      });
      await until(() => s.runner.children.length === 1);
      s.runner.children[0]?.ready();
      const handle = documentOf(await answer).handle as string;
      const there = documentOf(
        await two.client.callTool({
          name: 'GetScriptRun',
          arguments: { handle },
        }),
      );
      assert.equal(there.error, 'script_run_not_available');
      const here = documentOf(
        await one.client.callTool({
          name: 'GetScriptRun',
          arguments: { handle },
        }),
      );
      assert.equal(here.state, 'running');
    } finally {
      await one.close();
      await two.close();
    }
  });

  it("the server's close ends its session: its executing run stopped, its records dropped, an onclose set before still called", async (t) => {
    const s = stand();
    // A red case leaves no run behind.
    t.after(() => s.owner.killAll());
    const { exporter } = exporterOf(s);
    const server = new McpServer({ name: 'embedder', version: '1.0.0' });
    let earlier = 0;
    server.server.onclose = () => {
      earlier += 1;
    };
    exporter.registerOnServer(server, () => sapConnection('c', 'RUN_USER'));
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'embedder-client', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    const answer = client.callTool({
      name: 'RunScript',
      arguments: { script: 'return 1', wait: false },
    });
    await until(() => s.runner.children.length === 1);
    const child = s.runner.children[0];
    assert.ok(child !== undefined);
    child.ready();
    await answer;
    await client.close();
    // The session's end: the run's child killed, the store told to drop it.
    await until(() => s.events.includes('end session'));
    assert.ok(child.kills.includes('SIGKILL'));
    assert.equal(s.owner.liveChildren(), 0);
    // Its terminal record came after the key was retired: refused, kept nowhere.
    assert.deepEqual(s.store.finished, []);
    assert.equal(earlier, 1);
  });

  it('endSession(server) ends the session as the close does; a second end does nothing', async (t) => {
    const s = stand();
    // A red case leaves no run behind.
    t.after(() => s.owner.killAll());
    const { exporter } = exporterOf(s);
    const served = await onServer(exporter, sapConnection('c', 'RUN_USER'));
    try {
      const answer = served.client.callTool({
        name: 'RunScript',
        arguments: { script: 'return 1', wait: false },
      });
      await until(() => s.runner.children.length === 1);
      s.runner.children[0]?.ready();
      const handle = documentOf(await answer).handle as string;
      await exporter.endSession(served.server);
      assert.ok(s.events.includes('end session'));
      assert.equal(s.owner.liveChildren(), 0);
      const after = documentOf(
        await served.client.callTool({
          name: 'GetScriptRun',
          arguments: { handle },
        }),
      );
      assert.equal(after.error, 'state_unavailable');
      await exporter.endSession(served.server);
    } finally {
      await served.close();
    }
  });

  it('RunScripts whose session ends while its provider is pending is refused state_unavailable: no scope, no source asked, nothing started', async (t) => {
    const s = stand({ scriptRunsParallel: 1 });
    t.after(() => s.owner.killAll());
    const { exporter } = exporterOf(s);
    const from = sapConnection('from', 'RUN_USER');
    // Every caller lookup a start makes reads the connection's system
    // information: counted, so a source asked after the end shows.
    let lookups = 0;
    const answerRequest = from.makeAdtRequest.bind(from);
    from.makeAdtRequest = (async (options) => {
      if (options.url.includes('systeminformation')) lookups += 1;
      return answerRequest(options);
    }) as IAbapConnection['makeAdtRequest'];
    const server = new McpServer({ name: 'embedder', version: '1.0.0' });
    const asked = deferred();
    const provided = deferred();
    exporter.registerOnServer(server, async () => {
      asked.resolve();
      await provided.promise;
      return from;
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'embedder-client', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    try {
      const answer = client.callTool({
        name: 'RunScripts',
        arguments: { runs: [{ script: 'return 1' }, { script: 'return 2' }] },
      });
      await asked.promise;
      await exporter.endSession(server);
      provided.resolve();
      const document = documentOf(await answer);
      assert.equal(document.error, 'state_unavailable');
      assert.equal(lookups, 0);
      assert.equal(s.runner.children.length, 0);
      assert.equal(s.owner.heldRuns(), 0);
    } finally {
      await client.close();
    }
  });

  it('registered twice on one server: the same session, no second key minted', () => {
    const s = stand();
    const keys = new LiveSessionKeys({ stores: [s.store] });
    let minted = 0;
    const begin = keys.begin.bind(keys);
    keys.begin = () => {
      minted += 1;
      return begin();
    };
    // Only the script tools, so the second registration reaches them.
    const exporter = new HandlerExporter({
      systemType: 'onprem',
      includeReadOnly: false,
      includeHighLevel: false,
      includeSystem: false,
      includeSearch: false,
      scriptRuns: { owner: s.owner, tools: admitAll, keys },
    });
    const server = new McpServer({ name: 'embedder', version: '1.0.0' });
    const provider = () => sapConnection('c', 'RUN_USER');
    exporter.registerOnServer(server, provider);
    // The second registration's script tools are already there: it throws.
    assert.throws(() => exporter.registerOnServer(server, provider));
    assert.equal(minted, 1);
  });
});
