/**
 * `UseProfile` (owner-approved design 2026-12-16): every launcher serves it
 * beside the session and store tools on every set — core and compact, `ro`
 * and `rw`, on stdio and on Streamable HTTP — under every profile but
 * `full`, with the `choose-profile` prompt beside it. A start that names no
 * profile is `tiny`. A switch serves exactly what a start
 * with `--profile <name>` serves (the tools with their narrowed schemas,
 * the guide tools' view, the page's prompts), sends one
 * `notifications/tools/list_changed` (and one `prompts/list_changed` when
 * the prompts changed), and never serves more than the restrictions allow
 * (the set kept); `--profile` is only where the model
 * starts, never a bound (owner, 2026-12-16). On stdio it is the instance's;
 * on Streamable HTTP the long session's, by its `state_handle`, checked as
 * every handle is. On the 2026-07-28 era the change goes on the client's
 * `subscriptions/listen` stream, and the switch's answer waits for the
 * client's re-list or its next request, whichever comes first; with no
 * listen it is answered at once. A script never reaches `UseProfile` and
 * keeps the launch's view.
 *
 * Runs in the unit suite: the launchers in-process (stdio over an in-memory
 * transport, Streamable HTTP on 127.0.0.1:0) beside the ADT stand-in;
 * nothing leaves the machine.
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
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  type JSONRPCMessage,
  ListPromptsResultSchema,
  ListToolsResultSchema,
  PromptListChangedNotificationSchema,
  ToolListChangedNotificationSchema,
} from '@modelcontextprotocol/sdk/types.js';
import * as z from 'zod';
import {
  guidesProvider,
  profilePageUri,
  profilePromptNames,
  profilePurpose,
} from '../../../../guides/src';
import { readHttpConfig } from '../../../../server-runtime/src/http/config/httpParameters';
import { launch as launchHttp } from '../../../../server-runtime/src/http/launcher';
import { launcherStart } from '../../../../server-runtime/src/profiles';
import {
  RawClient,
  resultOf,
} from '../../../../server-runtime/src/protocol/__tests__/rawClient';
import { readCoreConfig } from '../../../../server-runtime/src/stdio/config/coreParameters';
import { launch as launchStdio } from '../../../../server-runtime/src/stdio/launcher';
import { StdioServer } from '../../../../server-runtime/src/stdio/StdioServer';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import {
  CHOOSE_PROFILE,
  chooseProfileText,
  notReloadedWords,
  switchFailedWords,
  switchNeedsLongSessionWords,
  USE_PROFILE,
  useProfileDescription,
} from '../../../lib/access/profileSwitch';
import { toolProfileOf } from '../../../lib/access/toolProfile';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import type { YamlConfig } from '../../../lib/config/yamlConfig';
import { STATE_UNAVAILABLE_WORDS } from '../../../lib/state/InstanceState';
import {
  compactToolSetsOf,
  coreToolSets,
  fullToolSet,
  registryOf,
  type ToolSetName,
  type ToolSets,
} from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';

const USER = 'SWITCH_USER';
const PASSWORD = 'switch-password';
/** A big profile. */
const BIG = 'analysis';
/** A small profile. */
const SMALL = 'support';
/** A tool of the big profile and not of the small one. */
const ONLY_BIG = 'GetTable';
const SUBSCRIPTION_ID = 'io.modelcontextprotocol/subscriptionId';
const MODERN_META = {
  _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' },
};

const compactToolSets = compactToolSetsOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
  run: compactRunEntries,
});

/** A family started with one `--set`. */
interface Served {
  readonly tools: ToolSets;
  readonly set: ToolSetName;
}
const CORE: Served = { tools: coreToolSets, set: 'rw' };
const CORE_RO: Served = { tools: coreToolSets, set: 'ro' };
const COMPACT: Served = { tools: compactToolSets, set: 'rw' };
const COMPACT_RO: Served = { tools: compactToolSets, set: 'ro' };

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
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'switch-')));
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
  mock.method(console, 'error', () => {});
  mock.method(process.stderr, 'write', () => true);
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
  process.env = { ...savedEnv };
  mock.restoreAll();
});

const processLike = () =>
  Object.assign(new EventEmitter(), { stdin: new EventEmitter() });

