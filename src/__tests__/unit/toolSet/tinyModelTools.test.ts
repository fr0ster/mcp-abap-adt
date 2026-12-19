/**
 * tiny's model tools are named from one place, the ceiling constants of lib
 * (`SCRIPT_MODEL_CEILING`, `SCRIPT_MODEL_CEILING_HTTP`): the help's TOOLS
 * line names exactly the ceiling's tools the set serves, and the image
 * checker's literal list (`scripts/ci/check-images.mjs`, `TINY_MODEL_*`,
 * which runs against images and does not import lib) equals them.
 *
 * Runs in the unit suite; it reads one file of the checkout and nothing
 * leaves the process.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { InMemoryBackgroundRuns } from '../../../../background-runs-memory/src/InMemoryBackgroundRuns';
import { StreamableHttpServer } from '../../../../server-runtime/src/http/StreamableHttpServer';
import { launcherResourceProviders } from '../../../../server-runtime/src/resourceProviders';
import { StdioServer } from '../../../../server-runtime/src/stdio/StdioServer';
import { InstanceBatch } from '../../../lib/batch/InstanceBatch';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { ResourceHandlersGroup } from '../../../lib/resources/group';
import { GUIDE_TOOL_NAMES } from '../../../lib/resources/guideTools';
import {
  registryOf,
  type ServedTransport,
  type ToolSet,
  tinyHttpReadOnlyToolSet,
  tinyHttpToolSet,
  tinyReadOnlyToolSet,
  tinyToolSet,
} from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import { clientTransport } from '../../helpers/clientTransport';
import { scriptRunsOf } from '../../helpers/listingScriptRuns';
import { repositoryRoot } from '../../helpers/repoRoot';

const REPO = repositoryRoot(__dirname);

/** The ceiling's tools a tiny set's launcher serves the model on `transport`. */
function servedModel(set: ToolSet, transport: ServedTransport): string[] {
  const names = [
    ...registryOf(set, transport, { dataTools: false }).getHandlerGroups(),
    new ResourceHandlersGroup(noConnectionContext()),
  ].flatMap((group) =>
    group.getHandlers().map((entry) => entry.toolDefinition.name),
  );
  return [...new Set(names)].sort();
}

const SETS = [
  ['tiny', tinyToolSet, 'stdio'],
  ['tiny-ro', tinyReadOnlyToolSet, 'stdio'],
  ['tiny-http', tinyHttpToolSet, 'http'],
  ['tiny-http-ro', tinyHttpReadOnlyToolSet, 'http'],
] as const;

const RUNS = 'RunScript, RunScripts, StopScript, GetScriptRun';
const RESOURCES =
  'ListResources, ReadResource, WriteResource, WriteScript, DiscardResource';

describe("tiny's help names the ceiling's tools the set serves", () => {
  it('stdio: the script runs and the resources', () => {
    for (const set of [tinyToolSet, tinyReadOnlyToolSet]) {
      assert.ok(
        set
          .toolsHelp('stdio')
          .includes(
            `the model's tools: the script runs (${RUNS}) and the resources (${RESOURCES}); --deny-actions and --allow-actions narrow them, and none adds one`,
          ),
        set.toolsHelp('stdio'),
      );
    }
  });

  it('Streamable HTTP: and the long session', () => {
    for (const set of [tinyHttpToolSet, tinyHttpReadOnlyToolSet]) {
      assert.ok(
        set
          .toolsHelp('http')
          .includes(
            `the model's tools: the script runs (${RUNS}) and the resources (${RESOURCES}), and the long session (SessionOpen, SessionClose); --deny-actions and --allow-actions narrow them, and none adds one`,
          ),
        set.toolsHelp('http'),
      );
    }
  });

  it('every name the help gives is one the set serves, and none is left out', () => {
    for (const [name, set, transport] of SETS) {
      const line = set
        .toolsHelp(transport)
        .split('\n')
        .find((text) => text.includes("the model's tools: "));
      assert.ok(line !== undefined, name);
      const named = servedModel(set, transport).filter((tool) =>
        line.includes(tool),
      );
      assert.deepEqual(named, servedModel(set, transport), name);
      assert.equal(
        servedModel(set, transport).length,
        transport === 'stdio' ? 9 : 11,
      );
    }
  });
});

/** The quoted names of `text`, in order: `'A', 'B'` → `['A', 'B']`. */
function quotedNames(text: string): string[] {
  return text
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.startsWith("'") && part.endsWith("'"))
    .map((part) => part.slice(1, -1));
}

