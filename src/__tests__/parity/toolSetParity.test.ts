/**
 * Full and compact behave alike on every transport: the tool set is the only input of a launcher that differs.
 *
 * One parametrised suite runs the same scenario on stdio and Streamable HTTP,
 * each through two of the four `main`s — the full one as its bin calls
 * it (`fullToolSet`), the compact one through its own package's launcher
 * (`compact`, `compact-http`) — and asserts that everything
 * observed is equal except the tool list:
 *
 * - the help (but for the binary's name and the exposition's row and
 *   section), the `--conf` template's keys and values (but for `exposition`),
 *   `--transport` and an option of another binary stopping the start;
 * - the credentials: what reaches an ADT stand-in for a tool call — the
 *   destination's user (stdio), the `x-sap-*` basic user and the
 *   `x-sap-jwt-token` (Streamable HTTP);
 * - the failures: the system refusing the credential (`401`) answers the same
 *   tool failure; a request without credentials, or with
 *   `x-mcp-destination`, the same `400` (Streamable HTTP); a call with
 *   no destination the same `inspection_only` refusal (stdio);
 * - and, with `debug` in the exposition (full: `readonly,debug`, compact:
 *   `ro,debug`), the debugger's tools on each.
 *
 * The cancellation case: a call cancelled after its connection is ready —
 * while the system lookup an ABAP Cloud call makes first is held at the
 * stand-in — by a dropped request (http) reaches its
 * tool once the lookup is answered, the same on both sets. The
 * shutdown cases: a write whose update is held at the stand-in
 * when the shutdown starts runs to its end — the `UNLOCK` lands, then the
 * session's logoff, exit `0` — and a call arriving after the latch reaches no
 * tool, the same on both sets. Every case runs
 * in this process against real sockets (HTTP) or an in-memory MCP
 * transport (stdio), with the process's edges given to `main`.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  it,
  type Mock,
  mock,
} from 'node:test';
import { format, isDeepStrictEqual } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { load } from 'js-yaml';
import * as compactStdio from '../../../compact/src/launcher';
import * as compactHttp from '../../../compact-http/src/launcher';
import * as compactHttpRo from '../../../compact-http-ro/src/launcher';
import * as compactRo from '../../../compact-ro/src/launcher';
import * as coreRo from '../../../core-ro/src/launcher';
import { HTTP_PACKAGE, HTTP_VERSION } from '../../../http/src/httpVersion';
import * as httpRo from '../../../http-ro/src/launcher';
import { CORE_PACKAGE, CORE_VERSION } from '../../../server/src/coreVersion';
import { main as httpMain } from '../../../server-runtime/src/http/launcher';
import {
  launcherSet,
  launcherStart,
} from '../../../server-runtime/src/profiles';
import { main as coreMain } from '../../../server-runtime/src/stdio/launcher';
import * as tiny from '../../../tiny/src/launcher';
import * as tinyHttp from '../../../tiny-http/src/launcher';
import * as tinyHttpRo from '../../../tiny-http-ro/src/launcher';
import * as tinyRo from '../../../tiny-ro/src/launcher';
import { activeTools, resetProcessLatchForTests } from '../../lib/activeTools';
import {
  CREDENTIALS_REQUIRED_WORDS,
  DESTINATIONS_ONLY_STDIO_WORDS,
} from '../../lib/httpTransport';
import {
  coreToolSets,
  fullToolSet,
  type ToolSet,
  type ToolSets,
} from '../../lib/toolSet';
import {
  type AdtStandIn,
  adtStandIn,
  basicOf,
  isLogoff,
} from '../helpers/adtStandIn';
import { assertMatchObject } from '../helpers/assertions';
import { clientTransport } from '../helpers/clientTransport';

type TransportName = 'stdio' | 'http';
type SetName = 'full' | 'full-ro' | 'compact' | 'compact-ro';

/** The two families of sets: a `-ro` set reads as its write set does. */
const familyOf = (set: SetName): 'full' | 'compact' =>
  set.startsWith('full') ? 'full' : 'compact';

/** What a test gives `main` in place of the process. */
interface Edges {
  argv: readonly string[];
  stdout: (line: string) => void;
  stderr: (line: string) => void;
  exit: (code: number) => void;
  processLike: EventEmitter & { stdin: EventEmitter };
  transport?: Transport;
}

interface Launcher {
  /** The binary's `main`, given the edges. */
  main: (edges: Edges) => Promise<unknown>;
  toolSet: ToolSet;
  /** The family of a binary that takes `--set` and `--profile`; absent, the binary is fixed to `toolSet`. */
  sets?: ToolSets;
  program: string;
}

/** A start of a family's binary that serves every tool of its set `rw`. */
const everyTool = (edges: Edges): Edges => ({
  ...edges,
  argv: ['--set=rw', '--profile=full', ...edges.argv],
});

/**
 * The eight launchers: the full ones as their bins call them, the
 * others through their own packages.
 */
const LAUNCHERS: Record<TransportName, Record<SetName, Launcher>> = {
  stdio: {
    full: {
      main: (edges) =>
        coreMain(
          {
            toolSet: coreToolSets,
            program: 'mcp-abap-adt',
            version: CORE_VERSION,
            packageName: CORE_PACKAGE,
          },
          everyTool(edges),
        ),
      toolSet: fullToolSet,
      sets: coreToolSets,
      program: 'mcp-abap-adt',
    },
    'full-ro': {
      main: (edges) => coreRo.main(edges),
      toolSet: coreRo.readOnlyToolSet,
      program: 'mcp-abap-adt-ro',
    },
    compact: {
      main: (edges) => compactStdio.main(everyTool(edges)),
      toolSet: compactStdio.compactToolSet,
      sets: compactStdio.compactToolSets,
      program: 'mcp-abap-adt-compact',
    },
    'compact-ro': {
      main: (edges) => compactRo.main(edges),
      toolSet: compactRo.readOnlyToolSet,
      program: 'mcp-abap-adt-compact-ro',
    },
  },
  http: {
    full: {
      main: (edges) =>
        httpMain(
          {
            toolSet: coreToolSets,
            program: 'mcp-abap-adt-http',
            version: HTTP_VERSION,
            packageName: HTTP_PACKAGE,
          },
          everyTool(edges),
        ),
      toolSet: fullToolSet,
      sets: coreToolSets,
      program: 'mcp-abap-adt-http',
    },
    'full-ro': {
      main: (edges) => httpRo.main(edges),
      toolSet: httpRo.readOnlyToolSet,
      program: 'mcp-abap-adt-http-ro',
    },
    compact: {
      main: (edges) => compactHttp.main(everyTool(edges)),
      toolSet: compactHttp.compactToolSet,
      sets: compactHttp.compactToolSets,
      program: 'mcp-abap-adt-compact-http',
    },
    'compact-ro': {
      main: (edges) => compactHttpRo.main(edges),
      toolSet: compactHttpRo.readOnlyToolSet,
      program: 'mcp-abap-adt-compact-http-ro',
    },
  },
};

/**
 * A read about one class on each set: the tool that sends it differs,
 * nothing else. Where-used, because both sets' tools for it are listed long
 * tools and so behave alike — each on a connection of its own;
 * compact's class read (`HandlerGet`) is listed and full's (`GetClass`) is
 * not, so those two no longer share a failure path.
 */
/**
 * The sample read, in the call (`background: false`, stated though it is
 * the default). Every set keeps background runs; the read is asked in the
 * call so each observation counts its requests — and their credentials —
 * when the call answers, not when a background run gets to them.
 */
const readCall = (
  set: SetName,
  className = 'ZCL_PARITY',
): { name: string; arguments: Record<string, unknown> } =>
  familyOf(set) === 'full'
    ? {
        name: 'GetWhereUsed',
        arguments: {
          object_name: className,
          object_type: 'class',
          background: false,
        },
      }
    : {
        name: 'HandlerSystem',
        arguments: {
          action: 'where_used',
          object_type: 'class',
          object_name: className,
          background: false,
        },
      };