/** Waits until `done` holds, a turn at a time (the test's own bound). */
async function until(done: () => boolean, what: string): Promise<void> {
  const end = Date.now() + 10_000;
  while (!done()) {
    if (Date.now() > end) assert.fail(`never: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

/** A few event-loop turns: whatever is in flight has arrived. */
const turns = async (count = 20) => {
  for (let i = 0; i < count; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
};

// ---------------------------------------------------------------- stdio --

/** The stdio launcher of `set` started on an in-memory pair: the client's side, and its end. */
async function launchedStdio(
  served: Served,
  argv: readonly string[],
  yaml: YamlConfig | null = null,
) {
  resetProcessLatchForTests();
  const config = readCoreConfig(
    [
      `--env-path=${envFile}`,
      `--auth-broker-path=${fs.mkdtempSync(path.join(root, 'broker-'))}`,
      '--system-type=onprem',
      `--set=${served.set}`,
      ...argv,
    ],
    process.env,
    yaml,
    served.tools,
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const exits: number[] = [];
  const edges = processLike();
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
      stderr: () => undefined,
      exit: (code) => exits.push(code),
      processLike: edges,
      platform: 'linux',
      transport: serverSide,
    },
  );
  assert.deepEqual(exits, [], 'the start stopped');
  return {
    clientSide,
    end: async () => {
      edges.stdin.emit('end');
      await until(() => exits.length > 0, 'the process ended');
    },
  };
}

/** A started stdio server's client, its notification counts, and its stop. */
interface StdioStarted {
  readonly client: Client;
  readonly toolChanges: () => number;
  readonly promptChanges: () => number;
  stop(): Promise<void>;
}

async function stdioStart(
  served: Served,
  argv: readonly string[] = [],
  yaml: YamlConfig | null = null,
): Promise<StdioStarted> {
  const { clientSide, end } = await launchedStdio(served, argv, yaml);
  const client = new Client({ name: 'use-profile', version: '1' });
  let tools = 0;
  let prompts = 0;
  client.setNotificationHandler(ToolListChangedNotificationSchema, () => {
    tools += 1;
  });
  client.setNotificationHandler(PromptListChangedNotificationSchema, () => {
    prompts += 1;
  });
  await client.connect(clientSide);
  return {
    client,
    toolChanges: () => tools,
    promptChanges: () => prompts,
    stop: async () => {
      await client.close().catch(() => undefined);
      await end();
    },
  };
}

/** A listed tool as compared between two servers: name, description, schema. */
interface Listed {
  readonly name: string;
  readonly description?: string | undefined;
  readonly inputSchema: unknown;
}

const byName = (tools: readonly Listed[]): Listed[] =>
  [...tools]
    .map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

/**
 * The tools that read a script's view too, which a switch leaves as the
 * launch gave it (design §1): the guide tools (a script-only tool's card,
 * the library's pages) and the run tools (their library section). Their
 * names follow the switch; their text is the launch's.
 */
const READS_SCRIPT_VIEW = new Set([
  'FindTool',
  'FindGuide',
  'ReadGuide',
  'RunScript',
  'RunScripts',
  'HandlerScriptRun',
  'HandlerScriptRuns',
]);

/**
 * What a switch serves as a start with that profile serves it: every tool
 * by name, and every one but `UseProfile` (whose enum names the start's
 * offer) and those reading a script's view whole.
 */
function sameAsStart(switched: readonly Listed[], started: readonly Listed[]) {
  const names = (tools: readonly Listed[]) =>
    byName(tools)
      .map((tool) => tool.name)
      .filter((name) => name !== USE_PROFILE);
  assert.deepEqual(names(switched), names(started));
  const whole = (tools: readonly Listed[]) =>
    byName(tools).filter(
      (tool) => tool.name !== USE_PROFILE && !READS_SCRIPT_VIEW.has(tool.name),
    );
  assert.deepEqual(whole(switched), whole(started));
}

const SwitchAnswer = z.object({
  profile: z.string(),
  tools: z.array(z.string()),
  start_here: z.string().optional(),
  if_not_offered: z.string(),
});

/** The first text of a tool answer. */
function textOf(answer: unknown): string {
  const parsed = z
    .object({
      content: z.array(z.object({ type: z.literal('text'), text: z.string() })),
    })
    .parse(answer);
  const first = parsed.content[0];
  assert.ok(first !== undefined, 'no text');
  return first.text;
}

/** `UseProfile { name }` on a stdio client: the switch's answer. */
async function useProfile(client: Client, name: string) {
  const answer = await client.callTool({
    name: USE_PROFILE,
    arguments: { name },
  });
  assert.notEqual(answer.isError, true, textOf(answer));
  const parsed = SwitchAnswer.parse(JSON.parse(textOf(answer)));
  assert.equal(parsed.profile, name);
  assert.ok(parsed.if_not_offered.includes(`--profile ${name}`));
  return parsed;
}

/** The names `UseProfile` takes, from its listed schema. */
function offered(tools: readonly Listed[]): string[] {
  const tool = tools.find((each) => each.name === USE_PROFILE);
  assert.ok(tool !== undefined, 'UseProfile is not listed');
  return z
    .object({
      properties: z.object({ name: z.object({ enum: z.array(z.string()) }) }),
    })
    .parse(tool.inputSchema).properties.name.enum;
}

const promptNames = async (client: Client): Promise<string[]> =>
  (await client.listPrompts()).prompts.map((prompt) => prompt.name).sort();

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

const STDIO_SETS: ReadonlyArray<readonly [string, Served]> = [
  ['core', CORE],
  ['core, ro', CORE_RO],
  ['compact', COMPACT],
  ['compact, ro', COMPACT_RO],
];

describe('UseProfile on every stdio set', () => {
  for (const [label, set] of STDIO_SETS) {
    it(`${label}: served with choose-profile; a switch serves what --profile serves, one list_changed`, async () => {
      const server = await stdioStart(set);
      try {
        const atStart = (await server.client.listTools()).tools;
        const names = offered(atStart);
        assert.ok(names.includes(BIG), names.join());
        assert.ok((await promptNames(server.client)).includes(CHOOSE_PROFILE));
        for (const target of [BIG, SMALL].filter((name) =>
          names.includes(name),
        )) {
          const before = byName((await server.client.listTools()).tools);
          const changes = server.toolChanges();
          const answer = await useProfile(server.client, target);
          await server.client.ping();
          const now = (await server.client.listTools()).tools;
          assert.deepEqual(
            [...answer.tools].sort(),
            now.map((tool) => tool.name).sort(),
          );
          // One notification where the list changed, none where it did not.
          const changed =
            JSON.stringify(byName(now)) !== JSON.stringify(before);
          assert.equal(server.toolChanges() - changes, changed ? 1 : 0);
          // What a start with that profile serves, tool for tool.
          const profiled = await stdioStart(set, [`--profile=${target}`]);
          try {
            sameAsStart(now, (await profiled.client.listTools()).tools);
            assert.deepEqual(
              await promptNames(server.client),
              await promptNames(profiled.client),
            );
          } finally {
            await profiled.stop();
          }
        }
      } finally {
        await server.stop();
      }
    });
  }
});

describe('UseProfile on stdio (core)', () => {
  it('switches down and up, one list_changed each; a switched-off tool is refused', async () => {
    const server = await stdioStart(CORE, [`--profile=${BIG}`]);
    try {
      const whole = (await server.client.listTools()).tools.map((t) => t.name);
      assert.ok(whole.includes(ONLY_BIG));
      const small = await useProfile(server.client, SMALL);
      await server.client.ping();
      assert.equal(server.toolChanges(), 1);
      assert.ok(!small.tools.includes(ONLY_BIG));
      assert.ok(small.tools.length < whole.length);
      const refused = await server.client.callTool({
        name: ONLY_BIG,
        arguments: { program_name: 'ZANY' },
      });
      assert.equal(refused.isError, true);
      const big = await useProfile(server.client, BIG);
      await server.client.ping();
      assert.equal(server.toolChanges(), 2);
      assert.ok(big.tools.includes(ONLY_BIG));
      assert.deepEqual(
        [...big.tools].sort(),
        (await server.client.listTools()).tools.map((t) => t.name).sort(),
      );
    } finally {
      await server.stop();
    }
  });

  it('the answer names the script route where the run tool is served, and FindTool', async () => {
    const server = await stdioStart(CORE);
    try {
      const answer = await useProfile(server.client, SMALL);
      assert.equal(
        answer.if_not_offered,
        `If these tools are not among your tools, your client did not reload its tool list: call them inside a script with mcp.call (RunScript: a script reaches every tool this server was started with, whatever the profile), or start the server with --profile ${SMALL}. FindTool follows the switch: use it to see the tools served now.`,
      );
      assert.ok(
        (await chooseProfile(server.client)).includes('mcp.call (RunScript'),
      );
    } finally {
      await server.stop();
    }
  });

  it('without the run tool the answer names --profile alone, never a script', async () => {
    const server = await stdioStart(CORE, [
      '--deny-actions=RunScript,RunScripts',
    ]);
    try {
      const answer = await useProfile(server.client, SMALL);
      assert.equal(answer.tools.includes('RunScript'), false);
      assert.equal(
        answer.if_not_offered,
        `If these tools are not among your tools, your client did not reload its tool list: start the server with --profile ${SMALL}. FindTool follows the switch: use it to see the tools served now.`,
      );
      const text = await chooseProfile(server.client);
      assert.equal(text.includes('mcp.call'), false, text);
      assert.ok(text.includes('start the server with --profile <name>.'));
    } finally {
      await server.stop();
    }
  });

  it('the answer names the index page of the profile’s use cases, which the model can read', async () => {
    const server = await stdioStart(CORE);
    try {
      for (const name of ['analysis', 'development', 'support']) {
        const uri = profilePageUri(name);
        assert.ok(uri !== undefined, name);
        const answer = await useProfile(server.client, name);
        assert.equal(
          answer.start_here,
          `Read ${uri} with ReadGuide: the use cases of this profile, one line each. Then read the page nearest the task and follow its steps.`,
        );
        const page = await server.client.callTool({
          name: 'ReadGuide',
          arguments: { uri },
        });
        assert.notEqual(page.isError, true, textOf(page));
      }
      assert.equal(
        (await useProfile(server.client, 'tiny')).start_here,
        undefined,
      );
    } finally {
      await server.stop();
    }
  });

  it('the answer names the tool left to read the page, and no page where the guides are off', async () => {
    const reading = await stdioStart(CORE, ['--deny-actions=ReadGuide']);
    try {
      const answer = await useProfile(reading.client, SMALL);
      assert.ok(answer.start_here?.includes('with ReadResource:'));
    } finally {
      await reading.stop();
    }
    for (const argv of [
      ['--guides=off'],
      ['--deny-actions=ReadGuide,ReadResource'],
    ]) {
      const server = await stdioStart(CORE, argv);
      try {
        const answer = await useProfile(server.client, SMALL);
        assert.equal(answer.start_here, undefined, argv.join());
      } finally {
        await server.stop();
      }
    }
  });

  it('a switch to the profile served now sends nothing', async () => {
    const server = await stdioStart(CORE, [`--profile=${SMALL}`]);
    try {
      await useProfile(server.client, SMALL);
      await server.client.ping();
      assert.equal(server.toolChanges(), 0);
      assert.equal(server.promptChanges(), 0);
    } finally {
      await server.stop();
    }
  });

  it('the prompts follow: one prompts/list_changed, the pages’ prompts and choose-profile', async () => {
    const server = await stdioStart(CORE);
    try {
      await useProfile(server.client, BIG);
      await server.client.ping();
      assert.equal(server.promptChanges(), 1);
      assert.deepEqual(
        await promptNames(server.client),
        [...profilePromptNames(BIG), CHOOSE_PROFILE].sort(),
      );
      await useProfile(server.client, BIG);
      await server.client.ping();
      assert.equal(server.promptChanges(), 1);
    } finally {
      await server.stop();
    }
  });

  it('the guide tools follow the view: a tool switched off is found as a script’s', async () => {
    const server = await stdioStart(CORE, [`--profile=${BIG}`]);
    const card = async () => {
      const answer = await server.client.callTool({
        name: 'FindTool',
        arguments: { query: ONLY_BIG },
      });
      const found = z
        .object({
          matches: z.array(
            z.object({ name: z.string(), call: z.string().optional() }),
          ),
        })
        .parse(answer.structuredContent ?? JSON.parse(textOf(answer)))
        .matches.find((each) => each.name === ONLY_BIG);
      assert.ok(found !== undefined, 'not found');
      return found;
    };
    try {
      assert.equal((await card()).call, undefined, 'the model’s own tool');
      await useProfile(server.client, SMALL);
      assert.ok((await card()).call !== undefined, 'a script’s call');
    } finally {
      await server.stop();
    }
  });

  it('the start profile is no bound: started small, it switches up to a bigger profile', async () => {
    const server = await stdioStart(CORE, [`--profile=${SMALL}`]);
    try {
      const atStart = (await server.client.listTools()).tools;
      assert.equal(
        atStart.some((tool) => tool.name === ONLY_BIG),
        false,
        'the start serves the small profile',
      );
      const names = offered(atStart);
      assert.ok(names.includes(SMALL));
      assert.ok(names.includes(BIG), names.join());
      const big = await useProfile(server.client, BIG);
      await server.client.ping();
      assert.equal(server.toolChanges(), 1);
      assert.ok(big.tools.includes(ONLY_BIG));
      const now = (await server.client.listTools()).tools;
      assert.ok(now.some((tool) => tool.name === ONLY_BIG));
      // What a start with the bigger profile serves, tool for tool.
      const profiled = await stdioStart(CORE, [`--profile=${BIG}`]);
      try {
        sameAsStart(now, (await profiled.client.listTools()).tools);
      } finally {
        await profiled.stop();
      }
    } finally {
      await server.stop();
    }
  });

  it('the restrictions bound a switch up from a start profile: a denied tool stays closed', async () => {
    const server = await stdioStart(CORE, [
      `--deny-actions=${ONLY_BIG}`,
      `--profile=${SMALL}`,
    ]);
    try {
      const names = offered((await server.client.listTools()).tools);
      assert.ok(names.includes(SMALL));
      const big = await useProfile(server.client, BIG);
      assert.equal(big.tools.includes(ONLY_BIG), false);
    } finally {
      await server.stop();
    }
  });

  it('never serves more than the start: a denied tool stays closed', async () => {
    const server = await stdioStart(CORE, [`--deny-actions=${ONLY_BIG}`]);
    try {
      const big = await useProfile(server.client, BIG);
      assert.equal(big.tools.includes(ONLY_BIG), false);
      assert.equal(
        (await server.client.listTools()).tools.some(
          (tool) => tool.name === ONLY_BIG,
        ),
        false,
      );
    } finally {
      await server.stop();
    }
  });

  it('compact: the narrowed values follow the switch, schema and validation', async () => {
    const server = await stdioStart(COMPACT, ['--profile=reads'], {
      profiles: { reads: { 'allow-actions': ['HandlerGet'] } },
    });
    const handlerGet = async () => {
      const tool = (await server.client.listTools()).tools.find(
        (each) => each.name === 'HandlerGet',
      );
      assert.ok(tool !== undefined);
      return objectTypes(tool.inputSchema);
    };
    try {
      const whole = await handlerGet();
      assert.ok(whole.includes('BEHAVIOR_IMPLEMENTATION'));
      await useProfile(server.client, BIG);
      const big = await handlerGet();
      assert.ok(big.includes('PROGRAM'), big.join());
      assert.ok(big.includes('CLASS'), big.join());
      assert.ok(!big.includes('BEHAVIOR_IMPLEMENTATION'), big.join());
      const refused = await server.client.callTool({
        name: 'HandlerGet',
        arguments: {
          object_type: 'BEHAVIOR_IMPLEMENTATION',
          object_name: 'ZBP_DEMO',
        },
      });
      assert.equal(refused.isError, true);
      assert.ok(
        textOf(refused).includes('object_type'),
        'refused by its schema',
      );
    } finally {
      await server.stop();
    }
  });
});

describe('UseProfile names only what is served', () => {
  it('its description names choose-profile only where that prompt is served', async () => {
    const withPrompt = useProfileDescription([SMALL, BIG], true, false);
    const without = useProfileDescription([SMALL, BIG], false, false);
    // stdio: nothing of Streamable HTTP in it.
    assert.equal(withPrompt.includes('Streamable HTTP'), false);
    // Streamable HTTP: the client's list stays; the answer names the
    // routes, the description none (it outlives every switch).
    const http = useProfileDescription([SMALL, BIG], true, true);
    assert.ok(
      http.includes(
        "On Streamable HTTP the switch belongs to a long session and your client's own tool list stays as it was at the start; the answer says how to reach the switched tools.",
      ),
    );
    // Owner, 2026-12-16: the user's named profile first, else agree one.
    for (const text of [withPrompt, without, http]) {
      assert.ok(text.includes('Switch to the profile the user named.'), text);
      assert.ok(
        text.includes(
          'When the user has yet to name one, agree one with the user first',
        ),
        text,
      );
    }
    assert.ok(
      withPrompt.includes(
        'When the user has yet to name one, agree one with the user first (the choose-profile prompt).',
      ),
    );
    assert.equal(without.includes('choose-profile'), false);
    assert.equal(withPrompt.includes('Agree the profile'), false);
    assert.ok(without.includes(`Profiles: ${SMALL}, ${BIG}.`));
    // A binary serves the prompt: its listed description names it.
    const server = await stdioStart(CORE);
    try {
      const tool = (await server.client.listTools()).tools.find(
        (each) => each.name === USE_PROFILE,
      );
      assert.ok(tool?.description?.includes('(the choose-profile prompt)'));
      // stdio's text names nothing of Streamable HTTP.
      assert.equal(tool?.description?.includes('Streamable HTTP'), false);
      assert.equal(
        (await chooseProfile(server.client)).includes('Streamable HTTP'),
        false,
      );
    } finally {
      await server.stop();
    }
  });
});

/** Tool names a description built once must never name: the routes a switch may remove. */
const SWITCHABLE_ROUTES = [
  'mcp.call',
  'RunScript',
  'RunScripts',
  'HandlerScriptRun',
  'HandlerScriptRuns',
  'FindTool',
];

describe('the UseProfile description names no route a switch removes', () => {
  // Every shipped profile has a script route; a custom one need not.
  const NO_RUN = 'reads';
  const CONFIG = {
    profiles: { [NO_RUN]: { 'allow-actions': ['GetProgram'] } },
  };

  it('stdio: after a switch to a profile with no run tool', async () => {
    const server = await stdioStart(CORE, [], CONFIG);
    try {
      const answer = await useProfile(server.client, NO_RUN);
      assert.deepEqual(
        answer.tools.filter((tool) => tool.startsWith('RunScript')),
        [],
      );
      const tool = (await server.client.listTools()).tools.find(
        (each) => each.name === USE_PROFILE,
      );
      assert.ok(tool?.description !== undefined);
      for (const route of SWITCHABLE_ROUTES) {
        assert.equal(tool.description.includes(route), false, route);
      }
    } finally {
      await server.stop();
    }
  });

  it('Streamable HTTP: started with no profile, switched to one with no run tool, listed with the header', async () => {
    const server = await httpStart(CORE, [], CONFIG);
    try {
      const a = await openSession(server.url);
      const answer = SwitchAnswer.parse(
        JSON.parse(
          textOf(
            await httpCall(server.url, USE_PROFILE, {
              name: NO_RUN,
              state_handle: a,
            }),
          ),
        ),
      );
      assert.deepEqual(
        answer.tools.filter((tool) => tool.startsWith('RunScript')),
        [],
      );
      // The answer, computed at the switch, names no script route.
      assert.equal(answer.if_not_offered.includes('mcp.call'), false);
      const tool = (await httpTools(server.url, a)).find(
        (each) => each.name === USE_PROFILE,
      );
      const description = tool?.description;
      assert.ok(description !== undefined);
      assert.ok(description.includes('On Streamable HTTP'));
      for (const route of SWITCHABLE_ROUTES) {
        assert.equal(description.includes(route), false, route);
      }
    } finally {
      await server.stop();
    }
  });
});

/** The switch of a start of the core set `rw` that names no profile. */
function coreSwitch() {
  const start = launcherStart(
    {},
    fullToolSet,
    'stdio',
    { dataTools: false },
    {
      resourceTools: true,
      scriptRuns: true,
      sessionKeys: 16,
      nestingDepth: 1,
      systemType: 'onprem',
    },
    undefined,
  );
  assert.ok(!('refusal' in start));
  assert.ok(start.profileSwitch !== undefined);
  return start.profileSwitch;
}

describe('a profile decides the model’s list alone (owner, 2026-12-16)', () => {
  /** What the model lists and what a script's `mcp.call` resolves against, on a stdio server of `registry`. */
  async function lists(
    registry: ReturnType<typeof registryOf>,
    switchTo?: string,
  ): Promise<{ model: string[]; script: Set<string> }> {
    resetProcessLatchForTests();
    const profileSwitch = switchTo === undefined ? undefined : coreSwitch();
    const server = new StdioServer(registry, undefined, {
      systemType: 'onprem',
      protocol: 'legacy',
      ...(profileSwitch === undefined ? {} : { profileSwitch }),
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.start(undefined, serverSide);
    try {
      if (switchTo !== undefined) {
        assert.ok(Array.isArray(server.useProfile(switchTo)));
      }
      // The maps are private: read here only to prove what a script's
      // `mcp.call` resolves against.
      const maps = server as unknown as {
        scriptSiteTools: Map<string, unknown> | undefined;
        siteTools: Map<string, unknown>;
      };
      return {
        model: [...maps.siteTools.keys()],
        script: new Set((maps.scriptSiteTools ?? maps.siteTools).keys()),
      };
    } finally {
      await server.close();
      await clientSide.close();
    }
  }

  const narrow = toolProfileOf(
    'narrow',
    { allow: ['GetProgram', 'RunScript', 'ReadResource', 'ListResources'] },
    'test profile',
  );

  it('a start with --profile: the model lists the profile, a script reaches a tool outside it', async () => {
    const start = await lists(
      registryOf(fullToolSet, 'stdio', { dataTools: false }, [], undefined, {
        profile: narrow,
      }),
    );
    assert.ok(start.model.includes('GetProgram'), start.model.join());
    assert.equal(start.model.includes('GetClass'), false);
    assert.ok(start.script.has('GetClass'));
    assert.ok(start.script.has('CreateTransport'));
  });

  it('after UseProfile: the same — the model lists the profile, a script reaches a tool outside it', async () => {
    const switched = await lists(
      registryOf(fullToolSet, 'stdio', { dataTools: false }),
      SMALL,
    );
    assert.equal(switched.model.includes(ONLY_BIG), false);
    assert.ok(switched.script.has(ONLY_BIG));
    assert.ok(switched.script.has('CreateTransport'));
  });

  it('the restrictions still deny both: a denied tool is neither the model’s nor a script’s, under a profile', async () => {
    const denied = [
      parseDeniedEntry('GetClass', 'test'),
      parseDeniedEntry('GetProgram', 'test'),
    ];
    const start = await lists(
      registryOf(
        fullToolSet,
        'stdio',
        { dataTools: false },
        denied,
        undefined,
        {
          profile: narrow,
        },
      ),
    );
    assert.equal(start.model.includes('GetProgram'), false);
    assert.equal(start.script.has('GetClass'), false);
    assert.equal(start.script.has('GetProgram'), false);
    assert.ok(start.script.has('CreateTransport'));
    const switched = await lists(
      registryOf(fullToolSet, 'stdio', { dataTools: false }, denied),
      SMALL,
    );
    assert.equal(switched.script.has('GetClass'), false);
    assert.ok(switched.script.has('CreateTransport'));
  });
});

describe('a script never reaches UseProfile', () => {
  it('the script map holds no UseProfile, and a switch leaves it as the launch gave it', async () => {
    resetProcessLatchForTests();
    const profileSwitch = coreSwitch();
    const server = new StdioServer(
      registryOf(fullToolSet, 'stdio', { dataTools: false }),
      undefined,
      { systemType: 'onprem', protocol: 'legacy', profileSwitch },
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.start(undefined, serverSide);
    // The maps are private: read here only to prove what a script's
    // `mcp.call` resolves against (the run's snapshot copies this map).
    const maps = server as unknown as {
      scriptSiteTools: Map<string, unknown> | undefined;
      siteTools: Map<string, unknown>;
    };
    const scriptMap = () => maps.scriptSiteTools ?? maps.siteTools;
    const before = new Map(scriptMap());
    assert.equal(before.has(USE_PROFILE), false);
    assert.ok(before.has(ONLY_BIG));
    assert.ok(Array.isArray(server.useProfile(SMALL)));
    assert.equal(maps.siteTools.has(USE_PROFILE), false);
    const afterSwitch = scriptMap();
    assert.deepEqual([...afterSwitch.keys()], [...before.keys()]);
    for (const [name, site] of before) {
      assert.equal(afterSwitch.get(name), site, name);
    }
    await server.close();
    await clientSide.close();
  });
});

/** The profile names a prompt text lists, in order: each line `- \`name\` …`. */
function listedProfiles(text: string): string[] {
  const names: string[] = [];
  for (const line of text.split('\n')) {
    if (!line.startsWith('- `')) continue;
    const end = line.indexOf('`', 3);
    if (end > 3) names.push(line.slice(3, end));
  }
  return names;
}

/** The text of `choose-profile` on `client`. */
async function chooseProfile(client: Client): Promise<string> {
  const answer = await client.getPrompt({ name: CHOOSE_PROFILE });
  return z
    .object({
      content: z.object({ type: z.literal('text'), text: z.string() }),
    })
    .parse(answer.messages[0]).content.text;
}

describe('choose-profile', () => {
  it('renders exactly the profiles given, grouped, with both branches, "something else" and the wait', () => {
    const text = chooseProfileText(
      {
        names: [
          'analysis',
          'mine',
          'support',
          'tiny',
          'team/reads',
          'by the work/x',
          'any task, by scripts/y',
        ],
        initial: 'analysis',
        purpose: (name) =>
          name === 'analysis'
            ? 'Understand code.'
            : name === 'mine'
              ? undefined
              : `purpose of ${name}`,
        page: (name) =>
          name === 'analysis' || name === 'support'
            ? `mcp-abap://guide/usecase/${name}`
            : undefined,
      },
      { runTool: 'RunScript', findTool: true, longSession: false },
    );
    assert.deepEqual(listedProfiles(text), [
      'analysis',
      'support',
      'mine',
      'team/reads',
      'by the work/x',
      'any task, by scripts/y',
      'tiny',
    ]);
    const lines = text.split('\n');
    for (const group of [
      'by the work:',
      'any task, by scripts:',
      "this server's configuration:",
    ]) {
      assert.equal(lines.filter((line) => line === group).length, 1, group);
    }
    /** The names listed under `heading`. */
    const under = (heading: string): string[] => {
      const from = lines.indexOf(heading) + 1;
      return listedProfiles(
        lines.slice(from, lines.indexOf('', from)).join('\n'),
      );
    };
    // What a profile is decides its section, whatever its name says.
    assert.deepEqual(under('by the work:'), ['analysis', 'support']);
    assert.deepEqual(under('any task, by scripts:'), ['tiny']);
    assert.deepEqual(under("this server's configuration:"), [
      'mine',
      'team/reads',
      'by the work/x',
      'any task, by scripts/y',
    ]);
    assert.ok(lines.includes('- `analysis` — Understand code.'));
    assert.ok(text.includes('served at the start: `analysis`'));
    assert.ok(text.includes('ask which of these fits their work'));
    assert.ok(text.includes('the one or two profiles that fit it best'));
    assert.ok(text.includes("something else — describe it, or let's discuss"));
    assert.ok(text.includes('Call UseProfile only after the user has chosen'));
    assert.ok(
      text.includes(
        'call them inside a script with mcp.call (RunScript: a script reaches every tool this server was started with, whatever the profile), or start the server with --profile <name>.',
      ),
      text,
    );
  });

  it("takes no argument and lists exactly what UseProfile takes, with the pages' purposes", async () => {
    const server = await stdioStart(CORE);
    try {
      const prompt = (await server.client.listPrompts()).prompts.find(
        (each) => each.name === CHOOSE_PROFILE,
      );
      assert.ok(prompt !== undefined);
      assert.equal(prompt.arguments?.length ?? 0, 0);
      const names = offered((await server.client.listTools()).tools);
      const text = await chooseProfile(server.client);
      assert.deepEqual(listedProfiles(text).sort(), [...names].sort());
      assert.ok(text.includes(`- \`${BIG}\` — ${profilePurpose(BIG)}`), text);
    } finally {
      await server.stop();
    }
  });

  it('a start profile does not narrow the offer: the same profiles as a start without one', async () => {
    const server = await stdioStart(CORE, [`--profile=${SMALL}`]);
    const whole = await stdioStart(CORE);
    try {
      const listed = listedProfiles(await chooseProfile(server.client));
      assert.ok(listed.includes(SMALL));
      assert.ok(listed.includes(BIG));
      assert.deepEqual(
        [...listed].sort(),
        offered((await server.client.listTools()).tools).sort(),
      );
      assert.deepEqual(
        [...listed].sort(),
        listedProfiles(await chooseProfile(whole.client)).sort(),
      );
    } finally {
      await server.stop();
      await whole.stop();
    }
  });
});

// ------------------------------------------------ stdio, 2026-07-28 era --

/** A raw client on a stdio launcher of the core set, the era not yet pinned. */
async function rawStdio(argv: readonly string[] = []) {
  const { clientSide, end } = await launchedStdio(CORE, argv);
  const raw = new RawClient(clientSide);
  await raw.start();
  return { raw, end };
}

/** A raw client pinned to the modern era (its first request, id 1: server/discover). */
async function modernStdio(argv: readonly string[] = []) {
  const started = await rawStdio(argv);
  await started.raw.request('server/discover', MODERN_META);
  return started;
}

const methodsOf = (raw: RawClient, method: string): JSONRPCMessage[] =>
  raw.received.filter((m) => 'method' in m && m.method === method);

const answered = (raw: RawClient, id: number): boolean =>
  raw.received.some((m) => !('method' in m) && m.id === id);

/** The position of the answer to `id` among what `raw` received. */
const answerAt = (raw: RawClient, id: number): number =>
  raw.received.findIndex((m) => !('method' in m) && m.id === id);

describe('UseProfile on the 2026-07-28 era (stdio)', () => {
  it('server/discover states listChanged, delivered on the listen', async () => {
    const { raw, end } = await rawStdio();
    try {
      const discovered = resultOf(
        await raw.request('server/discover', MODERN_META),
      );
      const capabilities = z
        .object({
          tools: z.object({ listChanged: z.literal(true) }),
          prompts: z.object({ listChanged: z.literal(true) }),
        })
        .safeParse(discovered.capabilities);
      assert.ok(capabilities.success, JSON.stringify(discovered));
    } finally {
      await end();
    }
  });

  it('one list_changed on the listen, stamped; the answer after the re-list', async () => {
    const { raw, end } = await modernStdio();
    try {
      // id 2: the listen, open while the connection lives.
      void raw.request('subscriptions/listen', {
        ...MODERN_META,
        notifications: { toolsListChanged: true, promptsListChanged: true },
      });
      const switched = raw.request('tools/call', {
        ...MODERN_META,
        name: USE_PROFILE,
        arguments: { name: BIG },
      });
      await until(
        () => methodsOf(raw, 'notifications/tools/list_changed').length > 0,
        'list_changed',
      );
      await turns();
      const [changed, ...more] = methodsOf(
        raw,
        'notifications/tools/list_changed',
      );
      assert.deepEqual(more, [], 'one list_changed per switch');
      assert.ok(changed !== undefined && 'params' in changed);
      assert.equal(changed.params?._meta?.[SUBSCRIPTION_ID], 2);
      assert.equal(
        methodsOf(raw, 'notifications/prompts/list_changed').length,
        1,
      );
      assert.equal(answered(raw, 3), false, 'answered before the re-list');
      const relisted = await raw.request('tools/list', MODERN_META);
      const names = z
        .object({ tools: z.array(z.object({ name: z.string() })) })
        .parse(resultOf(relisted))
        .tools.map((tool) => tool.name);
      assert.ok(names.includes(ONLY_BIG));
      await switched;
      assert.ok(answerAt(raw, 4) < answerAt(raw, 3), 're-list answered first');
    } finally {
      await end();
    }
  });

  it('another request releases the held answer, before it is served', async () => {
    const { raw, end } = await modernStdio();
    try {
      void raw.request('subscriptions/listen', {
        ...MODERN_META,
        notifications: { toolsListChanged: true },
      });
      const switched = raw.request('tools/call', {
        ...MODERN_META,
        name: USE_PROFILE,
        arguments: { name: SMALL },
      });
      await until(
        () => methodsOf(raw, 'notifications/tools/list_changed').length > 0,
        'list_changed',
      );
      await turns();
      assert.equal(answered(raw, 3), false);
      await raw.request('prompts/list', MODERN_META);
      await switched;
      assert.ok(answerAt(raw, 3) < answerAt(raw, 4), 'released first');
    } finally {
      await end();
    }
  });

  it('a cancelled held answer is never sent', async () => {
    const { raw, end } = await modernStdio();
    try {
      void raw.request('subscriptions/listen', {
        ...MODERN_META,
        notifications: { toolsListChanged: true },
      });
      void raw.request('tools/call', {
        ...MODERN_META,
        name: USE_PROFILE,
        arguments: { name: SMALL },
      });
      await until(
        () => methodsOf(raw, 'notifications/tools/list_changed').length > 0,
        'list_changed',
      );
      await turns();
      await raw.notify('notifications/cancelled', { requestId: 3 });
      await raw.request('tools/list', MODERN_META);
      await turns();
      assert.equal(answered(raw, 3), false);
    } finally {
      await end();
    }
  });

  it('without a listen the answer comes at once, and nothing is notified', async () => {
    const { raw, end } = await modernStdio();
    try {
      const answer = await raw.request('tools/call', {
        ...MODERN_META,
        name: USE_PROFILE,
        arguments: { name: SMALL },
      });
      assert.notEqual(resultOf(answer).isError, true);
      assert.deepEqual(methodsOf(raw, 'notifications/tools/list_changed'), []);
    } finally {
      await end();
    }
  });
});

// ----------------------------------------------------- Streamable HTTP --

interface HttpStarted {
  readonly url: string;
  stop(): Promise<void>;
}

async function httpStart(
  served: Served,
  argv: readonly string[] = [],
  yaml: YamlConfig | null = null,
): Promise<HttpStarted> {
  resetProcessLatchForTests();
  const config = readHttpConfig(
    [
      '--system-type=onprem',
      `--set=${served.set}`,
      '--host=127.0.0.1',
      '--port=0',
      ...argv,
    ],
    process.env,
    yaml,
    served.tools,
  );
  const exits: number[] = [];
  const server = await launchHttp(
    config,
    {
      toolSet: served.tools,
      program: 'mcp-abap-adt-http',
      version: '0.0.0-test',
      packageName: '@mcp-abap-adt/http',
    },
    {
      stderr: () => undefined,
      exit: (code) => exits.push(code),
      processLike: processLike(),
    },
  );
  assert.ok(server !== undefined, `the start stopped: ${exits}`);
  const port = server.listeningPort();
  assert.ok(port !== undefined);
  return {
    url: `http://127.0.0.1:${port}/mcp/stream/http`,
    stop: () => server.stop(),
  };
}

const sapHeaders = (): Record<string, string> => ({
  'x-sap-url': standIn.url,
  'x-sap-client': '100',
  'x-sap-login': USER,
  'x-sap-password': PASSWORD,
});

let nextId = 1;

const JsonObject = z.record(z.string(), z.unknown());

/** One JSON-RPC request POSTed: its JSON answer. */
async function posted(
  url: string,
  method: string,
  params: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...sapHeaders(),
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, params }),
  });
  const text = await response.text();
  assert.equal(response.status, 200, text);
  return JsonObject.parse(JSON.parse(text));
}

