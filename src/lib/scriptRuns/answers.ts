/**
 * The script-run tools' answers (spec §2, §4), shared by the full and the
 * compact names: the instance's port does the work; this turns its outcome
 * into the tool's answer — one JSON document per answer, the shapes of the
 * spec exactly, a refusal as the server's refusals are answered.
 */

import type { HandlerContext } from '../../handlers/interfaces';
import type { RunScriptsItem } from '../../handlers/script_run/handleRunScripts';
import { shutdownRefusalAnswer } from '../activeTools';
import {
  type FailureAnswer,
  failureAnswerPayload,
  failurePayload,
} from '../auth/answerFailure';
import { shutdownRefusal } from '../auth/failures';
import {
  ServerRefusal,
  scriptRunLimitWords,
  scriptUriRefusalCode,
  serverRefusalOf,
} from '../auth/serverRefusal';
import type { AnswerObject, JsonObject } from '../json';
import { throwIfRequestAborted } from '../requestSignal';
import {
  parseScriptHeader,
  scriptArgsProblems,
  scriptArgsRefusalWords,
  scriptHeaderRefusalWords,
} from '../scriptHeader';
import { return_error } from '../utils';
import type { CallScope } from './callRuns';
import type { ScriptRunAnswer, ScriptRunListing } from './contract';
import type { ScriptRunBatchTools, ScriptRunTools } from './port';
import type { ScriptRunStoppedBy } from './run';
import type { StartAnswer, StartRefusal } from './start';

/** A script-run tool's answer: one JSON text. */
export interface ScriptRunToolAnswer {
  content: Array<{ type: 'text'; text: string }>;
}

function json(payload: object): ScriptRunToolAnswer {
  return { content: [{ type: 'text', text: JSON.stringify(payload) }] };
}

/**
 * The answer of an ended run: `GetScriptRun`'s document of it. The one
 * function a waiting `RunScript` and `GetScriptRun` answer with, so the
 * two are the same document.
 */
export function runAnswer(
  handle: string,
  answer: ScriptRunAnswer,
): ScriptRunToolAnswer {
  return json(runDocument(handle, answer));
}

function portOf(context: HandlerContext): ScriptRunTools {
  const port = context.scriptRuns;
  if (port === undefined) throw new ServerRefusal('script_runs_unavailable');
  return port;
}

/** `RunScript`'s document (spec §2.1): `{ handle, state, system?, started_at, error? }`. */
export function startDocument(started: StartAnswer) {
  return {
    handle: started.handle,
    state: started.state,
    ...(started.system !== undefined ? { system: started.system } : {}),
    started_at: started.started_at,
    ...(started.error !== undefined ? { error: started.error } : {}),
  };
}

/** `GetScriptRun`'s document for one run (spec §4), its members in the spec's order. */
export function runDocument(handle: string, answer: ScriptRunAnswer) {
  return { handle, ...endedDocument(answer) };
}

/** A run's document without its handle: a `RunScripts` item's (its runs have none). */
export function endedDocument(answer: ScriptRunAnswer) {
  return {
    state: answer.state,
    ...(answer.stopped_by !== undefined
      ? { stopped_by: answer.stopped_by }
      : {}),
    ...(answer.system !== undefined ? { system: answer.system } : {}),
    started_at: answer.started_at,
    ...(answer.ended_at !== undefined ? { ended_at: answer.ended_at } : {}),
    ...(answer.result !== undefined ? { result: answer.result } : {}),
    ...(answer.warning !== undefined ? { warning: answer.warning } : {}),
    ...(answer.error !== undefined ? { error: answer.error } : {}),
    calls: answer.calls,
    log: answer.log,
    ...(answer.cleanup_failures !== undefined
      ? { cleanup_failures: answer.cleanup_failures }
      : {}),
    ...(answer.cleanup_notes !== undefined
      ? { cleanup_notes: answer.cleanup_notes }
      : {}),
    ...(answer.store_failure !== undefined
      ? { store_failure: answer.store_failure }
      : {}),
  };
}

