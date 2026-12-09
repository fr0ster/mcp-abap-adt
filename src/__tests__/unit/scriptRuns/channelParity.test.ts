/**
 * Parity across the three channels an exporter's `scriptRuns` serve (spec
 * §4, §4.0, §5, §6.1, §7, §10 "parity" and "lifecycle"):
 * `getHandlerEntries()` (the `RunScript` entry called directly),
 * `registerOnServer()` behind an in-process MCP client, and an
 * `EmbeddableMcpServer` given `createRegistry()`. One table of script calls
 * answers the same on the three; `defaultScriptTools()`'s verdicts hold on
 * the three; an embedder tool that starts a run is counted against the
 * owner's limit; the owner key differs by connection kind; a SAP session
 * ending ends no run; `killAll()` reaches the runs of every channel.
 *
 * Runs in the unit suite on fake runner children (`runHarness.ts`) and fake
 * connections; nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { afterEach, describe, it, type TestContext } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod';
import { EmbeddableMcpServer } from '../../../embeddable/EmbeddableMcpServer';
import type {
  AccessVerdict,
  IAccessChecks,
} from '../../../lib/access/accessChecks';
import { refusalOf } from '../../../lib/access/listedAccessChecks';
import { resetProcessLatchForTests, settled } from '../../../lib/activeTools';
import { ServerRefusal } from '../../../lib/auth/serverRefusal';
import { createAbapConnection } from '../../../lib/connectionFactory';
import { noopLogger } from '../../../lib/handlerLogger';
import { HighLevelHandlersGroup } from '../../../lib/handlers/groups/HighLevelHandlersGroup';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import { defineTool } from '../../../lib/handlers/interfaces';
import type { JsonObject } from '../../../lib/json';
import { ownedConnections } from '../../../lib/ownedConnections';
import { runWithRequestSignal } from '../../../lib/requestSignal';
import {
  scriptArgumentWords,
  scriptExcludedWords,
} from '../../../lib/scriptRuns/exclusions';
import {
  defaultScriptTools,
  type EmbedderScriptRunTools,
  type IScriptTools,
  type ScriptToolAnswer,
} from '../../../lib/scriptRuns/scriptTools';
import {
  LiveSessionKeys,
  type SessionKey,
} from '../../../lib/state/sessionKeys';
import {
  answerArm,
  answerEnvelope,
  projectedAnswer,
} from '../../../lib/structuredAnswers';
import { plainToolAnswer } from '../../../lib/toolResult';
import { return_error } from '../../../lib/utils';
import { clientOf } from '../backgroundRuns/harness';
import { ADMITTED, EXCLUDED } from './eligibilityTable';
import {
  deferred,
  type FakeChild,
  type FakeConnection,
  realRunner,
  type Stand,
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

/** `recordingConnection`'s URL, as an owner key names it. */
const SYSTEM = JSON.stringify(['http', 'https://example.com', '']);

/** What a channel's own tool (RunScript, GetScriptRun, StopScript) answered. */
type Outcome =
  | { readonly document: Record<string, unknown> }
  | { readonly refused: string };

interface Setup {
  readonly structuredContent?: boolean;
  readonly tools: IScriptTools;
  /** The exporter's on its paths; the hosting server's on `createRegistry()`. */
  readonly accessChecks?: IAccessChecks;
}

/** One channel of an exporter's script runs, driven alike on every path. */
interface Channel {
  readonly path: PathName;
  /** The long session whose runs the channel's starts are (spec §2.2, §5). */
  key(): SessionKey;
  /** The run's connections, as the run-connection factory made them. */
  readonly made: FakeConnection[];
  /** The names the channel offers: its map (spec §4.0). */
  names(): Promise<string[]>;
  /**
   * Calls a script-run tool on the channel; `from` is the call's connection
   * on the exporter paths (default: `RUN_USER` at `recordingConnection`'s URL).
   */
  tool(
    name: string,
    args: Record<string, unknown>,
    from?: IAbapConnection,
    signal?: AbortSignal,
  ): Promise<Outcome>;
  close(): Promise<void>;
}

/** The JSON document a tool's text answered, or its refusal's code. */
function outcomeOf(raw: unknown): Outcome {
  const answer = raw as { isError?: boolean; content?: { text: string }[] };
  const text = answer.content?.[0]?.text;
  assert.ok(text !== undefined);
  const parsed = JSON.parse(text) as Record<string, unknown>;
  if (answer.isError === true) {
    assert.equal(typeof parsed.error, 'string', text);
    return { refused: parsed.error as string };
  }
  return { document: parsed };
}

/** The exporter's run-connection factory, recording what it made. */
function factory(s: Stand, made: FakeConnection[]) {
  return async (): Promise<IAbapConnection> => {
    const connection = sapConnection(
      `run${made.length + 1}`,
      'RUN_USER',
      s.events,
    );
    made.push(connection);
    return connection;
  };
}

