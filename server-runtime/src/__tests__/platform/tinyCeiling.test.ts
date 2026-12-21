/**
 * tiny's fixed model ceiling, through the real launchers (tiny design,
 * "Behaviour"): the model's `tools/list` is exactly the set's tools in
 * `SCRIPT_MODEL_CEILING` — plus `UseProfile`, and `SessionOpen` and
 * `SessionClose` on Streamable HTTP — and no allow / deny entry adds or removes one; scripts
 * see the set under the ordinary allow / deny decision; no set hints a run tool, only the reads; core
 * and core-ro, which carry no ceiling, are unchanged.
 *
 * Runs in `npm test`: stdio over an in-memory transport, Streamable HTTP on
 * 127.0.0.1:0 beside an ADT stand-in on 127.0.0.1; scripts run on the real
 * runner. Temporary directories for the config files. The access decision
 * alone: `src/__tests__/unit/access/runScriptsAccess.test.ts`.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, describe, it } from 'node:test';
import {
  fullReadOnlyToolSet,
  fullToolSet,
  type ToolSet,
} from '@mcp-abap-adt/lib/tool-set';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { scriptRunsSupported } from '../../../../script-runs/src/launch';
import {
  type AdtStandIn,
  adtStandIn,
} from '../../../../src/__tests__/helpers/adtStandIn';
import { clientTransport } from '../../../../src/__tests__/helpers/clientTransport';
import {
  startOfSet,
  tinyHttpReadOnlyToolSet,
  tinyHttpToolSet,
  tinyReadOnlyToolSet,
  tinyToolSet,
} from '../../../../src/__tests__/helpers/tinySets';
import { readHttpConfig } from '../../http/config/httpParameters';
import { main as httpMain, launch as launchHttp } from '../../http/launcher';
import { readCoreConfig } from '../../stdio/config/coreParameters';
import { launch as launchStdio, main as stdioMain } from '../../stdio/launcher';

/** The ceiling's tools a stdio tiny binary serves, by name. */
const STDIO_CEILING = [
  'DiscardResource',
  // The guide tools: our launchers register the guides.
  'FindGuide',
  'FindScript',
  'FindTool',
  'GetScriptRun',
  'ListResources',
  'ReadGuide',
  'ReadResource',
  'RunScript',
  'RunScripts',
  'StopScript',
  // The profile switch (26.6.0): served beside the ceiling, outside it.
  'UseProfile',
  'WriteResource',
  'WriteScript',
];
/** On Streamable HTTP the long session joins them. */
/** What `tiny` hints: its tools that only read; no run, write, stop or switch. */
const HINTED = [
  'FindGuide',
  'FindScript',
  'FindTool',
  'GetScriptRun',
  'ListResources',
  'ReadGuide',
  'ReadResource',
];
const HTTP_CEILING = [...STDIO_CEILING, 'SessionClose', 'SessionOpen'].sort();

let standIn: AdtStandIn;
before(async () => {
  standIn = await adtStandIn();
});
after(async () => {
  await standIn.close();
});

const savedEnv = process.env;
afterEach(() => {
  process.env = savedEnv;
});

function cleanEnv(extra: NodeJS.ProcessEnv = {}): void {
  const clean: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(savedEnv)) {
    if (!key.startsWith('SAP_') && !key.startsWith('MCP_')) clean[key] = value;
  }
  process.env = { ...clean, SAP_SYSTEM_TYPE: 'onprem', ...extra };
}

const processLike = () =>
  Object.assign(new EventEmitter(), { stdin: new EventEmitter() });

const sapHeaders = (): Record<string, string> => ({
  'x-sap-url': standIn.url,
  'x-sap-client': '100',
  'x-sap-login': 'TINY_USER',
  'x-sap-password': 'tiny-password',
});

const namesOf = (tools: readonly Tool[]): string[] =>
  tools.map((tool) => tool.name).sort();

const hinted = (tools: readonly Tool[]): string[] =>
  tools
    .filter((tool) => tool.annotations?.readOnlyHint === true)
    .map((tool) => tool.name)
    .sort();

/**
 * The server advertised the tools capability: a registry with no tool
 * advertises none, and then `tools/list` is refused. Checked at once, so a
 * case whose model list came out empty fails here, by name.
 */
function servesTools(client: Client): void {
  assert.ok(
    client.getServerCapabilities()?.tools !== undefined,
    'the server serves no tool: its model list is empty',
  );
}

/** The stdio launcher's `tools/list`, as a client reads it. */
async function stdioTools(
  toolSet: ToolSet,
  argv: readonly string[] = [],
): Promise<readonly Tool[]> {
  const client = await stdioClient(toolSet, argv);
  try {
    return (await client.listTools()).tools;
  } finally {
    await client.close();
  }
}