const resultIn = (answer: Record<string, unknown>) =>
  JsonObject.parse(answer.result);

const handleHeader = (handle?: string): Record<string, string> =>
  handle === undefined ? {} : { 'x-mcp-state-handle': handle };

const httpTools = async (url: string, handle?: string) =>
  ListToolsResultSchema.parse(
    resultIn(await posted(url, 'tools/list', {}, handleHeader(handle))),
  ).tools;

const httpPrompts = async (url: string, handle?: string) =>
  ListPromptsResultSchema.parse(
    resultIn(await posted(url, 'prompts/list', {}, handleHeader(handle))),
  )
    .prompts.map((prompt) => prompt.name)
    .sort();

/** A tools/call on HTTP: its answer's result. */
const httpCall = async (
  url: string,
  name: string,
  args: Record<string, unknown>,
  headers: Record<string, string> = {},
) =>
  resultIn(await posted(url, 'tools/call', { name, arguments: args }, headers));

/** A long session opened: its state_handle. */
async function openSession(url: string): Promise<string> {
  const tools = (await httpTools(url)).map((tool) => tool.name);
  const opened = tools.includes('SessionOpen')
    ? await httpCall(url, 'SessionOpen', {})
    : await httpCall(url, 'HandlerSession', { action: 'open' });
  return z
    .object({ state_handle: z.string() })
    .parse(JSON.parse(textOf(opened))).state_handle;
}

