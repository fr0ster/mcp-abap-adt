import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { format } from 'node:util';
import * as z from 'zod';
import {
  parseDeniedEntry,
  parseScriptOnlyEntry,
} from '../../../lib/access/deniedActions';
import { toolAccess } from '../../../lib/access/toolAccess';
import { credentialFromDestination } from '../../../lib/credentialSources';
import { assertThrows } from '../../helpers/assertions';
/**
 * A plain registration (`registry.registerAllTools(mcpServer)` on an SDK
 * `McpServer`, the `./handlers` export) lists the variant its groups state
 * (`HandlerContext.systemType`, `HandlerExporter`'s `systemType`): the same
 * tools, descriptions, schemas and search `_meta` a `BaseMcpServer` stating
 * that variant lists for the same groups. With none stated, the definitions
 * as they are. `SAP_SYSTEM_TYPE` is read by neither: an embedded library
 * takes no configuration from the environment.
 */

import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { compactToolSet } from '../../../../compact/src/launcher';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { SYSTEM_TYPE_REQUIRED_WORDS } from '../../../lib/auth/serverRefusal';
import {
  isBackgroundRunTool,
  isBackgroundTool,
  longToolInTheCall,
} from '../../../lib/backgroundRuns/tools';
import { variantOf } from '../../../lib/clients';
import {
  createAbapConnection,
  systemKindOf,
} from '../../../lib/connectionFactory';
import { noopLogger } from '../../../lib/handlerLogger';
import { BaseHandlerGroup } from '../../../lib/handlers/base/BaseHandlerGroup';
import { BackgroundRunHandlersGroup } from '../../../lib/handlers/groups/BackgroundRunHandlersGroup';
import { ReadOnlyHandlersGroup } from '../../../lib/handlers/groups/ReadOnlyHandlersGroup';
import { SearchHandlersGroup } from '../../../lib/handlers/groups/SearchHandlersGroup';
import { SystemHandlersGroup } from '../../../lib/handlers/groups/SystemHandlersGroup';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import {
  defineTool,
  type HandlerContext,
  type HandlerEntry,
  type IHandlerGroup,
  type IHandlersRegistry,
  type SapEnvironment,
  type ToolDefinition,
} from '../../../lib/handlers/interfaces';
import {
  CompositeHandlersRegistry,
  REGISTER_TOOL_RESTRICTED_WORDS,
  REGISTER_TOOL_UNHELD_WORDS,
} from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { isLongTool } from '../../../lib/longTools';
import { isScriptRunTool } from '../../../lib/scriptRuns/tools';
import { adtStandIn } from '../../helpers/adtStandIn';
import { type Counting, countingConnection } from '../../helpers/batchHarness';
import { silentLogger } from '../../helpers/lowToCompact';
import { TestMcpServer } from '../../helpers/TestMcpServer';

type Listed = Awaited<ReturnType<Client['listTools']>>['tools'];

/** The `BaseMcpServer` the plain listing is compared with. */
class StatedServer extends BaseMcpServer {
  constructor(registry: IHandlersRegistry, systemType?: SapEnvironment) {
    super({
      name: 'plain-registration',
      version: '1.0.0',
      logger: noopLogger,
      ...(systemType !== undefined && { systemType }),
    });
    this.registerHandlers(registry);
  }
}

async function listedOn(server: McpServer): Promise<Listed> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'plain-registration', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  try {
    const { tools } = await client.listTools();
    return [...tools].sort((a, b) => a.name.localeCompare(b.name));
  } finally {
    await client.close();
  }
}

/**
 * What a server instance lists, its run tools' `background` left out: a
 * server runs an exported registry's run tools as its own (`background`
 * kept, refused in words without background runs, D26 E10), where a plain
 * registration keeps no runs and lists them without it.
 */
async function servedListing(
  server: McpServer,
  exported: boolean,
): Promise<Listed> {
  const listed = await listedOn(server);
  if (!exported) return listed;
  return listed.map((tool) => {
    if (!isBackgroundTool(tool.name)) return tool;
    const { background: _background, ...properties } =
      tool.inputSchema.properties ?? {};
    return { ...tool, inputSchema: { ...tool.inputSchema, properties } };
  });
}

/** What a plain SDK server lists for `registry`. */
async function plainListing(registry: IHandlersRegistry): Promise<Listed> {
  const server = new McpServer({ name: 'plain', version: '1.0.0' });
  registry.registerAllTools(server);
  return listedOn(server);
}

