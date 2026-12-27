/**
 * The shared front of a script's call (spec §2.2–2.3, §4.0, §5, §8.3). Runs in
 * the unit suite, no connection.
 */
import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { RequestAbortedError } from '../../../lib/requestSignal';
import {
  scriptArgumentWords,
  scriptExcludedWords,
} from '../../../lib/scriptRuns/exclusions';
import {
  captureScriptTools,
  type MappedTool,
  scriptedDispatch,
} from '../../../lib/scriptRuns/front';
import {
  EMBEDDER_TOOL_FAILED_WORDS,
  type IScriptTools,
  type ScriptToolAnswer,
  type ScriptToolVerdict,
} from '../../../lib/scriptRuns/scriptTools';

const CALLER = { system: 'S', client: '100', user: 'U' };
const OK = { content: [{ type: 'text' as const, text: 'ran' }] };
const map = new Map<string, MappedTool>([
  ['GetClass', { entry: {}, readOnly: true }],
  ['UpdateClass', { entry: {}, readOnly: false }],
  ['RunScript', { entry: { scriptExcluded: 'script' }, readOnly: false }],
]);
const live = () => new AbortController().signal;

/** The library steps' options on no session: a place that holds nothing. */
const unkeyed = (notOfferedWords: boolean) => ({
  notOfferedWords,
  place: async () => ({ release: () => undefined }),
});
const text = (answer: ScriptToolAnswer) => answer.content[0]?.text;

/**
 * A strategy whose `list` answers `{ tools, call }`: `tools` the listed
 * value (or a promise of it), `call` the run's dispatcher.
 */
function embedding(
  tools: () => unknown,
  call: () => unknown = () => OK,
): IScriptTools {
  return {
    admit: () => ({ allowed: true }),
    embedderTools: {
      list: (() => {
        const listed = tools();
        return listed instanceof Promise
          ? listed.then((value: unknown) => ({ tools: value, call }))
          : { tools: listed, call };
      }) as never,
    },
  };
}

/** A strategy whose `list` answers `answer` as it is. */
function answering(answer: () => unknown): IScriptTools {
  return {
    admit: () => ({ allowed: true }),
    embedderTools: { list: answer as never },
  };
}

