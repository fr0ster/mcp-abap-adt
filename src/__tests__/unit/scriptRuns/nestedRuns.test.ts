/**
 * A script runs scripts (spec "A script runs scripts"): `RunScript`
 * (`HandlerScript` `run`) called by a run's own script starts its sub-run, up
 * to the owner's nesting depth — counted from the run the model started —;
 * a call beyond it is refused itself (`script_nesting_depth`, the depth
 * named), before a script is read or anything reserved. `RunScripts`
 * is the model's alone (the owner's decision; compact's `run` of
 * several runs them one after another as sub-runs): a script that calls
 * it is refused as excluded, and runs its sub-runs side
 * by side itself, on several of its sessions.
 * `RunScript` in a script waits and answers without a handle; `wait: false`
 * is refused. A sub-run sees what its parent sees (the same snapshot). A
 * parent's stop — the model's, the session's end, a call's cancellation —
 * stops its whole tree, a start still pending included, and joins every
 * descendant before its own logoff.
 *
 * Runs in the unit suite on the run harness's recording store and fake
 * children; nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as z from 'zod';
import type { SiteTool } from '../../../embeddable/admission/admitAndExecute';
import {
  ServerRefusal,
  scriptNestingDepthWords,
} from '../../../lib/auth/serverRefusal';
import { compactScriptEntries } from '../../../lib/compact/scriptRuns/group';
import { scriptRunEntries } from '../../../lib/handlers/groups/ScriptRunHandlersGroup';
import {
  defineTool,
  type HandlerEntry,
} from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { RequestAbortedError } from '../../../lib/requestSignal';
import { READ_RESOURCE } from '../../../lib/resources/group';
import type { ResourceTools } from '../../../lib/resources/port';
import {
  answerScriptsStarted,
  WAIT_FALSE_IN_SCRIPT_WORDS,
} from '../../../lib/scriptRuns/answers';
import {
  detachedContext,
  type ScriptRunSnapshot,
} from '../../../lib/scriptRuns/dispatcher';
import { scriptExcludedWords } from '../../../lib/scriptRuns/exclusions';
import {
  type NestedRunPorts,
  scriptRunBatchTools,
} from '../../../lib/scriptRuns/port';
import type { StartAnswer } from '../../../lib/scriptRuns/start';
import {
  deferred,
  type FakeChild,
  memoryResources,
  type Stand,
  type StandOptions,
  settledWithin,
  siteTool,
  stand,
  turns,
  until,
} from './runHarness';

/** A stand whose snapshot serves the script-run tools beside the test tools. */
function nesting(options: StandOptions = {}): Stand {
  return stand({
    ...options,
    entries: [
      ...scriptRunEntries('all'),
      ...compactScriptEntries('all'),
      ...(options.entries ?? []),
    ],
  });
}

/** The program sent to `child`, once it is. */
function scriptOf(child: FakeChild): string | undefined {
  for (const message of child.sent) {
    if (message.type === 'start') return message.script;
  }
  return undefined;
}

/** The child at `index`, readied, its program sent. */
async function running(s: Stand, index: number): Promise<FakeChild> {
  await until(() => s.runner.children.length > index);
  const child = s.runner.children[index];
  assert.ok(child !== undefined);
  if (scriptOf(child) === undefined) child.ready();
  await until(() => scriptOf(child) !== undefined);
  return child;
}

/** Starts the model's run (the top of a tree): its start's answer and its child. */
async function top(
  s: Stand,
  snapshot: ScriptRunSnapshot = s.snapshot,
): Promise<{ started: StartAnswer; child: FakeChild; cancel: () => void }> {
  const at = s.runner.children.length;
  // The waiting call's own signal: its abort is the call's cancellation.
  const call = new AbortController();
  const pending = s.owner.start({
    ...s.input('top'),
    snapshot,
    cancel: call.signal,
  });
  const child = await running(s, at);
  const started = await pending;
  assert.ok(!('refused' in started));
  assert.equal(started.state, 'running');
  return { started, child, cancel: () => call.abort() };
}

interface Answer {
  readonly isError: boolean;
  readonly payload: unknown;
}

/** The answer `child` got to its call `id`, its JSON document read. */
async function answerTo(child: FakeChild, id: number): Promise<Answer> {
  let found: Answer | undefined;
  await until(() => {
    for (const message of child.sent) {
      if (message.type === 'answer' && message.id === id) {
        const text = message.result.content[0]?.text ?? 'null';
        found = {
          isError: message.result.isError === true,
          payload: documentOrText(text),
        };
        return true;
      }
    }
    return false;
  });
  assert.ok(found !== undefined);
  return found;
}

