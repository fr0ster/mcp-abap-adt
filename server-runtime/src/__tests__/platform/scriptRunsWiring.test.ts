/**
 * The launchers' script runs (spec §3.1, §5.1, §5.5): each of the three —
 * stdio, Streamable HTTP, SSE — makes one owner of the process's script
 * runs where its tool set serves them, hands it to every instance it makes,
 * which then lists the script-run tools, and to its shutdown, which kills
 * every child the owner holds in the trigger's tick; stdio's own logoffs at
 * once (a start that fails) kill them too. On a Node that cannot launch the
 * runner no owner is made: no script-run tool is listed, and the start says
 * so once on stderr.
 *
 * Runs in the unit suite: the launchers on in-memory or loopback
 * transports, no SAP system (inspection mode, or a listing that sends
 * nothing).
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fsModule, { type PathLike } from 'node:fs';
import { sep } from 'node:path';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { ScriptRunOwner } from '@mcp-abap-adt/lib/embeddable';
import { headerContext } from '@mcp-abap-adt/lib/http-transport';
import { fullToolSet } from '@mcp-abap-adt/lib/tool-set';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import * as launchModule from '../../../../script-runs/src/launch';
import { resetProcessLatchForTests } from '../../../../src/lib/activeTools';
import { main as httpMain } from '../../http/launcher';
import {
  SCRIPT_RUNS_NOT_INSTALLED_LINE,
  SCRIPT_RUNS_NOT_SERVED_LINE,
} from '../../scriptRuns';
import { main as sseMain } from '../../sse/launcher';
import { readCoreConfig } from '../../stdio/config/coreParameters';
import { launch } from '../../stdio/launcher';
import { StdioServer } from '../../stdio/StdioServer';

const FULL = ['RunScript', 'StopScript', 'GetScriptRun'];
/** What a stream's GET states: an SSE instance's connection source. */
const CREDENTIALS = {
  'x-sap-url': 'https://sap.invalid',
  'x-sap-client': '100',
  'x-sap-jwt-token': 'header.payload.signature',
};

const savedEnv = process.env;
beforeEach(() => {
  resetProcessLatchForTests();
});
afterEach(() => {
  process.env = savedEnv;
  mock.restoreAll();
  resetProcessLatchForTests();
});

function cleanEnv(): void {
  const clean: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(savedEnv)) {
    if (!key.startsWith('SAP_') && !key.startsWith('MCP_')) clean[key] = value;
  }
  process.env = { ...clean, SAP_SYSTEM_TYPE: 'onprem' };
}

/** Runs `body` as on a Node without `--permission` (before 22.13). */
async function withoutPermission<T>(body: () => Promise<T>): Promise<T> {
  const flags = process.allowedNodeEnvironmentFlags;
  Object.defineProperty(process, 'allowedNodeEnvironmentFlags', {
    value: new Set([...flags].filter((f) => f !== '--permission')),
    configurable: true,
  });
  try {
    return await body();
  } finally {
    Object.defineProperty(process, 'allowedNodeEnvironmentFlags', {
      value: flags,
      configurable: true,
    });
  }
}

/** Every `killAll` call, by the owner it was made on; the real one still runs. */
function recordKills(): ScriptRunOwner[] {
  const owners: ScriptRunOwner[] = [];
  const original = ScriptRunOwner.prototype.killAll;
  mock.method(
    ScriptRunOwner.prototype,
    'killAll',
    function (this: ScriptRunOwner) {
      owners.push(this);
      original.call(this);
    },
  );
  return owners;
}

const ownerOf = (instance: unknown): unknown =>
  (instance as { scriptRunOwner: unknown }).scriptRunOwner;

const namesOver = async (
  connect: (transport: InMemoryTransport) => Promise<void>,
) => {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await connect(serverSide);
  const client = new Client({ name: 'script-runs-wiring', version: '1' });
  await client.connect(clientSide);
  try {
    return (await client.listTools()).tools.map((tool) => tool.name);
  } finally {
    await client.close();
  }
};

