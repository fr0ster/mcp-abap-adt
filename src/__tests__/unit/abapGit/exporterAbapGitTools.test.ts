/**
 * `HandlerExporter`'s abapGit tools (`includeAbapGit`, 26.5.4): off unless
 * stated, like the data tools — without it no abapGit tool on any path,
 * whatever else its options state. With `true` every abapGit tool, with
 * `'reads'` the reads alone, as the server's tool sets (`fullToolSet`,
 * `fullReadOnlyToolSet`) carry them — on every path: `getToolNames()`,
 * `getHandlerEntries()`, `registerOnServer` and `createRegistry()`. Denied
 * actions remove them as any tool. Their admission is
 * `exporterAbapGitAdmission.test.ts`'s.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { isAbapGitTool } from '../../../lib/abapGit/tools';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import {
  abapGitReadEntries,
  abapGitWriteEntries,
} from '../../../lib/handlers/groups/AbapGitHandlersGroup';
import {
  HandlerExporter,
  type HandlerExporterOptions,
} from '../../../lib/handlers/HandlerExporter';
import type { SapEnvironment } from '../../../lib/handlers/interfaces';
import { noConnection } from '../../../lib/handlers/noConnection';
import { listedTool } from '../../../lib/listedTool';

const KINDS: ReadonlyArray<SapEnvironment | undefined> = [
  'onprem',
  'cloud',
  undefined,
];

const READS = abapGitReadEntries().map((entry) => entry.toolDefinition.name);
const ALL = [
  ...READS,
  ...abapGitWriteEntries().map((entry) => entry.toolDefinition.name),
];

const exporterFor = (
  systemType: SapEnvironment | undefined,
  options: Partial<HandlerExporterOptions> = {},
) =>
  new HandlerExporter({
    includeData: true,
    ...(systemType !== undefined && { systemType }),
    ...options,
  });

/** The abapGit tools of `exporter`'s entries (`getToolNames`). */
const namesOf = (exporter: HandlerExporter): string[] =>
  exporter.getToolNames().filter(isAbapGitTool);

/** The abapGit tools of `exporter.createRegistry()`'s groups. */
const registryNamesOf = (exporter: HandlerExporter): string[] =>
  exporter
    .createRegistry()
    .getHandlerGroups()
    .flatMap((group) => group.getHandlers())
    .map((entry) => entry.toolDefinition.name)
    .filter(isAbapGitTool);

/** The abapGit tools a server lists after `registerOnServer`. */
async function registeredNamesOf(exporter: HandlerExporter): Promise<string[]> {
  const server = new McpServer({ name: 'exporter', version: '1' });
  exporter.registerOnServer(server, async () => noConnection);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'exporter-client', version: '1' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  try {
    const names = (await client.listTools()).tools.map((tool) => tool.name);
    assert.ok(names.length > 15, 'the server lists the tools');
    return names.filter(isAbapGitTool);
  } finally {
    await client.close();
    await server.close();
  }
}

/** `names` as a plain registration lists them on `systemType`. */
const listedOn = (
  names: readonly string[],
  systemType: SapEnvironment | undefined,
): string[] =>
  [...abapGitReadEntries(), ...abapGitWriteEntries()]
    .filter(
      (entry) =>
        names.includes(entry.toolDefinition.name) &&
        listedTool(entry.toolDefinition, systemType).listed,
    )
    .map((entry) => entry.toolDefinition.name);

const sorted = (names: readonly string[]) => [...names].sort();

describe('HandlerExporter without includeAbapGit hands out no abapGit tool', () => {
  for (const systemType of KINDS) {
    const kind = systemType ?? 'no kind';

    it(`getToolNames and getHandlerEntries, ${kind}`, () => {
      const exporter = exporterFor(systemType);
      assert.ok(exporter.getToolNames().length > 15, 'it lists its tools');
      assert.deepEqual(namesOf(exporter), []);
      assert.deepEqual(
        namesOf(exporterFor(systemType, { includeAbapGit: false })),
        [],
      );
    });

    it(`createRegistry's groups, ${kind}`, () => {
      assert.deepEqual(registryNamesOf(exporterFor(systemType)), []);
    });

    it(`registerOnServer lists none, ${kind}`, async () => {
      assert.deepEqual(await registeredNamesOf(exporterFor(systemType)), []);
    });
  }
});

describe('HandlerExporter with includeAbapGit', () => {
  for (const [include, expected] of [
    [true, ALL],
    ['reads', READS],
  ] as const) {
    for (const systemType of KINDS) {
      const kind = systemType ?? 'no kind';
      const options = { includeAbapGit: include };

      it(`${String(include)}: getToolNames and getHandlerEntries, ${kind}`, () => {
        const exporter = exporterFor(systemType, options);
        assert.deepEqual(sorted(namesOf(exporter)), sorted(expected));
        assert.deepEqual(
          sorted(
            exporter
              .getHandlerEntries()
              .map((entry) => entry.toolDefinition.name)
              .filter(isAbapGitTool),
          ),
          sorted(expected),
        );
      });

      it(`${String(include)}: createRegistry's groups, ${kind}`, () => {
        assert.deepEqual(
          sorted(registryNamesOf(exporterFor(systemType, options))),
          sorted(expected),
        );
      });

      it(`${String(include)}: registerOnServer lists them on its kind, ${kind}`, async () => {
        const listed = listedOn(expected, systemType);
        assert.ok(listed.length > 0, 'the kind lists some');
        assert.deepEqual(
          sorted(await registeredNamesOf(exporterFor(systemType, options))),
          sorted(listed),
        );
      });
    }
  }

  it('a denied action removes its tool from every path', async () => {
    const exporter = exporterFor('onprem', {
      includeAbapGit: true,
      deniedActions: [
        parseDeniedEntry('PullAbapGitRepo', 'test'),
        parseDeniedEntry('ListAbapGitRepos', 'test'),
      ],
    });
    const kept = ALL.filter(
      (name) => name !== 'PullAbapGitRepo' && name !== 'ListAbapGitRepos',
    );
    assert.deepEqual(sorted(namesOf(exporter)), sorted(kept));
    assert.deepEqual(sorted(registryNamesOf(exporter)), sorted(kept));
    assert.deepEqual(
      sorted(await registeredNamesOf(exporter)),
      sorted(listedOn(kept, 'onprem')),
    );
  });

  it('link, pull and push are handed out without background: the exporter keeps no background runs', () => {
    const entries = exporterFor('onprem', {
      includeAbapGit: true,
    }).getHandlerEntries();
    for (const name of [
      'LinkAbapGitRepo',
      'PullAbapGitRepo',
      'PushAbapGitRepo',
    ]) {
      const entry = entries.find((e) => e.toolDefinition.name === name);
      assert.ok(entry !== undefined, name);
      const onprem = entry.toolDefinition.variants?.onprem.inputSchema;
      assert.ok(onprem !== undefined, name);
      assert.equal('background' in onprem.shape, false, name);
    }
  });
});
