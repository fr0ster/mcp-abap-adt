/**
 * The shared front of a script's call on every path (spec §2.2–2.3, §4.0,
 * §5, §8.3): what a run captures from the strategy at its start, and the
 * order a call meets — the embedder's tools (in their session's turn), the
 * path's map, the library's exclusions, the call's place in its session's
 * order, then in the session's turn the strategy's `admit` and the abort
 * check — before the path's own execution.
 */
import { readsByAction } from '../access/compactReadOnlyTools';
import type { HandlerEntry } from '../handlers/interfaces';
import { isJsonObject, type JsonValue, jsonOf } from '../json';
import { readSafely } from '../readSafely';
import { raceRequestSignal, throwIfRequestAborted } from '../requestSignal';
import { refused, scriptExclusion } from './exclusions';
import {
  EMBEDDER_TOOL_FAILED_WORDS,
  type EmbedderScriptRunTools,
  type EmbedderScriptTool,
  embedderAnswer,
  type IScriptTools,
  type ScriptCaller,
  type ScriptToolAnswer,
} from './scriptTools';
import type { ScriptedRun } from './start';

/**
 * Whether a tool declares that it changes nothing: a resource tool, which
 * changes no SAP object, or one of the read-only tool set
 * (`readOnlyToolNames`, `readOnly`). What a script's call states as
 * `readOnly` to the strategy.
 */
export function declaredReadOnly(
  entry: Pick<HandlerEntry, 'scriptResource'>,
  name: string,
  readOnly: ReadonlySet<string>,
): boolean {
  return entry.scriptResource === true || readOnly.has(name);
}

/** One tool of a path's library-tool map (spec §4.0). */
export interface MappedTool {
  readonly entry: Pick<
    HandlerEntry,
    | 'connectionless'
    | 'scriptExcluded'
    | 'scriptResource'
    | 'scriptRunStart'
    | 'scriptDebugger'
  >;
  readonly readOnly: boolean;
}

/**
 * Reads the strategy once (spec §2.3): `admit` captured with its receiver,
 * the embedder's tools listed once with the starting call's `signal` (§5)
 * — the run's tools and the run's dispatcher, kept with its receiver (the
 * answer). A name in the path's map, an empty or repeated name, a `list`
 * that throws, or an answer whose `tools` is not an array or whose `call`
 * is not a function refuses the start; an abort ends it with
 * `RequestAbortedError`, a late answer ignored.
 */
export async function captureScriptTools(
  tools: IScriptTools,
  caller: ScriptCaller,
  map: ReadonlyMap<string, MappedTool>,
  signal: AbortSignal,
): Promise<
  | ScriptedRun
  | { refused: 'script_tool_name_conflict' | 'script_tools_unavailable' }
> {
  const strategy = tools;
  const admit = strategy.admit.bind(strategy);
  const embedderTools = strategy.embedderTools;
  if (embedderTools === undefined) return { caller, admit };
  throwIfRequestAborted(signal);
  let answer: unknown;
  try {
    answer = await raceRequestSignal(
      new Promise<unknown>((resolve) =>
        resolve(embedderTools.list(caller, { signal })),
      ),
      signal,
    );
  } catch {
    // An abort is decided by the signal alone, never by the error's look.
    throwIfRequestAborted(signal);
    return { refused: 'script_tools_unavailable' };
  }
  throwIfRequestAborted(signal);
  // The embedder's answer: read as data; anything it throws while read
  // (a revoked proxy, a getter) refuses the start like a malformed answer.
  let run: EmbedderRun | undefined;
  try {
    run = embedderRunOf(answer);
  } catch {
    run = undefined;
  }
  // Reading the answer may run the embedder's getters: an abort meanwhile
  // still ends the start.
  throwIfRequestAborted(signal);
  if (run === undefined) return { refused: 'script_tools_unavailable' };
  const { names, call } = run;
  for (const name of names.keys()) {
    if (map.has(name)) return { refused: 'script_tool_name_conflict' };
  }
  return {
    caller,
    admit,
    embedder: { names, call },
  };
}

/** A run's embedder part, as `list` answered it. */
type EmbedderRun = NonNullable<ScriptedRun['embedder']>;

