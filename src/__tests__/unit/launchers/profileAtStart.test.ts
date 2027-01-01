/**
 * Each launcher serves one named tool profile (`--profile`, named tool
 * profiles design 2026-12-16): stdio and Streamable HTTP, each started
 * in-process, list exactly the tools the profile
 * leaves of the set — on compact `HandlerRead` with the profile's values
 * alone —, a `restrictions` deny still closes one of them (the
 * intersection, never the union), and the prompts are the use cases'
 * (with the operation prompts beside them under `--tool-prompts=on`, each
 * where the profile serves its tools: no write prompt under
 * `read-code`, which grants reads alone). An
 * unknown profile, a custom one named like a shipped one, one none of
 * whose tools this launch serves, and any faulty entry of the config file's
 * profiles stop the start, naming the profile. The
 * instructions name no run and no library where the model is served no
 * run tool, and under a profile they start from its index of use cases.
 *
 * The stdio launcher runs in inspection mode over an in-memory transport.
 * The HTTP launcher and the ADT stand-in listen on loopback.
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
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
import {
  CallToolResultSchema,
  ListPromptsResultSchema,
  ListToolsResultSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { load as parseYaml } from 'js-yaml';
import * as z from 'zod';
import {
  profilePromptNames,
  profilePurpose,
  shippedProfiles,
} from '../../../../guides/src';
import {
  httpParameters,
  readHttpConfig,
} from '../../../../server-runtime/src/http/config/httpParameters';
import {
  launch as launchHttp,
  main as mainHttp,
} from '../../../../server-runtime/src/http/launcher';
import {
  coreParameters,
  readCoreConfig,
} from '../../../../server-runtime/src/stdio/config/coreParameters';
import {
  launch as launchStdio,
  main as mainStdio,
} from '../../../../server-runtime/src/stdio/launcher';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import {
  ParameterRefusal,
  type ParameterTable,
  validateYamlParameters,
} from '../../../lib/config/authParameters';
import type { YamlConfig } from '../../../lib/config/yamlConfig';
import { isJsonObject, jsonValueOf } from '../../../lib/json';
import {
  compactToolSetsOf,
  coreToolSets,
  fullToolSet,
  setProviderView,
  type ToolSet,
  type ToolSets,
} from '../../../lib/toolSet';
import { ACCESS_DOC } from '../../helpers/accessDocsExamples';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import { fixedProfiles } from '../../helpers/fixedProfiles';
import { ownProfile } from '../../helpers/ownDocuments';
import { repositoryRoot } from '../../helpers/repoRoot';

/** The prompts of a start under `profile`, which serves no data tool: `model-check-data` needs one. */
const promptNamesOf = (profile: string): string[] =>
  profilePromptNames(profile, true).filter(
    (name) => name !== 'model-check-data',
  );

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

/** `argv` with `--system-type=onprem` and `--set=rw` where it states none. */
const withDefaults = (argv: readonly string[]): readonly string[] => [
  ...['--system-type=onprem', '--set=rw'].filter(
    (each) =>
      !argv.some((arg) => arg.startsWith(each.slice(0, each.indexOf('=') + 1))),
  ),
  ...argv,
];

const processLike = () =>
  Object.assign(new EventEmitter(), { stdin: new EventEmitter() });

