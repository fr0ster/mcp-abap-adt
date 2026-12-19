/**
 * The 2026-07-28 era on the core stdio binary, as a client starts it (spec
 * §1, §7.8): in inspection-only mode, a first `server/discover` is answered
 * by the shim and the next `tools/list` is stamped; started with
 * `--protocol legacy`, or with `MCP_PROTOCOL=legacy`, no shim is installed
 * and `server/discover` is the SDK's `-32601`.
 *
 * A script run as a task on the same binary (MCP Tasks spec §3, §6, the
 * bench self-check `tasks2-selfcheck.py` ported): `server/discover` names
 * the tasks extension, a `RunScript` naming it is answered as a task,
 * `tasks/get` is polled until `completed` with the run document, an
 * unknown id is `-32602`, the same call without the extension and a
 * legacy `initialize` connection's call wait for their run.
 *
 * The platform part: each era case is a child process of its own
 * (`scenarios/coreStdio.scenario.ts`, the launcher's `main` on that
 * process's stdin and stdout), driven by raw JSON-RPC lines; no SAP
 * system, no destination. The task cases run the launcher in this process
 * (`launch` on an in-memory transport, the shim installed by `StdioServer`
 * as on stdio): a script run needs the runner's packages, which resolve
 * for an installed server and in the test build, never for a child run
 * from a checkout. Their destination is the ADT stand-in this process
 * serves on 127.0.0.1 (`adtStandIn`), and their runs fork the real runner.
 * The runtime files go to a temporary directory.
 */
import assert from 'node:assert/strict';
import { type ChildProcess, spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { browserCallbackStrategy } from '@mcp-abap-adt/lib/auth';
import { coreToolSets } from '@mcp-abap-adt/lib/tool-set';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  type AdtStandIn,
  adtStandIn,
} from '../../../../src/__tests__/helpers/adtStandIn';
import { everyTool } from '../../../../src/__tests__/helpers/everyTool';
import { repositoryRoot } from '../../../../src/__tests__/helpers/repoRoot';
import { resetProcessLatchForTests } from '../../../../src/lib/activeTools';
import { RawClient } from '../../protocol/__tests__/rawClient';
import { readCoreConfig } from '../../stdio/config/coreParameters';
import { launch } from '../../stdio/launcher';

const ROOT = repositoryRoot(__dirname);
const SCENARIO = path.join(
  ROOT,
  'server-runtime/src/__tests__/platform/scenarios/coreStdio.scenario.ts',
);

const children = new Set<ChildProcess>();
const directories: string[] = [];
const standIns: AdtStandIn[] = [];
const savedEnv = process.env;

afterEach(async () => {
  process.env = savedEnv;
  resetProcessLatchForTests();
  for (const standIn of standIns.splice(0)) await standIn.close();
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) {
      const gone = new Promise((resolve) => child.once('exit', resolve));
      child.kill('SIGKILL');
      await gone;
    }
  }
  children.clear();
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
  // The child reports to nobody's runner; tsx reads the test configuration.
  delete env.NODE_TEST_CONTEXT;
  return {
    ...env,
    TSX_TSCONFIG_PATH: path.join(ROOT, 'tsconfig.test.json'),
    ...extra,
  };
}

/** A JSON-RPC message the child wrote on stdout. */
type Received = Record<string, unknown>;

/**
 * The core stdio binary in inspection-only mode with `args` and `env`: it
 * is sent `requests` (each `{ method, params? }`, ids from 1), its answers
 * are awaited by id, then its stdin is closed and its exit awaited. Answers
 * the messages in id order. The process must exit 0.
 */
