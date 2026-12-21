/**
 * The runner, the child side of a script run (spec §3.3–§3.5, §5.5, §7):
 * each case forks the runner as the test build compiled it and speaks its
 * wire as the server would — `ready`, `start`, then a `call` answered at a
 * time, until `done` or `failed` and the child's exit.
 *
 * Runs on every platform; the parent-death cases kill a real intermediate
 * parent process.
 */

import assert from 'node:assert/strict';
import { fork, spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { parentGone } from '../../runner/parentCheck';
import {
  type ChildToParent,
  type JsonValue,
  MALFORMED_MESSAGE,
  type McpResult,
  MESSAGE_NOT_SENT,
  QUICKJS_NOT_STARTED,
  RUNNER_FAULT,
  RUNNER_FAULT_WORDS,
} from '../../runner/wire';
import { Inbox } from '../helpers/inbox';

const RUNNER = path.join(__dirname, '..', '..', 'runner', 'runner.js');

/** The runner's own fixed words: an end that is not the script's. */
const RUNNER_WORDS: readonly string[] = [
  MALFORMED_MESSAGE,
  MESSAGE_NOT_SENT,
  QUICKJS_NOT_STARTED,
  ...Object.values(RUNNER_FAULT_WORDS),
];

/** The runner forked with the plain options of these tests. */
function forkRunner(stderr: 'ignore' | 'pipe' = 'ignore'): Inbox {
  return new Inbox(
    fork(RUNNER, [], {
      stdio: ['ignore', 'ignore', stderr, 'ipc'],
      serialization: 'json',
      env: {},
      execArgv: [],
    }),
  );
}

type Call = Extract<ChildToParent, { type: 'call' }>;
type End = Extract<ChildToParent, { type: 'done' | 'failed' }>;

interface Outcome {
  calls: Call[];
  end: End;
  code: number | null;
}

const text = (words: string): McpResult => ({
  content: [{ type: 'text', text: words }],
});

/**
 * Runs `script` to its end, answering each call with `answer(call)`; every
 * message after `ready` is a `call`, then one `done` or `failed`.
 */
async function runScript(
  script: string,
  answer: (call: Call) => McpResult = (call) => text(call.name),
  stderr?: string[],
  parallelCalls = 1,
): Promise<Outcome> {
  const inbox = forkRunner(stderr === undefined ? 'ignore' : 'pipe');
  inbox.child.stderr?.on('data', (chunk: Buffer) => {
    stderr?.push(chunk.toString());
  });
  assert.deepEqual(await inbox.next(), { type: 'ready' });
  inbox.send({ type: 'start', script, parallelCalls });
  const calls: Call[] = [];
  for (;;) {
    const message = (await inbox.next()) as ChildToParent | { type: 'exited' };
    if (message.type === 'call') {
      calls.push(message);
      inbox.send({ type: 'answer', id: message.id, result: answer(message) });
      continue;
    }
    if (message.type === 'done' || message.type === 'failed') {
      const code = await inbox.exited;
      assert.deepEqual(inbox.rest(), []);
      // A script's own end, done or failed, exits 0; an end the runner
      // states in its fixed words (a message the IPC channel cannot carry,
      // say) exits 1. The runner's end carries no stack: a script that
      // throws an Error with those words still has its own stack.
      const fixedWords =
        message.type === 'failed' &&
        RUNNER_WORDS.includes(message.error.message) &&
        message.error.stack === undefined;
      assert.equal(code, fixedWords ? 1 : 0);
      return { calls, end: message, code };
    }
    assert.fail(`unexpected message ${JSON.stringify(message)}`);
  }
}

/** The failed end's message, asserting it failed. */
function failedWith(outcome: Outcome): string {
  assert.equal(outcome.end.type, 'failed', JSON.stringify(outcome.end));
  if (outcome.end.type !== 'failed') return '';
  return outcome.end.error.message;
}

describe('the script runner', () => {
  it("a script throwing the runner's words ends with its own stack, exit 0", async () => {
    const outcome = await runScript(
      `throw new Error(${JSON.stringify(RUNNER_FAULT)});`,
    );
    assert.equal(failedWith(outcome), RUNNER_FAULT);
    assert.equal(outcome.code, 0);
  });

  it('a JSON result ends the run done with it', async () => {
    const outcome = await runScript(
      "return { a: 1, b: [true, null, 'x'], c: { d: -0.5 } };",
    );
    assert.deepEqual(outcome.end, {
      type: 'done',
      result: { a: 1, b: [true, null, 'x'], c: { d: -0.5 } },
      log: [],
    });
    assert.equal(outcome.code, 0);
  });

  it('a throw ends the run failed with its message and stack', async () => {
    const outcome = await runScript(
      "function inner() { throw new Error('boom'); }\ninner();",
    );
    assert.equal(failedWith(outcome), 'boom');
    assert.equal(outcome.end.type, 'failed');
    if (outcome.end.type === 'failed') {
      assert.equal(typeof outcome.end.error.stack, 'string');
      assert.ok(outcome.end.error.stack?.includes('inner'));
    }
  });

  it('a thrown non-error is its text', async () => {
    assert.equal(failedWith(await runScript("throw 'plain';")), 'plain');
  });

  it('a syntax error ends the run failed', async () => {
    const outcome = await runScript('return (;');
    assert.equal(outcome.end.type, 'failed');
  });

  it('an undefined result ends the run done without a result', async () => {
    const outcome = await runScript('const x = 1;');
    assert.deepEqual(outcome.end, { type: 'done', log: [] });
    assert.ok(!('result' in outcome.end));
  });

  describe('the one JSON rule', () => {
    const refused: Array<[string, string, string]> = [
      ['an undefined array element', 'return [1, undefined];', '$[1]'],
      [
        'a nested undefined array element',
        'return { items: [0, { size: [undefined] }] };',
        '$.items[1].size[0]',
      ],
      ['a function', 'return { f: () => 1 };', '$.f'],
      ['a top-level function', 'return () => 1;', '$'],
      ['a symbol', "return [Symbol('s')];", '$[0]'],
      ['a symbol in a member', "return { s: Symbol('s') };", '$.s'],
      ['a bigint', 'return { n: 1n };', '$.n'],
      ['NaN', 'return { v: NaN };', '$.v'],
      ['Infinity', 'return { v: Infinity };', '$.v'],
      ['-Infinity', 'return { v: -Infinity };', '$.v'],
      ['a cycle', 'const o = {}; o.self = o; return { o };', '$.o.self'],
      ['a key no identifier', "return { 'a b': NaN };", '$["a b"]'],
    ];
    for (const [kind, script, where] of refused) {
      it(`${kind} is an error naming ${where}`, async () => {
        const message = failedWith(await runScript(script));
        assert.ok(message.startsWith(`${where} `), message);
      });
    }

    it('an object member holding undefined is left out, at any depth', async () => {
      const outcome = await runScript(
        'const res = {};\n' +
          'return { a: 1, total: res.totals?.sap, isError: res.isError,' +
          ' c: { d: undefined, e: [1], get g() { return undefined; },' +
          ' k: { toJSON() { return undefined; } } }, f: 2 };',
      );
      assert.equal(outcome.end.type, 'done', JSON.stringify(outcome.end));
      if (outcome.end.type !== 'done') return;
      assert.deepEqual(outcome.end.result, { a: 1, c: { e: [1] }, f: 2 });
      assert.deepEqual(Object.keys(outcome.end.result as object), [
        'a',
        'c',
        'f',
      ]);
    });

    it('a call argument member holding undefined is left out of what is sent', async () => {
      const outcome = await runScript(
        "await mcp.call('T', { x: 1, y: undefined, z: { w: undefined } });\n" +
          'return 1;',
      );
      assert.deepEqual(
        outcome.calls.map((call) => [call.name, call.args]),
        [['T', { x: 1, z: {} }]],
      );
    });

    it('console.log leaves out an object member holding undefined', async () => {
      const outcome = await runScript(
        'console.log({ a: 1, b: undefined }); return 1;',
      );
      assert.deepEqual(outcome.end, {
        type: 'done',
        result: 1,
        log: ['{"a":1}'],
      });
    });

    it('the words name what JSON cannot represent', async () => {
      const message = failedWith(await runScript('return { v: NaN };'));
      assert.equal(message, '$.v is NaN, which JSON cannot represent');
    });

    it('toJSON is honoured: a Date becomes its ISO string', async () => {
      const outcome = await runScript(
        'return { when: new Date(0), k: { toJSON(key) { return key; } } };',
      );
      assert.deepEqual(outcome.end, {
        type: 'done',
        result: { when: '1970-01-01T00:00:00.000Z', k: 'k' },
        log: [],
      });
    });

    it('a shared reference that is no cycle is converted', async () => {
      const outcome = await runScript('const s = { x: 1 }; return [s, s];');
      assert.deepEqual(outcome.end, {
        type: 'done',
        result: [{ x: 1 }, { x: 1 }],
        log: [],
      });
    });

    it('a script that replaces Object.is changes nothing in the conversion', async () => {
      const outcome = await runScript(
        'Object.is = () => true;\n' +
          'const s = { x: 1 };\n' +
          'return { n: null, t: true, f: false, a: [s, s], o: { s } };',
      );
      assert.deepEqual(outcome.end, {
        type: 'done',
        result: {
          n: null,
          t: true,
          f: false,
          a: [{ x: 1 }, { x: 1 }],
          o: { s: { x: 1 } },
        },
        log: [],
      });
    });

    it('a throwing getter is an error naming its path', async () => {
      const message = failedWith(
        await runScript(
          "return { a: { get b() { throw new Error('nope'); } } };",
        ),
      );
      assert.ok(message.startsWith('$.a.b '), message);
      assert.ok(message.includes('nope'), message);
    });

    it('a call argument that does not convert rejects with a TypeError, nothing sent', async () => {
      const outcome = await runScript(
        "try { await mcp.call('T', { bad: () => 1 }); return 'sent'; }" +
          ' catch (e) { return [e instanceof TypeError, e.message]; }',
      );
      assert.deepEqual(outcome.calls, []);
      assert.equal(outcome.end.type, 'done');
      if (outcome.end.type !== 'done') return;
      const [isTypeError, words] = outcome.end.result as [boolean, string];
      assert.equal(isTypeError, true);
      assert.ok(words.startsWith('$.bad '), words);
    });
  });

  it('console.log lines arrive with the next call and with the end', async () => {
    const outcome = await runScript(
      "console.log('one', 2, { a: 1 });\n" +
        "await mcp.call('T', { x: 1 });\n" +
        "console.log('two', undefined, Symbol('s'), () => 1);\n" +
        'return 1;',
    );
    assert.equal(outcome.calls.length, 1);
    assert.deepEqual(outcome.calls[0], {
      type: 'call',
      id: 1,
      name: 'T',
      args: { x: 1 },
      session: 0,
      log: ['one 2 {"a":1}'],
    });
    assert.deepEqual(outcome.end, {
      type: 'done',
      result: 1,
      log: ['two undefined Symbol(s) () => 1'],
    });
  });

  it('mcp.call resolves an isError result without throwing', async () => {
    const refusal: McpResult = {
      content: [{ type: 'text', text: 'refused' }],
      isError: true,
    };
    const outcome = await runScript(
      "const r = await mcp.call('T', {}); return r;",
      () => refusal,
    );
    assert.deepEqual(outcome.end, { type: 'done', result: refusal, log: [] });
  });

  it('bound 1: calls are serialised, an unawaited second call waits for the first answer', async () => {
    const outcome = await runScript(
      "const a = mcp.call('A', { n: 1 });\n" +
        "const b = mcp.call('B', { n: 2 });\n" +
        'const ra = await a;\n' +
        "console.log('a answered');\n" +
        'const rb = await b;\n' +
        'return [ra.content[0].text, rb.content[0].text];',
    );
    assert.deepEqual(
      outcome.calls.map((call) => [call.id, call.name, call.args, call.log]),
      [
        [1, 'A', { n: 1 }, []],
        // Sent only after A's answer ran the script on: its log holds the
        // line logged after `await a`.
        [2, 'B', { n: 2 }, ['a answered']],
      ],
    );
    assert.deepEqual(outcome.end, {
      type: 'done',
      result: ['A', 'B'],
      log: [],
    });
  });

  it('bound 2: Promise.all of three calls, two in flight, answers out of order', async () => {
    const inbox = forkRunner();
    assert.deepEqual(await inbox.next(), { type: 'ready' });
    inbox.send({
      type: 'start',
      script:
        "const p = [mcp.call('A', {}), mcp.call('B', {}), mcp.call('C', {})];\n" +
        'return (await Promise.all(p)).map((r) => r.content[0].text);',
      parallelCalls: 2,
    });
    const first = (await inbox.next()) as Call;
    const second = (await inbox.next()) as Call;
    assert.deepEqual(
      [first, second].map((call) => [call.type, call.id, call.name]),
      [
        ['call', 1, 'A'],
        ['call', 2, 'B'],
      ],
    );
    // The second answered first: the third call goes out on it.
    inbox.send({ type: 'answer', id: 2, result: text('B') });
    const third = (await inbox.next()) as Call;
    assert.deepEqual([third.type, third.id, third.name], ['call', 3, 'C']);
    inbox.send({ type: 'answer', id: 3, result: text('C') });
    inbox.send({ type: 'answer', id: 1, result: text('A') });
    assert.deepEqual(await inbox.next(), {
      type: 'done',
      result: ['A', 'B', 'C'],
      log: [],
    });
    assert.equal(await inbox.exited, 0);
    assert.deepEqual(inbox.rest(), []);
  });

  it('mcp.call(name) with args omitted or undefined sends args {}', async () => {
    const outcome = await runScript(
      "await mcp.call('A');\nawait mcp.call('B', undefined);\nreturn 1;",
    );
    assert.deepEqual(
      outcome.calls.map((call) => [call.name, call.args]),
      [
        ['A', {}],
        ['B', {}],
      ],
    );
    assert.deepEqual(outcome.end, { type: 'done', result: 1, log: [] });
  });

  it('a call not awaited, made before the return, is sent and answered before the run ends', async () => {
    const answered: string[] = [];
    const outcome = await runScript(
      "mcp.call('Late', {}).then((r) => console.log(r.content[0].text));\n" +
        "return 'over';",
      (call) => {
        answered.push(call.name);
        return text(call.name);
      },
    );
    assert.deepEqual(
      outcome.calls.map((call) => call.name),
      ['Late'],
    );
    assert.deepEqual(answered, ['Late']);
    assert.deepEqual(outcome.end, {
      type: 'done',
      result: 'over',
      log: ['Late'],
    });
  });

  it('a job queued after the return runs, and its line is logged', async () => {
    const outcome = await runScript(
      'await null;\n' +
        "Promise.resolve().then(() => console.log('late'));\n" +
        "console.log('early');\n" +
        'return 1;',
    );
    assert.deepEqual(outcome.end, {
      type: 'done',
      result: 1,
      log: ['early', 'late'],
    });
  });

  it('the result is the value once all of the work is done: a job queued before the return runs', async () => {
    const outcome = await runScript(
      'await null;\n' +
        'const obj = { n: 1 };\n' +
        'Promise.resolve().then(() => { obj.n = 2; });\n' +
        'return obj;',
    );
    assert.deepEqual(outcome.end, {
      type: 'done',
      result: { n: 2 },
      log: [],
    });
  });

  it('a returned promise: work before it settles is part of the result', async () => {
    const outcome = await runScript(
      'const obj = { n: 1 };\n' +
        'queueMicrotask(() => { obj.n = 2; });\n' +
        'return Promise.resolve(obj);',
    );
    assert.deepEqual(outcome.end, {
      type: 'done',
      result: { n: 2 },
      log: [],
    });
  });

  it("an exception thrown in a microtask while the run is pending fails the run with the script's error", async () => {
    const outcome = await runScript(
      "queueMicrotask(() => { throw new Error('from a microtask'); });\n" +
        'await null;\n' +
        'await null;\n' +
        "return 'after';",
    );
    assert.equal(failedWith(outcome), 'from a microtask');
    if (outcome.end.type === 'failed') {
      assert.ok(
        outcome.end.error.stack?.includes('<input>'),
        outcome.end.error.stack,
      );
    }
    assert.equal(outcome.code, 0);
  });

  it("a job's exception: its error's getters are read once", async () => {
    const outcome = await runScript(
      'let reads = 0;\n' +
        'class Counted extends Error {\n' +
        '  get message() {\n' +
        '    reads += 1;\n' +
        "    console.log('read message');\n" +
        '    return `message ${reads}`;\n' +
        '  }\n' +
        '}\n' +
        'queueMicrotask(() => { throw new Counted(); });\n' +
        'await null;\n' +
        'await null;\n' +
        "return 'after';",
    );
    assert.equal(failedWith(outcome), 'message 1');
    assert.deepEqual(outcome.end.log, ['read message']);
  });

  it("a job's primitive throw fails the run with its text", async () => {
    const outcome = await runScript(
      "queueMicrotask(() => { throw 'plain words'; });\n" +
        'await null;\n' +
        'await null;\n' +
        "return 'after';",
    );
    assert.deepEqual(outcome.end, {
      type: 'failed',
      error: { message: 'plain words' },
      log: [],
    });
  });

  it("a rejection's message read by a getter that computes is the script's", async () => {
    const outcome = await runScript(
      'class Computed extends Error {\n' +
        '  get message() {\n' +
        '    let sum = 0;\n' +
        '    for (let i = 0; i < 1000000; i += 1) sum += i;\n' +
        '    return `computed ${sum}`;\n' +
        '  }\n' +
        '}\n' +
        'await null;\n' +
        'throw new Computed();',
    );
    assert.equal(failedWith(outcome), 'computed 499999500000');
  });

  it("the value's conversion: a line its toJSON logs is sent, a call it makes is not", async () => {
    const outcome = await runScript(
      'await null;\n' +
        'return { toJSON() {\n' +
        "  console.log('converting');\n" +
        "  mcp.call('Never', {});\n" +
        '  return 1;\n' +
        '} };',
    );
    assert.deepEqual(outcome.calls, []);
    assert.deepEqual(outcome.end, {
      type: 'done',
      result: 1,
      log: ['converting'],
    });
  });

  it('a pending-forever promise sends nothing more', async () => {
    const inbox = forkRunner();
    assert.deepEqual(await inbox.next(), { type: 'ready' });
    inbox.send({
      type: 'start',
      script: 'await new Promise(() => {});',
      parallelCalls: 1,
    });
    // An answer to no call is malformed: the failed it draws is the next
    // message, so nothing was sent before it.
    inbox.send({ type: 'answer', id: 1, result: text('x') });
    assert.deepEqual(await inbox.next(), {
      type: 'failed',
      error: { message: MALFORMED_MESSAGE },
      log: [],
    });
    await inbox.exited;
  });

  describe("the start's args", () => {
    /** Runs `script` started with `start`'s extra fields to its end. */
    async function endOf(
      script: string,
      extra: Record<string, unknown>,
    ): Promise<End> {
      const inbox = forkRunner();
      assert.deepEqual(await inbox.next(), { type: 'ready' });
      inbox.send({ type: 'start', script, parallelCalls: 1, ...extra });
      const end = (await inbox.next()) as End;
      assert.equal(await inbox.exited, 0);
      return end;
    }

    it('the program reads them as the global args', async () => {
      const args = {
        name: 'ZCL_X',
        list: [1, 2.5, null, true],
        deep: { a: 'b' },
      };
      assert.deepEqual(await endOf('return args;', { args }), {
        type: 'done',
        result: args,
        log: [],
      });
    });

    it('writes reaches the program as mcp.writes; absent, false', async () => {
      for (const writes of [true, false]) {
        assert.deepEqual(await endOf('return mcp.writes;', { writes }), {
          type: 'done',
          result: writes,
          log: [],
        });
      }
      assert.deepEqual(await endOf('return mcp.writes;', {}), {
        type: 'done',
        result: false,
        log: [],
      });
    });

    it('absent: args is {}', async () => {
      assert.deepEqual(await endOf('return args;', {}), {
        type: 'done',
        result: {},
        log: [],
      });
    });

    it('a plain object of the guest realm, set before the body runs', async () => {
      assert.deepEqual(
        await endOf(
          'return [typeof args, Object.getPrototypeOf(args) === Object.prototype, args.n + 1];',
          { args: { n: 41 } },
        ),
        { type: 'done', result: ['object', true, 42], log: [] },
      );
    });
  });

  describe('a malformed message from the parent', () => {
    const malformed: Array<[string, unknown]> = [
      ['a string', 'start'],
      ['an unknown type', { type: 'begin', script: 'return 1;' }],
      ['a start without a script', { type: 'start', parallelCalls: 1 }],
      [
        'a start with a field more',
        { type: 'start', script: '', parallelCalls: 1, x: 1 },
      ],
      [
        'a start with args and a field more',
        { type: 'start', script: '', args: {}, parallelCalls: 1, x: 1 },
      ],
      [
        'a start whose args is an array',
        { type: 'start', script: '', args: [], parallelCalls: 1 },
      ],
      [
        'a start whose args is null',
        { type: 'start', script: '', args: null, parallelCalls: 1 },
      ],
      [
        'a start whose args is a string',
        { type: 'start', script: '', args: '{}', parallelCalls: 1 },
      ],
      ['an answer before start', { type: 'answer', id: 1, result: text('') }],
      ['a start without its bound', { type: 'start', script: '' }],
      [
        'a start whose bound is 0',
        { type: 'start', script: '', parallelCalls: 0 },
      ],
      [
        'a start whose bound is 1.5',
        { type: 'start', script: '', parallelCalls: 1.5 },
      ],
      [
        'a start whose bound is a string',
        { type: 'start', script: '', parallelCalls: '2' },
      ],
    ];
    for (const [kind, message] of malformed) {
      it(`${kind} ends the run failed with fixed words`, async () => {
        const inbox = forkRunner();
        assert.deepEqual(await inbox.next(), { type: 'ready' });
        inbox.send(message);
        assert.deepEqual(await inbox.next(), {
          type: 'failed',
          error: { message: MALFORMED_MESSAGE },
          log: [],
        });
        assert.notEqual(await inbox.exited, null);
      });
    }

    const answers: Array<[string, unknown]> = [
      ['another id', { type: 'answer', id: 2, result: text('') }],
      ['no content', { type: 'answer', id: 1, result: { isError: true } }],
      [
        'a non-boolean isError',
        { type: 'answer', id: 1, result: { content: [], isError: 'yes' } },
      ],
      [
        'a second start',
        { type: 'start', script: 'return 1;', parallelCalls: 1 },
      ],
    ];
    for (const [kind, message] of answers) {
      it(`${kind} while a call is in flight ends the run failed`, async () => {
        const inbox = forkRunner();
        assert.deepEqual(await inbox.next(), { type: 'ready' });
        inbox.send({
          type: 'start',
          script: "console.log('before'); await mcp.call('T', {});",
          parallelCalls: 1,
        });
        const call = (await inbox.next()) as Call;
        assert.equal(call.type, 'call');
        inbox.send(message);
        assert.deepEqual(await inbox.next(), {
          type: 'failed',
          error: { message: MALFORMED_MESSAGE },
          log: [],
        });
        await inbox.exited;
      });
    }
  });

  describe('depth', () => {
    const DEEP = 200_000;
    /** A script building an array `depth` levels deep. */
    const deepArray = (depth: number): string =>
      `let a = []; for (let i = 0; i < ${depth}; i += 1) a = [a];`;

    /** Whether this Node's JSON.stringify — the IPC channel's — carries `depth` levels. */
    function carries(depth: number): boolean {
      let value: unknown[] = [];
      for (let i = 1; i < depth; i += 1) value = [value];
      try {
        JSON.stringify(value);
        return true;
      } catch {
        return false;
      }
    }

    /** The depth of nested one-element arrays, read without recursion. */
    function depthOf(value: unknown): number {
      let depth = 0;
      let current = value;
      while (Array.isArray(current)) {
        depth += 1;
        current = current[0];
      }
      return depth;
    }

    it('an uncaught deep recursion ends the run failed with the guest stack overflow', async () => {
      const stderr: string[] = [];
      const outcome = await runScript(
        'function f(n) { return f(n + 1) + 1; }\nreturn f(0);',
        undefined,
        stderr,
      );
      const message = failedWith(outcome);
      assert.equal(message, 'Maximum call stack size exceeded');
      assert.notEqual(message, RUNNER_FAULT);
      if (outcome.end.type === 'failed') {
        assert.ok(
          outcome.end.error.stack?.includes('at f'),
          outcome.end.error.stack,
        );
      }
      assert.equal(stderr.join(''), '');
    });

    it('a caught deep recursion lets the script continue', async () => {
      const outcome = await runScript(
        'function f(n) { return f(n + 1) + 1; }\n' +
          'try { f(0); return "no overflow"; }' +
          ' catch (e) { return ["caught", e instanceof RangeError, e.message]; }',
      );
      assert.deepEqual(outcome.end, {
        type: 'done',
        result: ['caught', true, 'Maximum call stack size exceeded'],
        log: [],
      });
    });

    it('a deep JSON.stringify in the guest is the guest stack overflow', async () => {
      const outcome = await runScript(
        `${deepArray(DEEP)}\n` +
          'try { return JSON.stringify(a).length; }' +
          ' catch (e) { return String(e); }',
      );
      assert.deepEqual(outcome.end, {
        type: 'done',
        result: 'RangeError: Maximum call stack size exceeded',
        log: [],
      });
    });

    it('a deep recursion through toString is the guest stack overflow', async () => {
      const outcome = await runScript(
        'const o = { toString() { return String(o); } };\n' +
          'try { String(o); return "no overflow"; }' +
          ' catch (e) { return [e instanceof RangeError, e.message]; }',
      );
      assert.deepEqual(outcome.end, {
        type: 'done',
        result: [true, 'Maximum call stack size exceeded'],
        log: [],
      });
    });

    it('a 20,000-deep tool answer reaches the script or is its own stack overflow', async (t) => {
      const depth = 20_000;
      if (!carries(depth + 3)) {
        t.skip("this Node's IPC channel cannot carry the answer");
        return;
      }
      let value: JsonValue[] = [];
      for (let i = 1; i < depth; i += 1) value = [value];
      const outcome = await runScript(
        "const r = await mcp.call('T', {});\n" +
          'let d = 0; let v = r.structuredContent.v;\n' +
          'while (Array.isArray(v)) { d += 1; v = v[0]; }\nreturn d;',
        () => ({ content: [], structuredContent: { v: value } }),
      );
      if (outcome.end.type === 'done') {
        assert.deepEqual(outcome.end, { type: 'done', result: depth, log: [] });
      } else {
        assert.equal(failedWith(outcome), 'Maximum call stack size exceeded');
      }
    });

    it(`returning a ${DEEP}-deep array ends the run done with it where the IPC channel carries it`, async () => {
      const stderr: string[] = [];
      const outcome = await runScript(
        `${deepArray(DEEP)}\nreturn a;`,
        undefined,
        stderr,
      );
      // Node's JSON serialisation of the IPC channel carries this depth on
      // Node 26, not on Node 22 or 24 (about four thousand levels): there the
      // run ends failed with fixed words, never silently.
      if (carries(DEEP + 1)) {
        assert.equal(outcome.end.type, 'done');
        if (outcome.end.type === 'done') {
          assert.equal(depthOf(outcome.end.result), DEEP + 1);
        }
      } else {
        assert.deepEqual(outcome.end, {
          type: 'failed',
          error: { message: MESSAGE_NOT_SENT },
          log: [],
          fault: { cause: 'ipc', error_class: 'RangeError' },
        });
      }
      assert.equal(stderr.join(''), '');
    });

    it(`console.log of a ${DEEP}-deep array is one JSON line`, async () => {
      const stderr: string[] = [];
      const outcome = await runScript(
        `${deepArray(DEEP)}\nconsole.log(a);`,
        undefined,
        stderr,
      );
      assert.equal(outcome.end.type, 'done');
      const [line] = outcome.end.log;
      assert.equal(line, `${'['.repeat(DEEP + 1)}${']'.repeat(DEEP + 1)}`);
      assert.equal(stderr.join(''), '');
    });

    it('a deep tool answer is read and reaches the script', async (t) => {
      const depth = 5_000;
      if (!carries(depth + 3)) {
        t.skip("this Node's IPC channel cannot carry the answer");
        return;
      }
      let value: JsonValue[] = [];
      for (let i = 1; i < depth; i += 1) value = [value];
      const outcome = await runScript(
        "const r = await mcp.call('T', {});\n" +
          'let d = 0; let v = r.structuredContent.v;\n' +
          'while (Array.isArray(v)) { d += 1; v = v[0]; }\nreturn d;',
        () => ({ content: [], structuredContent: { v: value } }),
      );
      assert.deepEqual(outcome.end, { type: 'done', result: depth, log: [] });
    });

    it('after an await, a JSON.stringify a few MB long returns its length', async () => {
      // #478 item 1: on Bellard's QuickJS (2025-09-13, quickjs-emscripten
      // 0.32.0) this left an object the runtime's release asserted on, and
      // the run ended in the runner's fault although the script had
      // returned.
      const outcome = await runScript(
        'await null;\n' +
          'const items = [];\n' +
          "for (let i = 0; i < 10000; i += 1) items.push('d'.repeat(270));\n" +
          'return JSON.stringify(items).length;',
      );
      assert.deepEqual(outcome.end, {
        type: 'done',
        result: 10_000 * 273 + 1,
        log: [],
      });
    });

    it('after an await, a 3 MB tool answer parsed and serialised returns its lengths', async () => {
      // #478 item 1, the answer's shape: its text and its structured content
      // together about 3 MB. On quickjs-ng through quickjs-emscripten 0.32.0
      // the runtime's release asserted on what this left behind, as on
      // Bellard's QuickJS.
      const items: JsonValue[] = [];
      for (let i = 0; i < 5_000; i += 1) {
        items.push({
          name: `OBJECT_${i}`,
          type: 'TYPE/XX',
          uri: `/objects/${i}`,
          description: 'd'.repeat(250),
        });
      }
      const data = { items, totals: { count: items.length } };
      const answer: McpResult = {
        content: [{ type: 'text', text: JSON.stringify(data) }],
        structuredContent: data,
      };
      const outcome = await runScript(
        'await null;\n' +
          "const r = await mcp.call('T', {});\n" +
          'const parsed = JSON.parse(r.content[0].text);\n' +
          'return [JSON.stringify(parsed).length, JSON.stringify(r).length,' +
          ' JSON.stringify(r, null, 2).length];',
        () => answer,
      );
      assert.deepEqual(outcome.end, {
        type: 'done',
        result: [
          JSON.stringify(data).length,
          JSON.stringify(answer).length,
          JSON.stringify(answer, null, 2).length,
        ],
        log: [],
      });
      assert.ok(JSON.stringify(answer).length > 3_000_000);
    });

    it('a cycle below a deep path is named at its depth', async () => {
      const message = failedWith(
        await runScript(
          'const o = { a: { b: [0, {}] } }; o.a.b[1].back = o.a; return o;',
        ),
      );
      assert.ok(message.startsWith('$.a.b[1].back '), message);
    });

    it('an array length is read with ToLength', async () => {
      const outcome = await runScript(
        "const length = (n) => new Proxy(['x', 'y', 'z'], {\n" +
          "  get: (t, k) => (k === 'length' ? n : t[k]),\n" +
          '});\n' +
          "return [length(2.5), length(-1), length('2')];",
      );
      assert.deepEqual(outcome.end, {
        type: 'done',
        result: [['x', 'y'], [], ['x', 'y']],
        log: [],
      });
    });
  });

  it('require, process, timers and import() are not reachable', async () => {
    const outcome = await runScript(
      'const kinds = [typeof require, typeof process, typeof setTimeout,\n' +
        '  typeof setInterval, typeof module, typeof globalThis.process];\n' +
        "let imported = 'imported';\n" +
        "try { await import('node:fs'); } catch (e) { imported = 'refused'; }\n" +
        'return { kinds, imported };',
    );
    assert.deepEqual(outcome.end, {
      type: 'done',
      result: {
        kinds: Array(6).fill('undefined'),
        imported: 'refused',
      },
      log: [],
    });
  });
});

/**
 * Whether process `pid` still runs. An orphan that exited stays a zombie
 * until its new parent reaps it, and a container's PID 1 that is not an
 * init (node itself, say) never does: on Linux a zombie (state `Z` in
 * `/proc/<pid>/stat`) has ended, and counts as gone.
 */
function running(pid: number): boolean {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  if (process.platform !== 'linux') return true;
  let stat: string;
  try {
    stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
  } catch {
    return false;
  }
  // The state follows the command name, which ends at the last `)`.
  const end = stat.lastIndexOf(')');
  return stat.slice(end + 2, end + 3) !== 'Z';
}

/** Waits until process `pid` has ended. */
async function gone(pid: number): Promise<void> {
  while (running(pid)) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

/**
 * An intermediate parent: forks the runner, starts `script` and reports the
 * runner's pid once `stage` is reached — `started` right after `start` is
 * sent, `call` once the runner asked its first call (never answered).
 */
function intermediate(script: string, stage: 'started' | 'call'): Inbox {
  const code = `
    const { fork } = require('node:child_process');
    const child = fork(${JSON.stringify(RUNNER)}, [], {
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      serialization: 'json', env: {}, execArgv: [],
    });
    child.on('message', (m) => {
      if (m.type === 'ready') {
        child.send({ type: 'start', script: ${JSON.stringify(script)}, parallelCalls: 1 });
        if (${JSON.stringify(stage)} === 'started') process.send({ pid: child.pid });
      } else if (m.type === 'call') {
        process.send({ pid: child.pid });
      }
    });
  `;
  return new Inbox(
    spawn(process.execPath, ['-e', code], {
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      serialization: 'json',
      env: {},
    }),
  );
}

describe('the runner ends when its parent dies', () => {
  for (const [state, script, stage] of [
    ['waiting', "await mcp.call('T', {});", 'call'],
    ['computing', 'for (;;) {}', 'started'],
  ] as const) {
    it(`while ${state}`, async () => {
      const parent = intermediate(script, stage);
      const { pid } = (await parent.next()) as { pid: number };
      assert.equal(typeof pid, 'number');
      parent.child.kill('SIGKILL');
      await parent.exited;
      await gone(pid);
    });
  }
});

describe('parentGone', () => {
  it('on Linux and macOS: the live ppid differs from the recorded one', () => {
    assert.equal(parentGone(process.ppid, 'linux'), false);
    assert.equal(parentGone(process.ppid + 1, 'darwin'), true);
  });

  it('on Windows: the recorded parent no longer exists', async () => {
    assert.equal(parentGone(process.pid, 'win32'), false);
    const child = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
    const pid = child.pid;
    assert.equal(typeof pid, 'number');
    await new Promise((resolve) => child.on('exit', resolve));
    assert.equal(parentGone(pid ?? 0, 'win32'), true);
  });
});

it('large nested structuredContent crosses JSON IPC and resolves with legacy content unchanged', async () => {
  const text = 'quotes: " slash: \\ newline: \n unicode: \u2603';
  const records = Array.from({ length: 8192 }, (_, index) => ({
    index,
    nested: { text, values: [index, null, true] },
  }));
  const answer = {
    content: [{ type: 'text', text }],
    structuredContent: { records },
  };
  const outcome = await runScript(
    "const r = await mcp.call('T', {}); return r;",
    () => answer,
  );
  assert.deepEqual(outcome.end, { type: 'done', result: answer, log: [] });
});
