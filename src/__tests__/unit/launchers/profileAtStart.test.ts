/**
 * Each launcher serves one named tool profile (`--profile`, named tool
 * profiles design 2026-12-16): stdio and Streamable HTTP, each started
 * in-process, list exactly the tools the profile
 * leaves of the set — on compact `HandlerGet` with the profile's values
 * alone —, a `restrictions` deny still closes one of them (the
 * intersection, never the union), and the prompts are the profile's pages'
 * (with the operation prompts beside them under `--tool-prompts=on`, each
 * where the profile serves its tools: no write prompt under
 * `analysis`, which grants reads alone). An
 * unknown profile, a custom one named like a shipped one, and one that
 * leaves the set no tool stop the start, naming the profile. The
 * instructions name no run and no library where the model is served no
 * run tool, and under a profile they start from its index of use cases.
 *
 * The stdio launcher runs in inspection mode over an in-memory transport.
 * The HTTP launcher and the ADT stand-in listen on loopback.
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import {
  after,
  afterEach,
  before,
  beforeEach,
  describe,
  it,
  mock,
} from 'node:test';
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  CallToolResultSchema,
  ListPromptsResultSchema,
  ListToolsResultSchema,
} from '@modelcontextprotocol/sdk/types.js';
import * as z from 'zod';
import {
  profilePageUri,
  profilePromptNames,
  shippedProfiles,
} from '../../../../guides/src';
import { scriptLibraryProvider } from '../../../../script-library/src/provider';
import { readHttpConfig } from '../../../../server-runtime/src/http/config/httpParameters';
import { launch as launchHttp } from '../../../../server-runtime/src/http/launcher';
import { readCoreConfig } from '../../../../server-runtime/src/stdio/config/coreParameters';
import { launch as launchStdio } from '../../../../server-runtime/src/stdio/launcher';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import type { YamlConfig } from '../../../lib/config/yamlConfig';
import {
  compactToolSetsOf,
  coreToolSets,
  fullToolSet,
  setProviderView,
  type ToolSet,
  type ToolSets,
} from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';

const USER = 'PROFILE_USER';
const PASSWORD = 'profile-password';
const OPERATIONS = ['create', 'get', 'update', 'delete', 'activate', 'check'];

const compactToolSets = compactToolSetsOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
  run: compactRunEntries,
});

/** A family started with `--set rw`. */
interface Served {
  readonly tools: ToolSets;
  readonly rw: ToolSet;
}
const CORE: Served = { tools: coreToolSets, rw: fullToolSet };
const COMPACT: Served = { tools: compactToolSets, rw: compactToolSets.rw };
const WHOLE = '--profile=full';

let standIn: AdtStandIn;
const savedEnv = { ...process.env };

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
  mock.restoreAll();
});

const processLike = () =>
  Object.assign(new EventEmitter(), { stdin: new EventEmitter() });

/** What a started server answers: its tools (with their schemas' JSON size), prompts and instructions. */
interface Surface {
  readonly lines: readonly string[];
  readonly tools: ReadonlyArray<{
    readonly name: string;
    readonly inputSchema: unknown;
  }>;
  /** The bytes of `tools/list`'s result as JSON. */
  readonly bytes: number;
  readonly prompts: readonly string[];
  readonly instructions: string;
}

/** A start that stopped: its exit codes and stderr lines. */
interface Stopped {
  readonly exits: readonly number[];
  readonly lines: readonly string[];
}