/** `GetScriptRun`'s document without a handle (spec §2.2). */
export function runListDocument(runs: readonly ScriptRunListing[]) {
  return {
    runs: runs.map((run) => ({
      handle: run.handle,
      state: run.state,
      started_at: run.started_at,
      ...(run.ended_at !== undefined ? { ended_at: run.ended_at } : {}),
    })),
  };
}

/** What `RunScript` is given: a program inline or saved, its `args`, and whether the call waits. */
export type ScriptStartSource =
  | {
      script?: string | undefined;
      script_uri?: string | undefined;
      args?: JsonObject | undefined;
      wait?: boolean | undefined;
    }
  | string;

/**
 * Refuses a run whose script declares a typed header (`@script`) its
 * `args` break, before anything starts: `script_args_invalid`, naming each
 * missing or invalid field and quoting the input the script takes; a
 * header that cannot be read is `script_header_invalid`. A script without
 * a typed header runs unchecked. `item`: the index of a `RunScripts` item,
 * which names the field (`runs[2].args.root`).
 */
export function checkScriptArgs(
  script: string,
  args: JsonObject | undefined,
  item?: number,
): void {
  const header = parseScriptHeader(script);
  if (header === undefined) return;
  const at = item === undefined ? undefined : `runs[${item}]`;
  if ('problems' in header) {
    throw new ServerRefusal(
      'script_header_invalid',
      scriptHeaderRefusalWords(header.problems, at),
    );
  }
  const problems = scriptArgsProblems(
    header,
    args ?? {},
    at === undefined ? 'args' : `${at}.args`,
  );
  if (problems.length > 0) {
    throw new ServerRefusal(
      'script_args_invalid',
      scriptArgsRefusalWords(header, problems),
    );
  }
}

/** The words of `wait: false` given by a script's own `RunScript` (spec "A script runs scripts"). */
export const WAIT_FALSE_IN_SCRIPT_WORDS =
  "wait: false cannot be given in a script's call: a script's sub-run never outlives the script, so the call answers once the sub-run ended; nothing was started";

/**
 * Starts a run (spec §2.1): its document once the start settled — `running`,
 * `stopped` or `failed` —, or refused with nothing reserved: the session's
 * limit of executing runs, the shutdown. By default (`wait` absent or
 * true) the call answers once the run ended, with `GetScriptRun`'s document
 * of it: the wait ends only by the run's own end, never by a timer —
 * `signal`'s abort (the call's cancellation) stops the run, and so its
 * sub-runs, from its hold on (while it starts included: no program is
 * sent then), and the wait ends by that end; `wait: false` answers the
 * start's document, and the run goes on whatever becomes of the call.
 *
 * In a script (`scriptRunBatch.inScript`) the run is the script's sub-run
 * (`answerSubRun`).
 */
export async function answerScriptStarted(
  context: HandlerContext,
  source: ScriptStartSource,
  signal: AbortSignal = new AbortController().signal,
): Promise<ScriptRunToolAnswer | FailureAnswer> {
  const nested = context.scriptRunBatch;
  if (nested?.inScript === true) return answerSubRun(nested, source, signal);
  const port = portOf(context);
  let script = typeof source === 'string' ? source : source.script;
  if (script === undefined) {
    const uri = typeof source === 'string' ? undefined : source.script_uri;
    if (uri === undefined || port.readScript === undefined) {
      throw new ServerRefusal('resource_not_available');
    }
    script = await port.readScript(uri);
  }
  const args = typeof source === 'string' ? undefined : source.args;
  checkScriptArgs(script, args);
  const wait = typeof source === 'string' || source.wait !== false;
  // The waiting call's cancellation is the run's from its hold on, the
  // startup included: a cancelled start sends no program. A `wait: false`
  // start gives none: its run goes on whatever becomes of the call.
  const started = await port.start(script, args, wait ? signal : undefined);
  if ('refused' in started) {
    if (started.refused === 'shutdown') return shutdownRefusalAnswer();
    throw new ServerRefusal(
      'script_run_limit',
      scriptRunLimitWords(started.limit),
    );
  }
  if (!wait) return json(startDocument(started));
  return runAnswer(started.handle, await started.ended());
}

