/**
 * `HandlerExporterOptions.scriptRuns` on `getHandlerEntries()` (spec §3,
 * §4.0, §4.1, §4.4, §6, §7): the three script-run tools handed out beside
 * the others, wrapped as every entry is; a run's calls reach exactly the
 * entries handed out, on connections the run owns; the caller (the run's
 * connection identity) read from SAP on the call's connection; a run bound
 * to the long session of the entry list it was started through (spec §2.2,
 * §5), ended by `endSession(entries)`.
 *
 * Runs in the unit suite on a fake runner child (`scriptRuns/runHarness.ts`)
 * and fake connections; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { READ_ONLY_TOOL_DEFINITION as RunScriptReadOnly } from '../../handlers/script_run/handleRunScript';
import type { AccessVerdict } from '../../lib/access/accessChecks';
import { parseDeniedEntry } from '../../lib/access/deniedActions';
import { refusalOf } from '../../lib/access/listedAccessChecks';
import {
  NO_RUN_CONNECTION_SOURCE_WORDS,
  ServerRefusal,
} from '../../lib/auth/serverRefusal';
import { withScriptParallelCalls } from '../../lib/description';
import { noopLogger } from '../../lib/handlerLogger';
import {
  HandlerExporter,
  type HandlerExporterOptions,
} from '../../lib/handlers/HandlerExporter';
import type { HandlerEntry } from '../../lib/handlers/interfaces';
import { currentOwner, endConnection, own } from '../../lib/ownedConnections';
import { runWithRequestSignal } from '../../lib/requestSignal';
import { DEFAULT_PARALLEL_CALLS } from '../../lib/scriptRuns/parallelCalls';
import { DISPATCH_FAILED_WORDS } from '../../lib/scriptRuns/run';
import type { IScriptTools } from '../../lib/scriptRuns/scriptTools';
import { plainToolAnswer } from '../../lib/toolResult';
import { return_error } from '../../lib/utils';
import { LOCK_SUCCESS_XML } from '../helpers/recordingConnection';
import { repositoryRoot } from '../helpers/repoRoot';
import {
  deferred,
  type FakeChild,
  type FakeConnection,
  type Stand,
  sapConnection,
  stand,
  until,
} from './scriptRuns/runHarness';

const SCRIPT_TOOLS = ['RunScript', 'RunScripts', 'StopScript', 'GetScriptRun'];

const admitAll: IScriptTools = { admit: () => ({ allowed: true }) };

function names(exporter: HandlerExporter): string[] {
  return exporter.getHandlerEntries().map((e) => e.toolDefinition.name);
}

function entryOf(exporter: HandlerExporter, name: string): HandlerEntry {
  const entry = exporter
    .getHandlerEntries()
    .find((e) => e.toolDefinition.name === name);
  assert.ok(entry !== undefined, `${name} is handed out`);
  return entry;
}

/** The JSON document a script-run tool answered. */
function documentOf(answer: unknown): Record<string, unknown> {
  const text = (answer as { content: { text: string }[] }).content[0]?.text;
  assert.ok(text !== undefined);
  return JSON.parse(text) as Record<string, unknown>;
}

interface Served {
  exporter: HandlerExporter;
  /** The entry list the calls go through: one long session. */
  entries: HandlerEntry[];
  /** The run's connections, from the factory, in order. */
  made: FakeConnection[];
  /** Calls the tool `name` on `connection` (the starting call's). */
  call(
    name: string,
    args: Record<string, unknown>,
    connection: IAbapConnection,
  ): Promise<unknown>;
  /** Starts a run on `from`, its child ready: the handle and the child. */
  start(from: IAbapConnection): Promise<{ handle: string; child: FakeChild }>;
}

