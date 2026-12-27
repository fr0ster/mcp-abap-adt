/**
 * Our launchers serve the guides and the script library (spec §4, §5):
 * every one registers `guidesProvider()` and, unless
 * `--script-library=off`, `scriptLibraryProvider()`. Through the real
 * launchers of core, compact and tiny (stdio) and tiny-http (Streamable
 * HTTP):
 *
 * - `ListResources` (compact `HandlerResource` `list`, which lists no guide
 *   page: `HandlerHelp` `read_guide` reads them) lists `mcp-abap://guide/index` and, with the library,
 *   `mcp-abap://library/analysis`; initialize carries `instructions`.
 * - With the library, `mcp-abap://library/analysis/corpus.js` is read by
 *   `ReadResource`, run by its URI with the set's run tool (`RunScript`,
 *   compact `HandlerScript` `run`) and run from a script. Run with no args,
 *   the script ends with its own error about them: a run, not a refusal.
 *   On tiny-http each call goes in a long session (`SessionOpen`), its
 *   handle passed with the parent run.
 * - The guides name a library script (the explain-development use case names
 *   the corpus script) only where the launcher registers the library.
 * - Switched off, the library is not listed, and the same URI answers
 *   `resource_not_available` to `ReadResource`, to the run tool and to a run
 *   from a script.
 *
 * Runs in `npm test`: stdio over an in-memory transport (an env file in a
 * temporary directory names the stand-in), Streamable HTTP on
 * 127.0.0.1:0, beside an ADT stand-in on 127.0.0.1; scripts run on the real
 * runner and call no SAP tool. Nothing leaves the machine.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, describe, it } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import {
  compactToolSetOf,
  fullToolSet,
  type ToolSet,
} from '@mcp-abap-adt/lib/tool-set';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { scriptRunsSupported } from '../../../script-runs/src/launch';
import {
  type AdtStandIn,
  adtStandIn,
} from '../../../src/__tests__/helpers/adtStandIn';
import { clientTransport } from '../../../src/__tests__/helpers/clientTransport';
import {
  startOfSet,
  tinyHttpToolSet,
  tinyToolSet,
} from '../../../src/__tests__/helpers/tinySets';
import { readHttpConfig } from '../http/config/httpParameters';
import { launch as launchHttp } from '../http/launcher';
import { readCoreConfig } from '../stdio/config/coreParameters';
import { launch as launchStdio } from '../stdio/launcher';

const GUIDE_INDEX = 'mcp-abap://guide/index';
const CATALOG = 'mcp-abap://library/analysis';
const CORPUS = 'mcp-abap://library/analysis/corpus.js';
const HELPER_CLASS = 'mcp-abap://guide/workaround/helper-class';
/**
 * The run tool's refusal when the corpus script is given no args: they
 * are checked against its typed `@input` before anything starts.
 */
const ARGS_ERROR = 'script_args_invalid';
const ARGS_WORDS =
  'args: give package, or objects, or transport, or root, or development';

const compactSet = compactToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
});

let standIn: AdtStandIn;
let dir: string;
/** The stdio launchers' env file: basic credentials on the ADT stand-in. */
let envFile: string;
before(async () => {
  standIn = await adtStandIn();
  dir = await mkdtemp(join(tmpdir(), 'providers-wired-'));
  envFile = join(dir, 'providers.env');
  await writeFile(
    envFile,
    [
      `SAP_URL=${standIn.url}`,
      'SAP_CLIENT=100',
      'SAP_CONNECTION_TYPE=http',
      'SAP_AUTH_TYPE=basic',
      'SAP_USERNAME=PROVIDERS_USER',
      'SAP_PASSWORD=providers-password',
      '',
    ].join('\n'),
  );
});
after(async () => {
  await standIn.close();
  await rm(dir, { recursive: true, force: true });
});

const savedEnv = process.env;
afterEach(() => {
  process.env = savedEnv;
});

function cleanEnv(): void {
  const clean: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(savedEnv)) {
    if (!key.startsWith('SAP_') && !key.startsWith('MCP_')) clean[key] = value;
  }
  process.env = {
    ...clean,
    SAP_SYSTEM_TYPE: 'onprem',
    NO_PROXY: '127.0.0.1,localhost',
    no_proxy: '127.0.0.1,localhost',
  };
}

const processLike = () =>
  Object.assign(new EventEmitter(), { stdin: new EventEmitter() });

/** One answer of a tool, as the client read it. */
interface Answer {
  readonly isError: boolean;
  readonly text: string;
}

/** A launcher's server with a client connected to it. */
interface Served {
  readonly instructions: string;
  /** A tool call; in a long session where the binary keeps one. */
  call(name: string, args: Record<string, unknown>): Promise<Answer>;
  close(): Promise<void>;
}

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

