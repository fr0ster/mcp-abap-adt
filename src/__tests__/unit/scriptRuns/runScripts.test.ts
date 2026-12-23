/**
 * RunScripts' answer (`answerScriptsStarted`): several scripts in one call,
 * outside the session's runs, up to the call's bound at once and the rest in
 * the call's FIFO; the answer in input order once every script ended, one
 * failure keeping the rest; every `script_uri` read first, an unreadable one
 * refusing the call whole with its index; the request's abort, the session's
 * end and the host's shutdown stopping every script of the call, running or
 * queued — before its program is sent included.
 *
 * Runs in the unit suite on the run harness's recording store and fake
 * children; nothing leaves the process. A connection source that never
 * answers keeps its item's cleanup, and so the call, waiting (no timer, by
 * rule): documented in `answerScriptsStarted`, not tested as settling.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { HandlerContext } from '../../../handlers/interfaces';
import type { RunScriptsItem } from '../../../handlers/script_run/handleRunScripts';
import { shutdownRefusalAnswer } from '../../../lib/activeTools';
import {
  FRESH_CONNECTION_UNAVAILABLE_WORDS,
  RESOURCE_STORE_UNAVAILABLE_WORDS,
  type ScriptUriRefusalCode,
  ServerRefusal,
  scriptItemRefusalWords,
  serverRefusalOf,
} from '../../../lib/auth/serverRefusal';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { RequestAbortedError } from '../../../lib/requestSignal';
import {
  answerScriptStarted,
  answerScriptsStarted,
} from '../../../lib/scriptRuns/answers';
import type { CallScope } from '../../../lib/scriptRuns/callRuns';
import {
  type ScriptRunToolsSource,
  scriptRunBatchTools,
  scriptRunTools,
} from '../../../lib/scriptRuns/port';
import {
  deferred,
  type FakeChild,
  memoryResources,
  type Stand,
  type StandOptions,
  stand,
  turns,
  until,
} from './runHarness';

interface BatchOptions extends StandOptions {
  /** How a `script_uri` is read; absent, the port reads none. */
  read?: (uri: string) => Promise<string>;
  /** The source's answers (counted from 1) that refuse. */
  sourceRefuses?: readonly number[];
}

interface Batch {
  s: Stand;
  from: ScriptRunToolsSource;
  context: HandlerContext;
  /** The scopes the call opened. */
  scopes: CallScope[];
  /** How many times a start asked the source. */
  sources(): number;
}

function batch(options: BatchOptions = {}): Batch {
  const s = stand(options);
  let sources = 0;
  const { read } = options;
  const from: ScriptRunToolsSource = {
    owner: s.owner,
    instance: s.instance,
    runs: s.runs,
    source: async () => {
      sources += 1;
      if (options.sourceRefuses?.includes(sources) === true) {
        return { refused: 'fresh_connection_unavailable' };
      }
      return { snapshot: s.snapshot };
    },
    ...(read !== undefined ? { readScript: read } : {}),
  };
  const port = scriptRunBatchTools(from);
  const scopes: CallScope[] = [];
  const context: HandlerContext = {
    ...noConnectionContext(),
    scriptRunBatch: {
      ...port,
      openCall: () => {
        const scope = port.openCall();
        if (!('refused' in scope)) scopes.push(scope);
        return scope;
      },
    },
  };
  return { s, from, context, scopes, sources: () => sources };
}

/** The answer's JSON document. */
function documentOf(answer: { content: Array<{ text: string }> }): unknown {
  const first = answer.content[0];
  assert.ok(first !== undefined);
  return JSON.parse(first.text);
}

/** The program sent to `child`, once it is. */
function scriptOf(child: FakeChild): string | undefined {
  for (const message of child.sent) {
    if (message.type === 'start') return message.script;
  }
  return undefined;
}

function alive(s: Stand): FakeChild[] {
  return s.runner.children.filter(
    (child) => child.exitCode === null && child.signalCode === null,
  );
}

