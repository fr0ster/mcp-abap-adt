/**
 * The 2026-07-28 era on the Streamable HTTP binary (MCP Tasks spec §1,
 * §7.2; the bench self-check `tasks2-selfcheck.py` ported to HTTP):
 * `server/discover` answers without `x-sap-*` headers and names the tasks
 * extension; inside a long session a `RunScript` naming the extension is
 * answered as a task, `tasks/get` — the task id alone, no headers — is
 * polled until `completed` with the run document; an unknown id is
 * `-32602`; the same call without the extension, and a legacy POST, wait
 * for their run.
 *
 * The platform part: the HTTP launcher runs in this process (`launch`,
 * listening on 127.0.0.1 port 0, driven over real sockets with `fetch`)
 * and its runs fork the real runner — whose packages resolve only for an
 * installed server and in the test build, never for a child run from a
 * checkout (as `modernEraStdio.test.ts`). The `x-sap-*` headers name the
 * ADT stand-in this process serves on 127.0.0.1; the resource directory is
 * a temporary one. Nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { coreToolSets } from '@mcp-abap-adt/lib/tool-set';
import {
  type AdtStandIn,
  adtStandIn,
} from '../../../../src/__tests__/helpers/adtStandIn';
import { everyTool } from '../../../../src/__tests__/helpers/everyTool';
import { resetProcessLatchForTests } from '../../../../src/lib/activeTools';
import {
  errorOfPosted,
  modernHeaders,
  modernMeta,
  type Posted,
  post,
  resultOfPosted,
} from '../../http/__tests__/modernClient';
import { readHttpConfig } from '../../http/config/httpParameters';
import { launch } from '../../http/launcher';

const savedEnv = process.env;
const directories: string[] = [];
const standIns: AdtStandIn[] = [];

beforeEach(() => {
  // The server's request lines go to the console's error stream: not printed.
  mock.method(console, 'error', () => {});
});

afterEach(async () => {
  mock.restoreAll();
  process.env = savedEnv;
  resetProcessLatchForTests();
  for (const standIn of standIns.splice(0)) await standIn.close();
  for (const directory of directories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

/** This process's environment without any SAP_ or MCP_ variable, plus `extra`. */
function environment(extra: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith('SAP_') && !key.startsWith('MCP_')) env[key] = value;
  }
  return { ...env, ...extra };
}

/** The HTTP launcher in this process on port 0, the stand-in behind the headers. */
async function served() {
  const standIn = await adtStandIn();
  standIns.push(standIn);
  const resources = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-modern-http-'));
  directories.push(resources);
  process.env = environment({ MCP_RESOURCE_DIR: resources });
  const exits: number[] = [];
  const said: string[] = [];
  const processLike = new EventEmitter();
  const server = await launch(
    everyTool(
      readHttpConfig(
        ['--system-type=onprem', '--host=127.0.0.1', '--port=0'],
        process.env,
        null,
      ),
    ),
    {
      toolSet: coreToolSets,
      program: 'mcp-abap-adt-http',
      version: '0.0.0-test',
      packageName: '@mcp-abap-adt/http',
    },
    {
      stderr: (line) => said.push(line),
      exit: (code) => exits.push(code),
      processLike,
    },
  );
  assert.ok(server !== undefined, said.join('\n'));
  const port = server.listeningPort();
  assert.ok(port !== undefined);
  const url = `http://127.0.0.1:${port}/mcp/stream/http`;
  const sap = {
    'x-sap-url': standIn.url,
    'x-sap-client': '100',
    'x-sap-login': 'STAND_IN_USER',
    'x-sap-password': 'stand-in-password',
  };
  let id = 1;
  return {
    said,
    /** A modern request of `method`, the binding's headers and `headers` beside them. */
    modern(
      method: string,
      params: Record<string, unknown>,
      options: {
        withTasks?: boolean;
        name?: string;
        headers?: Record<string, string>;
      } = {},
    ): Promise<Posted> {
      return post(
        url,
        {
          jsonrpc: '2.0',
          id: id++,
          method,
          params: { ...params, _meta: modernMeta(options.withTasks === true) },
        },
        { ...options.headers, ...modernHeaders(method, options.name) },
      );
    },
    /** A legacy `tools/call`, with the x-sap-* headers and `headers`. */
    legacy(
      name: string,
      args: Record<string, unknown>,
      headers: Record<string, string>,
    ): Promise<Posted> {
      return post(
        url,
        {
          jsonrpc: '2.0',
          id: id++,
          method: 'tools/call',
          params: { name, arguments: args },
        },
        { ...sap, ...headers },
      );
    },
    sap,
    /** The shutdown as SIGTERM runs it; the process would exit 0. */
    async close(): Promise<void> {
      processLike.emit('SIGTERM');
      for (let turn = 0; turn < 4000 && exits.length === 0; turn += 1) {
        await new Promise((resolve) => setImmediate(resolve));
      }
      assert.deepEqual(exits, [0], said.join('\n'));
    },
  };
}