/** `path` over the stand's owner, the setup's strategy and access checks. */
async function channel(
  path: PathName,
  s: Stand,
  setup: Setup,
): Promise<Channel> {
  const made: FakeConnection[] = [];
  const startingDefault = sapConnection('from', 'RUN_USER');
  // The exporter's sessions, minted in a registry of the test's: each
  // registration and each entry list is one.
  const keys = new LiveSessionKeys({ stores: [s.store] });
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
      structuredContent: setup.structuredContent ?? false,
      scriptRuns: { owner: s.owner, tools: setup.tools },
    });
    const server = new EmbeddableMcpServer({
      connection: startingDefault,
      freshConnection: factory(s, made),
      systemType: 'onprem',
      structuredContent: setup.structuredContent ?? false,
      handlersRegistry: exporter.createRegistry(),
      ...(setup.accessChecks !== undefined
        ? { accessChecks: setup.accessChecks }
        : {}),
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
      made,
      names: async () =>
        (await client.listTools()).tools.map((tool) => tool.name),
      // A server reads no client's cancellation (26.2.0): no signal here.
      tool: async (name, args, from, signal) => {
        assert.equal(from, undefined, 'the server has one connection');
        assert.equal(signal, undefined, 'a server call takes no signal');
        return outcomeOf(await client.callTool({ name, arguments: args }));
      },
      close: () => client.close(),
    };
  }
  const exporter = new HandlerExporter({
    systemType: 'onprem',
    structuredContent: setup.structuredContent ?? false,
    ...(setup.accessChecks !== undefined
      ? { accessChecks: setup.accessChecks }
      : {}),
    scriptRuns: {
      owner: s.owner,
      tools: setup.tools,
      freshConnection: factory(s, made),
      keys,
    },
  });
  if (path === 'getHandlerEntries()') {
    const entries = exporter.getHandlerEntries();
    return {
      path,
      key: exporterKey,
      made,
      names: async () => entries.map((entry) => entry.toolDefinition.name),
      tool: async (name, args, from = startingDefault, signal) => {
        const entry = entries.find((each) => each.toolDefinition.name === name);
        assert.ok(entry !== undefined, `${name} is handed out`);
        const called = () =>
          entry.call({ connection: from, logger: noopLogger }, args as never);
        try {
          return outcomeOf(
            await (signal !== undefined
              ? runWithRequestSignal(signal, called)
              : called()),
          );
        } catch (thrown) {
          if (thrown instanceof ServerRefusal) {
            return { refused: thrown.serverRefusal };
          }
          throw thrown;
        }
      },
      close: async () => {},
    };
  }
  const server = new McpServer({ name: 'embedder', version: '1.0.0' });
  let current: IAbapConnection = startingDefault;
  exporter.registerOnServer(server, () => current);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'embedder-client', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return {
    path,
    key: exporterKey,
    made,
    names: async () =>
      (await client.listTools()).tools.map((tool) => tool.name),
    tool: async (name, args, from = startingDefault, signal) => {
      current = from;
      return outcomeOf(
        await client.callTool(
          { name, arguments: args },
          undefined,
          signal !== undefined ? { signal } : undefined,
        ),
      );
    },
    close: () => client.close(),
  };
}

/** Starts a run on `on`, its child ready: the handle and the child. */
async function startOn(
  s: Stand,
  on: Channel,
  from?: IAbapConnection,
): Promise<{ handle: string; child: FakeChild }> {
  const before = s.runner.children.length;
  const answer = on.tool('RunScript', { script: 'return 1' }, from);
  await until(() => s.runner.children.length === before + 1);
  const child = s.runner.children[before];
  assert.ok(child !== undefined);
  child.ready();
  const started = await answer;
  assert.ok('document' in started, `${on.path}: ${JSON.stringify(started)}`);
  assert.equal(started.document.state, 'running', on.path);
  assert.equal(typeof started.document.handle, 'string');
  return { handle: started.document.handle as string, child };
}

/** The answer the child got to its call `id`. */
async function answerTo(
  child: FakeChild,
  id: number,
): Promise<ScriptToolAnswer> {
  let found: ScriptToolAnswer | undefined;
  await until(() => {
    for (const message of child.sent) {
      if (message.type === 'answer' && message.id === id) {
        found = message.result as ScriptToolAnswer;
        return true;
      }
    }
    return false;
  });
  assert.ok(found !== undefined);
  return found;
}

/** The answer of the script's call `name(args)` as call `id`. */
async function scriptCall(
  child: FakeChild,
  id: number,
  name: string,
  args: Record<string, unknown>,
): Promise<ScriptToolAnswer> {
  child.call(id, name, args);
  return answerTo(child, id);
}

/** The run `handle` as `on` reads it: its document. */
async function runOf(
  on: Channel,
  handle: string,
  from?: IAbapConnection,
): Promise<Record<string, unknown>> {
  const read = await on.tool('GetScriptRun', { handle }, from);
  assert.ok('document' in read, `${on.path}: ${JSON.stringify(read)}`);
  return read.document;
}

const refusal = (text: string): ScriptToolAnswer => ({
  content: [{ type: 'text', text }],
  isError: true,
});

