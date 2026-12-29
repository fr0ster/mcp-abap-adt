/**
 * The file `--init-conf` writes controls the server whole: for each of the
 * four binaries the file is written by the binary's own `--init-conf`, every
 * key in it is stated with a valid example value — one key of each pair
 * that excludes the other — and the binary starts from it with `--conf`, no
 * argument beside it: no error, no warning, and the tools listed. On stdio
 * two more starts state the other key of each pair (`env`, `env-path`,
 * `browser-program`, `denied-tables`, the message server's address), so
 * every key of the file is stated in some start. Its stderr holds exactly
 * the start's own lines: anything else — a warning, a notice, a refusal —
 * fails the test.
 *
 * - stdio: `deferred-logon: true` in the file, so no SAP system is
 *   contacted; the MCP transport is in memory.
 * - HTTP: the listener on 127.0.0.1 and a free port, HTTPS from a
 *   certificate made for the test; the folder of the configs by
 *   `AUTH_BROKER_PATH`.
 *
 * Every empty setting of the file must have an example here, or be one
 * named as excluded: a new key fails this file until it is stated.
 *
 * Runs in `npm test`: temporary directories, one loopback listener, no SAP.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import {
  actionCatalogue,
  compactToolSetsOf,
  coreToolSets,
  type ToolSets,
} from '@mcp-abap-adt/lib/tool-set';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createSelfSignedCert } from '../../../../src/__tests__/unit/platform/httpTransport/helpers/selfSignedCert';
import { main as httpMain } from '../../http/launcher';
import { main as stdioMain } from '../../stdio/launcher';

const compactToolSets: ToolSets = compactToolSetsOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
  run: compactRunEntries,
});

const savedEnv = process.env;
afterEach(() => {
  process.env = savedEnv;
});

/** The process environment without any SAP_ or MCP_ variable, and `extra`. */
function cleanEnv(extra: NodeJS.ProcessEnv = {}): void {
  const clean: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(savedEnv)) {
    if (
      !key.startsWith('SAP_') &&
      !key.startsWith('MCP_') &&
      key !== 'AUTH_BROKER_PATH'
    ) {
      clean[key] = value;
    }
  }
  process.env = { ...clean, ...extra };
}

/** The keys of each pair that excludes the other, left unstated in the first start. */
const EXCLUDED: readonly string[] = [
  // One destination: `mcp`, not the env file.
  'env',
  'env-path',
  // One way to open the login URL.
  'browser-program',
  // An allow list of tables, not a deny list.
  'restrictions.denied-tables',
  // One RFC address: the application server's, not the message server's.
  'mshost',
  'msserv',
  'sysid',
  'group',
];

/**
 * The second start: the other key of each pair (stdio). The destination as
 * an env file by name, the login program, a deny list of tables, the
 * message server's address.
 */
const EXCLUDED_B: readonly string[] = [
  'mcp',
  'env-path',
  'browser',
  'restrictions.allowed-tables',
  'ashost',
  'sysnr',
];

/** The third start: the destination as an env file by path (stdio). */
const EXCLUDED_C: readonly string[] = [
  'mcp',
  'env',
  'browser-program',
  'restrictions.denied-tables',
  'mshost',
  'msserv',
  'sysid',
  'group',
];

/** Each stdio start: its name and the keys it leaves unstated. */
const STDIO_STARTS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['mcp, browser, allowed-tables, the application server', EXCLUDED],
  ['env, browser-program, denied-tables, the message server', EXCLUDED_B],
  ['env-path', EXCLUDED_C],
];

/**
 * The keys stated with another value than the one written: a free port,
 * and every tool the family serves, so no listed entry matches nothing.
 */
const CHOSEN: ReadonlyMap<string, string> = new Map([
  // A free port the system chooses, not the written 3000.
  ['http.port', '0'],
  ['enable-data-tools', 'true'],
  ['script-runs.allow-workaround', 'true'],
]);

/** What the example values are stated with, per binary. */
interface Examples {
  readonly folder: string;
  readonly resources: string;
  readonly scripts: string;
  readonly tls: { readonly cert: string; readonly key: string };
  readonly denied: string;
  readonly scriptOnly: string;
  /** The destination's env file, for `env-path`. */
  readonly envFile: string;
  /** A program for `browser-program`; never run (no login here). */
  readonly program: string;
}

