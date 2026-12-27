/**
 * The in-process server the live suites run a restriction on (plan Task 14,
 * Step 1b): with nothing configured it lists exactly the tools it listed
 * before the restriction option existed; a denied tool is left out and
 * nothing else moves. Nothing is sent: listing tools takes no connection.
 *
 * Beside it, a server whose registry `registryOf` builds with a script-only
 * list (script-only spec §5.4, §8 "Server"): a script-only tool is absent
 * from tools/list, the prompts and the search members, a script-only value
 * leaves the model's search texts while scripts still take it, its direct call
 * answers as a denied tool's, and the script-run tools stay listed unless
 * an exact deny closes them.
 */

import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it, mock } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  CompleteResultSchema,
  GetPromptResultSchema,
  type JSONRPCMessage,
  LATEST_PROTOCOL_VERSION,
  ListPromptsResultSchema,
} from '@modelcontextprotocol/sdk/types.js';
import * as z from 'zod';
import { compactToolSet } from '../../../../compact/src/launcher';
import {
  parseDeniedEntry,
  parseScriptOnlyEntry,
  type ToolActionPolicy,
} from '../../../lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { noopLogger } from '../../../lib/handlerLogger';
import { BaseHandlerGroup } from '../../../lib/handlers/base/BaseHandlerGroup';
import {
  defineTool,
  type HandlerEntry,
  type IHandlerGroup,
} from '../../../lib/handlers/interfaces';
import type { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { scriptExcludedWords } from '../../../lib/scriptRuns/exclusions';
import { TOOL_SEARCH_META_KEY } from '../../../lib/toolSearch/index';
import { fullToolSet, registryOf, type ToolSet } from '../../../lib/toolSet';
import { listedJson } from '../../helpers/listedJson';
import {
  inProcessServer,
  type PinServer,
  type ServerRestriction,
  type ServerSource,
} from '../../helpers/pinServer';
import {
  closedArgumentOf,
  promptArguments,
  toolsNamed,
} from '../../helpers/promptArguments';
import { recordingConnection } from '../../helpers/recordingConnection';
import type { SystemKind } from '../../helpers/servedTools';
import { TestMcpServer } from '../../helpers/TestMcpServer';
import { McpSession } from '../../integration/helpers/testers/hardMode';
import {
  answerInRun,
  type Stand,
  sapConnection,
  stand,
} from '../scriptRuns/runHarness';

/** A source no request ever reaches: listing tools connects nowhere. */
const unreachable: ServerSource = {
  settings: {
    url: 'http://127.0.0.1:9',
    client: '100',
    authType: 'basic',
    username: 'NOBODY',
  },
  credential: new BasicAuthProvider('NOBODY', 'never-sent'),
};

for (const variant of [
  'onprem',
  'cloud',
] as const satisfies readonly SystemKind[]) {
  describe(`the in-process server's restriction, ${variant}`, () => {
    const servers: PinServer[] = [];
    const start = async (restriction?: ServerRestriction) => {
      const server = await inProcessServer(
        variant,
        unreachable,
        undefined,
        restriction,
      );
      servers.push(server);
      return server;
    };
    let plain: string[] = [];

    before(async () => {
      plain = await (await start()).listed();
    });

    after(async () => {
      for (const server of servers) await server.close();
    });

    it('lists the same tools with nothing configured as without the option', async () => {
      assert.ok(plain.includes('DeleteClass'));
      assert.deepEqual(await (await start({})).listed(), plain);
      assert.deepEqual(
        await (await start({ deniedActions: [] })).listed(),
        plain,
      );
    });

    it('leaves a denied tool out and nothing else', async () => {
      const listed = await (
        await start({
          deniedActions: [parseDeniedEntry('DeleteClass', 'test')],
        })
      ).listed();
      assert.deepEqual(
        listed,
        plain.filter((name) => name !== 'DeleteClass'),
      );
    });
  });
}

describe('closing the in-process server leaves an injected connection to its owner', () => {
  it('sends no logoff on the connection it was given, a batch opened and dropped included', async () => {
    const disconnect = mock.fn(async () => {});
    const connection = { ...recordingConnection(), disconnect };
    const server = await inProcessServer('onprem', { injected: connection });
    await server.call('GetPackage', { package_name: 'ZANY' });
    await server.call('HandlerBatch', { action: 'begin' });
    await server.call('HandlerWrite', {
      action: 'create',
      object_type: 'CLASS',
      object_name: 'ZANY_CLASS',
      package_name: 'ZANY',
      description: 'recorded, never sent',
    });
    await server.close();
    assert.equal(disconnect.mock.callCount(), 0);
  });
});

/**
 * A server of the full set on `onprem`, its registry built as a launcher
 * builds it (`registryOf`) under `deny` and `policy`, with an owner of
 * script runs on a fake runner (`stand`).
 */
function scriptOnlyServer(
  s: Stand,
  deny: readonly string[],
  policy: ToolActionPolicy = {},
): TestMcpServer {
  return serverOn(s, scriptOnlyRegistry(deny, policy));
}

/**
 * `set`'s registry (the full set's by default) as a launcher builds it
 * (`registryOf`) under `deny` and `policy`; the data tools served with
 * `dataTools`.
 */
function scriptOnlyRegistry(
  deny: readonly string[],
  policy: ToolActionPolicy = {},
  set: ToolSet = fullToolSet,
  dataTools = false,
): CompositeHandlersRegistry {
  return registryOf(
    set,
    'stdio',
    { dataTools },
    deny.map((entry) => parseDeniedEntry(entry, 'test')),
    policy,
  );
}

/** A server on `onprem` serving `registry` (of the `tools` set), with an owner of script runs on `s`. */
function serverOn(
  s: Stand,
  registry: CompositeHandlersRegistry,
  tools: 'full' | 'compact' = 'full',
): TestMcpServer {
  return new TestMcpServer({
    connection: sapConnection('starting', 'SAP_USER'),
    freshConnection: async () => sapConnection('run', 'SAP_USER'),
    systemType: 'onprem',
    logger: noopLogger,
    scriptRunPrincipal: 'ALICE',
    handlersRegistry: registry,
    scriptRuns: { owner: s.owner, tools, scope: 'all' },
    // The operation prompts listed (`--tool-prompts=on`): their texts are searched too.
    toolPrompts: true,
  });
}

/** A group of plain tools, one per name of `names`, each answering its name. */
class OneTool extends BaseHandlerGroup {
  protected groupName = 'one-tool';
  private readonly names: readonly string[];
  constructor(...names: string[]) {
    super(noConnectionContext());
    this.names = names;
  }
  getHandlers(): HandlerEntry[] {
    return this.names.map((name) =>
      defineTool(
        {
          name,
          description: name,
          inputSchema: z.object({}),
        },
        async () => ({
          content: [{ type: 'text' as const, text: name }],
        }),
      ),
    );
  }
}

/** The name of the group of `registry` that holds `tool`. */
function groupHolding(
  registry: CompositeHandlersRegistry,
  tool: string,
): string {
  const group = (
    registry.getScriptHandlerGroups() ?? registry.getHandlerGroups()
  ).find((group) =>
    group.getHandlers().some((entry) => entry.toolDefinition.name === tool),
  );
  if (group === undefined) throw new Error(`no group holds ${tool}`);
  return group.getName();
}

const scriptOnly = (...entries: string[]): ToolActionPolicy => ({
  scriptOnlyActions: entries.map((entry) =>
    parseScriptOnlyEntry(entry, 'test'),
  ),
});

/** An MCP session on `server`, over an in-memory transport (no timers). */
async function sessionOn(server: TestMcpServer): Promise<McpSession> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const session = new McpSession(clientSide);
  await server.connect(serverSide);
  await session.initialize();
  return session;
}