/**
 * A client of the stdio launcher of `toolSet`, connected, the server's tools
 * capability checked.
 */
async function stdioClient(
  toolSet: ToolSet,
  argv: readonly string[] = [],
): Promise<Client> {
  cleanEnv({
    NO_PROXY: '127.0.0.1,localhost',
    no_proxy: '127.0.0.1,localhost',
  });
  const exits: number[] = [];
  const stderr: string[] = [];
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await launchStdio(
    readCoreConfig([...startOfSet(toolSet).argv, ...argv], process.env, null),
    {
      toolSet: startOfSet(toolSet).toolSet,
      program: 'mcp-abap-adt',
      version: '0.0.0',
      packageName: '@mcp-abap-adt/core',
    },
    {
      browserStrategy: () => {
        throw new Error('no login in this test');
      },
      stderr: (line) => {
        stderr.push(line);
      },
      exit: (code) => {
        exits.push(code);
      },
      processLike: processLike(),
      platform: 'linux',
      transport: serverSide,
    },
  );
  assert.deepEqual(exits, [], stderr.join('\n'));
  const client = new Client({ name: 'tiny', version: '1' });
  await client.connect(clientSide);
  try {
    servesTools(client);
  } catch (error) {
    await client.close();
    throw error;
  }
  return client;
}

/** One answer of a tool, as the client read it. */
interface Answer {
  readonly isError: boolean;
  readonly text: string;
}

/** `client`'s tool calls, each answer read as its first text. */
const callOf =
  (client: Client) =>
  async (name: string, args: Record<string, unknown>): Promise<Answer> => {
    const answer = await client.callTool({ name, arguments: args });
    const content = Array.isArray(answer.content) ? answer.content : [];
    const first = content[0];
    return {
      isError: answer.isError === true,
      text:
        first !== undefined && first.type === 'text' ? String(first.text) : '',
    };
  };

/** A Streamable HTTP launcher of `toolSet` with a client connected to it. */
interface HttpServed {
  readonly tools: readonly Tool[];
  /** The long sessions opened (`openSession`), closed by `close()`. */
  readonly sessions: string[];
  call(name: string, args: Record<string, unknown>): Promise<Answer>;
  close(): Promise<void>;
}