/** A valid example value of each key the file writes empty, by its dotted key. */
function examples(given: Examples): ReadonlyMap<string, string> {
  return new Map<string, string>([
    ['system-type', 'onprem'],
    ['mcp', 'E2E'],
    ['env', 'E2E'],
    ['env-path', given.envFile],
    ['browser-program', given.program],
    ['restrictions.denied-tables', '["USR02"]'],
    ['mshost', 'msg-server.example'],
    ['msserv', 'sapmsE2E'],
    ['sysid', 'E2E'],
    ['group', 'PUBLIC'],
    ['auth-broker-path', given.folder],
    ['unsafe', 'false'],
    ['browser', 'none'],
    ['renewal', 'refresh-only'],
    ['browser-auth-port', '61002'],
    ['deferred-logon', 'true'],
    ['restore-session', 'false'],
    // RFC, so the RFC address keys are read, not refused.
    ['connection-type', 'rfc'],
    ['ashost', 'app-server.example'],
    // Quoted, as the file's words say: unquoted, YAML reads digits as a number.
    ['sysnr', '"00"'],
    ['saprouter', '/H/router.example/S/3299'],
    ['client', '"001"'],
    ['language', 'EN'],
    ['login-timeout', '300'],
    ['auth-debug', 'false'],
    ['batch.partsPerEnvelope', '50'],
    ['batch.openEnvelopes', '8'],
    ['requests.inFlight', '2'],
    ['read-buffer.mb', '64'],
    ['sql-line-break', 'crlf'],
    ['shutdown-timeout', '60'],
    ['stdio-message-limit', '10485760'],
    ['set', 'rw'],
    ['profile', 'my-profile'],
    ['annotations.read-only-hint', '[]'],
    ['restrictions.deny-actions', `[${given.denied}]`],
    ['restrictions.script-only-actions', `[${given.scriptOnly}]`],
    ['restrictions.default-action', 'deny'],
    ['restrictions.allowed-packages', '["Z*"]'],
    ['restrictions.allowed-requests', '[]'],
    ['resources.dir', given.resources],
    ['resources.script-dir', given.scripts],
    ['http.host', '127.0.0.1'],
    ['http.allowed-hosts', '[]'],
    ['http.allowed-origins', '[]'],
    ['http.enable-dns-protection', 'false'],
    ['http.tls.cert', given.tls.cert],
    ['http.tls.key', given.tls.key],
    ['http.tls.ca', given.tls.cert],
  ]);
}

/**
 * The file with every key stated: `# ` removed before every setting and
 * entry; an empty setting given its example; an excluded key, and what is
 * under it, left a comment. A setting with nothing under it and no example
 * fails the test.
 */
function stated(
  text: string,
  values: ReadonlyMap<string, string>,
  excluded: readonly string[] = EXCLUDED,
): string {
  const lines = text.split('\n');
  const out: string[] = [];
  const path: { depth: number; key: string }[] = [];
  let skipBelow: number | undefined;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    const body = line.startsWith('# ') ? line.slice(2) : undefined;
    if (body === undefined || body.trim().startsWith('#')) {
      out.push(line);
      continue;
    }
    const depth = body.length - body.trimStart().length;
    const trimmed = body.trim();
    if (skipBelow !== undefined && depth > skipBelow) {
      out.push(line);
      continue;
    }
    skipBelow = undefined;
    if (trimmed.startsWith('- ')) {
      // The start is on premise: an entry the file marks cloud only is
      // left a comment, as its words tell a person to.
      out.push(trimmed.includes('(cloud only)') ? line : body);
      continue;
    }
    const colon = trimmed.indexOf(':');
    const key = trimmed.slice(0, colon);
    const value = trimmed.slice(colon + 1).trim();
    while (path.length > 0 && (path[path.length - 1]?.depth ?? 0) >= depth) {
      path.pop();
    }
    const dotted = [...path.map((each) => each.key), key].join('.');
    path.push({ depth, key });
    if (excluded.includes(dotted)) {
      skipBelow = depth;
      out.push(line);
      continue;
    }
    const chosen = CHOSEN.get(dotted);
    if (chosen !== undefined) {
      out.push(`${' '.repeat(depth)}${key}: ${chosen}`);
      continue;
    }
    if (value !== '') {
      out.push(body);
      continue;
    }
    // A section, or a list whose entries follow: what is under it states it.
    const next = lines
      .slice(index + 1)
      .find(
        (each) =>
          each.startsWith('# ') && !each.slice(2).trim().startsWith('#'),
      );
    const nextDepth =
      next === undefined
        ? -1
        : next.slice(2).length - next.slice(2).trimStart().length;
    if (nextDepth > depth) {
      out.push(body);
      continue;
    }
    const example = values.get(dotted);
    assert.ok(example !== undefined, `no example for ${dotted}`);
    out.push(`${' '.repeat(depth)}${key}: ${example}`);
  }
  return out.join('\n');
}

