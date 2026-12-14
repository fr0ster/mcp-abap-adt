/**
 * Runs a library script as the server runs it — its body an async function
 * in QuickJS (quickjs-wasi), through script-runs' own job pump — against a
 * fake server in this process. The fake answers each session's calls one at
 * a time, in the order they came, each a turn of the event loop later, and
 * records when each call's turn began and ended on a logical clock, so a
 * test sees which calls were in flight together.
 */
import { readFileSync } from 'node:fs';
import { ScriptPump } from '../../../script-runs/src/runner/pump';
import { QUICKJS_STACK_BYTES } from '../../../script-runs/src/runner/threads';
import type {
  ChildToParent,
  JsonObject,
  JsonValue,
} from '../../../script-runs/src/runner/wire';
import type { FixtureServer } from './fixtures/analyticsCorpus';

type Call = Extract<ChildToParent, { type: 'call' }>;
type End = Extract<ChildToParent, { type: 'done' | 'failed' }>;

/** The calls in flight at most, as the server's default bound: the script's `mcp.parallelCalls`. */
const BOUND = 16;

/**
 * The result of running `script` with `args` against `server`: the value it
 * returned. A failed run throws its error's message.
 */
export async function runScript(
  script: string,
  args: JsonObject,
  server: FixtureServer,
  bound: number = BOUND,
): Promise<JsonValue | undefined> {
  const engine = await import('quickjs-wasi');
  const vm = await engine.QuickJS.create({
    wasm: readFileSync(require.resolve('quickjs-wasi/quickjs.wasm')),
    maxStackSize: QUICKJS_STACK_BYTES,
  });
  let clock = 0;
  const queues = new Map<number, Call[]>();
  const busy = new Set<number>();
  let resolveEnd: (end: End) => void = () => undefined;
  const ended = new Promise<End>((resolve) => {
    resolveEnd = resolve;
  });
  let pump: ScriptPump | undefined;

  /** Starts the next call of `session` when the session is idle. */
  const turn = (session: number): void => {
    if (busy.has(session)) return;
    const call = queues.get(session)?.shift();
    if (call === undefined) return;
    busy.add(session);
    clock += 1;
    const recorded = {
      name: call.name,
      args: call.args,
      session,
      start: clock,
      end: clock,
    };
    server.calls.push(recorded);
    setImmediate(() => {
      server.answer(call.name, call.args).then(
        (result) => {
          clock += 1;
          recorded.end = clock;
          busy.delete(session);
          pump?.answer(call.id, JSON.stringify(result));
          turn(session);
        },
        (thrown: unknown) =>
          resolveEnd({
            type: 'failed',
            error: { message: `the fake server threw: ${String(thrown)}` },
            log: [],
          }),
      );
    });
  };

  pump = new ScriptPump(
    vm,
    { JSException: engine.JSException },
    {
      sendCall: (message) => {
        const queue = queues.get(message.session) ?? [];
        queue.push(message);
        queues.set(message.session, queue);
        turn(message.session);
      },
      end: (message) => resolveEnd(message),
      fault: (thrown) => {
        throw new Error(`a fault of the runner: ${String(thrown)}`);
      },
      serverGone: () => false,
    },
    bound,
  );
  pump.start(script, JSON.stringify(args));
  const end = await ended;
  if (end.type === 'failed') {
    throw new Error(`the script failed: ${end.error.message}`);
  }
  return end.result;
}

/** Whether two recorded calls were in flight together on distinct keys. */
export function overlapOnDistinctKeys(
  calls: readonly { session: number; start: number; end: number }[],
): boolean {
  return calls.some((a, i) =>
    calls.some(
      (b, j) =>
        i < j && a.session !== b.session && a.start < b.end && b.start < a.end,
    ),
  );
}