/** A case's registry and the definitions its groups hold. */
interface Registered {
  readonly registry: IHandlersRegistry;
  readonly definitions: readonly ToolDefinition[];
}

/** The groups each case registers, built afresh for each listing. */
const REGISTRIES: Readonly<
  Record<string, (systemType?: SapEnvironment) => Registered>
> = {
  'HandlerExporter (./handlers)': (systemType) => {
    const exporter = new HandlerExporter({
      ...(systemType !== undefined && { systemType }),
    });
    return {
      registry: exporter.createRegistry(),
      definitions: exporter
        .getHandlerEntries()
        .map((entry) => entry.toolDefinition),
    };
  },
  'the compact groups': (systemType) => {
    const groups = compactToolSet.groups(
      {
        ...noConnectionContext(),
        ...(systemType !== undefined && { systemType }),
      },
      'stdio',
      { dataTools: false },
    );
    return {
      registry: new CompositeHandlersRegistry(groups),
      definitions: groups
        .flatMap((group) => group.getHandlers())
        .map((entry) => entry.toolDefinition),
    };
  },
};

for (const [label, registeredFor] of Object.entries(REGISTRIES)) {
  describe(format('a plain registration of %s', label), () => {
    const exported = label.startsWith('HandlerExporter');
    const registryFor = (systemType?: SapEnvironment) =>
      registeredFor(systemType).registry;
    const previous = process.env.SAP_SYSTEM_TYPE;
    beforeEach(() => {
      delete process.env.SAP_SYSTEM_TYPE;
    });
    after(() => {
      if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
      else process.env.SAP_SYSTEM_TYPE = previous;
      resetProcessLatchForTests();
    });

    for (const systemType of [
      'cloud',
      'onprem',
    ] satisfies ReadonlyArray<SapEnvironment>) {
      it(
        format(
          'stating %s lists what a BaseMcpServer stating it lists: tools, descriptions, schemas, search members',
          systemType,
        ),
        async () => {
          const plain = await plainListing(registryFor(systemType));
          const stated = await servedListing(
            new StatedServer(registryFor(systemType), systemType),
            exported,
          );
          assert.deepStrictEqual(plain, stated);
        },
      );
    }

    it('cloud and onprem list differently (the comparison is not vacuous)', async () => {
      const cloud = await plainListing(registryFor('cloud'));
      const onprem = await plainListing(registryFor('onprem'));
      // Compared as JSON data: a key present as `undefined`, or a prototype,
      // is no difference here.
      assert.notDeepStrictEqual(
        JSON.parse(JSON.stringify(cloud)),
        JSON.parse(JSON.stringify(onprem)),
      );
    });

    it('stating none lists the definitions as they are', async () => {
      const { registry, definitions } = registeredFor();
      const plain = await plainListing(registry);
      assert.deepStrictEqual(
        plain,
        await servedListing(new StatedServer(registryFor()), exported),
      );
      // A plain registration keeps no background runs and no script runs:
      // no background-run tool, no script-run tool.
      assert.deepStrictEqual(
        plain.map((tool) => tool.name),
        definitions
          .map((definition) => definition.name)
          .filter(
            (name) => !isBackgroundRunTool(name) && !isScriptRunTool(name),
          )
          .sort((a, b) => a.localeCompare(b)),
      );
      // A listed long tool as a plain registration hands it out: without
      // background runs, it answers in the call (`longToolInTheCall`).
      const described = new Map(
        definitions.map((definition) => [
          definition.name,
          isLongTool(definition.name)
            ? longToolInTheCall(definition).description
            : definition.description,
        ]),
      );
      for (const tool of plain) {
        assert.equal(tool.description, described.get(tool.name));
      }
    });

    for (const systemType of [
      'cloud',
      'onprem',
      undefined,
    ] satisfies ReadonlyArray<SapEnvironment | undefined>) {
      it(
        format(
          'registerTool lists each tool as registerAllTools does where the groups state %s',
          systemType,
        ),
        async () => {
          const { registry, definitions } = registeredFor(systemType);
          const all = await plainListing(registry);
          const server = new McpServer({ name: 'single', version: '1.0.0' });
          for (const definition of definitions) {
            registry.registerTool(server, {
              toolDefinition: definition,
              call: async () => ({ content: [] }),
            });
          }
          const single = await listedOn(server);
          const shown = (tools: Listed) =>
            tools.map((tool) => [tool.name, tool.description, tool._meta]);
          assert.deepStrictEqual(shown(single), shown(all));
        },
      );
    }

    for (const systemType of [
      'cloud',
      'onprem',
      undefined,
    ] satisfies ReadonlyArray<SapEnvironment | undefined>) {
      it(
        format(
          'getRegisteredTools names exactly the tools listed where %s is stated',
          systemType,
        ),
        async () => {
          const { registry } = registeredFor(systemType);
          const listed = await plainListing(registry);
          assert.deepStrictEqual(
            [...registry.getRegisteredTools()].sort((a, b) =>
              a.localeCompare(b),
            ),
            listed.map((tool) => tool.name),
          );
        },
      );
    }

    it('SAP_SYSTEM_TYPE changes nothing on the plain path', async () => {
      const unstated = await plainListing(registryFor());
      const stated = await plainListing(registryFor('onprem'));
      process.env.SAP_SYSTEM_TYPE = 'cloud';
      assert.deepStrictEqual(await plainListing(registryFor()), unstated);
      assert.deepStrictEqual(await plainListing(registryFor('onprem')), stated);
    });
  });
}