/**
 * A script's own `RunScript` (spec "A script runs scripts"): one sub-run of
 * the script's run, outside the session's runs — no place of its limit, no
 * record, no handle —, answered once it ended with its document without a
 * handle (`endedDocument`). `wait: false` is refused first, before a saved
 * script is read or anything is reserved: a sub-run never outlives its
 * parent. Then the call's scope is opened (`openCall`: the nesting depth
 * refuses the call there, `script_nesting_depth`; the scope is the
 * parent's, so the parent's stop stops the sub-run, pending or held), the
 * script read, the sub-run started under the scope. `signal`'s abort stops
 * the scope too.
 */
async function answerSubRun(
  port: ScriptRunBatchTools,
  source: ScriptStartSource,
  signal: AbortSignal,
): Promise<ScriptRunToolAnswer | FailureAnswer> {
  if (typeof source !== 'string' && source.wait === false) {
    return return_error(new Error(WAIT_FALSE_IN_SCRIPT_WORDS));
  }
  const scope = port.openCall();
  if ('refused' in scope) return shutdownRefusalAnswer();
  const abort = () => scope.stop();
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) scope.stop();
  try {
    let script = typeof source === 'string' ? source : source.script;
    if (script === undefined) {
      const uri = typeof source === 'string' ? undefined : source.script_uri;
      if (uri === undefined || port.readScript === undefined) {
        throw new ServerRefusal('resource_not_available');
      }
      script = await port.readScript(uri);
    }
    const args = typeof source === 'string' ? undefined : source.args;
    checkScriptArgs(script, args);
    const started = await port.startInCall(scope, script, args);
    if ('refused' in started) {
      if (started.refused === 'shutdown') return shutdownRefusalAnswer();
      throw new ServerRefusal(
        'script_run_limit',
        scriptRunLimitWords(started.limit),
      );
    }
    return json(endedDocument(await started.ended()));
  } finally {
    signal.removeEventListener('abort', abort);
    scope.close();
  }
}

function batchOf(context: HandlerContext): ScriptRunBatchTools {
  const port = context.scriptRunBatch;
  if (port === undefined) throw new ServerRefusal('script_runs_unavailable');
  return port;
}

/** A `RunScripts` item's document. */
type ItemDocument =
  | ReturnType<typeof endedDocument>
  | { readonly state: 'failed'; readonly error: AnswerObject }
  | { readonly state: 'stopped'; readonly stopped_by: ScriptRunStoppedBy };

/**
 * An item that failed outside its run — before it started, or its end not
 * read: `failed`, with the payload `return_error` answers for the throw.
 */
function failedOutsideRun(error: unknown): ItemDocument {
  return { state: 'failed', error: failureAnswerPayload(return_error(error)) };
}

/** An item whose start was refused with nothing reserved. */
function refusedStart(refused: StartRefusal): ItemDocument {
  if (refused.refused === 'shutdown') {
    return { state: 'failed', error: failurePayload(shutdownRefusal()) };
  }
  return failedOutsideRun(
    new ServerRefusal('script_run_limit', scriptRunLimitWords(refused.limit)),
  );
}

/**
 * The text at the `script_uri` of the item at `index`; a refusal of it
 * keeps `RunScript`'s reason and names the item.
 */
async function itemScript(
  port: Pick<ScriptRunTools, 'readScript'>,
  uri: string | undefined,
  index: number,
): Promise<string> {
  if (uri === undefined || port.readScript === undefined) {
    throw new ServerRefusal('resource_not_available', { item: index });
  }
  try {
    return await port.readScript(uri);
  } catch (error) {
    const refusal = serverRefusalOf(error);
    if (refusal?.code === 'script_name_conflict') {
      throw new ServerRefusal(
        'script_name_conflict',
        `runs[${index}].script_uri: ${refusal.words}`,
      );
    }
    const code =
      refusal === undefined ? undefined : scriptUriRefusalCode(refusal.code);
    if (code === undefined) throw error;
    throw new ServerRefusal(code, { item: index });
  }
}

