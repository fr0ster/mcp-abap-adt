/**
 * A script run's context on the exporter paths (spec §4.1, §4.4, §6.1–6.3):
 * the caller and owner key read on the starting connection, and a run whose
 * every call goes through the exporter's own wrapped entry on a connection
 * the run owns — answered in the plain registration's words, long reads on
 * a connection of their own, a SAP session's end replaced on the next call.
 *
 * Runs in the unit suite on a fake runner child (`runHarness.ts`) and fake
 * connections; nothing leaves the process.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it, mock } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import type { SapConfig } from '@mcp-abap-adt/connection';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import * as z from 'zod';
import type { CallAnswer } from '../../../embeddable/admission/admitAndExecute';
import type { AccessVerdict } from '../../../lib/access/accessChecks';
import { refusalOf } from '../../../lib/access/listedAccessChecks';
import { adtSystemKey } from '../../../lib/adtHeaders/systemKey';
import { ServerRefusal } from '../../../lib/auth/serverRefusal';
import { compactBatchEntries } from '../../../lib/compact/batch/group';
import { createAbapConnection } from '../../../lib/connectionFactory';
import { credentialFromDestination } from '../../../lib/credentialSources';
import { noopLogger } from '../../../lib/handlerLogger';
import { EnvelopeHandlersGroup } from '../../../lib/handlers/groups/EnvelopeHandlersGroup';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import {
  defineTool,
  type HandlerEntry,
  type SapEnvironment,
} from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { isOwnedBy } from '../../../lib/ownedConnections';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import { runWithRequestSignal } from '../../../lib/requestSignal';
import { withAnswerData } from '../../../lib/scriptRuns/answerData';
import {
  LOCK_ON_ANOTHER_SESSION_WORDS,
  SESSION_OUT_OF_RANGE_WORDS,
} from '../../../lib/scriptRuns/dispatcher';
import * as exporterContextModule from '../../../lib/scriptRuns/exporterContext';
import {
  type ExporterRunInput,
  exporterCaller,
  exporterRunContext,
  type RunEntry,
} from '../../../lib/scriptRuns/exporterContext';
import { ConnectionUsers } from '../../../lib/scriptRuns/identity';
import {
  DISPATCH_FAILED_WORDS,
  FRESH_CONNECTION_NOT_NEW_WORDS,
} from '../../../lib/scriptRuns/run';
import type { RunConnectionFactory } from '../../../lib/scriptRuns/runConnections';
import type {
  IScriptTools,
  ScriptCaller,
} from '../../../lib/scriptRuns/scriptTools';
import type { ScriptedRun } from '../../../lib/scriptRuns/start';
import { plainToolAnswer } from '../../../lib/toolResult';
import { return_error } from '../../../lib/utils';
import { repositoryRoot } from '../../helpers/repoRoot';
import {
  deferred,
  type FakeChild,
  type FakeConnection,
  fakeConnection,
  READ_ONLY_TEST_TOOLS,
  CALLER as STAND_CALLER,
  type Stand,
  sapConnection,
  stand,
  testEntries,
  turns,
  until,
} from './runHarness';

const CALLER: ScriptCaller = { ...STAND_CALLER };

const text = (value: string) => ({
  content: [{ type: 'text' as const, text: value }],
});

/** {@link text} as a script reads it: with its data. */
const read = (words: string) => withAnswerData(text(words));

/** A connection whose `systeminformation` answers `status` / throws `error`. */
function answering(
  connection: FakeConnection,
  answer: { status: number; user?: string } | { error: Error },
): FakeConnection {
  return Object.assign(connection, {
    makeAdtRequest: (async () => {
      if ('error' in answer) throw answer.error;
      return {
        data: JSON.stringify({ userName: answer.user ?? '' }),
        status: answer.status,
        statusText: '',
        headers: {},
      };
    }) as IAbapConnection['makeAdtRequest'],
  });
}