async function httpServed(
  toolSet: ToolSet,
  argv: readonly string[] = [],
): Promise<HttpServed> {
  cleanEnv();
  const exits: number[] = [];
  const server = await launchHttp(
    readHttpConfig(
      ['--host=127.0.0.1', '--port=0', ...startOfSet(toolSet).argv, ...argv],
      process.env,
      null,
    ),
    {
      toolSet: startOfSet(toolSet).toolSet,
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
  const port = server.listeningPort();
  assert.ok(port !== undefined);
  const client = new Client({ name: 'tiny-http', version: '1' });
  let tools: readonly Tool[];
  try {
    await client.connect(
      clientTransport(
        new StreamableHTTPClientTransport(
          new URL(`http://127.0.0.1:${port}/mcp/stream/http`),
          { requestInit: { headers: sapHeaders() } },
        ),
      ),
    );
    servesTools(client);
    tools = JSON.parse(JSON.stringify((await client.listTools()).tools));
  } catch (error) {
    // The listener and the client end here, or the file never exits.
    await client.close();
    await server.stop();
    throw error;
  }
  const sessions: string[] = [];
  const call = callOf(client);
  return {
    tools,
    sessions,
    call,
    close: async () => {
      // Every long session logged off, also when a case failed before its
      // own close.
      for (const handle of sessions.splice(0)) {
        await call('SessionClose', { state_handle: handle }).catch(
          () => undefined,
        );
      }
      await client.close();
      await server.stop();
    },
  };
}

/** A long session's handle (`SessionOpen`). */
async function openSession(served: HttpServed): Promise<string> {
  const opened = await served.call('SessionOpen', {});
  assert.equal(opened.isError, false, opened.text);
  const document: { state_handle?: string } = JSON.parse(opened.text);
  assert.equal(typeof document.state_handle, 'string');
  const handle = document.state_handle ?? '';
  served.sessions.push(handle);
  return handle;
}

/**
 * A script that calls each of `calls` and returns, per tool, `reached` when
 * the call came back without an error, else the refusal's text.
 */
function probeScript(
  calls: ReadonlyArray<readonly [string, Record<string, unknown>]>,
): string {
  return `
const out = {};
for (const [name, args] of ${JSON.stringify(calls)}) {
  try {
    const answer = await mcp.call(name, args);
    out[name] = answer.isError ? 'error: ' + answer.content[0].text : 'reached';
  } catch (error) {
    out[name] = 'thrown: ' + error.message;
  }
}
return out;
`;
}

/** What `RunScript` with `script` answered in the long session `handle`. */
async function runScript(
  served: Pick<HttpServed, 'call'>,
  handle: string | undefined,
  script: string,
): Promise<Record<string, string>> {
  const answer = await served.call('RunScript', {
    script,
    ...(handle === undefined ? {} : { state_handle: handle }),
  });
  assert.equal(answer.isError, false, answer.text);
  const document: { state?: string; result?: Record<string, string> } =
    JSON.parse(answer.text);
  assert.equal(document.state, 'finished', answer.text);
  return document.result ?? {};
}

/** Whether the stand-in was sent a request whose path names `name`. */
const sentFor = (name: string): boolean =>
  standIn.requests.some((request) =>
    request.url.toLowerCase().includes(name.toLowerCase()),
  );

const STDIO_SETS = [
  ['tiny', tinyToolSet],
  ['tiny-ro', tinyReadOnlyToolSet],
] as const;
const HTTP_SETS = [
  ['tiny-http', tinyHttpToolSet],
  ['tiny-http-ro', tinyHttpReadOnlyToolSet],
] as const;

/** Every list a deny entry can name a ceiling tool with. */
const DENIES = [
  ['--deny-actions=RunScripts'],
  ['--deny-actions=RunScript*'],
  ['--deny-actions=*'],
  ['--deny-actions=ListResources,RunScript', '--allow-actions=GetClass'],
];

describe('tiny over stdio: the model sees the ceiling alone', () => {
  for (const [name, set] of STDIO_SETS) {
    it(`${name}: tools/list is exactly the ceiling's tools`, async () => {
      assert.deepEqual(namesOf(await stdioTools(set)), STDIO_CEILING);
    });

    for (const argv of DENIES) {
      it(`${name}: ${argv.join(' ')} leaves the list unchanged`, async () => {
        assert.deepEqual(namesOf(await stdioTools(set, argv)), STDIO_CEILING);
      });
    }
  }

  it('neither hints a run tool: a script can run code under ro too', async () => {
    assert.deepEqual(
      hinted(await stdioTools(tinyReadOnlyToolSet)).sort(),
      HINTED,
    );
    assert.deepEqual(hinted(await stdioTools(tinyToolSet)).sort(), HINTED);
  });
});

describe('tiny over Streamable HTTP: the ceiling and the long session', () => {
  for (const [name, set] of HTTP_SETS) {
    it(`${name}: tools/list is exactly the ceiling's tools and the long session`, async () => {
      const served = await httpServed(set);
      try {
        assert.deepEqual(namesOf(served.tools), HTTP_CEILING);
      } finally {
        await served.close();
      }
    });

    for (const argv of DENIES) {
      it(`${name}: ${argv.join(' ')} leaves the list unchanged`, async () => {
        const served = await httpServed(set, argv);
        try {
          assert.deepEqual(namesOf(served.tools), HTTP_CEILING);
        } finally {
          await served.close();
        }
      });
    }
  }

  it('tiny-http-ro hints its reads alone', async () => {
    const served = await httpServed(tinyHttpReadOnlyToolSet);
    try {
      assert.deepEqual(hinted(served.tools).sort(), HINTED);
    } finally {
      await served.close();
    }
  });
});

describe('tiny-http: scripts see the set under allow / deny', {
  skip: scriptRunsSupported()
    ? false
    : 'the running Node cannot launch the runner',
}, () => {
  it('a session handle reaches RunScripts and SessionClose; an ADT tool called directly is refused', async () => {
    const served = await httpServed(tinyHttpToolSet);
    try {
      const handle = await openSession(served);
      const runs = await served.call('RunScripts', {
        runs: [{ script: 'return 1' }],
        state_handle: handle,
      });
      assert.equal(runs.isError, false, runs.text);
      const direct = await served.call('GetClass', {
        class_name: 'ZCL_TINY_DIRECT',
        state_handle: handle,
      });
      assert.equal(direct.isError, true, direct.text);
      assert.equal(sentFor('ZCL_TINY_DIRECT'), false);
      served.sessions.splice(0);
      const closed = await served.call('SessionClose', {
        state_handle: handle,
      });
      assert.equal(closed.isError, false, closed.text);
    } finally {
      await served.close();
    }
  });

  it('a not-denied tool stays open to scripts, a denied one is refused', async () => {
    const served = await httpServed(tinyHttpToolSet, [
      '--deny-actions=GetProgram',
    ]);
    try {
      const handle = await openSession(served);
      const result = await runScript(
        served,
        handle,
        probeScript([
          ['GetClass', { class_name: 'ZCL_TINY_OPEN' }],
          ['GetProgram', { program_name: 'ZTINY_DENIED' }],
        ]),
      );
      assert.equal(sentFor('ZCL_TINY_OPEN'), true, JSON.stringify(result));
      assert.equal(sentFor('ZTINY_DENIED'), false, JSON.stringify(result));
      assert.notEqual(result.GetProgram, 'reached');
    } finally {
      await served.close();
    }
  });

  it("--deny-actions='*' with --allow-actions=GetClass: scripts reach GetClass and nothing else", async () => {
    const served = await httpServed(tinyHttpToolSet, [
      '--deny-actions=*',
      '--allow-actions=GetClass',
    ]);
    try {
      const handle = await openSession(served);
      const result = await runScript(
        served,
        handle,
        probeScript([
          ['GetClass', { class_name: 'ZCL_TINY_ALLOWED' }],
          ['GetProgram', { program_name: 'ZTINY_NOT_ALLOWED' }],
          ['GetInterface', { interface_name: 'ZIF_TINY_NOT_ALLOWED' }],
        ]),
      );
      assert.equal(sentFor('ZCL_TINY_ALLOWED'), true, JSON.stringify(result));
      assert.equal(sentFor('ZTINY_NOT_ALLOWED'), false);
      assert.equal(sentFor('ZIF_TINY_NOT_ALLOWED'), false);
      assert.notEqual(result.GetProgram, 'reached');
      assert.notEqual(result.GetInterface, 'reached');
    } finally {
      await served.close();
    }
  });

  it('tiny-http-ro: a script that tries an SAP write is refused, its reads reach', async () => {
    const served = await httpServed(tinyHttpReadOnlyToolSet);
    try {
      const handle = await openSession(served);
      const result = await runScript(
        served,
        handle,
        probeScript([
          ['GetClass', { class_name: 'ZCL_TINY_RO_READ' }],
          [
            'CreateClass',
            { class_name: 'ZCL_TINY_RO_WRITE', package_name: '$TMP' },
          ],
        ]),
      );
      assert.equal(sentFor('ZCL_TINY_RO_READ'), true, JSON.stringify(result));
      assert.equal(sentFor('ZCL_TINY_RO_WRITE'), false);
      assert.notEqual(result.CreateClass, 'reached');
    } finally {
      await served.close();
    }
  });
});

describe('core and core-ro carry no ceiling: unchanged', () => {
  it('core over stdio lists the ADT tools, and an exact deny of RunScripts still hides it', async () => {
    const names = namesOf(await stdioTools(fullToolSet));
    assert.ok(names.includes('GetClass'));
    assert.ok(names.includes('RunScripts'));
    const denied = namesOf(
      await stdioTools(fullToolSet, ['--deny-actions=RunScripts']),
    );
    assert.equal(denied.includes('RunScripts'), false);
    assert.ok(denied.includes('RunScript'));
  });

  it('core-ro over Streamable HTTP lists the ADT reads', async () => {
    const served = await httpServed(fullReadOnlyToolSet);
    try {
      const names = namesOf(served.tools);
      assert.ok(names.includes('GetClass'));
      assert.equal(names.includes('CreateClass'), false);
    } finally {
      await served.close();
    }
  });
});

describe('tiny-ro over stdio: scripts see the read-only set', {
  skip: scriptRunsSupported()
    ? false
    : 'the running Node cannot launch the runner',
}, () => {
  let dir = '';
  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'tiny-ro-stdio-'));
  });
  after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('a script that tries an SAP write is refused, its reads reach', async () => {
    const envFile = join(dir, 'tiny-ro.env');
    await writeFile(
      envFile,
      [
        `SAP_URL=${standIn.url}`,
        'SAP_CLIENT=100',
        'SAP_CONNECTION_TYPE=http',
        'SAP_AUTH_TYPE=basic',
        'SAP_USERNAME=TINY_USER',
        'SAP_PASSWORD=tiny-password',
        '',
      ].join('\n'),
    );
    const client = await stdioClient(tinyReadOnlyToolSet, [
      `--env-path=${envFile}`,
    ]);
    try {
      const result = await runScript(
        { call: callOf(client) },
        undefined,
        probeScript([
          ['GetClass', { class_name: 'ZCL_TINY_STDIO_READ' }],
          [
            'CreateClass',
            { class_name: 'ZCL_TINY_STDIO_WRITE', package_name: '$TMP' },
          ],
        ]),
      );
      assert.equal(
        sentFor('ZCL_TINY_STDIO_READ'),
        true,
        JSON.stringify(result),
      );
      assert.equal(sentFor('ZCL_TINY_STDIO_WRITE'), false);
      assert.notEqual(result.CreateClass, 'reached');
    } finally {
      await client.close();
    }
  });
});
