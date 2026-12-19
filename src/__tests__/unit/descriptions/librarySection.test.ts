/**
 * The run tools' library section: `RunScript` and `RunScripts` (core,
 * tiny) and compact `HandlerScriptRun` and `HandlerScriptRuns` list, in
 * their descriptions, every library script the server serves — generated
 * from the typed headers, nothing written by hand — and nothing where the
 * library is off. The description rules (`descriptionRules.ts`) hold the
 * hand-written purpose and notes; this block is the headers' own text,
 * exempt from them by the owner's decision (2026-12-15, `purpose.test.ts`),
 * and held here to the headers instead.
 *
 * Runs in the unit suite: stdio servers over the SDK's in-memory
 * transport, as the launchers make them; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it, mock } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { InMemoryBackgroundRuns } from '../../../../background-runs-memory/src/InMemoryBackgroundRuns';
import { shippedLibrary } from '../../../../script-library/src/shippedLibrary';
import { launcherResourceProviders } from '../../../../server-runtime/src/resourceProviders';
import { StdioServer } from '../../../../server-runtime/src/stdio/StdioServer';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { InstanceBatch } from '../../../lib/batch/InstanceBatch';
import {
  LIBRARY_SECTION_HEADING,
  type LibraryScriptInterface,
  librarySection,
  modeOf,
  partsOfDescription,
  purpose,
  toolDescription,
  withLibrarySection,
} from '../../../lib/description';
import { parseScriptHeader } from '../../../lib/scriptHeader';
import type { ToolSet } from '../../../lib/toolSet';
import { scriptRunsOf } from '../../helpers/listingScriptRuns';
import { toolSets } from '../../helpers/servedTools';
import {
  registryOf,
  tinyReadOnlyToolSet,
  tinyToolSet,
} from '../../helpers/tinySets';

/** A header for the renderer's own cases: modes, an enum, nested members, alternatives. */
const FIXTURE = `/**
 * @script sample
 * @description Reads the sample; stores nothing, returns its count.
 * @input {
 *   "type": "object",
 *   "properties": {
 *     "package": {"type": "string", "description": "With package: the package read."},
 *     "objects": {"type": "array", "items": {"type": "object", "properties": {"type": {"enum": ["CLAS", "INTF"]}, "name": {"type": "string"}}, "required": ["type", "name"]}, "description": "With objects: the objects."},
 *     "depth": {"type": "integer", "description": "Without package: the hops."},
 *     "number": {"type": ["integer", "string"]},
 *     "format": {"enum": ["json", "lines"], "description": "The form."}
 *   },
 *   "anyOf": [{"required": ["package"]}, {"required": ["objects"]}]
 * }
 * @output {
 *   "type": "object",
 *   "properties": {
 *     "index_uri": {"type": "string"},
 *     "count": {"type": "integer"},
 *     "mode": {"enum": ["a", "b"]},
 *     "resources": {"type": "array", "items": {"type": "object", "properties": {"uri": {"type": "string"}}}},
 *     "facts": {"type": "object", "properties": {"x": {"type": "string"}}}
 *   }
 * }
 */
return 1;`;

function fixtureHeader() {
  const header = parseScriptHeader(FIXTURE);
  assert.ok(header !== undefined && !('problems' in header));
  return header;
}