/** The parity table's strategy: refuses GetInterface, offers two embedder tools. */
const REFUSING_WORDS = 'interfaces are not for scripts here';
const MINE: ScriptToolAnswer = {
  content: [{ type: 'text', text: 'the embedder answered' }],
};
const MINE_REFUSED: ScriptToolAnswer = {
  content: [{ type: 'text', text: 'the embedder refused: no such object' }],
  isError: true,
};
const VERDICT: AccessVerdict = {
  allowed: false,
  code: 'package_not_allowed',
  argument: 'package_name',
  value: 'ZPKG',
};

function tableSetup(asked: string[]): Setup {
  return {
    tools: {
      admit: (call) => {
        asked.push(call.name);
        return call.name === 'GetInterface'
          ? { allowed: false, words: REFUSING_WORDS }
          : { allowed: true };
      },
      embedderTools: {
        list: () => ({
          tools: [
            { name: 'Mine', inputSchema: { type: 'object' } },
            { name: 'MineRefuses', inputSchema: { type: 'object' } },
          ],
          call: (name) => (name === 'Mine' ? MINE : MINE_REFUSED),
        }),
      },
    },
    accessChecks: {
      check: async (call) =>
        call.tool === 'CreateClass' ? VERDICT : { allowed: true },
    },
  };
}

interface Row {
  readonly what: string;
  /** The script's calls, in order. */
  readonly calls: readonly (readonly [string, Record<string, unknown>])[];
  /**
   * Each call's answer, built in the case (an access refusal's conversion
   * writes its stderr line); absent: the three paths' answers alike, none
   * `isError`.
   */
  readonly expected?: () => readonly ScriptToolAnswer[];
  /** The names the strategy was asked for. */
  readonly admitted: readonly string[];
  /** The script returns its answers' contents: the run's result carries them. */
  readonly returnsAnswers?: true;
}

const ROWS: readonly Row[] = [
  {
    what: 'an allowed library tool',
    calls: [['GetClass', { class_name: 'ZCL_ONE' }]],
    admitted: ['GetClass'],
  },
  {
    what: 'an unknown name: not a tool of this channel, the strategy not asked',
    calls: [['NoSuchTool', {}]],
    expected: () => [
      refusal('NoSuchTool is not a tool of this channel; nothing was sent'),
    ],
    admitted: [],
  },
  {
    what: 'an excluded tool: 26.2.0 words, the strategy not asked',
    calls: [['RunScript', { script: 'return 1' }]],
    expected: () => [refusal(scriptExcludedWords('RunScript'))],
    admitted: [],
  },
  {
    what: 'a background argument: 26.2.0 words, the strategy not asked',
    calls: [['SearchObject', { object_name: 'ZCL*', background: true }]],
    expected: () => [refusal(scriptArgumentWords('background'))],
    admitted: [],
  },
  {
    what: 'a state_handle argument: 26.2.0 words, the strategy not asked',
    calls: [['GetClass', { class_name: 'ZCL_ONE', state_handle: 'H' }]],
    expected: () => [refusal(scriptArgumentWords('state_handle'))],
    admitted: [],
  },
  {
    what: 'refused by the strategy: its words in the fixed sentence',
    calls: [['GetInterface', { interface_name: 'ZIF_ONE' }]],
    expected: () => [
      refusal(
        `GetInterface cannot be called from this script: ${REFUSING_WORDS}; nothing was sent`,
      ),
    ],
    admitted: ['GetInterface'],
  },
  {
    what: 'refused by an access check the strategy admitted',
    calls: [
      [
        'CreateClass',
        { class_name: 'ZCL_NEW', package_name: 'ZPKG', description: 'D' },
      ],
    ],
    expected: () => [
      plainToolAnswer({ result: return_error(refusalOf(VERDICT)) }),
    ],
    admitted: ['CreateClass'],
  },
  {
    what: 'an embedder tool: its answer as given, the strategy not asked',
    calls: [['Mine', { object: 'ZCL_ONE' }]],
    expected: () => [MINE],
    admitted: [],
  },
  {
    what: "an embedder tool's isError answer: its words as given",
    calls: [['MineRefuses', { object: 'ZCL_NONE' }]],
    expected: () => [MINE_REFUSED],
    admitted: [],
  },
  {
    what: 'one script calls a library tool and an embedder tool and returns both',
    calls: [
      ['GetClass', { class_name: 'ZCL_ONE' }],
      ['Mine', { object: 'ZCL_ONE' }],
    ],
    admitted: ['GetClass'],
    returnsAnswers: true,
  },
];

