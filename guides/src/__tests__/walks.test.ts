/**
 * Every use case walked offline, from its data: each call is made on a
 * server instance started with the profile it belongs to — the use case's,
 * or the one the call is marked with —, as its model makes it or, where it is a script's, as a script run there makes it, with
 * a plausible value for every placeholder. The handlers that work on SAP are
 * stand-ins that answer at once: what is proven is the server's part: the
 * tool is served there, and the schema it registered, narrowed by the
 * profile, takes the arguments. Every script is executed in QuickJS, its
 * calls made through the run's dispatcher of the same server.
 *
 * Core and compact, on both kinds of system, with the set `rw`, and with `ro`
 * all but `development`, whose work is changes. Both transports' registries
 * are walked, each over one in-memory client: how HTTP keeps a session and
 * takes its `state_handle` is the launchers' suites'.
 *
 * That the arguments as written fit the whole set's schemas, that a call
 * reaches the system by the object's own name, and that every launch serves
 * what is called, is `useCaseProfiles.test.ts`' and the build's; that the
 * examples of the user's own documents are stored, `ownProfiles.test.ts`'.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { afterEach, describe, it } from 'node:test';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  type ProvidedPrompt,
  type ProviderView,
  promptKitOf,
  runToolOf,
} from '@mcp-abap-adt/lib/embeddable';
import type { ToolSet } from '@mcp-abap-adt/lib/tool-set';
import * as z from 'zod';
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
import {
  REPO_KEY,
  reposDocument,
} from '../../../src/__tests__/helpers/abapGitSap';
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
import { communicationBatch } from '../../../src/lib/batch/tools';
import { BaseHandlerGroup } from '../../../src/lib/handlers/base/BaseHandlerGroup';
import {
  defineTool,
  type HandlerEntry,
  schemaOn,
  type ToolArgs,
} from '../../../src/lib/handlers/interfaces';
import { registerFreshConnectionFactory } from '../../../src/lib/packageSessions';
import { renderInstruction } from '../../../src/lib/prompts/instruction';
import { ScriptRunOwner } from '../../../src/lib/scriptRuns/owner';
import { registryOf, tinyProfileOptions } from '../../../src/lib/toolSet';
import { guidesProvider } from '../index';
import { USE_CASE_PROFILES } from '../profileNames';
import { shippedProfiles } from '../profiles';
import { SHIPPED_USE_CASES } from '../useCases';
import type { JsonObject as Example, UseCase } from '../useCases/types';
import { isPlaceholder, VALUES, withTexts } from './placeholders';
import { TOOL_SETS, viewOf } from './views';

/** The collection whose listing means abapGit is served. */
const ABAPGIT_REPOS_COLLECTION = '/sap/bc/adt/abapgit/repos';

afterEach(() => {
  resetProcessLatchForTests();
});

type Family = 'core' | 'compact';
type SystemKind = 'onprem' | 'cloud' | 'legacy';

/** Placeholders whose value only the walk has: the URI its own write answered. */
const WRITTEN: readonly string[] = [
  '<uri from the write>',
  '<uri of the stored one>',
];

/** Those filled with the handle the walk's own lock answered. */
const LOCKED: readonly string[] = [
  '<lock_handle>',
  '<lock_handle of the include>',
  '<lock_handle of the settings>',
  '<lock_handle of the class tested>',
];

/** The envelope the walk's own call opened. */
const ENVELOPE = '<envelope_handle>';

/** The debug state a debugger call of the walk answered, where one did. */
const STATE = '<state_handle>';

const WHERE_USED =
  'read-where-used-list-structure--01-informationsystem-usagereferences';

/** The user the recorded answer holds. */
const USERS = [{ object_type: 'BDEF/BDO', object_name: 'ZMCP_SHR_I_ROOT' }];

/** What the calls of a walk answered that its later ones take. */
interface Answered {
  uri?: string;
  lock?: string;
  envelope?: string;
  /** The debug state's handle a debugger call answered: the compact batch actions take it (SC10). */
  state?: string;
}

/** `args` with each placeholder filled, at any depth. */
const filled = (
  args: Example,
  { uri, lock, envelope, state }: Answered,
): JsonObject =>
  withTexts(args, (text) => {
    if (!isPlaceholder(text)) return text;
    const given = WRITTEN.includes(text)
      ? uri
      : LOCKED.includes(text)
        ? lock
        : text === ENVELOPE
          ? envelope
          : text === STATE && state !== undefined
            ? state
            : VALUES.get(text);
    assert.ok(given !== undefined, `no value for ${text}`);
    return given;
  });

