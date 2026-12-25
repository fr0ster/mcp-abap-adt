/**
 * The platform part of parity across the three channels an exporter's
 * `scriptRuns` serve (the rest: `unit/scriptRuns/channelParity.test.ts`):
 * structured library answers reach script IPC on every channel, on the real
 * runner — a fork of the runner of this repository's test build.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod';
import {
  TOOL_DEFINITION as GATEWAY_TOOL,
  handleRuntimeGetGatewayErrorLog,
} from '../../../../handlers/system/readonly/handleRuntimeGetGatewayErrorLog';
import type { IAccessChecks } from '../../../../lib/access/accessChecks';
import { resetProcessLatchForTests } from '../../../../lib/activeTools';
import { ServerRefusal } from '../../../../lib/auth/serverRefusal';
import { noopLogger } from '../../../../lib/handlerLogger';
import { HighLevelHandlersGroup } from '../../../../lib/handlers/groups/HighLevelHandlersGroup';
import { SystemHandlersGroup } from '../../../../lib/handlers/groups/SystemHandlersGroup';
import { HandlerExporter } from '../../../../lib/handlers/HandlerExporter';
import { defineTool } from '../../../../lib/handlers/interfaces';
import { runWithRequestSignal } from '../../../../lib/requestSignal';
import {
  defaultScriptTools,
  type IScriptTools,
} from '../../../../lib/scriptRuns/scriptTools';
import {
  LiveSessionKeys,
  type SessionKey,
} from '../../../../lib/state/sessionKeys';
import {
  answerArm,
  answerEnvelope,
  projectedAnswer,
} from '../../../../lib/structuredAnswers';
import { declareSystemKind } from '../../../../lib/systemKind';
import { repositoryRoot } from '../../../helpers/repoRoot';
import { TestMcpServer } from '../../../helpers/TestMcpServer';
import {
  type FakeConnection,
  realRunner,
  type Stand,
  sapConnection,
  stand,
} from '../../scriptRuns/runHarness';

afterEach(() => {
  resetProcessLatchForTests();
});

const PATHS = [
  'getHandlerEntries()',
  'registerOnServer()',
  'createRegistry()',
] as const;
type PathName = (typeof PATHS)[number];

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
    const server = new TestMcpServer({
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

describe('a script call of a tool with optional tables reads them where the table lists allow', () => {
  // The Gateway log's call from a script, on a system whose ADT does not
  // reach the window: its context carries the table question, so the
  // errors come from the log tables (route sql) on every channel. The
  // handler is the shipped one, its connection a fake answering by URL.
  const feed = fs.readFileSync(
    path.join(
      repositoryRoot(__dirname),
      'tests',
      'fixtures',
      'feeds',
      'gateway-errors-onprem.atom.xml',
    ),
    'utf-8',
  );
  const rows = fs.readFileSync(
    path.join(
      repositoryRoot(__dirname),
      'tests',
      'fixtures',
      'feeds',
      'gateway-errorlog-hub-rows.datapreview.xml',
    ),
    'utf-8',
  );
  const answering = () => {
    const connection = {
      async connect() {},
      async getBaseUrl() {
        return 'https://example.com';
      },
      getSessionId() {
        return null;
      },
      setSessionType() {},
      getSessionType() {
        return 'stateless';
      },
      async makeAdtRequest(options: { url: string; data?: unknown }) {
        const url = String(options.url);
        const data = url.startsWith('/sap/bc/adt/gw/errorlog')
          ? feed
          : String(options.data).includes('FROM /IWFND/SU_ERRLOG')
            ? rows
            : '<?xml version="1.0" encoding="utf-8"?><dataPreview:tableData xmlns:dataPreview="http://www.sap.com/adt/dataPreview"><dataPreview:totalRows>0</dataPreview:totalRows></dataPreview:tableData>';
        return { status: 200, statusText: 'OK', headers: {}, data };
      },
    };
    declareSystemKind(connection, 'onprem');
    return connection;
  };

  it('route sql on every channel', async (t) => {
    const original = SystemHandlersGroup.prototype.getHandlers;
    t.mock.method(
      SystemHandlersGroup.prototype,
      'getHandlers',
      function (this: SystemHandlersGroup) {
        return original
          .call(this)
          .map((entry) =>
            entry.toolDefinition.name === GATEWAY_TOOL.name
              ? defineTool(GATEWAY_TOOL, (context, args) =>
                  handleRuntimeGetGatewayErrorLog(
                    { ...context, connection: answering() as never },
                    args,
                  ),
                )
              : entry,
          );
      },
    );
    for (const p of PATHS) {
      const s = stand({ runner: realRunner() });
      const finished = new Promise<void>((resolve) => {
        const finish = s.store.finish.bind(s.store);
        s.store.finish = (key, handle, answer) => {
          const kept = finish(key, handle, answer);
          resolve();
          return kept;
        };
      });
      const on = await channel(p, s, { tools: defaultScriptTools() });
      try {
        const started = await on.tool('RunScript', {
          script:
            'return await mcp.call("RuntimeGetGatewayErrorLog", { from: "20261215000000", to: "20261222000000", service: "ZMCP_UI", detail: "full" });',
        });
        assert.ok('document' in started, `${p}: ${JSON.stringify(started)}`);
        await finished;
        const result = await runOf(on, String(started.document.handle));
        assert.equal(result.state, 'finished', JSON.stringify(result));
        const text = JSON.stringify(result.result);
        assert.match(text, /\\"route\\":\\"sql\\"/, `${p}: ${text}`);
      } finally {
        await on.close();
      }
    }
  });
});