describe('one table of script calls answers alike on the three channels', () => {
  for (const row of ROWS) {
    it(row.what, async (t: TestContext) => {
      // The failure answers' stderr line (answerRead), not this case's subject.
      t.mock.method(process.stderr, 'write', () => true);
      const answered: ScriptToolAnswer[][] = [];
      for (const path of PATHS) {
        const s = stand();
        const asked: string[] = [];
        const on = await channel(path, s, tableSetup(asked));
        try {
          const { handle, child } = await startOn(s, on);
          const answers: ScriptToolAnswer[] = [];
          for (const [index, [name, args]] of row.calls.entries()) {
            answers.push(await scriptCall(child, index + 1, name, args));
          }
          if (row.expected !== undefined) {
            assert.deepEqual(answers, row.expected(), path);
          } else {
            for (const answer of answers) {
              assert.notEqual(answer.isError, true, path);
              assert.ok(answer.content.length > 0, path);
            }
          }
          assert.deepEqual(asked, row.admitted, path);
          if (row.returnsAnswers === true) {
            const returned = answers.map((answer) => answer.content);
            child.done(returned);
            await until(() => s.store.finished.length === 1);
            const run = await runOf(on, handle);
            assert.equal(run.state, 'finished', path);
            assert.deepEqual(run.result, returned, path);
            assert.deepEqual(returned[1], MINE.content, path);
          }
          answered.push(answers);
        } finally {
          await on.close();
        }
      }
      const [first, ...others] = answered;
      for (const [index, other] of others.entries()) {
        assert.deepEqual(
          other,
          first,
          `${PATHS[index + 1]} answers as ${PATHS[0]}`,
        );
      }
    });
  }

  it('the unknown name on the 26.2.0 server path is answered as 26.2.0 answers it', async () => {
    const s = stand();
    const server = new EmbeddableMcpServer({
      connection: sapConnection('from', 'RUN_USER'),
      freshConnection: async () => sapConnection('run', 'RUN_USER'),
      systemType: 'onprem',
      scriptRuns: { owner: s.owner, tools: 'full', scope: 'all' },
    });
    const client = await clientOf(server);
    try {
      const before = s.runner.children.length;
      const started = client.call('RunScript', { script: 'return 1' });
      await until(() => s.runner.children.length === before + 1);
      const child = s.runner.children[before];
      assert.ok(child !== undefined);
      child.ready();
      assert.equal((await started).isError, false);
      const answer = await scriptCall(child, 1, 'NoSuchTool', {});
      assert.equal(answer.isError, true);
      const text = answer.content[0]?.text ?? '';
      assert.ok(text.includes('Tool NoSuchTool not found'), text);
      assert.equal(text.includes('is not a tool of this channel'), false);
    } finally {
      await client.close();
    }
  });
});

describe("defaultScriptTools()'s verdicts hold on the three channels", () => {
  for (const path of PATHS) {
    it(`${path}: every excluded tool of the map refused before the strategy; every other admitted`, async () => {
      const s = stand();
      const reached: string[] = [];
      // Composed over the default, as an embedder composes: the default's
      // verdict recorded, the call then stopped before it executes.
      const verdicts = new Map<string, boolean>();
      const probe: IScriptTools = {
        admit: async (call, options) => {
          reached.push(call.name);
          const verdict = await defaultScriptTools().admit(call, options);
          verdicts.set(call.name, verdict.allowed);
          return { allowed: false, words: 'probed' };
        },
      };
      const on = await channel(path, s, { tools: probe });
      try {
        const names = await on.names();
        assert.ok(names.length > 3);
        const { child } = await startOn(s, on);
        for (const [index, name] of names.entries()) {
          const answer = await scriptCall(child, index + 1, name, {});
          const exclusion = EXCLUDED[name];
          if (exclusion !== undefined) {
            assert.deepEqual(
              answer,
              refusal(scriptExcludedWords(name)),
              `${path}: ${name}`,
            );
            assert.equal(reached.includes(name), false, `${path}: ${name}`);
          } else {
            assert.ok(ADMITTED.has(name), `${path}: ${name} has a row`);
            assert.deepEqual(
              answer,
              refusal(
                `${name} cannot be called from this script: probed; nothing was sent`,
              ),
              `${path}: ${name}`,
            );
            assert.equal(verdicts.get(name), true, `${path}: ${name}`);
          }
        }
        // Every name was answered: each admitted one reached the strategy once.
        assert.equal(
          reached.length,
          names.filter((name) => EXCLUDED[name] === undefined).length,
          path,
        );
        // Each script tool is in the map and excluded.
        for (const name of ['RunScript', 'StopScript', 'GetScriptRun']) {
          assert.ok(names.includes(name), `${path}: ${name}`);
        }
      } finally {
        await on.close();
      }
    });
  }
});