const HTTP_SETS: ReadonlyArray<readonly [string, Served]> = [
  ['http', CORE],
  ['http, ro', CORE_RO],
  ['compact-http', COMPACT],
  ['compact-http, ro', COMPACT_RO],
];

describe('UseProfile on every Streamable HTTP set: the long session’s', () => {
  for (const [label, set] of HTTP_SETS) {
    it(`${label}: needs a long session; switches its own; another session and no handle keep the start’s`, async () => {
      const server = await httpStart(set);
      try {
        const atStart = await httpTools(server.url);
        assert.ok(offered(atStart).includes(BIG));
        assert.ok((await httpPrompts(server.url)).includes(CHOOSE_PROFILE));
        // Outside a long session: the answer says what it needs.
        const outside = await httpCall(server.url, USE_PROFILE, { name: BIG });
        assert.equal(outside.isError, true);
        // Naming only the opening tool this set serves.
        const listed = atStart.map((tool) => tool.name);
        const opener = listed.includes('SessionOpen')
          ? 'SessionOpen'
          : 'HandlerSession';
        assert.ok(listed.includes(opener));
        assert.equal(textOf(outside), switchNeedsLongSessionWords(opener));
        const other =
          opener === 'SessionOpen' ? 'HandlerSession' : 'SessionOpen';
        assert.equal(textOf(outside).includes(other), false);
        const names = offered(atStart);
        const target = names.includes(SMALL) ? SMALL : BIG;
        const a = await openSession(server.url);
        const b = await openSession(server.url);
        const switched = await httpCall(server.url, USE_PROFILE, {
          name: target,
          state_handle: a,
        });
        assert.notEqual(switched.isError, true, textOf(switched));
        const answer = SwitchAnswer.parse(JSON.parse(textOf(switched)));
        const inA = await httpTools(server.url, a);
        const switchedNames = inA.map((tool) => tool.name);
        assert.ok(
          answer.start_here?.startsWith(`Read ${profilePageUri(target)} with `),
          answer.start_here,
        );
        // On HTTP the words say the client's own list stays the start's;
        // the script route only where the switched profile serves a run tool.
        const runTool = switchedNames.includes('RunScript')
          ? 'RunScript'
          : switchedNames.includes('HandlerScriptRun')
            ? 'HandlerScriptRun'
            : undefined;
        assert.equal(
          answer.if_not_offered,
          notReloadedWords(target, {
            runTool,
            findTool: switchedNames.includes('FindTool'),
            longSession: true,
          }),
        );
        assert.ok(
          answer.if_not_offered.startsWith(
            "On Streamable HTTP your client's own tool list stays as it was at the start",
          ),
        );
        assert.equal(
          answer.if_not_offered.includes('mcp.call'),
          runTool !== undefined,
        );
        const useProfileTool = atStart.find(
          (tool) => tool.name === USE_PROFILE,
        );
        assert.ok(useProfileTool?.description?.includes('On Streamable HTTP'));
        const choose = z
          .object({
            messages: z.array(
              z.object({ content: z.object({ text: z.string() }) }),
            ),
          })
          .parse(
            resultIn(
              await posted(server.url, 'prompts/get', {
                name: CHOOSE_PROFILE,
              }),
            ),
          ).messages[0]?.content.text;
        assert.ok(
          choose?.includes(
            "On Streamable HTTP your client's own tool list stays as it was at the start",
          ),
          choose,
        );
        assert.deepEqual([...answer.tools].sort(), switchedNames.sort());
        // What a start with that profile serves, tool for tool.
        const profiled = await httpStart(set, [`--profile=${target}`]);
        try {
          sameAsStart(inA, await httpTools(profiled.url));
          assert.deepEqual(
            await httpPrompts(server.url, a),
            await httpPrompts(profiled.url),
          );
        } finally {
          await profiled.stop();
        }
        // Session B and a request without a handle: the start's.
        assert.deepEqual(
          byName(await httpTools(server.url, b)),
          byName(atStart),
        );
        assert.deepEqual(byName(await httpTools(server.url)), byName(atStart));
      } finally {
        await server.stop();
      }
    });
  }

  it('a handle not this long session’s, or unknown, is not available, alike', async () => {
    const server = await httpStart(CORE, [`--profile=${BIG}`]);
    try {
      const a = await openSession(server.url);
      const b = await openSession(server.url);
      // Routed to A by the header, the argument names B: not A's caller.
      const foreign = await httpCall(
        server.url,
        USE_PROFILE,
        { name: SMALL, state_handle: b },
        handleHeader(a),
      );
      assert.equal(foreign.isError, true);
      assert.equal(textOf(foreign), STATE_UNAVAILABLE_WORDS);
      const unknown = await httpCall(server.url, USE_PROFILE, {
        name: SMALL,
        state_handle: 'no-such-handle',
      });
      assert.equal(unknown.isError, true);
      assert.equal(textOf(unknown), STATE_UNAVAILABLE_WORDS);
      // Neither switched anything.
      for (const handle of [a, b]) {
        assert.ok(
          (await httpTools(server.url, handle)).some(
            (tool) => tool.name === ONLY_BIG,
          ),
        );
      }
    } finally {
      await server.stop();
    }
  });
});