describe('captureScriptTools', () => {
  it('asks list() exactly once and keeps names', async () => {
    let asked = 0;
    const tools = embedding(() => {
      asked += 1;
      return [{ name: 'Mine', inputSchema: {} }];
    });
    const got = await captureScriptTools(tools, CALLER, map, live());
    assert.equal(asked, 1);
    assert.ok('embedder' in got && got.embedder?.names.has('Mine'));
  });

  it('a strategy without embedder tools lists nothing', async () => {
    const got = await captureScriptTools(
      { admit: () => ({ allowed: true }) },
      CALLER,
      map,
      live(),
    );
    assert.ok(!('refused' in got) && got.embedder === undefined);
  });

  for (const name of ['GetClass', 'RunScript']) {
    it(`a name of the map (${name}) refuses the start`, async () => {
      const got = await captureScriptTools(
        embedding(() => [{ name, inputSchema: {} }]),
        CALLER,
        map,
        live(),
      );
      assert.deepEqual(got, { refused: 'script_tool_name_conflict' });
    });
  }

  it('empty, repeated names and a throwing list are unavailable', async () => {
    const bad: unknown[] = [
      () => [{ name: '', inputSchema: {} }],
      () => [
        { name: 'A', inputSchema: {} },
        { name: 'A', inputSchema: {} },
      ],
      () => {
        throw new Error('secret');
      },
      () => Promise.reject(new Error('secret')),
    ];
    for (const list of bad) {
      const got = await captureScriptTools(
        embedding(list as () => unknown),
        CALLER,
        map,
        live(),
      );
      assert.deepEqual(got, { refused: 'script_tools_unavailable' });
    }
  });

  it('a malformed answer — no call, a call not a function, tools not an array — is unavailable', async () => {
    const tools = [{ name: 'Mine', inputSchema: {} }];
    const bad: [string, () => unknown][] = [
      ['the old shape: the tools alone', () => tools],
      ['no call', () => ({ tools })],
      ['a call not a function', () => ({ tools, call: 'call' })],
      [
        'tools not an array',
        () => ({ tools: { 0: tools[0] }, call: () => OK }),
      ],
      ['no tools', () => ({ call: () => OK })],
      [
        'tools whose length is not a count',
        () => ({
          tools: new Proxy([tools[0]], {
            get: (target, key) =>
              key === 'length' ? Number.NaN : Reflect.get(target, key),
          }),
          call: () => OK,
        }),
      ],
      ['nothing', () => undefined],
      [
        'a throwing getter',
        () => ({
          tools,
          get call() {
            throw new Error('SECRET');
          },
        }),
      ],
    ];
    for (const [what, answer] of bad) {
      const got = await captureScriptTools(
        answering(answer),
        CALLER,
        map,
        live(),
      );
      assert.deepEqual(got, { refused: 'script_tools_unavailable' }, what);
    }
  });

  it('an answer offering no tools: the run reaches none', async () => {
    const got = await captureScriptTools(
      answering(() => ({ tools: [], call: () => OK })),
      CALLER,
      map,
      live(),
    );
    assert.ok(!('refused' in got));
    assert.equal(got.embedder?.names.size, 0);
    const answer = await scriptedDispatch(
      got,
      map,
      'Mine',
      {},
      live(),
      async () => OK,
      unkeyed(true),
    );
    assert.equal(
      text(answer),
      'Mine is not a tool of this channel; nothing was sent',
    );
  });

  it('two captures from one strategy keep their own tools and dispatchers', async () => {
    let next = 0;
    const seen: string[] = [];
    const strategy = answering(() => {
      next += 1;
      const run = `run${next}`;
      return {
        tools: next === 1 ? [{ name: 'Mine', inputSchema: {} }] : [],
        call: (name: string) => {
          seen.push(`${run}:${name}`);
          return OK;
        },
      };
    });
    const first = await captureScriptTools(strategy, CALLER, map, live());
    const second = await captureScriptTools(strategy, CALLER, map, live());
    assert.ok(!('refused' in first) && !('refused' in second));
    const dispatch = (scripted: typeof first) =>
      scriptedDispatch(
        scripted,
        map,
        'Mine',
        {},
        live(),
        async () => OK,
        unkeyed(true),
      );
    assert.equal((await dispatch(second)).isError, true);
    assert.equal(text(await dispatch(first)), 'ran');
    assert.deepEqual(seen, ['run1:Mine']);
  });

  it('a list throwing an error named RequestAbortedError is unavailable, not an abort', async () => {
    const spoof = Object.assign(new Error('SECRET'), {
      name: 'RequestAbortedError',
    });
    const got = await captureScriptTools(
      embedding(() => Promise.reject(spoof)),
      CALLER,
      map,
      live(),
    );
    assert.deepEqual(got, { refused: 'script_tools_unavailable' });
  });

  it('an abort during list ends the start; a late answer is ignored', async () => {
    const controller = new AbortController();
    let late: (v: unknown) => void = () => undefined;
    const pending = captureScriptTools(
      embedding(() => new Promise((resolve) => (late = resolve))),
      CALLER,
      map,
      controller.signal,
    );
    controller.abort();
    await assert.rejects(pending, RequestAbortedError);
    late([{ name: 'X', inputSchema: {} }]);
  });

  it('an abort while the answer is read (a getter of call) ends the start', async () => {
    const controller = new AbortController();
    const got = captureScriptTools(
      answering(() => ({
        tools: [{ name: 'Mine', inputSchema: {} }],
        get call() {
          controller.abort();
          return () => OK;
        },
      })),
      CALLER,
      map,
      controller.signal,
    );
    await assert.rejects(got, RequestAbortedError);
  });

  it("the captured admit and the run's call keep their receivers; replacing them later changes nothing", async () => {
    const listed = {
      tools: [{ name: 'Mine', inputSchema: {} }],
      call(this: { tag: string }) {
        return { content: [{ type: 'text' as const, text: this.tag }] };
      },
      tag: 'receiver',
    };
    const strategy = {
      mark: 'mine',
      admit(this: { mark: string }) {
        return this.mark === 'mine'
          ? { allowed: true as const }
          : { allowed: false as const, words: 'lost receiver' };
      },
      embedderTools: { list: () => listed },
    };
    const got = await captureScriptTools(strategy, CALLER, map, live());
    assert.ok(!('refused' in got));
    strategy.admit = () => ({ allowed: false, words: 'replaced' });
    listed.call = () => OK;
    listed.tools = [];
    const answer = await scriptedDispatch(
      got,
      map,
      'GetClass',
      {},
      live(),
      async () => OK,
      unkeyed(true),
    );
    assert.equal(text(answer), 'ran');
    const mine = await scriptedDispatch(
      got,
      map,
      'Mine',
      {},
      live(),
      async () => OK,
      unkeyed(true),
    );
    assert.equal(text(mine), 'receiver');
  });
});

