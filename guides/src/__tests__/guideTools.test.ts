/**
 * FindGuide, ReadGuide and FindTool (owner, 2026-12-13): the guidance made
 * visible in `tools/list`. A real server serving the guides and the library
 * over the SDK's in-memory transport, under the access configurations of
 * the case; the schemas list what this server serves, and the answers are
 * the resource tools' own on the same pages.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { fullToolSet, type ToolSet } from '@mcp-abap-adt/lib/tool-set';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { InMemoryScriptRuns } from '../../../script-runs/src/InMemoryScriptRuns';
import { MemoryResourceStore } from '../../../server-runtime/src/resourceStore';
import {
  registryOf,
  tinyToolSet,
} from '../../../src/__tests__/helpers/tinySets';
import { ProviderServer } from '../../../src/__tests__/unit/resources/providerStand';
import {
  type FakeChild,
  fakeRunner,
  until,
} from '../../../src/__tests__/unit/scriptRuns/runHarness';
import {
  parseAllowedEntry,
  parseDeniedEntry,
} from '../../../src/lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { ScriptRunOwner } from '../../../src/lib/scriptRuns/owner';
import { CORE_GROUP_TOOLS, guidesProvider } from '../index';
import { SHIPPED_USE_CASES } from '../useCases';
import { compactSet } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

interface Connected {
  readonly client: Client;
  /** The fake runs the server's script runs start. */
  readonly runs: ReturnType<typeof fakeRunner>;
  close(): Promise<void>;
}

