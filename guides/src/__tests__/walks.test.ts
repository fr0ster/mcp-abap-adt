/**
 * Every use case walked offline, from its data: each call is made on a
 * server instance started with the profile the use case names, as its model
 * or a script of its makes it, with a plausible value for every placeholder.
 * The handlers that work on SAP are stand-ins that answer at once: what is proven
 * is the server's part: the tool is served there, and the schema it
 * registered, narrowed by the profile, takes the arguments. The script a use
 * case writes and runs is executed in QuickJS, its calls made to the same
 * server. Core and compact, on both transports and both kinds of system,
 * with the set `rw`, and with `ro` all but `development`, whose work is changes.
 *
 * That the arguments as written fit the whole set's schemas, that a call
 * reaches the system by the object's own name, and that every launch serves
 * what is called, is `useCaseProfiles.test.ts`' and the build's; that the
 * examples of the user's own documents are stored, `ownProfiles.test.ts`'.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  type ProvidedPrompt,
  type ProviderView,
  promptKitOf,
} from '@mcp-abap-adt/lib/embeddable';
import type { ToolSet } from '@mcp-abap-adt/lib/tool-set';
import { FixtureServer } from '../../../script-library/src/__tests__/fixtures/analysisCorpus';
import { runScript } from '../../../script-library/src/__tests__/quickjsRun';
import { InMemoryScriptRuns } from '../../../script-runs/src/InMemoryScriptRuns';
import {
  type JsonObject,
  type JsonValue,
  type McpResult,
  readParentMessage,
} from '../../../script-runs/src/runner/wire';
import { toolFamily } from '../../../scripts/lib/toolFamilies';
import { MemoryResourceStore } from '../../../server-runtime/src/resourceStore';
import { corpusBody } from '../../../src/__tests__/helpers/adtCorpus';
import { clientOf } from '../../../src/__tests__/unit/backgroundRuns/harness';
import { ProviderServer } from '../../../src/__tests__/unit/resources/providerStand';
import {
  type FakeConnection,
  fakeRunner,
  sapConnection,
  until,
} from '../../../src/__tests__/unit/scriptRuns/runHarness';
import { parseDeniedEntry } from '../../../src/lib/access/deniedActions';
import { toolProfileOf } from '../../../src/lib/access/toolProfile';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { BaseHandlerGroup } from '../../../src/lib/handlers/base/BaseHandlerGroup';
import {
  argumentsRefusalOf,
  defineTool,
  type HandlerEntry,
} from '../../../src/lib/handlers/interfaces';
import { registerFreshConnectionFactory } from '../../../src/lib/packageSessions';
import { renderInstruction } from '../../../src/lib/prompts/instruction';
import { ScriptRunOwner } from '../../../src/lib/scriptRuns/owner';
import { registryOf, tinyProfileOptions } from '../../../src/lib/toolSet';
import { guidesProvider } from '../index';
import { shippedProfiles } from '../profiles';
import { SHIPPED_USE_CASES } from '../useCases';
import type { JsonObject as Example, UseCase } from '../useCases/types';
import { TOOL_SETS, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

type Family = 'core' | 'compact';
type SystemKind = 'onprem' | 'cloud' | 'legacy';

const VERSIONS = '/sap/bc/adt/oo/classes/zcl_demo/includes/main/versions';
const LOCK = 'A1B2C3D4E5F60718293A4B5C6D7E8F9012345678';
const STATE = 'Zm9vYmFyYmF6cXV4Zm9vYmFyYmF6cXV4';
const DUMP =
  '20261220101500demohost_DEV_00                      DEVELOPER   100        7';
const SOURCE = "REPORT zdemo.\nWRITE 'demo'.\n";
const DIFF = '@@ -1,2 +1,2 @@\n REPORT zdemo.\n-WRITE 1.\n+WRITE 2.\n';
const METADATA =
  '<?xml version="1.0" encoding="utf-8"?><blue:wbobj xmlns:blue="http://www.sap.com/wbobj/dictionary/dtel"/>';

/** A value of its kind for every placeholder the calls hold, as an answer before it gives one. */
const VALUES: ReadonlyMap<string, string> = new Map([
  ['<content_uri from the list>', `${VERSIONS}/20261219101500/00001/content`],
  [
    '<content_uri of the newer version>',
    `${VERSIONS}/20261220101500/00002/content`,
  ],
  [
    '<content_uri of the older version>',
    `${VERSIONS}/20261219101500/00001/content`,
  ],
  [
    '<newer content_uri from the list>',
    `${VERSIONS}/20261220101500/00002/content`,
  ],
  [
    '<older content_uri from the list>',
    `${VERSIONS}/20261219101500/00001/content`,
  ],
  ['<debuggee_id>', '080027A1B2C31EEF8C9D0E1F2A3B4C5D'],
  ['<debuggee_id of the break event>', '080027A1B2C31EEF8C9D0E1F2A3B4C5D'],
  ['<display_id from the list>', '0A1B2C3D4E5F1EDF8C9D0E1F2A3B4C5D'],
  ['<dump_id from the list>', DUMP],
  ['<dump_id from the list of the dumps>', DUMP],
  ['<e-mail address>', 'developer@example.com'],
  ['<file name>', 'zcl_demo.clas.abap'],
  ['<id of the first snapshot>', 'demohost_DEV_00/first.abap.hprof'],
  ['<id of the second snapshot>', 'demohost_DEV_00/second.abap.hprof'],
  ['<snapshot id from the list>', 'demohost_DEV_00/first.abap.hprof'],
  ['<include of the part read>', 'ZCL_DEMO======================CM001'],
  ['<local state>', 'M'],
  ['<remote state>', ''],
  ['<lock_handle>', LOCK],
  ['<lock_handle of the include>', LOCK],
  ['<lock_handle of the settings>', LOCK],
  ['<name>', 'ZCL_DEMO'],
  ['<other task number>', 'DEVK900003'],
  ['<task number>', 'DEVK900002'],
  ['<path>', '/src/'],
  ['<position from the object list>', '000001'],
  ['<profiler id of the schedule>', '/sap/bc/adt/runtime/traces/parameters/1'],
  ['<ref from the outline>', 'method:RUN'],
  ['<repository key>', '000000000001'],
  ['<run_id>', '080027A1B2C31EEF8C9D0E1F2A3B4C5D'],
  ['<run_id of the activation>', '080027A1B2C31EEF8C9D0E1F2A3B4C5D'],
  [
    '<source_hash of the part read>',
    '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
  ],
  ['<state_handle>', STATE],
  ['<the test classes>', 'CLASS ltcl_demo DEFINITION FOR TESTING.\nENDCLASS.'],
  ['<the whole include>', 'CLASS lcl_demo DEFINITION.\nENDCLASS.'],
  ['<the whole metadata document>', METADATA],
  ['<the whole planned source of the class>', SOURCE],
  ['<the whole source>', SOURCE],
  ['<the whole source of the earlier version>', SOURCE],
  ['<the whole source, the include named in it>', SOURCE],
  ['<trace id from the list>', '/sap/bc/adt/runtime/traces/abaptraces/1'],
  ['<type>', 'CLAS/OC'],
  ['<unified diff of the include>', DIFF],
  ['<unified diff of the part>', DIFF],
  ['<uri>', '/sap/bc/adt/oo/classes/zcl_demo'],
  ['<version>', 'active'],
  ['<wbkey>', 'CLASZCL_DEMO'],
  ['<worklist_id>', '080027A1B2C31EEF8C9D0E1F2A3B4C5D'],
]);