/** Readies the `count` first children and waits for each program sent. */
async function readied(s: Stand, count: number): Promise<FakeChild[]> {
  await until(() => s.runner.children.length >= count);
  const children = s.runner.children.slice(0, count);
  for (const child of children) {
    if (scriptOf(child) === undefined) child.ready();
  }
  await until(() => children.every((child) => scriptOf(child) !== undefined));
  return children;
}

/** The child running `script`. */
function childOf(s: Stand, script: string): FakeChild {
  const child = s.runner.children.find((each) => scriptOf(each) === script);
  assert.ok(child !== undefined, `no child runs ${script}`);
  return child;
}

const items = (...scripts: string[]): RunScriptsItem[] =>
  scripts.map((script) => ({ script }));

/** Whether `promise` settled yet, tracked from now. */
function tracked<T>(promise: Promise<T>): { settled: () => boolean } {
  let settled = false;
  promise.then(
    () => {
      settled = true;
    },
    () => {
      settled = true;
    },
  );
  return { settled: () => settled };
}

describe('RunScripts', () => {
  it('each run is placed by itself: the small one whole, the large one stored', async () => {
    const resources = memoryResources();
    const b = batch({ answerMaxKb: 1, resources });
    const large = {
      summary: { rows: 300 },
      data: Array.from({ length: 300 }, (_, index) => ({ index })),
    };
    const answer = answerScriptsStarted(
      b.context,
      { runs: items('small', 'large', 'nothing') },
      new AbortController().signal,
    );
    await readied(b.s, 3);
    childOf(b.s, 'small').done({ summary: 1, data: [1, 2] });
    childOf(b.s, 'large').done(large);
    childOf(b.s, 'nothing').done();
    const document = documentOf(await answer) as {
      runs: Array<Record<string, unknown>>;
    };
    const [small, placed, nothing] = document.runs;
    assert.deepEqual(small?.result, { summary: 1, data: [1, 2] });
    assert.deepEqual(placed?.result, {
      summary: large.summary,
      data_stored: {
        resources: [
          {
            uri: 'transfer://answer/1',
            holds: 'script / data, items 1 to 300 of 300',
          },
        ],
        bytes: Buffer.byteLength(JSON.stringify(large.data), 'utf8'),
      },
    });
    // A script that returns nothing: no result, nothing stored for it.
    assert.ok(nothing !== undefined);
    assert.equal('result' in nothing, false);
    assert.equal(resources.written.length, 1);
    const written = resources.written[0];
    assert.deepEqual(
      {
        kind: written?.kind,
        scope: written?.scope,
        mime_type: written?.mime_type,
      },
      { kind: 'transfer', scope: 'session', mime_type: 'application/json' },
    );
    assert.deepEqual(JSON.parse(written?.text ?? 'null'), large.data);
  });

  it('a large run without a store in reach: whole, with a warning naming why', async () => {
    const b = batch({ answerMaxKb: 1 });
    const large = Array.from({ length: 300 }, (_, index) => ({ index }));
    const answer = answerScriptsStarted(
      b.context,
      { runs: items('large') },
      new AbortController().signal,
    );
    await readied(b.s, 1);
    childOf(b.s, 'large').done(large);
    const document = documentOf(await answer) as {
      runs: Array<Record<string, unknown>>;
    };
    const run = document.runs[0];
    assert.deepEqual(run?.result, large);
    assert.equal(
      run?.warning,
      `the answer is ${Buffer.byteLength(JSON.stringify(large), 'utf8')} bytes, larger than the threshold of 1024 bytes; storing it was refused (${RESOURCE_STORE_UNAVAILABLE_WORDS}), so it is given whole`,
    );
    assert.deepEqual(Object.keys(run ?? {}).slice(0, 4), [
      'state',
      'started_at',
      'ended_at',
      'result',
    ]);
    assert.equal(Object.keys(run ?? {})[4], 'warning');
  });

  it('scripts run in parallel', async () => {
    const b = batch();
    const answer = answerScriptsStarted(
      b.context,
      { runs: items('return 1', 'return 2', 'return 3') },
      new AbortController().signal,
    );
    // All three running before any is let go (the shared gate is the case).
    const children = await readied(b.s, 3);
    assert.equal(alive(b.s).length, 3);
    for (const [index, child] of children.entries()) child.done(index);
    const done = await answer;
    assert.deepEqual(
      (documentOf(done) as { runs: { state: string }[] }).runs.map(
        (run) => run.state,
      ),
      ['finished', 'finished', 'finished'],
    );
  });

  it('the answer keeps input order', async () => {
    const b = batch();
    const answer = answerScriptsStarted(
      b.context,
      { runs: items('return "a"', 'return "b"', 'return "c"') },
      new AbortController().signal,
    );
    await readied(b.s, 3);
    // Ended in reverse order.
    childOf(b.s, 'return "c"').done('c');
    await turns();
    childOf(b.s, 'return "b"').done('b');
    await turns();
    childOf(b.s, 'return "a"').done('a');
    const document = documentOf(await answer) as {
      runs: Array<Record<string, unknown>>;
    };
    assert.deepEqual(
      document.runs.map((run) => run.result),
      ['a', 'b', 'c'],
    );
    for (const run of document.runs) {
      assert.equal('handle' in run, false);
      assert.equal(run.state, 'finished');
    }
  });

  it('one failure keeps the rest', async () => {
    const b = batch();
    const answer = answerScriptsStarted(
      b.context,
      { runs: items('return 1', 'throw 2', 'return 3') },
      new AbortController().signal,
    );
    await readied(b.s, 3);
    childOf(b.s, 'throw 2').failed('boom');
    await turns();
    assert.equal(alive(b.s).length, 2);
    childOf(b.s, 'return 1').done(1);
    childOf(b.s, 'return 3').done(3);
    const document = documentOf(await answer) as {
      runs: Array<Record<string, unknown>>;
    };
    assert.deepEqual(
      document.runs.map((run) => run.state),
      ['finished', 'failed', 'finished'],
    );
    assert.equal(document.runs[0]?.result, 1);
    assert.equal(document.runs[2]?.result, 3);
  });

  it('the call’s bound queues the rest in order', async () => {
    const b = batch({ scriptRunsParallel: 2 });
    const scripts = ['return 1', 'return 2', 'return 3', 'return 4'];
    const answer = answerScriptsStarted(
      b.context,
      { runs: items(...scripts) },
      new AbortController().signal,
    );
    const started: string[] = [];
    let most = 0;
    for (let ended = 0; ended < scripts.length; ended += 1) {
      const count = Math.min(ended + 2, scripts.length);
      const children = await readied(b.s, count);
      await turns();
      // Never more than the bound forked and alive.
      assert.equal(b.s.runner.children.length, count);
      most = Math.max(most, alive(b.s).length);
      for (const child of children) {
        const script = scriptOf(child);
        if (script !== undefined && !started.includes(script)) {
          started.push(script);
        }
      }
      const child = b.s.runner.children[ended];
      assert.ok(child !== undefined);
      child.done(ended + 1);
    }
    await answer;
    assert.equal(most, 2);
    assert.deepEqual(started, scripts);
  });

  it('a full session still runs a RunScripts, and lists none of it', async () => {
    const b = batch();
    b.s.store.reserve = async () => {
      b.s.events.push('reserve');
      return { refused: 'limit' as const, limit: 0 };
    };
    const answer = answerScriptsStarted(
      b.context,
      { runs: items('return 1', 'return 2') },
      new AbortController().signal,
    );
    const children = await readied(b.s, 2);
    assert.deepEqual(await b.s.owner.list(b.s.runs), []);
    for (const child of children) child.done(1);
    const document = documentOf(await answer) as {
      runs: Array<Record<string, unknown>>;
    };
    assert.deepEqual(
      document.runs.map((run) => run.state),
      ['finished', 'finished'],
    );
    assert.equal(b.s.events.includes('reserve'), false);
    assert.equal(b.s.events.includes('begin'), false);
  });

  it('an unreadable script_uri refuses the whole call with its index', async () => {
    for (const code of [
      'resource_not_available',
      'resource_kind_mismatch',
      'resource_store_unavailable',
    ] satisfies ScriptUriRefusalCode[]) {
      const b = batch({
        read: async (uri) => {
          if (uri === 'uri:good') return 'return 1';
          throw new ServerRefusal(code);
        },
      });
      await assert.rejects(
        answerScriptsStarted(
          b.context,
          {
            runs: [
              { script: 'return 0' },
              { script_uri: 'uri:good' },
              { script_uri: 'uri:bad' },
            ],
          },
          new AbortController().signal,
        ),
        (error: unknown) => {
          const refusal = serverRefusalOf(error);
          assert.equal(refusal?.code, code);
          assert.equal(refusal?.words, scriptItemRefusalWords(2, code));
          assert.ok(refusal?.words.startsWith('runs[2].script_uri: '));
          return true;
        },
      );
      // Nothing started.
      assert.equal(b.s.runner.children.length, 0);
      assert.equal(b.s.events.includes('connection'), false);
      assert.equal(b.scopes[0]?.stopped, false);

      // RunScript's words for the same uri, unchanged.
      const single: HandlerContext = {
        ...noConnectionContext(),
        scriptRuns: scriptRunTools(b.from),
      };
      await assert.rejects(
        answerScriptStarted(single, { script_uri: 'uri:bad' }),
        (error: unknown) => {
          assert.equal(
            serverRefusalOf(error)?.words,
            new ServerRefusal(code).message,
          );
          return true;
        },
      );
    }
  });

  it('a script_uri where no script is read refuses with its index', async () => {
    const b = batch();
    await assert.rejects(
      answerScriptsStarted(
        b.context,
        { runs: [{ script_uri: 'uri:any' }] },
        new AbortController().signal,
      ),
      (error: unknown) => {
        assert.equal(
          serverRefusalOf(error)?.words,
          scriptItemRefusalWords(0, 'resource_not_available'),
        );
        return true;
      },
    );
  });

  it('a failure before start keeps the call joined', async () => {
    const b = batch({ sourceRefuses: [2] });
    const answer = answerScriptsStarted(
      b.context,
      { runs: items('return 1', 'return 2') },
      new AbortController().signal,
    );
    const progress = tracked(answer);
    const [first] = await readied(b.s, 1);
    assert.ok(first !== undefined);
    await turns();
    // Item 2 refused, item 1 still running: the call waits.
    assert.equal(b.s.runner.children.length, 1);
    assert.equal(progress.settled(), false);
    first.done(1);
    const document = documentOf(await answer) as {
      runs: Array<Record<string, unknown>>;
    };
    assert.equal(document.runs[0]?.state, 'finished');
    assert.deepEqual(document.runs[1], {
      state: 'failed',
      error: {
        error: 'fresh_connection_unavailable',
        message: FRESH_CONNECTION_UNAVAILABLE_WORDS,
      },
    });
  });

  describe('an abort stops every script', () => {
    it('running and queued', async () => {
      const b = batch({ scriptRunsParallel: 1 });
      const controller = new AbortController();
      const answer = answerScriptsStarted(
        b.context,
        { runs: items('return 1', 'return 2', 'return 3') },
        controller.signal,
      );
      const rejected = assert.rejects(answer, RequestAbortedError);
      const [running] = await readied(b.s, 1);
      assert.ok(running !== undefined);
      controller.abort();
      await rejected;
      assert.equal(b.scopes[0]?.stopped, true);
      assert.ok(running.kills.length > 0 || running.exitCode !== null);
      // The queued ones never started.
      assert.equal(b.s.runner.children.length, 1);
    });

    it('right after its hold, before the program is sent', async () => {
      const gate = deferred();
      const b = batch({ connectGate: gate.promise });
      const controller = new AbortController();
      const answer = answerScriptsStarted(
        b.context,
        { runs: items('return 1') },
        controller.signal,
      );
      const rejected = assert.rejects(answer, RequestAbortedError);
      // Held: its connection asked for, the source not answered yet.
      await until(() => b.s.events.includes('connection'));
      assert.equal(b.s.owner.heldRuns(), 1);
      controller.abort();
      // The source hands its connection over: the call settles.
      gate.resolve();
      await rejected;
      assert.equal(b.s.runner.children.length, 0);
    });

    it('killAll() while a script_uri read is pending: no script starts', async () => {
      const read = deferred<string>();
      const b = batch({ read: () => read.promise });
      const answer = answerScriptsStarted(
        b.context,
        { runs: [{ script_uri: 'uri:a' }, { script: 'return 2' }] },
        new AbortController().signal,
      );
      await until(() => b.scopes.length === 1);
      await turns();
      b.s.owner.killAll();
      read.resolve('return 1');
      const document = documentOf(await answer);
      assert.deepEqual(document, {
        runs: [
          { state: 'stopped', stopped_by: 'host_shutdown' },
          { state: 'stopped', stopped_by: 'host_shutdown' },
        ],
      });
      assert.equal(b.s.runner.children.length, 0);
      assert.equal(b.s.events.includes('connection'), false);
    });

    it('killAll() before the call opens: refused as shut down, nothing starts', async () => {
      const b = batch();
      b.s.owner.killAll();
      const answer = await answerScriptsStarted(
        b.context,
        { runs: items('return 1') },
        new AbortController().signal,
      );
      assert.deepEqual(answer, shutdownRefusalAnswer());
      assert.equal(b.s.runner.children.length, 0);
    });

    for (const [name, cut] of [
      [
        'cutBy(instance)',
        (s: Stand) => s.owner.cutBy(s.instance, 'session_closed'),
      ],
      [
        'cutSession(key)',
        (s: Stand) => s.owner.cutSession(s.key, 'session_closed'),
      ],
    ] as const) {
      it(`${name} while a script_uri read is pending and no run is held`, async () => {
        const read = deferred<string>();
        const b = batch({ read: () => read.promise });
        const answer = answerScriptsStarted(
          b.context,
          { runs: [{ script_uri: 'uri:a' }] },
          new AbortController().signal,
        );
        await until(() => b.scopes.length === 1);
        await turns();
        assert.equal(b.s.owner.heldRuns(), 0);
        await cut(b.s);
        assert.equal(b.scopes[0]?.stopped, true);
        read.resolve('return 1');
        assert.deepEqual(documentOf(await answer), {
          runs: [{ state: 'stopped', stopped_by: 'session_closed' }],
        });
        assert.equal(b.s.runner.children.length, 0);
      });
    }

    it('the session retired while the scope is open, its cut not reaching the scope: no item asks the source, the scope stopped', async () => {
      const read = deferred<string>();
      const b = batch({ read: () => read.promise });
      const answer = answerScriptsStarted(
        b.context,
        { runs: [{ script_uri: 'uri:a' }, { script: 'return 2' }] },
        new AbortController().signal,
      );
      await until(() => b.scopes.length === 1);
      await turns();
      // The key leaves the registry; no cut is run.
      assert.ok(b.s.keys.retire(b.s.key) !== undefined);
      assert.equal(b.scopes[0]?.stopped, false);
      read.resolve('return 1');
      const document = documentOf(await answer) as {
        runs: Array<{ state?: string; error?: { error?: string } }>;
      };
      assert.equal(b.scopes[0]?.stopped, true);
      assert.equal(b.sources(), 0);
      assert.equal(b.s.runner.children.length, 0);
      assert.equal(document.runs[0]?.state, 'failed');
      assert.equal(document.runs[0]?.error?.error, 'state_unavailable');
      assert.deepEqual(document.runs[1], {
        state: 'stopped',
        stopped_by: 'session_closed',
      });
    });

    it('a session no longer live refuses the call state_unavailable before any scope opens', async () => {
      const b = batch();
      assert.ok(b.s.keys.retire(b.s.key) !== undefined);
      await assert.rejects(
        answerScriptsStarted(
          b.context,
          { runs: items('return 1') },
          new AbortController().signal,
        ),
        (error) => serverRefusalOf(error)?.code === 'state_unavailable',
      );
      assert.equal(b.scopes.length, 0);
      assert.equal(b.sources(), 0);
    });

    it('a request abort stops the call’s scope', async () => {
      const read = deferred<string>();
      const b = batch({ read: () => read.promise });
      const controller = new AbortController();
      const answer = answerScriptsStarted(
        b.context,
        { runs: [{ script_uri: 'uri:a' }] },
        controller.signal,
      );
      const rejected = assert.rejects(answer, RequestAbortedError);
      await until(() => b.scopes.length === 1);
      assert.equal(b.scopes[0]?.stopped, false);
      controller.abort();
      assert.equal(b.scopes[0]?.stopped, true);
      read.resolve('return 1');
      await rejected;
      assert.equal(b.s.runner.children.length, 0);
    });
  });

  it('an unknown throw before start: failed with what return_error answers for it', async () => {
    const b = batch();
    const port = b.context.scriptRunBatch;
    assert.ok(port !== undefined);
    const context: HandlerContext = {
      ...b.context,
      scriptRunBatch: {
        ...port,
        startInCall: async (scope, script, args) => {
          if (script === 'return 2') throw new Error('boom');
          return port.startInCall(scope, script, args);
        },
      },
    };
    const answer = answerScriptsStarted(
      context,
      { runs: items('return 1', 'return 2') },
      new AbortController().signal,
    );
    const [first] = await readied(b.s, 1);
    assert.ok(first !== undefined);
    first.done(1);
    const text = (await answer).content[0]?.text ?? '';
    assert.deepEqual((JSON.parse(text) as { runs: unknown[] }).runs[1], {
      state: 'failed',
      error: { message: 'boom' },
    });
    assert.equal(text.includes('the run did not start'), false);
  });

  it('a run whose ended() rejects keeps the call joined: the others run on, the scope open', async () => {
    const b = batch();
    const port = b.context.scriptRunBatch;
    assert.ok(port !== undefined);
    const context: HandlerContext = {
      ...b.context,
      scriptRunBatch: {
        ...port,
        startInCall: async (scope, script, args) => {
          if (script !== 'return 2')
            return port.startInCall(scope, script, args);
          return {
            handle: 'lost',
            state: 'running',
            started_at: '2026-01-01T00:00:00.000Z',
            ended: () => Promise.reject(new Error('lost')),
            stop: () => undefined,
          };
        },
      },
    };
    const answer = answerScriptsStarted(
      context,
      { runs: items('return 1', 'return 2') },
      new AbortController().signal,
    );
    const progress = tracked(answer);
    const [first] = await readied(b.s, 1);
    assert.ok(first !== undefined);
    await turns();
    // Item 2's end rejected; item 1 still runs: the call waits, its scope open.
    assert.equal(progress.settled(), false);
    assert.equal(b.scopes[0]?.stopped, false);
    assert.equal(alive(b.s).length, 1);
    first.done(1);
    const document = documentOf(await answer) as {
      runs: Array<Record<string, unknown>>;
    };
    assert.equal(document.runs[0]?.state, 'finished');
    assert.deepEqual(document.runs[1], {
      state: 'failed',
      error: { message: 'lost' },
    });
  });

  it('a context without the batch port refuses as RunScript does without its port', async () => {
    await assert.rejects(
      answerScriptsStarted(
        noConnectionContext(),
        { runs: items('return 1') },
        new AbortController().signal,
      ),
      (error: unknown) => {
        assert.equal(serverRefusalOf(error)?.code, 'script_runs_unavailable');
        return true;
      },
    );
  });
});
