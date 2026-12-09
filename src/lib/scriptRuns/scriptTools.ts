/**
 * What a script may call: the strategy's contract (`IScriptTools`), its
 * default, and the check of an embedder tool's answer (spec §2).
 */
import type { CallAnswer } from '../../embeddable/admission/admitAndExecute';
import { isStrictJsonObject, type JsonObject, type JsonValue } from '../json';
import { readSafely } from '../readSafely';
import type { Awaitable } from './contract';

/** Who runs the script: the SAP identity of the starting call's connection. */
export interface ScriptCaller {
  readonly system: string;
  readonly client: string;
  readonly user: string;
}

/** A tool's answer to a script: what every library tool gives a script. */
export type ScriptToolAnswer = CallAnswer;

export interface ScriptToolCall {
  /** A library tool of this path's map, script-eligible. */
  readonly name: string;
  /** As the script sent them, after the JSON rule. */
  readonly args: JsonValue;
  /** The tool changes nothing. */
  readonly readOnly: boolean;
  readonly caller: ScriptCaller;
}

export type ScriptToolVerdict =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly words: string };

export interface EmbedderScriptTool {
  readonly name: string;
  readonly inputSchema: JsonObject;
}

/**
 * One run's reach into the embedder's tools, answered by `list` inside that
 * run's starting call: the run keeps both for its whole life.
 */
export interface EmbedderScriptRunTools {
  /** The embedder's tools this run's script may call; empty: none. */
  readonly tools: readonly EmbedderScriptTool[];
  /**
   * This run's dispatcher: runs one call of a listed tool — checks it,
   * executes it, answers it, a refusal or failure as `isError`. Called for
   * every call of the run's script to a name in `tools`, which may come after
   * the starting call has answered: what it needs of that call (who calls,
   * with what rights) is captured in `list`, never read from an ambient
   * context. No timeout is applied: the script waits for
   * as long as it takes. A stop or the host's `killAll()` aborts `signal`
   * and ends the run without waiting for this call, its late answer
   * ignored — honour `signal`.
   */
  call(
    name: string,
    args: JsonValue,
    options: { signal: AbortSignal },
  ): Awaitable<ScriptToolAnswer>;
}

/**
 * The embedder's own tools, reachable from a script. Fixed where the
 * strategy is given (an exporter takes it at construction); what a run
 * reaches is decided at that run's start, by `list`. `RunScript`'s
 * read-only scope depends on whether this is given at all, never on what
 * `list` answers.
 */
export interface IEmbedderScriptTools {
  /**
   * Asked once at each run's start, inside the starting call's context and
   * with its `signal`: that run's tools and its dispatcher.
   */
  list(
    caller: ScriptCaller,
    options: { signal: AbortSignal },
  ): Awaitable<EmbedderScriptRunTools>;
}

export interface IScriptTools {
  /** Whether a script may call this library tool. */
  admit(
    call: ScriptToolCall,
    options: { signal: AbortSignal },
  ): Awaitable<ScriptToolVerdict>;
  /**
   * The embedder's own tools, reachable from a script; absent: none — and
   * then RunScript may be read-only (`reads`).
   */
  readonly embedderTools?: IEmbedderScriptTools | undefined;
}

/** The default: admits every call that reaches it and offers no embedder tools. */
export function defaultScriptTools(): IScriptTools {
  return { admit: () => ({ allowed: true }) };
}

/** Words of a call whose embedder tool threw or rejected. */
export const EMBEDDER_TOOL_FAILED_WORDS = (tool: string): string =>
  `the embedder's tool ${tool} failed without an answer`;

const NOT_AN_ANSWER_WORDS = (tool: string): string =>
  `the embedder's tool ${tool} answered something that is not a tool answer`;

function refusal(tool: string): ScriptToolAnswer {
  return {
    content: [{ type: 'text', text: NOT_AN_ANSWER_WORDS(tool) }],
    isError: true,
  };
}

/**
 * The embedder's answer, checked (spec §2.1): it comes from outside the type
 * system. A fresh answer is built from the recognised fields only; a malformed
 * one is refused as `isError` naming the tool; every other field is dropped.
 */
export function embedderAnswer(tool: string, raw: unknown): ScriptToolAnswer {
  const content = readSafely(raw, 'content');
  if (!Array.isArray(content)) return refusal(tool);
  const length = readSafely(content, 'length');
  if (typeof length !== 'number') return refusal(tool);
  const entries: { type: 'text'; text: string }[] = [];
  for (let index = 0; index < length; index += 1) {
    const entry = readSafely(content, String(index));
    if (typeof entry !== 'object' || entry === null) return refusal(tool);
    const type = readSafely(entry, 'type');
    const text = readSafely(entry, 'text');
    if (type !== 'text' || typeof text !== 'string') return refusal(tool);
    entries.push({ type: 'text', text });
  }
  const isError = readSafely(raw, 'isError');
  if (isError !== undefined && isError !== true) return refusal(tool);
  const structured = readSafely(raw, 'structuredContent');
  if (structured !== undefined && !isStrictJsonObject(structured))
    return refusal(tool);
  return {
    content: entries,
    ...(isError === true ? { isError: true as const } : {}),
    ...(structured === undefined ? {} : { structuredContent: structured }),
  };
}
