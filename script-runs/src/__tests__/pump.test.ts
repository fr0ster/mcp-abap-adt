/**
 * The job pump's bound of calls in flight (parallel tool calls inside one
 * script run): the pump runs in this process on a real QuickJS
 * (quickjs-wasi) and hands its calls and its end to a fake host, so a test
 * answers the calls in whatever order it chooses.
 *
 * Runs on every platform.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { ScriptPump } from '../runner/pump';
import { QUICKJS_STACK_BYTES } from '../runner/threads';
import {
  CALL_OPTIONS_REFUSAL,
  type ChildToParent,
  type McpResult,
  RFC_MODULE_REFUSAL,
  RFC_PARAMETERS_REFUSAL,
} from '../runner/wire';

type Call = Extract<ChildToParent, { type: 'call' }>;
type RfcCall = Extract<ChildToParent, { type: 'rfc' }>;
type End = Extract<ChildToParent, { type: 'done' | 'failed' }>;

interface Harness {
  readonly pump: ScriptPump;
  /** Every call the pump sent, in order. */
  readonly calls: Call[];
  /** Every RFC call the pump sent, in order. */
  readonly rfcCalls: RfcCall[];
  /** The run's end, once it came. */
  ended(): End | undefined;
  readonly end: Promise<End>;
}

/** A pump of `bound` calls in flight, started on `script`. */
async function started(
  script: string,
  bound: number,
  rfcText?: string,
  temporaryText?: string,
  writes?: boolean,
  capabilitiesText?: string,
): Promise<Harness> {
  const engine = await import('quickjs-wasi');
  const vm = await engine.QuickJS.create({
    wasm: readFileSync(require.resolve('quickjs-wasi/quickjs.wasm')),
    maxStackSize: QUICKJS_STACK_BYTES,
  });
  const calls: Call[] = [];
  const rfcCalls: RfcCall[] = [];
  let last: End | undefined;
  let resolveEnd: (end: End) => void = () => undefined;
  const end = new Promise<End>((resolve) => {
    resolveEnd = resolve;
  });
  const pump = new ScriptPump(
    vm,
    { JSException: engine.JSException },
    {
      sendCall: (message) => {
        if (message.type === 'call') calls.push(message);
        else rfcCalls.push(message);
      },
      end: (message) => {
        last = message;
        resolveEnd(message);
      },
      fault: (thrown) => assert.fail(`a fault: ${String(thrown)}`),
      serverGone: () => false,
    },
    bound,
  );
  pump.start(script, '{}', rfcText, temporaryText, writes, capabilitiesText);
  return { pump, calls, rfcCalls, ended: () => last, end };
}

const text = (words: string, isError?: boolean): string =>
  JSON.stringify({
    content: [{ type: 'text', text: words }],
    ...(isError === undefined ? {} : { isError }),
  } satisfies McpResult);

/** One turn of the host's event loop: what the pump would end in has run. */
const turn = (): Promise<void> =>
  new Promise((resolve) => setImmediate(resolve));

const THREE =
  "const p = [mcp.call('A', {}), mcp.call('B', {}), mcp.call('C', {})];\n" +
  'return (await Promise.all(p)).map((r) => [r.content[0].text, r.isError === true]);';

