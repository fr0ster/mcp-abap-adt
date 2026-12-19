/**
 * `--tool-prompts` / `MCP_TOOL_PROMPTS` / YAML `tool-prompts.enabled`
 * (owner, 2026-12-16): one row in every binary's table beside `--guides`,
 * read the same way — CLI over environment over YAML, off when no form
 * gives it, `on` or `true` lists the operation prompts, any other value
 * stops the read in fixed words, never repeated, and a launcher's start
 * with it ends there.
 *
 * Off (the default), a client sees the guides' catalog alone: none of the
 * nine operation prompts (`create`, `get`, `update`, `delete`, `activate`,
 * `check`, `unit_test`, `where_used`, `transport`) is listed, and
 * `prompts/get` answers each as an unknown prompt. On, they are listed
 * before the catalog and answered as before. The guides off with it off
 * leave no prompt at all (`guidesSwitch.test.ts`, `promptCatalogMatrix`).
 *
 * Runs in the unit suite; nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { afterEach, describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import { readHttpConfig } from '../../../../server-runtime/src/http/config/httpParameters';
import { main as httpMain } from '../../../../server-runtime/src/http/launcher';
import { launcherResourceProviders } from '../../../../server-runtime/src/resourceProviders';
import { readCoreConfig } from '../../../../server-runtime/src/stdio/config/coreParameters';
import { StdioServer } from '../../../../server-runtime/src/stdio/StdioServer';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { toolPromptsRefusal } from '../../../lib/config';
import type { YamlConfig } from '../../../lib/config/yamlConfig';
import { coreToolSets, fullToolSet, registryOf } from '../../../lib/toolSet';
import { surfaceOf } from '../../helpers/servedSurface';

afterEach(() => {
  resetProcessLatchForTests();
});

/** The nine operation prompts lib builds, in their order. */
const OPERATIONS = [
  'create',
  'get',
  'update',
  'delete',
  'activate',
  'check',
  'unit_test',
  'where_used',
  'transport',
];

type Reader = (
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml: YamlConfig | null,
) => boolean | undefined;

const READERS: ReadonlyArray<readonly [string, Reader]> = [
  ['stdio', (argv, env, yaml) => readCoreConfig(argv, env, yaml).toolPrompts],
  [
    'Streamable HTTP',
    (argv, env, yaml) => readHttpConfig(argv, env, yaml).toolPrompts,
  ],
];

const refusedAs =
  (name: string) =>
  (error: unknown): boolean =>
    error instanceof Error && error.message === toolPromptsRefusal(name);

describe('the tool prompts switch refusal', () => {
  it('names the setting in fixed words', () => {
    assert.equal(
      toolPromptsRefusal('--tool-prompts'),
      'Invalid --tool-prompts: must be on, off, true or false',
    );
  });
});

for (const [name, read] of READERS) {
  describe(`${name}: --tool-prompts is read`, () => {
    it('off when not given', () => {
      assert.equal(read([], {}, null), false);
    });

    it('--tool-prompts=on, MCP_TOOL_PROMPTS=true and tool-prompts.enabled: true each list them', () => {
      assert.equal(read(['--tool-prompts=on'], {}, null), true);
      assert.equal(read([], { MCP_TOOL_PROMPTS: 'true' }, null), true);
      assert.equal(read([], {}, { 'tool-prompts': { enabled: true } }), true);
      assert.equal(read(['--tool-prompts=ON'], {}, null), true);
      assert.equal(read([], { MCP_TOOL_PROMPTS: ' On ' }, null), true);
      assert.equal(read([], {}, { 'tool-prompts': { enabled: 'on' } }), true);
    });

    it('off and false hide them; the CLI wins over the environment and YAML', () => {
      assert.equal(read(['--tool-prompts=off'], {}, null), false);
      assert.equal(read([], { MCP_TOOL_PROMPTS: 'FALSE' }, null), false);
      assert.equal(read([], {}, { 'tool-prompts': { enabled: false } }), false);
      assert.equal(
        read(
          ['--tool-prompts=off'],
          { MCP_TOOL_PROMPTS: 'on' },
          { 'tool-prompts': { enabled: true } },
        ),
        false,
      );
      assert.equal(
        read(
          [],
          { MCP_TOOL_PROMPTS: 'off' },
          { 'tool-prompts': { enabled: true } },
        ),
        false,
      );
      assert.equal(
        read(
          [],
          { MCP_TOOL_PROMPTS: 'on' },
          { 'tool-prompts': { enabled: false } },
        ),
        true,
      );
    });

    it('an empty value and YAML null are not given', () => {
      assert.equal(read([], { MCP_TOOL_PROMPTS: '' }, null), false);
      assert.equal(read([], {}, { 'tool-prompts': { enabled: null } }), false);
    });

    it('is independent of --guides', () => {
      assert.equal(read(['--guides=off'], {}, null), false);
      assert.equal(read(['--guides=off', '--tool-prompts=on'], {}, null), true);
    });

    it('a malformed value is refused in fixed words, in each form, never repeated', () => {
      for (const value of ['maybe', '1', 'yes', 'o n']) {
        assert.throws(
          () => read([`--tool-prompts=${value}`], {}, null),
          refusedAs('--tool-prompts'),
        );
        assert.throws(
          () => read([], { MCP_TOOL_PROMPTS: value }, null),
          refusedAs('MCP_TOOL_PROMPTS'),
        );
      }
      for (const value of ['maybe', 1, [true]]) {
        assert.throws(
          () => read([], {}, { 'tool-prompts': { enabled: value } }),
          refusedAs('tool-prompts.enabled (config file)'),
        );
      }
    });
  });
}

