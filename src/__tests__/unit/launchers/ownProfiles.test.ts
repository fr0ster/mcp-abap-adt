/**
 * Own tool profiles, guides and prompts kept as resources.
 *
 * The profiles, at the start and at the switch: the
 * stored ones every session reaches are judged with the config file's and
 * the access lists before anything is served, `--profile` takes one, and
 * `UseProfile` and `choose-profile` read the store when they are called.
 * The guides: `FindGuide` finds them, `ReadGuide` reads them, each reading
 * the store when it is called.
 * The prompts: listed and got beside the server's, checked at the write and
 * at the start by their frontmatter alone.
 *
 * Runs in `npm test`: both launchers' `main` in the process (stdio over an
 * in-memory transport without a destination, Streamable HTTP on
 * 127.0.0.1:0), the resources in a temporary directory; nothing is sent to
 * an SAP system.
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fsModule, * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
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
import {
  CallToolResultSchema,
  PromptListChangedNotificationSchema,
  ToolListChangedNotificationSchema,
} from '@modelcontextprotocol/sdk/types.js';
import * as z from 'zod';
import { SHIPPED_USE_CASES } from '../../../../guides/src/useCases';
import { main as mainHttp } from '../../../../server-runtime/src/http/launcher';
import { standaloneResourceStore } from '../../../../server-runtime/src/resourceStore';
import { main as mainStdio } from '../../../../server-runtime/src/stdio/launcher';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { OWN_GUIDES_UNREAD_WORDS } from '../../../lib/resources/guideTools';
import { parseOwnProfile } from '../../../lib/resources/ownProfiles';
import { SHIPPED_PROMPT_NAMES } from '../../../lib/shippedNames';
import { LiveSessionKeys } from '../../../lib/state/sessionKeys';
import {
  compactToolSetsOf,
  coreToolSets,
  type ToolSets,
} from '../../../lib/toolSet';
import { clientTransport } from '../../helpers/clientTransport';
import { OWN_GUIDE, ownProfile, ownPrompt } from '../../helpers/ownDocuments';
import {
  pageBlock,
  pageExample,
  pageSteps,
} from '../../helpers/ownDocumentsPage';

const compactToolSets = compactToolSetsOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
  run: compactRunEntries,
});
const TRANSPORTS = ['stdio', 'http'] as const;
type Transport = (typeof TRANSPORTS)[number];

let root: string;
/** `MCP_RESOURCE_DIR` of every start here. */
let directory: string;
const savedEnv = { ...process.env };

beforeEach(() => {
  resetProcessLatchForTests();
  for (const name of Object.keys(process.env)) {
    if (name.startsWith('SAP_') || name.startsWith('MCP_')) {
      delete process.env[name];
    }
  }
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'own-')));
  directory = path.join(root, 'resources');
  process.env.MCP_RESOURCE_DIR = directory;
  mock.method(process.stderr, 'write', () => true);
});

afterEach(() => {
  mock.restoreAll();
  const profiles = path.join(directory, 'profiles');
  if (fs.existsSync(profiles)) fs.chmodSync(profiles, 0o700);
  fs.rmSync(root, { recursive: true, force: true });
  process.env = { ...savedEnv };
});

/** Puts `text` into the directory as a global profile, or another `kind`, unjudged, as another server or a release before would have: its URI and its file. */
async function kept(
  text: string,
  kind: 'profile' | 'guide' | 'script' | 'prompt' = 'profile',
): Promise<{ uri: string; file: string }> {
  const written = await standaloneResourceStore({ directory }).write(
    new LiveSessionKeys().begin(),
    { kind, text, scope: 'global' },
  );
  assert.ok('uri' in written);
  const { uri } = written;
  const file = path.join(
    directory,
    `${kind}s`,
    `${uri.slice(uri.lastIndexOf('/') + 1)}.json`,
  );
  assert.ok(fs.existsSync(file), file);
  return { uri, file };
}

const processLike = () =>
  Object.assign(new EventEmitter(), { stdin: new EventEmitter() });

interface Started {
  /** A client of the started server; for `http`, outside a long session. */
  readonly client: Client;
  readonly lines: readonly string[];
  /** Another client of it, sending `headers` (Streamable HTTP). */
  connect(headers: Record<string, string>): Promise<Client>;
  stop(): Promise<void>;
}
interface Stopped {
  readonly exits: readonly number[];
  readonly lines: readonly string[];
}

async function start(
  transport: Transport,
  argv: readonly string[] = [],
  yaml?: string,
  tools: ToolSets = coreToolSets,
): Promise<Started | Stopped> {
  resetProcessLatchForTests();
  const given = ['--system-type=onprem', '--set=rw', ...argv];
  if (yaml !== undefined) {
    const conf = path.join(root, 'conf.yaml');
    fs.writeFileSync(conf, yaml);
    given.push(`--conf=${conf}`);
  }
  const exits: number[] = [];
  const lines: string[] = [];
  let ended: () => void = () => undefined;
  const end = new Promise<void>((resolve) => {
    ended = resolve;
  });
  const options = {
    toolSet: tools,
    program: 'p',
    version: '0.0.0',
    packageName: 'p',
  };
  const edgesLike = processLike();
  const edges = {
    stdout: () => undefined,
    stderr: (line: string) => lines.push(line),
    exit: (code: number) => {
      exits.push(code);
      ended();
    },
    processLike: edgesLike,
  };
  const client = new Client({ name: 'own', version: '1' });
  if (transport === 'stdio') {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await mainStdio(options, { ...edges, argv: given, transport: serverSide });
    if (exits.length > 0) return { exits, lines };
    await client.connect(clientSide);
    return {
      client,
      lines,
      connect: () => assert.fail('stdio has one client'),
      stop: async () => {
        await client.close();
        edgesLike.stdin.emit('end');
        await end;
      },
    };
  }
  const server = await mainHttp(options, {
    ...edges,
    argv: ['--host=127.0.0.1', '--port=0', ...given],
  });
  if (server === undefined) return { exits, lines };
  const url = new URL(
    `http://127.0.0.1:${server.listeningPort()}/mcp/stream/http`,
  );
  const connect = async (to: Client, headers: Record<string, string>) => {
    const requestInit = {
      headers: {
        'x-sap-url': 'http://127.0.0.1:9',
        'x-sap-client': '100',
        'x-sap-login': 'OWN_USER',
        'x-sap-password': 'own-password',
        ...headers,
      },
    };
    await to.connect(
      clientTransport(new StreamableHTTPClientTransport(url, { requestInit })),
    );
    return to;
  };
  await connect(client, {});
  return {
    client,
    lines,
    connect: (headers) =>
      connect(new Client({ name: 'own-2', version: '1' }), headers),
    stop: async () => {
      await client.close();
      await server.stop();
    },
  };
}

async function started(...given: Parameters<typeof start>): Promise<Started> {
  const answer = await start(...given);
  if ('exits' in answer) {
    assert.fail(`the start stopped: ${answer.lines.join('\n')}`);
  }
  return answer;
}

/** The one line a stopped start says. */
async function refused(...given: Parameters<typeof start>): Promise<string> {
  const answer = await start(...given);
  if (!('exits' in answer)) {
    await answer.stop();
    assert.fail('the start went on');
  }
  assert.deepEqual(answer.exits, [1]);
  const [line, ...more] = answer.lines;
  assert.ok(line !== undefined);
  assert.deepEqual(more, []);
  return line;
}

interface Answer {
  readonly isError: boolean;
  readonly text: string;
}

/** One session of a client: its tool calls, a `state_handle` with each over HTTP. */
interface Session {
  call(name: string, args?: Record<string, unknown>): Promise<Answer>;
  /** The tools the session is listed. */
  tools(): Promise<string[]>;
}