/** The edges of a start: its lines and exits recorded. */
function edgesOf(argv: readonly string[]) {
  const stderr: string[] = [];
  const exits: number[] = [];
  const processLike = Object.assign(new EventEmitter(), {
    stdin: new EventEmitter(),
    stdout: new EventEmitter(),
  });
  return {
    stderr,
    exits,
    processLike,
    edges: {
      argv,
      stdout: () => {},
      stderr: (line: string) => stderr.push(line),
      exit: (code: number) => exits.push(code),
      processLike,
    },
  };
}

/**
 * What each line of a start is: one of the start's own lines, by its kind, or
 * `other: <line>`. The launchers write every line — the start's report, a
 * warning, a notice, a refusal — to the one stderr channel, so a clean start
 * is one whose lines are all the start's own: an unknown line fails it.
 */
function lineKinds(lines: readonly string[]): readonly string[] {
  return lines.map((line) => {
    if (line.startsWith('╔') && line.includes('SAP Connection Config')) {
      return 'connection';
    }
    if (
      line.startsWith('[MCP] Access restrictions: allow-actions ') &&
      !line.includes('matching nothing')
    ) {
      return 'restrictions';
    }
    if (line === '[MCP] Tool set: rw; tool profile: my-profile') {
      return 'tool set';
    }
    if (
      line ===
      "[MCP] --allow-workaround: the library's workaround scripts are served; a script run may create temporary classes in $TMP named ZCL_TMP_…, change, run and delete only those it created, and its cleanup deletes what it leaves"
    ) {
      return 'workaround';
    }
    if (line.startsWith('[MCP] ADT batch envelopes: at most ')) {
      return 'envelope bound';
    }
    if (
      line.startsWith('[MCP] Destination ') &&
      line.endsWith(
        ': the logon is deferred to the first tool call (deferred logon)',
      )
    ) {
      return 'deferred logon';
    }
    return `other: ${line}`;
  });
}

/** A clean stdio start's lines, in order. */
const STDIO_LINES = [
  'connection',
  'restrictions',
  'tool set',
  'workaround',
  'envelope bound',
  'deferred logon',
];

/** A clean HTTP start's lines, in order. */
const HTTP_LINES = ['restrictions', 'tool set', 'workaround', 'envelope bound'];

/** A write tool and a read tool of the family, not the profile's: the deny and script-only examples. */
function listExamples(
  tools: ToolSets,
  transport: 'stdio' | 'http',
): {
  readonly denied: string;
  readonly scriptOnly: string;
} {
  const heads = actionCatalogue(tools, transport).filter(
    (each) => !each.text.includes('.'),
  );
  // Not a script-run tool: those are hidden by deny-actions only.
  const writing = heads.filter(
    (each) => each.writes && !each.text.includes('Script'),
  );
  const denied = writing[0]?.text;
  const scriptOnly = writing[1]?.text;
  assert.ok(denied !== undefined && scriptOnly !== undefined);
  return { denied, scriptOnly };
}

/** The file the binary's own --init-conf writes into `folder`, read back. */
function initConf(
  folder: string,
  run: (argv: readonly string[]) => Promise<readonly number[]>,
): Promise<string> {
  return run(['--init-conf', 'e2e']).then((exits) => {
    assert.deepEqual(exits, [0]);
    return readFileSync(join(folder, 'conf', 'e2e.yaml'), 'utf8');
  });
}

describe('every key of a stdio file is stated in some start', () => {
  it('each key one start leaves unstated, another states', () => {
    const left = new Set(STDIO_STARTS.flatMap(([, excluded]) => excluded));
    for (const key of left) {
      assert.ok(
        STDIO_STARTS.some(([, excluded]) => !excluded.includes(key)),
        key,
      );
    }
  });
});

const STDIO = [
  ['mcp-abap-adt', coreToolSets, '@mcp-abap-adt/core'],
  ['mcp-abap-adt-compact', compactToolSets, '@mcp-abap-adt/compact'],
] as const;