describe('the pump keeps up to its bound of calls in flight', () => {
  it('bound 2, three un-awaited calls: two sent before any answer, the third after the first', async () => {
    const run = await started(THREE, 2);
    assert.deepEqual(
      run.calls.map((call) => [call.id, call.name]),
      [
        [1, 'A'],
        [2, 'B'],
      ],
    );
    assert.equal(run.pump.answer(1, text('A')), true);
    assert.deepEqual(
      run.calls.map((call) => [call.id, call.name]),
      [
        [1, 'A'],
        [2, 'B'],
        [3, 'C'],
      ],
    );
    assert.equal(run.pump.answer(2, text('B')), true);
    assert.equal(run.pump.answer(3, text('C')), true);
    assert.deepEqual(await run.end, {
      type: 'done',
      result: [
        ['A', false],
        ['B', false],
        ['C', false],
      ],
      log: [],
    });
  });

  it('answers out of order reach their own calls', async () => {
    const run = await started(THREE, 3);
    assert.equal(run.calls.length, 3);
    assert.equal(run.pump.answer(3, text('C')), true);
    assert.equal(run.pump.answer(1, text('A')), true);
    assert.equal(run.pump.answer(2, text('B')), true);
    assert.deepEqual(await run.end, {
      type: 'done',
      result: [
        ['A', false],
        ['B', false],
        ['C', false],
      ],
      log: [],
    });
  });

  it('bound 1 sends one call at a time', async () => {
    const run = await started(THREE, 1);
    assert.deepEqual(
      run.calls.map((call) => call.name),
      ['A'],
    );
    assert.equal(run.pump.answer(1, text('A')), true);
    assert.deepEqual(
      run.calls.map((call) => call.name),
      ['A', 'B'],
    );
    assert.equal(run.pump.answer(2, text('B')), true);
    assert.deepEqual(
      run.calls.map((call) => call.name),
      ['A', 'B', 'C'],
    );
    assert.equal(run.pump.answer(3, text('C')), true);
    assert.equal((await run.end).type, 'done');
  });

  it('one answer with isError leaves the others answered', async () => {
    const run = await started(THREE, 3);
    assert.equal(run.pump.answer(2, text('B', true)), true);
    assert.equal(run.pump.answer(1, text('A')), true);
    assert.equal(run.pump.answer(3, text('C')), true);
    assert.deepEqual(await run.end, {
      type: 'done',
      result: [
        ['A', false],
        ['B', true],
        ['C', false],
      ],
      log: [],
    });
  });

  it('the run settles only after the last answer', async () => {
    const run = await started(
      "mcp.call('A', {}); mcp.call('B', {}); mcp.call('C', {}); return 1;",
      3,
    );
    assert.equal(run.calls.length, 3);
    assert.equal(run.pump.answer(2, text('B')), true);
    assert.equal(run.pump.answer(3, text('C')), true);
    await turn();
    assert.equal(run.ended(), undefined);
    assert.equal(run.pump.answer(1, text('A')), true);
    assert.deepEqual(await run.end, { type: 'done', result: 1, log: [] });
  });

  it('an answer to an id not in flight is refused', async () => {
    const run = await started(THREE, 2);
    assert.equal(run.pump.answer(3, text('C')), false);
    assert.equal(run.pump.answer(1, text('A')), true);
    assert.equal(run.pump.answer(1, text('A')), false);
    assert.equal(run.pump.answer(2, text('B')), true);
    assert.equal(run.pump.answer(3, text('C')), true);
    assert.equal((await run.end).type, 'done');
  });
});

describe("mcp.call's third argument names the session", () => {
  it('absent options send session 0; { session: 3 } sends 3; an undefined session is 0', async () => {
    const run = await started(
      "mcp.call('A', {}); mcp.call('B', {}, { session: 3 }); mcp.call('C', {}, undefined); mcp.call('D', {}, { session: undefined }); return 1;",
      4,
    );
    assert.deepEqual(
      run.calls.map((call) => [call.name, call.session]),
      [
        ['A', 0],
        ['B', 3],
        ['C', 0],
        ['D', 0],
      ],
    );
    for (const id of [1, 2, 3, 4]) run.pump.answer(id, text('ok'));
    assert.equal((await run.end).type, 'done');
  });

  const MALFORMED: readonly [string, string][] = [
    ['null', 'null'],
    ['a number', '3'],
    ['a string', "'1'"],
    ['an array', '[]'],
    ['an unknown key', '{ sesion: 1 }'],
    ['an unknown key beside session', '{ session: 1, other: 2 }'],
    ['a negative session', '{ session: -1 }'],
    ['a fractional session', '{ session: 1.5 }'],
    ['a string session', "{ session: '1' }"],
    ['a null session', '{ session: null }'],
    ['NaN', '{ session: NaN }'],
    ['a function', '() => 1'],
  ];
  for (const [title, options] of MALFORMED) {
    it(`${title} rejects in the script with a TypeError of the fixed words; nothing is sent`, async () => {
      const run = await started(
        `try { await mcp.call('A', {}, ${options}); return 'no refusal'; } catch (e) { return [e instanceof TypeError, e.message]; }`,
        2,
      );
      assert.deepEqual(await run.end, {
        type: 'done',
        result: [true, CALL_OPTIONS_REFUSAL],
        log: [],
      });
      assert.deepEqual(run.calls, []);
    });
  }
});