describe('exporterCaller', () => {
  it('a connection the library built: its destination key and its client', async () => {
    const settings: SapConfig = {
      url: 'https://sap.example.invalid//',
      client: ' 100 ',
      authType: 'basic',
    };
    const built = createAbapConnection(
      settings,
      credentialFromDestination(new BasicAuthProvider('user', 'secret')),
      null,
      undefined,
      undefined,
      'onprem',
    );
    Object.assign(built, {
      makeAdtRequest: async () => ({
        data: JSON.stringify({ userName: 'run_user' }),
        status: 200,
        statusText: 'OK',
        headers: {},
      }),
    });
    const resolved = await exporterCaller(built, new ConnectionUsers());
    const system = adtSystemKey(settings);
    assert.deepEqual(resolved, {
      system,
      client: '100',
      user: 'RUN_USER',
    });
    assert.equal(
      system,
      JSON.stringify(['http', 'https://sap.example.invalid', '100']),
    );
  });

  it('any other connection: ["http", <URL>, ""], client empty', async () => {
    const connection = Object.assign(sapConnection('injected', 'run_user'), {
      getBaseUrl: async () => ' https://h.example.invalid/// ',
    });
    const system = JSON.stringify(['http', 'https://h.example.invalid', '']);
    assert.deepEqual(await exporterCaller(connection, new ConnectionUsers()), {
      system,
      client: '',
      user: 'RUN_USER',
    });
  });

  it('no URL — none, empty or a throw — is script_runs_unavailable, no stated-system fallback, no user read', async () => {
    for (const getBaseUrl of [
      async () => undefined,
      async () => '  ',
      async () => {
        throw new Error('no url');
      },
    ]) {
      let reads = 0;
      const connection = Object.assign(fakeConnection('rfc'), {
        getBaseUrl,
        makeAdtRequest: (async () => {
          reads += 1;
          throw new Error('not asked');
        }) as IAbapConnection['makeAdtRequest'],
      });
      assert.deepEqual(
        await exporterCaller(connection, new ConnectionUsers()),
        {
          refused: 'script_runs_unavailable',
        },
      );
      assert.equal(reads, 0);
    }
  });

  it('SAP naming no user, or no systeminformation (404), is script_owner_unknown', async () => {
    for (const answer of [{ status: 200, user: '' }, { status: 404 }]) {
      const connection = answering(fakeConnection('c'), answer);
      Object.assign(connection, {
        getBaseUrl: async () => 'https://h.example.invalid',
      });
      assert.deepEqual(
        await exporterCaller(connection, new ConnectionUsers()),
        {
          refused: 'script_owner_unknown',
        },
      );
    }
  });

  it('another failure of the read is thrown as it came', async () => {
    const failure = new Error('credential refused');
    const connection = answering(fakeConnection('c'), { error: failure });
    Object.assign(connection, {
      getBaseUrl: async () => 'https://h.example.invalid',
    });
    await assert.rejects(
      exporterCaller(connection, new ConnectionUsers()),
      (thrown) => thrown === failure,
    );
  });
});

/**
 * The wrapping `exporter` hands a run's context, taken where it hands it:
 * its `RunScript` entry builds the run's context input, read here before
 * anything is reserved (the builder answers a throw, so no run starts).
 */
async function exporterWrap(
  exporter: HandlerExporter,
): Promise<ExporterRunInput['wrap']> {
  let wrap: ExporterRunInput['wrap'] | undefined;
  const taken = new Error('the wrapping was taken');
  const spy = mock.method(
    exporterContextModule,
    'exporterRunContext',
    (input: ExporterRunInput) => {
      wrap = input.wrap;
      throw taken;
    },
  );
  try {
    const runScript = exporter
      .getHandlerEntries()
      .find((entry) => entry.toolDefinition.name === 'RunScript');
    assert.ok(runScript !== undefined);
    await assert.rejects(
      runScript.call(
        { connection: sapConnection('from', 'RUN_USER'), logger: noopLogger },
        { script: 'return 1' } as never,
      ),
      (thrown) => thrown === taken,
    );
  } finally {
    spy.mock.restore();
  }
  assert.ok(wrap !== undefined);
  return wrap;
}

/**
 * The map a real exporter hands a run's context (`scriptRunMap`), taken where
 * it hands it, as `exporterWrap` takes the wrapping.
 */
async function exporterEntries(
  exporter: HandlerExporter,
): Promise<ExporterRunInput['entries']> {
  let entries: ExporterRunInput['entries'] | undefined;
  const taken = new Error('the entries were taken');
  const spy = mock.method(
    exporterContextModule,
    'exporterRunContext',
    (input: ExporterRunInput) => {
      entries = input.entries;
      throw taken;
    },
  );
  try {
    const runScript = exporter
      .getHandlerEntries()
      .find((entry) => entry.toolDefinition.name === 'RunScript');
    assert.ok(runScript !== undefined);
    await assert.rejects(
      runScript.call(
        { connection: sapConnection('from', 'RUN_USER'), logger: noopLogger },
        { script: 'return 1' } as never,
      ),
      (thrown) => thrown === taken,
    );
  } finally {
    spy.mock.restore();
  }
  assert.ok(entries !== undefined);
  return entries;
}

/** The variant tool: stated per kind, so it has none without the exporter's. */
const variantTool: HandlerEntry = (() => {
  const schema = z.object({});
  const entry = defineTool(
    { name: 'Variant', description: 'per kind', inputSchema: schema },
    async () => text('variant ran'),
  );
  const variant = { description: 'per kind', inputSchema: schema };
  return {
    ...entry,
    toolDefinition: {
      ...entry.toolDefinition,
      variants: { cloud: variant, onprem: variant, legacy: variant },
    },
  };
})();

interface ExporterRun {
  from: FakeConnection;
  /** The factory's connections, in order: the main one first. */
  made: FakeConnection[];
  /** The run, once its context was built. */
  run: () => object;
  /** The packages `CreatePackage` created. */
  created: string[];
  /** What `SearchSource` saw of its connection. */
  longReads: { connection: IAbapConnection; ownedByRun: boolean }[];
  start(): Promise<{ handle: string; child: FakeChild }>;
}