/** The JSON document of a tool result's one text. */
function documentOf(result: Record<string, unknown>): Record<string, unknown> {
  const content = result.content;
  assert.ok(Array.isArray(content), JSON.stringify(result));
  return JSON.parse(String(content[0]?.text));
}

const SCRIPT = { script: 'return 6 * 7' };

describe('the Streamable HTTP launcher in-process (port 0, stand-in headers, real runner): a script run as a task (the self-check)', () => {
  it('discover, a task polled until completed, an unknown id, a call without the extension and a legacy POST wait', async () => {
    const p = await served();
    try {
      const discovered = resultOfPosted(await p.modern('server/discover', {}));
      assert.deepEqual(discovered.supportedVersions, ['2026-07-28']);
      assert.deepEqual(
        Reflect.get(Object(discovered.capabilities), 'extensions'),
        { 'io.modelcontextprotocol/tasks': {} },
      );

      const opened = resultOfPosted(
        await p.modern(
          'tools/call',
          { name: 'SessionOpen', arguments: {} },
          { name: 'SessionOpen', headers: p.sap },
        ),
      );
      const handle = String(documentOf(opened).state_handle);
      const inSession = { ...p.sap, 'x-mcp-state-handle': handle };

      const taskPosted = await p.modern(
        'tools/call',
        { name: 'RunScript', arguments: SCRIPT },
        { withTasks: true, name: 'RunScript', headers: inSession },
      );
      const task = resultOfPosted(taskPosted);
      assert.equal(task.resultType, 'task', taskPosted.text);
      assert.equal(task.status, 'working');
      assert.equal(task.ttlMs, null);
      assert.equal(task.pollIntervalMs, 10000);
      const taskId = String(task.taskId);

      // Polled as a client does, a short interval in place of its 10 s, a
      // bounded number of times, by the task id alone.
      let view: Record<string, unknown> = {};
      for (let poll = 0; poll < 200; poll += 1) {
        view = resultOfPosted(
          await p.modern('tasks/get', { taskId }, { name: taskId }),
        );
        if (view.status !== 'working') break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.equal(view.status, 'completed', JSON.stringify(view));
      const document = documentOf(Object(view.result));
      assert.equal(document.handle, taskId);
      assert.equal(document.state, 'finished', JSON.stringify(document));
      assert.equal(document.result, 42);

      const unknown = await p.modern(
        'tasks/get',
        { taskId: 'nope' },
        { name: 'nope' },
      );
      assert.equal(errorOfPosted(unknown).code, -32602);

      const blocking = resultOfPosted(
        await p.modern(
          'tools/call',
          { name: 'RunScript', arguments: SCRIPT },
          { name: 'RunScript', headers: inSession },
        ),
      );
      assert.equal(blocking.resultType, 'complete');
      assert.equal(documentOf(blocking).state, 'finished');
      assert.equal(documentOf(blocking).result, 42);

      const legacy = resultOfPosted(
        await p.legacy('RunScript', SCRIPT, {
          'x-mcp-state-handle': handle,
        }),
      );
      assert.equal('resultType' in legacy, false);
      assert.equal(documentOf(legacy).state, 'finished');
      assert.equal(documentOf(legacy).result, 42);

      const closed = resultOfPosted(
        await p.legacy('SessionClose', {}, { 'x-mcp-state-handle': handle }),
      );
      assert.notEqual(closed.isError, true, JSON.stringify(closed));
    } finally {
      await p.close();
    }
  });
});
