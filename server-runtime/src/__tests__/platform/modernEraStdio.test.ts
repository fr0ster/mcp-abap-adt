/**
 * The 2026-07-28 era on the core stdio binary, as a client starts it (spec
 * §1, §7.8): in inspection-only mode, a first `server/discover` is answered
 * by the shim and the next `tools/list` is stamped; started with
 * `--protocol legacy`, or with `MCP_PROTOCOL=legacy`, no shim is installed
 * and `server/discover` is the SDK's `-32601`.
 *
 * The platform part: each case is a child process of its own
 * (`scenarios/coreStdio.scenario.ts`, the launcher's `main` on that
 * process's stdin and stdout), driven by raw JSON-RPC lines. No SAP system:
 * no destination is named; the runtime files go to a temporary directory.
 */
import assert from 'node:assert/strict';
import { type ChildProcess, spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { repositoryRoot } from '../../../../src/__tests__/helpers/repoRoot';

const ROOT = repositoryRoot(__dirname);
const SCENARIO = path.join(
  ROOT,
  'server-runtime/src/__tests__/platform/scenarios/coreStdio.scenario.ts',
);

const children = new Set<ChildProcess>();
const directories: string[] = [];

afterEach(async () => {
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