/** Placeholders whose value only the walk has: the URI its own write answered. */
const WRITTEN: readonly string[] = [
  '<uri from the write>',
  '<uri of the stored one>',
];

const WHERE_USED =
  'read-where-used-list-structure--01-informationsystem-usagereferences';

/** The user the recorded answer holds. */
const USERS = [{ object_type: 'BDEF/BDO', object_name: 'ZMCP_SHR_I_ROOT' }];

const isPlaceholder = (text: string): boolean =>
  text.startsWith('<') && text.endsWith('>');

/** `args` with every text `of` answers another for replaced, at any depth. */
const withTexts = (args: Example, of: (text: string) => string): JsonObject =>
  JSON.parse(JSON.stringify(args), (_, value: unknown) =>
    typeof value === 'string' ? of(value) : value,
  );

/** `args` with each placeholder filled, at any depth; `uri`: what the walk wrote. */
const filled = (args: Example, uri: string | undefined): JsonObject =>
  withTexts(args, (text) => {
    if (!isPlaceholder(text)) return text;
    const given = WRITTEN.includes(text) ? uri : VALUES.get(text);
    assert.ok(given !== undefined, `no value for ${text}`);
    return given;
  });

/**
 * A group with a stand-in for every handler that works on SAP: it answers at
 * once. The tools of the server alone — the store, the script runs — stay,
 * and so does where-used, which the script of an example reads: it answers
 * from a recorded body ({@link recorded}).
 * The set's access reaches a `BaseHandlerGroup` alone, so it is one.
 */
class StandInGroup extends BaseHandlerGroup {
  protected groupName: string;