describe('the library section, rendered from headers', () => {
  it('lists a script by group: its URI and description, its args in full with their modes, then the fields it answers', () => {
    const section = librarySection([
      {
        group: 'g',
        uri: 'mcp-abap://library/g/sample.js',
        header: fixtureHeader(),
      },
    ]);
    assert.equal(
      section?.text,
      [
        LIBRARY_SECTION_HEADING,
        'g:',
        '- mcp-abap://library/g/sample.js: Reads the sample; stores nothing, returns its count.',
        '  args: package?: string (with package), objects?: { type: "CLAS"|"INTF", name: string }[] (with objects), depth?: integer (without package), number?: integer|string, format?: "json"|"lines"; give package, or objects',
        '  returns: { index_uri: string, count: integer, mode: "a"|"b", resources, facts }',
      ].join('\n'),
    );
  });

  it('reads a mode only from a description that opens With or Without and names it before a colon', () => {
    assert.equal(
      modeOf('With root and no development: x'),
      'with root and no development',
    );
    assert.equal(modeOf('Without development: x'), 'without development');
    assert.equal(modeOf('The URI: x'), undefined);
    assert.equal(modeOf('With no colon'), undefined);
    assert.equal(modeOf(undefined), undefined);
  });

  it('is absent for no script', () => {
    assert.equal(librarySection([]), undefined);
  });

  it('is put on an assembled description after its notes, replaced, and removed', () => {
    const base = toolDescription({ purpose: purpose('Runs a thing.') });
    const one = librarySection([
      { group: 'g', uri: 'u1', header: fixtureHeader() },
    ]);
    const two = librarySection([
      { group: 'h', uri: 'u2', header: fixtureHeader() },
    ]);
    const withOne = withLibrarySection(base, one);
    assert.equal(withOne, `${base}\n${one?.text}`);
    assert.equal(partsOfDescription(withOne)?.library, one);
    assert.equal(withLibrarySection(withOne, two), `${base}\n${two?.text}`);
    assert.equal(withLibrarySection(withOne, undefined), base);
    assert.equal(withLibrarySection('Written whole.', one), 'Written whole.');
  });
});

