/**
 * `--guides` / `MCP_GUIDES` / YAML `guides.enabled` (owner, 2026-12-15, for
 * the release-gate matrix's guides-off arm): one row in every binary's
 * table beside `--script-library`, read the same way — CLI over
 * environment over YAML, on when no form gives it, `off` or `false` hides
 * the guides, any other value stops the read in fixed words, never
 * repeated, and a launcher's start with it ends there.
 *
 * Hidden, a client finds nothing of the guides: no guide tool, no guide
 * resource, a guide URI is not found, no instructions text, tool
 * description, resource description or prompt names a guide, and no prompt
 * is listed — the catalog's come from the guides provider (prompt catalog
 * spec §6, decision 10) —, or the nine operation prompts alone with
 * `--tool-prompts=on`. Served (the
 * default), the instructions, the tool and resource lists and every
 * description are what they were before the switch existed
 * (`tests/fixtures/guides/guides-on.json`, recorded then; recorded again
 * with `WRITE_GUIDES_ON=1` where a change to what is served is intended —
 * the diff read before it is committed).
 *
 * Runs in the unit suite; nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, before, describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { readHttpConfig } from '../../../../server-runtime/src/http/config/httpParameters';
import { main as httpMain } from '../../../../server-runtime/src/http/launcher';
import { launcherResourceProviders } from '../../../../server-runtime/src/resourceProviders';
import { MemoryResourceStore } from '../../../../server-runtime/src/resourceStore';
import { readCoreConfig } from '../../../../server-runtime/src/stdio/config/coreParameters';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { guidesRefusal } from '../../../lib/config';
import type { YamlConfig } from '../../../lib/config/yamlConfig';
import { coreToolSets, fullToolSet, registryOf } from '../../../lib/toolSet';
import { repositoryRoot } from '../../helpers/repoRoot';
import {
  bodiesOf,
  type Surface,
  type SurfaceSet,
  surfaceOf,
} from '../../helpers/servedSurface';
import { ProviderServer } from '../resources/providerStand';
import { stand } from '../scriptRuns/runHarness';

afterEach(() => {
  resetProcessLatchForTests();
});

type Reader = (
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml: YamlConfig | null,
) => boolean | undefined;

const READERS: ReadonlyArray<readonly [string, Reader]> = [
  ['stdio', (argv, env, yaml) => readCoreConfig(argv, env, yaml).guides],
  [
    'Streamable HTTP',
    (argv, env, yaml) => readHttpConfig(argv, env, yaml).guides,
  ],
];

const refusedAs =
  (name: string) =>
  (error: unknown): boolean =>
    error instanceof Error && error.message === guidesRefusal(name);

describe('the guides switch refusal', () => {
  it('names the setting in fixed words', () => {
    assert.equal(
      guidesRefusal('--guides'),
      'Invalid --guides: must be on, off, true or false',
    );
  });
});

for (const [name, read] of READERS) {
  describe(`${name}: --guides is read`, () => {
    it('on when not given', () => {
      assert.equal(read([], {}, null), true);
    });

    it('--guides=off, MCP_GUIDES=false and guides.enabled: false each hide them', () => {
      assert.equal(read(['--guides=off'], {}, null), false);
      assert.equal(read([], { MCP_GUIDES: 'false' }, null), false);
      assert.equal(read([], {}, { guides: { enabled: false } }), false);
      assert.equal(read(['--guides=OFF'], {}, null), false);
      assert.equal(read([], { MCP_GUIDES: 'off' }, null), false);
      assert.equal(read([], {}, { guides: { enabled: 'off' } }), false);
    });

    it('on and true show them; the CLI wins over the environment and YAML', () => {
      assert.equal(read(['--guides=on'], {}, null), true);
      assert.equal(read([], { MCP_GUIDES: 'TRUE' }, null), true);
      assert.equal(read([], {}, { guides: { enabled: true } }), true);
      assert.equal(
        read(
          ['--guides=on'],
          { MCP_GUIDES: 'off' },
          { guides: { enabled: false } },
        ),
        true,
      );
      assert.equal(
        read([], { MCP_GUIDES: 'on' }, { guides: { enabled: false } }),
        true,
      );
    });

    it('an empty value and YAML null are not given', () => {
      assert.equal(read([], { MCP_GUIDES: '' }, null), true);
      assert.equal(read([], {}, { guides: { enabled: null } }), true);
    });

    it('is independent of --script-library', () => {
      assert.equal(read(['--script-library=off'], {}, null), true);
    });

    it('a malformed value is refused in fixed words, in each form, never repeated', () => {
      for (const value of ['maybe', '1', 'yes', 'of f']) {
        assert.throws(
          () => read([`--guides=${value}`], {}, null),
          refusedAs('--guides'),
        );
        assert.throws(
          () => read([], { MCP_GUIDES: value }, null),
          refusedAs('MCP_GUIDES'),
        );
      }
      for (const value of ['maybe', 1, [true]]) {
        assert.throws(
          () => read([], {}, { guides: { enabled: value } }),
          refusedAs('guides.enabled (config file)'),
        );
      }
    });
  });
}

describe('a malformed --guides refuses the start', () => {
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
        argv: ['--guides=maybe'],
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
    assert.deepEqual(lines, [`[MCP] ${guidesRefusal('--guides')}`]);
    assert.equal(lines.join('\n').includes('maybe'), false);
  });
});

const SETS: readonly SurfaceSet[] = ['core', 'compact'];
const GUIDE_TOOLS = ['FindGuide', 'ReadGuide', 'FindTool'];
const GUIDE_URI = 'mcp-abap://guide/index';

/** Every text a client reads at connect, with where it is from. */
function textsOf(surface: Surface): ReadonlyArray<readonly [string, string]> {
  return [
    ['instructions', surface.instructions],
    ['server description', surface.description],
    ...surface.tools.map(
      (tool) => [`tool ${tool.name}`, tool.description] as const,
    ),
    ...surface.resources.map(
      (resource) => [`resource ${resource.uri}`, resource.description] as const,
    ),
    ...surface.prompts.map(
      (prompt) => [`prompt ${prompt.name}`, prompt.description] as const,
    ),
  ];
}