describe('stdio: the launcher’s script runs', () => {
  const run = async () => {
    cleanEnv();
    const stderr: string[] = [];
    const exits: number[] = [];
    const processLike = Object.assign(new EventEmitter(), {
      stdin: new EventEmitter(),
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    let server: StdioServer | undefined;
    const start = StdioServer.prototype.start;
    mock.method(
      StdioServer.prototype,
      'start',
      function (this: StdioServer, ...args: Parameters<StdioServer['start']>) {
        server = this;
        return start.apply(this, args);
      },
    );
    await launch(
      readCoreConfig([], process.env, null),
      {
        toolSet: fullToolSet,
        program: 'mcp-abap-adt',
        version: '0.0.0',
        packageName: '@mcp-abap-adt/core',
      },
      {
        stderr: (line: string) => stderr.push(line),
        exit: (code: number) => exits.push(code),
        processLike,
        platform: 'linux',
        transport: serverSide,
      } as unknown as Parameters<typeof launch>[2],
    );
    const client = new Client({ name: 'script-runs-wiring', version: '1' });
    await client.connect(clientSide);
    return { server, client, stderr, exits, processLike };
  };

  it('serves the script-run tools on the owner it made', async () => {
    const { server, client } = await run();
    try {
      const names = (await client.listTools()).tools.map((tool) => tool.name);
      for (const name of FULL) assert.ok(names.includes(name), name);
      assert.ok(ownerOf(server) instanceof ScriptRunOwner);
    } finally {
      await client.close();
    }
  });

  it('its shutdown kills every child in the trigger’s tick, on that owner', async () => {
    const kills = recordKills();
    const { server, client, exits, processLike } = await run();
    try {
      processLike.emit('SIGTERM');
      // In the trigger's tick, before anything is awaited (spec §5.5).
      assert.ok(kills.length > 0);
      assert.ok(kills.every((owner) => owner === ownerOf(server)));
      for (let i = 0; i < 200 && exits.length === 0; i += 1) {
        await new Promise((resolve) => setImmediate(resolve));
      }
      assert.deepEqual(exits, [0]);
    } finally {
      await client.close().catch(() => undefined);
    }
  });

  it('a start that fails kills every child with its logoffs at once', async () => {
    cleanEnv();
    const kills = recordKills();
    mock.method(StdioServer.prototype, 'start', async () => {
      throw new Error('the transport could not open');
    });
    await assert.rejects(
      launch(
        readCoreConfig([], process.env, null),
        {
          toolSet: fullToolSet,
          program: 'mcp-abap-adt',
          version: '0.0.0',
          packageName: '@mcp-abap-adt/core',
        },
        {
          stderr: () => {},
          exit: () => {},
          processLike: Object.assign(new EventEmitter(), {
            stdin: new EventEmitter(),
          }),
          platform: 'linux',
        } as unknown as Parameters<typeof launch>[2],
      ),
    );
    assert.equal(kills.length, 1);
  });

  it('on a Node without --permission: no owner, no script-run tool, one line', async () => {
    const { server, client, stderr } = await withoutPermission(run);
    try {
      const names = (await client.listTools()).tools.map((tool) => tool.name);
      for (const name of FULL) assert.equal(names.includes(name), false);
      assert.equal(ownerOf(server), undefined);
      assert.deepEqual(
        stderr.filter((line) => line === SCRIPT_RUNS_NOT_SERVED_LINE),
        [SCRIPT_RUNS_NOT_SERVED_LINE],
      );
    } finally {
      await client.close();
    }
  });

  it("a launch configuration that throws (the runner's packages not found): the launcher starts, no script-run tool, one line in fixed words", async () => {
    const thrown =
      'script runs: /secret/path/quickjs-emscripten-core is not installed';
    mock.method(launchModule, 'launchConfiguration', () => {
      throw new Error(thrown);
    });
    const { server, client, stderr } = await run();
    try {
      const names = (await client.listTools()).tools.map((tool) => tool.name);
      assert.ok(names.length > 0);
      for (const name of FULL) assert.equal(names.includes(name), false);
      assert.equal(ownerOf(server), undefined);
      assert.deepEqual(
        stderr.filter((line) => line === SCRIPT_RUNS_NOT_INSTALLED_LINE),
        [SCRIPT_RUNS_NOT_INSTALLED_LINE],
      );
      assert.equal(
        stderr.some((line) => line.includes('/secret/path')),
        false,
      );
    } finally {
      await client.close();
    }
  });

  it("the runner's own file missing from the install: the launcher starts, no script-run tool, one line in fixed words", async () => {
    const exists = fsModule.existsSync;
    mock.method(
      fsModule,
      'existsSync',
      (file: PathLike) =>
        !(typeof file === 'string' && file.endsWith(`${sep}runner.js`)) &&
        exists(file),
    );
    const { server, client, stderr } = await run();
    try {
      const names = (await client.listTools()).tools.map((tool) => tool.name);
      assert.ok(names.length > 0);
      for (const name of FULL) assert.equal(names.includes(name), false);
      assert.equal(ownerOf(server), undefined);
      assert.deepEqual(
        stderr.filter((line) => line === SCRIPT_RUNS_NOT_INSTALLED_LINE),
        [SCRIPT_RUNS_NOT_INSTALLED_LINE],
      );
    } finally {
      await client.close();
    }
  });
});

type Listener = typeof httpMain | typeof sseMain;
const LISTENERS: ReadonlyArray<
  readonly [
    string,
    Listener,
    string,
    string[],
    (server: unknown) => {
      connect(transport: InMemoryTransport): Promise<void>;
    },
  ]
> = [
  [
    'http',
    httpMain,
    'mcp-abap-adt-http',
    ['--host=127.0.0.1', '--port=0'],
    (server) =>
      (
        server as {
          createPerRequestServer(): {
            connect(transport: InMemoryTransport): Promise<void>;
          };
        }
      ).createPerRequestServer(),
  ],
  [
    'sse',
    sseMain,
    'mcp-abap-adt-sse',
    ['--sse-host=127.0.0.1', '--sse-port=0'],
    (server) => {
      const instance = (
        server as {
          createSessionServer(): {
            init(context: ReturnType<typeof headerContext>): void;
            connect(transport: InMemoryTransport): Promise<void>;
          };
        }
      ).createSessionServer();
      // The stream's instance as a GET makes it: its context, its tools.
      instance.init(headerContext(CREDENTIALS));
      return instance;
    },
  ],
];

for (const [name, main, program, where, instanceOf] of LISTENERS) {
  describe(`${name}: the launcher’s script runs`, () => {
    const started = async () => {
      cleanEnv();
      const stderr: string[] = [];
      const exits: number[] = [];
      const processLike = Object.assign(new EventEmitter(), {
        stdin: new EventEmitter(),
      });
      const server = await main(
        {
          toolSet: fullToolSet,
          program,
          version: '0.0.0',
          packageName: `@mcp-abap-adt/${name}`,
        },
        {
          argv: where,
          stdout: () => {},
          stderr: (line: string) => stderr.push(line),
          exit: (code: number) => exits.push(code),
          processLike,
        },
      );
      assert.ok(server !== undefined);
      return { server, stderr, exits, processLike };
    };

    it('hands one owner to every instance, each serving the script-run tools', async () => {
      const { server } = await started();
      try {
        const owner = (server as unknown as Record<string, unknown>)[
          name === 'http' ? 'instanceScriptRunOwner' : 'scriptRunOwner'
        ];
        assert.ok(owner instanceof ScriptRunOwner);
        const first = instanceOf(server);
        const second = instanceOf(server);
        assert.equal(ownerOf(first), owner);
        assert.equal(ownerOf(second), owner);
        const names = await namesOver((transport) => first.connect(transport));
        for (const tool of FULL) assert.ok(names.includes(tool), tool);
      } finally {
        await server.stop();
      }
    });

    it('its shutdown kills every child in the trigger’s tick, on that owner', async () => {
      const kills = recordKills();
      const { server, exits, processLike } = await started();
      try {
        processLike.emit('SIGTERM');
        assert.ok(kills.length > 0);
        assert.ok(ownerOf(instanceOf(server)) === kills[0]);
        for (let i = 0; i < 200 && exits.length === 0; i += 1) {
          await new Promise((resolve) => setImmediate(resolve));
        }
        assert.deepEqual(exits, [0]);
      } finally {
        await server.stop().catch(() => undefined);
      }
    });

    it('on a Node without --permission: no owner, one line', async () => {
      const { server, stderr } = await withoutPermission(started);
      try {
        assert.equal(ownerOf(instanceOf(server)), undefined);
        const names = await namesOver((transport) =>
          instanceOf(server).connect(transport),
        );
        for (const tool of FULL) assert.equal(names.includes(tool), false);
        assert.deepEqual(
          stderr.filter((line) => line === SCRIPT_RUNS_NOT_SERVED_LINE),
          [SCRIPT_RUNS_NOT_SERVED_LINE],
        );
      } finally {
        await server.stop();
      }
    });
  });
}