async function call(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<Answer> {
  const answer = CallToolResultSchema.parse(
    await client.callTool({ name, arguments: args }),
  );
  return {
    isError: answer.isError === true,
    text: answer.content
      .map((block) => (block.type === 'text' ? block.text : ''))
      .join(''),
  };
}

/** Core's resource tools, and the `HandlerResource` action each is on compact. */
const RESOURCE_ACTION_OF: ReadonlyMap<string, string> = new Map([
  ['WriteResource', 'write'],
  ['WriteScript', 'write'],
  ['ReadResource', 'read'],
  ['ListResources', 'list'],
  ['DiscardResource', 'discard'],
]);

/**
 * A resource tool's call as the server serves it: core's own tool, or
 * compact's `HandlerResource` action (2026-12-27), `WriteScript`'s
 * `script` the `text` of a write of kind `script`.
 */
function routed(
  compact: boolean,
  name: string,
  args: Record<string, unknown>,
): readonly [string, Record<string, unknown>] {
  const action = RESOURCE_ACTION_OF.get(name);
  if (!compact || action === undefined) return [name, args];
  if (name !== 'WriteScript') {
    return ['HandlerResource', { action, ...args }];
  }
  const { script, ...rest } = args;
  return ['HandlerResource', { action, kind: 'script', text: script, ...rest }];
}

async function session(
  transport: Transport,
  server: Started,
): Promise<Session> {
  const { client } = server;
  const compact = (await toolNames(server)).includes('HandlerResource');
  if (transport === 'stdio') {
    return {
      call: (name, args = {}) => call(client, ...routed(compact, name, args)),
      tools: () => toolNames(server),
    };
  }
  const opened = (await toolNames(server)).includes('SessionOpen')
    ? await call(client, 'SessionOpen', {})
    : await call(client, 'HandlerSession', { action: 'open' });
  const { state_handle } = z
    .object({ state_handle: z.string() })
    .parse(JSON.parse(opened.text));
  return {
    call: (name, args = {}) => {
      const [tool, given] = routed(compact, name, args);
      return call(client, tool, { ...given, state_handle });
    },
    tools: async () => {
      const own = await server.connect({ 'x-mcp-state-handle': state_handle });
      try {
        return (await own.listTools()).tools.map((tool) => tool.name);
      } finally {
        await own.close();
      }
    },
  };
}

const Switched = z.object({
  profile: z.string(),
  purpose: z.string().optional(),
  tools: z.array(z.string()),
});

/**
 * The switch to `name` as the session's server serves it: core's
 * `UseProfile`, compact's `HandlerHelp` `use_profile` (spec §7).
 */
async function switchTo(to: Session, name: string): Promise<Answer> {
  return (await to.tools()).includes('UseProfile')
    ? to.call('UseProfile', { name })
    : to.call('HandlerHelp', { action: 'use_profile', name });
}

async function switched(to: Session, name: string) {
  const answer = await switchTo(to, name);
  assert.equal(answer.isError, false, answer.text);
  return Switched.parse(JSON.parse(answer.text));
}

async function written(
  by: Session,
  text: string,
  scope = 'session',
  kind = 'profile',
): Promise<string> {
  const answer = await by.call('WriteResource', {
    kind,
    text,
    scope,
  });
  assert.equal(answer.isError, false, answer.text);
  return z.object({ uri: z.string() }).parse(JSON.parse(answer.text)).uri;
}

async function choices({ client }: Started): Promise<string> {
  const { messages } = await client.getPrompt({ name: 'choose-profile' });
  const content = messages[0]?.content;
  assert.ok(content?.type === 'text');
  return content.text;
}

const toolNames = async ({ client }: Started): Promise<string[]> =>
  (await client.listTools()).tools.map((tool) => tool.name);

const FAULTY = ownProfile({ name: 'broken', allow: ['GetClas'] });

for (const transport of TRANSPORTS) {
  describe(`own profiles at the start (${transport})`, () => {
    it('every fault of the config file, the access lists and the stored profiles in one line, each with its place', async () => {
      const named = await kept(FAULTY);
      const unnamed = await kept('tools: core\nallow-actions: [GetClass]\n');
      const taken = await kept(ownProfile({ name: 'team' }));
      await kept(ownProfile({ name: 'good' }));
      const line = await refused(
        transport,
        ['--profile=tiny', '--deny-actions=NoSuchTool'],
        'profiles:\n  team:\n    allow-actions: [GetProgra]\n',
      );
      for (const fault of [
        '--deny-actions names nothing among the core or compact tools: "NoSuchTool"',
        'Tool profile "team": profiles.team.allow-actions (config file) names nothing among the core tools: "GetProgra"',
        `Tool profile "broken" (${named.uri}, ${named.file}): allow-actions names nothing among the core tools: "GetClas"`,
        `Tool profile (${unnamed.uri}, ${unnamed.file}): name is missing`,
        `Tool profile "team" (${taken.uri}, ${taken.file}): the name "team" is taken by a profile of the config file`,
      ]) {
        assert.ok(line.includes(fault), line);
      }
      assert.ok(line.endsWith('; the server did not start'), line);
      assert.equal(line.includes('"good"'), false);
    });

    it('a stored fault alone stops the start, whatever profile is selected', async () => {
      const { uri, file } = await kept(FAULTY);
      for (const argv of [[], ['--profile=full'], ['--profile=broken']]) {
        assert.equal(
          await refused(transport, argv),
          `[MCP] Tool profile "broken" (${uri}, ${file}): allow-actions names nothing among the core tools: "GetClas"; the server did not start`,
        );
      }
    });

    it('a profile file that is no whole record stops the start, named by its file, with the other faults', async () => {
      const { file } = await kept(ownProfile({ name: 'cut' }));
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').slice(0, -20));
      const named = path.join(directory, 'profiles', 'mine.json');
      fs.writeFileSync(named, '{}');
      const broken = await kept(FAULTY);
      const line = await refused(transport);
      for (const each of [file, named]) {
        assert.ok(
          line.includes(
            `Tool profile (${each}): the file cannot be opened or is no whole record`,
          ),
          line,
        );
      }
      assert.ok(line.includes(`"broken" (${broken.uri}, ${broken.file})`));
    });

    it('a profile file that cannot be opened stops the start; one of another kind of file does not', async () => {
      const { file } = await kept(ownProfile({ name: 'closed' }));
      fs.writeFileSync(path.join(directory, 'profiles', 'notes.txt'), 'x');
      await (await started(transport)).stop();
      fs.chmodSync(file, 0o000);
      assert.equal(
        await refused(transport),
        `[MCP] Tool profile (${file}): the file cannot be opened or is no whole record; the server did not start`,
      );
    });

    it('without script runs the profiles of a configured directory are judged all the same', async () => {
      // The runner's own file is missing from the install.
      const { existsSync } = fs;
      mock.method(
        fsModule,
        'existsSync',
        (file: fs.PathLike) =>
          !(typeof file === 'string' && path.basename(file) === 'runner.js') &&
          existsSync(file),
      );
      const kept1 = await kept(FAULTY);
      const answer = await start(transport);
      if (!('exits' in answer)) {
        await answer.stop();
        assert.fail('the start went on');
      }
      assert.deepEqual(answer.exits, [1]);
      assert.ok(
        answer.lines.some((line) =>
          line.includes(`"broken" (${kept1.uri}, ${kept1.file})`),
        ),
        answer.lines.join('\n'),
      );
      fs.rmSync(kept1.file);
      const server = await started(transport);
      try {
        assert.equal((await toolNames(server)).includes('RunScript'), false);
      } finally {
        await server.stop();
      }
    });

    for (const form of ['--deny-actions', '--script-only-actions']) {
      it(`${form}=UseProfile: the switch is not served and not callable`, async () => {
        for (const argv of [[], ['--profile=support']]) {
          const server = await started(transport, [
            ...argv,
            `${form}=UseProfile`,
          ]);
          try {
            const own = await session(transport, server);
            assert.equal((await own.tools()).includes('UseProfile'), false);
            const answer = await own.call('UseProfile', { name: 'tiny' });
            assert.equal(answer.isError, true);
            await assert.rejects(choices(server));
          } finally {
            await server.stop();
          }
        }
      });
    }

    it('an allow list that does not name UseProfile changes nothing of the switch', async () => {
      const server = await started(transport, ['--allow-actions=GetClass']);
      try {
        assert.ok((await toolNames(server)).includes('UseProfile'));
      } finally {
        await server.stop();
      }
    });

    it("the other family's profile is no fault and cannot be started with", async () => {
      await kept(
        ownProfile({ name: 'other', tools: 'compact', allow: ['HandlerRead'] }),
      );
      await (await started(transport)).stop();
      const line = await refused(transport, ['--profile=other']);
      assert.ok(line.includes('Tool profile "other": no such profile'), line);
    });

    it('a store that cannot be read stops the start, with the faults of the config file', async () => {
      await kept(ownProfile());
      fs.chmodSync(path.join(directory, 'profiles'), 0o000);
      const line = await refused(transport);
      assert.equal(
        line,
        '[MCP] the resource store could not be read, so the tool profiles and prompts kept in it could not be checked; the server did not start',
      );
      const both = await refused(
        transport,
        [],
        'profiles:\n  team:\n    allow-actions: [GetProgra]\n',
      );
      assert.ok(both.includes('"GetProgra"'), both);
      assert.ok(both.includes('the resource store could not be read'), both);
    });

    it('an existing, empty, read-only directory starts, with script runs and without, and stays empty', {
      skip:
        (process.platform === 'win32' || process.getuid?.() === 0) &&
        'permissions do not hold',
    }, async () => {
      fs.mkdirSync(directory, { mode: 0o500 });
      const noRuns: ToolSets = {
        ...coreToolSets,
        rw: { ...coreToolSets.rw, scriptRuns: false },
      };
      for (const tools of [coreToolSets, noRuns]) {
        const server = await started(transport, [], undefined, tools);
        try {
          assert.equal(
            (await toolNames(server)).includes('WriteResource'),
            tools === coreToolSets,
          );
        } finally {
          await server.stop();
        }
        assert.deepEqual(fs.readdirSync(directory), []);
      }
    });

    it('where no script runs, a directory not there is not made', async () => {
      const noRuns: ToolSets = {
        ...coreToolSets,
        rw: { ...coreToolSets.rw, scriptRuns: false },
      };
      await (await started(transport, [], undefined, noRuns)).stop();
      assert.equal(fs.existsSync(directory), false);
    });

    it('a resource directory that cannot be used hides no fault of the config file', async () => {
      fs.writeFileSync(directory, 'a file');
      const answer = await start(
        transport,
        [],
        'profiles:\n  team:\n    allow-actions: [GetProgra]\n',
      );
      assert.ok('exits' in answer);
      assert.deepEqual(answer.exits, [1]);
      assert.ok(
        answer.lines.some((line) => line.includes('"GetProgra"')),
        answer.lines.join('\n'),
      );
    });

    it('--profile takes a stored one: its tools, its line at the start, and the way back to it', async () => {
      await kept(
        ownProfile({ name: 'my-reads', allow: ['GetClass', 'GetSqlQuery'] }),
      );
      const server = await started(transport, ['--profile=my-reads']);
      try {
        const tools = await toolNames(server);
        assert.ok(tools.includes('GetClass'));
        assert.ok(tools.includes('UseProfile'));
        assert.equal(tools.includes('GetProgram'), false);
        assert.equal(tools.includes('GetSqlQuery'), false);
        assert.ok(
          server.lines.some((line) => line.includes('tool profile: my-reads')),
          server.lines.join('\n'),
        );
        const text = await choices(server);
        assert.ok(text.includes('served at the start: `my-reads`'), text);
        assert.ok(text.includes('- `my-reads`'), text);
      } finally {
        await server.stop();
      }
    });

    it('the instructions name a profile of the user’s own and what it is for', async () => {
      await kept(`${ownProfile()}purpose: Reads one class\n`);
      for (const [name, purpose, yaml] of [
        ['my-reads', 'Reads one class', undefined],
        [
          'team',
          'Reads for the team',
          'profiles:\n  team:\n    purpose: Reads for the team\n    allow-actions: [GetProgram]\n',
        ],
      ] as const) {
        const server = await started(transport, [`--profile=${name}`], yaml);
        try {
          const instructions = server.client.getInstructions() ?? '';
          assert.ok(instructions.includes(name), instructions);
          assert.ok(instructions.includes(purpose), instructions);
        } finally {
          await server.stop();
        }
      }
    });

    it('--profile with a stored one that leaves this launch no tool stops the start, naming its entries', async () => {
      await kept(ownProfile({ name: 'data', allow: ['GetSqlQuery'] }));
      await (await started(transport)).stop();
      assert.equal(
        await refused(transport, ['--profile=data']),
        '[MCP] Tool profile "data": it leaves this tool set no tool: this launch does not serve GetSqlQuery; the server did not start',
      );
    });

    it('an unknown name is answered with the names there are', async () => {
      await kept(ownProfile({ name: 'my-reads' }));
      const line = await refused(
        transport,
        ['--profile=my-read'],
        'profiles:\n  team:\n    allow-actions: [GetProgram]\n',
      );
      assert.ok(line.includes('Tool profile "my-read": no such profile'), line);
      for (const name of ['tiny', 'full', 'support', 'team', 'my-reads']) {
        assert.ok(line.includes(name), `${name}: ${line}`);
      }
    });

    it('a config-file profile states its purpose: shown where a profile is chosen and at the switch', async () => {
      const server = await started(
        transport,
        [],
        'profiles:\n  team:\n    purpose: " Reads for the team "\n    allow-actions: [GetProgram]\n',
      );
      try {
        assert.ok(
          (await choices(server)).includes('- `team` — Reads for the team\n'),
        );
        // Listed as the configuration's, not among the shipped ones.
        assert.ok(
          (await choices(server)).includes(
            "this server's configuration:\n- `team` — ",
          ),
        );
        const own = await session(transport, server);
        const answer = await switched(own, 'team');
        assert.equal(answer.purpose, 'Reads for the team');
        assert.ok(answer.tools.includes('GetProgram'));
      } finally {
        await server.stop();
      }
      const line = await refused(
        transport,
        [],
        'profiles:\n  team:\n    purpose: "two\\nlines"\n    allow-actions: [GetProgram]\n',
      );
      assert.equal(
        line,
        '[MCP] Tool profile "team": Invalid profiles.team (config file): purpose is not one line of text; the server did not start',
      );
    });
  });

  describe(`own profiles at the switch (${transport})`, () => {
    it('one saved in the session is usable at once, by its purpose; the answer names it', async () => {
      const server = await started(transport);
      try {
        const own = await session(transport, server);
        await written(own, `purpose: What I read\n${ownProfile()}`);
        const answer = await switched(own, 'my-reads');
        assert.equal(answer.profile, 'my-reads');
        assert.equal(answer.purpose, 'What I read');
        assert.deepEqual(
          answer.tools.filter((tool) => tool.startsWith('Get')),
          ['GetClass'],
        );
      } finally {
        await server.stop();
      }
    });

    it('a shipped profile is answered with its purpose too', async () => {
      const server = await started(transport);
      try {
        const own = await session(transport, server);
        const { purpose } = await switched(own, 'support');
        assert.ok(purpose !== undefined && purpose !== '');
        assert.ok((await choices(server)).includes(purpose));
      } finally {
        await server.stop();
      }
    });

    it('an unknown name is answered with the names there are, the tools kept', async () => {
      const server = await started(transport);
      try {
        const own = await session(transport, server);
        await written(own, ownProfile());
        await switched(own, 'my-reads');
        const answer = await own.call('UseProfile', { name: 'my-read' });
        assert.equal(answer.isError, true);
        for (const name of ['"my-read"', 'tiny', 'support', 'my-reads']) {
          assert.ok(answer.text.includes(name), answer.text);
        }
        assert.equal(
          (await own.call('UseProfile', { name: 'full' })).isError,
          true,
        );
        const again = await switched(own, 'my-reads');
        assert.ok(again.tools.includes('GetClass'));
      } finally {
        await server.stop();
      }
    });

    it('one that became faulty is refused with its faults and its URI, never a path; the tools stay', async () => {
      const server = await started(transport);
      try {
        const own = await session(transport, server);
        await written(own, ownProfile());
        await switched(own, 'my-reads');
        const before = await own.tools();
        assert.ok(before.includes('GetClass'));
        const { uri } = await kept(FAULTY);
        const answer = await own.call('UseProfile', { name: 'broken' });
        assert.equal(answer.isError, true);
        assert.ok(
          answer.text.includes(
            `Tool profile "broken" (${uri}): allow-actions names nothing among the core tools: "GetClas"`,
          ),
          answer.text,
        );
        assert.equal(answer.text.includes(directory), false);
        assert.deepEqual(await own.tools(), before);
        const choice = await choices(server);
        assert.equal(choice.includes('broken'), false);
      } finally {
        await server.stop();
      }
    });

    it('naming the profile in use applies its changed text', async () => {
      const keeps = ['WriteResource', 'DiscardResource'];
      const server = await started(transport);
      try {
        const own = await session(transport, server);
        const uri = await written(
          own,
          ownProfile({ allow: ['GetClass', ...keeps] }),
        );
        const first = await switched(own, 'my-reads');
        assert.ok(first.tools.includes('GetClass'));
        await own.call('DiscardResource', { uri });
        await written(own, ownProfile({ allow: ['GetProgram', ...keeps] }));
        const second = await switched(own, 'my-reads');
        assert.ok(second.tools.includes('GetProgram'));
        assert.equal(second.tools.includes('GetClass'), false);
      } finally {
        await server.stop();
      }
    });

    it('a store that cannot be read: the switch to an own one is refused in fixed words, a shipped one is served', async () => {
      const server = await started(transport);
      try {
        const own = await session(transport, server);
        await written(own, ownProfile(), 'global');
        fs.chmodSync(path.join(directory, 'profiles'), 0o000);
        const answer = await own.call('UseProfile', { name: 'my-reads' });
        assert.equal(answer.isError, true);
        assert.ok(
          answer.text.includes('resource storage is unavailable'),
          answer.text,
        );
        assert.equal(answer.text.includes(directory), false);
        await switched(own, 'support');
      } finally {
        await server.stop();
      }
    });

    it('one this launch serves no tool of is refused by name and not offered', async () => {
      await kept(ownProfile({ name: 'data', allow: ['GetSqlQuery'] }));
      const server = await started(transport);
      try {
        assert.equal((await choices(server)).includes('`data`'), false);
        const own = await session(transport, server);
        const answer = await own.call('UseProfile', { name: 'data' });
        assert.equal(answer.isError, true);
        assert.ok(
          answer.text.includes(
            'Tool profile "data": it leaves this tool set no tool: this launch does not serve GetSqlQuery',
          ),
          answer.text,
        );
      } finally {
        await server.stop();
      }
    });

    it('the restrictions hold over an own profile', async () => {
      const server = await started(transport, ['--deny-actions=GetClass']);
      try {
        const own = await session(transport, server);
        await written(own, ownProfile({ allow: ['GetClass', 'GetProgram'] }));
        const { tools } = await switched(own, 'my-reads');
        assert.ok(tools.includes('GetProgram'));
        assert.equal(tools.includes('GetClass'), false);
        const listed = await own.tools();
        assert.ok(listed.includes('GetProgram'));
        assert.equal(listed.includes('GetClass'), false);
        const answer = await own.call('GetClass', { class_name: 'ZCL_A' });
        assert.equal(answer.isError, true);
        assert.ok(answer.text.includes('Tool GetClass not found'), answer.text);
      } finally {
        await server.stop();
      }
    });

    it('the listed tool takes any name, names the fixed profiles and says own ones are taken too', async () => {
      const server = await started(transport);
      try {
        const tool = (await server.client.listTools()).tools.find(
          ({ name }) => name === 'UseProfile',
        );
        const { properties } = z
          .object({
            properties: z.object({
              name: z.object({ type: z.string(), enum: z.never().optional() }),
            }),
          })
          .parse(tool?.inputSchema);
        assert.equal(properties.name.type, 'string');
        assert.ok(tool?.description?.includes('support'));
        assert.ok(
          tool?.description?.includes(
            'A tool profile kept as a resource (kind profile) is taken by its name too',
          ),
          tool?.description,
        );
      } finally {
        await server.stop();
      }
    });
  });
}

describe('naming the profile of the start', () => {
  it('changes nothing while its text is the same; a changed one is applied, the list change told once', async () => {
    const { file } = await kept(ownProfile());
    const server = await started('stdio', ['--profile=my-reads']);
    try {
      let changes = 0;
      server.client.setNotificationHandler(
        ToolListChangedNotificationSchema,
        () => {
          changes += 1;
        },
      );
      const own = await session('stdio', server);
      await switched(own, 'my-reads');
      assert.equal(changes, 0);
      fs.rmSync(file);
      await kept(ownProfile({ allow: ['GetProgram'] }));
      const { tools } = await switched(own, 'my-reads');
      assert.ok(tools.includes('GetProgram'));
      assert.equal(tools.includes('GetClass'), false);
      assert.deepEqual((await toolNames(server)).sort(), [...tools].sort());
      assert.equal(changes, 1);
    } finally {
      await server.stop();
    }
  });
});

describe('whose own profiles are seen', () => {
  it('stdio: choose-profile lists the session’s and the global ones, as the user’s own', async () => {
    await kept(`purpose: For everyone\n${ownProfile({ name: 'shared' })}`);
    const server = await started('stdio');
    try {
      const own = await session('stdio', server);
      await written(own, ownProfile({ name: 'mine' }));
      const text = await choices(server);
      assert.ok(text.includes('- `shared` — For everyone'), text);
      assert.ok(text.includes('- `mine`'), text);
      assert.ok(text.includes('\nkept as resources:\n'), text);
    } finally {
      await server.stop();
    }
  });

  it('http: a session’s is another’s unknown; choose-profile lists the global ones only', async () => {
    const server = await started('http');
    try {
      const alice = await session('http', server);
      const bob = await session('http', server);
      await written(alice, ownProfile({ name: 'mine' }));
      await written(alice, ownProfile({ name: 'shared' }), 'global');
      await switched(alice, 'mine');
      const unknown = await bob.call('UseProfile', { name: 'mine' });
      assert.equal(unknown.isError, true);
      assert.ok(unknown.text.includes('shared'), unknown.text);
      await switched(bob, 'shared');
      const text = await choices(server);
      assert.ok(text.includes('- `shared`'), text);
      assert.equal(text.includes('`mine`'), false);
    } finally {
      await server.stop();
    }
  });

  it('compact: its own family’s profiles alone, at the start and at the switch', async () => {
    await kept(ownProfile({ name: 'core-reads' }));
    await kept(
      ownProfile({
        name: 'classes',
        tools: 'compact',
        allow: ['HandlerRead.CLASS'],
      }),
    );
    const server = await started(
      'stdio',
      ['--profile=classes'],
      undefined,
      compactToolSets,
    );
    try {
      assert.ok((await toolNames(server)).includes('HandlerRead'));
      const own = await session('stdio', server);
      const other = await switchTo(own, 'core-reads');
      assert.equal(other.isError, true);
      assert.ok(other.text.includes('there are: '), other.text);
      assert.equal((await choices(server)).includes('core-reads'), false);
    } finally {
      await server.stop();
    }
  });
});

const Found = z.object({
  matches: z.array(
    z.object({
      uri: z.string(),
      kind: z.string(),
      title: z.string(),
      description: z.string(),
    }),
  ),
});

async function found(by: Session, args: Record<string, unknown>) {
  const answer = await by.call('FindGuide', args);
  assert.equal(answer.isError, false, answer.text);
  return Found.parse(JSON.parse(answer.text)).matches;
}

/** The own guides among all `FindGuide` finds. */
const ownFound = async (by: Session) =>
  (await found(by, {})).filter(({ kind }) => kind === 'own');

/** An own guide as `FindGuide` answers it. */
const ownMatch = (uri: string) => ({
  uri,
  kind: 'own',
  title: 'order-change',
  description: 'What a change of an order class affects',
});

/** The session `client` is served outside a long session (`http`); on stdio its one session. */
const asIs = ({ client }: Started): Session => ({
  call: (name, args = {}) => call(client, name, args),
  tools: () => assert.fail('not asked'),
});

for (const transport of TRANSPORTS) {
  describe(`own guides (${transport})`, () => {
    it('FindGuide finds one just written by its name and description, beside the shipped pages; its text is not searched', async () => {
      const server = await started(transport);
      try {
        const own = await session(transport, server);
        const uri = await written(own, OWN_GUIDE, 'session', 'guide');
        const all = await found(own, {});
        assert.deepEqual(all.at(-1), ownMatch(uri));
        assert.ok(all.some((page) => page.uri === 'mcp-abap://guide/index'));
        const impact = await found(own, { query: 'change' });
        assert.ok(impact.some((page) => page.kind !== 'own'));
        assert.ok(impact.some((page) => page.uri === uri));
        assert.deepEqual(await ownFound(own), [ownMatch(uri)]);
        assert.deepEqual(await found(own, { query: 'ORDER-change affects' }), [
          ownMatch(uri),
        ]);
        for (const query of ['Say who is affected', uri]) {
          assert.deepEqual(await found(own, { query }), [], query);
        }
        // Words are all it takes: what a match is stands in its answer.
        const tool = (await server.client.listTools()).tools.find(
          ({ name }) => name === 'FindGuide',
        );
        assert.deepEqual(
          Object.keys(tool?.inputSchema.properties ?? {}).filter(
            (name) => name !== 'state_handle',
          ),
          ['query'],
        );
      } finally {
        await server.stop();
      }
    });

    it('ReadGuide reads it as written; one discarded is found and read no more', async () => {
      const server = await started(transport);
      try {
        const own = await session(transport, server);
        const uri = await written(own, OWN_GUIDE, 'session', 'guide');
        const read = await own.call('ReadGuide', { uri });
        assert.equal(read.isError, false, read.text);
        assert.deepEqual(JSON.parse(read.text), {
          uri,
          kind: 'own',
          text: OWN_GUIDE,
        });
        await own.call('DiscardResource', { uri });
        assert.deepEqual(await ownFound(own), []);
        assert.equal((await own.call('ReadGuide', { uri })).isError, true);
      } finally {
        await server.stop();
      }
    });

    it('ReadGuide takes any URI; one that is no guide’s is answered in words that name FindGuide', async () => {
      const { uri: script } = await kept('return 1;', 'script');
      const server = await started(transport);
      try {
        const tool = (await server.client.listTools()).tools.find(
          ({ name }) => name === 'ReadGuide',
        );
        z.object({
          properties: z.object({
            uri: z.strictObject({
              type: z.literal('string'),
              description: z.string(),
            }),
          }),
        }).parse(tool?.inputSchema);
        const own = await session(transport, server);
        const profile = await written(own, ownProfile());
        const answers = new Set<string>();
        for (const uri of [
          'mcp-abap://guide/no-such-page',
          'mcp-abap://library/no-such.js',
          script,
          profile,
          script.slice(0, -4),
          'x',
        ]) {
          const answer = await own.call('ReadGuide', { uri });
          assert.equal(answer.isError, true, uri);
          assert.equal(answer.text.includes(uri), false, uri);
          answers.add(answer.text);
        }
        assert.equal(answers.size, 1);
        const [words] = answers;
        assert.ok(words?.includes('guide_not_available'), words);
        assert.ok(words.includes('FindGuide'), words);
      } finally {
        await server.stop();
      }
    });

    it('a faulty one kept before stops nothing: FindGuide leaves it out, ReadGuide reads it', async () => {
      const texts = [
        'no frontmatter',
        '---\nname: [\n---\nx',
        '---\nname: order-change\n---\nx',
      ];
      const uris = await Promise.all(
        texts.map(async (text) => (await kept(text, 'guide')).uri),
      );
      const good = await kept(OWN_GUIDE, 'guide');
      const server = await started(transport);
      try {
        const own = await session(transport, server);
        assert.deepEqual(await ownFound(own), [ownMatch(good.uri)]);
        for (const [index, uri] of uris.entries()) {
          const answer = await own.call('ReadGuide', { uri });
          assert.equal(answer.isError, false, answer.text);
          assert.equal(JSON.parse(answer.text).text, texts[index]);
        }
      } finally {
        await server.stop();
      }
    });

    it('a store that cannot be read: the shipped pages are found all the same, and one line says so of the own ones', async () => {
      await kept(OWN_GUIDE, 'guide');
      const server = await started(transport);
      try {
        const own = await session(transport, server);
        const all = await found(own, {});
        const guides = path.join(directory, 'guides');
        fs.renameSync(guides, path.join(directory, 'moved'));
        fs.writeFileSync(guides, 'no directory');
        const answer = await own.call('FindGuide', {});
        assert.equal(answer.isError, false, answer.text);
        const { matches, note } = Found.extend({ note: z.string() }).parse(
          JSON.parse(answer.text),
        );
        assert.deepEqual(matches, all.slice(0, -1));
        assert.equal(note, OWN_GUIDES_UNREAD_WORDS);
        assert.equal(note.includes('\n'), false);
        // With words of the task it says so too.
        const asked = await own.call('FindGuide', { query: 'index' });
        assert.equal(JSON.parse(asked.text).note, OWN_GUIDES_UNREAD_WORDS);
      } finally {
        await server.stop();
      }
    });

    it('with the guides off no guide tool is served and ReadResource reads it', async () => {
      const server = await started(transport, ['--guides=off']);
      try {
        const names = await toolNames(server);
        assert.equal(names.includes('FindGuide'), false);
        assert.equal(names.includes('ReadGuide'), false);
        const own = await session(transport, server);
        const uri = await written(own, OWN_GUIDE, 'session', 'guide');
        const answer = await own.call('ReadResource', { uri });
        assert.equal(answer.isError, false, answer.text);
        assert.equal(JSON.parse(answer.text).text, OWN_GUIDE);
      } finally {
        await server.stop();
      }
    });
  });
}

it('http: a session’s guide is not available to another session, nor outside one, which reaches the global ones', async () => {
  const server = await started('http');
  try {
    const alice = await session('http', server);
    const bob = await session('http', server);
    const mine = await written(alice, OWN_GUIDE, 'session', 'guide');
    const shared = await written(alice, OWN_GUIDE, 'global', 'guide');
    const alices = await ownFound(alice);
    assert.deepEqual(
      alices.map((page) => page.uri).sort(),
      [mine, shared].sort(),
    );
    for (const other of [bob, asIs(server)]) {
      assert.deepEqual(await ownFound(other), [ownMatch(shared)]);
      const read = await other.call('ReadGuide', { uri: shared });
      assert.equal(read.isError, false, read.text);
      const refusal = await other.call('ReadGuide', { uri: mine });
      assert.equal(refusal.isError, true);
      const unknown = await other.call('ReadGuide', {
        uri: 'mcp-abap://guide/no-such-page',
      });
      assert.equal(refusal.text, unknown.text);
    }
  } finally {
    await server.stop();
  }
});

/** The prompts `client` is listed, by name. */
const promptNames = async (client: Client): Promise<string[]> =>
  (await client.listPrompts()).prompts.map((prompt) => prompt.name);

/** The text `client` gets for the prompt `name`. */
async function promptTextOf(
  client: Client,
  name: string,
  args: Record<string, string> = {},
): Promise<string> {
  const { messages } = await client.getPrompt({ name, arguments: args });
  assert.equal(messages.length, 1);
  const content = messages[0]?.content;
  assert.ok(content?.type === 'text');
  return content.text;
}

const refusedGet = (client: Client, name: string, words: string) =>
  assert.rejects(client.getPrompt({ name }), (error) => {
    assert.ok(error instanceof Error);
    assert.ok(error.message.includes(words), error.message);
    return true;
  });

/** The words of a prompt `text` refused at its write. */
async function notStored(
  by: Session,
  text: string,
  scope = 'global',
): Promise<string> {
  const answer = await by.call('WriteResource', {
    kind: 'prompt',
    text,
    scope,
  });
  assert.equal(answer.isError, true, answer.text);
  const { error, message } = JSON.parse(answer.text);
  assert.equal(error, 'resource_content_invalid');
  assert.ok(message.startsWith('the prompt was not stored: '), message);
  assert.ok(message.includes('A prompt is '), message);
  return message;
}

const ABAP = `REPORT zexample.
FIELD-SYMBOLS <fs> TYPE any.
--- not a fence
<goal>{{name}} & "more"</goal>
`;

for (const transport of TRANSPORTS) {
  describe(`own prompts (${transport})`, () => {
    it('one just stored is listed beside the server’s and got with its goal, the values, the profile and the guides', async () => {
      const server = await started(transport);
      try {
        const own = await session(transport, server);
        const before = await promptNames(server.client);
        assert.ok(before.includes('choose-profile'));
        await written(own, ownProfile(), 'global');
        const guide = await written(own, OWN_GUIDE, 'global', 'guide');
        await written(
          own,
          ownPrompt(
            [
              'name: check-order-change',
              'description: What a change of an order class affects',
              'tools: core',
              'arguments:',
              '  - name: object',
              '    description: The class changed',
              '    required: true',
              '  - name: depth',
              'profile: my-reads',
              `guides: ["${guide}", "mcp-abap://guide/index"]`,
            ],
            ABAP,
          ),
          'global',
          'prompt',
        );
        const { prompts } = await server.client.listPrompts();
        assert.deepEqual(
          prompts.map((prompt) => prompt.name),
          [...before, 'check-order-change'],
        );
        assert.deepEqual(prompts.at(-1), {
          name: 'check-order-change',
          description: 'What a change of an order class affects',
          arguments: [
            {
              name: 'object',
              description: 'The class changed',
              required: true,
            },
            { name: 'depth', required: false },
          ],
        });
        assert.equal(
          await promptTextOf(server.client, 'check-order-change', {
            object: 'ZCL_<A> "x"',
          }),
          [
            'First call UseProfile with the profile in <profile>: it gives you the tools the goal needs. Read the guides in <guides> before you start. Reach the goal in <goal> with the tools of this server.',
            '',
            '<goal>',
            `${ABAP}</goal>`,
            '',
            '<arguments>',
            '<argument name="object">ZCL_<A> "x"</argument>',
            '</arguments>',
            '',
            '<profile>',
            'my-reads',
            '</profile>',
            '',
            '<guides>',
            `<guide>${guide}</guide>`,
            '<guide>mcp-abap://guide/index</guide>',
            '</guides>',
          ].join('\n'),
        );
        await refusedGet(
          server.client,
          'check-order-change',
          'check-order-change: object is required',
        );
        const { completion } = await server.client.complete({
          ref: { type: 'ref/prompt', name: 'check-order-change' },
          argument: { name: 'object', value: 'Z' },
        });
        assert.deepEqual(completion.values, []);
      } finally {
        await server.stop();
      }
    });

    it('one kept before the start is served; a frontmatter with a name alone is enough; a discarded one is gone', async () => {
      const { uri } = await kept(ownPrompt(['name: mine'], 'Do it.'), 'prompt');
      const server = await started(transport);
      try {
        assert.ok((await promptNames(server.client)).includes('mine'));
        assert.equal(
          await promptTextOf(server.client, 'mine'),
          'Reach the goal in <goal> with the tools of this server.\n\n<goal>\nDo it.\n</goal>',
        );
        const own = await session(transport, server);
        const answer = await own.call('DiscardResource', { uri });
        assert.equal(answer.isError, false, answer.text);
        assert.equal(
          (await promptNames(server.client)).includes('mine'),
          false,
        );
        await refusedGet(server.client, 'mine', 'Prompt mine not found');
      } finally {
        await server.stop();
      }
    });

    it('a text without a frontmatter, or without a name, is stored without a word and not listed; ABAP and tags are no matter', async () => {
      const server = await started(transport);
      const texts = [
        'Explain <this>.',
        ABAP,
        ownPrompt(['description: no name'], ABAP),
      ];
      try {
        const before = await promptNames(server.client);
        const own = await session(transport, server);
        for (const text of texts) {
          const uri = await written(own, text, 'global', 'prompt');
          const read = await own.call('ReadResource', { uri });
          assert.equal(JSON.parse(read.text).text, text);
        }
        assert.deepEqual(await promptNames(server.client), before);
      } finally {
        await server.stop();
      }
      await (await started(transport)).stop();
    });

    it('a write is refused naming every fault of the frontmatter', async () => {
      const server = await started(transport);
      try {
        const own = await session(transport, server);
        await written(own, ownPrompt(), 'global', 'prompt');
        const all = await notStored(
          own,
          ownPrompt([
            'name: check-order-change',
            'description: [x]',
            'model: opus',
            'tools: core',
            'arguments:',
            '  - name: a',
            '  - name: a',
            '    required: maybe',
            '    type: string',
            '  - text',
            'profile: none-such',
            'guides: [mcp-abap://resource/0123456789abcdef0123456789abcdef]',
          ]),
        );
        for (const fault of [
          '"model" is no key of a prompt',
          'description is not text: put it in quotes',
          'argument "a" stands twice',
          'argument "a": required is neither true nor false',
          'argument "a": "type" is no key of an argument',
          'arguments holds an entry that is no mapping',
          'there is no tool profile "none-such"',
          'there is no guide mcp-abap://resource/0123456789abcdef0123456789abcdef',
          'the name "check-order-change" is taken by the stored prompt mcp-abap://resource/',
        ]) {
          assert.ok(all.includes(fault), `${fault}\nin ${all}`);
        }
        for (const [lines, fault] of [
          [['name: choose-profile'], 'is taken by a prompt of the server'],
          [['name: where_used'], 'is taken by a prompt of the server'],
          [['name: analysis-where-used'], 'is taken by a prompt of the server'],
          [['name: 12'], 'name is not text: put it in quotes'],
          [['name: "  "'], 'name is empty'],
          [['name: x', 'tools: both'], 'tools is neither core nor compact'],
          [['name: x', 'tools: compact'], 'this server serves the core tools'],
          [['name: x', 'guides: x'], 'guides is no list'],
          [['name: x', 'arguments: x'], 'arguments is no list'],
          [
            ['name: x', 'tools: core', 'profile: full'],
            'there is no tool profile "full"',
          ],
          [['name: ['], 'the frontmatter is not valid YAML'],
        ] as const) {
          const answer = await notStored(own, ownPrompt(lines));
          assert.ok(answer.includes(fault), `${fault}\nin ${answer}`);
        }
        assert.ok(
          (await notStored(own, '---\nname: x\n')).includes(
            'the frontmatter has no closing line ---',
          ),
        );
      } finally {
        await server.stop();
      }
    });

    it('a prompt for both families names a shipped profile alone', async () => {
      await kept(ownProfile());
      const server = await started(transport);
      try {
        const own = await session(transport, server);
        const answer = await notStored(
          own,
          ownPrompt(['name: x', 'profile: my-reads']),
        );
        assert.ok(
          answer.includes('state tools, or name a shipped one'),
          answer,
        );
        await written(
          own,
          ownPrompt(['name: x', 'profile: support']),
          'global',
          'prompt',
        );
      } finally {
        await server.stop();
      }
    });

    it('a prompt of every session names no guide or profile of one session', async () => {
      const server = await started(transport);
      try {
        const own = await session(transport, server);
        const guide = await written(own, OWN_GUIDE, 'session', 'guide');
        await written(own, ownProfile());
        const text = ownPrompt([
          'name: x',
          'tools: core',
          'profile: my-reads',
          `guides: ["${guide}"]`,
        ]);
        const answer = await notStored(own, text);
        assert.ok(
          answer.includes(
            `the guide ${guide} is kept for this session alone, the prompt is not`,
          ),
          answer,
        );
        assert.ok(
          answer.includes(
            'the tool profile "my-reads" is kept for this session alone, the prompt is not',
          ),
          answer,
        );
        await written(own, text, 'session', 'prompt');
      } finally {
        await server.stop();
      }
    });

    it('a guide or a profile a stored prompt names is not discarded: the prompt is named; without it, it is', async () => {
      const server = await started(transport);
      try {
        const own = await session(transport, server);
        const guide = await written(own, OWN_GUIDE, 'global', 'guide');
        const profile = await written(own, ownProfile(), 'global');
        const prompt = await written(
          own,
          ownPrompt([
            'name: mine',
            'tools: core',
            'profile: my-reads',
            `guides: ["${guide}"]`,
          ]),
          'global',
          'prompt',
        );
        for (const uri of [guide, profile]) {
          const answer = await own.call('DiscardResource', { uri });
          assert.equal(answer.isError, true, answer.text);
          assert.deepEqual(JSON.parse(answer.text), {
            error: 'resource_in_use',
            message: `nothing was discarded: the prompt "mine" (${prompt}) names it; discard that first`,
          });
          assert.equal(
            (await own.call('ReadResource', { uri })).isError,
            false,
          );
        }
        for (const uri of [prompt, guide, profile]) {
          const answer = await own.call('DiscardResource', { uri });
          assert.equal(answer.isError, false, answer.text);
        }
      } finally {
        await server.stop();
      }
    });

    it('a start says every fault of the stored prompts with those of the profiles, each with its place', async () => {
      const profile = await kept(FAULTY);
      const unknown = await kept(
        ownPrompt(['name: one', 'guides: [mcp-abap://guide/no-such]']),
        'prompt',
      );
      const taken = await kept(ownPrompt(['name: choose-profile']), 'prompt');
      const nameless = await kept(ownPrompt(['model: x']), 'prompt');
      const broken = path.join(directory, 'prompts', 'half.json');
      fs.writeFileSync(broken, '{');
      await kept(ABAP, 'prompt');
      const line = await refused(transport);
      for (const fault of [
        `Tool profile "broken" (${profile.uri}, ${profile.file}): `,
        `Prompt "one" (${unknown.uri}, ${unknown.file}): there is no guide mcp-abap://guide/no-such`,
        `Prompt "choose-profile" (${taken.uri}, ${taken.file}): the name "choose-profile" is taken by a prompt of the server`,
        `Prompt (${nameless.uri}, ${nameless.file}): "model" is no key of a prompt`,
        `Prompt (${broken}): the file cannot be opened or is no whole record`,
      ]) {
        assert.ok(line.includes(fault), `${fault}\nin ${line}`);
      }
    });

    it('a prompt of the other family is neither listed nor a fault at the start, whatever it names', async () => {
      await kept(
        ownPrompt(['name: other', 'tools: compact', 'profile: none-such']),
        'prompt',
      );
      await kept(ownPrompt(['name: both']), 'prompt');
      for (const [tools, listed] of [
        [coreToolSets, true],
        [compactToolSets, false],
      ] as const) {
        if (!listed) {
          const line = await refused(transport, [], undefined, tools);
          assert.ok(line.includes('there is no tool profile "none-such"'));
          continue;
        }
        const server = await started(transport, [], undefined, tools);
        try {
          const names = await promptNames(server.client);
          assert.ok(names.includes('both'));
          assert.equal(names.includes('other'), false);
          await refusedGet(server.client, 'other', 'Prompt other not found');
        } finally {
          await server.stop();
        }
      }
    });

    it('a name is checked against the stored prompts a server of either family would meet it beside', async () => {
      await kept(ownPrompt(['name: across', 'tools: compact']), 'prompt');
      const server = await started(transport);
      try {
        const own = await session(transport, server);
        const answer = await notStored(own, ownPrompt(['name: across']));
        assert.ok(
          answer.includes('the name "across" is taken by the stored prompt '),
          answer,
        );
        // Of the other family alone: no server meets both.
        await written(
          own,
          ownPrompt(['name: across', 'tools: core']),
          'global',
          'prompt',
        );
        await written(own, ownPrompt(['name: both']), 'global', 'prompt');
        await notStored(own, ownPrompt(['name: both', 'tools: core']));
      } finally {
        await server.stop();
      }
      for (const tools of [coreToolSets, compactToolSets]) {
        await (await started(transport, [], undefined, tools)).stop();
      }
    });

    it('a resource directory that cannot be used is told with the other faults, also without script runs', async () => {
      const file = path.join(root, 'a-file');
      fs.writeFileSync(file, '');
      const noRuns: ToolSets = {
        ...coreToolSets,
        rw: { ...coreToolSets.rw, scriptRuns: false },
      };
      for (const used of [
        file,
        // Windows answers a path below a file as one that is not there.
        ...(process.platform === 'win32' ? [] : [path.join(file, 'below')]),
      ]) {
        process.env.MCP_RESOURCE_DIR = used;
        for (const tools of [coreToolSets, noRuns]) {
          const line = await refused(
            transport,
            [],
            'profiles:\n  mine:\n    deny: [x]\n',
            tools,
          );
          assert.ok(line.includes('Tool profile "mine": '), line);
          assert.ok(line.includes('; MCP_RESOURCE_DIR: '), line);
          assert.ok(line.endsWith('; the server did not start'), line);
          assert.equal(line.includes(root), false, line);
        }
      }
    });

    it('where UseProfile is not served, only the prompts of the profile in use are listed, and none asks for a switch', async () => {
      await kept(ownPrompt(['name: here', 'profile: support']), 'prompt');
      await kept(ownPrompt(['name: there', 'profile: tiny']), 'prompt');
      await kept(ownPrompt(['name: any']), 'prompt');
      const server = await started(transport, [
        '--profile=support',
        '--deny-actions=UseProfile',
      ]);
      try {
        const names = await promptNames(server.client);
        assert.deepEqual(
          names
            .filter((name) => ['here', 'there', 'any'].includes(name))
            .sort(),
          ['any', 'here'],
        );
        await refusedGet(server.client, 'there', 'Prompt there not found');
        const text = await promptTextOf(server.client, 'here');
        assert.ok(text.includes('<profile>\nsupport\n</profile>'), text);
        assert.equal(text.includes('UseProfile'), false);
      } finally {
        await server.stop();
      }
    });

    it('under --profile full every one is listed, and none names a profile', async () => {
      await kept(ownProfile());
      for (const [name, profile] of [
        ['of-shipped', 'support'],
        ['of-own', 'my-reads'],
      ]) {
        await kept(
          ownPrompt([`name: ${name}`, 'tools: core', `profile: ${profile}`]),
          'prompt',
        );
      }
      const server = await started(transport, ['--profile=full']);
      try {
        const names = await promptNames(server.client);
        for (const name of ['of-shipped', 'of-own']) {
          assert.ok(names.includes(name), name);
          const text = await promptTextOf(server.client, name);
          assert.equal(text.includes('rofile'), false, text);
        }
      } finally {
        await server.stop();
      }
    });

    it('one whose profile the restrictions leave no tool is not listed; with a tool left it is', async () => {
      await kept(ownProfile({ allow: ['GetClass'] }));
      await kept(
        ownPrompt(['name: of-own', 'tools: core', 'profile: my-reads']),
        'prompt',
      );
      for (const [argv, listed] of [
        [[], true],
        [['--deny-actions=GetClass'], false],
      ] as const) {
        const server = await started(transport, argv);
        try {
          assert.equal(
            (await promptNames(server.client)).includes('of-own'),
            listed,
          );
          if (!listed) {
            await refusedGet(
              server.client,
              'of-own',
              'Prompt of-own not found',
            );
          }
        } finally {
          await server.stop();
        }
      }
    });

    it('the names of the server’s prompts and profiles are taken, all of them', async () => {
      const server = await started(transport, ['--profile=full']);
      try {
        const own = await session(transport, server);
        const names = await promptNames(server.client);
        const ofUseCases = SHIPPED_USE_CASES.map(
          ({ group, name }) => `${group}-${name}`,
        );
        assert.equal(ofUseCases.length, 34);
        for (const name of [...ofUseCases, ...SHIPPED_PROMPT_NAMES, ...names]) {
          const answer = await notStored(own, ownPrompt([`name: ${name}`]));
          assert.ok(
            answer.includes(
              `the name "${name}" is taken by a prompt of the server`,
            ),
            answer,
          );
        }
        for (const name of [
          'analysis',
          'development',
          'support',
          'tiny',
          'full',
        ]) {
          const answer = await own.call('WriteResource', {
            kind: 'profile',
            text: ownProfile({ name }),
          });
          assert.equal(answer.isError, true, name);
          assert.ok(
            answer.text.includes(`is taken by a shipped profile`),
            answer.text,
          );
        }
      } finally {
        await server.stop();
      }
    });

    it('a store that cannot be read takes none of the server’s prompts', async () => {
      await kept(ownPrompt(), 'prompt');
      const server = await started(transport);
      try {
        const all = await promptNames(server.client);
        const prompts = path.join(directory, 'prompts');
        fs.renameSync(prompts, path.join(directory, 'moved'));
        fs.writeFileSync(prompts, 'no directory');
        assert.deepEqual(await promptNames(server.client), all.slice(0, -1));
        await refusedGet(
          server.client,
          'check-order-change',
          'resource storage is unavailable',
        );
      } finally {
        await server.stop();
      }
    });

    it('where no script runs the prompts of a configured directory are served all the same', async () => {
      await kept(ownPrompt(), 'prompt');
      const noRuns: ToolSets = {
        ...coreToolSets,
        rw: { ...coreToolSets.rw, scriptRuns: false },
      };
      const server = await started(transport, [], undefined, noRuns);
      try {
        assert.ok(
          (await promptNames(server.client)).includes('check-order-change'),
        );
      } finally {
        await server.stop();
      }
    });
  });
}

describe('whose own prompts are seen', () => {
  it('where the session is the one scope, a prompt written without a scope names its own guide', async () => {
    delete process.env.MCP_RESOURCE_DIR;
    const server = await started('stdio');
    try {
      const own = await session('stdio', server);
      const guide = await own.call('WriteResource', {
        kind: 'guide',
        text: OWN_GUIDE,
      });
      const { uri } = z
        .object({ uri: z.string() })
        .parse(JSON.parse(guide.text));
      const prompt = await own.call('WriteResource', {
        kind: 'prompt',
        text: ownPrompt(['name: mine', `guides: ["${uri}"]`]),
      });
      assert.equal(prompt.isError, false, prompt.text);
      assert.ok((await promptNames(server.client)).includes('mine'));
    } finally {
      await server.stop();
    }
  });

  it('stdio: the session’s and the global ones; the session’s own wins its name; the change is told', async () => {
    const server = await started('stdio');
    try {
      let told = 0;
      server.client.setNotificationHandler(
        PromptListChangedNotificationSchema,
        () => {
          told += 1;
        },
      );
      const own = await session('stdio', server);
      await written(own, ownPrompt(['name: mine'], 'own'), 'session', 'prompt');
      assert.equal(told, 1);
      await kept(ownPrompt(['name: mine'], 'another’s'), 'prompt');
      const names = await promptNames(server.client);
      assert.equal(names.filter((name) => name === 'mine').length, 1);
      assert.ok((await promptTextOf(server.client, 'mine')).includes('own'));
      await written(own, 'plain', 'session', 'prompt');
      assert.equal(told, 1, 'a plain text is not listed');
      const uri = await written(
        own,
        ownPrompt(['name: shared']),
        'global',
        'prompt',
      );
      assert.equal(told, 2);
      await own.call('DiscardResource', { uri });
      assert.equal(told, 3);
    } finally {
      await server.stop();
    }
  });

  it('http: outside a long session the global ones only; a session’s own by its handle header, never another’s', async () => {
    const server = await started('http');
    try {
      const opened = await call(server.client, 'SessionOpen', {});
      const { state_handle } = JSON.parse(opened.text);
      const alice: Session = {
        call: (name, args = {}) =>
          call(server.client, name, { ...args, state_handle }),
        tools: () => assert.fail('not asked'),
      };
      const bob = await session('http', server);
      await written(alice, ownPrompt(['name: mine']), 'session', 'prompt');
      await written(bob, ownPrompt(['name: shared']), 'global', 'prompt');
      const names = await promptNames(server.client);
      assert.ok(names.includes('shared'));
      assert.equal(names.includes('mine'), false);
      await refusedGet(server.client, 'mine', 'Prompt mine not found');
      const hers = await server.connect({ 'x-mcp-state-handle': state_handle });
      try {
        const reached = await promptNames(hers);
        assert.ok(reached.includes('mine') && reached.includes('shared'));
      } finally {
        await hers.close();
      }
    } finally {
      await server.stop();
    }
  });

  it('a switch away from a stored profile tells of the prompts, as its own may go with it; one between shipped profiles does not', async () => {
    const { file } = await kept(ownProfile({ allow: ['GetClass'] }));
    await kept(
      ownPrompt(['name: of-own', 'tools: core', 'profile: my-reads']),
      'prompt',
    );
    // Without the guides no prompt of the server's changes with a switch.
    const server = await started('stdio', [
      '--profile=my-reads',
      '--guides=off',
    ]);
    try {
      let told = 0;
      server.client.setNotificationHandler(
        PromptListChangedNotificationSchema,
        () => {
          told += 1;
        },
      );
      const own = await session('stdio', server);
      const listed = async () =>
        (await promptNames(server.client)).includes('of-own');
      await switched(own, 'analysis');
      assert.equal(await listed(), true);
      assert.equal(told, 1);
      await switched(own, 'support');
      await switched(own, 'my-reads');
      assert.equal(told, 1);
      // The changed text of the profile in use: it stays the one in use.
      fs.rmSync(file);
      const changed = await kept(ownProfile({ allow: ['GetProgram'] }));
      const { tools } = await switched(own, 'my-reads');
      assert.ok(tools.includes('GetProgram'));
      assert.equal(told, 1);
      // Its profile, in use as it was, has no tool this launch serves now.
      fs.rmSync(changed.file);
      await kept(ownProfile({ allow: ['GetSqlQuery'] }));
      assert.equal(await listed(), true);
      await switched(own, 'analysis');
      assert.equal(await listed(), false);
      assert.equal(told, 2);
    } finally {
      await server.stop();
    }
  });

  it('under a stored profile the prompts of the use cases are listed, each naming its profile', async () => {
    const server = await started('stdio');
    try {
      const own = await session('stdio', server);
      await written(own, ownProfile());
      await switched(own, 'my-reads');
      assert.ok(
        (await promptNames(server.client)).includes('support-analyze-dump'),
      );
      const text = await promptTextOf(server.client, 'support-analyze-dump', {
        dump: 'x',
      });
      assert.ok(text.includes('First call UseProfile'), text);
      assert.ok(text.includes('<profile>\nsupport\n</profile>'), text);
    } finally {
      await server.stop();
    }
  });

  it('after a switch to its profile a prompt asks for no switch', async () => {
    const server = await started('stdio');
    try {
      const own = await session('stdio', server);
      await written(
        own,
        ownPrompt(['name: mine', 'profile: support']),
        'session',
        'prompt',
      );
      assert.ok(
        (await promptTextOf(server.client, 'mine')).includes('UseProfile'),
      );
      await switched(own, 'support');
      const text = await promptTextOf(server.client, 'mine');
      assert.equal(text.includes('UseProfile'), false);
      assert.ok(text.includes('<profile>\nsupport\n</profile>'), text);
    } finally {
      await server.stop();
    }
  });
});

describe('the prompts that have own work written', () => {
  const OWN_WORK = [
    ['tiny-write-script', 'script'],
    ['tiny-write-prompt', 'prompt'],
    ['tiny-write-guide', 'guide'],
    ['tiny-write-profile', 'profile'],
  ] as const;

  /** The document between the tags of the example in `text`. */
  const exampleIn = (text: string): string => {
    const from = text.indexOf('<example>\n');
    assert.ok(from >= 0, text);
    return `${text.slice(from + 10, text.indexOf('\n</example>'))}\n`;
  };

  /** Writes `text` with the call its prompt names: the URI it got. */
  const stored = async (
    by: Session,
    kind: (typeof OWN_WORK)[number][1],
    text: string,
  ): Promise<string> => {
    if (kind !== 'script') return written(by, text, 'global', kind);
    const answer = await by.call('WriteScript', {
      script: text,
      scope: 'global',
    });
    assert.equal(answer.isError, false, answer.text);
    return z.object({ uri: z.string() }).parse(JSON.parse(answer.text)).uri;
  };

  for (const [family, tools, transport] of [
    ['core', coreToolSets, 'stdio'],
    ['compact', compactToolSets, 'http'],
  ] as const) {
    it(`${family}: under every shipped profile each is there without a switch, and its example is stored as it stands`, async () => {
      for (const profile of ['tiny', 'analysis', 'support', 'full']) {
        // Each start has a directory of its own: the examples have one name.
        process.env.MCP_RESOURCE_DIR = path.join(root, `of-${profile}`);
        const server = await started(
          transport,
          [`--profile=${profile}`],
          undefined,
          tools,
        );
        try {
          const by = await session(transport, server);
          for (const [name, kind] of OWN_WORK) {
            const text = await promptTextOf(server.client, name, {
              request: 'Do it.',
            });
            const label = `${family} ${profile} ${name}`;
            assert.equal(text.includes('UseProfile'), false, label);
            assert.equal(
              text.includes(`\n${profile}\n</profile>`),
              profile !== 'full',
              label,
            );
            assert.ok(
              text.includes('global: kept on the server for every caller'),
              label,
            );
            const example = exampleIn(text);
            await stored(by, kind, example);
            if (kind === 'prompt') {
              assert.equal(
                example.includes(`\nprofile: "${profile}"\n`),
                profile !== 'full',
                label,
              );
              const got = await promptTextOf(server.client, 'class-change', {
                class: 'ZCL_DEMO',
              });
              assert.equal(got.includes('UseProfile'), false, label);
            }
          }
          if (profile !== 'full') {
            const { tools: shown } = await switched(by, 'class-review');
            assert.ok(
              shown.includes(family === 'core' ? 'GetClass' : 'HandlerRead'),
            );
          }
        } finally {
          await server.stop();
        }
      }
    });
  }

  it('a stored document is changed in the order its prompt says; another order is refused', async () => {
    const server = await started('stdio');
    try {
      const by = await session('stdio', server);
      const examples = new Map<string, string>();
      for (const [name, kind] of OWN_WORK) {
        examples.set(
          kind,
          exampleIn(
            await promptTextOf(server.client, name, { request: 'Do it.' }),
          ),
        );
      }
      const example = (kind: string): string =>
        examples.get(kind) ?? assert.fail(kind);
      const discard = (uri: string): Promise<Answer> =>
        by.call('DiscardResource', { uri });
      const discarded = async (uri: string): Promise<void> => {
        const answer = await discard(uri);
        assert.equal(answer.isError, false, answer.text);
      };
      const naming = (profile: string, guide: string): string =>
        example('prompt').replace(
          'profile: "tiny"',
          `profile: "${profile}"\nguides: ["${guide}"]`,
        );

      // A script that keeps its name: the old one goes first.
      const script = await stored(by, 'script', example('script'));
      const changed = `${example('script')}// changed\n`;
      const early = await by.call('WriteResource', {
        kind: 'script',
        text: changed,
      });
      assert.ok(early.text.includes('script_name_conflict'), early.text);
      await discarded(script);
      await stored(by, 'script', changed);
      // A guide: the copy first, then the old one goes.
      const guide = await stored(by, 'guide', example('guide'));
      const profile = await stored(by, 'profile', example('profile'));
      const prompt = await stored(by, 'prompt', naming('class-review', guide));

      // A name is taken until the old one is gone.
      for (const kind of ['prompt', 'profile'] as const) {
        const refused = await by.call('WriteResource', {
          kind,
          text: example(kind),
        });
        assert.ok(refused.text.includes('is taken by the stored'), kind);
      }

      // The guide and the profile that the prompt names.
      const changedGuide = await stored(by, 'guide', example('guide'));
      await stored(
        by,
        'profile',
        example('profile').replace('class-review', 'class-review-2'),
      );
      for (const uri of [guide, profile]) {
        const refused = await discard(uri);
        assert.equal(refused.isError, true);
        assert.ok(refused.text.includes('resource_in_use'), refused.text);
      }
      await discarded(prompt);
      await stored(by, 'prompt', naming('class-review-2', changedGuide));
      await discarded(guide);
      await discarded(profile);
    } finally {
      await server.stop();
    }
  });

  it('a profile of the user’s own without the resource tools: each asks for tiny, and after the switch no more', async () => {
    const yaml = 'profiles:\n  mine:\n    allow-actions: [GetClass]\n';
    const server = await started('stdio', ['--profile=mine'], yaml);
    try {
      const textsOf = () =>
        Promise.all(
          OWN_WORK.map(([name]) =>
            promptTextOf(server.client, name, { request: 'Do it.' }),
          ),
        );
      for (const text of await textsOf()) {
        assert.ok(text.startsWith('First call UseProfile'), text);
        assert.ok(text.includes('\ntiny\n</profile>'), text);
      }
      await switched(await session('stdio', server), 'tiny');
      for (const text of await textsOf()) {
        assert.equal(text.includes('UseProfile'), false, text);
      }
    } finally {
      await server.stop();
    }
  });
});

describe('the examples of OWN_PROFILES_PROMPTS_GUIDES.md', () => {
  const PROFILE = 'class-review';
  const PROMPT = 'check-class-change';
  const FAMILIES = [
    ['core', coreToolSets],
    ['compact', compactToolSets],
  ] as const;

  for (const [family, tools] of FAMILIES) {
    for (const transport of TRANSPORTS) {
      it(`${family}, ${transport}: each is stored by the call the page shows and does what the page says`, async () => {
        const server = await started(transport, [], undefined, tools);
        try {
          const by = await session(transport, server);
          const callShown = z
            .object({
              kind: z.string(),
              text: z.string(),
            })
            .strict()
            .parse(JSON.parse(pageBlock('## Store it')));
          const uris = new Map<string, string>();
          for (const kind of ['profile', 'guide', 'prompt'] as const) {
            const answer = await by.call('WriteResource', {
              ...callShown,
              kind,
              text: pageExample(kind, family),
            });
            assert.equal(answer.isError, false, answer.text);
            uris.set(
              kind,
              z.object({ uri: z.string() }).parse(JSON.parse(answer.text)).uri,
            );
          }
          // Compact's FindGuide is HandlerHelp's find_guide (spec §7).
          const found =
            family === 'core'
              ? await by.call('FindGuide', { query: 'public method changed' })
              : await by.call('HandlerHelp', {
                  action: 'find_guide',
                  query: 'public method changed',
                });
          const { matches } = z
            .object({
              matches: z.array(z.object({ uri: z.string(), kind: z.string() })),
            })
            .parse(JSON.parse(found.text));
          assert.deepEqual(
            matches.filter(({ kind }) => kind === 'own').map(({ uri }) => uri),
            [uris.get('guide')],
          );
          assert.equal(
            `${await promptTextOf(server.client, PROMPT, {
              class: 'ZCL_DEMO',
              change: ' ',
            })}\n`,
            // The page shows core's switch; compact's is HandlerHelp's.
            family === 'core'
              ? pageBlock('**Use it.** Your client lists it')
              : pageBlock('**Use it.** Your client lists it').replace(
                  'First call UseProfile',
                  'First call HandlerHelp use_profile',
                ),
          );
          assert.ok((await choices(server)).includes(`- \`${PROFILE}\` — `));
          // Another guide may have the same name.
          await written(by, pageExample('guide', family), 'global', 'guide');
          const { tools: shown } = await switched(by, PROFILE);
          // Every tool the document lists is served: no entry of it is idle.
          const listed = parseOwnProfile(pageExample('profile', family));
          assert.ok('allow' in listed);
          for (const entry of listed.allow) {
            const [tool = ''] = entry.split('.');
            assert.ok(shown.includes(tool), `${entry}: ${shown.join(', ')}`);
          }
        } finally {
          await server.stop();
        }
      });
    }

    it(`${family}: a server starts with the profile of the page, and its prompt asks for no switch`, async () => {
      await kept(pageExample('profile', family));
      await kept(pageExample('guide', family), 'guide');
      await kept(pageExample('prompt', family), 'prompt');
      const server = await started(
        'stdio',
        [`--profile=${PROFILE}`],
        undefined,
        tools,
      );
      try {
        const shown = await toolNames(server);
        assert.ok(
          shown.includes(family === 'core' ? 'GetWhereUsed' : 'HandlerSearch'),
        );
        assert.equal(shown.includes('WriteResource'), false);
        assert.equal(
          (
            await promptTextOf(server.client, PROMPT, { class: 'ZCL_DEMO' })
          ).includes('UseProfile'),
          false,
        );
      } finally {
        await server.stop();
      }
    });
  }

  it('the refusal of a write and the line of a stopped start are the ones the page shows', async () => {
    const example = pageExample('profile', 'core');
    const faulty = example.replace('- GetClass', '- GetClas');
    assert.notEqual(faulty, example);
    const server = await started('stdio');
    try {
      const by = await session('stdio', server);
      const answer = await by.call('WriteResource', {
        kind: 'profile',
        text: `${faulty}deny-actions: [GetTable]\n`,
      });
      assert.equal(answer.isError, true);
      assert.deepEqual(JSON.parse(answer.text), {
        error: 'resource_content_invalid',
        message: pageBlock('**A faulty document is not stored.**').trimEnd(),
      });
    } finally {
      await server.stop();
    }
    const { uri, file } = await kept(faulty);
    assert.equal(
      await refused('stdio'),
      pageBlock('**A faulty global profile or prompt stops the start.**')
        .trimEnd()
        .replace('<uri>', uri)
        .replace('<file>', file),
    );
  });

  /** Does the steps the page numbers after `mark`, in its order: each action is tied to the words of its step. */
  async function followed(
    mark: string,
    actions: readonly (readonly [words: string, act: () => Promise<void>])[],
  ): Promise<void> {
    assert.deepEqual(
      pageSteps(mark),
      actions.map(([words]) => words),
    );
    for (const [, act] of actions) await act();
  }

  const naming = (guide: string): string =>
    pageExample('prompt', 'core').replace(
      'mcp-abap://guide/tools/class-interface',
      guide,
    );

  /** A started server with the page's documents stored, the prompt naming the stored guide, and the means to change them. */
  async function withDocuments(): Promise<{
    readonly server: Started;
    readonly profile: string;
    readonly guide: string;
    readonly prompt: string;
    readonly store: (kind: string, text: string) => Promise<string>;
    readonly discard: (uri: string) => Promise<void>;
    readonly inUse: (uri: string) => Promise<void>;
    readonly textOf: (uri: string) => Promise<string>;
  }> {
    const server = await started('stdio');
    const by = await session('stdio', server);
    const store = (kind: string, text: string) =>
      written(by, text, 'global', kind);
    const profile = await store('profile', pageExample('profile', 'core'));
    const guide = await store('guide', pageExample('guide', 'core'));
    return {
      server,
      profile,
      guide,
      prompt: await store('prompt', naming(guide)),
      store,
      discard: async (uri) => {
        const answer = await by.call('DiscardResource', { uri });
        assert.equal(answer.isError, false, answer.text);
      },
      inUse: async (uri) => {
        const answer = await by.call('DiscardResource', { uri });
        assert.ok(answer.text.includes('resource_in_use'), answer.text);
        assert.ok(answer.text.includes(PROMPT), answer.text);
      },
      textOf: async (uri) => {
        const answer = await by.call('ReadResource', { uri });
        assert.equal(answer.isError, false, answer.text);
        return z.object({ text: z.string() }).parse(JSON.parse(answer.text))
          .text;
      },
    };
  }

  it('a start a faulty profile stops is brought back by the steps of the page', async () => {
    const example = pageExample('profile', 'core');
    const profile = await kept(example.replace('- GetClass', '- GetClas'));
    const prompt = await kept(pageExample('prompt', 'core'), 'prompt');
    const aside = path.join(root, 'aside.json');
    const selected = [`--profile=${PROFILE}`];
    assert.ok((await refused('stdio', selected)).includes(profile.file));
    let server: Started | undefined;
    try {
      await followed('To get past a faulty profile:', [
        [
          'Move the file named out of the directory.',
          async () =>
            fs.renameSync(profile.file, path.join(root, 'faulty.json')),
        ],
        [
          'Start with a profile that is there, for example `--profile tiny`.',
          async () => {
            const line = await refused('stdio', ['--profile=tiny']);
            assert.ok(line.includes(prompt.file), line);
          },
        ],
        [
          'If the start now names a global prompt that needs the missing profile, move the file of that prompt out too, and start again.',
          async () => {
            fs.renameSync(prompt.file, aside);
            assert.ok((await refused('stdio', selected)).includes(PROFILE));
            server = await started('stdio', ['--profile=tiny']);
          },
        ],
        [
          'Store the corrected profile under its former name.',
          async () => {
            assert.ok(server !== undefined);
            await written(await session('stdio', server), example, 'global');
          },
        ],
        [
          'Move the files of the prompts back.',
          async () => {
            assert.ok(server !== undefined);
            fs.renameSync(aside, prompt.file);
            assert.ok((await promptNames(server.client)).includes(PROMPT));
          },
        ],
      ]);
    } finally {
      await server?.stop();
    }
    const again = await started('stdio', selected);
    try {
      assert.ok((await promptNames(again.client)).includes(PROMPT));
    } finally {
      await again.stop();
    }
  });

  it('a guide and a profile with a new name are replaced by the steps of the page', async () => {
    for (const kind of ['guide', 'profile'] as const) {
      const { server, store, discard, inUse, textOf, ...uris } =
        await withDocuments();
      const old = uris[kind];
      let prompt = uris.prompt;
      let next = '';
      let text = '';
      try {
        await followed('**A guide, or a profile that gets a new name**', [
          [
            'Write the changed document. The answer gives its new URI.',
            async () => {
              next = await store(
                kind,
                pageExample(kind, 'core').replace(
                  `name: ${PROFILE}`,
                  `name: ${PROFILE}-2`,
                ),
              );
              await inUse(old);
            },
          ],
          [
            'Read each prompt that names the old one, and discard that prompt.',
            async () => {
              text = await textOf(prompt);
              await discard(prompt);
            },
          ],
          [
            'Write each prompt again with the new URI or the new name.',
            async () => {
              const changed =
                kind === 'guide'
                  ? text.replace(old, next)
                  : text.replace(
                      `profile: ${PROFILE}`,
                      `profile: ${PROFILE}-2`,
                    );
              assert.notEqual(changed, text);
              prompt = await store('prompt', changed);
            },
          ],
          ['Discard the old document.', () => discard(old)],
        ]);
        assert.ok((await promptNames(server.client)).includes(PROMPT));
        await discard(prompt);
        await discard(next);
        await discard(uris[kind === 'guide' ? 'profile' : 'guide']);
      } finally {
        await server.stop();
      }
    }
  });

  it('a profile that keeps its name is replaced by the steps of the page', async () => {
    const { server, store, discard, inUse, textOf, profile, prompt } =
      await withDocuments();
    let text = '';
    try {
      await inUse(profile);
      await followed('**A profile that keeps its name**', [
        [
          'Read each prompt that names it, and discard that prompt.',
          async () => {
            text = await textOf(prompt);
            await discard(prompt);
          },
        ],
        ['Discard the old profile.', () => discard(profile)],
        [
          'Write the changed profile.',
          async () => {
            await store(
              'profile',
              `${pageExample('profile', 'core')}  - GetProgram\n`,
            );
          },
        ],
        [
          'Write each prompt again as it was.',
          async () => {
            await store('prompt', text);
          },
        ],
      ]);
      assert.ok((await promptNames(server.client)).includes(PROMPT));
    } finally {
      await server.stop();
    }
  });

  it('without a directory the call of the page keeps a document for the session, and `global` is refused', async () => {
    delete process.env.MCP_RESOURCE_DIR;
    const server = await started('http');
    try {
      const opened = await call(server.client, 'SessionOpen', {});
      const { state_handle } = z
        .object({ state_handle: z.string() })
        .parse(JSON.parse(opened.text));
      const shown = JSON.parse(pageBlock('## Store it'));
      const text = pageExample('profile', 'core');
      const write = (more: object) =>
        call(server.client, 'WriteResource', {
          ...shown,
          text,
          state_handle,
          ...more,
        });
      assert.equal((await write({ scope: 'global' })).isError, true);
      const answer = await write({});
      assert.equal(answer.isError, false, answer.text);
      assert.equal(JSON.parse(answer.text).scope, 'session');
      // choose-profile lists it only where the request names the session.
      const line = `- \`${PROFILE}\` — `;
      assert.equal((await choices(server)).includes(line), false);
      const client = await server.connect({
        'x-mcp-state-handle': state_handle,
      });
      try {
        assert.ok((await choices({ ...server, client })).includes(line));
      } finally {
        await client.close();
      }
    } finally {
      await server.stop();
    }
  });
});
