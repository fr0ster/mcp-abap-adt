/**
 * Each launcher lists the operation prompts only when its configuration
 * turns them on (`--tool-prompts=on`, owner 2026-12-16): stdio and
 * Streamable HTTP, each started in-process against the ADT stand-in, list
 * the guides' catalog alone without the flag and the nine operation prompts
 * before it with the flag.
 *
 * Runs in the unit suite: the ADT stand-in and the HTTP server listen on
 * loopback, nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  after,
  afterEach,
  before,
  beforeEach,
  describe,
  it,
  mock,
} from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ListPromptsResultSchema } from '@modelcontextprotocol/sdk/types.js';
import * as z from 'zod';
import { readHttpConfig } from '../../../../server-runtime/src/http/config/httpParameters';
import { launch as launchHttp } from '../../../../server-runtime/src/http/launcher';
import { readCoreConfig } from '../../../../server-runtime/src/stdio/config/coreParameters';
import { launch as launchStdio } from '../../../../server-runtime/src/stdio/launcher';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { coreToolSets } from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import { everyTool } from '../../helpers/everyTool';

const OPERATIONS = [
  'create',
  'get',
  'update',
  'delete',
  'activate',
  'check',
  'unit_test',
  'where_used',
  'transport',
];
const FLAG = '--tool-prompts=on';
const USER = 'PROMPT_USER';
const PASSWORD = 'prompt-password';

let standIn: AdtStandIn;
let root: string;
let envFile: string;
const savedEnv = { ...process.env };

before(async () => {
  standIn = await adtStandIn();
});

after(async () => {
  await standIn.close();
});

beforeEach(() => {
  resetProcessLatchForTests();
  for (const name of Object.keys(process.env)) {
    if (name.startsWith('SAP_') || name.startsWith('MCP_')) {
      delete process.env[name];
    }
  }
  root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'tool-prompts-')),
  );
  envFile = path.join(root, 'stand.env');
  fs.writeFileSync(
    envFile,
    [
      `SAP_URL=${standIn.url}`,
      'SAP_CLIENT=100',
      'SAP_AUTH_TYPE=basic',
      'SAP_CONNECTION_TYPE=http',
      `SAP_USERNAME=${USER}`,
      `SAP_PASSWORD=${PASSWORD}`,
      '',
    ].join('\n'),
  );
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
  process.env = { ...savedEnv };
  mock.restoreAll();
});

const processLike = () =>
  Object.assign(new EventEmitter(), { stdin: new EventEmitter() });

/** stdio: the launcher over an in-memory transport; the prompt names it lists. */
async function stdioPrompts(flag: boolean): Promise<string[]> {
  const config = readCoreConfig(
    [
      `--env-path=${envFile}`,
      `--auth-broker-path=${root}`,
      '--system-type=onprem',
      ...(flag ? [FLAG] : []),
    ],
    process.env,
    null,
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const exits: number[] = [];
  const lines: string[] = [];
  const edges = processLike();
  mock.method(process.stderr, 'write', () => true);
  await launchStdio(
    everyTool(config),
    {
      toolSet: coreToolSets,
      program: 'mcp-abap-adt',
      version: '0.0.0-test',
      packageName: '@mcp-abap-adt/core',
    },
    {
      browserStrategy: () => {
        throw new Error('no login in this test');
      },
      stderr: (line) => lines.push(line),
      exit: (code) => exits.push(code),
      processLike: edges,
      platform: 'linux',
      transport: serverSide,
    },
  );
  assert.deepEqual(exits, [], lines.join('\n'));
  const client = new Client({ name: 'tool-prompts', version: '1' });
  await client.connect(clientSide);
  try {
    return (await client.listPrompts()).prompts.map((prompt) => prompt.name);
  } finally {
    await client.close().catch(() => undefined);
    edges.stdin.emit('end');
    const end = Date.now() + 10_000;
    while (exits.length === 0 && Date.now() < end) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }
}

/** Streamable HTTP: the launcher on a free port; the prompt names `prompts/list` answers. */
async function httpPrompts(flag: boolean): Promise<string[]> {
  const config = readHttpConfig(
    [
      '--system-type=onprem',
      '--host=127.0.0.1',
      '--port=0',
      ...(flag ? [FLAG] : []),
    ],
    process.env,
    null,
  );
  const exits: number[] = [];
  const server = await launchHttp(
    everyTool(config),
    {
      toolSet: coreToolSets,
      program: 'mcp-abap-adt-http',
      version: '0.0.0-test',
      packageName: '@mcp-abap-adt/http',
    },
    {
      stderr: () => {},
      exit: (code) => exits.push(code),
      processLike: processLike(),
    },
  );
  assert.ok(server !== undefined, `the HTTP launcher exited: ${exits}`);
  const port = server.listeningPort();
  assert.ok(port !== undefined, 'the server listens on no port');
  try {
    const response = await fetch(
      'http://127.0.0.1:' + port + '/mcp/stream/http',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'x-sap-url': standIn.url,
          'x-sap-client': '100',
          'x-sap-login': USER,
          'x-sap-password': PASSWORD,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'prompts/list',
        }),
      },
    );
    const raw = await response.text();
    assert.equal(response.status, 200, raw);
    const json = raw.startsWith('{')
      ? raw
      : (raw
          .split('\n')
          .find((line) => line.startsWith('data: '))
          ?.slice('data: '.length) ?? '');
    const result = z
      .object({ result: z.json() })
      .parse(JSON.parse(json)).result;
    return ListPromptsResultSchema.parse(result).prompts.map(
      (prompt) => prompt.name,
    );
  } finally {
    await server.stop();
  }
}

const operationsIn = (names: readonly string[]) =>
  names.filter((name) => OPERATIONS.includes(name));

for (const [label, prompts] of [
  ['stdio', stdioPrompts],
  ['Streamable HTTP', httpPrompts],
] as const) {
  describe(`the ${label} launcher`, () => {
    it('lists the catalog alone without --tool-prompts', async () => {
      const names = await prompts(false);
      assert.ok(names.length > 0, 'the catalog is listed');
      assert.deepEqual(operationsIn(names), []);
    });

    it('lists the nine operation prompts first with --tool-prompts=on', async () => {
      const names = await prompts(true);
      assert.deepEqual(names.slice(0, OPERATIONS.length), OPERATIONS);
      assert.ok(names.length > OPERATIONS.length, 'the catalog follows');
    });
  });
}
