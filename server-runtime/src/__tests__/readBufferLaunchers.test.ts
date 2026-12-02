/**
 * The three launchers hand the read buffer's settings to their host:
 * `--read-buffer-mb` as the bound, `--read-buffer=false` as none, nothing
 * given as the default bound; a bound beside the buffer off stops the start
 * before anything listens (docs/user-guide/CLI_OPTIONS.md "Read Buffer").
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { afterEach, describe, it, mock } from 'node:test';
import {
  DEFAULT_READ_BUFFER_MB,
  type InstanceReadBuffer,
} from '@mcp-abap-adt/lib/embeddable';
import { fullToolSet } from '@mcp-abap-adt/lib/tool-set';
import { main as httpMain } from '../http/launcher';
import { main as sseMain } from '../sse/launcher';
import { readCoreConfig } from '../stdio/config/coreParameters';
import { launch } from '../stdio/launcher';
import { StdioServer } from '../stdio/StdioServer';

const MB = 1024 * 1024;

const boundOf = (buffer: InstanceReadBuffer | false | undefined) =>
  buffer === false || buffer === undefined
    ? buffer
    : (buffer as unknown as { bound: number }).bound;

const savedEnv = process.env;
afterEach(() => {
  process.env = savedEnv;
  mock.restoreAll();
});

function cleanEnv(): void {
  const clean: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(savedEnv)) {
    if (!key.startsWith('SAP_') && !key.startsWith('MCP_')) clean[key] = value;
  }
  process.env = { ...clean, SAP_SYSTEM_TYPE: 'onprem' };
}

const edges = (argv: string[]) => {
  const stderr: string[] = [];
  const exits: number[] = [];
  return {
    stderr,
    exits,
    edges: {
      argv,
      stdout: () => {},
      stderr: (line: string) => stderr.push(line),
      exit: (code: number) => exits.push(code),
      processLike: Object.assign(new EventEmitter(), {
        stdin: new EventEmitter(),
      }),
    },
  };
};

type Listener = typeof httpMain | typeof sseMain;
const LISTENERS: ReadonlyArray<
  readonly [string, Listener, string, string, string[]]
> = [
  [
    'http',
    httpMain,
    'mcp-abap-adt-http',
    '@mcp-abap-adt/http',
    ['--host=127.0.0.1', '--port=0'],
  ],
  [
    'sse',
    sseMain,
    'mcp-abap-adt-sse',
    '@mcp-abap-adt/sse',
    ['--sse-host=127.0.0.1', '--sse-port=0'],
  ],
];

for (const [name, main, program, packageName, where] of LISTENERS) {
  describe(`${name}: the launcher's read buffer`, () => {
    const started = async (extra: string[]) => {
      cleanEnv();
      const run = edges([...where, ...extra]);
      const server = await main(
        { toolSet: fullToolSet, program, version: '0.0.0', packageName },
        run.edges,
      );
      return { server, ...run };
    };
    const made = (server: unknown) =>
      (
        server as { makeReadBuffer(): InstanceReadBuffer | false }
      ).makeReadBuffer();

    it('nothing given: the default bound', async () => {
      const { server, exits } = await started([]);
      try {
        assert.deepEqual(exits, []);
        assert.equal(boundOf(made(server)), DEFAULT_READ_BUFFER_MB * MB);
      } finally {
        await server?.stop();
      }
    });

    it('--read-buffer-mb: that bound', async () => {
      const { server } = await started(['--read-buffer-mb=3']);
      try {
        assert.equal(boundOf(made(server)), 3 * MB);
      } finally {
        await server?.stop();
      }
    });

    it('--read-buffer=false: none', async () => {
      const { server } = await started(['--read-buffer=false']);
      try {
        assert.equal(made(server), false);
      } finally {
        await server?.stop();
      }
    });

    it('a bound beside the buffer off stops the start, naming both forms', async () => {
      const { server, stderr, exits } = await started([
        '--read-buffer=false',
        '--read-buffer-mb=3',
      ]);
      assert.equal(server, undefined);
      assert.deepEqual(exits, [1]);
      assert.ok(
        stderr.some((line) =>
          line.includes(
            '--read-buffer-mb is given while --read-buffer turns the read buffer off',
          ),
        ),
      );
    });
  });
}

describe('stdio: the launcher’s read buffer', () => {
  const started: StdioServer[] = [];
  const launched = async (argv: string[]) => {
    cleanEnv();
    started.length = 0;
    mock.method(
      StdioServer.prototype,
      'start',
      async function (this: StdioServer) {
        started.push(this);
      },
    );
    const config = readCoreConfig(argv, process.env, null);
    await launch(
      config,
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
    );
    return (
      started[0] as unknown as { readBuffer: InstanceReadBuffer | undefined }
    ).readBuffer;
  };

  it('nothing given: the default bound', async () => {
    assert.equal(boundOf(await launched([])), DEFAULT_READ_BUFFER_MB * MB);
  });
  it('--read-buffer-mb: that bound', async () => {
    assert.equal(boundOf(await launched(['--read-buffer-mb=5'])), 5 * MB);
  });
  it('--read-buffer=false: none', async () => {
    assert.equal(await launched(['--read-buffer=false']), undefined);
  });
  it('a bound beside the buffer off is refused at the read of the configuration', () => {
    assert.throws(
      () =>
        readCoreConfig(['--read-buffer=false', '--read-buffer-mb=5'], {}, null),
      /--read-buffer-mb is given while --read-buffer turns the read buffer off/,
    );
  });
});