const READ_CALL: Record<SetName, ReturnType<typeof readCall>> = {
  full: readCall('full'),
  'full-ro': readCall('full-ro'),
  compact: readCall('compact'),
  'compact-ro': readCall('compact-ro'),
};

/** The `Authorization` headers of the stand-in's requests naming `className`. */
const presentedFor = (className: string) => [
  ...new Set(
    standIn.requests
      .filter((r) => r.url.includes(className.toLowerCase()))
      .map((r) => r.authorization),
  ),
];

/** An option of another binary, refused by each transport's table. */
const OTHER_OPTION: Record<TransportName, string> = {
  stdio: '--http-port=3001',
  http: '--mcp=TRIAL',
};

const savedEnv = { ...process.env };
/** What a case started and has not stopped: stopped after it, pass or fail. */
const open: { clients: Client[]; runs: Run[] } = { clients: [], runs: [] };
let workdir: string;
let standIn: AdtStandIn;

/** The servers' console lines, silenced for each test and read back. */
let consoleError: Mock<typeof console.error>;

beforeEach(async () => {
  workdir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'tool-set-parity-')),
  );
  for (const key of Object.keys(process.env)) {
    if (
      key.startsWith('MCP_') ||
      key.startsWith('SAP_') ||
      key === 'AUTH_BROKER_PATH'
    ) {
      delete process.env[key];
    }
  }
  // The stores of a named destination, if any were asked for, stay here.
  process.env.AUTH_BROKER_PATH = workdir;
  standIn = await adtStandIn();
  // The servers' own lines (the template notice, the state's lines) are not
  // the subject here; what a test observes comes through the edges.
  mock.method(process.stderr, 'write', () => true);
  consoleError = mock.method(console, 'error', () => {});
});

afterEach(async () => {
  for (const client of open.clients.splice(0)) {
    await client.close().catch(() => undefined);
  }
  for (const started of open.runs.splice(0)) {
    if (started.exits.length === 0) await started.stop();
  }
  // A connection may log its close once its socket is gone; let it, while
  // the console is still silenced.
  for (let turn = 0; turn < 5; turn += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
  mock.restoreAll();
  await standIn.close();
  process.env = { ...savedEnv };
  fs.rmSync(workdir, { recursive: true, force: true });
});

/** A started launcher: what it wrote, how it exited, and how to stop it. */
interface Run {
  stdout: string[];
  stderr: string[];
  exits: number[];
  processLike: Edges['processLike'];
  /** Ends a running server as a signal would, and waits for its exit. */
  stop(): Promise<number>;
  /** Resolves with the first exit code, however the shutdown was started. */
  exited: Promise<number>;
}

async function run(
  launcher: Launcher,
  argv: string[],
  transport?: Transport,
): Promise<Run> {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const exits: number[] = [];
  let exited: (code: number) => void = () => {};
  const exit = new Promise<number>((resolve) => {
    exited = resolve;
  });
  const processLike = Object.assign(new EventEmitter(), {
    stdin: new EventEmitter(),
  });
  // One process, one shutdown: an earlier launcher's shutdown in this test
  // process latched the registry; a new launcher is a new program.
  resetProcessLatchForTests();
  await launcher.main({
    argv,
    stdout: (line) => stdout.push(line),
    stderr: (line) => stderr.push(line),
    exit: (code) => {
      exits.push(code);
      exited(code);
    },
    processLike,
    ...(transport !== undefined && { transport }),
  });
  const started: Run = {
    stdout,
    stderr,
    exits,
    processLike,
    stop: async () => {
      processLike.emit('SIGTERM');
      return exit;
    },
    exited: exit,
  };
  open.runs.push(started);
  return started;
}

/** A field of an observed value, read where the observation is untyped. */
function fieldOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null && key in value
    ? Reflect.get(value, key)
    : undefined;
}

/**
 * The port the server a launcher just started announced on its listening
 * line: every server here is started on port 0, the system's choice read
 * back, so no test binds a port it chose before the server did.
 */
function announcedPort(): number {
  const prefix = '[StreamableHttpServer] Server started on ';
  const lines = consoleError.mock.calls
    .map((call) => call.arguments.map(String).join(' '))
    .filter((line) => line.startsWith(prefix));
  const last = lines[lines.length - 1];
  if (last === undefined) throw new Error('no server announced its port');
  return Number(last.slice(last.lastIndexOf(':') + 1));
}

/**
 * `help` without the rows of `--set` and `--profile`, which only a family's
 * binary has: the lines from theirs to the next option's.
 */
function withoutChoice(help: string): string {
  const lines = help.split('\n');
  const from = lines.findIndex((line) => line.trimStart().startsWith('--set='));
  if (from === -1) return help;
  const to = lines.findIndex((line) =>
    line.trimStart().startsWith('--read-only-hint-actions'),
  );
  assert.ok(to > from, 'the rows of --set and --profile');
  return [...lines.slice(0, from), ...lines.slice(to)].join('\n');
}

/**
 * The help, with what is the binary's own — its name and its TOOLS section —
 * set aside.
 */
async function helpOf(
  launcher: Launcher,
  transportName: TransportName,
): Promise<string> {
  const { stderr, exits } = await run(launcher, ['--help']);
  assert.deepStrictEqual(exits, [0]);
  return withoutChoice(stderr.join('\n'))
    .split((launcher.sets ?? launcher.toolSet).toolsHelp(transportName))
    .join('<tools section>')
    .split(`USAGE:\n  ${launcher.program} [options]`)
    .join('USAGE:\n  <program> [options]')
    .split(`\n  ${launcher.program} `)
    .join('\n  <program> ');
}

/** The `--conf` template's keys and values: the same for every set (no exposition). */
async function templateOf(
  launcher: Launcher,
): Promise<{ exits: number[]; values: Record<string, unknown> }> {
  const file = path.join(workdir, `${launcher.program}.yaml`);
  const { exits } = await run(launcher, [`--conf=${file}`]);
  const values = load(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
  fs.rmSync(file);
  assert.equal(values.exposition, undefined);
  // A family's alone.
  assert.equal('set' in values, launcher.sets !== undefined);
  delete values.set;
  delete values.profile;
  return { exits, values };
}

/** A start that is expected to stop: its words and exit. */
async function refusalOf(launcher: Launcher, argv: string[]) {
  const { stderr, exits } = await run(launcher, argv);
  return { stderr, exits };
}

/** A tool call's outcome, as the client reads it: ok, or the failure's fields. */
function outcomeOf(result: unknown): Record<string, unknown> {
  const { isError, content } = result as {
    isError?: boolean;
    content: { text: string }[];
  };
  if (!isError) return { ok: true };
  const text = content[0].text;
  // A tool failure is JSON; anything else is kept as it is, to be seen.
  if (!text.startsWith('{')) return { ok: false, text };
  return { ok: false, ...(JSON.parse(text) as Record<string, unknown>) };
}

/**
 * The `Authorization` headers the stand-in received since `from`. A logoff
 * presents the session, not the credential: compact's `HandlerGet` is a
 * listed long tool whose own connection is logged off after its
 * answer, and the full set's `GetClass` is not.
 */
const seenSince = (from: number) => [
  ...new Set(
    standIn.requests
      .slice(from)
      .filter((r) => !isLogoff(r.url))
      .map((r) => r.authorization),
  ),
];

/** The runtime session files of the launcher's process (`AUTH_BROKER_PATH`). */
const runtimeDir = () => path.join(workdir, 'runtime');

/**
 * What the runtime folder holds: absent when nothing was ever written (the
 * owner makes the folder with its first file and leaves it), else its files.
 */
const runtimeState = (): 'absent' | string[] =>
  fs.existsSync(runtimeDir()) ? fs.readdirSync(runtimeDir()) : 'absent';

/**
 * One call with the stand-in answering, then one with it refusing the
 * credential; `between` runs after the first answer, while its connection is
 * held.
 */
async function callTwice(
  client: Client,
  set: SetName,
  between: () => void = () => {},
) {
  const from = standIn.requests.length;
  const answered = outcomeOf(await client.callTool(READ_CALL[set]));
  const presented = seenSince(from);
  between();
  standIn.refuse(true);
  try {
    const refused = outcomeOf(await client.callTool(READ_CALL[set]));
    return { answered, presented, refused };
  } finally {
    standIn.refuse(false);
  }
}

const names = async (client: Client) =>
  (await client.listTools()).tools.map((tool) => tool.name).sort();

/** stdio: the destination's user; with no destination, inspection-only. */
async function serveStdio(launcher: Launcher, set: SetName) {
  const envFile = path.join(workdir, 'parity.env');
  fs.writeFileSync(
    envFile,
    [
      `SAP_URL=${standIn.url}`,
      'SAP_CLIENT=100',
      'SAP_AUTH_TYPE=basic',
      'SAP_CONNECTION_TYPE=http',
      'SAP_USERNAME=PARITY_USER',
      'SAP_PASSWORD=parity-password',
      '',
    ].join('\n'),
  );
  const connect = async (argv: string[]) => {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'parity', version: '1.0.0' });
    open.clients.push(client);
    const started = await run(launcher, argv, serverSide);
    await client.connect(clientSide);
    return { client, started };
  };

  const destination = await connect([
    `--env-path=${envFile}`,
    '--system-type=onprem',
  ]);
  const tools = await names(destination.client);
  // stdio keeps its runtime files: the destination's connection holds its
  // session, so its file is there after the first answer.
  let runtimeFiles: 'absent' | number = 'absent';
  const calls = await callTwice(destination.client, set, () => {
    const state = runtimeState();
    runtimeFiles = state === 'absent' ? state : state.length;
  });
  await destination.client.close();
  const destinationExit = await destination.started.stop();

  const inspection = await connect(['--system-type=onprem']);
  const inspectionOnly = outcomeOf(
    await inspection.client.callTool(READ_CALL[set]),
  );
  await inspection.client.close();
  const inspectionExit = await inspection.started.stop();

  return {
    tools,
    observed: {
      credential: calls.presented,
      runtimeFiles,
      answered: calls.answered,
      refused: calls.refused,
      destinationExit,
      inspectionOnly,
      inspectionExit,
    },
  };
}