// ---------------------------------- Streamable HTTP, 2026-07-28 era --

const modernHeaders = (method: string, name?: string) => ({
  'mcp-protocol-version': '2026-07-28',
  'mcp-method': method,
  ...(name !== undefined && { 'mcp-name': name }),
});

/** A modern POST: its id, and the response's text once it ends. */
function modernPost(
  url: string,
  method: string,
  params: Record<string, unknown>,
  headers: Record<string, string>,
  name?: string,
): { readonly id: number; readonly text: Promise<string> } {
  const id = nextId++;
  const text = fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...sapHeaders(),
      ...modernHeaders(method, name),
      ...headers,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id,
      method,
      params: { ...params, ...MODERN_META },
    }),
  }).then((response) => response.text());
  return { id, text };
}

/** A modern POST's answer: its JSON. */
const answerOf = async (post: { readonly text: Promise<string> }) =>
  JsonObject.parse(JSON.parse(await post.text));

/** A listen stream: every SSE message so far, and whether it ended. */
function listen(
  url: string,
  headers: Record<string, string>,
  notifications: Record<string, boolean>,
) {
  const controller = new AbortController();
  const messages: Array<Record<string, unknown>> = [];
  let ended = false;
  const id = nextId++;
  const reading = (async () => {
    const response = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...sapHeaders(),
        ...modernHeaders('subscriptions/listen'),
        ...headers,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id,
        method: 'subscriptions/listen',
        params: { notifications, ...MODERN_META },
      }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'text/event-stream');
    const body = response.body;
    assert.ok(body !== null);
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffered = '';
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffered += decoder.decode(chunk.value, { stream: true });
      let at = buffered.indexOf('\n\n');
      while (at >= 0) {
        const frame = buffered.slice(0, at);
        buffered = buffered.slice(at + 2);
        for (const line of frame.split('\n')) {
          if (line.startsWith('data: ')) {
            messages.push(
              JsonObject.parse(JSON.parse(line.slice('data: '.length))),
            );
          }
        }
        at = buffered.indexOf('\n\n');
      }
    }
    ended = true;
  })().catch(() => {
    ended = true;
  });
  return {
    id,
    messages,
    ended: () => ended,
    reading,
    close: () => controller.abort(),
  };
}