/** Whether a call opens or ends the debugger's own batch. */
const debugBatch = (
  name: string,
  { action }: ToolArgs,
  step: 'begin' | 'end',
): boolean =>
  name === (step === 'begin' ? 'DebugBatchBegin' : 'DebugBatchEnd') ||
  (name === 'HandlerDebug' && action === `batch_${step}`);

/** Whether a call goes to its own handler: where-used, and what a batch does in the instance. */
const real = (name: string, args: ToolArgs): boolean =>
  name === 'GetWhereUsed' ||
  args.action === 'where_used' ||
  name === 'ExecuteReadEnvelope' ||
  (name === 'HandlerBatch' && args.action !== 'answers') ||
  debugBatch(name, args, 'end');

/**
 * A group with a stand-in for every handler that works on SAP: it answers at
 * once. The tools of the server alone — the store, the script runs — stay,
 * and so does where-used, which the script of an example reads: it answers
 * from a recorded body ({@link recorded}). A batch is the
 * instance's: it is opened and ended for real, with nothing recorded, so the
 * answers by number stand in; the debugger's is opened with no program
 * stopped. `batchInProfiles.test.ts` records reads into one. A lock is held in the instance
 * and answered by its handle, as the lock tool's own is; a debugger tool
 * answers the handle of the state it works on.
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
      const { name } = entry.toolDefinition;
      if (entry.connectionless === true && name !== 'DebugBatchAnswers') {
        return entry;
      }
      const { call } = defineTool(
        entry.toolDefinition,
        async (context, args) => {
          const answer: { lock_handle?: string; state_handle?: string } = {};
          if (name === 'HandlerWrite' && args.action === 'lock') {
            answer.lock_handle = randomBytes(20).toString('hex').toUpperCase();
            context.heldLocks?.hold(answer.lock_handle);
          }
          if (debugBatch(name, args, 'begin')) {
            context.batch?.begin('debugger', communicationBatch());
          }
          if (name.includes('Debug') && context.state !== undefined) {
            answer.state_handle = context.state.handle;
          }
          const text = JSON.stringify(answer);
          return { isError: false, content: [{ type: 'text' as const, text }] };
        },
      );
      return {
        ...entry,
        call: (context, args) =>
          real(name, args) ? entry.call(context, args) : call(context, args),
      };
    });
  }
}

/** What SAP says of abapGit before a call of it is let through: that it is served, and the linked repositories. */
const DISCOVERY = `<?xml version="1.0" encoding="utf-8"?><app:service xmlns:app="http://www.w3.org/2007/app"><app:workspace><app:collection href="${ABAPGIT_REPOS_COLLECTION}"/></app:workspace></app:service>`;

/** The body SAP answers `url` with, where the walk has one. */
function bodyFor(url: string): string | undefined {
  if (url.includes('/usageReferences')) return corpusBody(WHERE_USED);
  if (url.startsWith('/sap/bc/adt/discovery')) return DISCOVERY;
  if (url.startsWith(ABAPGIT_REPOS_COLLECTION)) return reposDocument;
  return undefined;
}