const userHeaders = (user: string, password: string) => ({
  'x-sap-url': standIn.url,
  'x-sap-client': '100',
  'x-sap-login': user,
  'x-sap-password': password,
});
const basicHeaders = () => ({
  'x-sap-url': standIn.url,
  'x-sap-client': '100',
  'x-sap-login': 'PARITY_USER',
  'x-sap-password': 'parity-password',
});
const tokenHeaders = () => ({
  'x-sap-url': standIn.url,
  'x-sap-jwt-token': 'parity-token.payload.sig',
});

/** Streamable HTTP: credentials only from the headers. */
async function serveHttp(launcher: Launcher, set: SetName) {
  // Each start listens on a port of its own: a client's pooled connection to
  // a stopped server must not meet the next one.
  const at = (port: number) => ({
    listen: ['--host=127.0.0.1', `--port=${port}`],
    endpoint: `http://127.0.0.1:${port}/mcp/stream/http`,
  });
  const { listen } = at(0);
  // Read once the server has started and announced its port.
  let endpoint = '';

  const clientWith = async (
    headers: Record<string, string>,
    url = endpoint,
  ) => {
    const client = new Client({ name: 'parity', version: '1.0.0' });
    open.clients.push(client);
    const transport = new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers },
    });
    await client.connect(clientTransport(transport));
    return client;
  };

  /** What a request without credentials, or naming a destination, is answered. */
  const refusedRequest = async (headers: Record<string, string>) => {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...headers,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'parity', version: '1.0.0' },
        },
      }),
    });
    return { status: response.status, body: await response.text() };
  };

  const started = await run(launcher, [...listen, '--system-type=onprem']);
  endpoint = at(announcedPort()).endpoint;
  const basicClient = await clientWith(basicHeaders());
  const tools = await names(basicClient);
  // http writes no runtime file: not while a request's
  // connection is held, not after.
  const runtime: Array<'absent' | string[]> = [];
  const basic = await callTwice(basicClient, set, () =>
    runtime.push(runtimeState()),
  );
  await basicClient.close();
  const tokenClient = await clientWith(tokenHeaders());
  const token = await callTwice(tokenClient, set);
  await tokenClient.close();
  const noCredentials = await refusedRequest({});
  const destinationHeader = await refusedRequest({
    ...basicHeaders(),
    'x-mcp-destination': 'TRIAL',
  });

  // Two clients at once, each with its own user: neither sees the other's.
  const [clientA, clientB] = await Promise.all([
    clientWith(userHeaders('USER_A', 'pass-a')),
    clientWith(userHeaders('USER_B', 'pass-b')),
  ]);
  await Promise.all([
    clientA.callTool(readCall(set, 'ZCL_PARITY_A')),
    clientB.callTool(readCall(set, 'ZCL_PARITY_B')),
  ]);
  const concurrent = {
    a: presentedFor('ZCL_PARITY_A'),
    b: presentedFor('ZCL_PARITY_B'),
  };
  await Promise.all([clientA.close(), clientB.close()]);

  const exit = await started.stop();
  runtime.push(runtimeState());

  return {
    tools,
    observed: {
      runtime,
      basic,
      token,
      noCredentials,
      destinationHeader,
      concurrent,
      exit,
    },
  };
}

/**
 * The tools a launcher serves beside its registry's, derived as the
 * launchers derive them (`launcherStart`, as `stdio/launcher.ts` and
 * `http/launcher.ts` call it: the set, its transport, no restriction, no
 * start profile): `UseProfile` where the switch offers any profile.
 */