/** A stdio server of `toolSet` as a launcher makes it, `library` on or off, and a client of it. */
async function clientOf(
  toolSet: ToolSet,
  library: boolean,
): Promise<{ client: Client; tools: Tool[] }> {
  const server = new StdioServer(
    registryOf(toolSet, 'stdio', { dataTools: true }),
    undefined,
    {
      batch: new InstanceBatch({ keepRawParts: false }),
      ...(toolSet.backgroundRuns
        ? { backgroundRuns: new InMemoryBackgroundRuns() }
        : {}),
      ...scriptRunsOf(toolSet),
      resourceProviders: launcherResourceProviders({ scriptLibrary: library }),
    },
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.start(undefined, serverSide);
  const client = new Client({ name: 'library-section', version: '1' });
  await client.connect(clientSide);
  return { client, tools: (await client.listTools()).tools };
}

/** A member of a value from outside the type system, or none. */
function memberOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

/** The script URIs `ListResources` lists under the library on this server, as its answer's JSON names them. */
async function listedScripts(client: Client): Promise<string[]> {
  const answer = await client.callTool({
    name: 'ListResources',
    arguments: { query: 'library' },
  });
  const content = memberOf(answer, 'content');
  assert.ok(Array.isArray(content));
  const text = content.map((each) => memberOf(each, 'text')).join('');
  const resources = memberOf(JSON.parse(text), 'resources');
  assert.ok(Array.isArray(resources));
  const uris: string[] = [];
  for (const resource of resources) {
    const uri = memberOf(resource, 'uri');
    if (memberOf(resource, 'kind') === 'script' && typeof uri === 'string') {
      uris.push(uri);
    }
  }
  return uris;
}

/** The binaries whose run tools carry the section: their set, its family and its run tools. */
const BINARIES: readonly {
  readonly name: string;
  readonly toolSet: ToolSet;
  readonly set: 'core' | 'compact';
  readonly runTools: readonly string[];
}[] = [
  {
    name: 'core',
    toolSet: toolSets.stdio.core,
    set: 'core',
    runTools: ['RunScript', 'RunScripts'],
  },
  {
    name: 'core-ro',
    toolSet: toolSets.stdio['core-ro'],
    set: 'core',
    runTools: ['RunScript', 'RunScripts'],
  },
  {
    name: 'tiny',
    toolSet: tinyToolSet,
    set: 'core',
    runTools: ['RunScript', 'RunScripts'],
  },
  {
    name: 'tiny-ro',
    toolSet: tinyReadOnlyToolSet,
    set: 'core',
    runTools: ['RunScript', 'RunScripts'],
  },
  {
    name: 'compact',
    toolSet: toolSets.stdio.compact,
    set: 'compact',
    runTools: ['HandlerScriptRun', 'HandlerScriptRuns'],
  },
  {
    name: 'compact-ro',
    toolSet: toolSets.stdio['compact-ro'],
    set: 'compact',
    runTools: ['HandlerScriptRun', 'HandlerScriptRuns'],
  },
];

/** Every tool that starts a script run, by name, whatever the set. */
const RUN_TOOL_NAMES = [
  'RunScript',
  'RunScripts',
  'HandlerScriptRun',
  'HandlerScriptRuns',
];

describe('the run tools of every binary list the served library scripts', () => {
  const clients: Client[] = [];

  before(() => {
    mock.method(console, 'error', () => {});
    resetProcessLatchForTests();
  });

  after(async () => {
    for (const client of clients) await client.close();
    resetProcessLatchForTests();
    mock.restoreAll();
  });

  for (const binary of BINARIES) {
    it(`${binary.name}: ${binary.runTools.join(' and ')} carry every served script with all its args, generated from its header`, async () => {
      const { client, tools } = await clientOf(binary.toolSet, true);
      clients.push(client);
      const served = await listedScripts(client);
      assert.ok(served.length > 0, 'the library serves scripts here');
      // What the section must be: the shipped headers of this family, the
      // served ones, in the library's order.
      const expected: LibraryScriptInterface[] = shippedLibrary()
        .scripts.filter(
          (script) =>
            script.set === binary.set &&
            served.includes(
              `mcp-abap://library/${script.group}/${script.name}.js`,
            ),
        )
        .map((script) => ({
          group: script.group,
          uri: `mcp-abap://library/${script.group}/${script.name}.js`,
          header: script.header.script,
        }));
      assert.equal(expected.length, served.length);
      const section = librarySection(expected);
      assert.ok(section !== undefined);
      for (const name of binary.runTools) {
        const tool = tools.find((each) => each.name === name);
        assert.ok(tool !== undefined, `${name} is listed`);
        const description = tool.description ?? '';
        assert.ok(
          description.endsWith(`\n${section.text}`),
          `${name}'s section is the generated one`,
        );
        assert.equal(
          partsOfDescription(description)?.library?.text,
          section.text,
        );
        for (const script of expected) {
          assert.ok(
            description.includes(
              `- ${script.uri}: ${script.header.description}`,
            ),
          );
          for (const property of script.header.input.properties ?? []) {
            assert.ok(
              description.includes(`${property.name}?: `) ||
                description.includes(`${property.name}: `),
              `${script.uri}: ${property.name}`,
            );
          }
          // The fields the answer holds, every top-level one by name.
          const output = script.header.output;
          assert.ok(output !== undefined, `${script.uri} declares @output`);
          const returns = description
            .split('\n')
            .slice(
              description
                .split('\n')
                .indexOf(`- ${script.uri}: ${script.header.description}`),
            )
            .find((line) => line.startsWith('  returns: '));
          assert.ok(returns !== undefined, `${script.uri}: returns`);
          for (const property of output.properties ?? []) {
            assert.ok(
              returns.includes(` ${property.name}`),
              `${script.uri} returns ${property.name}`,
            );
          }
        }
      }
      // No other tool carries it.
      for (const tool of tools) {
        if (RUN_TOOL_NAMES.includes(tool.name)) continue;
        assert.equal(
          (tool.description ?? '').includes(LIBRARY_SECTION_HEADING),
          false,
          tool.name,
        );
      }
    });

    it(`${binary.name}: with the library off, the run tools carry no section`, async () => {
      const { client, tools } = await clientOf(binary.toolSet, false);
      clients.push(client);
      for (const name of binary.runTools) {
        const tool = tools.find((each) => each.name === name);
        assert.ok(tool !== undefined, `${name} is listed`);
        assert.equal(
          (tool.description ?? '').includes(LIBRARY_SECTION_HEADING),
          false,
        );
        assert.equal(
          partsOfDescription(tool.description ?? '')?.library,
          undefined,
        );
      }
    });
  }

  it("names each family's run tool in the instructions", async () => {
    for (const binary of BINARIES) {
      const { client } = await clientOf(binary.toolSet, true);
      clients.push(client);
      const run = binary.set === 'compact' ? 'HandlerScriptRun' : 'RunScript';
      assert.ok(
        (client.getInstructions() ?? '').includes(
          `are listed in ${run}'s description`,
        ),
        binary.name,
      );
    }
  });
});