/**
 * Groups that state different variants are refused at registration, before
 * anything is registered; the error names each group and what it states.
 * `registerAllTools` and `registerTool` take only one variant stated by every
 * group, or none stated by any.
 */
describe('a plain registration of groups that state different variants', () => {
  const searchOn = (systemType?: SapEnvironment) =>
    new SearchHandlersGroup({
      ...noConnectionContext(),
      ...(systemType !== undefined && { systemType }),
    });
  const systemOn = (systemType?: SapEnvironment) =>
    new SystemHandlersGroup({
      ...noConnectionContext(),
      ...(systemType !== undefined && { systemType }),
    });

  /** A server holding one tool of its own, registered first. */
  const withSentinel = () => {
    const server = new McpServer({ name: 'sentinel', version: '1.0.0' });
    server.registerTool('Sentinel', { description: 'Sentinel.' }, async () => ({
      content: [],
    }));
    return server;
  };
  const someDefinition = () => {
    const [entry] = searchOn().getHandlers();
    if (entry === undefined) throw new Error('the search group has a tool');
    return entry.toolDefinition;
  };

  it('registerAllTools refuses cloud beside onprem, naming each group and its variant, and registers nothing', async () => {
    const registry = new CompositeHandlersRegistry([
      searchOn('cloud'),
      systemOn('onprem'),
    ]);
    const server = withSentinel();
    assertThrows(
      () => registry.registerAllTools(server),
      'The handler groups state different system types: SearchHandlers states cloud, SystemHandlers states onprem',
    );
    assert.deepStrictEqual(
      (await listedOn(server)).map((tool) => tool.name),
      ['Sentinel'],
    );
    assert.deepStrictEqual(registry.getRegisteredTools(), []);
  });

  it('registerAllTools refuses cloud beside none, naming each group and its variant, and registers nothing', async () => {
    const registry = new CompositeHandlersRegistry([
      searchOn('cloud'),
      systemOn(),
    ]);
    const server = withSentinel();
    assertThrows(
      () => registry.registerAllTools(server),
      'The handler groups state different system types: SearchHandlers states cloud, SystemHandlers states none',
    );
    assert.deepStrictEqual(
      (await listedOn(server)).map((tool) => tool.name),
      ['Sentinel'],
    );
    assert.deepStrictEqual(registry.getRegisteredTools(), []);
  });

  for (const [_label, systemType] of [
    ['none stated by any group', undefined],
    ['cloud stated by every group', 'cloud'],
  ] satisfies ReadonlyArray<[string, SapEnvironment | undefined]>) {
    it(format('registerAllTools takes %s', _label), () => {
      const registry = new CompositeHandlersRegistry([
        searchOn(systemType),
        systemOn(systemType),
      ]);
      registry.registerAllTools(withSentinel());
    });
  }

  for (const [_label, search, system, words] of [
    [
      'cloud beside onprem',
      'cloud',
      'onprem',
      'The handler groups state different system types: SearchHandlers states cloud, SystemHandlers states onprem',
    ],
    [
      'cloud beside none',
      'cloud',
      undefined,
      'The handler groups state different system types: SearchHandlers states cloud, SystemHandlers states none',
    ],
  ] satisfies ReadonlyArray<
    [string, SapEnvironment | undefined, SapEnvironment | undefined, string]
  >) {
    it(
      format(
        'registerTool refuses %s, naming each group, and registers nothing',
        _label,
      ),
      async () => {
        const registry = new CompositeHandlersRegistry([
          searchOn(search),
          systemOn(system),
        ]);
        const definition = someDefinition();
        const server = withSentinel();
        assertThrows(
          () =>
            registry.registerTool(server, {
              toolDefinition: definition,
              call: async () => ({ content: [] }),
            }),
          words,
        );
        assert.deepStrictEqual(
          (await listedOn(server)).map((tool) => tool.name),
          ['Sentinel'],
        );
      },
    );
  }

  for (const [_label, systemType] of [
    ['none stated by any group', undefined],
    ['cloud stated by every group', 'cloud'],
  ] satisfies ReadonlyArray<[string, SapEnvironment | undefined]>) {
    it(format('registerTool takes %s', _label), () => {
      const registry = new CompositeHandlersRegistry([
        searchOn(systemType),
        systemOn(systemType),
      ]);
      const definition = someDefinition();
      registry.registerTool(withSentinel(), {
        toolDefinition: definition,
        call: async () => ({ content: [] }),
      });
    });
  }
});

