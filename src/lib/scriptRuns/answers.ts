/**
 * The script-run tools' answers (spec §2, §4), shared by the full and the
 * compact names: the instance's port does the work; this turns its outcome
 * into the tool's answer — one JSON document per answer, the shapes of the
 * spec exactly, a refusal as the server's refusals are answered.
 */

import type { HandlerContext } from '../../handlers/interfaces';
import { shutdownRefusalAnswer } from '../activeTools';
import type { FailureAnswer } from '../auth/answerFailure';
import { ServerRefusal, scriptRunLimitWords } from '../auth/serverRefusal';
import type { JsonObject } from '../json';
import type { ScriptRunAnswer, ScriptRunListing } from './contract';
import type { ScriptRunTools } from './port';
import type { StartAnswer } from './start';

/** A script-run tool's answer: one JSON text. */
export interface ScriptRunToolAnswer {
  content: Array<{ type: 'text'; text: string }>;
}

function json(payload: object): ScriptRunToolAnswer {
  return { content: [{ type: 'text', text: JSON.stringify(payload) }] };
}

function portOf(context: HandlerContext): ScriptRunTools {
  const port = context.scriptRuns;
  if (port === undefined) throw new ServerRefusal('script_runs_unavailable');
  return port;
}

/** `RunScript`'s document (spec §2.1): `{ handle, state, started_at, error? }`. */
export function startDocument(started: StartAnswer) {
  return {
    handle: started.handle,
    state: started.state,
    started_at: started.started_at,
    ...(started.error !== undefined ? { error: started.error } : {}),
  };
}

/** `GetScriptRun`'s document for one run (spec §4), its members in the spec's order. */
export function runDocument(handle: string, answer: ScriptRunAnswer) {
  return {
    handle,
    state: answer.state,
    ...(answer.stopped_by !== undefined
      ? { stopped_by: answer.stopped_by }
      : {}),
    started_at: answer.started_at,
    ...(answer.ended_at !== undefined ? { ended_at: answer.ended_at } : {}),
    ...(answer.result !== undefined ? { result: answer.result } : {}),
    ...(answer.error !== undefined ? { error: answer.error } : {}),
    calls: answer.calls,
    log: answer.log,
    ...(answer.cleanup_failures !== undefined
      ? { cleanup_failures: answer.cleanup_failures }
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

/**
 * Starts a run (spec §2.1): its document once the start settled — `running`,
 * `stopped` or `failed` —, or refused with nothing reserved: the session's
 * limit of executing runs, the shutdown. By default (`wait` absent or
 * true) the call answers once the run ended, with `GetScriptRun`'s document
 * of it: the wait ends only by the run's own end, never by a timer;
 * `wait: false` answers the start's document.
 */
export async function answerScriptStarted(
  context: HandlerContext,
  source:
    | {
        script?: string | undefined;
        script_uri?: string | undefined;
        args?: JsonObject | undefined;
        wait?: boolean | undefined;
      }
    | string,
): Promise<ScriptRunToolAnswer | FailureAnswer> {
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
  const started = await port.start(script, args);
  if ('refused' in started) {
    if (started.refused === 'shutdown') return shutdownRefusalAnswer();
    throw new ServerRefusal(
      'script_run_limit',
      scriptRunLimitWords(started.limit),
    );
  }
  const wait = typeof source === 'string' || source.wait !== false;
  if (!wait) return json(startDocument(started));
  return json(runDocument(started.handle, await started.ended()));
}

/** Reads the caller's run `handle`, or lists the caller's runs without one (spec §2.2). */
export async function answerScriptGet(
  context: HandlerContext,
  handle: string | undefined,
): Promise<ScriptRunToolAnswer> {
  const port = portOf(context);
  if (handle === undefined) return json(runListDocument(await port.list()));
  return json(runDocument(handle, await port.get(handle)));
}

/** Stops the caller's run `handle`, or discards it once ended (spec §2.3). */
export async function answerScriptStop(
  context: HandlerContext,
  handle: string,
): Promise<ScriptRunToolAnswer> {
  const stopped = await portOf(context).stop(handle);
  return json({ handle: stopped.handle, state: stopped.state });
}
