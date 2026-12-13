/**
 * What each launcher hands the owner of script runs it builds from one row
 * (script-calls design, "Nesting depth, configurable"):
 * `--script-nesting-depth` / `MCP_SCRIPT_NESTING_DEPTH` / YAML
 * `script-runs.nesting-depth` reaches the owner's `scriptNestingDepth` —
 * 1 when not given or YAML null, 0 kept as 0 — and leaves its two bounds
 * at their own values.
 *
 * Runs in `npm test`: stdio with its server's start replaced (no transport
 * opens), Streamable HTTP and SSE listening on 127.0.0.1:0 with no client.
 * The readers alone: `src/__tests__/unit/scriptRuns/nestingDepth.test.ts`.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { afterEach, describe, it, mock } from 'node:test';
import { ScriptRunOwner } from '@mcp-abap-adt/lib/embeddable';
import { fullToolSet } from '@mcp-abap-adt/lib/tool-set';
import { readHttpConfig } from '../../http/config/httpParameters';
import {
  type HttpLauncherDeps,
  launch as launchHttp,
} from '../../http/launcher';
import { readSseConfig } from '../../sse/config/sseParameters';
import { launch as launchSse, type SseLauncherDeps } from '../../sse/launcher';
import { readCoreConfig } from '../../stdio/config/coreParameters';
import { type LauncherDeps, launch as launchStdio } from '../../stdio/launcher';
import { StdioServer } from '../../stdio/StdioServer';

type Yaml = Parameters<typeof readCoreConfig>[2];

const savedEnv = process.env;
afterEach(() => {
  process.env = savedEnv;
  mock.restoreAll();
});

function cleanEnv(extra: NodeJS.ProcessEnv = {}): void {
  const clean: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(savedEnv)) {
    if (!key.startsWith('SAP_') && !key.startsWith('MCP_')) clean[key] = value;
  }
  process.env = { ...clean, SAP_SYSTEM_TYPE: 'onprem', ...extra };
}

const processLike = () =>
  Object.assign(new EventEmitter(), { stdin: new EventEmitter() });

/** The HTTP and SSE launchers' deps. */
function listenerDeps(exits: number[]): HttpLauncherDeps & SseLauncherDeps {
  return {
    stderr: () => {},
    exit: (code) => {
      exits.push(code);
    },
    processLike: processLike(),
  };
}

/**
 * The owner a server holds in `field`: read as `unknown` and narrowed, so
 * what the tests assert on is a `ScriptRunOwner` by its class.
 */
function ownerOf(server: object, field: string): ScriptRunOwner | undefined {
  const held: unknown = Reflect.get(server, field);
  if (held === undefined) return undefined;
  assert.ok(held instanceof ScriptRunOwner, `${field} holds no owner`);
  return held;
}

type Launched = (
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml: Yaml,
) => Promise<ScriptRunOwner | undefined>;

/** stdio: the owner its server was built with; its start opens nothing. */
const stdio: Launched = async (argv, env, yaml) => {
  cleanEnv(env);
  const started: StdioServer[] = [];
  mock.method(
    StdioServer.prototype,
    'start',
    async function (this: StdioServer) {
      started.push(this);
    },
  );
  const exits: number[] = [];
  const deps: LauncherDeps = {
    browserStrategy: () => {
      throw new Error('no login in this test');
    },
    stderr: () => {},
    exit: (code) => {
      exits.push(code);
    },
    processLike: processLike(),
    platform: 'linux',
  };
  await launchStdio(
    readCoreConfig([...argv], process.env, yaml),
    {
      toolSet: fullToolSet,
      program: 'mcp-abap-adt',
      version: '0.0.0',
      packageName: '@mcp-abap-adt/core',
    },
    deps,
  );
  assert.deepEqual(exits, []);
  const server = started[0];
  assert.ok(server !== undefined, 'the stdio launcher started no server');
  return ownerOf(server, 'scriptRunOwner');
};

const http: Launched = async (argv, env, yaml) => {
  cleanEnv(env);
  const exits: number[] = [];
  const server = await launchHttp(
    readHttpConfig(
      ['--host=127.0.0.1', '--port=0', ...argv],
      process.env,
      yaml,
    ),
    {
      toolSet: fullToolSet,
      program: 'mcp-abap-adt-http',
      version: '0.0.0',
      packageName: '@mcp-abap-adt/http',
    },
    listenerDeps(exits),
  );
  assert.ok(server !== undefined, `the HTTP launcher exited: ${exits}`);
  try {
    return ownerOf(server, 'instanceScriptRunOwner');
  } finally {
    await server.stop();
  }
};

const sse: Launched = async (argv, env, yaml) => {
  cleanEnv(env);
  const exits: number[] = [];
  const server = await launchSse(
    readSseConfig(
      ['--sse-host=127.0.0.1', '--sse-port=0', ...argv],
      process.env,
      yaml,
    ),
    {
      toolSet: fullToolSet,
      program: 'mcp-abap-adt-sse',
      version: '0.0.0',
      packageName: '@mcp-abap-adt/sse',
    },
    listenerDeps(exits),
  );
  assert.ok(server !== undefined, `the SSE launcher exited: ${exits}`);
  try {
    return ownerOf(server, 'scriptRunOwner');
  } finally {
    await server.stop();
  }
};

const FORMS = (
  depth: number,
): ReadonlyArray<
  readonly [string, readonly string[], NodeJS.ProcessEnv, Yaml]
> => [
  ['CLI', [`--script-nesting-depth=${depth}`], {}, null],
  ['environment', [], { MCP_SCRIPT_NESTING_DEPTH: String(depth) }, null],
  ['YAML', [], {}, { 'script-runs': { 'nesting-depth': depth } }],
];

const LAUNCHERS = [
  ['stdio', stdio],
  ['http', http],
  ['sse', sse],
] as const;

for (const [name, launched] of LAUNCHERS) {
  describe(`${name}: --script-nesting-depth reaches the owner`, () => {
    for (const depth of [3, 0]) {
      for (const [form, argv, env, yaml] of FORMS(depth)) {
        it(`${form}: ${depth}, the two bounds left at 16`, async () => {
          const owner = await launched(argv, env, yaml);
          assert.ok(owner !== undefined, 'the launcher built no owner');
          assert.equal(owner.scriptNestingDepth, depth);
          assert.equal(owner.parallelCalls, 16);
          assert.equal(owner.scriptRunsParallel, 16);
        });
      }
    }

    it('not given: 1', async () => {
      const owner = await launched([], {}, null);
      assert.ok(owner !== undefined, 'the launcher built no owner');
      assert.equal(owner.scriptNestingDepth, 1);
    });

    it('YAML null: not given, 1', async () => {
      const owner = await launched(
        [],
        {},
        { 'script-runs': { 'nesting-depth': null } },
      );
      assert.ok(owner !== undefined, 'the launcher built no owner');
      assert.equal(owner.scriptNestingDepth, 1);
    });
  });
}