/**
 * A call on the plain path takes its variant only from the groups' stated
 * `systemType`: with none stated it is refused `system_type_required`
 * whatever `SAP_SYSTEM_TYPE` says, before anything is sent.
 */
describe('a call on the plain path', () => {
  const previous = process.env.SAP_SYSTEM_TYPE;
  afterEach(() => {
    if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = previous;
  });

  /** Answers the variant its call's ADT client is built for (`variantOf`). */
  class VariantProbeGroup extends BaseHandlerGroup {
    protected groupName = 'VariantProbe';
    getHandlers(): HandlerEntry[] {
      return [
        defineTool(
          {
            name: 'VariantProbe',
            description: 'Answers the variant of the call.',
            inputSchema: z.object({}),
          },
          // Both parameters declared: the form decides how it is called.
          async (context, _args) => ({
            content: [{ type: 'text', text: variantOf(context.connection) }],
          }),
        ),
      ];
    }
  }

  async function probe(systemType: SapEnvironment | undefined) {
    const counting = countingConnection('document', undefined);
    const context: HandlerContext = {
      connection: counting.connection,
      logger: silentLogger,
      ...(systemType !== undefined && { systemType }),
    };
    const server = new McpServer({ name: 'plain-call', version: '1.0.0' });
    new CompositeHandlersRegistry([
      new VariantProbeGroup(context),
    ]).registerAllTools(server);
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'plain-call', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    try {
      const answer = await client.callTool({
        name: 'VariantProbe',
        arguments: {},
      });
      return { answer: JSON.stringify(answer), sent: counting.sent };
    } finally {
      await client.close();
    }
  }

  it('with no systemType stated and SAP_SYSTEM_TYPE=cloud, is refused system_type_required, nothing sent', async () => {
    process.env.SAP_SYSTEM_TYPE = 'cloud';
    const { answer, sent } = await probe(undefined);
    assert.ok(answer.includes(SYSTEM_TYPE_REQUIRED_WORDS));
    assert.ok(answer.includes('"isError":true'));
    assert.deepStrictEqual(sent, []);
  });

  for (const [systemType, environment] of [
    ['cloud', 'onprem'],
    ['onprem', 'cloud'],
  ] satisfies ReadonlyArray<[SapEnvironment, string]>) {
    it(
      format(
        'with systemType %s stated, runs on it whatever SAP_SYSTEM_TYPE (%s) says',
        systemType,
        environment,
      ),
      async () => {
        process.env.SAP_SYSTEM_TYPE = environment;
        const { answer } = await probe(systemType);
        assert.deepStrictEqual(JSON.parse(answer), {
          content: [{ type: 'text', text: systemType }],
        });
      },
    );
  }
});

/**
 * The plain path calls each entry with the call's context, as a server
 * instance does. Each tool answers on a plain `McpServer` as it answers
 * through a `BaseMcpServer` (`TestMcpServer`) on the same groups.
 */