/** A connection on which SAP answers what {@link bodyFor} has. */
function recorded(): FakeConnection {
  const connection = sapConnection('starting', 'EMBEDDED_SAP');
  const answer = connection.makeAdtRequest.bind(connection);
  return Object.assign(connection, {
    makeAdtRequest: (async (options) => {
      const data = bodyFor(options.url);
      return data === undefined
        ? answer(options)
        : { data, status: 200, statusText: 'OK', headers: {} };
    }) as IAbapConnection['makeAdtRequest'],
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
    Object.hasOwn(properties, name)
      ? unnamed(properties[name], member, `${at}.${name}`)
      : [`${at}.${name}`],
  );
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** How many values the listed `schema` gives its `field`'s enum (0: none). */
function enumLength(schema: unknown, field: string): number {
  if (!isRecord(schema) || !isRecord(schema.properties)) return 0;
  const property = schema.properties[field];
  if (!isRecord(property) || !Array.isArray(property.enum)) return 0;
  return property.enum.length;
}

class WalkServer extends ProviderServer {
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
    batches: true,
  });
  registerFreshConnectionFactory(connection, async () => recorded());
  const client = await clientOf(server);
  const view = server.view();
  const all = (
    registry.getScriptHandlerGroups() ?? registry.getHandlerGroups()
  ).flatMap((group) => group.getHandlers());
  // A profile is in force when it leaves a tool out or narrows the values
  // one routes by: on compact a profile may serve every tool, each narrowed.
  const narrowed = all.some((entry) => {
    const name = entry.toolDefinition.name;
    const listed = view.modelTools.get(name);
    if (listed === undefined) return true;
    const whole = z.toJSONSchema(
      schemaOn(
        entry.toolDefinition,
        systemType === 'cloud' ? 'cloud' : 'onprem',
      ),
    );
    return ['object_type', 'action'].some(
      (field) =>
        enumLength(listed.inputSchema, field) < enumLength(whole, field),
    );
  });
  assert.ok(narrowed, `${profile} is in force`);
  return {
    runner,
    client,
    view,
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
  return { answer: oneOf(await answer), called };
}

/** An answer of one run: compact's list of one, as its one item. */
function oneOf<T extends { readonly payload: Record<string, unknown> }>(
  answer: T,
): T {
  const runs = answer.payload.runs;
  if (!Array.isArray(runs) || runs.length !== 1) return answer;
  const [item] = runs;
  if (typeof item !== 'object' || item === null) return answer;
  return { ...answer, payload: { ...item } };
}

/**
 * A script of one call. One on a debug state first starts the debugger: the
 * state is the run's own, so its handle is the one that start answers.
 */
const ONE_CALL = `if (args.start !== null) {
  const started = await mcp.call(args.start.tool, args.start.args);
  args.args.state_handle = JSON.parse(started.content[0].text).state_handle;
}
return await mcp.call(args.tool, args.args);`;

/** Whether a call of `tool` with `args` runs a script: RunScript, compact's `HandlerScript` `run`. */
function runsScript(tool: string, args: Readonly<Record<string, unknown>>) {
  return (
    tool === 'RunScript' || (tool === 'HandlerScript' && args.action === 'run')
  );
}

/**
 * The arguments of one run of `item` on `setKind`: the item, or compact's
 * `HandlerScript` `run` with a list of one.
 */
function oneRun(
  setKind: string,
  item: Record<string, unknown>,
): Record<string, unknown> {
  return setKind === 'compact' ? { action: 'run', runs: [item] } : item;
}

/** Whether `args` hold the handle of a lock. */
function needsLock(args: Example): boolean {
  let needs = false;
  withTexts(args, (text) => {
    if (LOCKED.includes(text)) needs = true;
    return text;
  });
  return needs;
}

/** What is wrong with the calls of `useCase`, each on the server of `launch` that `serverOf` its profile answers. */
async function faultsOf(
  useCase: UseCase,
  launch: Launch,
  serverOf: (profile: UseCase['group']) => Promise<Started>,
): Promise<readonly string[]> {
  const faults: string[] = [];
  const answered: Answered = {};
  const calls = useCase[launch.family].filter(
    ({ system }) => system === undefined || system === launch.systemType,
  );
  /** Takes the lock of the use case's own lock call, whose place in its list is no order. */
  const lock = async (): Promise<void> => {
    const call = calls.find(
      ({ tool, args }) => tool === 'HandlerWrite' && args.action === 'lock',
    );
    assert.ok(call, `${useCase.name} writes under a lock and takes none`);
    const on = await serverOf(useCase.group);
    const { payload } = await on.client.call(
      call.tool,
      filled(call.args, answered),
    );
    assert.ok(typeof payload.lock_handle === 'string', 'the lock answers');
    answered.lock = payload.lock_handle;
  };
  /** The last call before that starts a debugger: one that takes no handle of it. */
  let start: JsonObject | null = null;
  for (const { tool, args, inScript, profile } of calls) {
    const on = await serverOf(profile ?? useCase.group);
    if (answered.lock === undefined && needsLock(args)) await lock();
    const given = filled(args, answered);
    const fault = (words: string): void => {
      faults.push(`${useCase.name}: ${tool} ${JSON.stringify(args)}: ${words}`);
    };
    const caller = inScript === true ? on.view.scriptTools : on.view.modelTools;
    const extra = unnamed(caller.get(tool)?.inputSchema, given);
    if (extra.length > 0) fault(`no such argument: ${extra.join(', ')}`);
    const onState = 'state_handle' in given;
    const starter = onState ? start : null;
    if (onState && inScript === true) assert.ok(starter, 'a debugger starts');
    if (tool.includes('Debug') && !tool.includes('Batch') && !onState)
      start = { tool, args: given };
    const runs = inScript === true || runsScript(tool, given);
    const call = () =>
      inScript === true
        ? on.client.call(
            runToolOf(on.view.setKind),
            oneRun(on.view.setKind, {
              script: ONE_CALL,
              args: { start: starter, tool, args: given },
            }),
          )
        : on.client.call(tool, given);
    const { answer, called } = runs
      ? await ran(on, call)
      : { answer: await call(), called: [] };
    if (answer.isError) fault(JSON.stringify(answer.content));
    if (runs && called.length === 0) fault('the script called nothing');
    for (const each of called) {
      const schema = on.view.scriptTools.get(each.name)?.inputSchema;
      const dropped = unnamed(schema, each.args);
      if (dropped.length > 0) {
        fault(`the script's ${each.name} takes no ${dropped.join(', ')}`);
      }
    }
    if (runs && answer.payload.state !== 'finished') {
      fault(JSON.stringify(answer.payload));
    }
    if (typeof answer.payload.uri === 'string') {
      answered.uri ??= answer.payload.uri;
    }
    if (typeof answer.payload.envelope_handle === 'string') {
      answered.envelope = answer.payload.envelope_handle;
    }
    if (typeof answer.payload.state_handle === 'string') {
      answered.state = answer.payload.state_handle;
    }
  }
  return faults;
}

const GROUPS = [...USE_CASE_PROFILES, 'tiny'] as const;
const of = (group: string): readonly UseCase[] =>
  SHIPPED_USE_CASES.filter((useCase) => useCase.group === group);

describe('every use case, walked on a server of the profile it names', () => {
  it('36 of them, in eight groups', () => {
    assert.equal(SHIPPED_USE_CASES.length, 36);
    assert.equal(GROUPS.flatMap(of).length, 36);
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
    assert.deepEqual(
      [...held].sort(),
      [...VALUES.keys(), ...WRITTEN, ...LOCKED, ENVELOPE].sort(),
    );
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
              const servers = new Map<string, Promise<Started>>();
              const serverOf = (profile: string): Promise<Started> => {
                const on = servers.get(profile) ?? started(launch, profile);
                servers.set(profile, on);
                return on;
              };
              try {
                for (const useCase of of(group)) {
                  faults.push(
                    ...(await faultsOf(useCase, launch, serverOf)).map(
                      (each) => `${transport}, ${systemType}: ${each}`,
                    ),
                  );
                }
              } finally {
                for (const on of servers.values()) await (await on).stop();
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

  /** What the script of an example answers: an entry for each thing asked. */
  const FOUND = z.object({
    found: z.array(
      z.object({ uri: z.string().optional(), users: z.number().optional() }),
    ),
  });

  const classNamed = (object_name: string) => ({
    object_type: 'class',
    object_name,
  });

  /** Stores each example on a server of `launch`, runs the script: what it answered. */
  async function tried(
    launch: Launch,
    input: JsonObject,
    denied: readonly string[] = [],
    read: unknown[] = [],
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
        // Compact writes every kind with HandlerResource write (2026-12-27).
        const stored = await (launch.family === 'compact'
          ? on.client.call('HandlerResource', { action: 'write', kind, text })
          : kind === 'script'
            ? on.client.call('WriteScript', { script: text })
            : on.client.call('WriteResource', { kind, text }));
        assert.equal(stored.isError, false, JSON.stringify(stored));
        if (kind !== 'script') continue;
        const { uri } = stored.payload;
        const { answer } = await ran(on, () =>
          on.client.call(
            launch.family === 'core' ? 'RunScript' : 'HandlerScript',
            oneRun(launch.family, { script_uri: uri, args: input }),
          ),
        );
        assert.equal(answer.payload.state, 'finished', JSON.stringify(answer));
        result = answer.payload.result;
        const { found } = FOUND.parse(answer.payload.result);
        for (const each of found) {
          if (each.uri === undefined) continue;
          assert.equal(each.users, USERS.length);
          const stored = await (launch.family === 'compact'
            ? on.client.call('HandlerResource', {
                action: 'read',
                uri: each.uri,
              })
            : on.client.call('ReadResource', { uri: each.uri }));
          read.push(JSON.parse(z.string().parse(stored.payload.text)));
        }
        // The text it wrote is found under the URI it got.
        if ('words' in input) {
          assert.deepEqual(result, {
            found: [{ word: 'stored-texts', uris: [uri] }],
          });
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
        const read: unknown[] = [];
        const result = await tried(
          at(systemType),
          { objects: ['ZCL_DEMO', 'ZCL_OTHER'].map(classNamed) },
          [],
          read,
        );
        // The answer counts; the lists are read by the URIs it holds.
        assert.deepEqual(
          Object.keys(result ?? {}),
          ['found'],
          JSON.stringify(result),
        );
        assert.deepEqual(read, [USERS, USERS]);
      }
    });

    it(`${family}: calls what is served, on legacy and where its own calls are denied`, async () => {
      const input = { words: ['stored-texts'] };
      await tried(at('legacy'), input);
      await tried(at('onprem'), input, [
        family === 'core' ? 'GetWhereUsed' : 'HandlerSearch.where_used',
      ]);
    });
  }
});