const listChanges = (messages: ReadonlyArray<Record<string, unknown>>) =>
  messages.filter(
    (message) => message.method === 'notifications/tools/list_changed',
  );

describe('UseProfile on the 2026-07-28 era (Streamable HTTP)', () => {
  it('discover states listChanged where UseProfile is served', async () => {
    const server = await httpStart(CORE);
    try {
      const result = resultIn(
        await answerOf(modernPost(server.url, 'server/discover', {}, {})),
      );
      assert.equal(
        z
          .object({ tools: z.object({ listChanged: z.boolean() }) })
          .parse(result.capabilities).tools.listChanged,
        true,
      );
    } finally {
      await server.stop();
    }
  });

  it('a listen of the long session gets one list_changed; the answer waits for its re-list', async () => {
    const server = await httpStart(CORE);
    try {
      const a = await openSession(server.url);
      const stream = listen(server.url, handleHeader(a), {
        toolsListChanged: true,
      });
      await until(() => stream.messages.length > 0, 'the acknowledgment');
      assert.deepEqual(stream.messages[0], {
        jsonrpc: '2.0',
        method: 'notifications/subscriptions/acknowledged',
        params: {
          notifications: { toolsListChanged: true },
          _meta: { [SUBSCRIPTION_ID]: stream.id },
        },
      });
      let switchedText: string | undefined;
      const switched = modernPost(
        server.url,
        'tools/call',
        { name: USE_PROFILE, arguments: { name: SMALL, state_handle: a } },
        {},
        USE_PROFILE,
      );
      void switched.text.then((text) => {
        switchedText = text;
      });
      await until(
        () => listChanges(stream.messages).length > 0,
        'list_changed on the listen',
      );
      await turns(50);
      assert.equal(switchedText, undefined, 'answered before the re-list');
      const names = ListToolsResultSchema.parse(
        resultIn(
          await answerOf(
            modernPost(server.url, 'tools/list', {}, handleHeader(a)),
          ),
        ),
      ).tools.map((tool) => tool.name);
      assert.equal(names.includes(ONLY_BIG), false);
      assert.notEqual(resultIn(await answerOf(switched)).isError, true);
      assert.deepEqual(listChanges(stream.messages), [
        {
          jsonrpc: '2.0',
          method: 'notifications/tools/list_changed',
          params: { _meta: { [SUBSCRIPTION_ID]: stream.id } },
        },
      ]);
      stream.close();
      await stream.reading;
    } finally {
      await server.stop();
    }
  });

  it('another request of the long session releases the held answer', async () => {
    const server = await httpStart(CORE);
    try {
      const a = await openSession(server.url);
      const stream = listen(server.url, handleHeader(a), {
        toolsListChanged: true,
      });
      await until(() => stream.messages.length > 0, 'the acknowledgment');
      let switchedText: string | undefined;
      const switched = modernPost(
        server.url,
        'tools/call',
        { name: USE_PROFILE, arguments: { name: SMALL, state_handle: a } },
        {},
        USE_PROFILE,
      );
      void switched.text.then((text) => {
        switchedText = text;
      });
      await until(
        () => listChanges(stream.messages).length > 0,
        'list_changed',
      );
      await turns(50);
      assert.equal(switchedText, undefined);
      await modernPost(server.url, 'prompts/list', {}, handleHeader(a)).text;
      assert.notEqual(resultIn(await answerOf(switched)).isError, true);
      stream.close();
      await stream.reading;
    } finally {
      await server.stop();
    }
  });

  it('a listen naming no long session is acknowledged with nothing and closed', async () => {
    const server = await httpStart(CORE);
    try {
      for (const headers of [{}, handleHeader('no-such-handle')]) {
        const stream = listen(server.url, headers, { toolsListChanged: true });
        await stream.reading;
        assert.ok(stream.ended());
        assert.equal(stream.messages.length, 2);
        const [ack, closed] = stream.messages;
        assert.deepEqual(
          z
            .object({ params: z.object({ notifications: JsonObject }) })
            .parse(ack).params.notifications,
          {},
        );
        assert.equal(closed?.id, stream.id);
      }
    } finally {
      await server.stop();
    }
  });

  it('the shutdown closes an open listen with its empty result', async () => {
    const server = await httpStart(CORE);
    const a = await openSession(server.url);
    const stream = listen(server.url, handleHeader(a), {
      toolsListChanged: true,
    });
    await until(() => stream.messages.length > 0, 'the acknowledgment');
    await server.stop();
    await stream.reading;
    const closed = stream.messages.at(-1);
    assert.equal(closed?.id, stream.id);
    assert.equal(
      z.object({ resultType: z.string() }).parse(closed?.result).resultType,
      'complete',
    );
  });
});