describe('a plain registration calls each entry with the call’s context', () => {
  const groupsOn = (context: HandlerContext): IHandlerGroup[] => [
    ...compactToolSet.groups(context, 'stdio', { dataTools: false }),
    new ReadOnlyHandlersGroup(context),
    new BackgroundRunHandlersGroup(context),
  ];
  const contextOn = (counting: Counting): HandlerContext => ({
    connection: counting.connection,
    logger: silentLogger,
    systemType: 'onprem',
  });

  async function called(
    server: McpServer,
    name: string,
    args: Record<string, unknown>,
  ): Promise<string> {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'plain-form', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    try {
      return JSON.stringify(await client.callTool({ name, arguments: args }));
    } finally {
      await client.close();
    }
  }

  async function onPlain(name: string, args: Record<string, unknown>) {
    const counting = countingConnection('document', undefined);
    const server = new McpServer({ name: 'plain-form', version: '1.0.0' });
    new CompositeHandlersRegistry(
      groupsOn(contextOn(counting)),
    ).registerAllTools(server);
    return { answer: await called(server, name, args), sent: counting.sent };
  }

  async function onServer(name: string, args: Record<string, unknown>) {
    const counting = countingConnection('document', undefined);
    const embedded = new TestMcpServer({
      connection: counting.connection,
      systemType: 'onprem',
      logger: noopLogger,
      handlersRegistry: new CompositeHandlersRegistry(
        groupsOn(contextOn(counting)),
      ),
    });
    return {
      answer: await called(embedded, name, args),
      sent: counting.sent,
    };
  }

  for (const [_label, name, args] of [
    [
      'a compact tool',
      'HandlerTest',
      {
        action: 'syntax',
        object_type: 'CLASS',
        object_name: 'ZCL_PLACEHOLDER',
      },
    ],
    ['a readonly tool', 'GetProgram', { program_name: 'ZPLACEHOLDER' }],
    ['a background-run tool', 'ListBackgroundRuns', {}],
  ] satisfies ReadonlyArray<[string, string, Record<string, unknown>]>) {
    it(format('%s answers as through a BaseMcpServer', _label), async () => {
      const plain = await onPlain(name, args);
      const served = await onServer(name, args);
      assert.deepStrictEqual(plain, served);
      assert.ok(!plain.answer.includes('Cannot read properties'));
    });
  }
});

/**
 * A handler `HandlerExporter.getHandlerEntries()` hands out runs on the
 * system kind the exporter states (`systemType`), stated on the call's
 * connection before it runs; with none stated, none — `SAP_SYSTEM_TYPE` is
 * not read on this path. The embedder calls each entry with its context.
 */
describe('a handler getHandlerEntries hands out', () => {
  const previous = process.env.SAP_SYSTEM_TYPE;
  afterEach(() => {
    if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = previous;
  });

  /** The embedder's call of `name`, on a counting connection of its own. */
  async function embedderCall(
    systemType: SapEnvironment | undefined,
    name: string,
    args: Record<string, unknown>,
  ) {
    const exporter = new HandlerExporter({
      ...(systemType !== undefined && { systemType }),
    });
    const entry = exporter
      .getHandlerEntries()
      .find((e) => e.toolDefinition.name === name);
    if (entry === undefined) {
      throw new Error(`the exporter hands out ${name}`);
    }
    const counting = countingConnection('document', undefined);
    const context: HandlerContext = {
      connection: counting.connection,
      logger: silentLogger,
    };
    // A handed-out handler answers its result, or throws its refusal.
    const answer = await entry.call(context, args).then(
      (result) => JSON.stringify(result),
      (error) => String(error),
    );
    return {
      answer,
      kind: systemKindOf(counting.connection),
      sent: counting.sent,
    };
  }

  it('with no systemType stated and SAP_SYSTEM_TYPE=cloud, a handler is refused system_type_required, nothing sent', async () => {
    process.env.SAP_SYSTEM_TYPE = 'cloud';
    const { answer, sent } = await embedderCall(undefined, 'GetProgram', {
      program_name: 'ZPLACEHOLDER',
    });
    assert.ok(answer.includes(SYSTEM_TYPE_REQUIRED_WORDS));
    assert.deepStrictEqual(sent, []);
  });

  for (const [systemType, environment] of [
    ['cloud', 'onprem'],
    ['onprem', 'cloud'],
  ] satisfies ReadonlyArray<[SapEnvironment, string]>) {
    it(
      format(
        'with systemType %s stated, runs on it whatever SAP_SYSTEM_TYPE (%s) says',
        systemType,
        environment,
      ),
      async () => {
        process.env.SAP_SYSTEM_TYPE = environment;
        // The kind the call's ADT client is built for (`variantOf` reads it).
        const program = await embedderCall(systemType, 'GetProgram', {
          program_name: 'ZPLACEHOLDER',
        });
        assert.equal(program.kind, systemType);
        assert.deepStrictEqual(program.sent, [
          'GET /sap/bc/adt/programs/programs/zplaceholder/source/main?version=active',
        ]);
      },
    );
  }
});

