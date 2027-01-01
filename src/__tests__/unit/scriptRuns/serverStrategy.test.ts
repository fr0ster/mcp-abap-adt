/**
 * A server given an exporter's registry (spec §4.3, §5, §6.1): the
 * registry's `scriptRunConfiguration()` decides the instance's owner and
 * strategy, so a script's calls on `TestMcpServer` meet the
 * embedder's tools, the session's tools as a map, the exclusions and the
 * strategy before the server executes them. On an injected connection the
 * principal keys the owner, and the caller the strategy sees is the SAP
 * user the connection authenticates as — two things kept apart.
 *
 * Runs in the unit suite behind an in-process MCP client, on fake runner
 * children (`runHarness.ts`) and fake connections; nothing leaves the
 * process.
 */

import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import { withAnswerData } from '../../../lib/scriptRuns/answerData';
import type {
  IScriptTools,
  ScriptToolCall,
} from '../../../lib/scriptRuns/scriptTools';
import type { RecordingConnection } from '../../helpers/recordingConnection';
import { TestMcpServer } from '../../helpers/TestMcpServer';
import { clientOf } from '../backgroundRuns/harness';
import {
  deferred,
  type FakeChild,
  type FakeConnection,
  type Stand,
  sapConnection,
  stand,
  turns,
  until,
} from './runHarness';

afterEach(() => {
  resetProcessLatchForTests();
});

const SYSTEM = JSON.stringify(['http', 'https://example.com', '']);