/**
 * Each item's script, `script_uri` read — in input order, the scope read
 * after each read: `undefined` once it stopped (nothing starts). A uri not
 * read refuses the call whole, with `RunScript`'s reason and the item's
 * index; so do `args` its script's typed header refuses (`checkScriptArgs`).
 */
async function resolveScripts(
  port: ScriptRunBatchTools,
  runs: readonly RunScriptsItem[],
  scope: Pick<CallScope, 'stopped'>,
): Promise<string[] | undefined> {
  const scripts: string[] = [];
  for (const [index, item] of runs.entries()) {
    if (scope.stopped) return undefined;
    if (item.script !== undefined) {
      checkScriptArgs(item.script, item.args, index);
      scripts.push(item.script);
      continue;
    }
    const text = await itemScript(port, item.script_uri, index);
    checkScriptArgs(text, item.args, index);
    scripts.push(text);
  }
  return scope.stopped ? undefined : scripts;
}

/**
 * Runs several scripts in one call (RunScripts): outside the session's
 * runs — no place of its limit, no record, no handle —, up to the call's
 * bound (`scriptRunsParallel`) at once, the rest in the call's FIFO, each
 * admitted to a place in input order as one of the call's scripts ends.
 * Every script is resolved first: a `script_uri` not read refuses the call
 * whole, nothing started. The call answers once every script ended:
 * `{ runs: [ … ] }` in input order, each its run's document without a
 * handle; an item that failed before its run started `failed` with its
 * refusal's document. One failure keeps the rest.
 *
 * The request's abort, the session's end and the host's shutdown stop the
 * call's scope: every running script through its own stop, no queued one
 * starts (answered `stopped`); an aborted call answers nothing. No timer:
 * a script whose connection source never answers keeps its cleanup, and so
 * the call, waiting.
 */
export async function answerScriptsStarted(
  context: HandlerContext,
  source: { runs: readonly RunScriptsItem[] },
  signal: AbortSignal,
): Promise<ScriptRunToolAnswer | FailureAnswer> {
  const port = batchOf(context);
  // The scope opened before the first await: the session's end and the
  // shutdown reach the call from here on.
  const scope = port.openCall();
  if ('refused' in scope) return shutdownRefusalAnswer();
  let stoppedBy: ScriptRunStoppedBy = 'stop';
  scope.onStop((by) => {
    stoppedBy = by;
  });
  const abort = () => scope.stop();
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) scope.stop();
  try {
    const scripts = await resolveScripts(port, source.runs, scope);
    const documents: Array<ItemDocument | undefined> = source.runs.map(
      () => undefined,
    );
    if (scripts !== undefined) {
      let next = 0;
      const place = async (): Promise<void> => {
        while (!scope.stopped) {
          const index = next;
          const script = scripts[index];
          if (script === undefined) return;
          next += 1;
          documents[index] = await runItem(
            port,
            scope,
            script,
            source.runs[index]?.args,
          );
        }
      };
      const places = Math.min(port.scriptRunsParallel, scripts.length);
      await Promise.all(Array.from({ length: places }, () => place()));
    }
    throwIfRequestAborted(signal);
    return json({
      runs: documents.map(
        (document) => document ?? { state: 'stopped', stopped_by: stoppedBy },
      ),
    });
  } finally {
    signal.removeEventListener('abort', abort);
    scope.close();
  }
}

/** One item's run: started under `scope`, its document once it ended. */
async function runItem(
  port: ScriptRunBatchTools,
  scope: CallScope,
  script: string,
  args: JsonObject | undefined,
): Promise<ItemDocument> {
  let started: StartAnswer | StartRefusal;
  try {
    started = await port.startInCall(scope, script, args);
  } catch (error) {
    return failedOutsideRun(error);
  }
  if ('refused' in started) return refusedStart(started);
  // Its end read inside the item: a rejection answers this item alone, and
  // the call stays joined on the others (its scope open while they run).
  try {
    return endedDocument(await started.ended());
  } catch (error) {
    return failedOutsideRun(error);
  }
}