describe('a malformed --tool-prompts refuses the start', () => {
  it('the launcher says so on stderr in fixed words and exits 1', async () => {
    const lines: string[] = [];
    const exits: number[] = [];
    const server = await httpMain(
      {
        toolSet: coreToolSets,
        program: 'mcp-abap-adt-http',
        version: '0.0.0',
        packageName: '@mcp-abap-adt/http',
      },
      {
        argv: ['--tool-prompts=maybe'],
        stdout: () => {},
        stderr: (line) => {
          lines.push(line);
        },
        exit: (code) => {
          exits.push(code);
        },
        processLike: Object.assign(new EventEmitter(), {
          stdin: new EventEmitter(),
        }),
      },
    );
    assert.equal(server, undefined);
    assert.deepEqual(exits, [1]);
    assert.deepEqual(lines, [`[MCP] ${toolPromptsRefusal('--tool-prompts')}`]);
    assert.equal(lines.join('\n').includes('maybe'), false);
  });
});

describe('what prompts/list shows, the guides on', () => {
  for (const set of ['core', 'compact'] as const) {
    it(`${set}: by default the catalog alone, no operation prompt`, async () => {
      const names = (
        await surfaceOf(set, launcherResourceProviders({}))
      ).prompts.map((prompt) => prompt.name);
      assert.ok(names.length > 0, 'the catalog is listed');
      assert.ok(names.includes('analytics-change-impact'), names.join(', '));
      assert.deepEqual(
        names.filter((name) => OPERATIONS.includes(name)),
        [],
      );
    });

    it(`${set}: with --tool-prompts=on the nine operation prompts, then the catalog`, async () => {
      const off = (
        await surfaceOf(set, launcherResourceProviders({}))
      ).prompts.map((prompt) => prompt.name);
      resetProcessLatchForTests();
      const on = (
        await surfaceOf(set, launcherResourceProviders({}), true)
      ).prompts.map((prompt) => prompt.name);
      assert.deepEqual(on, [...OPERATIONS, ...off]);
    });
  }
});

/** A stdio server of the full set on `onprem`, with the launchers' providers, and a client on it. */
async function stdioClient(toolPrompts: boolean | undefined): Promise<{
  client: Client;
  close: () => Promise<void>;
}> {
  const server = new StdioServer(
    registryOf(fullToolSet, 'stdio', { dataTools: false }),
    undefined,
    {
      systemType: 'onprem',
      resourceProviders: launcherResourceProviders({}),
      ...(toolPrompts !== undefined && { toolPrompts }),
    },
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.start(undefined, serverSide);
  const client = new Client({ name: 'tool-prompts', version: '1' });
  await client.connect(clientSide);
  return {
    client,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}

const GET_ARGUMENTS = { object_type: 'class', name: 'ZCL_DEMO' };

describe('StdioServer: prompts/get of an operation prompt', () => {
  it('absent, each is answered as an unknown prompt', async () => {
    const { client, close } = await stdioClient(undefined);
    try {
      const listed = (await client.listPrompts()).prompts.map(
        (prompt) => prompt.name,
      );
      assert.deepEqual(
        listed.filter((name) => OPERATIONS.includes(name)),
        [],
      );
      for (const name of OPERATIONS) {
        await assert.rejects(
          client.getPrompt({ name, arguments: GET_ARGUMENTS }),
          (error: Error) => {
            assert.ok(error instanceof McpError, name);
            assert.equal(error.code, ErrorCode.InvalidParams, name);
            assert.ok(
              error.message.includes(`Prompt ${name} not found`),
              error.message,
            );
            return true;
          },
        );
      }
    } finally {
      await close();
    }
  });

  it('true, it is listed and answered as before', async () => {
    const { client, close } = await stdioClient(true);
    try {
      const listed = (await client.listPrompts()).prompts.map(
        (prompt) => prompt.name,
      );
      assert.deepEqual(listed.slice(0, OPERATIONS.length), OPERATIONS);
      const answer = await client.getPrompt({
        name: 'get',
        arguments: GET_ARGUMENTS,
      });
      assert.ok(answer.messages.length > 0);
    } finally {
      await close();
    }
  });
});