/** stdio: the launcher over an in-memory transport. */
async function stdioStart(
  served: Served,
  argv: readonly string[],
  yaml: YamlConfig | null = null,
  inspect?: (client: Client) => Promise<void>,
): Promise<Surface | Stopped> {
  // One start per process latch: several starts in one test.
  resetProcessLatchForTests();
  const config = readCoreConfig(
    ['--system-type=onprem', '--set=rw', ...argv],
    process.env,
    yaml,
    served.tools,
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const exits: number[] = [];
  const lines: string[] = [];
  const edges = processLike();
  mock.method(process.stderr, 'write', () => true);
  await launchStdio(
    config,
    {
      toolSet: served.tools,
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
  if (exits.length > 0) return { exits, lines };
  const client = new Client({ name: 'profile', version: '1' });
  await client.connect(clientSide);
  try {
    const listed = await client.listTools();
    await inspect?.(client);
    return {
      tools: listed.tools,
      lines,
      bytes: Buffer.byteLength(JSON.stringify(listed)),
      // No prompt at all: no prompts capability, prompts/list unknown.
      prompts:
        client.getServerCapabilities()?.prompts === undefined
          ? []
          : (await client.listPrompts()).prompts.map((each) => each.name),
      instructions: client.getInstructions() ?? '',
    };
  } finally {
    await client.close().catch(() => undefined);
    edges.stdin.emit('end');
    const end = Date.now() + 10_000;
    while (exits.length === 0 && Date.now() < end) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }
}

/** One JSON-RPC call on the HTTP launcher's endpoint; its result. */
async function httpCall(
  port: number,
  method: string,
): Promise<unknown | undefined> {
  const response = await fetch(`http://127.0.0.1:${port}/mcp/stream/http`, {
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
      method,
      ...(method === 'initialize' && {
        params: {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'profile', version: '1' },
        },
      }),
    }),
  });
  const raw = await response.text();
  assert.equal(response.status, 200, raw);
  const json = raw.startsWith('{')
    ? raw
    : (raw
        .split('\n')
        .find((line) => line.startsWith('data: '))
        ?.slice('data: '.length) ?? '');
  const answer = z
    .object({ result: z.json().optional() })
    .parse(JSON.parse(json));
  return answer.result;
}

/** Streamable HTTP: the launcher on a free port. */
async function httpStart(
  served: Served,
  argv: readonly string[],
  yaml: YamlConfig | null = null,
): Promise<Surface | Stopped> {
  const config = readHttpConfig(
    [
      '--system-type=onprem',
      '--set=rw',
      '--host=127.0.0.1',
      '--port=0',
      ...argv,
    ],
    process.env,
    yaml,
    served.tools,
  );
  const exits: number[] = [];
  const lines: string[] = [];
  const server = await launchHttp(
    config,
    {
      toolSet: served.tools,
      program: 'mcp-abap-adt-http',
      version: '0.0.0-test',
      packageName: '@mcp-abap-adt/http',
    },
    {
      stderr: (line) => lines.push(line),
      exit: (code) => exits.push(code),
      processLike: processLike(),
    },
  );
  if (server === undefined) return { exits, lines };
  const port = server.listeningPort();
  assert.ok(port !== undefined, 'the server listens on no port');
  try {
    const listed = ListToolsResultSchema.parse(
      await httpCall(port, 'tools/list'),
    );
    const initialized = z
      .object({ instructions: z.string().optional() })
      .parse(await httpCall(port, 'initialize'));
    return {
      tools: listed.tools,
      lines,
      bytes: Buffer.byteLength(JSON.stringify(listed)),
      // No prompt at all: prompts/list answers an error, no result.
      prompts: await httpCall(port, 'prompts/list').then((result) =>
        result === undefined
          ? []
          : ListPromptsResultSchema.parse(result).prompts.map(
              (each) => each.name,
            ),
      ),
      instructions: initialized.instructions ?? '',
    };
  } finally {
    await server.stop();
  }
}

function surface(start: Surface | Stopped): Surface {
  if ('exits' in start) {
    assert.fail(`the start stopped: ${start.exits} ${start.lines.join('\n')}`);
  }
  return start;
}

function stopped(start: Surface | Stopped): Stopped {
  assert.ok('exits' in start, 'the start went on');
  assert.deepEqual(start.exits, [1]);
  return start;
}

/** The tool names of `grants` (`Tool` of `Tool.value`). */
const toolsOf = (grants: readonly string[]): Set<string> =>
  new Set(
    grants.map((grant) =>
      grant.includes('.') ? grant.slice(0, grant.indexOf('.')) : grant,
    ),
  );

/** The shipped profile `name` on `set`, as a launcher on `transport` derives it. */
function shipped(
  { rw }: Served,
  name: string,
  transport: 'stdio' | 'http' = 'stdio',
) {
  const profile = shippedProfiles(
    setProviderView(
      rw,
      transport,
      { dataTools: false },
      {
        resourceTools: true,
        scriptRuns: true,
        sessionKeys: 16,
        nestingDepth: 1,
        systemType: 'onprem',
      },
    ),
    scriptLibraryProvider(),
  ).get(name);
  assert.ok(profile !== undefined, name);
  return profile;
}

