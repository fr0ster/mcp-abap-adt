/**
 * A script runs scripts on the three channels an exporter's `scriptRuns`
 * serve (spec "A script runs scripts"): `getHandlerEntries()` (the
 * `RunScript` entry called directly), `registerOnServer()` behind an
 * in-process MCP client, and an `TestMcpServer` given
 * `createRegistry()`.
 *
 * - **The parent's ports survive the exporter's wrappers**: a script's own
 *   `RunScript` starts a sub-run of its run — no handle, no
 *   place of the session's runs, one level below —, from what its parent
 *   captured: the strategy is not read again, and the sub-run is the
 *   parent's session's.
 * - **The run tools follow the script view**: where the model may start
 *   runs and scripts may not, the model's start works and the run's nested
 *   start is refused, on every channel.
 *
 * Runs in the unit suite on fake runner children (`runHarness.ts`) and fake
 * connections; nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { MemoryResourceStore } from '../../../../server-runtime/src/resourceStore';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import {
  scriptNestingDepthWords,
  serverRefusalOf,
} from '../../../lib/auth/serverRefusal';
import { noopLogger } from '../../../lib/handlerLogger';
import {
  HandlerExporter,
  type HandlerExporterOptions,
} from '../../../lib/handlers/HandlerExporter';
import type { ToolArgs } from '../../../lib/handlers/interfaces';
import { WAIT_FALSE_IN_SCRIPT_WORDS } from '../../../lib/scriptRuns/answers';
import { scriptExcludedWords } from '../../../lib/scriptRuns/exclusions';
import { notOfferedWords } from '../../../lib/scriptRuns/front';
import type {
  IScriptTools,
  ScriptToolAnswer,
} from '../../../lib/scriptRuns/scriptTools';
import {
  LiveSessionKeys,
  type SessionKey,
} from '../../../lib/state/sessionKeys';
import { TestMcpServer } from '../../helpers/TestMcpServer';
import {
  type FakeChild,
  type FakeConnection,
  type Stand,
  type StandOptions,
  sapConnection,
  stand,
  turns,
  until,
} from './runHarness';

afterEach(() => {
  resetProcessLatchForTests();
});

const PATHS = [
  'getHandlerEntries()',
  'registerOnServer()',
  'createRegistry()',
] as const;
type PathName = (typeof PATHS)[number];

/** One channel of an exporter's script runs, driven alike on every path. */
interface Channel {
  readonly path: PathName;
  /** The long session whose runs the channel's starts are. */
  key(): SessionKey;
  /** The names the channel offers the model. */
  names(): Promise<string[]>;
  /** Calls a tool on the channel as the model does: its answer's text. */
  tool(
    name: string,
    args: ToolArgs,
  ): Promise<{ isError: boolean; text: string }>;
  close(): Promise<void>;
}

function textOf(raw: unknown): { isError: boolean; text: string } {
  const answer = raw as { isError?: boolean; content?: { text: string }[] };
  const text = answer.content?.[0]?.text;
  assert.ok(text !== undefined);
  return { isError: answer.isError === true, text };
}