describe('an embedder tool that starts a run', () => {
  for (const path of PATHS) {
    it(`${path}: the nested reservation counts against the owner's limit, and the outer call answers`, async (t: TestContext) => {
      // The limit refusal's stderr line (answerRead), not this case's subject.
      t.mock.method(process.stderr, 'write', () => true);
      const s = stand();
      const nested: Outcome[] = [];
      let on: Channel | undefined;
      const tools: IScriptTools = {
        admit: () => ({ allowed: true }),
        embedderTools: {
          list: () => ({
            tools: [{ name: 'StartAnother', inputSchema: {} }],
            call: async () => {
              assert.ok(on !== undefined);
              const outcome = await on.tool('RunScript', {
                script: 'return 2',
              });
              nested.push(outcome);
              return {
                content: [{ type: 'text', text: JSON.stringify(outcome) }],
              };
            },
          }),
        },
      };
      on = await channel(path, s, { tools });
      try {
        const outer = await startOn(s, on);
        // Fourteen more: fifteen of the owner's sixteen held.
        for (let i = 0; i < 14; i += 1) await startOn(s, on);
        assert.equal(s.store.inner.list(on.key()).length, 15);
        const before = s.runner.children.length;
        outer.child.call(1, 'StartAnother', {});
        await until(() => s.runner.children.length === before + 1);
        s.runner.children[before]?.ready();
        const first = await answerTo(outer.child, 1);
        const second = await scriptCall(outer.child, 2, 'StartAnother', {});
        assert.equal(nested.length, 2);
        const [started, refused] = nested;
        assert.ok(started !== undefined && 'document' in started, path);
        assert.equal(started.document.state, 'running', path);
        assert.deepEqual(refused, { refused: 'script_run_limit' }, path);
        assert.deepEqual(first, {
          content: [{ type: 'text', text: JSON.stringify(started) }],
        });
        assert.deepEqual(second, {
          content: [{ type: 'text', text: JSON.stringify(refused) }],
        });
        assert.equal(s.store.inner.list(on.key()).length, 16);
        // The outer run goes on: it reads as running.
        assert.equal((await runOf(on, outer.handle)).state, 'running', path);
      } finally {
        await on.close();
      }
    });
  }
});

describe('connection identity is not ownership', () => {
  /** A connection the library built, at `recordingConnection`'s URL, whose session is `RUN_USER`. */
  function libBuilt(): IAbapConnection {
    const built = createAbapConnection(
      { url: 'https://example.com', client: '100', authType: 'basic' },
      new BasicAuthProvider('user', 'secret'),
      null,
      undefined,
      undefined,
      'onprem',
    );
    return Object.assign(built, {
      makeAdtRequest: (async () => ({
        data: JSON.stringify({ userName: 'RUN_USER', systemID: 'SID' }),
        status: 200,
        statusText: 'OK',
        headers: {},
      })) as IAbapConnection['makeAdtRequest'],
    });
  }

  for (const path of ['getHandlerEntries()', 'registerOnServer()'] as const) {
    it(`${path}: a run started over a lib-built connection is the session's: an injected connection of the same session reaches it`, async (t: TestContext) => {
      // The refusals' stderr line (answerRead), not this case's subject.
      t.mock.method(process.stderr, 'write', () => true);
      const s = stand();
      const on = await channel(path, s, {
        tools: { admit: () => ({ allowed: true }) },
      });
      try {
        const built = libBuilt();
        const injected = sapConnection('injected', 'RUN_USER');
        assert.equal(await injected.getBaseUrl(), 'https://example.com');
        const { handle } = await startOn(s, on, built);
        assert.equal((await runOf(on, handle, built)).state, 'running');
        assert.equal((await runOf(on, handle, injected)).state, 'running');
        const listed = await on.tool('GetScriptRun', {}, injected);
        assert.ok('document' in listed);
        assert.deepEqual(
          (listed.document.runs as Array<{ handle: string }>).map(
            (run) => run.handle,
          ),
          [handle],
        );
      } finally {
        await on.close();
      }
    });
  }
});

describe('lifecycle on the three channels', () => {
  for (const path of PATHS) {
    it(`${path}: a SAP session ending does not end the run; the next call replaces the connection`, async () => {
      const s = stand();
      const on = await channel(path, s, {
        tools: { admit: () => ({ allowed: true }) },
      });
      try {
        const { handle, child } = await startOn(s, on);
        const before = await scriptCall(child, 1, 'GetClass', {
          class_name: 'ZCL_ONE',
        });
        assert.notEqual(before.isError, true, path);
        assert.equal(on.made.length, 1, path);
        const main = on.made[0];
        assert.ok(main !== undefined);
        // SAP ended the main connection's session.
        main.isConnected = () => false;
        const after = await scriptCall(child, 2, 'GetClass', {
          class_name: 'ZCL_ONE',
        });
        assert.deepEqual(after, before, path);
        assert.equal(on.made.length, 2, path);
        const replacement = on.made[1] as unknown as {
          requests: unknown[];
        };
        assert.ok(replacement.requests.length > 0, path);
        assert.equal((await runOf(on, handle)).state, 'running', path);
        assert.deepEqual(s.store.finished, [], path);
      } finally {
        await on.close();
      }
    });
  }

  it('killAll() reaches the runs of every channel: each ends host_shutdown', async () => {
    const s = stand();
    const channels: Channel[] = [];
    try {
      const handles: string[] = [];
      for (const path of PATHS) {
        const on = await channel(path, s, {
          tools: { admit: () => ({ allowed: true }) },
        });
        channels.push(on);
        handles.push((await startOn(s, on)).handle);
      }
      s.owner.killAll();
      await until(() => s.store.finished.length === PATHS.length);
      for (const [index, on] of channels.entries()) {
        const handle = handles[index];
        assert.ok(handle !== undefined);
        const run = await runOf(on, handle);
        assert.equal(run.state, 'stopped', on.path);
        assert.equal(run.stopped_by, 'host_shutdown', on.path);
        assert.equal(on.made[0]?.logoffs, 1, on.path);
      }
    } finally {
      for (const on of channels) await on.close();
    }
  });
});