function launcherAdditions(
  launcher: Launcher,
  transportName: TransportName,
): string[] {
  const start = launcherStart(
    {},
    launcher.toolSet,
    launcherSet(launcher.toolSet, undefined),
    transportName,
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
  return start.profileSwitch === undefined ? [] : ['UseProfile'];
}

async function observe(transportName: TransportName, set: SetName) {
  const launcher = LAUNCHERS[transportName][set];
  const served =
    transportName === 'stdio'
      ? await serveStdio(launcher, set)
      : await serveHttp(launcher, set);
  // The registry's tools: the tools the launcher adds beside them are
  // checked, then left out, so the counts below are the registry's.
  const added = launcherAdditions(launcher, transportName);
  for (const name of added) assert.ok(served.tools.includes(name), name);
  return {
    tools: served.tools.filter((name) => !added.includes(name)),
    observed: {
      help: await helpOf(launcher, transportName),
      template: await templateOf(launcher),
      transportGone: await refusalOf(launcher, ['--transport=stdio']),
      otherBinary: await refusalOf(launcher, [OTHER_OPTION[transportName]]),
      served: served.observed,
    },
  };
}

/**
 * A `401` inside a handler is a failure on either set; which answer it gets
 * (the failure answer's `authentication_failed`) is pinned elsewhere, so only its being a failure is
 * pinned here — full and compact are compared whole above.
 */
const USER_REFUSED = { ok: false };

const COMPACT_RW = [
  'HandlerActivate',
  'HandlerCreate',
  'HandlerDelete',
  'HandlerGet',
  'HandlerLock',
  'HandlerTransportCreate',
  'HandlerTransportMoveObjects',
  'HandlerTransportSortAndCompress',
  'HandlerUpdate',
  'HandlerUpdatePartial',
];
const COMPACT_DEBUG = [
  'HandlerDebugBreakpoints',
  'HandlerDebugMaintain',
  'HandlerDebugSession',
  'HandlerDebugStep',
];

for (const transportName of [
  'stdio',
  'http',
] satisfies ReadonlyArray<TransportName>) {
  describe(
    format('%s: the four binaries differ only in their tools', transportName),
    () => {
      it('observes the same behaviour through the four launchers', async () => {
        const full = await observe(transportName, 'full');
        const fullRo = await observe(transportName, 'full-ro');
        const compact = await observe(transportName, 'compact');
        const compactRo = await observe(transportName, 'compact-ro');

        // Everything but the tools is the transport's, the same for every set.
        assert.deepStrictEqual(fullRo.observed, full.observed);
        assert.deepStrictEqual(compact.observed, full.observed);
        assert.deepStrictEqual(compactRo.observed, full.observed);

        // What was observed is the transport's behaviour, not two empty answers.
        const served = full.observed.served as Record<string, unknown>;
        if (transportName === 'stdio') {
          assert.deepStrictEqual(served.credential, [
            basicOf('PARITY_USER', 'parity-password'),
          ]);
          assert.deepStrictEqual(served.answered, { ok: true });
          assert.equal(served.runtimeFiles, 1);
          assertMatchObject(served.refused, USER_REFUSED);
          assertMatchObject(served.inspectionOnly, {
            ok: false,
            error: 'inspection_only',
          });
        } else {
          const basic = served.basic as Record<string, unknown>;
          const token = served.token as Record<string, unknown>;
          assert.deepStrictEqual(served.runtime, ['absent', 'absent']);
          assert.deepStrictEqual(basic.presented, [
            basicOf('PARITY_USER', 'parity-password'),
          ]);
          assert.deepStrictEqual(token.presented, [
            'Bearer parity-token.payload.sig',
          ]);
          assert.deepStrictEqual(basic.answered, { ok: true });
          assertMatchObject(basic.refused, USER_REFUSED);
          assert.deepStrictEqual(token.answered, { ok: true });
          assertMatchObject(token.refused, { ok: false });
          // { status, body: stringContaining(words) }: the body holds the
          // words, then the equality over the rest with that body.
          const noCredentialsBody = fieldOf(served.noCredentials, 'body');
          assert.ok(
            typeof noCredentialsBody === 'string' &&
              noCredentialsBody.includes(CREDENTIALS_REQUIRED_WORDS),
          );
          assert.deepStrictEqual(served.noCredentials, {
            status: 400,
            body: noCredentialsBody,
          });
          const destinationBody = fieldOf(served.destinationHeader, 'body');
          assert.ok(
            typeof destinationBody === 'string' &&
              destinationBody.includes(DESTINATIONS_ONLY_STDIO_WORDS),
          );
          assert.deepStrictEqual(served.destinationHeader, {
            status: 400,
            body: destinationBody,
          });
          assert.deepStrictEqual(served.concurrent, {
            a: [basicOf('USER_A', 'pass-a')],
            b: [basicOf('USER_B', 'pass-b')],
          });
        }
        assert.deepStrictEqual(full.observed.transportGone.exits, [1]);
        assert.ok(
          full.observed.transportGone.stderr
            .join('\n')
            .includes('`--transport` is gone'),
        );
        assert.deepStrictEqual(full.observed.otherBinary.exits, [1]);
        assert.deepStrictEqual(full.observed.template.exits, [0]);

        // The tools: the object-oriented surface, and the compact facade —
        // each binary's list is fixed by the binary.
        assert.ok(full.tools.includes('GetClass'));
        assert.ok(!full.tools.includes('HandlerGet'));
        assert.ok(!compact.tools.includes('GetClass'));
        // The leftover-session tools are stdio's: every one on
        // a write binary and the list and logoff on a -ro one there; none on
        // any http binary, compact ones included.
        const onStdio = transportName === 'stdio';
        // The long session is Streamable HTTP's: SessionOpen and SessionClose
        // on the full sets, HandlerSession on the compact ones, on http alone.
        const onHttp = transportName === 'http';
        const session = (tools: string[]) =>
          tools.filter(
            (n) =>
              n === 'SessionOpen' ||
              n === 'SessionClose' ||
              n === 'HandlerSession',
          );
        assert.deepStrictEqual(
          {
            full: session(full.tools),
            fullRo: session(fullRo.tools),
            compact: session(compact.tools),
            compactRo: session(compactRo.tools),
          },
          onHttp
            ? {
                full: ['SessionClose', 'SessionOpen'],
                fullRo: ['SessionClose', 'SessionOpen'],
                compact: ['HandlerSession'],
                compactRo: ['HandlerSession'],
              }
            : { full: [], fullRo: [], compact: [], compactRo: [] },
        );
        const leftover = (tools: string[]) =>
          tools.filter((n) => n.includes('LeftoverSession'));
        assert.deepStrictEqual(
          {
            full: leftover(full.tools),
            fullRo: leftover(fullRo.tools),
            compact: leftover(compact.tools),
            compactRo: leftover(compactRo.tools),
          },
          onStdio
            ? {
                full: ['ListLeftoverSessions', 'LogoffLeftoverSession'],
                fullRo: ['ListLeftoverSessions', 'LogoffLeftoverSession'],
                compact: [
                  'HandlerLeftoverSessionList',
                  'HandlerLeftoverSessionLogoff',
                ],
                compactRo: [
                  'HandlerLeftoverSessionList',
                  'HandlerLeftoverSessionLogoff',
                ],
              }
            : { full: [], fullRo: [], compact: [], compactRo: [] },
        );
        // core: the debugger, high, background runs and the two debugger
        // batch tools, always; on http SessionOpen and SessionClose. Started
        // without --enable-data-tools: the data tools (GetSqlQuery,
        // GetTableContents) are off, two fewer than with it.
        // 24.0.0: GetObjectDraft, one more; batch mode is the compact sets'
        // (BatchBegin, BatchEnd, BatchAnswers left), three fewer; the debugger
        // batch reads its answers with DebugBatchAnswers, one more.
        // A table's technical settings and the text elements: four more.
        // abapGit on premise, always listed: ten more.
        // The read envelopes' four tools (#392): four more.
        // GetSourcePart (#401): one more.
        // Type groups (24.3.0): GetTypeGroup, its three version tools,
        // CreateTypeGroup, UpdateTypeGroup, DeleteTypeGroup and
        // ActivateTypeGroup, eight more.
        // The ABAP keyword documentation (24.3.0): one more.
        // UpdateSourcePart (26.1.0): one more.
        // The script runs and the two resource tools: five more.
        // ListResources and DiscardResource (26.5.1): two more.
        // WriteScript (26.5.8): one more.
        // RunScripts: one more.
        // FindGuide, ReadGuide and FindTool (26.6.0): three more.
        // GetDdicFields (26.6.0): one more.
        // The eleven granular reads (26.6.0): eleven more.
        assert.equal(full.tools.length, onStdio || onHttp ? 320 : 318);
        {
          const actual = full.tools;
          for (const expected of [
            'DebugStartListener',
            'DebugStop',
            'CreateClass',
            'GetBackgroundRun',
            'DebugBatchBegin',
            'DebugBatchEnd',
            'DebugBatchAnswers',
          ]) {
            assert.ok(actual.some((e) => isDeepStrictEqual(e, expected)));
          }
        }
        // core-ro: the readonly tools with system and search, the debugger
        // and its batch (2026-12-19: 27 and 3 tools), the nine run tools, the three
        // background-run tools of the long reads (and, on stdio, the
        // leftover-session list; on http SessionOpen and SessionClose); no
        // write, resume or batch mode.
        // A table's technical settings and the text elements: two more.
        // The abapGit reads on premise, always listed: five more.
        // The four reads of a class's local includes: four more.
        // The other reads of core (24.3.0): the 14 checks, the
        // service binding types and validation, the 28 per-type version
        // tools and the 3 memory snapshot reads, 47 more.
        // GetSourcePart (#401): one more.
        // Type groups (24.3.0): GetTypeGroup and its three version tools,
        // four more.
        // The ABAP keyword documentation (24.3.0): one more.
        // The script runs and the two resource tools: five more.
        // ListResources and DiscardResource (26.5.1): two more.
        // WriteScript (26.5.8): one more.
        // RunScripts: one more.
        // FindGuide, ReadGuide and FindTool (26.6.0): three more.
        // GetDdicFields (26.6.0): one more.
        // The eleven granular reads (26.6.0): eleven more.
        assert.equal(fullRo.tools.length, 203);
        for (const name of [
          'GetBackgroundRun',
          'ListBackgroundRuns',
          'DiscardBackgroundRun',
        ]) {
          assert.ok(fullRo.tools.includes(name));
        }
        {
          const actual = fullRo.tools;
          for (const expected of [
            'GetClass',
            'GetWhereUsed',
            'RunATC',
            'GetATCRunStatus',
            'GetATCFindings',
            'SearchObject',
          ]) {
            assert.ok(actual.some((e) => isDeepStrictEqual(e, expected)));
          }
        }
        // The ABAP Unit run tools run code and write none: RunAbapUnit is
        // served where RunUnitTest and its siblings are, in both sets.
        assert.deepStrictEqual(
          {
            full: ['RunUnitTest', 'RunAbapUnit'].map((n) =>
              full.tools.includes(n),
            ),
            fullRo: ['RunUnitTest', 'RunAbapUnit'].map((n) =>
              fullRo.tools.includes(n),
            ),
          },
          { full: [true, true], fullRo: [true, true] },
        );
        for (const name of ['CreateClass', 'ResumeLeftoverSession']) {
          assert.deepStrictEqual(
            { name, served: fullRo.tools.includes(name) },
            {
              name,
              served: false,
            },
          );
        }
        // compact: 29 entries (HandlerUnlock is HandlerLock's action unlock), the four debugger tools, HandlerDebugBatch, the
        // three background-run tools beside the run tool, HandlerBatch, and on
        // stdio the leftover-session list and logoff (no set serves a resume);
        // without --enable-data-tools, not HandlerGetData: 28 of the 29;
        // HandlerAbapGitGet and HandlerAbapGit, always listed; the four
        // script-run tools (HandlerScriptRuns) and the five resource tools
        // (WriteScript 26.5.8); FindGuide, ReadGuide and FindTool (26.6.0).
        assert.equal(
          compact.tools.length,
          28 + 4 + 1 + 3 + 1 + 2 + 9 + 3 + (onStdio ? 2 : 0) + (onHttp ? 1 : 0),
        );
        {
          const actual = compact.tools;
          for (const expected of [
            ...COMPACT_RW,
            ...COMPACT_DEBUG,
            'HandlerDebugBatch',
            'HandlerBatch',
          ]) {
            assert.ok(actual.some((e) => isDeepStrictEqual(e, expected)));
          }
        }
        // compact-ro: the 17 that change nothing, the three run tools, the
        // four debugger tools and HandlerDebugBatch (2026-12-19), the three background-run
        // tools of the long reads, HandlerBatch, and on stdio the
        // leftover-session list and logoff; without --enable-data-tools, not
        // HandlerGetData: 16 of the 17; HandlerAbapGitGet, always listed;
        // the four script-run tools (HandlerScriptRuns) and the five resource
        // tools (WriteScript 26.5.8); FindGuide, ReadGuide and FindTool
        // (26.6.0).
        assert.equal(
          compactRo.tools.length,
          16 +
            3 +
            4 +
            1 +
            3 +
            1 +
            1 +
            9 +
            3 +
            (onStdio ? 2 : 0) +
            (onHttp ? 1 : 0),
        );
        assert.ok(compactRo.tools.includes('HandlerBackgroundRunGet'));
        assert.ok(compactRo.tools.includes('HandlerGet'));
        assert.ok(compactRo.tools.includes('HandlerGetPartial'));
        assert.ok(compactRo.tools.includes('HandlerDeletionCheck'));
        assert.ok(compactRo.tools.includes('HandlerBatch'));
        assert.ok(compactRo.tools.includes('HandlerScriptRuns'));
        assert.ok(compact.tools.includes('HandlerScriptRuns'));
        assert.ok(full.tools.includes('RunScripts'));
        assert.ok(fullRo.tools.includes('RunScripts'));
        // Batch mode is the compact sets': no full binary serves a batch tool.
        for (const tools of [full.tools, fullRo.tools]) {
          assert.ok(!tools.includes('HandlerBatch'));
        }
        for (const tools of [
          full.tools,
          fullRo.tools,
          compact.tools,
          compactRo.tools,
        ]) {
          assert.ok(tools.includes('ReadResource'));
          assert.ok(tools.includes('WriteResource'));
          assert.ok(tools.includes('WriteScript'));
          assert.deepStrictEqual(
            tools.filter((n) => n.startsWith('Batch')),
            [],
          );
        }
        for (const name of [
          ...COMPACT_RW.filter((n) => n !== 'HandlerGet'),
          'HandlerLeftoverSessionResume',
        ]) {
          assert.deepStrictEqual(
            { name, served: compactRo.tools.includes(name) },
            {
              name,
              served: false,
            },
          );
        }
      });
    },
  );
}

const SETS: readonly SetName[] = ['full', 'full-ro', 'compact', 'compact-ro'];

/** Each transport's binaries, by set, as the help and the refusals name them. */
const BINARIES_OF: Record<
  TransportName,
  Record<SetName, { bin: string; pkg: string }>
> = {
  stdio: {
    full: { bin: 'mcp-abap-adt', pkg: '@mcp-abap-adt/core' },
    'full-ro': { bin: 'mcp-abap-adt-ro', pkg: '@mcp-abap-adt/core-ro' },
    compact: { bin: 'mcp-abap-adt-compact', pkg: '@mcp-abap-adt/compact' },
    'compact-ro': {
      bin: 'mcp-abap-adt-compact-ro',
      pkg: '@mcp-abap-adt/compact-ro',
    },
  },
  http: {
    full: { bin: 'mcp-abap-adt-http', pkg: '@mcp-abap-adt/http' },
    'full-ro': { bin: 'mcp-abap-adt-http-ro', pkg: '@mcp-abap-adt/http-ro' },
    compact: {
      bin: 'mcp-abap-adt-compact-http',
      pkg: '@mcp-abap-adt/compact-http',
    },
    'compact-ro': {
      bin: 'mcp-abap-adt-compact-http-ro',
      pkg: '@mcp-abap-adt/compact-http-ro',
    },
  },
};

const GONE =
  'is gone (19.0.0): --set and --profile choose the tools, so remove it';

/**
 * The binary fixes the tool set: `--exposition` and the config file's
 * `exposition` stop each of the eight binaries with the sentence of the
 * word, naming the binary of its own transport — through the binary, not
 * only the table.
 */
for (const transportName of [
  'stdio',
  'http',
] satisfies ReadonlyArray<TransportName>) {
  describe(
    format(
      '%s: --exposition and the config file’s exposition stop every binary',
      transportName,
    ),
    () => {
      const b = BINARIES_OF[transportName];
      const named = (set: SetName) => `\`${b[set].bin}\` (\`${b[set].pkg}\`)`;

      const conf = (exposition: string) => {
        const file = path.join(workdir, 'exposition.yaml');
        fs.writeFileSync(file, `exposition: ${exposition}\n`);
        return `--conf=${file}`;
      };

      for (const set of SETS) {
        it(format('%s', set), async () => {
          const launcher = LAUNCHERS[transportName][set];
          assert.deepStrictEqual(
            await refusalOf(launcher, ['--exposition=readonly']),
            {
              stderr: [
                `[MCP] --exposition ${GONE}; the readonly tools (with system and search), beside the runs and the debugger, are served by ${named('full')} with --profile full`,
              ],
              exits: [1],
            },
          );
          assert.deepStrictEqual(
            await refusalOf(launcher, ['--exposition', 'ro,debug']),
            {
              stderr: [
                familyOf(set) === 'full'
                  ? `[MCP] --exposition ${GONE}; the debugger is served by ${named('full')} with --profile support/debug or --profile full`
                  : `[MCP] --exposition ${GONE}; the compact debugger is served by ${named('compact')} with --profile support/debug or --profile full`,
              ],
              exits: [1],
            },
          );
          assert.deepStrictEqual(
            await refusalOf(launcher, ['--exposition=rw']),
            {
              stderr: [
                `[MCP] --exposition ${GONE}; all compact tools are served by ${named('compact')} with --set rw --profile full`,
              ],
              exits: [1],
            },
          );
          // The config file: refused before anything starts, naming the file.
          const fromFile = await refusalOf(launcher, [conf('readonly,high')]);
          assert.deepStrictEqual(fromFile.exits, [1]);
          assert.ok(
            fromFile.stderr.join('\n').includes('exposition.yaml is refused'),
          );
          assert.ok(
            fromFile.stderr
              .join('\n')
              .includes(
                `exposition (config file) ${GONE}; the high tools are served, beside the readonly ones, by ${named('full')} with --set rw --profile full`,
              ),
          );
        });
      }
    },
  );
}

for (const transportName of [
  'stdio',
  'http',
] satisfies ReadonlyArray<TransportName>) {
  describe(
    format(
      '%s: each binary’s help names its own tools and the other binaries of its transport',
      transportName,
    ),
    () => {
      const b = BINARIES_OF[transportName];

      for (const set of SETS) {
        it(format('%s', set), async () => {
          const launcher = LAUNCHERS[transportName][set];
          assert.equal(launcher.program, b[set].bin);
          const help = (await run(launcher, ['--help'])).stderr.join('\n');
          assert.ok(
            help.includes(
              `\nTOOLS:\n  ${b[set].bin} serves one ${launcher.sets === undefined ? 'fixed tool set' : 'set of tools, chosen by --set'}`,
            ),
          );
          assert.ok(!help.includes('--exposition='));
          // A -ro binary names its family's; a family's, the other family's.
          const pair: SetName =
            set === 'full'
              ? 'compact'
              : set === 'full-ro'
                ? 'full'
                : set === 'compact'
                  ? 'full'
                  : 'compact';
          assert.ok(
            help.includes(`npm i -g ${b[pair].pkg}, then ${b[pair].bin}\n`),
          );
          for (const other of ['stdio', 'http'] as const) {
            if (other === transportName) continue;
            for (const binary of Object.values(BINARIES_OF[other])) {
              assert.ok(!help.includes(`npm i -g ${binary.pkg},`));
            }
          }
        });
      }
    },
  );
}

type TinySet = 'tiny' | 'tiny-ro';

/**
 * The four tiny launchers, through their own packages: two per transport.
 */
const TINY_LAUNCHERS: Record<
  TransportName,
  Record<TinySet, Launcher & { pkg: string }>
> = {
  stdio: {
    tiny: {
      main: (edges) => tiny.main(edges),
      toolSet: tiny.toolSet,
      program: 'mcp-abap-adt-tiny',
      pkg: '@mcp-abap-adt/tiny',
    },
    'tiny-ro': {
      main: (edges) => tinyRo.main(edges),
      toolSet: tinyRo.toolSet,
      program: 'mcp-abap-adt-tiny-ro',
      pkg: '@mcp-abap-adt/tiny-ro',
    },
  },
  http: {
    tiny: {
      main: (edges) => tinyHttp.main(edges),
      toolSet: tinyHttp.toolSet,
      program: 'mcp-abap-adt-tiny-http',
      pkg: '@mcp-abap-adt/tiny-http',
    },
    'tiny-ro': {
      main: (edges) => tinyHttpRo.main(edges),
      toolSet: tinyHttpRo.toolSet,
      program: 'mcp-abap-adt-tiny-http-ro',
      pkg: '@mcp-abap-adt/tiny-http-ro',
    },
  },
};

/**
 * A tiny binary's help names its own tools, the other tiny binary and the
 * set's own binary of its transport, and no binary of another transport;
 * `--exposition` stops it with the sentence the other binaries of its
 * transport say.
 */
for (const transportName of [
  'stdio',
  'http',
] satisfies ReadonlyArray<TransportName>) {
  describe(
    format(
      '%s: each tiny binary’s help names its own tools and binaries of its transport alone',
      transportName,
    ),
    () => {
      const b = BINARIES_OF[transportName];
      const tinies = TINY_LAUNCHERS[transportName];
      const named = (set: SetName) => `\`${b[set].bin}\` (\`${b[set].pkg}\`)`;

      for (const set of ['tiny', 'tiny-ro'] satisfies ReadonlyArray<TinySet>) {
        it(format('%s', set), async () => {
          const launcher = tinies[set];
          const help = (await run(launcher, ['--help'])).stderr.join('\n');
          assert.ok(
            help.includes(
              `\nTOOLS:\n  ${launcher.program} serves one fixed tool set`,
            ),
          );
          assert.ok(!help.includes('--exposition='));
          const pair = tinies[set === 'tiny' ? 'tiny-ro' : 'tiny'];
          assert.ok(
            help.includes(`npm i -g ${pair.pkg}, then ${pair.program}\n`),
          );
          const own = b[set === 'tiny' ? 'full' : 'full-ro'];
          assert.ok(help.includes(`npm i -g ${own.pkg}, then ${own.bin}\n`));
          for (const other of ['stdio', 'http'] as const) {
            if (other === transportName) continue;
            for (const binary of Object.values(BINARIES_OF[other])) {
              assert.ok(!help.includes(`npm i -g ${binary.pkg},`));
            }
          }
          const otherTinies =
            TINY_LAUNCHERS[transportName === 'stdio' ? 'http' : 'stdio'];
          for (const binary of Object.values(otherTinies)) {
            assert.ok(!help.includes(`npm i -g ${binary.pkg},`));
          }
          assert.deepStrictEqual(
            await refusalOf(launcher, ['--exposition=readonly']),
            {
              stderr: [
                `[MCP] --exposition ${GONE}; the readonly tools (with system and search), beside the runs and the debugger, are served by ${named('full')} with --profile full`,
              ],
              exits: [1],
            },
          );
        });
      }
    },
  );
}

/**
 * Running code is in both sets (the owner, 2026-12-19): a `-ro` binary's run
 * tool offers `background` and starts a run, as the write binary's does. On each
 * transport, through the binary. On Streamable HTTP a background run is
 * state of a long session (spec §1.2): the calls run inside one opened
 * first (`SessionOpen`); without one, `background: true` is refused
 * `long_session_required`, nothing sent, and the call without it runs in
 * the call.
 */
for (const transportName of [
  'stdio',
  'http',
] satisfies ReadonlyArray<TransportName>) {
  describe(
    format('%s: both sets run a class in the background', transportName),
    () => {
      /**
       * One `RuntimeRunClass` call through `set`'s binary: `background: true`
       * unless `inCall`; over Streamable HTTP inside a long session unless
       * `session` is `false`.
       */
      const backgroundCall = async (
        set: SetName,
        { session = true, inCall = false } = {},
      ) => {
        const launcher = LAUNCHERS[transportName][set];
        const client = new Client({ name: 'parity', version: '1.0.0' });
        open.clients.push(client);
        let started: Run;
        if (transportName === 'stdio') {
          const envFile = path.join(workdir, 'background.env');
          fs.writeFileSync(
            envFile,
            [
              `SAP_URL=${standIn.url}`,
              'SAP_CLIENT=100',
              'SAP_AUTH_TYPE=basic',
              'SAP_CONNECTION_TYPE=http',
              'SAP_USERNAME=PARITY_USER',
              'SAP_PASSWORD=parity-password',
              '',
            ].join('\n'),
          );
          const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
          started = await run(
            launcher,
            [`--env-path=${envFile}`, '--system-type=onprem'],
            serverSide,
          );
          await client.connect(clientSide);
        } else {
          started = await run(launcher, [
            '--host=127.0.0.1',
            '--port=0',
            '--system-type=onprem',
          ]);
          const port = announcedPort();
          const url = `http://127.0.0.1:${port}/mcp/stream/http`;
          const headers = basicHeaders();
          await client.connect(
            clientTransport(
              new StreamableHTTPClientTransport(new URL(url), {
                requestInit: { headers },
              }),
            ),
          );
        }
        const listed = (await client.listTools()).tools.find(
          (tool) => tool.name === 'RuntimeRunClass',
        );
        const offered = Object.hasOwn(
          (listed?.inputSchema.properties ?? {}) as object,
          'background',
        );
        // Streamable HTTP: the long session's handle, opened first.
        let handle: { state_handle?: string } = {};
        if (transportName === 'http' && session) {
          const opened = await client.callTool({
            name: 'SessionOpen',
            arguments: {},
          });
          const content = JSON.stringify(opened.content);
          const at = content.indexOf('state_handle');
          assert.ok(at >= 0, content);
          const parsed = JSON.parse(
            (opened.content as Array<{ text: string }>)[0]?.text ?? '{}',
          ) as { state_handle: string };
          handle = { state_handle: parsed.state_handle };
        }
        const from = standIn.requests.length;
        const text = await client
          .callTool({
            name: 'RuntimeRunClass',
            arguments: {
              class_name: 'ZCL_PARITY_RUN',
              ...(inCall ? {} : { background: true }),
              ...handle,
            },
          })
          .then(
            (result) => JSON.stringify(result.content),
            (error: unknown) => String(error),
          );
        const reached = standIn.requests.length - from;
        await client.close();
        await started.stop();
        return {
          listed: listed !== undefined,
          offered,
          reached,
          runHandle: text.includes('run_handle'),
          sessionRequired: text.includes('long_session_required'),
        };
      };

      for (const set of ['full', 'full-ro'] as const) {
        it(`${set} offers background and starts a run`, async () => {
          const full = await backgroundCall(set);
          assert.deepStrictEqual(
            {
              listed: full.listed,
              offered: full.offered,
              runHandle: full.runHandle,
            },
            { listed: true, offered: true, runHandle: true },
          );
        });
      }

      if (transportName === 'http') {
        it('without a long session: background true is refused long_session_required, nothing sent; without it the run is in the call', async () => {
          const refused = await backgroundCall('full', { session: false });
          assert.deepStrictEqual(
            {
              runHandle: refused.runHandle,
              sessionRequired: refused.sessionRequired,
              reached: refused.reached,
            },
            { runHandle: false, sessionRequired: true, reached: 0 },
          );
          const inCall = await backgroundCall('full', {
            session: false,
            inCall: true,
          });
          assert.equal(inCall.runHandle, false);
          assert.equal(inCall.sessionRequired, false);
          assert.ok(
            inCall.reached > 0,
            'the run in the call reached the system',
          );
        });
      }
    },
  );
}

/** Turns of the event loop on short real waits until `done()` holds. */
async function until(done: () => boolean, limitMs = 10_000): Promise<void> {
  const end = Date.now() + limitMs;
  while (!done()) {
    if (Date.now() > end) throw new Error('the condition never held');
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}

/**
 * One read on a cloud system, its system lookup held at the stand-in, and
 * while it is held, over Streamable HTTP, whose requests are each their own,
 * the client closing its request — which ends no call. Then the lookup
 * answered: whether the read reached the stand-in, and how the server
 * exited.
 */
async function cancelledRead(set: SetName) {
  const launcher = LAUNCHERS.http[set];
  const className = 'ZCL_PARITY_CANCEL';
  const call = readCall(set, className);
  const hold = standIn.hold((r) => r.url.includes('systeminformation'));
  const controller = new AbortController();
  const started = await run(launcher, [
    '--host=127.0.0.1',
    '--port=0',
    '--system-type=cloud',
  ]);
  const port = announcedPort();
  const done = fetch(`http://127.0.0.1:${port}/mcp/stream/http`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...basicHeaders(),
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: call,
    }),
    signal: controller.signal,
  })
    .then((response) => response.text())
    .catch(() => 'cancelled');

  await hold.arrived;
  controller.abort();
  // A dropped request aborts nothing: the call is
  // live, its signal not aborted.
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.ok(activeTools().length > 0);
  assert.equal(
    activeTools().every((tool) => !tool.signal.aborted),
    true,
  );
  hold.release();
  await until(() => activeTools().length === 0);
  await done;
  const reached = standIn.requests.some((r) =>
    r.url.includes(className.toLowerCase()),
  );
  const exit = await started.stop();
  return { reached, exit };
}