/** `path` over the stand's owner, the strategy and the exporter's access options. */
async function channel(
  path: PathName,
  s: Stand,
  tools: IScriptTools,
  access: Partial<HandlerExporterOptions> = {},
  /** How many run connections the factory makes before it rejects; absent, any. */
  connections?: { made: number; readonly limit: number },
): Promise<Channel> {
  const made: FakeConnection[] = [];
  const runConnection = async (): Promise<IAbapConnection> => {
    if (connections !== undefined) {
      connections.made += 1;
      if (connections.made > connections.limit) {
        throw new Error('the factory refused');
      }
    }
    const connection = sapConnection(
      `run${made.length + 1}`,
      'RUN_USER',
      s.events,
    );
    made.push(connection);
    return connection;
  };
  const starting = sapConnection('from', 'RUN_USER');
  const resources = s.owner.resources;
  const keys = new LiveSessionKeys({
    stores: resources === undefined ? [s.store] : [s.store, resources],
  });
  const minted: SessionKey[] = [];
  const begin = keys.begin.bind(keys);
  keys.begin = () => {
    const key = begin();
    minted.push(key);
    return key;
  };
  const exporterKey = (): SessionKey => {
    const key = minted[0];
    assert.ok(key !== undefined, 'the channel began a session');
    return key;
  };
  if (path === 'createRegistry()') {
    const exporter = new HandlerExporter({
      systemType: 'onprem',
      ...access,
      scriptRuns: { owner: s.owner, tools },
    });
    const server = new TestMcpServer({
      connection: starting,
      freshConnection: runConnection,
      systemType: 'onprem',
      handlersRegistry: exporter.createRegistry(),
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'embedder-client', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    return {
      path,
      key: () => {
        const key = server.sessionKey;
        assert.ok(key !== undefined);
        return key;
      },
      names: async () =>
        (await client.listTools()).tools.map((tool) => tool.name),
      tool: async (name, args) =>
        textOf(await client.callTool({ name, arguments: args })),
      close: () => client.close(),
    };
  }
  const exporter = new HandlerExporter({
    systemType: 'onprem',
    ...access,
    scriptRuns: {
      owner: s.owner,
      tools,
      freshConnection: runConnection,
      keys,
    },
  });
  if (path === 'getHandlerEntries()') {
    const entries = exporter.getHandlerEntries();
    return {
      path,
      key: exporterKey,
      names: async () => entries.map((entry) => entry.toolDefinition.name),
      tool: async (name, args) => {
        const entry = entries.find((each) => each.toolDefinition.name === name);
        assert.ok(entry !== undefined, `${name} is handed out`);
        return textOf(
          await entry.call({ connection: starting, logger: noopLogger }, args),
        );
      },
      close: async () => {},
    };
  }
  const server = new McpServer({ name: 'embedder', version: '1.0.0' });
  exporter.registerOnServer(server, () => starting);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'embedder-client', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return {
    path,
    key: exporterKey,
    names: async () =>
      (await client.listTools()).tools.map((tool) => tool.name),
    tool: async (name, args) =>
      textOf(await client.callTool({ name, arguments: args })),
    close: () => client.close(),
  };
}

/** The child at `index`, readied, its program sent. */
async function running(s: Stand, index: number): Promise<FakeChild> {
  await until(() => s.runner.children.length > index);
  const child = s.runner.children[index];
  assert.ok(child !== undefined);
  child.ready();
  await until(() => child.sent.some((message) => message.type === 'start'));
  return child;
}

/** The answer of the script's call `name(args)` as call `id` of `child`. */
async function scriptCall(
  child: FakeChild,
  id: number,
  name: string,
  args: ToolArgs,
): Promise<{ isError: boolean; text: string }> {
  child.call(id, name, args);
  let found: ScriptToolAnswer | undefined;
  await until(() => {
    for (const message of child.sent) {
      if (message.type === 'answer' && message.id === id) {
        found = message.result;
        return true;
      }
    }
    return false;
  });
  assert.ok(found !== undefined);
  return textOf(found);
}

/** A strategy that admits all and records what it was asked. */
function recording(): {
  tools: IScriptTools;
  admitted: string[];
  lists(): number;
} {
  const admitted: string[] = [];
  let lists = 0;
  return {
    admitted,
    lists: () => lists,
    tools: {
      admit: (call) => {
        admitted.push(call.name);
        return { allowed: true };
      },
      embedderTools: {
        list: () => {
          lists += 1;
          return {
            tools: [{ name: 'Mine', inputSchema: { type: 'object' } }],
            call: () => ({ content: [{ type: 'text', text: 'mine' }] }),
          };
        },
      },
    },
  };
}

const standOf = (options: StandOptions = {}) => stand(options);

describe("the parent's ports survive the exporter's wrappers", () => {
  for (const path of PATHS) {
    it(`${path}: a script's RunScript starts a sub-run of its run, from what the run captured`, async () => {
      const s = standOf({ scriptNestingDepth: 1 });
      const strategy = recording();
      const on = await channel(path, s, strategy.tools);
      try {
        const call = on.tool('RunScript', { script: 'top' });
        const top = await running(s, 0);
        assert.equal(strategy.lists(), 1);
        const reserved = s.events.filter((event) => event === 'reserve').length;
        top.call(1, 'RunScript', { script: 'sub' });
        const sub = await running(s, 1);
        // Not the model's start again: the strategy is not read again, and
        // the sub-run takes no place of the session's runs.
        assert.equal(strategy.lists(), 1, path);
        assert.equal(
          s.events.filter((event) => event === 'reserve').length,
          reserved,
          path,
        );
        assert.deepEqual(strategy.admitted, ['RunScript'], path);
        // The sub-run's calls meet the strategy its parent captured, and
        // reach the embedder's tools that run captured.
        const library = await scriptCall(sub, 1, 'GetClass', {
          class_name: 'ZCL_ONE',
        });
        assert.equal(library.isError, false, `${path}: ${library.text}`);
        assert.deepEqual(strategy.admitted, ['RunScript', 'GetClass'], path);
        assert.equal((await scriptCall(sub, 2, 'Mine', {})).text, 'mine');
        // One level below its parent: its own start is beyond depth 1.
        const deeper = await scriptCall(sub, 3, 'RunScript', {
          script: 'deeper',
        });
        assert.equal(deeper.isError, true, path);
        assert.deepEqual(JSON.parse(deeper.text), {
          error: 'script_nesting_depth',
          message: scriptNestingDepthWords(1),
        });
        // Several runs in one call are the model's: excluded from a script.
        const several = await scriptCall(sub, 4, 'RunScripts', {
          runs: [{ script: 'deeper' }],
        });
        assert.equal(several.text, scriptExcludedWords('RunScripts'), path);
        assert.equal(s.runner.children.length, 2, path);
        sub.done('inner');
        let answered: ScriptToolAnswer | undefined;
        await until(() => {
          for (const message of top.sent) {
            if (message.type === 'answer' && message.id === 1) {
              answered = message.result;
              return true;
            }
          }
          return false;
        });
        const document = JSON.parse(textOf(answered).text) as Record<
          string,
          unknown
        >;
        // A sub-run has no handle.
        assert.equal('handle' in document, false, path);
        assert.equal(document.state, 'finished', path);
        assert.equal(document.result, 'inner', path);
        top.done('outer');
        const answer = await call;
        assert.equal(answer.isError, false, `${path}: ${answer.text}`);
        const run = JSON.parse(answer.text) as Record<string, unknown>;
        assert.equal(typeof run.handle, 'string', path);
        assert.equal(run.result, 'outer', path);
      } finally {
        await on.close();
      }
    });

    it(`${path}: a sub-run is its parent's session's — the session's end stops both, the sub-run joined first`, async () => {
      const s = standOf();
      const on = await channel(path, s, recording().tools);
      try {
        const call = on.tool('RunScript', { script: 'top' });
        const top = await running(s, 0);
        top.call(1, 'RunScript', { script: 'sub' });
        const sub = await running(s, 1);
        top.windowsKill = true;
        sub.windowsKill = true;
        await s.owner.cutSession(on.key(), 'session_closed');
        assert.deepEqual(top.kills, ['SIGKILL'], path);
        assert.deepEqual(sub.kills, ['SIGKILL'], path);
        const logoffs = s.events.filter((event) => event.startsWith('logoff '));
        // The sub-run's connection (the second made) before its parent's.
        assert.deepEqual(logoffs, ['logoff run2', 'logoff run1'], path);
        assert.equal(s.owner.heldRuns(), 0, path);
        await call.catch(() => undefined);
      } finally {
        await on.close();
      }
    });
  }
});

describe("a start of a sub-run takes none of the run's SAP connections", () => {
  for (const path of PATHS) {
    it(`${path}: on a session whose connection cannot be opened, the call's own refusals answer`, async () => {
      // The factory makes the run's main connection and rejects from then on.
      const connections = { made: 0, limit: 1 };
      const s = standOf({ scriptNestingDepth: 0, parallelCalls: 4 });
      const on = await channel(path, s, recording().tools, {}, connections);
      try {
        const call = on.tool('RunScript', { script: 'top' });
        const top = await running(s, 0);
        assert.equal(connections.made, 1, path);
        const answerOn = async (
          id: number,
          session: number,
          name: string,
          args: Record<string, unknown>,
        ) => {
          top.call(id, name, args, [], session);
          let found: ScriptToolAnswer | undefined;
          await until(() => {
            for (const message of top.sent) {
              if (message.type === 'answer' && message.id === id) {
                found = message.result;
                return true;
              }
            }
            return false;
          });
          return textOf(found);
        };
        // Session 1 has no connection yet, and none can be opened.
        const beyond = await answerOn(1, 1, 'RunScript', {
          script: 'sub',
        });
        assert.equal(beyond.isError, true, path);
        assert.deepEqual(
          JSON.parse(beyond.text),
          {
            error: 'script_nesting_depth',
            message: scriptNestingDepthWords(0),
          },
          path,
        );
        const noWait = await answerOn(2, 2, 'RunScript', {
          script: 'sub',
          wait: false,
        });
        assert.equal(noWait.isError, true, path);
        assert.equal(noWait.text, WAIT_FALSE_IN_SCRIPT_WORDS, path);
        // Neither call asked the factory for a connection.
        assert.equal(connections.made, 1, path);
        // A tool that works on a connection still takes its session's.
        const needs = await answerOn(3, 3, 'GetClass', {
          class_name: 'ZCL_ONE',
        });
        assert.equal(needs.isError, true, path);
        assert.equal(connections.made, 2, path);
        top.done();
        await call;
      } finally {
        await on.close();
      }
    });
  }
});

describe("a run's answer placed by its size on the exporter's own paths", () => {
  for (const path of ['getHandlerEntries()', 'registerOnServer()'] as const) {
    it(`${path}: a large answer is its summary and a resource of the run's session`, async () => {
      const s = standOf({ answerMaxKb: 1 });
      const store = new MemoryResourceStore();
      Object.assign(s.owner, { resources: store });
      const on = await channel(path, s, recording().tools);
      try {
        const call = on.tool('RunScript', { script: 'top' });
        const top = await running(s, 0);
        const data = Array.from({ length: 300 }, (_, index) => ({ index }));
        top.done({ summary: { rows: 300 }, data });
        const answer = await call;
        assert.equal(answer.isError, false, `${path}: ${answer.text}`);
        const document = JSON.parse(answer.text) as {
          result: {
            summary: unknown;
            data_stored: { resources: { uri: string }[] };
          };
        };
        assert.deepEqual(document.result.summary, { rows: 300 });
        const [stored, ...others] = document.result.data_stored.resources;
        assert.ok(stored !== undefined);
        assert.equal(others.length, 0);
        // Under the run's own session, kind transfer, the data as its text.
        const record = await store.read(on.key(), stored.uri);
        assert.equal(record?.kind, 'transfer', path);
        assert.equal(record?.scope, 'session', path);
        assert.deepEqual(JSON.parse(record?.text ?? 'null'), data, path);
      } finally {
        await on.close();
      }
    });
  }
});

describe("a sub-run's large answer on the exporter's own paths", () => {
  for (const path of ['getHandlerEntries()', 'registerOnServer()'] as const) {
    it(`${path}: reaches its caller script whole, nothing stored`, async () => {
      const s = standOf({ answerMaxKb: 1 });
      const store = new MemoryResourceStore();
      Object.assign(s.owner, { resources: store });
      const on = await channel(path, s, recording().tools);
      try {
        const call = on.tool('RunScript', { script: 'top' });
        const top = await running(s, 0);
        top.call(1, 'RunScript', { script: 'sub' });
        const sub = await running(s, 1);
        const inner = {
          summary: { rows: 300 },
          data: Array.from({ length: 300 }, (_, index) => ({ index })),
        };
        sub.done(inner);
        let text: string | undefined;
        await until(() => {
          for (const message of top.sent) {
            if (message.type === 'answer' && message.id === 1) {
              text = message.result.content[0]?.text;
              return true;
            }
          }
          return false;
        });
        const document = JSON.parse(text ?? 'null') as Record<string, unknown>;
        assert.deepEqual(document.result, inner, path);
        assert.equal('warning' in document, false, path);
        assert.deepEqual(await store.list(on.key()), [], path);
        top.done();
        assert.equal((await call).isError, false, path);
      } finally {
        await on.close();
      }
    });
  }
});

describe("a sub-run's saved script on the exporter's own paths", () => {
  /** A stand whose owner holds an in-memory resource store. */
  function withStore(): Stand {
    const s = standOf();
    Object.assign(s.owner, { resources: new MemoryResourceStore() });
    return s;
  }

  for (const path of ['getHandlerEntries()', 'registerOnServer()'] as const) {
    it(`${path}: read under the run's session where the script view serves ReadResource`, async () => {
      const s = withStore();
      const on = await channel(path, s, recording().tools);
      try {
        const call = on.tool('RunScript', { script: 'top' });
        const top = await running(s, 0);
        const saved = await scriptCall(top, 1, 'WriteScript', {
          script: 'the saved one',
        });
        assert.equal(saved.isError, false, `${path}: ${saved.text}`);
        const uri = (JSON.parse(saved.text) as { uri: string }).uri;
        top.call(2, 'RunScript', { script_uri: uri });
        const sub = await running(s, 1);
        const sent = sub.sent.find((message) => message.type === 'start');
        assert.equal(
          sent?.type === 'start' ? sent.script : undefined,
          'the saved one',
          path,
        );
        sub.done();
        await until(() =>
          top.sent.some(
            (message) => message.type === 'answer' && message.id === 2,
          ),
        );
        top.done();
        assert.equal((await call).isError, false, path);
      } finally {
        await on.close();
      }
    });

    it(`${path}: scripts of one name are run neither by the model nor by a script, and none is saved under a taken one`, async () => {
      const s = withStore();
      const on = await channel(path, s, recording().tools);
      const script = `/**
 * @script twice
 * @description Answers one.
 * @input {"type": "object"}
 */
return 1;`;
      const refused = async (answer: Promise<{ text: string }>) => {
        const text = await answer.then(
          (each) => each.text,
          (error: unknown) =>
            JSON.stringify({ error: serverRefusalOf(error)?.code }),
        );
        assert.equal(JSON.parse(text).error, 'script_name_conflict', text);
      };
      try {
        const call = on.tool('RunScript', { script: 'top' });
        const top = await running(s, 0);
        const saved = await scriptCall(top, 1, 'WriteScript', { script });
        const { uri } = JSON.parse(saved.text);
        await refused(on.tool('WriteScript', { script }));
        // A copy as a server of an earlier version kept it.
        await s.owner.resources?.write(on.key(), {
          kind: 'script',
          text: script,
        });
        await refused(scriptCall(top, 2, 'RunScript', { script_uri: uri }));
        await refused(on.tool('RunScript', { script_uri: uri }));
        assert.equal(s.runner.children.length, 1, path);
        top.done();
        await call;
      } finally {
        await on.close();
      }
    });

    it(`${path}: not read where the script view serves no ReadResource`, async () => {
      const s = withStore();
      const on = await channel(path, s, recording().tools, {
        deniedActions: [parseDeniedEntry('ReadResource', 'test')],
      });
      try {
        const call = on.tool('RunScript', { script: 'top' });
        const top = await running(s, 0);
        const saved = await scriptCall(top, 1, 'WriteScript', {
          script: 'the saved one',
        });
        const uri = (JSON.parse(saved.text) as { uri: string }).uri;
        const refused = await scriptCall(top, 2, 'RunScript', {
          script_uri: uri,
        });
        assert.equal(refused.isError, true, path);
        assert.equal(
          (JSON.parse(refused.text) as { error: string }).error,
          'resource_not_available',
          path,
        );
        assert.equal(s.runner.children.length, 1, path);
        top.done();
        await call;
      } finally {
        await on.close();
      }
    });
  }
});

describe('the model may start runs and scripts may not', () => {
  // The ceiling keeps the run tools for the model whatever the lists say;
  // the deny is the script view's.
  const policy: Partial<HandlerExporterOptions> = {
    modelCeiling: new Set(['RunScript', 'GetScriptRun', 'StopScript']),
    deniedActions: [parseDeniedEntry('RunScript', 'test')],
  };

  for (const path of PATHS) {
    it(`${path}: the model's RunScript starts a run, and that run's nested start is refused`, async () => {
      const s = standOf();
      const strategy = recording();
      const on = await channel(path, s, strategy.tools, policy);
      try {
        const names = await on.names();
        assert.ok(names.includes('RunScript'), path);
        assert.ok(names.includes('RunScripts'), path);
        const call = on.tool('RunScript', { script: 'top' });
        const top = await running(s, 0);
        for (const [id, tool, args] of [
          [1, 'RunScript', { script: 'sub' }],
          [2, 'RunScripts', { runs: [{ script: 'sub' }] }],
        ] as const) {
          const refused = await scriptCall(top, id, tool, args);
          assert.equal(refused.isError, true, `${path}: ${tool}`);
          assert.equal(
            refused.text,
            `${tool} is not a tool of this channel; nothing was sent`,
            path,
          );
        }
        await turns();
        assert.equal(s.runner.children.length, 1, path);
        // Refused before the strategy: it was never asked.
        assert.deepEqual(strategy.admitted, [], path);
        // What the script view keeps is still the run's.
        const kept = await scriptCall(top, 3, 'GetInterface', {
          interface_name: 'ZIF_ONE',
        });
        assert.equal(kept.isError, false, `${path}: ${kept.text}`);
        top.done('alone');
        assert.equal((await call).isError, false, path);
      } finally {
        await on.close();
      }
    });
  }

  it('without the deny the same ceiling leaves scripts their run tools', async () => {
    for (const path of PATHS) {
      const s = standOf();
      const on = await channel(path, s, recording().tools, {
        modelCeiling: policy.modelCeiling,
      });
      try {
        const call = on.tool('RunScript', { script: 'top' });
        const top = await running(s, 0);
        top.call(1, 'RunScript', { script: 'sub' });
        const sub = await running(s, 1);
        sub.done();
        await until(() =>
          top.sent.some((message) => message.type === 'answer'),
        );
        top.done();
        assert.equal((await call).isError, false, path);
      } finally {
        await on.close();
      }
    }
  });
});

describe('the exporter serves no debugger, so its scripts get none', () => {
  for (const path of PATHS) {
    it(`${path}: a script's call of a debugger tool is refused as not a tool of this channel, the strategy not asked`, async () => {
      const s = standOf();
      const strategy = recording();
      const on = await channel(path, s, strategy.tools);
      try {
        // The model is served none either.
        const offered = await on.names();
        assert.deepEqual(
          offered.filter((name) => name.includes('Debug')),
          [],
          path,
        );
        const call = on.tool('RunScript', { script: 'top' });
        const top = await running(s, 0);
        const calls: ReadonlyArray<readonly [string, ToolArgs]> = [
          ['DebugStartListener', { breakpoints: [{ statement: 'WRITE' }] }],
          ['DebugStop', { state_handle: 'F'.repeat(32) }],
          ['AmdpDebugStart', {}],
          ['HandlerDebug', { kind: 'abap', action: 'check_listener' }],
          ['HandlerDebug', { action: 'batch_begin' }],
        ];
        let id = 0;
        for (const [name, args] of calls) {
          id += 1;
          const refused = await scriptCall(top, id, name, args);
          assert.equal(refused.isError, true, `${path}: ${name}`);
          assert.equal(refused.text, notOfferedWords(name), `${path}: ${name}`);
        }
        assert.deepEqual(strategy.admitted, [], path);
        top.done('outer');
        const answer = await call;
        assert.equal(answer.isError, false, `${path}: ${answer.text}`);
      } finally {
        await on.close();
      }
    });
  }
});
