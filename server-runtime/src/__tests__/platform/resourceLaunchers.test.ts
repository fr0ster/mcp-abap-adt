/**
 * The launchers' resource settings (spec §3.3, §3.4): `--resource-max-mb` /
 * `MCP_RESOURCE_MAX_MB` / YAML `resources.max-mb` is the bound of one
 * resource — a whole number from 4, at most the representable limit, any
 * other value refused at the read of the configuration without repeating
 * it — and reaches the store each launcher builds; an `MCP_RESOURCE_DIR`
 * the store cannot use stops the start before anything listens, naming the
 * setting and no path.
 *
 * Runs in `npm test`; temporary directories, listeners on 127.0.0.1:0.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, it, mock } from 'node:test';
import {
  RESOURCE_MAX_MB_LIMIT,
  type ScriptRunOwner,
} from '@mcp-abap-adt/lib/embeddable';
import { LiveSessionKeys } from '@mcp-abap-adt/lib/state';
import { fullToolSet } from '@mcp-abap-adt/lib/tool-set';
import { readHttpConfig } from '../../http/config/httpParameters';
import { main as httpMain } from '../../http/launcher';
import { RESOURCE_DIRECTORY_REFUSED_LINE } from '../../scriptRuns';
import { readSseConfig } from '../../sse/config/sseParameters';
import { main as sseMain } from '../../sse/launcher';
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

const READERS = [
  ['core', readCoreConfig],
  ['http', readHttpConfig],
  ['sse', readSseConfig],
] as const;

for (const [name, read] of READERS) {
  describe(`${name}: --resource-max-mb is read`, () => {
    it('from the CLI, the environment and YAML; 4 when not given', () => {
      assert.equal(read([], {}, null).resourceMaxMb, 4);
      assert.equal(read(['--resource-max-mb=8'], {}, null).resourceMaxMb, 8);
      assert.equal(
        read([], { MCP_RESOURCE_MAX_MB: '6' }, null).resourceMaxMb,
        6,
      );
      assert.equal(
        read([], {}, { resources: { 'max-mb': 5 } }).resourceMaxMb,
        5,
      );
      assert.equal(
        read([`--resource-max-mb=${RESOURCE_MAX_MB_LIMIT}`], {}, null)
          .resourceMaxMb,
        RESOURCE_MAX_MB_LIMIT,
      );
    });

    it('a value below 4, not a whole number or past the limit is refused, never repeated', () => {
      for (const value of [
        '3',
        '0',
        '-4',
        '4.5',
        'abc',
        '1e3',
        String(RESOURCE_MAX_MB_LIMIT + 1),
      ]) {
        assert.throws(
          () => read([`--resource-max-mb=${value}`], {}, null),
          (error: unknown) =>
            error instanceof Error &&
            error.message ===
              `Invalid --resource-max-mb: must be a whole number of megabytes from 4 to ${RESOURCE_MAX_MB_LIMIT}`,
        );
      }
      assert.throws(
        () => read([], {}, { resources: { 'max-mb': 2 } }),
        /Invalid resources\.max-mb/,
      );
    });
  });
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
  [
    'sse',
    sseMain,
    'mcp-abap-adt-sse',
    '@mcp-abap-adt/sse',
    ['--sse-host=127.0.0.1', '--sse-port=0'],
    'scriptRunOwner',
  ],
] as const;

for (const [name, main, program, packageName, where, field] of LISTENERS) {
  describe(`${name}: the launcher's resource store`, () => {
    const started = async (extra: string[], env: NodeJS.ProcessEnv = {}) => {
      cleanEnv(env);
      const run = edges([...where, ...extra]);
      const server = await main(
        { toolSet: fullToolSet, program, version: '0.0.0', packageName },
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
        assert.ok(stderr.includes(RESOURCE_DIRECTORY_REFUSED_LINE));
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
      config,
      {
        toolSet: fullToolSet,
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
      assert.ok(stderr.includes(RESOURCE_DIRECTORY_REFUSED_LINE));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