for (const [program, toolSet, packageName] of STDIO) {
  describe(`${program}: the --init-conf file, every key stated, starts the server`, () => {
    for (const [startName, excluded] of STDIO_STARTS) {
      it(`starts from --conf alone (${startName}): no error, no warning, the tools listed`, async () => {
        const root = mkdtempSync(join(tmpdir(), 'init-conf-e2e-'));
        try {
          const folder = join(root, 'stores');
          const options = { toolSet, program, version: '0.0.0', packageName };
          cleanEnv();
          const text = await initConf(folder, async (argv) => {
            const run = edgesOf([...argv, '--auth-broker-path', folder]);
            await stdioMain(options, run.edges);
            return run.exits;
          });
          // The destination `mcp` names: a session file, never contacted.
          mkdirSync(join(folder, 'sessions'), { recursive: true });
          writeFileSync(
            join(folder, 'sessions', 'E2E.env'),
            [
              'SAP_AUTH_TYPE=basic',
              'SAP_USERNAME=E2E_USER',
              'SAP_PASSWORD=e2e-password',
              '',
            ].join('\n'),
          );
          const resources = join(root, 'resources');
          const scripts = join(root, 'scripts');
          mkdirSync(scripts);
          const cert = join(root, 'unused.pem');
          const file = join(root, 'full.yaml');
          writeFileSync(
            file,
            stated(
              text,
              examples({
                folder,
                resources,
                scripts,
                tls: { cert, key: cert },
                envFile: join(folder, 'sessions', 'E2E.env'),
                program: process.execPath,
                ...listExamples(toolSet, 'stdio'),
              }),
              excluded,
            ),
          );
          const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
          const run = edgesOf(['--conf', file]);
          await stdioMain(options, { ...run.edges, transport: serverSide });
          assert.deepEqual(run.exits, [], run.stderr.join('\n'));
          assert.deepEqual(
            lineKinds(run.stderr),
            STDIO_LINES,
            run.stderr.join('\n'),
          );
          // resources.dir reached the launcher: it made the directory.
          assert.ok(existsSync(resources), 'resources.dir is created');
          const client = new Client({
            name: 'init-conf-e2e',
            version: '1.0.0',
          });
          await client.connect(clientSide);
          try {
            const { tools } = await client.listTools();
            assert.ok(tools.length > 0, 'tools are listed');
          } finally {
            await client.close().catch(() => undefined);
            run.processLike.stdin.emit('end');
          }
        } finally {
          rmSync(root, { recursive: true, force: true });
        }
      });
    }
  });
}

const HTTP = [
  ['mcp-abap-adt-http', coreToolSets, '@mcp-abap-adt/http'],
  ['mcp-abap-adt-compact-http', compactToolSets, '@mcp-abap-adt/compact-http'],
] as const;

for (const [program, toolSet, packageName] of HTTP) {
  describe(`${program}: the --init-conf file, every key stated, starts the server`, () => {
    it('starts from --conf alone: no error, no warning, it listens', async () => {
      const root = mkdtempSync(join(tmpdir(), 'init-conf-e2e-'));
      const tls = createSelfSignedCert();
      try {
        const folder = join(root, 'stores');
        const options = { toolSet, program, version: '0.0.0', packageName };
        cleanEnv({ AUTH_BROKER_PATH: folder });
        const text = await initConf(folder, async (argv) => {
          const run = edgesOf(argv);
          await httpMain(options, run.edges);
          return run.exits;
        });
        const resources = join(root, 'resources');
        const scripts = join(root, 'scripts');
        mkdirSync(scripts);
        const file = join(root, 'full.yaml');
        writeFileSync(
          file,
          stated(
            text,
            examples({
              folder,
              resources,
              scripts,
              tls,
              envFile: join(folder, 'sessions', 'E2E.env'),
              program: process.execPath,
              ...listExamples(toolSet, 'http'),
            }),
          ),
        );
        const run = edgesOf(['--conf', file]);
        const server = await httpMain(options, run.edges);
        try {
          assert.deepEqual(run.exits, [], run.stderr.join('\n'));
          assert.ok(server !== undefined, 'the server listens');
          assert.deepEqual(
            lineKinds(run.stderr),
            HTTP_LINES,
            run.stderr.join('\n'),
          );
          // resources.dir reached the launcher: it made the directory.
          assert.ok(existsSync(resources), 'resources.dir is created');
        } finally {
          await server?.stop();
        }
      } finally {
        rmSync(root, { recursive: true, force: true });
        rmSync(tls.dir, { recursive: true, force: true });
      }
    });
  });
}