/** Every text the server's prompts answer, one `prompts/get` per value of the closed argument. */
async function promptTexts(session: McpSession): Promise<string> {
  const { prompts } = ListPromptsResultSchema.parse(
    await session.request('prompts/list', {}),
  );
  let texts = '';
  for (const prompt of prompts) {
    texts += ` ${prompt.description ?? ''}`;
    const closed = closedArgumentOf(prompt.name);
    const required = (prompt.arguments ?? [])
      .filter((argument) => argument.required === true)
      .map((argument) => argument.name);
    const values = (prompt.arguments ?? []).some(
      (argument) => argument.name === closed,
    )
      ? CompleteResultSchema.parse(
          await session.request('completion/complete', {
            ref: { type: 'ref/prompt', name: prompt.name },
            argument: { name: closed, value: '' },
          }),
        ).completion.values
      : [];
    for (const value of values) {
      const { messages } = GetPromptResultSchema.parse(
        await session.request('prompts/get', {
          name: prompt.name,
          arguments: promptArguments(prompt.name, value, required),
        }),
      );
      for (const message of messages) {
        if (message.content.type === 'text')
          texts += ` ${message.content.text}`;
      }
    }
  }
  return texts;
}

/** The words of every listed tool's search `_meta`. */
function searchWords(tools: Awaited<ReturnType<McpSession['listTools']>>) {
  return tools
    .map((tool) => JSON.stringify(tool._meta?.[TOOL_SEARCH_META_KEY] ?? {}))
    .join(' ');
}