describe('scriptedDispatch', () => {
  const run = (
    tools: IScriptTools,
    name: string,
    args: object = {},
    options = { notOfferedWords: true },
    signal = live(),
  ) => {
    const executed: string[] = [];
    return captureScriptTools(tools, CALLER, map, signal).then(
      async (scripted) => {
        assert.ok(!('refused' in scripted));
        const answer = await scriptedDispatch(
          scripted,
          map,
          name,
          args as never,
          signal,
          async () => {
            executed.push(name);
            return OK;
          },
          { ...options, place: unkeyed(true).place },
        );
        return { answer, executed };
      },
    );
  };

  it("an embedder name goes to the run's call with its signal alone; admit never asked", async () => {
    let seen: unknown;
    let admitted = 0;
    const tools: IScriptTools = {
      admit: () => {
        admitted += 1;
        return { allowed: true };
      },
      embedderTools: {
        list: () => ({
          tools: [{ name: 'Mine', inputSchema: {} }],
          call: (_n, _a, options) => {
            seen = options;
            return {
              content: [{ type: 'text', text: 'x' }],
              extra: 1,
            } as never;
          },
        }),
      },
    };
    const signal = live();
    const { answer, executed } = await run(
      tools,
      'Mine',
      {},
      undefined,
      signal,
    );
    assert.deepEqual(answer, { content: [{ type: 'text', text: 'x' }] });
    assert.deepEqual(seen, { signal });
    assert.equal(admitted, 0);
    assert.deepEqual(executed, []);
  });

  it('an embedder call that never settles: an abort ends the dispatch at once, RequestAbortedError; a late rejection is ignored', async () => {
    let late: (error: unknown) => void = () => {};
    let asked: () => void = () => {};
    const called = new Promise<void>((resolve) => {
      asked = resolve;
    });
    const scripted = await captureScriptTools(
      embedding(
        () => [{ name: 'Mine', inputSchema: {} }],
        () =>
          new Promise((_resolve, reject) => {
            late = reject;
            asked();
          }),
      ),
      CALLER,
      map,
      live(),
    );
    assert.ok(!('refused' in scripted));
    const controller = new AbortController();
    const rejected = assert.rejects(
      scriptedDispatch(
        scripted,
        map,
        'Mine',
        {},
        controller.signal,
        async () => OK,
        unkeyed(true),
      ),
      RequestAbortedError,
    );
    await called;
    controller.abort();
    await rejected;
    late(new Error('late'));
    await new Promise<void>((resolve) => setImmediate(resolve));
  });

  it('an embedder throw is the fixed words, its text nowhere', async () => {
    const { answer } = await run(
      embedding(
        () => [{ name: 'Mine', inputSchema: {} }],
        () => {
          throw new Error('SECRET-TEXT');
        },
      ),
      'Mine',
    );
    assert.equal(answer.isError, true);
    assert.equal(text(answer), EMBEDDER_TOOL_FAILED_WORDS('Mine'));
  });

  it('an embedder throw reaches no logger call at any level', async () => {
    const marker = 'MARKER-7f3a';
    const calls: unknown[][] = [];
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      mock.method(console, level, (...a: unknown[]) => calls.push(a));
    }
    try {
      const { answer } = await run(
        embedding(
          () => [{ name: 'Mine', inputSchema: {} }],
          () => {
            throw new Error(marker);
          },
        ),
        'Mine',
      );
      assert.ok(!JSON.stringify(answer).includes(marker));
    } finally {
      mock.restoreAll();
    }
    assert.ok(!JSON.stringify(calls).includes(marker));
  });

  it('unknown name: words on the exporter paths, delegated on the server path', async () => {
    const allow: IScriptTools = { admit: () => ({ allowed: true }) };
    const a = await run(allow, 'Nope');
    assert.equal(
      text(a.answer),
      'Nope is not a tool of this channel; nothing was sent',
    );
    assert.deepEqual(a.executed, []);
    const b = await run(allow, 'Nope', {}, { notOfferedWords: false });
    assert.deepEqual(b.executed, ['Nope']);
  });

  it('exclusions never consult the strategy', async () => {
    let admitted = 0;
    const tools: IScriptTools = {
      admit: () => {
        admitted += 1;
        return { allowed: true };
      },
    };
    const excluded = await run(tools, 'RunScript');
    assert.equal(text(excluded.answer), scriptExcludedWords('RunScript'));
    for (const argument of ['state_handle', 'background']) {
      const r = await run(tools, 'GetClass', { [argument]: 1 });
      assert.equal(text(r.answer), scriptArgumentWords(argument));
      assert.deepEqual(r.executed, []);
    }
    assert.equal(admitted, 0);
  });

  it('a refusal and a throwing admit are answered in the spec words', async () => {
    const refusing = await run(
      { admit: () => ({ allowed: false, words: 'not on Fridays' }) },
      'GetClass',
    );
    assert.equal(
      text(refusing.answer),
      'GetClass cannot be called from this script: not on Fridays; nothing was sent',
    );
    assert.deepEqual(refusing.executed, []);
    const throwing = await run(
      {
        admit: () => {
          throw new Error('SECRET');
        },
      },
      'GetClass',
    );
    assert.equal(
      text(throwing.answer),
      'the admission of GetClass could not decide; nothing was sent',
    );
    assert.deepEqual(throwing.executed, []);
  });

  it('a stop during a pending admit: execute is not called', async () => {
    const controller = new AbortController();
    let release: (v: ScriptToolVerdict) => void = () => undefined;
    let asked = false;
    const tools: IScriptTools = {
      admit: () =>
        new Promise((resolve) => {
          asked = true;
          release = resolve;
        }),
    };
    const executed: string[] = [];
    const scripted = await captureScriptTools(
      tools,
      CALLER,
      map,
      controller.signal,
    );
    assert.ok(!('refused' in scripted));
    const pending = scriptedDispatch(
      scripted,
      map,
      'GetClass',
      {},
      controller.signal,
      async () => {
        executed.push('GetClass');
        return OK;
      },
      unkeyed(true),
    );
    const rejected = assert.rejects(pending, RequestAbortedError);
    // admit runs once the call's place is its turn, a turn later.
    for (let turn = 0; turn < 20 && !asked; turn += 1) await Promise.resolve();
    assert.equal(asked, true);
    controller.abort();
    release({ allowed: true });
    await rejected;
    assert.deepEqual(executed, []);
  });

  // A group that serves reads beside writes is no read as a whole, but a
  // call of its read action is (wave-2 review I4): HandlerTest's syntax
  // check, HandlerWrite's validate and deletion check; their writes and
  // runs are not.
  it("admit sees a group's read action as readOnly, its write and run actions not", async () => {
    const seen: { name: string; readOnly: boolean }[] = [];
    const tools: IScriptTools = {
      admit: (call) => {
        seen.push({ name: call.name, readOnly: call.readOnly });
        return { allowed: true };
      },
    };
    const groups = new Map<string, MappedTool>([
      ['HandlerTest', { entry: {}, readOnly: false }],
      ['HandlerWrite', { entry: {}, readOnly: false }],
    ]);
    const scripted = await captureScriptTools(tools, CALLER, groups, live());
    assert.ok(!('refused' in scripted));
    const calls: readonly (readonly [string, string, boolean])[] = [
      ['HandlerTest', 'syntax', true],
      ['HandlerTest', 'unit_run', false],
      ['HandlerWrite', 'validate', true],
      ['HandlerWrite', 'delete_check', true],
      ['HandlerWrite', 'create', false],
      ['HandlerWrite', 'update', false],
    ];
    for (const [name, action] of calls) {
      await scriptedDispatch(
        scripted,
        groups,
        name,
        { action },
        live(),
        async () => OK,
        unkeyed(true),
      );
    }
    assert.deepEqual(
      seen.map((call) => call.readOnly),
      calls.map(([, , readOnly]) => readOnly),
    );
  });

  it('admit sees caller, args and readOnly, per call; state it reads is seen', async () => {
    const seen: unknown[] = [];
    let open = false;
    const tools: IScriptTools = {
      admit: (call) => {
        seen.push(call);
        return open ? { allowed: true } : { allowed: false, words: 'closed' };
      },
    };
    const scripted = await captureScriptTools(tools, CALLER, map, live());
    assert.ok(!('refused' in scripted));
    const call = () =>
      scriptedDispatch(
        scripted,
        map,
        'UpdateClass',
        { a: 1 },
        live(),
        async () => OK,
        unkeyed(true),
      );
    assert.equal((await call()).isError, true);
    open = true;
    assert.equal(text(await call()), 'ran');
    assert.deepEqual(seen[0], {
      name: 'UpdateClass',
      args: { a: 1 },
      readOnly: false,
      caller: CALLER,
    });
    assert.equal(seen.length, 2);
  });
});