/** A tool's JSON document, or its plain words. */
function documentOrText(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * The arguments of one run for `tool`: `RunScript`'s as given, compact's
 * `HandlerScript` `run` with them as a list of one.
 */
function runArgs(
  tool: 'RunScript' | 'HandlerScript',
  args: Record<string, unknown>,
): Record<string, unknown> {
  if (tool === 'RunScript') return args;
  const { wait, ...item } = args;
  return {
    action: 'run',
    runs: [item],
    ...(wait !== undefined ? { wait } : {}),
  };
}

/** The one run's document of an answer: `RunScript`'s, or the first of compact's list. */
function runOf(payload: unknown): Record<string, unknown> {
  assert.ok(typeof payload === 'object' && payload !== null);
  const runs: unknown = Reflect.get(payload, 'runs');
  const run: unknown = Array.isArray(runs) ? runs[0] : payload;
  assert.ok(typeof run === 'object' && run !== null, JSON.stringify(payload));
  return Object.fromEntries(Object.entries(run));
}

const nestingRefusal = (depth: number) => ({
  error: 'script_nesting_depth',
  message: scriptNestingDepthWords(depth),
});

/** The index of `event` in the stand's events; fails when it is absent. */
function at(s: Stand, event: string): number {
  const index = s.events.indexOf(event);
  assert.ok(index >= 0, `${event} is among ${s.events.join(', ')}`);
  return index;
}

describe('the nesting depth, counted from the run the model started', () => {
  it('the words name the depth in effect', () => {
    assert.equal(
      scriptNestingDepthWords(0),
      'a script starts no script here: the script nesting depth in effect is 0; nothing was started',
    );
    assert.equal(
      scriptNestingDepthWords(1),
      'a script may start scripts down to 1 level below the run the model started (the script nesting depth in effect is 1), and this call would start one below that; nothing was started',
    );
    assert.equal(
      scriptNestingDepthWords(2),
      'a script may start scripts down to 2 levels below the run the model started (the script nesting depth in effect is 2), and this call would start one below that; nothing was started',
    );
    assert.equal(
      new ServerRefusal('script_nesting_depth', scriptNestingDepthWords(3))
        .message,
      scriptNestingDepthWords(3),
    );
  });

  for (const tool of ['RunScript', 'HandlerScript'] as const) {
    it(`depth 0: a script's ${tool} is refused as the call itself, nothing started`, async () => {
      const s = nesting({ scriptNestingDepth: 0 });
      const { child } = await top(s);
      child.call(1, tool, runArgs(tool, { script: 'sub' }));
      const answer = await answerTo(child, 1);
      assert.equal(answer.isError, true);
      assert.deepEqual(answer.payload, nestingRefusal(0));
      assert.equal(s.runner.children.length, 1);
      assert.equal(s.events.filter((event) => event === 'fork').length, 1);
      child.done();
    });
  }

  it('depth 3 (the default): a script that starts itself runs three levels down, and its fourth start is refused naming 3', async () => {
    const s = nesting({});
    assert.equal(s.owner.scriptNestingDepth, 3);
    const { started, child } = await top(s);
    assert.equal(scriptOf(child), 'top');
    // Each level starts the same script again, by either name.
    child.call(1, 'RunScript', { script: 'top' });
    const one = await running(s, 1);
    one.call(1, 'HandlerScript', runArgs('HandlerScript', { script: 'top' }));
    const two = await running(s, 2);
    two.call(1, 'RunScript', { script: 'top' });
    const three = await running(s, 3);
    assert.deepEqual([one, two, three].map(scriptOf), ['top', 'top', 'top']);
    three.call(1, 'RunScript', { script: 'top' });
    const refused = await answerTo(three, 1);
    assert.equal(refused.isError, true);
    assert.deepEqual(refused.payload, nestingRefusal(3));
    three.call(2, 'HandlerScript', runArgs('HandlerScript', { script: 'top' }));
    assert.deepEqual((await answerTo(three, 2)).payload, nestingRefusal(3));
    assert.equal(s.runner.children.length, 4);
    three.done('3');
    assert.equal(runOf((await answerTo(two, 1)).payload).result, '3');
    two.done('2');
    assert.equal(runOf((await answerTo(one, 1)).payload).result, '2');
    one.done('1');
    assert.equal(runOf((await answerTo(child, 1)).payload).result, '1');
    child.done();
    assert.equal((await started.ended()).state, 'finished');
  });

  it('depth 1: the model’s run starts scripts, and those start none', async () => {
    const s = nesting({ parallelCalls: 4, scriptNestingDepth: 1 });
    assert.equal(s.owner.scriptNestingDepth, 1);
    const { started, child } = await top(s);
    child.call(1, 'RunScript', { script: 'one' });
    const one = await running(s, 1);
    assert.equal(scriptOf(one), 'one');
    // The sub-run is one level down: its own start is beyond the depth,
    // by either name.
    one.call(1, 'RunScript', { script: 'deep' });
    const refused = await answerTo(one, 1);
    assert.equal(refused.isError, true);
    assert.deepEqual(refused.payload, nestingRefusal(1));
    one.call(2, 'HandlerScript', runArgs('HandlerScript', { script: 'deep' }));
    assert.deepEqual((await answerTo(one, 2)).payload, nestingRefusal(1));
    assert.equal(s.runner.children.length, 2);
    one.done(5);
    const answered = await answerTo(child, 1);
    assert.equal(answered.isError, false);
    // The same run starts more — the depth is the level, not a count —,
    // side by side on two of its sessions.
    child.call(2, 'RunScript', { script: 'two' }, [], 0);
    child.call(3, 'RunScript', { script: 'three' }, [], 1);
    const two = await running(s, 2);
    const three = await running(s, 3);
    // Both run at once: neither has ended.
    assert.equal(two.exitCode, null);
    assert.equal(three.exitCode, null);
    three.done('3');
    two.done('2');
    assert.equal(runOf((await answerTo(child, 2)).payload).result, '2');
    assert.equal(runOf((await answerTo(child, 3)).payload).result, '3');
    child.done();
    assert.equal((await started.ended()).state, 'finished');
  });

  it('depth 2: RunScript → RunScript runs, a third level is refused naming 2', async () => {
    const s = nesting({ scriptNestingDepth: 2 });
    const { started, child } = await top(s);
    child.call(1, 'RunScript', { script: 'one' });
    const one = await running(s, 1);
    one.call(1, 'HandlerScript', runArgs('HandlerScript', { script: 'two' }));
    const two = await running(s, 2);
    assert.equal(scriptOf(two), 'two');
    two.call(1, 'RunScript', { script: 'three' });
    const refused = await answerTo(two, 1);
    assert.equal(refused.isError, true);
    assert.deepEqual(refused.payload, nestingRefusal(2));
    two.call(2, 'HandlerScript', runArgs('HandlerScript', { script: 'three' }));
    assert.deepEqual((await answerTo(two, 2)).payload, nestingRefusal(2));
    assert.equal(s.runner.children.length, 3);
    two.done('deep');
    assert.equal(runOf((await answerTo(one, 1)).payload).result, 'deep');
    one.done('middle');
    assert.equal(runOf((await answerTo(child, 1)).payload).result, 'middle');
    child.done();
    assert.equal((await started.ended()).state, 'finished');
  });

  for (const tool of ['RunScripts'] as const) {
    it(`a script's ${tool} is refused as excluded, at any depth: several runs in one call are the model's`, async () => {
      for (const depth of [0, 1, 2]) {
        const s = nesting({ scriptNestingDepth: depth });
        const { child } = await top(s);
        child.call(1, tool, { runs: [{ script: 'sub' }] });
        const answer = await answerTo(child, 1);
        assert.equal(answer.isError, true);
        assert.equal(answer.payload, scriptExcludedWords(tool));
        assert.equal(s.runner.children.length, 1);
        child.done();
      }
    });
  }
});

describe("a script's RunScript", () => {
  it('answers once the sub-run ended, without a handle, and takes no place of the session’s runs', async () => {
    const s = nesting();
    const { started, child } = await top(s);
    const reserved = s.events.filter((event) => event === 'reserve').length;
    child.call(1, 'RunScript', { script: 'sub', args: { n: 2 } });
    const sub = await running(s, 1);
    const sent = sub.sent.find((message) => message.type === 'start');
    assert.deepEqual(sent?.type === 'start' ? sent.args : undefined, { n: 2 });
    // Not answered while the sub-run runs.
    await turns();
    assert.equal(
      child.sent.some((message) => message.type === 'answer'),
      false,
    );
    // Outside the session's runs: the store was asked for no place, and the
    // session lists the model's run alone.
    assert.equal(
      s.events.filter((event) => event === 'reserve').length,
      reserved,
    );
    assert.deepEqual(
      (await s.owner.list(s.runs)).map((run) => run.handle),
      [started.handle],
    );
    sub.call(1, 'Echo', { text: 'hi' });
    await answerTo(sub, 1);
    sub.done({ ok: true }, ['line']);
    const answer = await answerTo(child, 1);
    assert.equal(answer.isError, false);
    const document = answer.payload as Record<string, unknown>;
    assert.equal('handle' in document, false);
    assert.deepEqual(Object.keys(document), [
      'state',
      'started_at',
      'ended_at',
      'result',
      'calls',
      'log',
    ]);
    assert.equal(document.state, 'finished');
    assert.deepEqual(document.result, { ok: true });
    assert.equal(document.calls, 1);
    assert.deepEqual(document.log, ['line']);
    child.done();
    await started.ended();
    assert.equal(s.owner.heldRuns(), 0);
  });

  for (const tool of ['RunScript', 'HandlerScript'] as const) {
    it(`${tool}: a sub-run's large answer reaches its caller whole, nothing stored; the top run's is placed`, async () => {
      const resources = memoryResources();
      const s = nesting({ answerMaxKb: 1, resources });
      const { started, child } = await top(s);
      child.call(1, tool, runArgs(tool, { script: 'sub' }));
      const sub = await running(s, 1);
      const inner = {
        summary: { rows: 300 },
        data: Array.from({ length: 300 }, (_, index) => ({ index })),
      };
      sub.done(inner);
      const answer = await answerTo(child, 1);
      assert.equal(answer.isError, false);
      const document = runOf(answer.payload);
      assert.deepEqual(document.result, inner);
      assert.equal('warning' in document, false);
      assert.equal(resources.written.length, 0);
      child.done(inner);
      const ended = await started.ended();
      assert.equal(resources.written.length, 1);
      assert.deepEqual(ended.result, {
        summary: inner.summary,
        data_stored: {
          resources: [
            {
              uri: 'transfer://answer/1',
              holds: 'script / data, items 1 to 300 of 300',
            },
          ],
          bytes: Buffer.byteLength(JSON.stringify(inner.data), 'utf8'),
        },
      });
    });
  }

  it('wait: false is refused before a saved script is read or anything is reserved', async () => {
    const s = nesting();
    let reads = 0;
    const snapshot: ScriptRunSnapshot = {
      ...s.snapshot,
      tools: new Map([...s.snapshot.tools, readResourceTool()]),
      resources: () => ({
        ...noResources,
        read: async () => {
          reads += 1;
          return savedScript('saved');
        },
      }),
    };
    const { child } = await top(s, snapshot);
    for (const [id, tool] of [
      [1, 'RunScript'],
      [2, 'HandlerScript'],
    ] as const) {
      child.call(
        id,
        tool,
        runArgs(tool, { script_uri: 'mem://saved', wait: false }),
      );
      const answer = await answerTo(child, id);
      assert.equal(answer.isError, true);
      assert.equal(answer.payload, WAIT_FALSE_IN_SCRIPT_WORDS);
    }
    assert.equal(
      WAIT_FALSE_IN_SCRIPT_WORDS,
      "wait: false cannot be given in a script's call: a script's sub-run never outlives the script, so the call answers once the sub-run ended; nothing was started",
    );
    assert.equal(reads, 0);
    assert.equal(s.runner.children.length, 1);
    assert.equal(s.events.filter((event) => event === 'fork').length, 1);
    child.done();
  });

  it('an inline sub-script runs on a host without a resource store', async () => {
    const s = nesting();
    assert.equal(s.snapshot.resources, undefined);
    const { child } = await top(s);
    child.call(1, 'RunScript', { script: 'inline' });
    const sub = await running(s, 1);
    assert.equal(scriptOf(sub), 'inline');
    sub.done(1);
    assert.equal(
      ((await answerTo(child, 1)).payload as { state: string }).state,
      'finished',
    );
    // A saved one has nothing to be read from.
    child.call(2, 'RunScript', { script_uri: 'mem://saved' });
    assert.deepEqual((await answerTo(child, 2)).payload, {
      error: 'resource_not_available',
      message: 'no resource is available to you at this URI',
    });
    child.done();
  });

  it('a saved sub-script is read where the run’s tools hold ReadResource, and only there', async () => {
    const s = nesting();
    const reads: string[] = [];
    const resources = (): ResourceTools => ({
      ...noResources,
      read: async (uri) => {
        reads.push(uri);
        return savedScript(`saved ${uri}`);
      },
    });
    const reading: ScriptRunSnapshot = {
      ...s.snapshot,
      tools: new Map([...s.snapshot.tools, readResourceTool()]),
      resources,
    };
    const { child } = await top(s, reading);
    child.call(1, 'RunScript', { script_uri: 'mem://a' });
    const sub = await running(s, 1);
    assert.equal(scriptOf(sub), 'saved mem://a');
    sub.done();
    await answerTo(child, 1);
    child.call(
      2,
      'HandlerScript',
      runArgs('HandlerScript', { script_uri: 'mem://b' }),
    );
    const item = await running(s, 2);
    assert.equal(scriptOf(item), 'saved mem://b');
    item.done();
    await answerTo(child, 2);
    child.done();
    assert.deepEqual(reads, ['mem://a', 'mem://b']);

    // The script view serves no reading: the store is not asked.
    const blind: ScriptRunSnapshot = { ...s.snapshot, resources };
    const other = await top(s, blind);
    other.child.call(1, 'RunScript', { script_uri: 'mem://c' });
    const refused = await answerTo(other.child, 1);
    assert.equal(refused.isError, true);
    assert.deepEqual(
      (refused.payload as { error: string }).error,
      'resource_not_available',
    );
    assert.deepEqual(reads, ['mem://a', 'mem://b']);
    other.child.done();
  });

  it('a sub-run sees its parent’s tools: one the snapshot does not hold is refused in the sub-run too', async () => {
    const s = nesting({ entries: [extraTool('OnlyHere')] });
    const withTool = await top(s);
    withTool.child.call(1, 'RunScript', { script: 'sub' });
    const sub = await running(s, 1);
    sub.call(1, 'OnlyHere', {});
    assert.equal((await answerTo(sub, 1)).isError, false);
    sub.done();
    await answerTo(withTool.child, 1);
    withTool.child.done();

    // The same server, a run whose script view lacks the tool.
    const tools = new Map(s.snapshot.tools);
    tools.delete('OnlyHere');
    const without = await top(s, { ...s.snapshot, tools });
    without.child.call(1, 'RunScript', { script: 'sub' });
    const narrowed = await running(s, 3);
    narrowed.call(1, 'OnlyHere', {});
    const refused = await answerTo(narrowed, 1);
    assert.equal(refused.isError, true);
    narrowed.done();
    await answerTo(without.child, 1);
    without.child.done();
  });
});

describe('a parent’s stop stops its tree and joins it', () => {
  /**
   * A tree three levels deep: the top's `RunScript` runs `one`, whose
   * `HandlerScript` `run` runs `two`. Each child's kill is confirmed a few
   * turns later, the deepest's last: a parent that did not join would log
   * off first.
   */
  async function tree(s: Stand, start: () => Promise<FakeChild>) {
    const child = await start();
    child.call(1, 'RunScript', { script: 'one' });
    const one = await running(s, 1);
    one.call(1, 'HandlerScript', runArgs('HandlerScript', { script: 'two' }));
    const two = await running(s, 2);
    two.call(1, 'Echo', { text: 'deep' });
    await answerTo(two, 1);
    for (const each of [child, one, two]) each.windowsKill = true;
    return { child, one, two };
  }

  /** Every run's own connection logged off deepest first: `two`'s, `one`'s, the top's. */
  function assertJoined(s: Stand) {
    assert.equal(s.opened.length, 3);
    const [topLogoff, oneLogoff, twoLogoff] = [1, 2, 3].map((n) =>
      at(s, `logoff main${n}`),
    );
    assert.ok(twoLogoff !== undefined && oneLogoff !== undefined);
    assert.ok(topLogoff !== undefined);
    assert.ok(twoLogoff < oneLogoff, s.events.join(', '));
    assert.ok(oneLogoff < topLogoff, s.events.join(', '));
  }

  it('the session’s end stops every level, deepest joined first', async () => {
    const s = nesting({ scriptNestingDepth: 2 });
    let started: StartAnswer | undefined;
    const { child, one, two } = await tree(s, async () => {
      const made = await top(s);
      started = made.started;
      return made.child;
    });
    await s.owner.cutSession(s.key, 'session_closed');
    for (const each of [child, one, two]) {
      assert.deepEqual(each.kills, ['SIGKILL']);
    }
    assertJoined(s);
    const answer = await started?.ended();
    assert.equal(answer?.state, 'stopped');
    assert.equal(answer?.stopped_by, 'session_closed');
    assert.equal(s.owner.heldRuns(), 0);
    assert.equal(s.owner.liveChildren(), 0);
  });

  it('the model’s stop of the top run stops every level, deepest joined first', async () => {
    const s = nesting({ scriptNestingDepth: 2 });
    let started: StartAnswer | undefined;
    const { child, one, two } = await tree(s, async () => {
      const made = await top(s);
      started = made.started;
      return made.child;
    });
    assert.ok(started !== undefined);
    const stopped = await s.owner.stop(started.handle, s.runs, 'stop');
    assert.deepEqual(stopped, { handle: started.handle, state: 'stopped' });
    for (const each of [child, one, two]) {
      assert.deepEqual(each.kills, ['SIGKILL']);
    }
    assertJoined(s);
    assert.equal(s.owner.heldRuns(), 0);
  });

  it('a cancelled RunScripts call stops its scripts’ trees, deepest joined first', async () => {
    const s = nesting({ scriptNestingDepth: 2 });
    const port = scriptRunBatchTools({
      owner: s.owner,
      instance: s.instance,
      runs: s.runs,
      source: async () => ({ snapshot: s.snapshot }),
    });
    const cancel = new AbortController();
    let call: Promise<unknown> | undefined;
    const { child, one, two } = await tree(s, async () => {
      call = answerScriptsStarted(
        { ...noConnectionContext(), scriptRunBatch: port },
        { runs: [{ script: 'top' }] },
        cancel.signal,
      );
      return running(s, 0);
    });
    assert.ok(call !== undefined);
    const rejected = assert.rejects(call);
    cancel.abort();
    await rejected;
    for (const each of [child, one, two]) {
      assert.deepEqual(each.kills, ['SIGKILL']);
    }
    assertJoined(s);
    assert.equal(s.owner.heldRuns(), 0);
    assert.equal(s.owner.liveChildren(), 0);
  });

  it('a sub-run’s stop reaches the levels below it in the same tick, the deepest first', async () => {
    const s = nesting({ scriptNestingDepth: 2 });
    let started: StartAnswer | undefined;
    let cancel: (() => void) | undefined;
    const { child, one, two } = await tree(s, async () => {
      const made = await top(s);
      started = made.started;
      cancel = made.cancel;
      return made.child;
    });
    const kills: string[] = [];
    for (const [name, each] of [
      ['top', child],
      ['one', one],
      ['two', two],
    ] as const) {
      const kill = each.kill.bind(each);
      each.kill = (signal) => {
        kills.push(name);
        return kill(signal);
      };
    }
    cancel?.();
    // Synchronous: no turn of the event loop between the stop and the kills.
    assert.deepEqual(kills, ['two', 'one', 'top']);
    await started?.ended();
  });

  it('a parent that failed while its process is alive kills it at once, not after its sub-run ended', async () => {
    const s = nesting();
    const { started, child } = await top(s);
    child.call(1, 'RunScript', { script: 'a' });
    const a = await running(s, 1);
    // The sub-run's process outlives its kill until the case ends it.
    a.kill = (signal) => {
      a.kills.push(signal);
      return true;
    };
    // The parent's runner says something it may not: the run failed, its
    // process still running the script.
    child.say({ type: 'no such message' });
    assert.deepEqual(child.kills, ['SIGKILL']);
    await turns();
    assert.equal(s.events.includes('logoff main1'), false);
    a.exit(null, 'SIGKILL');
    const answer = await started.ended();
    assert.equal(answer.state, 'failed');
    assert.equal(answer.cleanup_failures, undefined);
    assert.deepEqual(child.kills, ['SIGKILL']);
  });

  it('a parent that failed stops its sub-runs (stopped_by stop) and joins them', async () => {
    const s = nesting({ parallelCalls: 4 });
    const { started, child } = await top(s);
    child.call(1, 'RunScript', { script: 'a' }, [], 0);
    child.call(2, 'RunScript', { script: 'b' }, [], 1);
    const a = await running(s, 1);
    const b = await running(s, 2);
    a.windowsKill = true;
    b.windowsKill = true;
    // The parent's process dies.
    child.exit(1);
    const answer = await started.ended();
    assert.equal(answer.state, 'failed');
    assert.deepEqual(a.kills, ['SIGKILL']);
    assert.deepEqual(b.kills, ['SIGKILL']);
    assert.ok(at(s, 'logoff main2') < at(s, 'logoff main1'));
    assert.ok(at(s, 'logoff main3') < at(s, 'logoff main1'));
    assert.equal(s.owner.heldRuns(), 0);
  });
});

describe('a sub-run’s start pending when its parent stops', () => {
  it('its script still being read: it never starts', async () => {
    const s = nesting();
    const read = deferred<void>();
    const snapshot: ScriptRunSnapshot = {
      ...s.snapshot,
      tools: new Map([...s.snapshot.tools, readResourceTool()]),
      resources: () => ({
        ...noResources,
        read: async () => {
          await read.promise;
          return savedScript('late');
        },
      }),
    };
    const { started, child, cancel } = await top(s, snapshot);
    child.call(1, 'RunScript', { script_uri: 'mem://late' });
    await turns();
    assert.equal(s.runner.children.length, 1);
    const ended = started.ended();
    cancel();
    // The parent ends without waiting for the store.
    assert.equal((await ended).state, 'stopped');
    read.resolve();
    await turns();
    assert.equal(s.runner.children.length, 1);
    assert.deepEqual(
      s.events.filter((event) => event === 'connection'),
      ['connection'],
    );
    assert.equal(s.owner.heldRuns(), 0);
  });

  it('its connection still opening: stopped with the parent, never forked, joined before the parent’s logoff', async () => {
    const opening = deferred<void>();
    const s = nesting({ openHeld: { at: 2, gate: opening.promise } });
    const { started, child, cancel } = await top(s);
    child.call(1, 'RunScript', { script: 'sub' });
    await until(
      () => s.events.filter((event) => event === 'connection').length === 2,
    );
    assert.equal(s.runner.children.length, 1);
    let parentEnded = false;
    const ended = started.ended().then((answer) => {
      parentEnded = true;
      return answer;
    });
    cancel();
    await turns();
    // The parent waits for its sub-run's own end: nothing of the parent is
    // logged off while the sub-run's start is still settling.
    assert.equal(parentEnded, false);
    assert.equal(s.events.includes('logoff main1'), false);
    opening.resolve();
    assert.equal((await ended).state, 'stopped');
    // The sub-run never ran: no second child, its connection ended on arrival.
    assert.equal(s.runner.children.length, 1);
    assert.ok(at(s, 'logoff main2') < at(s, 'logoff main1'));
    assert.equal(s.owner.heldRuns(), 0);
  });

  it('its session ended, its cut not yet come: a nested start is refused, nothing started', async () => {
    const s = nesting();
    const { started, child } = await top(s);
    // The key is retired first, the session's runs cut after.
    assert.ok(s.keys.retire(s.key) !== undefined);
    for (const [id, tool] of [
      [1, 'RunScript'],
      [2, 'HandlerScript'],
    ] as const) {
      child.call(id, tool, runArgs(tool, { script: 'sub' }));
      const refused = await answerTo(child, id);
      assert.equal(refused.isError, true, tool);
      assert.equal(
        (refused.payload as { error: string }).error,
        'state_unavailable',
        tool,
      );
    }
    assert.equal(s.runner.children.length, 1);
    await s.owner.cutSession(s.key, 'session_closed');
    assert.equal((await started.ended()).stopped_by, 'session_closed');
  });

  it('a parent that admits no sub-run any more starts none', async () => {
    const gate = deferred<void>();
    const held: HandlerEntry = defineTool(
      {
        name: 'Held',
        description: 'held until the case releases it',
        inputSchema: z.object({}),
      },
      async () => {
        await gate.promise;
        return { content: [{ type: 'text' as const, text: 'held' }] };
      },
    );
    const s = nesting({ entries: [held] });
    const { started, child, cancel } = await top(s);
    // Session 0 is taken by `Held`; the RunScript behind it waits its turn.
    child.call(1, 'Held', {});
    child.call(2, 'RunScript', { script: 'sub' });
    await turns();
    cancel();
    gate.resolve();
    assert.equal((await started.ended()).state, 'stopped');
    await turns();
    assert.equal(s.runner.children.length, 1);
    assert.deepEqual(
      s.events.filter((event) => event === 'connection'),
      ['connection'],
    );
  });
});

describe("a run's ports once it admits no sub-run", () => {
  it('a stopped run adopts no nested call: its port ends the call, no scope left open', async () => {
    const s = nesting();
    let ports: NestedRunPorts | undefined;
    const call = new AbortController();
    const pending = s.owner.start({
      instance: s.instance,
      runs: s.runs,
      script: 'top',
      cancel: call.signal,
      context: (run, parallelCalls, nested) => {
        ports = nested;
        return detachedContext(
          s.snapshot,
          run,
          parallelCalls,
          undefined,
          nested,
        ).context;
      },
    });
    await running(s, 0);
    const started = await pending;
    assert.ok(!('refused' in started));
    assert.ok(ports !== undefined);
    const port = ports().scriptRunBatch;
    assert.equal(port.inScript, true);
    // While the run runs, a call opens a scope the run's stop stops.
    const scope = port.openCall();
    assert.ok(!('refused' in scope));
    call.abort();
    assert.equal(scope.stopped, true);
    // From its stop on, nothing is adopted.
    assert.throws(() => port.openCall(), RequestAbortedError);
    // The run waits for the call it adopted, and for that one alone.
    let ended = false;
    void started.ended().then(() => {
      ended = true;
    });
    await turns();
    assert.equal(ended, false);
    scope.close();
    assert.equal((await started.ended()).state, 'stopped');
  });
});

describe('the owner’s own shutdown (killAll alone)', () => {
  it('a start whose reservation was pending never starts: stopped host_shutdown, nothing opened', async () => {
    const s = nesting();
    const reservation = deferred<void>();
    s.store.reserveGate = reservation.promise;
    const pending = s.owner.start(s.input());
    await until(() => s.events.includes('reserve'));
    s.owner.killAll();
    reservation.resolve();
    // Bounded: a start that went on would wait for its child's `ready`.
    const started = await settledWithin(pending);
    assert.ok(!('refused' in started));
    assert.equal(started.state, 'stopped');
    const answer = await settledWithin(started.ended());
    assert.equal(answer.stopped_by, 'host_shutdown');
    assert.equal(s.events.includes('connection'), false);
    assert.equal(s.events.includes('fork'), false);
    assert.equal(s.runner.children.length, 0);
  });

  it('a start after it is refused, nothing reserved', async () => {
    const s = nesting();
    s.owner.killAll();
    assert.deepEqual(await s.owner.start(s.input()), { refused: 'shutdown' });
    assert.equal(s.events.includes('reserve'), false);
  });

  it('joined() waits for a reservation still under way, then for its run', async () => {
    const s = nesting();
    const reservation = deferred<void>();
    s.store.reserveGate = reservation.promise;
    const pending = s.owner.start(s.input());
    await until(() => s.events.includes('reserve'));
    s.owner.killAll();
    let joined = false;
    const joining = s.owner.joined().then(() => {
      joined = true;
    });
    await turns();
    assert.equal(joined, false);
    reservation.resolve();
    await settledWithin(joining);
    // Joined through its record: the run was held, stopped and recorded.
    assert.ok(s.events.includes('finish stopped'), s.events.join(', '));
    const started = await pending;
    assert.ok(!('refused' in started));
    assert.equal(started.state, 'stopped');
  });

  it('stops a whole tree, and joined() resolves once every level ended', async () => {
    const s = nesting({ scriptNestingDepth: 2 });
    const { started, child } = await top(s);
    child.call(1, 'RunScript', { script: 'one' });
    const one = await running(s, 1);
    one.call(1, 'RunScript', { script: 'two' });
    const two = await running(s, 2);
    for (const each of [child, one, two]) each.windowsKill = true;
    let joined = false;
    s.owner.killAll();
    const joining = s.owner.joined().then(() => {
      joined = true;
    });
    // In the tick: every level's child killed (its run's stop, and the
    // owner's kill of every child it still owns).
    for (const each of [child, one, two]) {
      assert.equal(each.kills[0], 'SIGKILL');
    }
    assert.equal(joined, false);
    await joining;
    assert.equal(s.owner.heldRuns(), 0);
    assert.equal(s.owner.liveChildren(), 0);
    assert.equal((await started.ended()).stopped_by, 'host_shutdown');
    // Nothing held: joined at once.
    await s.owner.joined();
  });
});

const noResources: ResourceTools = {
  read: async () => {
    throw new ServerRefusal('resource_not_available');
  },
  write: async () => {
    throw new ServerRefusal('resource_store_unavailable');
  },
  list: async () => [],
  listProvided: () => [],
  ownScripts: async () => ({ scripts: [], unread: false }),
  libraryScripts: () => [],
  setKind: 'core',
  discard: async (uri) => uri,
};

function savedScript(text: string) {
  return {
    uri: 'mem://saved',
    kind: 'script' as const,
    scope: 'session',
    mime_type: 'text/javascript',
    bytes: text.length,
    text,
  };
}

/** A `ReadResource` in a snapshot's tools: what makes the run's script view serve reading. */
function readResourceTool(): [string, SiteTool] {
  return [READ_RESOURCE, siteTool(extraTool(READ_RESOURCE))];
}

function extraTool(name: string): HandlerEntry {
  return defineTool(
    { name, description: name, inputSchema: z.object({}) },
    async () => ({ content: [{ type: 'text' as const, text: name }] }),
  );
}