  constructor(private readonly group: BaseHandlerGroup) {
    super(group.groupContext());
    this.groupName = group.getName();
  }

  getHandlers(): HandlerEntry[] {
    return this.group.getHandlers().map((entry) => {
      if (entry.connectionless === true) return entry;
      const { call } = defineTool(entry.toolDefinition, async () => ({
        isError: false,
        content: [{ type: 'text' as const, text: '{}' }],
      }));
      const { name } = entry.toolDefinition;
      return {
        ...entry,
        call: (context, args) =>
          name === 'GetWhereUsed' || args.action === 'where_used'
            ? entry.call(context, args)
            : call(context, args),
      };
    });
  }
}

/** A connection on which SAP answers every where-used with a recorded body. */
function recorded(): FakeConnection {
  const connection = sapConnection('starting', 'EMBEDDED_SAP');
  const answer = connection.makeAdtRequest.bind(connection);
  return Object.assign(connection, {
    makeAdtRequest: (async (options) =>
      options.url.includes('/usageReferences')
        ? {
            data: corpusBody(WHERE_USED),
            status: 200,
            statusText: 'OK',
            headers: {},
          }
        : answer(options)) as IAbapConnection['makeAdtRequest'],
  });
}

/** `set` with its handlers standing in. */
const standingIn = (set: ToolSet): ToolSet => ({
  ...set,
  groups: (...given) =>
    set.groups(...given).map((group) => {
      assert.ok(group instanceof BaseHandlerGroup);
      return new StandInGroup(group);
    }),
});

/**
 * The arguments of `value` the JSON schema `schema` does not name, at any
 * depth: a server drops them without a word.
 */
function unnamed(
  schema: unknown,
  value: JsonValue | undefined,
  at = 'args',
): readonly string[] {
  if (!isRecord(schema) || typeof value !== 'object' || value === null) {
    return [];
  }
  const branches = schema.anyOf ?? schema.oneOf;
  if (Array.isArray(branches)) {
    const each = branches.map((branch) => unnamed(branch, value, at));
    return each.find((faults) => faults.length === 0) ?? each.flat();
  }
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      unnamed(schema.items, item, `${at}[${index}]`),
    );
  }
  const { properties } = schema;
  if (!isRecord(properties)) return [];
  return Object.entries(value).flatMap(([name, member]) =>
    name in properties
      ? unnamed(properties[name], member, `${at}.${name}`)
      : [`${at}.${name}`],
  );
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

class WalkServer extends ProviderServer {
  /** The lock the calls under a `lock_handle` write in, as the lock before them took it. */
  holdLock(): void {
    this.heldLocks.hold(LOCK);
  }

  view(): ProviderView {
    return this.providerView();
  }
}

interface Launch {
  readonly family: Family;
  readonly set: 'rw' | 'ro';
  readonly transport: 'stdio' | 'http';
  readonly systemType: SystemKind;
}

/** A server of `launch` started with `profile`, its client and the runner of its scripts. */
async function started(
  launch: Launch,
  profile: string,
  denied: readonly string[] = [],
) {
  const { family, transport, systemType } = launch;
  const set = TOOL_SETS[launch.set === 'ro' ? `${family}-ro` : family];
  assert.ok(set);
  const grants =
    profile === 'tiny'
      ? undefined
      : shippedProfiles(await viewOf(set, { transport, systemType })).get(
          profile,
        );
  assert.ok(profile === 'tiny' || grants !== undefined, profile);
  const registry = registryOf(
    standingIn(set),
    transport,
    { dataTools: true },
    denied.map((entry) => parseDeniedEntry(entry, 'test')),
    undefined,
    grants === undefined
      ? tinyProfileOptions(transport)
      : { profile: toolProfileOf(profile, grants, 'test') },
  );
  const runner = fakeRunner([]);
  const connection = recorded();
  const server = new WalkServer({
    registry,
    owner: new ScriptRunOwner({
      store: new InMemoryScriptRuns(),
      runner,
      resources: new MemoryResourceStore(),
    }),
    systemType,
    connection,
  });
  registerFreshConnectionFactory(connection, async () => recorded());
  server.holdLock();
  const client = await clientOf(server);
  const forScripts = new Map(
    (registry.getScriptHandlerGroups() ?? registry.getHandlerGroups())
      .flatMap((group) => group.getHandlers())
      .map(({ toolDefinition }) => [toolDefinition.name, toolDefinition]),
  );
  const view = server.view();
  assert.ok(view.modelTools.size < forScripts.size, `${profile} is in force`);
  return {
    runner,
    client,
    view,
    forScripts,
    stop: async () => {
      await client.close();
      await server.close();
    },
  };
}
type Started = Awaited<ReturnType<typeof started>>;

