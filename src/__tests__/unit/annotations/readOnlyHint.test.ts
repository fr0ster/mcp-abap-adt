/**
 * `readOnlyHint` (RunScripts design, "readOnlyHint"), read as a client reads
 * it — `tools/list`: by default the tools tagged `[read-only]` carry
 * `annotations: { readOnlyHint: true }`, without those whose calls stand in
 * an order, and no tool that runs or changes; an empty list switches it off
 * everywhere; a list names exactly the tools that carry it (tool patterns
 * only — a value pattern stops the start); a tool not matched carries no
 * `annotations` key at all. The same list from the CLI, the environment,
 * YAML and the lib option (`toolAnnotations`), on stdio,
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
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { StreamableHttpServer } from '../../../../server-runtime/src/http/StreamableHttpServer';
import { readCoreConfig } from '../../../../server-runtime/src/stdio/config/coreParameters';
import {
  type LauncherDeps,
  launch,
} from '../../../../server-runtime/src/stdio/launcher';
import { StdioServer } from '../../../../server-runtime/src/stdio/StdioServer';
import { InstanceBatch } from '../../../lib/batch/InstanceBatch';
import { ParameterRefusal } from '../../../lib/config/authParameters';
import {
  ORDERED_TOOLS,
  parseReadOnlyHintList,
} from '../../../lib/config/readOnlyHint';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import { registryOf, type ToolSetKind } from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import { clientTransport } from '../../helpers/clientTransport';
import { scriptRunsOf } from '../../helpers/listingScriptRuns';
import { toolSets } from '../../helpers/servedTools';
import { TestMcpServer } from '../../helpers/TestMcpServer';
import { startOfSet } from '../../helpers/tinySets';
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

/** The default: tagged `[read-only]` as served, and no ordered tool. */
function expectedOf(tools: Listed): string[] {
  return tools
    .filter((tool) => tool.description?.startsWith('[read-only]'))
    .map((tool) => tool.name)
    .filter((name) => !ORDERED_TOOLS.has(name))
    .sort();
}

describe('readOnlyHint: the default per set', () => {
  const KINDS: ReadonlyArray<
    readonly [ToolSetKind, hints: readonly string[], none: readonly string[]]
  > = [
    [
      'core',
      ['GetClass', 'GetWhereUsed', 'SearchSource', 'GetSqlQuery'],
      ['RunScript', 'RunScripts', 'UpdateClass', 'DebugStep', 'RunUnitTest'],
    ],
    [
      'core-ro',
      ['GetClass', 'GetWhereUsed', 'SearchSource', 'GetSqlQuery'],
      ['RunScript', 'RunScripts', 'DebugStep', 'RunUnitTest'],
    ],
    [
      'compact',
      ['HandlerGet', 'HandlerGetPartial', 'HandlerSystem', 'HandlerGetData'],
      ['HandlerScript', 'HandlerLock', 'HandlerUpdate', 'HandlerBatch'],
    ],
    [
      'compact-ro',
      ['HandlerGet', 'HandlerGetPartial', 'HandlerSystem', 'HandlerGetData'],
      ['HandlerScript', 'HandlerBatch', 'HandlerDebug'],
    ],
  ];
  for (const [kind, hints, none] of KINDS) {
    it(`${kind}: the tools tagged read-only, but the ordered ones`, async () => {
      const tools = await stdioListing(kind);
      const names = hinted(tools);
      assert.deepEqual(names, expectedOf(tools));
      for (const name of hints) assert.ok(names.includes(name), name);
      for (const name of none) {
        assert.ok(
          tools.some((tool) => tool.name === name),
          `${name} is served`,
        );
        assert.ok(!names.includes(name), name);
      }
      withoutAnnotationsKey(tools, names);
    });
  }

  it('every ordered tool is tagged read-only where it is served', async () => {
    const served = new Map<string, string>();
    for (const [kind] of KINDS) {
      for (const tool of await stdioListing(kind))
        served.set(tool.name, tool.description ?? '');
    }
    const absent: string[] = [];
    for (const name of ORDERED_TOOLS) {
      // Compact's HandlerScript is tagged in the reads scope alone (the
      // exporter's, a stated scope), its hint its mark's (handlerScript.test).
      if (name === 'HandlerScript') continue;
      // Compact's HandlerSession is tagged by the actions it serves: on
      // stdio its leftover_logoff is no read, so it is not
      // (handlerSessionTag.test).
      if (name === 'HandlerSession') continue;
      const description = served.get(name);
      if (description === undefined) absent.push(name);
      else assert.ok(description.startsWith('[read-only]'), name);
    }
    // Served only where the host keeps background runs, or over HTTP
    // (compact's HandlerSession is served on stdio with its leftover actions).
    assert.deepEqual(absent.sort(), [
      'DiscardBackgroundRun',
      'SessionClose',
      'SessionOpen',
    ]);
  });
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
      readCoreConfig(
        [...startOfSet(toolSets.stdio[kind]).argv, ...argv],
        process.env,
        yaml,
      ),
      {
        toolSet: startOfSet(toolSets.stdio[kind]).toolSet,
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
    // Given nothing, the reads are hinted.
    assert.ok(
      hinted(await launched([], {}, null, 'core-ro')).includes('GetClass'),
    );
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

describe('readOnlyHint on the exporter and a Streamable HTTP request', () => {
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

  it('an exporter given nothing: its tools that only read carry it', async () => {
    const server = new McpServer({ name: 'embedder', version: '1.0.0' });
    new HandlerExporter({ systemType: 'onprem' }).registerOnServer(
      server,
      () => {
        throw new Error('no call is made');
      },
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    const tools = await listOver(clientSide);
    const names = hinted(tools);
    assert.deepEqual(names, expectedOf(tools));
    assert.ok(names.includes('GetClass'));
    assert.ok(!names.includes('UpdateClass'));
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
    const server = new TestMcpServer({
      connection: {} as never,
      systemType: 'onprem',
      handlersRegistry: new HandlerExporter({
        systemType: 'onprem',
        toolAnnotations: { readOnlyHint: ['GetClass'] },
      }).createRegistry(),
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    // The exporter's list names GetClass alone; the server's default hints
    // every tool that only reads.
    const tools = await listOver(clientSide);
    const names = hinted(tools);
    assert.ok(names.includes('GetProgram'));
    assert.deepEqual(names, expectedOf(tools));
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
    const names = hinted(tools);
    assert.ok(names.includes('RunScript'));
    assert.ok(names.includes('RunScripts'));
    assert.ok(!names.includes('StopScript'));
    assert.deepEqual(names, expectedOf(tools));
  });

  it('an exporter with read-only script runs, given []: none', async () => {
    withoutAnnotationsKey(await readOnlyRuns([]), []);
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