describe("the image checker's literal tiny lists", () => {
  const source = readFileSync(
    path.join(REPO, 'scripts', 'ci', 'check-images.mjs'),
    'utf8',
  );

  it('TINY_MODEL equals what each tiny set serves, by transport', () => {
    const start = source.indexOf('const TINY_MODEL_STDIO = [');
    assert.notEqual(start, -1);
    const end = source.indexOf('];', start);
    const body = source.slice(start + 'const TINY_MODEL_STDIO = ['.length, end);
    const stdio = quotedNames(body.split('\n').join(','));
    assert.deepEqual([...stdio].sort(), servedModel(tinyToolSet, 'stdio'));
    assert.deepEqual(
      [...stdio].sort(),
      servedModel(tinyReadOnlyToolSet, 'stdio'),
    );

    const httpStart = source.indexOf('http: [...TINY_MODEL_STDIO,');
    assert.notEqual(httpStart, -1);
    const httpEnd = source.indexOf(']', httpStart + 'http: ['.length);
    const added = quotedNames(
      source.slice(httpStart + 'http: [...TINY_MODEL_STDIO,'.length, httpEnd),
    );
    const http = [...stdio, ...added].sort();
    assert.deepEqual(http, servedModel(tinyHttpToolSet, 'http'));
    assert.deepEqual(http, servedModel(tinyHttpReadOnlyToolSet, 'http'));
  });
});

/**
 * What a tiny set's server lists, started as a launcher starts it with the
 * guides on (the default) or off (`--guides=off`): the tools a client sees.
 */
async function listedWith(
  set: ToolSet,
  transport: ServedTransport,
  guides: boolean,
  standIn: AdtStandIn,
): Promise<string[]> {
  const options = {
    ...(set.backgroundRuns
      ? { backgroundRuns: new InMemoryBackgroundRuns() }
      : {}),
    ...scriptRunsOf(set),
    resourceProviders: launcherResourceProviders({ guides }),
  };
  const client = new Client({ name: 'tiny-guides', version: '1' });
  if (transport === 'stdio') {
    const server = new StdioServer(
      registryOf(set, 'stdio', { dataTools: true }),
      undefined,
      { batch: new InstanceBatch({ keepRawParts: false }), ...options },
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.start(undefined, serverSide);
    await client.connect(clientSide);
    try {
      return (await client.listTools()).tools.map((tool) => tool.name).sort();
    } finally {
      await client.close();
    }
  }
  const mcp = new StreamableHttpServer(
    registryOf(set, 'http', { dataTools: true }),
    { host: '127.0.0.1', port: 0, batch: { keepRawParts: false }, ...options },
  );
  await mcp.start();
  try {
    const port = mcp.listeningPort();
    assert.ok(port !== undefined);
    await client.connect(
      clientTransport(
        new StreamableHTTPClientTransport(
          new URL(`http://127.0.0.1:${port}/mcp/stream/http`),
          {
            requestInit: {
              headers: {
                'x-sap-url': standIn.url,
                'x-sap-client': '100',
                'x-sap-login': 'TINY_USER',
                'x-sap-password': 'tiny-password',
              },
            },
          },
        ),
      ),
    );
    try {
      return (await client.listTools()).tools.map((tool) => tool.name).sort();
    } finally {
      await client.close();
    }
  } finally {
    await mcp.stop();
  }
}

/**
 * The image checker expects of a tiny image its model and, with the guides
 * on, the image's own GUIDE_TOOL_NAMES; with MCP_GUIDES=false its model
 * alone. Here, on the sets the images serve: what the checker expects is
 * what a tiny server lists.
 */
describe('a tiny set lists its model, and the guide tools only with the guides on', () => {
  let standIn: AdtStandIn;
  let previous: string | undefined;
  before(async () => {
    previous = process.env.SAP_SYSTEM_TYPE;
    process.env.SAP_SYSTEM_TYPE = 'onprem';
    standIn = await adtStandIn();
  });
  after(async () => {
    await standIn.close();
    if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = previous;
  });

  for (const [name, set, transport] of SETS) {
    it(`${name}: guides on — the model and ${GUIDE_TOOL_NAMES.join(', ')}`, async () => {
      assert.deepEqual(
        await listedWith(set, transport, true, standIn),
        [...servedModel(set, transport), ...GUIDE_TOOL_NAMES].sort(),
      );
    });

    it(`${name}: guides off — the model alone`, async () => {
      assert.deepEqual(
        await listedWith(set, transport, false, standIn),
        servedModel(set, transport),
      );
    });
  }
});
