/**
 * `readOnlyHint` (RunScripts design, "readOnlyHint"), read as a client reads
 * it — `tools/list`: by default only the run tools of the read-only sets
 * carry `annotations: { readOnlyHint: true }`; an empty list switches it off
 * everywhere; a list names exactly the tools that carry it (tool patterns
 * only — a value pattern stops the start); a tool not matched carries no
 * `annotations` key at all. The same list from the CLI, the environment,
 * YAML and the lib option (`toolAnnotations`), on stdio, an SSE session,
 * a Streamable HTTP request and an exporter's registration.
 *
 * Runs in the unit suite: in-memory transports, and listeners on
 * 127.0.0.1:0 beside an ADT stand-in on 127.0.0.1; nothing leaves the
 * machine.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { after, afterEach, before, describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { StreamableHttpServer } from '../../../../server-runtime/src/http/StreamableHttpServer';
import { SseServer } from '../../../../server-runtime/src/sse/SseServer';
import { readCoreConfig } from '../../../../server-runtime/src/stdio/config/coreParameters';
import {
  type LauncherDeps,
  launch,
} from '../../../../server-runtime/src/stdio/launcher';
import { StdioServer } from '../../../../server-runtime/src/stdio/StdioServer';
import { EmbeddableMcpServer } from '../../../embeddable/EmbeddableMcpServer';
import { InstanceBatch } from '../../../lib/batch/InstanceBatch';
import { ParameterRefusal } from '../../../lib/config/authParameters';
import { parseReadOnlyHintList } from '../../../lib/config/readOnlyHint';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import { registryOf, type ToolSetKind } from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import { clientTransport } from '../../helpers/clientTransport';
import { scriptRunsOf } from '../../helpers/listingScriptRuns';
import { toolSets } from '../../helpers/servedTools';
import { stand } from '../scriptRuns/runHarness';

type Listed = readonly Tool[];

/** The stdio launcher's deps: no login, the test's transport. */
function stdioDeps(
  exits: number[],
  transport: NonNullable<LauncherDeps['transport']>,
): LauncherDeps {
  return {
    browserStrategy: () => {
      throw new Error('no login in this test');
    },
    stderr: () => {},
    exit: (code) => {
      exits.push(code);
    },
    processLike: Object.assign(new EventEmitter(), {
      stdin: new EventEmitter(),
    }),
    platform: 'linux',
    transport,
  };
}

const savedType = process.env.SAP_SYSTEM_TYPE;
before(() => {
  process.env.SAP_SYSTEM_TYPE = 'onprem';
});
after(() => {
  if (savedType === undefined) delete process.env.SAP_SYSTEM_TYPE;
  else process.env.SAP_SYSTEM_TYPE = savedType;
});

async function listOver(
  transport: Parameters<Client['connect']>[0],
): Promise<Listed> {
  const client = new Client({ name: 'read-only-hint', version: '1' });
  await client.connect(transport);
  try {
    // As the wire carries it: the SDK lists `annotations: undefined` for a
    // tool registered without any, which JSON drops — an in-memory
    // transport hands the object over as it is.
    const tools: Listed = JSON.parse(
      JSON.stringify((await client.listTools()).tools),
    );
    return tools;
  } finally {
    await client.close();
  }
}