describe("a throw in the embedder's code leaves the run's end intact", () => {
  /**
   * `admit` throws on its first call, answers a verdict whose `allowed`
   * getter throws on its second, admits from then on; `Boom` throws.
   */
  function throwing(): Setup {
    let admits = 0;
    return {
      tools: {
        admit: () => {
          admits += 1;
          if (admits === 1) throw new Error('admit threw');
          if (admits === 2) {
            return {
              get allowed(): true {
                throw new Error('verdict read threw');
              },
            };
          }
          return { allowed: true };
        },
        embedderTools: {
          list: () => ({
            tools: [{ name: 'Boom', inputSchema: {} }],
            call: () => {
              throw new Error('embedder tool threw');
            },
          }),
        },
      },
    };
  }

  const ENDS = ['StopScript', "the run's end", 'killAll()'] as const;
  for (const path of PATHS) {
    for (const end of ENDS) {
      it(`${path}: after the strategy, its verdict and an embedder tool threw, ${end} logs off every connection the run owns and releases it`, async (t: TestContext) => {
        // The failure answers' stderr line (answerRead), not this case's subject.
        t.mock.method(process.stderr, 'write', () => true);
        const s = stand();
        const on = await channel(path, s, throwing());
        try {
          const { handle, child } = await startOn(s, on);
          for (const [id, name] of [
            [1, 'GetClass'],
            [2, 'GetClass'],
            [3, 'Boom'],
          ] as const) {
            const answer = await scriptCall(child, id, name, {
              class_name: 'ZCL_ONE',
            });
            assert.equal(answer.isError, true, `${path} ${name} #${id}`);
          }
          // The run goes on: a call the strategy admits runs.
          const ran = await scriptCall(child, 4, 'GetClass', {
            class_name: 'ZCL_ONE',
          });
          assert.notEqual(ran.isError, true, path);
          assert.ok(on.made.length > 0, path);

          if (end === 'StopScript') {
            const stopped = await on.tool('StopScript', { handle });
            assert.deepEqual(stopped, {
              document: { handle, state: 'stopped' },
            });
          } else if (end === "the run's end") {
            child.done(1);
          } else {
            s.owner.killAll();
          }
          await until(() => s.store.finished.length === 1);
          const run = await runOf(on, handle);
          assert.equal(
            run.state,
            end === "the run's end" ? 'finished' : 'stopped',
            path,
          );
          // Every connection the run owned logged off once; none left owned.
          await until(() => on.made.every((made) => made.logoffs === 1));
          for (const made of on.made) {
            assert.equal(made.logoffs, 1, path);
            assert.equal(ownedConnections().includes(made), false, path);
          }
          await until(() => s.owner.liveChildren() === 0);
        } finally {
          await on.close();
        }
      });
    }
  }
});