/** The `object_type` values a listed tool's schema offers. */
function objectTypes(schema: unknown): string[] {
  const parsed = z
    .object({
      properties: z.object({
        object_type: z.object({ enum: z.array(z.string()) }),
      }),
    })
    .safeParse(schema);
  return parsed.success ? parsed.data.properties.object_type.enum : [];
}

const ANALYSIS = 'analysis';
const SUPPORT = 'support';
const DEVELOPMENT = 'development';

it('the stdio analysis profile serves the dynamic search fallback when RunScript is denied', async () => {
  const profiled = surface(
    await stdioStart(
      CORE,
      ['--profile=analysis', '--deny-actions=RunScript'],
      null,
      async (client) => {
        const page = CallToolResultSchema.parse(
          await client.callTool({
            name: 'ReadGuide',
            arguments: {
              uri: 'mcp-abap://guide/usecase/analytics/change-impact',
            },
          }),
        );
        assert.equal(page.isError === true, false, JSON.stringify(page));
        const content = page.content.find((part) => part.type === 'text');
        assert.ok(content !== undefined);
        const { text } = z
          .object({ text: z.string() })
          .parse(JSON.parse(content.text));
        assert.ok(!text.includes('in one script'), text);
        assert.ok(
          text
            .split('\n')
            .some(
              (line) =>
                line.includes(
                  "Search the object's own packages only for the name",
                ) && line.includes('`SearchSource`'),
            ),
          text,
        );
      },
    ),
  );
  const names = profiled.tools.map((tool) => tool.name);
  assert.ok(names.includes('SearchSource'), names.join(', '));
  assert.equal(names.includes('RunScript'), false);
});