async function stdioServed(
  toolSet: ToolSet,
  argv: readonly string[],
): Promise<Served> {
  cleanEnv();
  const exits: number[] = [];
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await launchStdio(
    readCoreConfig(
      [`--env-path=${envFile}`, ...startOfSet(toolSet).argv, ...argv],
      process.env,
      null,
    ),
    {
      toolSet: startOfSet(toolSet).toolSet,
      program: 'providers-stdio',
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
  const client = new Client({ name: 'providers', version: '1' });
  await client.connect(clientSide);
  return {
    instructions: client.getInstructions() ?? '',
    call: callOf(client),
    close: () => client.close(),
  };
}

/** tiny-http: every call in one long session, opened at once. */
async function httpServed(
  toolSet: ToolSet,
  argv: readonly string[],
): Promise<Served> {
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
      program: 'providers-http',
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
  const client = new Client({ name: 'providers-http', version: '1' });
  const raw = callOf(client);
  let handle: string | undefined;
  try {
    await client.connect(
      clientTransport(
        new StreamableHTTPClientTransport(
          new URL(`http://127.0.0.1:${port}/mcp/stream/http`),
          {
            requestInit: {
              headers: {
                'x-sap-url': standIn.url,
                'x-sap-client': '100',
                'x-sap-login': 'PROVIDERS_USER',
                'x-sap-password': 'providers-password',
              },
            },
          },
        ),
      ),
    );
    const opened = await raw('SessionOpen', {});
    assert.equal(opened.isError, false, opened.text);
    const document: { state_handle?: string } = JSON.parse(opened.text);
    handle = document.state_handle;
    assert.equal(typeof handle, 'string');
  } catch (error) {
    await client.close();
    await server.stop();
    throw error;
  }
  const state_handle = handle;
  return {
    instructions: client.getInstructions() ?? '',
    call: (name, args) => raw(name, { ...args, state_handle }),
    close: async () => {
      await raw('SessionClose', { state_handle }).catch(() => undefined);
      await client.close();
      await server.stop();
    },
  };
}

interface Binary {
  readonly name: string;
  readonly run: 'RunScript' | 'HandlerScript';
  served(argv: readonly string[]): Promise<Served>;
}

const BINARIES: readonly Binary[] = [
  {
    name: 'core',
    run: 'RunScript',
    served: (argv) => stdioServed(fullToolSet, argv),
  },
  {
    name: 'compact',
    run: 'HandlerScript',
    served: (argv) => stdioServed(compactSet, argv),
  },
  {
    name: 'tiny',
    run: 'RunScript',
    served: (argv) => stdioServed(tinyToolSet, argv),
  },
  {
    name: 'tiny-http',
    run: 'RunScript',
    served: (argv) => httpServed(tinyHttpToolSet, argv),
  },
];

/** Whether `run` is compact's: its resources are HandlerResource's actions. */
const compactRun = (run: string): boolean => run === 'HandlerScript';

/** A resource read: core's `ReadResource`, compact's `HandlerResource` `read`. */
function readResource(
  served: Served,
  run: string,
  uri: string,
): Promise<Answer> {
  return compactRun(run)
    ? served.call('HandlerResource', { action: 'read', uri })
    : served.call('ReadResource', { uri });
}

/**
 * A guide page's read: core's `ReadResource`; compact's `HandlerHelp`
 * `read_guide`, the one way to a guide page there (2026-12-27).
 */
function readGuide(served: Served, run: string, uri: string): Promise<Answer> {
  return compactRun(run)
    ? served.call('HandlerHelp', { action: 'read_guide', uri })
    : served.call('ReadResource', { uri });
}

/** The URIs the resource listing lists: `ListResources`, compact's `HandlerResource` `list`. */
async function listed(served: Served, run: string): Promise<string[]> {
  const answer = compactRun(run)
    ? await served.call('HandlerResource', { action: 'list' })
    : await served.call('ListResources', {});
  assert.equal(answer.isError, false, answer.text);
  const document: { resources?: { uri: string }[] } = JSON.parse(answer.text);
  return (document.resources ?? []).map((entry) => entry.uri);
}

/**
 * The arguments of one run through `run`: the item, or compact's
 * `HandlerScript` `run` with a list of one.
 */
function oneRun(
  run: string,
  item: Record<string, unknown>,
): Record<string, unknown> {
  return run === 'HandlerScript' ? { action: 'run', runs: [item] } : item;
}

/** The run tool's answer for the corpus script by its URI, no args. */
async function runDirect(served: Served, run: string): Promise<Answer> {
  return served.call(run, oneRun(run, { script_uri: CORPUS, args: {} }));
}

/**
 * A parent script that runs the corpus by its URI and returns what that
 * call answered: `isError` and its first text.
 */
async function runNested(
  served: Served,
  run: string,
): Promise<{ isError: boolean; text: string }> {
  const call = JSON.stringify(oneRun(run, { script_uri: CORPUS, args: {} }));
  const answer = await served.call(
    run,
    oneRun(run, {
      script: [
        `const answer = await mcp.call(${JSON.stringify(run)}, ${call});`,
        'return { isError: answer.isError === true, text: answer.content[0].text };',
      ].join('\n'),
    }),
  );
  assert.equal(answer.isError, false, answer.text);
  const parsed: {
    state?: string;
    result?: { isError: boolean; text: string };
    runs?: {
      state?: string;
      result?: { isError: boolean; text: string };
    }[];
  } = JSON.parse(answer.text);
  // Compact's run answers a list: its one item.
  const document = parsed.runs?.[0] ?? parsed;
  assert.equal(document.state, 'finished', answer.text);
  assert.ok(document.result !== undefined, answer.text);
  return document.result;
}

const runs = scriptRunsSupported();

for (const binary of BINARIES) {
  describe(`${binary.name}: the guides and the library are wired`, () => {
    it('lists the guide index and the library, sends instructions, and serves the library script', async (t) => {
      if (!runs) {
        t.skip('this Node cannot launch the script runner');
        return;
      }
      // Temporary objects allowed: a workaround script's route runs, so the guides name the library's workaround scripts.
      const served = await binary.served(['--allow-temporary-objects']);
      try {
        assert.ok(
          served.instructions.includes(GUIDE_INDEX),
          served.instructions,
        );
        const uris = await listed(served, binary.run);
        // Compact lists no guide page: HandlerHelp reads them alone.
        assert.equal(
          uris.includes(GUIDE_INDEX),
          !compactRun(binary.run),
          uris.join(' '),
        );
        assert.ok(uris.includes(CATALOG), uris.join(' '));

        const read = await readResource(served, binary.run, CORPUS);
        assert.equal(read.isError, false, read.text);
        assert.ok(read.text.includes('@script corpus'), read.text);

        // The guides name the library the launcher registers beside them.
        const page = await readGuide(served, binary.run, HELPER_CLASS);
        assert.equal(page.isError, false, page.text);
        assert.ok(
          page.text.includes('mcp-abap://library/workaround/'),
          page.text,
        );

        const direct = await runDirect(served, binary.run);
        assert.equal(direct.isError, true, direct.text);
        assert.ok(direct.text.includes(ARGS_ERROR), direct.text);
        assert.ok(direct.text.includes(ARGS_WORDS), direct.text);
        assert.ok(direct.text.includes('nothing was started'), direct.text);

        const nested = await runNested(served, binary.run);
        assert.equal(nested.isError, true, nested.text);
        assert.ok(nested.text.includes(ARGS_ERROR), nested.text);
        assert.ok(nested.text.includes(ARGS_WORDS), nested.text);
        assert.equal(
          nested.text.includes('resource_not_available'),
          false,
          nested.text,
        );
      } finally {
        await served.close();
      }
    });

    it('--script-library=off: no library entry; its URI is not available to a read, a run or a run from a script', async (t) => {
      if (!runs) {
        t.skip('this Node cannot launch the script runner');
        return;
      }
      const served = await binary.served(['--script-library=off']);
      try {
        assert.ok(
          served.instructions.includes(GUIDE_INDEX),
          served.instructions,
        );
        const uris = await listed(served, binary.run);
        assert.equal(
          uris.includes(GUIDE_INDEX),
          !compactRun(binary.run),
          uris.join(' '),
        );
        assert.equal(
          uris.some((uri) => uri.startsWith('mcp-abap://library')),
          false,
          uris.join(' '),
        );

        const page = await readGuide(served, binary.run, HELPER_CLASS);
        assert.equal(page.isError, false, page.text);
        assert.equal(
          page.text.includes('mcp-abap://library'),
          false,
          page.text,
        );

        const read = await readResource(served, binary.run, CORPUS);
        assert.equal(read.isError, true, read.text);
        assert.ok(read.text.includes('resource_not_available'), read.text);

        const direct = await runDirect(served, binary.run);
        assert.equal(direct.isError, true, direct.text);
        assert.ok(direct.text.includes('resource_not_available'), direct.text);

        const nested = await runNested(served, binary.run);
        assert.equal(nested.isError, true, nested.text);
        assert.ok(nested.text.includes('resource_not_available'), nested.text);
      } finally {
        await served.close();
      }
    });
  });
}