/**
 * A run on the stand whose context is the exporter's: the stand's tools and
 * two of this file's, each wrapped by a real `HandlerExporter` with the
 * run's invocation, the run's connections from `factory`.
 */
function exporterRun(
  s: Stand,
  options: {
    systemType?: SapEnvironment | undefined;
    accessVerdict?: AccessVerdict;
    factory?: (made: FakeConnection[]) => RunConnectionFactory;
    /** Tools served beside this file's. */
    entries?: readonly HandlerEntry[];
    /** The strategy's `admit`; absent: every call allowed. */
    admit?: IScriptTools['admit'];
    /** The embedder's tools the run captured; absent: none. */
    embedder?: ScriptedRun['embedder'];
  } = {},
): ExporterRun {
  const systemType = 'systemType' in options ? options.systemType : 'onprem';
  const exporter = new HandlerExporter({
    includeReadOnly: false,
    includeHighLevel: false,
    includeSystem: false,
    includeSearch: false,
    ...(systemType !== undefined ? { systemType } : {}),
    // Given so its RunScript hands out the wrapping (`exporterWrap`); no
    // run of this exporter's own starts.
    scriptRuns: {
      owner: s.owner,
      tools: { admit: () => ({ allowed: true }) },
      freshConnection: async () => sapConnection('unused', 'RUN_USER'),
    },
    ...(options.accessVerdict !== undefined
      ? {
          accessChecks: {
            check: async () =>
              options.accessVerdict ?? ({ allowed: true } as const),
          },
        }
      : {}),
  });
  const created: string[] = [];
  const createPackage = defineTool(
    {
      name: 'CreatePackage',
      description: 'creates a package',
      inputSchema: z.object({ package_name: z.string() }),
    },
    async (_context, args) => {
      created.push(args.package_name);
      return text('created');
    },
  );
  const lockMain = defineTool(
    {
      name: 'LockMain',
      description: 'holds a lock in the main session',
      inputSchema: z.object({}),
    },
    async (context, args) => {
      context.heldLocks?.hold('LOCK2', 'main');
      s.seen.push({ context, args, signal: undefined });
      return text('locked');
    },
  );
  const longReads: { connection: IAbapConnection; ownedByRun: boolean }[] = [];
  const searchSource = defineTool(
    {
      name: 'SearchSource',
      description: 'a listed long read',
      inputSchema: z.object({ query: z.string() }),
    },
    async (context, args) => {
      longReads.push({
        connection: context.connection,
        ownedByRun: run !== undefined && isOwnedBy(context.connection, run),
      });
      return text(`searched ${args.query}`);
    },
  );
  const raw = [
    searchSource,
    ...testEntries({ seen: s.seen, gate: s.gate.promise, events: s.events }),
    createPackage,
    variantTool,
    lockMain,
    ...(options.entries ?? []),
  ];
  // Not wrapped: the context wraps each with the run's invocation.
  const entries = new Map<string, RunEntry>(
    raw.map((entry) => [
      entry.toolDefinition.name,
      { entry, readOnly: READ_ONLY_TEST_TOOLS.has(entry.toolDefinition.name) },
    ]),
  );
  const from = sapConnection('from', 'RUN_USER');
  const made: FakeConnection[] = [];
  let run: object | undefined;
  const factory =
    options.factory?.(made) ??
    (async () => {
      const connection = sapConnection(
        `c${made.length + 1}`,
        'RUN_USER',
        s.events,
      );
      made.push(connection);
      return connection;
    });
  const built = (wrap: ExporterRunInput['wrap']) =>
    exporterRunContext({
      entries,
      wrap,
      users: new ConnectionUsers(),
      scripted: {
        caller: CALLER,
        admit: options.admit ?? (() => ({ allowed: true })),
        ...(options.embedder !== undefined
          ? { embedder: options.embedder }
          : {}),
      },
      runConnections: { from, factory },
      exporter: { logger: noopLogger, strategies: {}, systemType },
    });
  return {
    from,
    made,
    created,
    longReads,
    run: () => {
      if (run === undefined) throw new Error('no run yet');
      return run;
    },
    start: async () => {
      const build = built(await exporterWrap(exporter));
      const answer = s.owner.start({
        instance: s.instance,
        runs: s.runs,
        script: 'return 1',
        context: (held, parallelCalls) => {
          run = held;
          return build(held, parallelCalls);
        },
      });
      await until(() => s.runner.children.length === 1);
      const child = s.runner.children[0];
      assert.ok(child !== undefined);
      child.ready();
      const started = await answer;
      assert.ok('handle' in started && started.state === 'running');
      return { handle: started.handle, child };
    },
  };
}

/** The answer the child got to its call `id`. */
async function answerTo(child: FakeChild, id: number): Promise<CallAnswer> {
  let found: CallAnswer | undefined;
  await until(() => {
    for (const message of child.sent) {
      if (message.type === 'answer' && message.id === id) {
        found = message.result;
        return true;
      }
    }
    return false;
  });
  assert.ok(found !== undefined);
  return found;
}

