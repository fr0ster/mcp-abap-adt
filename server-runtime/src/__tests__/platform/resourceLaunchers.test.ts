/**
 * The launchers' resource settings (spec §3.3, §3.4): `--resource-max-mb` /
 * `MCP_RESOURCE_MAX_MB` / YAML `resources.max-mb` is the bound of one
 * resource — a whole number from 4, at most the representable limit, any
 * other value refused at the read of the configuration without repeating
 * it — and reaches the store each launcher builds; an `MCP_RESOURCE_DIR`
 * the store cannot use stops the start before anything listens, naming the
 * setting and no path.
 *
 * Runs in `npm test`; temporary directories, listeners on 127.0.0.1:0. The
 * readers alone: `server-runtime/src/__tests__/resourceLaunchers.test.ts`.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, it, mock } from 'node:test';
import type { ScriptRunOwner } from '@mcp-abap-adt/lib/embeddable';
import { LiveSessionKeys } from '@mcp-abap-adt/lib/state';
import { coreToolSets } from '@mcp-abap-adt/lib/tool-set';
import { everyTool } from '../../../../src/__tests__/helpers/everyTool';
import { main as httpMain } from '../../http/launcher';
import { RESOURCE_DIRECTORY_FAULT } from '../../scriptRuns';
import { readCoreConfig } from '../../stdio/config/coreParameters';
import { launch } from '../../stdio/launcher';
import { StdioServer } from '../../stdio/StdioServer';

const MiB = 1024 * 1024;
const posix = process.platform !== 'win32';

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

/** Whether the owner's store keeps a text of `bytes` (a write in a fresh session). */
async function keeps(owner: ScriptRunOwner | undefined, bytes: number) {
  const store = owner?.resources;
  assert.ok(store !== undefined, 'the launcher built no resource store');
  const written = await store.write(new LiveSessionKeys().begin(), {
    kind: 'transfer',
    text: 'x'.repeat(bytes),
  });
  return !('refused' in written);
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

const LISTENERS = [
  [
    'http',
    httpMain,
    'mcp-abap-adt-http',
    '@mcp-abap-adt/http',
    ['--host=127.0.0.1', '--port=0'],
    'instanceScriptRunOwner',
  ],
] as const;

for (const [name, main, program, packageName, where, field] of LISTENERS) {
  describe(`${name}: the launcher's resource store`, () => {
    const started = async (extra: string[], env: NodeJS.ProcessEnv = {}) => {
      cleanEnv(env);
      const run = edges([...where, ...extra]);
      const server = await main(
        { toolSet: coreToolSets, program, version: '0.0.0', packageName },
        run.edges,
      );
      return { server, ...run };
    };
    const ownerOf = (server: unknown): ScriptRunOwner | undefined =>
      Reflect.get(Object(server), field);

    it('the bound given reaches the store', async () => {
      const { server, exits } = await started(['--resource-max-mb=5']);
      try {
        assert.deepEqual(exits, []);
        assert.equal(await keeps(ownerOf(server), 4 * MiB + 1), true);
        assert.equal(await keeps(ownerOf(server), 5 * MiB + 1), false);
      } finally {
        await server?.stop();
      }
    });

    it('--script-parallel-calls reaches the owner; 16 when not given', async () => {
      const given = await started(['--script-parallel-calls=5']);
      try {
        assert.equal(ownerOf(given.server)?.parallelCalls, 5);
      } finally {
        await given.server?.stop();
      }
      const absent = await started([]);
      try {
        assert.equal(ownerOf(absent.server)?.parallelCalls, 16);
      } finally {
        await absent.server?.stop();
      }
    });

    it('nothing given: 4 MiB', async () => {
      const { server } = await started([]);
      try {
        assert.equal(await keeps(ownerOf(server), 4 * MiB), true);
        assert.equal(await keeps(ownerOf(server), 4 * MiB + 1), false);
      } finally {
        await server?.stop();
      }
    });

    it('MCP_RESOURCE_DIR as a link stops the start, naming the setting and no path', async () => {
      if (!posix) return;
      const root = await mkdtemp(join(tmpdir(), 'mcp-test-resource-dir-'));
      try {
        await mkdir(join(root, 'real'));
        await symlink(join(root, 'real'), join(root, 'alias'));
        const { server, stderr, exits } = await started([], {
          MCP_RESOURCE_DIR: join(root, 'alias'),
        });
        assert.equal(server, undefined);
        assert.deepEqual(exits, [1]);
        assert.ok(
          stderr.includes(
            `[MCP] ${RESOURCE_DIRECTORY_FAULT}; the server did not start`,
          ),
        );
        assert.ok(stderr.every((line) => !line.includes(root)));
        // The start stopped before its access line.
        assert.ok(
          stderr.every((line) => !line.includes('Access restrictions:')),
        );
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });
  });
}

describe('stdio: the launcher’s resource store', () => {
  const launched = async (argv: string[], env: NodeJS.ProcessEnv = {}) => {
    cleanEnv(env);
    const started: StdioServer[] = [];
    mock.method(
      StdioServer.prototype,
      'start',
      async function (this: StdioServer) {
        started.push(this);
      },
    );
    const stderr: string[] = [];
    const exits: number[] = [];
    const config = readCoreConfig(argv, process.env, null);
    await launch(
      everyTool(config),
      {
        toolSet: coreToolSets,
        program: 'mcp-abap-adt',
        version: '0.0.0',
        packageName: '@mcp-abap-adt/core',
      },
      {
        stderr: (line: string) => stderr.push(line),
        exit: (code: number) => exits.push(code),
        processLike: Object.assign(new EventEmitter(), {
          stdin: new EventEmitter(),
        }),
        platform: 'linux',
      } as unknown as Parameters<typeof launch>[2],
    );
    const owner: ScriptRunOwner | undefined =
      started[0] === undefined
        ? undefined
        : Reflect.get(started[0], 'scriptRunOwner');
    return { owner, started, stderr, exits };
  };

  it('the bound given reaches the store', async () => {
    const { owner } = await launched(['--resource-max-mb=5']);
    assert.equal(await keeps(owner, 5 * MiB), true);
    assert.equal(await keeps(owner, 5 * MiB + 1), false);
  });

  it('--script-parallel-calls reaches the owner', async () => {
    const { owner } = await launched(['--script-parallel-calls=5']);
    assert.equal(owner?.parallelCalls, 5);
  });

  it('--script-parallel-calls not given: 16', async () => {
    const { owner } = await launched([]);
    assert.equal(owner?.parallelCalls, 16);
  });

  it('MCP_RESOURCE_DIR as a link stops the start before any transport opens', async () => {
    if (!posix) return;
    const root = await mkdtemp(join(tmpdir(), 'mcp-test-resource-dir-'));
    try {
      await mkdir(join(root, 'real'));
      await symlink(join(root, 'real'), join(root, 'alias'));
      const { started, stderr, exits } = await launched([], {
        MCP_RESOURCE_DIR: join(root, 'alias'),
      });
      assert.deepEqual(started, []);
      assert.deepEqual(exits, [1]);
      assert.ok(
        stderr.includes(
          `[MCP] ${RESOURCE_DIRECTORY_FAULT}; the server did not start`,
        ),
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
