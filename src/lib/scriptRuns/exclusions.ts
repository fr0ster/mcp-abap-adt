/**
 * The exclusions every path applies to a script's call (spec §6.2), before
 * the strategy is consulted: a tool whose entry is not script-eligible, and
 * an argument routed or deferred by the session (`state_handle`,
 * `background`) — but a debugger tool's `state_handle` naming the run's own
 * debug state. A leaf module: the server path's dispatcher and the shared
 * front both read it.
 */
import type { FailureAnswer } from '../auth/answerFailure';
import type { HandlerEntry, ScriptExclusion } from '../handlers/interfaces';
import { isJsonObject, type JsonValue } from '../json';
import { return_error } from '../utils';
import { scriptEligible, scriptExcludedAction } from './eligibility';

/** The words of a tool a script may not call (spec §6.2), for its `reason` where it states one. */
export function scriptExcludedWords(
  tool: string,
  reason?: ScriptExclusion | undefined,
): string {
  return reason === 'guidance'
    ? `${tool} cannot be called from a script: it is the model’s guidance — finding tools and guides, switching the tool profile —, which a script does not use; nothing was sent`
    : `${tool} cannot be called from a script: it is bound to a session, the debugger's batch, the background runs or the script runs, which a script does not reach; nothing was sent`;
}

/** The words of an argument a script's call may not give (spec §6.2). */
export function scriptArgumentWords(argument: string): string {
  return `${argument} cannot be given in a script's call: the call runs in the script's own run, in the call; nothing was sent`;
}

/**
 * The words of a debugger tool's `state_handle` that is not the one the
 * run's own debugger answered: another run's, the model's, a host's routing
 * handle, an unknown one — alike.
 */
export const STATE_HANDLE_NOT_THE_RUNS_WORDS =
  "state is not available: a script's call takes only the state_handle its own run's debugger answered; nothing was sent";

/** The arguments a script's call may not give: routed or deferred by the session. */
export const REFUSED_ARGUMENTS = ['state_handle', 'background'] as const;

/** A script's call refused by the dispatcher, answered as a tool's failure. */
export function refused(words: string): FailureAnswer {
  return return_error(new Error(words));
}

/**
 * The run's exclusions for one call (spec §6.2): the refusal of a tool whose
 * entry is not script-eligible, else of the first refused argument;
 * `undefined` when the call passes, and for an `entry` absent — an unknown
 * name is the path's to answer.
 *
 * `state_handle` passes on a debugger tool (`scriptDebugger`) when it is
 * the handle of the run's own state (`ownStateHandle`, read at the call):
 * the debug state a script's call works on is its run's. Any other handle
 * there is refused in one answer; where the path has no run state to name
 * (`ownStateHandle` absent), the argument is refused as on any tool.
 */
export function scriptExclusion(
  entry:
    | Pick<
        HandlerEntry,
        | 'connectionless'
        | 'scriptExcluded'
        | 'scriptResource'
        | 'scriptRunStart'
        | 'scriptDebugger'
        | 'scriptBatch'
      >
    | undefined,
  name: string,
  args: JsonValue,
  ownStateHandle?: (() => string) | undefined,
): FailureAnswer | undefined {
  // A name that is no tool of the run's set is not judged here, its
  // arguments neither: the path answers it as an unknown tool — so a
  // debugger tool the script view denies is not answered as if its
  // `state_handle` were the fault.
  if (entry === undefined) return undefined;
  if (!scriptEligible(entry)) {
    return refused(scriptExcludedWords(name, entry.scriptExcluded));
  }
  // An action the tool's group excludes (the debugger's batch).
  if (
    isJsonObject(args) &&
    typeof args.action === 'string' &&
    scriptExcludedAction(name, args.action) !== undefined
  ) {
    return refused(scriptExcludedWords(`${name}.${args.action}`));
  }
  // The arguments came from the child: read as data.
  if (isJsonObject(args)) {
    for (const argument of REFUSED_ARGUMENTS) {
      if (!Object.hasOwn(args, argument)) continue;
      if (
        argument === 'state_handle' &&
        entry.scriptDebugger === true &&
        ownStateHandle !== undefined
      ) {
        if (args.state_handle === ownStateHandle()) continue;
        return refused(STATE_HANDLE_NOT_THE_RUNS_WORDS);
      }
      return refused(scriptArgumentWords(argument));
    }
  }
  return undefined;
}