function served(
  s: Stand,
  options: Partial<HandlerExporterOptions> & {
    tools?: IScriptTools;
    factory?: (made: FakeConnection[]) => () => Promise<IAbapConnection>;
    /** The exporter states no `systemType`. */
    kindless?: true;
  } = {},
): Served {
  const made: FakeConnection[] = [];
  const { tools, factory, kindless, ...rest } = options;
  const exporter = new HandlerExporter({
    ...(kindless === undefined ? { systemType: 'onprem' as const } : {}),
    ...rest,
    scriptRuns: {
      owner: s.owner,
      tools: tools ?? admitAll,
      freshConnection:
        factory?.(made) ??
        (async () => {
          const connection = sapConnection(
            `c${made.length + 1}`,
            'RUN_USER',
            s.events,
          );
          made.push(connection);
          return connection;
        }),
    },
  });
  const entries = exporter.getHandlerEntries();
  const call: Served['call'] = (name, args, connection) => {
    const entry = entries.find((e) => e.toolDefinition.name === name);
    assert.ok(entry !== undefined, `${name} is handed out`);
    return entry.call({ connection, logger: noopLogger }, args as never);
  };
  return {
    exporter,
    entries,
    made,
    call,
    start: async (from) => {
      const before = s.runner.children.length;
      const answer = call(
        'RunScript',
        { script: 'return 1', wait: false },
        from,
      );
      await until(() => s.runner.children.length === before + 1);
      const child = s.runner.children[before];
      assert.ok(child !== undefined);
      child.ready();
      const started = documentOf(await answer);
      assert.equal(started.state, 'running');
      assert.equal(typeof started.handle, 'string');
      return { handle: started.handle as string, child };
    },
  };
}