for (const [label, start] of [
  ['stdio', stdioStart],
  ['Streamable HTTP', httpStart],
] as const) {
  describe(`the ${label} launcher with --profile`, () => {
    if (label === 'Streamable HTTP') {
      before(async () => {
        standIn = await adtStandIn();
      });
      after(async () => {
        await standIn?.close();
      });
    }

    it('core: lists exactly the tools the profile leaves, far fewer', async () => {
      const whole = surface(await start(CORE, [WHOLE]));
      const profiled = surface(await start(CORE, [`--profile=${ANALYSIS}`]));
      const allowed = toolsOf(
        shipped(CORE, ANALYSIS, label === 'stdio' ? 'stdio' : 'http').allow,
      );
      // RunScripts takes RunScript's verdict. UseProfile is served beside every profile.
      allowed.add('RunScripts');
      allowed.add('UseProfile');
      const names = profiled.tools.map((tool) => tool.name);
      for (const name of names) assert.ok(allowed.has(name), name);
      for (const name of ['GetProgram', 'GetInclude', 'RunScript']) {
        assert.ok(names.includes(name), name);
      }
      assert.equal(names.includes('CreateServiceBinding'), false);
      assert.ok(
        names.length * 2 < whole.tools.length,
        `${names.length} of ${whole.tools.length}`,
      );
    });

    it('core: a restrictions deny still closes a profile tool (intersection)', async () => {
      const profiled = surface(
        await start(CORE, [
          `--profile=${ANALYSIS}`,
          '--deny-actions=GetProgram',
        ]),
      );
      const names = profiled.tools.map((tool) => tool.name);
      assert.equal(names.includes('GetProgram'), false);
      assert.ok(names.includes('GetInclude'));
    });

    it('core: a restrictions allow-list beside the profile serves only what both allow', async () => {
      const profiled = surface(
        await start(CORE, [
          `--profile=${ANALYSIS}`,
          '--allow-actions=GetProgram,CreateServiceBinding,ReadResource',
        ]),
      );
      // UseProfile beside them: the start's own profile is the one it takes.
      assert.deepEqual(profiled.tools.map((tool) => tool.name).sort(), [
        'GetProgram',
        'ReadResource',
        'UseProfile',
      ]);
    });

    it('compact: HandlerGet offers only the profile’s values', async () => {
      const profiled = surface(await start(COMPACT, [`--profile=${ANALYSIS}`]));
      const get = profiled.tools.find((tool) => tool.name === 'HandlerGet');
      assert.ok(get !== undefined);
      assert.ok(
        profiled.tools.some((tool) => tool.name === 'HandlerScriptRun'),
      );
      const expected = shipped(COMPACT, ANALYSIS)
        .allow.filter((grant) => grant.startsWith('HandlerGet.'))
        .map((grant) => grant.slice('HandlerGet.'.length))
        .sort();
      assert.deepEqual(objectTypes(get.inputSchema).sort(), expected);
      assert.ok(objectTypes(get.inputSchema).includes('PROGRAM'));
      assert.ok(objectTypes(get.inputSchema).includes('CLASS'));
      assert.ok(
        !objectTypes(get.inputSchema).includes('BEHAVIOR_IMPLEMENTATION'),
      );
    });

    it('compact: a restrictions deny of one value narrows the profile’s values further', async () => {
      const profiled = surface(
        await start(COMPACT, [
          `--profile=${ANALYSIS}`,
          '--deny-actions=HandlerGet.INCLUDE',
        ]),
      );
      const get = profiled.tools.find((tool) => tool.name === 'HandlerGet');
      assert.ok(get !== undefined);
      const types = objectTypes(get.inputSchema);
      assert.ok(types.includes('PROGRAM'), types.join());
      assert.equal(types.includes('INCLUDE'), false, types.join());
      assert.ok(types.includes('CLASS'), types.join());
    });

    it("lists the profile's pages' prompts alone, the operation prompts with --tool-prompts=on, each where the profile serves its tools", async () => {
      const profiled = surface(await start(CORE, [`--profile=${ANALYSIS}`]));
      assert.deepEqual(
        [...profiled.prompts].sort(),
        [...profilePromptNames(ANALYSIS), 'choose-profile'].sort(),
      );
      assert.ok(profiled.prompts.includes('analytics-change-impact-script'));
      const withOperations = surface(
        await start(CORE, [`--profile=${ANALYSIS}`, '--tool-prompts=on']),
      );
      assert.deepEqual(
        withOperations.prompts.filter((name) => OPERATIONS.includes(name)),
        // `analysis` checks a saved change's syntax, and writes nothing.
        ['get', 'check'],
      );
      assert.equal(
        withOperations.prompts.includes('development-run-code'),
        false,
      );
      const writing = surface(
        await start(CORE, [`--profile=${DEVELOPMENT}`, '--tool-prompts=on']),
      );
      assert.deepEqual(
        writing.prompts.filter((name) => OPERATIONS.includes(name)),
        ['create', 'get', 'update', 'activate', 'check'],
      );
    });

    it('core: development profiles keep the session and store tools', async () => {
      const profiled = surface(await start(CORE, [`--profile=${DEVELOPMENT}`]));
      const names = profiled.tools.map((tool) => tool.name);
      for (const name of ['WriteScript', 'WriteResource', 'DiscardResource']) {
        assert.ok(names.includes(name), name);
      }
      if (label !== 'stdio') {
        assert.ok(names.includes('SessionOpen'));
        assert.ok(names.includes('SessionClose'));
      }
    });

    it('refuses a use case or a workaround as a profile, naming those there are', async () => {
      for (const name of [
        'workaround/class-enhancement',
        'analytics/understand-development',
        'analytics',
      ]) {
        const refused = stopped(await start(CORE, [`--profile=${name}`]));
        assert.ok(
          refused.lines.some((line) =>
            line.includes(
              `Tool profile "${name}": no such profile: tiny, full, analysis, development, support, or one of`,
            ),
          ),
          refused.lines.join('\n'),
        );
      }
    });

    it('refuses an unknown profile, naming it', async () => {
      const refused = stopped(await start(CORE, ['--profile=nothing']));
      assert.ok(
        refused.lines.some((line) =>
          line.includes('Tool profile "nothing": no such profile'),
        ),
        refused.lines.join('\n'),
      );
    });

    it('refuses a custom profile named like a shipped one', async () => {
      const refused = stopped(
        await start(CORE, [], {
          profiles: { [ANALYSIS]: { 'allow-actions': ['GetProgram'] } },
        }),
      );
      assert.ok(
        refused.lines.some((line) =>
          line.includes(`Tool profile "${ANALYSIS}": the config file`),
        ),
        refused.lines.join('\n'),
      );
    });

    it('refuses a profile that leaves the set no tool', async () => {
      const refused = stopped(
        await start(CORE, ['--profile=none'], {
          profiles: { none: { 'allow-actions': ['NoSuchTool'] } },
        }),
      );
      assert.ok(
        refused.lines.some((line) =>
          line.includes('Tool profile "none": it leaves this tool set no tool'),
        ),
        refused.lines.join('\n'),
      );
    });

    it('serves a custom profile of the config file', async () => {
      const profiled = surface(
        await start(CORE, ['--profile=reads'], {
          profiles: {
            reads: { 'allow-actions': ['GetProgram', 'ReadResource'] },
          },
        }),
      );
      // UseProfile beside them: the start's own profile is the one it takes.
      assert.deepEqual(profiled.tools.map((tool) => tool.name).sort(), [
        'GetProgram',
        'ReadResource',
        'UseProfile',
      ]);
      assert.deepEqual(profiled.prompts, ['choose-profile']);
    });

    it('instructions: no run and no library where RunScript is denied', async () => {
      const denied = surface(
        await start(CORE, [WHOLE, '--deny-actions=RunScript']),
      );
      assert.equal(denied.instructions.includes('RunScript'), false);
      assert.equal(denied.instructions.includes('mcp-abap://library'), false);
      assert.equal(denied.instructions.includes('guide/scripts'), false);
      const served = surface(await start(CORE, [WHOLE]));
      assert.ok(served.instructions.includes('RunScript'));
      assert.ok(served.instructions.includes('mcp-abap://library/analytics'));
    });

    it("instructions: under a profile, start from the profile's index of use cases", async () => {
      const profiled = surface(await start(CORE, [`--profile=${ANALYSIS}`]));
      assert.ok(
        profiled.instructions.includes(
          `read ${profilePageUri(ANALYSIS)} with ReadResource — the use cases this server's tools were chosen for, one line each —, then the page nearest the task,`,
        ),
        profiled.instructions,
      );
      assert.equal(
        profiled.instructions.includes('usecase/analytics/change-impact'),
        false,
      );
    });

    it('instructions: the reader left is named, and no page where the index cannot be read', async () => {
      const uri = profilePageUri(ANALYSIS);
      const startLine = async (argv: readonly string[]) =>
        surface(await start(CORE, [`--profile=${ANALYSIS}`, ...argv]))
          .instructions.split('\n')
          .find((line) => line.includes("Know an object's structure"));
      const readGuide = await startLine(['--deny-actions=ReadResource']);
      assert.ok(readGuide !== undefined);
      assert.ok(readGuide.includes(`read ${uri} with ReadGuide —`), readGuide);
      assert.equal(readGuide.includes('ReadResource'), false, readGuide);
      // ReadGuide reads guides alone.
      assert.equal(readGuide.includes('mcp-abap://library'), false, readGuide);
      for (const argv of [
        // No tool reads it.
        ['--deny-actions=ReadResource,ReadGuide'],
        // It is read, but none of its pages is served.
        ['--allow-actions=ReadResource,ReadGuide,WriteResource'],
      ]) {
        const closed = await startLine(argv);
        assert.ok(closed !== undefined, argv.join());
        assert.equal(closed.includes('mcp-abap://'), false, closed);
        assert.equal(closed.includes('ReadResource'), false, closed);
        assert.equal(closed.includes('ReadGuide'), false, closed);
      }
    });

    it('reports tools/list bytes per profile (measured)', async (t) => {
      for (const [kind, set] of [
        ['core', CORE],
        ['compact', COMPACT],
      ] as const) {
        const sizes: string[] = [];
        for (const profile of ['full', 'tiny', ANALYSIS, SUPPORT]) {
          const each = surface(await start(set, [`--profile=${profile}`]));
          sizes.push(
            `${profile}: ${each.tools.length} tools, ${each.bytes} bytes`,
          );
        }
        t.diagnostic(`${label} ${kind} ${sizes.join('; ')}`);
      }
    });
  });
}