// ------------------------------------------------------- narrow starts --

/**
 * Starts that register no prompt with a completable argument and few
 * tools (the bench's measured failure, 2026-12-16): a custom profile of the
 * guide tools alone, and one of `ListResources` alone. A switch from them
 * registers prompts the start did not, after the connect.
 */
const NARROW_STARTS: ReadonlyArray<readonly [string, YamlConfig]> = [
  [
    'guides-only',
    {
      profiles: {
        'guides-only': {
          'allow-actions': [
            'FindGuide',
            'ReadGuide',
            'FindTool',
            'ListResources',
            'ReadResource',
          ],
        },
      },
    },
  ],
  [
    'use-profile-min',
    { profiles: { 'use-profile-min': { 'allow-actions': ['ListResources'] } } },
  ],
];

/** A tool answer that the server does not serve that tool: the SDK's words. */
const notServed = (name: string, answer: unknown): boolean =>
  textOf(answer).includes(`Tool ${name} not found`) ||
  textOf(answer).includes(`Tool ${name} disabled`);

describe('UseProfile from a narrow start profile (stdio)', () => {
  for (const [label, set] of STDIO_SETS) {
    for (const [profile, yaml] of NARROW_STARTS) {
      it(`${label}, started with ${profile}: the switch succeeds; its tools and prompts are served and callable`, async () => {
        const server = await stdioStart(set, [`--profile=${profile}`], yaml);
        try {
          const atStart = (await server.client.listTools()).tools;
          assert.ok(offered(atStart).includes(BIG), offered(atStart).join());
          const startNames = new Set(atStart.map((tool) => tool.name));
          const promptsAtStart = await promptNames(server.client);
          const answer = await useProfile(server.client, BIG);
          await server.client.ping();
          const now = (await server.client.listTools()).tools;
          assert.deepEqual(
            [...answer.tools].sort(),
            now.map((tool) => tool.name).sort(),
          );
          // A tool the start did not serve answers as a served one.
          const added = answer.tools.filter((name) => !startNames.has(name));
          assert.ok(added.length > 0, 'the switch added no tool');
          for (const name of added.slice(0, 3)) {
            const called = await server.client.callTool({
              name,
              arguments: {},
            });
            assert.equal(notServed(name, called), false, textOf(called));
          }
          // What a start with that profile serves: its tools; of its
          // prompts, those a script's view (the launch's) does not decide.
          const listed = (await server.client.listPrompts()).prompts;
          const profiled = await stdioStart(set, [`--profile=${BIG}`]);
          let served: string[];
          try {
            sameAsStart(now, (await profiled.client.listTools()).tools);
            served = await promptNames(profiled.client);
          } finally {
            await profiled.stop();
          }
          for (const prompt of listed) {
            assert.ok(served.includes(prompt.name), prompt.name);
          }
          // The switch lists page prompts the narrow start did not, and
          // completes them (the completions the narrow start did not
          // need) — on every set: a script's view is the
          // launch's bound, never the narrow start's profile (owner,
          // 2026-12-16).
          const argued = listed.find(
            (prompt) =>
              !promptsAtStart.includes(prompt.name) &&
              (prompt.arguments?.length ?? 0) > 0,
          );
          assert.ok(argued !== undefined, label);
          const argument = argued?.arguments?.[0];
          if (argued !== undefined && argument !== undefined) {
            await server.client.complete({
              ref: { type: 'ref/prompt', name: argued.name },
              argument: { name: argument.name, value: '' },
            });
          }
        } finally {
          await server.stop();
        }
      });
    }
  }
});