/** What a started server answers: its tools (with their schemas' JSON size), prompts and instructions. */
interface Surface {
  readonly lines: readonly string[];
  readonly tools: ReadonlyArray<{
    readonly name: string;
    readonly description?: string | undefined;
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

/** The file check of a launcher: the action lists' faults are its reader's. */
const AT_START = { actionListsAtStart: true } as const;

/**
 * The configuration `read` gives as a binary reads it: the file validated
 * by its table first; a refusal is the start's one line.
 */
function configured<T>(
  table: ParameterTable,
  yaml: YamlConfig | null,
  read: () => T,
): T | Stopped {
  try {
    const errors =
      yaml === null ? [] : validateYamlParameters(table, yaml, AT_START);
    assert.deepEqual(errors, [], 'refused before the lists are checked');
    return read();
  } catch (error) {
    if (!(error instanceof ParameterRefusal)) throw error;
    return { exits: [1], lines: [`[MCP] ${error.words}`] };
  }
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
  const config = configured(coreParameters(served.tools), yaml, () =>
    readCoreConfig(withDefaults(argv), process.env, yaml, served.tools),
  );
  if ('exits' in config) return config;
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
  called?: { readonly name: string; readonly arguments: object },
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
      ...(called !== undefined && { params: called }),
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
  inspect?: (port: number) => Promise<void>,
): Promise<Surface | Stopped> {
  const config = configured(
    httpParameters(served.tools, 'mcp-abap-adt-http'),
    yaml,
    () =>
      readHttpConfig(
        ['--host=127.0.0.1', '--port=0', ...withDefaults(argv)],
        process.env,
        yaml,
        served.tools,
      ),
  );
  if ('exits' in config) return config;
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
    await inspect?.(port);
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

/** The words an answered tool call says. */
const wordsOf = (answer: unknown): string =>
  CallToolResultSchema.parse(answer)
    .content.map((block) => (block.type === 'text' ? block.text : ''))
    .join('');

describe('an own profile is judged by the launch when it is written', () => {
  /** Each taken name and each entry beside the words of its refusal; `undefined`: stored. */
  const cases = (
    own: 'core' | 'compact',
    entry: string,
    foreign: string,
  ): ReadonlyArray<readonly [string, string | undefined]> => [
    [
      ownProfile({ name: 'support', tools: own, allow: [entry] }),
      'the name "support" is taken by a shipped profile',
    ],
    [
      ownProfile({ name: 'team', tools: own, allow: [entry] }),
      'the name "team" is taken by a profile of the config file',
    ],
    [
      ownProfile({ name: 'x', tools: own, allow: [foreign] }),
      `names nothing among the ${own} tools: "${foreign}"`,
    ],
    [ownProfile({ name: 'mine', tools: own, allow: [entry] }), undefined],
  ];
  const judged = (words: string, refusal: string | undefined) => {
    assert.ok(
      refusal === undefined
        ? words.includes('"uri"')
        : words.includes('resource_content_invalid') &&
            words.includes(JSON.stringify(refusal).slice(1, -1)),
      words,
    );
  };

  before(async () => {
    standIn = await adtStandIn();
  });
  after(async () => {
    await standIn.close();
  });

  for (const [family, entry, foreign] of [
    // A tool this launch leaves out is no fault.
    ['core', 'GetSqlQuery', 'HandlerRead'],
    ['compact', 'HandlerRead.CLASS', 'GetClass'],
  ] as const) {
    const yaml: YamlConfig = {
      profiles: {
        team: {
          'allow-actions': [
            family === 'core' ? 'RunScript' : 'HandlerScript.run',
          ],
        },
      },
    };
    const tools = family === 'core' ? CORE : COMPACT;
    it(`${family}, stdio`, async () => {
      surface(
        await stdioStart(tools, [], yaml, async (client) => {
          for (const [text, refusal] of cases(family, entry, foreign)) {
            judged(
              wordsOf(
                await client.callTool(
                  family === 'core'
                    ? {
                        name: 'WriteResource',
                        arguments: { kind: 'profile', text },
                      }
                    : {
                        name: 'HandlerResource',
                        arguments: { action: 'write', kind: 'profile', text },
                      },
                ),
              ),
              refusal,
            );
          }
        }),
      );
    });
  }

  it('core, Streamable HTTP, in a long session', async () => {
    surface(
      await httpStart(
        CORE,
        [WHOLE],
        { profiles: { team: { 'allow-actions': ['RunScript'] } } },
        async (port) => {
          const opened = wordsOf(
            await httpCall(port, 'tools/call', {
              name: 'SessionOpen',
              arguments: {},
            }),
          );
          const { state_handle } = z
            .object({ state_handle: z.string() })
            .parse(JSON.parse(opened));
          for (const [text, refusal] of cases(
            'core',
            'GetSqlQuery',
            'HandlerRead',
          )) {
            judged(
              wordsOf(
                await httpCall(port, 'tools/call', {
                  name: 'WriteResource',
                  arguments: { kind: 'profile', text, state_handle },
                }),
              ),
              refusal,
            );
          }
        },
      ),
    );
  });
});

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

const CODE = 'read-code';
const SUPPORT = 'support';
const DEVELOPMENT = 'development';

/** The ready example of the docs (ACCESS_RESTRICTIONS.md, "Tool profiles") for `family`, as a config file. */
function profileExample(family: 'core' | 'compact'): YamlConfig {
  const text = readFileSync(ACCESS_DOC, 'utf8');
  const marker = `# ${family}: the task's tools, then scripts, guides and resources\n`;
  const at = text.indexOf(marker);
  assert.ok(at > 0, `the docs hold no example for ${family}`);
  const parsed = jsonValueOf(
    parseYaml(text.slice(at, text.indexOf('```', at))),
  );
  assert.ok(parsed !== undefined && isJsonObject(parsed));
  return parsed;
}

/** An example of the docs: where it stands, the families its first line names, its document. */
interface DocsExample {
  readonly at: string;
  readonly families: readonly string[];
  readonly yaml: YamlConfig;
}

/** What an example's first line may name, and the families it starts. */
const FAMILY_LABELS: readonly (readonly [string, readonly string[]])[] = [
  ['core', ['core']],
  ['compact', ['compact']],
  ['core and compact', ['core', 'compact']],
];

/** The deny list of the docs' example for all four binaries. */
/** The members of a listed tool's `action` enum; none when it has none. */
function actionEnumOf(tool: Surface['tools'][number]): readonly string[] {
  // The listing is the server's answer: read as JSON, field by field.
  const field = (value: unknown, key: string): unknown =>
    typeof value === 'object' && value !== null && key in value
      ? Object.entries(value).find(([name]) => name === key)?.[1]
      : undefined;
  const members = field(
    field(field(tool.inputSchema, 'properties'), 'action'),
    'enum',
  );
  return Array.isArray(members)
    ? members.filter((each): each is string => typeof each === 'string')
    : [];
}

const DOCS_SHARED_DENIALS = [
  'Delete*',
  'HandlerWrite.delete',
  'HandlerWrite.activate.CLAS/OC',
  'HandlerGetData.sql',
] as const;

/** Every `yaml` block of the docs and the READMEs that holds `profiles` or `restrictions`. */
function docsExamples(): readonly DocsExample[] {
  const root = repositoryRoot(__dirname);
  const files = [
    path.join(root, 'README.md'),
    ...readdirSync(path.join(root, 'docs'), {
      recursive: true,
      encoding: 'utf8',
    })
      .filter((name) => name.endsWith('.md') && !name.startsWith('superpowers'))
      .map((name) => path.join(root, 'docs', name)),
  ];
  return files.flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('```yaml\n')
      .slice(1)
      .flatMap((rest) => {
        const text = rest.slice(0, rest.indexOf('```'));
        if (!text.includes('profiles:') && !text.includes('restrictions:')) {
          return [];
        }
        const yaml = jsonValueOf(parseYaml(text));
        assert.ok(yaml !== undefined && isJsonObject(yaml), file);
        return [
          {
            at: `${path.relative(root, file)}: ${text}`,
            families: FAMILY_LABELS.filter(([label]) =>
              text.startsWith(`# ${label}:`),
            ).flatMap(([, families]) => families),
            yaml,
          },
        ];
      }),
  );
}

it('the program names a fault of the config file’s lists once, on every binary', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'mcp-lists-'));
  const file = path.join(dir, 'config.yaml');
  writeFileSync(
    file,
    'restrictions:\n  deny-actions: [Bad-Name, GhostD]\nprofiles:\n  own:\n    allow-actions: [GhostP]\n',
  );
  try {
    for (const served of [CORE, COMPACT]) {
      for (const main of [mainStdio, mainHttp]) {
        const lines: string[] = [];
        const exits: number[] = [];
        await main(
          {
            toolSet: served.tools,
            program: 'mcp-abap-adt',
            version: '0.0.0-test',
            packageName: '@mcp-abap-adt/core',
          },
          {
            argv: [`--conf=${file}`, '--system-type=onprem'],
            stdout: () => assert.fail('nothing goes to stdout'),
            stderr: (line) => lines.push(line),
            exit: (code) => exits.push(code),
            processLike: processLike(),
          },
        );
        assert.deepEqual(exits, [1]);
        assert.equal(lines.length, 1, lines.join('\n'));
        for (const name of ['"Bad-Name"', '"GhostD"', '"GhostP"']) {
          assert.equal(lines[0]?.split(name).length, 2, lines[0]);
        }
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

for (const [label, start] of [
  ['stdio', stdioStart],
  ['Streamable HTTP', httpStart],
] as const) {
  describe(`the ${label} launcher with --profile`, () => {
    // The HTTP launcher's, which one test starts beside the stdio one too.
    before(async () => {
      standIn = await adtStandIn();
    });
    after(async () => {
      await standIn.close();
    });

    it('core: lists exactly the tools the profile leaves, far fewer', async () => {
      const whole = surface(await start(CORE, [WHOLE]));
      const profiled = surface(await start(CORE, [`--profile=${CODE}`]));
      const allowed = toolsOf(
        shipped(CORE, CODE, label === 'stdio' ? 'stdio' : 'http').allow,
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
        await start(CORE, [`--profile=${CODE}`, '--deny-actions=GetProgram']),
      );
      const names = profiled.tools.map((tool) => tool.name);
      assert.equal(names.includes('GetProgram'), false);
      assert.ok(names.includes('GetInclude'));
    });

    it('core: a restrictions allow-list beside the profile serves only what both allow', async () => {
      const profiled = surface(
        await start(CORE, [
          `--profile=${CODE}`,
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

    it('compact: HandlerRead offers only the profile’s values', async () => {
      const profiled = surface(await start(COMPACT, [`--profile=${CODE}`]));
      const get = profiled.tools.find((tool) => tool.name === 'HandlerRead');
      assert.ok(get !== undefined);
      assert.ok(profiled.tools.some((tool) => tool.name === 'HandlerScript'));
      const expected = shipped(COMPACT, CODE)
        .allow.filter((grant) => grant.startsWith('HandlerRead.'))
        // A grant names a type, or a type's part (`HandlerRead.CLASS.source`).
        .map((grant) => grant.slice('HandlerRead.'.length).split('.')[0] ?? '')
        .filter((type, at, all) => all.indexOf(type) === at)
        .sort();
      assert.deepEqual(objectTypes(get.inputSchema).sort(), expected);
      assert.ok(objectTypes(get.inputSchema).includes('PROGRAM'));
      assert.ok(objectTypes(get.inputSchema).includes('CLASS'));
      // A type `read-code` reads nothing of (runtime traces are support's).
      assert.ok(!objectTypes(get.inputSchema).includes('RUNTIME_PROFILE'));
    });

    it('compact: a restrictions deny of one value narrows the profile’s values further', async () => {
      const profiled = surface(
        await start(COMPACT, [
          `--profile=${CODE}`,
          '--deny-actions=HandlerRead.INCLUDE',
        ]),
      );
      const get = profiled.tools.find((tool) => tool.name === 'HandlerRead');
      assert.ok(get !== undefined);
      const types = objectTypes(get.inputSchema);
      assert.ok(types.includes('PROGRAM'), types.join());
      assert.equal(types.includes('INCLUDE'), false, types.join());
      assert.ok(types.includes('CLASS'), types.join());
    });

    it("lists the use cases' prompts and the profile's scripts', the operation prompts with --tool-prompts=on, each where the profile serves its tools", async () => {
      const profiled = surface(await start(CORE, [`--profile=${CODE}`]));
      assert.deepEqual(
        [...profiled.prompts].sort(),
        [...promptNamesOf(CODE), 'choose-profile'].sort(),
      );
      assert.ok(profiled.prompts.includes('analysis-examine-change-script'));
      const withOperations = surface(
        await start(CORE, [`--profile=${CODE}`, '--tool-prompts=on']),
      );
      assert.deepEqual(
        withOperations.prompts.filter((name) => OPERATIONS.includes(name)),
        ['get'],
      );
      const checking = surface(
        await start(CORE, ['--profile=quality', '--tool-prompts=on']),
      );
      assert.deepEqual(
        checking.prompts.filter((name) => OPERATIONS.includes(name)),
        // `quality` checks a saved change's syntax, and writes nothing.
        ['get', 'check'],
      );
      const writing = surface(
        await start(CORE, [`--profile=${DEVELOPMENT}`, '--tool-prompts=on']),
      );
      assert.deepEqual(
        writing.prompts.filter((name) => OPERATIONS.includes(name)),
        // It activates by `ActivateObjects`, which no prompt of one type names.
        ['create', 'get', 'update', 'delete', 'check'],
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
        'analysis/development-overview',
        'workaround',
      ]) {
        const refused = stopped(await start(CORE, [`--profile=${name}`]));
        assert.ok(
          refused.lines.some((line) =>
            line.includes(
              `Tool profile "${name}": no such profile on this start; there are: read-code, model, changes, quality, support, debug, development, tiny, full;`,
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
          profiles: { [CODE]: { 'allow-actions': ['GetProgram'] } },
        }),
      );
      assert.ok(
        refused.lines.some((line) =>
          line.includes(`Tool profile "${CODE}": the config file`),
        ),
        refused.lines.join('\n'),
      );
    });

    /** The one line a start of `yaml` stopped with. */
    const refusalOf = async (
      served: Served,
      yaml: YamlConfig,
      argv: readonly string[] = [],
    ): Promise<string> => {
      const refused = stopped(await start(served, argv, yaml));
      const lines = refused.lines.filter((line) =>
        line.includes('Tool profile "'),
      );
      assert.equal(lines.length, 1, refused.lines.join('\n'));
      const [line = ''] = lines;
      assert.ok(line.startsWith('[MCP] Tool profile "'), line);
      assert.ok(line.endsWith('; the server did not start'), line);
      return line;
    };
    const NOTHING = 'names nothing among the core tools:';
    const NOTHING_COMPACT = 'names nothing among the compact tools:';
    /** A restriction list is judged by both families: one list may serve all four binaries. */
    const NOTHING_ANYWHERE = 'names nothing among the core or compact tools:';

    it('refuses the selected profile this launch serves no tool of, naming its entries', async () => {
      for (const [entries, argv] of [
        [['GetSqlQuery'], []],
        [['UpdateClass', 'GetTableContents'], ['--set=ro']],
        [['RuntimeRunProgram'], ['--system-type=cloud']],
      ] as const) {
        assert.equal(
          await refusalOf(
            CORE,
            { profiles: { none: { 'allow-actions': [...entries] } } },
            ['--profile=none', ...argv],
          ),
          `[MCP] Tool profile "none": it leaves this tool set no tool: this launch does not serve ${entries.join(', ')}; the server did not start`,
        );
      }
    });

    it('core: an allow entry that names no tool stops the start, the profile selected or not', async () => {
      const yaml = {
        profiles: { own: { 'allow-actions': ['GetClass', 'GetClas'] } },
      };
      for (const argv of [['--profile=own'], [], [WHOLE]]) {
        assert.equal(
          await refusalOf(CORE, yaml, argv),
          `[MCP] Tool profile "own": profiles.own.allow-actions (config file) ${NOTHING} "GetClas"; the server did not start`,
        );
      }
    });

    it('compact: an allow entry that names no tool, or no value of its tool, stops the start', async () => {
      assert.ok(
        (
          await refusalOf(COMPACT, {
            profiles: {
              own: {
                'allow-actions': [
                  'HandlerRead.CLASS',
                  'HandlerRead.CLAS',
                  'GetClass',
                  // A deny of it closes HandlerLock's unlock; an allow opens nothing.
                  'HandlerUnlock',
                  'HandlerWrite.unlock',
                ],
              },
            },
          })
        ).includes(
          `allow-actions (config file) ${NOTHING_COMPACT} "HandlerRead.CLAS", "GetClass", "HandlerUnlock";`,
        ),
      );
    });

    it('a profile holds no deny-actions: the key stops the start like any unknown one', async () => {
      for (const [served, allow, deny] of [
        [CORE, 'GetClass', 'DeleteClass'],
        [COMPACT, 'HandlerRead', 'HandlerWrite'],
      ] as const) {
        for (const argv of [['--profile=own'], []]) {
          assert.equal(
            await refusalOf(
              served,
              {
                profiles: {
                  own: { 'allow-actions': [allow], 'deny-actions': [deny] },
                },
              },
              argv,
            ),
            '[MCP] Tool profile "own": Invalid profiles.own (config file): "deny-actions" is no key of a profile, which holds allow-actions and purpose; the server did not start',
          );
        }
      }
    });

    it('a profile with no allow-actions stops the start: it lists what it serves', async () => {
      for (const served of [CORE, COMPACT]) {
        for (const lists of [{}, { 'allow-actions': [] }]) {
          assert.equal(
            await refusalOf(served, { profiles: { own: lists } }),
            '[MCP] Tool profile "own": profiles.own.allow-actions (config file) is missing or empty: a profile lists what it serves; the server did not start',
          );
        }
      }
    });

    it('names every fault of the file in one message', async () => {
      const line = await refusalOf(CORE, {
        profiles: {
          first: {
            'allow-actions': ['GetClas', 'GetClass', 'GetProgramm'],
          },
          sound: { 'allow-actions': ['GetClass'] },
          second: { 'allow-actions': [] },
          [CODE]: { 'allow-actions': ['GetClass'] },
        },
      });
      for (const words of [
        `Tool profile "first": profiles.first.allow-actions (config file) ${NOTHING} "GetClas", "GetProgramm"; `,
        'Tool profile "second": profiles.second.allow-actions (config file) is missing or empty',
        `Tool profile "${CODE}": the config file’s profiles name a shipped profile`,
      ]) {
        assert.ok(line.includes(words), line);
      }
      assert.equal(line.includes('"sound"'), false, line);
    });

    it('a real tool this launch does not serve is no fault: it is left out', async () => {
      const core = surface(
        await start(
          CORE,
          ['--profile=own', '--set=ro', '--system-type=cloud'],
          {
            profiles: {
              own: {
                'allow-actions': [
                  'GetClass',
                  'UpdateClass',
                  'GetSqlQuery',
                  'RuntimeRunProgram',
                ],
              },
            },
          },
        ),
      );
      assert.deepEqual(core.tools.map((tool) => tool.name).sort(), [
        'GetClass',
        'UseProfile',
      ]);
      const compact = surface(
        await start(COMPACT, ['--profile=own', '--set=ro'], {
          profiles: {
            own: {
              'allow-actions': [
                'HandlerRead.CLASS',
                'HandlerWrite.create.CLASS',
                'HandlerGetData.sql',
              ],
            },
          },
        }),
      );
      // Compact's switch is HandlerHelp's use_profile (spec §7).
      assert.deepEqual(compact.tools.map((tool) => tool.name).sort(), [
        'HandlerHelp',
        'HandlerRead',
      ]);
    });

    it('every tool the family serves on either transport may be named on this one, and nothing else; a restriction list takes both families', async () => {
      const anywhere = new Set<string>();
      for (const [served, nothing, stdioOnly, httpOnly] of [
        [CORE, NOTHING, 'LogoffLeftoverSession', 'SessionOpen'],
        [
          COMPACT,
          NOTHING_COMPACT,
          // Served on both, by its transport's actions (spec R6).
          'HandlerSession',
          'HandlerSession',
        ],
      ] as const) {
        // The switch beside every profile; compact's is HandlerHelp's, listed
        // under full with its guide actions.
        const names = new Set<string>(served === CORE ? ['UseProfile'] : []);
        for (const startOn of [stdioStart, httpStart]) {
          for (const argv of [['--set=rw'], ['--set=ro']]) {
            const whole = surface(
              await startOn(served, [WHOLE, '--enable-data-tools', ...argv]),
            );
            for (const tool of whole.tools) names.add(tool.name);
          }
        }
        assert.ok(names.has(stdioOnly) && names.has(httpOnly));
        const everyWith = (...more: readonly string[]) => ({
          profiles: {
            every: {
              'allow-actions': [...names, ...more],
            },
          },
        });
        surface(await start(served, [], everyWith()));
        assert.equal(
          await refusalOf(served, everyWith('NoSuchTool')),
          `[MCP] Tool profile "every": profiles.every.allow-actions (config file) ${nothing} "NoSuchTool"; the server did not start`,
        );
        for (const name of names) anywhere.add(name);
      }
      // The core tools compact serves as group actions name nothing on a
      // compact start (spec §7, G4): a list both families read names
      // compact's actions for them.
      const replaced = [
        'FindScript',
        'ReadResource',
        'ListResources',
        'WriteResource',
        'DiscardResource',
        'WriteScript',
        'FindTool',
        'FindGuide',
        'ReadGuide',
        'UseProfile',
      ];
      assert.ok(replaced.every((name) => anywhere.has(name)));
      for (const name of replaced) {
        const refused = stopped(
          await start(COMPACT, [], {
            restrictions: { 'deny-actions': [name] },
          }),
        );
        assert.ok(
          refused.lines.some((line) =>
            line.includes(
              `names nothing among the core or compact tools: "${name}"`,
            ),
          ),
          `${name}: ${refused.lines.join('\n')}`,
        );
      }
      for (const served of [CORE, COMPACT]) {
        // The three restriction lists: every name of both, on either family
        // (on compact without the core names it serves as actions).
        const list = [...anywhere].filter(
          (name) => served === CORE || !replaced.includes(name),
        );
        const runs = ['RunScript', 'StopScript', 'GetScriptRun', 'Script'];
        const scriptOnly = list.filter(
          (name) => !runs.some((run) => name.includes(run)),
        );
        surface(
          await start(served, [
            `--allow-actions=${list.join()}`,
            `--deny-actions=${list.join()}`,
            `--script-only-actions=${scriptOnly.join()}`,
          ]),
        );
      }
    });

    it('names what the parser refuses and what names nothing in one message, for every profile', async () => {
      const line = await refusalOf(CORE, {
        profiles: {
          pattern: { 'allow-actions': ['Get*', 'GetClas', 'Ge-t'] },
          empty: { 'allow-actions': [] },
          blank: { 'allow-actions': ['GetClass', ''] },
          moved: { 'allow-actions': ['HandlerTransportCreate'] },
          key: { allow: ['GetClass'], 'allow-actions': ['GetClass'] },
          shape: 'GetClass',
          number: { 'allow-actions': ['GetClass', 42] },
          ' ': { 'allow-actions': ['GetClass'] },
          unknown: { 'allow-actions': ['GetClass', 'GetProgramm'] },
        },
      });
      for (const words of [
        'Tool profile "pattern": Invalid profiles.pattern.allow-actions (config file) entry "Get*": allow entries require an exact tool or action name; Invalid profiles.pattern.allow-actions (config file) entry "Ge-t": a tool name holds',
        `profiles.pattern.allow-actions (config file) ${NOTHING} "GetClas"; Tool profile "empty": profiles.empty.allow-actions (config file) is missing or empty`,
        'Tool profile "blank": Invalid profiles.blank.allow-actions (config file) entry "": an entry is empty',
        `Tool profile "moved": profiles.moved.allow-actions (config file) ${NOTHING} "HandlerTransportCreate"`,
        'Tool profile "key": Invalid profiles.key (config file): "allow" is no key of a profile, which holds allow-actions',
        'Tool profile "shape": Invalid profiles.shape (config file): a mapping that holds allow-actions',
        'Tool profile "number": Invalid profiles.number.allow-actions (config file): item 2 (42) is not a string (an entry)',
        'Tool profile " ": Invalid profiles (config file): a profile name is not empty',
        `Tool profile "unknown": profiles.unknown.allow-actions (config file) ${NOTHING} "GetProgramm"; the server`,
      ]) {
        assert.ok(line.includes(words), `${words}\n${line}`);
      }
      // A fault is told once: a list with one is not also "empty".
      assert.equal(line.split('is missing or empty').length, 2, line);
    });

    it('a lock left without its unlock: the refusal says the two go together', async () => {
      const lockAlone = await refusalOf(
        COMPACT,
        { profiles: { own: { 'allow-actions': ['HandlerWrite.lock'] } } },
        ['--profile=own'],
      );
      assert.equal(
        lockAlone,
        '[MCP] Tool profile "own": it leaves this tool set no tool: HandlerWrite.lock is served only together with HandlerWrite.unlock; the server did not start',
      );
      const besides = await refusalOf(
        COMPACT,
        {
          profiles: {
            own: { 'allow-actions': ['HandlerWrite.lock', 'HandlerGetData'] },
          },
        },
        ['--profile=own'],
      );
      assert.ok(
        besides.includes(
          'this launch does not serve HandlerGetData; HandlerWrite.lock is served only together with HandlerWrite.unlock;',
        ),
        besides,
      );
      // Under ro the tool itself is not served: no unlock would bring it.
      const readOnly = await refusalOf(
        COMPACT,
        { profiles: { own: { 'allow-actions': ['HandlerWrite.lock'] } } },
        ['--profile=own', '--set=ro'],
      );
      assert.ok(
        readOnly.includes('this launch does not serve HandlerWrite.lock;'),
        readOnly,
      );
      const both = surface(
        await start(COMPACT, ['--profile=own'], {
          profiles: {
            own: {
              'allow-actions': ['HandlerWrite.lock', 'HandlerWrite.unlock'],
            },
          },
        }),
      );
      assert.ok(both.tools.some((tool) => tool.name === 'HandlerWrite'));
    });

    /** A restriction list in each of its three forms. */
    const FORMS = [
      ['allow-actions', '--allow-actions', 'MCP_ALLOW_ACTIONS'],
      ['deny-actions', '--deny-actions', 'MCP_DENY_ACTIONS'],
      [
        'script-only-actions',
        '--script-only-actions',
        'MCP_SCRIPT_ONLY_ACTIONS',
      ],
    ] as const;
    /** The one line a start stopped with. */
    const stoppedLine = async (
      served: Served,
      argv: readonly string[],
      yaml: YamlConfig | null = null,
      env: Readonly<Record<string, string>> = {},
    ): Promise<string> => {
      Object.assign(process.env, env);
      try {
        const refused = stopped(await start(served, argv, yaml));
        assert.equal(refused.lines.length, 1, refused.lines.join('\n'));
        return refused.lines[0] ?? '';
      } finally {
        for (const name of Object.keys(env)) delete process.env[name];
      }
    };

    it('an entry of a restriction list that names nothing in either family stops the start, in every form', async () => {
      for (const [served, known, faults] of [
        // A typo beside the other family's name: the typo alone is told.
        [CORE, 'GetClass,HandlerRead', ['GetClas', 'HandlerGe']],
        [
          COMPACT,
          'HandlerRead.CLASS,GetClass',
          ['HandlerRead.CLAS', 'GetClas'],
        ],
      ] as const) {
        const told = faults.map((each) => `"${each}"`).join(', ');
        const value = [known, ...faults].join();
        for (const [list, cli, env] of FORMS) {
          for (const profile of [[], [WHOLE]]) {
            assert.equal(
              await stoppedLine(served, [`${cli}=${value}`, ...profile]),
              `[MCP] ${cli} ${NOTHING_ANYWHERE} ${told}; the server did not start`,
            );
          }
          assert.equal(
            await stoppedLine(served, [], null, { [env]: value }),
            `[MCP] ${env} ${NOTHING_ANYWHERE} ${told}; the server did not start`,
          );
          const yaml = {
            restrictions: { [list]: [...known.split(','), ...faults] },
          };
          const inFile = `restrictions.${list} (config file) ${NOTHING_ANYWHERE} ${told}; the server did not start`;
          assert.equal(await stoppedLine(served, [], yaml), `[MCP] ${inFile}`);
          // The file is checked whole: a list a flag overrides too.
          assert.equal(
            await stoppedLine(served, [`${cli}=${known}`], yaml),
            `[MCP] ${inFile}`,
          );
        }
      }
    });

    it('a pattern that matches nothing in either family stops the start', async () => {
      for (const [served, value, faults] of [
        [CORE, '*,Delete*,HandlerWr*,Foo*', '"Foo*"'],
        [
          COMPACT,
          'Handler*,HandlerRead.C*,HandlerRead.Q*,Get*',
          '"HandlerRead.Q*"',
        ],
      ] as const) {
        for (const cli of ['--deny-actions', '--script-only-actions']) {
          assert.equal(
            await stoppedLine(served, [`${cli}=${value}`]),
            `[MCP] ${cli} ${NOTHING_ANYWHERE} ${faults}; the server did not start`,
          );
        }
      }
    });

    it('names every fault of every list and every profile in one message', async () => {
      assert.equal(
        await stoppedLine(
          CORE,
          ['--deny-actions=Del*ete,DeleteClas,DeleteClass,Foo*'],
          {
            restrictions: { 'script-only-actions': ['GetTabl', 7] },
            profiles: {
              own: { 'allow-actions': ['Get*', 'GetClas'] },
            },
          },
          { MCP_ALLOW_ACTIONS: 'Get*,GetProgramm' },
        ),
        `[MCP] ${[
          'Invalid --deny-actions entry "Del*ete": a tool name holds ASCII letters and digits only, and "*" only at its end',
          `--deny-actions ${NOTHING_ANYWHERE} "DeleteClas", "Foo*"`,
          'Invalid restrictions.script-only-actions (config file): item 2 (7) is not a string (an entry)',
          `restrictions.script-only-actions (config file) ${NOTHING_ANYWHERE} "GetTabl"`,
          'Invalid MCP_ALLOW_ACTIONS entry "Get*": allow entries require an exact tool or action name',
          `MCP_ALLOW_ACTIONS ${NOTHING_ANYWHERE} "GetProgramm"`,
          'Tool profile "own": Invalid profiles.own.allow-actions (config file) entry "Get*": allow entries require an exact tool or action name',
          `profiles.own.allow-actions (config file) ${NOTHING} "GetClas"`,
        ].join('; ')}; the server did not start`,
      );
    });

    it('one list for core and compact starts both, in every form, and works on each', async () => {
      const shared = DOCS_SHARED_DENIALS;
      for (const [served, theirs, gone, kept] of [
        [
          CORE,
          [
            'HandlerWrite.delete',
            'HandlerWrite.activate.CLAS/OC',
            'HandlerGetData.sql',
          ],
          'DeleteClass',
          'UpdateClass',
        ],
        [COMPACT, ['Delete*'], 'HandlerWrite.delete', 'HandlerWrite.update'],
      ] as const) {
        for (const [list, cli, env] of FORMS.slice(1)) {
          const ways: readonly (readonly [
            readonly string[],
            YamlConfig | null,
            Readonly<Record<string, string>>,
          ])[] = [
            [[`${cli}=${shared.join()}`], null, {}],
            [[], null, { [env]: shared.join() }],
            [[], { restrictions: { [list]: [...shared] } }, {}],
          ];
          for (const [argv, yaml, variables] of ways) {
            Object.assign(process.env, variables);
            const started = surface(
              await start(served, [WHOLE, ...argv], yaml),
            );
            for (const name of Object.keys(variables)) {
              delete process.env[name];
            }
            // A tool by its name, and HandlerWrite's actions as `Tool.action`.
            const names = started.tools.flatMap((tool) => [
              tool.name,
              ...actionEnumOf(tool).map((action) => `${tool.name}.${action}`),
            ]);
            assert.equal(names.includes(gone), false, `${cli} ${gone}`);
            assert.ok(names.includes(kept), `${cli} ${kept}`);
            assert.ok(
              started.lines.some((line) =>
                line.includes(
                  `${list} ${shared.length} (matching nothing here: ${theirs.join(', ')}`,
                ),
              ),
              started.lines.join('\n'),
            );
          }
        }
        // An allow list shared by both opens on each what it names there.
        // Core's FindGuide is compact's HandlerHelp find_guide, and names
        // nothing on a compact start (spec §7, G4): such a list names each
        // family's entry, and compact's start stops on core's.
        const shared4 =
          'GetClass,HandlerRead.CLASS,FindGuide,HandlerHelp.find_guide';
        if (served === COMPACT) {
          const refused = stopped(
            await start(served, [WHOLE, `--allow-actions=${shared4}`]),
          );
          assert.ok(
            refused.lines.some((line) =>
              line.includes(
                '--allow-actions names nothing among the core or compact tools: "FindGuide"',
              ),
            ),
            refused.lines.join('\n'),
          );
        }
        const allowed = surface(
          await start(served, [
            WHOLE,
            served === CORE
              ? `--allow-actions=${shared4}`
              : '--allow-actions=GetClass,HandlerRead.CLASS,HandlerHelp.find_guide',
          ]),
        );
        // Compact's FindGuide is HandlerHelp's find_guide (spec §7).
        assert.deepEqual(
          allowed.tools.map((tool) => tool.name).sort(),
          served === CORE
            ? ['FindGuide', 'GetClass']
            : ['HandlerHelp', 'HandlerRead'],
        );
        const other =
          served === CORE
            ? 'allow-actions 4 (matching nothing here: HandlerRead.CLASS, HandlerHelp.find_guide)'
            : 'allow-actions 3 (matching nothing here: GetClass)';
        assert.ok(
          allowed.lines.some((line) => line.includes(other)),
          allowed.lines.join('\n'),
        );
      }
    });

    it('a profile of the config file keeps to its own family', async () => {
      for (const [served, nothing, own, other] of [
        [CORE, NOTHING, 'GetClass', 'HandlerRead'],
        [COMPACT, NOTHING_COMPACT, 'HandlerRead', 'GetClass'],
      ] as const) {
        assert.equal(
          await refusalOf(served, {
            profiles: { own: { 'allow-actions': [own, other] } },
          }),
          `[MCP] Tool profile "own": profiles.own.allow-actions (config file) ${nothing} "${other}"; the server did not start`,
        );
      }
    });

    it('names each faulty item of a list that holds more than strings', async () => {
      for (const [served, nothing] of [
        [CORE, NOTHING],
        [COMPACT, NOTHING_COMPACT],
      ] as const) {
        for (const list of [
          'deny-actions',
          'script-only-actions',
          'allow-actions',
        ]) {
          const line = await stoppedLine(served, [], {
            restrictions: {
              [list]: ['GhostD', 42, 'Bad-D', false, null, ['x'], { a: 'b' }],
            },
            profiles: {
              own: { 'allow-actions': ['GhostP', true, 'Bad-P', 99] },
            },
          });
          const inList = `Invalid restrictions.${list} (config file)`;
          const inProfile = 'Invalid profiles.own.allow-actions (config file)';
          for (const words of [
            `${inList}: item 2 (42) is not a string (an entry)`,
            `${inList} entry "Bad-D": `,
            `${inList}: item 4 (false) is not a string (an entry)`,
            `${inList}: item 5 (null) is not a string (an entry)`,
            `${inList}: item 6 (a list) is not a string (an entry)`,
            `${inList}: item 7 (a mapping) is not a string (an entry)`,
            `restrictions.${list} (config file) ${NOTHING_ANYWHERE} "GhostD"`,
            `${inProfile}: item 2 (true) is not a string (an entry)`,
            `${inProfile} entry "Bad-P": `,
            `${inProfile}: item 4 (99) is not a string (an entry)`,
            `profiles.own.allow-actions (config file) ${nothing} "GhostP"`,
          ]) {
            assert.equal(line.split(words).length, 2, `${words}\n${line}`);
          }
        }
      }
    });

    it('the start line names what the stated system type does not serve, in each list', async () => {
      for (const [served, entry, here] of [
        [CORE, 'RuntimeRunProgram', 'GetClass'],
        [COMPACT, 'HandlerRun.PROGRAM', 'HandlerRead.CLASS'],
        [COMPACT, 'HandlerWrite.create.PROGRAM', 'HandlerRead.CLASS'],
      ] as const) {
        for (const [list, cli] of FORMS) {
          for (const [kind, named] of [
            ['cloud', true],
            ['onprem', false],
          ] as const) {
            const { lines } = surface(
              await start(served, [
                WHOLE,
                `--system-type=${kind}`,
                `${cli}=${entry},${here}`,
              ]),
            );
            assert.equal(
              lines.some((line) =>
                line.includes(`${list} 2 (matching nothing here: ${entry}`),
              ),
              named,
              lines.join('\n'),
            );
            assert.equal(
              lines.some((line) => line.includes(`here: ${entry}, `)),
              false,
            );
          }
        }
      }
    });

    it('a tool the stated system type does not serve is not counted as closed by the script-only list', async () => {
      // Compact's debugger is one tool now: a script still calls its
      // actions but the batch ones, so script-only closes those for
      // everyone, named.
      for (const [served, entry, onprem] of [
        [CORE, 'DebugBatchBegin', ' (closed for everyone: 1)'],
        [
          COMPACT,
          'HandlerDebug',
          ' (closed for everyone: HandlerDebug.{batch_begin, batch_end, batch_answers})',
        ],
        [
          COMPACT,
          'HandlerDebug.batch_end',
          ' (closed for everyone: HandlerDebug.batch_end)',
        ],
      ] as const) {
        for (const [kind, words] of [
          ['legacy', ` (matching nothing here: ${entry})`],
          ['onprem', onprem],
        ] as const) {
          const { lines } = surface(
            await start(served, [
              '--set=rw',
              WHOLE,
              `--system-type=${kind}`,
              `--script-only-actions=${entry}`,
            ]),
          );
          assert.ok(
            lines.some((line) =>
              line.endsWith(`script-only-actions 1${words}`),
            ),
            lines.join('\n'),
          );
        }
      }
    });

    it('a real tool this launch does not serve is no fault of a list: the start line names it', async () => {
      for (const [served, entry, argv, servedOn] of [
        [CORE, 'UpdateClass', ['--set=ro'], 'none'],
        [CORE, 'GetSqlQuery', [], 'none'],
        [CORE, 'SessionOpen', [], 'Streamable HTTP'],
        [CORE, 'LogoffLeftoverSession', [], 'stdio'],
        [COMPACT, 'HandlerWrite.update.CLASS', ['--set=ro'], 'none'],
        [COMPACT, 'HandlerGetData.sql', [], 'none'],
        [COMPACT, 'HandlerSession.open', [], 'Streamable HTTP'],
        [COMPACT, 'HandlerSession.leftover_logoff', [], 'stdio'],
      ] as const) {
        for (const [, cli] of FORMS) {
          const lines = surface(
            await start(served, [`${cli}=${entry}`, ...argv]),
          ).lines;
          assert.equal(
            lines.some((line) =>
              line.includes(`(matching nothing here: ${entry}`),
            ),
            servedOn !== label,
            lines.join('\n'),
          );
        }
      }
    });

    it('compact: the 23.x HandlerUnlock keeps its effect in the lists that deny or hide, and is a fault in an allow list', async () => {
      // The 23.x unlock tool is HandlerWrite's unlock now: denied, lock
      // and unlock go together.
      const actionsOf = (started: Surface) => {
        const write = started.tools.find(
          (tool) => tool.name === 'HandlerWrite',
        );
        return write === undefined
          ? 'none'
          : actionEnumOf(write)
              .filter((action) => action === 'lock' || action === 'unlock')
              .join();
      };
      for (const name of ['HandlerUnlock', 'HandlerUnl*']) {
        for (const cli of ['--deny-actions', '--script-only-actions']) {
          const started = surface(
            await start(COMPACT, [WHOLE, `${cli}=${name}`]),
          );
          assert.equal(actionsOf(started), '', cli);
          assert.equal(
            started.lines.some((line) => line.includes('matching nothing')),
            false,
          );
        }
      }
      assert.equal(
        await stoppedLine(COMPACT, ['--allow-actions=HandlerUnlock']),
        `[MCP] --allow-actions ${NOTHING_ANYWHERE} "HandlerUnlock"; the server did not start`,
      );
      // Core has no unlock tool: the name is compact's, so it is named at start.
      const core = surface(await start(CORE, ['--deny-actions=HandlerUnlock']));
      assert.ok(
        core.lines.some((line) =>
          line.includes('(matching nothing here: HandlerUnlock)'),
        ),
        core.lines.join('\n'),
      );
    });

    it('UseProfile does not offer a profile that leaves the model no tool here', async () => {
      const profiled = surface(
        await start(CORE, ['--system-type=cloud', '--set=ro'], {
          profiles: {
            onprem: { 'allow-actions': ['RuntimeRunProgram'] },
            writes: { 'allow-actions': ['UpdateClass'] },
            reads: { 'allow-actions': ['GetClass'] },
          },
        }),
      );
      const use = profiled.tools.find((tool) => tool.name === 'UseProfile');
      assert.deepEqual(
        fixedProfiles(use?.description).filter((name) =>
          ['onprem', 'writes', 'reads'].includes(name),
        ),
        ['reads'],
      );
    });

    it('starts with every example of the docs that holds a profile or a list, each on the families it names', async () => {
      const examples = docsExamples();
      for (const [family, served] of [
        ['core', CORE],
        ['compact', COMPACT],
      ] as const) {
        const own = examples.filter((each) => each.families.includes(family));
        assert.ok(
          own.some((each) => 'profiles' in each.yaml),
          family,
        );
        assert.ok(
          own.some((each) => 'restrictions' in each.yaml),
          family,
        );
        for (const { at, yaml } of own) {
          const started = await start(served, [], yaml);
          assert.ok(!('exits' in started), `${at}: ${started.lines.join()}`);
        }
      }
      assert.deepEqual(
        examples.filter((each) => each.families.length === 0),
        [],
        'an example names no family in its first line',
      );
      assert.ok(
        examples.some(
          ({ families, yaml }) =>
            families.length === 2 &&
            isJsonObject(yaml.restrictions) &&
            JSON.stringify(yaml.restrictions['deny-actions']) ===
              JSON.stringify(DOCS_SHARED_DENIALS),
        ),
        'the docs hold no example for all four binaries',
      );
    });

    it('the ready examples of the docs: a profile with the scripts, the guides and the resources', async () => {
      for (const [served, heading, runTool] of [
        [CORE, 'core', 'RunScript'],
        [COMPACT, 'compact', 'HandlerScript'],
      ] as const) {
        const yaml = profileExample(heading);
        const own = surface(await start(served, [], yaml));
        const names = own.tools.map((tool) => tool.name);
        for (const name of [
          runTool,
          ...(served === CORE
            ? ['FindTool', 'ReadGuide', 'ReadResource']
            : ['HandlerHelp', 'HandlerResource']),
        ]) {
          assert.ok(names.includes(name), `${heading}: ${name}`);
        }
      }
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
      // The use cases' prompts ask for the switch to the profile they need.
      assert.deepEqual(
        [...profiled.prompts].sort(),
        [...promptNamesOf('reads'), 'choose-profile'].sort(),
      );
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
      assert.ok(served.instructions.includes('mcp-abap://library/analysis'));
    });

    it('instructions: the profile of the start and what it is for; none under full, no purpose of a custom one', async () => {
      const profiled = surface(await start(CORE, [`--profile=${CODE}`]));
      assert.ok(
        profiled.instructions.includes(
          `The server starts with the tool profile "${CODE}". ${profilePurpose(CODE)} UseProfile switches the tools`,
        ),
        profiled.instructions,
      );
      const full = surface(await start(CORE, [WHOLE]));
      assert.ok(
        !full.instructions.includes('tool profile "'),
        full.instructions,
      );
      const own = surface(
        await start(CORE, ['--profile=reads'], {
          profiles: { reads: { 'allow-actions': ['GetProgram'] } },
        }),
      );
      assert.ok(
        own.instructions.includes(
          'The server starts with the tool profile "reads". UseProfile switches',
        ),
        own.instructions,
      );
      for (const { instructions } of [profiled, full, own]) {
        assert.ok(!instructions.includes('usecase'), instructions);
      }
    });

    it('reports tools/list bytes per profile (measured)', async (t) => {
      for (const [kind, set] of [
        ['core', CORE],
        ['compact', COMPACT],
      ] as const) {
        const sizes: string[] = [];
        for (const profile of ['full', 'tiny', CODE, SUPPORT]) {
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
