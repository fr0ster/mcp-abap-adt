/**
 * Core's `tools/list`, frozen (scope rule D10 of the compact regroup).
 *
 * The compact set is regrouped from 55 tools to 14; core must not move by one
 * byte. This records, for each core profile × set (`ro`, `rw`) × system kind
 * (`onprem`, `cloud`) × transport (`stdio`, `http`), the exact `tools/list` —
 * the ordered tool names and a sha256 of each tool's description, input
 * schema and annotations, each as `tools/list` serialises it — in
 * `tests/fixtures/tools/core-tools-list/`, and compares every start with it.
 * A difference names the first tool and field that changed.
 *
 * `WRITE_CORE_TOOLS_LIST=1` records the fixtures (and the compact baseline
 * sizes in `tests/fixtures/tools/compact-sizes-before.json`, a reference for the
 * end of the regroup); refused under CI. Starts use a deferred logon against the
 * local ADT stand-in: nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { readHttpConfig } from '../../../../server-runtime/src/http/config/httpParameters';
import { launch as launchHttp } from '../../../../server-runtime/src/http/launcher';
import { readCoreConfig } from '../../../../server-runtime/src/stdio/config/coreParameters';
import { launch as launchStdio } from '../../../../server-runtime/src/stdio/launcher';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import {
  compactToolSetsOf,
  coreToolSets,
  type ToolSets,
} from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import { clientTransport } from '../../helpers/clientTransport';
import { repositoryRoot } from '../../helpers/repoRoot';

const PROFILES = ['full', 'tiny', 'analysis', 'development', 'support'];
const SETS = ['ro', 'rw'] as const;
const KINDS = ['onprem', 'cloud'] as const;
const TRANSPORTS = ['stdio', 'http'] as const;
type Transport = (typeof TRANSPORTS)[number];

const compactSets = compactToolSetsOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
  run: compactRunEntries,
});

const FIXTURES = path.join(
  repositoryRoot(__dirname),
  'tests',
  'fixtures',
  'tools',
);
const DIRECTORY = path.join(FIXTURES, 'core-tools-list');
const SIZES = path.join(FIXTURES, 'compact-sizes-before.json');
const writing = process.env.WRITE_CORE_TOOLS_LIST === '1';

/** What a tool is frozen as: the four fields a client reads. */
interface Frozen {
  readonly name: string;
  readonly description: string | undefined;
  readonly inputSchema: unknown;
  readonly annotations: unknown;
}

// ---------------------------------------------------------------- starting --

let standIn: AdtStandIn;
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
});
afterEach(() => {
  process.env = { ...savedEnv };
});

const processLike = () =>
  Object.assign(new EventEmitter(), { stdin: new EventEmitter() });

interface Started {
  readonly client: Client | undefined;
  readonly stderr: readonly string[];
  stop(): Promise<void>;
}

async function startStdio(
  tools: ToolSets,
  argv: readonly string[],
): Promise<Started> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const exits: number[] = [];
  const stderr: string[] = [];
  let ended: () => void = () => undefined;
  const end = new Promise<void>((resolve) => {
    ended = resolve;
  });
  const edges = processLike();
  await launchStdio(
    readCoreConfig(argv, process.env, null, tools),
    { toolSet: tools, program: 'p', version: '0.0.0', packageName: 'p' },
    {
      browserStrategy: () => {
        throw new Error('no login in this test');
      },
      stderr: (line) => stderr.push(line),
      exit: (code) => {
        exits.push(code);
        ended();
      },
      processLike: edges,
      platform: 'linux',
      transport: serverSide,
    },
  );
  if (exits.length > 0) {
    return { client: undefined, stderr, stop: async () => undefined };
  }
  const client = new Client({ name: 'frozen', version: '1' });
  await client.connect(clientSide);
  return {
    client,
    stderr,
    stop: async () => {
      await client.close();
      edges.stdin.emit('end');
      await end;
    },
  };
}

async function startHttp(
  tools: ToolSets,
  argv: readonly string[],
): Promise<Started> {
  const stderr: string[] = [];
  const server = await launchHttp(
    readHttpConfig(
      ['--host=127.0.0.1', '--port=0', ...argv],
      process.env,
      null,
      tools,
    ),
    { toolSet: tools, program: 'p', version: '0.0.0', packageName: 'p' },
    {
      stderr: (line) => stderr.push(line),
      exit: () => undefined,
      processLike: processLike(),
    },
  );
  if (server === undefined) {
    return { client: undefined, stderr, stop: async () => undefined };
  }
  const client = new Client({ name: 'frozen', version: '1' });
  await client.connect(
    clientTransport(
      new StreamableHTTPClientTransport(
        new URL(`http://127.0.0.1:${server.listeningPort()}/mcp/stream/http`),
        {
          requestInit: {
            headers: {
              'x-sap-url': standIn.url,
              'x-sap-client': '100',
              'x-sap-login': 'SET_USER',
              'x-sap-password': 'set-password',
            },
          },
        },
      ),
    ),
  );
  return {
    client,
    stderr,
    stop: async () => {
      await client.close();
      await server.stop();
    },
  };
}