/**
 * `list`'s answer read as data (spec §2.3): `tools` an array of named
 * tools, no name empty or repeated, the schema kept when it is a JSON
 * object; `call` a function, bound to the answer. Anything else:
 * `undefined`.
 */
function embedderRunOf(answer: unknown): EmbedderRun | undefined {
  const dispatcher = readSafely(answer, 'call');
  if (!isDispatcher(dispatcher)) return undefined;
  const listed = readSafely(answer, 'tools');
  if (!Array.isArray(listed)) return undefined;
  const length = readSafely(listed, 'length');
  if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0)
    return undefined;
  const names = new Map<string, EmbedderScriptTool>();
  for (let index = 0; index < length; index += 1) {
    const tool = readSafely(listed, String(index));
    const name = readSafely(tool, 'name');
    if (typeof name !== 'string' || name === '' || names.has(name)) {
      return undefined;
    }
    const schema = jsonOf(readSafely(tool, 'inputSchema'));
    names.set(name, {
      name,
      inputSchema: schema !== undefined && isJsonObject(schema) ? schema : {},
    });
  }
  return { names, call: dispatcher.bind(answer) };
}

/** Whether the embedder's answered `call` can be called (read as data). */
function isDispatcher(value: unknown): value is EmbedderScriptRunTools['call'] {
  return typeof value === 'function';
}

/** The words of a name not in the path's map (spec §8.3). */
export function notOfferedWords(tool: string): string {
  return `${tool} is not a tool of this channel; nothing was sent`;
}

/**
 * A call's place in the order of the session it names (spec "Connections"),
 * held from the moment the call is placed until it answers.
 */
export interface SessionPlace {
  /** The call answered (or was refused): the session's next call goes. */
  release(): void;
}

/**
 * The library steps' options: `notOfferedWords` — an unknown name is
 * answered `not a tool of this channel` (only on the paths an exporter
 * configured; the 26.2.0 server path leaves it to `execute`) —;
 * `ownStateHandle` — the run's own state's handle, for the debugger tools'
 * `state_handle` —; `place` —
 * takes the call's place in its session's order, at once, in the order the
 * calls came, and settles once the session's turn is the call's
 * (`RequestAbortedError` once the call's signal is aborted).
 */
export interface LibraryDispatchOptions<P extends SessionPlace> {
  readonly notOfferedWords: boolean;
  place(signal: AbortSignal): Promise<P>;
  /**
   * The handle of the run's own state, where the path gives a run one (the
   * strategy-backed server): the only `state_handle` a debugger tool's call
   * may give (`scriptExclusion`). Absent (the exporter's paths, which serve
   * no debugger): the argument is refused on every tool.
   */
  readonly ownStateHandle?: (() => string) | undefined;
}

/**
 * One call of a script (spec §4.0, steps 1–5, then `execute` as the path
 * executes a model's call): the embedder's tool (`embedderDispatch`), else
 * the library's (`libraryDispatch`).
 */
export function scriptedDispatch<P extends SessionPlace>(
  scripted: ScriptedRun,
  map: ReadonlyMap<string, MappedTool>,
  name: string,
  args: JsonValue,
  signal: AbortSignal,
  execute: (signal: AbortSignal, place: P) => Promise<ScriptToolAnswer>,
  options: LibraryDispatchOptions<P>,
): Promise<ScriptToolAnswer> {
  return (
    embedderDispatch(scripted, name, args, signal, options.place) ??
    libraryDispatch(scripted, map, name, args, signal, execute, options)
  );
}

/**
 * Step 1 (spec §4.0, §5): a name the run captured is the embedder's tool,
 * called through the run's own dispatcher (answered by `list` at the run's
 * start) with the run's call signal — `undefined` for any other name. The
 * call takes its place in its session's order first (`place`), at once,
 * before anything is awaited, as a library tool's does: calls on one
 * session, the embedder's and the library's alike, run in the order the
 * script made them; the turn is given back when the call answers. The call
 * is raced with `signal` (no timeout): once a stop aborts it, it ends
 * `RequestAbortedError` without waiting for the embedder. A path calls it
 * outside the run's owner and request scope (§4.4: only the library's steps
 * run there; the place opens no connection), so a connection the embedder's
 * tool opens is never the run's.
 */
