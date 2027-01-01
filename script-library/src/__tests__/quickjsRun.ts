/**
 * Runs a library script as the server runs it — its body an async function
 * in QuickJS (quickjs-wasi), through script-runs' own job pump — against a
 * fake server in this process. The fake answers each session's calls one at
 * a time, in the order they came, each a turn of the event loop later, and
 * records when each call's turn began and ended on a logical clock, so a
 * test sees which calls were in flight together.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  schemaProblems,
  scriptArgsProblems,
} from '@mcp-abap-adt/lib/embeddable';
import { ScriptPump } from '../../../script-runs/src/runner/pump';
import { QUICKJS_STACK_BYTES } from '../../../script-runs/src/runner/threads';
import type {
  ChildToParent,
  JsonObject,
  JsonValue,
} from '../../../script-runs/src/runner/wire';
import { shippedLibrary } from '../index';
import type { FixtureServer } from './fixtures/analysisCorpus';

type Call = Extract<ChildToParent, { type: 'call' }>;
type End = Extract<ChildToParent, { type: 'done' | 'failed' }>;

/** The calls in flight at most, as the server's default bound: the script's `mcp.parallelCalls`. */
const BOUND = 16;

/** What a run is told of its temporary objects (`mcp.temporaryObjects`). */
export type TemporaryStatus = {
  readonly allowed: boolean;
  readonly package: string;
  readonly prefix: string;
  /** Why none is allowed: ABAP Cloud, or no `--allow-workaround`. */
  readonly refused?: 'abap-cloud' | 'no-permission';
};

/** The permission as a server started with `--allow-workaround` on premise tells it. */
export const TEMPORARY_ALLOWED: TemporaryStatus = {
  allowed: true,
  package: '$TMP',
  prefix: 'ZCL_TMP_',
};

/** No permission: no temporary object may be created (no `--allow-workaround`). */
export const NO_TEMPORARY: TemporaryStatus = {
  allowed: false,
  package: '',
  prefix: '',
  refused: 'no-permission',
};

/** ABAP Cloud: no temporary class, whatever the permission (it has no local package). */
export const NO_TEMPORARY_CLOUD: TemporaryStatus = {
  allowed: false,
  package: '',
  prefix: '',
  refused: 'abap-cloud',
};

/**
 * A fake RFC destination: the modules its allow list holds, and the answer
 * of each call — the module's outputs, or a failure as `mcp.rfcCall`
 * rejects with it (`{ error: { message, reason, key?, … } }`).
 */
export type FakeRfc = {
  readonly modules: readonly string[];
  readonly calls: { module: string; parameters: JsonObject }[];
  readonly answer: (
    module: string,
    parameters: JsonObject,
  ) => { outputs: JsonObject } | { error: JsonObject };
};

/**
 * Where a script runs beside its fake server: the permission (default on),
 * an RFC destination (default none) and whether the server's set writes
 * (`mcp.writes`, default `false`, as on a server serving `ro`).
 */
export type RunEnvironment = {
  readonly temporary?: TemporaryStatus;
  readonly rfc?: FakeRfc;
  readonly writes?: boolean;
};

/**
 * The result of running `script` with `args` against `server`: the value it
 * returned. A failed run throws its error's message.
 */