describe('an embedder tool that never settles: no timeout, and the run never depends on it', () => {
  /** A strategy offering `Slow`, whose `call` (or `list`) answers when the case says. */
  function slow(options: {
    signals: AbortSignal[];
    called?: Promise<ScriptToolAnswer>;
    listed?: Promise<readonly { name: string; inputSchema: JsonObject }[]>;
    listing?: () => void;
  }): Setup {
    return {
      tools: {
        admit: () => ({ allowed: true }),
        embedderTools: {
          list: () => {
            options.listing?.();
            const call: EmbedderScriptRunTools['call'] = (
              _name,
              _args,
              { signal },
            ) => {
              options.signals.push(signal);
              return options.called ?? new Promise<never>(() => {});
            };
            return options.listed === undefined
              ? { tools: [{ name: 'Slow', inputSchema: {} }], call }
              : options.listed.then((tools) => ({ tools, call }));
          },
        },
      },
    };
  }

  for (const path of PATHS) {
    it(`${path}: StopScript answers stopped at once, the run ends stopped and its cleanup completes; a late rejection is ignored`, async () => {
      const s = stand();
      const signals: AbortSignal[] = [];
      const held = deferred<ScriptToolAnswer>();
      const on = await channel(
        path,
        s,
        slow({ signals, called: held.promise }),
      );
      try {
        const { handle, child } = await startOn(s, on);
        child.call(1, 'Slow', {});
        await until(() => signals.length === 1);
        const stopped = await on.tool('StopScript', { handle });
        assert.deepEqual(stopped, { document: { handle, state: 'stopped' } });
        assert.equal(signals[0]?.aborted, true, path);
        await until(() => s.store.finished.length === 1);
        assert.equal(s.store.finished[0]?.state, 'stopped', path);
        assert.ok(on.made.length > 0, path);
        for (const made of on.made) assert.equal(made.logoffs, 1, path);
        // The run's reservation is released: the owner lists it ended.
        assert.equal((await runOf(on, handle)).state, 'stopped', path);
        held.reject(new Error('late'));
        await turns();
        assert.equal(
          child.sent.some(
            (message) => message.type === 'answer' && message.id === 1,
          ),
          false,
          path,
        );
      } finally {
        await on.close();
      }
    });

    it(`${path}: killAll() with a run blocked in the call: the run ends host_shutdown and its cleanup completes`, async () => {
      const s = stand();
      const signals: AbortSignal[] = [];
      const on = await channel(path, s, slow({ signals }));
      try {
        const { handle, child } = await startOn(s, on);
        child.call(1, 'Slow', {});
        await until(() => signals.length === 1);
        s.owner.killAll();
        await until(() => s.store.finished.length === 1);
        const run = await runOf(on, handle);
        assert.equal(run.state, 'stopped', path);
        assert.equal(run.stopped_by, 'host_shutdown', path);
        for (const made of on.made) assert.equal(made.logoffs, 1, path);
      } finally {
        await on.close();
      }
    });

    // On a server the starting call's signal is 26.2.0's: the session's
    // end aborts it, a client's cancellation does not (spec §4.4).
    it(`${path}: the starting call aborted while list() hangs (a server: its session ended): the start ends, nothing reserved`, async () => {
      const s = stand();
      const listing = deferred();
      const listed =
        deferred<readonly { name: string; inputSchema: JsonObject }[]>();
      const on = await channel(
        path,
        s,
        slow({ signals: [], listed: listed.promise, listing: listing.resolve }),
      );
      try {
        const server = path === 'createRegistry()';
        const controller = new AbortController();
        const cancelled = assert.rejects(
          on.tool(
            'RunScript',
            { script: 'return 1' },
            undefined,
            server ? undefined : controller.signal,
          ),
          (thrown: unknown) =>
            path === 'getHandlerEntries()'
              ? thrown instanceof Error &&
                thrown.message === 'The request was cancelled.'
              : thrown instanceof Error,
        );
        await listing.promise;
        if (server) await on.close();
        else controller.abort();
        await cancelled;
        // A late answer of list() is ignored.
        listed.resolve([{ name: 'Slow', inputSchema: {} }]);
        await turns();
        assert.equal(s.events.includes('reserve'), false, path);
        assert.equal(s.runner.children.length, 0, path);
      } finally {
        await on.close();
      }
    });
  }
});

describe('structured library answers reach script IPC on every channel', () => {
  for (const enabled of [false, true]) {
    it('MCP switch ' + enabled, async (t) => {
      const entry = defineTool(
        {
          name: 'GetClass',
          description: 'Read a test value.',
          inputSchema: z.object({ value: z.string() }),
          outputSchema: answerEnvelope(
            answerArm(z.object({ value: z.string() })),
          ),
        },
        async (_context, args) =>
          projectedAnswer(
            args,
            ({ value }) => ({
              isError: false,
              content: [{ type: 'text', text: value }],
            }),
            ({ value }) => ({ answer: { kind: 'answer', data: { value } } }),
          ),
      );
      t.mock.method(HighLevelHandlersGroup.prototype, 'getHandlers', () => [
        entry,
      ]);
      const value = 'text with escapes: \n"';
      for (const path of PATHS) {
        const s = stand({ runner: realRunner() });
        const finished = new Promise<void>((resolve) => {
          const finish = s.store.finish.bind(s.store);
          s.store.finish = (key, handle, answer) => {
            const kept = finish(key, handle, answer);
            resolve();
            return kept;
          };
        });
        const on = await channel(path, s, {
          tools: defaultScriptTools(),
          structuredContent: enabled,
        });
        try {
          const started = await on.tool('RunScript', {
            script: 'return await mcp.call("GetClass", args);',
            args: { value },
          });
          assert.ok('document' in started, JSON.stringify(started));
          const handle = started.document.handle;
          assert.equal(typeof handle, 'string');
          await finished;
          const result = await runOf(on, String(handle));
          assert.equal(result.state, 'finished', JSON.stringify(result));
          assert.deepEqual(
            result.result,
            {
              content: [{ type: 'text', text: value }],
              structuredContent: {
                answer: { kind: 'answer', data: { value } },
              },
            },
            path,
          );
        } finally {
          await on.close();
        }
      }
    });
  }
});