describe("the exporter's real read-only source", () => {
  it('marks its read tools read-only and its write tools not, as the run admits them under a lock', async () => {
    const s = stand();
    const exporter = new HandlerExporter({
      includeReadOnly: true,
      includeHighLevel: true,
      includeSystem: false,
      includeSearch: false,
      systemType: 'onprem',
      scriptRuns: {
        owner: s.owner,
        tools: { admit: () => ({ allowed: true }) },
        freshConnection: async () => sapConnection('unused', 'RUN_USER'),
      },
    });
    const entries = await exporterEntries(exporter);
    assert.equal(entries.get('GetClass')?.readOnly, true);
    assert.equal(entries.get('UpdateClass')?.readOnly, false);
  });
});

describe("the exporter's run context: answers", () => {
  it("a schema refusal reaches the script in plainToolAnswer's words, never DISPATCH_FAILED_WORDS", async () => {
    const s = stand();
    const r = exporterRun(s);
    const { child } = await r.start();
    child.call(1, 'Echo', { text: 5 });
    const answer = await answerTo(child, 1);
    assert.equal(answer.isError, true);
    const words = answer.content[0]?.text ?? '';
    assert.ok(
      words.startsWith(
        'Input validation error: Invalid arguments for tool Echo',
      ),
      words,
    );
    assert.notEqual(words, DISPATCH_FAILED_WORDS);
    assert.equal(s.seen.length, 0);
  });

  it('the read envelopes and the batch have no owner on this path: refused as for the model, nothing taken', async () => {
    const s = stand();
    const r = exporterRun(s, {
      entries: [
        ...new EnvelopeHandlersGroup(noConnectionContext()).getHandlers(),
        ...compactBatchEntries(),
      ],
    });
    const { child } = await r.start();
    const made = r.made.length;
    for (const [at, [tool, args, error]] of (
      [
        ['CreateReadEnvelope', {}, 'envelopes_unavailable'],
        ['HandlerBatch', { action: 'begin' }, 'batch_mode_unavailable'],
        ['HandlerBatch', { action: 'end' }, 'batch_mode_unavailable'],
      ] as const
    ).entries()) {
      // Another key than the main connection's: taking one would open it.
      child.call(at + 1, tool, args, [], 1);
      const answer = await answerTo(child, at + 1);
      assert.equal(answer.isError, true, tool);
      assert.ok(
        (answer.content[0]?.text ?? '').includes(error),
        answer.content[0]?.text,
      );
    }
    assert.equal(r.made.length, made);
  });

  it('arguments that are no object are refused by the schema, in its words, nothing taken', async () => {
    const s = stand();
    const r = exporterRun(s);
    const { child } = await r.start();
    child.call(1, 'Echo', 5);
    const answer = await answerTo(child, 1);
    assert.equal(answer.isError, true);
    const words = answer.content[0]?.text ?? '';
    assert.ok(
      words.startsWith(
        'Input validation error: Invalid arguments for tool Echo: ',
      ),
      words,
    );
    assert.equal(s.seen.length, 0);
  });

  it("system_type_required reaches the script in plainToolAnswer's words", async (t) => {
    // The failure answers' stderr line (answerRead), not this case's subject.
    t.mock.method(process.stderr, 'write', () => true);
    const s = stand();
    const r = exporterRun(s, { systemType: undefined });
    const { child } = await r.start();
    child.call(1, 'Variant', {});
    assert.deepEqual(
      await answerTo(child, 1),
      plainToolAnswer({ thrown: new ServerRefusal('system_type_required') }),
    );
  });

  it('the access checks still refuse a call the strategy admitted', async (t) => {
    // The failure answers' stderr line (answerRead), not this case's subject.
    t.mock.method(process.stderr, 'write', () => true);
    const s = stand();
    const verdict: AccessVerdict = {
      allowed: false,
      code: 'package_not_allowed',
      argument: 'package_name',
      value: 'ZPKG',
    };
    const r = exporterRun(s, { accessVerdict: verdict });
    const { child } = await r.start();
    child.call(1, 'CreatePackage', { package_name: 'ZPKG' });
    assert.deepEqual(
      await answerTo(child, 1),
      plainToolAnswer({ result: return_error(refusalOf(verdict)) }),
    );
    assert.deepEqual(r.created, []);
  });

  it('a name not in the map: not a tool of this channel', async () => {
    const s = stand();
    const r = exporterRun(s);
    const { child } = await r.start();
    child.call(1, 'Nowhere', {});
    const answer = await answerTo(child, 1);
    assert.equal(answer.isError, true);
    assert.equal(
      answer.content[0]?.text,
      'Nowhere is not a tool of this channel; nothing was sent',
    );
  });

  it('runs on the main connection, as the run, in the call signal scope', async () => {
    const s = stand();
    const r = exporterRun(s);
    const { child } = await r.start();
    child.call(1, 'Echo', { text: 'a' });
    assert.deepEqual(await answerTo(child, 1), read('a'));
    const seen = s.seen[0];
    assert.equal(seen?.context.connection, r.made[0]);
    assert.ok(isOwnedBy(r.made[0] as object, r.run()));
    assert.ok(seen?.signal !== undefined);
    assert.equal(r.from.logoffs, 0);
  });
});