/**
 * http: the window is the connection's system lookup, held. Over Streamable
 * HTTP the client closing its request ends no call: the tool runs once the
 * lookup is answered (a stdio process has its system information from its
 * start; a queued call that is sent a cancel keeps its place:
 * `stateful/noCallCancel.test.ts`).
 */
describe('http: a call during its system lookup, then a dropped request, on both sets', () => {
  it('the request closed ends no call: the read reaches the system', async () => {
    const full = await cancelledRead('full');
    const compact = await cancelledRead('compact');
    assert.deepStrictEqual(full, { reached: true, exit: 0 });
    assert.deepStrictEqual(compact, full);
  });
});

/**
 * http on ABAP Cloud: the first call that reaches the system asks
 * for its system information before its tool runs. A refused lookup is that
 * call's answer, its tool never run; the next call is not barred — it asks
 * again, and its tool runs once.
 */
for (const transportName of ['http'] satisfies ReadonlyArray<
  Exclude<TransportName, 'stdio'>
>) {
  describe(
    format(
      '%s: a refused system lookup is the call’s answer, and the next call asks again',
      transportName,
    ),
    () => {
      for (const set of ['full', 'compact'] satisfies ReadonlyArray<SetName>) {
        it(format('%s', set), async () => {
          const launcher = LAUNCHERS[transportName][set];
          const started = await run(launcher, [
            '--host=127.0.0.1',
            '--port=0',
            '--system-type=cloud',
          ]);
          const port = announcedPort();
          const url = `http://127.0.0.1:${port}/mcp/stream/http`;
          const client = new Client({ name: 'parity', version: '1.0.0' });
          open.clients.push(client);
          await client.connect(
            clientTransport(
              new StreamableHTTPClientTransport(new URL(url), {
                requestInit: { headers: basicHeaders() },
              }),
            ),
          );
          const isLookup = (r: { url: string }) =>
            r.url.includes('systeminformation');
          const reads = (className: string) =>
            standIn.requests.filter(
              (r) =>
                !isLogoff(r.url) && r.url.includes(className.toLowerCase()),
            ).length;
          const lookups = () => standIn.requests.filter(isLookup).length;
          const from = lookups();
          standIn.answerOnce(isLookup, 500);
          try {
            const refused = outcomeOf(
              await client.callTool(readCall(set, 'ZCL_PARITY_LOOKUP_ONE')),
            );
            assertMatchObject(refused, {
              ok: false,
              error: 'system_lookup_failed',
            });
            assert.equal(reads('ZCL_PARITY_LOOKUP_ONE'), 0);
            const answered = outcomeOf(
              await client.callTool(readCall(set, 'ZCL_PARITY_LOOKUP_TWO')),
            );
            assert.deepStrictEqual(answered, { ok: true });
            assert.equal(lookups() - from, 2);
            assert.equal(reads('ZCL_PARITY_LOOKUP_TWO'), 1);
          } finally {
            await client.close();
            assert.equal(await started.stop(), 0);
          }
        });
      }
    },
  );
}