export function embedderDispatch<P extends SessionPlace>(
  scripted: ScriptedRun,
  name: string,
  args: JsonValue,
  signal: AbortSignal,
  place: (signal: AbortSignal) => Promise<P>,
): Promise<ScriptToolAnswer> | undefined {
  const embedder = scripted.embedder;
  if (embedder?.names.has(name) !== true) return undefined;
  // The call's place in its session's order, taken now — in the order the
  // calls came —, its turn awaited below.
  const placed = place(signal);
  return (async () => {
    let held: P | undefined;
    try {
      held = await placed;
      // A stop that came while the call waited for its turn: nothing asked.
      throwIfRequestAborted(signal);
      // Raced with the run's call signal, no timer: a stop or the host's
      // shutdown ends the call at once whether the embedder's tool settles
      // or not; a late answer, or a late rejection, is ignored.
      return embedderAnswer(
        name,
        await raceRequestSignal(
          new Promise<unknown>((resolve) =>
            resolve(embedder.call(name, args, { signal })),
          ),
          signal,
        ),
      );
    } catch {
      // An abort is decided by the signal alone, never by the error's look.
      throwIfRequestAborted(signal);
      return refused(EMBEDDER_TOOL_FAILED_WORDS(name));
    } finally {
      held?.release();
    }
  })();
}

/**
 * Steps 2–5, then `execute` (spec §4.0): the library's tool of `name`. The
 * refusals that need nothing of the session — an unknown name, the
 * exclusions — answer first; then the call takes its place in its
 * session's order (`options.place`), at once, before anything is awaited, so
 * calls on one session run in the order the script made them whatever order
 * the strategy's `admit` settles in; the strategy, the abort check and
 * `execute` run in the session's turn, which is given back when the call
 * answers, whatever it answered or threw.
 */
export async function libraryDispatch<P extends SessionPlace>(
  scripted: ScriptedRun,
  map: ReadonlyMap<string, MappedTool>,
  name: string,
  args: JsonValue,
  signal: AbortSignal,
  execute: (signal: AbortSignal, place: P) => Promise<ScriptToolAnswer>,
  options: LibraryDispatchOptions<P>,
): Promise<ScriptToolAnswer> {
  // 2. Not in the map.
  const mapped = map.get(name);
  if (mapped === undefined && options.notOfferedWords) {
    return refused(notOfferedWords(name));
  }
  // 3. The exclusions: the strategy is not consulted.
  if (mapped !== undefined) {
    const excluded = scriptExclusion(
      mapped.entry,
      name,
      args,
      options.ownStateHandle,
    );
    if (excluded !== undefined) return excluded;
  }
  // The call's place in its session's order, taken now — in the order the
  // calls came —, its turn awaited below.
  const placed = options.place(signal);
  let place: P | undefined;
  try {
    place = await placed;
    // A stop that came while the call waited for its turn: nothing asked.
    throwIfRequestAborted(signal);
    if (mapped === undefined) return await execute(signal, place);
    // 4. The strategy, in the session's turn — raced with the call's signal
    // (no timer), so an `admit` that never settles holds the turn only until
    // a stop: the turn comes back, nothing sent; a late answer is ignored.
    let verdict: Awaited<ReturnType<ScriptedRun['admit']>>;
    try {
      verdict = await raceRequestSignal(
        new Promise<Awaited<ReturnType<ScriptedRun['admit']>>>((resolve) =>
          resolve(
            scripted.admit(
              {
                name,
                args,
                // A group's read action is a read, its tool's other
                // actions beside it (`readsByAction`).
                readOnly: mapped.readOnly || readsByAction(name, args),
                caller: scripted.caller,
              },
              { signal },
            ),
          ),
        ),
        signal,
      );
    } catch {
      // An abort is decided by the signal alone, never by the error's look.
      throwIfRequestAborted(signal);
      return refused(
        `the admission of ${name} could not decide; nothing was sent`,
      );
    }
    if (!verdict.allowed) {
      return refused(
        `${name} cannot be called from this script: ${verdict.words}; nothing was sent`,
      );
    }
    // 5. A stop that came during `admit` ends here, nothing sent.
    throwIfRequestAborted(signal);
    return await execute(signal, place);
  } finally {
    place?.release();
  }
}