describe('each run reaches the embedder tools its own start offered, through its own dispatcher (#466)', () => {
  /** The starting call's rights, as an embedder keeps them in its request scope. */
  const rights = new AsyncLocalStorage<string>();
  /** What each set of rights is offered. */
  const OFFERS: Record<string, readonly string[]> = {
    writer: ['Lookup', 'Publish'],
    reader: ['Lookup'],
    none: [],
  };

  /** One run's dispatcher call, as that dispatcher saw it. */
  interface Seen {
    readonly dispatcher: string;
    readonly name: string;
    readonly signal: AbortSignal;
  }

  /**
   * A strategy whose `list` reads the starting call's rights and answers
   * that run's tools and a dispatcher of its own, which records its calls
   * under those rights; `held`, when given, is what a call answers.
   */
  function perRun(
    seen: Seen[],
    listed: string[],
    held?: Promise<ScriptToolAnswer>,
  ): Setup {
    return {
      tools: {
        admit: () => ({ allowed: true }),
        embedderTools: {
          list: () => {
            const mine = rights.getStore() ?? 'none';
            listed.push(mine);
            return {
              tools: (OFFERS[mine] ?? []).map((name) => ({
                name,
                inputSchema: {},
              })),
              call: (name, _args, { signal }) => {
                seen.push({ dispatcher: mine, name, signal });
                return (
                  held ?? {
                    content: [{ type: 'text', text: `${mine} ran ${name}` }],
                  }
                );
              },
            };
          },
        },
      },
    };
  }

  const ran = (who: string, name: string): ScriptToolAnswer => ({
    content: [{ type: 'text', text: `${who} ran ${name}` }],
  });
  const notOffered = (name: string): ScriptToolAnswer =>
    refusal(`${name} is not a tool of this channel; nothing was sent`);

  for (const path of PATHS) {
    it(`${path}: runs started by callers of other rights, overlapping, each reach exactly their own tools, each call through their own dispatcher; a run offered none reaches none`, async () => {
      const s = stand();
      const seen: Seen[] = [];
      const listed: string[] = [];
      const on = await channel(path, s, perRun(seen, listed));
      try {
        const writer = await rights.run('writer', () => startOn(s, on));
        // Started while the writer's run is running: before and after a
        // run offered more.
        const none = await rights.run('none', () => startOn(s, on));
        const reader = await rights.run('reader', () => startOn(s, on));
        assert.deepEqual(listed, ['writer', 'none', 'reader'], path);
        // The first run's calls, after the others started.
        assert.deepEqual(
          await scriptCall(writer.child, 1, 'Publish', {}),
          ran('writer', 'Publish'),
          path,
        );
        assert.deepEqual(
          await scriptCall(reader.child, 1, 'Lookup', {}),
          ran('reader', 'Lookup'),
          path,
        );
        assert.deepEqual(
          await scriptCall(reader.child, 2, 'Publish', {}),
          notOffered('Publish'),
          path,
        );
        for (const [id, name] of ['Lookup', 'Publish'].entries()) {
          assert.deepEqual(
            await scriptCall(none.child, id + 1, name, {}),
            notOffered(name),
            path,
          );
        }
        assert.deepEqual(
          await scriptCall(writer.child, 2, 'Lookup', {}),
          ran('writer', 'Lookup'),
          path,
        );
        // A run started after them all, offered none, still reaches none.
        const later = await rights.run('none', () => startOn(s, on));
        assert.deepEqual(
          await scriptCall(later.child, 1, 'Lookup', {}),
          notOffered('Lookup'),
          path,
        );
        assert.deepEqual(
          seen.map(({ dispatcher, name }) => [dispatcher, name]),
          [
            ['writer', 'Publish'],
            ['reader', 'Lookup'],
            ['writer', 'Lookup'],
          ],
          path,
        );
      } finally {
        await on.close();
      }
    });

    it(`${path}: a stop during an embedder call ends the run at once; the run's dispatcher saw the abort, its late answer ignored`, async () => {
      const s = stand();
      const seen: Seen[] = [];
      const held = deferred<ScriptToolAnswer>();
      const on = await channel(path, s, perRun(seen, [], held.promise));
      try {
        const { handle, child } = await rights.run('reader', () =>
          startOn(s, on),
        );
        child.call(1, 'Lookup', {});
        await until(() => seen.length === 1);
        const stopped = await on.tool('StopScript', { handle });
        assert.deepEqual(stopped, { document: { handle, state: 'stopped' } });
        const [call] = seen;
        assert.equal(call?.dispatcher, 'reader', path);
        assert.equal(call?.signal.aborted, true, path);
        await until(() => s.store.finished.length === 1);
        assert.equal(s.store.finished[0]?.state, 'stopped', path);
        held.resolve(ran('reader', 'Lookup'));
        await turns();
        assert.equal(
          child.sent.some(
            (message) => message.type === 'answer' && message.id === 1,
          ),
          false,
          path,
        );
      } finally {
        await on.close();
      }
    });

    it(`${path}: a list answer without a dispatcher refuses the start script_tools_unavailable, nothing reserved`, async (t: TestContext) => {
      // The refusal's stderr line (answerRead), not this case's subject.
      t.mock.method(process.stderr, 'write', () => true);
      const s = stand();
      const on = await channel(path, s, {
        tools: {
          admit: () => ({ allowed: true }),
          embedderTools: {
            // From outside the type system: what an embedder on the old
            // contract answers.
            list: () => [{ name: 'Lookup', inputSchema: {} }] as never,
          },
        },
      });
      try {
        assert.deepEqual(
          await on.tool('RunScript', { script: 'return 1' }),
          { refused: 'script_tools_unavailable' },
          path,
        );
        assert.equal(s.events.includes('reserve'), false, path);
        assert.equal(s.runner.children.length, 0, path);
      } finally {
        await on.close();
      }
    });
  }
});