/** Reads the caller's run `handle`, or lists the caller's runs without one (spec §2.2). */
export async function answerScriptGet(
  context: HandlerContext,
  handle: string | undefined,
): Promise<ScriptRunToolAnswer> {
  const port = portOf(context);
  if (handle === undefined) return json(runListDocument(await port.list()));
  return runAnswer(handle, await port.get(handle));
}

/** Stops the caller's run `handle`, or discards it once ended (spec §2.3). */
export async function answerScriptStop(
  context: HandlerContext,
  handle: string,
): Promise<ScriptRunToolAnswer> {
  const stopped = await portOf(context).stop(handle);
  return json({ handle: stopped.handle, state: stopped.state });
}

/**
 * Compact `HandlerScript`'s `run` (spec D9): the programs of `runs`,
 * answered as `{ runs: [ … ] }` in input order, one program as a list of
 * one. A waiting call runs them as `RunScripts` does (`answerScriptsStarted`).
 * `wait: false` resolves every program first (a uri not read, or args its
 * header refuses, refuse the call whole), then starts each as a run of the
 * session and answers each with its start's document, its handle in it; a
 * start the session's limit refuses is that item's `failed`. In a script
 * (`scriptRunBatch.inScript`) each program is the script's sub-run, one
 * after the other (`answerSubRun`), and `wait: false` is refused.
 */
export async function answerScriptRunList(
  context: HandlerContext,
  source: {
    readonly runs: readonly RunScriptsItem[];
    readonly wait?: boolean | undefined;
  },
  signal: AbortSignal,
): Promise<ScriptRunToolAnswer | FailureAnswer> {
  const nested = context.scriptRunBatch;
  if (nested?.inScript === true) {
    if (source.wait === false) {
      return return_error(new Error(WAIT_FALSE_IN_SCRIPT_WORDS));
    }
    // Every item's script is read and its args checked first, as outside a
    // script: a refusal refuses the call whole, nothing started.
    const scripts =
      (await resolveScripts(nested, source.runs, { stopped: false })) ?? [];
    const runs: ItemDocument[] = [];
    for (const [index, script] of scripts.entries()) {
      runs.push(
        await subRunDocument(nested, script, source.runs[index]?.args, signal),
      );
    }
    return json({ runs });
  }
  if (source.wait !== false) {
    return answerScriptsStarted(context, { runs: source.runs }, signal);
  }
  const port = portOf(context);
  const scripts: string[] = [];
  for (const [index, item] of source.runs.entries()) {
    const script =
      item.script ?? (await itemScript(port, item.script_uri, index));
    checkScriptArgs(script, item.args, index);
    scripts.push(script);
  }
  const runs: Array<ReturnType<typeof startDocument> | ItemDocument> = [];
  for (const [index, script] of scripts.entries()) {
    const started = await port.start(
      script,
      source.runs[index]?.args,
      undefined,
    );
    runs.push(
      'refused' in started ? refusedStart(started) : startDocument(started),
    );
  }
  return json({ runs });
}

/** One program of a script's own `run` list: its sub-run's document, a failure as the item's. */
async function subRunDocument(
  port: ScriptRunBatchTools,
  script: string,
  args: RunScriptsItem['args'],
  signal: AbortSignal,
): Promise<ItemDocument> {
  const scope = port.openCall();
  if ('refused' in scope) {
    return { state: 'failed', error: failurePayload(shutdownRefusal()) };
  }
  const abort = () => scope.stop();
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) scope.stop();
  try {
    const started = await port.startInCall(scope, script, args);
    if ('refused' in started) return refusedStart(started);
    return endedDocument(await started.ended());
  } catch (error) {
    return failedOutsideRun(error);
  } finally {
    signal.removeEventListener('abort', abort);
    scope.close();
  }
}