async function connect(
  set: ToolSet,
  served: {
    readonly denied?: readonly string[];
    readonly allowed?: readonly string[];
    readonly providers?: boolean;
    /** Whether it keeps batches, as the hosts' instances do. */
    readonly batches?: true;
  } = {},
): Promise<Connected> {
  const library = scriptLibraryProvider();
  const registry = registryOf(
    set,
    'stdio',
    { dataTools: true },
    (served.denied ?? []).map((entry) => parseDeniedEntry(entry, 'test')),
    served.allowed === undefined
      ? undefined
      : {
          allowedActions: served.allowed.map((entry) =>
            parseAllowedEntry(entry, 'test'),
          ),
        },
  );
  const runs = fakeRunner([]);
  const owner = new ScriptRunOwner({
    store: new InMemoryScriptRuns(),
    runner: runs,
    resources: new MemoryResourceStore(),
  });
  const server = new ProviderServer({
    registry,
    owner,
    ...(served.batches === true ? { batches: true } : {}),
    ...(served.providers === false
      ? {}
      : { providers: [guidesProvider({ library }), library] }),
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'guide-tools', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return {
    client,
    runs,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}

/** The answer the server sent the fake script run `child` to its call `id`. */
async function scriptAnswer(
  child: FakeChild,
  id: number,
): Promise<{ readonly isError: boolean; readonly text: string }> {
  let found: unknown;
  await until(() => {
    for (const message of child.sent) {
      if (message.type === 'answer' && message.id === id) {
        found = message.result;
        return true;
      }
    }
    return false;
  });
  const content = member(found, 'content');
  const first: unknown = Array.isArray(content) ? content[0] : undefined;
  const text = member(first, 'text');
  return {
    isError: member(found, 'isError') === true,
    text: typeof text === 'string' ? text : JSON.stringify(found),
  };
}

type Listed = Awaited<ReturnType<Client['listTools']>>['tools'][number];

async function toolsOf(client: Client): Promise<Map<string, Listed>> {
  const { tools } = await client.listTools();
  return new Map(tools.map((tool) => [tool.name, tool]));
}

function member(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

function enumOf(tool: Listed | undefined, field: string): string[] {
  const values = member(
    member(member(tool?.inputSchema, 'properties'), field),
    'enum',
  );
  return Array.isArray(values)
    ? values.filter((value): value is string => typeof value === 'string')
    : [];
}

/** Compact's guide tools: HandlerHelp's actions (spec §7). */
const HELP_ACTION_OF: ReadonlyMap<string, string> = new Map([
  ['FindGuide', 'find_guide'],
  ['ReadGuide', 'read_guide'],
  ['FindTool', 'find_tool'],
]);

/**
 * A guide tool's call as the client's server serves it: core's own tool, or
 * compact's HandlerHelp action, FindTool's `action` its `task` (SC13).
 */
async function routed(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<{ name: string; arguments: Record<string, unknown> }> {
  const action = HELP_ACTION_OF.get(name);
  if (action === undefined || !(await toolsOf(client)).has('HandlerHelp')) {
    return { name, arguments: args };
  }
  const { action: task, ...rest } = args;
  return {
    name: 'HandlerHelp',
    arguments: {
      action,
      ...rest,
      ...(task === undefined ? {} : { task }),
    },
  };
}

/** A call's JSON answer. */
async function call(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<{
  readonly isError: boolean;
  readonly json: unknown;
  readonly text: string;
}> {
  const result = await client.callTool(await routed(client, name, args));
  const content = Array.isArray(result.content) ? result.content : [];
  const first: unknown = content[0];
  const text = member(first, 'text');
  const words = typeof text === 'string' ? text : '';
  let json: unknown;
  try {
    json = JSON.parse(words);
  } catch {
    json = undefined;
  }
  return { isError: result.isError === true, json, text: words };
}

function listOf(value: unknown, key: string): unknown[] {
  const list = member(value, key);
  return Array.isArray(list) ? list : [];
}

function stringOf(value: unknown, key: string): string {
  const text = member(value, key);
  return typeof text === 'string' ? text : '';
}

/** The URIs `FindGuide` answers without a query: every page there is. */
const pagesOf = async (client: Client): Promise<string[]> =>
  listOf((await call(client, 'FindGuide', {})).json, 'matches').map((page) =>
    stringOf(page, 'uri'),
  );

const NAMES = ['FindGuide', 'ReadGuide', 'FindTool'];

describe('FindGuide, ReadGuide and FindTool', () => {
  it('are listed where guide providers are registered, on core and for tiny’s model', async () => {
    for (const set of [fullToolSet, tinyToolSet]) {
      const served = await connect(set);
      try {
        const tools = await toolsOf(served.client);
        for (const name of NAMES) assert.ok(tools.has(name), name);
      } finally {
        await served.close();
      }
    }
    const bare = await connect(fullToolSet, { providers: false });
    try {
      const tools = await toolsOf(bare.client);
      for (const name of NAMES) assert.equal(tools.has(name), false, name);
    } finally {
      await bare.close();
    }
  });

  it('carry the served kinds and pages in their schemas, and no use case', async () => {
    const served = await connect(fullToolSet);
    try {
      const tools = await toolsOf(served.client);
      // FindGuide takes words alone; what a match is stands in its answer.
      const find = tools.get('FindGuide');
      assert.deepEqual(Object.keys(find?.inputSchema.properties ?? {}), [
        'query',
      ]);
      const { json } = await call(served.client, 'FindGuide', {});
      assert.deepEqual(
        new Set(listOf(json, 'matches').map((page) => stringOf(page, 'kind'))),
        new Set(['tools', 'workaround', 'library', 'scripts']),
      );
      const read = await pagesOf(served.client);
      for (const uri of [
        'mcp-abap://guide/index',
        'mcp-abap://guide/tools/rap',
        'mcp-abap://guide/workaround/logs',
        'mcp-abap://library/analysis',
      ]) {
        assert.ok(read.includes(uri), uri);
      }
      const findTool = tools.get('FindTool');
      for (const action of ['read', 'debug', 'where-used']) {
        assert.ok(enumOf(findTool, 'action').includes(action), action);
      }
      assert.ok(enumOf(findTool, 'object').includes('class'));
      // The use case is the user's to pick, never a choice of the model's.
      assert.ok(!JSON.stringify(findTool?.inputSchema).includes('usecase'));
    } finally {
      await served.close();
    }
  });

  it('shrink under a deny and an allow list', async () => {
    const denied = await connect(fullToolSet, {
      denied: [...CORE_GROUP_TOOLS.rap, ...CORE_GROUP_TOOLS.debugger],
    });
    try {
      const tools = await toolsOf(denied.client);
      const rap = 'mcp-abap://guide/tools/rap';
      assert.equal((await pagesOf(denied.client)).includes(rap), false);
      const read = await call(denied.client, 'ReadGuide', { uri: rap });
      assert.equal(read.isError, true, read.text);
      assert.equal(
        enumOf(tools.get('FindTool'), 'action').includes('debug'),
        false,
      );
    } finally {
      await denied.close();
    }
    const allowed = await connect(fullToolSet, {
      allowed: [
        'GetWhereUsed',
        'SearchSource',
        'RunScript',
        'ReadResource',
        'ListResources',
        'FindGuide',
        'ReadGuide',
        'FindTool',
      ],
    });
    try {
      const tools = await toolsOf(allowed.client);
      const uris = await pagesOf(allowed.client);
      assert.equal(
        uris.some((uri) => uri.includes('/workaround/')),
        false,
        uris.join(' '),
      );
      assert.deepEqual(
        enumOf(tools.get('FindTool'), 'action').includes('create'),
        false,
      );
    } finally {
      await allowed.close();
    }
  });

  it('answer as ListResources and ReadResource do on the same pages', async () => {
    const served = await connect(fullToolSet);
    try {
      const found = await call(served.client, 'FindGuide', { query: 'job' });
      assert.equal(found.isError, false, found.text);
      const matches = listOf(found.json, 'matches');
      assert.ok(matches.length > 0, found.text);
      const listed = await call(served.client, 'ListResources', {
        query: 'job',
      });
      const resources = listOf(listed.json, 'resources');
      for (const match of matches) {
        const uri = stringOf(match, 'uri');
        const entry = resources.find((each) => stringOf(each, 'uri') === uri);
        assert.ok(entry !== undefined, uri);
        assert.equal(
          stringOf(match, 'description'),
          stringOf(entry, 'description'),
        );
      }
      const uri = 'mcp-abap://guide/workaround/logs';
      const page = await call(served.client, 'ReadGuide', { uri });
      const resource = await call(served.client, 'ReadResource', { uri });
      assert.equal(
        stringOf(page.json, 'text'),
        stringOf(resource.json, 'text'),
      );
      const missing = await call(served.client, 'ReadGuide', {
        uri: 'mcp-abap://guide/no-such-page',
      });
      assert.equal(missing.isError, true, missing.text);
      assert.ok(missing.text.includes('guide_not_available'), missing.text);
    } finally {
      await served.close();
    }
  });

  it('the guidance points to them where they are served', async () => {
    const served = await connect(fullToolSet);
    try {
      const index = await call(served.client, 'ReadGuide', {
        uri: 'mcp-abap://guide/index',
      });
      const text = stringOf(index.json, 'text');
      assert.ok(text.includes('`FindGuide`'), text);
      assert.ok(text.includes('`FindTool`'), text);
      assert.equal(text.includes('`ListResources` and `query`'), false, text);
      const scripts = await call(served.client, 'ReadGuide', {
        uri: 'mcp-abap://guide/scripts',
      });
      assert.ok(stringOf(scripts.json, 'text').includes('`FindScript`'));
      const instructions = served.client.getInstructions() ?? '';
      assert.ok(instructions.includes('FindGuide'), instructions);
      assert.ok(instructions.includes('FindScript'), instructions);
      assert.ok(instructions.includes('FindTool'), instructions);
    } finally {
      await served.close();
    }
  });

  it('compact: HandlerHelp serves them as its actions, FindTool’s action as its task, and the guidance names them', async () => {
    const served = await connect(compactSet);
    try {
      const tools = await toolsOf(served.client);
      for (const name of NAMES) assert.equal(tools.has(name), false, name);
      const help = tools.get('HandlerHelp');
      assert.deepEqual(enumOf(help, 'action'), [
        'find_tool',
        'find_guide',
        'read_guide',
      ]);
      assert.ok(enumOf(help, 'task').includes('read'));
      assert.deepEqual(enumOf(help, 'action').includes('use_profile'), false);
      const index = await call(served.client, 'ReadGuide', {
        uri: 'mcp-abap://guide/index',
      });
      assert.equal(index.isError, false, index.text);
      const text = stringOf(index.json, 'text');
      assert.ok(text.includes('`HandlerHelp` `find_guide`'), text);
      assert.ok(text.includes('`HandlerHelp` `find_tool` by task'), text);
      assert.equal(text.includes('`FindGuide`'), false, text);
      const instructions = served.client.getInstructions() ?? '';
      assert.ok(
        instructions.includes('ask HandlerHelp find_guide'),
        instructions,
      );
      assert.equal(instructions.includes('FindGuide'), false, instructions);
      // find_tool takes at least one filter.
      const bare = await served.client.callTool({
        name: 'HandlerHelp',
        arguments: { action: 'find_tool' },
      });
      assert.equal(bare.isError, true);
      // read_guide needs its uri, in SC12's words.
      const noUri = await served.client.callTool({
        name: 'HandlerHelp',
        arguments: { action: 'read_guide' },
      });
      assert.equal(noUri.isError, true);
      assert.ok(
        JSON.stringify(noUri.content).includes(
          'uri is required for read_guide',
        ),
        JSON.stringify(noUri.content),
      );
    } finally {
      await served.close();
    }
  });

  it('compact: a read_guide deny closes every guide path; HandlerResource never serves a guide page', async () => {
    const guide = 'mcp-abap://guide/index';
    /** The guide pages HandlerHelp find_guide answers for the words of a class task. */
    const foundGuidePages = async (
      client: Parameters<typeof call>[0],
    ): Promise<readonly string[]> => {
      const found = await call(client, 'HandlerHelp', {
        action: 'find_guide',
        query: 'class',
      });
      assert.equal(found.isError, false, found.text);
      return listOf(found.json, 'matches')
        .map((each) => stringOf(each, 'uri'))
        .filter((uri) => uri.startsWith('mcp-abap://guide/'));
    };
    const notAvailable = 'no resource is available to you at this URI';
    // Without the deny, read_guide reads the page; HandlerResource does not.
    const open = await connect(compactSet);
    try {
      const page = await call(open.client, 'ReadGuide', { uri: guide });
      assert.equal(page.isError, false, page.text);
      // find_guide finds the pages read_guide reads.
      assert.ok((await foundGuidePages(open.client)).length > 0);
      // A page there is not is refused naming compact's finder.
      const none = await call(open.client, 'HandlerHelp', {
        action: 'read_guide',
        uri: 'mcp-abap://guide/no-such-page',
      });
      assert.equal(none.isError, true, none.text);
      assert.ok(
        none.text.includes('HandlerHelp find_guide finds the URIs'),
        none.text,
      );
      assert.equal(none.text.includes('FindGuide'), false, none.text);
      const read = await call(open.client, 'HandlerResource', {
        action: 'read',
        uri: guide,
      });
      assert.equal(read.isError, true, read.text);
      assert.ok(read.text.includes(notAvailable), read.text);
    } finally {
      await open.close();
    }
    const served = await connect(compactSet, {
      denied: ['HandlerHelp.read_guide'],
      batches: true,
    });
    try {
      const tools = await toolsOf(served.client);
      assert.equal(
        enumOf(tools.get('HandlerHelp'), 'action').includes('read_guide'),
        false,
      );
      // find_guide stays, and finds no page nothing can read.
      assert.ok(
        enumOf(tools.get('HandlerHelp'), 'action').includes('find_guide'),
      );
      assert.deepEqual(await foundGuidePages(served.client), []);
      // The model's tool: no read, no listing of a guide page.
      const read = await call(served.client, 'HandlerResource', {
        action: 'read',
        uri: guide,
      });
      assert.equal(read.isError, true, read.text);
      assert.ok(read.text.includes(notAvailable), read.text);
      const listed = await call(served.client, 'HandlerResource', {
        action: 'list',
      });
      assert.equal(listed.isError, false, listed.text);
      const uris = listOf(listed.json, 'resources').map((each) =>
        stringOf(each, 'uri'),
      );
      assert.ok(uris.length > 0, listed.text);
      assert.deepEqual(
        uris.filter((uri) => uri.startsWith('mcp-abap://guide/')),
        [],
      );
      // The native methods: no guide page listed or read either.
      const natives = await served.client.listResources();
      assert.deepEqual(
        natives.resources
          .map(({ uri }) => uri)
          .filter((uri) => uri.startsWith('mcp-abap://guide/')),
        [],
      );
      await assert.rejects(served.client.readResource({ uri: guide }));
      // A script: neither its resource read nor HandlerHelp reaches it.
      const before = served.runs.children.length;
      const started = served.client.callTool({
        name: 'HandlerScript',
        arguments: {
          action: 'run',
          wait: false,
          runs: [{ script: 'return 1' }],
        },
      });
      await until(() => served.runs.children.length === before + 1);
      const child = served.runs.children[before];
      assert.ok(child !== undefined);
      child.ready();
      await started;
      child.call(1, 'HandlerResource', { action: 'read', uri: guide });
      const fromScript = await scriptAnswer(child, 1);
      assert.equal(fromScript.isError, true, fromScript.text);
      assert.ok(fromScript.text.includes(notAvailable), fromScript.text);
      child.call(2, 'HandlerHelp', { action: 'read_guide', uri: guide });
      const helped = await scriptAnswer(child, 2);
      assert.equal(helped.isError, true, helped.text);
      // Refused for what it is: the model's guidance, no session or run.
      assert.ok(
        helped.text.includes(
          'HandlerHelp cannot be called from a script: it is the model’s guidance',
        ),
        helped.text,
      );
      child.done(1);
      // A batch records neither: the call is refused, nothing read.
      const begun = await call(served.client, 'HandlerBatch', {
        action: 'begin',
      });
      assert.equal(begun.isError, false, begun.text);
      for (const [name, args] of [
        ['HandlerResource', { action: 'read', uri: guide }],
        ['HandlerHelp', { action: 'read_guide', uri: guide }],
      ] as const) {
        const recorded = await call(served.client, name, args);
        assert.equal(recorded.isError, true, `${name}: ${recorded.text}`);
        assert.equal(recorded.text.includes('# Guides'), false, recorded.text);
      }
    } finally {
      await served.close();
    }
  });

  it('FindTool filters by each facet', async () => {
    const served = await connect(fullToolSet);
    try {
      const names = async (args: Record<string, unknown>) =>
        listOf(
          (await call(served.client, 'FindTool', args)).json,
          'matches',
        ).map((match) => stringOf(match, 'name'));
      const classReads = await names({ action: 'read', object: 'class' });
      assert.ok(classReads.includes('GetClass'), classReads.join(' '));
      assert.equal(classReads.includes('GetProgram'), false);
      const words = await names({ query: 'where used' });
      assert.ok(words.includes('GetWhereUsed'), words.join(' '));
    } finally {
      await served.close();
    }
  });

  it('FindTool finds tools by the words of a task where no tool has them, and only there', async () => {
    for (const [set, search] of [
      [fullToolSet, 'SearchSource'],
      [compactSet, 'HandlerSearch'],
    ] as const) {
      const served = await connect(set);
      try {
        const names = async (args: Record<string, unknown>) =>
          listOf(
            (await call(served.client, 'FindTool', args)).json,
            'matches',
          ).map((match) => stringOf(match, 'name'));
        const rule = await names({ query: 'business rule' });
        assert.ok(rule.includes(search), rule.join(' '));
        // The facets narrow a task's tools too.
        const changing = await names({
          query: 'business rule',
          action: 'create',
        });
        assert.deepEqual(changing, []);
        // `dump` is in tools' own words: no other tool of its task comes.
        const dump = await names({ query: 'dump' });
        assert.ok(dump.length > 0);
        assert.ok(!dump.includes(search), dump.join(' '));
        assert.deepEqual(await names({ query: 'no-such-word' }), []);
      } finally {
        await served.close();
      }
    }
  });

  it('FindTool finds a compact tool by a task only where a value the task calls is served, and names the task', async () => {
    const taskOf = async (allowed: readonly string[]) => {
      const served = await connect(compactSet, { allowed });
      try {
        const matches = listOf(
          (await call(served.client, 'FindTool', { query: 'business rule' }))
            .json,
          'matches',
        );
        return matches.map((match) => ({
          name: stringOf(match, 'name'),
          task: member(match, 'task'),
        }));
      } finally {
        await served.close();
      }
    };
    assert.deepEqual(
      await taskOf(['HandlerTest.atc_results', 'HandlerHelp.find_tool']),
      [],
    );
    const title = SHIPPED_USE_CASES.find(
      ({ name }) => name === 'find-business-rule',
    )?.title;
    assert.ok(title);
    assert.deepEqual(
      await taskOf([
        'HandlerTest.atc_results',
        'HandlerSearch.where_used',
        'HandlerHelp.find_tool',
      ]),
      [{ name: 'HandlerSearch', task: { title, values: ['where_used'] } }],
    );
  });

  it('FindTool finds registered compact modes and selects their hints', async () => {
    const served = await connect(compactSet);
    try {
      const match = async (query: string, name: string) =>
        listOf(
          (await call(served.client, 'FindTool', { query })).json,
          'matches',
        ).find((entry) => stringOf(entry, 'name') === name);
      for (const query of ['FORM_BODY', 'form body']) {
        const form = await match(query, 'HandlerRead');
        assert.deepEqual(member(form, 'route'), {
          field: 'read',
          value: 'FORM_BODY',
          object_type: 'PROGRAM',
        });
        assert.equal(stringOf(form, 'group'), 'program-include');
      }
      const diff = await match('version_diff', 'HandlerRead');
      assert.deepEqual(member(diff, 'route'), {
        field: 'part',
        value: 'version_diff',
      });
      const where = await match('enable_only_types', 'HandlerSearch');
      assert.deepEqual(member(where, 'route'), {
        field: 'action',
        value: 'where_used',
      });
      assert.equal(
        stringOf(where, 'hint_uri'),
        'mcp-abap://guide/tools/search',
      );
    } finally {
      await served.close();
    }
  });

  it('FindTool excludes compact modes denied by the active view', async () => {
    const served = await connect(compactSet, {
      denied: [
        'HandlerSearch.where_used',
        'HandlerRead.PROGRAM.elements',
        'HandlerRead.INCLUDE.elements',
      ],
    });
    try {
      for (const query of ['enable_only_types', 'FORM_BODY']) {
        const found = await call(served.client, 'FindTool', { query });
        assert.equal(found.isError, false, found.text);
        assert.deepEqual(listOf(found.json, 'matches'), []);
      }
    } finally {
      await served.close();
    }
  });

  it('FindTool finds the enhancement reads of compact only where they are served', async () => {
    const hosts = ['PROGRAM', 'INCLUDE', 'CLASS', 'FUNCTION_GROUP'];
    const named = ['ENHANCEMENT_IMPLEMENTATION', 'ENHANCEMENT_SPOT'];
    const found = async (
      denied: readonly string[],
      query: string,
    ): Promise<unknown> => {
      const served = await connect(compactSet, {
        denied: denied.map((type) => `HandlerRead.${type}`),
      });
      try {
        const entry = listOf(
          (await call(served.client, 'FindTool', { query })).json,
          'matches',
        ).find((each) => stringOf(each, 'name') === 'HandlerRead');
        return entry === undefined
          ? undefined
          : (member(entry, 'route') ?? 'no route');
      } finally {
        await served.close();
      }
    };
    const bindings = { field: 'part', value: 'enhancements' };
    assert.deepEqual(await found([], 'enhancements'), bindings);
    assert.deepEqual(
      await found(['PROGRAM', 'INCLUDE', 'CLASS'], 'enhancements'),
      bindings,
    );
    // No host's bindings: a task that speaks of enhancements still names the
    // tool, with no mode it does not serve.
    assert.equal(await found(hosts, 'enhancements'), 'no route');
    for (const query of ['ENHO', 'BAdI']) {
      assert.equal(await found([], query), 'no route', query);
    }
    assert.equal(await found(named, 'ENHO'), undefined);
  });

  it('FindTool finds the enhancement reads by their object on both sets, each also by the objects an enhancement lies in', async () => {
    const found = async (
      set: typeof fullToolSet,
      denied: readonly string[],
      args: Record<string, string>,
    ) => {
      const served = await connect(set, { denied });
      try {
        const answer = await call(served.client, 'FindTool', args);
        // No served tool works on it: the schema offers no such object.
        if (answer.isError) return undefined;
        return listOf(answer.json, 'matches').map((entry) =>
          stringOf(entry, 'name'),
        );
      } finally {
        await served.close();
      }
    };
    const object = { object: 'enhancement' };
    const reads = [
      'GetEnhancements',
      'GetEnhancementImpl',
      'GetEnhancementSpot',
    ];
    const core = await found(fullToolSet, [], object);
    assert.deepEqual([...(core ?? [])].sort(), [...reads].sort());
    const classes = await found(fullToolSet, [], {
      query: 'enhancement',
      object: 'class',
    });
    for (const read of reads) assert.ok(classes?.includes(read), read);
    const types = ['ENHANCEMENT_IMPLEMENTATION', 'ENHANCEMENT_SPOT'].map(
      (type) => `HandlerRead.${type}`,
    );
    for (const denied of [[], types.slice(0, 1), types.slice(1)]) {
      assert.deepEqual(await found(compactSet, denied, object), [
        'HandlerRead',
      ]);
    }
    assert.equal(await found(compactSet, types, object), undefined);
  });

  it('FindTool finds the message classes of compact only where they are served', async () => {
    const found = async (
      denied: readonly string[],
      args: Record<string, string>,
    ) => {
      const served = await connect(compactSet, { denied });
      try {
        return listOf(
          (await call(served.client, 'FindTool', args)).json,
          'matches',
        ).map((entry) => stringOf(entry, 'name'));
      } finally {
        await served.close();
      }
    };
    const tools = ['HandlerRead', 'HandlerWrite'];
    const types = ['MESSAGE_CLASS', 'MESSAGE_CLASS_MESSAGE'];
    for (const args of [
      { query: 'MSAG' },
      { query: 'message number' },
      { object: 'message-class' },
    ]) {
      const words = Object.values(args).join(' ');
      const open = await found([], args);
      for (const tool of tools) assert.ok(open.includes(tool), open.join(' '));
      // The delete of a type denied: HandlerWrite still writes it otherwise.
      const narrowed = await found(
        types.flatMap((type) => [
          `HandlerRead.${type}`,
          `HandlerWrite.delete.${type}`,
        ]),
        args,
      );
      assert.equal(narrowed.includes('HandlerRead'), false, words);
      assert.ok(narrowed.includes('HandlerWrite'), narrowed.join(' '));
      // The type denied for every action: HandlerWrite is not found by it.
      const closed = await found(
        types.map((type) => `HandlerWrite.${type}`),
        args,
      );
      assert.equal(closed.includes('HandlerWrite'), false, words);
    }
  });

  it('ReadGuide reads a tool’s schema page on tiny', async () => {
    const served = await connect(tinyToolSet);
    try {
      const page = await call(served.client, 'ReadGuide', {
        uri: 'mcp-abap://guide/tool/GetClass',
      });
      assert.equal(page.isError, false, page.text);
      assert.ok(
        stringOf(page.json, 'text').includes('## Arguments'),
        page.text,
      );
      const missing = await call(served.client, 'ReadGuide', {
        uri: 'mcp-abap://guide/tool/NoSuchTool',
      });
      assert.equal(missing.isError, true);
      assert.ok(missing.text.includes('guide_not_available'), missing.text);
    } finally {
      await served.close();
    }
  });

  // The description rules every tool keeps (one sentence of the function,
  // no word of the answer's form): the fields each answers are its output
  // schema's, not its description's.
  it('state their function in their descriptions, not the fields they answer', async () => {
    const served = await connect(fullToolSet);
    try {
      const tools = await toolsOf(served.client);
      const described = (name: string) => tools.get(name)?.description ?? '';
      assert.ok(
        described('FindGuide').startsWith(
          '[read-only] Finds the guidance for a multi-step task',
        ),
        described('FindGuide'),
      );
      assert.ok(
        described('ReadGuide').startsWith('[read-only] Reads one guide page'),
        described('ReadGuide'),
      );
      assert.ok(
        described('FindTool').includes("a script-only tool's call"),
        described('FindTool'),
      );
      for (const name of ['FindGuide', 'ReadGuide', 'FindTool']) {
        assert.ok(!described(name).includes('uri'), described(name));
      }
    } finally {
      await served.close();
    }
  });

  it('FindTool gives tiny’s matches their call from a script', async () => {
    const served = await connect(tinyToolSet);
    try {
      const found = await call(served.client, 'FindTool', {
        action: 'read',
        object: 'class',
      });
      const match = listOf(found.json, 'matches').find(
        (each) => stringOf(each, 'name') === 'GetClass',
      );
      assert.ok(
        stringOf(match, 'call').startsWith("mcp.call('GetClass', "),
        found.text,
      );
    } finally {
      await served.close();
    }
  });
});