/**
 * A listed long tool's read on the plain path runs on a connection of its
 * own (`runLongCall`), and its entry is called with that connection's
 * context there: it answers as through a `BaseMcpServer` on the same group,
 * on a connection the factory built.
 */
describe('a long read on the plain path', () => {
  const previous = process.env.SAP_SYSTEM_TYPE;
  afterEach(() => {
    if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = previous;
  });

  /** `SearchObject` (listed long) on `register`'s server. */
  async function searched(
    register: (context: HandlerContext) => McpServer,
  ): Promise<{ answer: string; requests: string[] }> {
    const standIn = await adtStandIn();
    try {
      process.env.SAP_SYSTEM_TYPE = 'onprem';
      const connection = createAbapConnection(
        { url: standIn.url, client: '100', authType: 'basic' },
        credentialFromDestination(
          new BasicAuthProvider('LONG_USER', 'long-password'),
        ),
      );
      await connection.connect();
      const before = standIn.requests.length;
      const server = register({
        connection,
        logger: silentLogger,
        systemType: 'onprem',
      });
      const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: 'plain-long', version: '1.0.0' });
      await Promise.all([
        server.connect(serverSide),
        client.connect(clientSide),
      ]);
      try {
        const answer = await client.callTool({
          name: 'SearchObject',
          arguments: { object_name: 'ZPLACEHOLDER*' },
        });
        return {
          answer: JSON.stringify(answer),
          requests: standIn.requests
            .slice(before)
            .map((request) => `${request.method} ${request.url}`)
            .filter((line) => line.includes('/repository/informationsystem/')),
        };
      } finally {
        await client.close();
      }
    } finally {
      await standIn.close();
    }
  }

  it('a listed long read answers as through a BaseMcpServer', async () => {
    assert.equal(isLongTool('SearchObject'), true);
    const plain = await searched((context) => {
      const server = new McpServer({ name: 'plain-long', version: '1.0.0' });
      new CompositeHandlersRegistry([
        new SearchHandlersGroup(context),
      ]).registerAllTools(server);
      return server;
    });
    const served = await searched(
      (context) =>
        new TestMcpServer({
          connection: context.connection,
          systemType: 'onprem',
          logger: noopLogger,
          handlersRegistry: new CompositeHandlersRegistry([
            new SearchHandlersGroup(context),
          ]),
        }),
    );
    assert.deepStrictEqual(plain, served);
    assert.ok(plain.requests.length > 0);
    assert.ok(!plain.answer.includes('Cannot read properties'));
  });
});

/**
 * `registerTool` calls a tool as `registerAllTools` does: through the path
 * of the group that holds it — the entry's call with the call's context,
 * the stated kind (`inStatedScope`) — so
 * groups stating cloud run the call as cloud whatever `SAP_SYSTEM_TYPE`
 * says. A tool no group of the registry holds has no context to run on and
 * is refused.
 */