describe("the exporter's run context: long reads", () => {
  it("a long read runs on its session's connection, opening none of its own", async () => {
    const s = stand();
    const r = exporterRun(s);
    const { child } = await r.start();
    child.call(1, 'SearchSource', { query: 'Z*' });
    assert.deepEqual(await answerTo(child, 1), read('searched Z*'));
    assert.equal(r.made.length, 1);
    assert.equal(r.longReads[0]?.connection, r.made[0]);
    assert.equal(r.longReads[0]?.ownedByRun, true);
    assert.equal(r.made[0]?.logoffs, 0);
  });

  it('HandlerRead UNIT_TEST and ACTIVATION_STATUS run on the main connection, without a connection of their own', async () => {
    const s = stand();
    const r = exporterRun(s);
    const { child } = await r.start();
    child.call(1, 'HandlerRead', {
      object_type: 'UNIT_TEST',
      object_name: 'R1',
    });
    await answerTo(child, 1);
    child.call(2, 'HandlerRead', {
      object_type: 'CLASS',
      object_name: 'ZCL',
      part: 'ACTIVATION_STATUS',
    });
    await answerTo(child, 2);
    assert.equal(s.seen.length, 2);
    for (const seen of s.seen) assert.equal(seen.context.connection, r.made[0]);
    assert.equal(r.made.length, 1);
  });

  it("a stop while a session's first call opens its connection: the handler never runs, the connection is logged off on arrival", async (t) => {
    // The failure answers' stderr line (answerRead), not this case's subject.
    t.mock.method(process.stderr, 'write', () => true);
    const s = stand({ parallelCalls: 2 });
    const held = deferred<IAbapConnection>();
    const late = sapConnection('late', 'RUN_USER');
    let lateConnects = 0;
    late.connect = async () => {
      lateConnects += 1;
    };
    const r = exporterRun(s, {
      factory: (made) => async () => {
        if (made.length === 0) {
          const main = sapConnection('c1', 'RUN_USER');
          made.push(main);
          return main;
        }
        made.push(late);
        return held.promise;
      },
    });
    const { handle, child } = await r.start();
    child.call(1, 'SearchObject', { query: 'Z*' }, [], 1);
    await until(() => r.made.length === 2);
    // The stop ends the run — its cleanup and the source's drop included —
    // while the factory is still pending.
    await s.owner.stop(handle, s.runs, 'stop');
    held.resolve(late);
    await until(() => late.logoffs === 1);
    assert.equal(lateConnects, 0);
    assert.equal(s.seen.length, 0);
    assert.equal(r.made[0]?.logoffs, 1);
  });
});

describe("the exporter's run context: connections", () => {
  it('a SAP session ending replaces the main connection on the next call; its locks are gone; the run goes on', async () => {
    const s = stand();
    const r = exporterRun(s);
    const { child } = await r.start();
    child.call(1, 'LockMain', {});
    await answerTo(child, 1);
    assert.equal(s.seen[0]?.context.heldLocks?.holds('LOCK2'), true);
    const first = r.made[0];
    assert.ok(first !== undefined);
    // SAP reports the session gone.
    first.isConnected = () => false;
    child.call(2, 'Echo', { text: 'after' });
    assert.deepEqual(await answerTo(child, 2), read('after'));
    const seen = s.seen.at(-1);
    assert.equal(seen?.context.connection, r.made[1]);
    assert.equal(seen?.context.heldLocks?.holds('LOCK2'), false);
    child.call(3, 'Echo', { text: 'again' });
    assert.deepEqual(await answerTo(child, 3), read('again'));
    assert.equal(r.made.length, 2);
  });

  it('a mid-run connection from the factory that is not a new one answers that call in FRESH_CONNECTION_NOT_NEW_WORDS; the run goes on', async () => {
    const s = stand({ parallelCalls: 2 });
    const r = exporterRun(s, {
      factory: (made) => async (given) => {
        if (made.length > 0) return given;
        const main = sapConnection('c1', 'RUN_USER');
        made.push(main);
        return main;
      },
    });
    const { child } = await r.start();
    // Session 1's first call opens its connection from the factory.
    child.call(1, 'SearchObject', { query: 'Z*' }, [], 1);
    assert.deepEqual(await answerTo(child, 1), {
      content: [{ type: 'text', text: FRESH_CONNECTION_NOT_NEW_WORDS }],
      isError: true,
    });
    assert.equal(r.from.logoffs, 0);
    child.call(2, 'Echo', { text: 'on' });
    assert.deepEqual(await answerTo(child, 2), read('on'));
  });

  it("the run's cleanup ends what it owns; the starting connection is never touched", async () => {
    const s = stand();
    const r = exporterRun(s);
    const { handle, child } = await r.start();
    child.call(1, 'Echo', { text: 'a' });
    await answerTo(child, 1);
    await s.owner.stop(handle, s.runs, 'stop');
    assert.equal(r.made[0]?.logoffs, 1);
    assert.equal(r.from.logoffs, 0);
  });
});

