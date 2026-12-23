/**
 * The operator's script directory reaches the store each launcher builds:
 * `--script-dir`, `MCP_SCRIPT_DIR` and YAML `resources.script-dir` alike,
 * read as a client reads it — `ReadResource` of `mcp-abap://scripts/<file>`
 * answers the file, scope `operator`. Not given, the same read answers no
 * file. The launchers read the directory from the config only
 * (`launcherResources` reads no environment), so this is the one proof that
 * each launcher passes it on.
 *
 * stdio over an in-memory transport, Streamable HTTP over its own
 * transport on 127.0.0.1:0 beside an ADT stand-in on 127.0.0.1. The
 * readers alone: `server-runtime/src/__tests__/initConf.test.ts`.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, describe, it } from 'node:test';
import { fullToolSet } from '@mcp-abap-adt/lib/tool-set';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  type AdtStandIn,
  adtStandIn,
} from '../../../../src/__tests__/helpers/adtStandIn';
import { clientTransport } from '../../../../src/__tests__/helpers/clientTransport';
import { startOfSet } from '../../../../src/__tests__/helpers/tinySets';
import { readHttpConfig } from '../../http/config/httpParameters';
import { launch as launchHttp } from '../../http/launcher';
import { readCoreConfig } from '../../stdio/config/coreParameters';
import { launch as launchStdio } from '../../stdio/launcher';

type Yaml = Parameters<typeof readCoreConfig>[2];

const SCRIPT = 'operator-e2e.js';
const SCRIPT_URI = `mcp-abap://scripts/${SCRIPT}`;
const SCRIPT_TEXT = '// the operator script of this test\nreturn 1;\n';

let standIn: AdtStandIn;
let scripts: string;
before(async () => {
  standIn = await adtStandIn();
  scripts = mkdtempSync(join(tmpdir(), 'script-dir-launchers-'));
  writeFileSync(join(scripts, SCRIPT), SCRIPT_TEXT);
});
after(async () => {
  await standIn.close();
  rmSync(scripts, { recursive: true, force: true });
});

const savedEnv = process.env;
afterEach(() => {
  process.env = savedEnv;
});

function cleanEnv(extra: NodeJS.ProcessEnv): void {
  const clean: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(savedEnv)) {
    if (!key.startsWith('SAP_') && !key.startsWith('MCP_')) clean[key] = value;
  }
  process.env = { ...clean, SAP_SYSTEM_TYPE: 'onprem', ...extra };
}

const processLike = () =>
  Object.assign(new EventEmitter(), { stdin: new EventEmitter() });

/** `ReadResource` of the operator script, as the client gets its text. */
async function readOver(
  transport: Parameters<Client['connect']>[0],
): Promise<string> {
  const client = new Client({ name: 'script-dir', version: '1' });
  await client.connect(transport);
  try {
    const result = await client.callTool({
      name: 'ReadResource',
      arguments: { uri: SCRIPT_URI },
    });
    return JSON.stringify(result);
  } finally {
    await client.close();
  }
}

async function stdio(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml: Yaml,
): Promise<string> {
  cleanEnv(env);
  const exits: number[] = [];
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const start = startOfSet(fullToolSet);
  await launchStdio(
    readCoreConfig([...start.argv, ...argv], process.env, yaml),
    {
      toolSet: start.toolSet,
      program: 'mcp-abap-adt',
      version: '0.0.0',
      packageName: '@mcp-abap-adt/core',
    },
    {
      browserStrategy: () => {
        throw new Error('no login in this test');
      },
      stderr: () => {},
      exit: (code) => {
        exits.push(code);
      },
      processLike: processLike(),
      platform: 'linux',
      transport: serverSide,
    },
  );
  assert.deepEqual(exits, []);
  return readOver(clientSide);
}

async function http(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml: Yaml,
): Promise<string> {
  cleanEnv(env);
  const exits: number[] = [];
  const start = startOfSet(fullToolSet);
  const server = await launchHttp(
    readHttpConfig(
      ['--host=127.0.0.1', '--port=0', ...start.argv, ...argv],
      process.env,
      yaml,
    ),
    {
      toolSet: start.toolSet,
      program: 'mcp-abap-adt-http',
      version: '0.0.0',
      packageName: '@mcp-abap-adt/http',
    },
    {
      stderr: () => {},
      exit: (code) => {
        exits.push(code);
      },
      processLike: processLike(),
    },
  );
  assert.ok(server !== undefined, `the HTTP launcher exited: ${exits}`);
  try {
    const port = server.listeningPort();
    assert.ok(port !== undefined);
    return await readOver(
      clientTransport(
        new StreamableHTTPClientTransport(
          new URL(`http://127.0.0.1:${port}/mcp/stream/http`),
          {
            requestInit: {
              headers: {
                'x-sap-url': standIn.url,
                'x-sap-client': '100',
                'x-sap-login': 'BOUND_USER',
                'x-sap-password': 'bound-password',
              },
            },
          },
        ),
      ),
    );
  } finally {
    await server.stop();
  }
}

/** Each form, for the directory made in `before`. */
const FORMS: ReadonlyArray<
  readonly [
    string,
    (dir: string) => readonly [readonly string[], NodeJS.ProcessEnv, Yaml],
  ]
> = [
  ['--script-dir', (dir) => [[`--script-dir=${dir}`], {}, null]],
  ['MCP_SCRIPT_DIR', (dir) => [[], { MCP_SCRIPT_DIR: dir }, null]],
  [
    'resources.script-dir',
    (dir) => [[], {}, { resources: { 'script-dir': dir } }],
  ],
];

for (const [name, launched] of [
  ['stdio', stdio],
  ['http', http],
] as const) {
  describe(`${name}: the operator's script directory reaches the store`, () => {
    for (const [form, given] of FORMS) {
      it(`${form}: ReadResource answers the operator's script`, async () => {
        const [argv, env, yaml] = given(scripts);
        const answer = await launched(argv, env, yaml);
        assert.ok(answer.includes('"scope\\":\\"operator\\"'), answer);
        assert.ok(answer.includes('the operator script of this test'), answer);
      });
    }

    it('not given: the same read answers no script', async () => {
      const answer = await launched([], {}, null);
      assert.ok(!answer.includes('the operator script of this test'), answer);
    });
  });
}