interface Answer {
  content: { type: string; text: string }[];
  isError?: boolean;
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

/**
 * An `TestMcpServer` given the registry of an exporter whose
 * `scriptRuns` are `tools` on the stand's owner, on an injected connection
 * whose session is `EMBEDDED_SAP`; the run's connections are recorded.
 */
function served(
  s: Stand,
  tools: IScriptTools,
  options: {
    connection?: IAbapConnection;
    system?: string;
  } = {},
): { server: TestMcpServer; made: FakeConnection[] } {
  const made: FakeConnection[] = [];
  const exporter = new HandlerExporter({
    systemType: 'onprem',
    scriptRuns: { owner: s.owner, tools },
  });
  const server = new TestMcpServer({
    connection: options.connection ?? sapConnection('starting', 'EMBEDDED_SAP'),
    freshConnection: async () => {
      const connection = sapConnection(`run${made.length + 1}`, 'EMBEDDED_SAP');
      made.push(connection);
      return connection;
    },
    systemType: 'onprem',
    handlersRegistry: exporter.createRegistry(),
    ...(options.system !== undefined ? { system: options.system } : {}),
  });
  return { server, made };
}

/** Starts a run through `client`, its child ready: the handle and the child. */
async function startOn(
  s: Stand,
  client: Awaited<ReturnType<typeof clientOf>>,
): Promise<{ handle: string; child: FakeChild }> {
  const before = s.runner.children.length;
  const answer = client.call('RunScript', { script: 'return 1', wait: false });
  await until(() => s.runner.children.length === before + 1);
  const child = s.runner.children[before];
  assert.ok(child !== undefined);
  child.ready();
  const started = await answer;
  assert.equal(started.isError, false);
  assert.equal(started.payload.state, 'running');
  return { handle: String(started.payload.handle), child };
}

describe('a server given an exporter’s registry', () => {
  it('lists the three script tools the registry carries', async () => {
    const s = stand();
    const client = await clientOf(
      served(s, { admit: () => ({ allowed: true }) }).server,
    );
    try {
      const names = (await client.list()).tools.map((tool) => tool.name);
      for (const name of ['RunScript', 'StopScript', 'GetScriptRun']) {
        assert.equal(names.filter((each) => each === name).length, 1, name);
      }
    } finally {
      await client.close();
    }
  });

  it('the strategy refuses on the server: its words in the fixed sentence, nothing sent; admit sees the SAP user, the session key keeps the run', async () => {
    const s = stand();
    const asked: ScriptToolCall[] = [];
    const tools: IScriptTools = {
      admit: (call) => {
        asked.push(call);
        return { allowed: false, words: 'not for scripts here' };
      },
    };
    const { server, made } = served(s, tools);
    const client = await clientOf(server);
    try {
      const { child } = await startOn(s, client);
      child.call(1, 'GetClass', { class_name: 'ZCL_ONE' });
      const answer = await answerTo(child, 1);
      assert.equal(answer.isError, true);
      assert.equal(
        answer.content[0]?.text,
        'GetClass cannot be called from this script: not for scripts here; nothing was sent',
      );
      // Nothing sent on the run's connection: its logon's user read only.
      assert.equal(made.length, 1);
      assert.deepEqual(
        (made[0] as unknown as RecordingConnection).requests,
        [],
      );
      assert.equal(asked.length, 1);
      assert.equal(asked[0]?.name, 'GetClass');
      assert.deepEqual(asked[0]?.args, { class_name: 'ZCL_ONE' });
      assert.equal(asked[0]?.readOnly, true);
      // The caller is the SAP user, not the principal.
      assert.deepEqual(asked[0]?.caller, {
        system: SYSTEM,
        client: '',
        user: 'EMBEDDED_SAP',
      });
      // The run is the instance's session's, by its key.
      const key = server.sessionKey;
      assert.ok(key !== undefined);
      assert.equal(s.store.inner.list(key).length, 1);
      child.done(1);
      await until(() => s.store.finished.length === 1);
    } finally {
      await client.close();
    }
  });

  it('an unknown name: not a tool of this channel, the strategy not asked', async () => {
    const s = stand();
    let asked = 0;
    const client = await clientOf(
      served(s, {
        admit: () => {
          asked += 1;
          return { allowed: true };
        },
      }).server,
    );
    try {
      const { child } = await startOn(s, client);
      child.call(1, 'NoSuchTool', {});
      const answer = await answerTo(child, 1);
      assert.equal(answer.isError, true);
      assert.equal(
        answer.content[0]?.text,
        'NoSuchTool is not a tool of this channel; nothing was sent',
      );
      assert.equal(asked, 0);
      child.done(1);
      await until(() => s.store.finished.length === 1);
    } finally {
      await client.close();
    }
  });

  it("one script calls a library tool and an embedder tool and gets both: the registry's own-tools limit lifted", async () => {
    const s = stand();
    const seen: { name: string; args: unknown; caller: unknown }[] = [];
    const mine = {
      content: [{ type: 'text' as const, text: 'the embedder answered' }],
    };
    const tools: IScriptTools = {
      admit: () => ({ allowed: true }),
      embedderTools: {
        // The run's caller is the one its start listed for.
        list: (caller) => ({
          tools: [{ name: 'Mine', inputSchema: { type: 'object' } }],
          call: (name, args) => {
            seen.push({ name, args, caller });
            return mine;
          },
        }),
      },
    };
    const client = await clientOf(served(s, tools).server);
    try {
      const { handle, child } = await startOn(s, client);
      child.call(1, 'GetClass', { class_name: 'ZCL_ONE' });
      const library = await answerTo(child, 1);
      assert.notEqual(library.isError, true);
      assert.ok(library.content.length > 0);
      child.call(2, 'Mine', { object: 'ZCL_ONE' });
      const embedder = await answerTo(child, 2);
      assert.deepEqual(embedder, withAnswerData(mine));
      assert.deepEqual(seen, [
        {
          name: 'Mine',
          args: { object: 'ZCL_ONE' },
          caller: { system: SYSTEM, client: '', user: 'EMBEDDED_SAP' },
        },
      ]);
      child.done({ library: library.content, embedder: embedder.content });
      await until(() => s.store.finished.length === 1);
      const read = await client.call('GetScriptRun', { handle });
      assert.equal(read.isError, false);
      assert.equal(read.payload.state, 'finished');
      assert.deepEqual(read.payload.result, {
        library: library.content,
        embedder: mine.content,
      });
    } finally {
      await client.close();
    }
  });

  it('an embedder tool named like a tool the server lists refuses the start, nothing reserved', async () => {
    const s = stand();
    const client = await clientOf(
      served(s, {
        admit: () => ({ allowed: true }),
        embedderTools: {
          list: () => ({
            tools: [{ name: 'GetClass', inputSchema: {} }],
            call: () => ({ content: [] }),
          }),
        },
      }).server,
    );
    try {
      const answer = await client.call('RunScript', { script: 'return 1' });
      assert.equal(answer.isError, true);
      assert.equal(answer.payload.error, 'script_tool_name_conflict');
      assert.equal(s.events.includes('reserve'), false);
    } finally {
      await client.close();
    }
  });

  it("two calls on one session run in the order the script made them, whatever order admit settles in: admit runs in the session's turn", async () => {
    const s = stand();
    const first = deferred<{ allowed: true }>();
    const asked: string[] = [];
    const tools: IScriptTools = {
      admit: (call) => {
        asked.push(JSON.stringify(call.args));
        // The first call's admit settles only when the case says; a later
        // one at once — in reverse order, were both asked together.
        return asked.length === 1 ? first.promise : { allowed: true };
      },
    };
    const { server, made } = served(s, tools);
    const client = await clientOf(server);
    try {
      const { child } = await startOn(s, client);
      child.call(1, 'GetClass', { class_name: 'ZCL_ONE' });
      child.call(2, 'GetClass', { class_name: 'ZCL_TWO' });
      try {
        await turns();
        // The second call waits for the session's turn: its admit is not
        // asked while the first call holds it.
        assert.deepEqual(asked, [JSON.stringify({ class_name: 'ZCL_ONE' })]);
      } finally {
        first.resolve({ allowed: true });
      }
      await answerTo(child, 1);
      await answerTo(child, 2);
      const run = made[0] as unknown as RecordingConnection;
      const order = run.requests.flatMap((request) => {
        const url = request.url.toLowerCase();
        if (url.includes('zcl_one')) return ['one'];
        if (url.includes('zcl_two')) return ['two'];
        return [];
      });
      assert.ok(order.includes('one') && order.includes('two'), order.join());
      assert.ok(
        order.lastIndexOf('one') < order.indexOf('two'),
        order.join(', '),
      );
      child.done(1);
      await until(() => s.store.finished.length === 1);
    } finally {
      await client.close();
    }
  });

  it("two embedder calls on one session run in the order the script made them: the second waits for the first's answer", async () => {
    const s = stand();
    const first = deferred<{ content: { type: 'text'; text: string }[] }>();
    const called: string[] = [];
    const tools: IScriptTools = {
      admit: () => ({ allowed: true }),
      embedderTools: {
        list: () => ({
          tools: [
            { name: 'Write', inputSchema: {} },
            { name: 'Read', inputSchema: {} },
          ],
          call: (name: string) => {
            called.push(name);
            return name === 'Write'
              ? first.promise
              : { content: [{ type: 'text', text: 'read' }] };
          },
        }),
      },
    };
    const client = await clientOf(served(s, tools).server);
    try {
      const { child } = await startOn(s, client);
      child.call(1, 'Write', {});
      child.call(2, 'Read', {});
      try {
        await turns();
        assert.deepEqual(called, ['Write']);
      } finally {
        first.resolve({ content: [{ type: 'text', text: 'written' }] });
      }
      await answerTo(child, 1);
      await answerTo(child, 2);
      assert.deepEqual(called, ['Write', 'Read']);
      child.done(1);
      await until(() => s.store.finished.length === 1);
    } finally {
      await client.close();
    }
  });

  it("one unrecorded object the host's freshConnection returns to two sessions opening at once: the second is refused", async () => {
    const s = stand({ parallelCalls: 3 });
    const shared = sapConnection('shared', 'EMBEDDED_SAP');
    let calls = 0;
    const exporter = new HandlerExporter({
      systemType: 'onprem',
      scriptRuns: {
        owner: s.owner,
        tools: { admit: () => ({ allowed: true }) },
      },
    });
    const server = new TestMcpServer({
      connection: sapConnection('starting', 'EMBEDDED_SAP'),
      freshConnection: async () => {
        calls += 1;
        // The run's main connection, then the one object for every session.
        return calls === 1 ? sapConnection('run1', 'EMBEDDED_SAP') : shared;
      },
      systemType: 'onprem',
      handlersRegistry: exporter.createRegistry(),
    });
    const client = await clientOf(server);
    try {
      const { child } = await startOn(s, client);
      child.call(1, 'GetClass', { class_name: 'ZCL_ONE' }, [], 1);
      child.call(2, 'GetClass', { class_name: 'ZCL_TWO' }, [], 2);
      const answers = [await answerTo(child, 1), await answerTo(child, 2)];
      assert.deepEqual(
        answers.map((answer) => answer.isError === true).sort(),
        [false, true],
        JSON.stringify(answers),
      );
      child.done(1);
      await until(() => s.store.finished.length === 1);
      // The run took it once, and logged it off once.
      assert.equal(shared.logoffs, 1);
    } finally {
      await client.close();
    }
  });

  it('an injected connection with no URL and a stated system: the caller gets it', async () => {
    const s = stand();
    const asked: ScriptToolCall[] = [];
    const connection = sapConnection('starting', 'EMBEDDED_SAP');
    connection.getBaseUrl = async () => undefined as never;
    const client = await clientOf(
      served(
        s,
        {
          admit: (call) => {
            asked.push(call);
            return { allowed: false, words: 'no' };
          },
        },
        { connection, system: 'SYS1' },
      ).server,
    );
    try {
      const { child } = await startOn(s, client);
      child.call(1, 'GetClass', { class_name: 'ZCL_ONE' });
      await answerTo(child, 1);
      assert.deepEqual(asked[0]?.caller, {
        system: 'SYS1',
        client: '',
        user: 'EMBEDDED_SAP',
      });
      child.done(1);
      await until(() => s.store.finished.length === 1);
    } finally {
      await client.close();
    }
  });
});