export async function runScript(
  script: string,
  args: JsonObject,
  server: FixtureServer,
  bound: number = BOUND,
  environment: RunEnvironment = {},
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
      server.served(call.name, call.args, session).then(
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
        if (message.type !== 'call') {
          const rfc = environment.rfc;
          if (rfc === undefined) {
            throw new Error('a library script made an RFC call');
          }
          rfc.calls.push({
            module: message.module,
            parameters: message.parameters,
          });
          const answered = rfc.answer(message.module, message.parameters);
          setImmediate(() =>
            pump?.answer(message.id, JSON.stringify(answered), 'rfc'),
          );
          return;
        }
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
  // A shipped script's run is checked against its typed header: args its
  // @input refuses must make the script fail too (the server would refuse
  // them before the run), and its answer must match its @output.
  const shipped = SHIPPED.get(script);
  const argsRefused =
    shipped === undefined
      ? []
      : scriptArgsProblems(shipped.header.script, args);
  pump.start(
    script,
    JSON.stringify(args),
    JSON.stringify(
      environment.rfc === undefined
        ? { connected: false, modules: [] }
        : { connected: true, modules: environment.rfc.modules },
    ),
    JSON.stringify(environment.temporary ?? TEMPORARY_ALLOWED),
    environment.writes ?? false,
  );
  const end = await ended;
  if (end.type === 'failed') {
    throw new Error(`the script failed: ${end.error.message}`);
  }
  if (shipped !== undefined) {
    if (argsRefused.length > 0) {
      throw new Error(
        `the header's @input refuses args the script ran with: ${argsRefused.join('; ')}`,
      );
    }
    const output = shipped.header.script.output;
    if (output === undefined) {
      if (end.result !== undefined) {
        throw new Error(
          'the header declares no @output, and the script returned a value',
        );
      }
    } else {
      const problems =
        end.result === undefined
          ? ['result: none returned']
          : schemaProblems(output, end.result, 'result');
      if (problems.length > 0) {
        throw new Error(
          `the answer does not match the header's @output: ${problems.join('; ')}`,
        );
      }
    }
    // A script that declares stored resources answers by the library's
    // resource contract.
    const summary = output?.properties?.find((each) => each.name === 'summary');
    if (summary?.schema.properties?.some((each) => each.name === 'resources')) {
      const refusal = answerContractRefusal(end.result);
      if (refusal !== undefined) {
        throw new Error(`the answer breaks the contract: ${refusal}`);
      }
    }
    // Three workaround scripts and read-enhancements still answer them flat.
    if (output?.properties?.some((each) => each.name === 'resources')) {
      const refusal = storedRefusal(end.result);
      if (refusal !== undefined) {
        throw new Error(`the answer breaks the contract: ${refusal}`);
      }
    }
  }
  return end.result;
}

/** Every shipped script by its code: a run of one is checked against its header. */
const SHIPPED = new Map(
  shippedLibrary().scripts.map((each) => [each.code, each]),
);

/** A member of a JSON object, or `undefined`. */
function memberOf(
  value: JsonValue | undefined,
  key: string,
): JsonValue | undefined {
  return value !== null &&
    value !== undefined &&
    typeof value === 'object' &&
    !Array.isArray(value)
    ? value[key]
    : undefined;
}

/** Whether `value` is a non-empty one-line text. */
function oneLine(value: JsonValue | undefined): boolean {
  return typeof value === 'string' && value !== '' && !value.includes('\n');
}

/**
 * What breaks the library's answer contract in `answer` (the library
 * README, "What a script answers"), or `undefined`: exactly
 * `{ summary, data }`; what was not read is the first member of the
 * summary, each `{ what, why }`; the summary names what is stored
 * ({@link storedRefusal}).
 */
export function answerContractRefusal(
  result: JsonValue | undefined,
): string | undefined {
  if (Object.keys(result ?? {}).join() !== 'summary,data') {
    return `the answer is not { summary, data }: ${Object.keys(result ?? {}).join()}`;
  }
  const answer = memberOf(result, 'summary');
  const unread = memberOf(answer, 'unread');
  if (unread !== undefined) {
    if (Object.keys(answer ?? {})[0] !== 'unread') {
      return 'unread is not the first member of the summary';
    }
    if (!Array.isArray(unread) || unread.length === 0) {
      return 'unread names nothing';
    }
    for (const each of unread) {
      if (
        !oneLine(memberOf(each, 'what')) ||
        typeof memberOf(each, 'why') !== 'string'
      ) {
        return `an unread entry without what and why: ${JSON.stringify(each)}`;
      }
    }
  }
  return storedRefusal(answer);
}

/**
 * What breaks the words `answer` says of its stored resources, or
 * `undefined`: `resources` lists at least one resource, each
 * `{ uri, holds }` — a session or provider URI and one line saying what it
 * holds —, and `next` lists the steps that read on, each `{ read, for }` naming a listed
 * or earlier resource or `{ run, args, for }` naming a library script with
 * its arguments as an object.
 */
function storedRefusal(answer: JsonValue | undefined): string | undefined {
  const resources = memberOf(answer, 'resources');
  if (!Array.isArray(resources) || resources.length === 0) {
    return 'resources lists no resource';
  }
  for (const resource of resources) {
    const uri = memberOf(resource, 'uri');
    if (typeof uri !== 'string' || !uri.startsWith('mcp-abap://')) {
      return `a resource without its URI: ${JSON.stringify(resource)}`;
    }
    if (!oneLine(memberOf(resource, 'holds'))) {
      return `resource ${uri} says in no line what it holds`;
    }
  }
  const next = memberOf(answer, 'next');
  if (!Array.isArray(next) || next.length === 0) return 'next names no step';
  for (const step of next) {
    if (!oneLine(memberOf(step, 'for'))) {
      return `a next step says not what it is for: ${JSON.stringify(step)}`;
    }
    const read = memberOf(step, 'read');
    const run = memberOf(step, 'run');
    if ((read === undefined) === (run === undefined)) {
      return `a next step names neither or both of read and run: ${JSON.stringify(step)}`;
    }
    if (read !== undefined) {
      if (typeof read !== 'string' || !read.startsWith('mcp-abap://')) {
        return `a next read names no resource: ${JSON.stringify(step)}`;
      }
      continue;
    }
    const args = memberOf(step, 'args');
    if (
      typeof run !== 'string' ||
      !run.startsWith('mcp-abap://library/') ||
      args === null ||
      typeof args !== 'object' ||
      Array.isArray(args)
    ) {
      return `a next run names no library script with its arguments: ${JSON.stringify(step)}`;
    }
  }
  return undefined;
}

/** The `summary` of an answer that is exactly `{ summary, data }`. */
export function summaryOf(result: JsonValue | undefined): JsonObject {
  assert.deepEqual(Object.keys(result ?? {}), ['summary', 'data']);
  const summary = memberOf(result, 'summary');
  assert.ok(
    summary !== null && typeof summary === 'object' && !Array.isArray(summary),
  );
  return summary;
}

/** The rows an answer's data has under `name`; none where it has no such list. */
export function dataRowsOf(
  result: JsonValue | undefined,
  name: string,
): JsonObject[] {
  const rows = memberOf(memberOf(result, 'data'), name) ?? [];
  assert.ok(Array.isArray(rows), name);
  return rows.map((row) => {
    assert.ok(row !== null && typeof row === 'object' && !Array.isArray(row));
    return row;
  });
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

/** A recorded call: its tool, args, session key and logical start and end. */
interface Timed {
  readonly name: string;
  readonly args: JsonValue;
  readonly session: number;
  readonly start: number;
  readonly end: number;
}

/**
 * Whether a call `first` picks and a call `second` picks were in flight
 * together on distinct keys: one started before the other ended, both ways.
 */
export function inFlightTogether(
  calls: readonly Timed[],
  first: (call: Timed) => boolean,
  second: (call: Timed) => boolean,
): boolean {
  return calls.some(
    (a) =>
      first(a) &&
      calls.some(
        (b) =>
          b !== a &&
          second(b) &&
          a.session !== b.session &&
          a.start < b.end &&
          b.start < a.end,
      ),
  );
}

/** A resource as the fake keeps it: its text and description. */
interface Held {
  readonly text: string;
  readonly description: string | undefined;
}

/**
 * `value` as text with every URI of `resources` replaced by
 * `<description>`: two runs that wrote the same resources in another
 * order — so under other URIs — read the same.
 */
export function canonical(
  resources: ReadonlyMap<string, Held>,
  value: JsonValue | string | undefined,
): string {
  let text = typeof value === 'string' ? value : JSON.stringify(value);
  // The longest URI first: fixture-1 is a prefix of fixture-12.
  const uris = [...resources.keys()].sort((a, b) => b.length - a.length);
  for (const uri of uris) {
    text = text.split(uri).join(`<${resources.get(uri)?.description ?? '?'}>`);
  }
  return text;
}

/** Every resource of `resources`, canonical: its description and text, sorted. */
export function canonicalResources(
  resources: ReadonlyMap<string, Held>,
): string[] {
  return [...resources.values()]
    .map(
      (resource) =>
        `${resource.description ?? '?'}\n${canonical(resources, resource.text)}`,
    )
    .sort();
}