/** The answer the child got to its call `id`. */
async function answerTo(
  child: FakeChild,
  id: number,
): Promise<{ content: { text: string }[]; isError?: boolean }> {
  let found: { content: { text: string }[]; isError?: boolean } | undefined;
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

describe('getHandlerEntries with scriptRuns: the tools handed out', () => {
  it('without scriptRuns no script-run tool is handed out', () => {
    const listed = names(new HandlerExporter({ systemType: 'onprem' }));
    for (const name of SCRIPT_TOOLS) assert.equal(listed.includes(name), false);
  });

  it('with scriptRuns exactly RunScript, RunScripts, StopScript and GetScriptRun are added', () => {
    const s = stand();
    const plain = names(new HandlerExporter({ systemType: 'onprem' }));
    const withRuns = names(served(s).exporter);
    assert.deepEqual(
      withRuns.filter((name) => !plain.includes(name)).sort(),
      [...SCRIPT_TOOLS].sort(),
    );
    assert.equal(withRuns.length, plain.length + SCRIPT_TOOLS.length);
  });

  it('a denied RunScript removes it and RunScripts: StopScript and GetScriptRun stay', () => {
    const s = stand();
    const listed = names(
      served(s, { deniedActions: [parseDeniedEntry('RunScript', 'test')] })
        .exporter,
    );
    assert.equal(listed.includes('RunScript'), false);
    // RunScripts takes RunScript's verdict.
    assert.equal(listed.includes('RunScripts'), false);
    assert.ok(listed.includes('StopScript'));
    assert.ok(listed.includes('GetScriptRun'));
  });
});

describe("RunScript's [read-only] tag", () => {
  const readsOnly = {
    includeHighLevel: false,
    includeSystem: false,
  } as const;
  const tagged = (exporter: HandlerExporter) =>
    entryOf(exporter, 'RunScript').toolDefinition.description ===
    withScriptParallelCalls(
      RunScriptReadOnly.description,
      DEFAULT_PARALLEL_CALLS,
    );

  it('read-only when every handed-out tool is read-only and the strategy has no embedder tools', () => {
    assert.equal(tagged(served(stand(), readsOnly).exporter), true);
  });

  it('not when a tool that changes the system is handed out', () => {
    assert.equal(tagged(served(stand()).exporter), false);
  });

  it('not when the strategy offers embedder tools', () => {
    const tools: IScriptTools = {
      admit: () => ({ allowed: true }),
      embedderTools: {
        list: () => ({ tools: [], call: () => ({ content: [] }) }),
      },
    };
    assert.equal(
      tagged(served(stand(), { ...readsOnly, tools }).exporter),
      false,
    );
  });

  it('the scope is read from the strategy as captured at construction: embedder tools given later are not taken', async () => {
    const s = stand();
    const strategy: { -readonly [K in keyof IScriptTools]: IScriptTools[K] } = {
      admit: () => ({ allowed: true }),
    };
    const r = served(s, { ...readsOnly, tools: strategy });
    let listed = 0;
    strategy.embedderTools = {
      list: () => {
        listed += 1;
        return {
          tools: [{ name: 'Mine', inputSchema: {} }],
          call: () => ({ content: [{ type: 'text', text: 'mine' }] }),
        };
      },
    };
    assert.equal(tagged(r.exporter), true);
    const { child } = await r.start(sapConnection('from', 'RUN_USER'));
    child.call(1, 'Mine', {});
    assert.deepEqual(await answerTo(child, 1), {
      content: [
        {
          type: 'text',
          text: 'Mine is not a tool of this channel; nothing was sent',
        },
      ],
      isError: true,
    });
    assert.equal(listed, 0);
  });

  it("admit is read at each run's start: replaced after construction, the next run asks the new one; replaced during a run, that run keeps its own", async () => {
    const s = stand();
    const asked: string[] = [];
    const strategy: { -readonly [K in keyof IScriptTools]: IScriptTools[K] } = {
      admit: () => {
        asked.push('first');
        return { allowed: true };
      },
    };
    const r = served(s, { ...readsOnly, tools: strategy });
    strategy.admit = () => {
      asked.push('second');
      return { allowed: true };
    };
    const from = sapConnection('from', 'RUN_USER');
    const { child } = await r.start(from);
    child.call(1, 'GetClass', { class_name: 'ZCL_ONE' });
    await answerTo(child, 1);
    strategy.admit = () => {
      asked.push('third');
      return { allowed: false, words: 'not now' };
    };
    child.call(2, 'GetClass', { class_name: 'ZCL_ONE' });
    await answerTo(child, 2);
    assert.deepEqual(asked, ['second', 'second']);
    const next = await r.start(from);
    next.child.call(1, 'GetClass', { class_name: 'ZCL_ONE' });
    assert.deepEqual(await answerTo(next.child, 1), {
      content: [
        {
          type: 'text',
          text: 'GetClass cannot be called from this script: not now; nothing was sent',
        },
      ],
      isError: true,
    });
    assert.deepEqual(asked, ['second', 'second', 'third']);
  });
});

describe("a script's call meets the exporter's wrapping", () => {
  it("a schema refusal reaches the script in plainToolAnswer's words, never DISPATCH_FAILED_WORDS", async () => {
    const s = stand();
    const r = served(s);
    const { child } = await r.start(sapConnection('from', 'RUN_USER'));
    child.call(1, 'GetClass', { class_name: 5 });
    const answer = await answerTo(child, 1);
    assert.equal(answer.isError, true);
    const words = answer.content[0]?.text ?? '';
    assert.ok(
      words.startsWith(
        'Input validation error: Invalid arguments for tool GetClass',
      ),
      words,
    );
    assert.notEqual(words, DISPATCH_FAILED_WORDS);
  });

  it("a tool stated per variant on an exporter stating no kind: system_type_required, in plainToolAnswer's words", async (t) => {
    // The failure answers' stderr line (answerRead), not this case's subject.
    t.mock.method(process.stderr, 'write', () => true);
    const s = stand();
    const r = served(s, { kindless: true });
    const { child } = await r.start(sapConnection('from', 'RUN_USER'));
    child.call(1, 'GetObjectVersions', {});
    assert.deepEqual(
      await answerTo(child, 1),
      plainToolAnswer({ thrown: new ServerRefusal('system_type_required') }),
    );
  });

  it("the exporter's accessChecks refuse a call the strategy admitted, in plainToolAnswer's words; nothing sent", async (t) => {
    // The failure answers' stderr line (answerRead), not this case's subject.
    t.mock.method(process.stderr, 'write', () => true);
    const s = stand();
    const verdict: AccessVerdict = {
      allowed: false,
      code: 'package_not_allowed',
      argument: 'package_name',
      value: 'ZPKG',
    };
    let checked = 0;
    const r = served(s, {
      accessChecks: {
        check: async () => {
          checked += 1;
          return verdict;
        },
      },
    });
    const { child } = await r.start(sapConnection('from', 'RUN_USER'));
    child.call(1, 'CreateClass', {
      class_name: 'ZCL_NEW',
      package_name: 'ZPKG',
    });
    const answer = await answerTo(child, 1);
    assert.deepEqual(
      answer,
      plainToolAnswer({ result: return_error(refusalOf(verdict)) }),
    );
    assert.notEqual(answer.content[0]?.text, DISPATCH_FAILED_WORDS);
    assert.equal(checked, 1);
    const sent = (r.made[0] as unknown as { requests: { method: string }[] })
      .requests;
    assert.deepEqual(
      sent.filter((request) => request.method !== 'GET'),
      [],
    );
  });
});

describe('a run started on getHandlerEntries', () => {
  it('a script searching and reading through the entries returns its result, on connections the run owns', async () => {
    const s = stand();
    const r = served(s);
    const from = sapConnection('from', 'RUN_USER');
    const { handle, child } = await r.start(from);
    child.call(1, 'SearchObject', { object_name: 'ZCL*' });
    const searched = await answerTo(child, 1);
    child.call(2, 'GetClass', { class_name: 'ZCL_ONE' });
    const read = await answerTo(child, 2);
    assert.ok(searched.content.length > 0);
    assert.ok(read.content.length > 0);
    child.done({ searched: true, read: true });
    await until(() => s.store.finished.length === 1);
    const document = documentOf(await r.call('GetScriptRun', { handle }, from));
    assert.equal(document.state, 'finished');
    assert.deepEqual(document.result, { searched: true, read: true });
    // The search and the read ran on the run's main connection, key 0 (a
    // long read runs on its key's connection); the starting connection
    // recorded nothing (its systeminformation reads, the caller's, are
    // answered before recording).
    assert.equal(r.made.length, 1);
    const sent = (connection: FakeConnection) =>
      (connection as unknown as { requests: { url: string }[] }).requests.map(
        (request) => request.url,
      );
    assert.ok(
      sent(r.made[0] as FakeConnection).some((url) => url.includes('zcl_one')),
    );
    assert.deepEqual(sent(from), []);
  });

  it("another entry list's session does not see the run: its handle and an unknown one answer alike", async () => {
    const s = stand();
    const r = served(s);
    const { handle } = await r.start(sapConnection('from', 'RUN_USER'));
    const elsewhere = r.exporter.getHandlerEntries();
    const other = sapConnection('other', 'RUN_USER');
    const callThere = (name: string, args: Record<string, unknown>) => {
      const entry = elsewhere.find((e) => e.toolDefinition.name === name);
      assert.ok(entry !== undefined);
      return entry.call(
        { connection: other, logger: noopLogger },
        args as never,
      );
    };
    for (const [tool, args] of [
      ['GetScriptRun', { handle }],
      ['StopScript', { handle }],
      ['GetScriptRun', { handle: 'T-unknown' }],
    ] as const) {
      await assert.rejects(
        callThere(tool, args),
        (thrown) =>
          thrown instanceof ServerRefusal &&
          thrown.serverRefusal === 'script_run_not_available',
      );
    }
    const listed = documentOf(await callThere('GetScriptRun', {}));
    assert.deepEqual(listed.runs, []);
    await r.call('StopScript', { handle }, other);
  });

  it("the run is the entry list's session's, not a SAP user's: a connection of another user in that session reads and stops it", async () => {
    const s = stand();
    const r = served(s);
    const { handle } = await r.start(sapConnection('from', 'run_user'));
    const again = sapConnection('again', 'SOMEONE_ELSE');
    const read = documentOf(await r.call('GetScriptRun', { handle }, again));
    assert.equal(read.state, 'running');
    const stopped = documentOf(await r.call('StopScript', { handle }, again));
    assert.deepEqual(stopped, { handle, state: 'stopped' });
  });

  it('a stop after a lock releases its session: the session holding the lock is logged off', async (t) => {
    // The failure answers' stderr line (answerRead), not this case's subject.
    t.mock.method(process.stderr, 'write', () => true);
    const s = stand();
    const locked = deferred<FakeConnection>();
    const r = served(s, {
      factory: (made) => async () => {
        const connection = sapConnection(
          `c${made.length + 1}`,
          'RUN_USER',
          s.events,
        );
        const answer = connection.makeAdtRequest.bind(connection);
        const ended = deferred<never>();
        const disconnect = connection.disconnect?.bind(connection);
        connection.disconnect = async () => {
          ended.reject(new Error('the session ended'));
          await disconnect?.();
        };
        let lockTaken = false;
        connection.makeAdtRequest = (async (request) => {
          if (lockTaken) return ended.promise;
          if (request.url.includes('_action=LOCK')) {
            lockTaken = true;
            locked.resolve(connection);
            return {
              data: LOCK_SUCCESS_XML,
              status: 200,
              statusText: 'OK',
              headers: {},
            };
          }
          return answer(request);
        }) as IAbapConnection['makeAdtRequest'];
        made.push(connection);
        return connection;
      },
    });
    const from = sapConnection('from', 'RUN_USER');
    const { handle, child } = await r.start(from);
    child.call(1, 'UpdateClass', {
      class_name: 'ZCL_ONE',
      source_code: 'CLASS zcl_one DEFINITION. ENDCLASS.',
    });
    // The lock taken in a session of the run; the update's next request
    // is held until that session ends.
    const holder = await locked.promise;
    assert.ok(r.made.includes(holder));
    assert.equal(holder.logoffs, 0);
    // The session holds no lock the run recorded (the update's own lock
    // lives inside its call): its logoff ends the call held at SAP, and the
    // stop does not wait for it. Observed before the stop is awaited, so a
    // stop that waited fails here rather than hanging.
    const stopping = r.call('StopScript', { handle }, from);
    await until(() => holder.logoffs === 1);
    const stopped = documentOf(await stopping);
    assert.deepEqual(stopped, { handle, state: 'stopped' });
    assert.equal(from.logoffs, 0);
  });

  it('killAll() ends the run host_shutdown', async () => {
    const s = stand();
    const r = served(s);
    const from = sapConnection('from', 'RUN_USER');
    const { handle } = await r.start(from);
    s.owner.killAll();
    await until(() => s.store.finished.length === 1);
    const document = documentOf(await r.call('GetScriptRun', { handle }, from));
    assert.equal(document.state, 'stopped');
    assert.equal(document.stopped_by, 'host_shutdown');
    assert.equal(r.made[0]?.logoffs, 1);
  });

  it("an embedder tool's call runs outside the run's owner scope: a connection it opens is not the run's, not logged off at the run's end", async () => {
    const s = stand();
    const opened = sapConnection('embedder-own', 'RUN_USER', s.events);
    let ownerSeen: object | undefined | 'unseen' = 'unseen';
    let signalSeen: AbortSignal | undefined;
    const r = served(s, {
      tools: {
        admit: () => ({ allowed: true }),
        embedderTools: {
          list: () => ({
            tools: [{ name: 'MyTool', inputSchema: {} }],
            call: (_name, _args, { signal }) => {
              ownerSeen = currentOwner();
              signalSeen = signal;
              // As openFreshConnection records one it builds.
              own(opened, { role: 'fresh' });
              return { content: [{ type: 'text' as const, text: 'mine' }] };
            },
          }),
        },
      },
    });
    const from = sapConnection('from', 'RUN_USER');
    const { handle, child } = await r.start(from);
    try {
      child.call(1, 'MyTool', {});
      const answer = await answerTo(child, 1);
      assert.deepEqual(answer.content, [{ type: 'text', text: 'mine' }]);
      assert.equal(ownerSeen, undefined);
      assert.ok(signalSeen !== undefined);
      const stopped = documentOf(await r.call('StopScript', { handle }, from));
      assert.deepEqual(stopped, { handle, state: 'stopped' });
      await until(() => s.store.finished.length === 1);
      assert.equal(opened.logoffs, 0);
    } finally {
      await endConnection(opened);
    }
  });

  it('endSession(entries) stops its executing runs session_closed, drops its records, and refuses its later calls', async (t) => {
    const s = stand();
    // A red case leaves no run behind.
    t.after(() => s.owner.killAll());
    const r = served(s);
    const from = sapConnection('from', 'RUN_USER');
    const { handle, child } = await r.start(from);
    await r.exporter.endSession(r.entries);
    // Its run stopped (its child killed, nothing of it held), then the
    // store told to drop the session; its terminal record was refused, as
    // the session had ended: nothing of the key is kept.
    assert.ok(child.kills.includes('SIGKILL'));
    assert.equal(s.owner.liveChildren(), 0);
    assert.ok(s.events.includes('end session'));
    assert.deepEqual(s.store.finished, []);
    await assert.rejects(
      r.call('GetScriptRun', { handle }, from),
      (thrown) =>
        thrown instanceof ServerRefusal &&
        thrown.serverRefusal === 'state_unavailable',
    );
    // A second end, and one of an entry list no session began, do nothing.
    await r.exporter.endSession(r.entries);
    await r.exporter.endSession([]);
  });
});

describe('a start refused before anything is reserved', () => {
  it('neither a connection the library built nor freshConnection: fresh_connection_unavailable in the exporter words, nothing sent', async () => {
    const s = stand();
    const exporter = new HandlerExporter({
      systemType: 'onprem',
      scriptRuns: { owner: s.owner, tools: admitAll },
    });
    const from = sapConnection('from', 'RUN_USER');
    await assert.rejects(
      entryOf(exporter, 'RunScript').call(
        { connection: from, logger: noopLogger },
        { script: 'return 1' } as never,
      ),
      (thrown) =>
        thrown instanceof ServerRefusal &&
        thrown.serverRefusal === 'fresh_connection_unavailable' &&
        thrown.message === NO_RUN_CONNECTION_SOURCE_WORDS,
    );
    assert.deepEqual(s.events, []);
    assert.deepEqual((from as unknown as { requests: unknown[] }).requests, []);
  });

  it('an abort while the caller is resolved ends the start, nothing reserved', async () => {
    const s = stand();
    const r = served(s);
    const from = sapConnection('from', 'RUN_USER');
    const asked = deferred();
    const held = deferred<never>();
    from.makeAdtRequest = (async () => {
      asked.resolve();
      return held.promise;
    }) as IAbapConnection['makeAdtRequest'];
    const controller = new AbortController();
    const started = runWithRequestSignal(controller.signal, () =>
      r.call('RunScript', { script: 'return 1' }, from),
    );
    const rejected = assert.rejects(started, {
      message: 'The request was cancelled.',
    });
    await asked.promise;
    controller.abort();
    await rejected;
    assert.equal(s.events.includes('reserve'), false);
  });
});

describe('GetScriptRun and StopScript resolve no caller', () => {
  for (const [tool, args] of [
    ['GetScriptRun', { handle: 'T-any' }],
    ['GetScriptRun', {}],
    ['StopScript', { handle: 'T-any' }],
  ] as const) {
    it(`${tool} ${JSON.stringify(args)}: answered under the session's key, nothing sent on the call's connection`, async () => {
      const s = stand();
      const r = served(s);
      const { handle } = await r.start(sapConnection('from', 'RUN_USER'));
      const other = sapConnection('other', 'RUN_USER');
      let sent = 0;
      other.makeAdtRequest = (async () => {
        sent += 1;
        throw new Error('nothing is sent');
      }) as IAbapConnection['makeAdtRequest'];
      await r.call(tool, 'handle' in args ? { handle } : args, other);
      assert.equal(sent, 0);
      if (tool !== 'StopScript') {
        await r.call('StopScript', { handle }, other);
      }
      await until(() => s.store.finished.length === 1);
    });
  }
});