/** The stdio server of `kind`, given `readOnlyHint` as the lib option (absent: not given). */
async function stdioListing(
  kind: ToolSetKind,
  readOnlyHint?: readonly string[],
): Promise<Listed> {
  const toolSet = toolSets.stdio[kind];
  const server = new StdioServer(
    registryOf(toolSet, 'stdio', { dataTools: true }),
    undefined,
    {
      batch: new InstanceBatch({ keepRawParts: false }),
      ...scriptRunsOf(toolSet),
      ...(readOnlyHint === undefined
        ? {}
        : { toolAnnotations: { readOnlyHint } }),
    },
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.start(undefined, serverSide);
  return listOver(clientSide);
}

/** The names that carry `readOnlyHint: true`; every other tool carries no `annotations` key. */
function hinted(tools: Listed): string[] {
  const names: string[] = [];
  for (const tool of tools) {
    if (tool.annotations === undefined) continue;
    assert.deepEqual(
      tool.annotations,
      { readOnlyHint: true },
      `${tool.name}: annotations other than readOnlyHint`,
    );
    names.push(tool.name);
  }
  return names.sort();
}

function withoutAnnotationsKey(tools: Listed, except: readonly string[]) {
  for (const tool of tools) {
    if (except.includes(tool.name)) continue;
    assert.equal(
      Object.hasOwn(tool, 'annotations'),
      false,
      `${tool.name} carries an annotations key`,
    );
  }
}

describe('readOnlyHint: the default per set', () => {
  const DEFAULTS: ReadonlyArray<readonly [ToolSetKind, readonly string[]]> = [
    ['core', []],
    ['core-ro', ['RunScript', 'RunScripts']],
    ['compact', []],
    ['compact-ro', ['HandlerScriptRun', 'HandlerScriptRuns']],
  ];
  for (const [kind, expected] of DEFAULTS) {
    it(`${kind}: ${expected.length === 0 ? 'none' : expected.join(', ')}`, async () => {
      const tools = await stdioListing(kind);
      assert.deepEqual(hinted(tools), [...expected]);
      withoutAnnotationsKey(tools, expected);
    });
  }
});

describe('readOnlyHint: an empty list switches it off everywhere', () => {
  for (const kind of ['core-ro', 'compact-ro'] as const) {
    it(`${kind}: the lib option [] leaves every tool without annotations`, async () => {
      const tools = await stdioListing(kind, []);
      assert.ok(tools.length > 0);
      withoutAnnotationsKey(tools, []);
    });
  }
});

describe('readOnlyHint: a list names exactly the tools that carry it', () => {
  it('GetClass,Run* in core: GetClass and every tool whose name starts Run', async () => {
    const tools = await stdioListing('core', ['GetClass', 'Run*']);
    const expected = tools
      .map((tool) => tool.name)
      .filter((name) => name === 'GetClass' || name.startsWith('Run'))
      .sort();
    assert.ok(expected.includes('GetClass'));
    assert.ok(expected.includes('RunScript'));
    assert.ok(expected.includes('RunScripts'));
    assert.deepEqual(hinted(tools), expected);
    withoutAnnotationsKey(tools, expected);
  });

  it('* in core: every tool', async () => {
    const tools = await stdioListing('core', ['*']);
    assert.deepEqual(hinted(tools), tools.map((tool) => tool.name).sort());
  });

  it('a list replaces the default: GetClass in core-ro hints GetClass alone', async () => {
    const tools = await stdioListing('core-ro', ['GetClass']);
    assert.deepEqual(hinted(tools), ['GetClass']);
  });
});

describe('readOnlyHint: a value pattern stops the start', () => {
  it('HandlerGet.CLASS as the lib option: the server is not built', () => {
    assert.throws(
      () =>
        new StdioServer(
          registryOf(toolSets.stdio.compact, 'stdio', { dataTools: true }),
          undefined,
          { toolAnnotations: { readOnlyHint: ['HandlerGet.CLASS'] } },
        ),
      (error: unknown) =>
        error instanceof ParameterRefusal &&
        error.words.includes('"HandlerGet.CLASS"') &&
        error.words.includes('names tools, not values'),
    );
  });

  it('HandlerGet.CLASS on the exporter: the exporter is not built', () => {
    assert.throws(
      () =>
        new HandlerExporter({
          toolAnnotations: { readOnlyHint: ['HandlerGet.CLASS'] },
        }),
      (error: unknown) =>
        error instanceof ParameterRefusal &&
        error.words.includes('"HandlerGet.CLASS"'),
    );
  });
});

describe('readOnlyHint: CLI, environment, YAML and the lib option give one listing', () => {
  const savedEnv = process.env;
  afterEach(() => {
    process.env = savedEnv;
  });

  /** The stdio launcher's instance of `kind` for `argv`, `env` and `yaml`, listed. */
  async function launched(
    argv: readonly string[],
    env: NodeJS.ProcessEnv,
    yaml: Parameters<typeof readCoreConfig>[2],
    kind: ToolSetKind = 'core',
  ): Promise<Listed> {
    const clean: NodeJS.ProcessEnv = {};
    for (const [key, value] of Object.entries(savedEnv)) {
      if (!key.startsWith('SAP_') && !key.startsWith('MCP_'))
        clean[key] = value;
    }
    process.env = { ...clean, SAP_SYSTEM_TYPE: 'onprem', ...env };
    const exits: number[] = [];
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await launch(
      readCoreConfig(argv, process.env, yaml),
      {
        toolSet: toolSets.stdio[kind],
        program: 'mcp-abap-adt',
        version: '0.0.0',
        packageName: '@mcp-abap-adt/core',
      },
      stdioDeps(exits, serverSide),
    );
    assert.deepEqual(exits, []);
    return listOver(clientSide);
  }

  it('GetClass,Run* in every form', async () => {
    const lib = hinted(await stdioListing('core', ['GetClass', 'Run*']));
    assert.deepEqual(
      hinted(
        await launched(['--read-only-hint-actions=GetClass,Run*'], {}, null),
      ),
      lib,
    );
    assert.deepEqual(
      hinted(
        await launched(
          [],
          { MCP_READ_ONLY_HINT_ACTIONS: 'GetClass, Run*' },
          null,
        ),
      ),
      lib,
    );
    assert.deepEqual(
      hinted(
        await launched(
          [],
          {},
          {
            annotations: { 'read-only-hint': ['GetClass', 'Run*'] },
          },
        ),
      ),
      lib,
    );
  });

  it('core-ro: none on the CLI and in the environment, [] in YAML: no annotation', async () => {
    // Given nothing, core-ro hints its run tools: the empty list is not
    // read as "not given".
    assert.deepEqual(hinted(await launched([], {}, null, 'core-ro')), [
      'RunScript',
      'RunScripts',
    ]);
    for (const tools of [
      await launched(['--read-only-hint-actions=none'], {}, null, 'core-ro'),
      await launched(
        [],
        { MCP_READ_ONLY_HINT_ACTIONS: 'none' },
        null,
        'core-ro',
      ),
      await launched(
        [],
        {},
        { annotations: { 'read-only-hint': [] } },
        'core-ro',
      ),
    ]) {
      withoutAnnotationsKey(tools, []);
    }
  });
});

describe('readOnlyHint on the exporter, an SSE session and a Streamable HTTP request', () => {
  let standIn: AdtStandIn;
  before(async () => {
    standIn = await adtStandIn();
  });
  after(async () => {
    await standIn.close();
  });

  const sapHeaders = (): Record<string, string> => ({
    'x-sap-url': standIn.url,
    'x-sap-client': '100',
    'x-sap-login': 'HINT_USER',
    'x-sap-password': 'hint-password',
  });

  it("an exporter's ordinary tool matched by the list carries it", async () => {
    const server = new McpServer({ name: 'embedder', version: '1.0.0' });
    new HandlerExporter({
      systemType: 'onprem',
      toolAnnotations: { readOnlyHint: ['GetClass'] },
    }).registerOnServer(server, () => {
      throw new Error('no call is made');
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    const tools = await listOver(clientSide);
    assert.deepEqual(hinted(tools), ['GetClass']);
    withoutAnnotationsKey(tools, ['GetClass']);
  });

  it('an exporter given nothing: no annotation on its ordinary tools', async () => {
    const server = new McpServer({ name: 'embedder', version: '1.0.0' });
    new HandlerExporter({ systemType: 'onprem' }).registerOnServer(
      server,
      () => {
        throw new Error('no call is made');
      },
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    withoutAnnotationsKey(await listOver(clientSide), []);
  });

  it("createRegistry().registerAllTools(server) applies the exporter's list", async () => {
    const server = new McpServer({ name: 'plain', version: '1.0.0' });
    new HandlerExporter({
      systemType: 'onprem',
      toolAnnotations: { readOnlyHint: ['GetClass'] },
    })
      .createRegistry()
      .registerAllTools(server);
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    const tools = await listOver(clientSide);
    assert.deepEqual(hinted(tools), ['GetClass']);
    withoutAnnotationsKey(tools, ['GetClass']);
  });

  it('createRegistry().registerAllTools(server) with a list of its own: that list', async () => {
    const server = new McpServer({ name: 'plain', version: '1.0.0' });
    const registry = new HandlerExporter({
      systemType: 'onprem',
      toolAnnotations: { readOnlyHint: ['GetClass'] },
    }).createRegistry();
    registry.registerAllTools(server, {
      readOnlyHint: parseReadOnlyHintList('GetProgram'),
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    assert.deepEqual(hinted(await listOver(clientSide)), ['GetProgram']);
  });

  it("a server hosting createRegistry() and stating no list applies its default, not the exporter's", async () => {
    const server = new EmbeddableMcpServer({
      connection: {} as never,
      systemType: 'onprem',
      handlersRegistry: new HandlerExporter({
        systemType: 'onprem',
        toolAnnotations: { readOnlyHint: ['GetClass'] },
      }).createRegistry(),
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    // The server's default hints no tool of this set; GetClass, the
    // exporter's, is not hinted.
    const tools = await listOver(clientSide);
    assert.ok(tools.some((tool) => tool.name === 'GetClass'));
    assert.deepEqual(hinted(tools), []);
  });

  /** An exporter whose script view is read-only (RunScript's scope `reads`), registered on a plain server. */
  async function readOnlyRuns(readOnlyHint?: readonly string[]) {
    const server = new McpServer({ name: 'embedder', version: '1.0.0' });
    new HandlerExporter({
      systemType: 'onprem',
      includeHighLevel: false,
      includeSystem: false,
      scriptRuns: {
        owner: stand().owner,
        tools: { admit: () => ({ allowed: true }) },
      },
      ...(readOnlyHint === undefined
        ? {}
        : { toolAnnotations: { readOnlyHint } }),
    }).registerOnServer(server, () => {
      throw new Error('no call is made');
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    return listOver(clientSide);
  }

  it('an exporter with read-only script runs, given nothing: RunScript and RunScripts carry it', async () => {
    const tools = await readOnlyRuns();
    assert.ok(
      tools
        .find((tool) => tool.name === 'RunScript')
        ?.description?.includes('[read-only]'),
      'the script view is not read-only',
    );
    assert.deepEqual(hinted(tools), ['RunScript', 'RunScripts']);
    withoutAnnotationsKey(tools, ['RunScript', 'RunScripts']);
  });

  it('an exporter with read-only script runs, given []: none', async () => {
    withoutAnnotationsKey(await readOnlyRuns([]), []);
  });

  it("an SSE session's tools/list carries it", async () => {
    const toolSet = toolSets.sse.core;
    const sse = new SseServer(registryOf(toolSet, 'sse', { dataTools: true }), {
      host: '127.0.0.1',
      port: 0,
      ...scriptRunsOf(toolSet),
      toolAnnotations: { readOnlyHint: ['GetClass'] },
    });
    await sse.start();
    try {
      const port = sse.listeningPort();
      assert.ok(port !== undefined);
      const headers = sapHeaders();
      const tools = await listOver(
        new SSEClientTransport(new URL(`http://127.0.0.1:${port}/sse`), {
          requestInit: { headers },
          eventSourceInit: {
            fetch: (url, init) =>
              fetch(url, {
                ...init,
                headers: { ...(init?.headers ?? {}), ...headers },
              }),
          },
        }),
      );
      assert.deepEqual(hinted(tools), ['GetClass']);
    } finally {
      await sse.stop();
    }
  });

  it("a Streamable HTTP request's tools/list carries it", async () => {
    const toolSet = toolSets.http.core;
    const mcp = new StreamableHttpServer(
      registryOf(toolSet, 'http', { dataTools: true }),
      {
        host: '127.0.0.1',
        port: 0,
        ...scriptRunsOf(toolSet),
        toolAnnotations: { readOnlyHint: ['GetClass'] },
      },
    );
    await mcp.start();
    try {
      const port = mcp.listeningPort();
      assert.ok(port !== undefined);
      const tools = await listOver(
        clientTransport(
          new StreamableHTTPClientTransport(
            new URL(`http://127.0.0.1:${port}/mcp/stream/http`),
            { requestInit: { headers: sapHeaders() } },
          ),
        ),
      );
      assert.deepEqual(hinted(tools), ['GetClass']);
    } finally {
      await mcp.stop();
    }
  });
});