/**
 * The JSON-RPC answer to `tools/call` of `name` with `args`, as it comes
 * off the transport, its id set to 0.
 */
async function rawCall(
  server: TestMcpServer,
  name: string,
  args: Record<string, unknown>,
): Promise<JSONRPCMessage> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const answers = new Map<number, (message: JSONRPCMessage) => void>();
  clientSide.onmessage = (message) => {
    if ('id' in message && typeof message.id === 'number') {
      answers.get(message.id)?.(message);
    }
  };
  const answered = (id: number) =>
    new Promise<JSONRPCMessage>((resolve) => answers.set(id, resolve));
  await server.connect(serverSide);
  await clientSide.start();
  const initialized = answered(1);
  await clientSide.send({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: LATEST_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'raw', version: '1' },
    },
  });
  await initialized;
  await clientSide.send({
    jsonrpc: '2.0',
    method: 'notifications/initialized',
  });
  const called = answered(2);
  await clientSide.send({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: { name, arguments: args },
  });
  const answer = await called;
  await clientSide.close();
  return { ...answer, id: 0 };
}

const SCRIPT_RUN_TOOLS = [
  'GetScriptRun',
  'RunScript',
  'RunScripts',
  'StopScript',
];

describe('script-only tools on the server', () => {
  const servers: TestMcpServer[] = [];
  const sessions: McpSession[] = [];
  const open = async (
    s: Stand,
    deny: readonly string[],
    policy?: ToolActionPolicy,
  ) => {
    const server = scriptOnlyServer(s, deny, policy);
    servers.push(server);
    const session = await sessionOn(server);
    sessions.push(session);
    return session;
  };

  afterEach(async () => {
    for (const session of sessions.splice(0)) await session.close();
    for (const server of servers.splice(0)) await server.terminalClose();
    resetProcessLatchForTests();
  });

  it('a script-only tool is not listed', async () => {
    const plain = await open(stand(), []);
    const hidden = await open(stand(), [], scriptOnly('GetClass'));
    const plainTools = await plain.listTools();
    const hiddenTools = await hidden.listTools();
    const known = new Set(['GetClass']);
    // What the restricted server is compared with names it.
    assert.ok(plainTools.some((tool) => tool.name === 'GetClass'));
    assert.deepEqual(toolsNamed(await promptTexts(plain), known), ['GetClass']);
    assert.equal(
      hiddenTools.some((tool) => tool.name === 'GetClass'),
      false,
    );
    assert.deepEqual(
      hiddenTools.map((tool) => tool.name),
      plainTools.map((tool) => tool.name).filter((name) => name !== 'GetClass'),
    );
    assert.deepEqual(toolsNamed(await promptTexts(hidden), known), []);
    assert.deepEqual(toolsNamed(searchWords(hiddenTools), known), []);
  });

  it('direct call of a script-only tool answers as a denied one', async () => {
    const args = { class_name: 'ZC' };
    const hidden = scriptOnlyServer(stand(), [], scriptOnly('GetClass'));
    const denied = scriptOnlyServer(stand(), ['GetClass']);
    servers.push(hidden, denied);
    const answer = await rawCall(hidden, 'GetClass', args);
    assert.ok(JSON.stringify(answer).includes('Tool GetClass not found'));
    assert.deepEqual(answer, await rawCall(denied, 'GetClass', args));
  });

  it('RunScript stays listed under script-only *', async () => {
    const all = await open(stand(), [], scriptOnly('*'));
    assert.deepEqual(
      (await all.listTools()).map((tool) => tool.name).sort(),
      SCRIPT_RUN_TOOLS,
    );
    const s = stand();
    const denied = await open(s, ['*'], scriptOnly('GetClass'));
    assert.deepEqual(
      (await denied.listTools()).map((tool) => tool.name).sort(),
      SCRIPT_RUN_TOOLS,
    );
    const answer = await answerInRun(
      () => denied.callTool('RunScript', { script: 'return 1', wait: false }),
      s.runner,
      'GetClass',
      { class_name: 'ZC' },
    );
    assert.notEqual(answer.isError, true, JSON.stringify(answer));
  });

  /** An MCP session on `server`, closed after the case. */
  const sessionFor = async (server: TestMcpServer) => {
    servers.push(server);
    const session = await sessionOn(server);
    sessions.push(session);
    return session;
  };

  /** What a script's call of `tool` with `args` answers, in a run `session` starts on `s`. */
  const inRun = (
    s: Stand,
    session: McpSession,
    tool: string,
    args: Record<string, unknown> = {},
  ) =>
    answerInRun(
      () => session.callTool('RunScript', { script: 'return 1', wait: false }),
      s.runner,
      tool,
      args,
    );

  const listedOn = async (session: McpSession) =>
    (await session.listTools()).map((tool) => tool.name);

  it('a removed group is gone from the script view too', async () => {
    const registry = scriptOnlyRegistry([], scriptOnly('GetClass'));
    const reached = stand();
    const before = await inRun(
      reached,
      await sessionFor(serverOn(reached, registry)),
      'GetClass',
      { class_name: 'ZC' },
    );
    assert.notEqual(before.isError, true, JSON.stringify(before));
    registry.removeHandlerGroup(groupHolding(registry, 'GetClass'));
    const s = stand();
    const answer = await inRun(
      s,
      await sessionFor(serverOn(s, registry)),
      'GetClass',
      { class_name: 'ZC' },
    );
    assert.ok(
      JSON.stringify(answer).includes('Tool GetClass not found'),
      JSON.stringify(answer),
    );
  });

  it('an added group takes the saved policy: a script-only tool reaches scripts, not the model', async () => {
    const registry = scriptOnlyRegistry([], scriptOnly('GetClass', 'Added'));
    registry.addHandlerGroup(new OneTool('Added', 'AddedOpen'));
    const s = stand();
    const session = await sessionFor(serverOn(s, registry));
    const answer = await inRun(s, session, 'Added');
    assert.notEqual(answer.isError, true, JSON.stringify(answer));
    const listed = await listedOn(session);
    assert.equal(listed.includes('Added'), false);
    // What the lists do not name the model sees.
    assert.ok(listed.includes('AddedOpen'));
  });

  it('an added group under script-only GetClass and deny DeleteClass: the model gets neither, scripts GetClass alone', async () => {
    const registry = scriptOnlyRegistry(
      ['DeleteClass'],
      scriptOnly('GetClass'),
    );
    // The set's own GetClass and DeleteClass leave, so the added group's
    // are the only ones.
    for (const tool of ['GetClass', 'DeleteClass']) {
      const holder = (registry.getScriptHandlerGroups() ?? []).find((group) =>
        group.getHandlers().some((entry) => entry.toolDefinition.name === tool),
      );
      if (holder !== undefined) registry.removeHandlerGroup(holder.getName());
    }
    registry.addHandlerGroup(new OneTool('GetClass', 'DeleteClass'));
    const named = (groups: readonly IHandlerGroup[]) =>
      groups.flatMap((group) =>
        group
          .getHandlers()
          .map((entry) => entry.toolDefinition.name)
          .filter((name) => name === 'GetClass' || name === 'DeleteClass'),
      );
    assert.deepEqual(named(registry.getHandlerGroups()), []);
    assert.deepEqual(named(registry.getScriptHandlerGroups() ?? []), [
      'GetClass',
    ]);
    const s = stand();
    const session = await sessionFor(serverOn(s, registry));
    const listed = await listedOn(session);
    assert.equal(listed.includes('GetClass'), false);
    assert.equal(listed.includes('DeleteClass'), false);
    const read = await inRun(s, session, 'GetClass');
    assert.notEqual(read.isError, true, JSON.stringify(read));
    const s2 = stand();
    const deleted = await inRun(
      s2,
      await sessionFor(serverOn(s2, registry)),
      'DeleteClass',
    );
    assert.ok(
      JSON.stringify(deleted).includes('Tool DeleteClass not found'),
      JSON.stringify(deleted),
    );
  });

  it("a script's RunScript follows the script view: denied under deny *, the model's kept", async () => {
    const s = stand();
    const session = await sessionFor(
      serverOn(s, scriptOnlyRegistry(['*'], scriptOnly('GetClass'))),
    );
    // The model's view keeps the script-run tools beside a script-only
    // list; the script's view does not hold what deny closes.
    assert.ok((await listedOn(session)).includes('RunScript'));
    const answer = await inRun(s, session, 'RunScript', {
      script: 'return 1',
    });
    assert.ok(
      JSON.stringify(answer).includes('Tool RunScript not found'),
      JSON.stringify(answer),
    );
    assert.equal(s.runner.children.length, 1);
  });

  it("a script's GetScriptRun meets the exclusion words where its view holds it", async () => {
    const s = stand();
    const session = await sessionFor(
      serverOn(s, scriptOnlyRegistry([], scriptOnly('GetClass'))),
    );
    const answer = await inRun(s, session, 'GetScriptRun', {});
    assert.ok(
      JSON.stringify(answer).includes(scriptExcludedWords('GetScriptRun')),
      JSON.stringify(answer),
    );
  });

  it('a script-only value leaves the model’s search texts, and the script view still offers it', async () => {
    const registry = scriptOnlyRegistry(
      [],
      scriptOnly('HandlerGetData.sql', 'HandlerAbapGit.push'),
      compactToolSet,
      true,
    );
    const session = await sessionFor(serverOn(stand(), registry, 'compact'));
    const tools = await session.listTools();
    const textOf = (name: string) => {
      const tool = tools.find((each) => each.name === name);
      assert.ok(tool, `${name} is listed to the model`);
      return JSON.stringify(tool._meta?.[TOOL_SEARCH_META_KEY] ?? {});
    };
    const data = textOf('HandlerGetData');
    assert.equal(data.includes('SELECT'), false, 'HandlerGetData: SELECT');
    assert.equal(data.includes('SQL'), false, 'HandlerGetData: SQL');
    assert.ok(
      data.includes('table contents'),
      'HandlerGetData: table words stay',
    );
    const git = textOf('HandlerAbapGit');
    assert.equal(git.includes('push'), false, 'HandlerAbapGit: push');
    assert.ok(git.includes('pull'), 'HandlerAbapGit: pull stays');
    // The script view offers both values.
    const scripts = new Map(
      (registry.getScriptHandlerGroups() ?? [])
        .flatMap((group) => group.getHandlers())
        .map((entry) => [entry.toolDefinition.name, entry.toolDefinition]),
    );
    const scriptData = scripts.get('HandlerGetData');
    const scriptGit = scripts.get('HandlerAbapGit');
    assert.ok(scriptData && scriptGit, 'both tools are in the script view');
    assert.ok(
      listedJson(scriptData.inputSchema).properties?.sql_query !== undefined,
      'scripts: sql_query',
    );
    const action = listedJson(scriptGit.inputSchema).properties?.action;
    assert.ok(
      action !== undefined &&
        typeof action !== 'boolean' &&
        (action.enum ?? []).includes('push'),
      'scripts: push',
    );
  });

  it('an exact deny closes RunScript beside script-only', async () => {
    const closed = await open(stand(), ['RunScript'], scriptOnly('GetClass'));
    const names = (await closed.listTools()).map((tool) => tool.name);
    assert.equal(names.includes('RunScript'), false);
    assert.ok(names.includes('StopScript'));
  });
});