/**
 * A write of one class on each set: the full set's lock, update, unlock; the
 * compact one write under a lock handle.
 */
const writeCall = (
  set: SetName,
  className: string,
): { name: string; arguments: Record<string, unknown> } => {
  const source_code = `CLASS ${className} DEFINITION. ENDCLASS. CLASS ${className} IMPLEMENTATION. ENDCLASS.`;
  return set === 'full'
    ? { name: 'UpdateClass', arguments: { class_name: className, source_code } }
    : {
        name: 'HandlerUpdate',
        arguments: {
          object_type: 'CLASS',
          class_name: className,
          source_code,
          lock_handle: 'LOCK_HANDLE_PLACEHOLDER',
        },
      };
};

/** The lock_handle a `HandlerLock` answer's text carries. */
function lockHandleOf(text: string): string {
  const read: unknown = JSON.parse(text);
  if (
    typeof read !== 'object' ||
    read === null ||
    !('lock_handle' in read) ||
    typeof read.lock_handle !== 'string'
  ) {
    throw new Error(`no lock_handle in ${text}`);
  }
  return read.lock_handle;
}

/** The write under `lockHandle`: compact's write runs under a lock its instance holds. */
const underLock = (
  write: { name: string; arguments: Record<string, unknown> },
  lockHandle: string,
) => ({
  name: write.name,
  arguments: { ...write.arguments, lock_handle: lockHandle },
});