/** What QuickJS takes a script's answers from: here `forward`. */
class Forwarding extends FixtureServer {
  constructor(
    private readonly forward: (
      name: string,
      args: JsonValue,
    ) => Promise<McpResult>,
  ) {
    super();
  }

  override answer(name: string, args: JsonValue): Promise<McpResult> {
    return this.forward(name, args);
  }
}

/**
 * Has the run `start` begins execute its script in QuickJS, each call of it
 * made to the server as the run's own; answers what the model is told, and
 * the calls the script made.
 */
async function ran(
  { runner }: Started,
  start: () => ReturnType<Started['client']['call']>,
) {
  const before = runner.children.length;
  let refusal: string | undefined;
  const answer = start();
  answer.then(
    ({ content }) => {
      refusal = JSON.stringify(content);
    },
    (error: unknown) => {
      refusal = String(error);
    },
  );
  await until(() => runner.children.length > before || refusal !== undefined);
  const child = runner.children[before];
  if (child === undefined) return { answer: await answer, called: [] };
  child.ready();
  await until(() => child.sent.length > 0);
  const sent = readParentMessage(child.sent[0]);
  assert.ok(sent?.type === 'start');
  const called: { readonly name: string; readonly args: JsonValue }[] = [];
  let id = 0;
  try {
    const result = await runScript(
      sent.script,
      sent.args ?? {},
      new Forwarding(async (name, args) => {
        id += 1;
        const own = id;
        called.push({ name, args });
        child.call(own, name, args);
        const answered = () =>
          child.sent
            .map((each) => readParentMessage(each))
            .find((each) => each?.type === 'answer' && each.id === own);
        await until(() => answered() !== undefined);
        const got = answered();
        assert.ok(got?.type === 'answer');
        assert.notEqual(
          got.result.isError,
          true,
          `the script's ${name}: ${JSON.stringify(got.result)}`,
        );
        return got.result;
      }),
    );
    child.done(result);
  } catch (error) {
    child.failed(String(error));
  }
  return { answer: await answer, called };
}

/** What is wrong with the calls of `useCase` on a server `on` of `launch`. */
async function faultsOf(
  useCase: UseCase,
  launch: Launch,
  on: Started,
): Promise<readonly string[]> {
  const faults: string[] = [];
  let uri: string | undefined;
  for (const { tool, args, system, inScript } of useCase[launch.family]) {
    if (system !== undefined && system !== launch.systemType) continue;
    const given = filled(args, uri);
    const fault = (words: string): void => {
      faults.push(`${useCase.name}: ${tool} ${JSON.stringify(args)}: ${words}`);
    };
    const caller = inScript === true ? on.view.scriptTools : on.view.modelTools;
    const extra = unnamed(caller.get(tool)?.inputSchema, given);
    if (extra.length > 0) fault(`no such argument: ${extra.join(', ')}`);
    if (inScript === true) {
      const definition = on.forScripts.get(tool);
      if (definition === undefined || !on.view.scriptTools.has(tool)) {
        fault('no script is served it');
        continue;
      }
      const { systemType } = launch;
      if (systemType === 'legacy') assert.fail('no script is walked there');
      const refusal = argumentsRefusalOf(definition, given, systemType);
      if (refusal !== undefined) fault(refusal.message);
      continue;
    }
    const start = () => on.client.call(tool, given);
    const runs = tool === 'RunScript' || tool === 'HandlerScriptRun';
    const { answer, called } = runs
      ? await ran(on, start)
      : { answer: await start(), called: [] };
    if (answer.isError) fault(JSON.stringify(answer.content));
    if (runs && called.length === 0) fault('the script called nothing');
    for (const call of called) {
      const schema = on.view.scriptTools.get(call.name)?.inputSchema;
      const dropped = unnamed(schema, call.args);
      if (dropped.length > 0) {
        fault(`the script's ${call.name} takes no ${dropped.join(', ')}`);
      }
    }
    if (runs && answer.payload.state !== 'finished') {
      fault(JSON.stringify(answer.payload));
    }
    if (typeof answer.payload.uri === 'string' && uri === undefined) {
      uri = answer.payload.uri;
    }
  }
  return faults;
}

const GROUPS = ['analysis', 'development', 'support', 'tiny'] as const;
const of = (group: string): readonly UseCase[] =>
  SHIPPED_USE_CASES.filter((useCase) => useCase.group === group);