/** The recorded surface; `WRITE_GUIDES_ON=1` records it again first (refused under CI). */
const GUIDES_ON = join(
  repositoryRoot(__dirname),
  'tests/fixtures/guides/guides-on.json',
);

describe('--guides=on: what a client sees is what it saw before the switch', () => {
  before(async () => {
    if (process.env.WRITE_GUIDES_ON !== '1') return;
    if (process.env.CI) throw new Error('WRITE_GUIDES_ON is refused under CI');
    const surfaces: Record<string, Surface> = {};
    for (const set of SETS) {
      surfaces[set] = await surfaceOf(set, launcherResourceProviders({}));
      resetProcessLatchForTests();
    }
    writeFileSync(GUIDES_ON, `${JSON.stringify(surfaces, null, 2)}\n`);
  });

  const recorded = (): Record<string, Surface> =>
    JSON.parse(readFileSync(GUIDES_ON, 'utf8'));

  for (const set of SETS) {
    it(`${set}: the default providers give the recorded surface, byte for byte`, async () => {
      const surface = await surfaceOf(set, launcherResourceProviders({}));
      assert.deepEqual(surface, recorded()[set]);
    });

    it(`${set}: --guides=on is the default`, async () => {
      const surface = await surfaceOf(
        set,
        launcherResourceProviders({ guides: true }),
      );
      assert.deepEqual(surface, recorded()[set]);
    });
  }
});