async function exchange(
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  requests: ReadonlyArray<{ method: string; params?: object }>,
): Promise<Received[]> {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-modern-era-'));
  directories.push(runtime);
  const child = spawn(
    process.execPath,
    [
      '--import',
      'tsx',
      SCENARIO,
      '--system-type=onprem',
      `--auth-broker-path=${runtime}`,
      ...args,
    ],
    { cwd: ROOT, env: environment(env), stdio: ['pipe', 'pipe', 'pipe'] },
  );
  children.add(child);
  const exited = new Promise<number | null>((resolve) =>
    child.once('exit', (code) => resolve(code)),
  );
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => {
    stderr += chunk;
  });
  const answers = new Map<number, Received>();
  let pending = '';
  const allAnswered = new Promise<void>((resolve, reject) => {
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      pending += chunk;
      let end = pending.indexOf('\n');
      while (end !== -1) {
        const line = pending.slice(0, end);
        pending = pending.slice(end + 1);
        if (line.trim() !== '') {
          const message: Received = JSON.parse(line);
          if (typeof message.id === 'number') answers.set(message.id, message);
        }
        end = pending.indexOf('\n');
      }
      if (answers.size === requests.length) resolve();
    });
    void exited.then((code) =>
      reject(new Error(`the child exited ${code} first: ${stderr}`)),
    );
  });
  requests.forEach((request, index) => {
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id: index + 1, ...request })}\n`,
    );
  });
  await allAnswered;
  child.stdin.end();
  // The end of input is the client's close: the process ends cleanly.
  assert.equal(await exited, 0, stderr);
  return requests.map((_request, index) => {
    const answer = answers.get(index + 1);
    assert.ok(answer !== undefined);
    return answer;
  });
}

/** A response's `result`, else a failure naming what came. */
function resultOf(message: Received): Received {
  const result = message.result;
  assert.ok(
    typeof result === 'object' && result !== null,
    `a result: ${JSON.stringify(message)}`,
  );
  return { ...result };
}

/** A response's error code, else a failure naming what came. */
function errorCodeOf(message: Received): unknown {
  const error = message.error;
  assert.ok(
    typeof error === 'object' && error !== null,
    `an error: ${JSON.stringify(message)}`,
  );
  return Reflect.get(error, 'code');
}

describe('the core stdio binary and the 2026-07-28 era', () => {
  it('answers server/discover, then stamps tools/list', async () => {
    const [discover, listed] = await exchange([], {}, [
      { method: 'server/discover' },
      { method: 'tools/list' },
    ]);
    assert.ok(discover !== undefined && listed !== undefined);
    const discovered = resultOf(discover);
    assert.deepEqual(discovered.supportedVersions, ['2026-07-28']);
    assert.equal(discovered.resultType, 'complete');
    const tools = resultOf(listed);
    assert.equal(tools.resultType, 'complete');
    assert.equal(tools.ttlMs, 0);
    assert.equal(tools.cacheScope, 'private');
  });

  it('refuses server/discover -32601 with --protocol legacy', async () => {
    const [discover] = await exchange(['--protocol', 'legacy'], {}, [
      { method: 'server/discover' },
    ]);
    assert.ok(discover !== undefined);
    assert.equal(errorCodeOf(discover), -32601);
  });

  it('refuses server/discover -32601 with MCP_PROTOCOL=legacy', async () => {
    const [discover] = await exchange([], { MCP_PROTOCOL: 'legacy' }, [
      { method: 'server/discover' },
    ]);
    assert.ok(discover !== undefined);
    assert.equal(errorCodeOf(discover), -32601);
  });
});

const TASKS = 'io.modelcontextprotocol/tasks';

/** A modern request's `_meta`, naming the tasks extension or not (the self-check's `meta`). */
function meta(withTasks: boolean) {
  return {
    'io.modelcontextprotocol/protocolVersion': '2026-07-28',
    'io.modelcontextprotocol/clientInfo': {
      name: 'selfcheck',
      version: '1.0.0',
    },
    'io.modelcontextprotocol/clientCapabilities': withTasks
      ? { extensions: { [TASKS]: {} } }
      : {},
  };
}

/**
 * The core stdio launcher in this process on a destination at an ADT
 * stand-in, its MCP transport an in-memory pair (the runner's packages
 * resolve only for an installed server, never for a child run from a
 * checkout): driven one request at a time (the self-check's `Peer`);
 * `close` runs the shutdown as SIGTERM does and awaits exit 0.
 */
async function peer() {
  const standIn = await adtStandIn();
  standIns.push(standIn);
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-modern-tasks-'));
  directories.push(runtime);
  const envFile = path.join(runtime, 'stand-in.env');
  fs.writeFileSync(
    envFile,
    [
      `SAP_URL=${standIn.url}`,
      'SAP_CLIENT=100',
      'SAP_AUTH_TYPE=basic',
      'SAP_CONNECTION_TYPE=http',
      'SAP_USERNAME=STAND_IN_USER',
      'SAP_PASSWORD=stand-in-password',
      '',
    ].join('\n'),
  );
  process.env = environment({});
  const exits: number[] = [];
  const said: string[] = [];
  const processLike = Object.assign(new EventEmitter(), {
    stdin: new EventEmitter(),
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new RawClient(clientSide);
  await client.start();
  await launch(
    everyTool(
      readCoreConfig(
        [
          `--env-path=${envFile}`,
          `--auth-broker-path=${runtime}`,
          '--system-type=onprem',
        ],
        process.env,
        null,
      ),
    ),
    {
      toolSet: coreToolSets,
      program: 'mcp-abap-adt',
      version: '0.0.0-test',
      packageName: '@mcp-abap-adt/core',
    },
    {
      browserStrategy: browserCallbackStrategy,
      stderr: (line) => said.push(line),
      exit: (code) => exits.push(code),
      processLike,
      platform: 'linux',
      transport: serverSide,
    },
  );
  return {
    /** What the launcher said on stderr: a failing case's context. */
    said,
    async call(method: string, params: object): Promise<Received> {
      return { ...(await client.request(method, { ...params })) };
    },
    notify(method: string): Promise<void> {
      return client.notify(method);
    },
    async close(): Promise<void> {
      processLike.emit('SIGTERM');
      for (let turn = 0; turn < 2000 && exits.length === 0; turn += 1) {
        await new Promise((resolve) => setImmediate(resolve));
      }
      assert.deepEqual(exits, [0], said.join('\n'));
    },
  };
}

/** The JSON document of a tool result's one text. */
function documentOf(result: Received): Received {
  const content = result.content;
  assert.ok(Array.isArray(content), JSON.stringify(result));
  const text: unknown = content[0]?.text;
  assert.equal(typeof text, 'string', JSON.stringify(result));
  return JSON.parse(String(text));
}

const SCRIPT = { script: 'return 6 * 7' };

describe('the core stdio launcher in-process (stand-in destination, real runner): a script run as a task (the self-check)', () => {
  it('modern: discover, a task polled until completed, an unknown id, a call without the extension waits', async () => {
    const p = await peer();
    try {
      const discovered = resultOf(
        await p.call('server/discover', { _meta: meta(true) }),
      );
      assert.deepEqual(discovered.supportedVersions, ['2026-07-28']);
      const capabilities = discovered.capabilities;
      assert.ok(typeof capabilities === 'object' && capabilities !== null);
      assert.deepEqual(Reflect.get(capabilities, 'extensions'), {
        [TASKS]: {},
      });
      const task = resultOf(
        await p.call('tools/call', {
          name: 'RunScript',
          arguments: SCRIPT,
          _meta: meta(true),
        }),
      );
      assert.equal(task.resultType, 'task', JSON.stringify(task));
      assert.equal(task.status, 'working');
      assert.equal(task.ttlMs, null);
      assert.equal(task.pollIntervalMs, 10000);
      // Polled as a client does, a short interval in place of its 10 s,
      // a bounded number of times: a run that never completes fails here.
      let view: Received = {};
      for (let poll = 0; poll < 200; poll += 1) {
        view = resultOf(
          await p.call('tasks/get', { taskId: task.taskId, _meta: meta(true) }),
        );
        if (view.status !== 'working') break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.equal(view.status, 'completed', JSON.stringify(view));
      assert.equal(view.resultType, 'complete');
      const result = view.result;
      assert.ok(typeof result === 'object' && result !== null);
      const document = documentOf({ ...result });
      assert.equal(document.handle, task.taskId);
      assert.equal(document.state, 'finished', JSON.stringify(document));
      assert.equal(document.result, 42);
      const unknown = await p.call('tasks/get', {
        taskId: 'nope',
        _meta: meta(true),
      });
      assert.equal(errorCodeOf(unknown), -32602);
      const blocking = resultOf(
        await p.call('tools/call', {
          name: 'RunScript',
          arguments: SCRIPT,
          _meta: meta(false),
        }),
      );
      assert.equal(blocking.resultType, 'complete');
      assert.equal(documentOf(blocking).state, 'finished');
      assert.equal(documentOf(blocking).result, 42);
    } finally {
      await p.close();
    }
  });

  it('legacy: initialize, then RunScript waits for its run', async () => {
    const p = await peer();
    try {
      const initialized = resultOf(
        await p.call('initialize', {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'selfcheck', version: '1.0.0' },
        }),
      );
      assert.equal(initialized.protocolVersion, '2025-11-25');
      await p.notify('notifications/initialized');
      const blocking = resultOf(
        await p.call('tools/call', { name: 'RunScript', arguments: SCRIPT }),
      );
      assert.equal('resultType' in blocking, false);
      assert.equal(documentOf(blocking).state, 'finished');
      assert.equal(documentOf(blocking).result, 42);
    } finally {
      await p.close();
    }
  });
});