describe('26.2.0 paths bind no run source', () => {
  it('only the exporter context builds a run source, and only the source binds one', () => {
    const src = path.resolve(repositoryRoot(__dirname), 'src');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === '__tests__') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.ts')) files.push(full);
      }
    };
    walk(src);
    const using = (word: string) =>
      files
        .filter((file) => fs.readFileSync(file, 'utf8').includes(word))
        .map((file) => path.relative(src, file).split(path.sep).join('/'))
        .sort();
    assert.deepEqual(using('runConnectionSource('), [
      'lib/scriptRuns/exporterContext.ts',
      'lib/scriptRuns/runConnections.ts',
    ]);
    assert.deepEqual(using('bindRunConnectionSource('), [
      'lib/packageSessions.ts',
      'lib/scriptRuns/runConnections.ts',
    ]);
  });
});

/**
 * The exporter path's sessions by key (spec "Connections"): the same as the
 * server's run — a connection per session, a call naming a lock handle on
 * the lock's own session, the refusals in their fixed words, and every lock
 * a script left released in its own session before that session's logoff.
 */
describe("the exporter's run context: sessions by key", () => {
  const HANDLE = 'B92E65858E83454C783181344F429D4BFD8E395D';
  const lock = { action: 'lock', object_type: 'CLASS', object_name: 'ZCL_A' };

  /** The factory's connections, each UNLOCK it sends recorded by name. */
  const recording =
    (s: Stand) =>
    (made: FakeConnection[]): RunConnectionFactory =>
    async () => {
      const connection = sapConnection(
        `c${made.length + 1}`,
        'RUN_USER',
        s.events,
      );
      const answer = connection.makeAdtRequest.bind(connection);
      connection.makeAdtRequest = (async (request) => {
        if (request.url.includes('_action=UNLOCK')) {
          s.events.push(`unlock ${connection.name}`);
        }
        return answer(request);
      }) as IAbapConnection['makeAdtRequest'];
      made.push(connection);
      return connection;
    };

  const keyedRun = (s: Stand) =>
    exporterRun(s, {
      factory: recording(s),
      entries: compactModifyEntries(),
    });

  /** Which of the run's connections sent a request whose URL holds `part`. */
  const sentOn = (r: ExporterRun, part: string) =>
    r.made
      .filter((c) => c.requests.some((request) => request.url.includes(part)))
      .map((c) => c.name);

  async function burst(s: Stand, child: FakeChild) {
    child.call(1, 'Wait', {}, [], 0);
    child.call(2, 'Wait', {}, [], 1);
    await until(() => s.seen.length === 2);
    s.gate.resolve();
    await answerTo(child, 1);
    await answerTo(child, 2);
  }

  it('an excluded or unknown tool on a session whose call is in flight is answered before that call settles', async () => {
    const s = stand({ parallelCalls: 2 });
    const r = keyedRun(s);
    const { handle, child } = await r.start();
    child.call(1, 'Wait', {});
    await until(() => s.seen.length === 1);
    child.call(2, 'Session', {});
    const excluded = await answerTo(child, 2);
    assert.equal(excluded.isError, true);
    child.call(3, 'NoSuchTool', {});
    const unknown = await answerTo(child, 3);
    assert.equal(unknown.isError, true);
    assert.equal(
      child.sent.some((m) => m.type === 'answer' && m.id === 1),
      false,
    );
    s.gate.resolve();
    await answerTo(child, 1);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it("two calls on one session run in the order the script made them, whatever order admit settles in: admit runs in the session's turn", async () => {
    const s = stand({ parallelCalls: 2 });
    const first = deferred<{ allowed: true }>();
    const asked: unknown[] = [];
    const r = exporterRun(s, {
      factory: recording(s),
      admit: (call) => {
        asked.push(call.args);
        // The first call's admit settles only when the case says; a later
        // one at once — in reverse order, were both asked together.
        return asked.length === 1 ? first.promise : { allowed: true };
      },
    });
    const { handle, child } = await r.start();
    child.call(1, 'Echo', { text: 'one' }, [], 1);
    child.call(2, 'Echo', { text: 'two' }, [], 1);
    try {
      await turns();
      // The second call waits for the session's turn: its admit is not
      // asked while the first call holds it.
      assert.deepEqual(asked, [{ text: 'one' }]);
    } finally {
      first.resolve({ allowed: true });
    }
    await answerTo(child, 1);
    await answerTo(child, 2);
    assert.deepEqual(
      s.events.filter((event) => event.startsWith('tool Echo')),
      ['tool Echo one', 'tool Echo two'],
    );
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it("two embedder calls on one session run in the order the script made them: the second waits for the first's answer", async () => {
    const s = stand({ parallelCalls: 2 });
    const first = deferred<{ content: { type: 'text'; text: string }[] }>();
    const called: string[] = [];
    const r = exporterRun(s, {
      factory: recording(s),
      embedder: {
        names: new Map([
          ['Write', { name: 'Write', inputSchema: {} }],
          ['Read', { name: 'Read', inputSchema: {} }],
        ]),
        call: (name) => {
          called.push(name);
          return name === 'Write'
            ? first.promise
            : { content: [{ type: 'text', text: 'read' }] };
        },
      },
    });
    const { handle, child } = await r.start();
    child.call(1, 'Write', {});
    child.call(2, 'Read', {});
    try {
      await turns();
      assert.deepEqual(called, ['Write']);
    } finally {
      first.resolve({ content: [{ type: 'text', text: 'written' }] });
    }
    await answerTo(child, 1);
    await answerTo(child, 2);
    assert.deepEqual(called, ['Write', 'Read']);
    // Run outside the run's connection ownership: no connection opened.
    assert.equal(r.made.length, 1);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it('a stop while a lock is being taken on a session holding none: the UNLOCK goes out after the lock settles, then the logoff', async () => {
    const s = stand({ parallelCalls: 2 });
    const lockSent = deferred();
    let locking = false;
    const r = exporterRun(s, {
      factory: (made) => {
        const base = recording(s)(made);
        return async (from) => {
          const connection = await base(from);
          const answer = connection.makeAdtRequest.bind(connection);
          connection.makeAdtRequest = (async (request) => {
            if (request.url.includes('_action=LOCK')) {
              locking = true;
              await lockSent.promise;
            }
            return answer(request);
          }) as IAbapConnection['makeAdtRequest'];
          return connection;
        };
      },
      entries: compactModifyEntries(),
    });
    const { handle, child } = await r.start();
    child.call(1, 'HandlerWrite', lock, [], 1);
    await until(() => locking);
    let stopped = false;
    const stopping = s.owner.stop(handle, s.runs, 'stop').then((answer) => {
      stopped = true;
      return answer;
    });
    try {
      await turns();
      // The lock call is in flight on session 1: nothing logged off there
      // yet, the stop not yet answered.
      assert.equal(stopped, false);
      assert.equal(r.made[1]?.logoffs, 0);
    } finally {
      lockSent.resolve();
    }
    await stopping;
    const [locker] = sentOn(r, '_action=LOCK');
    assert.equal(locker, r.made[1]?.name);
    const unlock = s.events.indexOf(`unlock ${locker}`);
    assert.ok(unlock >= 0, s.events.join(', '));
    assert.ok(unlock < s.events.indexOf(`logoff ${locker}`), s.events.join());
    assert.equal(
      (await s.owner.get(handle, s.runs))?.cleanup_failures,
      undefined,
    );
  });

  it("a stop while a call's admit never settles on a locked session: the UNLOCK and the logoff go out", async () => {
    const s = stand({ parallelCalls: 2 });
    let asked = false;
    const r = exporterRun(s, {
      factory: recording(s),
      entries: compactModifyEntries(),
      // The lock is allowed; the next call's admit never settles (a human
      // approval that never comes), its signal ignored.
      admit: (call) => {
        if (call.name === 'HandlerWrite') return { allowed: true };
        asked = true;
        return new Promise(() => undefined);
      },
    });
    const { handle, child } = await r.start();
    child.call(1, 'HandlerWrite', lock);
    const locked = await answerTo(child, 1);
    assert.notEqual(locked.isError, true, locked.content[0]?.text);
    const [locker] = sentOn(r, '_action=LOCK');
    assert.equal(locker, r.made[0]?.name);
    child.call(2, 'Echo', { text: 'held' });
    await until(() => asked);
    // Observed before the stop is awaited: a stop that waits for that admit
    // fails here at once rather than hanging.
    const stopping = s.owner.stop(handle, s.runs, 'stop');
    await until(() => s.events.includes(`logoff ${locker}`));
    await stopping;
    const unlock = s.events.indexOf(`unlock ${locker}`);
    assert.ok(unlock >= 0, s.events.join(', '));
    assert.ok(unlock < s.events.indexOf(`logoff ${locker}`), s.events.join());
    assert.equal(
      (await s.owner.get(handle, s.runs))?.cleanup_failures,
      undefined,
    );
  });

  it('two sessions run in parallel on two connections', async () => {
    const s = stand({ parallelCalls: 2 });
    const r = keyedRun(s);
    const { handle, child } = await r.start();
    child.call(1, 'Wait', {}, [], 0);
    child.call(2, 'Wait', {}, [], 1);
    await until(() => s.seen.length === 2);
    assert.notEqual(
      s.seen[0]?.context.connection,
      s.seen[1]?.context.connection,
    );
    assert.equal(r.made.length, 2);
    s.gate.resolve();
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it("a call under a lock runs on the lock's session; its handle on another session and a session past the bound are refused; another lock there runs", async () => {
    const s = stand({ parallelCalls: 2 });
    const r = keyedRun(s);
    const { handle, child } = await r.start();
    await burst(s, child);
    child.call(3, 'HandlerWrite', lock, [], 1);
    const locked = await answerTo(child, 3);
    assert.notEqual(locked.isError, true, locked.content[0]?.text);
    const update = {
      action: 'update',
      object_type: 'CLASS',
      object_name: 'ZCL_A',
      source_code: 'source text',
      lock_handle: HANDLE,
    };
    const sent = () => r.made.flatMap((c) => c.requests).length;
    const before = sent();
    const refusals: Array<[number, string, unknown, number, string]> = [
      [4, 'HandlerWrite', update, 0, LOCK_ON_ANOTHER_SESSION_WORDS],
      [5, 'Echo', { text: 'past' }, 2, SESSION_OUT_OF_RANGE_WORDS],
    ];
    for (const [id, name, args, session, words] of refusals) {
      child.call(id, name, args, [], session);
      const refused = await answerTo(child, id);
      assert.equal(refused.isError, true, name);
      assert.ok(
        refused.content.some((part) => part.text.includes(words)),
        JSON.stringify(refused),
      );
    }
    assert.equal(sent(), before);
    assert.equal(r.made.length, 2);
    // Any other call on the locked session runs, a lock of another object
    // included (SAP alone refuses a second lock of the same object).
    child.call(
      6,
      'HandlerWrite',
      { ...lock, action: 'lock', object_name: 'ZCL_B' },
      [],
      1,
    );
    const second = await answerTo(child, 6);
    assert.notEqual(second.isError, true, second.content[0]?.text);
    child.call(7, 'Echo', { text: 'read' }, [], 1);
    assert.deepEqual(await answerTo(child, 7), read('read'));
    child.call(8, 'CreatePackage', { package_name: 'ZPKG' }, [], 1);
    assert.deepEqual(await answerTo(child, 8), read('created'));
    child.call(9, 'HandlerWrite', update, [], 1);
    const updated = await answerTo(child, 9);
    assert.notEqual(updated.isError, true, updated.content[0]?.text);
    const locker = sentOn(r, '_action=LOCK');
    assert.deepEqual(locker, [r.made[1]?.name]);
    assert.deepEqual(sentOn(r, `lockHandle=${HANDLE}`), locker);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it('a stop while a routed call is in flight: the UNLOCK goes out only after that call settles', async () => {
    const s = stand({ parallelCalls: 2 });
    const busy = deferred();
    let underLock = 0;
    const r = exporterRun(s, {
      factory: recording(s),
      entries: [
        ...compactModifyEntries(),
        {
          ...defineTool(
            {
              name: 'UnderLock',
              description: 'held until the case releases it',
              inputSchema: z.object({ lock_handle: z.string() }),
            },
            async () => {
              underLock += 1;
              await busy.promise;
              return {
                isError: false,
                content: [{ type: 'text' as const, text: 'held' }],
              };
            },
          ),
          heldLockOf: (args: Readonly<Record<string, unknown>>) =>
            typeof args.lock_handle === 'string' ? args.lock_handle : undefined,
        },
      ],
    });
    const { handle, child } = await r.start();
    child.call(1, 'HandlerWrite', lock);
    await answerTo(child, 1);
    const [locker] = sentOn(r, '_action=LOCK');
    child.call(2, 'UnderLock', { lock_handle: HANDLE });
    await until(() => underLock === 1);
    let stopped = false;
    const stopping = s.owner.stop(handle, s.runs, 'stop').then((answer) => {
      stopped = true;
      return answer;
    });
    try {
      await turns();
      assert.deepEqual(sentOn(r, '_action=UNLOCK'), []);
      assert.equal(stopped, false);
    } finally {
      busy.resolve();
    }
    await stopping;
    assert.deepEqual(sentOn(r, '_action=UNLOCK'), [locker]);
    assert.equal(
      (await s.owner.get(handle, s.runs))?.cleanup_failures,
      undefined,
    );
  });

  it("a lock left at the end is released on its connection before that connection's logoff", async () => {
    const s = stand({ parallelCalls: 2 });
    const r = keyedRun(s);
    const { handle, child } = await r.start();
    await burst(s, child);
    child.call(3, 'HandlerWrite', lock, [], 1);
    await answerTo(child, 3);
    const [locker] = sentOn(r, '_action=LOCK');
    assert.equal(locker, r.made[1]?.name);
    child.done('done');
    await until(() => s.store.finished.length === 1);
    const unlock = s.events.indexOf(`unlock ${locker}`);
    assert.ok(unlock >= 0, s.events.join(', '));
    assert.ok(unlock < s.events.indexOf(`logoff ${locker}`));
    assert.equal(
      (await s.owner.get(handle, s.runs))?.cleanup_failures,
      undefined,
    );
    for (const connection of r.made) {
      assert.equal(connection.logoffs, 1, connection.name);
    }
  });
});