describe('--guides=off: nothing of the guides is listed, read or found', () => {
  for (const set of SETS) {
    for (const library of [true, false]) {
      const providers = () =>
        launcherResourceProviders({ guides: false, scriptLibrary: library });
      const which = library ? 'with the library' : 'and no library';

      it(`${set} ${which}: no guide tool, no guide resource`, async () => {
        const surface = await surfaceOf(set, providers());
        const names = surface.tools.map((tool) => tool.name);
        for (const tool of GUIDE_TOOLS) {
          assert.equal(names.includes(tool), false, tool);
        }
        assert.equal(
          surface.resources.some((resource) =>
            resource.uri.startsWith('mcp-abap://guide'),
          ),
          false,
          surface.resources.map((resource) => resource.uri).join(' '),
        );
      });

      it(`${set} ${which}: no prompt by default`, async () => {
        const surface = await surfaceOf(set, providers());
        assert.deepEqual(surface.prompts, []);
      });

      it(`${set} ${which}: with --tool-prompts=on the nine operation prompts alone, no catalog prompt`, async () => {
        const surface = await surfaceOf(set, providers(), true);
        assert.deepEqual(
          surface.prompts.map((prompt) => prompt.name),
          [
            'create',
            'get',
            'update',
            'delete',
            'activate',
            'check',
            'unit_test',
            'where_used',
            'transport',
          ],
        );
      });

      it(`${set} ${which}: no instructions, description, tool, resource or prompt names a guide`, async () => {
        const surface = await surfaceOf(set, providers(), true);
        for (const [where, text] of textsOf(surface)) {
          assert.equal(
            text.toLowerCase().includes('guide'),
            false,
            `${where}: ${text}`,
          );
          assert.equal(
            text.includes('mcp-abap://guide'),
            false,
            `${where}: ${text}`,
          );
        }
      });
    }

    it(`${set}: no resource or prompt body names a guide, the library's catalogs among them`, async () => {
      // The operation prompts on: their bodies are searched too; and
      // --allow-workaround, so the workaround catalog is read too.
      const bodies = await bodiesOf(
        set,
        launcherResourceProviders({ guides: false }),
        true,
        true,
      );
      assert.ok(
        bodies.some(([where]) =>
          where.includes('mcp-abap://library/workaround'),
        ),
        'the workaround catalog is read',
      );
      assert.ok(
        bodies.some(([where]) => where.startsWith('prompt ')),
        'a prompt is read',
      );
      for (const [where, text] of bodies) {
        assert.equal(
          text.toLowerCase().includes('guide'),
          false,
          `${where}: ${text}`,
        );
      }
    });

    it(`${set}: a guide URI is not found`, async () => {
      const server = new ProviderServer({
        registry: registryOf(fullToolSet, 'stdio', { dataTools: false }),
        providers: launcherResourceProviders({ guides: false }),
        nativeResources: 'stdio',
      });
      const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: 'off', version: '1.0.0' });
      await Promise.all([
        server.connect(serverSide),
        client.connect(clientSide),
      ]);
      try {
        await assert.rejects(client.readResource({ uri: GUIDE_URI }));
        const answer = await client.callTool({
          name: 'ReadResource',
          arguments: { uri: GUIDE_URI },
        });
        assert.equal(answer.isError, true);
        assert.ok(
          JSON.stringify(answer).includes('resource_not_available'),
          JSON.stringify(answer),
        );
      } finally {
        await client.close();
        await server.close();
      }
    });
  }

  it('the library stays served when only the guides are hidden', async () => {
    const owner = stand().owner;
    Object.assign(owner, { resources: new MemoryResourceStore() });
    const server = new ProviderServer({
      registry: registryOf(fullToolSet, 'stdio', { dataTools: false }),
      owner,
      scriptRunTools: { tools: 'full', scope: 'all' },
      providers: launcherResourceProviders({ guides: false }),
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'off', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    try {
      const answer = await client.callTool({
        name: 'ListResources',
        arguments: {},
      });
      const text = JSON.stringify(answer);
      assert.ok(text.includes('mcp-abap://library/analysis'), text);
      assert.equal(text.includes('mcp-abap://guide'), false, text);
    } finally {
      await client.close();
      await server.close();
    }
  });
});