describe('registerTool calls a tool as registerAllTools does', () => {
  const previous = process.env.SAP_SYSTEM_TYPE;
  afterEach(() => {
    if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = previous;
  });

  /** A probe answering the variant of its call. */
  class FormProbeGroup extends BaseHandlerGroup {
    protected groupName = 'FormProbe';
    getHandlers(): HandlerEntry[] {
      const definition = (name: string): ToolDefinition => ({
        name,
        description: 'Answers the variant of the call.',
        inputSchema: z.object({}),
      });
      return [
        defineTool(definition('ContextProbe'), async (context, _args) => ({
          content: [{ type: 'text', text: variantOf(context.connection) }],
        })),
      ];
    }
  }

  type Register = (
    registry: CompositeHandlersRegistry,
    server: McpServer,
    name: string,
  ) => void;
  const viaAll: Register = (registry, server) =>
    registry.registerAllTools(server);
  const viaOne: Register = (registry, server, name) => {
    const entry = registry
      .getHandlerGroups()
      .flatMap((group) => group.getHandlers())
      .find((e) => e.toolDefinition.name === name);
    if (entry === undefined) throw new Error(`a group holds ${name}`);
    registry.registerTool(server, entry);
  };

  async function answered(
    register: Register,
    groupsOn: (context: HandlerContext) => IHandlerGroup[],
    name: string,
    args: Record<string, unknown>,
  ) {
    const counting = countingConnection('document', undefined);
    const registry = new CompositeHandlersRegistry(
      groupsOn({
        connection: counting.connection,
        logger: silentLogger,
        systemType: 'cloud',
      }),
    );
    const server = new McpServer({ name: 'register-tool', version: '1.0.0' });
    register(registry, server, name);
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'register-tool', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    try {
      const answer = JSON.stringify(
        await client.callTool({ name, arguments: args }),
      );
      return { answer, sent: counting.sent };
    } finally {
      await client.close();
    }
  }

  const probes = (context: HandlerContext) => [new FormProbeGroup(context)];

  for (const name of ['ContextProbe']) {
    it(
      format(
        'groups stating cloud, SAP_SYSTEM_TYPE=onprem: %s runs as cloud, as registerAllTools runs it',
        name,
      ),
      async () => {
        process.env.SAP_SYSTEM_TYPE = 'onprem';
        const one = await answered(viaOne, probes, name, {});
        assert.deepStrictEqual(JSON.parse(one.answer), {
          content: [{ type: 'text', text: 'cloud' }],
        });
        assert.deepStrictEqual(one, await answered(viaAll, probes, name, {}));
      },
    );
  }

  it('a shipped readonly tool answers and sends as registerAllTools', async () => {
    const readonly = (context: HandlerContext) => [
      new ReadOnlyHandlersGroup(context),
    ];
    const args = { program_name: 'ZPLACEHOLDER' };
    const one = await answered(viaOne, readonly, 'GetProgram', args);
    assert.deepStrictEqual(
      one,
      await answered(viaAll, readonly, 'GetProgram', args),
    );
    assert.deepStrictEqual(one.sent, [
      'GET /sap/bc/adt/programs/programs/zplaceholder/source/main?version=active',
    ]);
  });

  it('a tool no group of the registry holds is refused, naming it', () => {
    const registry = new CompositeHandlersRegistry(
      probes({ ...noConnectionContext(), systemType: 'cloud' }),
    );
    assertThrows(
      () =>
        registry.registerTool(
          new McpServer({ name: 'register-tool', version: '1.0.0' }),
          {
            toolDefinition: {
              name: 'Elsewhere',
              description: 'Held by no group.',
              inputSchema: z.object({}),
            },
            call: async () => ({ content: [] }),
          },
        ),
      REGISTER_TOOL_UNHELD_WORDS('Elsewhere'),
    );
  });
});

/**
 * `registerTool` registers the entry given, its call included, as on main —
 * unless the registry's access decision narrowed that tool: then the
 * original entry is refused in fixed words and nothing is registered
 * (script-only Codex review, H2).
 */