/** The tools one start lists, as they are frozen. */
async function listed(
  tools: ToolSets,
  transport: Transport,
  kind: string,
  set: string,
  profile: string,
): Promise<readonly Frozen[]> {
  resetProcessLatchForTests();
  const argv = [
    `--system-type=${kind}`,
    `--set=${set}`,
    `--profile=${profile}`,
  ];
  const started =
    transport === 'stdio'
      ? await startStdio(tools, argv)
      : await startHttp(tools, argv);
  try {
    assert.ok(started.client !== undefined, started.stderr.join('\n'));
    const { tools: found } = await started.client.listTools();
    return found.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
      annotations: tool.annotations,
    }));
  } finally {
    await started.stop();
  }
}

// -------------------------------------------------------------- comparing --

const FIELDS = ['description', 'inputSchema', 'annotations'] as const;

/** What is recorded of one start: the ordered names, and a digest per field of each tool. */
interface Digested {
  readonly tools: readonly string[];
  readonly digests: {
    readonly [name: string]: { readonly [field: string]: string };
  };
}

const digest = (value: unknown): string =>
  createHash('sha256')
    .update(JSON.stringify(value) ?? 'undefined')
    .digest('hex');

function recordOf(tools: readonly Frozen[]): Digested {
  const digests: { [name: string]: { [field: string]: string } } = {};
  for (const tool of tools) {
    digests[tool.name] = Object.fromEntries(
      FIELDS.map((field) => [field, digest(tool[field])]),
    );
  }
  return { tools: tools.map((tool) => tool.name), digests };
}

/** The first difference between two records, naming tool and field; `undefined`: none. */
function firstDifference(now: Digested, was: Digested): string | undefined {
  if (new Set(now.tools).size !== now.tools.length) {
    return 'a tool name is listed twice';
  }
  for (const name of was.tools) {
    if (!now.tools.includes(name)) return `tool ${name} is no longer listed`;
  }
  for (const name of now.tools) {
    if (!was.tools.includes(name)) return `tool ${name} is newly listed`;
  }
  for (let at = 0; at < was.tools.length; at++) {
    if (now.tools[at] !== was.tools[at]) {
      return `order: position ${at} is ${now.tools[at]}, was ${was.tools[at]}`;
    }
  }
  assert.deepEqual(now.tools, was.tools);
  for (const name of was.tools) {
    for (const field of FIELDS) {
      if (now.digests[name]?.[field] !== was.digests[name]?.[field]) {
        return `tool ${name}: field ${field} differs`;
      }
    }
  }
  return undefined;
}

const fileOf = (
  profile: string,
  set: string,
  kind: string,
  transport: string,
): string =>
  path.join(DIRECTORY, `${profile}-${set}-${kind}-${transport}.json`);

describe('core tools/list is frozen (profile × set × kind × transport)', () => {
  for (const profile of PROFILES) {
    for (const set of SETS) {
      for (const kind of KINDS) {
        for (const transport of TRANSPORTS) {
          const where = `${profile} ${set} ${kind} ${transport}`;
          it(`${where} lists what was recorded`, async () => {
            const now = await listed(
              coreToolSets,
              transport,
              kind,
              set,
              profile,
            );
            assert.ok(
              now.length > 0,
              'a start that lists nothing proves nothing',
            );
            const file = fileOf(profile, set, kind, transport);
            if (writing) {
              assert.equal(process.env.CI, undefined, 'refused under CI');
              fs.mkdirSync(DIRECTORY, { recursive: true });
              fs.writeFileSync(
                file,
                `${JSON.stringify(recordOf(now), undefined, 1)}\n`,
              );
              return;
            }
            const was: Digested = JSON.parse(fs.readFileSync(file, 'utf8'));
            assert.ok(
              was.tools.length > 0,
              `${where}: the fixture lists no tool`,
            );
            assert.equal(
              firstDifference(recordOf(now), was),
              undefined,
              `${where}: core's tools/list moved`,
            );
          });
        }
      }
    }
  }

  // A write-only step: registered only when recording, so no run can pass it vacuously.
  if (writing)
    it('records the compact baseline sizes (reference only)', async () => {
      assert.equal(process.env.CI, undefined, 'refused under CI');
      const sizes: Record<string, number> = {};
      for (const profile of PROFILES) {
        for (const set of SETS) {
          for (const kind of KINDS) {
            const now = await listed(compactSets, 'stdio', kind, set, profile);
            sizes[`${profile} ${set} ${kind}`] = now.reduce(
              (sum, tool) =>
                sum +
                Buffer.byteLength(tool.name) +
                Buffer.byteLength(tool.description ?? '') +
                Buffer.byteLength(JSON.stringify(tool.inputSchema)),
              0,
            );
          }
        }
      }
      fs.writeFileSync(SIZES, `${JSON.stringify(sizes, undefined, 2)}\n`);
    });
});
