/**
 * The shared front of a script's call on every path (spec §2.2–2.3, §4.0,
 * §5, §8.3): what a run captures from the strategy at its start, and the
 * order a call meets — the embedder's tools, the path's map, the library's
 * exclusions, the strategy's `admit`, the abort check — before the path's own
 * execution.
 */
import type { HandlerEntry } from '../handlers/interfaces';
import { isJsonObject, type JsonValue, jsonOf } from '../json';
import { readSafely } from '../readSafely';
import { raceRequestSignal, throwIfRequestAborted } from '../requestSignal';
import { refused, scriptExclusion } from './exclusions';
import {
  EMBEDDER_TOOL_FAILED_WORDS,
  type EmbedderScriptTool,
  embedderAnswer,
  type IScriptTools,
  type ScriptCaller,
  type ScriptToolAnswer,
} from './scriptTools';
import type { ScriptedRun } from './start';

/** One tool of a path's library-tool map (spec §4.0). */
export interface MappedTool {
  readonly entry: Pick<HandlerEntry, 'connectionless' | 'scriptExcluded'>;
  readonly readOnly: boolean;
}

/**
 * Reads the strategy once (spec §2.3): `admit` and `embedderTools.call` are
 * captured with their receivers, the embedder's tools listed once with the
 * starting call's `signal` (§5). A name in the path's map, an empty or
 * repeated name, or a `list` that throws refuses the start; an abort ends it
 * with `RequestAbortedError`, a late answer ignored.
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
  const call = embedderTools.call.bind(embedderTools);
  throwIfRequestAborted(signal);
  let listed: readonly EmbedderScriptTool[];
  try {
    listed = await raceRequestSignal(
      new Promise<readonly EmbedderScriptTool[]>((resolve) =>
        resolve(embedderTools.list(caller, { signal })),
      ),
      signal,
    );
  } catch (error) {
    // An abort is decided by the signal alone, never by the error's look.
    throwIfRequestAborted(signal);
    return { refused: 'script_tools_unavailable' };
  }
  throwIfRequestAborted(signal);
  const names = new Map<string, EmbedderScriptTool>();
  try {
    for (const tool of listed) {
      // The embedder's answer: read as data.
      const name = readSafely(tool, 'name');
      if (typeof name !== 'string' || name === '' || names.has(name)) {
        return { refused: 'script_tools_unavailable' };
      }
      const schema = jsonOf(readSafely(tool, 'inputSchema'));
      names.set(name, {
        name,
        inputSchema: schema !== undefined && isJsonObject(schema) ? schema : {},
      });
    }
  } catch {
    return { refused: 'script_tools_unavailable' };
  }
  for (const name of names.keys()) {
    if (map.has(name)) return { refused: 'script_tool_name_conflict' };
  }
  return { caller, admit, embedder: { names, call } };
}

/** The words of a name not in the path's map (spec §8.3). */
export function notOfferedWords(tool: string): string {
  return `${tool} is not a tool of this channel; nothing was sent`;
}

/**
 * One call of a script (spec §4.0, steps 1–5, then `execute` as the path
 * executes a model's call): the embedder's tool (`embedderDispatch`), else
 * the library's (`libraryDispatch`).
 */
export function scriptedDispatch(
  scripted: ScriptedRun,
  map: ReadonlyMap<string, MappedTool>,
  name: string,
  args: JsonValue,
  signal: AbortSignal,
  execute: (signal: AbortSignal) => Promise<ScriptToolAnswer>,
  options: { notOfferedWords: boolean },
): Promise<ScriptToolAnswer> {
  return (
    embedderDispatch(scripted, name, args, signal) ??
    libraryDispatch(scripted, map, name, args, signal, execute, options)
  );
}

/**
 * Step 1 (spec §4.0, §5): a name the run captured is the embedder's tool,
 * called with the run's call signal and its caller — `undefined` for any
 * other name. The call is raced with `signal` (no timeout): once a stop
 * aborts it, it ends `RequestAbortedError` without waiting for the
 * embedder. A path calls it outside the run's owner and request scope
 * (§4.4: only the library's steps run there), so a connection the
 * embedder's tool opens is never the run's.
 */
export function embedderDispatch(
  scripted: ScriptedRun,
  name: string,
  args: JsonValue,
  signal: AbortSignal,
): Promise<ScriptToolAnswer> | undefined {
  const embedder = scripted.embedder;
  if (embedder?.names.has(name) !== true) return undefined;
  return (async () => {
    try {
      // Raced with the run's call signal, no timer: a stop or the host's
      // shutdown ends the call at once whether the embedder's tool settles
      // or not; a late answer, or a late rejection, is ignored.
      return embedderAnswer(
        name,
        await raceRequestSignal(
          new Promise<unknown>((resolve) =>
            resolve(
              embedder.call(name, args, { signal, caller: scripted.caller }),
            ),
          ),
          signal,
        ),
      );
    } catch {
      // An abort is decided by the signal alone, never by the error's look.
      throwIfRequestAborted(signal);
      return refused(EMBEDDER_TOOL_FAILED_WORDS(name));
    }
  })();
}

/**
 * Steps 2–5, then `execute` (spec §4.0): the library's tool of `name`.
 * `notOfferedWords`: an unknown name is answered `not a tool of this
 * channel` — only on the paths an exporter configured; the 26.2.0 server
 * path leaves it to `execute`.
 */
export async function libraryDispatch(
  scripted: ScriptedRun,
  map: ReadonlyMap<string, MappedTool>,
  name: string,
  args: JsonValue,
  signal: AbortSignal,
  execute: (signal: AbortSignal) => Promise<ScriptToolAnswer>,
  options: { notOfferedWords: boolean },
): Promise<ScriptToolAnswer> {
  // 2. Not in the map.
  const mapped = map.get(name);
  if (mapped === undefined) {
    return options.notOfferedWords
      ? refused(notOfferedWords(name))
      : execute(signal);
  }
  // 3. The exclusions: the strategy is not consulted.
  const excluded = scriptExclusion(mapped.entry, name, args);
  if (excluded !== undefined) return excluded;
  // 4. The strategy.
  let verdict: Awaited<ReturnType<ScriptedRun['admit']>>;
  try {
    verdict = await scripted.admit(
      { name, args, readOnly: mapped.readOnly, caller: scripted.caller },
      { signal },
    );
  } catch {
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
  return execute(signal);
}