/** A `tools/call` written in two halves on a raw socket: accepted before `finish()`. */
function halfPost(
  port: number,
  pathAndQuery: string,
  headers: Record<string, string>,
  body: object,
) {
  const text = JSON.stringify(body);
  const half = Math.floor(text.length / 2);
  const socket = net.connect(port, '127.0.0.1');
  socket.on('error', () => undefined);
  let received = '';
  socket.on('data', (chunk) => {
    received += chunk.toString('utf8');
  });
  const ended = new Promise<void>((r) => socket.on('close', () => r()));
  const head = [
    `POST ${pathAndQuery} HTTP/1.1`,
    `Host: 127.0.0.1:${port}`,
    'Content-Type: application/json',
    'Accept: application/json, text/event-stream',
    `Content-Length: ${Buffer.byteLength(text)}`,
    'Connection: close',
    ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`),
  ].join('\r\n');
  const sent = new Promise<void>((resolve) =>
    socket.on('connect', () =>
      socket.write(`${head}\r\n\r\n${text.slice(0, half)}`, () => resolve()),
    ),
  );
  return {
    sent,
    finish: async () => {
      socket.write(text.slice(half));
      await ended;
      return Number(received.split(' ')[1]);
    },
  };
}

/** What a refused call answered: the fields that tell the shutdown refusal. */
const shutdownRefusalOf = (outcome: Record<string, unknown>) => ({
  ok: outcome.ok,
  kind: outcome.kind,
  server: outcome.server,
});

/**
 * A write whose update is held at the stand-in when the shutdown starts
 * (stdio: stdin's end; http: `SIGTERM`), and a call accepted before
 * the latch whose body — or, over stdio, whose message — arrives after it.
 */
async function shutdownCase(transportName: TransportName, set: SetName) {
  const launcher = LAUNCHERS[transportName][set];
  const className = 'ZCL_PARITY_DOWN';
  const lateClass = 'ZCL_PARITY_LATE';
  const isUpdate = (r: { method: string; url: string }) =>
    r.method === 'PUT' && r.url.includes(className.toLowerCase());
  const hold = standIn.hold(isUpdate);
  const logoffsBefore = standIn.requests.filter((r) => isLogoff(r.url)).length;
  let started: Run;
  // The late call: sent after the trigger, its answer not read (the
  // transport closes with the process); only whether it reached the system.
  let late: () => Promise<unknown>;

  if (transportName === 'stdio') {
    const envFile = path.join(workdir, 'shutdown.env');
    fs.writeFileSync(
      envFile,
      [
        `SAP_URL=${standIn.url}`,
        'SAP_CLIENT=100',
        'SAP_AUTH_TYPE=basic',
        'SAP_CONNECTION_TYPE=http',
        'SAP_USERNAME=PARITY_USER',
        'SAP_PASSWORD=parity-password',
        '',
      ].join('\n'),
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'parity', version: '1.0.0' });
    open.clients.push(client);
    started = await run(
      launcher,
      [`--env-path=${envFile}`, '--system-type=onprem'],
      serverSide,
    );
    await client.connect(clientSide);
    // Compact's write runs under a lock the instance holds: the lock first.
    let write = writeCall(set, className);
    if (set === 'compact') {
      const locked = await client.callTool({
        name: 'HandlerLock',
        arguments: { object_type: 'CLASS', object_name: className },
      });
      const content = locked.content;
      const first = Array.isArray(content) ? content[0] : undefined;
      write = underLock(
        write,
        lockHandleOf(
          typeof first === 'object' &&
            first !== null &&
            'text' in first &&
            typeof first.text === 'string'
            ? first.text
            : '',
        ),
      );
    }
    void client
      .callTool(write, undefined, { timeout: 600_000 })
      .catch(() => undefined);
    await hold.arrived;
    started.processLike.stdin.emit('end');
    late = () =>
      client.callTool(writeCall(set, lateClass)).catch(() => undefined);
  } else {
    started = await run(launcher, [
      '--host=127.0.0.1',
      '--port=0',
      '--system-type=onprem',
    ]);
    const port = announcedPort();
    // Compact's write over HTTP runs under a lock the instance holds, and a
    // lock is taken only inside a long session (spec §1.2): the session
    // opened first, the lock in it, its state_handle in the header of the
    // write.
    let writeHeaders: Record<string, string> = basicHeaders();
    let write = writeCall(set, className);
    if (set === 'compact') {
      const opened = await fetch(`http://127.0.0.1:${port}/mcp/stream/http`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          ...basicHeaders(),
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 0,
          method: 'tools/call',
          params: { name: 'HandlerSession', arguments: { action: 'open' } },
        }),
      });
      const session = JSON.parse(
        ((await opened.json()) as { result: { content: { text: string }[] } })
          .result.content[0]?.text ?? '{}',
      ) as { state_handle: string };
      const locked = await fetch(`http://127.0.0.1:${port}/mcp/stream/http`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          ...basicHeaders(),
          'x-mcp-state-handle': session.state_handle,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 0,
          method: 'tools/call',
          params: {
            name: 'HandlerLock',
            arguments: { object_type: 'CLASS', object_name: className },
          },
        }),
      });
      const answer = JSON.parse(
        ((await locked.json()) as { result: { content: { text: string }[] } })
          .result.content[0]?.text ?? '{}',
      ) as { lock_handle: string; state_handle: string };
      assert.equal(answer.state_handle, session.state_handle);
      writeHeaders = {
        ...writeHeaders,
        'x-mcp-state-handle': answer.state_handle,
      };
      write = {
        name: write.name,
        arguments: { ...write.arguments, lock_handle: answer.lock_handle },
      };
    }
    void fetch(`http://127.0.0.1:${port}/mcp/stream/http`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...writeHeaders,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: write,
      }),
    }).catch(() => undefined);
    await hold.arrived;
    const pending = halfPost(port, '/mcp/stream/http', basicHeaders(), {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: writeCall(set, lateClass),
    });
    await pending.sent;
    await new Promise((r) => setTimeout(r, 100));
    started.processLike.emit('SIGTERM');
    late = () => pending.finish().catch(() => undefined);
  }

  const lateSent = late();
  // The process exits with the update still held: no tool is awaited, and
  // the session's logoff reaches the system before the update is answered.
  const exit = await started.exited;
  let loggedOffUnderHold = true;
  await until(
    () =>
      standIn.requests.filter((r) => isLogoff(r.url)).length > logoffsBefore,
  ).catch(() => {
    loggedOffUnderHold = false;
  });
  hold.release();
  await lateSent;
  await new Promise((r) => setTimeout(r, 100));
  const log = standIn.requests;
  const update = log.findIndex(isUpdate);
  return {
    exit,
    loggedOffUnderHold,
    unlockSent: log.some(
      (r, i) => i > update && r.url.includes('_action=UNLOCK'),
    ),
    lateReached: log.some((r) => r.url.includes(lateClass.toLowerCase())),
  };
}

for (const transportName of [
  'stdio',
  'http',
] satisfies ReadonlyArray<TransportName>) {
  describe(format('%s: the shutdown, on both sets', transportName), () => {
    it('a held write is not awaited: its session logged off under it, exit 0, no UNLOCK; a call after the latch reaches no tool', async () => {
      const full = await shutdownCase(transportName, 'full');
      const compact = await shutdownCase(transportName, 'compact');
      assert.deepStrictEqual(full, {
        exit: 0,
        loggedOffUnderHold: true,
        unlockSent: false,
        lateReached: false,
      });
      assert.deepStrictEqual(compact, full);
    });
  });
}