describe('every use case, walked on a server of the profile it names', () => {
  it('28 of them, in four groups', () => {
    assert.equal(SHIPPED_USE_CASES.length, 28);
    assert.equal(GROUPS.flatMap(of).length, 28);
  });

  it('every placeholder of a call has a value, and no value is left over', () => {
    const held = new Set<string>();
    for (const { core, compact } of SHIPPED_USE_CASES) {
      for (const { args } of [...core, ...compact]) {
        withTexts(args, (text) => {
          if (isPlaceholder(text)) held.add(text);
          return text;
        });
      }
    }
    assert.deepEqual([...held].sort(), [...VALUES.keys(), ...WRITTEN].sort());
  });

  for (const family of ['core', 'compact'] as const) {
    for (const set of ['rw', 'ro'] as const) {
      for (const group of GROUPS) {
        // The set `ro` serves no change, which is what development is.
        if (set === 'ro' && group === 'development') continue;
        it(`${family}, ${set}: ${group}`, async () => {
          const faults: string[] = [];
          for (const transport of ['stdio', 'http'] as const) {
            for (const systemType of ['onprem', 'cloud'] as const) {
              const launch = { family, set, transport, systemType };
              const on = await started(launch, group);
              try {
                for (const useCase of of(group)) {
                  faults.push(
                    ...(await faultsOf(useCase, launch, on)).map(
                      (each) => `${transport}, ${systemType}: ${each}`,
                    ),
                  );
                }
              } finally {
                await on.stop();
              }
            }
          }
          assert.deepEqual(faults, []);
        });
      }
    }
  }
});

const textOf = (prompt: ProvidedPrompt): string =>
  renderInstruction(prompt.instruction({ request: 'R' }));

describe('the example of each prompt that has own work written', () => {
  const KINDS = ['script', 'prompt', 'guide', 'profile'] as const;

  /** The example of the prompt for `kind` on the server `on`. */
  function exampleOf({ view }: Started, kind: string): string {
    const prompt = (
      guidesProvider({}).prompts?.(promptKitOf(view, false)) ?? []
    ).find(({ name }) => name === `tiny-write-${kind}`);
    assert.ok(prompt, kind);
    const [, example = ''] = textOf(prompt).split('<example>\n');
    return `${example.split('\n</example>')[0]}\n`;
  }

  /** Stores each example on a server of `launch`, runs the script: what it answered. */
  async function tried(
    launch: Launch,
    input: JsonObject,
    denied: readonly string[] = [],
  ) {
    const on = await started(launch, 'tiny', denied);
    try {
      const known = new Set(
        (['core', 'compact'] as const).flatMap((family) => [
          ...toolFamily(family).tools.keys(),
        ]),
      );
      let result: unknown;
      for (const kind of KINDS) {
        const text = exampleOf(on, kind);
        const named = text.split(/[^A-Za-z]/).filter((word) => known.has(word));
        assert.ok(named.length > 0, text);
        for (const tool of named) {
          assert.ok(on.view.scriptTools.has(tool), `${kind}: ${tool}`);
        }
        const stored = await (kind === 'script'
          ? on.client.call('WriteScript', { script: text })
          : on.client.call('WriteResource', { kind, text }));
        assert.equal(stored.isError, false, JSON.stringify(stored));
        if (kind !== 'script') continue;
        const { uri } = stored.payload;
        const { answer } = await ran(on, () =>
          on.client.call(
            launch.family === 'core' ? 'RunScript' : 'HandlerScriptRun',
            { script_uri: uri, args: input },
          ),
        );
        assert.equal(answer.payload.state, 'finished', JSON.stringify(answer));
        result = answer.payload.result;
        // The text it wrote is found under the URI it got.
        if ('words' in input) {
          assert.deepEqual(result, { found: { 'stored-texts': [uri] } });
        }
      }
      return result;
    } finally {
      await on.stop();
    }
  }

  for (const family of ['core', 'compact'] as const) {
    const at = (systemType: SystemKind): Launch => ({
      family,
      set: 'rw',
      transport: 'stdio',
      systemType,
    });
    it(`${family}: is stored as it stands, and the script answers who uses the class`, async () => {
      for (const systemType of ['onprem', 'cloud'] as const) {
        assert.deepEqual(
          await tried(at(systemType), { classes: ['ZCL_DEMO'] }),
          {
            users: {
              ZCL_DEMO: USERS,
            },
          },
        );
      }
    });

    it(`${family}: calls what is served, on legacy and where its own calls are denied`, async () => {
      const input = { words: ['stored-texts'] };
      await tried(at('legacy'), input);
      await tried(at('onprem'), input, [
        family === 'core' ? 'GetWhereUsed' : 'HandlerSystem.where_used',
      ]);
    });
  }
});