describe('mcp.parallelCalls is the run’s bound of calls in flight', () => {
  for (const bound of [1, 3, 16]) {
    it(`bound ${bound}: a number the script reads, and cannot change`, async () => {
      const run = await started(
        [
          'const seen = mcp.parallelCalls;',
          'try { mcp.parallelCalls = 99; } catch {}',
          'delete mcp.parallelCalls;',
          'return [seen, mcp.parallelCalls, typeof mcp.parallelCalls];',
        ].join('\n'),
        bound,
      );
      assert.deepEqual(await run.end, {
        type: 'done',
        result: [bound, bound, 'number'],
        log: [],
      });
    });
  }
});

describe('mcp.temporaryObjects', () => {
  it('is the start status, frozen; absent, none allowed', async () => {
    const told = await started(
      [
        'try { mcp.temporaryObjects.allowed = false; } catch {}',
        'return [mcp.temporaryObjects, Object.isFrozen(mcp.temporaryObjects)];',
      ].join('\n'),
      1,
      undefined,
      JSON.stringify({ allowed: true, package: '$TMP', prefix: 'ZCL_TMP_' }),
    );
    assert.deepEqual(await told.end, {
      type: 'done',
      result: [{ allowed: true, package: '$TMP', prefix: 'ZCL_TMP_' }, true],
      log: [],
    });
    const none = await started('return mcp.temporaryObjects;', 1);
    assert.deepEqual(await none.end, {
      type: 'done',
      result: { allowed: false, package: '', prefix: '' },
      log: [],
    });
  });
});

describe('mcp.writes', () => {
  it('is the start value, read-only; absent, false', async () => {
    const script = [
      "const own = Object.getOwnPropertyDescriptor(mcp, 'writes');",
      'try { mcp.writes = !mcp.writes; } catch {}',
      'return [mcp.writes, typeof mcp.writes, own.writable, own.configurable];',
    ].join('\n');
    for (const writes of [true, false]) {
      const told = await started(script, 1, undefined, undefined, writes);
      assert.deepEqual(await told.end, {
        type: 'done',
        result: [writes, 'boolean', false, false],
        log: [],
      });
    }
    const none = await started(script, 1);
    assert.deepEqual(await none.end, {
      type: 'done',
      result: [false, 'boolean', false, false],
      log: [],
    });
  });
});

describe('mcp.capabilities()', () => {
  const MAP = JSON.stringify({
    'datapreview/freestyle': { state: 'served', accepts: [] },
    'oo/classrun': { state: 'not-served' },
  });

  it('answers the start map, a fresh copy at each call; absent, {}', async () => {
    const script = [
      'const first = mcp.capabilities();',
      "first['oo/classrun'].state = 'served';",
      'const second = mcp.capabilities();',
      "return [typeof mcp.capabilities, second['oo/classrun'].state, second['datapreview/freestyle'].state, first === second];",
    ].join('\n');
    const told = await started(script, 1, undefined, undefined, false, MAP);
    assert.deepEqual(await told.end, {
      type: 'done',
      result: ['function', 'not-served', 'served', false],
      log: [],
    });
    const none = await started('return mcp.capabilities();', 1);
    assert.deepEqual(await none.end, { type: 'done', result: {}, log: [] });
  });
});