describe('registerTool and the access decision', () => {
  type Policy = {
    readonly deny?: readonly string[];
    readonly scriptOnly?: readonly string[];
  };
  /** A group of one plain tool, `Plain`, answering `plain`. */
  class PlainGroup extends BaseHandlerGroup {
    protected groupName = 'plain';
    getHandlers(): HandlerEntry[] {
      return [
        defineTool(
          { name: 'Plain', description: 'Plain.', inputSchema: z.object({}) },
          async () => ({ content: [{ type: 'text', text: 'plain' }] }),
        ),
      ];
    }
  }
  /**
   * The compact set and `Plain` on onprem, their model view under `policy`,
   * and their original entries.
   */
  const compactUnder = (policy: Policy) => {
    const context = { ...noConnectionContext(), systemType: 'onprem' as const };
    const groups = [
      ...compactToolSet.groups(context, 'stdio', { dataTools: true }),
      new PlainGroup(context),
    ];
    const access = toolAccess(
      (policy.deny ?? []).map((entry) => parseDeniedEntry(entry, 'test')),
      {
        scriptOnlyActions: (policy.scriptOnly ?? []).map((entry) =>
          parseScriptOnlyEntry(entry, 'test'),
        ),
      },
    );
    const registry = new CompositeHandlersRegistry(access.forModel(groups));
    const original = (name: string) => {
      const entry = groups
        .flatMap((group) => group.getHandlers())
        .find((each) => each.toolDefinition.name === name);
      if (entry === undefined) throw new Error(`the set holds ${name}`);
      return entry;
    };
    return { registry, original };
  };
  /** `entry` with its call replaced by one answering `wrapped`. */
  const wrapped = (entry: HandlerEntry): HandlerEntry => ({
    ...entry,
    call: async () => ({ content: [{ type: 'text', text: 'wrapped' }] }),
  });
  /** What a client's call of `name` answers on `server`. */
  async function callOn(
    server: McpServer,
    name: string,
    args: Record<string, unknown>,
  ): Promise<string> {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'register-tool', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    try {
      return JSON.stringify(await client.callTool({ name, arguments: args }));
    } finally {
      await client.close();
    }
  }

  it('nothing configured: a wrapper entry registers with its own call', async () => {
    const { registry, original } = compactUnder({});
    const server = new McpServer({ name: 'single', version: '1.0.0' });
    registry.registerTool(server, wrapped(original('Plain')));
    const answer = await callOn(server, 'Plain', {});
    assert.ok(answer.includes('wrapped'), answer);
  });

  it('a tool the policy leaves whole (deny HandlerWrite.update.CLASS, Plain): a wrapper entry registers with its own call', async () => {
    const { registry, original } = compactUnder({
      deny: ['HandlerWrite.update.CLASS'],
    });
    const server = new McpServer({ name: 'single', version: '1.0.0' });
    registry.registerTool(server, wrapped(original('Plain')));
    const answer = await callOn(server, 'Plain', {});
    assert.ok(answer.includes('wrapped'), answer);
  });

  it('deny-actions HandlerGetData.SQL matches nothing (the value is lowercase sql): a wrapper entry registers and the tool is listed and callable', async () => {
    const { registry, original } = compactUnder({
      deny: ['HandlerGetData.SQL'],
    });
    const server = new McpServer({ name: 'single', version: '1.0.0' });
    // Registers, though the registry's decision touched the tool's entry.
    registry.registerTool(server, wrapped(original('HandlerGetData')));
    const listed = (await listedOn(server)).find(
      (each) => each.name === 'HandlerGetData',
    );
    assert.ok(listed !== undefined);
    // Its call is reached: data tools run in a session of their own, which
    // this host supplies none of, so the answer says so.
    const answer = await callOn(server, 'HandlerGetData', {
      max_rows: 1,
      object_name: 'T000',
    });
    assert.ok(answer.includes('fresh_connection_unavailable'), answer);
  });

  for (const [label, policy, tool] of [
    [
      'deny HandlerGetData.sql',
      { deny: ['HandlerGetData.sql'] },
      'HandlerGetData',
    ],
    [
      'script-only HandlerRead.CLASS',
      { scriptOnly: ['HandlerRead.CLASS'] },
      'HandlerRead',
    ],
    [
      // A type entry: CLASS leaves every action (a pair entry would keep
      // it in object_type for the others).
      'deny HandlerWrite.CLASS',
      { deny: ['HandlerWrite.CLASS'] },
      'HandlerWrite',
    ],
  ] as const) {
    it(`${label}: the original ${tool} entry is refused and nothing is registered`, async () => {
      const { registry, original } = compactUnder(policy);
      // A sentinel first: a server with no tool answers no tools/list.
      const server = new McpServer({ name: 'single', version: '1.0.0' });
      server.registerTool(
        'Sentinel',
        { description: 'Sentinel.' },
        async () => ({ content: [] }),
      );
      for (const entry of [original(tool), wrapped(original(tool))]) {
        assertThrows(
          () => registry.registerTool(server, entry),
          REGISTER_TOOL_RESTRICTED_WORDS(tool),
        );
      }
      assert.deepStrictEqual(
        (await listedOn(server)).map((listed) => listed.name),
        ['Sentinel'],
      );
      // The registry's own narrowed entry still registers.
      const held = registry
        .getHandlerGroups()
        .flatMap((group) => group.getHandlers())
        .find((entry) => entry.toolDefinition.name === tool);
      assert.ok(held !== undefined);
      registry.registerTool(server, held);
      const listed = (await listedOn(server)).find(
        (each) => each.name === tool,
      );
      assert.ok(listed !== undefined);
      assert.equal(
        JSON.stringify(listed?.inputSchema).includes('"CLASS"'),
        false,
      );
    });
  }
});