/**
 * On Streamable HTTP a switch is a long session's: the narrow start also
 * allows the tool that opens one, `opener`: the family's own, since an entry
 * that names nothing the binary serves stops the start.
 */
function withOpener(
  yaml: YamlConfig,
  profile: string,
  opener: 'SessionOpen' | 'HandlerSession',
): YamlConfig {
  const allowed = z
    .object({
      profiles: z.record(
        z.string(),
        z.object({ 'allow-actions': z.array(z.string()) }),
      ),
    })
    .parse(yaml).profiles[profile]?.['allow-actions'];
  assert.ok(allowed !== undefined, profile);
  return {
    profiles: {
      [profile]: {
        'allow-actions': [...allowed, opener],
      },
    },
  };
}

describe('UseProfile from a narrow start profile (Streamable HTTP)', () => {
  for (const [label, set] of HTTP_SETS) {
    for (const [profile, yaml] of NARROW_STARTS) {
      it(`${label}, started with ${profile}: the long session's switch succeeds; its tools and prompts are served and callable`, async () => {
        const server = await httpStart(
          set,
          [`--profile=${profile}`],
          withOpener(
            yaml,
            profile,
            label.startsWith('compact') ? 'HandlerSession' : 'SessionOpen',
          ),
        );
        try {
          const atStart = await httpTools(server.url);
          assert.ok(offered(atStart).includes(BIG), offered(atStart).join());
          const startNames = new Set(atStart.map((tool) => tool.name));
          const a = await openSession(server.url);
          const promptsAtStart = await httpPrompts(server.url, a);
          const switched = await httpCall(server.url, USE_PROFILE, {
            name: BIG,
            state_handle: a,
          });
          assert.notEqual(switched.isError, true, textOf(switched));
          const answer = SwitchAnswer.parse(JSON.parse(textOf(switched)));
          const inA = await httpTools(server.url, a);
          assert.deepEqual(
            [...answer.tools].sort(),
            inA.map((tool) => tool.name).sort(),
          );
          const added = answer.tools.filter((name) => !startNames.has(name));
          assert.ok(added.length > 0, 'the switch added no tool');
          for (const name of added.slice(0, 3)) {
            const called = await httpCall(
              server.url,
              name,
              {},
              handleHeader(a),
            );
            assert.equal(notServed(name, called), false, textOf(called));
          }
          const listed = ListPromptsResultSchema.parse(
            resultIn(
              await posted(server.url, 'prompts/list', {}, handleHeader(a)),
            ),
          ).prompts;
          const profiled = await httpStart(set, [`--profile=${BIG}`]);
          let served: string[];
          try {
            sameAsStart(inA, await httpTools(profiled.url));
            served = await httpPrompts(profiled.url);
          } finally {
            await profiled.stop();
          }
          for (const prompt of listed) {
            assert.ok(served.includes(prompt.name), prompt.name);
          }
          const argued = listed.find(
            (prompt) =>
              !promptsAtStart.includes(prompt.name) &&
              (prompt.arguments?.length ?? 0) > 0,
          );
          // A script's view is the launch's bound (owner, 2026-12-16).
          assert.ok(argued !== undefined, label);
          const argument = argued?.arguments?.[0];
          if (argued !== undefined && argument !== undefined) {
            const completed = await posted(
              server.url,
              'completion/complete',
              {
                ref: { type: 'ref/prompt', name: argued.name },
                argument: { name: argument.name, value: '' },
              },
              handleHeader(a),
            );
            assert.equal(completed.error, undefined, JSON.stringify(completed));
          }
        } finally {
          await server.stop();
        }
      });
    }
  }
});

describe('a failed switch leaves the served lists as they were', () => {
  it('the profile’s index page that cannot be looked up fails the switch; tools and prompts unchanged, nothing notified', async () => {
    resetProcessLatchForTests();
    const guides = guidesProvider();
    let failing = true;
    const server = new StdioServer(
      registryOf(fullToolSet, 'stdio', { dataTools: false }, [], undefined, {
        profile: toolProfileOf('start', { allow: ['GetProgram'] }, 'test'),
      }),
      undefined,
      {
        systemType: 'onprem',
        protocol: 'legacy',
        profileSwitch: coreSwitch(),
        resourceProviders: [
          {
            ...guides,
            read: (uri, view) => {
              if (failing && uri === profilePageUri(BIG)) {
                throw new Error('injected read failure');
              }
              return guides.read(uri, view);
            },
          },
        ],
      },
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.start(undefined, serverSide);
    const client = new Client({ name: 'failed-lookup', version: '1' });
    let changes = 0;
    client.setNotificationHandler(ToolListChangedNotificationSchema, () => {
      changes += 1;
    });
    try {
      await client.connect(clientSide);
      const toolsBefore = (await client.listTools()).tools;
      const call = () =>
        client.callTool({ name: USE_PROFILE, arguments: { name: BIG } });
      const failed = await call();
      assert.equal(failed.isError, true);
      assert.equal(textOf(failed), switchFailedWords(BIG));
      await client.ping();
      assert.equal(changes, 0);
      assert.deepEqual((await client.listTools()).tools, toolsBefore);
      failing = false;
      const switched = await call();
      assert.notEqual(switched.isError, true, textOf(switched));
      const answer = SwitchAnswer.parse(JSON.parse(textOf(switched)));
      assert.ok(answer.tools.includes(ONLY_BIG));
      assert.ok(answer.start_here?.includes(`${profilePageUri(BIG)}`));
      // The profile served now, named again: the same words.
      failing = true;
      const again = await call();
      assert.equal(again.isError, true);
      assert.equal(textOf(again), switchFailedWords(BIG));
    } finally {
      await client.close();
      await server.close();
    }
  });

  it('stdio: a registration failing mid-switch answers a tool error; tools, prompts and FindTool unchanged, nothing notified', async () => {
    const server = await stdioStart(CORE, [`--profile=${SMALL}`]);
    try {
      const toolsBefore = (await server.client.listTools()).tools;
      const promptsBefore = (await server.client.listPrompts()).prompts;
      assert.ok(toolsBefore.some((tool) => tool.name === 'FindTool'));
      const findBefore = await server.client.callTool({
        name: 'FindTool',
        arguments: { query: 'program' },
      });
      const original = McpServer.prototype.registerTool;
      let thrown = 0;
      const failing: McpServer['registerTool'] = function (
        this: McpServer,
        name,
        config,
        callback,
      ) {
        if (name === ONLY_BIG) {
          thrown += 1;
          throw new Error('injected registration failure');
        }
        return original.call(this, name, config, callback);
      };
      mock.method(McpServer.prototype, 'registerTool', failing);
      const answer = await server.client.callTool({
        name: USE_PROFILE,
        arguments: { name: BIG },
      });
      mock.restoreAll();
      mock.method(console, 'error', () => {});
      mock.method(process.stderr, 'write', () => true);
      assert.equal(thrown, 1);
      assert.equal(answer.isError, true);
      assert.equal(textOf(answer), switchFailedWords(BIG));
      await server.client.ping();
      assert.equal(server.toolChanges(), 0);
      assert.equal(server.promptChanges(), 0);
      assert.deepEqual((await server.client.listTools()).tools, toolsBefore);
      assert.deepEqual(
        (await server.client.listPrompts()).prompts,
        promptsBefore,
      );
      const findAfter = await server.client.callTool({
        name: 'FindTool',
        arguments: { query: 'program' },
      });
      assert.notEqual(findAfter.isError, true, textOf(findAfter));
      assert.deepEqual(findAfter, findBefore);
      // The same switch, nothing failing now, succeeds.
      const big = await useProfile(server.client, BIG);
      assert.ok(big.tools.includes(ONLY_BIG));
    } finally {
      await server.stop();
    }
  });
});