describe('mcp.rfcCall and mcp.rfc', () => {
  const RFC = JSON.stringify({ connected: true, modules: ['STFC_CONNECTION'] });

  it('mcp.rfc is the start status, frozen; absent, no connection and no module', async () => {
    const script =
      'try { mcp.rfc.connected = false; } catch {}\n' +
      "try { mcp.rfc.modules.push('X'); } catch {}\n" +
      'return [mcp.rfc.connected, mcp.rfc.modules, Object.isFrozen(mcp.rfc)];';
    const told = await started(script, 1, RFC);
    assert.deepEqual(await told.end, {
      type: 'done',
      result: [true, ['STFC_CONNECTION'], true],
      log: [],
    });
    const none = await started('return mcp.rfc;', 1);
    assert.deepEqual(await none.end, {
      type: 'done',
      result: { connected: false, modules: [] },
      log: [],
    });
  });

  it('sends an rfc call numbered with the tool calls and resolves with its outputs', async () => {
    const script =
      "const a = mcp.call('A', {});\n" +
      "const r = mcp.rfcCall('STFC_CONNECTION', { REQUTEXT: 'hi' });\n" +
      'return [(await a).content[0].text, await r];';
    const run = await started(script, 2, RFC);
    assert.deepEqual(
      run.rfcCalls.map((call) => [call.id, call.module, call.parameters]),
      [[2, 'STFC_CONNECTION', { REQUTEXT: 'hi' }]],
    );
    // An answer of the other kind is no answer to it.
    assert.equal(run.pump.answer(2, text('X')), false);
    assert.equal(run.pump.answer(1, text('A')), true);
    assert.equal(
      run.pump.answer(
        2,
        JSON.stringify({ outputs: { ECHOTEXT: 'hi' } }),
        'rfc',
      ),
      true,
    );
    assert.deepEqual(await run.end, {
      type: 'done',
      result: ['A', { ECHOTEXT: 'hi' }],
      log: [],
    });
  });

  it('a failure rejects with an Error carrying its members; unhandled, it fails the run in its words', async () => {
    const failure = {
      reason: 'rfc_call_failed',
      message: 'rfc_call_failed: the function module call failed: NOT_FOUND',
      key: 'NOT_FOUND',
      messageClass: 'ZZ',
      messageType: 'E',
      messageNumber: '001',
      messageVariables: ['a', 'b', '', ''],
    };
    const caught =
      "try { await mcp.rfcCall('STFC_CONNECTION'); } catch (e) {\n" +
      '  return [e instanceof Error, e.message, e.reason, e.key, e.messageClass, e.messageType, e.messageNumber, e.messageVariables];\n' +
      '}';
    const run = await started(caught, 1, RFC);
    assert.deepEqual(run.rfcCalls[0]?.parameters, {});
    run.pump.answer(1, JSON.stringify({ error: failure }), 'rfc');
    assert.deepEqual(await run.end, {
      type: 'done',
      result: [
        true,
        failure.message,
        'rfc_call_failed',
        'NOT_FOUND',
        'ZZ',
        'E',
        '001',
        ['a', 'b', '', ''],
      ],
      log: [],
    });
    const unhandled = await started(
      "return await mcp.rfcCall('STFC_CONNECTION', {});",
      1,
      RFC,
    );
    unhandled.pump.answer(1, JSON.stringify({ error: failure }), 'rfc');
    const end = await unhandled.end;
    assert.equal(end.type, 'failed');
    assert.equal(end.type === 'failed' && end.error.message, failure.message);
  });

  it('a module that is not a string, or parameters that are not an object, reject with fixed words, nothing sent', async () => {
    const script =
      'const words = [];\n' +
      'for (const args of [[1, {}], [undefined], ["M", []], ["M", "x"]]) {\n' +
      '  try { await mcp.rfcCall(...args); } catch (e) { words.push(e.message); }\n' +
      '}\n' +
      'return words;';
    const run = await started(script, 1, RFC);
    assert.deepEqual(await run.end, {
      type: 'done',
      result: [
        RFC_MODULE_REFUSAL,
        RFC_MODULE_REFUSAL,
        RFC_PARAMETERS_REFUSAL,
        RFC_PARAMETERS_REFUSAL,
      ],
      log: [],
    });
    assert.deepEqual(run.rfcCalls, []);
  });
});
